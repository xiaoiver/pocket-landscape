import {MaterialPluginBase,PBRMaterial} from '@babylonjs/core';
import {figurePaper,figurePaperCode} from './paper-figurines.js';

const paperScenes=new WeakSet();
const foldLampShade=new WeakMap();
const name='Cut paper stock';
const pleatsPerRadian=16/(2*Math.PI);
export const isPapercut=scene=>paperScenes.has(scene);

export function setPapercut(scene,on) {
  if (isPapercut(scene)===on) return;
  if (on) paperScenes.add(scene);
  else paperScenes.delete(scene);
  foldLampShade.get(scene)?.(on);
  for (const material of scene.materials) material.pluginManager?.getPlugin(name)?.markAllDefinesAsDirty();
}

// The shade has 64 angular segments. Four per pleat give a crisp ridge;
// the rolled brass lip and the collar still meet the original circular rings.
export function preparePaperShade(mesh,stock) {
  const enamel=mesh.material;
  const round=mesh.getVerticesData('position');
  const pleated=new Float32Array(round);
  for (let i=0;i<round.length;i+=3) {
    const x=round[i],y=round[i+1],z=round[i+2];
    const angle=Math.atan2(z,x)*pleatsPerRadian;
    const valley=2*Math.abs(angle-Math.round(angle));
    const depth=Math.max(0,Math.min(1,(y+.355)/.035,(-.035-y)/.045));
    const radius=1-.17*valley*depth;
    pleated[i]=x*radius;
    pleated[i+2]=z*radius;
  }
  function setFolded(on) {
    mesh.setVerticesData('position',on ? pleated : round);
    mesh.material=on ? stock : enamel;
  }
  preparePapercut(stock,'shade');
  foldLampShade.set(mesh.getScene(),setFolded);
  if (isPapercut(mesh.getScene())) setFolded(true);
}

// Project a point light (w=1) or a direction to the window (w=0).
// Keep clip W: the shader can turn each pixel toward the source even
// when the camera or lamp moves past the edge of the screen.
export function bindPaperLight(effect,lighting,transform) {
  const {sun,lamp}=lighting;
  const w=lamp.isEnabled() ? 1 : 0;
  if (w) lamp.computeTransformedInformation();
  const source=w ? lamp.getAbsolutePosition() : sun.direction;
  const sign=w ? 1 : -1;
  const x=sign*source.x,y=sign*source.y,z=sign*source.z,m=transform.m;
  const strength=w ? 1 : Math.min(1,.24+.65*sun.intensity);
  effect.setFloat4('paperLight',x*m[0]+y*m[4]+z*m[8]+w*m[12],
    x*m[1]+y*m[5]+z*m[9]+w*m[13],x*m[3]+y*m[7]+z*m[11]+w*m[15],strength);
}

