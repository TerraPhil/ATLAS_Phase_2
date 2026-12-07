import os
from pathlib import Path
from contextlib import asynccontextmanager

import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from archive_metadata import extract_image_metadata

# Public editorial selection, keyed by the photographer's archive identifier.
CATALOG = {
    "STNMTZ_20250717_27600": ("Naerum, Denmark", "The Round Gardens are allotment gardens for residents of Naerum, north of Copenhagen."),
    "STNMTZ_20251007_37944": ("Dunhuang, China", "Workers wash and remove mirrors for examination and adjustment at the Shouhang Dunhuang concentrated solar power facility in Gansu."),
    "STNMTZ_20260110_1415": ("Port Harcourt, Nigeria", "Greater TAF City, a new suburban development on the outskirts of Port Harcourt."),
    "STNMTZ_20260405_81802": ("Chattogram, Bangladesh", "Low tide exposes the shipbreaking yards on the mudflats of the Bay of Bengal, just north of Chattogram."),
}
MEDIA = Path("media")
MEDIA.mkdir(exist_ok=True)

def connect():
    return psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row)

@asynccontextmanager
async def lifespan(app):
    with connect() as db:
        db.execute("CREATE EXTENSION IF NOT EXISTS postgis")
        db.execute("CREATE EXTENSION IF NOT EXISTS vector")
        db.execute("""CREATE TABLE IF NOT EXISTS photos (
            id text PRIMARY KEY, location text NOT NULL, caption text NOT NULL,
            captured date NOT NULL, camera geometry(Point,4326) NOT NULL,
            thumbnail text NOT NULL, image text NOT NULL)""")
        for key, (location, caption) in CATALOG.items():
            path = Path("/photos") / (key + ".JPG")
            meta = extract_image_metadata(path)
            urls = []
            with Image.open(path) as original:
                for size in (360, 1440):
                    image = ImageOps.exif_transpose(original).convert("RGB")
                    image.thumbnail((size, size), Image.Resampling.LANCZOS)
                    filename = f"{key}-{size}.jpg"
                    image.info.clear()
                    image.save(MEDIA / filename, quality=86)
                    urls.append("/media/" + filename)
            db.execute("""INSERT INTO photos VALUES (%s,%s,%s,%s,
                ST_SetSRID(ST_MakePoint(%s,%s),4326),%s,%s)
                ON CONFLICT (id) DO UPDATE SET location=excluded.location,
                caption=excluded.caption,captured=excluded.captured,camera=excluded.camera,
                thumbnail=excluded.thumbnail,image=excluded.image""",
                (key, location, caption, meta["photo_date"].date(), meta["longitude"], meta["latitude"], *urls))
    yield

app = FastAPI(lifespan=lifespan)

@app.get("/api/photos")
def photos():
    with connect() as db:
        return db.execute("""SELECT id,location,caption,captured,thumbnail,image,
            ST_X(camera) AS lon, ST_Y(camera) AS lat FROM photos ORDER BY captured,id""").fetchall()

app.mount("/media", StaticFiles(directory=MEDIA))
app.mount("/", StaticFiles(directory="dist", html=True))
