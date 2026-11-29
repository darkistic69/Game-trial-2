import * as THREE from 'three';
import { PALETTE, WORLD } from '../core/config.js';
import { clamp, lerp, dist2, angleTowards, angleDelta, TAU, mulberry32 } from '../core/utils.js';
import { createHumanoid } from './character.js';

const erng = mulberry32(91573);

function boxGeo(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
function lam(c, e = {}) { return new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...e }); }

/* Small quadruped built from boxes; used for the forest wolves. */
function createWolf() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const fur = lam(0x5c5b56), dark = lam(0x3a3a38), eye = lam(0xffb347, { emissive: 0xff7a20, emissiveIntensity: 1.5 });
  const mats = [fur, dark, eye];
  const torso = new THREE.Mesh(boxGeo(0.62, 0.55, 1.35), fur); torso.position.y = 0.82; torso.castShadow = true; body.add(torso);
  const neck = new THREE.Mesh(boxGeo(0.42, 0.45, 0.5), fur); neck.position.set(0, 1.05, 0.7); body.add(neck);
  const head = new THREE.Mesh(boxGeo(0.44, 0.4, 0.52), fur); head.position.set(0, 1.12, 1.02); body.add(head);
  const snout = new THREE.Mesh(boxGeo(0.26, 0.22, 0.38), dark); snout.position.set(0, 1.04, 1.35); body.add(snout);
  const eL = new THREE.Mesh(boxGeo(0.1, 0.08, 0.04), eye); eL.position.set(-0.12, 1.18, 1.28); body.add(eL);
  const eR = eL.clone(); eR.position.x = 0.12; body.add(eR);
  const legs = [];
  [[-0.22, 0.48], [0.22, 0.48], [-0.22, -0.48], [0.22, -0.48]].forEach(([x, z]) => {
    const g = new THREE.Group(); g.position.set(x, 0.72, z);
    const l = new THREE.Mesh(boxGeo(0.17, 0.72, 0.17), dark); l.position.y = -0.35; l.castShadow = true;
    g.add(l); body.add(g); legs.push(g);
  });
  const tail = new THREE.Mesh(boxGeo(0.16, 0.16, 0.7), fur); tail.position.set(0, 1.0, -0.9); tail.rotation.x = -0.4; body.add(tail);
  let t = 0, flash = 0;
  function animate(p, dt) {
    t += dt; const sw = Math.sin(t * (7 + p.speed * 1.3)) * clamp(p.speed / 4, 0, 1) * 0.75;
    legs[0].rotation.x = sw; legs[3].rotation.x = sw;
    legs[1].rotation.x = -sw; legs[2].rotation.x = -sw;
    body.position.y = Math.abs(sw) * 0.06;
    body.rotation.x = p.attack ? -0.2 * Math.sin(clamp(p.attackPhase, 0, 1) * Math.PI) : 0;
    if (flash > 0) { flash = Math.max(0, flash - dt * 5); mats.forEach(m => m.emissive?.setRGB(flash, flash * 0.05, flash * 0.05)); }
  }
  function hit() { flash = 0.5; }
  return { root, body, animate, flash: hit, kind: 'wolf' };
}

