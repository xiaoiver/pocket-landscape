// Project a world-space reflected ray onto the two openings of the desk window.
export const casementProjection = `
uniform mat4 windowInverse;
uniform vec4 opening;
uniform float stileWidth;
vec3 casementPoint(vec3 point) { return (windowInverse*vec4(point,1.)).xyz; }
float projectCasement(vec3 p,vec3 bounce,out vec2 uv,float blur) {
  vec3 r=(windowInverse*vec4(bounce,0.)).xyz;
  float t=-p.z/min(r.z,-.0001);
  vec2 hit=p.xy+t*r.xy;
  uv=vec2(.5-hit.x/opening.x,(hit.y-opening.z)/opening.y);
  float border=min(min(opening.x*.5-abs(hit.x),hit.y-opening.z),opening.z+opening.y-hit.y);
  return step(r.z,-.0001)*step(0.,t)*smoothstep(.04-blur,.10+blur,border)
      *smoothstep(stileWidth*.45-blur*.40,stileWidth*.70+.015+blur*.40,abs(hit.x-opening.w));
}
float projectCasement(vec3 p,vec3 bounce,out vec2 uv) {
  return projectCasement(p,bounce,uv,0.);
}`;

export function bindCasement(target,win) {
  target.setMatrix('windowInverse',win.inverse);
  target.setVector4('opening',win.opening);
  target.setFloat('stileWidth',win.stileWidth);
}
