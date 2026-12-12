"""Create only the allowlisted demo derivatives and public metadata."""
import json
from pathlib import Path
from PIL import Image, ImageOps
from archive_metadata import extract_image_metadata

catalog = [
    ("20251024_45900", "Qianchun Highway Junction", "Guiyang, China", "Asia", "Transport, Urban planning", "Elevated highways cross in multiple directions at the Qianchun interchange in Guiyang, Guizhou Province."),
    ("20260405_81802", "Shipbreaking at Low Tide", "Chattogram, Bangladesh", "Asia", "Industry, Coasts", "Low tide exposes the shipbreaking yards on the mudflats of the Bay of Bengal, just north of Chattogram."),
    ("20250717_27600", "The Round Gardens", "Nærum, Denmark", "Europe", "Gardens, Urban planning", "North of Copenhagen, residents grow fruit and vegetables in oval allotments enclosed by hedges."),
    ("20260213_43127", "Argungu Fishing Festival", "Argungu, Nigeria", "Africa", "Culture", "A parade of cultural groups accompanies the Emir of Argungu during the fishing festival on the Sokoto River."),
    ("20251007_37944", "Solar Mirrors of Dunhuang", "Dunhuang, China", "Asia", "Industry, Energy", "Workers wash and remove mirrors for inspection at the Shouhang concentrated solar power plant in Gansu."),
    ("20260110_1415", "Greater TAF City", "Port Harcourt, Nigeria", "Africa", "Housing, Urban planning", "Rows of single-family homes occupy a new suburban development on the outskirts of Port Harcourt."),
    ("20250720_29501", "Camping on the Danish Riviera", "North Zealand, Denmark", "Europe", "Coasts, Recreation", "A family campsite near the Baltic coast of North Zealand welcomes visitors year-round."),
]
def prepare(source: Path, out: Path, prefix: str):
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for suffix, title, location, continent, subjects, caption in catalog:
        key = "STNMTZ_" + suffix
        path = source / (key + ".JPG")
        meta = extract_image_metadata(path)
        with Image.open(path) as src:
            photo = ImageOps.exif_transpose(src).convert("RGB")
            photo.info.clear()
            row = dict(id=key, title=title, location=location, continent=continent,
                       subjects=subjects.split(", "), caption=caption, width=photo.width, height=photo.height,
                       captured=meta["photo_date"].date().isoformat(),
                       lat=round(meta["latitude"], 3), lon=round(meta["longitude"], 3))
            for field, size in [("image", 1600), ("thumbnail", 480)]:
                photo.thumbnail((size, size), Image.Resampling.LANCZOS)
                name = f"{key}-{size}.jpg"
                photo.save(out / name, quality=85, optimize=True)
                row[field] = f"{prefix}/{name}"
            rows.append(row)
    return rows


if __name__ == "__main__":
    out = Path("public/demo")
    rows = prepare(Path("DemoPhotos"), out, "/demo")
    (out / "photos.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf8")
    print(f"Prepared {len(rows)} photographs in {out}")
