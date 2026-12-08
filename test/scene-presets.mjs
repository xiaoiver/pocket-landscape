import assert from 'node:assert/strict';
import {blankDrainageLift,soilLevel} from '../source/editor-soil.js';
import {readOakLeaves,acornGeometry} from '../source/oak-litter.js';
import {Quaternion,Vector3} from '@babylonjs/core';
import {bankSurface} from '../source/shallow-pool.js';
import {pebbleGeometry,pebbleSeed} from '../source/procedural-pebble.js';
import {scenePresets,upgradeShoreStones} from '../source/scene-presets.js';
import {seatStaghornStones,staghornSoilRelief} from '../source/staghorn-soil-relief.js';
import {presetKey} from '../source/preset-library.js';
import {readPlants} from '../source/editor-plants.js';
import {readMossPatches} from '../source/editor-moss.js';

const garden=scenePresets['staghorn-garden'];
const layout=garden.createLayout();
const second=garden.createLayout();
assert.deepEqual(layout,second);
assert.deepEqual(readPlants(layout.plants),layout.plants);
assert.deepEqual(readMossPatches(layout.patches,48),layout.patches);
const mount=layout.plants.find(plant=>plant.kind==='staghorn').mount;
assert.equal(layout.rocks.find(rock=>rock.id===mount.rock).scan,'04');
layout.rocks.length=0;
mount.point[0]=5;
assert.ok(second.rocks.length);
assert.notEqual(second.plants[0].mount.point[0],mount.point[0]);

const keys=Object.keys(scenePresets).map(kind=>presetKey('draft',kind));
assert.equal(new Set(keys).size,keys.length);
assert.ok(keys.every(Boolean));
assert.equal(presetKey('draft'),'pocket-landscape.fern-path.v1.draft');
assert.equal(presetKey('draft','pebble-slope'),'pocket-landscape.pebble-slope.v1.draft');
assert.equal(presetKey('draft','unknown'),null);

// Every preplaced shoreline stone keeps its original location and its own
// shape across upgrades, including copies with missing stones and later pours.
const legacy=second.stones.map((s,i)=>{
  const [x,,z]=s.p, radius=s.r[0], turn=i*1.19;
  const bed=soilLevel(second.mounds,x,z)+blankDrainageLift;
  return {p:[x,bankSurface(second.pool,x,z,bed)+.20*radius,z],q:[0,Math.sin(turn),0,Math.cos(turn)],
    r:[radius,.55*radius,.76*radius],t:i%6,support:'Editor soil'};
});
assert.equal(legacy.length,19);
assert.deepEqual(upgradeShoreStones(legacy.toReversed()),second.stones.toReversed());
const moved={...legacy[0],p:[.12,.42,.21],q:[0,0,0,1]};
const poured={...moved,r:[.041,.021,.033]};
const upgraded=upgradeShoreStones([moved,poured]);
assert.deepEqual(upgraded[0],{...second.stones[0],p:moved.p,q:moved.q});
assert.deepEqual(upgraded[1],poured);
assert.deepEqual(upgradeShoreStones(upgraded),upgraded);

// The top of a saved pile can precede its support in the snapshot.
const savedGarden=structuredClone(second);
const floorStone=savedGarden.stones[0], originalY=floorStone.p[1];
const soilShift=staghornSoilRelief(floorStone.p[0],floorStone.p[2]);
savedGarden.stones=[
  {p:[.01,.55,.70],support:'stone-2'}, {p:[.45,.66,.08],support:'rock-0'},
  floorStone, {p:[0,1,0],velocity:[0,-1,0]},
];
seatStaghornStones(savedGarden);
assert.equal(savedGarden.stones[0].p[1],.55+soilShift);
assert.equal(floorStone.p[1],originalY+soilShift);
const rock=savedGarden.rocks[0];
assert.equal(savedGarden.stones[1].p[1],.66+staghornSoilRelief(rock.x,rock.z));
assert.equal(savedGarden.stones[3].p[1],1);
const reseated=structuredClone(savedGarden);
seatStaghornStones(savedGarden);
assert.deepEqual(savedGarden,reseated);

