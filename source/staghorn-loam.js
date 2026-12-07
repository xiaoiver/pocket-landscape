import {Constants,MaterialPluginBase,RawTexture,Texture} from '@babylonjs/core';
import {sceneAssetURL} from './embedded-model.js';
import {poolGridExtent,poolGridSize} from './shallow-pool.js';

// Fill between the baked clods in soil UVs. Moisture uses a separate, world-
// space field so it stays attached to the shoreline as the player edits it.
export class StaghornLoam extends MaterialPluginBase {
  constructor(material) {
    super(material,'Staghorn garden · fine earth and damp banks',217);
    const scene=material.getScene(),asset=document.getElementById('loam-fill');
    const src=asset.dataset.file ? sceneAssetURL(asset.dataset.file).href : 'data:image/jpeg;base64,'+asset.textContent.trim();
    this.fill=new Texture(src,scene,false,false);
    this.fill.gammaSpace=false;
    this.moisture=new Uint8Array(poolGridSize*poolGridSize);
    this.bank=RawTexture.CreateRTexture(this.moisture,poolGridSize,poolGridSize,scene,false,false,Texture.BILINEAR_SAMPLINGMODE,Constants.TEXTURETYPE_UNSIGNED_BYTE);
    this.bank.wrapU=this.bank.wrapV=Texture.CLAMP_ADDRESSMODE;
    this.bank.gammaSpace=false;
    this.pool=null;
    this._enable(true);
  }
  setPool(pool) {
    this.pool=pool;
    if (pool) this.bank.update(this.moisture);
  }
  isReadyForSubMesh() { return this.fill.isReady() && this.bank.isReady(); }
  dispose() {
    this.fill.dispose();
    this.bank.dispose();
  }
  getSamplers(samplers) { samplers.push('loamFill','soilBank'); }
  getUniforms() {
    return {ubo:[{name:'bankOrigin',size:4,type:'vec4'}],fragment:'uniform vec4 bankOrigin;'};
  }
  bindForSubMesh(buffer) {
    const p=this.pool;
    // The end samples of the contour grid are at texel centres.
    const scale=(poolGridSize-1)/(poolGridSize*2*poolGridExtent);
    buffer.updateFloat4('bankOrigin',p?.x ?? 0,p?.z ?? 0,p?.level ?? 0,p ? scale : 0);
    buffer.setTexture('loamFill',this.fill);
    buffer.setTexture('soilBank',this.bank);
  }
  getCustomCode(stage) {
    if (stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:`
        uniform sampler2D loamFill,soilBank;
        float finesCover,soilDamp,soilFilm;`,
      CUSTOM_FRAGMENT_MAIN_BEGIN:`
        finesCover=0.;
        #ifdef ALBEDO
          finesCover=texture2D(loamFill,vAlbedoUV).r;
        #endif
        soilDamp=0.;
        soilFilm=0.;
        if (bankOrigin.w>0.) {
          vec2 uv=(vPositionW.xz-bankOrigin.xy)*bankOrigin.w;
          float edge=1.-smoothstep(.46,.495,max(abs(uv.x),abs(uv.y)));
          float bank=texture2D(soilBank,uv+.5).r*edge;
          float rise=vPositionW.y-bankOrigin.z;
          float bed=smoothstep(.94,.995,bank)*(1.-smoothstep(-.046,-.006,rise));
          float pores=bank+.18*(finesCover-.5);
          // The water mesh already tints the pool bed; keep its grains visible.
          finesCover*=1.-.52*bed;
          soilDamp=smoothstep(.06,.80,pores)*(1.-smoothstep(.018,.080,rise))*(1.-.64*bed);
          // A thin film catches light just above the waterline. Underwater,
          // the pool surface already supplies the reflection.
          soilFilm=smoothstep(.48,.90,pores)*smoothstep(-.007,.002,rise)
            *(1.-smoothstep(.008,.035,rise))*(.27+.65*finesCover);
        }`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO:`
        #ifdef ALBEDO
          vec3 crumbs=toLinearSpace(albedoTexture.rgb);
          vec3 grit=toLinearSpace(texture2D(albedoSampler,3.*vAlbedoUV+vec2(.34,.27)).rgb);
          float grain=clamp(dot(grit,vec3(.30,.56,.14))*13.,.1,1.35);
          float pocket=sin(dot(vPositionW,vec3(8.2,16.3,5.7))+1.7*sin(9.*vPositionW.z-17.*vPositionW.y));
          vec3 fines=vec3(.065,.042,.027)*(.65+.66*grain+.17*pocket);
          surfaceAlbedo*=mix(vec3(1.),fines/max(crumbs,vec3(.002)),.88*finesCover);
        #endif
        surfaceAlbedo*=mix(vec3(1.),vec3(.31,.34,.37),soilDamp);`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
        normalW=normalize(mix(normalW,geometricNormalW,.52*finesCover));`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:`
        metallicRoughness.g=mix(metallicRoughness.g,.84,soilDamp);
        metallicRoughness.g=mix(metallicRoughness.g,.48,soilFilm);`,
    };
  }
}
