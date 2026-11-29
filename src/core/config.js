/* Static game data and tuning values. No behaviour lives here. */

export const SAVE_KEY = 'the-last-seal.save.v1';
export const SETTINGS_KEY = 'the-last-seal.settings.v1';
export const SAVE_VERSION = 1;

export const QUALITY = {
  low:    { pixelRatio: 0.75, shadows: false, shadowMap: 512,  trees: 130, rocks: 70,  grass: 320, fog: 0.0135, antialias: false, particles: 0.4 },
  medium: { pixelRatio: 1.0,  shadows: true,  shadowMap: 1024, trees: 250, rocks: 130, grass: 700, fog: 0.0095, antialias: true,  particles: 0.7 },
  high:   { pixelRatio: 2.0,  shadows: true,  shadowMap: 2048, trees: 390, rocks: 200, grass: 1200,fog: 0.0070, antialias: true,  particles: 1.0 }
};

export const DEFAULT_SETTINGS = {
  quality: 'medium', sensitivity: 1.0, volume: 0.7,
  cameraDistance: 6.5, invertY: false, hints: true,
  cameraMode: 'third' // 'third' | 'first' — toggle in Settings or with V in play
};

export const PALETTE = {
  hero:   { cloth: 0x2f4f6e, trim: 0xd8b46a, skin: 0xd8a882, hair: 0x35251d, metal: 0xbfc8d2, leather: 0x543a2a, accent: 0x4f9e93 },
  bandit: { cloth: 0x6d3430, trim: 0x9b7a4a, skin: 0xc99a76, hair: 0x2b2019, metal: 0x8b9098, leather: 0x3e2b22, accent: 0x9a3b36 },
  elder:  { cloth: 0x4b4663, trim: 0xd8b46a, skin: 0xd2a37c, hair: 0xc9c4bd, metal: 0x9aa1ab, leather: 0x40342b, accent: 0x6d6a9c },
  villager:{cloth: 0x5c6b4a, trim: 0xb59a66, skin: 0xd9ab86, hair: 0x4a3526, metal: 0x8b9098, leather: 0x4a3628, accent: 0x86935e },
  boss:   { cloth: 0x293324, trim: 0x8fbf62, skin: 0x8c9a70, hair: 0x1b2416, metal: 0x5c6b52, leather: 0x2e2a1e, accent: 0x8be04a }
};

export const WORLD = {
  size: 240,
  village: { x: 0, z: 0, radius: 30 },
  start: { x: 1, z: 9 },
  arena: { x: -6, z: -78, radius: 19 },
  camp: { x: 42, z: 44, radius: 17 },
  waterfall: { x: 78, z: -72 }
};

/* Everything the full game will need, declared once. Only Eldoria is
   instantiated during Phase 1; the rest drive the world map and later phases. */
export const CONTINENTS = [
  { id:'eldoria', name:'ELDORIA', subtitle:'Land of Beginnings', color:'#6fa968', artifact:'Emerald Heart', state:'active',
    bosses:['Thornfang','Hollow Knight','Forest Warden','Ashen Witch','Aldur — Guardian of the Emerald Heart'] },
  { id:'norvane', name:'NORVANE', subtitle:'The Frozen Kingdom', color:'#8fc6de', artifact:'Frost Crown', state:'locked',
    bosses:['White Stalker','Icebound Colossus','Frost Matriarch','Exiled King','Vargath — Guardian of the Frost Crown'] },
  { id:'solmara', name:'SOLMARA', subtitle:'Kingdom of Tides', color:'#5fa8bd', artifact:'Tidal Core', state:'locked',
    bosses:['Leviathan Spawn','Drowned Admiral','Coral Queen','Tempest Dragon','Nerath — Guardian of the Tidal Core'] },
  { id:'vaelora', name:'VAELORA', subtitle:'The Buried Empire', color:'#d8ae6a', artifact:'Sunstone Seal', state:'locked',
    bosses:['Sand Reaper','Tomb Keeper','Golden Pharaoh','Dune Devourer','Zarath — Guardian of the Sunstone Seal'] },
  { id:'aurelith', name:'AURELITH', subtitle:'The Forgotten World', color:'#ac8bd8', artifact:'Void Shard', state:'locked',
    bosses:['Pale Guardian','Forgotten Sorcerer','Twin Beasts','Nameless Knight','Eryndor — Guardian of the Void Shard'] },
  { id:'abyss', name:'THE ABYSSAL THRONE', subtitle:'A place erased from every map', color:'#a34a4a', artifact:'The Last Seal', state:'secret',
    bosses:['The Masked Warriors','Malakar — King of Hell'] }
];

