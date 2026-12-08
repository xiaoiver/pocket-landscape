import {casementProjection,bindCasement} from './casement-reflection.js';
import {diffuserReflection,bindDiffuser} from './desk-lamp.js';
import {columnRange,createPoolRefraction,waterIor} from './pool-refraction.js';
import {Mesh,ShaderMaterial,VertexData} from '@babylonjs/core';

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

function bedAt(heightAt,x,z,extendBed) {
  // The editable bed ends just shy of the glass. Continue its edge elevation
  // across that clearance so the exposed section ends at the soil.
  const scale=extendBed ? Math.min(1,1.32/Math.max(.001,Math.hypot(x,z))) : 1;
  return heightAt(x*scale,z*scale);
}
function waterColumn(pool,bed,x,z) {
  return Math.min(pool.level-bed,.35*(1-basinRadius(pool,x,z)));
}
export function poolDepth(pool,heightAt,limit,x,z,wallAt) {
  const wall=wallAt?.(x,z,pool.level);
  return Math.min(waterColumn(pool,bedAt(heightAt,x,z,wall!=null),x,z),(wall ?? limit)-Math.hypot(x,z));
}

// Sweep the lowest point of the pebble between physics poses. A rolling pebble
// can also enter sideways from a bank that lies below the water plane.
export function poolEntry(pool,heightAt,limit,from,to,wallAt) {
  if (to.y>pool.level) return null;
  const dx=to.x-from.x,dz=to.z-from.z;
  function wet(t) {
    const x=from.x+t*dx,z=from.z+t*dz;
    return Math.abs(x-pool.x)<=reach && Math.abs(z-pool.z)<=reach && poolDepth(pool,heightAt,limit,x,z,wallAt)>0;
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
// Spread only from submerged samples. Deeper patches can wet a wider
// column of earth than a thin film along a raised bank.
function spreadSeepage(field,i,j,step,depth) {
  const strength=Math.min(1,depth/.052);
  const radius=(.06+.09*strength)/step;
  for (let row=Math.max(0,Math.ceil(j-radius));row<=Math.min(poolGridSize-1,j+radius);row++) {
    for (let col=Math.max(0,Math.ceil(i-radius));col<=Math.min(poolGridSize-1,i+radius);col++) {
      const falloff=1-((col-i)**2+(row-j)**2)/(radius*radius);
      if (falloff<=0) continue;
      const at=row*poolGridSize+col;
      field[at]=Math.max(field[at],Math.round(255*strength*falloff*falloff));
    }
  }
}

// Wick out of the actual shoreline over connected soil. Horizontal travel
// and each uphill climb consume the available moisture. A dry bluff keeps
// its lee side dry even when both sides are close to water in plan view.
function wickBank(samples,moisture,step) {
  const pending=[];
  for (const p of samples) if (p.d>0) pending.push(p.index);
  for (let k=0;k<pending.length;k++) {
    const a=samples[pending[k]],col=a.index%poolGridSize,row=Math.floor(a.index/poolGridSize);
    for (let j=Math.max(0,row-1);j<=Math.min(poolGridSize-1,row+1);j++) {
      for (let i=Math.max(0,col-1);i<=Math.min(poolGridSize-1,col+1);i++) {
        const b=samples[j*poolGridSize+i];
        if (b.gap<=0 || moisture[b.index]>=moisture[a.index]) continue;
        const stride=(i!==col && j!==row ? Math.SQRT2 : 1)*step;
        // Start at the interpolated shore on the first edge out of water.
        const dryPart=a.d>0 ? -b.column/(a.column-b.column) : 1;
        const climb=Math.max(0,b.rise-a.rise);
        const value=Math.round(moisture[a.index]-255*(stride*dryPart/.15+climb/.057));
        if (value<=moisture[b.index]) continue;
        moisture[b.index]=value;
        pending.push(b.index);
      }
    }
  }
}

export function poolGeometry(pool,heightAt,limit,moisture,seepage,wallAt,columns) {
  const positions=[],indices=[],uvs=[],uvs2=[],glassEdges=[];
  const segments=poolGridSize-1,extent=poolGridExtent,step=2*extent/segments,band=.085;
  const x0=pool.x-extent,z0=pool.z-extent;
  const shoreSq=new Float32Array((segments+1)**2).fill(band*band);
  const vertices=[];
  const bankSamples=seepage && moisture ? [] : null;
  seepage?.fill(0);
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
  function clip(polygon,key) {
    const result=[];
    let prev=polygon.at(-1);
    for (const p of polygon) {
      if ((prev[key]>0)!==(p[key]>0)) {
        const t=prev[key]/(prev[key]-p[key]);
        const mix=(a,b)=>a+(b-a)*t;
        const cut={x:mix(prev.x,p.x),z:mix(prev.z,p.z),column:mix(prev.column,p.column),
          gap:mix(prev.gap,p.gap),glass:prev.glass && p.glass};
        cut[key]=0;
        result.push(cut);
      }
      if (p[key]>0) result.push(p);
      prev=p;
    }
    return result;
  }
  function triangle(a,b,c) {
    if (a.d>0 && b.d>0 && c.d>0) {vertices.push(a,b,c);return;}
    if ((a.column<=0 && b.column<=0 && c.column<=0) ||
        (a.gap<=0 && b.gap<=0 && c.gap<=0)) return;
    const wet=clip(clip([a,b,c],'column'),'gap');
    for (let i=0;i<wet.length;i++) {
      const p=wet[i],q=wet[(i+1)%wet.length];
      if (p.gap===0 && q.gap===0) {
        traceBank(p,q);
        if (p.glass && q.glass) glassEdges.push([p,q]);
      } else if (p.column===0 && q.column===0) traceBank(p,q);
    }
    for (let i=1;i<wet.length-1;i++) vertices.push(wet[0],wet[i],wet[i+1]);
  }
  let last;
  for (let j=0;j<=segments;j++) {
    const row=[],z=pool.z+extent*(2*j/segments-1);
    for (let i=0;i<=segments;i++) {
      const x=pool.x+extent*(2*i/segments-1);
      const wall=wallAt?.(x,z,pool.level),glass=wall!=null;
      const bed=bedAt(heightAt,x,z,glass);
      const gap=(wall ?? limit)-Math.hypot(x,z),column=waterColumn(pool,bed,x,z);
      const d=Math.min(gap,column);
      const index=j*poolGridSize+i;
      if (columns) {
        columns[4*index]=d>0 ? Math.round(255*Math.min(1,column/columnRange)) : 0;
        columns[4*index+1]=Math.round(255*Math.min(1,Math.max(0,gap)/2));
      }
      if (moisture) moisture[index]=d>0 ? 255 : 0;
      if (seepage && d>0) spreadSeepage(seepage,i,j,step,d);
      const sample={x,z,d,index,column,gap,glass};
      row.push(sample);
      if (bankSamples) {
        sample.rise=Math.max(0,bed-pool.level);
        bankSamples.push(sample);
      }
      if (i && last) {
        triangle(last[i-1],row[i-1],last[i]);
        triangle(last[i],row[i-1],row[i]);
      }
    }
    last=row;
  }
  // The same clipped contour wets the exposed bank around islands and inlets.
  if (bankSamples) wickBank(bankSamples,moisture,step);
  else if (moisture) for (let i=0;i<moisture.length;i++) {
    if (!moisture[i]) moisture[i]=Math.round(255*Math.max(0,1-Math.sqrt(shoreSq[i])/band));
  }
  function rise(p) {
    if (!p.glass) return 0;
    const lift=.007*smooth(p.column/.019)*Math.exp(-Math.max(0,p.gap)/.012);
    return p.gap===0 && wallAt(p.x,p.z,pool.level+lift)==null ? 0 : lift;
  }
  function vertex(p,y,depth,shore,slope,side) {
    let scale=1;
    if (p.glass && p.gap===0) {
      const r=Math.hypot(p.x,p.z);
      scale=((wallAt(p.x,p.z,y) ?? r)-.0005)/r;
    }
    positions.push(p.x*scale,y,p.z*scale);
    uvs.push(depth,shore);
    uvs2.push(slope,side);
    return positions.length/3-1;
  }
  for (const p of vertices) {
    const lift=rise(p),depth=p.glass ? p.column : Math.min(p.gap,p.column);
    const shore=p.d>0 ? Math.sqrt(shoreSq[p.index]) : 0;
    indices.push(vertex(p,pool.level+lift,depth,shore,lift/.012,-1));
  }
  // Reuse the clipped top edge. The two ends can have different depths,
  // including zero where the shoreline meets the glass.
  for (const [p,q] of glassEdges) {
    const face=[];
    for (const end of [p,q]) {
      const lift=rise(end),depth=end.column+lift;
      face.push(vertex(end,pool.level+lift,depth,0,0,1),
        vertex(end,pool.level-end.column,depth,0,0,0));
    }
    indices.push(face[0],face[1],face[2],face[2],face[1],face[3]);
  }
  return {positions,indices,uvs,uvs2};
}

const vertexSource=`
precision highp float;
attribute vec3 position;
attribute vec2 uv,uv2;
uniform mat4 world,worldViewProjection;
varying vec3 point;
varying vec2 waterDepthAndBank,section;
void main() {
  point=(world*vec4(position,1.)).xyz;
  waterDepthAndBank=uv;
  section=uv2;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;

const fragmentSource=`
precision highp float;
varying vec3 point;
varying vec2 waterDepthAndBank,section;
${casementProjection}
${diffuserReflection}
uniform float daylight;
uniform vec3 eye,windowRay;
uniform sampler2D garden;
uniform int rippleCount;
uniform vec4 impactWaves[${maxRipples}];
void main() {
  float depth=waterDepthAndBank.x;
  vec3 view=normalize(eye-point);
  vec2 outward=point.xz/max(.001,length(point.xz));
  if (section.y>=0.) {
    // Water viewed through glass has little surface reflection here. Only the
    // curved contact line catches the window or lamp; soil stays visible below.
    vec3 lipNormal=normalize(vec3(-.48*outward.x,1.,-.48*outward.y));
    vec3 reflectedRay=reflect(-view,lipNormal);
    vec2 windowUV;
    float pane=projectCasement(casementPoint(point),reflectedRay,windowUV)*daylight;
    float lampLight=lampReflection(point,reflectedRay);
    float belowLine=(1.-section.y)*depth;
    float line=1.-smoothstep(.001,.0035,belowLine);
    float body=.11+.12*smoothstep(.003,.055,depth)+.14*smoothstep(0.,.050,belowLine);
    float glint=line*(.055+.45*pane+.38*lampLight);
    vec3 tint=mix(vec3(.040,.082,.080),vec3(.11,.18,.16),daylight);
    vec3 light=mix(vec3(.78,.86,.81),vec3(1.,.79,.51),lampLight);
    float fade=smoothstep(0.,.007,depth);
    gl_FragColor=vec4(mix(tint,light,glint/(body+glint)),(body+glint)*fade);
    return;
  }
  float edge=(1.-smoothstep(.001,.025,depth));
  vec3 n=normalize(vec3(edge*.018*sin(31.*point.x+9.*point.z),1.,edge*.014*cos(26.*point.z)));
  // Tilt the last sliver of water toward the bank. Differentiate the
  // clipped shoreline distance in world space so the glint follows inlets.
  vec3 field=vec3(point.x,waterDepthAndBank.y,point.z);
  vec3 plane=cross(dFdx(field),dFdy(field));
  vec2 inward=-sign(plane.y)*plane.xz/max(max(abs(plane.y),length(plane.xz)),1e-12);
  float lip=.48*exp(-waterDepthAndBank.y/.011)*(1.-smoothstep(.003,.030,depth));
  n=normalize(n+vec3(inward.x,0.,inward.y)*lip*(1.-smoothstep(0.,.06,section.x)));
  n=normalize(n-vec3(outward.x,0.,outward.y)*section.x);
  vec2 tilt=vec2(0.);
  float focus=0.;
  float pixel=max(.001,length(fwidth(point.xz))*.55);
  const float ior=${waterIor};
  vec2 bedOffset=vec2(0.);
  if (rippleCount>0) {
    // Trace the eye down to the bed, then back toward the light. The ring
    // of focused light belongs under the wave and vanishes in a thin film.
    vec3 incident=diffuser.w>0. ? normalize(point-diffuser.xyz) : windowRay;
    vec3 up=vec3(0.,1.,0.);
    vec3 sight=refract(-view,up,1./ior),beam=refract(incident,up,1./ior);
    bedOffset=depth*(sight.xz/max(.25,-sight.y)-beam.xz/max(.25,-beam.y));
  }
  for (int i=0;i<${maxRipples};i++) {
    if (i>=rippleCount) break;
    vec4 wave=impactWaves[i]; // centre xz, age in seconds, impact strength
    vec2 delta=point.xz-wave.xy;
    float dist=length(delta);
    float radius=.010+wave.z*(.28+.18*wave.w);
    float offset=dist-radius;
    float width=.012+.009*wave.z+pixel;
    float ring=1.-smoothstep(0.,width,abs(offset));
    float strength=wave.w*(1.-smoothstep(.08,${rippleLifetime},wave.z));
    float weight=strength*ring;
    tilt+=delta/max(dist,.001)*clamp(offset/width,-1.,1.)*weight;
    float q=clamp((length(delta+bedOffset)-radius)/(1.6*width),-1.,1.);
    float q2=q*q;
    // A bright crest borrows light from the dim shoulders on either side.
    focus+=strength*(1.-7.*q2)*(1.-q2)*(1.-q2);
  }
  if (rippleCount>0) n=normalize(n+vec3(tilt.x,0.,tilt.y)*.85);
  vec3 bounce=reflect(-view,n);
  vec3 p=casementPoint(point);
  vec2 uv;
  float pane=projectCasement(p,bounce,uv);
  vec3 sky=texture2D(garden,clamp(uv,0.,1.)).rgb;
  // Unpolarized air/water Fresnel. The very same normal bends the ray,
  // so an impact also redirects the reflected window and the lamp disk.
  float ci=clamp(dot(n,view),0.,1.);
  float ct=sqrt(1.-(1.-ci*ci)/(ior*ior));
  float rs=(ci-ior*ct)/(ci+ior*ct),rp=(ior*ci-ct)/(ior*ci+ct);
  float reflection=.5*(rs*rs+rp*rp);
  vec3 room=mix(vec3(.055,.069,.10),vec3(.33,.30,.26),daylight);
  vec3 window=mix(vec3(.080,.115,.16),mix(sky,vec3(.88,.92,.90),.18),daylight);
  vec3 light=mix(room,window,pane);
  float lampDisk=lampReflection(point,bounce);
  light=mix(light,vec3(1.,.82,.56),lampDisk);

  // Measure the path through the shallow water column along the refracted
  // direction. The remaining transmission comes from the drawn soil/stones.
  float down=view.y/ior+(ct-ci/ior)*n.y;
  float path=max(0.,depth)/max(.25,down);
  float scatter=(1.-reflection)*(1.-exp(-2.4*path));
  vec3 silt=mix(vec3(.070,.063,.050),vec3(.15,.215,.177),daylight);
  // The window and lit diffuser are brighter than the exposed soil. Normalize
  // their relative luminance for alpha blending over the camera image.
  float exposure=1.+2.5*pane*daylight+8.*lampDisk;
  float reflected=reflection*exposure;
  float alpha=(reflected+scatter)/(1.+reflection*(exposure-1.));
  vec3 color=alpha*(reflected*light+scatter*silt)/(reflected+scatter);
  if (rippleCount>0) {
    vec3 lampRay=normalize(diffuser.xyz-point);
    float direct=diffuser.w>0. ? smoothstep(.46,.85,dot(-lampRay,diffuserAxis)) : mix(.16,1.,smoothstep(.46,1.,daylight));
    float weight=(1.-alpha)*.29*direct*smoothstep(0.,.046,depth)*min(1.,abs(focus));
    vec3 bedLight=focus>0. ? mix(vec3(.66,.44,.24),vec3(.65,.61,.46),daylight) : vec3(.028,.023,.018);
    color+=weight*bedLight;
    alpha+=weight;
  }
  gl_FragColor=vec4(color/alpha,alpha*smoothstep(0.,.004,depth));
}`;

export function createShallowPool(scene,glass,desk,heightAt,innerRadiusAt) {
  const mesh=new Mesh('Shallow pool',scene);
  const refraction=createPoolRefraction(mesh,poolGridSize,poolGridExtent);
  mesh.setEnabled(false);
  mesh.alphaIndex=0;
  const mat=new ShaderMaterial('Still water · casement reflection',scene,{vertexSource,fragmentSource},{
    attributes:['position','uv','uv2'],uniforms:['world','worldViewProjection','windowInverse','opening','stileWidth','daylight','eye','windowRay','diffuser','diffuserAxis','rippleCount','impactWaves'],
    samplers:['garden'],needAlphaBlending:true,
  });
  mat.backFaceCulling=false;
  const win=desk.casement.reflection;
  bindCasement(mat,win);
  mat.setVector3('windowRay',desk.windowRay);
  mat.setTexture('garden',win.photo);
  mat.onBindObservable.add(()=>bindDiffuser(mat.getEffect(),desk));
  const waves=new Float32Array(maxRipples*4);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let count=0,pool,limit,wallAt;
  mat.setArray4('impactWaves',waves);
  function tracePebble(from,to,seconds) {
    if (reduced.matches || !mesh.isEnabled()) return false;
    const hit=poolEntry(pool,heightAt,limit,from,to,wallAt);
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
    mat.setVector3('eye',scene.activeCamera.globalPosition);
    mat.setFloat('daylight',desk.weather==='night' ? .055 : desk.weather==='rain' ? .46 : 1);
  });
  mesh.material=mat;
  glass.addContents?.([mesh]);
  function rebuild(nextPool,nextLimit,moisture,seepage) {
    pool=nextPool; limit=nextLimit; count=0;
    wallAt=null;
    if (pool && innerRadiusAt && Math.hypot(pool.x,pool.z)+reach>limit) {
      wallAt=(x,z,y)=>Math.hypot(x,z)>limit-.12 ? innerRadiusAt(x,z,y) : null;
    }
    const data=pool && poolGeometry(pool,heightAt,limit,moisture,seepage,wallAt,refraction?.pixels);
    mesh.setEnabled(Boolean(data?.indices.length));
    if (data?.indices.length) Object.assign(new VertexData(),data).applyToMesh(mesh);
    refraction?.update(data?.indices.length ? pool : null);
  }
  return {mesh,refraction,rebuild,tracePebble,advanceRipples,clearRipples() { count=0; }};
}
