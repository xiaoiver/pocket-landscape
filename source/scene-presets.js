import {Quaternion,Vector3} from '@babylonjs/core';
import {blankDrainageLift,soilLevel} from './editor-soil.js';
import {staghornSoilRelief} from './staghorn-soil-relief.js';
import {restingAcorn} from './oak-litter.js';
import {bankSurface,placePool} from './shallow-pool.js';

export const defaultPreset='fern-path';

// The carpet rooted here forms the broken bank left of the shoreline outcrop.
const stoneGardenBank=[.63,-.12];
const stoneGardenPatches=[
  [-.92,-.30],[-.76,-.48],[-.55,-.64],[-.30,-.68],[-.05,-.69],[.16,-.68],[.40,-.66],[.59,-.49],
  [-.97,-.07],[-.81,.12],[-.63,.24],[-.42,.18],[-.20,.05],[.05,-.12],[.29,-.30],[.47,-.32],
  [-.82,.45],[-.62,.54],[-.43,.51],[-.24,.39],[-.05,.29],stoneGardenBank,[.83,-.04],
  [.68,.63],[.45,.76],[.23,.77],
].map(([x,z])=>[x,z,'carpet']).concat([
  [-.82,.32,'cushion'],[-.13,-.26,'cushion'],[.19,-.45,'cushion'],[.81,-.29,'cushion'],[-.32,.57,'cushion'],
]);
// Restrict the treatment to authored brush strokes, including saved copies.
const stoneGardenMoss={shore:stoneGardenBank,
  forebank:stoneGardenPatches.filter(([x,z])=>x>=-.64 && x<=-.04 && z>=.05 && z<=.58),
};

// The original garden uses its authored GLB. Layout presets use the same
// coordinates and rock-local attachments as an editor snapshot.
export const scenePresets={
  [defaultPreset]:{name:['蕨间小径','Fern Path']},
  'staghorn-garden':{name:['鹿角蕨石庭','Staghorn Rock Garden'],createLayout:staghornGarden,moss:stoneGardenMoss},
  'autumn-oaks':{name:['秋日栎林','Autumn Oak Grove'],createLayout:autumnOaks},
  'rainforest-wall':{name:['雨林苔壁','Rainforest Moss Wall'],createLayout:rainforestWall},
  'pebble-slope':{name:['卵石坡','Pebble Slope'],createLayout:pebbleSlope},
};

function autumnOaks() {
  const mounds=[[-.76,-.50],[-.56,-.46],[-.35,-.57],[.07,-.68],[.46,-.48],[-.84,.02]];
  const ground=(x,z)=>soilLevel(mounds,x,z)+blankDrainageLift+.56*staghornSoilRelief(x,z);
  // An open sweep of litter leads from the fawn's bank to the foreground.
  const litter=[
    [-.84,.19,-1.0,32],[-.64,.34,-.38,7],[-.53,.46,1.08,48],[-.75,.56,.81,20],
    [-.33,.39,-.48,36],[-.10,.57,.96,23],[.02,.39,2.42,92],[.32,.52,-1.15,47],
    [.55,.32,-.86,91],[.74,.18,.95,15],[.58,.12,2.30,17],[.84,-.12,-.20,26],
    [.44,-.28,.38,55],[.14,-.34,1.61,39],[-.17,-.17,2.42,54],[-.69,-.28,1.14,61],
    [-.50,.76,2.56,27],[.20,.84,-.73,35],[.72,-.48,.82,24],
    [-.73,.47,-2.27,73],[-.51,.36,.19,99],[-.61,.79,1.31,31],[-.26,.76,-1.82,64],
    [.08,.52,-2.87,74],[.64,.24,-1.48,38],[.69,-.15,1.92,14],[-.94,.22,-.13,56],
  ];
  return {vessel:'open',mounds,
    leaves:litter.map(([x,z,yaw,seed])=>({x,z,yaw,seed})),
    stones:[restingAcorn(.37,.28,-.51,28,ground),restingAcorn(-.35,.72,2.95,93,ground)],
    rocks:[{id:1,scan:'03',x:.52,z:.07,yaw:-.72},{id:2,scan:'06',x:-.81,z:-.23,yaw:.43}],
    animals:[{kind:'deer',x:-.32,z:-.39,yaw:.32}],
    plants:[{kind:'fernC',x:.48,z:-.72,yaw:2.1},{kind:'mushrooms',x:.734,z:-.09,yaw:.50}],
    patches:[[-.52,-.65,'cushion'],[-.77,-.46,'carpet'],[-.48,-.29,'carpet'],[-.29,-.59,'carpet'],
      [-.84,-.06,'cushion'],[.44,-.17,'carpet'],[.64,-.08,'cushion'],[.73,-.29,'carpet'],[.26,-.57,'carpet']],
  };
}

