import {useEffect,useMemo,useRef,useState} from "react"
import maplibregl from "maplibre-gl"
import {feature} from "topojson-client"
import type {Topology,GeometryCollection} from "topojson-specification"
import atlas from "world-atlas/countries-110m.json"
import "maplibre-gl/dist/maplibre-gl.css"
import type {Photo} from "./archive"
import {clusterPhotos,CLUSTER_RADIUS} from "./photoClusters"

const world=atlas as unknown as Topology<{countries:GeometryCollection}>
const land=feature(world,world.objects.countries)
const overlayBackground:maplibregl.StyleSpecification={version:8,sources:{land:{type:"geojson",data:land,attribution:"Natural Earth · public domain"}},
      layers:[{id:"sea",type:"background",paint:{"background-color":"#dae6eb"}},
      {id:"land",type:"fill",source:"land",paint:{"fill-color":"#f8f7f2","fill-outline-color":"#bbb"}}]}
const env=(import.meta as ImportMeta & {env:Record<string,string>}).env
const openStreets="https://tiles.openfreemap.org/styles/positron"
// Keep the OpenFreeMap integration available for future demos.
const enableOpenFreeMap=false
const outdoor="Default"
const esriStyles=new Set(["Imagery","Light Gray Canvas","Dark Gray Canvas",outdoor])
function makeStyles(arcgisKey:string){
const arcgisStyle=(name:string)=>`https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles/arcgis/${name}?token=${encodeURIComponent(arcgisKey)}`
const styles:Record<string,string|maplibregl.StyleSpecification>={
  "Streets · OpenFreeMap":openStreets
}
if(arcgisKey){
  styles[outdoor]=arcgisStyle("outdoor")
  styles["Imagery"]=arcgisStyle("imagery")
  styles["Light Gray Canvas"]=arcgisStyle("light-gray")
  styles["Dark Gray Canvas"]=arcgisStyle("dark-gray")
}
if(env.VITE_MARTIN_TILEJSON && env.VITE_MARTIN_LAYER && env.VITE_MARTIN_CREDIT){
  const source={source:"martin","source-layer":env.VITE_MARTIN_LAYER}
  styles["Vector overlay"]={...overlayBackground,sources:{...overlayBackground.sources,
    martin:{type:"vector",url:env.VITE_MARTIN_TILEJSON,attribution:env.VITE_MARTIN_CREDIT}},
    layers:[...overlayBackground.layers,
      {id:"areas",type:"fill",...source,filter:["==","$type","Polygon"],paint:{"fill-color":"#207895","fill-opacity":0.35}},
      {id:"lines",type:"line",...source,filter:["!=","$type","Point"],paint:{"line-color":"#155b78","line-width":2}},
      {id:"points",type:"circle",...source,filter:["==","$type","Point"],paint:{"circle-color":"#155b78","circle-radius":4}}]}
}
if(env.VITE_TITILER_XYZ && env.VITE_TITILER_CREDIT){
  styles["Imagery"]={...overlayBackground,sources:{...overlayBackground.sources,
    imagery:{type:"raster",tiles:[env.VITE_TITILER_XYZ],tileSize:256,attribution:env.VITE_TITILER_CREDIT}},
    layers:[...overlayBackground.layers,{id:"imagery",type:"raster",source:"imagery"}]}
}
return styles
}
export type Bounds=maplibregl.LngLatBounds
export type MapCamera={center:[number,number],zoom:number,bearing:number,pitch:number}
type Props={rows:Photo[],selected?:string,arcgisKey:string,initialCamera?:MapCamera,onCamera:(camera:MapCamera)=>void,onPick:(id:string)=>void,onMove:(bounds:Bounds|null)=>void}
export default function MapView({rows,selected,arcgisKey,initialCamera,onCamera,onPick,onMove}:Props){
  const styles=useMemo(()=>makeStyles(arcgisKey),[arcgisKey])
  const [base,setBase]=useState(outdoor)
  const [warning,setWarning]=useState("")
  const [group,setGroup]=useState<Photo[]>([])
  const host=useRef<HTMLDivElement>(null)
  const map=useRef<maplibregl.Map>()
  const restored=useRef(initialCamera)
  const firstFit=useRef(true)
  const request=useRef<AbortController>()
  const attribution=useRef<maplibregl.AttributionControl>()
  const markers=useRef(new Map<string,maplibregl.Marker>())
  useEffect(()=>{
    const m=new maplibregl.Map({container:host.current!,renderWorldCopies:false,
      attributionControl:false,style:overlayBackground,...restored.current})
    map.current=m
    m.on("error",(event)=>{
      const error=event.error as Error & {status?:number}
      // A missing tile or label is common at some zoom levels. Keep the style.
      if(error.name!=="AbortError" && error.status!==404 && error.status!==204){
        setWarning("Some map details could not load")
      }
    })
    m.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-right")
    setAttribution(m,false)
    function remember(){
      const center=m.getCenter()
      onCamera({center:[center.lng,center.lat],zoom:m.getZoom(),bearing:m.getBearing(),pitch:m.getPitch()})
    }
    function saveCamera(){
      remember()
      onMove(m.getBounds())
    }
    m.on("move",remember)
    m.on("moveend",saveCamera)
    if(restored.current)saveCamera()
    m.on("movestart",()=>setGroup([]))
    const observer=new ResizeObserver(()=>{if(host.current?.offsetWidth)m.resize()})
    observer.observe(host.current!)
    return ()=>{request.current?.abort();observer.disconnect();markers.current.forEach(marker=>marker.remove());markers.current.clear();m.remove();map.current=undefined;attribution.current=undefined}
  },[onMove,onCamera])
  function setAttribution(m:maplibregl.Map,esri:boolean){
    if(attribution.current) m.removeControl(attribution.current)
    attribution.current=new maplibregl.AttributionControl({compact:false,
      customAttribution:esri?"Esri, TomTom, Garmin, FAO, NOAA, USGS, OpenStreetMap contributors, GIS User Community":undefined})
    m.addControl(attribution.current,"bottom-left")
  }
  async function loadStyle(name:string){
    setBase(name)
    setWarning("")
    request.current?.abort()
    const controller=new AbortController()
    request.current=controller
    const m=map.current
    if(!m)return
    async function resolveStyle(style:string|maplibregl.StyleSpecification){
      if(typeof style!=="string")return style
      const response=await fetch(style,{signal:controller.signal})
      if(!response.ok)throw new Error("HTTP "+response.status)
      const data=await response.json()
      if(data.version!==8 || !Array.isArray(data.layers))throw new Error("Invalid style")
      return data as maplibregl.StyleSpecification
    }
    let style:maplibregl.StyleSpecification
    let active=name
    let reason="network or style error"
    try{
      if(!styles[name])throw new Error("Style not configured")
      style=await resolveStyle(styles[name])
    }catch(error){
      if(controller.signal.aborted)return
      if(error instanceof Error && /^HTTP \d{3}$/.test(error.message))reason=error.message
      active="Streets · OpenFreeMap"
      try{
        if(!enableOpenFreeMap || name===active)throw new Error("OpenFreeMap unavailable")
        style=await resolveStyle(openStreets)
      }catch{
        if(controller.signal.aborted)return
        style=overlayBackground
        active="Offline"
      }
    }
    if(controller.signal.aborted || map.current!==m)return
    setAttribution(m,esriStyles.has(active))
    m.setStyle(style,{diff:false})
    if(active!==name){
      setWarning((!arcgisKey && esriStyles.has(name)?"ArcGIS key not configured":active==="Offline"?"Using offline outlines":"Using OpenFreeMap")+" · "+reason)
    }
  }
  useEffect(()=>{void loadStyle(outdoor)},[styles,onMove])
  function fit(){
    const valid=rows.filter(p=>Number.isFinite(p.lon)&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90)
    if(valid.length) map.current?.fitBounds(valid.reduce((b,p)=>b.extend([p.lon,p.lat]),new maplibregl.LngLatBounds()),{padding:45,maxZoom:6,duration:0})
    else onMove(null)
  }
  useEffect(()=>{
    setGroup([])
    if(firstFit.current){firstFit.current=false;if(restored.current)return}
    fit()
  },[rows,onMove])
  useEffect(()=>{
    const m=map.current!
    let frame=0
    function draw(){
      frame=0
      const canvas=m.getCanvas()
      const width=canvas.clientWidth,height=canvas.clientHeight
      const points=rows.flatMap(photo=>{
        if(!Number.isFinite(photo.lon)||!Number.isFinite(photo.lat)||Math.abs(photo.lat)>90)return []
        const {x,y}=m.project([photo.lon,photo.lat])
        return x>=0&&x<=width&&y>=0&&y<=height?[{photo,x,y}]:[]
      })
      const current=new Set<string>()
      for(const {anchor,members} of clusterPhotos(points,CLUSTER_RADIUS)){
        const id=anchor.photo.id
        current.add(id)
        const active=members.find(p=>p.id===selected)
        const cover=active||anchor.photo
        const multiple=members.length>1
        let marker=markers.current.get(id)
        if(!marker){
          const el=document.createElement("button")
          el.type="button"
          el.className="photoMarker"
          const tile=document.createElement("span")
          tile.className="markerTile"
          const fallback=document.createElement("span")
          fallback.className="markerFallback";fallback.textContent="▧";fallback.setAttribute("aria-hidden","true")
          const img=document.createElement("img")
          img.alt="";img.loading="lazy";img.decoding="async"
          img.onerror=()=>{img.hidden=true}
          tile.append(fallback,img)
          const count=document.createElement("span")
          count.className="markerCount";count.setAttribute("aria-hidden","true")
          el.append(tile,count)
          marker=new maplibregl.Marker({element:el}).setLngLat([anchor.photo.lon,anchor.photo.lat]).addTo(m)
          markers.current.set(id,marker)
        }
        const el=marker.getElement()
        const img=el.querySelector("img")!
        if(img.getAttribute("src")!==cover.thumbnail){img.hidden=false;img.src=cover.thumbnail}
        const count=el.querySelector<HTMLElement>(".markerCount")!
        count.hidden=!multiple;count.textContent=String(members.length)
        el.classList.toggle("isCluster",multiple)
        el.setAttribute("aria-pressed",String(Boolean(active)))
        el.style.zIndex=active?"2":"1"
        el.title=multiple?members.length+" photos":cover.title
        el.setAttribute("aria-label",multiple?members.length+" photos, select to explore":cover.title)
        marker.setLngLat([anchor.photo.lon,anchor.photo.lat])
        el.onclick=e=>{
          e.stopPropagation()
          if(!multiple){setGroup([]);onPick(cover.id);return}
          const coincident=members.every(p=>p.lon===anchor.photo.lon&&p.lat===anchor.photo.lat)
          if(coincident||m.getZoom()>=m.getMaxZoom()-.1){setGroup(members);return}
          m.easeTo({center:[anchor.photo.lon,anchor.photo.lat],zoom:Math.min(m.getMaxZoom(),m.getZoom()+2),
            duration:window.matchMedia("(prefers-reduced-motion: reduce)").matches?0:350})
        }
      }
      markers.current.forEach((marker,id)=>{if(!current.has(id)){marker.remove();markers.current.delete(id)}})
    }
    function schedule(){if(!frame)frame=requestAnimationFrame(draw)}
    m.on("move",schedule)
    m.on("resize",schedule)
    m.on("moveend",schedule)
    schedule()
    return ()=>{m.off("move",schedule);m.off("resize",schedule);m.off("moveend",schedule);cancelAnimationFrame(frame)}
  },[rows,selected,onPick])
  return <><div className="map" ref={host}/><div className="basemap">
    {Object.keys(styles).some(name=>enableOpenFreeMap || name!=="Streets · OpenFreeMap") && <select aria-label="Basemap" value={base} onChange={e=>loadStyle(e.target.value)}>
      {Object.keys(styles).filter(name=>enableOpenFreeMap || name!=="Streets · OpenFreeMap").map(name=><option key={name}>{name}</option>)}
    </select>}
    {warning && <button onClick={()=>void loadStyle(base)}>{warning} · Retry</button>}
  </div><button className="reset" onClick={fit}>Show all locations</button>
    {group.length>0 && <section className="clusterGallery" aria-label="Photos at this location" onKeyDown={e=>{if(e.key==="Escape")setGroup([])}}>
      <div className="clusterHead"><b>{group.length} photos at this location</b><button aria-label="Close photo cluster" onClick={()=>setGroup([])}>×</button></div>
      <div className="clusterList">{group.map(p=><button key={p.id} aria-pressed={selected===p.id} onClick={()=>{onPick(p.id);setGroup([])}}>
        <img src={p.thumbnail} alt="" loading="lazy" decoding="async"/><span>{p.title}</span>
      </button>)}</div>
    </section>}
  </>
}
