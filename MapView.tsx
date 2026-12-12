import {useEffect,useRef,useState} from "react"
import maplibregl from "maplibre-gl"
import {feature} from "topojson-client"
import type {Topology,GeometryCollection} from "topojson-specification"
import atlas from "world-atlas/countries-110m.json"
import "maplibre-gl/dist/maplibre-gl.css"
import type {Photo} from "./archive"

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
    const observer=new ResizeObserver(()=>{if(host.current?.offsetWidth)m.resize()})
    observer.observe(host.current!)
    return ()=>{observer.disconnect();m.remove()}
  },[onMove])
  function loadStyle(name:string){
    setBase(name)
    setFailed(false)
    map.current?.setStyle(styles[name],{diff:false})
  }
  function fit(){
    if(rows.length) map.current?.fitBounds(rows.reduce((b,p)=>b.extend([p.lon,p.lat]),new maplibregl.LngLatBounds()),{padding:45,maxZoom:6,duration:0})
    else onMove(null)
  }
  useEffect(()=>{
    rows.forEach(p=>{
      const el=document.createElement("button")
      el.className="pin"; el.title=p.title; el.setAttribute("aria-label",p.title)
      el.onclick=()=>onPick(p.id)
      markers.current.set(p.id,new maplibregl.Marker({element:el}).setLngLat([p.lon,p.lat]).addTo(map.current!))
    })
    fit()
    return ()=>{markers.current.forEach(m=>m.remove());markers.current.clear()}
  },[rows,onPick])
  useEffect(()=>markers.current.forEach((m,id)=>m.getElement().setAttribute("aria-pressed",String(id===selected))),[rows,selected])
  return <><div className="map" ref={host}/><div className="basemap">
    {Object.keys(styles).length>1 && <select aria-label="Basemap" value={base} onChange={e=>loadStyle(e.target.value)}>
      {Object.keys(styles).map(name=><option key={name}>{name}</option>)}
    </select>}
    {failed && <button onClick={()=>loadStyle(base)}>Tile error. Retry</button>}
  </div><button className="reset" onClick={fit}>Show all locations</button></>
}
