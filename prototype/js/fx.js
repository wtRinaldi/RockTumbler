'use strict';
// =====================================================================
// FX: particles, banners, flashes, toasts. Honors reduced motion.
// =====================================================================
const Motion = { reduced: false };

const Particles = (() => {
  const cv = document.getElementById('fx'), ctx = cv.getContext('2d');
  let ps = [], running = false, dpr = 1;
  function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
  addEventListener('resize', resize); resize();
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const scaleCount = n => Math.round(Motion.reduced ? n * 0.3 : n);

  function burst(x, y, { count = 20, colors = ['#fff'], type = 'spark', speed = 4 } = {}) {
    for (let i = 0, n = scaleCount(count); i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.9);
      ps.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (type === 'dust' ? 1.5 : 0),
        life: 0, max: 40 + Math.random() * 45, size: type === 'spark' ? 2.5 + Math.random() * 4.5 : 1.5 + Math.random() * 3,
        color: pick(colors), type, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
        g: type === 'dust' ? 0.18 : 0.03, drag: 0.95,
      });
    }
    start();
  }
  function confetti(x, y, count = 150) {
    const colors = ['#ffbf3c', '#ff6b8b', '#7ee0a1', '#6fb7ff', '#c99bff', '#fff3c4'];
    for (let i = 0, n = scaleCount(count); i < n; i++) {
      ps.push({
        x: x + (Math.random() - 0.5) * 60, y, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 15 - 5,
        life: 0, max: 130 + Math.random() * 70, size: 4 + Math.random() * 5, color: pick(colors), type: 'confetti',
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, g: 0.22, drag: 0.985,
      });
    }
    start();
  }
  function drawStar(x, y, r, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath();
    for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.3 : r, a = (i * Math.PI) / 4; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function step() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ps = ps.filter(p => p.life < p.max);
    for (const p of ps) {
      p.life++; p.vx *= p.drag; p.vy *= p.drag; p.vy += p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      const t = 1 - p.life / p.max;
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = p.color;
      if (p.type === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        drawStar(p.x, p.y, p.size * (0.4 + 0.6 * t), p.rot);
        ctx.globalCompositeOperation = 'source-over';
      } else if (p.type === 'confetti') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.life * 0.2));
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (ps.length) requestAnimationFrame(step); else running = false;
  }
  function start() { if (!running) { running = true; requestAnimationFrame(step); } }
  return { burst, confetti };
})();

function restartClass(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function flash() { if (!Motion.reduced) restartClass(document.getElementById('flash'), 'go'); }
function shake() { if (!Motion.reduced) restartClass(document.getElementById('revealInner'), 'shake'); }
function banner(text, color, glow) {
  const b = document.getElementById('banner');
  b.textContent = text;
  b.style.color = color;
  b.style.textShadow = `0 0 30px ${glow}, 0 4px 0 #0008`;
  restartClass(b, 'go');
}
let toastTimer = 0;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}
function achievementToast(a) {
  const el = document.createElement('div');
  el.className = 'achv';
  el.innerHTML = `<span class="trophy">🏆</span><div><small>Achievement unlocked</small><b>${a.name}</b><span>${a.desc}</span></div>`;
  document.getElementById('achvStack').appendChild(el);
  Sound.achievement();
  setTimeout(() => el.classList.add('out'), 3800);
  setTimeout(() => el.remove(), 4300);
}
