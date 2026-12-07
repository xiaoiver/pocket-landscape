import {isPapercut} from './papercut.js';
import {isEngraving} from './handmade-surface.js';
import {Constants,Mesh,ShaderMaterial,VertexData} from '@babylonjs/core';

const reach=.57;
const maxRipples=24, rippleLifetime=.80;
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

// Sweep the lowest point of the pebble between physics poses. A rolling pebble
// can also enter sideways from a bank that lies below the water plane.
export function poolEntry(pool,heightAt,limit,from,to) {
  if (to.y>pool.level) return null;
  const dx=to.x-from.x,dz=to.z-from.z;
  function wet(t) {
    const x=from.x+t*dx,z=from.z+t*dz;
    return Math.abs(x-pool.x)<=reach && Math.abs(z-pool.z)<=reach && poolDepth(pool,heightAt,limit,x,z)>0;
  }
  let start=from.y>pool.level ? (from.y-pool.level)/(from.y-to.y) : 0;
  if (wet(start)) {
    if (from.y<=pool.level) return null;
  } else {
    if (!wet(1)) return null;
    let end=1;
    for (let i=0;i<8;i++) {
      const mid=(start+end)*.5;
      if (wet(mid)) end=mid; else start=mid;
    }
    start=end;
  }
  return {x:from.x+start*dx,z:from.z+start*dz};
}

// Clip each grid triangle at zero water depth. Dry islands and disconnected
// shallows are possible. Interpolated crossings keep the shoreline smooth.
export const poolGridSize=43, poolGridExtent=.5;
export function poolGeometry(pool,heightAt,limit,moisture) {
  const positions=[],indices=[],uvs=[];
  const segments=poolGridSize-1,extent=poolGridExtent,step=2*extent/segments,band=.085;
  const x0=pool.x-extent,z0=pool.z-extent;
  const shoreSq=new Float32Array((segments+1)**2).fill(band*band);
  const vertices=[];
  // Only the near bank carries contour cuts. Measure from the actual clipped
  // segments so a steep island and a gently shelving shore have the same line width.
  function traceBank(a,b) {
    const dx=b.x-a.x,dz=b.z-a.z,lengthSq=dx*dx+dz*dz;
    const col0=Math.max(0,Math.ceil((Math.min(a.x,b.x)-band-x0)/step));
    const col1=Math.min(segments,Math.floor((Math.max(a.x,b.x)+band-x0)/step));
    const row0=Math.max(0,Math.ceil((Math.min(a.z,b.z)-band-z0)/step));
    const row1=Math.min(segments,Math.floor((Math.max(a.z,b.z)+band-z0)/step));
    for (let j=row0;j<=row1;j++) for (let i=col0;i<=col1;i++) {
      const x=x0+i*step-a.x,z=z0+j*step-a.z;
      const t=lengthSq ? Math.min(1,Math.max(0,(x*dx+z*dz)/lengthSq)) : 0;
      const k=j*(segments+1)+i;
      shoreSq[k]=Math.min(shoreSq[k],(x-t*dx)**2+(z-t*dz)**2);
    }
  }
  function triangle(a,b,c) {
    if (a.d<=0 && b.d<=0 && c.d<=0) return;
    if (a.d>0 && b.d>0 && c.d>0) {vertices.push(a,b,c);return;}
    const wet=[];
    let prev=c,firstCrossing;
    for (const p of [a,b,c]) {
      if ((prev.d>0)!==(p.d>0)) {
        const t=prev.d/(prev.d-p.d);
        const crossing={x:prev.x+(p.x-prev.x)*t,z:prev.z+(p.z-prev.z)*t,d:0};
        wet.push(crossing);
        if (firstCrossing) traceBank(firstCrossing,crossing);
        else firstCrossing=crossing;
      }
      if (p.d>0) wet.push(p);
      prev=p;
    }
    for (let i=1;i<wet.length-1;i++) vertices.push(wet[0],wet[i],wet[i+1]);
  }
  let last;
  for (let j=0;j<=segments;j++) {
    const row=[],z=pool.z+extent*(2*j/segments-1);
    for (let i=0;i<=segments;i++) {
      const x=pool.x+extent*(2*i/segments-1);
      const d=poolDepth(pool,heightAt,limit,x,z);
      const index=j*poolGridSize+i;
      if (moisture) moisture[index]=d>0 ? 255 : 0;
      row.push({x,z,d,index});
      if (i && last) {
        triangle(last[i-1],row[i-1],last[i]);
        triangle(last[i],row[i-1],row[i]);
      }
    }
    last=row;
  }
  // The same clipped contour wets the exposed bank around islands and inlets.
  if (moisture) for (let i=0;i<moisture.length;i++) {
    if (!moisture[i]) moisture[i]=Math.round(255*Math.max(0,1-Math.sqrt(shoreSq[i])/band));
  }
  for (const p of vertices) {
    indices.push(positions.length/3);
    positions.push(p.x,pool.level,p.z);
    uvs.push(p.d,p.d>0 ? Math.sqrt(shoreSq[p.index]) : 0);
  }
  return {positions,indices,uvs};
}