function rainforestWall() {
  const mounds=[[-.70,-.58],[-.39,-.60],[.03,-.62],[.40,-.61],[.64,-.36],[-.71,-.12]];
  // Keep an open sightline across the low pool to the damp face of the outcrop.
  const pool=placePool(.12,.32,(x,z)=>soilLevel(mounds,x,z)+blankDrainageLift+staghornSoilRelief(x,z));
  return {vessel:'bottle',sealed:true,mounds,pool,
    rocks:[{id:1,scan:'04',x:-.27,z:-.38,yaw:.16,rise:1.83},
      {id:2,scan:'06',x:.26,z:-.43,yaw:-.42,rise:2.1},
      {id:3,scan:'04',x:-.70,z:-.38,yaw:.57,rise:1.22},
      {id:4,scan:'05',x:.58,z:-.14,yaw:-.54}],
    plants:[
      {kind:'trailing-moss',x:-.27,z:-.30,yaw:.76,
        mount:{rock:1,point:[-.0698,.27918,.08728],normal:[.16594,.49437,.85327]}},
      {kind:'trailing-moss',x:-.24,z:-.35,yaw:2.15,
        mount:{rock:1,point:[.01598,.35955,.02653],normal:[.24645,.43554,.86578]}},
      {kind:'trailing-moss',x:.25,z:-.34,yaw:2.6,
        mount:{rock:2,point:[-.03706,.15234,.05189],normal:[-.10757,.88704,.44898]}},
      {kind:'trailing-moss',x:.19,z:-.28,yaw:4.10,
        mount:{rock:2,point:[-.06052,.09925,.15877],normal:[.02311,.50590,.86228]}},
      {kind:'staghorn',x:-.63,z:-.30,yaw:0,
        mount:{rock:3,point:[-.01990,.22365,.10329],normal:[.18868,.38958,.90146]}},
      {kind:'fernC',x:.57,z:-.52,yaw:.83},{kind:'fern',x:-.64,z:-.73,yaw:-.72}],
    patches:[[-.81,-.44],[-.71,-.21],[-.49,-.22],[-.27,-.21],[-.04,-.18],[.15,-.23],
      [.37,-.24],[.59,-.18],[.78,-.15],[.84,.06],[.73,.28],[-.76,.02],
      [-.62,.21],[-.49,.37],[-.54,.57],[-.77,.43],[-.85,.23],[-.25,.68],
      [-.11,.79],[-.51,.83],[.43,.64],[.63,.48]].map(([x,z])=>[x,z,'carpet']).concat([
        [-.56,.06,'cushion'],[.61,.10,'cushion'],[-.32,-.16,'cushion']]),
  };
}

function pebbleSlope() {
  const mounds=[[-.66,-.48],[-.46,-.35],[-.57,-.12],[-.42,.02],[-.62,.18],[-.52,.38],[-.69,.52]];
  return {mounds,pool:placePool(.38,.38,(x,z)=>soilLevel(mounds,x,z)+blankDrainageLift),
    patches:[[-.76,-.48],[-.82,-.34],[-.68,.47]],
    rocks:[{scan:'06',x:.44,z:.08,yaw:.35},{scan:'03',x:.65,z:-.23,yaw:-.55}],
  };
}

