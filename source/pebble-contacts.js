import {Constants,RawTexture,Texture,Vector3} from '@babylonjs/core';

// Top-down occlusion of the soil, sampled in jar coordinates. Each settled
// pebble owns a small, reversible stamp; overlapping contacts add together.
const size=512;
export const contactExtent=1.34;
const step=2*contactExtent/size;
const cell=x=>Math.max(0,Math.min(size-1,Math.floor((x+contactExtent)/step)));

export class PebbleContacts {
  constructor(scene,heightAt) {
    this.heightAt=heightAt;
    this.stamps=new Map();
    this.sum=new Uint32Array(size*size);
    this.pixels=new Uint8Array(size*size);
    this.texture=RawTexture.CreateRTexture(this.pixels,size,size,scene,false,false,
      Texture.BILINEAR_SAMPLINGMODE,Constants.TEXTURETYPE_UNSIGNED_BYTE);
    this.texture.wrapU=this.texture.wrapV=Texture.CLAMP_ADDRESSMODE;
    this.texture.gammaSpace=false;
    this.dirty=false;
    this.scene=scene;
    this.observer=scene.onBeforeRenderObservable.add(()=>{
      if (!this.dirty) return;
      this.texture.update(this.pixels);
      this.dirty=false;
    });
  }
  add(mesh,radii) {
    this.remove(mesh);
    const {x,z}=mesh.position, reach=1.40*Math.max(...radii);
    const left=cell(x-reach),right=cell(x+reach),top=cell(z-reach),bottom=cell(z+reach);
    const width=right-left+1,height=bottom-top+1;
    const stamp={left,top,width,values:new Uint8Array(width*height)};
    const inverse=mesh.computeWorldMatrix(true).clone().invert();
    const p=new Vector3();
    for (let j=0;j<height;j++) for (let i=0;i<width;i++) {
      const u=(left+i+.5)*step-contactExtent,v=(top+j+.5)*step-contactExtent;
      p.set(u,this.heightAt(u,v),v);
      Vector3.TransformCoordinatesToRef(p,inverse,p);
      // A worn ellipsoid approximates the stone. Evaluating it at the actual
      // ground height keeps the shadow close to the buried side on a slope.
      const distance=Math.hypot(p.x/radii[0],p.y/radii[1],p.z/radii[2]);
      const shade=Math.max(0,Math.min(1,(1.30-distance)/.55));
      stamp.values[j*width+i]=Math.round(255*shade*shade*(3-2*shade));
    }
    this.stamps.set(mesh,stamp);
    this.apply(stamp,1);
  }
  remove(mesh) {
    const stamp=this.stamps.get(mesh);
    if (stamp) {
      this.apply(stamp,-1);
      this.stamps.delete(mesh);
    }
  }
  apply({left,top,width,values},sign) {
    for (let start=0,row=top;start<values.length;start+=width,row++) {
      const offset=row*size+left;
      for (let i=0;i<width;i++) {
        this.sum[offset+i]+=sign*values[start+i];
        this.pixels[offset+i]=Math.min(255,this.sum[offset+i]);
      }
    }
    this.dirty=true;
  }
  dispose() {
    this.scene.onBeforeRenderObservable.remove(this.observer);
    this.texture.dispose();
    this.stamps.clear();
  }
}
