import {Color3,Mesh,PBRMaterial,RawTexture,Texture,VertexData} from '@babylonjs/core';

// A small shared blade texture. The central rib forks into fine veins, under
// a broken silver bloom. Both leaf forms have the same matte, felted surface.
function leafTexture(scene) {
  const size=128, pixels=new Uint8Array(size*size*4);
  let seed=72813;
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u=Math.abs(2*(x+.5)/size-1), v=(y+.5)/size;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const dust=seed/4294967296;
    const vein=Math.cos(47*u-12*v-4*u*v+1.6*Math.sin(5*v+u));
    const rib=21*Math.exp(-38*u)+12*Math.max(0,vein)**9;
    const light=rib+10*v-13*u*u+(dust-.5)*14;
    pixels.set([99+light,143+light,107+light+(dust>.86 ? 8 : 0),255],4*(y*size+x));
  }
  const texture=RawTexture.CreateRGBATexture(pixels,size,size,scene,true,false,Texture.TRILINEAR_SAMPLINGMODE);
  texture.name='Staghorn · felt and veins';
  texture.gammaSpace=true;
  texture.wrapU=texture.wrapV=Texture.CLAMP_ADDRESSMODE;
  return texture;
}

export function createStaghornFern(scene) {
  const positions=[],uvs=[],colors=[],indices=[];
  function vertex(x,y,z,u,v,r,g,b) {
    positions.push(x,y,z); uvs.push(u,v); colors.push(r,g,b,1);
    return positions.length/3-1;
  }
  // Shields wrap around the root crown. The older shield shows a papery
  // ochre margin below the fresh green shields.
  function shield(angle,width,height,layer,old) {
    const sides=36, rings=7;
    function point(radius,theta) {
      const across=radius*Math.cos(theta), up=radius*Math.sin(theta);
      const yaw=angle+across*width;
      const scallop=.017*Math.max(0,up)**2*Math.cos(5*Math.PI*across+.7*angle);
      const h=height*(.50+.48*up)+scallop;
      const depth=layer+.108*(1-radius*radius)+.041*(1+up);
      const tone=.70+.22*(1+up)*.5+.10*Math.cos(12*across-2*up);
      return vertex(depth*Math.cos(yaw),h,depth*Math.sin(yaw),.5+.49*across,.5+.49*up,
        tone*(old ? 1.47 : .82),tone*(old ? .59 : .98),tone*(old ? .31 : .70));
    }
    const center=point(0,0);
    for (let ring=1;ring<=rings;ring++) {
      const start=positions.length/3;
      for (let i=0;i<sides;i++) point(ring/rings,2*Math.PI*i/sides);
      for (let i=0;i<sides;i++) {
        const a=start+i,b=start+(i+1)%sides;
        if (ring===1) indices.push(center,b,a);
        else indices.push(a-sides,b,a,a-sides,b-sides,b);
      }
    }
  }
  shield(.85,1.86,.274,.061,true);
  shield(3.12,1.67,.315,.068,false);
  shield(5.08,1.58,.294,.080,false);

  // Each fork inherits half of its parent's last row of vertices. The leaf
  // stays a single folded blade right up to the notch between the two lobes.
  function frond(angle,length,reach,droop,forks) {
    const alongX=Math.cos(angle),alongZ=Math.sin(angle);
    const firstFork=.44+.045*Math.sin(2*angle);
    const secondFork=side=>.73+.037*Math.sin(angle+side*2);
    function strip(lo,hi,start,end,level,previous) {
      const middle=(lo+hi)/2, side=middle<8 ? -1 : 1;
      const split=secondFork(side), tine=middle%8<4 ? -1 : 1;
      const steps=level===0 ? 9 : 6;
      for (let row=previous ? 1 : 0;row<=steps;row++) {
        const next=[];
        for (let i=lo;i<=hi;i++) {
          const u=i/8-1, local=2*(i-lo)/(hi-lo)-1;
          let t=start+(end-start)*row/steps;
          if (end===1) t-=.024*local*local*(row/steps)**3;
          const fork1=Math.max(0,(t-firstFork)/(1-firstFork));
          const fork2=Math.max(0,(t-split)/(1-split));
          const halfWidth=.016+.132*Math.sin(Math.PI*t)**.72;
          let span=u*halfWidth;
          if (level>=1) span+=side*.180*fork1**1.18;
          if (level===2) span+=tine*.079*fork2**1.06;
          span+=.038*t*t*Math.sin(angle+2*t);
          // Unequal lobe lengths and a twisting trough keep both forks legible
          // from the side as a mature frond bends back over the shield.
          const growth=t-.075*fork1*(1+side*Math.sin(angle))-
            (level===2 ? .039*fork2*(1+tine*Math.cos(angle)) : 0);
          const cup=.034*(1-Math.abs(u))*Math.sin(Math.PI*t);
          const outward=.022+length*(reach*growth**2+.092*Math.sin(Math.PI*growth)+cup+.50*span*Math.sin(angle+2.4*t));
          const y=.090+length*(.93*Math.sin(1.74*growth)-droop*growth**2.8-.34*span*Math.cos(angle+3.2*t));
          const light=.49+.40*t+.12*Math.cos(Math.PI*u)+.11*Math.sin(angle);
          next.push(vertex(outward*alongX-length*span*alongZ,y,outward*alongZ+length*span*alongX,
            (u+1)/2,t,light*.94,light,light*(.93+.10*t)));
        }
        if (previous) for (let i=0;i<next.length-1;i++)
          indices.push(previous[i],next[i],previous[i+1],previous[i+1],next[i],next[i+1]);
        previous=next;
      }
      if (level<forks) {
        const half=(hi-lo)/2;
        for (const [left,right,edge] of [[lo,middle,previous.slice(0,half+1)],[middle,hi,previous.slice(half)]]) {
          const branchSide=(left+right)/2<8 ? -1 : 1;
          strip(left,right,end,level+1===forks ? 1 : secondFork(branchSide),level+1,edge);
        }
      }
    }
    strip(0,16,0,firstFork,0,null);
  }
  frond(.23,.83,.52,.12,2);
  frond(1.43,.76,.82,.56,2);
  frond(2.78,.86,.48,.10,2);
  frond(3.82,.68,.71,.43,1);
  frond(4.91,.78,.67,.39,2);
  frond(5.66,.49,.48,.07,1);

  const normals=[];
  VertexData.ComputeNormals(positions,indices,normals,{useRightHandedSystem:scene.useRightHandedSystem});
  const mesh=new Mesh('Staghorn fern',scene);
  Object.assign(new VertexData(),{positions,indices,normals,uvs,colors}).applyToMesh(mesh);
  const material=new PBRMaterial('Staghorn · silver-green fronds',scene);
  material.albedoTexture=leafTexture(scene);
  material.metallic=0;
  material.sheen.isEnabled=true;
  material.sheen.color=new Color3(.75,.83,.74);
  material.sheen.intensity=.13; material.sheen.roughness=.88;
  mesh.material=material;
  return mesh;
}
