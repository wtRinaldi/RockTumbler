'use strict';
// =====================================================================
// MAIN: frame loop + boot.
// =====================================================================
function tick() {
  const now = Date.now();
  let anyRunning = false, newlyDone = 0;
  for (const t of state.tumblers) {
    if (t.status !== 'running') continue;
    if (!tumblerDone(t, now)) anyRunning = true;
    else if (!ui.doneFor.has(t.startedAt)) { ui.doneFor.add(t.startedAt); newlyDone++; }
  }
  if (newlyDone) { Sound.ding(); toast(newlyDone > 1 ? 'Tumblers are done!' : 'A tumbler is done!'); renderTumblers(); }
  updateTumblerProgress(now);

  const wantRumble = anyRunning && !document.hidden;
  if (wantRumble !== ui.rumbling) { ui.rumbling = wantRumble; wantRumble ? Sound.startRumble() : Sound.stopRumble(); }

  if (ui.digging) {
    const fill = $('#digBtn .fill');
    if (fill) fill.style.width = Math.min(100, ((performance.now() - ui.digStart) / (CONFIG.digSeconds * 1000)) * 100) + '%';
  }
  if (!ui.coinsHeld && ui.displayCoins !== state.coins) {
    const diff = state.coins - ui.displayCoins;
    ui.displayCoins = Math.abs(diff) < 1 ? state.coins : ui.displayCoins + diff * 0.15;
    $('#coinVal').textContent = Math.round(ui.displayCoins);
  }
  requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && ui.rumbling) { ui.rumbling = false; Sound.stopRumble(); } });

function boot() {
  if (new URLSearchParams(location.search).has('fast')) { CONFIG.devFast = true; CONFIG.digSeconds = 0.15; }
  $('#logo').innerHTML = itemSVG({ itemId: 'amethyst', finish: 'polished', seed: 7 }) + '<span>Rock Tumbler</span><small>prototype</small>';
  $('#coinVal').textContent = state.coins;
  Sound.setMuted(state.settings.muted);
  Sound.setVolume(state.settings.volume);
  applyMotion();
  syncTumblers(state);
  refillRequests(state);
  checkUnlocks(state);
  if (!state.reveal) announceAchievements(checkAchievements(state), true); // older saves: award quietly
  Store.save(state);

  // Offline progress: results were rolled at start, so elapsed time simply means "done".
  const now = Date.now();
  const finished = state.tumblers.filter(t => tumblerDone(t, now));
  finished.forEach(t => ui.doneFor.add(t.startedAt));
  if (finished.length) setTimeout(() => toast(`While you were away, ${finished.length > 1 ? `${finished.length} tumblers` : 'your tumbler'} finished!`), 500);

  render();
  if (state.reveal) showReveal();
  requestAnimationFrame(tick);
}
boot();
