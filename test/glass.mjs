import assert from 'node:assert/strict';
import {
  ArcRotateCamera, BaseTexture, Constants, MeshBuilder, NullEngine, Ray, Scene, SpotLight, Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { installGlass } from '../source/glass.js';

// The CPU light map is testable here. Final compositing is checked in the browser.
function fixture({ supportsHDR, forceLightweight = false, sunlight, desk, animateDrops=false, reducedMotion }) {
  const engine = new NullEngine({ renderWidth:1000, renderHeight:700 });
  Object.defineProperty(engine, 'webGLVersion', { value:2 });
  Object.assign(engine.getCaps(), {
    textureHalfFloatRender:supportsHDR, textureHalfFloatLinearFiltering:supportsHDR,
  });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.environmentIntensity = .42;
  // The pure setup test does not decode Babylon's bundled RGBD environment BRDF.
  scene.environmentBRDFTexture = new BaseTexture(scene);
  const camera = new ArcRotateCamera('camera',1.66,1.3,10,Vector3.Zero(),scene);
  const a = MeshBuilder.CreateBox('A',{},scene);
  const b = MeshBuilder.CreateBox('B',{},scene);
  b.setEnabled(false);
  const glass = installGlass(scene,camera,new BaseTexture(scene),[a,b],{
    forceLightweight, sunlight, desk, layers:{caustic:false}, animateDrops, reducedMotion,
  });
  glass.update();
  glass.resize?.();
  return {engine,scene,a,b,glass};
}

function checkVesselSwitch(scene,glass) {
  const rim = scene.getMeshByName('Rounded glass lip');
  const wall = scene.getMeshByName('Clear handblown wall');
  const rear = scene.getMeshByName('Reflection-only inner wall');
  function checkWaterline(height) {
    const direction=new Vector3(.6,0,.8);
    const hit=rear.intersects(new Ray(new Vector3(0,height,0),direction),false);
    assert.ok(hit.hit && Math.abs(glass.innerRadiusAt(.6,.8,height)-hit.distance)<1e-5);
  }
  checkWaterline(.43);
  assert.equal(glass.innerRadiusAt(0,1,2.4),null);
  const original = Array.from(rim.getVerticesData(VertexBuffer.PositionKind));
  const count = scene.meshes.length;
  glass.setVessel('bottle');
  assert(rim.getBoundingInfo().maximum.y > 2 && rim.getBoundingInfo().maximum.x < .75);
  assert(wall.getBoundingInfo().maximum.y > 2);
  checkWaterline(1.65);
  if (rear) assert.equal(rear.getBoundingInfo().maximum.y,wall.getBoundingInfo().maximum.y);
  glass.setVessel('bowl');
  const points=rim.getVerticesData(VertexBuffer.PositionKind);
  let front=-Infinity,back=Infinity,frontHeight,backHeight;
  for (let i=0;i<points.length;i+=3) {
    if (points[i+2]>front) {front=points[i+2];frontHeight=points[i+1];}
    if (points[i+2]<back) {back=points[i+2];backHeight=points[i+1];}
  }
  assert(backHeight-frontHeight>1.4,'opening faces the default view');
  assert(wall.getBoundingInfo().maximum.x>1.43,'the belly extends beyond the heel');
  checkWaterline(.84);
  if (rear) assert(Math.abs(rear.getBoundingInfo().maximum.y-wall.getBoundingInfo().maximum.y)<.019,'the inner wall meets the rolled lip');
  glass.setVessel('open');
  assert.deepEqual(Array.from(rim.getVerticesData(VertexBuffer.PositionKind)),original);
  assert.equal(scene.meshes.length,count);
}

// Parking the stopper keeps the cork mesh in the scene but opens the bottle.
for (const animateDrops of [false,true]) {
  const reducedMotion={matches:!animateDrops};
  const {engine,scene,glass}=fixture({supportsHDR:animateDrops,animateDrops:true,reducedMotion});
  const wall=scene.getMeshByName('Clear handblown wall').material;
  const cork=MeshBuilder.CreateBox('Cork',{},scene);
  glass.setVessel('bottle');
  glass.setStopper(cork,true);
  const sealed=()=>wall.serialize().floats.sealedGlass;
  assert.equal(sealed(),1,'a freshly selected closed bottle starts humid');
  glass.setStopper(cork,false);
  engine.getDeltaTime=()=>100;
  glass.update();
  if (animateDrops) {
    assert.ok(sealed()>0 && sealed()<1,'unsealing thins the film gradually');
    const opening=sealed();
    glass.setStopper(cork,true);
    glass.update();
    assert.ok(sealed()>opening,'resealing reverses the transition');
  } else {
    assert.equal(sealed(),0,'reduced motion goes directly to the uncorked state');
  }
  glass.setVessel('bowl');
  glass.setStopper(null);
  assert.equal(sealed(),0,'a new open vessel never inherits the previous closure');
  glass.setSoilSurface((x,z)=>.5+.1*z);
  const bed=wall.serialize().floatsArrays.dewBed;
  assert.ok(bed[0]>.62 && bed[bed.length/2]<.38,'the damp band follows the planting height on each side');
  const time=()=>wall.serialize().floats.dropTime;
  const start=time();
  reducedMotion.matches=true;
  glass.update();
  assert.equal(time(),start,'a live motion preference change freezes the beads');
  reducedMotion.matches=false;
  glass.setLayer('drops',false);
  glass.update();
  assert.equal(time(),start,'the hidden drop layer stays paused');
  glass.setLayer('drops',true);
  glass.update();
  assert.ok(Math.abs(time()-start-.1)<1e-8,'motion resumes at the previous phase on both glass paths');
  scene.dispose();
  engine.dispose();
}

function radialNormal(mesh) {
  const p = mesh.getVerticesData(VertexBuffer.PositionKind);
  const n = mesh.getVerticesData(VertexBuffer.NormalKind);
  let signedSum=0;
  for (let i=0; i<p.length; i+=3) signedSum += p[i]*n[i]+p[i+2]*n[i+2];
  return signedSum/(p.length/3);
}

{
  const {engine,scene,a,b,glass} = fixture({supportsHDR:true});
  const wall = scene.getMeshByName('Clear handblown wall');
  const foot = scene.getMeshByName('Polished foot');
  const rim = scene.getMeshByName('Rounded glass lip');
  const rear = scene.getMeshByName('Reflection-only inner wall');
  const caustic = scene.getMeshByName('Tabletop glass caustic');
  const capture = foot.material.subSurface.refractionTexture;
  const section=wall.getVerticesData('uv2');
  assert.equal(glass.highQuality,true);
  assert.equal(scene.customRenderTargets.length,0,'capture registered once through PBR');
  assert.equal(rim.material.subSurface.refractionTexture,capture);
  assert(wall.material.getActiveTextures().includes(capture));
  assert(!rear.material.getActiveTextures().includes(capture),'rear wall does not recurse');
  assert(radialNormal(wall)>.7 && radialNormal(rear)<-.7);
  assert.deepEqual(capture.renderList.map(m=>m.name),[a,b,rear,caustic].map(m=>m.name));
  assert.deepEqual({...capture.getSize()},{width:500,height:350});
  assert.equal(capture.gammaSpace,false);
  assert.equal(capture.textureType,Constants.TEXTURETYPE_HALF_FLOAT);
  assert.equal(section.length,wall.getTotalVertices()*2);
  const gauges=section.filter((_,i)=>i%2===0);
  assert(Math.max(...gauges)>1.6*Math.min(...gauges),'heel is thicker than the sidewall');
  assert.equal(rear.isVisible,false);
  capture.onBeforeRenderObservable.notifyObservers(0);
  assert.equal(rear.isVisible,true);
  capture.onAfterRenderObservable.notifyObservers(0);
  assert.equal(rear.isVisible,false);
  assert.equal(caustic.isEnabled(),false);
  glass.setLayer('caustic',true);
  assert.equal(caustic.isEnabled(),true);
  glass.setLayer('fog',false);
  assert.equal(caustic.isEnabled(),true,'fog toggle does not alter caustic');
  assert.equal(foot.material.subSurface.maximumThickness,.115);
  assert.equal(rim.material.subSurface.maximumThickness,.034);
  checkVesselSwitch(scene,glass);
  scene.dispose();
  engine.dispose();
}
for (const opts of [{supportsHDR:false},{supportsHDR:true,forceLightweight:true}]) {
  const {engine,scene,glass} = fixture(opts);
  assert.equal(glass.highQuality,false);
  assert.equal(scene.customRenderTargets.length,0);
  assert.equal(scene.getMeshByName('Tabletop glass caustic').isEnabled(),false);
  glass.setLayer('caustic',true);
  assert.equal(scene.getMeshByName('Tabletop glass caustic').isEnabled(),true);
  assert.equal(scene.getMeshByName('Polished foot').material.name,'Lightweight foot');
  checkVesselSwitch(scene,glass);
  scene.dispose();
  engine.dispose();
}
{
  const sunlight={direction:new Vector3(2.14,-3.04,3.12).normalize()};
  const desk={weather:'sun',lamp:{diffuserRadius:.434}};
  const {scene,glass,engine}=fixture({supportsHDR:true,sunlight,desk});
  const receiver=scene.getMeshByName('Tabletop glass caustic');
  const texture=receiver.material.getActiveTextures()[0],writes=[];
  assert.equal(texture.textureType,Constants.TEXTURETYPE_UNSIGNED_BYTE,'light map data must match GPU storage');
  texture.update=bytes=>writes.push(bytes);
  function finishMap() {
    const count=writes.length;
    for (let i=0;i<1000 && writes.length===count;i++) glass.update();
    assert.equal(writes.length,count+1);
    return writes.at(-1);
  }
  glass.setLayer('caustic',true);
  glass.setSoilSurface((x,z)=>.73-.14*z);
  const open=finishMap();
  const size=Math.sqrt(open.length);
  const center=receiver.position;
  const width=receiver.getBoundingInfo().boundingBox.extendSize.x*2;
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const x=center.x+width*((i+.5)/size-.5), z=center.z+width*((j+.5)/size-.5);
    if (Math.hypot(x,z)<1.30) assert.equal(open[j*size+i],128,'the contact shadow is preserved');
  }
  assert(open.some(v=>v>140) && open.some(v=>v<110),'both focused light and loss of direct light');
  scene.activeCamera.alpha+=1.1;
  glass.update();
  assert.equal(writes.length,1,'orbiting does not move or recompute the light');
  glass.setVessel('bowl');
  const bowl=finishMap();
  assert(bowl.filter((v,i)=>v>134 && open[i]<=134).length>50,'the slanted rim lights a different part of the desk');
  glass.setVessel('open');
  glass.update();
  assert.equal(writes.at(-1),open,'switching back reuses the completed map');
  glass.setSoilSurface(()=>1.2);
  assert.notDeepEqual(finishMap(),open,'built-up soil blocks a different set of rays');
  glass.setSoilSurface(null);
  glass.setVessel('bottle');
  const empty=finishMap();
  const cork=MeshBuilder.CreateCylinder('Cork',{height:.22,diameter:1.4},scene);
  cork.position.y=2.1;
  glass.setStopper(cork);
  const sealed=finishMap();
  assert(sealed.some((v,i)=>v+3<empty[i]),'the cork intercepts rays through the neck');
  glass.setStopper(null);
  assert.equal(finishMap(),empty,'opening the neck reuses its irradiance');
  desk.weather='night';
  const lamp=new SpotLight('Test lamp',new Vector3(2,2,0),new Vector3(-1,-1,0).normalize(),2.18,1,scene);
  lamp.innerAngle=1.10;
  lamp.range=8.5;
  lamp.intensity=25;
  desk.lamp.light=lamp;
  const lampRight=finishMap();
  assert(lampRight.some(v=>v>135) && lampRight.some(v=>v<117),'the finite diffuser produces both excess and lost irradiance');
  assert.notDeepEqual(lampRight,empty);
  lamp.position.x=-2;
  lamp.direction.x*=-1;
  const lampLeft=finishMap();
  assert.notDeepEqual(lampLeft,lampRight,'turning the lamp around the bottle moves its caustic');
  const afterMove=writes.length;
  scene.activeCamera.alpha+=.9;
  glass.update();
  assert.equal(writes.length,afterMove,'an orbit does not retrace the lamp');
  // Raise the emitter above the neck so some direct beams reach the cork.
  lamp.position.y=3.25;
  lamp.direction.copyFrom(lamp.position).negateInPlace().normalize();
  const openNeck=finishMap();
  glass.setStopper(cork);
  const corkedNeck=finishMap();
  assert(openNeck.some((v,i)=>v>132 && v-corkedNeck[i]>3),'the cork intercepts lamplight through the neck');
  glass.setStopper(null);
  assert.deepEqual(finishMap(),openNeck,'unsealing restores the same lamplit footprint');
  desk.weather='sun';
  assert.equal(finishMap(),empty,'night leaves the cached morning footprint intact');
  const count=writes.length;
  glass.setLayer('caustic',false);
  sunlight.direction.x*=-1;
  glass.update();
  assert.equal(writes.length,count,'no tracing while the receiver is disabled');
  glass.setLayer('caustic',true);
  assert.notDeepEqual(finishMap(),writes[count-1],'changing the sunlight invalidates the map');
  scene.dispose();
  engine.dispose();
}
console.log('Glass optics, terrain and cork occlusion, irradiance cache and fallback paths passed.');
