import {Constants,MaterialPluginBase,RawTexture,Texture} from '@babylonjs/core';
import {sceneAssetURL} from './embedded-model.js';
import {poolGridExtent,poolGridSize} from './shallow-pool.js';
import {contactExtent,PebbleContacts} from './pebble-contacts.js';

const shoreUniforms=()=>({ubo:[{name:'bankOrigin',size:4,type:'vec4'}],fragment:'uniform vec4 bankOrigin;'});
const shoreField=`
  uniform sampler2D soilBank;
  vec2 bankMoisture(vec2 point) {
    vec2 uv=(point-bankOrigin.xy)*bankOrigin.w;
    float edge=1.-smoothstep(.46,.495,max(abs(uv.x),abs(uv.y)));
    return texture2D(soilBank,uv+.5).rg*edge;
  }`;

// The face tapers behind the lowest stones. Follow the soil column at the
// glass instead of projecting a top-down wet spot onto each recessed stone.
const sectionField=`
  float sectionBlend(vec3 point) {
    return smoothstep(1.10,1.25,length(point.xz))*smoothstep(.015,.075,bankOrigin.z-point.y);
  }
  float sectionMoisture(vec3 point) {
    float depth=bankOrigin.z-point.y;
    vec2 wall=point.xz*(1.28/max(.001,length(point.xz)));
    float supply=bankMoisture(mix(point.xz,wall,smoothstep(.006,.080,depth))).g;
    float grain=sin(dot(point,vec3(21.,12.,17.))+1.3*sin(30.*point.y-8.*point.z));
    float reach=supply*(.31+.023*grain);
    return smoothstep(.025,.60,supply)*(1.-smoothstep(.49*reach,reach+.018,depth))
      *(1.-smoothstep(.003,.040,-depth));
  }`;

