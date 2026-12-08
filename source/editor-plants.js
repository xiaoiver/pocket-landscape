import {createStaghornContact} from './staghorn-contact.js';
import {Matrix, Mesh, Vector3, VertexBuffer, VertexData} from '@babylonjs/core';
import {prepareFoliage} from './foliage.js';
import {enableLeafPicking} from './leaf-picking.js';
import {glassInnerRadiusAt, vesselWalls} from './glass.js';
import {createTrailingMossTemplate,settleTrailingMoss} from './trailing-moss.js';
import {createMushroomTemplate} from './woodland-mushrooms.js';
import {createStaghornFern} from './staghorn-fern.js';
import {settleRockFern,staghornMountFrame,validRockMount} from './staghorn-mount.js';

const varieties = {
  fern: {name:'Fern 02 · B', height:.77},
  fernC: {name:'Fern 02 · C', height:.72},
  staghorn: {height:.65},
  canopy: {parts:['Canopy 0','Canopy 1','Canopy 2','Canopy 3'], height:.94},
  ivory: {parts:['Fittonia · ivory','Petioles'], height:.57},
  rose: {parts:['Fittonia · rose','Petioles'], height:.49},
  fittonia: {name:'Pink Angel Fittonia · harenil', height:.46},
};
export const basePlantNames = [...new Set(Object.values(varieties).flatMap(v => v.parts ?? []))];
export const canMountPlant = kind => kind==='staghorn' || kind==='trailing-moss';
export const isPlantTool = kind => kind==='trailing-moss' || kind==='mushrooms' || Object.hasOwn(varieties,kind);
export const maxPlants = 16;

export function readPlants(saved) {
  if (!Array.isArray(saved)) return [];
  return saved.filter(p => p && isPlantTool(p.kind) &&
    Number.isFinite(p.x) && Number.isFinite(p.z) && Math.hypot(p.x,p.z)<=1.33 &&
    Number.isFinite(p.yaw)).slice(0,maxPlants).map(p=>{
      if (!p.mount || (canMountPlant(p.kind) && validRockMount(p.mount))) return p;
      const {mount,...groundPlant}=p;
      return groundPlant;
    });
}

// The model stores both fittonias' stems in one mesh. The gap between the
// rose clump and the two ivory clumps lies at x=.53 in its baked coordinates.
function fittoniaStems(source, kind) {
  const stems = new Mesh(kind+' stems',source.getScene());
  const original = VertexData.ExtractFromMesh(source);
  const data = new VertexData();
  data.positions = []; data.normals = []; data.uvs = []; data.indices = [];
  const remap = new Map();
  for (const index of original.indices) {
    const offset = index*3;
    if ((original.positions[offset]<.53) !== (kind==='rose')) continue;
    if (!remap.has(index)) {
      remap.set(index,remap.size);
      data.positions.push(...original.positions.slice(offset,offset+3));
      data.normals.push(...original.normals.slice(offset,offset+3));
      data.uvs.push(0,0);
    }
    data.indices.push(remap.get(index));
  }
  data.applyToMesh(stems);
  stems.material = source.material;
  stems.sideOrientation = source.sideOrientation;
  return stems;
}

