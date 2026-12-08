import {Constants,MeshBuilder,RawTexture,Ray,ShaderMaterial,Texture,Vector3} from '@babylonjs/core';

// A small spatial index shared by all sun rays. Trace the rendered triangles,
// including the tilted mouth and its rolled lip, with their smooth normals.
function indexFaces(faces) {
  const low=new Vector3(Infinity,Infinity,Infinity), high=low.negate();
  for (const f of faces) {
    low.minimizeInPlace(f.low);
    high.maximizeInPlace(f.high);
  }
  if (faces.length<=10) return {low,high,faces};
  const span=high.subtract(low);
  const axis=span.x>span.y && span.x>span.z ? 'x' : span.y>span.z ? 'y' : 'z';
  const split=low[axis]+high[axis], left=[], right=[];
  for (const f of faces) (f.low[axis]+f.high[axis]<split ? left : right).push(f);
  if (!left.length || !right.length) {
    // Long triangles on the straight jar can share a whole vertical span.
    const middle=faces.length>>1;
    return {low,high,left:indexFaces(faces.slice(0,middle)),right:indexFaces(faces.slice(middle))};
  }
  return {low,high,left:indexFaces(left),right:indexFaces(right)};
}

function face(a,b,c,na,nb,nc) {
  return {a,b,c,na,nb,nc,low:Vector3.Minimize(a,b).minimizeInPlace(c),high:Vector3.Maximize(a,b).maximizeInPlace(c)};
}

function shellIndex(meshes) {
  const faces=[];
  for (const mesh of meshes) {
    const positions=mesh.getVerticesData('position'), normals=mesh.getVerticesData('normal'), indices=mesh.getIndices();
    const p=[],n=[];
    for (let i=0;i<positions.length;i+=3) {
      p.push(Vector3.FromArray(positions,i));
      n.push(Vector3.FromArray(normals,i));
    }
    for (let i=0;i<indices.length;i+=3) {
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      const triangle=face(p[a],p[b],p[c],n[a],n[b],n[c]);
      triangle.mesh=mesh;
      faces.push(triangle);
    }
  }
  return indexFaces(faces);
}

function soilIndex(heightAt) {
  const faces=[], sides=48, rings=8;
  let previous=Array(sides).fill(new Vector3(0,heightAt(0,0),0));
  // Include the outside of the opaque bed down to the drainage course.
  for (let ring=1;ring<=rings+1;ring++) {
    const rim=Array.from({length:sides},(_,i)=>{
      const r=1.32*Math.min(ring,rings)/rings, a=i*2*Math.PI/sides;
      const x=r*Math.cos(a), z=r*Math.sin(a);
      return new Vector3(x,ring>rings ? 0 : heightAt(x,z),z);
    });
    for (let i=0;i<sides;i++) {
      const j=(i+1)%sides;
      faces.push(face(previous[i],rim[i],rim[j]));
      if (ring>1) faces.push(face(previous[i],rim[j],previous[j]));
    }
    previous=rim;
  }
  return indexFaces(faces);
}

function nearest(node,ray,hit) {
  if (!ray.intersectsBoxMinMax(node.low,node.high)) return;
  if (node.faces) {
    for (const f of node.faces) {
      const h=ray.intersectsTriangle(f.a,f.b,f.c);
      if (h && h.distance>.00003 && h.distance<ray.length) {
        ray.length=h.distance;
        hit.face=f;
        hit.u=h.bu;
        hit.v=h.bv;
      }
    }
  } else {
    nearest(node.left,ray,hit);
    nearest(node.right,ray,hit);
  }
}

// Clip a beam to the occupied part of the cork. Its chipped edges are
// smaller than a texel of the table receiver.
function clipStopper(ray,cork) {
  const {origin:o,direction:d}=ray;
  const x=o.x-cork.x,z=o.z-cork.z;
  let near=0,far=ray.length;
  if (Math.abs(d.y)>1e-8) {
    const a=(cork.low-o.y)/d.y,b=(cork.high-o.y)/d.y;
    near=Math.max(near,Math.min(a,b));
    far=Math.min(far,Math.max(a,b));
  } else if (o.y<cork.low || o.y>cork.high) return false;
  const a=d.x*d.x+d.z*d.z,b=x*d.x+z*d.z,c=x*x+z*z-cork.radius**2;
  if (a>1e-10) {
    const disc=b*b-a*c;
    if (disc<0) return false;
    near=Math.max(near,(-b-Math.sqrt(disc))/a);
    far=Math.min(far,(-b+Math.sqrt(disc))/a);
  } else if (c>0) return false;
  if (far<near || far<.00003) return false;
  ray.length=near;
  return true;
}

