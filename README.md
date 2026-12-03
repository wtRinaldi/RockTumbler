# RockTumbler

A small, cozy idle/collection game: dig up dull rocks, tumble them, and reveal what comes out:
plain pebbles, polished gems, fossils, or very rare finds.

## Play the prototype

**Play online:** https://wtrinaldi.github.io/RockTumbler/
(fast test mode: https://wtrinaldi.github.io/RockTumbler/?fast)

To run locally, no build step is needed. Open `prototype/rock-tumbler.html` in a browser (double-click it).

- Add `?fast` to the URL for 2-second tumbles while testing.
- Progress saves to `localStorage` in that browser; "Reset save" is under ⚙ Settings.

## Layout

```
prototype/
  rock-tumbler.html   page shell
  css/style.css
  js/data.js          all balance numbers: items, drop odds, upgrades, sets, achievements
  js/logic.js         pure game rules (no DOM)
  js/platform.js      save storage + achievement hook (Steam goes here later)
  js/sound.js         Web Audio synthesized sound effects
  js/art.js           procedural SVG rocks, gems and machines
  js/fx.js            particles, banners, toasts
  js/ui.js            rendering and input
  js/main.js          frame loop + boot
```

## Roadmap

- Move to Vite + TypeScript
- Package for Steam (Electron or Tauri + steamworks.js)