export function createEditorPlants(scene, {foliage,staghorn,rocks,gradedFronds,contactMossMaterial}, glass, shadows, heightAt, vessel, saved, useCopies=false) {
  const templates = new Map(), planted = new Map(), atlases = new Map();
  const byName = new Map(foliage.map(mesh => [mesh.name,mesh]));
  if (!useCopies) {
    for (const mesh of foliage) mesh.setEnabled(false);
    prepareFoliage(scene,foliage);
  }
  for (const [kind, variety] of Object.entries(varieties)) {
    let mesh;
    if (kind==='staghorn') {
      mesh=staghorn ?? createStaghornFern(scene);
      prepareFoliage(scene,[mesh],{gradedFronds});
    } else if (variety.parts) {
      const parts = variety.parts.map(name => byName.get(name));
      let stems;
      if (variety.parts.includes('Petioles')) {
        stems = fittoniaStems(byName.get('Petioles'),kind);
        parts[parts.indexOf(byName.get('Petioles'))] = stems;
      }
      mesh = Mesh.MergeMeshes(parts,false,true,undefined,false,true);
      stems?.dispose();
    } else {
      const source = byName.get(variety.name);
      mesh = useCopies ? source.clone(kind+' planting template',null,true) : source;
      if (useCopies) mesh.makeGeometryUnique();
    }
    mesh.name = kind+' planting template';
    mesh.setEnabled(false);
    mesh.parent = null;
    mesh.position.setAll(0);
    mesh.scaling.setAll(1);
    mesh.geometry.useBoundingInfoFromGeometry = false;
    mesh.refreshBoundingInfo();
    // Specimens are baked into landscape coordinates. Recenter at the stems
    // near the soil line so turning the plant keeps its roots in place.
    const {minimum,maximum} = mesh.getBoundingInfo().boundingBox;
    const height = maximum.y-minimum.y, rootY = minimum.y + height*.04;
    const vertices = mesh.getVerticesData(VertexBuffer.PositionKind);
    let rootX = 0, rootZ = 0, count = 0;
    for (let i=0; i<vertices.length; i+=3) {
      if (vertices[i+1] > rootY) continue;
      rootX += vertices[i]; rootZ += vertices[i+2]; count++;
    }
    rootX /= count; rootZ /= count;
    mesh.bakeTransformIntoVertices(Matrix.Translation(-rootX,-rootY,-rootZ));
    mesh.refreshBoundingInfo();
    const scale = variety.height/height;
    let radius = 0;
    const centered = mesh.getVerticesData(VertexBuffer.PositionKind);
    for (let i=0; i<centered.length; i+=3) radius = Math.max(radius,Math.hypot(centered[i],centered[i+2])*scale);
    const mountFrame=kind==='staghorn' && staghornMountFrame(Boolean(staghorn),new Vector3(rootX,rootY,rootZ),height);
    templates.set(kind,{mesh,scale,radius,height:variety.height,mountFrame});
  }

  const contacts=new Map();
  function clearContact(mesh) {
    const detail=contacts.get(mesh);
    if (!detail) return;
    glass.removeContents?.(detail.meshes);
    detail.dispose();
    contacts.delete(mesh);
  }
  function updateContact(mesh,rock,point,mount) {
    if (!contactMossMaterial || !staghorn) return;
    const previous=contacts.get(mesh),scale=mesh.scaling.x;
    if (previous?.rock===rock && previous.mount===mount && previous.scale===scale) return;
    clearContact(mesh);
    const detail=createStaghornContact(mesh,rock,point,mount.normal,contactMossMaterial);
    if (detail) {
      glass.addContents?.(detail.meshes);
      contacts.set(mesh,{...detail,rock,mount,scale});
    }
  }
  function settle(mesh, plant) {
    if (plant.kind==='trailing-moss') {
      const support=plant.mount && rocks.surfaceFor(plant.mount.rock);
      const rock=support?.isEnabled(false) ? support : null;
      if (!rock) delete plant.mount;
      const contact=settleTrailingMoss(mesh,plant,rock,heightAt,vessel.type);
      if (rock) {
        const fit=1.32/Math.max(1.32,Math.hypot(contact.x,contact.z));
        plant.x=contact.x*fit;plant.z=contact.z*fit;
      }
      return;
    }
    const {radius,height,mountFrame,scale,seatFeet} = templates.get(plant.kind);
    if (plant.mount) {
      const rock=rocks.surfaceFor(plant.mount.rock);
      if (rock?.isEnabled(false)) {
        const point=settleRockFern(mesh,plant,rock,mountFrame,vessel.type);
        updateContact(mesh,rock,point,plant.mount);
        // Keep a soil position too: erasing the support leaves the fern here.
        const factor=1.32/Math.max(1.32,Math.hypot(point.x,point.z));
        plant.x=point.x*factor;
        plant.z=point.z*factor;
        return;
      }
      delete plant.mount;
    }
    clearContact(mesh);
    mesh.rotationQuaternion=null;
    mesh.rotation.set(0,plant.yaw,0);
    const wall = vesselWalls[vessel.type];
    let x = plant.x, z = plant.z;
    // A move inward can put the roots higher on the slope. Recheck the crown
    // against the shoulder at the new elevation before setting the final pose.
    for (let i=0; i<6; i++) {
      const clearance = Math.max(0,Math.min(1.32,glassInnerRadiusAt(heightAt(x,z)+height,wall)) - radius - .012);
      const distance = Math.hypot(x,z);
      if (distance <= clearance) break;
      x *= clearance/distance;
      z *= clearance/distance;
    }
    const y = heightAt(x,z);
    const headroom = vessel.type === 'bottle' ? Math.max(.01,Math.min(1,(1.96-y)/height)) : 1;
    mesh.scaling.setAll(scale*headroom);
    mesh.position.set(x,y,z);
    seatFeet?.(mesh,heightAt);
  }
  function add(plant) {
    if (plant.kind==='trailing-moss' && !templates.has(plant.kind)) templates.set(plant.kind,createTrailingMossTemplate(scene));
    if (plant.kind==='mushrooms' && !templates.has(plant.kind)) templates.set(plant.kind,createMushroomTemplate(scene));
    const {mesh:source,seatFeet} = templates.get(plant.kind);
    const mesh = source.clone('Planted '+plant.kind,null,true);
    mesh.parent = null;
    if (seatFeet) mesh.makeGeometryUnique();
    settle(mesh,plant);
    mesh.receiveShadows = true;
    mesh.setEnabled(true);
    glass.addContents?.([mesh]);
    shadows.addShadowCaster(mesh,false);
    enableLeafPicking(mesh,atlases);
    planted.set(mesh,plant);
  }
  function remove(mesh) {
    clearContact(mesh);
    planted.delete(mesh);
    glass.removeContents?.([mesh]);
    shadows.removeShadowCaster(mesh);
    mesh.dispose();
  }
  for (const plant of saved) add(plant);
  return {
    planted,add,remove,
    move(mesh,point,mount) {
      const plant=planted.get(mesh);
      plant.x=point.x; plant.z=point.z;
      if (mount) plant.mount=mount; else delete plant.mount;
      settle(mesh,plant);
    },
    settleAll() { for (const [mesh,plant] of planted) settle(mesh,plant); },
  };
}
