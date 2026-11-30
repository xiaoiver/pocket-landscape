import {MaterialPluginBase} from '@babylonjs/core';
import {prepareHandmadeSurface} from './handmade-surface.js';

class MineralRoughness extends MaterialPluginBase {
  constructor(material) {
    super(material,'Matte mineral grain',220);
    this._enable(true);
  }
  getCustomCode(stage) {
    if (stage!=='fragment') return null;
    return {CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:
      'metallicRoughness.g = mix(metallicRoughness.g, 1.0, .32);'};
  }
}

export function preparePebbleMaterial(material) {
  prepareHandmadeSurface(material,'pebble');
  material.metallicF0Factor=.68;
  if (material.metallicTexture) new MineralRoughness(material);
  else material.roughness=.88;
}
