import { SAVE_KEY, SAVE_VERSION } from './config.js';

export function saveGame(game) {
  const data = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    player: game.player.serialize(),
    quests: game.quests.serialize(),
    inventory: { ...game.inventory },
    defeated: game.enemies.filter(e => !e.alive).map(e => e.id),
    openedChests: game.world.chests.filter(c => c.opened).map(c => c.id),
    dayTime: game.dayTime
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch (e) { return false; }
}

export function loadGame(game) {
  let data;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    data = JSON.parse(raw);
    if (!data || data.version !== SAVE_VERSION) return false;
  } catch (e) { return false; }

  game.player.restore(data.player);
  game.quests.restore(data.quests);
  if (data.inventory) Object.assign(game.inventory, data.inventory);
  game.dayTime = data.dayTime ?? 0.25;

  const defeated = new Set(data.defeated || []);
  game.enemies.forEach(e => {
    if (defeated.has(e.id)) {
      e.alive = false; e.deadT = 99; e.rig.root.visible = false;
      if (e.telegraph) e.telegraph.visible = false;
    }
  });
  (data.openedChests || []).forEach(id => {
    const c = game.world.chests.find(ch => ch.id === id);
    if (c && !c.opened) game.world.openChest(id);
  });
  game.ui.refreshInventory();
  game.ui.updateVitals(game.player);
  game.audio.setMode('explore');
  return true;
}

export function deleteSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
}
