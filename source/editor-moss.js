import {Matrix,Mesh,PBRMaterial,Quaternion,Texture,Vector3,VertexData} from '@babylonjs/core';
import {forebankSurface} from './forebank-moss.js';
import {createMossDetails} from './moss-details.js';
import {plantedX} from './path-route.js';
import {createMossTuft,colony} from './moss-cushions.js';

const forms = {
  carpet: {radius:.26,depth:.78,lift:.018,shoots:360},
  cushion:{radius:.18,depth:.92,lift:.143,shoots:310},
};

// Offsets from the editable bank patch, in jar coordinates. The large crown
// sits behind the rock toe. Smaller colonies reach the water between bare gaps.
const bankColonies=[
  {dx:-.158,dz:-.004,radius:.126,depth:.76,lift:.061,shoots:87},
  {dx:.026,dz:.008,radius:.110,depth:.66,lift:.036,shoots:63},
  {dx:-.080,dz:.145,radius:.149,depth:.75,lift:.091,shoots:127},
  {dx:-.189,dz:.211,radius:.098,depth:.76,lift:.058,shoots:74},
  {dx:-.127,dz:.273,radius:.065,depth:.77,lift:.041,shoots:44},
  {dx:-.252,dz:.151,radius:.044,depth:.82,lift:.027,shoots:21},
].map(form=>({...form,bank:true}));

export function readMossPatches(value,limit) {
  // Pairs from older gardens keep the original, unshaped shoot geometry.
  return Array.isArray(value) ? value.slice(0,limit).filter(p=>
    Array.isArray(p) && (p.length===2 || (p.length===3 && typeof p[2]==='string' && Object.hasOwn(forms,p[2]))) &&
    Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.hypot(p[0],p[1])<=1.33) : [];
}

function samplePatch(cx,cz,form,t,a,forebank=false) {
  const phase=cx*19+cz*13;
  const cushion=form===forms.cushion;
  const margin=.11*Math.sin(3*a+phase)+.065*Math.cos(5*a-phase)+.04*Math.sin(8*a+phase*.7);
  const size=1+.12*Math.sin(3.17*phase);
  const radius=form.radius*t*(1+margin)*size;
  const u=radius*Math.cos(a), v=radius*Math.sin(a)*form.depth;
  const x=cx+u*Math.cos(phase)-v*Math.sin(phase), z=cz+v*Math.cos(phase)+u*Math.sin(phase);
  const crown=Math.max(0,1-t*t);
  const variation=.5+.5*Math.sin(28*x+phase)*Math.cos(25*z-phase);
  const warm=.5+.5*Math.sin(8*x+2*Math.sin(6*z)+phase*.23);
  if (form.bank) {
    // Slip the thin perimeter below the soil. The tallest, denser shoots
    // share this crown with the felt underneath; isolated tips stay rooted.
    const lobes=Math.max(0,crown+.20*t*Math.sin(5*a+phase)*Math.cos(3*a-phase));
    const lift=form.lift*lobes*(.66+.34*variation)-.005-.019*t**3;
    return {x,z,lift,light:.39+.39*crown+.17*variation,warm:.21+.62*warm};
  }
  // Offset lobes share a skirt, but leave a shallow saddle between crowns.
  const ridge=.68+.32*Math.cos(6*t*Math.cos(a)+phase)*Math.cos(4*t*Math.sin(a)-phase*.36);
  const growth=cushion ? .27+.96*ridge*ridge : .34+.66*variation;
  const point={x,z,lift:form.lift*crown*growth*size-.006,light:.62+.20*crown+.20*variation,warm};
  const mat=forebank && forebankSurface(x,z);
  if (mat) {
    // Sink the edge of each editable patch. Adjacent crowns share a profile
    // but keep their own skirts, so erasing one leaves the others rooted.
    const skirt=t**5;
    const target=mat.lift*(1-skirt)-.008*skirt+.04*point.lift;
    point.lift+=(target-point.lift)*mat.blend;
    point.light+=(.39+.53*mat.crown-.13*mat.gap-point.light)*mat.blend;
    point.warm+=(.32+.41*mat.crown-point.warm)*mat.blend;
    point.mat=mat;
  }
  return point;
}

