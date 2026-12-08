// The same bed samples drive both glass materials. Interpolate them on the wall
// vertices, including across the lathe seam, so sculpting changes the damp band.
export const dewBedSamples=32;
export function sampleDewBed(surface) {
  return Array.from({length:dewBedSamples},(_,i)=>{
    const a=i*2*Math.PI/dewBedSamples;
    return surface ? surface(1.30*Math.sin(a),1.30*Math.cos(a)) : .45;
  });
}

export const innerCondensation = `
uniform float sealedGlass;
uniform float dewPixelAngle;
uniform float dropTime;
float dampPatch(float a,float height,float aboveSoil,float wallHeight) {
  float pockets=.48+.23*sin(3.*a+5.1*height+.85*sin(5.*a-height))
                   +.17*cos(7.*a-4.5*height)+.12*sin(2.*a+13.*height);
  float low=1.-smoothstep(.08,.67,aboveSoil);
  float air=mix(.26+.74*low,.88+.12*low,sealedGlass);
  return smoothstep(.15,.78,pockets)*air*smoothstep(-.006,.052,aboveSoil)
      *(1.-smoothstep(mix(.76,.94,sealedGlass),1.,wallHeight));
}
// One cap per occupied, staggered cell. Its footprint fits within its cell
// even at the neck. Wrapped IDs give identical neighbours at ±pi.
float dewCaps(vec2 at,float radius,float verticalScale,float columns,float rows,
              float seed,float damp,float pixel,out vec2 slope,out vec2 offset) {
  float band=at.y*rows+.54*sin(12.56637*at.x+seed)+.27*cos(31.41593*at.x);
  float row=floor(band);
  vec2 grid=vec2(at.x*columns+hash(row+seed),band);
  float id=mod(floor(grid.x),columns)+row*columns+seed;
  vec2 pitch=vec2(6.2831853*radius/columns,verticalScale/rows);
  offset=(fract(grid)-(.24+.52*vec2(hash(id+3.),hash(id+19.))))*pitch;
  float size=hash(id+7.);
  float width=mix(.094,.219,size*size)*min(pitch.x,pitch.y);
  slope=offset/vec2(width,min(.23*pitch.y,width*(1.+.33*size)));
  float dist=length(slope);
  float aa=clamp(.65*pixel/width,.075,.62);
  float occupied=smoothstep(.01,.16,damp-.88*hash(id+51.));
  return occupied*(1.-smoothstep(1.-aa,1.+aa,dist))*smoothstep(.38,1.12,width/pixel);
}

float clearedTrack(vec2 q,float lengthDown,float drift,float headY) {
  float along=clamp(-q.y/lengthDown,0.,1.);
  float across=abs(q.x-drift*along*along);
  return (1.-smoothstep(.008,.022,across))*smoothstep(-.016,.014,q.y-headY)*
         (1.-smoothstep(-.012,.012,q.y));
}

// A few pairs grow on the inner interface. Resolve only the current angular
// sector, regardless of how many beads fit around the bottle.
float slidingDew(vec2 at,float aboveSoil,float radius,float verticalScale,float pixel,
                 vec2 bigOffset,vec2 fineOffset,out vec2 slope,out vec3 swept) {
  slope=vec2(0.);
  swept=vec3(0.);
  float column=fract(at.x)*18.,lane=floor(column);
  float period=21.+11.*fract(lane*.414214);
  float clock=dropTime/period+fract(.42+lane*.618034);
  float phase=fract(clock);
  // Between events the old cap and its cleared track have faded completely.
  float site=lane+18.*mod(floor(clock),97.);
  float center=.35+.30*fract(site*.754878+.24);
  float start=.23+.43*fract(site*.56984+.43);
  vec2 q=vec2((fract(column)-center)*(6.2831853*radius/18.),(aboveSoil-start)*verticalScale);
  if (abs(q.x)>.075 || q.y>.07 || q.y<-.29) return 0.;

  float meet=smoothstep(.29,.49,phase);
  float fall=smoothstep(.52,.61,phase);
  float lengthDown=.12+.12*fract(.27+site*.324718);
  float drift=.030*(fract(site*.819173+.34)-.5);
  float headY=-fall*lengthDown;
  vec2 head=vec2(drift*fall*fall,headY);
  float width=mix(.008,.024,smoothstep(.015,.37,phase))*(1.+.08*meet);
  width*=1.-.70*smoothstep(.76,.985,phase);
  float stretch=1.+.35*(4.*fall*(1.-fall));
  vec2 mainSlope=(q-head)/vec2(width,width*stretch);

  // A smaller bead feeds the pinned one from uphill. Blend signed distances
  // in wall units so the neck between the two caps rounds off on contact.
  float side=fract(site*.47)<.5 ? -1. : 1.;
  vec2 feeder=head+(1.-meet)*vec2(side*.029,.036);
  float small=mix(.007,.013,smoothstep(.06,.32,phase))*(1.-.70*meet);
  vec2 feedSlope=(q-feeder)/small;
  float dMain=(length(mainSlope)-1.)*width;
  float dFeed=(length(feedSlope)-1.)*small;
  float neck=.005;
  float primary=clamp(.5+.5*(dFeed-dMain)/neck,0.,1.);
  float dist=mix(dFeed,dMain,primary)-neck*primary*(1.-primary);
  slope=mix(feedSlope,mainSlope,primary);

  // Sample fog at the fragment, but clear stationary beads at their centres.
  // This way the edge of the track never cuts a neighbouring cap in half.
  if (fall>0. && phase<.98) {
    swept=vec3(clearedTrack(q,lengthDown,drift,headY),
               clearedTrack(q-bigOffset,lengthDown,drift,headY),
               clearedTrack(q-fineOffset,lengthDown,drift,headY));
    swept*=smoothstep(0.,.12,fall)*(1.-smoothstep(.65,.98,phase))*smoothstep(.45,1.2,.022/pixel);
  }
  float lifetime=smoothstep(0.,.055,phase)*(1.-smoothstep(.92,.99,phase));
  return lifetime*(1.-smoothstep(-.67*pixel,.67*pixel,dist))*smoothstep(.45,1.2,width/pixel);
}`;
