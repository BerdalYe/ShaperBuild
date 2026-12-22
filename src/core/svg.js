// Read an SVG drawing into sketch curves (in millimetres, y up): paths,
// rectangles, circles, ellipses, lines, polylines and polygons, with their
// transforms. Straight parts become lines, round parts circles, arcs and
// ellipses, and other curves splines through points on the curve, so
// silhouettes (trees, deer, snowflakes, logos) come in ready to extrude.
import { affineEntity, TAU } from './geom2d.js';

const UNITS = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 };
const SKIP = new Set(['defs', 'clipPath', 'mask', 'symbol', 'style', 'script', 'title', 'desc', 'metadata', 'pattern', 'marker', 'linearGradient', 'radialGradient', 'filter', 'text']);

// ---- affine transforms: [a, b, c, d, e, f] maps (x, y) to (ax + cy + e, bx + dy + f)

const IDENT = [1, 0, 0, 1, 0, 0];
const mult = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const apply = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];

function parseTransform(text) {
  let m = IDENT;
  if (!text) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let t;
  while ((t = re.exec(text))) {
    const v = numbers(t[2]);
    let n = IDENT;
    const rad = ((v[0] || 0) * Math.PI) / 180;
    switch (t[1]) {
      case 'matrix':
        if (v.length >= 6) n = v.slice(0, 6);
        break;
      case 'translate':
        n = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
        break;
      case 'scale':
        n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
        break;
      case 'rotate': {
        const [c, s] = [Math.cos(rad), Math.sin(rad)];
        n = [c, s, -s, c, 0, 0];
        if (v.length >= 3) n = mult(mult([1, 0, 0, 1, v[1], v[2]], n), [1, 0, 0, 1, -v[1], -v[2]]);
        break;
      }
      case 'skewX':
        n = [1, 0, Math.tan(rad), 1, 0, 0];
        break;
      case 'skewY':
        n = [1, Math.tan(rad), 0, 1, 0, 0];
        break;
    }
    m = mult(m, n);
  }
  return m;
}

function numbers(text) {
  return (String(text || '').match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number);
}

function attrs(text) {
  const out = {};
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(text))) out[m[1]] = m[2] ?? m[3];
  // Inline style wins over attributes for the few we read.
  for (const part of (out.style || '').split(';')) {
    const [k, v] = part.split(':').map((s) => s && s.trim());
    if (k && v) out[k] = v;
  }
  return out;
}

const length = (v, size = 0) => {
  const m = String(v ?? '').match(/^\s*([-+]?[\d.eE+-]+)\s*(%|[a-z]*)\s*$/);
  if (!m) return null;
  return m[2] === '%' ? (Number(m[1]) / 100) * size : Number(m[1]);
};

// ---- path data → subpaths of segments: { type: 'line', a, b },
// { type: 'cubic', a, c1, c2, b } or { type: 'arc', a, b, c, r, large, ccw }
// (c: its middle; ccw: the angle grows from a to b)