export class Enemy {
  constructor(game, def) {
    this.game = game;
    this.def = def;
    this.id = def.id;
    this.type = def.type || 'bandit';
    this.isBoss = false;
    const isWolf = this.type === 'wolf';
    this.rig = isWolf
      ? createWolf()
      : createHumanoid('bandit', PALETTE.bandit, { weapon: this.type === 'knight' ? 'sword' : 'axe', scale: this.type === 'knight' ? 1.12 : 1, cape: false });
    this.rig.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    game.scene.add(this.rig.root);

    this.position = new THREE.Vector3(def.x, 0, def.z);
    this.position.y = game.world.heightAt(def.x, def.z);
    this.home = { x: def.x, z: def.z };
    this.yaw = def.yaw || 0;
    this.patrolRadius = def.patrol ?? 7;
    this.maxHp = isWolf ? 55 : this.type === 'knight' ? 105 : 72;
    this.hp = this.maxHp;
    this.speed = isWolf ? 4.1 : this.type === 'knight' ? 3.5 : 3.1;
    this.damage = isWolf ? 12 : this.type === 'knight' ? 18 : 14;
    this.aggro = isWolf ? 17 : 15;
    this.attackRange = isWolf ? 2.0 : 2.3;
    this.radius = isWolf ? 0.5 : 0.55;
    this.state = 'patrol';
    this.stateT = 0;
    this.cooldown = 0.5 + erng();
    this.hurt = 0;
    this.deadT = 0;
    this.alive = true;
    this.removed = false;
    this.speedNow = 0;
    this.wander = { x: def.x, z: def.z };
    this.telegraph = this.makeTelegraph(isWolf ? 1.8 : 2.0, 0xff4f3a);
    game.scene.add(this.telegraph);
    this.rig.root.position.copy(this.position);
  }

