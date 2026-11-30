// Ink coverage in landscape units. Sampling the same field on the top and
// sides keeps a brush stroke continuous where it joins the original bank.
export const engravedGround = `
#ifdef GROUND_CUT
vec3 groundSeed(vec2 cell) {
  vec3 n=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
  n+=dot(n,n.yxz+33.33);
  return fract((n.xxy+n.yzz)*n.zyx);
}
float groundMarks(vec2 p,float shade) {
  p+=.47*sin(.77*p.yx+.34*sin(p*.59));
  vec2 footprint=fwidth(p);
  float span=max(footprint.x,footprint.y);
  float aa=max(.008,.5*span);
  vec3 seed=groundSeed(floor(p));
  vec2 q=fract(p)-(.20+.60*seed.xy);
  #ifdef MOSS_CUT
    // Two bent, tapered tips on a short stem. Vary the lean between shoots.
    q.y+=.15;
    float reach=.28+.17*seed.z, t=clamp(q.y/reach,0.,1.);
    float axis=q.x-(seed.y-.5)*.42*t-.055*t*t;
    float width=mix(.059+.026*shade,.012,t);
    float stem=abs(axis+.10*t*t)-width;
    float barb=max(abs(axis-.16*t*t)-width*.80,q.y-reach*.82);
    float edge=max(min(stem,barb),max(-q.y,q.y-reach));
    float stroke=1.-smoothstep(-aa,aa,edge);
    float mean=.066;
  #else
    // A small lozenge with a satellite pit. Unequal clusters leave paper
    // between the grains even on the dark, vertical section of a mound.
    q.x+=(seed.z-.5)*1.45*q.y;
    float size=.085+.060*seed.z+.065*shade;
    float fleck=abs(q.x)*.78+abs(q.y)*1.32-size;
    vec2 chip=q-vec2(.148,-.103);
    float pit=length(chip)-(.033+.041*seed.x);
    float stroke=1.-smoothstep(-aa,aa,min(fleck,pit));
    float mean=1.94*size*size+.010;
  #endif
  // A subpixel mark contributes its average ink, suppressing shimmer on orbit.
  return mix(stroke,mean,smoothstep(.20,.78,span));
}
float groundInk(vec3 p,float shade) {
  // The projection and its normal share a frame, including on tumbling clods.
  vec3 normal=cross(dFdx(p),dFdy(p));
  normal*=inversesqrt(max(dot(normal,normal),1.e-24));
  vec3 w=normal*normal;
  w*=w;
  w/=max(dot(w,vec3(1.)),.0001);
  #ifdef MOSS_CUT
    p*=62.;
  #else
    p*=85.;
  #endif
  float marks=dot(w,vec3(groundMarks(p.zy+17.3,shade),
                         groundMarks(p.xz,shade),
                         groundMarks(p.xy+34.8,shade)));
  #ifdef MOSS_CUT
    return .045+.28*shade*shade+marks*(.48+.42*shade);
  #else
    return .035+.24*shade*shade+marks*(.65+.30*shade);
  #endif
}
#endif`;
