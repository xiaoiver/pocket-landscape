import {Matrix,Quaternion,Vector3} from '@babylonjs/core';
import {glassInnerRadiusAt,vesselWalls} from './glass.js';

// The ground version of the Tripo mesh was baked leaning back by 50°.
// This point is in its original upright frame, in the middle of the basal shield.
export function staghornMountFrame(imported,groundRoot,height) {
  const tilt=imported ? 50*Math.PI/180 : 0;
  const contact=imported ? new Vector3(.055,.14,-.38) : Vector3.Zero();
  contact.rotateByQuaternionToRef(Quaternion.RotationAxis(Vector3.Right(),-tilt),contact);
  return {tilt,contact:contact.subtract(groundRoot),height:imported ? 1 : height};
}

export function rockMountFromHit(hit,rock) {
  const normal=hit.getNormal(false) ?? hit.getNormal(false,false);
  if (!normal || normal.lengthSquared()<1e-8) return;
  const inverse=Matrix.Invert(hit.pickedMesh.computeWorldMatrix(true));
  return {rock,point:Vector3.TransformCoordinates(hit.pickedPoint,inverse).asArray(),normal:normal.asArray()};
}

export function validRockMount(mount) {
  const triple=a=>Array.isArray(a) && a.length===3 && a.every(Number.isFinite);
  return mount && (typeof mount.rock==='string' || Number.isSafeInteger(mount.rock)) &&
    triple(mount.point) && triple(mount.normal) && Math.abs(Math.hypot(...mount.normal)-1)<.01;
}

export function settleRockFern(mesh,plant,rock,frame,vessel) {
  const world=rock.computeWorldMatrix(true);
  const point=Vector3.TransformCoordinates(Vector3.FromArray(plant.mount.point),world);
  const normalMatrix=Matrix.Identity();
  world.toNormalMatrix(normalMatrix);
  const n=Vector3.TransformNormal(Vector3.FromArray(plant.mount.normal),normalMatrix).normalize();
  // The shield faces out, with world up projected onto the rock face. On a
  // horizontal face the rock's heading supplies the otherwise undefined roll.
  const horizontal=Math.hypot(n.x,n.z);
  const heading=Vector3.TransformNormal(new Vector3(0,0,1),world);
  const yaw=horizontal>1e-5 ? Math.atan2(n.x,n.z) : Math.atan2(heading.x,heading.z)+plant.yaw;
  const rotation=Quaternion.RotationYawPitchRoll(yaw,frame.tilt-Math.atan2(n.y,horizontal),0);
  const {extendSize}=rock.getBoundingInfo().boundingBox;
  let scale=Math.min(.61,1.9*Math.max(extendSize.x,extendSize.y,extendSize.z))/frame.height;
  const bounds=mesh.getBoundingInfo().boundingBox.vectors.map(corner=>
    corner.subtract(frame.contact).applyRotationQuaternion(rotation));
  // Keep the contact fixed when the rock is turned towards glass or moved
  // into a narrow shoulder. Shrink just the mounted plant to fit.
  function fits(s) {
    return bounds.every(offset=>{
      const y=point.y+offset.y*s;
      return (vessel!=='bottle' || y<=1.96) && Math.hypot(point.x+offset.x*s,point.z+offset.z*s)
        <=glassInnerRadiusAt(y,vesselWalls[vessel])-.008;
    });
  }
  if (!fits(scale)) {
    let lo=0,hi=scale;
    for (let i=0;i<10;i++) {
      const mid=(lo+hi)/2;
      if (fits(mid)) lo=mid; else hi=mid;
    }
    scale=lo;
  }
  mesh.rotationQuaternion=rotation;
  mesh.scaling.setAll(scale);
  mesh.position.copyFrom(point).subtractInPlace(frame.contact.applyRotationQuaternion(rotation).scaleInPlace(scale));
  return point;
}
