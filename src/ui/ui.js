import * as THREE from 'three';
import { CONTINENTS, ITEMS, WORLD } from '../core/config.js';
import { clamp } from '../core/utils.js';

const $ = id => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {};
    [
      'hud','hp-fill','st-fill','xp-fill','hp-text','st-text','xp-text','level-badge',
      'quest-title','quest-objective','quest-progress','objective-distance','potion-count',
      'weapon-label','interact-prompt','interact-label','lock-marker','toast-stack',
      'boss-bar','boss-name','boss-fill','boss-phase','overlay','loading','hit-flash',
      'cinematic','cine-title','cine-sub','dlg-speaker','dlg-text','dlg-choices',
      'inventory-grid','inv-name','inv-desc','inv-stats','btn-use-item',
      'world-map','map-region','map-quest','map-legend','save-status'
    ].forEach(id => this.el[id] = $(id));
    this.screens = [...document.querySelectorAll('.screen')];
    this.dialogueLines = null;
    this.dialogueIndex = 0;
    this.typeCount = 0;
    this.typeDone = false;
    this.onDialogueDone = null;
    this.selectedItem = 'sword';
    this.currentBoss = null;
  }

  /* ---------- screens ---------- */
  showScreen(name) {
    this.el.overlay.classList.remove('hidden');
    this.screens.forEach(s => s.classList.toggle('hidden', s.id !== `screen-${name}`));
    if (name === 'inventory') this.refreshInventory();
    if (name === 'map') this.drawMap();
  }
  hideOverlay() { this.el.overlay.classList.add('hidden'); this.screens.forEach(s => s.classList.add('hidden')); }
  setHudVisible(v) { this.el.hud.classList.toggle('hidden', !v); }
  hideLoading() { this.el.loading.classList.add('done'); setTimeout(() => this.el.loading.classList.add('hidden'), 700); }

  /* ---------- HUD ---------- */
  updateVitals(p) {
    if (!p) return;
    this.el['hp-fill'].style.width = `${clamp(p.hp / p.maxHp * 100, 0, 100)}%`;
    this.el['st-fill'].style.width = `${clamp(p.stamina / p.maxStamina * 100, 0, 100)}%`;
    this.el['xp-fill'].style.width = `${clamp(p.xp / p.xpNeed * 100, 0, 100)}%`;
    this.el['hp-text'].textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    this.el['st-text'].textContent = `${Math.ceil(p.stamina)} / ${p.maxStamina}`;
    this.el['xp-text'].textContent = `${p.xp} / ${p.xpNeed}`;
    this.el['level-badge'].textContent = p.level;
    this.el['potion-count'].textContent = p.potions;
    this.el['hp-fill'].parentElement.classList.toggle('low', p.hp / p.maxHp < 0.3);
  }
  updateQuest(q) {
    this.el['quest-title'].textContent = q.title;
    this.el['quest-objective'].textContent = q.objective;
    this.el['quest-progress'].textContent = q.progress || '';
  }
  setObjectiveDistance(text) { this.el['objective-distance'].textContent = text || ''; }
  setInteract(label) {
    this.el['interact-prompt'].classList.toggle('hidden', !label);
    if (label) this.el['interact-label'].textContent = label;
  }
  setTarget(enemy) { this.el['lock-marker'].classList.toggle('hidden', !enemy); }

  toast(text, cls = '') {
    const d = document.createElement('div');
    d.className = `toast ${cls}`; d.textContent = text;
    this.el['toast-stack'].appendChild(d);
    setTimeout(() => { d.style.opacity = '0'; d.style.transition = 'opacity .5s'; setTimeout(() => d.remove(), 520); }, 2600);
    while (this.el['toast-stack'].children.length > 5) this.el['toast-stack'].firstChild.remove();
  }
  flashDamage() {
    const f = this.el['hit-flash']; f.classList.add('on');
    setTimeout(() => f.classList.remove('on'), 90);
  }

  showBoss(boss) {
    this.currentBoss = boss;
    this.el['boss-bar'].classList.remove('hidden');
    this.el['boss-name'].textContent = boss.name;
    this.updateBoss(boss);
  }
  updateBoss(boss) {
    if (!boss || boss !== this.currentBoss) return;
    this.el['boss-fill'].style.width = `${clamp(boss.hp / boss.maxHp * 100, 0, 100)}%`;
    this.el['boss-phase'].textContent = boss.phase === 2 ? 'ENRAGED' : 'GUARDIAN OF THE EMERALD HEART';
  }
  hideBoss() { this.currentBoss = null; this.el['boss-bar'].classList.add('hidden'); }

  /* ---------- cinematics ---------- */
  showCinematic(title = '', sub = '') {
    this.el.cinematic.classList.remove('hidden');
    this.setCine(title, sub);
  }
  setCine(title, sub) {
    this.el['cine-title'].textContent = title || '';
    this.el['cine-title'].classList.toggle('show', !!title);
    this.el['cine-sub'].textContent = sub || '';
    this.el['cine-sub'].classList.toggle('show', !!sub);
  }
  hideCinematic() { this.el.cinematic.classList.add('hidden'); this.setCine('', ''); }

  /* ---------- dialogue ---------- */
  startDialogue(lines, onDone) {
    this.dialogueLines = lines; this.dialogueIndex = 0;
    this.onDialogueDone = onDone || null;
    this.showScreen('dialogue');
    this.renderDialogue();
  }
  renderDialogue() {
    const line = this.dialogueLines?.[this.dialogueIndex];
    if (!line) return this.endDialogue();
    this.el['dlg-speaker'].textContent = line.speaker || '';
    this.el['dlg-text'].textContent = '';
    this.typeCount = 0; this.typeDone = false;
    this.fullText = line.text || '';
    this.el['dlg-choices'].innerHTML = '';
  }
  update(dt) {
    if (this.dialogueLines && !this.typeDone && this.fullText) {
      this.typeCount += dt * 58;
      const n = Math.min(this.fullText.length, Math.floor(this.typeCount));
      this.el['dlg-text'].textContent = this.fullText.slice(0, n);
      if (n >= this.fullText.length) { this.typeDone = true; this.showDialogueChoices(); }
    }
  }
  showDialogueChoices() {
    const line = this.dialogueLines[this.dialogueIndex];
    const box = this.el['dlg-choices'];
    box.innerHTML = '';
    const last = this.dialogueIndex >= this.dialogueLines.length - 1;
    const choices = line.choices || [{ label: last ? 'FAREWELL' : 'CONTINUE', action: null }];
    choices.forEach(c => {
      const b = document.createElement('button');
      b.className = 'dlg-choice'; b.type = 'button'; b.textContent = c.label;
      b.onclick = () => { this.game.audio.sfx('ui'); c.action?.(); this.dialogueAdvance(); };
      box.appendChild(b);
    });
  }
  dialogueAdvance() {
    if (!this.dialogueLines) return;
    if (!this.typeDone) {
      this.typeDone = true;
      this.el['dlg-text'].textContent = this.fullText;
      this.showDialogueChoices();
      return;
    }
    this.dialogueIndex++;
    if (this.dialogueIndex >= this.dialogueLines.length) this.endDialogue();
    else this.renderDialogue();
  }
  endDialogue() {
    const cb = this.onDialogueDone;
    this.dialogueLines = null; this.onDialogueDone = null;
    this.hideOverlay();
    if (cb) cb();
  }
  isTyping() { return this.dialogueLines && !this.typeDone; }

  /* ---------- inventory ---------- */
  refreshInventory() {
    const grid = this.el['inventory-grid'];
    if (!grid) return;
    grid.innerHTML = '';
    const inv = this.game.inventory;
    const entries = [
      { key: 'sword', count: 1 }, { key: 'potion', count: inv.potion },
      { key: 'emerald', count: inv.emerald }, { key: 'ore', count: inv.ore }, { key: 'fang', count: inv.fang }
    ].filter(e => e.count > 0);
    if (!entries.some(e => e.key === this.selectedItem)) this.selectedItem = entries[0]?.key || 'sword';
    entries.forEach(e => {
      const item = ITEMS[e.key];
      const d = document.createElement('div');
      d.className = `inv-item${e.key === this.selectedItem ? ' sel' : ''}`;
      d.innerHTML = `<div class="inv-glyph">${item.glyph}</div><b>${item.name}</b><small>x${e.count}</small>`;
      d.onclick = () => { this.selectedItem = e.key; this.game.audio.sfx('ui'); this.refreshInventory(); };
      grid.appendChild(d);
    });
    const item = ITEMS[this.selectedItem];
    this.el['inv-name'].textContent = item.name;
    this.el['inv-desc'].textContent = item.desc;
    this.el['inv-stats'].innerHTML = item.stats.map(s => `• ${s}`).join('<br>');
    const useBtn = this.el['btn-use-item'];
    useBtn.classList.toggle('hidden', this.selectedItem !== 'potion');
    useBtn.onclick = () => { this.game.player.usePotion(); this.refreshInventory(); };
  }

  /* ---------- world map ---------- */
  drawMap() {
    const cv = this.el['world-map']; if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0b2430'); grad.addColorStop(1, '#081722');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(120,180,190,.09)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const blobs = [
      [0.12, 0.30, 0.11, 0.16, 'eldoria'],
      [0.32, 0.17, 0.10, 0.12, 'norvane'],
      [0.57, 0.20, 0.10, 0.13, 'solmara'],
      [0.78, 0.34, 0.11, 0.13, 'vaelora'],
      [0.42, 0.68, 0.11, 0.14, 'aurelith'],
      [0.67, 0.77, 0.055, 0.055, 'abyss']
    ];
    blobs.forEach(([bx, by, rx, ry, id]) => {
      const c = CONTINENTS.find(k => k.id === id);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(bx * W, by * H, rx * W, ry * H, id === 'solmara' ? 0.5 : -0.2, 0, Math.PI * 2);
      ctx.fillStyle = c.color + '55'; ctx.fill();
      ctx.strokeStyle = c.state === 'locked' ? '#5b6b74' : c.color;
      ctx.lineWidth = c.state === 'secret' ? 2 : 1.5;
      if (c.state === 'secret') ctx.setLineDash([5, 4]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.textAlign = 'center';
      ctx.fillStyle = c.state === 'locked' ? '#7a8892' : '#f0e2c4';
      ctx.font = 'bold 11px Georgia, serif';
      ctx.fillText(c.state === 'secret' ? '?????' : c.name, bx * W, by * H);
      ctx.font = '10px Georgia, serif';
      ctx.fillStyle = '#9eabb5';
      ctx.fillText(c.state === 'secret' ? '' : c.artifact, bx * W, by * H + 16);
      ctx.restore();
    });

    // Local inset of Eldoria with the player and objective.
    const px = 28, py = H - 108, iw = 152, ih = 88;
    ctx.fillStyle = 'rgba(5,12,20,.85)'; ctx.fillRect(px, py, iw, ih);
    ctx.strokeStyle = 'rgba(216,180,106,.5)'; ctx.strokeRect(px, py, iw, ih);
    ctx.fillStyle = '#d8b46a'; ctx.font = '10px Georgia'; ctx.textAlign = 'left';
    ctx.fillText('ELDORIA — LOCAL MAP', px + 8, py + 15);
    const toLocal = (x, z) => [px + iw / 2 + x / 230 * iw, py + ih / 2 + z / 230 * ih];
    const [mx, my] = toLocal(this.game.player.position.x, this.game.player.position.z);
    const t = this.game.quests.step.target;
    const [tx, ty] = toLocal(t.x, t.z);
    ctx.strokeStyle = '#7fb069'; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(tx, ty, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(mx, my, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d8b46a'; ctx.font = '10px Georgia';
    ctx.fillText('Village', px + 8, py + ih - 8);

    this.el['map-region'].textContent = 'Eldoria — Land of Beginnings';
    this.el['map-quest'].textContent = this.game.quests.step.objective;
    this.el['map-legend'].innerHTML =
      '<div><i style="background:#fff"></i>Your position</div>' +
      '<div><i style="background:#ffd27a"></i>Quest objective</div>' +
      '<div><i style="background:#7fb069"></i>Explored region</div>';
  }

  saveStatus(text) { this.el['save-status'].textContent = text; }
}