  makeTelegraph(radius, color) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.94, radius, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2;
    return m;
  }

  update(dt) {
    if (!this.alive) {
      this.deadT += dt;
      if (this.deadT > 4 && !this.removed) {
        this.removed = true;
        this.game.scene.remove(this.rig.root, this.telegraph);
      }
      return;
    }
    const player = this.game.player;
    const dx = player.position.x - this.position.x, dz = player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    this.stateT += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.hurt = Math.max(0, this.hurt - dt);

    let moveX = 0, moveZ = 0, targetSpeed = 0;
    const canSee = player.alive && this.game.state === 'PLAYING' && dist < this.aggro;

    if (this.hurt > 0) {
      this.state = 'hurt';
      if (this.stateT > 0.32) { this.state = 'chase'; this.stateT = 0; }
    } else if (this.state === 'patrol') {
      if (dist2(this.position.x, this.position.z, this.wander.x, this.wander.z) < 1.2 || this.stateT > 6) {
        const a = erng() * TAU, r = erng() * this.patrolRadius;
        this.wander.x = this.home.x + Math.cos(a) * r;
        this.wander.z = this.home.z + Math.sin(a) * r;
        this.stateT = 0;
      }
      const wx = this.wander.x - this.position.x, wz = this.wander.z - this.position.z;
      const wl = Math.hypot(wx, wz) || 1;
      moveX = wx / wl; moveZ = wz / wl; targetSpeed = this.speed * 0.42;
      if (canSee && dist < this.aggro * 0.85) { this.state = 'chase'; this.stateT = 0; }
    } else if (this.state === 'return') {
      const hx = this.home.x - this.position.x, hz = this.home.z - this.position.z;
      const hl = Math.hypot(hx, hz) || 1;
      moveX = hx / hl; moveZ = hz / hl; targetSpeed = this.speed * 0.7;
      if (hl < 2) { this.state = 'patrol'; this.stateT = 0; }
      if (canSee) { this.state = 'chase'; this.stateT = 0; }
    } else if (this.state === 'chase') {
      if (!canSee) { this.state = 'return'; this.stateT = 0; }
      else if (dist <= this.attackRange && this.cooldown <= 0 && this.game.activeAttackers < 2) {
        this.state = 'windup'; this.stateT = 0;
        this.telegraph.visible = true;
        this.game.audio.sfx('telegraph');
      } else {
        moveX = dx / Math.max(0.01, dist); moveZ = dz / Math.max(0.01, dist);
        targetSpeed = this.speed;
        this.yaw = angleTowards(this.yaw, Math.atan2(dx, dz), dt * 5);
      }
    } else if (this.state === 'windup') {
      this.yaw = angleTowards(this.yaw, Math.atan2(dx, dz), dt * 7);
      const p = clamp(this.stateT / 0.62, 0, 1);
      this.telegraph.scale.setScalar(0.55 + p * 0.65);
      this.telegraph.material.opacity = 0.15 + p * 0.55;
      this.telegraph.position.set(this.position.x, this.position.y + 0.08, this.position.z);
      if (this.stateT >= 0.62) { this.state = 'strike'; this.stateT = 0; this.telegraph.visible = false; }
    } else if (this.state === 'strike') {
      if (this.stateT < 0.1) {
        moveX = Math.sin(this.yaw); moveZ = Math.cos(this.yaw); targetSpeed = 4.5;
      }
      if (this.stateT > 0.13 && !this.hitDone) {
        this.hitDone = true;
        if (dist < this.attackRange + 1.0 && Math.abs(angleDelta(this.yaw, Math.atan2(dx, dz))) < 1.25) {
          const res = player.takeDamage(this.damage, this.position);
          if (res === 'hit') this.game.spawnBurst(player.position.x, player.position.y + 1.2, player.position.z, 5, 0xff6655);
        }
        this.game.audio.sfx('swing');
      }
      if (this.stateT > 0.42) { this.state = 'recover'; this.stateT = 0; this.hitDone = false; this.cooldown = 1.1 + erng() * 0.7; }
    } else if (this.state === 'recover') {
      if (this.stateT > 0.55) { this.state = 'chase'; this.stateT = 0; }
    }

    this.speedNow = lerp(this.speedNow, targetSpeed, Math.min(1, dt * 9));
    if (moveX || moveZ) {
      const step = this.speedNow * dt;
      const nx = this.position.x + moveX * step, nz = this.position.z + moveZ * step;
      const r = this.radius;
      if (!this.game.world.isBlocked(nx, this.position.z, r)) this.position.x = nx;
      if (!this.game.world.isBlocked(this.position.x, nz, r)) this.position.z = nz;
    }
    this.position.x = clamp(this.position.x, -112, 112);
    this.position.z = clamp(this.position.z, -112, 112);
    this.position.y = lerp(this.position.y, this.game.world.heightAt(this.position.x, this.position.z), Math.min(1, dt * 12));

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
    this.rig.animate({
      speed: this.speedNow, attack: this.state === 'strike' || this.state === 'windup',
      attackPhase: clamp(this.stateT / 0.62, 0, 1),
      hurt: this.hurt / 0.32, blocking: false, dodge: false, dead: false
    }, dt);
  }

  takeDamage(dmg, from, kind) {
    if (!this.alive) return;
    // Bandits sometimes raise a guard; heavy blows and combos break through it.
    if (this.type !== 'wolf' && kind === 'light' && this.state === 'chase' && erng() < 0.18) {
      dmg *= 0.4;
      this.game.audio.sfx('block');
    }
    this.hp -= dmg;
    this.hurt = 0.32; this.state = 'hurt'; this.stateT = 0; this.telegraph.visible = false;
    this.rig.flash();
    this.game.spawnBurst(this.position.x, this.position.y + 1.1, this.position.z, 6, 0xffc27a);
    const a = Math.atan2(this.position.x - from.x, this.position.z - from.z);
    this.position.x += Math.sin(a) * 0.35; this.position.z += Math.cos(a) * 0.35;
    if (this.hp <= 0) this.die();
    else if (this.isBoss) this.game.ui.updateBoss(this);
  }

  die() {
    if (!this.alive) return;
    this.alive = false; this.deadT = 0; this.telegraph.visible = false;
    this.game.audio.sfx('enemyDie');
    this.game.spawnBurst(this.position.x, this.position.y + 1, this.position.z, 16, 0x9fd07a);
    this.game.onEnemyKilled(this);
  }
}

