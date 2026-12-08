import {Color3,Matrix,Mesh,PBRMaterial,Ray,Vector3,VertexData} from '@babylonjs/core';
import {glassInnerRadiusAt,vesselWalls} from './glass.js';

// Each shoot has a folded stem and two staggered rows of pointed leaves.
// The grid is sampled only when a planting is placed or its support changes.
export function createTrailingMossTemplate(scene) {
  const mesh=new Mesh('Trailing moss template',scene);
  const material=new PBRMaterial('Trailing moss · feather shoots',scene);
  material.albedoColor=Color3.White();
  material.roughness=.91;material.metallic=0;material.backFaceCulling=false;
  material.twoSidedLighting=true;
  mesh.material=material;mesh.setEnabled(false);
  return {mesh};
}

export function settleTrailingMoss(mesh,plant,rock,heightAt,vessel) {
  let root=new Vector3(plant.x,heightAt(plant.x,plant.z),plant.z);
  const normal=Vector3.Up();
  let heading=plant.yaw;
  if (rock) {
    const world=rock.computeWorldMatrix(true),normals=Matrix.Identity();
    world.toNormalMatrix(normals);
    root=Vector3.TransformCoordinates(Vector3.FromArray(plant.mount.point),world);
    Vector3.TransformNormalToRef(Vector3.FromArray(plant.mount.normal),normals,normal);
    normal.normalize();
    // On a flat crown, let the tuft trail towards the nearest edge.
    const center=rock.getBoundingInfo().boundingBox.centerWorld;
    heading=Math.hypot(normal.x,normal.z)>.12 ? Math.atan2(normal.x,normal.z) :
      Math.atan2(root.x-center.x,root.z-center.z);
  }
  const forward=new Vector3(Math.sin(heading),0,Math.cos(heading));
  const side=new Vector3(forward.z,0,-forward.x);
  const outward=forward.scale(.88).addInPlaceFromFloats(0,.42,0).normalize();
  const size=.91+.11*Math.cos(plant.yaw*2);
  const cols=9,rows=13,half=.185*size,length=.42*size,nodes=[];
  for (let j=0;j<rows;j++) {
    const t=j/(rows-1);
    for (let i=0;i<cols;i++) {
      const u=i/(cols-1)*2-1;
      const span=rock ? .12*Math.max(0,normal.y)*(1-Math.exp(-5*t))+.025*t : length*t;
      const p=root.add(side.scale(half*u)).addInPlace(forward.scale(span));
      p.y-=rock ? length*t*(1-.55*Math.max(0,normal.y)*Math.exp(-4*t)) : 0;
      if (rock) {
        const ray=new Ray(p.add(outward.scale(.9)),outward.scale(-1),1.6);
        const hit=ray.intersectsMesh(rock);
        if (hit.hit) {
          const shift=Vector3.Dot(hit.pickedPoint.subtract(p),outward);
          // The mat hugs the lip. Lower shoots hang free across recesses.
          p.addInPlace(outward.scale(Math.max(-.07*(1-t)**3,shift)+.006));
        }
      }
      const radius=Math.hypot(p.x,p.z),limit=glassInnerRadiusAt(p.y,vesselWalls[vessel])-.027;
      if (radius>limit) {p.x*=limit/radius;p.z*=limit/radius;}
      p.y=Math.max(p.y,heightAt(p.x,p.z)+.008);
      nodes.push(p.subtract(root));
    }
  }
  function surface(u,t,lift=0) {
    const x=Math.min(cols-1,Math.max(0,(u+1)*.5*(cols-1)));
    const y=Math.min(rows-1,Math.max(0,t*(rows-1)));
    const i=Math.min(cols-2,Math.floor(x)),j=Math.min(rows-2,Math.floor(y)),k=j*cols+i;
    const p=Vector3.Lerp(Vector3.Lerp(nodes[k],nodes[k+1],x-i),
      Vector3.Lerp(nodes[k+cols],nodes[k+cols+1],x-i),y-j);
    if (rock) p.addInPlace(outward.scale(lift)); else p.y+=lift;
    return p;
  }
  const positions=[],colors=[],indices=[],normals=[];
  function vertex(p,brightness,tip=0) {
    positions.push(p.x,p.y,p.z);
    colors.push((.074+.065*tip)*brightness,(.18+.095*tip)*brightness,(.027+.025*tip)*brightness,1);
    return positions.length/3-1;
  }
  function shoot(start,spread,end,bend,phase,slim) {
    const steps=Math.max(5,Math.round((end-start)*25)),tint=.82+.20*Math.sin(phase);
    let previous;
    for (let k=0;k<=steps;k++) {
      const f=k/steps,t=start+(end-start)*f;
      const u=spread+bend*f+.075*(Math.sin(4.8*f+phase)-Math.sin(phase))+.021*Math.sin(12*f+phase)*f;
      const thickness=(1-.79*f)*slim;
      const left=vertex(surface(u-.013*thickness,t,.003),tint*.66);
      const right=vertex(surface(u+.013*thickness,t,.005),tint);
      if (k) indices.push(previous,previous+1,left,left,previous+1,right);
      previous=left;
      if (k===steps) break;
      for (const sign of [-1,1]) {
        const base=t+(sign>0 ? .013 : 0);
        const w=(.041+.035*Math.sin(f*Math.PI)+.012*Math.sin(phase+2.7*k+sign))*thickness;
        const a=vertex(surface(u,base,.004),tint*.75,f);
        const b=vertex(surface(u+sign*w*.51,base+.005,.010),tint*1.08,f);
        const c=vertex(surface(u+sign*w*1.25,base+.036*thickness,.004),tint*1.27,f);
        const d=vertex(surface(u+sign*w*.37,base+.029*thickness,.003),tint*.92,f);
        indices.push(a,b,c,a,c,d);
      }
    }
  }
  for (let n=0;n<21;n++) {
    const phase=n*2.39996+plant.yaw;
    const u=.72*Math.sin(phase)*(.76+.21*Math.cos(2.8*n));
    const start=.02+.23*u*u+.07*(1+Math.sin(1.7*phase));
    const end=start+.24+.26*(1-Math.abs(u))+.12*Math.sin(phase*1.7);
    const bend=.29*u+.14*Math.sin(1.3*phase);
    shoot(start,u,end,bend,phase,.80+.20*Math.cos(phase*.7));
    const fork=start+.26*(end-start);
    shoot(fork,u+bend*.26,Math.min(1,end-.08),bend*.55+.17*Math.cos(phase),phase+.8,.65);
  }
  VertexData.ComputeNormals(positions,indices,normals,{useRightHandedSystem:mesh.getScene().useRightHandedSystem});
  Object.assign(new VertexData(),{positions,colors,indices,normals}).applyToMesh(mesh);
  mesh.position.copyFrom(root);
  mesh.computeWorldMatrix(true);
  return root;
}
