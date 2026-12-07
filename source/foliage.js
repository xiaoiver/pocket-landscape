import {prepareHandmadeSurface,prepareRockEngraving} from './handmade-surface.js';
import {bindCelKey,prepareCelLeaf} from './cel-leaves.js';
import {preparePapercut} from './papercut.js';
import {prepareWatercolor} from './watercolor.js';
import {Color3, MaterialPluginBase, PBRMaterial, RawTexture, Texture, Vector3, VertexBuffer} from '@babylonjs/core';

// Retain the painted roughness variation but soften the small, sharp
// highlights that the imported ORM maps give unglazed clay.
class ClayFinish extends MaterialPluginBase {
  constructor(material, lighting) {
    super(material, 'Terracotta finish', 214);
    this.lighting = lighting;
    this.registerForExtraEvents = true;
    this._enable(true);
  }
  getUniforms() {
    return {externalUniforms: ['celKeyLight']};
  }
  hardBindForSubMesh(_buffer, _scene, _engine, subMesh) {
    const effect = subMesh.effect;
    if (!effect) return;
    bindCelKey(effect,this.lighting.cel ? this.lighting : undefined);
  }
  getCustomCode(stage) {
    if (stage !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        uniform vec4 celKeyLight;
        // Each boundary has its own feather in the 0..1 lighting range.
        float animalPaintStep(float light, float edge, float feather) {
          #if __VERSION__ >= 300
            feather = max(feather, .5 * fwidth(light));
          #endif
          return smoothstep(edge - feather, edge + feather, light);
        }
      `,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: 'metallicRoughness.g = mix(.84,metallicRoughness.g,.24);',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #ifndef UNLIT
        if (celKeyLight.w >= 0.) {
          vec3 toLight = normalize(celKeyLight.xyz - vPositionW * celKeyLight.w);
          // Classify the smooth face, then reuse its painted texture for all three colours.
          float visibility = clamp(aggShadow, 0., 1.);
          float light = (.5 + .5 * dot(geometricNormalW, toLight)) * mix(.78, 1., visibility);
          float firstShade = animalPaintStep(light, .29, .060);
          float base = animalPaintStep(light, .59, .026);
          vec3 shadowTint = mix(vec3(.49,.46,.55), vec3(.84,.77,.73), firstShade);
          vec3 tint = mix(shadowTint, vec3(1.13,1.07,.99), base);
          // Paint supplies a broad fill; retain enough incident light for the moving lamp.
          vec3 fill = surfaceAlbedo * aoOut.ambientOcclusionColor * vLightingIntensity.z;
          finalDiffuse = (1.20 * fill * visibility + .59 * finalDiffuse) * tint;
          #ifdef REFLECTION
            finalIrradiance *= .52 * tint;
            finalRadianceScaled *= .55;
          #endif
          #ifdef SPECULARTERM
            finalSpecularScaled *= .45;
          #endif
        }
        #endif
      `,
    };
  }
}

export function prepareClay(material, lighting) {
  if (!(material instanceof PBRMaterial) || material.pluginManager?.getPlugin('Terracotta finish')) return;
  material.specularIntensity = .52;
  new ClayFinish(material, lighting);
  prepareHandmadeSurface(material);
  prepareWatercolor(material, 'animal');
}

