from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from PIL import Image
from prepare_demo import prepare


class ArchiveTest(TestCase):
    def test_public_derivatives(self):
        with TemporaryDirectory() as folder:
            target = Path(folder)
            rows = prepare(Path("DemoPhotos"), target, "/media")
            static = prepare(Path("DemoPhotos"), target / "demo", "/demo")
            for row in static:
                for field in ("image", "thumbnail"):
                    row[field] = row[field].replace("/demo/", "/media/")
            self.assertEqual(rows, static)
            self.assertEqual(len(rows), 7)
            self.assertEqual(len({row["id"] for row in rows}), len(rows))
            for row in rows:
                self.assertTrue(row["subjects"] and row["continent"] and row["title"])
                for field, size in (("image", 1600), ("thumbnail", 480)):
                    self.assertEqual(row[field], f"/media/{row['id']}-{size}.jpg")
                    with Image.open(target / Path(row[field]).name) as image:
                        self.assertLessEqual(max(image.size), size)
                        self.assertFalse(image.getexif())
            self.assertEqual(len(list(target.glob("*.jpg"))), 2 * len(rows))
