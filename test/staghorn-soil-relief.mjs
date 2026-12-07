import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import HavokPhysics from '@babylonjs/havok';
import {HavokPlugin,MeshBuilder,NullEngine,Ray,Scene,Vector3} from '@babylonjs/core';
import {createEditorSoil} from '../source/editor-soil.js';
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
const bank=createEditorSoil(garden,[],null,materialSource,null,createLooseSoil(),()=>null,true);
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
garden.dispose();
engine.dispose();