// Stratify nearby beams across the emitting disk. The finite lamp softens a
// caustic more as it travels farther from the glass, without tracing extra rays.
function diffuserSamples(center,axis,radius) {
  const along=Vector3.Cross(axis,Math.abs(axis.y)<.95 ? Vector3.Up() : Vector3.Right()).normalize();
  const across=Vector3.Cross(axis,along);
  return Array.from({length:8},(_,i)=>{
    const r=radius*Math.sqrt((i+.5)/8),angle=i*2.39996323;
    return center.add(along.scale(r*Math.cos(angle))).addInPlace(across.scale(r*Math.sin(angle)));
  });
}

// The table already receives direct sun and contact shadows. Accumulate the
// difference between the refracted landing point and the straight-through one.
const extent=7.6, etaGlass=1.46;
function lightMap(shell,bed,cork,light,resolution,center,spot) {
  const energy=new Float32Array(resolution*resolution);
  const pixel=extent/resolution;
  const {x:centerX,z:centerZ}=center;
  const ray=new Ray(Vector3.Zero(),Vector3.Zero());
  const hit={}, normal=Vector3.Zero();
  const sampleStep=pixel/2;
  const top=Math.max(shell.high.y,cork?.high ?? 0)+.01;
  // Project the bounds into the sun's footprint; unperturbed rays outside
  // this rectangle cannot hit any glass.
  const dx=-light.x*top/light.y, dz=-light.z*top/light.y;
  // Rays diverge from the lamp and can hit both sides of a high slanted rim.
  const reach=extent/2+.40;
  const x0=spot ? centerX-reach : shell.low.x+Math.min(0,dx);
  const x1=spot ? centerX+reach : shell.high.x+Math.max(0,dx);
  const z0=spot ? centerZ-reach : shell.low.z+Math.min(0,dz);
  const z1=spot ? centerZ+reach : shell.high.z+Math.max(0,dz);
  function splat(x,z,flux) {
    const u=(x-centerX)/pixel+resolution/2-.5, v=(z-centerZ)/pixel+resolution/2-.5;
    const i=Math.floor(u), j=Math.floor(v);
    if (i<0 || j<0 || i+1>=resolution || j+1>=resolution) return;
    const k=j*resolution+i, fu=u-i, fv=v-j;
    energy[k]+=flux*(1-fu)*(1-fv);
    energy[k+1]+=flux*fu*(1-fv);
    energy[k+resolution]+=flux*(1-fu)*fv;
    energy[k+resolution+1]+=flux*fu*fv;
  }
  function trace(x,z,sample) {
    let incident=.25;
    if (spot) {
      ray.origin.copyFrom(spot.samples[sample]);
      const o=ray.origin,d=ray.direction.set(x-o.x,-o.y,z-o.z);
      const r2=d.lengthSquared();
      if (r2>spot.rangeSquared) return;
      d.scaleInPlace(1/Math.sqrt(r2));
      const cone=Math.min(1,Math.max(0,(Vector3.Dot(d,spot.axis)-spot.outer)/(spot.inner-spot.outer)));
      incident*=Math.min(1.5,spot.intensity*(-d.y)/r2)*cone*cone;
      if (incident<.001 || !ray.intersectsBoxMinMax(shell.low,shell.high)) return;
    } else {
      ray.origin.set(x-dx,top,z-dz);
      ray.direction.copyFrom(light);
    }
    let flux=incident;
    for (let bounce=0;bounce<12;bounce++) {
      const d=ray.direction, o=ray.origin;
      ray.length=d.y<0 ? -o.y/d.y : Infinity;
      hit.face=null;
      if (bed) nearest(bed,ray,hit);
      const blockedByCork=cork && clipStopper(ray,cork);
      const blocked=blockedByCork || Boolean(hit.face);
      hit.face=null;
      nearest(shell,ray,hit);
      const f=hit.face;
      if (!f) {
        if (bounce && !blocked && d.y<-1e-6) splat(o.x+ray.length*d.x,o.z+ray.length*d.z,flux);
        return;
      }
      if (!bounce && !blocked) splat(x,z,-incident);
      const u=hit.u,v=hit.v,w=1-u-v;
      normal.set(u*f.na.x+v*f.nb.x+w*f.nc.x,u*f.na.y+v*f.nb.y+w*f.nc.y,u*f.na.z+v*f.nb.z+w*f.nc.z).normalize();
      const dot=Vector3.Dot(d,normal);
      const eta=dot<0 ? 1/etaGlass : etaGlass;
      if (dot>0) normal.negateInPlace();
      const cos=Math.min(1,Math.abs(dot)), k=1-eta*eta*(1-cos*cos);
      const distance=ray.length;
      o.set(o.x+distance*d.x,o.y+distance*d.y,o.z+distance*d.z);
      if (k<0) {
        d.set(d.x+2*cos*normal.x,d.y+2*cos*normal.y,d.z+2*cos*normal.z);
      } else {
        const bend=eta*cos-Math.sqrt(k);
        d.set(eta*d.x+bend*normal.x,eta*d.y+bend*normal.y,eta*d.z+bend*normal.z);
        flux*=.965*(1-(1-cos)**5);
      }
      if (flux<.003) return;
      o.set(o.x+.00005*d.x,o.y+.00005*d.y,o.z+.00005*d.z);
    }
  }
  // Spread the beam over a small finite footprint before extracting its
  // excess irradiance. This suppresses sampling noise around the fine rim.
  function finish() {
    const pixels=new Uint8Array(energy.length).fill(128);
    for (let j=2;j<resolution-2;j++) for (let i=2;i<resolution-2;i++) {
      const x=centerX+(i+.5-resolution/2)*pixel,z=centerZ+(j+.5-resolution/2)*pixel;
      if (bed && x*x+z*z<1.32**2) continue;
      let sum=0;
      for (let v=-2;v<=2;v++) for (let u=-2;u<=2;u++)
        sum+=energy[(j+v)*resolution+i+u]*(3-Math.abs(v))*(3-Math.abs(u));
      const net=sum/81;
      const contrast=Math.max(0,Math.abs(net)-.018);
      const response=net>=0 ? 1-Math.exp(-3.8*contrast) : -Math.min(1,contrast);
      const fade=Math.min(1,(i-2)/5,(j-2)/5,(resolution-3-i)/5,(resolution-3-j)/5);
      pixels[j*resolution+i]=Math.round(128+127*fade*response);
    }
    return pixels;
  }
  let row=0;
  return {step(deadline) {
    do {
      const z=z0+(row+.5)*sampleStep;
      if (z>z1) return finish();
      let sample=(3*row)%8;
      for (let x=x0+(.25+.5*(row%2))*sampleStep;x<x1;x+=sampleStep) {
        trace(x,z,sample);
        sample=(sample+5)%8;
      }
      row++;
    } while (performance.now()<deadline);
    return null;
  }};
}

