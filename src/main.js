import * as THREE from 'three';
import { QUALITY, DIALOGUE, PALETTE, WORLD } from './core/config.js';
import { loadSettings, saveSettings, hasSave } from './core/settings.js';
import { AudioEngine } from './core/audio.js';
import { Input } from './core/input.js';
import { saveGame, loadGame, deleteSave } from './core/save.js';
import { clamp, dist2, lerp, TAU } from './core/utils.js';
import { World } from './world/world.js';
import { placeAssetProps, updateAssetPropVisibility } from './world/props.js';
import { AssetLibrary } from './core/assets.js';
import { Player } from './entities/player.js';
import { Enemy, Boss } from './entities/enemy.js';
import { createHumanoid } from './entities/character.js';
import { CameraRig } from './systems/camera.js';
import { Quests } from './systems/quests.js';
import { UI } from './ui/ui.js';

const $ = id => document.getElementById(id);

class Game {
  constructor() {
    this.settings = loadSettings();
    this.inventory = { potion: 3, emerald: 0, ore: 0, fang: 0 };
    this.dayTime = 0.28;
    this.state = 'MENU';
    this.settingsReturn = 'menu';
    this.giftGiven = false;
    this.ignoreUnlock = false;
    this.activeAttackers = 0;
    this.musicTimer = 0;
    this.last = performance.now();

    // Renderer
    const q = QUALITY[this.settings.quality];
    this.renderer = new THREE.WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance', alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    $('viewport').appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8ab6ca);
    this.scene.fog = new THREE.FogExp2(0x8ab6ca, q.fog);
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 320);

