import assert from 'node:assert/strict';
import {NullEngine,Scene} from '@babylonjs/core';
import {createDeskLamp} from '../source/desk-lamp.js';
import {setPapercut} from '../source/papercut.js';

const engine=new NullEngine();
const scene=new Scene(engine);
try {
  const lamp=createDeskLamp(scene,{meshes:[]},{});
  const mesh=scene.getMeshByName('Enamel lamp shade');
  const enamel=mesh.material;
  const round=Array.from(mesh.getVerticesData('position'));
  setPapercut(scene,true);
  const pleated=mesh.getVerticesData('position');
  assert.notEqual(mesh.material,enamel);
  let valleys=0;
  for (let i=0;i<round.length;i+=3) {
    const y=round[i+1];
    assert.equal(pleated[i+1],Math.fround(y));
    const delta=Math.hypot(round[i],round[i+2])-Math.hypot(pleated[i],pleated[i+2]);
    assert.ok(delta>=-1.e-6);
    if (y<-.354 || y>-.035) assert.ok(Math.abs(delta)<1.e-6,'mounting rings must fit the brass hardware');
    if (Math.abs(y+.19)<.001 && delta>.055) valleys++;
  }
  assert.ok(valleys>=16,'each fold changes the actual shade silhouette');
  lamp.setLit(true);
  assert.ok(mesh.material.emissiveColor.r>mesh.material.emissiveColor.b);
  lamp.setLit(false);
  assert.equal(mesh.material.emissiveColor.r,0);
  setPapercut(scene,false);
  assert.equal(mesh.material,enamel);
  assert.deepEqual(Array.from(mesh.getVerticesData('position')),round);
  setPapercut(scene,true);
  assert.deepEqual(mesh.getVerticesData('position'),pleated);
} finally {
  scene.dispose();
  engine.dispose();
}
