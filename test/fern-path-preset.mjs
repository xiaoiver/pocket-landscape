import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import HavokPhysics from '@babylonjs/havok';
import {HavokPlugin, Matrix, Mesh, MeshBuilder, NullEngine, Scene, Vector3, VertexBuffer, VertexData} from '@babylonjs/core';
import {editFernPath} from '../source/fern-path-preset.js';
import {indexPath} from '../source/preset-path.js';
import {samplePresetGround} from '../source/preset-ground.js';

const engine = new NullEngine();
const scene = new Scene(engine);
function mesh(name,positions,indices) {
  const result = new Mesh(name,scene);
  const data = new VertexData();
  data.positions=positions;
  data.indices=indices;
  data.applyToMesh(result);
  return result;
}

// A single stone can have duplicated vertices at a material or UV seam.
const path = mesh('path',[0,0,0, .1,0,0, 0,.1,0, 0,0,0, 0,.1,0, 0,0,.1,
  .3,0,0, .4,0,0, .3,.1,0],[0,1,2,3,4,5,6,7,8]);
const original = Array.from(path.getVerticesData(VertexBuffer.PositionKind));
const {pieces,faceKeys,flush}=indexPath(path);
assert.equal(pieces.length,2);
assert.equal(faceKeys[0],faceKeys[1]);
assert.notEqual(faceKeys[0],faceKeys[2]);
const first = pieces.find(p=>p.id===faceKeys[0]);
first.place(.2,.3,0,false);
flush();
const moved=path.getVerticesData(VertexBuffer.PositionKind);
assert(Math.abs(moved[0]-.2)<1e-6 && Math.abs(moved[1]-.3)<1e-6);
assert.deepEqual(Array.from(moved.slice(18)),original.slice(18).map(Math.fround));
first.place(0,0,0,true);
flush();
const removed=path.getVerticesData(VertexBuffer.PositionKind);
assert.deepEqual(removed.slice(0,3),removed.slice(3,6));
first.place(0,0,0,false);
flush();
assert.deepEqual(Array.from(path.getVerticesData(VertexBuffer.PositionKind)),original.map(Math.fround));

const slope=mesh('soil',[-1,.4,-1, 1,.8,-1, 1,.8,1, -1,.4,1],[0,1,2,0,2,3]);
const moss=mesh('moss',[-.2,.9,-.2, .2,.9,-.2, 0,.9,.2],[0,1,2]);
const height=samplePresetGround([slope,moss]);
assert(Math.abs(height(.5,0)-.7)<1e-5);
assert(Math.abs(height(0,0)-.9)<1e-5);

// Authored rock vertices are baked off-centre. A turn must move the collider
// around the stone itself and keep older saved translations intact.
const wasm=await readFile(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')));
scene.enablePhysics(Vector3.Down(),new HavokPlugin(true,await HavokPhysics({wasmBinary:wasm})));
const rock=MeshBuilder.CreateBox('Woodland outcrop · test',{width:.6,height:.14,depth:.08},scene);
rock.bakeTransformIntoVertices(Matrix.Translation(.52,.4,.1));
const oldEdits={[rock.name]:[.25,-.35]};
const editor=editFernPath({base:[rock],specimens:[],pathMesh:path},()=>0,()=>0,oldEdits,{type:'open'});
const item=editor.picked({pickedMesh:rock});
const hitsRock=(x,z)=>scene.getPhysicsEngine().raycast(new Vector3(x,1,z),new Vector3(x,0,z)).body?.transformNode===rock;
assert.ok(hitsRock(.48,-.35) && !hitsRock(.25,-.12));
editor.rotate(item,Math.PI/2);
assert.ok(!hitsRock(.48,-.35) && hitsRock(.25,-.12));
editor.move(item,.50,-.35);
const turned=editor.serialize();
assert.deepEqual(turned[rock.name],[.5,-.35,Math.PI/2]);
assert.ok(hitsRock(.5,-.12) && !hitsRock(.25,-.12));
editor.restore(oldEdits);
assert.ok(hitsRock(.48,-.35) && !hitsRock(.25,-.12));
editor.restore(turned);
assert.ok(hitsRock(.5,-.12) && !hitsRock(.25,-.12));
scene.dispose();
engine.dispose();
console.log('Individual authored stones, seam welding and planted surface heights passed.');