// Fill between the baked clods in soil UVs. Moisture uses a separate, world-
// space field so it stays attached to the shoreline as the player edits it.
export class StaghornLoam extends MaterialPluginBase {
  constructor(material,heightAt,withSection=false) {
    super(material,'Staghorn garden · fine earth and damp banks',217);
    const scene=material.getScene(),asset=document.getElementById('loam-fill');
    const src=asset.dataset.file ? sceneAssetURL(asset.dataset.file).href : 'data:image/jpeg;base64,'+asset.textContent.trim();
    this.fill=new Texture(src,scene,false,false);
    this.fill.gammaSpace=false;
    this.moisture=new Uint8Array(poolGridSize*poolGridSize);
    this.seepage=withSection ? new Uint8Array(this.moisture.length) : null;
    this.pixels=withSection ? new Uint8Array(4*this.moisture.length) : this.moisture;
    const makeTexture=withSection ? RawTexture.CreateRGBATexture : RawTexture.CreateRTexture;
    this.bank=makeTexture(this.pixels,poolGridSize,poolGridSize,scene,false,false,Texture.BILINEAR_SAMPLINGMODE,Constants.TEXTURETYPE_UNSIGNED_BYTE);
    this.bank.wrapU=this.bank.wrapV=Texture.CLAMP_ADDRESSMODE;
    this.bank.gammaSpace=false;
    this.contacts=new PebbleContacts(scene,heightAt);
    this.pool=null;
    this._enable(true);
  }
  setPool(pool) {
    this.pool=pool;
    if (!pool) return;
    if (this.seepage) {
      for (let i=0;i<this.moisture.length;i++) {
        this.pixels[4*i]=this.moisture[i];
        this.pixels[4*i+1]=this.seepage[i];
      }
    }
    this.bank.update(this.pixels);
  }
  isReadyForSubMesh() { return this.fill.isReady() && this.bank.isReady() && this.contacts.texture.isReady(); }
  dispose() {
    this.contacts.dispose();
    this.fill.dispose();
    this.bank.dispose();
  }
  getSamplers(samplers) { samplers.push('loamFill','soilBank','pebbleContacts'); }
  getUniforms() { return shoreUniforms(); }
  bindBank(buffer) {
    const p=this.pool;
    // The end samples of the contour grid are at texel centres.
    const scale=(poolGridSize-1)/(poolGridSize*2*poolGridExtent);
    buffer.updateFloat4('bankOrigin',p?.x ?? 0,p?.z ?? 0,p?.level ?? 0,p ? scale : 0);
    buffer.setTexture('soilBank',this.bank);
  }
  bindForSubMesh(buffer) {
    this.bindBank(buffer);
    buffer.setTexture('loamFill',this.fill);
    buffer.setTexture('pebbleContacts',this.contacts.texture);
  }
  getCustomCode(stage) {
    if (stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:`
        ${shoreField}
        ${this.seepage ? sectionField : ''}
        uniform sampler2D loamFill,pebbleContacts;
        float finesCover,soilDamp,soilFilm;`,
      CUSTOM_FRAGMENT_MAIN_BEGIN:`
        finesCover=0.;
        #ifdef ALBEDO
          finesCover=texture2D(loamFill,vAlbedoUV).r;
        #endif
        soilDamp=0.;
        soilFilm=0.;
        if (bankOrigin.w>0.) {
          float bank=bankMoisture(vPositionW.xz).r;
          float rise=vPositionW.y-bankOrigin.z;
          float bed=smoothstep(.94,.995,bank)*(1.-smoothstep(-.046,-.006,rise));
          // The starter bed's field already accounts for the climb up the
          // bank. Fines hold moisture further from the water than clod crowns.
          float pores=${this.seepage
            ? 'mix(smoothstep(.20,1.,bank),smoothstep(0.,.68,bank),finesCover)'
            : 'bank+.18*(finesCover-.5)'};
          // The water mesh already tints the pool bed; keep its grains visible.
          finesCover*=1.-.52*bed;
          soilDamp=${this.seepage ? 'pores' : 'smoothstep(.06,.80,pores)*(1.-smoothstep(.018,.080,rise))'}*(1.-.64*bed);
          ${this.seepage ? `float section=sectionBlend(vPositionW);
          if (section>0.) soilDamp=mix(soilDamp,sectionMoisture(vPositionW),section);` : ''}
          // A thin film catches light just above the waterline. Underwater,
          // the pool surface already supplies the reflection.
          soilFilm=smoothstep(.48,.90,pores)*smoothstep(-.007,.002,rise)
            *(1.-smoothstep(.008,.035,rise))*(${this.seepage ? '.12+.86*finesCover' : '.27+.65*finesCover'});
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
        surfaceAlbedo*=mix(vec3(1.),${this.seepage ? 'vec3(.25,.24,.23)' : 'vec3(.31,.34,.37)'},soilDamp);`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
        normalW=normalize(mix(normalW,geometricNormalW,.52*finesCover));`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:`
        float stoneContact=texture2D(pebbleContacts,.5+vPositionW.xz/${2*contactExtent}).r
          *smoothstep(.15,.62,geometricNormalW.y);
        finalAmbient*=1.-.55*stoneContact;
        finalDiffuse*=1.-.33*stoneContact;
        #if defined(REFLECTION) && !defined(UNLIT)
          finalIrradiance*=1.-.55*stoneContact;
        #endif`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:`
        metallicRoughness.g=mix(metallicRoughness.g,${this.seepage ? '.78' : '.84'},soilDamp);
        metallicRoughness.g=mix(metallicRoughness.g,${this.seepage ? '.36' : '.48'},soilFilm);`,
    };
  }
}

// The stone material borrows the bank texture. World-space sampling also
// works while a poured pebble rolls through or out of the pool.
export class ShorePebbles extends MaterialPluginBase {
  constructor(material,loam,buried=false) {
    super(material,'Staghorn garden · wet pebbles',225);
    this.loam=loam;
    this.buried=buried;
    this._enable(true);
  }
  getSamplers(samplers) { samplers.push('soilBank'); }
  getUniforms() { return shoreUniforms(); }
  isReadyForSubMesh() { return this.loam.bank.isReady(); }
  bindForSubMesh(buffer) { this.loam.bindBank(buffer); }
  getCustomCode(stage) {
    if (stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:`${shoreField}
        ${this.buried ? sectionField : ''}
        float wetMineral,stoneFilm;`,
      CUSTOM_FRAGMENT_MAIN_BEGIN:`
        wetMineral=0.;
        stoneFilm=0.;
        if (bankOrigin.w>0.) {
          float shore=smoothstep(.025,.77,bankMoisture(vPositionW.xz).r);
          float rise=vPositionW.y-bankOrigin.z;
          wetMineral=shore*(1.-smoothstep(.010,.054,rise));
          stoneFilm=shore*(1.-smoothstep(.001,.027,rise))*smoothstep(-.018,-.003,rise);
          ${this.buried ? `float section=sectionBlend(vPositionW);
          if (section>0.) {
            float damp=sectionMoisture(vPositionW);
            wetMineral=mix(wetMineral,damp,section);
            stoneFilm=mix(stoneFilm,.36*damp*damp,section);
          }` : ''}
        }`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO:`
        surfaceAlbedo*=mix(vec3(1.),vec3(.39,.43,.46),wetMineral);`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:`
        metallicRoughness.g=mix(metallicRoughness.g,.61,wetMineral);
        metallicRoughness.g=mix(metallicRoughness.g,.35,stoneFilm);`,
    };
  }
}
