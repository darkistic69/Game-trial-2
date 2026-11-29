import { readFileSync } from 'node:fs';

const files = [
  'low-poly-tree-stump.glb', 'low-poly-fallen-log.glb', 'low-poly-cliff.glb',
  'low-poly-dead-tree.glb', 'low-poly-autumn-tree.glb', 'low-poly-birch-tree.glb',
  'low-poly-oak-tree.glb', 'medieval_village.glb', 'free_modular_castle_kit.glb',
  'free_fantasy_orc_weapons.glb'
];
const dir = 'C:\\Users\\DELL\\Downloads\\';

for (const name of files) {
  try {
    const buf = readFileSync(dir + name);
    const magic = buf.toString('ascii', 0, 4);
    const version = buf.readUInt32LE(4);
    const length = buf.readUInt32LE(8);
    const jsonLen = buf.readUInt32LE(12);
    const jsonType = buf.toString('ascii', 16, 20);
    const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
    console.log(JSON.stringify({
      file: name,
      mb: +(buf.length / 1048576).toFixed(2),
      magic, version, declaredLength: length, jsonType,
      asset: json.asset,
      extensionsUsed: json.extensionsUsed || [],
      extensionsRequired: json.extensionsRequired || [],
      sceneCount: json.scenes?.length || 0,
      nodeCount: json.nodes?.length || 0,
      meshCount: json.meshes?.length || 0,
      materialCount: json.materials?.length || 0,
      textureCount: json.textures?.length || 0,
      images: (json.images || []).map(i => i.mimeType || i.uri || 'buffer')
    }));
  } catch (e) {
    console.log(JSON.stringify({ file: name, error: e.message }));
  }
}
