export type ProjectedPhoto<T> = {photo:T;x:number;y:number}
export type PhotoCluster<T> = {anchor:ProjectedPhoto<T>;members:T[]}
export const CLUSTER_RADIUS = 76

// Stable, screen-space greedy clustering with a spatial hash of representatives.
// Each member is within radius of its anchor, rather than chaining distant points.
export function clusterPhotos<T extends {id:string}>(points:ProjectedPhoto<T>[],radius=CLUSTER_RADIUS):PhotoCluster<T>[] {
  const cells=new Map<string,PhotoCluster<T>[]>()
  const clusters:PhotoCluster<T>[]=[]
  const sorted=[...points].sort((a,b)=>a.photo.id<b.photo.id?-1:a.photo.id>b.photo.id?1:0)
  for(const point of sorted){
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y))continue
    const cx=Math.floor(point.x/radius),cy=Math.floor(point.y/radius)
    let nearest:PhotoCluster<T>|undefined
    let distance=radius*radius
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      for(const cluster of cells.get(`${cx+dx},${cy+dy}`)||[]){
        const d=(point.x-cluster.anchor.x)**2+(point.y-cluster.anchor.y)**2
        if(d<=distance){nearest=cluster;distance=d}
      }
    }
    if(nearest){nearest.members.push(point.photo);continue}
    const cluster={anchor:point,members:[point.photo]}
    clusters.push(cluster)
    const key=`${cx},${cy}`
    const cell=cells.get(key)||[]
    cell.push(cluster);cells.set(key,cell)
  }
  return clusters
}
