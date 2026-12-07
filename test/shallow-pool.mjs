import assert from 'node:assert/strict';
import {bankSurface,nearPool,placePool,poolEntry,poolGeometry,poolGridSize,readPool} from '../source/shallow-pool.js';
import {soilLevel} from '../source/editor-soil.js';
import {createLooseSoil} from '../source/loose-soil.js';

const bed=()=>.32;
const pool=placePool(0,0,bed);
assert.deepEqual(readPool(pool),pool);
assert.equal(readPool({x:5,z:0,level:1}),null);
assert.equal(readPool(undefined),null);
assert.ok(nearPool(pool,0,0) && !nearPool(pool,1,1));
assert.ok(placePool(0,0,x=>.8+.5*x).level<.8);
const floor=(x,z)=>bankSurface(pool,x,z,bed());
assert.equal(floor(1,1),bed());
const clean=poolGeometry(pool,floor,1.31);
const island=(x,z)=>bankSurface(pool,x,z,.19+soilLevel([[0,0,'shore']],x,z));
const pose=(x,above)=>({x,y:pool.level+above,z:0});
// The ring starts where a glancing fall crossed the surface, between samples.
const drop=poolEntry(pool,floor,1.31,pose(-.08,.03),pose(.12,-.02));
assert.ok(Math.abs(drop.x-.04)<1e-8 && drop.z===0);
assert.equal(poolEntry(pool,floor,1.31,pose(.7,.03),pose(.7,-.02)),null);
assert.equal(poolEntry(pool,island,1.31,pose(0,.03),pose(0,-.02)),null);
assert.equal(poolEntry(pool,floor,1.31,pose(0,-.01),pose(.03,-.02)),null);
assert.equal(poolEntry(pool,floor,1.31,pose(0,-.01),pose(0,.02)),null);
// A chip rolling off an island meets the inner shoreline, even when its
// underside was already below the level of the water over the preceding step.
const roll=poolEntry(pool,island,1.31,pose(.06,-.004),pose(.24,-.008));
assert.ok(roll.x>.06 && roll.x<.24 && island(roll.x,0)<pool.level);
assert.equal(poolEntry(pool,floor,.1,pose(.12,.04),pose(.12,-.02)),null);
const filled=poolGeometry(pool,island,1.31);
// The soil samples the same clipped edge as the water, including dry islands.
// Reusing the grid after filling the basin must erase the previous wet mark.
const moisture=new Uint8Array(poolGridSize**2);
assert.deepEqual(poolGeometry(pool,island,1.31,moisture),filled);
const mid=(moisture.length-1)/2;
assert.equal(moisture[mid],0);
assert.equal(moisture[mid+10],255);
assert.ok(moisture.some(m=>m>0 && m<255));
poolGeometry(pool,()=>pool.level+.1,1.31,moisture);
assert.ok(moisture.every(m=>m===0));
function area({positions:p}) {
  let a=0;
  for (let i=0;i<p.length;i+=9) {
    assert.ok([p[i+1],p[i+4],p[i+7]].every(y=>y===pool.level));
    a+=Math.abs((p[i+3]-p[i])*(p[i+8]-p[i+2])-(p[i+6]-p[i])*(p[i+5]-p[i+2]))*.5;
  }
  return a;
}
assert.ok(area(filled)>0 && area(filled)<area(clean)*.9);
for (let i=0;i<filled.positions.length;i+=3) assert.ok(Math.hypot(filled.positions[i],filled.positions[i+2])>.08);
assert.equal(poolGeometry(pool,()=>pool.level+.01,1.31).indices.length,0);
// A strip of exposed soil splits the pool. The printed shoreline must follow
// both banks at the same physical offset, independent of their slope.
for (const slope of [.18,.76]) {
  const halfWidth=.079;
  const split=poolGeometry(pool,x=>pool.level+slope*(halfWidth-Math.abs(x)),1.31);
  const sides=new Set();
  for (let i=0;i<split.indices.length;i++) {
    const [depth,distance]=split.uvs.slice(2*i,2*i+2);
    const x=split.positions[3*i],z=split.positions[3*i+2];
    if (depth===0) assert.equal(distance,0);
    if (depth>0 && Math.abs(z)<.04 && Math.abs(x)<.145) {
      assert.ok(Math.abs(distance-(Math.abs(x)-halfWidth))<1e-6);
      sides.add(Math.sign(x));
    }
  }
  assert.equal(sides.size,2);
}
const rim=placePool(1.2,0,bed);
const edge=poolGeometry(rim,(x,z)=>bankSurface(rim,x,z,.32),1.28);
for (let i=0;i<edge.positions.length;i+=3) assert.ok(Math.hypot(edge.positions[i],edge.positions[i+2])<=1.28001);
const loose=createLooseSoil();
loose.add(0,0,bed,true);
const saved=loose.serialize();
assert.equal(saved.marks[0][2],'shore');
const copy=createLooseSoil();
copy.restore(saved);copy.erase(0);
assert.equal(copy.depth(0,0),0);
