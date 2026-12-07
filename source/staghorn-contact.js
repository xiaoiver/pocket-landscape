import {Color3,Constants,Matrix,Mesh,MeshBuilder,RawTexture,StandardMaterial,Texture,Vector3,VertexData} from '@babylonjs/core';
import {creepingFrondShape} from './moss-details.js';

const side=64;
const clamp=x=>Math.max(0,Math.min(1,x));
const noise=i=>{const n=Math.sin(i*127.1+19.7)*43758.5453;return n-Math.floor(n);};

// Sample both scans along the mount normal, once per placement. In decal space
// negative Z points out of the rock. All distances below are in patch widths.
function raster(mesh,toPatch,span,visit) {
  const xyz=mesh.getVerticesData('position'),indices=mesh.getIndices(),p=new Vector3();
  const points=new Float32Array(xyz.length);
  for (let i=0;i<xyz.length;i+=3) {
    Vector3.TransformCoordinatesFromFloatsToRef(xyz[i],xyz[i+1],xyz[i+2],toPatch,p);
    points[i]=(p.x/span+.5)*side-.5;
    points[i+1]=(p.y/span+.5)*side-.5;
    points[i+2]=p.z/span;
  }
  for (let i=0;i<indices.length;i+=3) {
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
    const ax=points[a],ay=points[a+1],bx=points[b]-ax,by=points[b+1]-ay,cx=points[c]-ax,cy=points[c+1]-ay;
    const det=bx*cy-by*cx;
    if (Math.abs(det)<1e-6) continue;
    const left=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx))),right=Math.min(side-1,Math.floor(ax+Math.max(0,bx,cx)));
    const top=Math.max(0,Math.ceil(ay+Math.min(0,by,cy))),bottom=Math.min(side-1,Math.floor(ay+Math.max(0,by,cy)));
    for (let y=top;y<=bottom;y++) for (let x=left;x<=right;x++) {
      const u=((x-ax)*cy-(y-ay)*cx)/det,v=(bx*(y-ay)-by*(x-ax))/det;
      if (u>=0 && v>=0 && u+v<=1) visit(y*side+x,points[a+2]+u*(points[b+2]-points[a+2])+v*(points[c+2]-points[a+2]));
    }
  }
}

function contactMask(stone,fern,contact) {
  const rgba=new Uint8Array(side*side*4);
  // A short, feathered occlusion band may extend beyond touching tissue.
  // Cull samples across depth discontinuities so it cannot bleed over a ledge.
  for (let y=4;y<side-4;y++) for (let x=4;x<side-4;x++) {
    const k=y*side+x;
    if (!Number.isFinite(stone[k])) continue;
    let shade=0;
    for (let j=-4;j<=4;j++) for (let i=-4;i<=4;i++) {
      const n=k+j*side+i;
      if (Math.abs(stone[k]-stone[n])>.085) continue;
      shade=Math.max(shade,contact[n]*Math.max(0,1-(i*i+j*j)/20)**2);
    }
    const fade=clamp((Math.min(x,y,side-1-x,side-1-y)-4)/3);
    rgba[k*4+3]=Math.round(116*shade*fade);
  }
  // Trace only the sheltered lower edge. A distant frond seen in projection
  // must not attract a moss pocket or lift shoots away from the stone.
  const edge=[];
  for (let x=6;x<side-6;x++) for (let y=6;y<side*.57;y++) {
    const k=y*side+x;
    if (contact[k]<.24 || stone[k]-fern[k]>.15 || !Number.isFinite(stone[k-side])) continue;
    edge.push({x,y});
    break;
  }
  return {rgba,edge};
}

