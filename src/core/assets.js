import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* Optional CC BY 4.0 GLB models. Every model has a procedural fallback: if a
   file is missing or fails to parse, the game simply keeps its built-in low-poly
   scenery and continues to play. */

const MODEL_DIR = './assets/models/';

export const MODEL_DEFS = {
  stump:      { file: 'low-poly-tree-stump.glb',     height: 1.1 },
  log:        { file: 'low-poly-fallen-log.glb',     height: 1.0 },
  cliff:      { file: 'low-poly-cliff.glb',          height: 9.0 },
  deadTree:   { file: 'low-poly-dead-tree.glb',      height: 7.0 },
  autumnTree: { file: 'low-poly-autumn-tree.glb',    height: 7.0 },
  birchTree:  { file: 'low-poly-birch-tree.glb',     height: 7.0 },
  oakTree:    { file: 'low-poly-oak-tree.glb',       height: 8.0 },
  village:    { file: 'medieval_village.glb',        height: 22.0 },
  castle:     { file: 'free_modular_castle_kit.glb', height: 26.0 },
  weapons:    { file: 'free_fantasy_orc_weapons.glb',height: 2.6 }
};

export class AssetLibrary {
  constructor(game) {
    this.game = game;
    this.templates = {};
    this.failed = [];
    this.ready = false;
    this.loader = new GLTFLoader();
    this.materialCache = new Map();
  }

  async loadAll() {
    const entries = Object.entries(MODEL_DEFS);
    await Promise.all(entries.map(async ([key, def]) => {
      try {
        const gltf = await this.loader.loadAsync(MODEL_DIR + def.file);
        const scene = gltf.scene || gltf.scenes?.[0];
        if (!scene) throw new Error('no scene in glTF');
        scene.updateMatrixWorld(true);
        this.simplifyMaterials(scene);
        const box = new THREE.Box3().setFromObject(scene);
        this.templates[key] = { scene, box, def };
      } catch (e) {
        this.failed.push(`${key}: ${e.message || e}`);
        console.warn(`[assets] Could not load ${def.file}; using procedural substitute.`, e);
      }
    }));
    this.ready = true;
    return { loaded: Object.keys(this.templates).length, failed: this.failed.slice() };
  }

  /* PBR materials look inconsistent with the flat-shaded world and cost more
     on low-end GPUs. Convert once per source material to shared Lambert ones,
     preserving base colour and any embedded texture. */
  simplifyMaterials(root) {
    root.traverse(obj => {
      if (!obj.isMesh) return;
      const convert = m => {
        if (!m || !this.materialCache.has(m.uuid)) {
          if (!m) return m;
          const lam = new THREE.MeshLambertMaterial({
            color: m.color ? m.color.clone() : 0xffffff,
            map: m.map || null,
            emissive: m.emissive ? m.emissive.clone() : 0x000000,
            emissiveIntensity: m.emissiveIntensity ?? 1,
            transparent: m.transparent,
            opacity: m.opacity ?? 1,
            side: m.side ?? THREE.FrontSide,
            alphaTest: m.alphaTest ?? 0,
            flatShading: true
          });
          lam.name = m.name || '';
          this.materialCache.set(m.uuid, lam);
        }
        return this.materialCache.get(m.uuid);
      };
      obj.material = Array.isArray(obj.material) ? obj.material.map(convert) : convert(obj.material);
      obj.castShadow = true;
      obj.receiveShadow = true;
    });
  }

  has(key) { return !!this.templates[key]; }

  /* Returns a ready-to-add Object3D, or null when the model is unavailable. */
  create(key, opts = {}) {
    const t = this.templates[key];
    if (!t) return null;
    const obj = t.scene.clone(true);
    const size = new THREE.Vector3();
    t.box.getSize(size);
    let scale = (opts.height || t.def.height) / Math.max(0.001, size.y);
    if (opts.scale) scale *= opts.scale;
    obj.scale.setScalar(scale);
    const x = opts.x || 0, z = opts.z || 0;
    const ground = opts.y ?? (this.game.world ? this.game.world.heightAt(x, z) : 0);
    obj.position.set(x, ground - t.box.min.y * scale + (opts.lift || 0), z);
    obj.rotation.y = opts.rotation || 0;
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    obj.userData.assetKey = key;
    return obj;
  }

  createOr(key, opts, fallback) {
    return this.create(key, opts) || (fallback ? fallback() : null);
  }
}
