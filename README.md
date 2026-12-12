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

Click a thumbnail to highlight its camera position, or click a point to select its photo and caption. Zoom or pan to filter the gallery. **Show all locations** restores the archive extent. The × clears the selection.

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

The static preview reads /demo/photos.json. Docker reads /api/photos. In both builds, filtering by China should show Guiyang and Dunhuang. Search currently matches catalog text. Semantic search and Earth Engine are pending. Dunhuang is a candidate for comparing solar development once the subject footprint is verified.

## TerraByte tile sources

View map opens OpenFreeMap Positron (Streets) by default. The selector appears only when additional layers are configured. Online providers receive tile requests for the viewed area.

For the [TerraByte stack](https://github.com/GoTerraByte/tileservers), set these optional public build variables in the local .env file. Rebuild with docker compose up -d --build app. Never include secrets, signed URLs, or private credentials. Use trusted attribution text. The browser must be able to reach the endpoints with CORS enabled.

- Martin requires VITE_MARTIN_TILEJSON (the full TileJSON endpoint for a published source), VITE_MARTIN_LAYER (the MVT source-layer ID) and VITE_MARTIN_CREDIT.
- TiTiler requires VITE_TITILER_XYZ (the complete WebMercatorQuad 256px XYZ template with literal {z}/{x}/{y} and dataset parameters) and VITE_TITILER_CREDIT. Use a free host port such as 8800 if 8000 is occupied.
- STAC discovery is separate. Use an already configured dataset. Only configured layers appear.

Run python -m unittest verify_live from the project directory with Docker access to check database extensions, API records and image responses.
