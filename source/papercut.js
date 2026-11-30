import {MaterialPluginBase,PBRMaterial} from '@babylonjs/core';

const paperScenes=new WeakSet();
const name='Cut paper stock';
export const isPapercut=scene=>paperScenes.has(scene);

export function setPapercut(scene,on) {
  if (isPapercut(scene)===on) return;
  if (on) paperScenes.add(scene);
  else paperScenes.delete(scene);
  for (const material of scene.materials) material.pluginManager?.getPlugin(name)?.markAllDefinesAsDirty();
}

class PaperStock extends MaterialPluginBase {
  constructor(material,kind) {
    super(material,name,233,{CUT_PAPER:false,PAPER_MOSS:false,PAPER_BLADE:false});
    this.kind=kind;
    this._enable(true);
  }
  prepareDefines(defines,scene) {
    defines.CUT_PAPER=isPapercut(scene);
    defines.PAPER_MOSS=defines.CUT_PAPER && this.kind==='moss';
    defines.PAPER_BLADE=defines.CUT_PAPER && this.kind==='blade';
  }
  getCustomCode(stage) {
    if (stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
        #ifdef CUT_PAPER
          #ifdef PAPER_MOSS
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
            #if defined(PAPER_BLADE) && defined(ALBEDO)
              // The authored blades have U=.5 on the midrib, with one sheet on each side.
              float u=vAlbedoUV.x-.5;
              vec3 across=dFdx(vPositionW)*dFdy(vAlbedoUV.y)-dFdy(vPositionW)*dFdx(vAlbedoUV.y);
              float handed=dFdx(vAlbedoUV.x)*dFdy(vAlbedoUV.y)-dFdy(vAlbedoUV.x)*dFdx(vAlbedoUV.y);
              across*=sign(handed)/max(length(across),1.e-8);
              normalW=normalize(normalW+.38*across*(2.*smoothstep(-.025,.025,u)-1.));
              stock*=mix(.85,1.06,smoothstep(-.018,.018,u));
              stock=mix(stock,vec3(.78,.67,.43),.67*(1.-smoothstep(.007,.024,abs(u))));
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
