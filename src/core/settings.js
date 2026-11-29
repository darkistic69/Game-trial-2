import { DEFAULT_SETTINGS, SETTINGS_KEY } from './config.js';

export function loadSettings() {
  const out = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) Object.assign(out, JSON.parse(raw));
  } catch (e) { /* private browsing / disabled storage: defaults are fine */ }
  if (!['low', 'medium', 'high'].includes(out.quality)) out.quality = 'medium';
  if (!['third', 'first'].includes(out.cameraMode)) out.cameraMode = 'third';
  return out;
}

export function saveSettings(settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}

export function hasSave() {
  try { return !!localStorage.getItem('the-last-seal.save.v1'); } catch (e) { return false; }
}
