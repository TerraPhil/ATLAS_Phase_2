"""Cache the oldest, nearest and latest clear individual scenes for ATLAS."""
import hashlib
import json
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
import ee
import google.auth
import requests
from PIL import Image, ImageStat

PROJECT = "steinmetz-change-demo"
OUT = Path("public/change")
CUTOFF = "2026-12-12"
S2 = "COPERNICUS/S2_SR_HARMONIZED"
OLD = ["LANDSAT/LT04/C02/T1_L2","LANDSAT/LT05/C02/T1_L2","LANDSAT/LE07/C02/T1_L2"]
FALLBACK = ["LANDSAT/LC08/C02/T1_L2","LANDSAT/LC09/C02/T1_L2"]
SITES = {
    "STNMTZ_20251024_45900": (106.679,26.597,0.036,"2025-10-24"),
    "STNMTZ_20260110_1415": (6.966,4.908,0.007,"2026-01-09")
}

def rgb(im, dataset):
    if dataset == S2:
        scl = im.select("SCL")
        clear = scl.gte(4).And(scl.lte(6))
        image = im.select(["B4","B3","B2"]).multiply(0.0001)
    else:
        clear = im.select("QA_PIXEL").bitwiseAnd(63).eq(0).And(im.select("QA_RADSAT").eq(0))
        bands = ["SR_B3","SR_B2","SR_B1"] if dataset in OLD else ["SR_B4","SR_B3","SR_B2"]
        image = im.select(bands).multiply(0.0000275).subtract(0.2)
    return image.rename(["red","green","blue"]).updateMask(clear)

def candidates(region, captured, kind):
    if kind == "oldest":
        yield from ranked(region, captured, kind, OLD)
    elif kind == "latest":
        # Compare acquisition dates across both sensors for the newest scene.
        yield from ranked(region, captured, kind, [S2, *FALLBACK])
    else:
        # Exhaust clear 10 m scenes before checking either 30 m sensor.
        yield from ranked(region, captured, kind, [S2])
        yield from ranked(region, captured, kind, FALLBACK)

def ranked(region, captured, kind, datasets):
    target = ee.Date(captured)
    def score(im):
        mask = im.select("red").mask().unmask(0,False)
        fraction = mask.reduceRegion(ee.Reducer.mean(),region,30,maxPixels=200000).get("red")
        return im.set("coverage",fraction)
    combined = ee.ImageCollection([])
    for ds in datasets:
        def prep(im):
            day = im.date().format("yyyy-MM-dd")
            delta = ee.Date(day).difference(target,"day")
            rank = delta.abs() if kind=="nearest" else delta if kind=="oldest" else delta.multiply(-1)
            return rgb(im,ds).set(dict(ds=ds,scene=im.id(),day=day,rank=rank))
        c = ee.ImageCollection(ds).filterBounds(region).filterDate(
            "1982-01-01" if kind=="oldest" else "2024-01-01",
            "2013-01-01" if kind=="oldest" else (date.fromisoformat(CUTOFF)+timedelta(days=1)).isoformat())
        combined = combined.merge(c.map(prep))
    ordered = combined.sort("rank")
    offset = 0
    while True:
        subset = ee.ImageCollection.fromImages(ordered.toList(50,offset)).map(score)
        rows = subset.reduceColumns(ee.Reducer.toList(5),["scene","day","ds","rank","coverage"]).get("list").getInfo()
        print(captured,kind,offset,len(rows),sorted(rows,key=lambda a:a[3])[:1],flush=True)
        found = sorted([a for a in rows if a[4]>=0.98],key=lambda a:(a[3],-a[4],a[0]))
        yield from found
        if len(rows)<50: break
        offset += 50

# The cloud mask missed bright clouds covering the subject in this scene.
REJECTED = {"STNMTZ_20260110_1415": {"LE07_188057_19991129"}}
MIN_CONTRAST = 12  # 8-bit luminance standard deviation under the fixed RGB stretch

def contrast(im):
    rgba = im.convert("RGBA")
    return ImageStat.Stat(rgba.convert("L"),rgba.getchannel("A")).stddev[0]

def render(key,kind):
    x,y,r,captured=SITES[key]
    bounds=[x-r,y-r,x+r,y+r]
    region=ee.Geometry.Rectangle(bounds,geodesic=False)
    for scene,day,ds,rank,coverage in candidates(region,captured,kind):
        if scene in REJECTED.get(key, set()): continue
        image=rgb(ee.Image(ds+"/"+scene),ds)
        url=image.getThumbURL(dict(region=region,dimensions=640,format="png",min=0.015,max=0.29,gamma=1.25))
        response=requests.get(url,timeout=120)
        if not response.ok: raise RuntimeError(f"Imagery request failed ({response.status_code})")
        data=response.content
        with Image.open(BytesIO(data)) as im:
            coverage=1-im.convert("RGBA").getchannel("A").histogram()[0]/(im.width*im.height)
            if coverage<0.98: continue
            if contrast(im)<MIN_CONTRAST:
                print("Rejected low contrast",day,flush=True)
                continue
        name=key+"-"+hashlib.sha256(data).hexdigest()[:16]+".png"
        (OUT/name).write_bytes(data)
        frame=dict(kind=kind,name=name,date=day,dataset=ds,scene=scene,coverage=round(coverage,5))
        print(key,frame,flush=True)
        return frame
    raise ValueError(f"No qualifying scene for {key} {kind}")

if __name__=="__main__":
    from concurrent.futures import ThreadPoolExecutor
    ee.Initialize(credentials=google.auth.default(quota_project_id=PROJECT)[0],project=PROJECT)
    OUT.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures={(key,k):pool.submit(render,key,k) for key in SITES for k in ("oldest","nearest","latest")}
    manifest={}
    for key,(x,y,r,captured) in SITES.items():
        frames=[f.result() for (site,k),f in futures.items() if site==key]
        manifest[key]=dict(bounds=[x-r,y-r,x+r,y+r],cutoff=CUTOFF,frames=frames)
    (OUT/"index.json").write_text(json.dumps(manifest,indent=2))
