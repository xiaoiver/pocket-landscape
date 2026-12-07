import {Material,Mesh,VertexData} from '@babylonjs/core';

export const gravelPathName='River gravel · worn limestone and chert';
const tau=2*Math.PI;
// Linear albedos for shale, chert and pale limestone, under one mineral texture.
const pigments=[
  [.22,.23,.22],[.30,.245,.185],[.41,.335,.245],
  [.19,.212,.205],[.52,.482,.41],[.35,.267,.19],
];

// The first shoreline preset saved its seed under shoreSeed. Earlier pours
// only stored radii and a palette index, which stay fixed when a stone moves.
export function pebbleSeed(stone) {
  if (Number.isSafeInteger(stone.seed)) return stone.seed;
  if (Number.isSafeInteger(stone.shoreSeed)) return stone.shoreSeed;
  return stone.r.reduce((hash,r)=>Math.imul(hash^Math.round(r*1e8),16777619)>>>0,stone.t);
}

export function pebbleGeometry(seed,[rx,ry,rz]) {
  // Store the seed on the stone so edits and reloads reproduce its whole surface.
  seed=Math.imul(seed,0x9e3779b1)>>>0;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const phase=random()*tau, power=1.75+1.6*random();
  const lean=(random()-.5)*.27, crown=(random()-.5)*.21;
  const pigment=pigments[Math.floor(random()*pigments.length)];
  const u=random(),v=random();
  // A few broad worn facets make a different shoulder on each side. Round
  // the join with the parent surface so a cut doesn't read as a sharp chip.
  const planes=Array.from({length:3},(_,i)=>{
    const angle=(i+random()*.72)*tau/3+phase;
    const ny=random()*.95-.25, horizontal=Math.sqrt(1-ny*ny);
    return [horizontal*Math.cos(angle),ny,horizontal*Math.sin(angle),.76+.17*random()];
  });
  const positions=[],normals=[],uvs=[],colors=[],indices=[];
  function vertex(nx,ny,nz) {
    let radius=(Math.abs(nx)**power+Math.abs(ny)**power+Math.abs(nz)**power)**(-1/power);
    for (const [dx,dy,dz,inset] of planes) {
      const dot=dx*nx+dy*ny+dz*nz;
      if (dot<=0) continue;
      const cut=inset/dot, blend=Math.max(0,.13-Math.abs(cut-radius));
      radius=Math.min(radius,cut)-blend*blend/(4*.13);
    }
    const x=rx*(radius*nx+lean*ny), y=ry*(radius*ny+crown*nx), z=rz*radius*nz;
    positions.push(x,y,z);
    uvs.push(u+1.4*(x+.24*y),v+1.4*(z-.32*y));
    const cloud=Math.sin(3.1*nx+1.9*nz+phase)*Math.cos(2.3*ny-nz+u*tau);
    const value=.91+.075*ny+.10*cloud;
    colors.push(pigment[0]*value,pigment[1]*value,pigment[2]*value,1);
  }
  const sides=16, bands=8;
  vertex(0,-1,0);
  for (let i=1;i<bands;i++) {
    const lat=Math.PI*(i/bands-.5), horizontal=Math.cos(lat);
    for (let j=0;j<sides;j++) {
      const angle=tau*(j+.22*(i%2))/sides;
      vertex(horizontal*Math.cos(angle),Math.sin(lat),horizontal*Math.sin(angle));
    }
  }
  const top=positions.length/3;
  vertex(0,1,0);
  for (let j=0;j<sides;j++) {
    const a=1+j, b=1+(j+1)%sides;
    indices.push(0,a,b);
    for (let i=0;i<bands-2;i++) {
      const lo=a+i*sides, next=b+i*sides;
      indices.push(lo,lo+sides,next, next,lo+sides,next+sides);
    }
    indices.push(top,b+(bands-2)*sides,a+(bands-2)*sides);
  }
  VertexData.ComputeNormals(positions,indices,normals,{useRightHandedSystem:true});
  const data=new VertexData();
  return Object.assign(data,{positions,normals,uvs,colors,indices});
}

export function createProceduralPebble(scene,seed,radii,material) {
  const mesh=new Mesh('Scattered pebble',scene);
  pebbleGeometry(seed,radii).applyToMesh(mesh);
  mesh.sideOrientation=Material.CounterClockWiseSideOrientation;
  mesh.material=material;
  return mesh;
}