// Both Fern 02 clumps share one cutout atlas. At 32:1 minification the
// original 0.5 threshold holds its area; at 64:1 the measured threshold is 0.45.
class FernCoverage extends MaterialPluginBase {
  constructor(material) {
    super(material, 'Fern leaflet coverage', 215);
    this._enable(true);
  }
  getCustomCode(stage) {
    if (stage !== 'fragment') return null;
    return {CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
      #if __VERSION__ >= 300 && defined(ALBEDO) && defined(ALPHATEST)
        vec2 fernTexel = vAlbedoUV * vec2(textureSize(albedoSampler, 0));
        float footprint = max(length(dFdx(fernTexel)), length(dFdy(fernTexel)));
        alpha *= 1. + .14 * smoothstep(28., 85., footprint);
      #endif
    `};
  }
}

// The authored leaves run from edge to edge along U, with their midrib at 0.5.
// Scans use separate atlas islands, so this mask belongs only to procedural leaves.
function bladeMask(scene) {
  const width = 128;
  const rgba = new Uint8Array(width*4).fill(255);
  for (let i = 0; i < width; i++) {
    const across = Math.abs(2*(i+.5)/width - 1);
    const rib = Math.exp(-((across/.085)**2));
    rgba[i*4+3] = Math.round(255*(.68 + .32*across - .42*rib));
  }
  const mask = RawTexture.CreateRGBATexture(rgba,width,1,scene,true,false,Texture.TRILINEAR_SAMPLINGMODE);
  mask.name = 'Leaf blade · diffuse transmission mask';
  mask.gammaSpace = false;
  mask.wrapU = mask.wrapV = Texture.CLAMP_ADDRESSMODE;
  return mask;
}

function velvet(material, intensity) {
  material.sheen.isEnabled = true;
  material.sheen.intensity = intensity;
  material.sheen.roughness = .78;
  material.sheen.color = new Color3(.75,.77,.62);
}

// Each baked fern has its own vertex buffer, but the two share one material.
// Ease card normals toward the crown without changing their facing or the scanned normal map.
function softenFern(mesh) {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!positions || !normals) return;
  const {minimum, maximum} = mesh.getBoundingInfo().boundingBox;
  const height = maximum.y-minimum.y;
  const width = Math.max(maximum.x-minimum.x, maximum.z-minimum.z);
  if (height <= 0 || width <= 0) return;
  const root = Vector3.Zero();
  let count = 0;
  for (let i=0; i<positions.length; i+=3) {
    if (positions[i+1] > minimum.y+.10*height) continue;
    root.x += positions[i];
    root.z += positions[i+2];
    count++;
  }
  if (!count) return;
  root.scaleInPlace(1/count);
  const colors = new Float32Array(positions.length/3*4);
  const crown = Vector3.Zero(), normal = Vector3.Zero();
  for (let i=0; i<positions.length; i+=3) {
    const x = (positions[i]-root.x)/width, z = (positions[i+2]-root.z)/width;
    const y = (positions[i+1]-minimum.y)/height;
    const openness = 1-Math.exp(-16*(x*x+z*z)-8*y*y);
    crown.set(x,.30+.50*y,z).normalize();
    Vector3.FromArrayToRef(normals,i,normal);
    if (Vector3.Dot(normal,crown)<0) crown.negateInPlace();
    Vector3.LerpToRef(normal,crown,.16*openness,normal);
    normal.normalize().toArray(normals,i);
    const light = .73+.27*openness;
    colors.set([light,light,light,1],i/3*4);
  }
  mesh.setVerticesData(VertexBuffer.NormalKind,normals);
  mesh.setVerticesData(VertexBuffer.ColorKind,colors);
}

export function prepareFoliage(scene, meshes) {
  const seen = new Set();
  let mask;
  for (const mesh of meshes) {
    if (/^(Woodland outcrop|Weathered granite)/.test(mesh.name)) prepareRockEngraving(mesh);
    const fern = mesh.name.startsWith('Fern 02');
    if (fern) softenFern(mesh);
    const m = mesh.material;
    if (!(m instanceof PBRMaterial) || seen.has(m)) continue;
    seen.add(m);
    const name = mesh.name;
    const scan = name.startsWith('Pink Angel Fittonia');
    // The Tripo fronds have an atlas. Only the procedural plant has its
    // midribs aligned with U=.5 for the blade masks and paper folds.
    const atlasFern = name==='Giant staghorn fern';
    const staghorn = name==='Staghorn fern';
    const canopy = name.startsWith('Canopy ') || staghorn;
    const fittonia = scan || name.startsWith('Fittonia ·');
    const mossTips = name === 'Living moss · rosettes';

    if (fittonia) prepareHandmadeSurface(m,scan ? 'scan' : 'blade');
    else if (fern || atlasFern || canopy) prepareHandmadeSurface(m,canopy ? 'canopy' : 'fern');
    if (name.startsWith('Woodland outcrop')) m.roughness = .76;
    if (!(fern || atlasFern || canopy || fittonia || mossTips)) {
      // The closed props and the upward-facing ground use their exterior normals.
      // Keep the imported culling mode on legacy card meshes.
      if (/^(Earth ·|River gravel |Woodland outcrop|Weathered granite|Fox ·|Cushion moss · continuous bank)/.test(name)) {
        m.backFaceCulling = true;
        m.twoSidedLighting = false;
      }
      continue;
    }
    // Tripo already modeled both surfaces of each thin frond.
    m.backFaceCulling = atlasFern;
    m.twoSidedLighting = !atlasFern;
    if (mossTips) {
      velvet(m,.10);
      continue;
    }
    preparePapercut(m,fern || atlasFern ? 'fern' : canopy ? 'canopy' : scan ? 'scan' : 'blade');
    prepareWatercolor(m,canopy || (fittonia && !scan) ? 'blade' : 'specimen');
    prepareCelLeaf(m,fittonia,canopy || (fittonia && !scan));
    const tissue = m.subSurface;
    tissue.isTranslucencyEnabled = true;
    // Tint direct backlight as well as HDR irradiance with the original leaf pigment.
    tissue.translucencyColorTexture = m.albedoTexture;
    tissue.translucencyIntensity = fern ? .29 : .19;
    tissue.translucencyColor = fittonia ? new Color3(1,.85,.78) : new Color3(.82,1,.62);
    tissue.maximumThickness = .10;
    if (canopy || (fittonia && !scan)) {
      mask ??= bladeMask(scene);
      tissue.translucencyIntensityTexture = mask;
    }
    if (fern) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = .10;
      m.clearCoat.roughness = .37;
      new FernCoverage(m);
    } else if (fittonia) {
      m.roughness = scan ? .88 : .73;
      m.specularIntensity = .55;
      m.enableSpecularAntiAliasing = true;
      m.metallicF0Factor = .60;
      velvet(m,scan ? .025 : .08);
    } else {
      m.roughness = staghorn || atlasFern ? .91 : .66;
      m.metallicF0Factor = .72;
      if (atlasFern) {
        m.specularIntensity = .48;
        m.enableSpecularAntiAliasing = true;
        velvet(m,.08);
      }
    }
  }
}
