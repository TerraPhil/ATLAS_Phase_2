import {Change} from "./Change"
import {useCallback,useEffect,useMemo,useRef,useState,lazy,Suspense} from "react"
import {createRoot} from "react-dom/client"
import {loadArchive,search,keys,facets,type Photo,type Filters} from "./archive"
import type {Bounds,MapCamera} from "./MapView"
import "./style.css"

const MapView=lazy(()=>import("./MapView"))
const source=(import.meta as ImportMeta & {env:Record<string,string>}).env.VITE_ARCHIVE_URL || "/demo/photos.json"
const info={
  "Satellite Imagery Time Machine":"",
  "About ATLAS":"Browse George Steinmetz’s aerial photography by place, subject and date. This demo searches catalog text. Camera positions are approximate and may differ from the subject.",
  "Terms of Service":"Demo only. All photographs © George Steinmetz. No reproduction rights are granted. Full terms are pending."
}
function Licensing({photo}:{photo:Photo}){
  const [status,setStatus]=useState("Copy image ID")
  const field=useRef<HTMLInputElement>(null)
  async function copy(){
    setStatus("Copying…")
    try{
      await navigator.clipboard.writeText(photo.id)
      setStatus("Copied")
    }catch{
      field.current?.select()
      setStatus("Copy manually")
    }
  }
  return <>
    <p>{photo.title}</p>
    <input ref={field} aria-label="Image ID" readOnly value={photo.id} onFocus={e=>e.target.select()}/>
    <p>Include this ID in your licensing request. This demo sends no inquiry.</p>
    <button className="inquire copy" data-success={status==="Copied"} onClick={copy} disabled={status==="Copying…"} aria-live="polite">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M8 8h12v13H8z M5 16H3V3h12v2"/><path d="M3 12l6 6L21 5"/>
      </svg>{status}
    </button>
    {status==="Copy manually" && <p role="alert">Clipboard unavailable. Copy the selected ID from the field above.</p>}
  </>
}
function Viewer({photo}:{photo:Photo}){
  const frame=useRef<HTMLDivElement>(null)
  const [state,setState]=useState("loading")
  const [attempt,retry]=useState(0)
  const [fit,setFit]=useState(false)
  const [zoom,setZoom]=useState(1)
  const [origin,setOrigin]=useState("center")
  return <div className="viewer" ref={frame}>
    {state==="loading" && <p className="imageStatus" role="status">Loading photograph…</p>}
    {state==="failed" && <div className="imageStatus" role="alert">Photograph unavailable. <button onClick={()=>{setState("loading");retry(attempt+1)}}><u>Retry</u></button></div>}
    <img key={attempt} hidden={state!=="ready"} onLoad={()=>setState("ready")} onError={()=>setState("failed")} src={photo.image} alt={photo.caption} style={{objectFit:fit?"contain":"cover",transform:"scale("+zoom+")",transformOrigin:origin}}
      onPointerMove={e=>{
        const b=frame.current!.getBoundingClientRect()
        if(zoom>1)setOrigin((e.clientX-b.x)/b.width*100+"% "+(e.clientY-b.y)/b.height*100+"%")
      }}/>
    {state==="ready" && <div className="tools">
      <button aria-label="Toggle fullscreen" title="Toggle fullscreen" onClick={()=>document.fullscreenElement?document.exitFullscreen():frame.current?.requestFullscreen?.()}>⛶</button>
      <button aria-label="Fit or fill photograph" title="Fit or fill photograph" onClick={()=>{setFit(!fit);setZoom(1)}}>↔</button>
      <button aria-label="Zoom in" title="Zoom in" disabled={zoom>=4} onClick={()=>setZoom(zoom+.5)}>+</button>
      <button aria-label="Zoom out" title="Zoom out" disabled={zoom===1} onClick={()=>setZoom(zoom-.5)}>−</button>
    </div>}
    <div className="credit">© george steinmetz<small>all rights reserved</small></div>
  </div>
}
function Archive({rows,arcgisKey}:{rows:Photo[],arcgisKey:string}){
  const [query,setQuery]=useState("")
  const [sort,setSort]=useState("Relevance")
  const [filters,setFilters]=useState<Filters>({})
  const [id,pick]=useState<string|null>(rows[0]?.id)
  const [map,showMap]=useState(true)
  const [bounds,move]=useState<Bounds|null>(null)
  const camera=useRef<MapCamera>()
  const rememberCamera=useCallback((value:MapCamera)=>{camera.current=value},[])
  const [message,setMessage]=useState("")
  const gallery=useRef<HTMLDivElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const results=useMemo(()=>search(rows,query,filters,sort),[rows,query,filters,sort])
  const visible=results.filter(p=>!bounds || bounds.contains([p.lon,p.lat]))
  const photo=id===null?undefined:visible.find(p=>p.id===id) || visible[0]
  const [edges,setEdges]=useState({start:true,end:true})
  useEffect(()=>{
    const strip=gallery.current!
    function measure(){
      const start=strip.scrollLeft<=1
      const end=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-1
      setEdges(old=>old.start===start && old.end===end?old:{start,end})
    }
    const observer=new ResizeObserver(measure)
    observer.observe(strip)
    strip.addEventListener("scroll",measure)
    measure()
    return ()=>{observer.disconnect();strip.removeEventListener("scroll",measure)}
  },[visible.length])
  useEffect(()=>{
    const strip=gallery.current!
    const selected=strip.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
    if(!selected)return
    const card=selected.getBoundingClientRect()
    const area=strip.getBoundingClientRect()
    if(card.left<area.left || card.right>area.right){
      strip.scrollBy({left:card.left-area.left-4,behavior:"instant"})
    }
  },[photo?.id,results,visible.length])
  function page(direction:number){
    const strip=gallery.current!
    strip.scrollBy({left:direction*strip.clientWidth})
  }
  function reset(){setFilters({});setQuery("");pick(rows[0]?.id);camera.current=undefined;move(null);showMap(false)}
  function popup(title:string){setMessage(title);dialog.current?.showModal()}
  const count=visible.length+(visible.length===1?" photo":" photos")
  return <>
    <header><div className="brand">The George Steinmetz <strong>ATLAS</strong></div>
      <button onClick={()=>{showMap(false);pick(photo?.id || "")}}>Aerial Photo Archive</button>
      {Object.keys(info).map(k=><button key={k} onClick={()=>popup(k)}>{k}</button>)}
    </header>
    <main>
      <aside>
        <div className="search"><label><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="10" r="7"/><path d="M15 15l7 7"/></svg>
          <input type="search" placeholder="Keywords (e.g., gardens, Asia, solar)" aria-label="Search archive" value={query} onChange={e=>{setQuery(e.target.value);pick("")}}/></label>
          <button aria-label="Refine results" title="Refine results" onClick={()=>document.querySelector<HTMLSelectElement>(".filters select")?.focus()}><svg width="22" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="white" strokeWidth="1.6"><path d="M2 5h20M2 12h20M2 19h20"/><circle cx="15" cy="5" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="17" cy="19" r="2"/></svg></button>
        </div>
        <div className="row"><b aria-live="polite">{count}</b><label>Sort: <select value={sort} onChange={e=>setSort(e.target.value)}>{["Relevance","Newest","Oldest"].map(s=><option key={s}>{s}</option>)}</select></label></div>
        {photo?<article>
          <button className="close" aria-label="Clear selection" title="Clear selection" onClick={()=>{pick(null);showMap(true)}}>×</button>
          <h1>{photo.title}</h1>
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
        {map && <Suspense fallback={<p>Loading map…</p>}><MapView rows={results} selected={photo?.id} arcgisKey={arcgisKey} initialCamera={camera.current} onCamera={rememberCamera} onPick={pick} onMove={move}/></Suspense>}
        {!map && photo && <Viewer key={photo.id} photo={photo}/>}
        {!map && !photo && <button onClick={reset}>No matches · Reset archive</button>}
        <button className="toggle" onClick={()=>{if(map)pick(photo?.id || "");showMap(!map)}}>{map?"View photo":"View map"}</button>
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
        <button aria-label="Previous thumbnails" title="Previous thumbnails" disabled={edges.start} onClick={()=>page(-1)}>←</button>
        <button aria-label="Next thumbnails" title="Next thumbnails" disabled={edges.end} onClick={()=>page(1)}>→</button></div>
        <div ref={gallery} className="gallery">{visible.map(p=><button key={p.id} aria-pressed={photo===p} onClick={()=>{pick(p.id);if(innerWidth<760)document.querySelector(".stage")?.scrollIntoView()}}>
          <img src={p.thumbnail} alt="" loading="lazy" decoding="async"/><b>{p.title}</b><small>{p.location}</small></button>)}</div>
      </section>
    </footer>
    <dialog aria-labelledby="dialogTitle" ref={dialog} onClose={()=>setMessage("")} className={message==="Satellite Imagery Time Machine"?"time":""}><button className="close" aria-label="Close" onClick={()=>dialog.current?.close()}>×</button><h2 id="dialogTitle">{message}</h2>
      {message==="Satellite Imagery Time Machine"?<Change rows={rows}/>:message in info?<p>{info[message as keyof typeof info]}</p>:photo && message==="Licensing and prints" && <Licensing key={photo.id} photo={photo}/>}
    </dialog>
  </>
}
function App(){
  const [rows,setRows]=useState<Photo[]>([])
  const [arcgisKey,setArcgisKey]=useState("")
  const [status,setStatus]=useState("Loading archive…")
  useEffect(()=>{
    const config:Promise<{arcgisKey?:string}>=fetch("/api/map-config").then(r=>r.ok?r.json():{}).catch(()=>({}))
    Promise.all([loadArchive(source),config]).then(([data,settings])=>{
      setArcgisKey(typeof settings.arcgisKey==="string"?settings.arcgisKey:"")
      setRows(data);setStatus("The archive is empty.")
    }).catch(()=>setStatus("Archive unavailable. Check the catalog and reload."))
  },[])
  return rows.length?<Archive rows={rows} arcgisKey={arcgisKey}/>:<p>{status}</p>
}
createRoot(document.getElementById("root")!).render(<App/>)
