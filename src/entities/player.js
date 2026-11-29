import * as THREE from 'three';
import { PALETTE, WORLD } from '../core/config.js';
import { clamp, damp, dist2, angleTowards, angleDelta } from '../core/utils.js';
import { createHumanoid } from './character.js';

const LIGHT = {
  damage: [20, 23, 33], duration: [0.52, 0.56, 0.74], range: [2.9, 3.0, 3.35], stamina: [11, 12, 16]
};
const HEAVY = { damage: 48, duration: 0.96, range: 3.6, stamina: 26 };

export class Player {
  constructor(game) {
    this.game = game;
    this.rig = createHumanoid('hero', PALETTE.hero, { weapon: 'sword', shield: true });
    game.scene.add(this.rig.root);

    this.position = new THREE.Vector3(WORLD.start.x, 0, WORLD.start.z);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI;
    this.level = 1;
    this.xp = 0;
    this.maxHp = 100; this.hp = 100;
    this.maxStamina = 100; this.stamina = 100;
    this.potions = 3;
    this.grounded = true;
    this.attack = null;
    this.combo = -1; this.comboTimer = 0;
    this.dodge = null;
    this.blocking = false;
    this.guardBroken = 0;
    this.hurt = 0;
    this.invuln = 0;
    this.staminaDelay = 0;
    this.stepTimer = 0;
    this.dead = false;
    this.alive = true;
    this.target = null;
    this.speed = 0;
    this.playTime = 0;
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
  }

  get xpNeed() { return Math.round(100 * Math.pow(this.level, 1.32)); }
  get attacking() { return !!this.attack; }

  reset() {
    this.position.set(WORLD.start.x, this.game.world.heightAt(WORLD.start.x, WORLD.start.z), WORLD.start.z);
    this.velocity.set(0, 0, 0); this.yaw = Math.PI;
    this.hp = this.maxHp; this.stamina = this.maxStamina;
    this.dead = false; this.alive = true; this.attack = null; this.dodge = null;
    this.hurt = 0; this.invuln = 0; this.guardBroken = 0;
    this.rig.root.position.copy(this.position);
  }

  update(dt) {
    if (this.dead) { this.rig.animate({ dead: true, speed: 0 }, dt); return; }
    this.playTime += dt;
    const input = this.game.input;
    const cam = this.game.cameraRig;

    this.hurt = Math.max(0, this.hurt - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.guardBroken = Math.max(0, this.guardBroken - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    this.staminaDelay = Math.max(0, this.staminaDelay - dt);

    // ---- desired direction from camera ----
    const w = (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0) - (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0);
    const d = (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) - (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0);
    const cy = cam.yaw;
    const dx = -Math.sin(cy) * w + Math.cos(cy) * d;
    const dz = -Math.cos(cy) * w - Math.sin(cy) * d;
    const len = Math.hypot(dx, dz);
    const nx = len > 0 ? dx / len : 0, nz = len > 0 ? dz / len : 0;

    // ---- action input ----
    if (input.hit('Digit1')) this.usePotion();
    if (input.hit('KeyQ')) this.startDodge(nx, nz);
    if (input.clicked(0)) this.startAttack('light');
    if (input.hit('KeyE')) this.startAttack('heavy');
    this.blocking = input.holding(2) && !this.attack && !this.dodge && this.stamina > 1 && this.guardBroken <= 0;

    // ---- movement ----
    let moveSpeed = this.blocking ? 2.3 : this.attacking ? 2.0 : 5.4;
    const wantSprint = input.down('ShiftLeft') && !this.blocking && !this.attacking && !this.dodge && this.stamina > 2;
    if (wantSprint && len > 0) { moveSpeed = 8.7; this.stamina = Math.max(0, this.stamina - 17 * dt); this.staminaDelay = 0.55; }
    const targetVX = this.dodge ? this.dodge.vx : nx * moveSpeed;
    const targetVZ = this.dodge ? this.dodge.vz : nz * moveSpeed;
    const accel = this.dodge ? 30 : (this.grounded ? 18 : 8);
    this.velocity.x = damp(this.velocity.x, targetVX, accel, dt);
    this.velocity.z = damp(this.velocity.z, targetVZ, accel, dt);
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);

    // Slide against simple colliders, axis by axis.
    const r = 0.42;
    let px = this.position.x + this.velocity.x * dt;
    let pz = this.position.z + this.velocity.z * dt;
    if (!this.game.world.isBlocked(px, this.position.z, r)) this.position.x = px; else this.velocity.x *= 0.2;
    if (!this.game.world.isBlocked(this.position.x, pz, r)) this.position.z = pz; else this.velocity.z *= 0.2;
    this.position.x = clamp(this.position.x, -114, 114);
    this.position.z = clamp(this.position.z, -114, 114);

    // ---- jump / gravity ----
    if (input.hit('Space') && this.grounded && !this.dodge && this.guardBroken <= 0) {
      this.velocity.y = 8.4; this.grounded = false; this.game.audio.sfx('jump');
    }
    this.velocity.y -= 23 * dt;
    this.position.y += this.velocity.y * dt;
    const ground = this.game.world.heightAt(this.position.x, this.position.z);
    if (this.position.y <= ground) {
      if (!this.grounded && this.velocity.y < -3) this.game.audio.sfx('land');
      this.position.y = ground; this.velocity.y = 0; this.grounded = true;
    }

    // ---- facing ----
    let faceTarget = null;
    if (this.attack || this.blocking) faceTarget = this.getSoftTarget();
    if (faceTarget) {
      const a = Math.atan2(faceTarget.position.x - this.position.x, faceTarget.position.z - this.position.z);
      this.yaw = angleTowards(this.yaw, a, dt * 9);
    } else if (this.speed > 0.4 && !this.dodge) {
      this.yaw = angleTowards(this.yaw, Math.atan2(this.velocity.x, this.velocity.z), dt * 11);
    }

    // ---- stamina regen ----
    if (this.staminaDelay <= 0 && !this.blocking && !wantSprint) {
      this.stamina = Math.min(this.maxStamina, this.stamina + 24 * dt);
    }

    // ---- attack timeline ----
    if (this.attack) {
      this.attack.t += dt;
      const a = this.attack;
      const p = a.t / a.duration;
      if (!a.hit && p >= (a.type === 'heavy' ? 0.36 : 0.28) && p <= 0.78) {
        a.hit = true;
        this.resolveHit(a);
      }
      if (a.t >= a.duration) { this.attack = null; }
    }
    if (this.dodge) {
      this.dodge.t += dt;
      if (this.dodge.t >= this.dodge.duration) this.dodge = null;
      else if (this.dodge.t > 0.09 && this.dodge.t < 0.45) this.invuln = Math.max(this.invuln, 0.04);
    }

    // ---- footsteps ----
    if (this.grounded && this.speed > 2 && !this.dodge) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) { this.game.audio.footstep(); this.stepTimer = wantSprint ? 0.27 : 0.39; }
    } else this.stepTimer = 0.1;

