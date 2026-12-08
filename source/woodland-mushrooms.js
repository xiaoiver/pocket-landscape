import {Material,Mesh,PBRMaterial,RawTexture,Texture,VertexData} from '@babylonjs/core';

const tau=2*Math.PI;
// Height is measured to the underside of the cap. The youngest fruit still
// has a domed cap; the tallest has opened far enough to show its gills.
const cluster=[
  {x:-.031,z:-.022,height:.151,radius:.069,dome:.48,lean:-.017,tilt:.17,gills:23},
  {x:.056,z:.022,height:.098,radius:.048,dome:.66,lean:.012,tilt:-.10,gills:19},
  {x:-.035,z:.051,height:.064,radius:.032,dome:.86,lean:.006,tilt:.07,gills:15},
];

// One small shared texture supplies fine tawny fibres and flecks in the
// caps. Map it lengthwise on the stems to give them a much finer grain.
function skinTexture(scene) {
  const size=128,pixels=new Uint8Array(size*size*4);
  let seed=7591;
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/4294967296,dx=(x+.5)/size-.5,dy=(y+.5)/size-.5;
    const a=Math.atan2(dy,dx),r=Math.hypot(dx,dy);
    const patch=Math.sin(22*dx+3*Math.sin(12*dy))*Math.cos(23*dy-2*Math.sin(18*dx));
    const fibre=r*Math.sin(94*a+4*Math.sin(7*a)+6*r);
    const shade=232+8*patch+10*fibre+13*(noise-.5)-(noise>.986 ? 35 : 0);
    const offset=(y*size+x)*4;
    pixels[offset]=shade+3;pixels[offset+1]=shade;pixels[offset+2]=shade-4;pixels[offset+3]=255;
  }
  return RawTexture.CreateRGBATexture(pixels,size,size,scene,true,false,Texture.TRILINEAR_SAMPLINGMODE);
}

export function createMushroomTemplate(scene) {
  const positions=[],colors=[],indices=[],normals=[],uvs=[],feet=[];
  function vertex(x,y,z,r,g,b) {
    positions.push(x,y,z);colors.push(r,g,b,1);
  }
  // Follow each surface from foot to crown. Single vertices at the poles
  // keep their normals smooth without coincident rings at the stems or caps.
  function surface(rings,sides,sample) {
    let prevStart,prevCount;
    for (const [radius,level] of rings) {
      const count=radius===0 ? 1 : sides, start=positions.length/3;
      for (let j=0;j<count;j++) sample(radius,level,tau*j/count);
      if (prevCount) {
        for (let j=0;j<sides;j++) {
          const next=(j+1)%sides;
          if (prevCount===1) indices.push(prevStart,start+j,start+next);
          else if (count===1) indices.push(prevStart+j,start,prevStart+next);
          else indices.push(prevStart+j,start+j,prevStart+next,prevStart+next,start+j,start+next);
        }
      }
      prevStart=start;prevCount=count;
    }
  }

  for (const [i,{x,z,height,radius,dome,lean,tilt,gills}] of cluster.entries()) {
    const start=positions.length;
    const stem=[[0,-.12],[.19,-.12],[.20,.04],[.15,.28],[.12,.66],[.13,.91],[.17,1.06],[0,1.06]];
    surface(stem,16,(width,t,a)=>{
      const curve=Math.max(0,t);
      const grain=.5+.5*Math.cos(7*a+.55*t+i);
      const w=width*radius*(.95+.08*grain);
      const light=.79+.12*curve+.09*grain;
      const earth=Math.max(0,1-4*curve);
      vertex(x+lean*curve*curve+w*Math.cos(a),height*t,
        z+radius*.095*Math.sin(Math.PI*curve)+w*Math.sin(a),
        (.80-.28*earth)*light,(.71-.32*earth)*light,(.55-.30*earth)*light);
      uvs.push(.5+.3*Math.cos(a),.35+.09*t+.07*Math.sin(a));
    });
    // The negative levels run radially outward under the cap. Each raised
    // gill is geometry, so its highlight follows the window as the jar turns.
    const cap=[[0,-1],[.15,-1],[.37,-1],[.65,-1],[.87,-1],[.98,-1],[1,0],
      [.98,.10],[.92,.30],[.77,.59],[.54,.83],[.28,.96],[0,1]];
    surface(cap,gills*4,(u,level,a)=>{
      const wave=Math.sin(3*a+i)+.57*Math.cos(5*a-.8*i);
      const spread=radius*u*(1+.032*u*wave);
      const dx=spread*Math.cos(a),dz=spread*Math.sin(a)*(.95+.018*i);
      const rim=radius*(.035*wave*u*u+tilt*dz/radius);
      let y,r,g,b;
      if (level<0) {
        const ridge=(.5+.5*Math.cos(gills*a+.33*Math.sin(2*a+i)+.52*u))**3;
        const depth=Math.sin(Math.PI*u)**.66;
        y=radius*(.043*(1-u)-.13*depth*ridge);
        const light=.49+.36*ridge+.15*u;
        r=.81*light;g=.66*light;b=.46*light;
      } else {
        y=radius*dome*level;
        const bloom=.5+.5*Math.sin(4*a+9*u+i)*Math.cos(5*u-3*a);
        const striation=.043*Math.cos(gills*a)*u**5+.044*u*bloom;
        const light=1+striation-.055*i;
        r=(.43+.27*u)*light;g=(.224+.25*u)*light;b=(.094+.174*u)*light;
      }
      vertex(x+lean+dx,height+y+rim,z+dz,r,g,b);
      uvs.push(.5+.47*u*Math.cos(a+i),.5+.47*u*Math.sin(a+i));
    });
    feet.push({x,z,start,end:positions.length});
  }
  const mesh=new Mesh('Woodland mushrooms',scene);
  VertexData.ComputeNormals(positions,indices,normals,{useRightHandedSystem:scene.useRightHandedSystem});
  const data=Object.assign(new VertexData(),{positions,indices,normals,uvs,colors});
  data.applyToMesh(mesh,true);
  mesh.sideOrientation=Material.CounterClockWiseSideOrientation;
  const material=new PBRMaterial('Ochre caps and ivory stems',scene);
  material.albedoTexture=skinTexture(scene);
  material.metallic=0;material.roughness=.87;
  mesh.material=material;mesh.setEnabled(false);
  mesh.refreshBoundingInfo();
  const bounds=mesh.getBoundingInfo().boundingBox;
  const radius=Math.hypot(Math.max(-bounds.minimum.x,bounds.maximum.x),Math.max(-bounds.minimum.z,bounds.maximum.z));
  return {mesh,scale:1,radius,height:bounds.maximum.y,
    seatFeet(target,heightAt) {
      const adjusted=positions.slice(),scale=target.scaling.x;
      const {x,y,z}=target.position,c=Math.cos(target.rotation.y),s=Math.sin(target.rotation.y);
      for (const foot of feet) {
        const wx=x+scale*(c*foot.x+s*foot.z),wz=z+scale*(c*foot.z-s*foot.x);
        const lift=(heightAt(wx,wz)-y)/scale;
        for (let j=foot.start+1;j<foot.end;j+=3) adjusted[j]+=lift;
      }
      target.updateVerticesData('position',adjusted,true);
    },
  };
}