function pathSegments(d) {
  const tokens = String(d || '').match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  const subs = [];
  let segs = null;
  let i = 0;
  let cmd = '';
  let cur = [0, 0];
  let start = [0, 0];
  let lastC2 = null;
  let lastQ = null;
  const num = () => Number(tokens[i++]);
  const flag = () => {
    // Arc flags may be written together ("0 01" or "11").
    const tk = tokens[i];
    if (tk.length > 1 && /^[01]/.test(tk)) {
      tokens[i] = tk.slice(1);
      return Number(tk[0]);
    }
    i++;
    return Number(tk);
  };
  const begin = (p) => {
    segs = [];
    subs.push({ segs, closed: false });
    cur = p;
    start = p;
  };
  const line = (b) => {
    if (!segs) begin(cur);
    segs.push({ type: 'line', a: cur, b });
    cur = b;
  };
  const cubic = (c1, c2, b) => {
    if (!segs) begin(cur);
    segs.push({ type: 'cubic', a: cur, c1, c2, b });
    cur = b;
    lastC2 = c2;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) {
      i++;
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const at = (x, y) => (rel ? [cur[0] + x, cur[1] + y] : [x, y]);
    const C = cmd.toUpperCase();
    const prevC2 = lastC2;
    const prevQ = lastQ;
    lastC2 = null;
    lastQ = null;
    if (C === 'Z') {
      if (segs) {
        if (Math.hypot(cur[0] - start[0], cur[1] - start[1]) > 1e-9) line(start);
        subs[subs.length - 1].closed = true;
      }
      segs = null;
      cur = start;
      continue;
    }
    if (i >= tokens.length || /[a-zA-Z]/.test(tokens[i])) continue;
    switch (C) {
      case 'M': {
        begin(at(num(), num()));
        cmd = rel ? 'l' : 'L'; // more pairs are lines
        break;
      }
      case 'L':
        line(at(num(), num()));
        break;
      case 'H': {
        const x = num();
        line([rel ? cur[0] + x : x, cur[1]]);
        break;
      }
      case 'V': {
        const y = num();
        line([cur[0], rel ? cur[1] + y : y]);
        break;
      }
      case 'C': {
        const c1 = at(num(), num());
        const c2 = at(num(), num());
        cubic(c1, c2, at(num(), num()));
        break;
      }
      case 'S': {
        const c1 = prevC2 ? [2 * cur[0] - prevC2[0], 2 * cur[1] - prevC2[1]] : cur;
        const c2 = at(num(), num());
        cubic(c1, c2, at(num(), num()));
        break;
      }
      case 'Q':
      case 'T': {
        const q = C === 'Q' ? at(num(), num()) : prevQ ? [2 * cur[0] - prevQ[0], 2 * cur[1] - prevQ[1]] : cur;
        const b = at(num(), num());
        const a = cur;
        cubic([a[0] + (2 / 3) * (q[0] - a[0]), a[1] + (2 / 3) * (q[1] - a[1])], [b[0] + (2 / 3) * (q[0] - b[0]), b[1] + (2 / 3) * (q[1] - b[1])], b);
        lastQ = q;
        break;
      }
      case 'A': {
        const rx = num();
        const ry = num();
        const rot = num();
        const large = flag();
        const sweep = flag();
        const b = at(num(), num());
        const chord = Math.hypot(b[0] - cur[0], b[1] - cur[1]);
        if (Math.abs(rx) > 1e-12 && Math.abs(Math.abs(rx) - Math.abs(ry)) < 1e-9 * Math.abs(rx) && chord > 1e-12) {
          if (!segs) begin(cur);
          const r = Math.max(Math.abs(rx), chord / 2);
          const h = Math.sqrt(Math.max(0, r * r - (chord / 2) ** 2)) * (!!sweep === !!large ? -1 : 1);
          const c = [(cur[0] + b[0]) / 2 - ((b[1] - cur[1]) / chord) * h, (cur[1] + b[1]) / 2 + ((b[0] - cur[0]) / chord) * h];
          segs.push({ type: 'arc', a: cur, b, c, r, large: !!large, ccw: !!sweep });
          cur = b;
          break;
        }
        for (const s of arcToCubics(cur, b, rx, ry, rot, large, sweep)) cubic(s[0], s[1], s[2]);
        if (!segs || !segs.length || Math.hypot(cur[0] - b[0], cur[1] - b[1]) > 1e-9) line(b);
        break;
      }
      default:
        i++;
    }
  }
  return subs.filter((s) => s.segs.length);
}

