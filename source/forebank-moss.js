// World-space crowns shared by the overlapping editable patches between the
// foreground rock and the pool. A terrain edit moves the whole mat vertically.
const crowns=[
  [-.58,.21,.14,.095,.052],[-.42,.21,.13,.12,.086],[-.25,.24,.14,.09,.053],
  [-.52,.39,.13,.10,.060],[-.32,.42,.15,.11,.078],[-.14,.35,.12,.080,.044],
  [-.37,.53,.12,.09,.047],[-.13,.51,.084,.080,.027],[-.02,.31,.067,.085,.029],
];
function ease(t) {
  t=Math.min(1,Math.max(0,t));
  return t*t*(3-2*t);
}

export function forebankSurface(x,z) {
  const reach=((x+.34)/.52)**2+((z-.34)/.32)**2;
  const blend=ease((1-reach)/.46);
  if (!blend) return null;
  const u=x+.021*Math.sin(23*z+4*x)+.009*Math.cos(41*x-27*z);
  const v=z+.020*Math.cos(19*x+8*z)+.007*Math.sin(39*z+16*x);
  let lift=0;
  for (const [cx,cz,rx,rz,h] of crowns) {
    const dx=(u-cx)/rx,dz=(v-cz)/rz;
    const shoulder=Math.max(0,1-dx*dx-dz*dz);
    lift=Math.max(lift,h*shoulder*shoulder*(3-2*shoulder));
  }
  // Two interrupted seams expose the actual bank material below the felt.
  const lower=1-((u+.32)/.119)**2-((v-.324-.21*(u+.32))/.036)**2;
  const shore=1-((u+.097)/.085)**2-((v-.417+.32*(u+.097))/.042)**2;
  const trough=Math.max(lower,shore);
  const gap=ease((trough+.45)/1.22);
  // The shoulders descend into a hollow before reaching its bare centre.
  lift*=1-.83*ease((trough+1.8)/2.55);
  const crown=ease(lift/.075);
  return {blend,crown,gap,lift:(.010+.83*lift)*(1-gap)-.012*gap};
}
