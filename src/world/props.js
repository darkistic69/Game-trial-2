/* Optional GLB scenery placed on top of the procedural world.
   Every entry has a procedural equivalent already in world.js, so removing
   this file or losing a model never breaks the game. */

const PLACEMENTS = [
  // Small woodland props — visible at every quality level.
  { key: 'oakTree',    x: -22, z: -12, height: 8.2, rotation: 0.3,  collider: 0.7, tier: 'all' },
  { key: 'oakTree',    x:  24, z: -16, height: 7.5, rotation: 1.8,  collider: 0.7, tier: 'all' },
  { key: 'birchTree',  x: -19, z:  19, height: 7.2, rotation: 0.9,  collider: 0.55, tier: 'all' },
  { key: 'birchTree',  x:  16, z:  21, height: 6.8, rotation: 2.4,  collider: 0.55, tier: 'all' },
  { key: 'autumnTree', x: -29, z:   4, height: 7.4, rotation: 1.2,  collider: 0.65, tier: 'all' },
  { key: 'autumnTree', x:  29, z:  10, height: 6.9, rotation: 0.4,  collider: 0.65, tier: 'all' },
  { key: 'deadTree',   x: -17, z: -27, height: 6.5, rotation: 2.1,  collider: 0.5, tier: 'all' },
  { key: 'deadTree',   x: -35, z: -61, height: 7.0, rotation: 0.7,  collider: 0.5, tier: 'all' },
  { key: 'stump',      x:   5, z:  14, height: 1.0, rotation: 1.1,  tier: 'all' },
  { key: 'stump',      x: -11, z:  16, height: 0.9, rotation: 0.2,  tier: 'all' },
  { key: 'log',        x:  -7, z:  15, height: 0.9, rotation: 1.6,  tier: 'all' },
  { key: 'cliff',      x: -52, z:  34, height: 9.5, rotation: 0.5,  tier: 'all' },
  { key: 'cliff',      x:  60, z: -48, height: 8.5, rotation: 2.2,  tier: 'all' },

  // Larger landmark models — heavy meshes, hidden on Low.
  { key: 'village', x: -82, z: 86, height: 24, rotation: 0.6, tier: 'medium' },
  { key: 'castle',  x:  88, z: 80, height: 28, rotation: -0.4, tier: 'high' },
  { key: 'weapons', x:  11, z:  4, height: 2.4, rotation: 1.3, tier: 'high' }
];

const RANK = { all: 0, medium: 1, high: 2 };

export function placeAssetProps(game) {
  if (game.assetProps) return game.assetProps;
  game.assetProps = [];
  if (!game.assets?.ready) return game.assetProps;

  for (const p of PLACEMENTS) {
    const obj = game.assets.create(p.key, p);
    if (!obj) continue;
    obj.name = `asset:${p.key}`;
    game.world.group.add(obj);
    if (p.collider) game.world.colliders.push({ type: 'circle', x: p.x, z: p.z, r: p.collider });
    game.assetProps.push({ obj, tier: p.tier, key: p.key });
  }
  updateAssetPropVisibility(game);
  return game.assetProps;
}

export function updateAssetPropVisibility(game) {
  if (!game.assetProps) return;
  const q = game.settings.quality;
  for (const item of game.assetProps) item.obj.visible = RANK[item.tier] <= RANK[q];
}