    // ---- rig + placement ----
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
    this.rig.animate({
      speed: this.speed, attack: !!this.attack,
      attackPhase: this.attack ? clamp(this.attack.t / this.attack.duration, 0, 1) : 0,
      attackType: this.attack?.type, blocking: this.blocking,
      hurt: this.hurt / 0.35, dodge: !!this.dodge,
      dodgePhase: this.dodge ? this.dodge.t / this.dodge.duration : 0,
      dead: false
    }, dt);

    // Soft target marker
    this.target = this.getSoftTarget();
    this.game.ui.setTarget(this.target);
  }

  getSoftTarget() {
    let best = null, bestScore = -Infinity;
    const forwardX = Math.sin(this.yaw), forwardZ = Math.cos(this.yaw);
    for (const e of this.game.enemies) {
      if (!e.alive) continue;
      const dx = e.position.x - this.position.x, dz = e.position.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 7) continue;
      const dot = (dx * forwardX + dz * forwardZ) / Math.max(0.001, dist);
      const score = dot * 3 - dist * 0.2;
      if (dot > 0.15 && score > bestScore) { best = e; bestScore = score; }
    }
    return best;
  }

  startAttack(type) {
    if (this.attack || this.dodge || this.blocking || this.dead || this.guardBroken > 0) return;
    if (type === 'light') {
      this.combo = this.comboTimer > 0 ? (this.combo + 1) % 3 : 0;
      const cost = LIGHT.stamina[this.combo];
      if (this.stamina < cost) { this.game.audio.sfx('deny'); return; }
      this.stamina -= cost; this.staminaDelay = 0.65;
      this.attack = { type: 'light', index: this.combo, t: 0, duration: LIGHT.duration[this.combo], hit: false };
      this.comboTimer = 0.75;
      this.game.audio.sfx('swing');
    } else {
      if (this.stamina < HEAVY.stamina) { this.game.audio.sfx('deny'); return; }
      this.stamina -= HEAVY.stamina; this.staminaDelay = 0.8; this.combo = -1; this.comboTimer = 0;
      this.attack = { type: 'heavy', index: 0, t: 0, duration: HEAVY.duration, hit: false };
      this.game.audio.sfx('heavy');
    }
    const t = this.getSoftTarget();
    if (t) this.yaw = Math.atan2(t.position.x - this.position.x, t.position.z - this.position.z);
  }

  resolveHit(a) {
    const heavy = a.type === 'heavy';
    const range = heavy ? HEAVY.range : LIGHT.range[a.index];
    const dmg = (heavy ? HEAVY.damage : LIGHT.damage[a.index]) + (this.level - 1) * 4;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let hits = 0;
    for (const e of this.game.enemies) {
      if (!e.alive) continue;
      const dx = e.position.x - this.position.x, dz = e.position.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + (e.radius || 0)) continue;
      const dot = dist < 0.01 ? 1 : (dx * fx + dz * fz) / dist;
      if (dot < (heavy ? -0.1 : 0.15)) continue;
      e.takeDamage(dmg, this.position, heavy ? 'heavy' : 'light');
      hits++;
    }
    if (hits > 0) {
      this.game.audio.sfx('hit');
      this.game.cameraRig.shake(heavy ? 0.4 : 0.22);
      const px = this.position.x + fx * 1.7, pz = this.position.z + fz * 1.7;
      this.game.spawnBurst(px, this.position.y + 1.3, pz, heavy ? 14 : 8, 0xffd087);
      if (heavy) this.game.spawnRing(px, this.position.y + 0.05, pz, 2.6, 0xe0b060);
    }
  }

  startDodge(nx, nz) {
    if (this.dodge || this.dead || this.stamina < 24 || this.guardBroken > 0) return;
    if (!nx && !nz) { nx = Math.sin(this.yaw); nz = Math.cos(this.yaw); }
    this.stamina -= 24; this.staminaDelay = 0.7;
    this.attack = null;
    this.dodge = { t: 0, duration: 0.58, vx: nx * 13.5, vz: nz * 13.5 };
    this.yaw = Math.atan2(nx, nz);
    this.game.audio.sfx('dodge');
  }

  takeDamage(amount, sourcePos, opts = {}) {
    if (this.dead || this.invuln > 0 || this.game.state !== 'PLAYING') return 'miss';
    const srcAngle = Math.atan2(sourcePos.x - this.position.x, sourcePos.z - this.position.z);
    const facing = Math.abs(angleDelta(this.yaw, srcAngle)) < Math.PI * 0.62;
    if (this.blocking && facing && this.stamina > 4) {
      this.stamina = Math.max(0, this.stamina - 20);
      this.staminaDelay = 0.9;
      this.game.audio.sfx('block');
      this.game.spawnBurst(this.position.x, this.position.y + 1.3, this.position.z, 7, 0x9fd9ff);
      if (this.stamina <= 0) { this.guardBroken = 1.1; this.game.ui.toast('GUARD BROKEN', 'bad'); }
      return 'blocked';
    }
    const dmg = Math.round(amount * (this.blocking ? 0.5 : 1));
    this.hp = Math.max(0, this.hp - dmg);
    this.hurt = 0.35; this.invuln = 0.22;
    this.rig.flash(); this.game.audio.sfx('hurt');
    this.game.ui.flashDamage(); this.game.cameraRig.shake(0.55);
    this.game.spawnBurst(this.position.x, this.position.y + 1.2, this.position.z, 6, 0xff5544);
    if (this.hp <= 0) this.die();
    return 'hit';
  }

  die() {
    if (this.dead) return;
    this.dead = true; this.alive = false;
    this.attack = null; this.dodge = null; this.blocking = false;
    this.game.audio.sfx('enemyDie');
    this.game.onPlayerDeath();
  }

  usePotion() {
    if (this.potions <= 0) { this.game.audio.sfx('deny'); this.game.ui.toast('No potions left', 'bad'); return; }
    if (this.hp >= this.maxHp) { this.game.audio.sfx('deny'); this.game.ui.toast('Health is already full'); return; }
    this.potions--; this.hp = Math.min(this.maxHp, this.hp + 45);
    this.game.audio.sfx('potion');
    this.game.spawnBurst(this.position.x, this.position.y + 1.2, this.position.z, 12, 0xff88bb);
    this.game.ui.toast('+45 HEALTH', 'good');
    this.game.autosave();
  }

  gainXp(amount) {
    this.xp += amount;
    this.game.ui.toast(`+${amount} EXPERIENCE`, 'good');
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.level++;
      this.maxHp += 16; this.hp = this.maxHp;
      this.maxStamina += 8; this.stamina = this.maxStamina;
      this.potions++;
      this.rig.setArmorLevel(this.level);
      this.game.audio.sfx('level');
      this.game.ui.toast(`LEVEL ${this.level}`, 'good');
      this.game.ui.toast('Vitality and equipment improved', 'sub');
      this.game.spawnRing(this.position.x, this.position.y + 0.1, this.position.z, 4, 0xf4d98e);
    }
  }

  serialize() {
    return {
      x: +this.position.x.toFixed(2), y: +this.position.y.toFixed(2), z: +this.position.z.toFixed(2),
      yaw: +this.yaw.toFixed(3), hp: this.hp, level: this.level, xp: this.xp, potions: this.potions,
      maxHp: this.maxHp, maxStamina: this.maxStamina, playTime: this.playTime
    };
  }

  restore(s) {
    if (!s) return;
    this.maxHp = s.maxHp || 100; this.maxStamina = s.maxStamina || 100;
    this.level = s.level || 1; this.xp = s.xp || 0; this.potions = s.potions ?? 3;
    this.hp = clamp(s.hp ?? this.maxHp, 1, this.maxHp);
    this.stamina = this.maxStamina;
    this.playTime = s.playTime || 0;
    this.position.set(s.x ?? WORLD.start.x, 0, s.z ?? WORLD.start.z);
    this.position.y = this.game.world.heightAt(this.position.x, this.position.z);
    this.yaw = s.yaw ?? Math.PI;
    this.velocity.set(0, 0, 0); this.dead = false; this.alive = true;
    this.rig.setArmorLevel(this.level);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
  }
}
