# ATLAS Phase 2

## Start on Windows

Open Docker Desktop from Start and wait for its Linux engine to run. Open PowerShell in the project folder and enter:

~~~powershell
docker compose up -d --build
~~~

Open **http://127.0.0.1:8787/**. The first build downloads dependencies. Docker supplies Node, Python, PostgreSQL 16, PostGIS and pgvector. Subsequent starts can use `docker compose up -d` unless source files have changed. If the page is still starting, run `docker compose logs --tail 50 app` and refresh after Uvicorn reports startup complete.

## Stop

From the same folder run `docker compose down`. The named PostgreSQL volume persists between runs.

## Browse the archive

Click a gallery thumbnail to highlight its camera position, or click a map thumbnail to select its photo and caption. Nearby photos form stacked thumbnail markers with a count. Click a cluster to zoom in; clusters at identical positions or maximum zoom open a scrollable photo list. The blue edge indicates the selected photo (or its containing cluster). Zoom or pan to filter the gallery. **Show all locations** restores the archive extent. The Ãƒâ€” clears the selection.

Both builds use prepare_demo.py to load seven allowlisted JPEGs from DemoPhotos. Docker upserts by archive ID and migrates the original four-photo table on startup. Public positions are camera GPS rounded to three decimals. Accuracy is unknown. Only edited catalog fields and stripped 480 px and 1600 px derivatives are served. Custom overlays use Natural Earth outlines via world-atlas.

## Static preview without Docker

Use Python with Pillow and Node 22 with npm. Place the seven original JPEGs listed in prepare_demo.py in DemoPhotos. Keep these local until publication rights are confirmed.

~~~powershell
python -m pip install pillow==11.3.0
python prepare_demo.py
python -m unittest test_archive
npm install
npm run build
python -m http.server 8787 --bind 127.0.0.1 --directory dist
~~~

The static preview reads /demo/photos.json. Docker reads /api/photos. In both builds, filtering by China should show Guiyang and Dunhuang. Search currently matches catalog text. Semantic search is pending. Satellite comparisons are available for Guiyang and Port Harcourt after preparing the local cache.

## TerraByte tile sources

View map opens the Outdoor style under the name Default. With an ArcGIS browser key, the selector offers Default, Imagery, Light Gray Canvas, and Dark Gray Canvas. OpenFreeMap remains in the code with its demo flag disabled. If the selected style fails or no key is configured, the map uses bundled Natural Earth outlines. Retry the selected style with the button on the map.

## ArcGIS Location Platform basemaps

Create a local `.env` file in the project root (next to `compose.yaml`) and add your API key:

~~~dotenv
ARCGIS_BROWSER_KEY=paste_your_key_here
~~~

Then rebuild the frontend and start the app:

~~~powershell
docker compose up -d --build app
~~~

Open **http://localhost:8787/**. Configure the key in ArcGIS Location Platform with the `premium:user:basemaps` privilege and HTTP referrer restrictions for `http://localhost:8787` and `http://127.0.0.1:8787` while developing. Add the final deployed origin (for example, `https://atlas.example.com`) to the restrictions after choosing a host and domain. The final deployment URL is not set in this repository; the local preview URL is `http://localhost:8787/`.

The app reads this key at runtime through `/api/map-config`. The key is visible to browser users and in ArcGIS network requests. Use a dedicated browser key with `premium:user:basemaps` privilege, referrer restrictions, and usage limits. Never use a private server credential here or commit `.env`. ArcGIS Location Platform or ArcGIS Online access and applicable service usage terms are required. The map displays Esri and data provider attribution in the map controls. After changing the key, recreate the app with `docker compose up -d --force-recreate app`. Static previews use Natural Earth outlines unless OpenFreeMap is enabled in the frontend.

For the [TerraByte stack](https://github.com/GoTerraByte/tileservers), set these optional public build variables in the local .env file. Rebuild with docker compose up -d --build app. Never include secrets, signed URLs, or private credentials. Use trusted attribution text. The browser must be able to reach the endpoints with CORS enabled.

- Martin requires VITE_MARTIN_TILEJSON (the full TileJSON endpoint for a published source), VITE_MARTIN_LAYER (the MVT source-layer ID) and VITE_MARTIN_CREDIT.
- TiTiler requires VITE_TITILER_XYZ (the complete WebMercatorQuad 256px XYZ template with literal {z}/{x}/{y} and dataset parameters) and VITE_TITILER_CREDIT. Use a free host port such as 8800 if 8000 is occupied.
- STAC discovery is separate. Use an already configured dataset. Only configured layers appear.

Run python -m unittest verify_live from the project directory with Docker access to check database extensions, API records and image responses.

## Satellite Imagery Time Machine

Use a Python 3.10+ virtual environment and Google application default credentials authorized for Earth Engine project steinmetz-change-demo. Run from the project root on the host. If you already authenticated, skip the login.

~~~powershell
python -m pip install earthengine-api==1.7.48 Pillow requests
gcloud auth application-default login
python prepare_change.py
docker compose up -d --build app
~~~

Open Satellite Imagery Time Machine. Use the left and right selectors to compare any pair of Oldest, Near photo date and Most recent. Choosing the opposite side's scene swaps them. Drag the divider or use arrow keys. Both images cover the same camera-centered area. Exact subject footprints are unverified.

The script retrieves six individual RGB scenes from Earth Engine and writes PNGs and a manifest under public/change. Its initial cutoff is fixed at December 12, 2026 inclusive. To refresh only the latest frames through today’s UTC date, run `python refresh_latest.py` in the authenticated environment, then rebuild with `docker compose up -d --build app`. Docker and static builds serve cached images without Google credentials. No weekly job runs. A new checkout without a cache shows an unavailable message.

The oldest search covers Landsat 4/5/7 Collection 2 Tier 1 surface reflectance. Near photo date searches Sentinel-2 first, then Landsat 8/9 if needed. Most recent ranks Sentinel-2 and Landsat 8/9 together by acquisition date. Scan in batches of 50. Require 98% clear coverage over the footprint at 30 m and in the rendered image. Mask Landsat QA_PIXEL bits 0–5 and saturation, and retain Sentinel-2 SCL classes 4–6. Oldest usable means the first scene passing coverage, contrast and site-specific review exclusions. Reject images below 12 grayscale standard deviation units on the fixed 8-bit stretch, ignoring transparent pixels. This heuristic is tuned to the two demo sites. Uniform landscapes may need separate thresholds. Record missed cloud artifacts in REJECTED in prepare_change.py. Clear coverage is an estimate. Haze and sensor differences can affect color. The native 10 m or 30 m resolution is displayed alongside each acquisition.

## Photo clustering verification

With Node 22, run the synthetic clustering tests (no catalog images or credentials needed):

~~~powershell
node --experimental-strip-types --test photoClusters.test.mjs
~~~

The tests cover nearby and coincident points, zoom-dependent splitting/merging, stable representative selection, filtering, and 10,000 synthetic points. To verify the browser integration, open View map, zoom in and out, select a thumbnail and confirm the blue edge on the map and gallery, then repeat after a search/filter. With a local test catalog containing multiple distinct photo IDs at identical coordinates, click the cluster and select each photo from the cluster list. Test at phone width and with reduced motion. Do not publish test catalog entries or duplicate client assets.
