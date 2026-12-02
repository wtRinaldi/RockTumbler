'use strict';
// =====================================================================
// ART: procedural SVG rocks, finds and machines. Deterministic per seed.
// =====================================================================
let svgUid = 0;
const nid = () => 'a' + (++svgUid);
const f1 = n => Math.round(n * 10) / 10;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbToHex([r, g, b]) { return '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }
function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(A.map((v, i) => lerp(v, B[i], t))); }
const lighten = (c, t) => mix(c, '#ffffff', t);
const darken = (c, t) => mix(c, '#000000', t);

function blobRadii(rng, n, irr) { return Array.from({ length: n }, () => 1 - irr / 2 + rng() * irr); }
function blobPts(radii, cx, cy, rx, ry, scale = 1, rot = 0) {
  const n = radii.length;
  return radii.map((r, i) => {
    const a = rot + (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx * r * scale, cy + Math.sin(a) * ry * r * scale];
  });
}
function smoothPath(pts) {
  const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]);
  let d = `M${f1(m0[0])} ${f1(m0[1])}`;
  for (let i = 0; i < n; i++) {
    const p = pts[i], m = mid(p, pts[(i + 1) % n]);
    d += `Q${f1(p[0])} ${f1(p[1])} ${f1(m[0])} ${f1(m[1])}`;
  }
  return d + 'Z';
}
const polyPts = pts => pts.map(p => `${f1(p[0])},${f1(p[1])}`).join(' ');
function starPath(x, y, r) {
  let d = '';
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * 0.22 : r, a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    d += (i ? 'L' : 'M') + f1(x + Math.cos(a) * rr) + ' ' + f1(y + Math.sin(a) * rr);
  }
  return d + 'Z';
}
function radial(id, c0, c1, cx = '38%', cy = '32%') {
  return `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="78%"><stop offset="0" stop-color="${lighten(c0, 0.25)}"/><stop offset=".55" stop-color="${c0}"/><stop offset="1" stop-color="${c1}"/></radialGradient>`;
}
function speckles(rng, n, colA, colB, box = [18, 28, 64, 54]) {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<circle cx="${f1(box[0] + rng() * box[2])}" cy="${f1(box[1] + rng() * box[3])}" r="${f1(0.6 + rng() * 1.8)}" fill="${rng() < 0.5 ? colA : colB}" opacity=".55"/>`;
  }
  return s;
}
function softHighlight(hid, x, y, rx, ry, op) {
  return `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#${hid})" opacity="${op}" transform="rotate(-28 ${x} ${y})"/>` +
    `<circle cx="${x + 9}" cy="${y + 8}" r="1.8" fill="#fff" opacity="${f1(op * 0.8)}"/>`;
}

/** A dull, un-tumbled rock. */
function rockSVG(seed, tints = SOURCES.backyard.rockTints) {
  const rng = mulberry32(seed), id = nid();
  const base = tints[Math.floor(rng() * tints.length)];
  const d = smoothPath(blobPts(blobRadii(rng, 9, 0.3), 50, 55, 37, 29, 1, rng() * 6));
  return `<svg viewBox="0 0 100 100"><defs>${radial(id, base, darken(base, 0.5))}<clipPath id="${id}c"><path d="${d}"/></clipPath></defs>
    <ellipse cx="50" cy="86" rx="30" ry="5" fill="#000" opacity=".28"/>
    <path d="${d}" fill="url(#${id})"/>
    <g clip-path="url(#${id}c)">${speckles(rng, 14, darken(base, 0.35), lighten(base, 0.25))}</g>
    <ellipse cx="38" cy="40" rx="9" ry="5" fill="#fff" opacity=".08" transform="rotate(-25 38 40)"/></svg>`;
}

function cubeFaces(cx, cy, s, top, left, right, edge) {
  const k = s * 0.87;
  return `<polygon points="${polyPts([[cx, cy - s], [cx + k, cy - s / 2], [cx, cy], [cx - k, cy - s / 2]])}" fill="${top}" stroke="${edge}" stroke-width=".6"/>
    <polygon points="${polyPts([[cx - k, cy - s / 2], [cx, cy], [cx, cy + s], [cx - k, cy + s / 2]])}" fill="${left}" stroke="${edge}" stroke-width=".6"/>
    <polygon points="${polyPts([[cx, cy], [cx + k, cy - s / 2], [cx + k, cy + s / 2], [cx, cy + s]])}" fill="${right}" stroke="${edge}" stroke-width=".6"/>`;
}