export const HERO_TITLE = 'A Fading Trail';

export const DIALOGUE = {
  eldrinIntro: [
    { speaker:'ELDRIN', text:'At last. The road brought you to me, as it brought your mother and father before you.' },
    { speaker:'ELDRIN', text:'They went looking for a cure — for a sickness that struck your mother before you were born. They never came back.' },
    { speaker:'ELDRIN', text:'But they left breadcrumbs. Bandits have taken the old mill road and stolen a map fragment. Bring me what they carry, and I will tell you what I know.' },
    { speaker:'YOU', text:'I will find it. What happened to my parents?' },
    { speaker:'ELDRIN', text:'Patience, child. First the mill road. Then the ruins to the north — something ancient stirs there, and it bears a name I had hoped never to speak.' }
  ],
  eldrinProgress: [
    { speaker:'ELDRIN', text:'The fragment is old. Older than the village, older than the king. It speaks of five keepers and a lock beneath the world.' },
    { speaker:'ELDRIN', text:'You should not go north alone. But you already have, haven’t you? The ruins groan like a wounded beast.' }
  ],
  eldrinDone: [
    { speaker:'ELDRIN', text:'This shard… it hums. Green light, the colour of the first artifact — the Emerald Heart.' },
    { speaker:'ELDRIN', text:'Your parents believed the Heart could hold the seal together a little longer. If Thornfang guarded it, then the stories are true.' },
    { speaker:'YOU', text:'Then I will find the other four.' },
    { speaker:'ELDRIN', text:'Five continents, five artifacts, and one truth waiting in the dark. Take this potion. And take care — not every friend is what they seem.' }
  ],
  merchant: [
    { speaker:'MERCHANT', text:'Traveler! A blade without a whetstone is just a heavy stick. I can’t sell you much today, but a friend never leaves empty-handed.' }
  ],
  villager: [
    { speaker:'VILLAGER', text:'The ruins? Nobody goes there anymore. Not since the green light started pulsing at night.' }
  ],
  gate: [
    { speaker:'YOU', text:'The seal on the gate is warm. I can feel it answering the shard in my pack.' }
  ]
};

export const ITEMS = {
  sword:      { name:'Iron Sword', glyph:'⚔', desc:'A dependable blade, worn by many adventurers before you. Its edge still has stories to tell.', stats:['Damage: 18','Weight: light'] },
  potion:     { name:'Healing Potion', glyph:'◆', desc:'A crimson draught that mends wounds and steadies the breath. Restores 45 health.', stats:['Restores: 45 HP','Use with the USE button'] },
  emerald:    { name:'Emerald Shard', glyph:'✦', desc:'A fragment of the Emerald Heart. It hums with a soft green light when danger is near.', stats:['Quest item','Artifact fragment'] },
  ore:        { name:'Iron Ore', glyph:'◈', desc:'Raw iron from the hills around Eldoria. Merchants pay well, if you can find one.', stats:['Material','Value: 12 crowns'] },
  fang:       { name:'Thornfang\'s Fang', glyph:'➶', desc:'Still sharp. Still humming with a residue of old magic.', stats:['Trophy','Rare material'] }
};