const vertexSource=`
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world,worldViewProjection;
varying vec3 point;
varying vec2 waterDepthAndBank;
void main() {
  point=(world*vec4(position,1.)).xyz;
  waterDepthAndBank=uv;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;

const fragmentSource=`
precision highp float;
varying vec3 point;
varying vec2 waterDepthAndBank;
uniform mat4 windowInverse;
uniform vec4 opening;
uniform float stileWidth,daylight,paper,engraving;
uniform vec3 eye,lamp;
uniform sampler2D garden;
uniform int rippleCount;
uniform vec4 impactWaves[${maxRipples}];
float bankCut(float shore,float offset,float width) {
  float aa=max(.0003,fwidth(shore)*.55);
  return 1.-smoothstep(width-aa,width+aa,abs(shore-offset));
}
void main() {
  float depth=waterDepthAndBank.x;
  vec3 view=normalize(eye-point);
  float edge=(1.-smoothstep(.001,.025,depth));
  vec3 n=normalize(vec3(edge*.018*sin(31.*point.x+9.*point.z),1.,edge*.014*cos(26.*point.z)));
  if (paper>.5) {
    // Broad triangular folds redirect the window and lamp reflections as the jar turns.
    vec2 tile=point.xz*mat2(4.8,-3.1,2.7,5.3);
    vec2 cell=fract(tile);
    float face=smoothstep(.47,.53,(cell.x+cell.y)*.5);
    n=normalize(vec3(.11*(face-.5)+.043*sin(floor(tile.y)*4.3),1.,.093*(.5-face)));
  }
  vec2 tilt=vec2(0.);
  float crest=0.;
  float pixel=max(.001,length(fwidth(point.xz))*.55);
  for (int i=0;i<${maxRipples};i++) {
    if (i>=rippleCount) break;
    vec4 wave=impactWaves[i]; // centre xz, age in seconds, impact strength
    vec2 delta=point.xz-wave.xy;
    float dist=length(delta);
    float radius=.010+wave.z*(.28+.18*wave.w);
    float offset=dist-radius;
    float width=.012+.009*wave.z+pixel;
    float ring=1.-smoothstep(0.,width,abs(offset));
    float weight=wave.w*(1.-smoothstep(.08,${rippleLifetime},wave.z))*ring;
    tilt+=delta/max(dist,.001)*clamp(offset/width,-1.,1.)*weight;
    crest+=weight;
  }
  if (rippleCount>0) n=normalize(n+vec3(tilt.x,0.,tilt.y)*.85);
  crest=min(crest,1.)*smoothstep(0.,.008,depth);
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
  if (engraving>.5) {
    float shore=waterDepthAndBank.y;
    float wetEdge=smoothstep(0.,.013,shore);
    // The back of the window frame is dark in the reflection. Its panes and
    // the reflected lamp reserve paper according to the same rays as still water.
    float skyValue=dot(sky,vec3(.213,.715,.072));
    float daylightPrint=pane*daylight*step(.08,daylight);
    float lampFacing=dot(bounce,lampRay);
    float lampPrint=(1.-step(.08,daylight))*(.25*smoothstep(.982,.997,lampFacing)
                                            +.75*smoothstep(.9965,.9997,lampFacing));
    float reserve=clamp(daylightPrint*(.43+.65*skyValue)+lampPrint,0.,1.);
    // The cuts run across the reflected light and stay still on orbit.
    vec2 sheet=p.xz;
    if (daylight<.08) {
      vec2 towardLamp=normalize(lamp.xz);
      sheet=vec2(dot(point.xz,vec2(-towardLamp.y,towardLamp.x)),dot(point.xz,towardLamp));
    }
    float phase=53.*sheet.y+.30*sin(11.*sheet.x+5.*sheet.y)+.13*sin(23.*sheet.x-8.*sheet.y);
    float footprint=max(.001,fwidth(phase));
    float wave=1.-smoothstep(.09-.5*footprint,.09+.5*footprint,abs(fract(phase)-.5));
    float row=floor(phase);
    float nick=.48+.32*sin(43.*sheet.x+row*2.39)+.20*sin(71.*sheet.x-1.7*row);
    float broken=smoothstep(.30,.75,nick);
    float cuts=mix(wave*broken,.08,smoothstep(.32,.85,footprint));
    float wash=(.09+.21*(1.-daylight))*(1.-reserve);
    float ripples=cuts*(.43+.30*(1.-daylight))*(1.-.74*reserve)*wetEdge;
    float silt=smoothstep(.15,.79,.5+.25*sin(29.*point.x+19.*point.z)+.25*cos(33.*point.z));
    float lip=bankCut(shore,.007,.0018)*(.32+.48*silt);
    float echo=bankCut(shore,.027+.002*sin(29.*p.x),.0015)*silt*.54;
    float ink=clamp(wash+max(ripples,max(lip,echo)*(1.-.48*reserve)),0.,1.);
    ink=mix(ink,.96,crest*.85);
    vec3 reflectedLight=mix(vec3(.68,.74,.70),sky,.60)*daylightPrint*(.40+.50*fresnel)
                      +vec3(.98,.83,.60)*lampPrint*.82;
    // Add the reflected light to the visible bed; replace the camera's ink
    // channel independently so the substrate's stippling gives way to water.
    gl_FragColor=vec4(reflectedLight*wetEdge,.5*(1.-.90*ink));
    return;
  }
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
  color=mix(color,mix(vec3(.74,.65,.50),vec3(.82,.88,.80),daylight),crest*.70);
  gl_FragColor=vec4(color,min(.91,alpha+crest*.23)*smoothstep(0.,.009,depth));
}`;

export function createShallowPool(scene,glass,desk,heightAt) {
  const mesh=new Mesh('Shallow pool',scene);
  mesh.setEnabled(false);
  mesh.alphaIndex=0;
  const mat=new ShaderMaterial('Still water · casement reflection',scene,{vertexSource,fragmentSource},{
    attributes:['position','uv'],uniforms:['world','worldViewProjection','windowInverse','opening','stileWidth','daylight','paper','engraving','eye','lamp','rippleCount','impactWaves'],
    samplers:['garden'],needAlphaBlending:true,
  });
  mat.backFaceCulling=false;
  const win=desk.casement.reflection;
  mat.setMatrix('windowInverse',win.inverse);
  mat.setVector4('opening',win.opening);
  mat.setFloat('stileWidth',win.stileWidth);
  mat.setTexture('garden',win.photo);
  const waves=new Float32Array(maxRipples*4);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let count=0,pool,limit;
  mat.setArray4('impactWaves',waves);
  function tracePebble(from,to,seconds) {
    if (reduced.matches || !mesh.isEnabled()) return false;
    const hit=poolEntry(pool,heightAt,limit,from,to);
    if (!hit) return false;
    const speed=Math.hypot(to.y-from.y,.5*(to.x-from.x),.5*(to.z-from.z))/seconds;
    if (count===maxRipples) { waves.copyWithin(0,4); count--; }
    waves.set([hit.x,hit.z,0,.20+.80*Math.min(1,speed/2.4)],4*count++);
    return true;
  }
  function advanceRipples(seconds) {
    let expired=0;
    for (let i=0;i<count;i++) {
      waves[4*i+2]+=seconds;
      if (waves[4*i+2]>=rippleLifetime) expired++;
    }
    if (expired) { waves.copyWithin(0,4*expired,4*count); count-=expired; }
  }
  mesh.onBeforeRenderObservable.add(()=>{
    mat.setInt('rippleCount',reduced.matches ? 0 : count);
    const engraving=isEngraving(scene);
    mat.alphaMode=engraving ? Constants.ALPHA_ONEONE_ONEZERO : Constants.ALPHA_COMBINE;
    mat.setFloat('engraving',engraving ? 1 : 0);
    mat.setFloat('paper',isPapercut(scene) ? 1 : 0);
    mat.setVector3('eye',scene.activeCamera.globalPosition);
    mat.setFloat('daylight',desk.weather==='night' ? .055 : desk.weather==='rain' ? .46 : 1);
    if (desk.weather==='night') desk.lamp.light.computeTransformedInformation();
    mat.setVector3('lamp',desk.lamp.light.getAbsolutePosition());
  });
  mesh.material=mat;
  glass.addContents?.([mesh]);
  function rebuild(nextPool,nextLimit,moisture) {
    pool=nextPool; limit=nextLimit; count=0;
    const data=pool && poolGeometry(pool,heightAt,limit,moisture);
    mesh.setEnabled(Boolean(data?.indices.length));
    if (data?.indices.length) Object.assign(new VertexData(),data).applyToMesh(mesh);
  }
  return {mesh,rebuild,tracePebble,advanceRipples,clearRipples() { count=0; }};
}