const shapes=new Set();
for (const {seed,r} of second.stones) {
  const make=()=>pebbleGeometry(seed,r);
  const {positions,normals,indices,colors,uvs}=make();
  assert.deepEqual(make().positions,positions);
  shapes.add(JSON.stringify(pebbleGeometry(seed,[1,1,1]).positions));
  assert.ok(positions.every(Number.isFinite));
  assert.equal(uvs.length,2*positions.length/3);
  assert.equal(colors.length,4*positions.length/3);
  const edges=new Map();
  for (let i=0;i<indices.length;i+=3) {
    for (let j=0;j<3;j++) {
      const a=indices[i+j],b=indices[i+(j+1)%3];
      assert.ok(a>=0 && a<positions.length/3);
      const edge=Math.min(a,b)+','+Math.max(a,b);
      edges.set(edge,(edges.get(edge) || 0)+1);
    }
  }
  assert.ok([...edges.values()].every(count=>count===2));
  for (let i=0;i<positions.length;i+=3)
    assert.ok(positions[i]*normals[i]+positions[i+1]*normals[i+1]+positions[i+2]*normals[i+2]>0);
}
assert.equal(shapes.size,19);

assert.equal(pebbleSeed({...moved,shoreSeed:12}),12);
assert.equal(pebbleSeed({...moved,seed:0}),0);
assert.equal(pebbleSeed(poured),pebbleSeed({...poured,p:[0,.4,0],q:legacy[2].q}));
assert.notEqual(pebbleSeed(poured),pebbleSeed({...poured,t:poured.t+1}));

// Leaf shape/colour and fruit poses survive a snapshot. Authored acorns
// must touch the sloping soil even with a scale protruding from the cup.
const autumn=scenePresets['autumn-oaks'].createLayout();
assert.deepEqual(autumn,scenePresets['autumn-oaks'].createLayout());
assert.deepEqual(readOakLeaves([...autumn.leaves,null,{x:0,z:0,yaw:0}, {...autumn.leaves[0],x:2}]),autumn.leaves);
assert.ok(autumn.leaves.length>0);
assert.equal(autumn.animals[0].kind,'deer');
assert.equal(autumn.plants.filter(p=>p.kind==='mushrooms').length,1);
assert.deepEqual(readPlants(autumn.plants),autumn.plants);
for (const fruit of autumn.stones) {
  assert.equal(fruit.kind,'acorn');
  const {data,cupIndex}=acornGeometry(fruit.seed,fruit.r);
  assert.ok(cupIndex>0 && cupIndex<data.indices.length);
  const turn=Quaternion.FromArray(fruit.q),center=Vector3.FromArray(fruit.p);
  let nearest=Infinity;
  for (let i=0;i<data.positions.length;i+=3) {
    const v=Vector3.FromArray(data.positions,i).applyRotationQuaternionInPlace(turn).addInPlace(center);
    const soil=soilLevel(autumn.mounds,v.x,v.z)+blankDrainageLift+.56*staghornSoilRelief(v.x,v.z);
    nearest=Math.min(nearest,v.y-soil);
  }
  assert.ok(Math.abs(nearest)<1e-6);
}

const wall=scenePresets['rainforest-wall'].createLayout();
assert.equal(wall.vessel,'bottle');
assert.equal(wall.sealed,true);
assert.deepEqual(scenePresets['rainforest-wall'].createLayout(),wall);
assert.deepEqual(readPlants(wall.plants),wall.plants);
assert.deepEqual(readMossPatches(wall.patches,48),wall.patches);
const hanging=wall.plants.filter(p=>p.kind==='trailing-moss');
assert.equal(new Set(hanging.map(p=>p.mount.rock)).size,2);
assert.ok(hanging.every(p=>wall.rocks.some(rock=>rock.id===p.mount.rock)));
assert.ok(wall.pool.level>soilLevel(wall.mounds,wall.pool.x,wall.pool.z)+blankDrainageLift+staghornSoilRelief(wall.pool.x,wall.pool.z));
