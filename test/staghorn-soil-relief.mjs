import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import HavokPhysics from '@babylonjs/havok';
import {HavokPlugin,MeshBuilder,NullEngine,Ray,Scene,Vector3} from '@babylonjs/core';
import {createEditorSoil} from '../source/editor-soil.js';
import {createDrainageGravel} from '../source/drainage.js';
import {glassInnerRadiusAt} from '../source/glass.js';
import {createLooseSoil} from '../source/loose-soil.js';

const engine=new NullEngine();
const wasmBinary=await readFile(new URL('HavokPhysics.wasm',import.meta.resolve('@babylonjs/havok')));
const havok=await HavokPhysics({wasmBinary});
const near=(a,b,tolerance)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);

// Pebbles and editor picks must see the same relief as the rendered bank.
const garden=new Scene(engine);
garden.useRightHandedSystem=true;
garden.enablePhysics(new Vector3(0,-8,0),new HavokPlugin(true,havok));
const materialSource=MeshBuilder.CreateGround('Material source',{},garden);
const bank=createEditorSoil(garden,[],null,materialSource,null,createLooseSoil(),()=>null,'staghorn-garden');
const heights=[];
for (const [x,z] of [[-.3,1.12],[.4,1.08],[.1,1.22],[.8,.92],[-.46,.34]]) {
  const from=new Vector3(x,1,z),to=new Vector3(x,0,z);
  const pick=garden.pickWithRay(new Ray(from,Vector3.Down()),mesh=>mesh===bank.mesh);
  const hit=garden.getPhysicsEngine().raycast(from,to);
  assert.ok(pick.hit && hit.hasHit);
  near(pick.pickedPoint.y,bank.heightAt(x,z),.008);
  near(hit.hitPointWorld.y,pick.pickedPoint.y,.002);
  heights.push(pick.pickedPoint.y);
}
assert.ok(Math.max(...heights)-Math.min(...heights)>.025);
bank.mesh.dispose();

// A fresh jar has a broad planting hollow and enough soil above the
// drainage at the rim. The editable height and actual collider agree.
const loose=createLooseSoil();
const {crest}=createDrainageGravel(garden,undefined,true);
const starter=createEditorSoil(garden,[],null,materialSource,null,loose,()=>null,'starter',crest);
// Find the lowest part of the outer soil face in each radial slice. Its
// lower edge should track exposed stone crowns and stay put during a scoop.
function contactHeights() {
  const face=starter.mesh.getVerticesData('position'),levels=new Float64Array(crest.length).fill(Infinity);
  for (let i=0;i<face.length;i+=3) {
    const x=face[i],y=face[i+1],z=face[i+2],r=Math.hypot(x,z);
    assert.ok(r<glassInnerRadiusAt(y));
    if (Math.abs(r-1.32)>1e-6) continue;
    const column=(Math.round(Math.atan2(z,x)*crest.length/(2*Math.PI))+crest.length)%crest.length;
    levels[column]=Math.min(y,levels[column]);
  }
  return levels;
}
const joins=contactHeights();
assert.ok(Math.max(...joins)-Math.min(...joins)>.095);
crest.forEach((y,i)=>{
  if (y>.18) near(joins[i],y,.041);
});
const bedHeight=starter.heightAt(-.49,-.56);
assert.ok(bedHeight-starter.heightAt(.05,.78)>.10);
for (const [x,z] of [[.05,.78],[-.49,-.56],[.74,.3],[-1.30,.07],[.1,1.30]]) {
  const from=new Vector3(x,1.8,z),to=new Vector3(x,0,z);
  const pick=garden.pickWithRay(new Ray(from,Vector3.Down()),mesh=>mesh===starter.mesh);
  const hit=garden.getPhysicsEngine().raycast(from,to);
  assert.ok(pick.hit && hit.hasHit && pick.pickedPoint.y>.26);
  near(pick.pickedPoint.y,starter.heightAt(x,z),.009);
  near(hit.hitPointWorld.y,pick.pickedPoint.y,.005);
}
loose.add(-.49,-.56,starter.baseHeight);
starter.rebuild();
assert.ok(starter.heightAt(-.49,-.56)>bedHeight+.05);
assert.deepEqual(contactHeights(),joins);
loose.erase(0);
starter.rebuild();
near(starter.heightAt(-.49,-.56),bedHeight,1e-6);
garden.dispose();
engine.dispose();
