/* Procedural low-poly humanoids. Shared geometry cache + a tiny pose rig.
   A real CC0 GLB can replace any of these later without touching game logic. */
import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep } from '../core/utils.js';

const boxCache = new Map();
function box(w, h, d) {
  const key = `${w}_${h}_${d}`;
  if (!boxCache.has(key)) boxCache.set(key, new THREE.BoxGeometry(w, h, d));
  return boxCache.get(key);
}
const coneCache = new Map();
function cone(r, h, seg) {
  const key = `${r}_${h}_${seg}`;
  if (!coneCache.has(key)) coneCache.set(key, new THREE.ConeGeometry(r, h, seg));
  return coneCache.get(key);
}
function material(color, extra = {}) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

/**
 * Build a humanoid. Returns an object with the root Object3D and an animate()
 * that drives every limb — there are no imported animation clips.
 */
export function createHumanoid(kind, palette, opts = {}) {
  const scale = opts.scale ?? 1;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.scale.setScalar(scale);

  const mats = {
    cloth: material(palette.cloth), trim: material(palette.trim), skin: material(palette.skin),
    hair: material(palette.hair), metal: material(palette.metal), leather: material(palette.leather),
    accent: material(palette.accent, { emissive: palette.accent, emissiveIntensity: 0.18 }),
    dark: material(0x171b24)
  };
  const allMats = Object.values(mats);

  // Torso / head
  body.add(mesh(box(0.68, 0.82, 0.38), mats.cloth, 0, 1.29, 0));
  const plate = mesh(box(0.74, 0.48, 0.43), mats.metal, 0, 1.40, 0.02);
  plate.visible = kind !== 'villager'; body.add(plate);
  body.add(mesh(box(0.72, 0.11, 0.42), mats.leather, 0, 0.92, 0));
  body.add(mesh(box(0.60, 0.32, 0.38), mats.cloth, 0, 0.77, 0));
  body.add(mesh(box(0.16, 0.12, 0.16), mats.skin, 0, 1.76, 0));
  body.add(mesh(box(0.42, 0.44, 0.40), mats.skin, 0, 1.99, 0));
  body.add(mesh(box(0.46, 0.16, 0.44), mats.hair, 0, 2.18, -0.01));
  const eyeGeo = box(0.08, 0.055, 0.03);
  const eyeMat = kind === 'boss'
    ? material(0xff5a3c, { emissive: 0xff4020, emissiveIntensity: 2 })
    : material(0x20242c);
  body.add(mesh(eyeGeo, eyeMat, -0.11, 2.01, 0.205));
  body.add(mesh(eyeGeo, eyeMat, 0.11, 2.01, 0.205));

  if (kind === 'boss' || opts.horns) {
    const hornMat = material(0x2b2b2e, { emissive: 0x330d0d, emissiveIntensity: 0.4 });
    const hl = mesh(cone(0.10, 0.48, 5), hornMat, -0.22, 2.42, -0.02);
    const hr = mesh(cone(0.10, 0.48, 5), hornMat, 0.22, 2.42, -0.02);
    hl.rotation.z = 0.42; hr.rotation.z = -0.42;
    body.add(hl, hr);
  }
  if (opts.cape !== false) {
    const capeMat = material(palette.cloth, { side: THREE.DoubleSide });
    const cape = mesh(new THREE.PlaneGeometry(0.74, 0.95), capeMat, 0, 1.30, -0.24);
    cape.rotation.x = 0.13; body.add(cape);
  }

  // Arms: shoulder -> upper -> elbow -> lower -> hand
  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.43, 1.58, 0);
    shoulder.add(mesh(box(0.22, 0.22, 0.24), mats.trim, 0, -0.02, 0));
    shoulder.add(mesh(box(0.20, 0.50, 0.20), mats.cloth, 0, -0.28, 0));
    const elbow = new THREE.Group(); elbow.position.y = -0.53;
    elbow.add(mesh(box(0.18, 0.44, 0.18), mats.leather, 0, -0.22, 0));
    const hand = mesh(box(0.19, 0.18, 0.19), mats.skin, 0, -0.47, 0);
    elbow.add(hand); shoulder.add(elbow); body.add(shoulder);
    return { shoulder, elbow, hand };
  }
  const arms = { l: makeArm(-1), r: makeArm(1) };

  function makeLeg(side) {
    const hip = new THREE.Group(); hip.position.set(side * 0.18, 0.74, 0);
    hip.add(mesh(box(0.24, 0.46, 0.26), mats.cloth, 0, -0.23, 0));
    const knee = new THREE.Group(); knee.position.y = -0.46;
    knee.add(mesh(box(0.22, 0.42, 0.24), mats.leather, 0, -0.21, 0));
    knee.add(mesh(box(0.26, 0.14, 0.38), mats.dark, 0, -0.44, 0.07));
    hip.add(knee); body.add(hip);
    return { hip, knee };
  }
  const legs = { l: makeLeg(-1), r: makeLeg(1) };

  // Weapon
  const weapon = new THREE.Group();
  const weaponType = opts.weapon || 'sword';
  if (weaponType !== 'none') {
  if (weaponType === 'axe') {
    weapon.add(mesh(box(0.09, 1.05, 0.09), mats.leather, 0, -0.48, 0));
    const blade = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.07, 6, 1), mats.metal, 0.16, -0.92, 0);
    blade.rotation.z = Math.PI / 2; weapon.add(blade);
    const spike = mesh(cone(0.16, 0.36, 4), mats.metal, -0.21, -0.92, 0);
    spike.rotation.z = Math.PI / 2; weapon.add(spike);
  } else if (weaponType === 'staff') {
    weapon.add(mesh(box(0.07, 1.5, 0.07), mats.leather, 0, -0.7, 0));
    weapon.add(mesh(new THREE.IcosahedronGeometry(0.18, 0), mats.accent, 0, -1.5, 0));
  } else {
    weapon.add(mesh(box(0.10, 0.22, 0.10), mats.leather, 0, -0.06, 0));
    weapon.add(mesh(box(0.38, 0.07, 0.10), mats.trim, 0, -0.18, 0));
    weapon.add(mesh(box(0.095, 0.92, 0.045), mats.metal, 0, -0.66, 0));
    const tip = mesh(cone(0.07, 0.18, 4), mats.metal, 0, -1.20, 0);
    tip.rotation.x = Math.PI;
    weapon.add(tip);
  }
  weapon.position.set(0, -0.48, 0.02);
  arms.r.elbow.add(weapon);
  }

  // Shield for the hero only
  let shield = null;
  if (opts.shield) {
    shield = new THREE.Group();
    const disc = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 8), mats.metal, 0, 0, 0);
    disc.rotation.x = Math.PI / 2;
    const boss = mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.11, 8), mats.trim, 0, 0, 0.06);
    boss.rotation.x = Math.PI / 2;
    shield.add(disc, boss);
    shield.position.set(0, -0.28, 0.16);
    arms.l.elbow.add(shield);
  }

  const state = { t: 0, flash: 0, dead: 0, pose: { lArm: 0, rArm: 0, lLeg: 0, rLeg: 0, bodyX: 0, bodyY: 0, bodyZ: 0, lift: 0 } };

  function animate(p, dt) {
    state.t += dt;
    const pose = state.pose;
    const speedFactor = clamp((p.speed || 0) / 5, 0, 1.6);
    const cycle = state.t * (5.5 + (p.speed || 0) * 0.85);
    const stride = Math.sin(cycle) * speedFactor;

    // Base locomotion
    let lArm = stride * 0.55, rArm = -stride * 0.55;
    let lLeg = -stride * 0.62, rLeg = stride * 0.62;
    let bodyX = 0.04 + speedFactor * 0.11, bodyY = 0, bodyZ = 0, lift = Math.abs(Math.sin(cycle)) * 0.045 * speedFactor;
    let lElbow = -0.15, rElbow = -0.25;

    if (p.attack) {
      const a = clamp(p.attackPhase, 0, 1);
      const heavy = p.attackType === 'heavy';
      if (a < 0.32) {
        const w = smoothstep(0, 0.32, a);
        rArm = lerp(0, heavy ? -2.35 : -2.05, w);
        lArm = lerp(0, heavy ? -2.0 : -0.5, w);
        bodyY = -0.45 * w;
      } else if (a < 0.62) {
        const s = smoothstep(0.32, 0.62, a);
        rArm = lerp(heavy ? -2.35 : -2.05, heavy ? 1.45 : 1.15, s);
        lArm = lerp(heavy ? -2.0 : -0.5, heavy ? 0.9 : -0.1, s);
        bodyY = lerp(-0.45, 0.48, s);
      } else {
        const r = smoothstep(0.62, 1, a);
        rArm = lerp(heavy ? 1.45 : 1.15, 0, r);
        lArm = lerp(heavy ? 0.9 : -0.1, 0, r);
        bodyY = lerp(0.48, 0, r);
      }
      lLeg *= 0.2; rLeg *= 0.2; lElbow = -0.5; rElbow = -0.35;
      bodyX = 0.12;
    } else if (p.blocking) {
      lArm = -1.25; rArm = -1.0; lElbow = -1.3; rElbow = -1.1;
      bodyX = -0.12; lLeg *= 0.3; rLeg *= 0.3;
    } else if (p.hurt > 0) {
      const h = Math.sin(p.hurt * Math.PI);
      bodyX = -0.42 * h; bodyZ = 0.18 * h;
      lArm = -0.9 * h; rArm = -0.7 * h;
    } else if (p.dodge) {
      const d = clamp(p.dodgePhase, 0, 1);
      bodyX = -Math.sin(d * Math.PI) * 1.25;
      lift = Math.sin(d * Math.PI) * 0.30;
      lArm = -1.1; rArm = -1.1; lLeg = -0.9; rLeg = -0.9;
    } else if (p.dead) {
      state.dead = Math.min(1, state.dead + dt * 1.9);
      bodyZ = -Math.PI * 0.48 * smoothstep(0, 1, state.dead);
      bodyX = 0.3 * state.dead;
      lift = -0.35 * state.dead;
      lArm = -0.8 * state.dead; rArm = -0.8 * state.dead;
    } else {
      state.dead = 0;
    }

    const k = 1 - Math.exp(-(p.attack || p.dodge || p.hurt ? 22 : 13) * dt);
    pose.lArm = lerp(pose.lArm, lArm, k); pose.rArm = lerp(pose.rArm, rArm, k);
    pose.lLeg = lerp(pose.lLeg, lLeg, k); pose.rLeg = lerp(pose.rLeg, rLeg, k);
    pose.bodyX = lerp(pose.bodyX, bodyX, k); pose.bodyY = lerp(pose.bodyY, bodyY, k);
    pose.bodyZ = lerp(pose.bodyZ, bodyZ, k); pose.lift = lerp(pose.lift, lift, k);

    arms.l.shoulder.rotation.x = pose.lArm; arms.r.shoulder.rotation.x = pose.rArm;
    arms.l.elbow.rotation.x = lElbow; arms.r.elbow.rotation.x = rElbow;
    legs.l.hip.rotation.x = pose.lLeg; legs.r.hip.rotation.x = pose.rLeg;
    body.rotation.x = pose.bodyX; body.rotation.y = pose.bodyY; body.rotation.z = pose.bodyZ;
    body.position.y = pose.lift;

    if (state.flash > 0) {
      state.flash = Math.max(0, state.flash - dt * 5);
      allMats.forEach(m => { m.emissive?.setRGB(state.flash * 0.9, state.flash * 0.05, state.flash * 0.05); });
    }
  }

  function flash() { state.flash = 0.55; }
  function setArmorLevel(level) {
    mats.metal.color.setHex(level >= 3 ? 0xe0d7c2 : level >= 2 ? 0xd0d6df : palette.metal);
    mats.trim.color.setHex(level >= 2 ? 0xf0d28a : palette.trim);
  }

  return { root, body, arms, legs, weapon, shield, animate, flash, setArmorLevel, mats, kind };
}
