// A continuous bed profile in jar coordinates. Neighbouring clods share
// shoulders, and their sizes and crests vary with the coarser deposits.
function grain(x,z) {
  let h=Math.imul(x,374761393)+Math.imul(z,668265263);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function smooth(t) { return t*t*(3-2*t); }
function field(x,z) {
  const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
  const a=grain(i,j),b=grain(i+1,j),c=grain(i,j+1),d=grain(i+1,j+1);
  return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
}

export function staghornSoilRelief(x,z) {
  const deposit=field(2.7*x+11.3,2.7*z-4.1);
  const u=x+.056*Math.sin(8*z+3*x),v=z+.044*Math.sin(10*x-2*z);
  const clod=field(8.7*u+.7,10.2*v-.3);
  const grit=field(18*u+1.2,19*v+3.7);
  const lip=smooth(Math.min(1,Math.max(0,(Math.hypot(x,z)-1.215)/.105)));
  return .102*(deposit-.47)+(.031+.053*deposit)*(clod-.43)+.018*(grit-.45)
    -.038*lip*(.50+deposit);
}

// Loose earth settles in broad, uneven heaps above the gravel. Leave a
// shallow hollow at the front with room for the first planting or pool.
export function starterSoilRelief(x,z) {
  const back=Math.exp(-((x+.49)**2/.63+(z+.56)**2/.46));
  const side=Math.exp(-((x-.86)**2/.33+(z-.20)**2/.72));
  const deposit=field(2.2*x+5.8,2.6*z-1.3);
  const clods=staghornSoilRelief(x,z);
  return .064+.18*back+.091*side+.078*(deposit-.50)+.93*clods;
}

// The section stays inside the glass. Vary its depth between the surface
// and the drainage layer, fading out at both joins.
export function staghornFaceInset(x,y,z,t) {
  const p=field(x*10+7*y,z*10-16*y);
  return .045*p*p*4*t*(1-t);
}

// Snapshots used to store world-space stone poses on a smooth bed. Shift a
// resting pile by its support's displacement once, preserving all its contacts.
export function seatStaghornStones(layout) {
  if (layout.soilRelief) return;
  const stones=layout.stones, shifts=new Map();
  for (let i=0;i<stones.length;i++) {
    if (shifts.has(i)) continue;
    let k=i,shift=0;
    const chain=new Set();
    while (stones[k] && !chain.has(k)) {
      if (shifts.has(k)) { shift=shifts.get(k); break; }
      chain.add(k);
      const s=stones[k];
      if (s.support==='Editor soil') { shift=staghornSoilRelief(s.p[0],s.p[2]); break; }
      const match=/^(stone|rock|animal)-(\d+)$/.exec(s.support);
      if (!match) break;
      k=Number(match[2]);
      if (match[1]!=='stone') {
        const base=(match[1]==='rock' ? layout.rocks : layout.animals)?.[k];
        if (Number.isFinite(base?.x) && Number.isFinite(base?.z)) shift=staghornSoilRelief(base.x,base.z);
        break;
      }
    }
    for (const index of chain) {
      shifts.set(index,shift);
      stones[index].p[1]+=shift;
    }
  }
  layout.soilRelief=true;
}