export function createEditorMoss(scene, patches, heightAt, pathBed, planting) {
  const mesh=createMossTuft(scene);
  const details=createMossDetails(scene,mesh.material,Boolean(planting?.forebank));
  const bed=new Mesh('Planted moss · bed',scene);
  const felt=new PBRMaterial('Moss · shaded undergrowth',scene);
  felt.albedoTexture=new Texture('data:image/jpeg;base64,'+document.getElementById('moss-bed').textContent,scene,false,false);
  felt.backFaceCulling=false;
  felt.twoSidedLighting=true;
  felt.roughness=.99;felt.metallic=0;felt.metallicF0Factor=.28;
  bed.material=felt;bed.receiveShadows=true;
  const facePatches=[];
  const fits=(x,z)=>Math.hypot(x,z)<=1.306 && !pathBed?.onPath(x,z);
  const origin = new Vector3(), scale = new Vector3(), spin = new Quaternion(), transform = new Matrix();
  const surfaceNormal=new Vector3(),align=new Quaternion(),up=Vector3.Up();
  function rebuild() {
    const matrices = [], tints=[], positions=[], indices=[], colors=[], uvs=[];
    facePatches.length=0;
    function shoot(x,z,a,thickness,vertical=thickness,lift=-.005,warm,normal) {
      if (!fits(x,z)) return;
      origin.set(x,heightAt(x,z)+lift,z);
      scale.set(thickness,vertical,thickness);
      Quaternion.RotationYawPitchRollToRef(a,.12*Math.cos(a),.12*Math.sin(a),spin);
      if (normal) {
        Quaternion.FromUnitVectorsToRef(up,normal,align);
        align.multiplyToRef(spin,spin);
      }
      Matrix.ComposeToRef(scale,spin,origin,transform);
      matrices.push(...transform.m);
      if (warm===undefined) tints.push(1,1,1,1);
      else tints.push(.63+.58*warm,.78+.24*warm,.89-.34*warm,1);
    }
    // Continuous ground under the shoots gives the cushion a solid silhouette
    // from the side. Both surfaces follow the same irregular patch footprint.
    function addBed(cx,cz,form,patchIndex,forebank=false) {
      const first=positions.length/3, sides=32, rings=forebank ? 14 : 8;
      const visible=[];
      function vertex(t,a) {
        const {x,z,lift,light,warm,mat}=samplePatch(cx,cz,form,t,a,forebank);
        const y=heightAt(x,z)+lift;
        positions.push(x,y,z);
        // Project the felt along the sloping bank as well as across its top.
        const v=mat ? z+mat.blend*((z-.34)*.24-(y-.50)*.66) : z;
        uvs.push(x/.46,v/.46);
        visible.push(fits(x,z));
        const tone=light*(.93+.10*Math.sin(92*x)*Math.sin(103*z));
        colors.push((.70+.35*warm)*tone,.88*tone,(.85-.28*warm)*tone,1);
      }
      function face(a,b,c) {
        if (!visible[a] || !visible[b] || !visible[c]) return;
        indices.push(first+a,first+b,first+c);
        facePatches.push(patchIndex);
      }
      vertex(0,0);
      for (let ring=1;ring<=rings;ring++) {
        const start=1+(ring-1)*sides;
        for (let j=0;j<sides;j++) vertex(ring/rings,2*Math.PI*j/sides);
        for (let j=0;j<sides;j++) {
          const a=start+j, b=start+(j+1)%sides;
          if (ring===1) face(0,b,a);
          else {
            face(a-sides,b,a);
            face(a-sides,b-sides,b);
          }
        }
      }
    }
    if (pathBed?.edited()) {
      for (let row=0;row<122;row++) for (let col=-11;col<=11;col++) {
        const a=row*19.3+col*7.9, z=1.29-row*.021+.008*Math.sin(a);
        const offset=col*.021+.008*Math.cos(a);
        if (Math.abs(offset)>.18+.045*z+.02*Math.sin(z*12)) continue;
        const x=plantedX(z)+offset;
        if (!pathBed.erasedAt(x,z)) shoot(x,z,a,.75+.49*colony(x,z)+.24*Math.cos(a));
      }
    }
    function plantBankColony(index,cx,cz,form) {
      addBed(cx,cz,form,index);
      const phase=cx*19+cz*13;
      for (let i=0;i<form.shoots;i++) {
        const t=Math.sqrt(i/form.shoots);
        const scatter=.5+.5*Math.sin(i*73.23+phase*5.43);
        if (t>.50 && scatter<(t-.50)*1.61) continue;
        const angle=i*2.39996+phase+.09*Math.sin(17*i+phase);
        const {x,z,lift,warm}=samplePatch(cx,cz,form,t,angle);
        const rootLift=Math.max(-.003,lift);
        const size=(.60+.19*Math.sin(i*19+phase))*(.51+.65*(1-t*t));
        // Upright shoots break up each crown. Thinner branches fan out
        // at its edge, with just a few spanning the gap to the stone.
        if (i%4!==0 && (t<.68 || i%2!==0)) {
          shoot(x,z,angle,size,size*(.58+.34*scatter),rootLift-.002,warm);
          continue;
        }
        const yaw=Math.atan2(x-cx,z-cz)+.52*Math.sin(5*i+phase);
        const length=.029+.019*size+(t>.68 && scatter>.96 ? .027 : 0);
        const endX=x+length*Math.sin(yaw),endZ=z+length*Math.cos(yaw);
        if (!fits(x,z) || !fits(endX,endZ)) continue;
        const rootY=heightAt(x,z);
        const rim=samplePatch(cx,cz,form,Math.min(1,t+length/form.radius),angle);
        const pitch=Math.atan2(rootY+rootLift-heightAt(endX,endZ)-Math.max(0,rim.lift),length);
        details.runners.add(x,rootY+rootLift+.003,z,length,yaw,pitch,warm,length*(.48+.16*scatter));
      }
    }
    function plantForebankTip(point,i,angle,t) {
      const {x,z,lift,warm,mat}=point;
      const scatter=.5+.5*Math.sin(i*67.31+angle);
      if (mat.gap>.24+.63*scatter || lift<-.007 || !fits(x,z)) return;
      const soilY=heightAt(x,z);
      if (scatter<.25+.38*mat.crown) {
        const step=.014,top=soilY+mat.lift;
        const overX=heightAt(x+step,z)+(forebankSurface(x+step,z)?.lift ?? mat.lift);
        const overZ=heightAt(x,z+step)+(forebankSurface(x,z+step)?.lift ?? mat.lift);
        surfaceNormal.set(top-overX,1.55*step,top-overZ).normalize();
        const size=.41+.35*mat.crown+.19*scatter;
        shoot(x,z,angle,size,size*(.56+.23*scatter),lift-.002,warm,surfaceNormal);
        return;
      }
      // At the foot of a cushion the shoots lie along the slope. Sample the
      // destination height as well, so a twig stays in contact after sculpting.
      const yaw=mat.crown>.28 ? angle+.83*Math.sin(11*i) : 1.2+1.46*Math.sin(12*z-7*x)+1.12*Math.sin(5*i);
      const length=.030+.017*scatter+.015*(1-mat.crown);
      const ex=x+length*Math.sin(yaw),ez=z+length*Math.cos(yaw);
      if (!fits(ex,ez)) return;
      const end=forebankSurface(ex,ez);
      const y=soilY+lift;
      const endLift=end ? lift+end.blend*(end.lift-mat.lift) : lift;
      const pitch=Math.atan2(y-heightAt(ex,ez)-Math.max(0,endLift),length);
      if (mat.crown<.40 && i%4===0) {
        details.runners.add(x,y+.002,z,length,yaw,pitch,warm,.49*length);
      } else {
        const reach=length*Math.min(1.36,1/Math.max(.55,Math.cos(pitch)));
        details.leafy.add(x,y+.002,z,reach,yaw,pitch-.19*mat.crown,warm,length*(.71+.24*(1-t)));
      }
    }
    for (const [index,[cx,cz,kind]] of patches.entries()) {
      const phase=cx*19+cz*13, form=forms[kind];
      if (kind==='carpet' && planting?.shore && cx===planting.shore[0] && cz===planting.shore[1]) {
        for (const colony of bankColonies) plantBankColony(index,cx+colony.dx,cz+colony.dz,colony);
        continue;
      }
      const forebank=planting?.forebank?.some(([x,z,type])=>x===cx && z===cz && type===kind);
      if (form) addBed(cx,cz,form,index,forebank);
      if (kind==='cushion' && Math.cos(phase*1.7)>.02) {
        const size=.076+.019*Math.sin(phase);
        for (let k=0;k<4;k++) {
          const p=samplePatch(cx,cz,form,.39+.22*Math.sin(k*5+phase),phase+.64*Math.cos(k*3.8),forebank);
          if (fits(p.x,p.z) && Math.hypot(p.x,p.z)<1.26)
            details.capsules.add(p.x,heightAt(p.x,p.z)+p.lift,p.z,size*(1+.21*Math.sin(k*2)),phase+k*2,.10*Math.sin(k+phase),p.warm);
        }
      }
      const count=form?.shoots ?? 270;
      for (let i=0;i<count;i++) {
        const a=i*2.39996+phase, t=Math.sqrt(i/count);
        if (form) {
          const angle=a+.046*Math.sin(17*i+phase);
          const point=samplePatch(cx,cz,form,t,angle,forebank);
          const {x,z,lift,warm,mat}=point;
          if (mat && .5+.5*Math.sin(i*71.23+phase)<mat.blend) {
            plantForebankTip(point,i,angle,t);
            continue;
          }
          const spread=.9+.36*Math.sin(i*19+phase)+.26*(1-t);
          if (kind==='carpet' && i%3!==0) {
            const yaw=phase+.78*Math.sin(27*x+15*z)+.39*Math.sin(5*i);
            const length=.046+.025*spread;
            const endX=x+length*Math.sin(yaw),endZ=z+length*Math.cos(yaw);
            if (fits(x,z) && fits(endX,endZ)) {
              const pitch=Math.atan2(heightAt(x,z)-heightAt(endX,endZ),length);
              details.runners.add(x,heightAt(x,z)+lift+.003,z,length,yaw,pitch,warm);
            }
          } else {
            shoot(x,z,angle,spread,spread*(kind==='carpet' ? .48 : 1.12),lift-.002,warm);
          }
        } else {
          const r=.19*t*(1+.13*Math.cos(3*a+phase));
          shoot(cx+r*Math.cos(a),cz+r*Math.sin(a),a,1.05+.36*Math.sin(i*19+phase)+.46*(1-r/.21));
        }
      }
    }
    bed.setEnabled(indices.length>0);
    if (indices.length) {
      const normals=[];
      VertexData.ComputeNormals(positions,indices,normals,{useRightHandedSystem:scene.useRightHandedSystem});
      const data=new VertexData();
      Object.assign(data,{positions,indices,normals,colors,uvs});
      data.applyToMesh(bed);
    }
    mesh.setEnabled(matrices.length>0);
    if (matrices.length) {
      mesh.thinInstanceSetBuffer('matrix',Float32Array.from(matrices),16,true);
      mesh.thinInstanceSetBuffer('color',Float32Array.from(tints),4,true);
    }
    details.runners.flush();
    details.capsules.flush();
    details.leafy?.flush();
  }
  function covers(x,z) {
    return fits(x,z) && patches.some(([cx,cz,kind])=>{
      const form=forms[kind],radius=form?.radius ?? .19;
      return (x-cx)**2+(z-cz)**2 < (radius*.84)**2;
    });
  }
  rebuild();
  return {covers,meshes:[mesh,bed,details.runners.mesh,details.capsules.mesh,...(details.leafy ? [details.leafy.mesh] : [])],shootMaterial:mesh.material,bed,rebuild,patchForFace:face=>facePatches[face]};
}
