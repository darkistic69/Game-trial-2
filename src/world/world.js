import * as THREE from 'three';
import { WORLD, QUALITY } from '../core/config.js';
import { clamp, lerp, smoothstep, fbm, mulberry32, dist2, TAU } from '../core/utils.js';

const rng = mulberry32(20261129);

function lam(color, extra = {}) { return new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }); }

export class World {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.colliders = [];
    this.cameraMeshes = [];
    this.interactables = [];
    this.chests = [];
    this.time = 0;
    this.gateOpen = false;

    this.npcPoints = [
      { id: 'eldrin', name: 'Eldrin', x: -2.5, z: -3.5, yaw: 0.4, kind: 'elder' },
      { id: 'merchant', name: 'Merchant', x: 8.5, z: 2.5, yaw: -1.2, kind: 'villager' },
      { id: 'villager', name: 'Villager', x: -8, z: 6, yaw: 1.8, kind: 'villager' }
    ];
    this.enemySpawns = [
      { id: 'bandit-1', type: 'bandit', x: 39, z: 41, yaw: 2.4, patrol: 6 },
      { id: 'bandit-2', type: 'bandit', x: 46, z: 46, yaw: 3.1, patrol: 7 },
      { id: 'bandit-3', type: 'bandit', x: 44, z: 37, yaw: 1.2, patrol: 5 },
      { id: 'bandit-4', type: 'bandit', x: 29, z: 38, yaw: 0.6, patrol: 8 },
      { id: 'wolf-1', type: 'wolf', x: -34, z: 24, yaw: 2.0, patrol: 9 },
      { id: 'wolf-2', type: 'wolf', x: -40, z: 18, yaw: 1.0, patrol: 9 }
    ];
    this.bossSpawn = { id: 'thornfang', x: WORLD.arena.x, z: WORLD.arena.z, yaw: 0 };

