"""Run from the project root after docker compose up --build -d."""
from io import BytesIO
import json
from subprocess import check_output
from unittest import TestCase
from urllib.request import urlopen

from PIL import Image
from prepare_demo import catalog


def sql(statement):
    return json.loads(check_output([
        "docker", "compose", "exec", "-T", "db", "psql", "-XAt",
        "-U", "atlas", "-d", "atlas", "-v", "ON_ERROR_STOP=1", "-c", statement
    ]))


def fetch(path):
    with urlopen("http://127.0.0.1:8787" + path, timeout=10) as response:
        return response.read()


class LiveArchive(TestCase):
    def test_database_and_http(self):
        versions = sql("""SELECT json_object_agg(extname, extversion)
                          FROM pg_extension WHERE extname IN ('postgis','vector')""")
        self.assertEqual(set(versions), {"postgis", "vector"})
        print("Extensions", versions)
        records = sql("""SELECT json_agg(r ORDER BY id) FROM (
            SELECT id, title, location, caption, captured, continent, subjects,
                   width, height, thumbnail, image, ST_X(camera) lon, ST_Y(camera) lat
            FROM photos WHERE ST_SRID(camera)=4326 AND ST_IsValid(camera)
        ) r""")
        photos = json.loads(fetch("/api/photos"))
        self.assertEqual([p["id"] for p in photos], ["STNMTZ_" + c[0] for c in catalog])
        self.assertEqual(sorted(photos, key=lambda p: p["id"]), records)
        for photo in photos:
            for field, size in (("thumbnail", 480), ("image", 1600)):
                path = f"/media/{photo['id']}-{size}.jpg"
                self.assertEqual(photo[field], path)
                with Image.open(BytesIO(fetch(path))) as image:
                    image.load()
                    self.assertEqual(image.format, "JPEG")
                    self.assertLessEqual(max(image.size), size)
                    self.assertFalse(image.getexif())
        print(f"{len(photos)} matching rows and {2*len(photos)} decoded images")
