import {MaterialPluginBase,PBRMaterial} from '@babylonjs/core';

const active=new WeakMap();
const name='Handmade surface';

export function setHandmadeSurface(scene,style) {
  const next=style==='clay' || style==='engraving' ? style : undefined;
  if (active.get(scene)===next) return;
  active.set(scene,next);
  for (const material of scene.materials) material.pluginManager?.getPlugin(name)?.markAllDefinesAsDirty();
}

class HandmadeSurface extends MaterialPluginBase {
  constructor(material) {
    super(material,name,235,{CLAY_IMPRESSIONS:false,ENGRAVED_LINES:false});
    this._enable(true);
  }
  prepareDefines(defines,scene) {
    defines.CLAY_IMPRESSIONS=active.get(scene)==='clay';
    defines.ENGRAVED_LINES=active.get(scene)==='engraving';
  }
  getCustomCode(stage) {
    // Use the undeformed modelling coordinates so marks stay attached to a
    // figurine in the editor and to leaves during the sway morph.
    const varying=`
      #if defined(CLAY_IMPRESSIONS) || defined(ENGRAVED_LINES)
        varying vec3 stockPosition;
      #endif`;
    if (stage==='vertex') return {
      CUSTOM_VERTEX_DEFINITIONS:varying,
      CUSTOM_VERTEX_MAIN_END:`
        #if defined(CLAY_IMPRESSIONS) || defined(ENGRAVED_LINES)
          stockPosition=position;
        #endif`,
    };
    if (stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:varying,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
        #if defined(CLAY_IMPRESSIONS) || defined(ENGRAVED_LINES)
          vec2 uv=stockPosition.xy+stockPosition.z*vec2(.48,-.67);
          #ifdef CLAY_IMPRESSIONS
            vec2 pad=fract(uv*3.8+vec2(.18,.41))-.5;
            float radius=length(pad*vec2(1.0,1.42));
            float phase=radius*11.+pad.y*.72;
            float visible=1.-smoothstep(.16,.48,fwidth(phase));
            float grooves=sin(6.283185*phase)*visible*(1.-smoothstep(.18,.43,radius));
            float tone=dot(surfaceAlbedo,vec3(.213,.715,.072));
            vec3 pigment=mix(vec3(tone),surfaceAlbedo,.81);
            // Opaque modelling clay scatters light under the paint, softening
            // high-frequency scanned colour while keeping its pigment families.
            surfaceAlbedo=(pigment*.80+.16*sqrt(max(pigment,vec3(0.))))*(1.+.095*grooves);
            vec3 dpdx=dFdx(vPositionW),dpdy=dFdy(vPositionW);
            vec3 rx=cross(dpdy,normalW),ry=cross(normalW,dpdx);
            float det=dot(dpdx,rx);
            vec3 relief=(dFdx(grooves)*rx+dFdy(grooves)*ry)/max(abs(det),1.e-8);
            normalW=normalize(normalW-.00055*sign(det)*relief);
          #else
            float phase=dot(uv,vec2(22.,48.))+.45*sin(uv.x*19.+uv.y*6.);
            float visible=1.-smoothstep(.16,.5,fwidth(phase));
            float line=1.-smoothstep(.055,.16,abs(fract(phase)-.5));
            surfaceAlbedo*=1.-.42*visible*line;
          #endif
        #endif`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:`
        #ifdef CLAY_IMPRESSIONS
          metallicRoughness=vec2(0.,.94);
        #endif`,
    };
  }
}

export function prepareHandmadeSurface(material) {
  if (material instanceof PBRMaterial && !material.pluginManager?.getPlugin(name)) new HandmadeSurface(material);
}
