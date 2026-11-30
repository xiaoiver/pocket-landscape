import {sceneAssetURL} from './embedded-model.js';
import {engravedGround} from './engraved-ground.js';
import {MaterialPluginBase,PBRMaterial,Texture} from '@babylonjs/core';

const active=new WeakMap();
const clayShapes=new WeakMap();
const name='Handmade surface';
export const isEngraving=scene=>active.get(scene)==='engraving';

export function registerClayShape(mesh,setShape) {
  function attach(target) {
    clayShapes.set(target,setShape);
    // A preview's working copy inherits the current geometry at clone time.
    // Remember both poses when the editor then makes that geometry unique.
    target.onClonedObservable.add(attach);
  }
  attach(mesh);
  if (active.get(mesh.getScene())==='clay') setShape(mesh,true);
}

export function setHandmadeSurface(scene,style) {
  const next=['clay','engraving','cyanotype'].includes(style) ? style : undefined;
  const previous=active.get(scene);
  if (previous===next) return;
  active.set(scene,next);
  if (previous==='clay' || next==='clay') {
    for (const mesh of scene.meshes) clayShapes.get(mesh)?.(mesh,next==='clay');
  }
  for (const material of scene.materials) material.pluginManager?.getPlugin(name)?.markAllDefinesAsDirty();
}

