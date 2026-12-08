import {defaultPreset,scenePresets,upgradeShoreStones} from './scene-presets.js';
import HavokPhysics from '@babylonjs/havok';
import {HavokPlugin, Matrix, PhysicsAggregate, PhysicsMotionType, PhysicsShapeType, PointerEventTypes, Ray, Quaternion, Vector3} from '@babylonjs/core';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import {installPebblePour,tapHandful} from './pebble-pour.js';
import {installEditorCursor} from './editor-cursor.js';
import {installEditHistory} from './edit-history.js';
import {createEditorAnimals,maxAnimals} from './editor-animals.js';
import {basePlantNames, canMountPlant, createEditorPlants, isPlantTool, maxPlants, readPlants} from './editor-plants.js';
import {createEditorRocks, maxRocks, rockModelNames} from './editor-rocks.js';
import {createShallowPool,nearPool,placePool,readPool} from './shallow-pool.js';
import {rockMountFromHit} from './staghorn-mount.js';
import {createRockMoss,originalTrail} from './rock-moss.js';
import {createEditorMoss,readMossPatches} from './editor-moss.js';
import {editFernPath} from './fern-path-preset.js';
import {createPresetMoss} from './preset-moss.js';
import {measureRoute,readRoute} from './path-route.js';
import {installPathTool} from './path-tool.js';
import {samplePresetGround} from './preset-ground.js';
import {createSoilInclusions} from './soil-inclusions.js';
import {acornSize,createAcorn,createOakLeaves,readOakLeaves} from './oak-litter.js';
import {createProceduralPebble,gravelPathName,pebbleSeed} from './procedural-pebble.js';
import {preparePebbleMaterial} from './pebble-material.js';
import {seatStaghornStones} from './staghorn-soil-relief.js';
import {ShorePebbles,StaghornLoam} from './staghorn-loam.js';
import {createDrainageGravel,useDrainageMinerals} from './drainage.js';
import {blankDrainageLift, createEditorSoil, createSoilCollider} from './editor-soil.js';
import {createLooseSoil} from './loose-soil.js';
import {createDeskSoil} from './desk-soil.js';
import {createEditorVessel} from './editor-vessel.js';
import {glassInnerRadiusAt, vesselWalls} from './glass.js';
import {labelButton,wording} from './interface-language.js';

const blankKey = 'pocket-landscape.pebble-garden.v1';
const maxMounds = 72, maxPatches = 48;
const legacyPebbleTones=6;
const tuple = (v, length) => Array.isArray(v) && v.length === length && v.every(Number.isFinite);
function readMounds(points, limit) {
  if (!Array.isArray(points)) return [];
  return points.slice(0,limit).filter(p=>Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
    Math.hypot(p[0],p[1])<=1.33 && (p.length===2 || (p.length===3 && p[2]==='shore')));
}
function nearestPoint(points, point, radius) {
  let nearest = -1;
  points.forEach(([x,z],i) => {
    const distance = Math.hypot(x-point.x,z-point.z);
    if (distance <= radius) { nearest = i; radius = distance; }
  });
  return nearest;
}
function readLayout(storageKey,kind) {
  try {
    const saved = storageKey && JSON.parse(localStorage.getItem(storageKey));
    if (saved && typeof saved === 'object') {
      const stones=(Array.isArray(saved.stones) ? saved.stones : []).filter(s => tuple(s?.p,3) && Math.hypot(s.p[0],s.p[2])<1.38 &&
          s.p[1]>0 && s.p[1]<(saved.drainage ? 2+blankDrainageLift : 2) && tuple(s.q,4) && tuple(s.r,3) && s.r.every(n=>n>=.004 && n<=(s.kind==='acorn' ? .14 : .1)) &&
          (Number.isSafeInteger(s.seed) || (Number.isInteger(s.t) && s.t>=0 && s.t<legacyPebbleTones)));
      // Keep the original ground under established layouts. An empty jar
      // that was only opened, renamed or fitted with a different lid can use the new bed.
      const pool=readPool(saved.pool);
      const hasPlanting=[saved.stones,saved.plants,saved.rocks,saved.animals,saved.leaves,saved.mounds,saved.patches,saved.looseSoil?.marks]
        .some(items=>Array.isArray(items) && items.length>0) || Boolean(pool);
      return {
        starterBed:!kind && (saved.starterBed===true || !hasPlanting),
        pool,drainage:saved.drainage,soilRelief:saved.soilRelief===true, name:saved.name, route:readRoute(saved.route), looseSoil:saved.looseSoil, lamp:saved.lamp, books:saved.books, rocks:saved.rocks, edits:saved.edits, animals:saved.animals, erasedMoss:saved.erasedMoss,
        vessel:Object.hasOwn(vesselWalls,saved.vessel) ? saved.vessel : 'open', sealed:saved.sealed === true,
        leaves:readOakLeaves(saved.leaves), plants:readPlants(saved.plants), mounds:readMounds(saved.mounds,maxMounds), patches:readMossPatches(saved.patches,maxPatches),
        stones:kind==='staghorn-garden' ? upgradeShoreStones(stones) : stones,
      };
    }
  } catch { /* Storage may be unavailable when browsing a local file. */ }
  const blank = {vessel:'open',sealed:false,mounds:[],patches:[],plants:[],stones:[]};
  if (!kind) return {...blank,starterBed:true};
  const template=scenePresets[kind];
  return {...blank,drainage:true,name:wording(...template.name),...template.createLayout?.()};
}

