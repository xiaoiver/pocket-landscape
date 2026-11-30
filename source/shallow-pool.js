import {isPapercut} from './papercut.js';
import {Mesh,ShaderMaterial,VertexData} from '@babylonjs/core';

const reach=.57;
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};

export function readPool(p) {
  if (p && [p.x,p.z,p.level].every(Number.isFinite) && Math.hypot(p.x,p.z)<=1.33 &&
      p.level>.1 && p.level<2.6) return {x:p.x,z:p.z,level:p.level};
  return null;
}

// On a slope, settle into the lower part of the footprint instead of building
// a tall retaining wall on the downhill side.
export function placePool(x,z,heightAt) {
  const inset=Math.min(1,1.31/(Math.hypot(x,z) || 1));
  x*=inset; z*=inset;
  const center=heightAt(x,z);
  let low=center;
  for (let i=0;i<12;i++) {
    const angle=i*Math.PI/6, dx=.36*Math.cos(angle),dz=.26*Math.sin(angle);
    const u=x+.96*dx-.28*dz,v=z+.28*dx+.96*dz;
    if (Math.hypot(u,v)<1.31) low=Math.min(low,heightAt(u,v));
  }
  return {x,z,level:Math.min(center+.043,low+.081)};
}

// A low silt lip contains the water even on a flat bed. Its outside blends
// back into the existing soil, while higher ground always breaks the surface.
function basinRadius(pool,x,z) {
  const dx=x-pool.x,dz=z-pool.z, u=(.96*dx+.28*dz)/.42,v=(-.28*dx+.96*dz)/.31;
  const angle=Math.atan2(v,u), seed=pool.x*4+pool.z*3;
  return Math.hypot(u,v)/(1+.09*Math.sin(3*angle+seed)+.055*Math.cos(5*angle-seed));
}

export function nearPool(pool,x,z) {
  return Boolean(pool && basinRadius(pool,x,z)<1.40);
}

export function bankSurface(pool,x,z,bed) {
  if (!pool || Math.abs(x-pool.x)>reach || Math.abs(z-pool.z)>reach) return bed;
  const r=basinRadius(pool,x,z);
  if (r>=1.24) return bed;
  const profile=pool.level-.068+.093*smooth((r-.42)/.55);
  return bed+Math.max(0,profile-bed)*(1-smooth((r-.98)/.26));
}

export function poolDepth(pool,heightAt,limit,x,z) {
  return Math.min(pool.level-heightAt(x,z),limit-Math.hypot(x,z),.35*(1-basinRadius(pool,x,z)));
}

// Clip each grid triangle at zero water depth. Dry islands and disconnected
// shallows are possible. Interpolated crossings keep the shoreline smooth.
export function poolGeometry(pool,heightAt,limit) {
  const positions=[],indices=[],uvs=[];
  const segments=42,extent=.5;
  function emit(p) {
    indices.push(positions.length/3);
    positions.push(p.x,pool.level,p.z);
    uvs.push(p.d,0);
  }
  function triangle(a,b,c) {
    if (a.d<=0 && b.d<=0 && c.d<=0) return;
    if (a.d>0 && b.d>0 && c.d>0) {emit(a);emit(b);emit(c);return;}
    const wet=[];
    let prev=c;
    for (const p of [a,b,c]) {
      if ((prev.d>0)!==(p.d>0)) {
        const t=prev.d/(prev.d-p.d);
        wet.push({x:prev.x+(p.x-prev.x)*t,z:prev.z+(p.z-prev.z)*t,d:0});
      }
      if (p.d>0) wet.push(p);
      prev=p;
    }
    for (let i=1;i<wet.length-1;i++) {emit(wet[0]);emit(wet[i]);emit(wet[i+1]);}
  }
  let last;
  for (let j=0;j<=segments;j++) {
    const row=[],z=pool.z+extent*(2*j/segments-1);
    for (let i=0;i<=segments;i++) {
      const x=pool.x+extent*(2*i/segments-1);
      const d=poolDepth(pool,heightAt,limit,x,z);
      row.push({x,z,d});
      if (i && last) {
        triangle(last[i-1],row[i-1],last[i]);
        triangle(last[i],row[i-1],row[i]);
      }
    }
    last=row;
  }
  return {positions,indices,uvs};
}