function staghornGarden() {
  const mounds=[[-.56,-.46],[-.28,-.42],[-.45,-.12],[-.66,.06],[.21,-.63],[.63,-.78]];
  // A point picked on the forward face of outcrop 04, after the rock
  // template has been centered. Both vectors travel with the rock.
  const mount={rock:1,point:[-.01990,.22365,.10329],normal:[.18868,.38958,.90146]};
  const ground=(x,z)=>soilLevel(mounds,x,z)+blankDrainageLift;
  const pool=placePool(.29,.37,ground);
  // Flat pebbles mark two stretches of shoreline, leaving a gap at the front.
  const shingle=[
    [-.04,.66,.044],[.04,.70,.032],[-.08,.73,.027],[.01,.77,.049],[-.10,.81,.036],
    [.07,.83,.028],[-.03,.87,.034],[-.18,.84,.022],[-.13,.91,.041],[-.22,.95,.029],
    [.68,.38,.052],[.73,.44,.039],[.69,.50,.032],[.78,.34,.048],[.81,.42,.030],
    [.82,.53,.045],[.89,.35,.027],[.89,.46,.042],[.97,.39,.034],
  ];
  const surface=(x,z)=>bankSurface(pool,x,z,ground(x,z));
  const stones=shingle.map(([x,z,r],i)=>{
    const phase=(i+1)*2.39996;
    const width=r*(.75+.17*Math.cos(2.1*phase)), height=width*(.57+.15*Math.sin(phase));
    // Sample across this stone's footprint to seat it on the local slope.
    const normal=new Vector3(surface(x-r,z)-surface(x+r,z),2*r,surface(x,z-r)-surface(x,z+r)).normalize();
    const tilt=Quaternion.FromUnitVectorsToRef(Vector3.Up(),normal,Quaternion.Identity());
    const spin=Quaternion.RotationYawPitchRoll(phase,.10*Math.cos(phase),.08*Math.sin(2.3*phase));
    const seat=height*(.04+.27*Math.cos(1.3*phase));
    return {seed:i+1,p:[x,surface(x,z)+seat,z],q:tilt.multiply(spin).asArray(),
      r:[r,height,width],t:i%6,support:'Editor soil'};
  });
  return {vessel:'bowl',mounds,pool,stones,
    animals:[{kind:'hedgehog',x:-.27,z:.26,yaw:.94}],
    rocks:[{id:1,scan:'04',x:-.39,z:-.22,yaw:.13},{id:2,scan:'06',x:.53,z:-.43,yaw:1.1},
      {id:3,scan:'03',x:-.62,z:.36,yaw:-.8},{id:4,scan:'05',x:.72,z:.12,yaw:-.35}],
    plants:[{kind:'staghorn',x:-.39,z:-.12,yaw:0,mount},{kind:'fernC',x:.40,z:-.59,yaw:1.7}],
    patches:stoneGardenPatches.map(patch=>[...patch]),
  };
}

// Old Stone Garden copies stored these same 19 stones as plain ellipsoids.
// Recognize their dimensions and palette slot even after the user has moved
// them. Only replace the resting pose when it is still the authored pose.
export function upgradeShoreStones(stones) {
  let original;
  return stones.map(stone=>{
    const [radius,height,width]=stone.r;
    if (stone.seed!=null || stone.shoreSeed!=null || height!==.55*radius || width!==.76*radius) return stone;
    original ??= staghornGarden();
    const matches=original.stones.filter(s=>s.r[0]===radius && s.t===stone.t);
    const distance=s=>Math.hypot(s.p[0]-stone.p[0],s.p[2]-stone.p[2]);
    const match=matches.sort((a,b)=>distance(a)-distance(b))[0];
    if (!match) return stone;
    const [x,,z]=match.p, turn=(match.seed-1)*1.19;
    const oldY=bankSurface(original.pool,x,z,soilLevel(original.mounds,x,z)+blankDrainageLift)+.20*radius;
    const aligned=Math.abs(stone.q[1]*Math.sin(turn)+stone.q[3]*Math.cos(turn))>1-1e-6;
    const untouched=stone.support==='Editor soil' && distance(match)<1e-5 && Math.abs(stone.p[1]-oldY)<1e-5 && aligned;
    return {...stone,seed:match.seed,r:match.r,p:untouched ? match.p : stone.p,q:untouched ? match.q : stone.q};
  });
}
