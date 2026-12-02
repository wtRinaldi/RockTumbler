'use strict';
// =====================================================================
// PLATFORM: the only place that touches storage / Steam.
// When packaging with Electron or Tauri + steamworks.js, swap these internals
// (e.g. write the save to disk / Steam Cloud, call steamworks achievements).
// =====================================================================

const Store = {
  load() {
    try {
      const raw = localStorage.getItem(CONFIG.saveKey);
      return raw ? migrateSave(JSON.parse(raw)) : null;
    } catch (e) { console.warn('Save load failed', e); return null; }
  },
  save(state) {
    try { localStorage.setItem(CONFIG.saveKey, JSON.stringify(state)); } catch (e) { console.warn('Save failed', e); }
  },
  clear() { localStorage.removeItem(CONFIG.saveKey); },
};

const Platform = {
  unlockAchievement(id) {
    // Later: steamworks client.achievement.activate(id)
    console.info('[achievement]', id);
  },
};