// An SVG arc as cubic Bézier pieces: [[c1, c2, end], …].
function arcToCubics(p0, p1, rx, ry, phiDeg, large, sweep) {
  if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 1e-12) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx < 1e-12 || ry < 1e-12) return [[p0, p1, p1]];
  const phi = (phiDeg * Math.PI) / 180;
  const [cp, sp] = [Math.cos(phi), Math.sin(phi)];
  const dx = (p0[0] - p1[0]) / 2;
  const dy = (p0[1] - p1[1]) / 2;
  const x1 = cp * dx + sp * dy;
  const y1 = -sp * dx + cp * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let k = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) k = -k;
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const cx = cp * cx1 - sp * cy1 + (p0[0] + p1[0]) / 2;
  const cy = sp * cx1 + cp * cy1 + (p0[1] + p1[1]) / 2;
  const ang = (ux, uy, vx, vy) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const h = dt / n;
  const kk = (4 / 3) * Math.tan(h / 4);
  const pt = (t) => [cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp];
  const dpt = (t) => [-rx * Math.sin(t) * cp - ry * Math.cos(t) * sp, -rx * Math.sin(t) * sp + ry * Math.cos(t) * cp];
  const out = [];
  for (let j = 0; j < n; j++) {
    const a0 = t1 + j * h;
    const a1 = a0 + h;
    const [q0, q1, d0, d1] = [pt(a0), pt(a1), dpt(a0), dpt(a1)];
    out.push([
      [q0[0] + kk * d0[0], q0[1] + kk * d0[1]],
      [q1[0] - kk * d1[0], q1[1] - kk * d1[1]],
      j === n - 1 ? p1 : q1,
    ]);
  }
  return out;
}

// ---- shapes → subpaths

function polyPath(pts, closed) {
  const segs = [];
  for (let i = 0; i + 1 < pts.length; i++) segs.push({ type: 'line', a: pts[i], b: pts[i + 1] });
  if (closed && pts.length > 2) segs.push({ type: 'line', a: pts[pts.length - 1], b: pts[0] });
  return segs.length ? [{ segs, closed }] : [];
}

