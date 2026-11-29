import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/utils.js';
import { saveSettings } from '../core/settings.js';

export class CameraRig {
  constructor(game) {
    this.game = game;
    this.camera = game.camera;
    this.yaw = Math.PI;
    this.pitch = 0.22;
    this.distance = game.settings.cameraDistance;
    this.shakeAmount = 0;
    this.ray = new THREE.Raycaster();
    this.ray.far = 12;
    this.tmp = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.desired = new THREE.Vector3();
    this.menuTime = 0;
    this.cine = null;
    this.camera.position.set(0, 9, 24);
    this.camera.lookAt(0, 2, 0);

    // First-person view. A lightweight weapon viewmodel is parented to the
    // camera so it always renders, even though the hero rig is hidden.
    this.mode = game.settings.cameraMode === 'first' ? 'first' : 'third';
    this.hiddenForCine = false;
    this.viewModel = this.makeViewModel();
    this.camera.add(this.viewModel);
    game.scene.add(game.camera); // render camera children (the viewmodel)
    this.vmBase = this.viewModel.position.clone();
    this.vmRot = this.viewModel.rotation.clone();
    this.applyVisibility();
  }

  makeViewModel() {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.66, 0.07),
      new THREE.MeshBasicMaterial({ color: 0xd9dee8 }));
    blade.position.y = 0.34; g.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 4),
      new THREE.MeshBasicMaterial({ color: 0xeef2f8 }));
    tip.position.y = 0.75; g.add(tip);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.055, 0.09),
      new THREE.MeshBasicMaterial({ color: 0xd8b46a }));
    guard.position.y = 0.02; g.add(guard);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.07),
      new THREE.MeshBasicMaterial({ color: 0x543a2a }));
    grip.position.y = -0.12; g.add(grip);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x2f4f6e }));
    hand.position.y = -0.2; g.add(hand);
    g.position.set(0.46, -0.42, -0.85);
    g.rotation.set(-0.18, -0.12, -0.34);
    g.visible = false;
    return g;
  }

  applyVisibility() {
    const p = this.game.player;
    if (p?.rig) p.rig.root.visible = this.mode === 'third' && !this.hiddenForCine;
    if (this.viewModel) this.viewModel.visible = this.mode === 'first' && !this.hiddenForCine;
  }

  setMode(mode, silent = false) {
    this.mode = mode === 'first' ? 'first' : 'third';
    this.game.settings.cameraMode = this.mode;
    saveSettings(this.game.settings);
    this.applyVisibility();
    if (!silent) this.game.ui?.toast(this.mode === 'first' ? 'FIRST-PERSON VIEW' : 'THIRD-PERSON VIEW', 'sub');
  }

  toggleMode() { this.setMode(this.mode === 'first' ? 'third' : 'first'); }

  shake(v) { this.shakeAmount = Math.min(1.4, this.shakeAmount + v); }

  menuUpdate(dt) {
    this.menuTime += dt;
    const a = this.menuTime * 0.075;
    this.camera.position.set(Math.sin(a) * 30, 12 + Math.sin(a * 0.7) * 3, Math.cos(a) * 30);
    this.camera.lookAt(0, 3.5, -4);
    if (this.viewModel) this.viewModel.visible = false;
  }

  update(dt) {
    const p = this.game.player;
    if (!p) return;

    if (this.cine) { this.updateCinematic(dt); return; }

    const input = this.game.input;
    if (input.locked) {
      const s = this.game.settings.sensitivity;
      this.yaw -= input.mouse.dx * 0.0023 * s;
      const lim = this.mode === 'first' ? [-1.15, 1.15] : [-0.55, 1.05];
      this.pitch = clamp(this.pitch + (this.game.settings.invertY ? -1 : 1) * input.mouse.dy * 0.0020 * s, lim[0], lim[1]);
      if (input.mouse.wheel && this.mode === 'third') this.distance = clamp(this.distance + input.mouse.wheel * 0.6, 3, 10);
    }

    if (this.mode === 'first') {
      this.updateFirstPerson(dt, p);
      return;
    }

    this.focus.set(p.position.x, p.position.y + 1.65, p.position.z);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const offX = Math.sin(this.yaw) * cp, offZ = Math.cos(this.yaw) * cp;
    this.desired.set(
      this.focus.x + offX * this.distance,
      this.focus.y + sp * this.distance + 0.35,
      this.focus.z + offZ * this.distance
    );

    // Camera collision: pull in when a wall is between focus and camera.
    const dir = this.tmp.copy(this.desired).sub(this.focus);
    const len = dir.length(); dir.normalize();
    this.ray.set(this.focus, dir); this.ray.far = len;
    const hits = this.ray.intersectObjects(this.game.world.cameraMeshes, false);
    if (hits.length) {
      const d = Math.max(1.4, hits[0].distance - 0.45);
      this.desired.copy(this.focus).addScaledVector(dir, d);
    }

    const k = 1 - Math.exp(-14 * dt);
    this.camera.position.lerp(this.desired, k);
    if (this.shakeAmount > 0) {
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.6);
      const s = this.shakeAmount * 0.16;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(this.focus);
  }

  updateFirstPerson(dt, p) {
    const eye = 1.62 - (p.dodge ? 0.32 : 0);
    this.focus.set(p.position.x, p.position.y + eye, p.position.z);
    this.camera.position.copy(this.focus);

    if (this.shakeAmount > 0) {
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.6);
      const s = this.shakeAmount * 0.09;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }

    const cp = Math.cos(this.pitch);
    const fx = -Math.sin(this.yaw) * cp;
    const fy = -Math.sin(this.pitch);
    const fz = -Math.cos(this.yaw) * cp;
    this.camera.lookAt(this.focus.x + fx, this.focus.y + fy, this.focus.z + fz);

    // Weapon viewmodel: idle bob, attack swing and blocking raise.
    const vm = this.viewModel;
    if (vm) {
      vm.visible = true;
      const t = this.game.world?.time || 0;
      const bob = Math.sin(t * 9) * clamp(p.speed / 5, 0, 1) * 0.014;
      const a = p.attack;
      const phase = a ? clamp(a.t / a.duration, 0, 1) : 0;
      const swing = a ? Math.sin(phase * Math.PI) : 0;
      const heavy = a?.type === 'heavy';
      vm.position.set(
        this.vmBase.x - swing * (heavy ? 0.32 : 0.2) - (p.blocking ? 0.16 : 0),
        this.vmBase.y + bob + swing * 0.1 + (p.blocking ? 0.08 : 0),
        this.vmBase.z - swing * (heavy ? 0.22 : 0.12)
      );
      vm.rotation.set(
        this.vmRot.x - swing * 0.45,
        this.vmRot.y,
        this.vmRot.z + swing * (heavy ? 1.15 : 0.8) + (p.blocking ? 0.48 : 0)
      );
    }
  }

  /* frames: [{ dur, pos:[x,y,z] | 'orbit', look:[x,y,z], title, sub }] */
  startCinematic(frames, onDone) {
    this.cine = { frames, index: 0, t: 0, onDone, start: this.camera.position.clone() };
    // In first-person the hero rig is hidden; show it for the cutscene so the
    // cinematic camera has a character to frame.
    this.hiddenForCine = this.mode === 'first';
    if (this.hiddenForCine) this.applyVisibility();
    const f = frames[0];
    this.game.ui.showCinematic(f.title || '', f.sub || '');
  }

  restoreAfterCinematic() {
    if (!this.hiddenForCine) return;
    this.hiddenForCine = false;
    this.applyVisibility();
  }

  skipCinematic() {
    if (!this.cine) return;
    const done = this.cine.onDone;
    this.cine = null;
    this.restoreAfterCinematic();
    this.game.ui.hideCinematic();
    if (done) done();
  }

  updateCinematic(dt) {
    const c = this.cine, f = c.frames[c.index];
    c.t += dt;
    const p = clamp(c.t / f.dur, 0, 1);
    const e = smoothstep(0, 1, p);
    let to;
    const anchor = this.game.player ? this.game.player.position : { x: 0, y: 0, z: 0 };
    if (f.pos === 'orbit') {
      const a = (c.index * 1.3 + p * 1.6) + 2.2;
      to = new THREE.Vector3(anchor.x + Math.sin(a) * 9, anchor.y + 4.2, anchor.z + Math.cos(a) * 9);
    } else if (Array.isArray(f.pos)) {
      to = new THREE.Vector3(f.pos[0], f.pos[1], f.pos[2]);
    } else {
      to = new THREE.Vector3(anchor.x + 5, anchor.y + 4, anchor.z + 7);
    }
    if (c.t < 0.01) c.frameStart = this.camera.position.clone();
    this.camera.position.lerpVectors(c.frameStart || c.start, to, e);
    let look = f.look
      ? new THREE.Vector3(f.look[0], f.look[1], f.look[2])
      : new THREE.Vector3(anchor.x, anchor.y + 1.5, anchor.z);
    this.camera.lookAt(look);
    this.game.ui.setCine(f.title || '', p > 0.28 ? (f.sub || '') : '');
    if (c.t >= f.dur) {
      c.index++; c.t = 0; c.frameStart = this.camera.position.clone();
      if (c.index >= c.frames.length) {
        const done = c.onDone;
        this.cine = null;
        this.restoreAfterCinematic();
        this.game.ui.hideCinematic();
        if (done) done();
      } else {
        const nf = c.frames[c.index];
        this.game.ui.setCine(nf.title || '', '');
      }
    }
  }
}
