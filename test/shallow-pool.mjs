import assert from 'node:assert/strict';
import {Mesh,NullEngine,Scene,Vector3} from '@babylonjs/core';
import {createPoolRefraction,waterIor} from '../source/pool-refraction.js';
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
// Equal footprints with different water depths should leave different
// subsurface marks. A filled-in pool must clear its old mark on rebuild.
const seepage=new Uint8Array(moisture.length);
poolGeometry(pool,()=>pool.level-.008,1.31,moisture,seepage);
const thin=seepage[mid];
assert.equal(moisture[mid],255);
assert.ok(thin>0 && thin<80);
poolGeometry(pool,()=>pool.level-.065,1.31,moisture,seepage);
assert.equal(seepage[mid],255);
assert.equal(seepage[0],0);
assert.ok(seepage.some((v,i)=>v>0 && v<255 && moisture[i]<255));
poolGeometry(pool,()=>pool.level+.01,1.31,moisture,seepage);
assert.ok(seepage.every(v=>v===0));
assert.ok(moisture.every(v=>v===0));
// A low shelf wicks away from its flooded edge. Raising a continuous ridge
// across the same shelf stops the wet mark on the other side.
const shelf=x=>pool.level+(x<.012 ? -.02 : .003);
const ridge=(x,z)=>x>.035 && x<.06 && Math.abs(z)>.035 ? pool.level+.08 : shelf(x);
poolGeometry(pool,shelf,1.31,moisture,seepage);
const near=moisture[mid+3],far=moisture[mid+5];
assert.ok(255>near && near>far && far>0);
poolGeometry(pool,x=>x>.035 && x<.06 ? pool.level+.08 : shelf(x),1.31,moisture,seepage);
assert.equal(moisture[mid+3],0);
assert.ok(moisture[mid+1]>near);
// A break in the ridge admits moisture again, with less reach off to the side.
poolGeometry(pool,ridge,1.31,moisture,seepage);
assert.equal(moisture[mid+3],near);
assert.ok(moisture[mid+3+3*poolGridSize]<near);
poolGeometry(pool,()=>pool.level-.03,.09,moisture,seepage);
assert.equal(moisture[mid+4],0);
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
// A flared inner wall exposes a sloping wetted face. Both ends of each
// meniscus strip follow that wall, and its lower edge seats in the bed.
const flared=(x,z,y)=>1.32+.17*(y-rim.level);
const rimBed=(x,z)=>bankSurface(rim,x,z,bed());
const cut=poolGeometry(rim,rimBed,1.28,null,null,flared);
const sides=[];
for (let i=0;i<cut.positions.length;i+=3) {
  const side=cut.uvs2[2*i/3+1];
  if (side<0) continue;
  const [x,y,z]=cut.positions.slice(i,i+3);
  assert.ok(Math.abs(Math.hypot(x,z)-flared(x,z,y))<.001);
  assert.ok(x>0 && (side===1 ? y>=rim.level : y<=rim.level));
  sides.push(side);
}
assert.ok(sides.includes(1) && sides.includes(0));
assert.ok(cut.positions.some((v,i)=>i%3===1 && v>rim.level+.004));
const noFace=result=>result.uvs2.every((v,i)=>!(i%2) || v<0);
assert.ok(noFace(poolGeometry(pool,floor,1.31,null,null,flared)));
const dryBank=poolGeometry(rim,(x,z)=>Math.hypot(x,z)>1.295 ? rim.level+.025 : bed(),1.28,null,null,flared);
assert.ok(dryBank.indices.length && noFace(dryBank));
const dropAtWall=y=>({x:1.306,y,z:0});
assert.ok(poolEntry(rim,rimBed,1.28,dropAtWall(rim.level+.04),dropAtWall(rim.level-.02),flared));
assert.ok(noFace(poolGeometry(rim,()=>rim.level+.1,1.31,null,null,flared)));
assert.ok(noFace(poolGeometry(rim,rimBed,1.31,null,null,()=>null)));
// The picker and selection marker use the same submerged column as the
// camera pass. Check Snell's apparent depth well inside the pond and the
// cutaway through the glass, where the ray never crosses the water surface.
const engine=new NullEngine(),scene=new Scene(engine),water=new Mesh('water',scene);
engine.getCaps().maxVertexTextureImageUnits=0;
assert.equal(createPoolRefraction(water,poolGridSize,.5),null);
engine.getCaps().maxVertexTextureImageUnits=4;
const optics=createPoolRefraction(water,poolGridSize,.5);
poolGeometry(pool,floor,1.31,null,null,null,optics.pixels);
optics.update(pool);
const bottom=new Vector3(0,pool.level-.026,0);
const above=new Vector3(0,pool.level+2,0), oblique=new Vector3(2,pool.level+1,0);
const cosAir=1/Math.sqrt(5),ratio=cosAir/Math.sqrt(waterIor**2-1+cosAir**2);
assert.ok(Math.abs(optics.apparentLift(bottom,above)-.026*(1-1/waterIor))<1e-8);
assert.ok(Math.abs(optics.apparentLift(bottom,oblique)-.026*(1-ratio))<1e-8);
assert.equal(optics.apparentLift(new Vector3(.48,bottom.y,.48),above),0);
assert.equal(optics.apparentLift(new Vector3(0,pool.level+.01,0),above),0);
poolGeometry(rim,rimBed,1.28,null,null,flared,optics.pixels);
optics.update(rim);
const atWall=new Vector3(1.275,rim.level-.03,0);
assert.equal(optics.apparentLift(atWall,new Vector3(3,rim.level+.2,0)),0);
assert.ok(optics.apparentLift(atWall,new Vector3(.4,rim.level+2,0))>0);
water.setEnabled(false);
assert.equal(optics.apparentLift(atWall,above),0);
water.setEnabled(true);
optics.update(null);
assert.equal(optics.apparentLift(atWall,above),0);
scene.dispose();engine.dispose();
const loose=createLooseSoil();
loose.add(0,0,bed,true);
const saved=loose.serialize();
assert.equal(saved.marks[0][2],'shore');
const copy=createLooseSoil();
copy.restore(saved);copy.erase(0);
assert.equal(copy.depth(0,0),0);
