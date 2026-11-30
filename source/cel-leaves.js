import {MaterialPluginBase} from '@babylonjs/core';

const activeLights=new WeakMap();
const pluginName='Cel leaf paint';

export function setCelLighting(scene,lighting) {
  if (activeLights.get(scene)===lighting) return;
  if (lighting) activeLights.set(scene,lighting);
  else activeLights.delete(scene);
  for (const material of scene.materials) material.pluginManager?.getPlugin(pluginName)?.markAllDefinesAsDirty();
}

// A directional key uses w=0. A lamp uses its current world position and w=1.
export function bindCelKey(effect,lighting) {
  if (!lighting) {
    effect.setFloat4('celKeyLight',0,0,0,-1);
    return;
  }
  const {sun,lamp}=lighting;
  if (lamp.isEnabled()) {
    lamp.computeTransformedInformation();
    const p=lamp.getAbsolutePosition();
    effect.setFloat4('celKeyLight',p.x,p.y,p.z,1);
  } else {
    const d=sun.direction;
    effect.setFloat4('celKeyLight',-d.x,-d.y,-d.z,0);
  }
}

export function prepareCelLeaf(material,veined,folded) {
  if (!material.pluginManager?.getPlugin(pluginName)) new CelLeafPaint(material,veined,folded);
}

class CelLeafPaint extends MaterialPluginBase {
  constructor(material,veined,folded) {
    super(material,pluginName,231,{CEL_LEAF:false,CEL_VEINS:false,CEL_FOLD:false});
    this.veined=veined;
    this.folded=folded;
    this.registerForExtraEvents=true;
    this._enable(true);
  }
  prepareDefines(defines,scene) {
    defines.CEL_LEAF=activeLights.has(scene);
    defines.CEL_VEINS=defines.CEL_LEAF && this.veined;
    defines.CEL_FOLD=defines.CEL_LEAF && this.folded;
  }
  getUniforms() {return {externalUniforms:['celKeyLight']};}
  hardBindForSubMesh(_buffer,scene,_engine,subMesh) {
    if (subMesh.materialDefines?.CEL_LEAF) bindCelKey(subMesh.effect,activeLights.get(scene));
  }
  getCustomCode(stage) {
    if (stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:`
        #ifdef CEL_LEAF
          uniform vec4 celKeyLight;
          float leafBand(float facing,float edge) {
            float feather=clamp(.65*fwidth(facing),.024,.12);
            return smoothstep(edge-feather,edge+feather,facing);
          }
        #endif`,
      CUSTOM_FRAGMENT_BEFORE_FOG:`
        #if defined(CEL_LEAF) && defined(ALBEDO) && !defined(UNLIT)
          vec3 atlas=albedoTexture.rgb;
          #ifndef GAMMAALBEDO
            atlas=toGammaSpace(atlas);
          #endif
          vec3 dye=mix(vec3(.045,.16,.105),vec3(.18,.32,.085),smoothstep(.18,.64,atlas.g));
          #ifdef CEL_VEINS
            float rose=smoothstep(.025,.22,atlas.r-atlas.g);
            float ivory=smoothstep(.44,.73,min(atlas.r,atlas.g));
            dye=mix(dye,vec3(.62,.225,.25),rose);
            dye=mix(dye,vec3(.72,.67,.44),ivory*(1.-.45*rose));
          #endif
          // Use the blade's own normal on both sides. Orbiting the camera must
          // not turn a painted patch from sunlight to shadow.
          #ifdef NORMAL
            vec3 plane=normalize(vNormalW);
          #else
            vec3 plane=geometricNormalW;
          #endif
          #ifdef CEL_FOLD
            // Only authored blades have a continuous U axis across the midrib.
            vec2 ux=dFdx(vAlbedoUV),uy=dFdy(vAlbedoUV);
            vec3 across=dFdx(vPositionW)*uy.y-dFdy(vPositionW)*ux.y;
            across*=sign(ux.x*uy.y-ux.y*uy.x)/max(length(across),1.e-8);
            plane=normalize(plane+.34*across*(2.*smoothstep(.47,.53,vAlbedoUV.x)-1.));
          #endif
          vec3 L=normalize(celKeyLight.xyz-vPositionW*celKeyLight.w);
          float facing=(.50+.50*dot(plane,L))*mix(.54,1.,clamp(aggShadow,0.,1.));
          vec3 shade=mix(vec3(.43,.62,.78),vec3(.91,1.02,.93),leafBand(facing,.39));
          shade=mix(shade,vec3(1.31,1.21,.84),leafBand(facing,.72));
          const vec3 luma=vec3(.213,.715,.072);
          vec3 illumination=max(finalColor.rgb,vec3(0.))/max(vec3(.045),surfaceAlbedo);
          float incident=clamp(dot(finalColor.rgb,luma)/max(.034,dot(surfaceAlbedo,luma)),.04,3.);
          float contrast=celKeyLight.w>.5 ? smoothstep(.10,.73,incident) : smoothstep(.09,.40,vLightingIntensity.z);
          shade=mix(vec3(.89,.98,1.),shade,.28+.72*contrast);
          // Carry the actual colour of the lights into the flat paint, so a
          // leaf can move between cool window fill and the warm lamp cone.
          vec3 lightTint=clamp(illumination/max(.04,dot(illumination,luma)),vec3(.58),vec3(1.50));
          shade*=mix(vec3(1.),lightTint,mix(.18,.76,celKeyLight.w));
          float exposure=mix(1.16*vLightingIntensity.z,incident,.47);
          vec3 pigment=mix(dye,surfaceAlbedo,.15);
          finalColor.rgb=mix(pigment*shade*exposure,finalColor.rgb,.20);
        #endif`,
    };
  }
}