    this.buildTerrain();
    this.buildWater();
    this.buildVegetation();
    this.buildVillage();
    this.buildRuins();
    this.buildCamp();
    this.buildLandmarks();
    this.buildChests();
    this.applyQuality(game.settings.quality);
  }

  /* ---------------- terrain ---------------- */
  riverX(z) { return 20 + Math.sin(z * 0.045) * 7 + Math.sin(z * 0.013) * 4; }

  heightAt(x, z) {
    let h = fbm(x * 0.012, z * 0.012, 4) * 8.5 + fbm(x * 0.05, z * 0.05, 3) * 1.3;
    const edge = Math.max(Math.abs(x), Math.abs(z));
    const ramp = smoothstep(72, 116, edge);
    h += ramp * ramp * 34;

    const dv = dist2(x, z, WORLD.village.x, WORLD.village.z);
    h = lerp(h, 0.2, 1 - smoothstep(19, 40, dv));
    const da = dist2(x, z, WORLD.arena.x, WORLD.arena.z);
    h = lerp(h, 0.35, 1 - smoothstep(15, 27, da));
    const dc = dist2(x, z, WORLD.camp.x, WORLD.camp.z);
    h = lerp(h, 0.5, 1 - smoothstep(12, 22, dc));

    // River trench. Kept after the flatteners so it always crosses the valley.
    const dr = Math.abs(x - this.riverX(z));
    h = lerp(h, -1.1, 1 - smoothstep(2.5, 9, dr));
    if (Math.abs(z) < 5 && x > 8 && x < 32) h = lerp(h, 0.25, 1 - smoothstep(3, 7, Math.abs(z)));
    return h;
  }

  buildTerrain() {
    const size = WORLD.size, seg = 112;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(0x6d9455), meadow = new THREE.Color(0x8ba765);
    const dirt = new THREE.Color(0x8d7b5c), rock = new THREE.Color(0x77756e), snow = new THREE.Color(0xd9e1e4);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = this.heightAt(x, z);
      pos.setY(i, y);
      const slope = Math.abs(this.heightAt(x + 1.2, z) - y) + Math.abs(this.heightAt(x, z + 1.2) - y);
      c.copy(grass).lerp(meadow, clamp(fbm(x * 0.035 + 30, z * 0.035, 2) * 0.5 + 0.5, 0, 1));
      c.lerp(dirt, smoothstep(0.5, 2.2, slope) * 0.65);
      c.lerp(rock, smoothstep(5, 14, y) * 0.8);
      c.lerp(snow, smoothstep(19, 29, y));
      if (y < -0.3) c.lerp(new THREE.Color(0x6a7f77), clamp((-y - 0.3) / 1.2, 0, 0.75));
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = lam(0xffffff, { vertexColors: true, side: THREE.FrontSide });
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.ground = ground;
    // Terrain is intentionally not a camera-collider: raycasting 25k triangles
    // every frame costs more than the rare camera clip it would prevent.
  }

  /* ---------------- water ---------------- */
  buildWater() {
    const segs = 100, half = 4.6;
    const verts = [], idx = [], uv = [];
    for (let i = 0; i <= segs; i++) {
      const z = -118 + (236 * i / segs);
      const x = this.riverX(z);
      verts.push(x - half, -0.38, z, x + half, -0.38, z);
      uv.push(0, i / 8, 1, i / 8);
      if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const waterMat = lam(0x4b93a8, { transparent: true, opacity: 0.78, side: THREE.DoubleSide, emissive: 0x0b3542, emissiveIntensity: 0.35, depthWrite: false });
    this.water = new THREE.Mesh(geo, waterMat);
    this.water.renderOrder = 1;
    this.group.add(this.water);
    this.waterBase = Float32Array.from(verts);

    // Waterfall from the north-east cliffs into the river.
    const wf = WORLD.waterfall;
    const wfGroup = new THREE.Group();
    wfGroup.position.set(wf.x, 0, wf.z);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(5.2 + i * 0.7, 15),
        new THREE.MeshBasicMaterial({ color: i === 1 ? 0xd7f2ff : 0x8fd0e8, transparent: true, opacity: 0.42 - i * 0.09, side: THREE.DoubleSide, depthWrite: false })
      );
      m.position.set(i * 0.5, 9, i * 0.3);
      m.rotation.y = 0.45;
      wfGroup.add(m);
    }
    const pool = new THREE.Mesh(new THREE.CircleGeometry(6.5, 20), lam(0x8fd0e8, { transparent: true, opacity: 0.6, emissive: 0x2c6f88, emissiveIntensity: 0.4 }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.3; wfGroup.add(pool);
    this.group.add(wfGroup);
    this.waterfall = wfGroup;
  }

  /* ---------------- instanced forest ---------------- */
  buildVegetation() {
    const dummy = new THREE.Object3D();
    const maxTrees = QUALITY.high.trees;
    const trunkGeo = new THREE.CylinderGeometry(0.17, 0.28, 2.4, 5);
    const leafGeo = new THREE.ConeGeometry(1.55, 3.8, 6);
    const leafGeo2 = new THREE.ConeGeometry(1.15, 3.0, 6);
    const trunkMat = lam(0x5c4430), leafMat = lam(0xffffff, { vertexColors: false });
    this.trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
    this.leaves = new THREE.InstancedMesh(leafGeo, leafMat, maxTrees);
    this.leaves2 = new THREE.InstancedMesh(leafGeo2, leafMat, maxTrees);
    this.trunks.castShadow = this.leaves.castShadow = this.leaves2.castShadow = true;
    this.trunks.receiveShadow = this.leaves.receiveShadow = this.leaves2.receiveShadow = true;

    let placed = 0, attempts = 0;
    const green = new THREE.Color();
    while (placed < maxTrees && attempts++ < maxTrees * 14) {
      const x = (rng() - 0.5) * 212, z = (rng() - 0.5) * 212;
      const y = this.heightAt(x, z);
      if (y > 7 || y < -0.8) continue;
      if (dist2(x, z, 0, 0) < 34) continue;
      if (dist2(x, z, WORLD.arena.x, WORLD.arena.z) < 24) continue;
      if (dist2(x, z, WORLD.camp.x, WORLD.camp.z) < 18) continue;
      if (Math.abs(x - this.riverX(z)) < 8.5) continue;
      if (Math.abs(z) < 7 && x > 5 && x < 34) continue;
      const s = 0.7 + rng() * 0.85;
      const rot = rng() * TAU;

      dummy.position.set(x, y + 1.15 * s, z); dummy.rotation.set(0, rot, 0); dummy.scale.setScalar(s);
      dummy.updateMatrix(); this.trunks.setMatrixAt(placed, dummy.matrix);
      dummy.position.y = y + 3.5 * s; dummy.updateMatrix(); this.leaves.setMatrixAt(placed, dummy.matrix);
      dummy.position.y = y + 5.0 * s; dummy.scale.setScalar(s * 0.95); dummy.updateMatrix(); this.leaves2.setMatrixAt(placed, dummy.matrix);
      green.setHSL(0.27 + rng() * 0.07, 0.3 + rng() * 0.22, 0.27 + rng() * 0.16);
      this.leaves.setColorAt(placed, green);
      this.leaves2.setColorAt(placed, green.clone().offsetHSL(0, 0, 0.04));
      this.colliders.push({ type: 'circle', x, z, r: 0.45 * s });
      placed++;
    }
    this.group.add(this.trunks, this.leaves, this.leaves2);
    this.treeCount = placed;

    // Rocks scattered across meadows.
    const maxRocks = QUALITY.high.rocks;
    const rockGeo = new THREE.DodecahedronGeometry(0.65, 0);
    this.rocks = new THREE.InstancedMesh(rockGeo, lam(0xffffff), maxRocks);
    this.rocks.castShadow = this.rocks.receiveShadow = true;
    let rc = 0, ra = 0;
    while (rc < maxRocks && ra++ < maxRocks * 20) {
      const x = (rng() - 0.5) * 205, z = (rng() - 0.5) * 205;
      const y = this.heightAt(x, z);
      if (y > 12 || y < -1.2 || dist2(x, z, 0, 0) < 13 || Math.abs(z) < 3 && x > 8 && x < 33) continue;
      const s = 0.5 + rng() * 1.7;
      dummy.position.set(x, y + 0.2 * s, z);
      dummy.rotation.set(rng() * 0.5, rng() * TAU, rng() * 0.4);
      dummy.scale.set(s, s * (0.5 + rng() * 0.5), s);
      dummy.updateMatrix(); this.rocks.setMatrixAt(rc, dummy.matrix);
      green.setHSL(0.09, 0.06, 0.35 + rng() * 0.2); this.rocks.setColorAt(rc, green);
      if (s > 1.2) this.colliders.push({ type: 'circle', x, z, r: 0.5 * s });
      rc++;
    }
    this.group.add(this.rocks); this.rockCount = rc;

    // Thin grass blades, instanced and invisible beyond the fog.
    const maxGrass = QUALITY.high.grass;
    this.grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.6, 3), lam(0xffffff, { side: THREE.DoubleSide }), maxGrass);
    let gc = 0, ga = 0;
    while (gc < maxGrass && ga++ < maxGrass * 12) {
      const x = (rng() - 0.5) * 170, z = (rng() - 0.5) * 170;
      const y = this.heightAt(x, z);
      if (y < -0.3 || y > 9) continue;
      dummy.position.set(x, y + 0.28, z);
      dummy.rotation.set((rng() - 0.5) * 0.3, rng() * TAU, (rng() - 0.5) * 0.3);
      dummy.scale.set(1, 0.7 + rng() * 0.9, 1);
      dummy.updateMatrix(); this.grass.setMatrixAt(gc, dummy.matrix);
      green.setHSL(0.22 + rng() * 0.09, 0.4, 0.32 + rng() * 0.2);
      this.grass.setColorAt(gc, green);
      gc++;
    }
    this.group.add(this.grass); this.grassCount = gc;

    // Bordering mountain silhouettes, kept as a handful of low-poly cones.
    const mountMat = lam(0x6c6d6a);
    for (let i = 0; i < 34; i++) {
      const a = i / 34 * TAU + 0.1;
      const r = 116 + rng() * 18;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = 26 + rng() * 34;
      const m = new THREE.Mesh(new THREE.ConeGeometry(13 + rng() * 12, h, 5), mountMat);
      m.position.set(x, h * 0.34, z); m.rotation.y = rng() * TAU;
      m.castShadow = false; this.group.add(m);
    }
  }

  /* ---------------- village ---------------- */
  buildVillage() {
    const base = this.heightAt(0, 0);
    const stone = lam(0x9c9585), wall = lam(0xd9c9a4), wood = lam(0x6b4a30), roof = lam(0x8e4b3c);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(13.5, 28), stone);
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, base + 0.06, 0); plaza.receiveShadow = true;
    this.group.add(plaza);

    const houses = [
      [-15, -5, 0.2], [-14, 8, 0.6], [-5, -15, -0.2], [7, -14, 0.4],
      [13, -5, 1.4], [14, 9, 1.9], [-3, 15, 3.0]
    ];
    houses.forEach(([x, z, rot], i) => this.makeHouse(x, z, rot, i % 2 === 0 ? roof : lam(0x6a5c48), wall, wood, stone));

    // Well at the centre.
    const well = new THREE.Group(); well.position.set(0, base, 0);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 1.0, 10), stone);
    ring.position.y = 0.5; ring.castShadow = true; well.add(ring);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.15, 12), lam(0x285a6a, { emissive: 0x123642, emissiveIntensity: 0.5 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 0.92; well.add(water);
    [-1, 1].forEach(s => { const p = new THREE.Mesh(boxGeo(0.16, 2.3, 0.16), wood); p.position.set(s * 1.1, 1.65, 0); well.add(p); });
    const roofM = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.9, 4), roof); roofM.rotation.y = Math.PI / 4; roofM.position.y = 3.0; well.add(roofM);
    this.group.add(well);
    this.colliders.push({ type: 'circle', x: 0, z: 0, r: 1.6 });
    this.cameraMeshes.push(ring);

    // Campfire, crates, fences and lantern posts.
    const fire = new THREE.Group(); fire.position.set(4, base, 6);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(boxGeo(0.22, 0.8, 0.22), wood);
      s.rotation.z = 1.0; s.rotation.y = i / 5 * TAU; s.position.y = 0.25; fire.add(s);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.0, 5), lam(0xffb24f, { emissive: 0xff7a20, emissiveIntensity: 2.2 }));
    flame.position.y = 0.75; fire.add(flame); this.flame = flame;
    this.group.add(fire);
    if (this.game.settings.quality === 'high') {
      const pl = new THREE.PointLight(0xff9a4a, 1.3, 16); pl.position.set(4, base + 1.5, 6); this.group.add(pl); this.fireLight = pl;
    }

    const crateMat = lam(0x7b5736);
    [[7, 8], [8.2, 7.4], [-10, 12], [11, -9]].forEach(([x, z]) => {
      const c = new THREE.Mesh(boxGeo(1.1, 1.1, 1.1), crateMat);
      c.position.set(x, this.heightAt(x, z) + 0.55, z); c.rotation.y = rng() * 0.7;
      c.castShadow = true; this.group.add(c);
      this.colliders.push({ type: 'circle', x, z, r: 0.7 });
    });
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU;
      const x = Math.cos(a) * 17, z = Math.sin(a) * 17;
      if (Math.abs(z) < 3 && x > 10) continue;
      const post = new THREE.Mesh(boxGeo(0.18, 1.2, 0.18), wood);
      post.position.set(x, this.heightAt(x, z) + 0.6, z); this.group.add(post);
    }

    // Stone bridge over the river on the south road.
    const bx = this.riverX(0), by = this.heightAt(bx, 0);
    const deck = new THREE.Mesh(boxGeo(11.5, 0.5, 7), stone);
    deck.position.set(bx, by + 0.5, 0); deck.receiveShadow = true; deck.castShadow = true;
    this.group.add(deck); this.cameraMeshes.push(deck);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(boxGeo(11.5, 0.55, 0.35), stone);
      rail.position.set(bx, by + 1.05, s * 3.2); this.group.add(rail);
    }
  }

  makeHouse(x, z, rot, roofMat, wallMat, woodMat, stoneMat) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
    const walls = new THREE.Mesh(boxGeo(6.2, 3.3, 5.2), wallMat);
    walls.position.y = 1.65; walls.castShadow = true; walls.receiveShadow = true; g.add(walls);
    const roofM = new THREE.Mesh(new THREE.ConeGeometry(4.9, 2.8, 4), roofMat);
    roofM.rotation.y = Math.PI / 4; roofM.position.y = 4.6; roofM.castShadow = true; g.add(roofM);
    const door = new THREE.Mesh(boxGeo(1.35, 2.2, 0.16), woodMat);
    door.position.set(0, 1.1, 2.66); g.add(door);
    const winMat = lam(0xffd88a, { emissive: 0xffb84d, emissiveIntensity: 1.2 });
    [-1.8, 1.8].forEach(wx => {
      const win = new THREE.Mesh(boxGeo(0.8, 0.8, 0.1), winMat);
      win.position.set(wx, 1.9, 2.66); g.add(win);
    });
    const chimney = new THREE.Mesh(boxGeo(0.8, 2.0, 0.8), stoneMat);
    chimney.position.set(1.8, 4.6, -1.0); g.add(chimney);
    this.group.add(g);
    this.colliders.push({ type: 'box', x, z, hw: 3.3, hd: 2.8, rot });
    this.cameraMeshes.push(walls, roofM);
  }

  /* ---------------- ancient ruins / arena ---------------- */
  buildRuins() {
    const A = WORLD.arena;
    const stone = lam(0x8f8d80), moss = lam(0x5f7a53);
    const arenaMat = lam(0x7c7668);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(A.radius + 2, 32), arenaMat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(A.x, 0.4, A.z); floor.receiveShadow = true;
    this.group.add(floor);

    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU;
      const x = A.x + Math.cos(a) * (A.radius - 1), z = A.z + Math.sin(a) * (A.radius - 1);
      const broken = i % 4 === 1;
      const h = broken ? 2.2 + rng() * 1.5 : 5.2 + rng() * 1.4;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.85, h, 7), stone);
      col.position.set(x, 0.4 + h / 2, z); col.castShadow = true; this.group.add(col);
      this.cameraMeshes.push(col);
      this.colliders.push({ type: 'circle', x, z, r: 0.9 });
      if (i % 3 === 0) {
        const cap = new THREE.Mesh(boxGeo(2.1, 0.6, 2.1), moss);
        cap.position.set(x, 0.4 + h + 0.3, z); this.group.add(cap);
      }
    }
    // Old archway entrance to the south.
    const gy = this.heightAt(A.x, A.z + 22);
    [-1, 1].forEach(s => {
      const p = new THREE.Mesh(boxGeo(2.0, 6.0, 2.0), stone);
      p.position.set(A.x + s * 3.4, gy + 3, A.z + 21); p.castShadow = true;
      this.group.add(p); this.cameraMeshes.push(p);
      this.colliders.push({ type: 'box', x: A.x + s * 3.4, z: A.z + 21, hw: 1, hd: 1 });
    });
    const lintel = new THREE.Mesh(boxGeo(8.8, 1.5, 2.2), stone);
    lintel.position.set(A.x, gy + 6.7, A.z + 21); this.group.add(lintel);
    const runeMat = lam(0x4a7f57, { emissive: 0x2aa85c, emissiveIntensity: 1.6 });
    const rune = new THREE.Mesh(boxGeo(1.0, 1.0, 0.2), runeMat);
    rune.position.set(A.x, gy + 5.6, A.z + 19.9); this.group.add(rune);
    this.gateRune = rune;

    // Pedestal with a dim projection of the Emerald Heart.
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 1.6, 8), stone);
    ped.position.set(A.x, 1.2, A.z); ped.castShadow = true; this.group.add(ped);
    this.colliders.push({ type: 'circle', x: A.x, z: A.z, r: 1.9 });
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1), lam(0x3f7a55, { emissive: 0x246b43, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 }));
    orb.position.set(A.x, 2.7, A.z); this.group.add(orb);
    this.artifact = orb;
    this.artifactLight = new THREE.PointLight(0x55ff99, 0.0, 24);
    this.artifactLight.position.set(A.x, 3.4, A.z); this.group.add(this.artifactLight);

    this.interactables.push({ id: 'gate', type: 'gate', x: A.x, z: A.z + 20, radius: 4.2, label: 'Examine the ancient gate' });
  }

  setGateOpen(open) {
    this.gateOpen = open;
    if (this.gateRune) {
      this.gateRune.material.emissive.setHex(open ? 0xffd070 : 0x2aa85c);
      this.gateRune.material.color.setHex(open ? 0xffe9a8 : 0x4a7f57);
    }
  }

  setArtifactActive(active) {
    if (!this.artifact) return;
    this.artifact.material.emissiveIntensity = active ? 2.4 : 0.7;
    this.artifact.material.color.setHex(active ? 0x8ff0a8 : 0x3f7a55);
    this.artifactLight.intensity = active ? 2.4 : 0;
  }

  /* ---------------- bandit camp ---------------- */
  buildCamp() {
    const C = WORLD.camp;
    const canvasMat = lam(0x9a6a4b, { side: THREE.DoubleSide }), wood = lam(0x5b4029);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU + 0.6;
      const x = C.x + Math.cos(a) * 10, z = C.z + Math.sin(a) * 10;
      const tent = new THREE.Mesh(new THREE.ConeGeometry(3.2, 3.6, 4), canvasMat);
      tent.position.set(x, this.heightAt(x, z) + 1.8, z); tent.rotation.y = a;
      tent.castShadow = true; this.group.add(tent);
      this.colliders.push({ type: 'circle', x, z, r: 1.7 });
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 5), lam(0xffa94f, { emissive: 0xff6a20, emissiveIntensity: 2.2 }));
    flame.position.set(C.x, this.heightAt(C.x, C.z) + 0.7, C.z); this.group.add(flame);
    this.campFlame = flame;
    for (let i = 0; i < 6; i++) {
      const x = C.x + (rng() - 0.5) * 20, z = C.z + (rng() - 0.5) * 20;
      const crate = new THREE.Mesh(boxGeo(1.2, 1.0, 1.2), wood);
      crate.position.set(x, this.heightAt(x, z) + 0.5, z); crate.rotation.y = rng() * TAU;
      this.group.add(crate); this.colliders.push({ type: 'circle', x, z, r: 0.65 });
    }
  }

  /* ---------------- extra scenery + chests ---------------- */
  buildLandmarks() {
    // A half-fallen watchtower on a western hill.
    const x = -58, z = -40, y = this.heightAt(x, z);
    const stone = lam(0x77756d);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.8, 11, 8), stone);
    tower.position.set(x, y + 5.5, z); tower.rotation.z = 0.06; tower.castShadow = true;
    this.group.add(tower); this.cameraMeshes.push(tower);
    this.colliders.push({ type: 'circle', x, z, r: 3.5 });
    const top = new THREE.Mesh(new THREE.ConeGeometry(4.2, 3.4, 8), lam(0x6b4a38));
    top.position.set(x + 0.5, y + 12.2, z); top.rotation.z = 0.2; this.group.add(top);

    // Standing stones along the old road.
    for (let i = 0; i < 5; i++) {
      const sx = -22 + i * 4.2, sz = -28 - i * 3;
      const sy = this.heightAt(sx, sz);
      const st = new THREE.Mesh(boxGeo(1.1, 3.2 + (i % 2), 0.9), stone);
      st.position.set(sx, sy + 1.7, sz); st.rotation.y = rng() * 0.4; st.castShadow = true;
      this.group.add(st); this.colliders.push({ type: 'circle', x: sx, z: sz, r: 0.7 });
    }
  }

  buildChests() {
    const spots = [
      { id: 'chest-1', x: -26, z: 12, label: 'Search weathered chest', loot: 'potion' },
      { id: 'chest-2', x: 32, z: -22, label: 'Search buried chest', loot: 'ore' },
      { id: 'chest-3', x: -12, z: -54, label: 'Search ruins chest', loot: 'potion' }
    ];
    const wood = lam(0x6f4b2e), metal = lam(0xc2a460);
    for (const s of spots) {
      const g = new THREE.Group();
      g.position.set(s.x, this.heightAt(s.x, s.z), s.z);
      const body = new THREE.Mesh(boxGeo(1.5, 0.85, 1.0), wood); body.position.y = 0.42; body.castShadow = true; g.add(body);
      const lid = new THREE.Mesh(boxGeo(1.55, 0.35, 1.05), metal); lid.position.y = 0.95; g.add(lid);
      const lock = new THREE.Mesh(boxGeo(0.25, 0.3, 0.1), metal); lock.position.set(0, 0.7, 0.52); g.add(lock);
      this.group.add(g);
      s.group = g; s.lid = lid; s.opened = false;
      this.chests.push(s);
      this.interactables.push({ id: s.id, type: 'chest', x: s.x, z: s.z, radius: 2.5, label: s.label, data: s });
      this.colliders.push({ type: 'circle', x: s.x, z: s.z, r: 0.8 });
    }
  }

  openChest(id) {
    const c = this.chests.find(x => x.id === id);
    if (!c || c.opened) return null;
    c.opened = true;
    c.lid.rotation.x = -1.1; c.lid.position.y = 1.15;
    return c.loot;
  }

  /* ---------------- queries + quality ---------------- */
  isBlocked(x, z, r = 0.4) {
    for (const c of this.colliders) {
      if (c.type === 'circle') {
        if (dist2(x, z, c.x, c.z) < c.r + r) return true;
      } else {
        const s = Math.sin(c.rot), co = Math.cos(c.rot);
        const dx = x - c.x, dz = z - c.z;
        const lx = dx * co + dz * s, lz = -dx * s + dz * co;
        if (Math.abs(lx) < c.hw + r && Math.abs(lz) < c.hd + r) return true;
      }
    }
    return false;
  }

  applyQuality(name) {
    const q = QUALITY[name] || QUALITY.medium;
    if (this.trunks) {
      this.trunks.count = Math.min(q.trees, this.treeCount);
      this.leaves.count = this.trunks.count; this.leaves2.count = this.trunks.count;
      this.rocks.count = Math.min(q.rocks, this.rockCount);
      this.grass.count = Math.min(q.grass, this.grassCount);
    }
    if (this.fireLight) this.fireLight.visible = name === 'high';
    if (this.game.renderer) {
      this.game.renderer.shadowMap.enabled = q.shadows;
      this.game.scene.traverse(o => { if (o.isMesh && o.material) o.material.needsUpdate = true; });
    }
  }

  update(dt, dayTime) {
    this.time += dt;
    const p = this.water.geometry.attributes.position;
    const base = this.waterBase;
    // Only ripple the near portion; ripple speed stays gentle for low-end GPUs.
    for (let i = 0; i < p.count; i++) {
      const z = base[i * 3 + 2];
      p.setY(i, base[i * 3 + 1] + Math.sin(this.time * 1.4 + z * 0.16) * 0.055);
    }
    p.needsUpdate = true;
    if (this.flame) this.flame.scale.setScalar(0.9 + Math.sin(this.time * 11) * 0.13);
    if (this.campFlame) this.campFlame.scale.setScalar(0.88 + Math.sin(this.time * 9 + 1) * 0.14);
    if (this.artifact) {
      this.artifact.rotation.y += dt * 0.4;
      this.artifact.position.y = 2.7 + Math.sin(this.time * 1.2) * 0.16;
    }
    if (this.waterfall) this.waterfall.children.forEach((m, i) => {
      if (m.material && m.material.opacity !== undefined) m.material.opacity = (0.42 - i * 0.09) * (0.85 + Math.sin(this.time * 3 + i) * 0.15);
    });

    // Gentle day/night tint, cheap enough for every quality level.
    const day = Math.sin(dayTime * TAU - Math.PI / 2) * 0.5 + 0.5;
    const sun = this.game.sun;
    if (sun) {
      sun.intensity = lerp(0.22, 1.45, day);
      sun.color.setHSL(lerp(0.02, 0.11, day), lerp(0.45, 0.35, day), lerp(0.42, 0.92, day));
      sun.position.set(Math.cos(dayTime * TAU) * 70, 35 + day * 55, Math.sin(dayTime * TAU) * 70);
    }
    if (this.game.scene.fog) {
      this.game.scene.fog.color.setHSL(lerp(0.66, 0.56, day), lerp(0.35, 0.32, day), lerp(0.13, 0.62, day));
      this.game.scene.background.setHSL(lerp(0.66, 0.56, day), lerp(0.4, 0.42, day), lerp(0.10, 0.62, day));
    }
  }
}

/* Tiny shared box geometry helper (world-only, no material state). */
const boxGeoCache = new Map();
function boxGeo(w, h, d) {
  const k = `${w}_${h}_${d}`;
  if (!boxGeoCache.has(k)) boxGeoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return boxGeoCache.get(k);
}