export async function openPebbleEditor(scene, glass, shadows, loadPlantedModel, desk, {library,preset,storageKey=blankKey,kind=preset ? defaultPreset : undefined,previewOnly=false}) {
  const slope=kind==='pebble-slope';
  let active = !preset;
  const wasm = Uint8Array.from(atob(document.getElementById('havok-wasm').textContent), c => c.charCodeAt(0));
  const havok = await HavokPhysics({wasmBinary:wasm, locateFile:name => new URL(name,document.baseURI).href});
  scene.enablePhysics(new Vector3(0,-8,0),new HavokPlugin(true,havok));
  scene.getPhysicsEngine().setSubTimeStep(1000/90);
  const layout = readLayout(previewOnly ? null : storageKey,kind);
  const {lamp,books,table} = desk;
  let bookPosition=tuple(layout.books,2) && books.canStandAt(...layout.books) ? layout.books : undefined;
  // Older layouts could leave the lamp where the books now stand by default.
  if (!layout.books && tuple(layout.lamp,2) && !lamp.canStandAt(...layout.lamp,books.home) &&
      lamp.canStandAt(...layout.lamp,[-2.13,-1.95])) bookPosition=[-2.13,-1.95];
  let lampPosition=tuple(layout.lamp,2) && lamp.canStandAt(...layout.lamp,bookPosition ?? books.home) ? layout.lamp : undefined;
  if (!lampPosition && bookPosition && !books.clearsCircle(lamp.position.x,lamp.position.z,.405,...bookPosition)) bookPosition=undefined;
  if (active) {
    books.positionAt(bookPosition);
    lamp.positionAt(lampPosition);
  }
  if (kind && !layout.name) layout.name=wording(...scenePresets[kind].name);
  const sculpted=kind==='staghorn-garden';
  if (sculpted) seatStaghornStones(layout);
  const {mounds, patches, stones:saved} = layout;
  let route=preset && layout.route;
  let curve=route && measureRoute(route);
  const restHeight = preset?.restHeight;
  if (curve) preset.pathSoil?.setEnabled(false);
  const originalMoss = preset?.moss && createPresetMoss(preset.moss,layout.erasedMoss,curve);
  let groundHeight = originalMoss && (curve || layout.erasedMoss?.length) ? samplePresetGround(preset.grounds) : restHeight;
  let bankBody;
  function rebuildBank() {
    bankBody?.dispose();
    const bank = originalMoss.bank;
    bankBody = bank.getTotalIndices() ? createSoilCollider(bank) : null;
    groundHeight = samplePresetGround(preset.grounds);
  }
  const inclusions = (preset?.fragmentMaterial || layout.starterBed)
    ? createSoilInclusions(scene,preset?.fragmentMaterial,layout.starterBed) : null;
  const loose=createLooseSoil();
  loose.restore(layout.looseSoil);
  let pool=layout.pool ?? null;
  const drainage=!preset ? createDrainageGravel(scene,undefined,layout.starterBed) : null;
  const terrain=layout.starterBed ? 'starter' : kind;
  const soil = createEditorSoil(scene,mounds,preset && ((x,z) => groundHeight(x,z)),preset?.grounds[0],inclusions,loose,()=>pool,terrain,drainage?.crest);
  const deskSoil=createDeskSoil(scene,glass,shadows,soil.mesh.material,loose.spilled);
  if (inclusions) {
    glass.addContents?.([inclusions.mesh]);
    shadows.addShadowCaster(inclusions.mesh);
  }
  if (!preset) {
    const gravel=drainage.mesh;
    shadows.addShadowCaster(gravel);
    glass.addContents?.([gravel]);
    // Legacy blank layouts stored pebble poses in world coordinates.
    if (!layout.drainage) {
      for (const stone of saved) {
        if (stone.support || stone.p[1]<soil.heightAt(stone.p[0],stone.p[2])) stone.p[1]+=blankDrainageLift;
      }
    }
  }
  const heightAt = soil.heightAt;
  glass.setSoilSurface?.(heightAt);
  const grounds = new Set([soil.mesh,...(preset?.grounds ?? [])]);
  if (preset) {
    for (const ground of preset.grounds) {
      if (ground===originalMoss?.bank && !ground.getTotalIndices()) continue;
      const body = createSoilCollider(ground);
      if (ground===originalMoss?.bank) bankBody=body;
    }
  }

  const moss = createEditorMoss(scene,patches,heightAt,originalMoss && {...originalMoss,edited:()=>Boolean(route)},scenePresets[kind]?.moss);
  glass.addContents?.([soil.mesh,...moss.meshes]);
  for (const mesh of moss.meshes) shadows.addShadowCaster(mesh);
  shadows.addShadowCaster(soil.mesh);
  const vessel = createEditorVessel(scene,glass,shadows,layout.vessel,layout.sealed,lamp,books);
  const water=createShallowPool(scene,glass,desk,heightAt,layout.starterBed ? glass.innerRadiusAt : null);
  const bankSoil=(sculpted || layout.starterBed || kind==='rainforest-wall') ? new StaghornLoam(soil.mesh.material,heightAt,layout.starterBed) : null;
  function refreshWater() {
    const limit=pool && Math.min(1.31,glassInnerRadiusAt(pool.level,vesselWalls[vessel.type])-.012);
    water.rebuild(pool,limit,bankSoil?.moisture,bankSoil?.seepage);
    bankSoil?.setPool(pool);
  }
  refreshWater();
  const meshNames=[...rockModelNames,...basePlantNames];
  if (!preset && (!previewOnly || saved.length)) meshNames.push(gravelPathName);
  const [specimens,base,staghorn] = await Promise.all([
    preset?.specimens ?? loadPlantedModel('specimen-data'),
    preset?.base ?? loadPlantedModel('model-data',meshNames),
    loadPlantedModel('staghorn-data').then(([mesh]) => mesh).catch(error => {
      console.warn('Using the procedural staghorn fern for this editing session.',error);
    }),
  ]);
  const gravelSource=!preset && base.find(mesh=>mesh.name===gravelPathName);
  const pebbleMaterial=preset?.pathMesh.material ?? gravelSource?.material;
  if (water.refraction) {
    for (const mesh of grounds) water.refraction.attach(mesh.material);
    water.refraction.attach(pebbleMaterial);
    water.refraction.attach(inclusions?.mesh.material);
    for (const mesh of base) if (rockModelNames.includes(mesh.name)) water.refraction.attach(mesh.material);
  }
  if (drainage) {
    if (layout.starterBed) useDrainageMinerals(drainage.mesh.material,pebbleMaterial);
    preparePebbleMaterial(drainage.mesh.material);
    if (layout.starterBed) {
      new ShorePebbles(drainage.mesh.material,bankSoil,true);
      new ShorePebbles(inclusions.mesh.material,bankSoil,true);
    }
  }
  if (gravelSource) {
    preparePebbleMaterial(pebbleMaterial);
    if (bankSoil) new ShorePebbles(pebbleMaterial,bankSoil);
    gravelSource.dispose(); // Only the path's existing mineral maps are needed here.
  }
  const foliage = [...specimens,...base.filter(mesh => basePlantNames.includes(mesh.name))];
  const rocks = createEditorRocks({scene,glass,shadows,heightAt,vessel,preset,sources:base,saved:layout.rocks});
  const plants = createEditorPlants(scene,{
    foliage,staghorn,rocks,gradedFronds:sculpted || kind==='rainforest-wall',contactMossMaterial:sculpted ? moss.shootMaterial : undefined,
  },glass,shadows,heightAt,vessel,layout.plants,Boolean(preset));
  const authored = preset && editFernPath(preset,heightAt,restHeight,layout.edits,vessel,curve);
  const authoredRocks=rocks.authored;
  const leaves=createOakLeaves(scene,glass,shadows,heightAt,y=>glassInnerRadiusAt(y,vesselWalls[vessel.type]),
    ()=>authoredRocks.concat([...rocks.placed.keys()]));
  const rockMoss=createRockMoss(scene,desk.windowRay);
  glass.addContents?.([rockMoss.mesh]);
  shadows.addShadowCaster(rockMoss.mesh);
  function refreshRockSurfaces() {
    plants.settleAll();
    leaves.settleAll();
    const outcrops=authoredRocks.filter(mesh=>mesh.isEnabled(false)).concat([...rocks.placed.keys()]);
    rockMoss.rebuild(outcrops,heightAt,preset && ((x,z)=>originalMoss?.erasedAt(x,z) ||
      (route ? originalMoss?.onPath(x,z) : originalTrail(x,z))));
  }
  refreshRockSurfaces();
  for (const pose of layout.leaves ?? []) leaves.add(pose);
  const fox = preset?.base.find(mesh => mesh.name.startsWith('Fox ·'));
  const animals = await createEditorAnimals({scene,glass,shadows,loadPlantedModel,fox,heightAt,restHeight,vessel,layout});
  const stones = new Map();
  const foot=new Vector3(),inverseTurn=new Quaternion(),velocity=new Vector3();
  function pebbleFoot(mesh,result) {
    // Lowest actual vertex in the current pose, including the worn shoulders.
    mesh.rotationQuaternion.conjugateToRef(inverseTurn);
    result.set(0,-1,0).applyRotationQuaternionInPlace(inverseTurn);
    const positions=mesh.getVerticesData('position');
    let best=0, furthest=-Infinity;
    for (let i=0;i<positions.length;i+=3) {
      const dot=result.x*positions[i]+result.y*positions[i+1]+result.z*positions[i+2];
      if (dot>furthest) { best=i; furthest=dot; }
    }
    return result.set(positions[best],positions[best+1],positions[best+2])
      .applyRotationQuaternionInPlace(mesh.rotationQuaternion).addInPlace(mesh.position);
  }
  function attachStone(mesh, [rx,ry,rz], kind, seated=false) {
    // Terrain edits and moves can replace the body before the next render.
    mesh.computeWorldMatrix(true);
    // Scale mass by volume; an acorn is lighter than an equally sized stone.
    const density=kind==='acorn' ? 360 : 900;
    const mass=seated ? 0 : density*rx*ry*rz;
    const physics = new PhysicsAggregate(mesh,PhysicsShapeType.CONVEX_HULL,{mass,friction:.38,restitution:0},scene);
    if (!seated) {
      physics.body.setLinearDamping(.5);
      physics.body.setAngularDamping(2);
      physics.body.setCollisionCallbackEnabled(true);
      physics.body.getCollisionObservable().add(({collidedAgainst,point,normal}) => {
        const contacts=stones.get(mesh)?.contacts;
        if (!contacts) return;
        if (point && normal && Math.abs(normal.y)>.25 && point.y<=mesh.position.y+.001) contacts.add(collidedAgainst);
        else contacts.delete(collidedAgainst);
      });
      physics.body.getCollisionEndedObservable().add(({collidedAgainst})=>stones.get(mesh)?.contacts?.delete(collidedAgainst));
    }
    return physics;
  }
  function restOn(mesh,stone,support) {
    stone.support=support;
    if (support===soil.mesh.physicsBody) bankSoil?.contacts.add(mesh,stone.r);
  }
  function releaseStone(mesh,stone) {
    bankSoil?.contacts.remove(mesh);
    stone.physics.dispose();
    stone.support = null;
    stone.contacts = new Set();
    stone.restTime = 0;
    stone.inMoss = false;
    stone.physics = attachStone(mesh,stone.r,stone.kind);
    stone.previousFoot = pool ? pebbleFoot(mesh,stone.previousFoot ?? new Vector3()) : null;
  }
  scene.onAfterPhysicsObservable.add(() => {
    const seconds=scene.getPhysicsEngine().getSubTimeStep()/1000;
    water.advanceRipples(seconds);
    for (const [mesh,stone] of stones) {
      if (stone.support?.isDisposed) releaseStone(mesh,stone);
      if (stone.support) continue;
      if (stone.previousFoot) {
        pebbleFoot(mesh,foot);
        if (water.tracePebble(stone.previousFoot,foot,seconds)) stone.previousFoot=null;
        else stone.previousFoot.copyFrom(foot);
      }
      let support;
      for (const body of stone.contacts) {
        if (body.isDisposed) stone.contacts.delete(body);
        else if (body.getMotionType()===PhysicsMotionType.STATIC) { support=body; break; }
      }
      const {x,y,z} = mesh.position;
      if (!support && y < heightAt(x,z)-Math.max(...stone.r)) {
        // A very small chip can tunnel through the soil between substeps.
        const hit = scene.pickWithRay(new Ray(new Vector3(x,2.2,z),Vector3.Down()),
          ground => grounds.has(ground) && ground.isEnabled() && Boolean(ground.physicsBody));
        if (hit?.hit && y<hit.pickedPoint.y) {
          mesh.position.y+=hit.pickedPoint.y-pebbleFoot(mesh,foot).y;
          support=hit.pickedMesh.physicsBody;
          stone.physics.dispose();
          stone.physics=attachStone(mesh,stone.r,stone.kind,true);
        }
      }
      if (stone.kind==='acorn') {
        const inMoss=Boolean(support && grounds.has(support.transformNode) && moss.covers(x,z));
        if (inMoss!==Boolean(stone.inMoss)) {
          stone.physics.body.setLinearDamping(inMoss ? 3.5 : .5);
          stone.physics.body.setAngularDamping(inMoss ? 8 : 2);
          stone.inMoss=inMoss;
        }
      }
      if (!support) { stone.restTime=0; continue; }
      const body=stone.physics.body;
      if (body.getMotionType()!==PhysicsMotionType.STATIC) {
        body.getLinearVelocityToRef(velocity);
        const slow=velocity.lengthSquared()<.0036;
        body.getAngularVelocityToRef(velocity);
        stone.restTime=slow && velocity.lengthSquared()<.25 ? stone.restTime+seconds : 0;
        if (stone.restTime<.12) continue;
        // Preserve contact with neighbours, including ones already asleep.
        body.setMotionType(PhysicsMotionType.STATIC);
        body.setCollisionCallbackEnabled(false);
      }
      stone.contacts=null;
      restOn(mesh,stone,support);
      stone.previousFoot = null;
    }
  });
  function createStone(s) {
    const seed=pebbleSeed(s);
    const acorn=s.kind==='acorn';
    const mesh=acorn ? createAcorn(scene,seed,s.r) : createProceduralPebble(scene,seed,s.r,pebbleMaterial);
    mesh.position.copyFromFloats(...s.p);
    mesh.rotationQuaternion = Quaternion.FromArray(s.q).normalize();
    mesh.receiveShadows = true;
    shadows.addShadowCaster(mesh);
    glass.addContents?.([mesh]);
    const seated = typeof s.support==='string';
    const physics = attachStone(mesh,s.r,s.kind,seated);
    if (!seated && tuple(s.velocity,3)) physics.body.setLinearVelocity(Vector3.FromArray(s.velocity));
    if (!seated && tuple(s.spin,3)) physics.body.setAngularVelocity(Vector3.FromArray(s.spin));
    const previousFoot=pool && !seated ? pebbleFoot(mesh,new Vector3()) : null;
    stones.set(mesh,{kind:acorn ? 'acorn' : undefined,r:s.r,seed,physics,support:null,contacts:seated ? null : new Set(),restTime:0,previousFoot});
    return mesh;
  }
  function supportKeys() {
    const keys = new Map();
    for (const body of scene.getPhysicsEngine().getBodies()) {
      if (body.getMotionType()===PhysicsMotionType.STATIC) keys.set(body,body.transformNode.name);
    }
    // Placed animals, rocks and pebbles can share a mesh name. Their order
    // in this snapshot also determines their creation order on restore.
    let i=0;
    for (const mesh of animals.placed.keys()) keys.set(mesh.physicsBody,'animal-'+i++);
    i=0;
    for (const mesh of rocks.placed.keys()) keys.set(mesh.physicsBody,'rock-'+i++);
    i=0;
    for (const stone of stones.values()) keys.set(stone.physics.body,'stone-'+i++);
    return keys;
  }
  function restoreStones(savedStones) {
    const meshes = savedStones.map(createStone);
    const byKey = new Map(Array.from(supportKeys(),([body,key]) => [key,body]));
    meshes.forEach((mesh,i) => {
      const key = savedStones[i].support;
      if (typeof key!=='string') return;
      const stone = stones.get(mesh), support = byKey.get(key);
      if (support && support!==stone.physics.body && support.getMotionType()===PhysicsMotionType.STATIC) restOn(mesh,stone,support);
      else releaseStone(mesh,stone);
    });
  }
  restoreStones(saved);
  if (previewOnly) {
    scene.physicsEnabled=false;
    return;
  }
  const feedback = document.getElementById('editor-feedback');
  let lastSaved = '';
  function snapshot(withMotion=false) {
    const keys = supportKeys();
    const pieces = Array.from(stones, ([mesh,s]) => ({
      kind:s.kind,p:mesh.position.asArray(),q:mesh.rotationQuaternion.asArray(),r:s.r,seed:s.seed,support:keys.get(s.support),
      ...(!s.support && (withMotion || s.kind==='acorn') ? {velocity:s.physics.body.getLinearVelocity().asArray(),spin:s.physics.body.getAngularVelocity().asArray()} : {}),
    }));
    return {leaves:[...leaves.placed.values()],pool,starterBed:layout.starterBed || undefined,soilRelief:sculpted || undefined,drainage:preset ? undefined : true,name:layout.name,route,looseSoil:loose.serialize(),lamp:lampPosition,books:bookPosition,rocks:[...rocks.placed.values()],erasedMoss:originalMoss?.serialize(),animals:[...animals.placed.values()],edits:authored?.serialize(),vessel:vessel.type,sealed:vessel.sealed,mounds,patches,plants:[...plants.planted.values()],stones:pieces};
  }
  let deleted = false;
  library.setEditor({
    kind, snapshot:kind ? snapshot : undefined,
    onDelete(key) {
      if (key !== storageKey) return;
      deleted = true; // Suppress autosave, including the final pagehide save.
      const url = new URL(location.href);
      for (const param of ['mode','preset','copy']) url.searchParams.delete(param);
      location.replace(url.href);
    },
  });
  function save() {
    if (!active || deleted) return;
    const serialized = JSON.stringify(snapshot());
    if (serialized === lastSaved) return;
    try {
      localStorage.setItem(storageKey,serialized);
      lastSaved = serialized;
    } catch { feedback.textContent = wording('浏览器无法保存当前布局。','Your browser could not save this layout.'); }
  }
  // Capture the final resting pose even when the user stops interacting after a pour.
  const timer = setInterval(save,1500);
  window.addEventListener('pagehide',save);
  scene.onDisposeObservable.addOnce(() => {clearInterval(timer);window.removeEventListener('pagehide',save);});

  function removeStone(mesh) {
    bankSoil?.contacts.remove(mesh);
    stones.get(mesh).physics.dispose();
    stones.delete(mesh);
    glass.removeContents?.([mesh]);
    shadows.removeShadowCaster(mesh);
    mesh.dispose();
  }
  const capture = () => JSON.stringify(snapshot(true));
  function updateRoute(points) {
    route=points;
    curve=route && measureRoute(route);
    authored.setRoute(curve);
    originalMoss?.reroute(curve);
    preset.pathSoil?.setEnabled(!curve);
  }
  const history = installEditHistory(capture,serialized => {
    select(null);
    water.clearRipples();
    const next = JSON.parse(serialized);
    bookPosition=next.books;
    books.positionAt(bookPosition);
    lampPosition=next.lamp;
    lamp.positionAt(lampPosition);
    for (const mesh of stones.keys()) removeStone(mesh);
    const vesselChanged = next.vessel !== vessel.type;
    if (vesselChanged) vessel.setType(next.vessel,next.sealed);
    else if (next.sealed !== vessel.sealed) vessel.setSealed(next.sealed);
    else if (!vessel.sealed) vessel.parkCork();
    const routeChanged=authored && JSON.stringify(route)!==JSON.stringify(next.route);
    if (routeChanged) updateRoute(next.route);
    const mossCutChanged = originalMoss && JSON.stringify(originalMoss.serialize())!==JSON.stringify(next.erasedMoss);
    if (originalMoss && (mossCutChanged || routeChanged)) {
      if (mossCutChanged) originalMoss.restore(next.erasedMoss);
      rebuildBank();
    }
    const looseChanged=JSON.stringify(loose.serialize())!==JSON.stringify(next.looseSoil);
    if (looseChanged) {
      loose.restore(next.looseSoil);
      deskSoil.sync();
    }
    const poolChanged=JSON.stringify(pool)!==JSON.stringify(next.pool);
    pool=next.pool;
    const groundChanged = poolChanged || routeChanged || looseChanged || mossCutChanged || JSON.stringify(mounds)!==JSON.stringify(next.mounds);
    if (groundChanged) {
      mounds.splice(0,mounds.length,...next.mounds);
      soil.rebuild();
      glass.setSoilSurface?.(heightAt);
    }
    if (groundChanged || vesselChanged) refreshWater();
    if (authored) {
      if (groundChanged || JSON.stringify(authored.serialize())!==JSON.stringify(next.edits)) authored.restore(next.edits);
      else if (vesselChanged) authored.fitVessel();
    }
    if (groundChanged || JSON.stringify(patches)!==JSON.stringify(next.patches)) {
      patches.splice(0,patches.length,...next.patches);
      moss.rebuild();
    }
    if (JSON.stringify([...rocks.placed.values()])!==JSON.stringify(next.rocks)) rocks.restore(next.rocks);
    else if (groundChanged || vesselChanged) rocks.settleAll();
    if (JSON.stringify([...plants.planted.values()])!==JSON.stringify(next.plants)) {
      for (const mesh of plants.planted.keys()) plants.remove(mesh);
      for (const plant of next.plants) plants.add(plant);
    }
    if (JSON.stringify([...animals.placed.values()])!==JSON.stringify(next.animals)) {
      for (const mesh of animals.placed.keys()) animals.remove(mesh);
      for (const animal of next.animals) animals.add(animal);
    } else if (groundChanged || vesselChanged) animals.settleAll();
    if (JSON.stringify([...leaves.placed.values()])!==JSON.stringify(next.leaves)) {
      for (const mesh of leaves.placed.keys()) leaves.remove(mesh);
      for (const pose of next.leaves) leaves.add(pose);
    }
    refreshRockSurfaces();
    restoreStones(next.stones);
    reflectVessel();
    save();
  },() => active);
  function commit(before) {
    history.record(before);
    save();
  }
  const corkButton = document.getElementById('cork-toggle');
  const vesselButtons = [...document.querySelectorAll('[data-vessel]')];
  const vesselTrigger = document.getElementById('vessel-trigger'), vesselPanel = document.getElementById('vessel-tools');
  function installPicker(trigger,panel,onOpen) {
    function show(open) {
      panel.hidden = !open;
      trigger.setAttribute('aria-expanded',String(open));
      if (open) {
        onOpen();
        const choice = panel.querySelector('[aria-pressed=true]') || panel.querySelector('button');
        choice.focus({preventScroll:true});
      }
    }
    trigger.addEventListener('click',() => show(panel.hidden));
    function dismissOutside(event) {
      if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) show(false);
    }
    document.addEventListener('pointerdown',dismissOutside);
    document.addEventListener('focusin',dismissOutside);
    document.addEventListener('keydown',event => {
      if (event.key==='Escape' && !panel.hidden) {show(false);trigger.focus();}
    });
    return () => show(false);
  }
  installPicker(vesselTrigger,vesselPanel,() => select(null));
  function reflectVessel() {
    for (const button of vesselButtons) button.setAttribute('aria-pressed',String(button.dataset.vessel === vessel.type));
    const current = vesselButtons.find(button => button.dataset.vessel===vessel.type);
    vesselTrigger.replaceChildren(current.querySelector('svg').cloneNode(true));
    corkButton.hidden = vessel.type !== 'bottle';
    corkButton.setAttribute('aria-pressed',String(vessel.sealed));
  }
  function closeCork(close) {
    vessel.setSealed(close);
    reflectVessel();
  }
  for (const button of vesselButtons) button.addEventListener('click',() => {
    select(null);
    if (button.dataset.vessel === vessel.type) return;
    const before = capture();
    vessel.setType(button.dataset.vessel);
    authored?.fitVessel();
    animals.settleAll();
    rocks.settleAll();
    refreshRockSurfaces();
    refreshWater();
    // Stones already falling above the shoulder must fit the newly selected profile.
    for (const [mesh,s] of stones) {
      const p = mesh.position;
      const radius = Math.hypot(p.x,p.z);
      const limit = glassInnerRadiusAt(p.y+.1,vesselWalls[vessel.type]) - Math.max(...s.r)-.015;
      if (radius>limit || (vessel.sealed && p.y>1.88)) {
        const factor = Math.min(1,limit/radius);
        p.x *= factor; p.z *= factor;
        if (vessel.sealed) p.y=Math.min(1.88,p.y);
        releaseStone(mesh,s);
      }
    }
    reflectVessel();
    commit(before);
  });
  corkButton.addEventListener('click',() => {const before=capture();closeCork(!vessel.sealed);commit(before);});
  reflectVessel();
  vesselTrigger.hidden = false;
  function shapeSoil(edit) {
    const previous = new Map([...stones.keys()].map(mesh=>[mesh,heightAt(mesh.position.x,mesh.position.z)]));
    edit();
    soil.rebuild();
    glass.setSoilSurface?.(heightAt);
    refreshWater();
    authored?.settleAll();
    moss.rebuild();
    animals.settleAll();
    rocks.settleAll();
    refreshRockSurfaces();
    for (const [mesh,s] of stones) {
      const {x,z} = mesh.position;
      const lift = heightAt(x,z)-previous.get(mesh);
      mesh.position.y = Math.max(mesh.position.y+Math.max(0,lift),heightAt(x,z)+Math.max(...s.r));
      releaseStone(mesh,s);
    }
  }
  function pour(point,count=tapHandful) {
    feedback.textContent = '';
    const before = capture();
    for (let i=0;i<count;i++) {
      const angle = Math.random()*Math.PI*2;
      const spread = .17*Math.sqrt(Math.random());
      let x = point.x+spread*Math.cos(angle), z = point.z+spread*Math.sin(angle);
      const height = Math.min(1.87,Math.max(point.y,heightAt(x,z))+.13+i/count*.344);
      const edge = glassInnerRadiusAt(height+.1,vesselWalls[vessel.type])-.09;
      const clamp = Math.min(1,edge/Math.hypot(x,z));
      x *= clamp; z *= clamp;
      // Sample across the size range in each handful, with more fine gravel.
      const size = .014+.047*((i+Math.random())/count)**1.8;
      const minor = size*(.62+Math.random()*.30);
      createStone({
        p:[x,height,z],
        q:Quaternion.FromEulerAngles(Math.random()*.4,angle,Math.random()*.4).asArray(),
        r:[size,minor*(.56+Math.random()*.25),minor], seed:Math.floor(Math.random()*2**32),
        velocity:[.1*Math.cos(angle),-.28,.1*Math.sin(angle)],spin:[Math.sin(angle)*2,1,Math.cos(angle)*2],
      });
    }
    commit(before);
  }
  let tool = slope ? 'pebbles' : kind ? 'move' : 'soil';
  let selected = null;
  const move = document.querySelector('[data-editor-tool=move]');
  move.hidden = false;
  const ring = document.getElementById('placement-ring');
  scene.onAfterRenderObservable.add(() => {
    if (!selected) return;
    const [x,z] = selected.deskProp ? [selected.deskProp.position.x,selected.deskProp.position.z] : selected.item ? authored.location(selected.item) : [selected.mesh.position.x,selected.mesh.position.z];
    const center = plants.planted.get(selected.mesh)?.mount ? selected.mesh.getBoundingInfo().boundingBox.centerWorld :
      new Vector3(x,selected.deskProp ? (selected.deskProp===books ? books.height : .115) : heightAt(x,z)+.02,z);
    const engine=scene.getEngine(), camera=scene.activeCamera;
    if (stones.has(selected.mesh) && water.refraction) {
      const lift=water.refraction.apparentLift(selected.mesh.position,camera.globalPosition);
      if (lift>0) {
        center.copyFrom(selected.mesh.position);
        center.y+=lift;
      }
    }
    const view=camera.viewport.toGlobal(engine.getRenderWidth(),engine.getRenderHeight());
    const screen=Vector3.Project(center,Matrix.IdentityReadOnly,scene.getTransformMatrix(),view);
    const rect=canvas.getBoundingClientRect();
    ring.style.left=(rect.left+screen.x*rect.width/view.width)+'px';
    ring.style.top=(rect.top+screen.y*rect.height/view.height)+'px';
    ring.style.width='28px';
    ring.style.height=Math.max(8,28*Math.abs(Math.cos(camera.beta)))+'px';
  });
  function select(target) {
    choiceRequest++;
    selected = target;
    const animal=animals.placed.get(target?.mesh);
    const leaf=leaves.placed.has(target?.mesh);
    const rock=rocks.placed.has(target?.mesh) || target?.item?.canRotate;
    if (animal) animalKind=animal.kind;
    updateCursor(tool,Boolean(target));
    showSelectionPanel(animal ? 'animal' : rock || leaf ? 'turn' : null);
    ring.hidden = !target;
    move.setAttribute('aria-current',String(Boolean(target)));
    feedback.textContent = '';
    const notice=document.getElementById('move-notice');
    notice.textContent = target?.deskProp ? (target.deskProp===books ? wording('点选桌面放置书摞','Tap the tabletop to place the books') : wording('点选桌面放置台灯','Tap the tabletop to place the lamp')) : target ? wording('点选落点，或按 Delete / Backspace 删除','Tap a destination, or press Delete / Backspace to remove') : '';
    if (leaf) notice.textContent+=wording('。用箭头或 Q / E 转动栎叶。','. Use the arrows or Q / E to turn the leaf.');
    if (rock) notice.textContent+=wording('。用箭头或 Q / E 转动景石。','. Use the arrows or Q / E to turn the rock.');
    if (canMountPlant(plants.planted.get(target?.mesh)?.kind)) notice.textContent+=wording('。点石面附着，点土面栽种。','. Tap a rock face to attach, or soil to plant.');
  }
  const buttons = [...document.querySelectorAll('[data-editor-tool]')];
  const canvas = scene.getEngine().getRenderingCanvas();
  document.querySelector('[data-editor-tool=path]').hidden=!authored;
  function finishPath() {
    setTool('move');
    canvas.focus({preventScroll:true});
  }
  const pathTool=authored && installPathTool(scene,canvas,heightAt,()=>route,points=>{
    const before=capture();
    shapeSoil(()=>{
      updateRoute(points);
      if (originalMoss) rebuildBank();
    });
    commit(before);
  },finishPath);
  function pickGround(x,y,accept) {
    const hit=scene.pick(x,y,accept);
    return water.refraction?.pickThrough(hit,accept) ?? hit;
  }
  const cancelPour = installPebblePour(scene,canvas,{
    enabled:() => active && tool==='pebbles',
    pick:(x,y) => pickGround(x,y,m => m.isEnabled() && (grounds.has(m) || stones.has(m)))?.pickedPoint,
    release:pour,
  });
  const hint=document.getElementById('pour-hint');
  const pourHint=slope ? wording(
    '轻点撒 8 颗，长按更多。用手形工具选中景石，转一转再撒。',
    'Tap for 8 pebbles or hold for more. Select a rock with the hand, turn it and pour again.') : hint.textContent;
  const viewLabel = canvas.getAttribute('aria-label');
  const editLabel = wording('造景台。点选土面使用当前工具，回车在中央使用。','Landscape editor. Tap the soil to use the selected tool, or press Enter at the center.');
  if (active) canvas.setAttribute('aria-label',editLabel);
  const paw = document.getElementById('animal-trigger'), sheet = document.getElementById('selection-sheet');
  const turns=document.getElementById('selection-turns'), animalGrid=sheet.querySelector('.animals');
  const palettes = ['plant','stone'].map(name => {
    const trigger = document.getElementById(name+'-trigger'), panel = document.getElementById(name+'-sheet');
    const choices = [...panel.querySelectorAll('[data-editor-tool]')];
    const label = trigger.getAttribute('aria-label');
    let current = choices[0];
    trigger.replaceChildren(current.querySelector('svg').cloneNode(true));
    const close = installPicker(trigger,panel,() => {select(null);setTool(current.dataset.editorTool);});
    return {panel,close,reflect(tool) {
      const choice = choices.find(button=>button.dataset.editorTool===tool);
      trigger.setAttribute('aria-pressed',String(Boolean(choice)));
      if (choice) {
        current = choice;
        trigger.replaceChildren(choice.querySelector('svg').cloneNode(true));
        labelButton(trigger,label+' · '+choice.getAttribute('aria-label'));
      }
    }};
  });
  const updateCursor = installEditorCursor(scene,canvas,buttons,paw);
  const choices = [...sheet.querySelectorAll('[data-animal]')];
  let choiceRequest = 0;
  let animalKind = 'fox';
  function showSelectionPanel(mode) {
    if (mode) for (const palette of palettes) palette.close();
    sheet.hidden = !mode;
    sheet.classList.toggle('rock-turns',mode==='turn');
    animalGrid.hidden = mode!=='animal';
    turns.hidden = mode!=='turn' && !animals.placed.has(selected?.mesh);
    paw.setAttribute('aria-expanded',String(mode==='animal'));
    for (const choice of choices) choice.setAttribute('aria-pressed',String(choice.dataset.animal===animalKind));
  }
  function reflectToolHint() {
    const show = active && ['pebbles','staghorn','trailing-moss','oak-leaf','acorn'].includes(tool);
    hint.hidden = !show;
    hint.textContent = tool==='staghorn' ? wording('点石面附着，点土面栽种。','Tap a rock face to attach the fern, or soil to plant it.') : pourHint;
    if (tool==='trailing-moss') hint.textContent=wording('点景石种垂苔，点土面让它匍匐生长。','Tap a rock to drape moss, or soil to grow a creeping patch.');
    if (tool==='oak-leaf') hint.textContent=wording('点土面铺一片栎叶，用手形工具选中后可旋转。','Tap soil to lay a leaf. Select it with the hand to rotate.');
    if (tool==='acorn') hint.textContent=wording('点坡面落下一颗橡实，看它滚向坡脚。','Tap a slope to drop an acorn and watch it roll.');
    if (show) canvas.setAttribute('aria-describedby','pour-hint');
    else canvas.removeAttribute('aria-describedby');
  }
  function setTool(next) {
    cancelPour();
    tool = next;
    pathTool?.show(active && tool==='path');
    reflectToolHint();
    updateCursor(tool,Boolean(selected));
    for (const button of buttons) button.setAttribute('aria-pressed',String(button.dataset.editorTool===tool));
    for (const palette of palettes) palette.reflect(tool);
    paw.setAttribute('aria-pressed',String(tool==='animal'));
  }
  setTool(tool);
  paw.hidden = false;
  for (const button of buttons) button.addEventListener('click',() => {
    select(null);
    setTool(button.dataset.editorTool);
    const palette = palettes.find(entry=>entry.panel.contains(button));
    if (palette) {
      palette.close();
      canvas.focus({preventScroll:true});
    }
  });
  paw.addEventListener('click',() => {
    const open = paw.getAttribute('aria-expanded')!=='true';
    if (open && !animals.placed.has(selected?.mesh)) {
      select(null);
      setTool('animal');
    }
    showSelectionPanel(open ? 'animal' : null);
  });
  for (const choice of choices) choice.addEventListener('click',async () => {
    const kind = choice.dataset.animal;
    const target = selected?.mesh, pose = animals.placed.get(target);
    if (!pose) {
      select(null);
      setTool('animal');
    }
    animalKind = kind;
    showSelectionPanel(null);
    canvas.focus({preventScroll:true});
    const request = ++choiceRequest;
    const loadFailed = wording('加载失败，点选动物重试。','Could not load this figurine. Select it to retry.');
    try {
      await animals.prepare(kind);
    } catch {
      if (request===choiceRequest) {
        if (pose) animalKind=pose.kind;
        showSelectionPanel('animal');
        feedback.textContent=loadFailed;
      }
      return;
    }
    if (request!==choiceRequest || !pose || pose.kind===kind) return;
    const before = capture();
    animals.remove(target);
    const mesh = animals.add({kind,x:pose.x,z:pose.z,yaw:pose.yaw});
    select({mesh});
    showSelectionPanel(null);
    commit(before);
  });
  document.addEventListener('pointerdown',event => {
    if (!sheet.hidden && !sheet.contains(event.target) && !paw.contains(event.target)) showSelectionPanel(null);
  });
  document.addEventListener('keydown',event => {
    if (event.key==='Escape' && !sheet.hidden) {
      const trigger=sheet.classList.contains('rock-turns') ? move : paw;
      showSelectionPanel(null);
      trigger.focus();
    }
  });
  function rotateSelection(direction) {
    const mesh=selected?.mesh;
    const isRock=rocks.placed.has(mesh) || selected?.item?.canRotate;
    if (!isRock && !animals.placed.has(mesh) && !leaves.placed.has(mesh)) return false;
    const before = capture();
    const angle=direction*Math.PI/12;
    if (selected.item) authored.rotate(selected.item,angle);
    else {
      const collection=isRock ? rocks : leaves.placed.has(mesh) ? leaves : animals;
      const pose=collection.placed.get(mesh);
      pose.yaw+=angle;
      collection.settle(mesh,pose);
    }
    if (isRock) refreshRockSurfaces();
    commit(before);
    return true;
  }
  function removeObject(item,mesh) {
    const rock=rocks.placed.has(mesh) || authoredRocks.includes(mesh);
    if (leaves.placed.has(mesh)) leaves.remove(mesh);
    else if (animals.placed.has(mesh)) animals.remove(mesh);
    else if (item) authored.remove(item);
    else if (rocks.placed.has(mesh)) rocks.remove(mesh);
    else if (plants.planted.has(mesh)) plants.remove(mesh);
    else if (stones.has(mesh)) removeStone(mesh);
    else return false;
    if (rock) refreshRockSurfaces();
    return true;
  }
  document.addEventListener('keydown',event => {
    if (!active || !selected || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || event.target.isContentEditable ||
        event.target.closest?.('input,textarea,select,#preset-sheet')) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selected.deskProp || event.repeat) return;
      const before = capture();
      if (!removeObject(selected.item,selected.mesh)) return;
      event.preventDefault();
      select(null);
      commit(before);
      return;
    }
    const key = event.key.toLowerCase();
    if ((key==='q' || key==='e') && rotateSelection(key==='q' ? 1 : -1)) event.preventDefault();
  });
  document.getElementById('turn-left').addEventListener('click',() => rotateSelection(1));
  document.getElementById('turn-right').addEventListener('click',() => rotateSelection(-1));
  function placingRockPlant() {
    return canMountPlant(tool==='move' ? plants.planted.get(selected?.mesh)?.kind : tool);
  }
  function applyHit(hit) {
    if (!hit?.pickedPoint) return;
    const rock=placingRockPlant() ? rocks.surfaceId(hit.pickedMesh) : undefined;
    const mount=rock!==undefined ? rockMountFromHit(hit,rock) : undefined;
    apply(hit.pickedPoint,hit.pickedMesh,authored?.picked(hit),hit.faceId,mount);
  }
  async function apply(point, mesh, item, faceId, mount) {
    feedback.textContent = '';
    if (tool === 'move' && !selected) {
      if (lamp.meshes.includes(mesh)) select({deskProp:lamp});
      else if (books.meshes.includes(mesh)) select({deskProp:books});
      else if (item || leaves.placed.has(mesh) || rocks.placed.has(mesh) || plants.planted.has(mesh) || animals.placed.has(mesh) || stones.has(mesh)) select({item,mesh});
      return;
    }
    if (tool==='animal') {
      const request = choiceRequest;
      // A tap immediately after choosing a thumbnail still places that animal.
      try { await animals.prepare(animalKind); }
      catch {
        if (request===choiceRequest) feedback.textContent=wording('加载失败，点选动物重试。','Could not load this figurine. Select it to retry.');
        return;
      }
      if (!active || request!==choiceRequest || tool!=='animal') return;
    }
    const before = capture();
    if (tool === 'move') {
      if (selected.deskProp) {
        const {x,z}=point;
        const clear = selected.deskProp===books
          ? books.canStandAt(x,z) && books.clearsCircle(lamp.position.x,lamp.position.z,.405,x,z) && vessel.canPlaceBooks(x,z)
          : lamp.canStandAt(x,z) && vessel.canPlaceLamp(x,z);
        if (mesh!==table || !clear) {
          feedback.textContent=wording('请点瓶旁空出的桌面','Tap a clear spot on the tabletop beside the jar.');
          return;
        }
        const position=[x,z];
        if (selected.deskProp===books) bookPosition=position;
        else lampPosition=position;
        selected.deskProp.positionAt(position);
      } else if (selected.item) {
        authored.move(selected.item,point.x,point.z);
        if (authoredRocks.includes(selected.mesh)) refreshRockSurfaces();
      } else if (rocks.placed.has(selected.mesh)) {
        const pose = rocks.placed.get(selected.mesh);
        Object.assign(pose,{x:point.x,z:point.z});
        rocks.settle(selected.mesh,pose);
        refreshRockSurfaces();
      } else if (animals.placed.has(selected.mesh) || leaves.placed.has(selected.mesh)) {
        const group=leaves.placed.has(selected.mesh) ? leaves : animals;
        const pose=group.placed.get(selected.mesh);
        Object.assign(pose,{x:point.x,z:point.z});
        group.settle(selected.mesh,pose);
      } else if (plants.planted.has(selected.mesh)) {
        plants.move(selected.mesh,point,mount);
      } else {
        const stone = stones.get(selected.mesh);
        const radius = Math.max(...stone.r), limit = 1.30-radius;
        const factor=Math.min(1,limit/Math.hypot(point.x,point.z));
        const x=point.x*factor, z=point.z*factor;
        selected.mesh.position.set(x,heightAt(x,z)+radius,z);
        releaseStone(selected.mesh,stone);
      }
      select(null);
    } else if (tool==='oak-leaf') {
      leaves.add({x:point.x,z:point.z,yaw:Math.random()*2*Math.PI,seed:Math.floor(Math.random()*65536)});
    } else if (tool==='acorn') {
      const seed=Math.floor(Math.random()*65536),r=acornSize(seed),angle=Math.random()*2*Math.PI;
      const y=Math.min(1.81,Math.max(heightAt(point.x,point.z),point.y)+.18);
      const limit=glassInnerRadiusAt(y+r[1],vesselWalls[vessel.type])-r[1]-.015;
      const inset=Math.min(1,limit/(Math.hypot(point.x,point.z)||1));
      createStone({kind:'acorn',seed,r,p:[point.x*inset,y,point.z*inset],
        q:Quaternion.RotationYawPitchRoll(angle,.14,1.19).asArray(),spin:[Math.sin(angle),0,Math.cos(angle)]});
    } else if (tool === 'animal') {
      if (animals.placed.size >= maxAnimals) {
        feedback.textContent = wording('小动物已满，可用橡皮擦移除。','Figurine limit reached. Use the eraser to remove one.');
        return;
      }
      animals.add({kind:animalKind,x:point.x,z:point.z,yaw:0});
    } else if (tool === 'rock') {
      if (rocks.placed.size >= maxRocks) {feedback.textContent = wording('景石已满，可用橡皮擦移除。','Rock limit reached. Use the eraser to remove one.');return;}
      rocks.place(point.x,point.z);
      refreshRockSurfaces();
    } else if (tool==='water') {
      shapeSoil(()=>{
        // Sample the soil without the old silt lip when relocating the pool.
        pool=null;
        pool=placePool(point.x,point.z,heightAt);
      });
    } else if (tool==='erase' && mesh===water.mesh) {
      shapeSoil(()=>{pool=null;});
    } else if (tool === 'soil') {
      if (mounds.length+loose.marks.length >= maxMounds) {feedback.textContent = wording('土丘已满，可用橡皮擦移除。','Soil limit reached. Use the eraser to remove a mound.');return;}
      const shore=nearPool(pool,point.x,point.z);
      if (vessel.type==='bowl') {
        let overflow;
        shapeSoil(()=>{overflow=loose.add(point.x,point.z,soil.baseHeight,shore);});
        deskSoil.emit(overflow);
      } else shapeSoil(() => mounds.push(shore ? [point.x,point.z,'shore'] : [point.x,point.z]));
    } else if (isPlantTool(tool)) {
      if (plants.planted.size >= maxPlants) {
        feedback.textContent = wording('植物已满，可用橡皮擦移除。','Plant limit reached. Use the eraser to remove a plant.');
        return;
      }
      plants.add({kind:tool,x:point.x,z:point.z,yaw:Math.random()*2*Math.PI,...(mount && {mount})});
    } else if (tool === 'moss' || tool === 'cushion') {
      if (patches.length >= maxPatches) {
        feedback.textContent = wording('苔团已满，可用橡皮擦移除。','Moss limit reached. Use the eraser to remove a patch.');
        return;
      }
      const factor=Math.min(1,1.30/(Math.hypot(point.x,point.z) || 1));
      patches.push([point.x*factor,point.z*factor,tool==='moss' ? 'carpet' : 'cushion']);
      moss.rebuild();
    } else if (tool==='erase' && mesh===deskSoil.mesh) {
      deskSoil.erase(point);
    } else if (!removeObject(item,mesh)) {
      const patch = mesh===moss.bed ? moss.patchForFace(faceId) : nearestPoint(patches,point,.21);
      if (patch>=0) {
        patches.splice(patch,1);
        moss.rebuild();
      } else if (originalMoss?.layers.includes(mesh)) {
        if (!originalMoss.erase(point)) return;
        shapeSoil(rebuildBank);
      } else {
        const mound = nearestPoint(mounds,point,.48);
        const looseMark=nearestPoint(loose.marks,point,.48);
        const distance=p=>Math.hypot(p[0]-point.x,p[1]-point.z);
        if (looseMark>=0 && (mound<0 || distance(loose.marks[looseMark])<=distance(mounds[mound])))
          shapeSoil(()=>loose.erase(looseMark));
        else if (mound>=0) shapeSoil(()=>mounds.splice(mound,1));
        else return;
      }
    }
    commit(before);
  }
  scene.onPointerObservable.add(({event}) => {
    if (!active || tool==='pebbles') return;
    if (tool==='path') {
      // Path strokes consume their pointer events. Babylon reports a tap here
      // only for the remaining canvas gestures, after rejecting orbit drags.
      if (event.button===0 && event.isPrimary!==false) finishPath();
      return;
    }
    if (selected?.deskProp) {
      const hit = scene.pick(scene.pointerX,scene.pointerY,m => m.isEnabled() && m.isVisible &&
        (m===table || grounds.has(m) || m.isPickable || lamp.meshes.includes(m) || books.meshes.includes(m)));
      if (hit?.pickedPoint) apply(hit.pickedPoint,hit.pickedMesh);
      return;
    }
    const objects = tool === 'erase' || (tool === 'move' && !selected);
    const planting = tool === 'water' || tool === 'moss' || tool === 'cushion' || tool === 'rock' || isPlantTool(tool) || tool === 'animal' || tool==='oak-leaf' || tool==='acorn';
    const pickRock=placingRockPlant() || tool==='oak-leaf' || (tool==='move' && leaves.placed.has(selected?.mesh));
    const hit = pickGround(scene.pointerX,scene.pointerY,m => m.isEnabled() && (
      grounds.has(m) || (pickRock && rocks.surfaceId(m)!==undefined) || (tool==='erase' && (m===deskSoil.mesh || m===moss.bed || m===water.mesh)) || (tool==='move' && !selected && (lamp.meshes.includes(m) || books.meshes.includes(m))) || (tool==='erase' && originalMoss?.layers.includes(m)) || (!planting && !selected && stones.has(m)) ||
      (objects && (leaves.placed.has(m) || rocks.placed.has(m) || animals.placed.has(m) || (m.isPickable && plants.planted.has(m)) || authored?.pickable(m)))
    ));
    applyHit(hit);
  }, PointerEventTypes.POINTERTAP | PointerEventTypes.POINTERDOUBLETAP);
  canvas.addEventListener('keydown',event => {
    if (!active) return;
    if (event.key === 'Escape') {select(null);return;}
    if (event.key !== 'Enter' || event.repeat || tool==='path') return;
    event.preventDefault();
    if (tool==='pebbles') {pour(new Vector3(0,heightAt(0,0),0));return;}
    if (placingRockPlant()) {
      applyHit(scene.pickWithRay(new Ray(new Vector3(0,3,0),Vector3.Down()),
        m=>m.isEnabled() && (grounds.has(m) || rocks.surfaceId(m)!==undefined)));
      return;
    }
    const centerPlant = (tool==='erase' || (tool==='move' && !selected)) && [...plants.planted.keys()].reverse().find(mesh => Math.hypot(mesh.position.x,mesh.position.z)<.12);
    const centerAnimal = (tool==='move' || tool==='erase') && [...animals.placed.keys()].reverse().find(mesh => Math.hypot(mesh.position.x,mesh.position.z)<.35);
    const centerRock = (tool==='move' || tool==='erase') && [...rocks.placed.keys()].reverse().find(mesh => Math.hypot(mesh.position.x,mesh.position.z)<.18);
    const atCenter=m=>Math.hypot(m.position.x,m.position.z)<.14;
    const centerLitter=(tool==='erase' || (tool==='move' && !selected)) &&
      ([...leaves.placed.keys()].reverse().find(atCenter) ||
       [...stones.keys()].reverse().find(m=>stones.get(m).kind==='acorn' && atCenter(m)));
    const groundAtCenter = tool==='erase' && scene.pickWithRay(
      new Ray(new Vector3(0,3,0),Vector3.Down()),mesh => (grounds.has(mesh) || mesh===water.mesh) && mesh.isEnabled()
    )?.pickedMesh;
    apply(new Vector3(0,heightAt(0,0),0),centerLitter || centerAnimal || centerRock || centerPlant || groundAtCenter || soil.mesh);
  });
  document.getElementById('editor-tools').hidden = false;
  return {setActive(value) {
    if (active && !value) {save();deskSoil.sync();water.clearRipples();}
    cancelPour();
    active = value;
    pathTool?.show(active && tool==='path');
    preset?.pathSoil?.setEnabled(!active || !route);
    library.close();
    books.positionAt(value ? bookPosition : undefined);
    lamp.positionAt(value ? lampPosition : undefined);
    if (value && !vessel.sealed) vessel.parkCork();
    select(null);
    for (const palette of palettes) palette.close();
    canvas.setAttribute('aria-label',value ? editLabel : viewLabel);
    reflectToolHint();
    if (!value) canvas.style.removeProperty('--tool-cursor');
  }};
}