function shapePaths(tag, a) {
  const n = (k) => Number(length(a[k]) ?? 0);
  switch (tag) {
    case 'path':
      return pathSegments(a.d);
    case 'rect': {
      const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')];
      if (!(w > 0 && h > 0)) return [];
      let rx = a.rx !== undefined ? n('rx') : a.ry !== undefined ? n('ry') : 0;
      let ry = a.ry !== undefined ? n('ry') : rx;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      if (rx <= 0 || ry <= 0) return polyPath([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
      return pathSegments(`M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`);
    }
    case 'circle':
      return n('r') > 0 ? [{ round: { type: 'circle', c: [n('cx'), n('cy')], r: n('r') } }] : [];
    case 'ellipse':
      return n('rx') > 0 && n('ry') > 0 ? [{ round: { type: 'ellipse', c: [n('cx'), n('cy')], rx: n('rx'), ry: n('ry'), rot: 0 } }] : [];
    case 'line':
      return polyPath([[n('x1'), n('y1')], [n('x2'), n('y2')]], false);
    case 'polyline':
    case 'polygon': {
      const v = numbers(a.points);
      const pts = [];
      for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
      return polyPath(pts, tag === 'polygon');
    }
    default:
      return [];
  }
}

// ---- subpaths → sketch entities

const near = (p, q, tol) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;

// A segment through a transform.
function mapSegment(m, s) {
  const at = (p) => apply(m, p);
  if (s.type === 'line') return [{ type: 'line', a: at(s.a), b: at(s.b) }];
  if (s.type === 'cubic') return [{ type: 'cubic', a: at(s.a), c1: at(s.c1), c2: at(s.c2), b: at(s.b) }];
  const k = Math.hypot(m[0], m[1]);
  const even = Math.abs(Math.hypot(m[2], m[3]) - k) < 1e-9 * k && Math.abs(m[0] * m[2] + m[1] * m[3]) < 1e-9 * k * k;
  if (even) return [{ ...s, a: at(s.a), b: at(s.b), c: at(s.c), r: s.r * k, ccw: s.ccw === m[0] * m[3] - m[1] * m[2] > 0 }];
  // Stretched: no longer round.
  let a = s.a;
  return arcToCubics(s.a, s.b, s.r, s.r, 0, s.large, s.ccw).map(([c1, c2, b]) => {
    const g = { type: 'cubic', a: at(a), c1: at(c1), c2: at(c2), b: at(b) };
    a = b;
    return g;
  });
}

// The sketch curve of an arc segment. Its ends may have been moved a little
// to meet their neighbours (`was`: where they were); the arc follows them.
// An arc that goes all the way round is a circle, one without length null.
function arcEntity({ a, b, c, r, large, ccw, was = [a, b] }) {
  const [p, q] = was;
  if (a !== p || b !== q) {
    if (near(a, b, 1e-9)) return large ? { type: 'circle', c, r } : null;
    const old = [q[0] - p[0], q[1] - p[1]];
    const d2 = old[0] ** 2 + old[1] ** 2;
    // (With its ends close together, a long arc would swing: keep it still.)
    if (!large || d2 > r * r) {
      const now = [b[0] - a[0], b[1] - a[1]];
      const [x, y] = [(now[0] * old[0] + now[1] * old[1]) / d2, (now[1] * old[0] - now[0] * old[1]) / d2];
      const v = [c[0] - p[0], c[1] - p[1]];
      c = [a[0] + v[0] * x - v[1] * y, a[1] + v[0] * y + v[1] * x];
      r = Math.hypot(a[0] - c[0], a[1] - c[1]);
    }
  }
  const [t0, t1] = [a, b].map((e) => Math.atan2(e[1] - c[1], e[0] - c[0]));
  return { type: 'arc', c, r, a0: ccw ? t0 : t1, a1: ccw ? t1 : t0 };
}

// A closed path of nothing but arcs of one circle is that circle.
function fullCircle(ents, tol) {
  const [first] = ents;
  if (ents.length < 2 || !ents.every((e) => e.type === 'arc' && e.ccw === first.ccw && Math.abs(e.r - first.r) < tol)) return null;
  const arcs = ents.map(arcEntity);
  if (!arcs.every((e) => e?.type === 'arc' && near(e.c, arcs[0].c, tol))) return null;
  const turn = arcs.reduce((s, e) => s + ((e.a1 - e.a0 + 4 * Math.PI) % (2 * Math.PI)), 0);
  return Math.abs(turn - 2 * Math.PI) < 1e-3 ? { type: 'circle', c: arcs[0].c, r: arcs[0].r } : null;
}

function bez(s, t) {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * s.a[k] + 3 * u * u * t * s.c1[k] + 3 * u * t * t * s.c2[k] + t * t * t * s.b[k]);
}

// The direction a segment leaves its start / arrives at its end.
function tangent(s, end) {
  const pairs = s.type === 'line' ? [[s.a, s.b]] : end ? [[s.c2, s.b], [s.c1, s.b], [s.a, s.b]] : [[s.a, s.c1], [s.a, s.c2], [s.a, s.b]];
  for (const [p, q] of pairs) {
    const d = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(d[0], d[1]);
    if (l > 1e-12) return [d[0] / l, d[1] / l];
  }
  return [1, 0];
}

function toEntities(sub, tol) {
  // Drop pieces too small to matter, keeping the chain joined.
  const segs = [];
  for (const s of sub.segs) {
    const size = s.type === 'arc' && s.large ? s.r : s.type !== 'cubic' ? Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) : Math.max(...[s.c1, s.c2, s.b].map((p) => Math.hypot(p[0] - s.a[0], p[1] - s.a[1])));
    if (size < tol) {
      if (segs.length) segs[segs.length - 1].b = s.b;
      continue;
    }
    segs.push({ ...s, ...(s.type === 'arc' ? { was: [s.a, s.b] } : {}), a: segs.length ? segs[segs.length - 1].b : s.a });
  }
  if (!segs.length) return [];
  if (sub.closed) segs[segs.length - 1].b = segs[0].a;
  // Group curves into smooth runs; a corner or a straight piece ends a run.
  const ents = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const pts = [run[0].a];
    for (const s of run) {
      const size = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) + Math.hypot(s.c1[0] - s.a[0], s.c1[1] - s.a[1]);
      const k = Math.max(2, Math.min(12, Math.ceil(size / (tol * 40))));
      for (let j = 1; j <= k; j++) pts.push(j === k ? s.b : bez(s, j / k));
    }
    ents.push({ type: 'spline', pts });
    run = [];
  };
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.type === 'line') {
      flush();
      ents.push({ type: 'line', a: s.a, b: s.b });
      continue;
    }
    if (s.type === 'arc') {
      flush();
      ents.push(s.large && near(s.a, s.b, tol) ? { type: 'circle', c: s.c, r: s.r } : { ...s });
      continue;
    }
    if (run.length) {
      const t0 = tangent(run[run.length - 1], true);
      const t1 = tangent(s, false);
      if (t0[0] * t1[0] + t0[1] * t1[1] < Math.cos((12 * Math.PI) / 180)) flush();
    }
    run.push(s);
  }
  flush();
  if (sub.closed || (ents.length && near(segs[0].a, segs[segs.length - 1].b, tol))) {
    const whole = fullCircle(ents, tol);
    if (whole) return [whole];
  }
  // A closed loop of smooth curves only: one closed spline.
  if (sub.closed && ents.length === 1 && ents[0].type === 'spline') {
    const pts = ents[0].pts.slice(0, -1);
    const t0 = tangent(segs[segs.length - 1], true);
    const t1 = tangent(segs[0], false);
    if (t0[0] * t1[0] + t0[1] * t1[1] > Math.cos((12 * Math.PI) / 180) && pts.length >= 3) return [{ type: 'spline', pts, closed: true }];
  }
  return ents;
}