class HandmadeSurface extends MaterialPluginBase {
  constructor(material,cut) {
    super(material,name,235,{CLAY_IMPRESSIONS:false,CLAY_LEAF:false,CLAY_BLADE:false,CLAY_MOSS:false,CLAY_TURNED:false,ENGRAVED_LINES:false,SURFACE_CUT:false,BOOK_CUT:false,VEIN_CUT:false,SCAN_CUT:false,VEIN_GUIDE:false,STONE_CUT:false,GROUND_CUT:false,MOSS_CUT:false,PEBBLE_CUT:false,CONTACT_LEAF:false});
    this.cut=cut;
    this._enable(true);
  }
  prepareDefines(defines,scene) {
    const style=active.get(scene);
    const ground=this.cut==='soil' || this.cut==='moss';
    const plainStock=!this.cut || this.cut==='fern' || this.cut==='canopy';
    defines.CLAY_IMPRESSIONS=style==='clay' && (plainStock || ['blade','scan','stone','moss','enamel'].includes(this.cut));
    defines.CLAY_BLADE=style==='clay' && (this.cut==='blade' || this.cut==='canopy');
    defines.CLAY_LEAF=defines.CLAY_BLADE || (style==='clay' && this.cut==='scan');
    defines.CLAY_MOSS=style==='clay' && this.cut==='moss';
    defines.CLAY_TURNED=style==='clay' && this.cut==='enamel';
    defines.SURFACE_CUT=style==='engraving' && !plainStock;
    defines.CONTACT_LEAF=style==='cyanotype' && ['fern','canopy','blade','scan'].includes(this.cut);
    defines.GROUND_CUT=defines.SURFACE_CUT && ground;
    defines.MOSS_CUT=defines.GROUND_CUT && this.cut==='moss';
    defines.BOOK_CUT=defines.SURFACE_CUT && this.cut==='book';
    defines.VEIN_CUT=defines.SURFACE_CUT && this.cut==='blade';
    defines.SCAN_CUT=defines.SURFACE_CUT && this.cut==='scan';
    defines.STONE_CUT=defines.SURFACE_CUT && this.cut==='stone';
    defines.PEBBLE_CUT=defines.SURFACE_CUT && this.cut==='pebble';
    const needsGuide=this.cut==='scan' && (defines.SCAN_CUT || defines.CONTACT_LEAF);
    if (this.guideFailed && !needsGuide) {
      this.guide.dispose();
      this.guide=null;
      this.guideFailed=false;
    }
    if (needsGuide && !this.guide) {
      const data=document.getElementById('pink-angel-veins');
      const url=data.dataset.file ? sceneAssetURL(data.dataset.file).href : 'data:image/png;base64,'+data.textContent.trim();
      // Match the glTF albedo's UV origin. Render with local hatching while the guide loads.
      this.guide=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE,
        ()=>{this.guideReady=true;this.markAllDefinesAsDirty();},()=>{this.guideFailed=true;});
      this.guide.gammaSpace=false;
    }
    defines.VEIN_GUIDE=needsGuide && this.guideReady===true;
    defines.ENGRAVED_LINES=plainStock && style==='engraving';
  }
  getSamplers(samplers) {
    if (this.cut==='scan') samplers.push('engravingVeins');
  }
  bindForSubMesh(_buffer,_scene,_engine,subMesh) {
    if (subMesh.materialDefines?.VEIN_GUIDE) subMesh.effect.setTexture('engravingVeins',this.guide);
  }
  dispose() {
    this.guide?.dispose();
  }
  getAttributes(attributes) {
    if (this.cut==='stone') attributes.push('stoneGrain');
    if (this.cut==='book') attributes.push('bookGrain');
  }
  getCustomCode(stage) {
    // Use the undeformed modelling coordinates so marks stay attached to a
    // figurine in the editor and to leaves during the sway morph.
    const varying=`
      #if defined(CLAY_IMPRESSIONS) || defined(ENGRAVED_LINES) || defined(GROUND_CUT)
        varying vec3 stockPosition;
      #endif`;
    const coords=`
      #ifdef PEBBLE_CUT
        varying vec4 pebbleForm;
      #elif defined(SURFACE_CUT) && !defined(GROUND_CUT)
        varying vec2 cutPhase;
      #endif`;
    // Phases are in cycles, computed on the original mesh before morphing or
    // editor transforms. The shade uses its lathe profile and needs no UV seam.
    if (stage==='vertex') return {
      CUSTOM_VERTEX_DEFINITIONS:varying+coords+`
        #ifdef BOOK_CUT
          attribute vec2 bookGrain;
        #elif defined(STONE_CUT)
          attribute vec2 stoneGrain;
        #endif`,
      CUSTOM_VERTEX_MAIN_END:`
        #if (defined(GROUND_CUT) || defined(CLAY_MOSS)) && defined(THIN_INSTANCES)
          // Instanced shoots and bark fragments use the surrounding bank's grain.
          stockPosition=vPositionW;
        #elif defined(CLAY_IMPRESSIONS) || defined(ENGRAVED_LINES) || defined(GROUND_CUT)
          stockPosition=position;
        #endif
        #ifdef PEBBLE_CUT
          // The merged path keeps its mineral UVs when the editor moves the
          // individual stones. Loose stones already have local geometry.
          #if defined(VERTEXCOLOR) && defined(UV1)
            float bed=dot(uv,vec2(13.,7.));
          #else
            float bed=dot(position,vec3(18.,9.,11.));
          #endif
          pebbleForm=vec4(normal,bed);
        #elif defined(SURFACE_CUT) && !defined(GROUND_CUT)
          #ifdef BOOK_CUT
            cutPhase=vec2(34.*bookGrain.x+.24*sin(9.*bookGrain.y),21.*bookGrain.y-5.*bookGrain.x);
          #elif defined(STONE_CUT)
            cutPhase=stoneGrain;
          #elif defined(SCAN_CUT)
            cutPhase=vec2(dot(position,vec3(13.,35.,-9.)),dot(position,vec3(-26.,14.,19.)));
          #elif defined(VEIN_CUT)
            float side=abs(uv.x-.5);
            cutPhase=vec2(19.*uv.y-9.*side+3.*side*side,
                          21.*side+4.*uv.y+1.1*sin(3.*uv.y));
          #else
            cutPhase=vec2(30.*(length(position.xz)-.64*position.y),26.*position.x+8.*position.z);
          #endif
        #endif`,
    };
    if (stage!=='fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS:varying+coords+engravedGround+`
        #ifdef VEIN_GUIDE
          uniform sampler2D engravingVeins;
        #endif
        #if defined(SURFACE_CUT) && !defined(GROUND_CUT)
          float engravedStroke(float phase,float width) {
            float footprint=max(fwidth(phase),.001);
            float distanceToCut=abs(fract(phase)-.5);
            // Cap the stroke in screen pixels at macro distances; phase stays on the mesh.
            float halfWidth=min(width,1.05*footprint);
            float coverage=1.-smoothstep(halfWidth-.5*footprint,halfWidth+.5*footprint,distanceToCut);
            return mix(coverage,2.*width,smoothstep(.32,.75,footprint));
          }
        #endif`,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:`
        #if defined(CONTACT_LEAF) && defined(ALBEDO)
          // Store the leaf's contact print after the fern atlas has discarded
          // its clear texels. RGB still carries the lit scene for refraction.
          vec3 pigment=albedoTexture.rgb;
          #ifndef GAMMAALBEDO
            pigment=toGammaSpace(pigment);
          #endif
          float vein=smoothstep(.32,.78,pigment.r);
          #ifdef VEIN_GUIDE
            float gap=texture2D(engravingVeins,vAlbedoUV).r*16.;
            float onVein=1.-smoothstep(.12,1.45,gap);
            vein=mix(.24*vein,.16+.84*vein,onVein);
          #endif
          float lit=dot(max(finalColor.rgb,vec3(0.)),vec3(.213,.715,.072));
          float tissue=.46+.36*vein+.18*smoothstep(.05,.68,pigment.g);
          #ifdef VEIN_GUIDE
            // The scan already carries the density of each branching vein.
            // Leave dye between them even on the broad, directly lit leaves.
            tissue=.18+.55*vein+.12*smoothstep(.05,.68,pigment.g);
          #endif
          tissue+=.12*smoothstep(.04,.62,lit);
          finalColor.a=.48-.40*clamp(tissue,0.,1.);
        #elif defined(SURFACE_CUT)
          float value=dot(max(finalColor.rgb,vec3(0.)),vec3(.213,.715,.072));
          float shade=clamp(1.-pow(value,.67),0.,1.);
          #ifdef GROUND_CUT
            float ink=groundInk(stockPosition,shade);
            #if defined(ALBEDO) && !defined(MOSS_CUT)
              // Leave bark and mineral flecks pale. Collect ink in the pores
              // already present in the humus atlas, using the PBR texture read.
              float humus=albedoTexture.g;
              #ifndef GAMMAALBEDO
                humus=toGammaSpace(humus);
              #endif
              float pore=1.-smoothstep(.105,.255,humus);
              ink=ink*(.65+.62*pore)+.36*pore*(.45+.55*shade);
            #endif
          #elif defined(PEBBLE_CUT)
            // A plane cutting a rounded normal field draws an arc on each pebble.
            // Normal and pigment stay with the stone when the path is reshaped.
            vec3 n=normalize(pebbleForm.xyz);
            vec3 mineral=vAlbedoColor.rgb;
            #ifdef VERTEXCOLOR
              mineral*=vColor.rgb;
            #endif
            float warmth=(mineral.r-mineral.b)/max(.001,dot(mineral,vec3(1.)));
            float angle=14.*warmth-.60;
            vec2 along=vec2(cos(angle),sin(angle));
            vec2 across=vec2(-along.y,along.x);
            float u=dot(n.xz,along),v=dot(n.xz,across);
            float dark=1.-smoothstep(.08,.62,dot(mineral,vec3(.213,.715,.072)));
            float depth=clamp(.66*shade+.22*dark+.28*(1.-smoothstep(-.40,.86,normalW.y)),0.,1.);
            float sweep=1.64*pebbleForm.w+5.7*u+1.7*n.y+.84*v*v+.31*n.y*v;
            float grain=.5+.5*sin(8.5*v-3.1*u+1.9*pebbleForm.w);
            #ifdef ALBEDO
              float pigment=albedoTexture.g;
              #ifndef GAMMAALBEDO
                pigment=toGammaSpace(pigment);
              #endif
              grain=1.-smoothstep(.63,.91,pigment);
            #endif
            // Break long arcs around the crown and taper the ends of each cut.
            float travel=8.7*v-2.9*n.y+1.4*u+.46*pebbleForm.w;
            float nick=.5+.31*sin(travel)+.19*sin(2.3*travel+.39*sweep);
            float broken=smoothstep(.28,.70,nick+.23*(grain-.5));
            float taper=smoothstep(-.39,.62,.73*v-.28*n.y+.60*depth+.53*(grain-.5));
            float arc=engravedStroke(sweep,.046+.075*depth)*taper*broken*(.58+.37*depth);
            float crosscut=engravedStroke(5.1*v-1.8*n.y+.52*u*v,.045+.055*depth);
            float flank=(1.-smoothstep(-.36,.57,normalW.y))*smoothstep(.45,.89,depth);
            float ink=(.08+.25*dark)*(.40+.55*grain)+max(arc,crosscut*flank*(1.-broken)*.67);
          #else
            float mainCut=engravedStroke(cutPhase.x,.045+.155*shade)*smoothstep(.05,.54,shade);
            #if defined(VEIN_GUIDE) && defined(ALBEDO)
              // Draw arcs along the photographed veins. Keep the midrib clear
              // and switch to the stock's own grain on stems and plain undersides.
              float distanceToVein=texture2D(engravingVeins,vAlbedoUV).r*16.;
              float reserve=smoothstep(.45,1.70,distanceToVein);
              float arcs=engravedStroke(distanceToVein*.27+.10*sin(cutPhase.y*.63),.095+.095*shade);
              mainCut=mix(arcs*reserve*smoothstep(.03,.48,shade),mainCut,smoothstep(6.,13.,distanceToVein));
            #endif
            float crossing=engravedStroke(cutPhase.y,.05+.09*shade)*smoothstep(.53,.91,shade);
            #ifdef STONE_CUT
              // Broken bedding on the lit face, continuous cuts in the crevices.
              float grit=.50+.27*sin(1.28*cutPhase.y+.53*cutPhase.x)
                            +.23*sin(2.31*cutPhase.y-.74*cutPhase.x);
              mainCut*=mix(.12,1.,smoothstep(.52,1.15,grit+.62*shade));
            #endif
            #if defined(VEIN_GUIDE) && defined(ALBEDO)
              crossing*=reserve*.72;
            #endif
            float ink=max(mainCut,crossing);
          #endif
          // Opaque stock writes an ink plate into the camera target's unused
          // alpha. RGB stays lit for glass refraction and boundary detection.
          finalColor.a=.5*(1.-.90*clamp(ink,0.,1.));
        #endif`,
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
            float height=.00055*grooves;
            #if defined(CLAY_LEAF) && defined(ALBEDO)
              // Pinch a channel into the rolled leaf wherever its own pigment
              // describes a vein. This also works on packed photographic UVs.
              vec3 atlas=albedoTexture.rgb;
              #ifndef GAMMAALBEDO
                atlas=toGammaSpace(atlas);
              #endif
              float pink=smoothstep(.025,.23,atlas.r-atlas.g);
              float rib=max(.84*pink,smoothstep(.41,.77,min(atlas.r,atlas.g)));
              vec3 body=mix(vec3(.082,.192,.095),vec3(.155,.259,.096),smoothstep(.13,.64,atlas.g));
              vec3 inlay=mix(vec3(.47,.50,.30),vec3(.48,.215,.21),pink);
              surfaceAlbedo=mix(surfaceAlbedo,mix(body,inlay,rib),.75);
              height-=.0034*rib;
              #ifdef NORMAL
                vec3 slab=normalize(vNormalW);
                normalW=normalize(mix(normalW,faceforward(slab,-normalW,slab),.45));
              #endif
              #ifdef CLAY_BLADE
                // The hand-built blades run from margin to margin across U.
                float across=abs(2.*vAlbedoUV.x-1.);
                height+=.008*(1.-across*across)-.0017*(1.-smoothstep(.015,.085,across));
              #endif
            #elif defined(CLAY_MOSS)
              vec2 bed=stockPosition.xz;
              float fold=.5+.28*sin(dot(bed,vec2(13.,7.)))+.22*cos(16.*bed.y-6.*bed.x);
              vec3 paste=mix(vec3(.037,.107,.050),vec3(.204,.280,.066),fold);
              float ochre=smoothstep(.035,.16,surfaceAlbedo.r-surfaceAlbedo.g);
              paste*=.68+.42*smoothstep(.035,.31,surfaceAlbedo.g);
              surfaceAlbedo=mix(paste,surfaceAlbedo,.31+.49*ochre);
              // Smooth the tiny photographic normals across each pressed cushion.
              #ifndef THIN_INSTANCES
                normalW=normalize(mix(normalW,vec3(0.,1.,0.),.35));
              #endif
              height=.0009*grooves;
            #elif defined(CLAY_TURNED)
              // Follow the throwing rings around both the shade and the foot.
              float radial=length(stockPosition.xz);
              float turn=25.*(radial-.52*stockPosition.y)+.17*sin(11.*stockPosition.x+6.*stockPosition.z);
              float tool=sin(6.283185*turn)*(1.-smoothstep(.18,.48,fwidth(turn)));
              float pressure=.58+.23*sin(13.*stockPosition.x+3.*stockPosition.y)+.19*cos(12.*stockPosition.z);
              height=.00095*pressure*tool;
              surfaceAlbedo=pigment*(.94+.022*pressure*tool);
            #endif
            vec3 dpdx=dFdx(vPositionW),dpdy=dFdy(vPositionW);
            vec3 rx=cross(dpdy,normalW),ry=cross(normalW,dpdx);
            float det=dot(dpdx,rx);
            vec3 relief=(dFdx(height)*rx+dFdy(height)*ry)/max(abs(det),1.e-8);
            normalW=normalize(normalW-sign(det)*relief);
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

export function prepareHandmadeSurface(material,cut) {
  if (material instanceof PBRMaterial && !material.pluginManager?.getPlugin(name)) new HandmadeSurface(material,cut);
}

// Bake the strata before editor templates rebase their vertices. Thin stones
// still get a few courses; the larger outcrops follow the same apparent scale.
export function prepareRockEngraving(mesh) {
  if (!mesh.isVerticesDataPresent('stoneGrain')) {
    const p=mesh.getVerticesData('position');
    const {center,extendSize}=mesh.getBoundingInfo().boundingBox;
    const rate=19/Math.max(.30,extendSize.length()*2);
    const angle=4.3*center.x+2.8*center.z;
    const c=Math.cos(angle),s=Math.sin(angle);
    const grain=new Float32Array(p.length/3*2);
    for (let i=0,j=0;i<p.length;i+=3,j+=2) {
      const x=p[i]-center.x,y=p[i+1]-center.y,z=p[i+2]-center.z;
      const along=rate*(c*x+s*z),across=rate*(-s*x+c*z),rise=rate*y;
      grain[j]=rise+.36*along-.19*across+.55*Math.sin(.56*along+.28*across);
      grain[j+1]=across+.41*rise+.22*Math.sin(.87*along-.33*rise);
    }
    mesh.setVerticesData('stoneGrain',grain,false,2);
  }
  prepareHandmadeSurface(mesh.material,'stone');
}