    const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x4c3d2d, 0.95);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xffe5bd, 1.35);
    this.sun.position.set(45, 70, 25);
    this.sun.castShadow = q.shadows;
    this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    this.sun.shadow.camera.left = -70; this.sun.shadow.camera.right = 70;
    this.sun.shadow.camera.top = 70; this.sun.shadow.camera.bottom = -70;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun, this.sun.target);

    // Systems
    this.ui = new UI(this);
    this.audio = new AudioEngine(this.settings);
    this.input = new Input(this.canvas, this);
    this.world = new World(this);
    this.assets = new AssetLibrary(this);
    this.assetResult = null;
    this.assets.loadAll().then(result => {
      this.assetResult = result;
      placeAssetProps(this);
      if (result.failed.length) console.warn('[assets] Procedural fallbacks in use for:', result.failed.join(', '));
    }).catch(e => console.error('[assets] Asset loading failed; using procedural scenery only.', e));
    this.cameraRig = new CameraRig(this);
    this.player = new Player(this);
    this.cameraRig.setMode(this.settings.cameraMode, true);
    this.quests = new Quests(this);

    this.enemies = [];
    this.world.enemySpawns.forEach(def => this.enemies.push(new Enemy(this, def)));
    this.boss = new Boss(this, this.world.bossSpawn);
    this.enemies.push(this.boss);
    this.npcs = this.makeNPCs();

    this.initParticles();
    this.initBeacon();
    this.bindUI();

    addEventListener('resize', () => this.resize());
    addEventListener('pointerdown', () => {
      this.audio.init();
      if (this.state === 'PLAYING' && !this.input.locked) this.input.lock();
    }, { once: false });
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.state === 'CINEMATIC') {
        this.ignoreUnlock = true;
        this.cameraRig.skipCinematic();
      }
    });

    this.ui.showScreen('menu');
    this.ui.setHudVisible(false);
    $('btn-continue').disabled = !hasSave();
    this.audio.setMode('menu');
    this.ui.hideLoading();
    requestAnimationFrame(t => this.loop(t));
  }

  /* ---------------- setup helpers ---------------- */
  makeNPCs() {
    return this.world.npcPoints.map(p => {
      const rig = createHumanoid(p.kind === 'elder' ? 'elder' : 'villager',
        p.kind === 'elder' ? PALETTE.elder : PALETTE.villager,
        { weapon: p.kind === 'elder' ? 'staff' : 'none', cape: false });
      rig.root.position.set(p.x, this.world.heightAt(p.x, p.z), p.z);
      rig.root.rotation.y = p.yaw;
      this.scene.add(rig.root);
      return { ...p, rig, t: Math.random() * 6 };
    });
  }

  initParticles() {
    const max = 480;
    this.pCount = max;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3);
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = -1000;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.17, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, sizeAttenuation: true
    }));
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.particles = Array.from({ length: max }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, color: new THREE.Color() }));
    this.pCursor = 0;
    this.ringGeo = new THREE.RingGeometry(0.92, 1.0, 28);
    this.rings = [];
  }

  initBeacon() {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.5, 7, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xa9ffc4, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    beam.position.y = 3.5; g.add(beam);
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xb9ffd0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12; ring.scale.setScalar(1.2);
    g.add(ring); this.beaconRing = ring;
    g.visible = false; this.beacon = g; this.scene.add(g);
  }

  spawnBurst(x, y, z, count, color) {
    const n = Math.max(2, Math.round(count * QUALITY[this.settings.quality].particles));
    for (let i = 0; i < n; i++) {
      const p = this.particles[this.pCursor];
      this.pCursor = (this.pCursor + 1) % this.pCount;
      p.max = p.life = 0.35 + Math.random() * 0.5;
      p.vx = (Math.random() - 0.5) * 5; p.vy = 1 + Math.random() * 4; p.vz = (Math.random() - 0.5) * 5;
      p.color.setHex(color);
      const k = this.pCursor * 3;
      this.points.geometry.attributes.position.array[k] = x;
      this.points.geometry.attributes.position.array[k + 1] = y;
      this.points.geometry.attributes.position.array[k + 2] = z;
    }
  }

  spawnRing(x, y, z, maxR, color) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false
    }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.08, z);
    this.scene.add(m);
    this.rings.push({ m, t: 0, dur: 0.6, maxR });
  }

  updateEffects(dt) {
    const pos = this.points.geometry.attributes.position.array;
    const col = this.points.geometry.attributes.color.array;
    for (let i = 0; i < this.pCount; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      const k = i * 3;
      if (p.life <= 0) { pos[k + 1] = -1000; col[k] = col[k + 1] = col[k + 2] = 0; continue; }
      p.vy -= 12 * dt;
      pos[k] += p.vx * dt; pos[k + 1] += p.vy * dt; pos[k + 2] += p.vz * dt;
      const f = p.life / p.max;
      col[k] = p.color.r * f; col[k + 1] = p.color.g * f; col[k + 2] = p.color.b * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt;
      const e = clamp(r.t / r.dur, 0, 1);
      r.m.scale.setScalar(lerp(0.15, r.maxR, e));
      r.m.material.opacity = (1 - e) * 0.8;
      if (e >= 1) { this.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); }
    }
  }

  bindUI() {
    const bind = (id, fn) => $(id)?.addEventListener('click', () => { this.audio.init(); this.audio.sfx('ui'); fn(); });
    bind('btn-new', () => this.startNewGame());
    bind('btn-continue', () => this.continueGame());
    bind('btn-settings', () => this.openSettings('menu'));
    bind('btn-lore', () => this.ui.showScreen('lore'));
    bind('btn-lore-back', () => this.ui.showScreen('menu'));
    bind('btn-settings-back', () => this.backFromSettings());
    bind('btn-resume', () => this.resume());
    bind('btn-save', () => {
      const ok = saveGame(this);
      this.ui.saveStatus(ok ? 'Your journey was saved.' : 'Saving is unavailable in this browser.');
      this.audio.sfx(ok ? 'confirm' : 'deny');
    });
    bind('btn-pause-settings', () => this.openSettings('pause'));
    bind('btn-quit', () => this.quitToMenu());
    bind('btn-respawn', () => this.respawn());
    bind('btn-death-quit', () => this.quitToMenu());

    const q = $('set-quality');
    q.value = this.settings.quality;
    q.addEventListener('change', () => {
      this.settings.quality = q.value; saveSettings(this.settings); this.applyQuality(); this.audio.sfx('ui');
    });
    const cm = $('set-camera-mode');
    if (cm) {
      cm.value = this.settings.cameraMode;
      cm.addEventListener('change', () => {
        this.cameraRig.setMode(cm.value);
        this.audio.sfx('ui');
      });
    }
    const sens = $('set-sensitivity');
    sens.value = this.settings.sensitivity; $('out-sensitivity').textContent = (+sens.value).toFixed(1);
    sens.addEventListener('input', () => {
      this.settings.sensitivity = +sens.value; $('out-sensitivity').textContent = (+sens.value).toFixed(1); saveSettings(this.settings);
    });
    const dist = $('set-distance');
    dist.value = this.settings.cameraDistance; $('out-distance').textContent = (+dist.value).toFixed(1);
    dist.addEventListener('input', () => {
      this.settings.cameraDistance = +dist.value; this.cameraRig.distance = +dist.value;
      $('out-distance').textContent = (+dist.value).toFixed(1); saveSettings(this.settings);
    });
    const vol = $('set-volume');
    vol.value = this.settings.volume; $('out-volume').textContent = Math.round(vol.value * 100) + '%';
    vol.addEventListener('input', () => {
      this.settings.volume = +vol.value; this.audio.setVolume(+vol.value);
      $('out-volume').textContent = Math.round(vol.value * 100) + '%'; saveSettings(this.settings);
    });
    const inv = $('set-invert'); inv.checked = this.settings.invertY;
    inv.addEventListener('change', () => { this.settings.invertY = inv.checked; saveSettings(this.settings); });
    const hints = $('set-hints'); hints.checked = this.settings.hints;
    hints.addEventListener('change', () => {
      this.settings.hints = hints.checked; saveSettings(this.settings);
      document.querySelector('.hud-bottom-right').style.display = hints.checked ? '' : 'none';
    });
  }

  toggleCameraMode() { this.cameraRig.toggleMode(); }

  applyQuality() {
    const q = QUALITY[this.settings.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.sun.castShadow = q.shadows;
    this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.scene.fog.density = q.fog;
    this.world.applyQuality(this.settings.quality);
    updateAssetPropVisibility(this);
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  /* ---------------- state transitions ---------------- */
  startNewGame() {
    this.resetProgress();
    this.dayTime = 0.28;
    this.state = 'CINEMATIC';
    this.ui.hideOverlay(); this.ui.setHudVisible(false);
    this.audio.init(); this.audio.setMode('menu');
    this.cameraRig.startCinematic([
      { dur: 4.6, pos: [0, 13, 27], look: [0, 3, 0], title: 'THE LAST SEAL', sub: 'Before the world began, a promise was made — and broken.' },
      { dur: 4.4, pos: 'orbit', look: [0, 2, 0], title: 'ELDORIA', sub: 'Land of Beginnings. Somewhere here, your parents left a trail.' }
    ], () => this.enterPlaying(true));
  }

  continueGame() {
    if (!loadGame(this)) { this.ui.toast('No saved journey found', 'bad'); this.audio.sfx('deny'); return; }
    this.state = 'CINEMATIC';
    this.ui.hideOverlay(); this.ui.setHudVisible(false);
    this.audio.init();
    this.cameraRig.startCinematic([
      { dur: 2.4, pos: 'orbit', title: '', sub: 'The road remembers you.' }
    ], () => this.enterPlaying(false));
  }

  enterPlaying(fresh) {
    this.state = 'PLAYING';
    this.ui.hideCinematic(); this.ui.hideOverlay(); this.ui.setHudVisible(true);
    this.audio.setMode('explore');
    this.input.lock();
    this.cameraRig.applyVisibility();
    this.quests.refresh();
    if (fresh) {
      this.ui.toast('ELDORIA — LAND OF BEGINNINGS');
      this.ui.toast('Find Eldrin in the village square.', 'sub');
    } else this.ui.toast('WELCOME BACK', 'good');
  }

  onPointerUnlock() {
    if (this.ignoreUnlock) { this.ignoreUnlock = false; return; }
    // Only an unexpected unlock during play means the player pressed Esc.
    // Menus, dialogue, cinematics and panels unlock on purpose.
    if (this.state === 'PLAYING') this.pause();
  }

  showDialogue(lines, onDone) {
    if (!lines || !lines.length) return;
    this.state = 'DIALOGUE';
    this.input.unlock();
    this.ui.startDialogue(lines, () => {
      this.state = 'PLAYING';
      this.ui.hideOverlay();
      this.input.lock();
      if (onDone) onDone();
    });
  }

  pause() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED'; this.input.unlock();
    this.ui.showScreen('pause'); this.ui.saveStatus('');
    this.audio.setMode('menu');
  }
  resume() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING'; this.ui.hideOverlay(); this.input.lock(); this.audio.setMode('explore');
  }
  openSettings(from) {
    this.settingsReturn = from;
    this.state = 'SETTINGS'; this.input.unlock();
    this.ui.showScreen('settings');
  }
  backFromSettings() {
    if (this.settingsReturn === 'pause') { this.state = 'PAUSED'; this.ui.showScreen('pause'); }
    else { this.state = 'MENU'; this.ui.showScreen('menu'); }
  }
  quitToMenu() {
    this.state = 'MENU'; this.input.unlock();
    this.ui.showScreen('menu'); this.ui.setHudVisible(false); this.ui.hideBoss();
    this.ui.setInteract(null); this.ui.hideCinematic();
    this.cameraRig.hiddenForCine = false;
    if (this.cameraRig.viewModel) this.cameraRig.viewModel.visible = false;
    if (this.player?.rig) this.player.rig.root.visible = true;
    $('btn-continue').disabled = !hasSave();
    this.audio.setMode('menu');
  }
  openPanel(name) {
    if (this.state !== 'PLAYING') return;
    this.state = name; this.input.unlock();
    this.ui.showScreen(name.toLowerCase());
  }
  closePanel() {
    if (this.state !== 'INVENTORY' && this.state !== 'MAP') return;
    this.state = 'PLAYING'; this.ui.hideOverlay(); this.input.lock();
  }

  onPlayerDeath() {
    this.state = 'DEAD'; this.input.unlock();
    this.ui.showScreen('death'); this.ui.hideBoss(); this.ui.setInteract(null);
    this.audio.setMode('none');
  }
  respawn() {
    this.player.reset();
    this.state = 'PLAYING'; this.ui.hideOverlay(); this.input.lock();
    this.audio.setMode('explore');
    this.ui.toast('You rise again. The seal still waits.', 'good');
    this.autosave();
  }

  autosave() {
    if (this.state === 'MENU' || !this.player) return;
    saveGame(this);
  }

  /* ---------------- progression ---------------- */
  resetProgress() {
    deleteSave();
    this.dayTime = 0.28;
    this.inventory = { potion: 3, emerald: 0, ore: 0, fang: 0 };
    this.giftGiven = false;
    this.player.level = 1; this.player.xp = 0;
    this.player.maxHp = 100; this.player.hp = 100;
    this.player.maxStamina = 100; this.player.stamina = 100;
    this.player.potions = 3; this.player.playTime = 0;
    this.player.rig.setArmorLevel(1);
    this.player.reset();
    this.quests.stage = 0; this.quests.kills = 0; this.quests.completed = false;
    this.world.setGateOpen(false); this.world.setArtifactActive(false);
    this.world.chests.forEach(c => {
      c.opened = false; c.lid.rotation.x = 0; c.lid.position.y = 0.95;
    });
    this.enemies.forEach(e => {
      const d = e.def;
      e.alive = true; e.removed = false; e.deadT = 0; e.hp = e.maxHp;
      e.position.set(d.x, this.world.heightAt(d.x, d.z), d.z);
      e.yaw = d.yaw || 0; e.state = 'patrol'; e.stateT = 0; e.cooldown = 0.6;
      e.rig.root.visible = true; e.rig.root.position.copy(e.position);
      if (e.telegraph) e.telegraph.visible = false;
    });
    this.resetBoss();
    this.ui.hideBoss(); this.ui.refreshInventory(); this.ui.updateVitals(this.player);
    this.quests.refresh();
  }

  resetBoss() {
    const b = this.boss, d = b.def;
    b.alive = true; b.removed = false; b.deadT = 0;
    b.hp = b.maxHp; b.phase = 1; b.engaged = false; b.state = 'patrol';
    b.stateT = 0; b.cooldown = 1; b.attackIndex = 0; b.speed = 3.0; b.damage = 26;
    b.position.set(d.x, this.world.heightAt(d.x, d.z), d.z); b.yaw = 0;
    b.rig.root.visible = true; b.rig.root.position.copy(b.position);
    b.rig.mats.cloth.color.setHex(PALETTE.boss.cloth);
    b.rig.mats.accent.emissiveIntensity = 0.18;
    if (b.spawnRing) { b.spawnRing.visible = true; b.spawnRing.position.copy(b.position); }
    if (b.telegraph) b.telegraph.visible = false;
  }

  startBossIntro() {
    if (this.boss.engaged || !this.boss.alive) return;
    this.boss.engage();
    this.ignoreUnlock = false;
    this.state = 'CINEMATIC';
    this.cameraRig.startCinematic([
      { dur: 3.6, pos: [-6.5, 5.5, -63], look: [WORLD.arena.x, 3.2, WORLD.arena.z], title: 'THORNFANG', sub: 'The wood has teeth. You have a sword.' }
    ], () => {
      this.state = 'PLAYING';
      this.ui.hideCinematic();
      this.input.lock();
      this.audio.setMode('boss');
    });
  }

  onEnemyKilled(e) {
    this.quests.onEnemyKilled(e);
    if (e.isBoss) {
      this.inventory.fang++;
      this.player.gainXp(200);
      this.world.setArtifactActive(true);
      this.ui.toast('THORNFANG HAS FALLEN', 'good');
      this.ui.toast('An emerald light wakes beneath the ruins.', 'sub');
      this.audio.sfx('quest');
      this.autosave();
    } else {
      this.player.gainXp(e.type === 'wolf' ? 18 : 25);
      if (Math.random() < 0.45) this.inventory.ore++;
      this.ui.refreshInventory();
    }
  }

  /* ---------------- interaction ---------------- */
  findInteractable() {
    let best = null, bestD = Infinity;
    const p = this.player.position;
    for (const npc of this.npcs) {
      const d = dist2(p.x, p.z, npc.x, npc.z);
      if (d < 3.6 && d < bestD) { bestD = d; best = { kind: 'npc', data: npc, label: `Speak with ${npc.name}` }; }
    }
    for (const it of this.world.interactables) {
      const d = dist2(p.x, p.z, it.x, it.z);
      if (d < it.radius && d < bestD) { bestD = d; best = { kind: 'world', data: it, label: it.label }; }
    }
    return best;
  }

  interact() {
    const found = this.findInteractable();
    if (!found) { this.audio.sfx('deny'); return; }
    if (found.kind === 'npc') return this.talkTo(found.data.id);
    if (found.data.type === 'chest') return this.openChest(found.data);
    if (found.data.type === 'gate') return this.examineGate();
  }

  talkTo(id) {
    const stage = this.quests.stage;
    if (id === 'eldrin') {
      let lines;
      if (stage === 0) lines = DIALOGUE.eldrinIntro;
      else if (stage === 4) lines = DIALOGUE.eldrinDone;
      else if (stage >= 5) lines = [{ speaker: 'ELDRIN', text: 'The road north is long, and colder than this one. Rest while you can.' }];
      else lines = DIALOGUE.eldrinProgress;
      this.showDialogue(lines, () => this.quests.onTalk('eldrin'));
    } else if (id === 'merchant') {
      if (!this.giftGiven) {
        this.giftGiven = true; this.inventory.potion++;
        this.showDialogue([...DIALOGUE.merchant, { speaker: 'MERCHANT', text: 'Here — take a potion. Consider it an investment in your continued breathing.' }],
          () => { this.ui.toast('RECEIVED: HEALING POTION', 'good'); this.ui.refreshInventory(); });
      } else this.showDialogue(DIALOGUE.merchant);
    } else {
      this.showDialogue(DIALOGUE.villager);
    }
  }

  openChest(it) {
    const loot = this.world.openChest(it.id);
    if (!loot) { this.ui.toast('Already empty', 'sub'); return; }
    if (loot === 'potion') this.inventory.potion++;
    if (loot === 'ore') this.inventory.ore += 2;
    this.player.gainXp(20);
    this.audio.sfx('pickup');
    this.ui.toast(loot === 'potion' ? 'FOUND: HEALING POTION' : 'FOUND: IRON ORE x2', 'good');
    this.ui.refreshInventory();
    this.autosave();
  }

  examineGate() {
    if (this.quests.onGate()) {
      this.audio.sfx('quest');
      this.ui.toast('THE GATE OPENS', 'good');
      this.showDialogue(DIALOGUE.gate, () => this.ui.toast('Something is waking below the ruins.', 'bad'));
    } else {
      this.showDialogue([{ speaker: 'ELDRIN', text: this.quests.stage < 2
        ? 'The gate will not answer yet. Prove yourself on the mill road first.'
        : 'The way is open. Step inside — and be ready.' }]);
    }
  }

  /* ---------------- main loop ---------------- */
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    this.frames = (this.frames || 0) + 1;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const input = this.input;

    if (this.state === 'MENU') {
      this.cameraRig.menuUpdate(dt);
      this.world.update(dt, this.dayTime);
      if (input.hit('Enter')) this.startNewGame();
    } else if (this.state === 'CINEMATIC') {
      this.cameraRig.update(dt);
      this.world.update(dt, this.dayTime);
      this.updateEffects(dt);
    } else if (this.state === 'PLAYING') {
      if (input.hit('Escape')) { this.pause(); }
      else if (input.hit('KeyI')) this.openPanel('INVENTORY');
      else if (input.hit('KeyM')) this.openPanel('MAP');
      else if (input.hit('KeyV')) this.toggleCameraMode();
      else if (input.hit('KeyF')) this.interact();

      if (this.state === 'PLAYING') {
        this.player.update(dt);
        this.activeAttackers = this.enemies.filter(e => e.alive && (e.state === 'windup' || e.state === 'strike')).length;
        for (const e of this.enemies) e.update(dt);
        for (const n of this.npcs) {
          n.t += dt;
          n.rig.animate({ speed: 0, idle: true }, dt);
          n.rig.root.position.y = this.world.heightAt(n.x, n.z) + Math.sin(n.t * 1.4) * 0.02;
        }
        this.cameraRig.update(dt);
        this.world.update(dt, this.dayTime);
        this.updateEffects(dt);
        this.dayTime = (this.dayTime + dt / 540) % 1;

        // UI
        this.ui.updateVitals(this.player);
        const target = this.quests.step.target;
        const d = dist2(this.player.position.x, this.player.position.z, target.x, target.z);
        this.ui.setObjectiveDistance(`${target.label.toUpperCase()}  ·  ${Math.round(d)}m`);
        const beaconY = this.world.heightAt(target.x, target.z);
        this.beacon.position.set(target.x, beaconY, target.z);
        this.beacon.visible = this.quests.stage < 5;
        this.beaconRing.rotation.z += dt * 0.7;
        const near = this.findInteractable();
        this.ui.setInteract(near ? near.label : null);

        // Boss trigger
        const bd = dist2(this.player.position.x, this.player.position.z, this.boss.position.x, this.boss.position.z);
        if (this.quests.stage >= 3 && this.boss.alive && !this.boss.engaged && bd < WORLD.arena.radius - 2) this.startBossIntro();

        // Music mode
        this.musicTimer -= dt;
        if (this.musicTimer <= 0) {
          this.musicTimer = 0.7;
          const fighting = this.enemies.some(e => e.alive && e.engaged !== false && (e.state === 'chase' || e.state === 'windup' || e.state === 'strike') && dist2(e.position.x, e.position.z, this.player.position.x, this.player.position.z) < 18);
          this.audio.setMode(this.boss.engaged && this.boss.alive ? 'boss' : (fighting ? 'combat' : 'explore'));
        }
      }
    } else if (this.state === 'DEAD') {
      this.player.update(dt);
      this.world.update(dt, this.dayTime);
      this.cameraRig.update(dt);
      this.updateEffects(dt);
    } else {
      // PAUSED / DIALOGUE / INVENTORY / MAP / SETTINGS / LORE
      this.ui.update(dt);
      if (input.hit('Escape') || input.hit('KeyI') && this.state === 'INVENTORY' || input.hit('KeyM') && this.state === 'MAP') {
        if (this.state === 'DIALOGUE') { this.ui.dialogueLines = null; this.ui.endDialogue(); this.state = 'PLAYING'; this.input.lock(); }
        else if (this.state === 'INVENTORY' || this.state === 'MAP') this.closePanel();
      }
      if (this.state === 'DIALOGUE' && (input.hit('KeyF') || input.hit('Enter') || input.hit('Space'))) this.ui.dialogueAdvance();
    }

    this.audio.update(dt);
    input.endFrame();
    this.renderer.render(this.scene, this.camera);
  }
}

const game = new Game();
window.__TLS = game; // developer hook for automated testing and debugging