// The elements of an SVG as a tree: { tag, a: attributes, children }.
function parseTree(text) {
  const top = { tag: '', a: {}, children: [] };
  const stack = [top];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let t;
  while ((t = re.exec(text))) {
    const [, closing, rawTag, inside, selfClose] = t;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const node = { tag: rawTag.replace(/^svg:/, ''), a: attrs(inside), children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  return top;
}

// Move and scale the viewBox of a nested <svg> or a <symbol> into its place.
function viewBoxTransform(a, w, h) {
  const vb = numbers(a.viewBox);
  if (vb.length !== 4 || !(vb[2] > 0 && vb[3] > 0)) return IDENT;
  const k = Math.min(w > 0 ? w / vb[2] : Infinity, h > 0 ? h / vb[3] : Infinity);
  if (!Number.isFinite(k)) return [1, 0, 0, 1, -vb[0], -vb[1]];
  return [k, 0, 0, k, (w > 0 ? (w - vb[2] * k) / 2 : 0) - vb[0] * k, (h > 0 ? (h - vb[3] * k) / 2 : 0) - vb[1] * k];
}

// Parse the SVG text. Returns { entities, width, height } in millimetres
// with y up, the drawing's bottom-left corner at (0, 0) when `place` is
// 'origin', or centred on (0, 0) when 'center' (the default).
export function parseSVG(text, { place = 'center' } = {}) {
  text = String(text).replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
  const tree = parseTree(text);
  const byId = new Map();
  const index = (n) => {
    if (n.a.id && !byId.has(n.a.id)) byId.set(n.a.id, n);
    n.children.forEach(index);
  };
  index(tree);
  const root = tree.children.find((n) => n.tag === 'svg') || tree;
  // Units: the size given in mm/in/… over the viewBox. To millimetres, y up.
  let unit = UNITS.px;
  let start = IDENT;
  const vb = numbers(root.a.viewBox);
  const wm = String(root.a.width || '').match(/^\s*([\d.eE+-]+)\s*([a-z]*)\s*$/);
  if (vb.length === 4 && vb[2] > 0) {
    if (wm) unit = (Number(wm[1]) * (UNITS[wm[2]] ?? UNITS.px)) / vb[2];
    start = [1, 0, 0, 1, -vb[0], -vb[1]];
  } else if (wm) unit = UNITS[wm[2]] ?? UNITS.px;
  const subs = [];
  const size = (v) => Number(length(v) ?? 0);
  let drawn = 0;
  const draw = (node, m, depth) => {
    const { tag, a } = node;
    // (Limits: a file can be written to copy itself without end.)
    if (a.display === 'none' || depth > 64 || ++drawn > 300000) return;
    if (a.transform) m = mult(m, parseTransform(a.transform));
    if (tag === 'use') {
      // A copy of an element from elsewhere in the file.
      const from = byId.get(String(a.href ?? a['xlink:href'] ?? '').replace(/^#/, ''));
      if (!from || from === node) return;
      m = mult(m, [1, 0, 0, 1, size(a.x), size(a.y)]);
      if (from.tag !== 'symbol') return draw(from, m, depth + 8);
      m = mult(m, viewBoxTransform(from.a, size(a.width), size(a.height)));
      for (const n of from.children) draw(n, m, depth + 8);
      return;
    }
    if (SKIP.has(tag)) return;
    if (tag === 'svg') m = mult(mult(m, [1, 0, 0, 1, size(a.x), size(a.y)]), viewBoxTransform(a, size(a.width), size(a.height)));
    else {
      for (const s of shapePaths(tag, a)) subs.push(s.round ? { round: affineEntity(s.round, m) } : { closed: s.closed, segs: s.segs.flatMap((g) => mapSegment(m, g)) });
    }
    for (const n of node.children) draw(n, m, depth + 1);
  };
  const m0 = mult([unit, 0, 0, -unit, 0, 0], start);
  for (const n of root.children) draw(n, m0, 0);
  // The drawing's corners (loops: big drawings have very many points).
  const min = [Infinity, Infinity];
  const max = [-Infinity, -Infinity];
  const grow = (p, r = [0, 0]) => {
    for (const k of [0, 1]) {
      min[k] = Math.min(min[k], p[k] - r[k]);
      max[k] = Math.max(max[k], p[k] + r[k]);
    }
  };
  for (const s of subs) {
    const e = s.round;
    if (e?.type === 'circle') grow(e.c, [e.r, e.r]);
    else if (e) grow(e.c, [Math.hypot(e.rx * Math.cos(e.rot), e.ry * Math.sin(e.rot)), Math.hypot(e.rx * Math.sin(e.rot), e.ry * Math.cos(e.rot))]);
    else for (const g of s.segs) for (const p of extremes(g)) grow(p);
  }
  if (!(max[0] >= min[0])) return { entities: [], width: 0, height: 0 };
  const shift = place === 'origin' ? min : [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  const move = [1, 0, 0, 1, -shift[0], -shift[1]];
  const tol = Math.max(1e-4, Math.max(max[0] - min[0], max[1] - min[1]) * 1e-5);
  const entities = subs.flatMap((s) => (s.round ? [affineEntity(s.round, move)] : toEntities({ ...s, segs: s.segs.flatMap((g) => mapSegment(move, g)) }, tol)));
  joinEnds(entities, tol * 10);
  return { entities: entities.map((e) => (e.type === 'arc' && e.a ? arcEntity(e) : e)).filter(Boolean), width: max[0] - min[0], height: max[1] - min[1] };
}

// Points of a segment that reach furthest out.
function extremes(g) {
  if (g.type === 'line') return [g.a, g.b];
  if (g.type === 'cubic') return [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => bez(g, i / 8));
  const e = arcEntity(g);
  const turn = (t) => ((t % TAU) + TAU) % TAU;
  const sides = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2).filter((t) => turn(t - e.a0) < turn(e.a1 - e.a0));
  return [g.a, g.b, ...sides.map((t) => [e.c[0] + e.r * Math.cos(t), e.c[1] + e.r * Math.sin(t)])];
}

// Join ends that nearly meet, so outlines close into regions. Only ends in
// neighbouring cells of a grid are compared.
function joinEnds(entities, tol) {
  const cells = new Map();
  const cell = (p) => [Math.floor(p[0] / tol), Math.floor(p[1] / tol)];
  const visit = (e, key) => {
    const o = e.type === 'spline' ? e.pts : e;
    const [x, y] = cell(o[key]);
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) {
        for (const q of cells.get(`${i},${j}`) || []) {
          if ((q.e === e && e.type !== 'spline') || !near(q.p, o[key], tol)) continue;
          o[key] = q.p;
          return;
        }
      }
    }
    const k = `${x},${y}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push({ e, p: o[key] });
  };
  for (const e of entities) {
    if (e.type === 'line' || (e.type === 'arc' && e.a)) visit(e, 'a'), visit(e, 'b');
    else if (e.type === 'spline' && !e.closed) visit(e, 0), visit(e, e.pts.length - 1);
  }
}
