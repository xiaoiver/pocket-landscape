import {createStaghornContact} from '../source/staghorn-contact.js';
import assert from 'node:assert/strict';
import {MeshBuilder,NullEngine,Quaternion,Scene,Vector3} from '@babylonjs/core';
import {createTrailingMossTemplate,settleTrailingMoss} from '../source/trailing-moss.js';
import {readPlants} from '../source/editor-plants.js';
import {glassInnerRadiusAt,vesselWalls} from '../source/glass.js';
import {rockMountFromHit,settleRockFern,staghornMountFrame} from '../source/staghorn-mount.js';

const scene=new Scene(new NullEngine());
scene.useRightHandedSystem=true;
const rock=MeshBuilder.CreateBox('placed outcrop',{size:.6},scene);
const fern=MeshBuilder.CreateBox('planted fern',{height:1,width:.8,depth:.4},scene);
const frame=staghornMountFrame(true,new Vector3(.1,-.3,.06),.61);
const front=new Vector3(0,0,1);
const baked=Quaternion.RotationAxis(Vector3.Right(),-frame.tilt);
const localPoint=new Vector3(.04,.10,.30);
const close=(a,b)=>assert.ok(Vector3.Distance(a,b)<1e-5,`${a} vs ${b}`);
rock.position.set(-.25,.66,-.13);
rock.rotation.y=.93;
const world=rock.computeWorldMatrix(true);
const hit={pickedMesh:rock,pickedPoint:Vector3.TransformCoordinates(localPoint,world),getNormal:()=>front};
const mount=rockMountFromHit(hit,1);
const pose={kind:'staghorn',x:-.25,z:-.13,yaw:2,mount};
close(Vector3.FromArray(mount.point),localPoint);
assert.deepEqual(readPlants([pose]),[pose]);
const {mount:ignored,...ground}=pose;
assert.deepEqual(readPlants([{...pose,mount:{...mount,normal:[0,0,0]}}]),[ground]);

function verify(vessel) {
  const point=settleRockFern(fern,pose,rock,frame,vessel);
  const host=rock.computeWorldMatrix(true),matrix=fern.computeWorldMatrix(true);
  close(point,Vector3.TransformCoordinates(localPoint,host));
  close(Vector3.TransformCoordinates(frame.contact,matrix),point);
  const normal=Vector3.TransformNormal(Vector3.FromArray(mount.normal),host).normalize();
  close(front.applyRotationQuaternion(baked).applyRotationQuaternion(fern.rotationQuaternion),normal);
  if (Math.abs(normal.y)<1e-5)
    close(Vector3.Up().applyRotationQuaternion(baked).applyRotationQuaternion(fern.rotationQuaternion),Vector3.Up());
  for (const corner of fern.getBoundingInfo().boundingBox.vectorsWorld) {
    assert.ok(Math.hypot(corner.x,corner.z)<=glassInnerRadiusAt(corner.y,vesselWalls[vessel]));
  }
  return fern.scaling.x;
}
const original=verify('open');
rock.position.set(.85,1.35,.12);
rock.rotation.y=1.26;
assert.ok(verify('bottle')<original);
// Even a level top has a deterministic facing that turns with its support.
mount.normal=[0,1,0];
verify('open');
const first=fern.rotationQuaternion.clone();
rock.rotation.y+=.8;
verify('open');
assert.ok(Math.abs(Quaternion.Dot(first,fern.rotationQuaternion))<.99);
// A shield meeting a flat rock has a footprint. Lifting it away must leave
// neither a shadow nor a moss patch on the same rock.
const host=MeshBuilder.CreateBox('contact fixture',{size:.8},scene);
const shield=MeshBuilder.CreateSphere('shield',{diameterX:.3,diameterY:.24,diameterZ:.08},scene);
const anchor=new Vector3(0,0,.4);
shield.position.set(0,0,.432);
host.sideOrientation=1;
const detail=createStaghornContact(shield,host,anchor,[0,0,1],scene.defaultMaterial);
assert.equal(detail.meshes.length,2);
const [shadow,shoots]=detail.meshes;
assert.equal(shadow.sideOrientation,host.sideOrientation);
assert.equal(shadow.parent,shield);
assert.equal(shoots.parent,shadow);
assert.ok(detail.meshes.every(mesh=>!mesh.isPickable));
const mat=shadow.material,mask=mat.diffuseTexture;
assert.ok(shoots.getTotalIndices()>0);
detail.dispose();
assert.ok(shadow.isDisposed() && shoots.isDisposed());
assert.ok(!scene.materials.includes(mat) && !scene.textures.includes(mask));
shield.position.z=.64;
assert.equal(createStaghornContact(shield,host,anchor,[0,0,1],scene.defaultMaterial),undefined);
// A patch grows downward on a face and follows the true contact even on a
// tall outcrop. The same patch creeps along the floor if its support is gone.
const trailing=createTrailingMossTemplate(scene).mesh.clone('moss');
const mossPose={kind:'trailing-moss',x:.12,z:.15,yaw:.74,mount:{rock:1,point:[0,.15,.30],normal:[0,0,1]}};
const floor=(x,z)=>.30+.12*x+.04*z;
rock.position.set(-.25,.81,-.17);rock.scaling.y=1.8;
for (const yaw of [0,1.3]) {
  rock.rotation.y=yaw;
  const anchor=Vector3.TransformCoordinates(Vector3.FromArray(mossPose.mount.point),rock.computeWorldMatrix(true));
  settleTrailingMoss(trailing,mossPose,rock,floor,'bottle');
  close(anchor,trailing.position);
  const bounds=trailing.getBoundingInfo().boundingBox;
  assert.ok(bounds.minimumWorld.y<anchor.y-.17);
  assert.ok(bounds.maximumWorld.y<=anchor.y+.05);
}
settleTrailingMoss(trailing,mossPose,null,floor,'bottle');
const verts=trailing.getVerticesData('position');
for (let i=0;i<verts.length;i+=3) {
  const pos=Vector3.FromArray(verts,i).add(trailing.position);
  assert.ok(Number.isFinite(pos.y) && Math.abs(pos.y-floor(pos.x,pos.z))<.02);
}
scene.getEngine().dispose();