export function createTabletopCaustic(scene,sunlight,meshes,resolution) {
  const pocket=MeshBuilder.CreateGround('Tabletop glass caustic',{width:extent,height:extent},scene);
  pocket.position.y=.006;
  pocket.isPickable=false;
  pocket.alphaIndex=.5;
  pocket.isVisible=false;
  const createTexture=scene.getEngine().webGLVersion>1 ? RawTexture.CreateRTexture : RawTexture.CreateLuminanceTexture;
  const texture=createTexture(new Uint8Array(resolution*resolution).fill(128),resolution,resolution,scene,false,false,Texture.BILINEAR_SAMPLINGMODE,Constants.TEXTURETYPE_UNSIGNED_BYTE);
  texture.name='Tabletop irradiance';
  texture.gammaSpace=false;
  texture.wrapU=texture.wrapV=Texture.CLAMP_ADDRESSMODE;
  const mat=new ShaderMaterial('Refracted tabletop light',scene,{
    vertexSource:`precision highp float;attribute vec3 position;uniform mat4 worldViewProjection;varying vec2 at;
      void main(){at=position.xz/${extent.toFixed(1)}+.5;gl_Position=worldViewProjection*vec4(position,1.);}`,
    fragmentSource:`precision highp float;varying vec2 at;uniform sampler2D irradiance;uniform float lamplight;
      void main(){
        float light=(texture2D(irradiance,at).r*255.-128.)/127.;
        vec3 color=light>0. ? mix(vec3(1.54,1.41,1.18),vec3(1.,.72,.43),lamplight) : mix(vec3(.22,.20,.17),vec3(.025,.016,.01),lamplight);
        gl_FragColor=vec4(color,light>0. ? .67*light : -.19*light);
      }`,
  },{attributes:['position'],uniforms:['worldViewProjection','lamplight'],samplers:['irradiance'],needAlphaBlending:true});
  mat.disableDepthWrite=true;
  mat.alphaMode=Constants.ALPHA_COMBINE;
  mat.setTexture('irradiance',texture);
  pocket.material=mat;
  const fallback=new Vector3(.45,-.62,.65).normalize(), lastLight=Vector3.Zero();
  const maps=new Map();
  const lastEmitter=Vector3.Zero(),lastAxis=Vector3.Zero();
  let wasLamplit=false;

  let shell,bed,job,vessel='open',dirty=true;
  let heightAt=null,cork=null,corkKey='';
  function invalidate() { dirty=true; pocket.isVisible=false; }
  const radialRay=new Ray(Vector3.Zero(),Vector3.Zero());
  return {pocket,
    radiusAtMesh(mesh,x,z,y) {
      const r=Math.hypot(x,z);
      if (!r) return null;
      shell??=shellIndex(meshes);
      radialRay.origin.set(0,y,0);
      radialRay.direction.set(x/r,0,z/r);
      radialRay.length=3;
      const hit={};
      nearest(shell,radialRay,hit);
      return hit.face?.mesh===mesh ? radialRay.length : null;
    },
    setBed(surface) {
      heightAt=surface;
      bed=null;
      maps.clear();
      invalidate();
    },
    setStopper(mesh) {
      let next=null;
      if (mesh) {
        mesh.computeWorldMatrix(true);
        const {minimumWorld:lo,maximumWorld:hi}=mesh.getBoundingInfo().boundingBox;
        next={x:(lo.x+hi.x)/2,z:(lo.z+hi.z)/2,radius:(hi.x-lo.x)/2,low:lo.y,high:hi.y};
      }
      const key=next ? Object.values(next).join(',') : '';
      if (key===corkKey) return;
      cork=next;
      corkKey=key;
      invalidate();
    },
    reshape(type) { vessel=type;shell=null;invalidate(); },
    update(emitter) {
      const lamp=emitter?.light;
      const light=sunlight?.direction ?? fallback;
      if (lamp) lamp.computeTransformedInformation();
      const origin=lamp?.getAbsolutePosition();
      const axis=lamp && (lamp.transformedDirection ?? lamp.direction);
      const sunMoved=!lastLight.equalsWithEpsilon(light,.0001);
      const lampMoved=lamp && (!lastEmitter.equalsWithEpsilon(origin,.0001) || !lastAxis.equalsWithEpsilon(axis,.0001));
      if (sunMoved) {
        maps.clear();
        lastLight.copyFrom(light);
      }
      if (dirty || (sunMoved && !lamp) || lampMoved || wasLamplit!==Boolean(lamp)) {
        wasLamplit=Boolean(lamp);
        mat.setFloat('lamplight',lamp ? 1 : 0);
        dirty=false;
        job=null;
        pocket.isVisible=false;
        let spot;
        if (lamp) {
          lastEmitter.copyFrom(origin);
          lastAxis.copyFrom(axis);
          spot={origin:origin.clone(),axis:axis.normalizeToNew(),inner:Math.cos(lamp.innerAngle/2),
            outer:Math.cos(lamp.angle/2),intensity:lamp.intensity*.45,rangeSquared:lamp.range**2,
            samples:diffuserSamples(origin,axis,emitter.diffuserRadius)};
        }
        const direction=spot ? spot.origin.negate().normalize() : light.normalizeToNew();
        if (direction.y>=-.10) return;
        pocket.position.x=direction.x*.8;
        pocket.position.z=direction.z*.8;
        const key=vessel+corkKey;
        if (!spot && maps.has(key)) {
          texture.update(maps.get(key));
          pocket.isVisible=true;
          return;
        }
        shell??=shellIndex(meshes);
        if (heightAt && !bed) bed=soilIndex(heightAt);
        job=lightMap(shell,bed,cork,direction,resolution,pocket.position,spot);
      }
      if (!job) return;
      const pixels=job.step(performance.now()+5);
      if (pixels) {
        if (!wasLamplit) maps.set(vessel+corkKey,pixels);
        texture.update(pixels);
        pocket.isVisible=true;
        job=null;
      }
    }};
}
