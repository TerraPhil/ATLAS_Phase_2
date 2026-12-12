import {useEffect,useMemo,useRef,useState,lazy,Suspense} from "react"
import {createRoot} from "react-dom/client"
import {loadArchive,search,keys,facets,type Photo,type Filters} from "./archive"
import type {Bounds} from "./MapView"
import "./style.css"

const MapView=lazy(()=>import("./MapView"))
const source=(import.meta as ImportMeta & {env:Record<string,string>}).env.VITE_ARCHIVE_URL || "/demo/photos.json"
const info={
  "Satellite Imagery Time Machine":"Satellite comparison is planned for a future release. No Earth Engine imagery is connected.",
  "ATLAS Stories":"Curated photo essays are planned for a future release.",
  "About ATLAS":"Browse George Steinmetz’s aerial photography by place, subject and date. This demo searches catalog text. Camera positions are approximate and may differ from the subject.",
  "Terms of Service":"Demo only. All photographs © George Steinmetz. No reproduction rights are granted. Full terms are pending."
}
function Viewer({photo}:{photo:Photo}){
  const frame=useRef<HTMLDivElement>(null)
  const [fit,setFit]=useState(false)
  const [zoom,setZoom]=useState(1)
  const [origin,setOrigin]=useState("center")
  return <div className="viewer" ref={frame}>
    <img src={photo.image} alt={photo.caption} style={{objectFit:fit?"contain":"cover",transform:"scale("+zoom+")",transformOrigin:origin}}
      onPointerMove={e=>{
        const b=frame.current!.getBoundingClientRect()
        if(zoom>1)setOrigin((e.clientX-b.x)/b.width*100+"% "+(e.clientY-b.y)/b.height*100+"%")
      }}/>
    <div className="tools">
      <button title="Toggle fullscreen" onClick={()=>document.fullscreenElement?document.exitFullscreen():frame.current?.requestFullscreen?.()}>⛶</button>
      <button title="Fit or fill photograph" onClick={()=>{setFit(!fit);setZoom(1)}}>↔</button>
      <button title="Zoom in" disabled={zoom>=4} onClick={()=>setZoom(zoom+.5)}>+</button>
      <button title="Zoom out" disabled={zoom===1} onClick={()=>setZoom(zoom-.5)}>−</button>
    </div>
    <div className="credit">© george steinmetz<small>all rights reserved</small></div>
  </div>
}
function Archive({rows}:{rows:Photo[]}){
  const [query,setQuery]=useState("")
  const [sort,setSort]=useState("Relevance")
  const [filters,setFilters]=useState<Filters>({})
  const [id,pick]=useState<string|null>(rows[0]?.id)
  const [map,showMap]=useState(false)
  const [bounds,move]=useState<Bounds|null>(null)
  const [message,setMessage]=useState("")
  const gallery=useRef<HTMLDivElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const results=useMemo(()=>search(rows,query,filters,sort),[rows,query,filters,sort])
  const visible=results.filter(p=>!bounds || bounds.contains([p.lon,p.lat]))
  const photo=id===null?undefined:visible.find(p=>p.id===id) || visible[0]
  function reset(){setFilters({});setQuery("");pick(rows[0]?.id);move(null);showMap(false)}
  function popup(title:string){setMessage(title);dialog.current?.showModal()}
  const count=visible.length+(visible.length===1?" photo":" photos")
  return <>
    <header><div className="brand">The George Steinmetz <strong>ATLAS</strong></div>
      <button onClick={()=>{move(null);showMap(false);pick(photo?.id || "")}}>Aerial Photo Archive</button>
      {Object.keys(info).map(k=><button key={k} onClick={()=>popup(k)}>{k}</button>)}
    </header>
    <main>
      <aside>
        <div className="search"><label><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="10" r="7"/><path d="M15 15l7 7"/></svg>
          <input type="search" placeholder="Keywords (e.g., gardens, Asia, solar)" aria-label="Search archive" value={query} onChange={e=>{setQuery(e.target.value);pick("")}}/></label>
          <button title="Refine results" onClick={()=>document.querySelector<HTMLSelectElement>(".filters select")?.focus()}><svg width="22" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="white" strokeWidth="1.6"><path d="M2 5h20M2 12h20M2 19h20"/><circle cx="15" cy="5" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="17" cy="19" r="2"/></svg></button>
        </div>
        <div className="row"><b aria-live="polite">{count}</b><label>Sort: <select value={sort} onChange={e=>setSort(e.target.value)}>{["Relevance","Newest","Oldest"].map(s=><option key={s}>{s}</option>)}</select></label></div>
        {photo?<article>
          <button className="close" title="Clear selection" onClick={()=>{pick(null);showMap(true)}}>×</button>
          <h1>{photo.title}</h1>{photo.location}
          <dl>
            <dt>Image ID</dt><dd>{photo.id}</dd>
            <dt>Date</dt><dd>{new Date(photo.captured+"T00:00:00").toLocaleDateString("en-US",{dateStyle:"long"})}</dd>
            <dt>Location</dt><dd>{photo.location}</dd>
            <dt>Position</dt><dd>Camera GPS · accuracy unknown</dd>
            <dt>Subject</dt><dd>{photo.subjects.join(", ") || "Unlisted"}</dd>
            <dt>Description</dt><dd>{photo.caption}</dd>
            {photo.width && photo.height && <><dt>Dimensions</dt><dd>{photo.width} × {photo.height} ({(photo.width*photo.height/1e6).toFixed(1)} MP)</dd></>}
          </dl>
          <button className="inquire" onClick={()=>popup("Licensing and prints")}>Inquire about licensing or prints <span>→</span></button>
        </article>:<p>{visible.length?"Select a photo or map point.":"No photos in view."} <button onClick={reset}><u>Reset archive</u></button></p>}
      </aside>
      <section className="stage">
        {map && <Suspense fallback={<p>Loading map…</p>}><MapView rows={results} selected={photo?.id} onPick={pick} onMove={move}/></Suspense>}
        {!map && photo && <Viewer key={photo.id} photo={photo}/>}
        {!map && !photo && <button onClick={reset}>No matches · Reset archive</button>}
        <button className="toggle" onClick={()=>{if(map){move(null);pick(photo?.id || "")}showMap(!map)}}>{map?"View photo":"View map"}</button>
      </section>
    </main>
    <footer>
      <section className="filters"><div className="row"><h2>Refine results</h2><button onClick={reset}><u>Clear all</u></button></div>
        {keys.map((k,i)=><label key={k}><span aria-hidden>{["⌖","◎","▦","▤"][i]}</span>
          <select aria-label={k} value={filters[k] || ""} onChange={e=>{setFilters({...filters,[k]:e.target.value});pick("")}}>
            <option value="">{k}</option>{[...new Set(rows.flatMap(facets[k]))].filter(Boolean).sort().map(v=><option key={v}>{v}</option>)}
          </select></label>)}
      </section>
      <section className="results"><div className="galleryHead"><h2>{visible.length} matching {visible.length===1?"photo":"photos"}</h2>
        <button title="Previous thumbnails" onClick={()=>gallery.current?.scrollBy({left:-gallery.current.clientWidth,behavior:"smooth"})}>←</button>
        <button title="Next thumbnails" onClick={()=>gallery.current?.scrollBy({left:gallery.current.clientWidth,behavior:"smooth"})}>→</button></div>
        <div ref={gallery} className="gallery">{visible.map(p=><button key={p.id} aria-pressed={photo===p} onClick={()=>{pick(p.id);if(innerWidth<760)document.querySelector(".stage")?.scrollIntoView()}}>
          <img src={p.thumbnail} alt=""/><b>{p.title}</b><small>{p.location}</small></button>)}</div>
      </section>
    </footer>
    <dialog ref={dialog}><button className="close" aria-label="Close" onClick={()=>dialog.current?.close()}>×</button><h2>{message}</h2>
      {message in info?<p>{info[message as keyof typeof info]}</p>:<><p>{photo?.title} · {photo?.id}</p><p>Demo only. Copy this reference for a licensing request. No inquiry will be sent.</p><input readOnly value={photo?.id || ""} onFocus={e=>e.target.select()}/></>}
    </dialog>
  </>
}
function App(){
  const [rows,setRows]=useState<Photo[]>([])
  const [status,setStatus]=useState("Loading archive…")
  useEffect(()=>{loadArchive(source).then(data=>{setRows(data);setStatus("The archive is empty.")}).catch(()=>setStatus("Archive unavailable. Check the catalog and reload."))},[])
  return rows.length?<Archive rows={rows}/>:<p>{status}</p>
}
createRoot(document.getElementById("root")!).render(<App/>)
