import {Effect, PostProcess, Texture} from '@babylonjs/core';
import {setHandmadeSurface} from './handmade-surface.js';
import {clayFinish,cyanotypeFinish,engravingFinish,papercutFinish,watercolorFinish} from './scene-finishes.js';
import {setPapercut} from './papercut.js';
import {setWatercolor} from './watercolor.js';
import {wording} from './interface-language.js';

// Work on the composited camera image so the glass, foliage cutouts and
// newly placed meshes all share the same ink and colour treatment.
Effect.ShadersStore['terrariumCelPixelShader'] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 pixel;

float luma(vec3 c) { return dot(c,vec3(.2126,.7152,.0722)); }
vec3 sampleAt(vec2 offset) {
  return texture2D(textureSampler,clamp(vUV+offset*pixel,0.0,1.0)).rgb;
}
void main() {
  vec3 center=sampleAt(vec2(0.0));
  vec3 total=center*2.0;
  float weights=2.0;
  vec2 gradient=vec2(0.0);
  float surround=0.0;
  for (int y=-1;y<=1;y++) {
    for (int x=-1;x<=1;x++) {
      if (x==0 && y==0) continue;
      vec2 offset=vec2(float(x),float(y));
      vec3 c=sampleAt(offset);
      vec3 diff=c-center;
      float w=1.0/(1.0+45.0*dot(diff,diff));
      total+=w*c;
      weights+=w;
      float neighbor=luma(c);
      surround+=neighbor;
      gradient+=offset*neighbor*(x==0 || y==0 ? 2.0 : 1.0);
    }
  }
  vec3 base=total/weights;
  float light=luma(base);
  // Soft shoulders on the cel bands keep a rotating camera from flickering.
  float levels=light*7.0;
  float band=(floor(levels)+smoothstep(.34,.66,fract(levels)))/7.0;
  float value=mix(light,band,.78);
  vec3 chroma=(base-light)*1.22;
  vec3 paint=vec3(mix(value,sqrt(value),.17))+chroma;
  paint=mix(vec3(.105,.117,.162),paint,.90)+vec3(.053,.042,.025)*light;
  // Favour the darker side of a boundary so leaf veins keep their light.
  float inner=smoothstep(-.035,.045,surround/8.0-luma(center));
  float edge=smoothstep(.20,.62,length(gradient))*mix(.30,1.0,inner);
  vec3 ink=mix(vec3(.080,.088,.123),base*.48,.52);
  gl_FragColor=vec4(clamp(mix(paint,ink,.76*edge),0.0,1.0),1.0);
}`;

const finishes={watercolor:watercolorFinish,papercut:papercutFinish,clay:clayFinish,
  engraving:engravingFinish,cyanotype:cyanotypeFinish};
const shaders={cel:'terrariumCel'};
for (const [style,source] of Object.entries(finishes)) {
  shaders[style]='terrarium_'+style;
  Effect.ShadersStore[shaders[style]+'PixelShader']=source;
}

const labels = {
  natural: wording('自然','Natural'),
  cel: wording('动漫','Cel'),
  watercolor: wording('植物水彩','Botanical watercolor'),
  papercut: wording('纸雕剧场','Paper theatre'),
  clay: wording('定格黏土','Stop-motion clay'),
  engraving: wording('铜版植物图谱','Botanical engraving'),
  cyanotype: wording('蓝晒标本','Cyanotype'),
};

export function installRenderStyle(scene,camera,animalLighting,glass,setLensEnabled,life) {
  const picker=document.getElementById('style-select');
  const control=document.getElementById('cel-style');
  for (const [value,label] of Object.entries(labels)) picker.add(new Option(label,value));
  const engine=scene.getEngine();
  const key='pocket-landscape.render-style';
  let style, finish;
  let editing=false;
  function select(value) {
    style=value;
    animalLighting.cel=style==='cel';
    finish?.dispose(camera);
    finish=null;
    setLensEnabled?.(style==='natural' && !editing);
    setHandmadeSurface(scene,style);
    life?.setStopMotion?.(style==='clay');
    setPapercut(scene,style==='papercut');
    setWatercolor(scene,style==='watercolor');
    glass.setWatercolorRim(style==='watercolor');
    if (shaders[style]) {
      finish=new PostProcess(labels[style],shaders[style],['pixel'],null,1,camera,Texture.BILINEAR_SAMPLINGMODE,engine);
      finish.onApply=effect => {
        const canvas=engine.getRenderingCanvas();
        effect.setFloat2('pixel',1.2/canvas.clientWidth,1.2/canvas.clientHeight);
      };
    }
    picker.value=style;
    control.dataset.style=style;
    picker.title=wording(`渲染风格 · ${labels[style]}`,`Rendering style · ${labels[style]}`);
  }
  let preferred;
  try {preferred=localStorage.getItem(key);} catch { /* Offline storage may be unavailable. */ }
  select(Object.hasOwn(labels,preferred) ? preferred : 'natural');
  picker.addEventListener('change',() => {
    select(picker.value);
    try {localStorage.setItem(key,style);} catch { /* Keep the current session choice. */ }
  });
  return value => {
    editing=value;
    setLensEnabled?.(style==='natural' && !editing);
  };
}
