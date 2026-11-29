import { WORLD, HERO_TITLE } from '../core/config.js';

const STEPS = [
  { title: HERO_TITLE, objective: 'Speak with Eldrin in the village square.', progress: '', target: { x: -2.5, z: -3.5, label: 'Eldrin' } },
  { title: 'The Mill Road', objective: 'Clear the bandits from the old mill road to the south-east.', progress: 'Bandits defeated: 0 / 4', target: { x: WORLD.camp.x, z: WORLD.camp.z, label: 'Bandit camp' } },
  { title: 'Whispers in the Ruins', objective: 'Follow the old stones north and examine the ancient gate.', progress: '', target: { x: WORLD.arena.x, z: WORLD.arena.z + 20, label: 'Ancient gate' } },
  { title: 'The Thorn in the Wood', objective: 'Defeat Thornfang, guardian of the ruins.', progress: '', target: { x: WORLD.arena.x, z: WORLD.arena.z, label: 'Thornfang' } },
  { title: 'A Fading Trail', objective: 'Return to Eldrin with what you found.', progress: '', target: { x: -2.5, z: -3.5, label: 'Eldrin' } },
  { title: 'The Long Road North', objective: 'Four artifacts remain, hidden across Elarion.', progress: 'Emerald Heart fragment recovered', target: { x: -2.5, z: -3.5, label: 'Eldrin' } }
];

export class Quests {
  constructor(game) {
    this.game = game;
    this.stage = 0;
    this.kills = 0;
    this.completed = false;
    this.refresh();
  }

  get step() { return STEPS[Math.min(this.stage, STEPS.length - 1)]; }

  refresh() {
    const s = this.step;
    this.game.ui.updateQuest({
      title: s.title,
      objective: s.objective,
      progress: this.stage === 1 ? `Bandits defeated: ${this.kills} / 4` : s.progress
    });
  }

  setStage(stage) {
    if (stage === this.stage) return;
    this.stage = stage;
    if (stage === 2) this.game.world.setGateOpen(true);
    this.refresh();
    if (stage > 0 && stage < 5) this.game.ui.toast('QUEST UPDATED', 'good');
    this.game.autosave();
  }

  onTalk(id) {
    if (id === 'eldrin') {
      if (this.stage === 0) this.setStage(1);
      else if (this.stage === 4) this.complete();
    }
  }

  onEnemyKilled(enemy) {
    if (this.stage === 1 && enemy.type === 'bandit') {
      this.kills++;
      this.refresh();
      this.game.ui.toast(`BANDITS DEFEATED  ${this.kills} / 4`);
      if (this.kills >= 4) this.setStage(2);
    }
    if (this.stage === 3 && enemy.isBoss) this.setStage(4);
  }

  onGate() {
    if (this.stage === 2) {
      this.setStage(3);
      return true;
    }
    return false;
  }

  complete() {
    this.completed = true;
    this.setStage(5);
    this.game.ui.toast('QUEST COMPLETE — A FADING TRAIL', 'good');
    this.game.audio.sfx('quest');
    this.game.player.gainXp(180);
    this.game.inventory.emerald = 1;
    this.game.inventory.potion += 2;
    this.game.ui.refreshInventory();
    this.game.world.setArtifactActive(true);
    this.game.autosave();
  }

  serialize() { return { stage: this.stage, kills: this.kills, completed: this.completed }; }
  restore(s) {
    if (!s) return;
    this.stage = s.stage || 0; this.kills = s.kills || 0; this.completed = !!s.completed;
    if (this.stage >= 2) this.game.world.setGateOpen(true);
    if (this.stage >= 4) this.game.world.setArtifactActive(true);
    this.refresh();
  }
}
