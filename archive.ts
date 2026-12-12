export interface Photo {
  id:string; title:string; location:string; caption:string; captured:string;
  lon:number; lat:number; thumbnail:string; image:string;
  continent:string; subjects:string[]; width?:number; height?:number;
}
export const facets = {
  Continent:(p:Photo)=>[p.continent],
  Country:(p:Photo)=>[p.location.split(", ").at(-1)!],
  Subject:(p:Photo)=>p.subjects,
  Date:(p:Photo)=>[p.captured.slice(0,4)]
}
export type Facet = keyof typeof facets
export type Filters = Partial<Record<Facet,string>>
export const keys = Object.keys(facets) as Facet[]
export async function loadArchive(url:string):Promise<Photo[]> {
  const response = await fetch(url)
  if(!response.ok) throw Error("Archive unavailable")
  const rows:Photo[] = await response.json()
  return rows.map(p=>({...p,title:p.title || p.location, subjects:p.subjects || [],continent:p.continent || ""}))
}
export function search(rows:Photo[],query:string,filters:Filters,sort:string) {
  const terms=query.toLowerCase().trim().split(/\s+/)
  const result=rows.filter(p=>{
    const text=[p.id,p.title,p.location,p.continent,p.captured,p.caption,...p.subjects].join(" ").toLowerCase()
    return terms.every(t=>text.includes(t)) && keys.every(k=>!filters[k] || facets[k](p).includes(filters[k]!))
  })
  if(sort!=="Relevance") result.sort((a,b)=>a.captured.localeCompare(b.captured)*(sort==="Newest"?-1:1))
  return result
}