/** A tumbled result: {itemId, finish, shiny, cracked, seed}. */
function itemSVG(res) {
  const it = ITEMS[res.itemId];
  const rng = mulberry32((res.seed ^ hashStr(it.id)) >>> 0);
  const id = nid(), hid = id + 'h';
  const [c0, c1] = it.colors;
  const shine = res.cracked ? 0.15 : { rough: 0.25, smooth: 0.5, polished: 0.8, mirror: 1 }[res.finish];
  const rough = res.finish === 'rough' || res.cracked;
  let defs = `<radialGradient id="${hid}"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
  let body = '';

  switch (it.shape) {
    case 'pebble': {
      const d = it.round
        ? smoothPath(blobPts(blobRadii(rng, 8, 0.05), 50, 55, 31, 28, 1, rng() * 6))
        : smoothPath(blobPts(blobRadii(rng, 8, 0.16), 50, 55, 35, 28, 1, rng() * 6));
      defs += radial(id, c0, c1) + `<clipPath id="${id}c"><path d="${d}"/></clipPath>`;
      body += `<path d="${d}" fill="url(#${id})"/>`;
      let inner = '';
      if (it.bands) {
        for (let k = 0; k < 6; k++) {
          const y = 28 + k * 10 + rng() * 4, w = 2 + rng() * 4;
          inner += `<path d="M5 ${f1(y)} Q30 ${f1(y - 7 + rng() * 14)} 50 ${f1(y)} T95 ${f1(y)}" stroke="${k % 2 ? lighten(c0, 0.35) : darken(c1, 0.15)}" stroke-width="${f1(w)}" fill="none" opacity=".55"/>`;
        }
        inner += `<rect x="0" y="42" width="100" height="9" fill="#fff" opacity="${f1(0.12 + shine * 0.15)}" transform="rotate(-12 50 50)"/>`;
      }
      if (rough) inner += speckles(rng, 18, darken(c1, 0.2), lighten(c0, 0.3));
      body += `<g clip-path="url(#${id}c)">${inner}</g>` + softHighlight(hid, 38, 42, 13, 7, shine);
      break;
    }
    case 'gem': {
      const n = 10, cx = 50, cy = 54, rx = it.round ? 33 : 38, ry = it.round ? 31 : 28;
      const outer = [], inner = [];
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
        outer.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
        inner.push([cx + Math.cos(a) * rx * 0.52, cy - 3 + Math.sin(a) * ry * 0.52]);
      }
      defs += `<linearGradient id="${id}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lighten(c0, 0.4)}"/><stop offset="1" stop-color="${c0}"/></linearGradient>`;
      defs += `<clipPath id="${id}c"><polygon points="${polyPts(outer)}"/></clipPath>`;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, am = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2;
        const l = Math.cos(am) * -0.6 + Math.sin(am) * -0.8 + (i % 2 ? 0.12 : -0.05);
        const fill = l > 0 ? lighten(c0, l * 0.4) : mix(c0, c1, Math.min(1, -l * 0.9));
        body += `<polygon points="${polyPts([outer[i], outer[j], inner[j], inner[i]])}" fill="${fill}" stroke="${lighten(c0, 0.5)}" stroke-opacity=".3" stroke-width=".6"/>`;
      }
      body += `<polygon points="${polyPts(inner)}" fill="url(#${id}t)" stroke="${lighten(c0, 0.6)}" stroke-opacity=".4" stroke-width=".6"/>`;
      let extra = '';
      if (it.opal || it.fire) {
        const count = it.opal ? 22 : 9;
        for (let k = 0; k < count; k++) {
          extra += `<circle cx="${f1(18 + rng() * 64)}" cy="${f1(28 + rng() * 52)}" r="${f1(it.opal ? 1.2 + rng() * 2.6 : 0.8 + rng() * 1.4)}" fill="hsl(${Math.floor(rng() * 360)} 95% 65%)" opacity="${it.opal ? 0.6 : 0.75}"/>`;
        }
      }
      if (rough) extra += `<rect width="100" height="100" fill="#fff" opacity=".14"/>` + speckles(rng, 16, '#ffffff', darken(c1, 0.2));
      body += `<g clip-path="url(#${id}c)">${extra}</g>`;
      if (it.star) {
        let rays = '';
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI + 0.3;
          rays += `<line x1="${f1(cx - Math.cos(a) * 24)}" y1="${f1(cy - 3 - Math.sin(a) * 22)}" x2="${f1(cx + Math.cos(a) * 24)}" y2="${f1(cy - 3 + Math.sin(a) * 22)}"/>`;
        }
        body += `<g stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity="${f1(0.35 + shine * 0.45)}">${rays}</g><circle cx="${cx}" cy="${cy - 3}" r="6" fill="url(#${hid})" opacity=".9"/>`;
      }
      body += softHighlight(hid, 40, 42, 10, 5, shine);
      break;
    }
    case 'crystal': {
      const pts = [
        { x: 27, y: 78, w: 9, h: 22, a: -40 }, { x: 73, y: 78, w: 9, h: 24, a: 38 },
        { x: 36, y: 74, w: 13, h: 38, a: -20 }, { x: 64, y: 74, w: 13, h: 40, a: 20 },
        { x: 50, y: 72, w: 16, h: 52, a: 0 },
      ];
      for (const p of pts) {
        const h = p.h * (0.88 + rng() * 0.2), w = p.w, a = p.a + (rng() - 0.5) * 10;
        body += `<g transform="translate(${p.x} ${p.y}) rotate(${f1(a)})">
          <polygon points="${-w / 2},0 ${-w / 2},${f1(-h * 0.72)} 0,${f1(-h)} 0,0" fill="${mix(c0, c1, 0.45)}"/>
          <polygon points="0,0 0,${f1(-h)} ${w / 2},${f1(-h * 0.72)} ${w / 2},0" fill="${lighten(c0, 0.12)}"/>
          <polyline points="${-w / 2},${f1(-h * 0.72)} 0,${f1(-h * 0.6)} ${w / 2},${f1(-h * 0.72)}" stroke="${lighten(c0, 0.5)}" stroke-width=".7" fill="none" opacity=".6"/>
          <line x1="${f1(w * 0.18)}" y1="${f1(-h * 0.92)}" x2="${f1(w * 0.18)}" y2="${f1(-h * 0.25)}" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity="${f1(shine * 0.75)}"/>
          ${rough ? `<rect x="${-w / 2}" y="${f1(-h)}" width="${w}" height="${f1(h)}" fill="#fff" opacity=".12"/>` : ''}
        </g>`;
      }
      const d = smoothPath(blobPts(blobRadii(rng, 8, 0.25), 50, 76, 35, 12, 1, rng()));
      defs += radial(id, '#7a7067', '#3e3832');
      body += `<path d="${d}" fill="url(#${id})"/>`;
      break;
    }
    case 'cube': {
      const edge = darken(c1, 0.3);
      const top = lighten(c0, 0.28), left = c0, right = mix(c0, c1, 0.65);
      body += cubeFaces(66, 40, 13, lighten(top, 0.05), mix(left, c1, 0.2), darken(right, 0.1), edge);
      body += cubeFaces(46, 52, 23, top, left, right, edge);
      // striations on the left face, parallel to its top edge
      for (const t of [0.25, 0.5, 0.75]) {
        body += `<line x1="${f1(46 - 20)}" y1="${f1(52 - 11.5 + 23 * t)}" x2="46" y2="${f1(52 + 23 * t)}" stroke="${darken(c0, 0.25)}" stroke-width=".7" opacity=".45"/>`;
      }
      if (rough) body += `<g opacity=".6">${speckles(rng, 14, darken(c1, 0.3), lighten(c0, 0.4), [26, 30, 48, 46])}</g>`;
      body += `<line x1="36" y1="35" x2="50" y2="30" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="${f1(shine * 0.8)}"/>`;
      break;
    }
    case 'spiral': {
      const d = smoothPath(blobPts(blobRadii(rng, 9, 0.08), 50, 54, 35, 32, 1, rng()));
      defs += radial(id, c0, c1) + `<clipPath id="${id}c"><path d="${d}"/></clipPath>`;
      const cx = 52, cy = 55, A = 1.9, B = 0.17, tMax = 16.4;
      const sp = t => [cx + Math.cos(t) * A * Math.exp(B * t), cy + Math.sin(t) * A * Math.exp(B * t)];
      let spiral = '';
      for (let t = 0; t <= tMax; t += 0.15) { const p = sp(t); spiral += (t ? 'L' : 'M') + f1(p[0]) + ' ' + f1(p[1]); }
      let ribs = '';
      for (let t = Math.PI * 2; t <= tMax; t += 0.32) {
        const p = sp(t), q = sp(t - Math.PI * 2);
        ribs += `M${f1(p[0])} ${f1(p[1])}L${f1(q[0])} ${f1(q[1])}`;
      }
      body += `<path d="${d}" fill="url(#${id})"/><g clip-path="url(#${id}c)" transform="rotate(${Math.floor(rng() * 360)} ${cx} ${cy})">
        <path d="${ribs}" stroke="${darken(c1, 0.1)}" stroke-width="1" opacity=".45"/>
        <path d="${spiral}" stroke="${darken(c1, 0.35)}" stroke-width="2" fill="none"/>
        ${rough ? speckles(rng, 16, darken(c1, 0.3), lighten(c0, 0.3)) : ''}</g>` + softHighlight(hid, 38, 40, 12, 7, shine);
      break;
    }
    case 'trilobite': {
      const slab = smoothPath(blobPts(blobRadii(rng, 9, 0.14), 50, 55, 40, 33, 1, rng()));
      defs += radial(id, '#a69a8b', '#5e564d') + radial(id + 'b', c0, c1, '40%', '25%');
      body += `<path d="${slab}" fill="url(#${id})"/>`;
      let segs = '';
      for (let y = 46; y <= 70; y += 4.2) {
        const hw = 17 * Math.sqrt(Math.max(0, 1 - ((y - 53) / 26) ** 2));
        segs += `M${f1(50 - hw)} ${f1(y)}Q50 ${f1(y + 2.6)} ${f1(50 + hw)} ${f1(y)}`;
      }
      body += `<g transform="rotate(${f1((rng() - 0.5) * 30)} 50 54)">
        <ellipse cx="50" cy="53" rx="17" ry="26" fill="url(#${id}b)"/>
        <g stroke="${darken(c1, 0.35)}" stroke-width="1.1" fill="none" opacity=".75">
          <path d="M33.5 41Q50 47 66.5 41"/><path d="${segs}"/>
          <path d="M44 40Q42.5 56 45 76"/><path d="M56 40Q57.5 56 55 76"/>
        </g>
        <ellipse cx="41" cy="35" rx="3" ry="2" fill="${darken(c1, 0.3)}"/><ellipse cx="59" cy="35" rx="3" ry="2" fill="${darken(c1, 0.3)}"/>
      </g>` + softHighlight(hid, 40, 38, 12, 6, shine * 0.8);
      break;
    }
    case 'fern': {
      const slab = smoothPath(blobPts(blobRadii(rng, 9, 0.14), 50, 55, 40, 32, 1, rng()));
      defs += radial(id, c0, darken(c0, 0.45));
      body += `<path d="${slab}" fill="url(#${id})"/>`;
      // quadratic stem P0 → P2 with control P1; leaflets along the normal
      const P0 = [30, 80], P1 = [44, 50], P2 = [70, 28];
      const at = t => [0, 1].map(k => (1 - t) ** 2 * P0[k] + 2 * (1 - t) * t * P1[k] + t * t * P2[k]);
      const tan = t => [0, 1].map(k => 2 * (1 - t) * (P1[k] - P0[k]) + 2 * t * (P2[k] - P1[k]));
      let leaves = '';
      for (let t = 0.08; t < 0.97; t += 0.065) {
        const p = at(t), d0 = tan(t), len = Math.hypot(d0[0], d0[1]);
        const T = [d0[0] / len, d0[1] / len], N = [-T[1], T[0]];
        const L = (1 - t) * 12 + 3;
        for (const sgn of [1, -1]) {
          const ex = p[0] + N[0] * L * sgn + T[0] * L * 0.45, ey = p[1] + N[1] * L * sgn + T[1] * L * 0.45;
          leaves += `M${f1(p[0])} ${f1(p[1])}Q${f1(p[0] + N[0] * L * 0.6 * sgn)} ${f1(p[1] + N[1] * L * 0.6 * sgn)} ${f1(ex)} ${f1(ey)}`;
        }
      }
      body += `<g stroke="${darken(c1, 0.1)}" fill="none" stroke-linecap="round" opacity=".85">
        <path d="M${P0.join(' ')}Q${P1.join(' ')} ${P2.join(' ')}" stroke-width="2"/><path d="${leaves}" stroke-width="1.6"/></g>`;
      if (rough) body += `<g opacity=".6">${speckles(rng, 14, darken(c0, 0.4), lighten(c0, 0.3))}</g>`;
      body += softHighlight(hid, 36, 40, 13, 7, shine * 0.8);
      break;
    }
    case 'tooth': {
      defs += `<linearGradient id="${id}" x1="0" y1="0" x2=".2" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset=".28" stop-color="${mix(c1, c0, 0.5)}"/><stop offset=".38" stop-color="${c0}"/><stop offset="1" stop-color="${lighten(c0, 0.15)}"/></linearGradient>`;
      let serr = '';
      for (let k = 0; k < 9; k++) {
        const t = k / 9, x = lerp(70, 44, t) + Math.sin(t * 3) * 4, y = lerp(34, 86, t);
        serr += `<circle cx="${f1(x)}" cy="${f1(y)}" r="1" fill="${darken(c0, 0.25)}"/>`;
      }
      body += `<g transform="rotate(${f1(-18 + (rng() - 0.5) * 12)} 50 55)">
        <path d="M30 26C40 19 62 19 72 27C70 46 62 70 43 91C45 70 38 46 30 26Z" fill="url(#${id})"/>
        ${serr}
        <path d="M38 36C44 52 46 68 44 82" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="${f1(shine * 0.7)}"/>
        ${rough ? `<g opacity=".7">${speckles(rng, 12, darken(c0, 0.3), darken(c1, 0.1), [34, 30, 30, 50])}</g>` : ''}
      </g>`;
      break;
    }
    case 'geode': {
      const radii = blobRadii(rng, 10, 0.14), rot = rng();
      const outer = smoothPath(blobPts(radii, 50, 54, 37, 32, 1, rot));
      const band = smoothPath(blobPts(radii, 50, 54, 37, 32, 0.8, rot));
      const cav = blobPts(radii, 50, 54, 37, 32, 0.64, rot);
      defs += radial(id, c0, darken(c0, 0.5)) + radial(id + 'g', darken(c1, 0.25), darken(c1, 0.75), '50%', '50%');
      body += `<path d="${outer}" fill="url(#${id})"/>${rough ? `<g opacity=".8">${speckles(rng, 10, darken(c0, 0.4), lighten(c0, 0.2))}</g>` : ''}
        <path d="${band}" fill="#efe8dd"/><path d="${smoothPath(blobPts(radii, 50, 54, 37, 32, 0.72, rot))}" fill="${lighten(c1, 0.55)}"/>
        <path d="${smoothPath(cav)}" fill="url(#${id}g)"/>`;
      const m = cav.length * 2;
      for (let k = 0; k < m; k++) {
        const a = (k / m) * Math.PI * 2 + rot;
        const ri = radii[Math.floor(k / 2)] * 0.64;
        const bx = 50 + Math.cos(a) * 37 * ri, by = 54 + Math.sin(a) * 32 * ri;
        const tip = 0.45 + rng() * 0.25;
        const tx = lerp(bx, 50, tip), ty = lerp(by, 54, tip);
        const px = -Math.sin(a) * 3.2, py = Math.cos(a) * 3.2;
        const col = [lighten(c1, 0.1), c1, lighten(c1, 0.45)][k % 3];
        body += `<polygon points="${f1(bx + px)},${f1(by + py)} ${f1(tx)},${f1(ty)} ${f1(bx - px)},${f1(by - py)}" fill="${col}" opacity=".92"/>`;
      }
      body += `<circle cx="50" cy="54" r="12" fill="url(#${hid})" opacity="${f1(0.15 + shine * 0.35)}"/>`;
      break;
    }
    case 'shard':
    default: {
      const d = smoothPath(blobPts(blobRadii(rng, 8, 0.25), 48, 56, 30, 24, 1, rng() * 6));
      defs += radial(id, c0, c1);
      body += `<path d="${d}" fill="url(#${id})"/>
        <g stroke="${darken(c1, 0.5)}" stroke-width="1.6" fill="none" stroke-linejoin="round">
          <path d="M30 44L42 52L38 62L50 70L48 80"/><path d="M42 52L58 46L66 36"/><path d="M50 70L64 64"/>
        </g>
        <polygon points="76,70 84,66 86,76 79,79" fill="${c0}"/><polygon points="18,74 25,70 26,79" fill="${darken(c0, 0.15)}"/>`;
    }
  }

  const glint = res.finish === 'mirror' && !res.cracked ? `<path class="glint" d="${starPath(68, 36, 9)}" fill="#fff"/>` : '';
  const shinyStars = res.shiny ? `<path class="glint" style="animation-delay:.8s" d="${starPath(28, 70, 6)}" fill="#fff"/><path class="glint" style="animation-delay:1.5s" d="${starPath(74, 62, 5)}" fill="#fff"/>` : '';
  return `<svg viewBox="0 0 100 100"><defs>${defs}</defs><ellipse cx="50" cy="88" rx="30" ry="5" fill="#000" opacity=".3"/>${body}${glint}${shinyStars}</svg>`;
}

/** Tumbler machine, barrel seen end-on rolling on two rollers. */
function machineSVG(i) {
  const hex = (r, cx = 120, cy = 96) => polyPts(Array.from({ length: 6 }, (_, k) => {
    const a = (k / 6) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  }));
  let bolts = '';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    bolts += `<circle cx="${f1(120 + Math.cos(a) * 40)}" cy="${f1(96 + Math.sin(a) * 40)}" r="3" fill="#c9c2b8" stroke="#6b645c"/>`;
  }
  const roller = x => `<g class="roller"><circle cx="${x}" cy="160" r="11" fill="#9a9187" stroke="#5a534c" stroke-width="2"/>
    <path d="M${x - 9} 160H${x + 9}M${x} 151V169" stroke="#5a534c" stroke-width="2"/></g>`;
  const barrelHue = ['#b34a3c', '#3c7bb3', '#3ca36b'][i % 3], lidHue = ['#e2654f', '#5b9fe0', '#5cc98c'][i % 3];
  return `<svg class="machine" viewBox="0 0 240 200">
    <defs>
      <linearGradient id="mBase${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e5a49"/><stop offset="1" stop-color="#3e3128"/></linearGradient>
      <radialGradient id="mBarrel${i}" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="${barrelHue}"/><stop offset="1" stop-color="${darken(barrelHue, 0.55)}"/></radialGradient>
      <radialGradient id="mLid${i}" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="${lidHue}"/><stop offset="1" stop-color="${darken(lidHue, 0.45)}"/></radialGradient>
    </defs>
    <ellipse cx="120" cy="190" rx="105" ry="7" fill="#000" opacity=".35"/>
    <rect x="18" y="152" width="204" height="34" rx="9" fill="url(#mBase${i})" stroke="#2a201a" stroke-width="2"/>
    <rect x="26" y="160" width="40" height="18" rx="4" fill="#2a201a"/>
    <circle class="led" cx="36" cy="169" r="4"/>
    <text x="58" y="173" font-size="9" font-weight="900" fill="#a08b78" font-family="inherit">ON</text>
    <rect x="172" y="161" width="42" height="16" rx="3" fill="#2a201a"/>
    <text x="193" y="172.5" text-anchor="middle" font-size="7.5" font-weight="900" fill="#d7b46a" font-family="inherit" letter-spacing=".5">ROCK·ON</text>
    ${roller(90)}${roller(150)}
    <g class="barrel-wrap"><g class="barrel">
      <polygon points="${hex(58)}" fill="url(#mBarrel${i})" stroke="${darken(barrelHue, 0.7)}" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="${hex(48)}" fill="url(#mLid${i})" stroke="${darken(barrelHue, 0.4)}" stroke-width="2"/>
      ${bolts}
      <circle cx="120" cy="96" r="15" fill="#2d2420" stroke="#6b645c" stroke-width="2"/>
      <path d="M108 96H132" stroke="#c9c2b8" stroke-width="4" stroke-linecap="round"/>
      <path d="M80 70L92 76" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".25"/>
    </g></g>
  </svg>`;
}
