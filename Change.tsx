import {useEffect,useState} from "react"
import type {Photo} from "./archive"

const sites=["STNMTZ_20251024_45900","STNMTZ_20260110_1415"]
const labels={oldest:"Oldest usable",nearest:"Near photo date",latest:"Most recent"}
type Kind=keyof typeof labels
type Frame={kind:Kind;name:string;dataset:string;date:string;coverage:number;scene:string}
type Catalog=Record<string,{frames:Frame[];cutoff:string}>
function sensor(f:Frame){
  return f.dataset.startsWith("COPERNICUS")?"Sentinel-2 · 10 m":"Landsat "+Number(f.dataset.slice(10,12))+" · 30 m"
}
function displayDate(value:string){
  return new Date(value+"T00:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"})
}

export function Change({rows,photo}:{rows:Photo[],photo?:Photo}){
  const choices=rows.filter(p=>sites.includes(p.id))
  const [id,choose]=useState(choices.find(p=>p.id===photo?.id)?.id || choices[0]?.id)
  const [catalog,setCatalog]=useState<Catalog>()
  const [pair,setPair]=useState<[Kind,Kind]>(["oldest","latest"])
  const [split,move]=useState(50)
  const [broken,fail]=useState(false)
  const item=choices.find(p=>p.id===id)
  useEffect(()=>{
    fetch("/change/index.json",{cache:"no-cache"}).then(r=>r.json()).then(setCatalog).catch(()=>setCatalog({}))
  },[])
  const site=catalog?.[id]
  const frames=pair.map(kind=>site?.frames.find(f=>f.kind===kind)).filter((f):f is Frame=>!!f)
  function select(side:number,value:Kind){
    const next:[Kind,Kind]=[...pair]
    if(value===pair[1-side]) next[1-side]=pair[side]
    next[side]=value
    setPair(next)
    move(50)
    fail(false)
  }
  return <section className="change">
    <nav>{choices.map(p=><button key={p.id} aria-pressed={id===p.id} onClick={()=>{choose(p.id);move(50);fail(false)}}>{p.location}</button>)}</nav>
    {item && <div className="compare">
      <div><img src={item.image} alt={item.caption}/><h3>{item.title}</h3>{displayDate(item.captured)} · © George Steinmetz<p>{item.caption}</p>
        <small>Single scenes with at least 98% usable coverage around the camera. Near photo date and Most recent prioritize 10 m Sentinel-2 over 30 m Landsat, then rank by date. Imagery through {displayDate(site?.cutoff || "2026-12-12")}.</small>
      </div>
      <div>
        <div className="sceneChoices">{pair.map((k,i)=>{
          const f=site?.frames.find(frame=>frame.kind===k)
          return <label key={i}>{i?"Right":"Left"}
            <select aria-label={i?"Right scene":"Left scene"} value={k} onChange={e=>select(i,e.target.value as Kind)}>
              {Object.entries(labels).map(([key,name])=><option key={key} value={key}>{name}</option>)}
            </select>
            {f&&<><b>{displayDate(f.date)}</b><small title={f.dataset+"/"+f.scene}>{sensor(f)}</small></>}
          </label>
        })}</div>
        {!catalog?<p>Loading satellite imagery…</p>:broken || frames.length!==2?
        <p role="alert">Comparison unavailable. Both dates need clear satellite coverage and a local image cache.</p>:frames[0].name===frames[1].name?
        <p role="alert">Both options use the same scene. Choose a different date.</p>:<>
        <div className="swipe" key={id+pair.join()}>
          {frames.map((f,i)=><img key={f.name} src={"/change/"+f.name} onError={()=>fail(true)} alt={item.location+" satellite image from "+f.date} style={i?{clipPath:"inset(0 0 0 "+split+"%)"}:{}}/>)}
          <i style={{left:split+"%"}}/>
          <input aria-valuetext={split+"% "+labels[pair[0]]} aria-label="Compare satellite images" type="range" value={split} onChange={e=>move(+e.target.value)}/>
        </div>
        <p>Drag the divider to compare. North is up.</p>
        <small>Cached via Google Earth Engine{frames.some(f=>f.dataset.startsWith("LANDSAT"))?" · USGS Landsat":""}{frames.some(f=>f.dataset.startsWith("COPERNICUS"))?" · Contains modified Copernicus Sentinel data ("+[...new Set(frames.filter(f=>f.dataset.startsWith("COPERNICUS")).map(f=>f.date.slice(0,4)))].join(", ")+")":""}</small>
      </>}</div>
    </div>}
  </section>
}
