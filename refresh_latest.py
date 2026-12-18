"""Refresh only the latest frames using the existing Earth Engine footprints."""
import json
from datetime import datetime, timezone

import ee
import google.auth
import prepare_change as change


def main():
    change.CUTOFF = datetime.now(timezone.utc).date().isoformat()
    manifest_path = change.OUT / "index.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    ee.Initialize(credentials=google.auth.default(quota_project_id=change.PROJECT)[0], project=change.PROJECT)
    updated = 0
    for key, site in manifest.items():
        previous = next(frame for frame in site["frames"] if frame["kind"] == "latest")
        frame = change.render(key, "latest")
        if frame["date"] > previous["date"]:
            previous.update(frame)
            updated += 1
        print(key, "latest retained:", previous["date"], flush=True)
        site["cutoff"] = change.CUTOFF
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Updated {updated} site(s); searched through {change.CUTOFF} UTC.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Refresh failed:", type(error).__name__, flush=True)
        raise SystemExit(1)