class PaperStock extends MaterialPluginBase {
  constructor(material,kind) {
    super(material,name,233,{CUT_PAPER:false,PAPER_MOSS:false,PAPER_BLADE:false,PAPER_CANOPY:false,PAPER_FERN:false,PAPER_SHADE:false,PAPER_PAGES:false});
    this.kind=kind;
    this.dye=figurePaper[kind];
    this.registerForExtraEvents=Boolean(this.dye);
    this._enable(true);
  }
  prepareDefines(defines,scene) {
    defines.CUT_PAPER=isPapercut(scene);
    defines.PAPER_MOSS=defines.CUT_PAPER && this.kind==='moss';
    defines.PAPER_CANOPY=defines.CUT_PAPER && this.kind==='canopy';
    defines.PAPER_BLADE=defines.CUT_PAPER && (this.kind==='blade' || this.kind==='canopy');
    defines.PAPER_FERN=defines.CUT_PAPER && this.kind==='fern';
    defines.PAPER_SHADE=defines.CUT_PAPER && this.kind==='shade';
    defines.PAPER_PAGES=defines.CUT_PAPER && this.kind==='pages';
  }
  getUniforms() {
    if (this.dye) return {externalUniforms:['paperFigureBounds','paperFigureInk']};
  }
  hardBindForSubMesh(_buffer,_scene,_engine,subMesh) {
    if (!subMesh.materialDefines?.CUT_PAPER) return;
    // The editor recentres the preset fox before cloning it. Both versions
    // must put a given sheet at the same depth relative to the figurine.
    const {minimum,maximum}=subMesh.getRenderingMesh().getBoundingInfo().boundingBox;
    subMesh.effect.setFloat2('paperFigureBounds',minimum.z,1/Math.max(.001,maximum.z-minimum.z));
    subMesh.effect.setFloat3('paperFigureInk',...this.dye);
  }
  getCustomCode(stage) {
    if (this.dye) return figurePaperCode(stage);
    const glow=`
      #ifdef PAPER_SHADE
        varying float paperGlow;
      #endif`;
    if (stage==='vertex') return {
      CUSTOM_VERTEX_DEFINITIONS:glow,
      CUSTOM_VERTEX_MAIN_END:`
        #ifdef PAPER_SHADE
          // The diffuser sits at the open mouth. Light passes more freely
          // through the outer ridges than through a doubled-back tuck.
          float tuck=abs(fract(atan(position.z,position.x+1.e-7)*${pleatsPerRadian}+.5)-.5)*2.;
          paperGlow=(.25+.75*smoothstep(.015,.34,-position.y))*(1.-.66*tuck);
        #endif`,
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:glow,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:`
        #ifdef PAPER_SHADE
          finalEmissive*=paperGlow;
        #endif`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
        #ifdef CUT_PAPER
          #ifdef PAPER_SHADE
            // Face normals follow the folded silhouette and the round mounting rings.
            vec3 facet=cross(dFdx(vPositionW),dFdy(vPositionW));
            facet*=sign(dot(facet,normalW))/max(length(facet),1.e-10);
            normalW=normalize(normalW*.12+facet);
          #elif defined(PAPER_PAGES)
            // Folded signatures are visible at the fore-edge. Fade them into
            // a single warm sheet once several pages fit under the same pixel.
            float phase=vPositionW.y*44.;
            float width=max(.025,fwidth(phase));
            float seam=1.-smoothstep(.035,.095+width*.5,abs(fract(phase+.5)-.5));
            seam*=1.-smoothstep(.24,.90,width);
            surfaceAlbedo=mix(vec3(.83,.73,.54),vec3(.36,.255,.15),seam*(1.-abs(normalW.y)));
          #elif defined(PAPER_MOSS)
            // Shared height contours carry a cut edge across the bed and its individual shoots.
            vec2 plan=vPositionW.xz;
            float height=vPositionW.y + .015*sin(plan.x*17.+plan.y*8.) + .023*sin(plan.y*11.-plan.x*7.);
            float sheet=height/.043;
            float band=fract(sheet);
            float aa=clamp(fwidth(sheet),.008,.24);
            float edge=1.-smoothstep(.035,.065+aa,min(band,1.-band));
            float shade=.5+.5*sin(plan.x*7.+1.4*sin(plan.y*6.));
            vec3 stock=mix(vec3(.093,.195,.082),vec3(.24,.35,.145),shade);
            // Keep the face of each sheet broad. Only the exposed fibre and its
            // small undercut form a line, including in side views across a bank.
            float undercut=(1.-smoothstep(.08,.19+aa,band))*smoothstep(0.,.055+aa,band);
            surfaceAlbedo=mix(stock,vec3(.37,.39,.225),edge*.75)*(1.-.23*undercut);
            normalW=normalize(mix(normalW,vec3(0.,1.,0.),.70-.32*undercut));
          #else
            float red=surfaceAlbedo.r,green=surfaceAlbedo.g;
            float vein=smoothstep(.56,.80,red/max(red+green,.0001));
            float ivory=smoothstep(.19,.45,min(red,green));
            vec3 stock=mix(vec3(.068,.255,.147),vec3(.19,.37,.18),smoothstep(.035,.22,green));
            stock=mix(stock,vec3(.77,.255,.23),vein);
            stock=mix(stock,vec3(.79,.74,.49),ivory*(1.-vein));
            #ifdef PAPER_FERN
              // The atlas contains both pinnae and their cutouts. Keep the alpha
              // silhouette and press the mottled interior into two green stocks.
              stock=mix(vec3(.075,.20,.105),vec3(.27,.39,.13),smoothstep(.07,.20,green));
            #endif
            #if defined(PAPER_BLADE) && defined(ALBEDO)
              // The authored blades have U=.5 on the midrib, with one sheet on each side.
              float u=vAlbedoUV.x-.5;
              vec3 across=dFdx(vPositionW)*dFdy(vAlbedoUV.y)-dFdy(vPositionW)*dFdx(vAlbedoUV.y);
              float handed=dFdx(vAlbedoUV.x)*dFdy(vAlbedoUV.y)-dFdy(vAlbedoUV.x)*dFdx(vAlbedoUV.y);
              across*=sign(handed)/max(length(across),1.e-8);
              #ifdef PAPER_CANOPY
                // A valley fold divides each strap from root to tip. At the
                // pointed ends a subpixel ridge fades back into the two faces.
                float width=max(.009,fwidth(u));
                float side=smoothstep(-width,width,u);
                normalW=normalize(normalW+across*(side*2.-1.)*.86);
                stock=mix(vec3(.085,.235,.122),vec3(.24,.39,.163),side);
                float ridge=(1.-smoothstep(.008,.018+width*.5,abs(u)))*(1.-smoothstep(.03,.15,width));
                stock=mix(stock,vec3(.54,.58,.31),ridge*.72);
              #else
                normalW=normalize(normalW+.38*across*(2.*smoothstep(-.025,.025,u)-1.));
                stock*=mix(.85,1.06,smoothstep(-.018,.018,u));
                stock=mix(stock,vec3(.78,.67,.43),.67*(1.-smoothstep(.007,.024,abs(u))));
              #endif
            #else
              // Scanned leaves use a packed atlas. Follow the actual blade facets there.
              vec3 facet=cross(dFdx(vPositionW),dFdy(vPositionW));
              facet*=sign(dot(facet,normalW))/max(length(facet),1.e-9);
              normalW=normalize(normalW+.72*facet);
            #endif
            surfaceAlbedo=stock;
          #endif
        #endif`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:`
        #ifdef CUT_PAPER
          metallicRoughness=vec2(0.,.98);
        #endif`,
    };
  }
}

export function preparePapercut(material,kind) {
  if (material instanceof PBRMaterial && !material.pluginManager?.getPlugin(name)) new PaperStock(material,kind);
}
