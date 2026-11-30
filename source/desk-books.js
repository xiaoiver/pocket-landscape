import {preparePapercut} from './papercut.js';
import {prepareHandmadeSurface} from './handmade-surface.js';
import {TransformNode} from '@babylonjs/core';

// Each book was baked into the stack at a different yaw. Its long axis
// follows the spine; recover it from the horizontal vertex distribution.
function bookGrain(mesh) {
  const positions=mesh.getVerticesData('position');
  let meanX=0,meanZ=0;
  const count=positions.length/3;
  for (let i=0;i<positions.length;i+=3) {
    meanX+=positions[i]/count;
    meanZ+=positions[i+2]/count;
  }
  let xx=0,xz=0,zz=0;
  for (let i=0;i<positions.length;i+=3) {
    const x=positions[i]-meanX,z=positions[i+2]-meanZ;
    xx+=x*x;xz+=x*z;zz+=z*z;
  }
  const angle=.5*Math.atan2(2*xz,xx-zz);
  const co=Math.cos(angle),si=Math.sin(angle);
  const grain=new Float32Array(positions.length/3*2);
  for (let i=0,j=0;i<positions.length;i+=3,j+=2) {
    const x=positions[i],y=positions[i+1],z=positions[i+2];
    grain[j]=(-si*x+co*z)+y*.94;
    grain[j+1]=co*x+si*z;
  }
  mesh.setVerticesData('bookGrain',grain,false,2);
}

export function createDeskBooks(scene,meshes,casement) {
  const root=new TransformNode('Desk book stack',scene);
  for (const mesh of meshes) {
    bookGrain(mesh);
    if (mesh.name.endsWith(' pages')) preparePapercut(mesh.material,'pages');
    prepareHandmadeSurface(mesh.material,'book');
    mesh.parent=root;
    mesh.receiveShadows=true;
    mesh.isPickable=false;
  }

  // Desk props translate without rotating. Keep their footprint in stack-local space.
  let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity,height=0;
  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    const {minimumWorld:min,maximumWorld:max}=mesh.getBoundingInfo().boundingBox;
    left=Math.min(left,min.x); right=Math.max(right,max.x);
    near=Math.min(near,min.z); far=Math.max(far,max.z); height=Math.max(height,max.y);
  }
  const home=[-2.28,-.94];
  function positionAt([x,z]=home) {root.position.set(x,0,z);}
  function clearsCircle(cx,cz,r,x=root.position.x,z=root.position.z) {
    const dx=Math.max(x+left-cx,0,cx-x-right), dz=Math.max(z+near-cz,0,cz-z-far);
    return Math.hypot(dx,dz)>r+.02;
  }
  function canStandAt(x,z) {
    return Math.hypot(x,z)<8.5 && clearsCircle(0,0,1.45,x,z) &&
      [left,right].every(dx=>[near,far].every(dz=>casement.distanceFromWall(x+dx,z+dz)>.18));
  }
  positionAt();
  return {meshes,height,position:root.position,home,positionAt,clearsCircle,canStandAt};
}