/* ------------------ Thornfang, the first mini-boss ------------------ */
export class Boss extends Enemy {
  constructor(game, def) {
    super(game, def);
    this.isBoss = true;
    this.name = def.name || 'THORNFANG';
    const oldRoot = this.rig.root;
    this.rig = createHumanoid('boss', PALETTE.boss, { weapon: 'axe', scale: 2.05, horns: true, cape: true });
    this.rig.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // Replace the placeholder humanoid created by the base class.
    game.scene.remove(oldRoot);
    this.rig.root.position.copy(this.position); this.rig.root.rotation.y = this.yaw;
    game.scene.add(this.rig.root);
    this.maxHp = 560; this.hp = 560;
    this.speed = 3.0; this.damage = 26; this.attackRange = 4.2; this.radius = 1.3;
    this.aggro = 24;
    this.phase = 1;
    this.attackIndex = 0;
    this.engaged = false;
    this.telegraph.geometry.dispose();
    this.telegraph.geometry = new THREE.RingGeometry(4.0, 4.25, 32);
    this.telegraph.material.color.setHex(0xff6a30);
    this.spawnRing = this.makeTelegraph(7, 0xff8a40);
    this.spawnRing.visible = true;
    this.spawnRing.position.set(this.position.x, this.position.y + 0.1, this.position.z);
    game.scene.add(this.spawnRing);
  }

  engage() {
    if (this.engaged) return;
    this.engaged = true;
    this.game.audio.sfx('bossRoar');
    this.game.ui.showBoss(this);
  }

  update(dt) {
    if (!this.alive) {
      if (this.spawnRing) this.spawnRing.visible = false;
      super.update(dt);
      return;
    }
    if (!this.engaged) {
      this.spawnRing.rotation.z += dt * 0.6;
      this.spawnRing.material.opacity = 0.35 + Math.sin(this.game.world.time * 3) * 0.15;
      this.rig.animate({ speed: 0, t: 0 }, dt);
      return;
    }
    const player = this.game.player;
    const dx = player.position.x - this.position.x, dz = player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    this.stateT += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.hurt = Math.max(0, this.hurt - dt);
    if (this.spawnRing) this.spawnRing.visible = false;

    if (this.phase === 1 && this.hp < this.maxHp * 0.5) {
      this.phase = 2;
      this.speed = 3.8; this.cooldown = 0.6;
      this.rig.mats.cloth.color.setHex(0x4a2722);
      this.rig.mats.accent.emissiveIntensity = 1.4;
      this.game.ui.toast('THORNFANG — SECOND PHASE', 'bad');
      this.game.audio.sfx('bossRoar');
      this.game.spawnRing(this.position.x, this.position.y + 0.1, this.position.z, 9, 0xff5a30);
      this.game.cameraRig.shake(1.0);
    }

    let moveX = 0, moveZ = 0, targetSpeed = 0;
    const attack = this.currentAttack;

    if (this.hurt > 0 && this.state !== 'shock') {
      if (this.stateT > 0.22) { this.state = 'chase'; this.stateT = 0; }
    } else if (this.state === 'chase') {
      if (dist > 60) { this.state = 'chase'; }
      else if (dist <= this.attackRange && this.cooldown <= 0) {
        this.currentAttack = ['cleave', 'lunge', ...(this.phase === 2 ? ['shock'] : [])][this.attackIndex++ % (this.phase === 2 ? 3 : 2)];
        this.state = 'windup'; this.stateT = 0;
        this.telegraph.visible = true;
        this.telegraph.material.color.setHex(this.currentAttack === 'shock' ? 0xa64dff : 0xff6a30);
        this.telegraph.scale.setScalar(this.currentAttack === 'shock' ? 1.7 : 0.6);
        this.game.audio.sfx('telegraph');
        if (this.currentAttack === 'shock') this.game.ui.toast('LEAP OR ROLL!', 'bad');
      } else {
        moveX = dx / Math.max(0.01, dist); moveZ = dz / Math.max(0.01, dist);
        targetSpeed = this.speed;
        this.yaw = angleTowards(this.yaw, Math.atan2(dx, dz), dt * 3.2);
      }
    } else if (this.state === 'windup') {
      this.yaw = angleTowards(this.yaw, Math.atan2(dx, dz), dt * 2.4);
      const dur = this.windupDuration();
      const p = clamp(this.stateT / dur, 0, 1);
      this.telegraph.scale.setScalar((this.currentAttack === 'shock' ? 0.9 : 0.55) + p * (this.currentAttack === 'shock' ? 1.1 : 0.7));
      this.telegraph.material.opacity = 0.12 + p * 0.65;
      this.telegraph.position.set(this.position.x, this.position.y + 0.09, this.position.z);
      if (this.stateT >= dur) { this.state = 'strike'; this.stateT = 0; this.hitDone = false; this.telegraph.visible = false; }
    } else if (this.state === 'strike') {
      if (this.currentAttack === 'lunge' && this.stateT < 0.34) {
        moveX = Math.sin(this.yaw); moveZ = Math.cos(this.yaw); targetSpeed = 15;
      }
      if (!this.hitDone && this.stateT > (this.currentAttack === 'shock' ? 0.14 : 0.16)) {
        this.hitDone = true;
        this.performAttack(dist, dx, dz);
      }
      if (this.stateT > (this.currentAttack === 'shock' ? 0.65 : 0.5)) {
        this.state = 'recover'; this.stateT = 0;
        this.cooldown = this.phase === 2 ? 0.9 : 1.5;
      }
    } else if (this.state === 'recover') {
      if (this.stateT > 0.5) { this.state = 'chase'; this.stateT = 0; }
    } else if (this.state === 'shock') {
      // brief stagger placeholder kept for phase transitions
      if (this.stateT > 0.3) { this.state = 'chase'; this.stateT = 0; }
    }

    this.speedNow = lerp(this.speedNow, targetSpeed, Math.min(1, dt * 8));
    if (moveX || moveZ) {
      const step = this.speedNow * dt;
      const nx = this.position.x + moveX * step, nz = this.position.z + moveZ * step;
      if (!this.game.world.isBlocked(nx, this.position.z, this.radius)) this.position.x = nx;
      if (!this.game.world.isBlocked(this.position.x, nz, this.radius)) this.position.z = nz;
    }
    const A = WORLD.arena;
    if (dist2(this.position.x, this.position.z, A.x, A.z) > A.radius - 1) {
      const a = Math.atan2(this.position.x - A.x, this.position.z - A.z);
      this.position.x = A.x + Math.sin(a) * (A.radius - 1);
      this.position.z = A.z + Math.cos(a) * (A.radius - 1);
    }
    this.position.y = this.game.world.heightAt(this.position.x, this.position.z);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
    this.rig.animate({
      speed: this.speedNow, attack: this.state === 'strike' || this.state === 'windup',
      attackPhase: clamp(this.stateT / this.windupDuration(), 0, 1),
      hurt: this.hurt / 0.32, blocking: false, dodge: false, dead: false
    }, dt);
    this.game.ui.updateBoss(this);
  }

