import { Color3, Mesh, MeshBuilder, StandardMaterial, Texture, TransformNode, Vector3, Vector4 } from '@babylonjs/core';

import { createRainGlazing } from './rain-glazing.js';

// One fixed casement behind the table. Keep the opening in local XY so a
// weather material can use continuous pane UVs behind the frame.
export async function createMorningWindow(scene, camera) {
  const root = new TransformNode('Morning casement', scene);
  root.position.set(-.78, 0, -3.45);
  root.rotation.y = .24;

  function paint(name, color) {
    const material = new StandardMaterial(name, scene);
    const tint = Color3.FromHexString(color);
    material.diffuseColor = tint.scale(.34);
    material.emissiveColor = tint.scale(.56);
    material.specularColor = Color3.Black();
    return material;
  }
  const plaster = paint('Warm window reveal', '#b7b3aa');
  const timber = paint('Painted sash', '#c1bdb2');
  const pieces = new Map();
  function rail(material, x, y, z, width, height, depth) {
    const mesh = MeshBuilder.CreateBox('Joinery', {width, height, depth}, scene);
    mesh.position.set(x,y,z);
    if (!pieces.has(material)) pieces.set(material, []);
    pieces.get(material).push(mesh);
  }
  const width = 7.8, height = 3.65, bottom = .38, mid = bottom + height/2;
  // A narrow side light leaves a single uninterrupted pane behind the plants.
  for (const side of [-1,1]) {
    rail(plaster, side*(width/2+3), mid, -.10, 6, 10, .33);
    rail(timber, side*width/2, mid, .035, .11, height, .16);
  }
  rail(plaster, 0, bottom-.40, -.10, width, .80, .33);
  rail(plaster, 0, bottom+height+1.5, -.10, width, 3, .33);
  rail(timber, 0, bottom+height, .035, width+.11, .11, .16);
  rail(timber, 0, bottom, .075, width+.17, .085, .28);
  const stileX = -width*.22;
  const stileWidth = .068;
  rail(timber, stileX, mid, 0, stileWidth, height, .105);

  const meshes = [];
  for (const [material, parts] of pieces) {
    const merged = Mesh.MergeMeshes(parts, true);
    merged.name = material.name;
    merged.material = material;
    merged.receiveShadows = true;
    meshes.push(merged);
  }
  function panel(name, material, z) {
    const mesh = MeshBuilder.CreatePlane(name, {width, height}, scene);
    mesh.position.set(0, mid, z);
    mesh.rotation.y = Math.PI;
    mesh.material = material;
    meshes.push(mesh);
    return mesh;
  }
  const view = new StandardMaterial('Soft morning garden', scene);
  view.disableLighting = true;
  const photo = new Texture('data:image/jpeg;base64,' + document.getElementById('window-view').textContent, scene);
  photo.wrapU = photo.wrapV = Texture.CLAMP_ADDRESSMODE;
  view.diffuseTexture = photo;
  view.emissiveColor = Color3.White();
  panel('Garden beyond window', view, -.115);

  const glass = new StandardMaterial('Window glazing', scene);
  glass.diffuseColor = new Color3(.74,.84,.82);
  glass.specularColor = Color3.Black();
  glass.alpha = .055;
  const pane = panel('Window glass', glass, -.08);
  pane.alphaIndex = -1;
  const rain = await createRainGlazing(scene, photo);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  for (const mesh of meshes) {
    mesh.parent = root;
    mesh.isPickable = false;
  }
  // An orbit can take the eye outside the room. Hide its cutaway wall
  // before it can sit between the camera and the terrarium.
  const inward = new Vector3(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
  const distanceFromWall = (x,z) => (x-root.position.x)*inward.x+(z-root.position.z)*inward.z;
  scene.onBeforeRenderObservable.add(() => {
    const distance = distanceFromWall(camera.position.x,camera.position.z);
    root.setEnabled(distance > .32);
    if (root.isEnabled() && pane.material !== glass && !reducedMotion.matches) {
      rain.advance(scene.getEngine().getDeltaTime() / 1000);
    }
  });
  const frameWorld = root.computeWorldMatrix(true);
  const fromWindow = (x,y) => Vector3.TransformCoordinates(new Vector3(x,y,0),frameWorld);
  return {
    meshes,distanceFromWall,
    reflection:{inverse:frameWorld.clone().invert(),opening:new Vector4(width,height,bottom,stileX),stileWidth,photo},
    lightEntry: fromWindow(-width*.18, bottom+height*.92),
    // Back-project the desk onto the two clear openings. A widening sample
    // footprint softens the narrow stile as its distance from the desk grows.
    tabletopDaylight(direction) {
      const localRay = Vector3.TransformNormal(direction, frameWorld.clone().invert());
      const across = new Vector3(inward.z,0,-inward.x);
      function coverage(p, low, high, radius) {
        return Math.max(0, Math.min(high,p+radius)-Math.max(low,p-radius))/(2*radius);
      }
      return (x,z) => {
        const dx=x-root.position.x, dz=z-root.position.z;
        const travel=(dx*inward.x+dz*inward.z)/localRay.z;
        if (travel < 0) return 0;
        const u=dx*across.x+dz*across.z-travel*localRay.x, v=-travel*localRay.y;
        const blur=.028+.055*travel;
        const panes=coverage(u,-width/2+.055,stileX-stileWidth/2,blur)
          + coverage(u,stileX+stileWidth/2,width/2-.055,blur);
        return panes*coverage(v,bottom+.043,bottom+height-.055,blur);
      };
    },
    setLighting(mode) {
      const raining=mode==='rain', night=mode==='night';
      view.emissiveColor.set(night ? .085 : 1,night ? .125 : 1,night ? .19 : 1);
      pane.material = raining ? rain.wetMaterial() : glass;
      // The painted reveal receives only a weak bounce from the overcast window.
      for (const material of pieces.keys()) {
        material.diffuseColor.scaleToRef((night ? .095 : raining ? .185 : .56) / .34, material.emissiveColor);
      }
    },
  };
}
