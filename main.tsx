import React, {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import maplibregl from "maplibre-gl";
import {feature} from "topojson-client";
import type {Topology, GeometryCollection} from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";

type Photo = {id:string; location:string; caption:string; captured:string; lon:number; lat:number; thumbnail:string; image:string};
const world = atlas as unknown as Topology<{countries: GeometryCollection}>;
const countries = feature(world,world.objects.countries);

function Archive({photos}:{photos:Photo[]}) {
  const host = useRef<HTMLDivElement>(null);
  const markers = useRef(new Map<string,HTMLButtonElement>());
  const map = useRef<maplibregl.Map|null>(null);
  const [selected,select] = useState<Photo|null>(photos[0]);
  const [visible,setVisible] = useState(photos);
  const bounds = () => photos.reduce((b,p)=>b.extend([p.lon,p.lat]),new maplibregl.LngLatBounds());
  useEffect(()=>{
    const m = new maplibregl.Map({container:host.current!,bounds:bounds(),fitBoundsOptions:{padding:48,maxZoom:5},
      renderWorldCopies:false, attributionControl:false, style:{version:8,sources:{land:{type:"geojson",data:countries}},
      layers:[{id:"sea",type:"background",paint:{"background-color":"#25363c"}},
        {id:"land",type:"fill",source:"land",paint:{"fill-color":"#51615f","fill-outline-color":"#83908a"}}]}});
    map.current=m;
    m.addControl(new maplibregl.NavigationControl({showCompass:false}));
    m.addControl(new maplibregl.AttributionControl({compact:false,customAttribution:"Natural Earth · public domain"}));
    photos.forEach(p=>{
      const el=document.createElement("button");
      el.className="pin"; el.title=p.location; el.setAttribute("aria-label","Map point: "+p.location);
      el.onclick=()=>select(p); markers.current.set(p.id,el);
      new maplibregl.Marker({element:el}).setLngLat([p.lon,p.lat]).addTo(m);
    });
    m.on("moveend",()=>setVisible(photos.filter(p=>m.getBounds().contains([p.lon,p.lat]))));
    const observer=new ResizeObserver(()=>m.resize()); observer.observe(host.current!);
    return ()=>{observer.disconnect();markers.current.clear();m.remove()};
  },[photos]);
  useEffect(()=>{markers.current.forEach((el,id)=>el.setAttribute("aria-pressed",String(selected?.id===id)))},[selected]);
  return <><header><b>ATLAS</b><span>The George Steinmetz Archive</span></header><main><aside>
    {selected ? <article aria-live="polite"><img className="hero" src={selected.image} alt={selected.location}/>
      <div className="details"><small>{selected.captured} · GEORGE STEINMETZ</small><button className="close" aria-label="Clear selection" onClick={()=>select(null)}>×</button>
      <h1>{selected.location}</h1><p>{selected.caption}</p><footer>Camera GPS · {selected.lat.toFixed(4)}°, {selected.lon.toFixed(4)}°<br/>Accuracy unreported · {selected.id}</footer></div></article>
      : <p className="details">Select a photograph or map point.</p>}
    <section><h2>Photographs in view <small>{visible.length} / {photos.length}</small></h2><div className="gallery">{visible.map(p=><button key={p.id} aria-pressed={p.id===selected?.id} onClick={()=>select(p)}>
      <img src={p.thumbnail} alt=""/><span>{p.location}</span></button>)}</div></section></aside>
    <div className="mapwrap"><div ref={host} className="map"/><button className="reset" onClick={()=>map.current?.fitBounds(bounds(),{padding:48,maxZoom:5})}>Show all locations</button></div></main></>
}
function App(){
  const [photos,setPhotos]=useState<Photo[]>([]);
  const [message,setMessage]=useState("Loading photographs…");
  useEffect(()=>{fetch("/api/photos").then(r=>{if(!r.ok)throw Error();return r.json()}).then(rows=>{setPhotos(rows);setMessage("No photographs loaded.")}).catch(()=>setMessage("The archive could not load. Refresh to retry."))},[]);
  return photos.length?<Archive photos={photos}/>:<p>{message}</p>
}
createRoot(document.getElementById("root")!).render(<App/>);