  windupDuration() { return this.currentAttack === 'shock' ? 1.05 : this.currentAttack === 'lunge' ? 0.72 : 0.85; }

  performAttack(dist, dx, dz) {
    const p = this.game.player;
    const angle = Math.abs(angleDelta(this.yaw, Math.atan2(dx, dz)));
    this.game.audio.sfx(this.currentAttack === 'shock' ? 'shock' : 'heavy');
    this.game.cameraRig.shake(this.currentAttack === 'shock' ? 0.9 : 0.5);
    if (this.currentAttack === 'shock') {
      this.game.spawnRing(this.position.x, this.position.y + 0.1, this.position.z, 9, 0xb35cff);
      const airborne = p.position.y > this.game.world.heightAt(p.position.x, p.position.z) + 1.35;
      if (dist < 9 && !airborne) p.takeDamage(30 + (this.phase === 2 ? 5 : 0), this.position);
    } else if (this.currentAttack === 'lunge') {
      if (dist < 3.4 && angle < 1.1) p.takeDamage(this.damage, this.position);
    } else {
      if (dist < 5.0 && angle < 1.3) p.takeDamage(this.damage + 4, this.position);
    }
    this.game.spawnBurst(this.position.x, this.position.y + 1, this.position.z, 12, 0xff9a50);
  }

  die() {
    if (!this.alive) return;
    if (this.spawnRing) this.spawnRing.visible = false;
    this.telegraph.visible = false;
    super.die();
    this.game.ui.hideBoss();
  }
}
