import {MaterialPluginBase, PBRMaterial} from '@babylonjs/core';

const paintedScenes = new WeakSet();
const pluginName = 'Watercolor pigment';

export function setWatercolor(scene, enabled) {
  if (paintedScenes.has(scene) === enabled) return;
  if (enabled) paintedScenes.add(scene);
  else paintedScenes.delete(scene);
  for (const material of scene.materials) {
    material.pluginManager?.getPlugin(pluginName)?.markAllDefinesAsDirty();
  }
}

class WatercolorPigment extends MaterialPluginBase {
  constructor(material, subject) {
    super(material, pluginName, 232, {WATERCOLOR: false, WATERCOLOR_MOSS: false, WATERCOLOR_LEAF: false, WATERCOLOR_BLADE: false});
    this.subject = subject;
    this._enable(true);
  }
  prepareDefines(defines, scene) {
    defines.WATERCOLOR = paintedScenes.has(scene);
    defines.WATERCOLOR_MOSS = defines.WATERCOLOR && this.subject === 'moss';
    defines.WATERCOLOR_BLADE = defines.WATERCOLOR && this.subject === 'blade';
    defines.WATERCOLOR_LEAF = defines.WATERCOLOR_BLADE || (defines.WATERCOLOR && this.subject === 'specimen');
  }
  getCustomCode(stage) {
    if (stage === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: `
        #if defined(WATERCOLOR) && !defined(WATERCOLOR_MOSS)
          varying vec3 pigmentPosition;
        #endif`,
      CUSTOM_VERTEX_MAIN_END: `
        #if defined(WATERCOLOR) && !defined(WATERCOLOR_MOSS)
          pigmentPosition = position;
        #endif`,
    };
    if (stage !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        #ifdef WATERCOLOR
          #ifndef WATERCOLOR_MOSS
            varying vec3 pigmentPosition;
          #endif
          float pigmentHash(vec2 cell) {
            vec3 p = fract(cell.xyx * vec3(.1031,.1030,.0973));
            p += dot(p,p.yzx+33.33);
            return fract((p.x+p.y)*p.z);
          }
          float paperNoise(vec2 p) {
            vec2 cell = floor(p), f = fract(p);
            f = f*f*(3.-2.*f);
            float a = mix(pigmentHash(cell),pigmentHash(cell+vec2(1.,0.)),f.x);
            float b = mix(pigmentHash(cell+vec2(0.,1.)),pigmentHash(cell+1.),f.x);
            float grain = mix(a,b,f.y);
            #if __VERSION__ >= 300
              // Average subpixel fibres as the camera pulls away.
              grain = mix(grain,.5,smoothstep(.32,1.,max(fwidth(p.x),fwidth(p.y))));
            #endif
            return grain;
          }
        #endif`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        #ifdef WATERCOLOR
          vec3 sourceLight = max(finalColor.rgb,vec3(0.));
          float value = dot(sourceLight,vec3(.213,.715,.072));
          #ifdef WATERCOLOR_MOSS
            // One wash crosses neighbouring thin instances and the bed beneath them.
            vec2 uv = vPositionW.xz + vPositionW.y*vec2(.27,-.38);
          #else
            // Use the undeformed surface so the glaze follows a swaying leaf or a moved figurine.
            vec2 uv = pigmentPosition.xy + pigmentPosition.z*vec2(.41,-.56);
          #endif
          float wash = paperNoise(uv*12. + vec2(4.,9.));
          vec2 brush = vec2(uv.x+.38*uv.y,uv.y-.38*uv.x);
          float bristle = paperNoise(brush*vec2(83.,195.) + 1.3*wash);
          #ifdef WATERCOLOR_MOSS
            float crown = smoothstep(.24,.80,wash);
            vec3 green = mix(vec3(.26,.80,.48),vec3(1.05,1.35,.41),crown);
            float dry = smoothstep(.55,.83,bristle) * crown;
            vec3 washColor = (value*.94 + .12*vLightingIntensity.z)*green;
            finalColor.rgb = mix(sourceLight,washColor,.79)
              + (.10*crown+.46*dry)*(value+.25*vLightingIntensity.z)*vec3(1.,.94,.67);
          #elif defined(WATERCOLOR_LEAF)
            vec3 pigment=surfaceAlbedo;
            #ifdef ALBEDO
              pigment=albedoTexture.rgb;
              // The softer mip gives the wet wash a wider footprint while the
              // original sampling still defines the photographed vein and cutout.
              vec3 wetPigment=texture2D(albedoSampler,vAlbedoUV,2.).rgb;
              #ifndef GAMMAALBEDO
                pigment=toGammaSpace(pigment);
                wetPigment=toGammaSpace(wetPigment);
              #endif
            #else
              vec3 wetPigment=pigment;
            #endif
            // Separate rose and ivory veins using the leaf's own photograph or
            // painted atlas. The fern atlas keeps its cutouts and fine pinnae.
            float rose=smoothstep(.025,.25,(pigment.r-pigment.g)/max(.20,pigment.r+pigment.g));
            float wetRose=smoothstep(.015,.22,(wetPigment.r-wetPigment.g)/max(.20,wetPigment.r+wetPigment.g));
            float ivory=smoothstep(.44,.77,min(pigment.r,pigment.g))*(1.-rose);
            vec3 sap=mix(vec3(.38,.88,.71),vec3(1.00,1.19,.52),smoothstep(.22,.80,wash));
            vec3 glaze=mix(sap,vec3(1.38,.79,.80),.46*wetRose);
            glaze=mix(glaze,vec3(1.71,.48,.66),rose);
            glaze=mix(glaze,vec3(1.21,1.15,.82),ivory);
            float load=(.85+.30*wash+.12*(bristle-.5))*(1.-.35*max(0.,rose-wetRose));
            #if defined(WATERCOLOR_BLADE) && defined(ALBEDO)
              // Only the authored blades have U=0 and U=1 at the leaf margins.
              float inset=min(vAlbedoUV.x,1.-vAlbedoUV.x);
              float width=.025+.018*wash;
              float aa=min(.12,max(.002,fwidth(inset)));
              float margin=1.-smoothstep(width-aa,width+aa,inset);
              load*=1.-.38*margin;
            #endif
            float lightWash=mix(value,sqrt(value*(.10+.50*vLightingIntensity.z)),.23);
            finalColor.rgb=mix(sourceLight,lightWash*load*glaze,.79);
          #else
            float paint = dot(surfaceAlbedo,vec3(.213,.715,.072));
            float paper = smoothstep(.025,.23,paint);
            float cheek = smoothstep(.17,.55,paint);
            vec3 tint = mix(vec3(1.19,.90,.77),vec3(1.04,1.00,.92),cheek);
            vec3 washColor = sourceLight * tint * (.84+.32*wash);
            // Lift dilute pigment toward warm paper; the eyes and nose keep their ink.
            washColor += vec3(1.,.88,.72) * (value + .44*vLightingIntensity.z)
              * (.11 + .21*bristle + .22*cheek);
            finalColor.rgb = mix(sourceLight*.88,washColor,paper);
          #endif
        #endif`,
    };
  }
}

export function prepareWatercolor(material, subject) {
  if (material instanceof PBRMaterial && !material.pluginManager?.getPlugin(pluginName)) {
    new WatercolorPigment(material, subject);
  }
}
