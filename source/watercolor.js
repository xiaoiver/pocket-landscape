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
    super(material, pluginName, 232, {WATERCOLOR: false, WATERCOLOR_MOSS: false});
    this.moss = subject === 'moss';
    this._enable(true);
  }
  prepareDefines(defines, scene) {
    defines.WATERCOLOR = paintedScenes.has(scene);
    defines.WATERCOLOR_MOSS = defines.WATERCOLOR && this.moss;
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
            // The pigment follows an animal when the editor moves or turns it.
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
