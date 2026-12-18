import os
from pathlib import Path
from contextlib import asynccontextmanager

import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from prepare_demo import catalog, prepare

PUBLIC_IDS = ["STNMTZ_" + entry[0] for entry in catalog]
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
        db.execute("""ALTER TABLE photos
            ADD COLUMN IF NOT EXISTS title text,
            ADD COLUMN IF NOT EXISTS continent text,
            ADD COLUMN IF NOT EXISTS subjects text[],
            ADD COLUMN IF NOT EXISTS width integer,
            ADD COLUMN IF NOT EXISTS height integer""")
        for row in prepare(Path("/photos"), MEDIA, "/media"):
            db.execute("""INSERT INTO photos
                (id,location,caption,captured,camera,thumbnail,image,title,continent,subjects,width,height)
                VALUES (%(id)s,%(location)s,%(caption)s,%(captured)s,
                ST_SetSRID(ST_MakePoint(%(lon)s,%(lat)s),4326),
                %(thumbnail)s,%(image)s,%(title)s,%(continent)s,%(subjects)s,%(width)s,%(height)s)
                ON CONFLICT (id) DO UPDATE SET location=excluded.location,
                caption=excluded.caption,captured=excluded.captured,camera=excluded.camera,
                thumbnail=excluded.thumbnail,image=excluded.image,title=excluded.title,
                continent=excluded.continent,subjects=excluded.subjects,
                width=excluded.width,height=excluded.height""", row)
    yield

app = FastAPI(lifespan=lifespan)

@app.get("/api/map-config")
def map_config():
    # This is a referrer-restricted browser key, deliberately public to map clients.
    return {"arcgisKey": os.environ.get("ARCGIS_BROWSER_KEY", "").strip()}

@app.get("/api/photos")
def photos():
    with connect() as db:
        return db.execute("""SELECT id,location,caption,captured,thumbnail,image,
            title,continent,subjects,width,height, ST_X(camera) AS lon, ST_Y(camera) AS lat FROM photos WHERE id = ANY(%s::text[])
            ORDER BY array_position(%s::text[],id)""", (PUBLIC_IDS, PUBLIC_IDS)).fetchall()

app.mount("/media", StaticFiles(directory=MEDIA))
app.mount("/", StaticFiles(directory="dist", html=True))
