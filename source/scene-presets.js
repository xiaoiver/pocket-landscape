import {Quaternion,Vector3} from '@babylonjs/core';
import {blankDrainageLift,soilLevel} from './editor-soil.js';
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
  'pebble-slope':{name:['卵石坡','Pebble Slope'],createLayout:pebbleSlope},
};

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
