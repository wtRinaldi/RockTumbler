'use strict';
// =====================================================================
// SOUND: all synthesized with the Web Audio API, no files.
// =====================================================================
const Sound = (() => {
  let ctx = null, master = null, noiseBuf = null, brownBuf = null;
  let muted = false, volume = 0.8, unlocked = false;
  let rumbleWanted = false, rumble = null;
  const BASE = 0.6;
  const level = () => (muted ? 0 : BASE * volume);

  function unlock() {
    if (!unlocked) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = level();
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = makeNoise(false);
      brownBuf = makeNoise(true);
      unlocked = true;
      if (rumbleWanted) startRumbleNodes();
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function makeNoise(brown) {
    const len = ctx.sampleRate * 2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  }

  function env(g, t, attack, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function tone(freq, { type = 'sine', when = 0, dur = 0.3, vol = 0.2, attack = 0.005, slideTo = null } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env(g, t, attack, vol, dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise({ when = 0, dur = 0.2, vol = 0.2, type = 'bandpass', freq = 1000, freqTo = null, Q = 1, attack = 0.005 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + when, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    f.type = type; f.Q.value = Q;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    env(g, t, attack, vol, dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * Math.max(0, 1.9 - dur)); src.stop(t + dur + 0.05);
  }

  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
  const api = {
    unlock,
    setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.05); },
    setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.05); },
    clink(p = 1) {
      const f = 1900 * p;
      tone(f, { dur: 0.35, vol: 0.12 });
      tone(f * 2.76, { dur: 0.18, vol: 0.05 });
      tone(f * 5.4, { dur: 0.08, vol: 0.03 });
      noise({ dur: 0.03, vol: 0.08, freq: 4000, Q: 2 });
    },
    clack() {
      noise({ dur: 0.04, vol: 0.04 + Math.random() * 0.05, freq: 1200 + Math.random() * 1500, Q: 3 });
      tone(280 + Math.random() * 300, { dur: 0.05, vol: 0.03, type: 'triangle' });
    },
    dig() {
      noise({ dur: 0.25, vol: 0.25, type: 'lowpass', freq: 900, freqTo: 250 });
      noise({ when: 0.12, dur: 0.18, vol: 0.18, type: 'lowpass', freq: 700, freqTo: 200 });
    },
    select() { tone(620, { dur: 0.06, vol: 0.05, type: 'triangle' }); },
    sparkle(n = 6, mult = 1, delay = 0) {
      for (let i = 0; i < n; i++) {
        const f = 1318 * mult * 2 ** (PENTA[i % PENTA.length] / 12);
        tone(f, { when: delay + i * 0.055, dur: 0.4, vol: 0.06 });
        tone(f * 2, { when: delay + i * 0.055, dur: 0.15, vol: 0.02, type: 'triangle' });
      }
    },
    whoosh() { noise({ dur: 0.7, vol: 0.18, freq: 300, freqTo: 3200, Q: 0.8, attack: 0.3 }); },
    pop() {
      tone(170, { slideTo: 55, dur: 0.2, vol: 0.35 });
      noise({ dur: 0.07, vol: 0.2, freq: 900, Q: 0.7 });
    },
    fanfare() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        tone(f, { type: 'triangle', when: i * 0.09, dur: 1.6, vol: 0.09, attack: 0.03 }));
      tone(130.8, { when: 0.05, dur: 1.8, vol: 0.18, attack: 0.02 });
      api.sparkle(13, 1, 0.35);
    },
    charge(ms) {
      const d = ms / 1000;
      noise({ dur: d, vol: 0.12, freq: 200, freqTo: 2600, Q: 2.5, attack: d * 0.92 });
      tone(110, { slideTo: 440, dur: d, vol: 0.05, type: 'triangle', attack: d * 0.92 });
    },
    crumble() {
      for (let i = 0; i < 7; i++) noise({ when: i * 0.045 + Math.random() * 0.03, dur: 0.09, vol: 0.16, type: 'lowpass', freq: 500 + Math.random() * 900 });
    },
    coin() {
      tone(1975, { dur: 0.08, vol: 0.09, type: 'triangle' });
      tone(2637, { when: 0.06, dur: 0.22, vol: 0.08, type: 'triangle' });
    },
    buy() {
      api.coin();
      [784, 988, 1175].forEach((f, i) => tone(f, { when: 0.08 + i * 0.07, dur: 0.25, vol: 0.08, type: 'triangle' }));
    },
    achievement() {
      [659.25, 830.6, 987.8, 1318.5].forEach((f, i) => tone(f, { when: i * 0.08, dur: 0.6, vol: 0.07, type: 'triangle' }));
    },
    ding() {
      tone(1318.5, { dur: 0.9, vol: 0.12 });
      tone(1760, { when: 0.16, dur: 1.1, vol: 0.1 });
    },
    flip() { noise({ dur: 0.18, vol: 0.08, freq: 1500, freqTo: 600, Q: 0.6 }); },
    startRumble() { rumbleWanted = true; if (unlocked && !rumble) startRumbleNodes(); },
    stopRumble() {
      rumbleWanted = false;
      if (!rumble) return;
      const r = rumble; rumble = null;
      r.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      clearInterval(r.timer);
      setTimeout(() => { r.src.stop(); r.lfo.stop(); }, 700);
    },
  };

  function startRumbleNodes() {
    const src = ctx.createBufferSource(); src.buffer = brownBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
    const gain = ctx.createGain(); gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.3, ctx.currentTime, 0.3);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 2.6;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.12;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(f).connect(gain).connect(master);
    src.start(); lfo.start();
    const timer = setInterval(() => { if (Math.random() < 0.55) api.clack(); }, 240);
    rumble = { src, gain, lfo, timer };
  }
  return api;
})();
