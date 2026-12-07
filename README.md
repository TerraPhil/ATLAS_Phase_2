# ATLAS Phase 2

## Start on Windows

Open Docker Desktop from Start and wait for its Linux engine to run. Open PowerShell and enter:

~~~powershell
Set-Location 'C:\Users\pjgom\Documents\ChatGPT\Custom ATLAS'
docker compose up -d --build
~~~

Open **http://127.0.0.1:8787/**. The first build downloads dependencies. Docker supplies Node, Python, PostgreSQL 16, PostGIS and pgvector. Subsequent starts can use `docker compose up -d` unless source files have changed. If the page is still starting, run `docker compose logs --tail 50 app` and refresh after Uvicorn reports startup complete.

## Stop

From the same folder run `docker compose down`. The named PostgreSQL volume persists between runs.

## Browse the archive

Click a thumbnail to highlight its camera position, or click a point to select its photo and caption. Zoom or pan to filter the gallery. **Show all locations** restores the archive extent. The × clears the selection.

Startup reads the four catalogued JPEGs from the read-only DemoPhotos mount, extracts camera GPS and capture dates using the original ATLAS metadata reader, and upserts records by archive ID. Public captions are edited excerpts. Only thumbnails and web derivatives are served. MapLibre draws local Natural Earth country outlines bundled through world-atlas. The basemap works offline after the initial build. Earth Engine comparison and embedding search are future milestones.
