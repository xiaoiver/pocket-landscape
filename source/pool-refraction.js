import {Constants,MaterialPluginBase,RawTexture,Ray,Texture,Vector3,Vector4} from '@babylonjs/core';

export const waterIor=1.333, columnRange=.35;

// A point under a flat interface appears at depth d*tan(thetaWater)/tan(thetaAir).
// Only its projection changes. Lighting, contact shadows and collisions keep
// using the physical surface, including when the glass captures the contents.
class SubmergedProjection extends MaterialPluginBase {
  constructor(material,field) {
    super(material,'Shallow water · apparent depth',228);
    this.field=field;
    this._enable(true);
  }
  getSamplers(names) { names.push('poolColumns'); }
  getUniforms() { return {ubo:[{name:'opticalPool',size:4,type:'vec4'}],vertex:'uniform vec4 opticalPool;'}; }
  bindForSubMesh(buffer) {
    const {origin,texture,enabled}=this.field;
    buffer.updateFloat4('opticalPool',origin.x,origin.y,origin.z,enabled() ? origin.w : 0);
    buffer.setTexture('poolColumns',texture);
  }
  getCustomCode(stage) {
    if (stage!=='vertex') return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS:`
        uniform sampler2D poolColumns;
        vec2 columnAndWall(vec2 uv) {
          return texture2D(poolColumns,uv+.5).rg*vec2(${columnRange},2.);
        }`,
      CUSTOM_VERTEX_MAIN_END:`
        float submerged=opticalPool.z-worldPos.y;
        vec2 local=(worldPos.xz-opticalPool.xy)*opticalPool.w;
        if (opticalPool.w>0. && submerged>0. && submerged<${columnRange}+.02
            && vEyePosition.y>opticalPool.z && max(abs(local.x),abs(local.y))<.5) {
          vec3 air=normalize(vEyePosition.xyz-vec3(worldPos.x,opticalPool.z,worldPos.z));
          float cosWater=sqrt(1.-(1.-air.y*air.y)/(${waterIor}*${waterIor}));
          vec2 exitUV=local+opticalPool.w*submerged*air.xz/(${waterIor}*cosWater);
          vec2 bed=columnAndWall(local);
          // Where a straight sight line leaves through the side glass, keep
          // the section still. The transition widens at grazing angles.
          vec2 directExit=worldPos.xz+submerged*air.xz/max(.001,air.y);
          float outward=max(0.,length(directExit)-length(worldPos.xz));
          float wet=smoothstep(.001,.013,min(bed.x,columnAndWall(exitUV).x))
            *smoothstep(outward,outward*1.75+.035,bed.y)
            *(1.-smoothstep(.004,.020,submerged-bed.x));
          float lift=wet*submerged*(1.-air.y/(${waterIor}*cosWater));
          gl_Position+=viewProjection[1]*lift;
        }`,
    };
  }
}

export function createPoolRefraction(water,size,extent) {
  const scene=water.getScene();
  const engine=scene.getEngine();
  if (!engine.getCaps().maxVertexTextureImageUnits) return null;
  const pixels=new Uint8Array(4*size*size);
  const texture=RawTexture.CreateRGBATexture(pixels,size,size,scene,false,false,Texture.BILINEAR_SAMPLINGMODE,Constants.TEXTURETYPE_UNSIGNED_BYTE);
  texture.wrapU=texture.wrapV=Texture.CLAMP_ADDRESSMODE;
  texture.gammaSpace=false;
  const origin=new Vector4(),scale=(size-1)/(2*extent),materials=new Set();
  const enabled=()=>origin.w>0 && water.isEnabled();
  function sample(x,z,channel) {
    const u=(x-origin.x)*scale+(size-1)/2,v=(z-origin.y)*scale+(size-1)/2;
    const i=Math.floor(u),j=Math.floor(v);
    if (i<0 || j<0 || i>=size-1 || j>=size-1) return 0;
    const a=u-i,b=v-j,k=4*(j*size+i)+channel,row=k+4*size;
    return ((1-b)*((1-a)*pixels[k]+a*pixels[k+4])+b*((1-a)*pixels[row]+a*pixels[row+4]))/255;
  }
  const columnAt=(x,z)=>sample(x,z,0)*columnRange;
  function apparentLift(point,eye) {
    const d=origin.z-point.y,column=columnAt(point.x,point.z);
    if (!enabled() || d<=0 || eye.y<=origin.z || d>=column+.020) return 0;
    const air=new Vector3(eye.x-point.x,eye.y-origin.z,eye.z-point.z).normalize();
    const ratio=1/Math.sqrt(waterIor**2-1+air.y**2);
    const exit=columnAt(point.x+d*ratio*air.x,point.z+d*ratio*air.z);
    const straight=d/Math.max(.001,air.y);
    const outward=Math.max(0,Math.hypot(point.x+straight*air.x,point.z+straight*air.z)-Math.hypot(point.x,point.z));
    const wall=2*sample(point.x,point.z,1);
    const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
    const wet=smooth((Math.min(column,exit)-.001)/.012)*smooth((wall-outward)/(.75*outward+.035))
      *(1-smooth((d-column-.004)/.016));
    return d*wet*(1-air.y*ratio);
  }
  return {
    pixels,apparentLift,
    attach(material) {
      if (!material || materials.has(material)) return;
      materials.add(material);
      new SubmergedProjection(material,{origin,texture,enabled});
    },
    update(pool) {
      origin.set(pool?.x ?? 0,pool?.z ?? 0,pool?.level ?? 0,pool ? scale/size : 0);
      if (pool) texture.update(pixels);
    },
    // Trace the pointer from the waterline to the physical bed. An object
    // picked in front of the water (including the eraser's water hit) wins.
    pickThrough(hit,accept) {
      if (!enabled() || !materials.has(hit?.pickedMesh?.material) || !hit.ray) return hit;
      const {origin:eye,direction:v}=hit.ray;
      if (eye.y<=origin.z || v.y>=-.001) return hit;
      const distance=(origin.z-eye.y)/v.y;
      if (distance>=hit.distance) return hit;
      const entry=eye.add(v.scale(distance));
      if (columnAt(entry.x,entry.z)<=.001) return hit;
      const bent=new Vector3(v.x/waterIor,-Math.sqrt(1-(1-v.y*v.y)/waterIor**2),v.z/waterIor);
      const pick=dir=>scene.pickWithRay(new Ray(entry,dir,columnRange/-dir.y),m=>materials.has(m.material) && accept(m));
      const under=pick(bent);
      if (!under?.pickedPoint) return hit;
      const depth=origin.z-under.pickedPoint.y;
      if (depth<=0) return hit;
      // The projection blends out at the bank and glass. Match that blend
      // when selecting a tiny stone alongside the edge.
      const scaleY=1-apparentLift(under.pickedPoint,eye)/depth;
      if (scaleY>.998) return hit;
      if (Math.abs(scaleY-v.y/(waterIor*bent.y))<.005) return under;
      const partial=pick(new Vector3(v.x*scaleY,v.y,v.z*scaleY).normalize());
      return partial?.hit ? partial : hit;
    },
  };
}
