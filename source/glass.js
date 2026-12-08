import {dewBedSamples,innerCondensation,sampleDewBed} from './glass-condensation.js';
import {createTabletopCaustic} from './tabletop-caustic.js';
import {casementProjection,bindCasement} from './casement-reflection.js';
import {diffuserReflection,bindDiffuser} from './desk-lamp.js';
import {bowlWall,bowlEnvelope,tiltBowlMesh} from './slant-bowl.js';
import {bindCelKey} from './cel-leaves.js';
import {
  Color3, Constants, MaterialPluginBase, Mesh, MeshBuilder, PBRMaterial, RenderTargetTexture,
  ShaderMaterial, Texture, Vector2, Vector3, VertexData,
} from '@babylonjs/core';

const VS = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
#ifdef CLEAR_BASE
attribute vec4 color;
varying float baseOpacity;
#endif
#ifdef DEW_WALL
uniform float dewBed[${dewBedSamples}];
varying float bedHeight;
attribute vec2 uv2;
varying vec2 section;
#endif
uniform mat4 world;
uniform mat4 worldViewProjection;
varying vec3 n;
varying vec3 p;
void main() {
#ifdef CLEAR_BASE
  baseOpacity=color.a;
#endif
#ifdef DEW_WALL
  section=uv2;
  float col=fract(atan(position.x,position.z)/6.2831853+1.)*${dewBedSamples}.;
  float i=floor(col);
  bedHeight=mix(dewBed[int(i)],dewBed[int(mod(i+1.,${dewBedSamples}.))],fract(col));
#endif
  p = (world * vec4(position, 1.)).xyz;
  n = normalize(mat3(world) * normal);
  gl_Position = worldViewProjection * vec4(position, 1.);
}`;

// A narrow pane on the morning-light side, with soft room fill above.
// Reflection directions stay fixed as the camera orbits the glass.
const studioCards = `
vec2 glassStudio(vec3 r) {
  float a = atan(r.x,r.z);
  float tall = smoothstep(-.62,-.40,r.y)*(1.-smoothstep(.54,.80,r.y));
  float pane = 1.-smoothstep(.035,.11,abs(a+.86));
  float ceiling = smoothstep(.38,.72,r.y)*(1.-smoothstep(.85,.99,r.y));
  float white = max(tall*pane, .56*ceiling);
  float flag = max(1.-smoothstep(-.65,-.25,r.y),
                   .69*tall*(1.-smoothstep(.09,.25,abs(a+1.31))));
  return vec2(white,flag);
}`;

// The lip is a curved surface. Only the strip whose normal reflects the
// camera ray into a pane picks up this daylight; the sash breaks the strip.
const lipWindow = `
${casementProjection}
${diffuserReflection}
uniform float morningLight;
uniform float overcastLight;
vec3 windowColor(){return mix(vec3(1.,.99,.93),vec3(.83,.91,1.),overcastLight);}
float lipReflection(vec3 point,vec3 ray,float grazing) {
  vec2 uv;
  float pane=projectCasement(casementPoint(point),ray,uv,overcastLight*.42);
  return pane*(morningLight*(.26+.56*grazing)+overcastLight*(.22+.47*grazing)*mix(.60,1.,clamp(uv.y,0.,1.)));
}
vec3 lipTint(float pane,float grazing) {
  // Green absorption is easiest to see looking along the rolled glass.
  return mix(vec3(1.),vec3(.71,.86,.80),morningLight*(1.-pane)*(.16+.76*grazing));
}`;
const lipUniforms=['windowInverse','opening','stileWidth','morningLight','overcastLight','diffuser','diffuserAxis'];
function bindGlassLight(effect,desk) {
  bindCasement(effect,desk.casement.reflection);
  effect.setFloat('morningLight',desk.weather==='sun' ? 1 : 0);
  effect.setFloat('overcastLight',desk.weather==='rain' ? 1 : 0);
  bindDiffuser(effect,desk);
}

const FS = `
precision highp float;
varying vec3 n;
varying vec3 p;
uniform vec3 eye;
uniform float edge;
uniform float reflectedLight;
#ifdef CLEAR_BASE
varying float baseOpacity;
#endif
#ifdef HDR_WALL
uniform samplerCube reflection;
#endif
#ifdef DEW_WALL
varying vec2 section;
varying float bedHeight;
uniform float dropsOn;
uniform float fogOn;
float hash(float n) { return fract(sin(n*127.1 + 7.2)*43758.5453); }
${innerCondensation}
#endif
#ifdef OPTICAL_WALL
uniform sampler2D contents;
#ifdef CONTENTS_DEPTH
uniform sampler2D contentsDepth;
uniform vec2 depthProjection;
#endif
uniform mat4 view;
uniform vec2 screenSize;
uniform vec2 viewScale;
uniform float opticalScale;
uniform float absorptionScale;
#endif
#ifdef WINDOW_WALL
// Water beads cling in irregular rows on the outside of the curved wall.
float rainBead(float angle,float height,float radius,out vec2 slope) {
  vec2 cell=vec2(fract(angle/6.2831853+.5)*46.,height*4.3);
  vec2 id=floor(cell);
  float seed=id.x+47.*id.y;
  float size=hash(seed+54.);
  vec2 center=.28+.44*vec2(hash(seed+1.),hash(seed+47.));
  vec2 local=(fract(cell)-center)*vec2(6.2831853*radius/46.,1./4.3);
  vec2 shape=local/vec2(.012+.021*size,.017+.039*size);
  shape.x*=1.+.22*max(0.,shape.y);
  shape.x+=.11*shape.y*(hash(seed+6.)-.5);
  float r2=dot(shape,shape);
  float coverage=(1.-smoothstep(.70,1.05,r2))*smoothstep(.32,.58,hash(seed+11.));
  slope=shape;
  return coverage;
}
#endif
${studioCards}
#if defined(WINDOW_LIP) || defined(WINDOW_WALL)
${lipWindow}
#endif
void main() {
  vec3 N = normalize(n);
  vec3 V = normalize(eye - p);
  float f = pow(1. - abs(dot(N,V)), 3.);
  vec3 r = reflect(-V,N);
  vec2 cards = glassStudio(r);
  float h = smoothstep(.07,.18,p.y);
  float b = cards.x*h;
  float edgeLight=edge;
#if defined(WINDOW_WALL) && !defined(HDR_WALL)
  // The real window and lamp are evaluated below. A second studio panel
  // would leave a stationary white stripe even after moving the lamp.
  b=0.;
#endif
#ifdef WINDOW_LIP
  b*=1.-.55*morningLight-.72*overcastLight;
  edgeLight*=1.-.45*morningLight;
#endif
  vec3 c = mix(vec3(.48,.55,.50),vec3(1.,.995,.96),max(b,clamp(r.y*1.2+.2,0.,1.)*edgeLight));
  c = mix(c,vec3(.19,.24,.22),cards.y*(.23+.43*f));
#ifdef HDR_WALL
  // Use the same right-handed cube direction as the PBR reflection path.
  vec3 light = textureCube(reflection, vec3(r.xy, -r.z)).rgb;
  vec3 highlight = pow(light / (1. + light), vec3(1./2.2));
  float peak = clamp(max(max(highlight.r,highlight.g),highlight.b),0.,1.);
  c = mix(c, highlight, .32 + .22 * f);
  // A thin wall should hardly obscure the scene, except at the silhouette and softboxes.
  float opacity = .005 + f * (.14 + .13 * peak) + b * (.075+.14*f) + cards.y*f*.06;
#else
  float opacity = .014 + f*.29 + b*.20 + edgeLight*(.19+.28*f);
#endif
#ifdef WINDOW_LIP
  float pane=lipReflection(p,r,f);
  c=mix(c*lipTint(pane,f),windowColor(),pane);
  opacity+=(1.-opacity)*pane;
#endif
#ifdef WINDOW_WALL
  float pane=lipReflection(p,r,f)*(.13+.38*f);
  c=mix(c,windowColor(),pane);
  opacity+=(1.-opacity)*pane;
#endif
#ifdef CLEAR_BASE
  opacity*=baseOpacity;
#endif
  c *= reflectedLight;
#if defined(WINDOW_LIP) || defined(WINDOW_WALL)
  float lampGlint=lampReflection(p,r)*(.24+.65*f);
  c=mix(c,vec3(1.,.83,.58),lampGlint);
  opacity+=(1.-opacity)*lampGlint;
#endif
#if defined(WINDOW_WALL) && !defined(HDR_WALL)
  // The reflection on the far wall reaches the eye through the front wall.
  opacity*=mix(.46,1.,smoothstep(-.12,.02,dot(N,V)));
#endif
#ifdef DEW_WALL
  float azimuth=atan(p.x,p.z);
  vec3 tangent=vec3(cos(azimuth),0.,-sin(azimuth));
  float bead=0.,beadGlint=0.;
  vec3 wetNormal=N;
  // Locate the inner interface along the ray through the glass. At grazing
  // angles the inner dew separates visibly from reflections on the outer wall.
  vec3 throughGlass=refract(-V,N,1./1.46);
  vec3 innerPoint=p+throughGlass*(section.x/max(.2,-dot(throughGlass,N)));
  float innerAngle=atan(innerPoint.x,innerPoint.z);
  float damp=dampPatch(innerAngle,innerPoint.y,innerPoint.y-bedHeight,section.y);
  float dew=0.,dewCoat=0.;
  vec3 swept=vec3(0.);
  vec3 dewColor=vec3(0.),dewNormal=N;
  if (dot(N,V)>.025 && damp*dropsOn>.015) {
    vec2 at=vec2(innerAngle/6.2831853+.5,innerPoint.y);
    float rad=length(innerPoint.xz),verticalScale=1./max(.4,length(N.xz));
    float pixel=dewPixelAngle/(gl_FragCoord.w*max(.22,dot(N,V)));
    vec2 bigSlope,fineSlope,bigOffset,fineOffset;
    float big=dewCaps(at,rad,verticalScale,63.,8.3,231.,damp,pixel,bigSlope,bigOffset);
    float fine=dewCaps(at,rad,verticalScale,127.,16.1,1781.,damp*damp,pixel,fineSlope,fineOffset);
    vec2 slideSlope;
    float slide=slidingDew(at,innerPoint.y-bedHeight,rad,verticalScale,pixel,bigOffset,fineOffset,slideSlope,swept);
    float wet=smoothstep(.045,.39,damp);
    swept*=wet;
    big*=1.-swept.y;
    fine*=1.-swept.z;
    slide*=wet;
    float still=max(big,fine);
    dew=max(slide,still);
    if (dew>.001) {
      vec2 slope=slide>=still ? slideSlope : (big>=fine ? bigSlope : fineSlope);
      vec3 along=vec3(cos(innerAngle),0.,-sin(innerAngle));
      vec3 up=normalize(cross(N,along));
      // The cap bulges into the air inside the terrarium.
      dewNormal=normalize(N-(along*slope.x+up*slope.y)*.93/sqrt(max(.09,1.-dot(slope,slope))));
      vec3 ray=reflect(-V,dewNormal);
      float grazing=pow(1.-clamp(dot(dewNormal,V),0.,1.),3.);
      float sky=smoothstep(-.31,.66,ray.y);
      dewColor=reflectedLight*mix(vec3(.055,.074,.058),vec3(.72,.80,.78),sky);
      dewCoat=dew*(.075+.42*grazing+.12*(1.-sky));
#ifdef WINDOW_WALL
      float pane=lipReflection(innerPoint,ray,grazing);
      float lamp=lampReflection(innerPoint,ray);
      dewColor=mix(mix(dewColor,windowColor(),pane),vec3(1.,.83,.58),lamp);
      dewCoat+=dew*(.64*pane+.69*lamp);
#endif
      dewCoat=min(.87,dewCoat);
    }
  }
  float mist=.40*fogOn*damp*damp*(1.-dew)*(1.-.90*swept.x)*smoothstep(.025,.22,dot(N,V));
#endif
#ifdef WINDOW_WALL
  // The inexpensive wall is two-sided. Only shade beads on the near face.
  if (overcastLight*dropsOn>.5 && dot(N,V)>.01) {
    vec2 slope;
    bead=rainBead(azimuth,p.y,length(p.xz),slope);
    if (bead>.001) {
      vec3 up=normalize(cross(N,tangent));
      float cap=sqrt(max(.12,1.-dot(slope,slope)));
      wetNormal=normalize(N+(.80/cap)*(tangent*slope.x+up*slope.y));
      float grazing=pow(1.-clamp(dot(wetNormal,V),0.,1.),3.);
      float reflectedPane=lipReflection(p,reflect(-V,wetNormal),grazing);
      beadGlint=bead*reflectedPane*(.12+.88*grazing);
#ifndef OPTICAL_WALL
      // Reflect the cloudy sky and the darker desk in the bead without
      // capturing the background on mobile. The centre stays transparent.
      float sky=smoothstep(-.35,.55,reflect(-V,wetNormal).y);
      float coat=bead*(.018+.18*grazing)+.65*beadGlint;
      vec3 reflectionColor=mix(vec3(.10,.13,.16),windowColor(),max(sky,reflectedPane));
      float alpha=coat+opacity*(1.-coat);
      c=(reflectionColor*coat+c*opacity*(1.-coat))/max(alpha,.001);
      opacity=alpha;
#endif
    }
  }
#endif
#ifdef OPTICAL_WALL
  float incidence=clamp(dot(N,V),0.,1.);
  float gauge=section.x*opticalScale;
  vec2 uv=gl_FragCoord.xy/screenSize;
  vec2 limit=2./screenSize;
  vec3 direction=throughGlass;
  float path=gauge/max(.2,-dot(direction,N));
  // Estimate the exit normal by moving along the local curved wall. A
  // straight pane nearly cancels its initial bend at the second interface.
  vec3 dx=dFdx(p),dy=dFdy(p),area=cross(dx,dy);
  vec3 travel=(direction-N*dot(direction,N))*path;
  vec2 weights=vec2(dot(cross(travel,dy),area),dot(cross(dx,travel),area))/max(dot(area,area),1.e-16);
  vec3 dn=dFdx(N)*weights.x+dFdy(N)*weights.y;
  vec3 exitNormal=normalize(N+dn*min(1.,.18/max(length(dn),.00001)));
  vec3 outgoing=refract(direction,exitNormal,1.46);
  float tir=1.-step(.01,dot(outgoing,outgoing));
  vec3 start=(view*vec4(p,1.)).xyz;
  vec3 exitPoint=start+(view*vec4(direction,0.)).xyz*path;
  vec3 exitRay=(view*vec4(mix(outgoing,-V,tir),0.)).xyz;
  float behind=1.;
#ifdef CONTENTS_DEPTH
  float depth=texture2D(contentsDepth,uv).r;
  float distanceToOpaque=depthProjection.y/(depth*2.-1.+depthProjection.x);
  behind=clamp(distanceToOpaque+exitPoint.z,0.,4.);
#endif
  vec3 endPoint=exitPoint+exitRay*(behind/max(.15,-exitRay.z));
  vec2 bend=.5*viewScale*(endPoint.xy/max(.05,-endPoint.z)-start.xy/max(.05,-start.z));
  bend*=min(1.,.035/max(length(bend),.00001));
  if (dew>.001) {
    // Follow the ray out of the water cap for a short distance, capped by
    // the captured depth so beads touching foliage barely displace it.
    vec3 inDew=refract(direction,exitNormal,1.46/1.333);
    vec3 outDew=refract(inDew,dewNormal,1.333);
    vec3 rayView=(view*vec4(outDew,0.)).xyz;
    vec2 deflection=rayView.xy/max(.22,-rayView.z)-exitRay.xy/max(.22,-exitRay.z);
    vec2 shift=.5*viewScale*deflection*min(behind,.095)/max(.8,-start.z);
    // Fade the screen-space lens at the water-to-air critical angle.
    float escapes=smoothstep(.662,.78,-dot(inDew,dewNormal));
    bend+=dew*escapes*shift*min(1.,.014/max(.0001,length(shift)));
  }
  vec2 dryUV=clamp(uv+bend,limit,1.-limit);
  if (bead>.001) {
    vec3 inWater=refract(-V,wetNormal,1./1.333);
    vec3 outWater=refract(inWater,N,1.333);
    vec3 rayView=(view*vec4(outWater,0.)).xyz;
    float focus=min(behind,.75);
    vec3 receiver=exitPoint+rayView*(focus/max(.2,-rayView.z));
    vec2 shift=.5*viewScale*(receiver.xy/max(.05,-receiver.z)-start.xy/max(.05,-start.z));
    bend+=bead*shift*min(1.,.035/max(.0001,length(shift)))*step(.1,dot(outWater,outWater));
  }
  vec2 sampleUV = clamp(uv+bend,limit,1.-limit);
  vec3 transmitted = max(texture2D(contents,sampleUV).rgb,vec3(0.));
  float beadContrast=0.;
  if (bead>.001) {
    // A bead over featureless sky stays clear. Reveal the captured lens
    // primarily where it actually shifts a leaf edge or the window frame.
    vec3 delta=pow(transmitted,vec3(1./2.2))-pow(max(texture2D(contents,dryUV).rgb,vec3(0.)),vec3(1./2.2));
    beadContrast=smoothstep(.012,.12,max(abs(delta.r),max(abs(delta.g),abs(delta.b))));
  }
  if (mist > .01) {
    vec2 spread = vec2(.0032,.002) * mist;
    transmitted = .5*transmitted + .25*max(texture2D(contents,clamp(sampleUV+spread,limit,1.-limit)).rgb,vec3(0.)) +
      .25*max(texture2D(contents,clamp(sampleUV-spread,limit,1.-limit)).rgb,vec3(0.));
  }
  // Beer–Lambert: transmission attenuates with optical path; red attenuates
  // faster than green, especially near the curved silhouette and thicker base.
  transmitted *= exp(-vec3(1.10,.21,.68)*path*absorptionScale);
  transmitted = pow(transmitted,vec3(1./2.2));
  float f5 = pow(1.-incidence,5.);
  vec3 glass = mix(transmitted,c,max(tir,.035+.55*f5+.18*b));
  glass = mix(glass,reflectedLight*vec3(.90,.94,.89),.27*mist+.44*beadGlint);
  float valid = smoothstep(.001,.024,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
  float optical = clamp(.09+.56*smoothstep(.24,.98,1.-incidence)+.18*mist+.53*dew+bead*(.045+.68*beadContrast)+.25*beadGlint,.0,.94)*valid;
  // Combine transmitted contents and Fresnel reflections in a single draw.
  float combined = optical + opacity*(1.-optical);
  c=(glass*optical+c*opacity*(1.-optical))/max(combined,.001);
  opacity=combined;
#elif defined(DEW_WALL)
  float veil=.11*mist;
  c=(reflectedLight*vec3(.85,.90,.86)*veil+c*opacity*(1.-veil))/max(.001,veil+opacity*(1.-veil));
  opacity=veil+opacity*(1.-veil);
#endif
#ifdef DEW_WALL
  float wetAlpha=dewCoat+opacity*(1.-dewCoat);
  c=(dewColor*dewCoat+c*opacity*(1.-dewCoat))/max(.001,wetAlpha);
  opacity=wetAlpha;
#endif
  gl_FragColor=vec4(c,opacity);
}`;

const WALL = [[1.315,.08],[1.34,.12],[1.351,.24],[1.367,1.39],[1.366,1.43]];
export const vesselWalls = {
  open: WALL,
  bowl: bowlEnvelope,
  bottle: [...WALL.slice(0,3),[1.368,1.23],[1.36,1.38],[1.31,1.49],[1.16,1.61],[.93,1.72],[.75,1.81],[.70,1.87],[.70,2.08]],
};
export const INNER_WALL_INSET = .008;

// Clearance used by the editor collision shell and placement tools.
export function glassInnerRadiusAt(y, wall = WALL) {
  if (y <= wall[0][1]) return wall[0][0]-INNER_WALL_INSET;
  for (let i=1;i<wall.length;i++) {
    const [left,low]=wall[i-1], [right,high]=wall[i];
    if (y <= high) return left+(right-left)*(y-low)/(high-low)-INNER_WALL_INSET;
  }
  return wall[wall.length-1][0]-INNER_WALL_INSET;
}
// Rounded heel with a short contact land and a curved shoulder next to the gravel.
const FOOT = [[0,.030],[1.17,.030],[1.22,.030],[1.255,.015],[1.282,.010],[1.300,.010],[1.316,.016],
  [1.330,.028],[1.340,.046],[1.345,.064],[1.345,.081],[1.341,.099],
  [1.331,.112],[1.316,.120],[1.298,.123],[1.274,.119],[1.24,.105],[1.19,.105],[0,.105]];
const LIP = Array.from({length:21}, (_, i) => {
  const a = i * Math.PI / 10;
  return [1.365 + .021*Math.cos(a), 1.43 + .019*Math.sin(a)];
});

export function createVesselWall(scene,name,type,{inset=0,reverse=false,collision=false}={}) {
  const shape=type==='bowl' ? bowlWall : vesselWalls[type];
  const bottom=shape[0][1],height=shape.at(-1)[1]-bottom;
  function gauge(y) {
    const t=Math.max(0,Math.min(1,(y-bottom)/height));
    const shoulder=type==='bottle' ? .011*Math.exp(-((t-.76)**2)/.018) : 0;
    // Both walls terminate inside the cross section of the separate rolled lip.
    return (type==='bowl' ? .021 : .017)+.024*(1-t)**8+shoulder-.005*t**12;
  }
  // The inward profile shares the same endpoints in height as the rolled
  // rim. Measure the slant of the meridian to convert normal to radial gauge.
  const points=shape.map(([r,y],i)=>{
    const a=shape[Math.max(0,i-1)],b=shape[Math.min(shape.length-1,i+1)];
    const slope=(b[0]-a[0])/Math.max(.0001,b[1]-a[1]);
    return [r-(reverse ? gauge(y)*Math.hypot(1,slope) : inset),y];
  });
  if (reverse) points.reverse();
  const mesh=profile(scene,name,points,1,collision);
  if (!collision && !reverse) {
    const positions=mesh.getVerticesData('position'), section=[];
    for (let i=1;i<positions.length;i+=3) section.push(gauge(positions[i]),(positions[i]-bottom)/height);
    mesh.setVerticesData('uv2',section);
  }
  if (type==='bowl') tiltBowlMesh(mesh);
  return mesh;
}

function profile(scene, name, shape, alphaIndex, collision=false) {
  const mesh = MeshBuilder.CreateLathe(name, {
    shape: shape.map(([r,y]) => new Vector3(r,y,0)),
    tessellation: collision ? 64 : 160,
    sideOrientation: collision ? Mesh.DOUBLESIDE : Mesh.FRONTSIDE,
  }, scene);
  mesh.isPickable = false;
  mesh.alphaIndex = alphaIndex;
  return mesh;
}

function overlay(scene, name, edge, {hdr, optics, desk, clearBase=false, dewWall=false}={}) {
  const defines=[];
  if (dewWall) defines.push('#define DEW_WALL');
  if (clearBase) defines.push('#define CLEAR_BASE');
  if (hdr) defines.push('#define HDR_WALL');
  if (optics) defines.push('#define OPTICAL_WALL');
  if (optics?.depth) defines.push('#define CONTENTS_DEPTH');
  if (desk) defines.push(edge ? '#define WINDOW_LIP' : '#define WINDOW_WALL');
  const m = new ShaderMaterial(name, scene, {vertexSource:VS, fragmentSource:FS}, {
    attributes:['position','normal',...(dewWall ? ['uv2'] : []),...(clearBase ? ['color'] : [])],
    uniforms:['world','worldViewProjection','eye','edge','reflectedLight', ...(desk ? lipUniforms : []), ...(dewWall ? ['dropsOn','fogOn','sealedGlass','dewPixelAngle','dewBed','dropTime'] : []), ...(optics ? [
      'view','screenSize','viewScale','depthProjection','opticalScale','absorptionScale',
    ] : [])],
    samplers: optics ? ['reflection','contents',...(optics.depth ? ['contentsDepth'] : [])] : hdr ? ['reflection'] : [],
    defines,
    needAlphaBlending:true,
  });
  m.backFaceCulling = !hdr ? false : true;
  m.setFloat('edge', edge);
  m.setFloat('reflectedLight', 1);
  if (desk) {
    m.onBindObservable.add(()=>bindGlassLight(m.getEffect(),desk));
  }
  if (dewWall) {
    m.setFloats('dewBed',sampleDewBed(null));
    m.setFloat('sealedGlass',0);
    m.setFloat('dropTime',0);
  }
  if (hdr) m.setTexture('reflection', hdr);
  if (optics) {
    m.setTexture('contents', optics.capture);
    if (optics.depth) m.onBindObservable.add(()=>m.getEffect().setDepthStencilTexture('contentsDepth',optics.capture));
    m.setFloat('opticalScale',1);
    m.setFloat('absorptionScale',1);
  }
  return m;
}

class PolishedEdge extends MaterialPluginBase {
  constructor(material,desk) {
    super(material,'Polished edge studio reflections',205,{WINDOW_LIP:false});
    this.desk=desk;
    this.registerForExtraEvents=Boolean(desk);
    this._enable(true);
  }
  prepareDefines(defines) {
    defines.WINDOW_LIP=Boolean(this.desk);
  }
  getUniforms() {
    return {externalUniforms:this.desk ? lipUniforms : []};
  }
  hardBindForSubMesh(_buffer,_scene,_engine,subMesh) {
    if (!this.desk || !subMesh.effect) return;
    bindGlassLight(subMesh.effect,this.desk);
  }
  getCustomCode(stage) {
    if(stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:studioCards+(this.desk ? lipWindow : ''),
      CUSTOM_FRAGMENT_BEFORE_FOG:`
        vec3 reflectedView=reflect(-viewDirectionW,normalW);
        vec2 cards=glassStudio(reflectedView);
        float grazing=pow(1.-clamp(abs(dot(normalW,viewDirectionW)),0.,1.),3.);
        ${this.desk ? 'cards.x*=1.-.55*morningLight-.73*overcastLight;' : ''}
        finalColor.rgb=mix(finalColor.rgb,vec3(.095,.14,.12),cards.y*(.24+.28*grazing));
        finalColor.rgb=mix(finalColor.rgb,vec3(1.26,1.24,1.17)*sqrt(vLightingIntensity.z),cards.x*(.49+.32*grazing));
        ${this.desk ? `float pane=lipReflection(vPositionW,reflectedView,grazing);
          finalColor.rgb=mix(finalColor.rgb*lipTint(pane,grazing),1.44*windowColor(),pane);
          float lampGlint=lampReflection(vPositionW,reflectedView);
          finalColor.rgb=mix(finalColor.rgb,vec3(1.78,1.32,.76),lampGlint*(.56+.36*grazing));` : ''}
      `,
    };
  }
}

function transmission(scene, name, hdr, capture, thickness, roughness, mix, desk) {
  const m = new PBRMaterial(name, scene);
  m.metallic = 0;
  m.roughness = roughness;
  m.albedoColor = Color3.White();
  m.reflectionTexture = hdr;
  // Babylon also applies scene.environmentIntensity to screen transmission.
  // Restore neutral transmission for these materials without relighting plants / table.
  m.environmentIntensity = 1 / Math.max(scene.environmentIntensity, .1);
  m.backFaceCulling = true;
  m.subSurface.isRefractionEnabled = true;
  m.subSurface.refractionTexture = capture;
  m.subSurface.useThicknessAsDepth = true;
  // An untextured material uses max-min, not min, for its actual optical depth.
  m.subSurface.minimumThickness = 0;
  m.subSurface.maximumThickness = thickness;
  m.subSurface.indexOfRefraction = 1.46;
  m.subSurface.tintColor = new Color3(.95,.99,.975);
  m.subSurface.tintColorAtDistance = .85;
  // Mix a bounded amount of the optical pass over the unchanged background.
  // The whole result comes from the captured image; use plain alpha, not linked transmission.
  m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  m.useRadianceOverAlpha = false;
  m.useSpecularOverAlpha = false;
  m.alpha = mix;
  new PolishedEdge(m,desk);
  return m;
}

export function installGlass(scene, camera, hdr, contents, {forceLightweight = false, sunlight, desk, layers = {}, animateDrops = true, reducedMotion} = {}) {
  const engine = scene.getEngine();
  const caps = engine.getCaps();
  const initialEnvironment = scene.environmentIntensity;
  function updateOverlay(material) {
    material.setVector3('eye', camera.position);
    material.setFloat('reflectedLight', Math.sqrt(scene.environmentIntensity / Math.max(initialEnvironment, .001)));
  }
  const wall = createVesselWall(scene,'Clear handblown wall','open');
  const foot = profile(scene, 'Polished foot', FOOT, 2);
  // Keep the clear, flat bottom readable through the rounded, reflective heel.
  const footPositions=foot.getVerticesData('position'), footColors=[];
  for (let i=0;i<footPositions.length;i+=3) {
    const radius=Math.hypot(footPositions[i],footPositions[i+2]);
    footColors.push(1,1,1,.16+.84*Math.max(0,Math.min(1,(radius-1.17)/.08)));
  }
  foot.setVerticesData('color',footColors);
  foot.hasVertexAlpha=true;
  const rim = profile(scene, 'Rounded glass lip', LIP, 3);
  let opticalRim, paintedRim, rimLighting;
  function setRimStyle(style,lighting) {
    rimLighting=style==='cel' ? lighting : undefined;
    if (style!=='cel') {
      if (opticalRim) rim.material = opticalRim;
      return;
    }
    if (!paintedRim) {
      opticalRim = rim.material;
      paintedRim = new ShaderMaterial('Cel glass rim',scene,{vertexSource:VS,fragmentSource:`
        precision highp float;
        varying vec3 p;
        varying vec3 n;
        uniform float windowStrength;
        uniform vec4 celKeyLight;
        uniform vec3 eye;
        void main() {
          vec3 N=normalize(n),V=normalize(eye-p);
          vec3 key=normalize(celKeyLight.xyz-p*celKeyLight.w);
          float align=dot(reflect(-V,N),key);
          float feather=clamp(fwidth(align),.012,.09);
          float lamp=celKeyLight.w;
          float threshold=mix(.86,.945,lamp);
          float flash=smoothstep(threshold-feather,threshold+feather,align);
          float glancing=1.-abs(dot(N,V));
          float darkSide=1.-smoothstep(-.45,.72,dot(normalize(p.xz),key.xz));
          float ink=(.12+.42*darkSide)*smoothstep(.59,.96,glancing)*(1.-flash);
          float shine=flash*mix(.40+.55*windowStrength,.94,lamp);
          vec3 light=mix(vec3(.91,.98,1.),vec3(1.,.83,.54),lamp);
          gl_FragColor=vec4((vec3(.10,.17,.21)*ink+light*shine)/max(ink+shine,.001),ink+shine);
        }`},{attributes:['position','normal'],uniforms:['world','worldViewProjection','celKeyLight','windowStrength','eye'],needAlphaBlending:true});
      paintedRim.onBindObservable.add(() => {
        const effect=paintedRim.getEffect();
        if (rimLighting) {
          bindCelKey(effect,rimLighting);
          effect.setFloat('windowStrength',Math.min(1,rimLighting.sun.intensity));
        }
        effect.setVector3('eye',camera.globalPosition);
      });
    }
    rim.material = paintedRim;
  }
  const inner=createVesselWall(scene,'Reflection-only inner wall','open',{reverse:true});
  inner.isVisible=false;
  let vessel = 'open',newWall=true;
  let closure=0,targetClosure=0;
  function setVessel(next) {
    if (next === vessel) return;
    const shape = next==='bowl' ? bowlWall : vesselWalls[next];
    const [radius,height] = shape[shape.length-1];
    const lip = LIP.map(([r,y]) => [radius + (r-1.366), height + (y-1.43)]);
    function reshape(mesh, template) {
      VertexData.ExtractFromMesh(template).applyToMesh(mesh);
      mesh.refreshBoundingInfo();
      template.dispose();
    }
    reshape(wall,createVesselWall(scene,'Outer wall template',next));
    const lipMesh=profile(scene,'Lip template',lip,0);
    if (next==='bowl') tiltBowlMesh(lipMesh,true);
    reshape(rim,lipMesh);
    reshape(inner,createVesselWall(scene,'Inner wall template',next,{reverse:true}));
    effect.reshape(next);
    vessel = next;
    newWall=true;
  }
  // Explicitly prefer the original single-pass glass on cramped / coarse-pointer devices.
  const useCapture = !forceLightweight && engine.webGLVersion > 1 &&
    caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering;
  const effect=createTabletopCaustic(scene,sunlight,[wall,inner,rim,foot],useCapture ? 192 : 112);
  const state={fog:layers.fog ?? true,drops:layers.drops ?? true,caustic:layers.caustic ?? true};
  let dropTime=0;
  function setLayer(layer,active) {
    if (!Object.hasOwn(state,layer)) return;
    state[layer]=active;
    if (layer==='caustic') effect.pocket.setEnabled(active);
    else wall.material.setFloat(layer+'On',active ? 1 : 0);
  }
  function setSoilSurface(surface) {
    wall.material.setFloats('dewBed',sampleDewBed(surface));
    effect.setBed(surface);
  }
  function setStopper(mesh,sealed=false) {
    targetClosure=sealed ? 1 : 0;
    // A newly mounted vessel already has its own humidity. Only animate
    // uncorking or resealing the very same bottle.
    if (newWall || !animateDrops || reducedMotion?.matches) {
      closure=targetClosure;
      wall.material.setFloat('sealedGlass',closure);
    }
    newWall=false;
    effect.setStopper(mesh);
  }
  function updateDew() {
    const moving=animateDrops && !reducedMotion?.matches;
    const dt=Math.min(engine.getDeltaTime(),100)/1000;
    if (state.drops && moving) {
      dropTime+=dt;
      wall.material.setFloat('dropTime',dropTime);
    }
    if (targetClosure!==closure) {
      closure=targetClosure+(closure-targetClosure)*Math.exp(-dt/(targetClosure ? 2.4 : 3.2));
      if (!moving || Math.abs(targetClosure-closure)<.002) closure=targetClosure;
      wall.material.setFloat('sealedGlass',closure);
    }
    wall.material.setFloat('dewPixelAngle',2/(camera.getProjectionMatrix().m[5]*engine.getRenderHeight(true)));
  }
  const vesselControls={setVessel,setRimStyle,innerRadiusAt:(x,z,y)=>effect.radiusAtMesh(inner,x,z,y),setSoilSurface,setStopper};
  if (!useCapture) {
    const materials = [
      overlay(scene,'Lightweight wall',0,{desk,dewWall:true}),
      overlay(scene,'Lightweight foot',.88,{clearBase:true}),
      overlay(scene,'Lightweight lip',.88,{desk}),
    ];
    [wall.material, foot.material, rim.material] = materials;
    for (const [layer,active] of Object.entries(state)) setLayer(layer,active);
    return {highQuality:false,setLayer,...vesselControls,
      update() {
        updateDew();
        for (const m of materials) updateOverlay(m);
        if (effect.pocket.isEnabled()) effect.update(desk?.weather==='night' ? desk.lamp : null);
      },
    };
  }

  // Capture only the table/shadow and both planting variants, never the refractive meshes.
  // Disabled meshes are skipped at render time; the capture list survives planting switches.
  // Keep the same camera and aspect as the main canvas, but use 1/4 the pixels.
  const size = () => ({
    width: Math.max(1, Math.round(engine.getRenderWidth(true) * .5)),
    height: Math.max(1, Math.round(engine.getRenderHeight(true) * .5)),
  });
  const capture = new RenderTargetTexture('Glass contents', size(), scene, {
    generateMipMaps:false, type:Constants.TEXTURETYPE_HALF_FLOAT,
    samplingMode:Texture.BILINEAR_SAMPLINGMODE, generateDepthBuffer:true,
    gammaSpace:false,
  });
  capture.activeCamera = camera;
  capture.ignoreCameraViewport = true;
  capture.useCameraPostProcesses = false;
  capture.disableImageProcessing = true;
  capture.coordinatesMode = Texture.PROJECTION_MODE;
  capture.lodGenerationScale = 0;
  capture.lodGenerationOffset = 0;
  capture.renderList = contents.slice();

  // Single front wall overlay, with an oppositely wound, reflection-only rear surface.
  // The rear surface has no capture sampler, so there is no feedback cycle.
  const depth=Boolean(caps.depthTextureExtension);
  if (depth) capture.createDepthStencilTexture(0,false);
  const rear = overlay(scene, 'Rear glass reflection', 0, {hdr});
  inner.material = rear;
  inner.isVisible = false;
  capture.renderList.push(inner);
  capture.onBeforeRenderObservable.add(() => { inner.isVisible = true; });
  capture.onAfterRenderObservable.add(() => { inner.isVisible = false; });
  // PBR already registers this shared render target. Adding it to customRenderTargets
  // would capture twice per main frame (separate material and custom target passes).
  capture.renderList.push(effect.pocket);
  const front = overlay(scene,'Front glass optics',0,{hdr,dewWall:true,optics:{capture,depth},desk});
  wall.material = front;
  for (const [layer,active] of Object.entries(state)) setLayer(layer,active);
  const screenSize = new Vector2(), viewScale = new Vector2(), depthProjection=new Vector2();
  foot.material = transmission(scene, 'Thick optical foot', hdr, capture, .115, .025, .43);
  rim.material = transmission(scene, 'Rolled optical rim', hdr, capture, .034, .017, .66, desk);
  return {
    highQuality:true, setLayer, ...vesselControls,
    addContents(meshes) { capture.renderList.push(...meshes); },
    removeContents(meshes) { capture.renderList = capture.renderList.filter(mesh => !meshes.includes(mesh)); },
    update() {
      const projection = camera.getProjectionMatrix().m;
      viewScale.set(projection[0],projection[5]);
      depthProjection.set(projection[10],projection[14]);
      front.setVector2('depthProjection',depthProjection);
      screenSize.set(engine.getRenderWidth(true),engine.getRenderHeight(true));
      front.setVector2('screenSize',screenSize);
      front.setVector2('viewScale',viewScale);
      updateDew();
      updateOverlay(front);
      updateOverlay(rear);
      if (state.caustic) effect.update(desk?.weather==='night' ? desk.lamp : null);
    },
    resize() {
      const next = size();
      if (capture.getRenderWidth() !== next.width || capture.getRenderHeight() !== next.height) {
        capture.resize(next);
        if (depth) capture.createDepthStencilTexture(0,false);
      }
    },
  };
}
