import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MeshBuilder, NullEngine, PBRMaterial, Scene, SpotLight, TransformNode, Vector3, VertexBuffer} from '@babylonjs/core';
import {bindCelKey,setCelLighting} from '../source/cel-leaves.js';
import {prepareFoliage} from '../source/foliage.js';
import {createStaghornFern} from '../source/staghorn-fern.js';
import {readPlants} from '../source/editor-plants.js';

const engine = new NullEngine();
const scene = new Scene(engine);
function specimen(name, material = new PBRMaterial(name,scene)) {
  const mesh = MeshBuilder.CreateSphere(name,{segments:6},scene);
  mesh.material = material;
  return mesh;
}

try {
  const fernB = specimen('Fern 02 · B');
  const fernC = specimen('Fern 02 · C',fernB.material);
  const scan = specimen('Pink Angel Fittonia · harenil');
  const blade = specimen('Canopy 0');
  const staghorn=createStaghornFern(scene);
  const bytes=readFileSync(new URL('../source/assets/specimens/staghorn.glb',import.meta.url));
  const asset=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const imported=specimen(asset.nodes.find(node=>node.mesh!==undefined).name);
  const earth = specimen('Earth · planted bank');
  const scanNormals = Array.from(scan.getVerticesData(VertexBuffer.NormalKind));
  prepareFoliage(scene,[fernB,fernC,scan,blade,staghorn,imported,earth]);
  const planting=[{kind:'fern',x:0,z:0,yaw:0},{kind:'staghorn',x:.42,z:.11,yaw:1.4}];
  assert.deepEqual(readPlants(JSON.parse(JSON.stringify(planting))),planting);
  assert.ok(staghorn.getTotalIndices()>0 && staghorn.getVerticesData(VertexBuffer.NormalKind).every(Number.isFinite));
  assert.equal(staghorn.material.needAlphaTestingForMesh(staghorn),false);

  // One cutout material is shared, but both crowns need their own per-vertex shading.
  assert.ok(fernB.material.pluginManager.getPlugin('Fern leaflet coverage'));
  for (const fern of [fernB,fernC]) {
    const colors = fern.getVerticesData(VertexBuffer.ColorKind);
    assert.equal(colors.length,fern.getTotalVertices()*4);
    assert.ok(Math.min(...colors)<.85);
    assert.ok(colors.every((value,index)=>index%4!==3 || value===1));
    assert.equal(fern.material.clearCoat.isEnabled,true);
  }
  for (const leaf of [scan,blade,fernB,staghorn,imported]) {
    assert.equal(leaf.material.subSurface.isTranslucencyEnabled,true);
    assert.equal(leaf.material.subSurface.isRefractionEnabled,false);
    assert.equal(leaf.material.backFaceCulling,leaf===imported);
  }
  assert.ok(blade.material.subSurface.translucencyIntensityTexture);
  assert.equal(scan.material.subSurface.translucencyIntensityTexture,null);
  assert.equal(imported.material.subSurface.translucencyIntensityTexture,null);
  // Grading the mounted scan must leave its original pigment atlas intact.
  const mounted=specimen(imported.name);
  const pigmentUV=Array.from(mounted.getVerticesData(VertexBuffer.UVKind));
  prepareFoliage(scene,[mounted],{gradedFronds:true});
  const finish='Staghorn · paper shield and felted fronds';
  assert.ok(mounted.material.pluginManager.getPlugin(finish));
  for (const other of [imported,staghorn,fernB]) assert.ok(!other.material.pluginManager.getPlugin(finish));
  const tissue=mounted.material.subSurface;
  assert.equal(tissue.translucencyIntensityTexture.coordinatesIndex,1);
  assert.deepEqual(Array.from(mounted.getVerticesData(VertexBuffer.UVKind)),pigmentUV);
  const response=mounted.getVerticesData(VertexBuffer.UV2Kind).filter((_,i)=>i%2===0);
  assert.equal(response.length,mounted.getTotalVertices());
  assert.ok(Math.min(...response)<.3 && Math.max(...response)>.7);

  assert.deepEqual(Array.from(scan.getVerticesData(VertexBuffer.NormalKind)),scanNormals);
  assert.equal(earth.material.subSurface.isTranslucencyEnabled,false);
  assert.equal(earth.material.backFaceCulling,true);
  // The editor moves the lamp stand, while the light stays in head-local
  // coordinates. The material and rim both need the resulting world position.
  const stand=new TransformNode('Lamp stand',scene);
  const lamp=new SpotLight('Reading light',new Vector3(.3,1.8,0),Vector3.Down(),1,1,scene);
  lamp.parent=stand;
  const lighting={lamp,sun:{direction:new Vector3(1,-2,1)}};
  setCelLighting(scene,lighting);
  for (const [mesh,veined,folded] of [[scan,true,false],[blade,false,true],[fernB,false,false],[staghorn,false,true],[imported,false,false]]) {
    const defines={};
    mesh.material.pluginManager.getPlugin('Cel leaf paint').prepareDefines(defines,scene);
    assert.deepEqual([defines.CEL_LEAF,defines.CEL_VEINS,defines.CEL_FOLD],[true,veined,folded]);
  }
  let key;
  const effect={setFloat4:(_uniform,...values)=>{key=values;}};
  for (const x of [-2,2]) {
    stand.position.x=x;
    stand.computeWorldMatrix(true);
    bindCelKey(effect,lighting);
    assert.ok(Math.abs(key[0]-(x+.3))<1e-6 && Math.abs(key[1]-1.8)<1e-6);
    assert.equal(key[3],1);
  }
  lamp.setEnabled(false);
  bindCelKey(effect,lighting);
  assert.deepEqual(key,[-1,2,-1,0]);
  setCelLighting(scene,undefined);
  const natural={};
  scan.material.pluginManager.getPlugin('Cel leaf paint').prepareDefines(natural,scene);
  assert.equal(natural.CEL_LEAF,false);
  console.log('Leaf transmission, shared fern material, separate crown shading and scan normals passed.');
} finally {
  scene.dispose();
  engine.dispose();
}


// Both deliverables bake the fern positions in glTF world coordinates. Keeping all
// vertices inside this convex cylinder also keeps triangle interiors off the rim.
for (const asset of ['../source/assets/specimens/plants.glb','../woodland-specimens.glb']) {
  const bytes = readFileSync(new URL(asset,import.meta.url));
  const jsonEnd = 20+bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8',20,jsonEnd));
  const ferns = gltf.nodes.filter(node=>node.name.startsWith('Fern 02'));
  assert.equal(ferns.length,2);
  for (const node of ferns) {
    assert.ok(!node.matrix && !node.translation && !node.rotation && !node.scale);
    for (const primitive of gltf.meshes[node.mesh].primitives) {
      const accessor = gltf.accessors[primitive.attributes.POSITION];
      const view = gltf.bufferViews[accessor.bufferView];
      assert.equal(accessor.componentType,5126);
      const start = jsonEnd+8+(view.byteOffset??0)+(accessor.byteOffset??0);
      for (let i=0; i<accessor.count; i++) {
        const at=start+i*(view.byteStride??12);
        assert.ok(Math.hypot(bytes.readFloatLE(at),bytes.readFloatLE(at+8))<=1.325, node.name+' crosses its planting envelope');
      }
    }
  }
}
console.log('Both exported fern crowns fit inside the glass.');
