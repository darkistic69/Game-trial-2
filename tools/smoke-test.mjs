/* Headless browser smoke test. Run: node tools/smoke-test.mjs
   Requires Chrome on PATH or at the default Windows install location. */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 9333;
const URL = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = 'C:\\Users\\DELL\\AppData\\Local\\Temp\\opencode\\tls-chrome-profile';

const browser = spawn(chrome, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--window-size=1280,720', 'about:blank'
], { stdio: 'ignore' });

let ws;
try {
  let targets;
  for (let i = 0; i < 40; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      if (targets?.length) break;
    } catch {}
    await sleep(250);
  }
  const page = targets.find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));

  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ${m.params.args.map(a => a.value ?? a.description ?? '').join(' ')}`);
    if (m.method === 'Runtime.exceptionThrown') logs.push(`[EXCEPTION] ${m.params.exceptionDetails.text} ${m.params.exceptionDetails.exception?.description || ''}`);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push(`[LOG ERROR] ${m.params.entry.text} @ ${m.params.entry.url || ''}`);
    if (m.method === 'Network.loadingFailed') logs.push(`[NETWORK FAIL] ${m.params.errorText} ${m.params.type}`);
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) logs.push(`[HTTP ${m.params.response.status}] ${m.params.response.url}`);
  });
  const send = (method, params = {}) => new Promise(resolve => {
    const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value ?? { error: r.result?.exceptionDetails?.text || JSON.stringify(r) };
  };

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: URL });
  await sleep(9000);

  const state = await evaluate(`JSON.stringify({
    hasGame: !!window.__TLS,
    state: window.__TLS?.state,
    sceneObjects: window.__TLS?.scene?.children?.length,
    enemies: window.__TLS?.enemies?.length,
    trees: window.__TLS?.world?.treeCount,
    player: window.__TLS?.player ? {hp: __TLS.player.hp, x: __TLS.player.position.x, z: __TLS.player.position.z} : null,
    questStage: window.__TLS?.quests?.stage,
    renderCalls: window.__TLS?.renderer?.info?.render?.calls,
    triangles: window.__TLS?.renderer?.info?.render?.triangles,
    canvas: !!document.querySelector('#viewport canvas')
  })`);
  console.log('STATE', state);
  console.log('IMPORT', await evaluate(`import('./src/main.js').then(()=>'import ok').catch(e => 'IMPORT ERROR: ' + (e.stack || e.message))`));
  console.log('DOC', await evaluate(`JSON.stringify({ready:document.readyState, scripts:[...document.scripts].map(s=>s.src), gl: !!document.createElement('canvas').getContext('webgl2')})`));
  // GLB parsing (especially the 4 MB castle/village) can outlive the initial
  // page-load wait on low-end machines, so wait for the loader to settle.
  let assets = null;
  for (let i = 0; i < 40; i++) {
    assets = JSON.parse(await evaluate(`JSON.stringify({ready:__TLS.assets?.ready, loaded:Object.keys(__TLS.assets?.templates||{}).length, failed:__TLS.assets?.failed||[], props:__TLS.assetProps?.length||0})`));
    if (assets.ready) break;
    await sleep(500);
  }
  console.log('ASSETS', JSON.stringify(assets));

  const view = JSON.parse(await evaluate(`(() => {
    const g = __TLS, p = g.player, out = {};
    g.cameraRig.setMode('third', true);
    g.cameraRig.update(0.016);
    out.thirdDist = +Math.hypot(g.camera.position.x - p.position.x, g.camera.position.z - p.position.z).toFixed(2);
    g.toggleCameraMode();
    g.cameraRig.update(0.016);
    out.mode = g.settings.cameraMode;
    out.firstDist = +Math.hypot(g.camera.position.x - p.position.x, g.camera.position.z - p.position.z).toFixed(2);
    out.rigHidden = !p.rig.root.visible;
    out.viewmodel = !!g.cameraRig.viewModel?.visible;
    g.toggleCameraMode();
    g.cameraRig.update(0.016);
    out.restored = g.settings.cameraMode;
    return JSON.stringify(out);
  })()`));
  console.log('VIEW', JSON.stringify(view));

  // Real input events, stepped deterministically. Headless Chrome throttles
  // requestAnimationFrame heavily, so we dispatch genuine DOM events and then
  // drive the same player.update() the game loop calls.
  const input = JSON.parse(await evaluate(`(() => {
    const g = window.__TLS, p = g.player, w = g.world;
    g.ignoreUnlock = true;
    g.startNewGame();
    g.cameraRig.skipCinematic();
    const out = { state: g.state };

    const key = (type, code, k) => window.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true }));
    const reset = () => { p.position.set(1, w.heightAt(1, 9), 9); p.velocity.set(0, 0, 0); p.attack = null; p.dodge = null; p.grounded = true; p.stamina = p.maxStamina; };

    // Move forward with W.
    reset();
    const z0 = p.position.z;
    key('keydown', 'KeyW', 'w');
    for (let i = 0; i < 8; i++) p.update(0.05);
    out.moveDelta = +(p.position.z - z0).toFixed(2);
    key('keyup', 'KeyW', 'w'); g.input.endFrame();

    // Jump with Space.
    reset();
    key('keydown', 'Space', ' ');
    p.update(0.016);
    out.jumpVy = +p.velocity.y.toFixed(2);
    out.jumpGrounded = p.grounded;
    key('keyup', 'Space', ' '); g.input.endFrame();

    // Dodge with Q.
    reset();
    key('keydown', 'KeyQ', 'q');
    p.update(0.016);
    out.dodging = !!p.dodge;
    key('keyup', 'KeyQ', 'q'); g.input.endFrame();

    // Light attack with left mouse button against a bandit directly ahead.
    reset();
    const e = g.enemies.find(x => x.type === 'bandit' && x.alive);
    e.position.set(p.position.x + Math.sin(p.yaw) * 1.9, w.heightAt(p.position.x, p.position.z), p.position.z + Math.cos(p.yaw) * 1.9);
    e.state = 'patrol';
    const hp0 = e.hp;
    document.querySelector('#viewport canvas').dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
    p.update(0.016); g.input.endFrame();
    for (let i = 0; i < 8; i++) p.update(0.05);
    out.banditDamage = hp0 - e.hp;
    out.staminaSpent = Math.round(100 - p.stamina);

    // Heavy attack with E.
    reset();
    e.position.set(p.position.x + Math.sin(p.yaw) * 2.0, w.heightAt(p.position.x, p.position.z), p.position.z + Math.cos(p.yaw) * 2.0);
    const hp1 = e.hp;
    key('keydown', 'KeyE', 'e');
    p.update(0.016); g.input.endFrame();
    for (let i = 0; i < 14; i++) p.update(0.05);
    out.heavyDamage = hp1 - e.hp;
    key('keyup', 'KeyE', 'e'); g.input.endFrame();

    // Potion with 1.
    reset();
    p.hp = 40;
    const count0 = p.potions;
    key('keydown', 'Digit1', '1');
    p.update(0.016);
    out.heal = p.hp - 40;
    out.potionsUsed = count0 - p.potions;
    key('keyup', 'Digit1', '1'); g.input.endFrame();
    return JSON.stringify(out);
  })()`));
  console.log('INPUT', JSON.stringify(input));

  // Menu, dialogue, panels and save/continue wiring.
  const ui = JSON.parse(await evaluate(`(() => {
    const g = __TLS, out = {};
    g.quests.stage = 0;
    g.talkTo('eldrin');
    out.dialogueState = g.state;
    for (let i = 0; i < 40; i++) g.ui.dialogueAdvance();
    out.afterTalk = { state: g.state, stage: g.quests.stage };
    g.openPanel('INVENTORY'); out.inventoryPanel = g.state; g.closePanel();
    g.openPanel('MAP'); out.mapPanel = g.state; g.closePanel();
    g.pause(); out.paused = g.state; g.resume(); out.resumed = g.state;
    g.quitToMenu(); out.menu = g.state;
    out.continueEnabled = !document.getElementById('btn-continue').disabled;
    return JSON.stringify(out);
  })()`));
  console.log('UI', JSON.stringify(ui));

  // Simulate a full play-through of the Phase 1 quest via the debug hook.
  const flow = await evaluate(`(async () => {
    const g = window.__TLS;
    if (!g) return 'no game';
    g.ignoreUnlock = true;
    g.startNewGame();
    g.cameraRig.skipCinematic();
    const out = {};
    out.afterStart = g.state;
    g.quests.setStage(1);
    const bandits = g.enemies.filter(e => !e.isBoss && e.type === 'bandit');
    bandits.forEach(e => e.takeDamage(9999, g.player.position, 'heavy'));
    out.afterKills = g.quests.stage;
    g.quests.onGate();
    out.afterGate = g.quests.stage;
    g.boss.engage();
    g.boss.takeDamage(9999, g.player.position, 'heavy');
    out.afterBoss = g.quests.stage;
    g.quests.complete();
    out.questComplete = g.quests.completed;
    out.inventory = JSON.stringify(g.inventory);
    out.saveOk = (await import('./src/core/save.js')).saveGame(g);
    return JSON.stringify(out);
  })()`);
  console.log('FLOW', flow);

  const f = JSON.parse(flow);
  const failures = [];
  if (input.moveDelta < 0.5) failures.push('WASD movement');
  if (input.jumpVy <= 0 || input.jumpGrounded) failures.push('jump');
  if (!input.dodging) failures.push('dodge');
  if (input.banditDamage <= 0) failures.push('light attack hit');
  if (input.heavyDamage <= 0) failures.push('heavy attack hit');
  if (input.heal !== 45 || input.potionsUsed !== 1) failures.push('potion');
  if (ui.dialogueState !== 'DIALOGUE' || ui.afterTalk.state !== 'PLAYING' || ui.afterTalk.stage !== 1) failures.push('dialogue/quest');
  if (ui.inventoryPanel !== 'INVENTORY' || ui.mapPanel !== 'MAP' || ui.paused !== 'PAUSED' || ui.resumed !== 'PLAYING' || ui.menu !== 'MENU') failures.push('screens');
  if (f.afterKills !== 2 || f.afterGate !== 3 || f.afterBoss !== 4 || !f.questComplete || !f.saveOk) failures.push('quest flow/save');
  if (!assets.ready || assets.loaded !== 10 || assets.failed.length || assets.props < 10) failures.push('GLB assets');
  if (view.mode !== 'first' || view.firstDist > 0.2 || !view.rigHidden || !view.viewmodel || view.restored !== 'third' || view.thirdDist < 2) failures.push('first-person view');
  if (logs.some(l => l.startsWith('[EXCEPTION]') || l.startsWith('[LOG ERROR]') || l.startsWith('[HTTP'))) failures.push('console errors');
  if (failures.length) console.error('ASSERT FAILURES:', failures.join(', '));
  else console.log('ALL CHECKS PASSED');

  console.log('LOGS', JSON.stringify(logs, null, 2));
  await sleep(600);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result?.data) writeFileSync('tools/screenshot.png', Buffer.from(shot.result.data, 'base64'));
} catch (e) {
  console.error('TEST FAILED', e);
} finally {
  ws?.close();
  browser.kill();
  process.exit(0);
}