const vertexSource=`
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world,worldViewProjection;
varying vec3 point;
varying float depth;
void main() {
  point=(world*vec4(position,1.)).xyz;
  depth=uv.x;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;

const fragmentSource=`
precision highp float;
varying vec3 point;
varying float depth;
uniform mat4 windowInverse;
uniform vec4 opening;
uniform float stileWidth,daylight,paper;
uniform vec3 eye,lamp;
uniform sampler2D garden;
void main() {
  vec3 view=normalize(eye-point);
  // The water is still. Only the very shallow meniscus bends the reflection.
  float edge=(1.-smoothstep(.001,.025,depth));
  vec3 n=normalize(vec3(edge*.018*sin(31.*point.x+9.*point.z),1.,edge*.014*cos(26.*point.z)));
  if (paper>.5) {
    // Broad triangular folds redirect the window and lamp reflections as the jar turns.
    vec2 tile=point.xz*mat2(4.8,-3.1,2.7,5.3);
    vec2 cell=fract(tile);
    float face=smoothstep(.47,.53,(cell.x+cell.y)*.5);
    n=normalize(vec3(.11*(face-.5)+.043*sin(floor(tile.y)*4.3),1.,.093*(.5-face)));
  }
  vec3 bounce=reflect(-view,n);
  vec3 p=(windowInverse*vec4(point,1.)).xyz, r=(windowInverse*vec4(bounce,0.)).xyz;
  float t=-p.z/min(r.z,-.0001);
  vec2 hit=p.xy+t*r.xy;
  vec2 uv=vec2(.5-hit.x/opening.x,(hit.y-opening.z)/opening.y);
  float border=min(min(opening.x*.5-abs(hit.x),hit.y-opening.z),opening.z+opening.y-hit.y);
  float pane=step(r.z,-.0001)*step(0.,t)*smoothstep(.04,.10,border)
      *smoothstep(stileWidth*.45,stileWidth*.70+.015,abs(hit.x-opening.w));
  vec3 sky=texture2D(garden,clamp(uv,0.,1.)).rgb;
  float fresnel=.05+.82*pow(1.-clamp(view.y,0.,1.),3.);
  float windowLight=pane*(.22+.94*fresnel)*daylight;
  vec3 lampRay=normalize(lamp-point);
  float glint=smoothstep(.982,.996,dot(bounce,lampRay))*(1.-step(.08,daylight));
  float wet=.15+.15*smoothstep(0.,.065,depth);
  float sheen=(.08+.12*fresnel)*daylight;
  float lip=(1.-smoothstep(.004,.015,depth))*(.045+.085*pane)*daylight;
  vec3 water=mix(vec3(.044,.117,.115),vec3(.10,.20,.18),daylight);
  vec3 reflected=mix(vec3(.81,.88,.84),sky,.72);
  float alpha=wet+windowLight+sheen+lip+glint*.24;
  vec3 color=(water*wet+reflected*windowLight+vec3(.38,.52,.51)*sheen+vec3(.69,.74,.66)*lip+vec3(.99,.72,.40)*glint*.24)/alpha;
  if (paper>.5) {
    float fold=clamp(.51+4.6*dot(n.xz,view.xz),0.,1.);
    vec3 silver=mix(vec3(.29,.38,.38),vec3(.68,.75,.71),fold)*(.38+.62*daylight);
    float lampFold=smoothstep(.86,.997,dot(bounce,lampRay))*(1.-step(.08,daylight));
    color=mix(silver,vec3(.92,.94,.88),pane*daylight*(.45+.38*fold))+vec3(.82,.58,.31)*lampFold;
    alpha=.90;
  }
  gl_FragColor=vec4(color,min(.91,alpha)*smoothstep(0.,.009,depth));
}`;

export function createShallowPool(scene,glass,desk) {
  const mesh=new Mesh('Shallow pool',scene);
  mesh.setEnabled(false);
  mesh.alphaIndex=0;
  const mat=new ShaderMaterial('Still water · casement reflection',scene,{vertexSource,fragmentSource},{
    attributes:['position','uv'],uniforms:['world','worldViewProjection','windowInverse','opening','stileWidth','daylight','paper','eye','lamp'],
    samplers:['garden'],needAlphaBlending:true,
  });
  mat.backFaceCulling=false;
  const win=desk.casement.reflection;
  mat.setMatrix('windowInverse',win.inverse);
  mat.setVector4('opening',win.opening);
  mat.setFloat('stileWidth',win.stileWidth);
  mat.setTexture('garden',win.photo);
  mat.onBindObservable.add(()=>{
    mat.setFloat('paper',isPapercut(scene) ? 1 : 0);
    mat.setVector3('eye',scene.activeCamera.globalPosition);
    mat.setFloat('daylight',desk.weather==='night' ? .055 : desk.weather==='rain' ? .46 : 1);
    mat.setVector3('lamp',desk.lamp.light.getAbsolutePosition());
  });
  mesh.material=mat;
  glass.addContents?.([mesh]);
  function rebuild(pool,heightAt,limit) {
    const data=pool && poolGeometry(pool,heightAt,limit);
    mesh.setEnabled(Boolean(data?.indices.length));
    if (data?.indices.length) Object.assign(new VertexData(),data).applyToMesh(mesh);
  }
  return {mesh,rebuild};
}
