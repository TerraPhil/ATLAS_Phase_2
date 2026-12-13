import {useEffect,useRef,useState} from "react"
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
const styles:Record<string,string|maplibregl.StyleSpecification>={
  "Streets":"https://tiles.openfreemap.org/styles/positron"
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
export type Bounds=maplibregl.LngLatBounds
type Props={rows:Photo[],selected?:string,onPick:(id:string)=>void,onMove:(bounds:Bounds|null)=>void}
export default function MapView({rows,selected,onPick,onMove}:Props){
  const [base,setBase]=useState("Streets")
  const [failed,setFailed]=useState(false)
  const [group,setGroup]=useState<Photo[]>([])
  const host=useRef<HTMLDivElement>(null)
  const map=useRef<maplibregl.Map>()
  const markers=useRef(new Map<string,maplibregl.Marker>())
  useEffect(()=>{
    const m=new maplibregl.Map({container:host.current!,renderWorldCopies:false,
      attributionControl:false,style:styles.Streets})
    map.current=m
    m.on("error",()=>setFailed(true))
    m.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-right")
    m.addControl(new maplibregl.AttributionControl({compact:false}),"bottom-left")
    m.on("moveend",()=>onMove(m.getBounds()))
    m.on("movestart",()=>setGroup([]))
    const observer=new ResizeObserver(()=>{if(host.current?.offsetWidth)m.resize()})
    observer.observe(host.current!)
    return ()=>{observer.disconnect();markers.current.forEach(marker=>marker.remove());markers.current.clear();m.remove();map.current=undefined}
  },[onMove])
  function loadStyle(name:string){
    setBase(name)
    setFailed(false)
    map.current?.setStyle(styles[name],{diff:false})
  }
  function fit(){
    const valid=rows.filter(p=>Number.isFinite(p.lon)&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90)
    if(valid.length) map.current?.fitBounds(valid.reduce((b,p)=>b.extend([p.lon,p.lat]),new maplibregl.LngLatBounds()),{padding:45,maxZoom:6,duration:0})
    else onMove(null)
  }
  useEffect(()=>{setGroup([]);fit()},[rows,onMove])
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
    {Object.keys(styles).length>1 && <select aria-label="Basemap" value={base} onChange={e=>loadStyle(e.target.value)}>
      {Object.keys(styles).map(name=><option key={name}>{name}</option>)}
    </select>}
    {failed && <button onClick={()=>loadStyle(base)}>Tile error. Retry</button>}
  </div><button className="reset" onClick={fit}>Show all locations</button>
    {group.length>0 && <section className="clusterGallery" aria-label="Photos at this location" onKeyDown={e=>{if(e.key==="Escape")setGroup([])}}>
      <div className="clusterHead"><b>{group.length} photos at this location</b><button aria-label="Close photo cluster" onClick={()=>setGroup([])}>×</button></div>
      <div className="clusterList">{group.map(p=><button key={p.id} aria-pressed={selected===p.id} onClick={()=>{onPick(p.id);setGroup([])}}>
        <img src={p.thumbnail} alt="" loading="lazy" decoding="async"/><span>{p.title}</span>
      </button>)}</div>
    </section>}
  </>
}
