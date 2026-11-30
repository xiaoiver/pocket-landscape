// Camera-space finishes run after transparent glass and the pool are composited.
// The paper grain stays on the page while the silhouettes follow scene objects.
const page = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 pixel;
vec3 sampleAt(vec2 offset) {
  return texture2D(textureSampler,clamp(vUV+offset*pixel,0.,1.)).rgb;
}
float value(vec3 c) { return dot(c,vec3(.2126,.7152,.0722)); }
float hashCell(vec2 cell) {
  vec3 p=fract(cell.xyx*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}
float grain(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hashCell(i),hashCell(i+vec2(1.,0.)),f.x),
             mix(hashCell(i+vec2(0.,1.)),hashCell(i+1.),f.x),f.y);
}`;

export const watercolorFinish = page + `
// Favour the quiet side of each boundary when spreading the colour. This lets
// washes join across small details without bleeding the desk into the jar.
vec4 quadrant(vec3 a,vec3 b,vec3 c,vec3 d) {
  vec3 mean=(a+b+c+d)*.25;
  float variance=value((a-mean)*(a-mean)+(b-mean)*(b-mean)
                      +(c-mean)*(c-mean)+(d-mean)*(d-mean));
  float w=1./(.003+variance);
  return vec4(mean*w,w);
}
void main() {
  vec2 p=vUV/pixel;
  float tooth=.64*grain(p*vec2(.43,.68))+.36*grain(p*vec2(.11,.79));
  float wetness=grain(p*.036);
  float radius=1.45+1.35*wetness;
  vec2 x=vec2(radius,0.), y=vec2(0.,radius);
  vec3 c=sampleAt(vec2(0.)), left=sampleAt(-x), right=sampleAt(x);
  vec3 up=sampleAt(y), down=sampleAt(-y);
  vec4 paint=quadrant(c,left,up,sampleAt(y-x))+quadrant(c,right,up,sampleAt(y+x))
            +quadrant(c,left,down,sampleAt(-y-x))+quadrant(c,right,down,sampleAt(x-y));
  vec3 surround=(up+down+left+right)*.25;
  vec3 wash=mix(paint.rgb/paint.a,c,.18+.22*smoothstep(.06,.32,length(c-surround)));
  float light=value(wash);
  vec3 pigment=clamp(mix(vec3(light),wash,1.12),.012,1.);
  // A glaze filters the paper underneath. More dye collects on the painted
  // side of a boundary, including coloured marks of nearly equal luminance.
  float edge=max(0.,value(surround-c))+.25*max(0.,length(c-value(c))-length(surround-value(surround)));
  float density=.91-.20*smoothstep(.16,.88,light)+min(.31,1.18*edge);
  density+=(.5-tooth)*.14*(1.-smoothstep(.65,.98,light));
  density+=(.5-wetness)*.045*sin(3.14159*light);
  vec3 paper=vec3(.992,.978,.941)*(.991+.017*tooth);
  vec3 color=paper*pow(pigment,vec3(density));
  float lift=.035+.18*smoothstep(.30,.94,light);
  color=mix(color,paper,lift);
  gl_FragColor=vec4(clamp(color,0.,1.),1.);
}`;

export const papercutFinish = page + `
uniform vec4 paperLight;
void main() {
  vec3 c=sampleAt(vec2(0.));
  vec3 left=sampleAt(vec2(-1.5,0.)),right=sampleAt(vec2(1.5,0.));
  vec3 up=sampleAt(vec2(0.,1.5)),down=sampleAt(vec2(0.,-1.5));
  // Flat stock follows connected colour regions. Keep tiny foliage cutouts clear.
  vec3 sum=c*2.; float weights=2.;
  for (int i=0;i<4;i++) {
    vec3 neighbor=i==0 ? left : i==1 ? right : i==2 ? up : down;
    vec3 diff=neighbor-c;
    float w=1./(1.+80.*dot(diff,diff));
    sum+=neighbor*w; weights+=w;
  }
  vec3 face=sum/weights;
  float light=value(face);
  float steps=light*8.;
  float tone=mix(light,(floor(steps)+smoothstep(.34,.66,fract(steps)))/8.,.80);
  // Blue-green shadow stock, kraft midtones and an ivory cut edge.
  vec3 stock=mix(vec3(.070,.107,.137),vec3(.98,.93,.82),tone);
  stock+=(face-light)*1.09;
  // Sample upstream from each cut. A narrow edge catches the light on
  // the card itself; its silhouette shades the sheet immediately behind it.
  vec2 toward=paperLight.xy-(vUV*2.-1.)*paperLight.z;
  toward.x*=pixel.y/pixel.x;
  toward/=max(.12,length(toward));
  vec3 bevel=sampleAt(toward*1.15);
  vec3 occluder=sampleAt(toward*3.8);
  float contact=smoothstep(.04,.23,value(c-occluder));
  float lip=smoothstep(.03,.20,value(bevel-c));
  float relief=paperLight.w;
  stock*=1.-relief*contact*vec3(.36,.32,.29);
  vec3 fibre=vec3(1.,.91,.74)*(.20+.82*value(bevel));
  stock=mix(stock,max(stock,fibre),lip*relief*.54);
  float tooth=grain((vUV/pixel)*vec2(.50,.29));
  stock+=(tooth-.5)*.014;
  gl_FragColor=vec4(clamp(stock,0.,1.),1.);
}`;

export const clayFinish = page + `
void main() {
  vec3 c=sampleAt(vec2(0.));
  vec3 sum=c*2.;
  vec3 surround=vec3(0.);
  float weight=2.;
  // Knead small colour variations into one body of clay without shrinking silhouettes.
  for (int i=0;i<8;i++) {
    float angle=float(i)*.785398;
    vec3 n=sampleAt(vec2(cos(angle),sin(angle))*2.1);
    surround+=n;
    vec3 delta=n-c;
    float w=1./(1.+56.*dot(delta,delta));
    sum+=w*n;
    weight+=w;
  }
  vec3 body=sum/weight;
  float light=value(body);
  float green=smoothstep(.008,.115,body.g-body.r);
  vec3 tint=mix(vec3(1.035,.976,.922),vec3(.85,1.04,.95),green);
  vec3 paste=mix(vec3(light),body,.77)*tint;
  // Roll bright pinpoints into broad, matte highlights. Preserve night shadows.
  paste=mix(paste,vec3(.95,.88,.79),.065+.21*smoothstep(.70,.96,light));
  // Darken contact creases evenly. The real window or lamp supplies the
  // directional highlight on the pressed relief as the camera moves.
  float cavity=max(0.,value(surround*.125-c));
  paste*=1.-min(.16,cavity*.58);
  gl_FragColor=vec4(clamp(paste,0.,1.),1.);
}`;

export const engravingFinish = page + `
float cut(float phase,float width) {
  float distanceToLine=abs(fract(phase)-.5);
  return 1.-smoothstep(width-.065,width+.065,distanceToLine);
}
void main() {
  vec2 p=vUV/pixel;
  vec4 sampleColor=texture2D(textureSampler,vUV);
  vec3 c=sampleColor.rgb;
  float light=value(c),shade=clamp(1.-pow(light,.67),0.,1.);
  vec2 slope=vec2(value(sampleAt(vec2(2.,0.))-sampleAt(vec2(-2.,0.))),
                  value(sampleAt(vec2(0.,2.))-sampleAt(vec2(0.,-2.))));
  float tooth=grain(p*.53);
  // Successive passes of the burin deepen shadows. A slow bend keeps long
  // strokes on the desk from forming a rigid halftone grid.
  float bend=.34*sin(p.x*.017+p.y*.012)+.90*light;
  float first=cut(dot(p,vec2(.119,.194))+bend,.06+.13*shade);
  float crosscut=cut(dot(p,vec2(-.163,.098))-.65*bend,.06+.11*shade);
  float fine=cut(dot(p,vec2(.048,.255))+.5*bend,.08);
  float ink=first*smoothstep(.08,.57,shade);
  ink=max(ink,crosscut*smoothstep(.45,.92,shade));
  ink=max(ink,fine*smoothstep(.79,.99,shade)*.67);
  // Ordinary opaque pixels have alpha 1. On engraved stock [0,.5] carries
  // the coverage of the cuts. Smooth the transition at glass and silhouette edges.
  float plate=sampleColor.a;
  ink=mix(clamp(1.-2.*plate,0.,1.),ink,smoothstep(.52,.94,plate));
  float outline=smoothstep(.035,.31,length(slope));
  ink=max(ink,outline*(.42+.48*shade));
  vec3 paper=vec3(.966,.927,.823)*(.99+.031*tooth);
  vec3 umber=vec3(.165,.118,.103);
  // Hand-colour the pink veins while leaving orange clay and the desk in umber.
  float carmine=smoothstep(.035,.14,c.r-c.g)*smoothstep(-.015,.065,c.b-c.g);
  paper=mix(paper,vec3(.79,.49,.48),carmine*.73);
  vec3 ground=mix(paper,umber,.025+.40*shade*shade);
  gl_FragColor=vec4(mix(ground,umber,clamp(ink*.94,0.,1.)),1.);
}`;

export const cyanotypeFinish = page + `
void main() {
  vec4 source=texture2D(textureSampler,vUV);
  vec3 c=source.rgb;
  float light=value(c);
  // Keep the moss and the reflected garden in the bath's middle blues.
  // Only material in contact with the paper leaves a full botanical reserve.
  float green=smoothstep(.016,.16,c.g-min(c.r,c.b))*
              smoothstep(-.012,.058,c.g-c.r);
  float edge=length(vec2(value(sampleAt(vec2(1.,0.))-sampleAt(vec2(-1.,0.))),
                         value(sampleAt(vec2(0.,1.))-sampleAt(vec2(0.,-1.)))));
  float reserve=.055+.62*pow(light,1.47)+green*(.20+.22*light);
  reserve+=.17*smoothstep(.78,.98,light);
  // The painted clay animals retain a light impression inside the blue shadows.
  reserve+=.19*smoothstep(.08,.40,c.r-c.b)*smoothstep(.04,.26,c.r-c.g);
  reserve+=.12*smoothstep(.07,.47,edge);
  float tissue=clamp((.48-source.a)/.40,0.,1.);
  float contact=.24+.55*tissue+.24*smoothstep(.11,.73,light);
  float leaf=1.-smoothstep(.49,.85,source.a);
  reserve=mix(reserve,contact,leaf);
  vec2 p=vUV/pixel;
  float tooth=grain(p*vec2(.48,.65))-.5;
  float wash=grain(p*.028)-.5;
  reserve+=.025*tooth+.021*wash;
  vec3 prussian=vec3(.028,.095,.225), blue=vec3(.13,.38,.59);
  vec3 ink=mix(prussian,blue,smoothstep(.03,.57,reserve));
  vec3 paper=vec3(.954,.966,.927)+.014*tooth;
  vec3 printColor=mix(ink,paper,smoothstep(.43,.95,reserve));
  gl_FragColor=vec4(printColor,1.);
}`;
