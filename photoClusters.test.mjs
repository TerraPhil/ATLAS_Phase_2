import test from 'node:test'
import assert from 'node:assert/strict'
import {clusterPhotos} from './photoClusters.ts'
const point=(id,x,y)=>({photo:{id},x,y})
const ids=clusters=>clusters.map(c=>c.members.map(p=>p.id))
test('nearby points cluster across cell boundaries; distant points remain separate',()=>{
  assert.deepEqual(ids(clusterPhotos([point('a',75,20),point('b',80,20),point('c',200,20)])),[['a','b'],['c']])
})
test('zooming in splits a cluster and zooming out merges it',()=>{
  const points=[point('a',0,0),point('b',40,0)]
  assert.equal(clusterPhotos(points).length,1)
  assert.equal(clusterPhotos(points.map(p=>({...p,x:p.x*3}))).length,2)
  assert.equal(clusterPhotos(points).length,1)
})
test('identical positions retain every photo and a stable representative',()=>{
  const points=[point('c',20,20),point('a',20,20),point('b',20,20)]
  assert.deepEqual(ids(clusterPhotos(points)),[['a','b','c']])
  assert.deepEqual(ids(clusterPhotos(points.reverse())),[['a','b','c']])
})
test('filtered input cannot leak excluded members',()=>{
  assert.deepEqual(ids(clusterPhotos([point('b',20,20)])),[['b']])
})
test('thousands of points are assigned once',()=>{
  const points=Array.from({length:10000},(_,i)=>point(String(i),i%1000,Math.floor(i/1000)*80))
  const members=clusterPhotos(points).flatMap(c=>c.members)
  assert.equal(members.length,points.length)
  assert.equal(new Set(members.map(p=>p.id)).size,points.length)
})