function growMoss(scene,patch,span,stone,fern,edge,material) {
  if (edge.length<5) return;
  const twig=creepingFrondShape(),data=new VertexData();
  data.positions=[];data.colors=[];data.indices=[];data.normals=[];
  function depth(x,y) {
    const i=Math.floor(x),j=Math.floor(y);
    if (i<0 || j<0 || i>=side-1 || j>=side-1) return Infinity;
    const k=j*side+i;
    const samples=[k,k+1,k+side,k+side+1].map(n=>{
      const gap=stone[n]-fern[n];
      return gap>=0 && gap<.027 ? fern[n] : stone[n];
    });
    if (Math.max(...samples)-Math.min(...samples)>.09 || !samples.every(Number.isFinite)) return Infinity;
    const u=x-i,v=y-j;
    return (1-v)*((1-u)*samples[0]+u*samples[1])+v*((1-u)*samples[2]+u*samples[3]);
  }
  // Prefer recesses below the shield in two separated sections of the edge.
  for (const [group,fraction] of [.24,.77].entries()) {
    const center=Math.floor(fraction*edge.length);
    const nearby=edge.slice(Math.max(0,center-2),center+3);
    const hollow=({x,y})=>{
      const k=(y-2)*side+x;
      return stone[k]-(stone[k-2]+stone[k+2])*.5;
    };
    const root=nearby.reduce((a,b)=>hollow(b)>hollow(a) ? b : a);
    for (let h=0;h<(group ? 14 : 25);h++) {
      const seed=group*421+h*11;
      const spread=Math.sqrt(noise(seed+1)),angle=noise(seed+2)*2*Math.PI;
      const x=root.x+Math.cos(angle)*spread*(group ? 2.0 : 3.2);
      const y=root.y-1.7+Math.sin(angle)*spread*2.1;
      const base=depth(x,y);
      if (!Number.isFinite(base)) continue;
      const heading=(noise(seed+3)-.48)*3.7,cs=Math.cos(heading),sn=Math.sin(heading);
      const length=1.8+2.5*noise(seed+4),width=.60+.28*noise(seed+7),xyz=[];
      for (let i=0;i<twig.positions.length;i+=3) {
        const a=twig.positions[i]*width,b=twig.positions[i+1],c=twig.positions[i+2];
        const u=x+(a*cs+c*sn)*length,v=y+(c*cs-a*sn)*length,z=depth(u,v);
        if (!Number.isFinite(z) || Math.abs(z-base)>.095) break;
        xyz.push(((u+.5)/side-.5)*span,((v+.5)/side-.5)*span,(z-(.06+b*.67)*length/side)*span);
      }
      if (xyz.length!==twig.positions.length) continue;
      const start=data.positions.length/3,tint=.62+.35*noise(seed+5);
      data.positions.push(...xyz);
      data.colors.push(...twig.colors.map((value,i)=>i%4===3 ? 1 : value*tint));
      data.indices.push(...twig.indices.map(i=>i+start));
    }
  }
  if (!data.indices.length) return;
  const moss=new Mesh('Staghorn · seam moss',scene);
  VertexData.ComputeNormals(data.positions,data.indices,data.normals,{useRightHandedSystem:scene.useRightHandedSystem});
  data.applyToMesh(moss);
  moss.parent=patch;moss.material=material;moss.isPickable=false;moss.receiveShadows=true;
  return moss;
}

export function createStaghornContact(plant,rock,point,localNormal,mossMaterial) {
  const scene=rock.getScene(),span=.84*plant.scaling.x;
  if (span<.025) return;
  const normalMatrix=Matrix.Identity();
  rock.computeWorldMatrix(true).toNormalMatrix(normalMatrix);
  const normal=Vector3.TransformNormal(Vector3.FromArray(localNormal),normalMatrix).normalize();
  const patch=MeshBuilder.CreateDecal('Staghorn · shield contact',rock,{
    position:point,normal,size:new Vector3(span,span,span*.64),cullBackFaces:true,
  });
  if (!patch.getTotalIndices()) {patch.dispose();return;}
  const stone=new Float32Array(side*side).fill(Infinity),fern=new Float32Array(side*side).fill(Infinity);
  const contact=new Float32Array(side*side);
  raster(patch,Matrix.Identity(),span,(i,z)=>{stone[i]=Math.min(stone[i],z);});
  const toPatch=plant.computeWorldMatrix(true).multiply(patch.computeWorldMatrix(true).clone().invert());
  raster(plant,toPatch,span,(i,z)=>{
    const gap=stone[i]-z;
    if (gap<-.028 || gap>.18) return;
    fern[i]=Math.min(fern[i],z);
    contact[i]=Math.max(contact[i],clamp(1-Math.max(0,gap)/.125)*clamp(1+gap/.028));
  });
  const {rgba,edge}=contactMask(stone,fern,contact);
  if (!contact.some(v=>v>0)) {patch.dispose();return;}
  const mask=RawTexture.CreateRGBATexture(rgba,side,side,scene,false,false,Texture.BILINEAR_SAMPLINGMODE,Constants.TEXTURETYPE_UNSIGNED_BYTE);
  mask.wrapU=mask.wrapV=Texture.CLAMP_ADDRESSMODE;mask.hasAlpha=true;
  const mat=new StandardMaterial('Shield contact occlusion',scene);
  mat.diffuseTexture=mask;mat.useAlphaFromDiffuseTexture=true;mat.disableLighting=true;
  mat.specularColor=Color3.Black();mat.zOffset=-1;
  // The imported glTF rock overrides the scene's default triangle winding.
  patch.sideOrientation=rock.sideOrientation;
  patch.material=mat;patch.isPickable=false;patch.alphaIndex=-1;
  const moss=growMoss(scene,patch,span,stone,fern,edge,mossMaterial);
  patch.setParent(plant);
  return {
    meshes:moss ? [patch,moss] : [patch],
    dispose() {patch.dispose();mat.dispose(false,true);}
  };
}
