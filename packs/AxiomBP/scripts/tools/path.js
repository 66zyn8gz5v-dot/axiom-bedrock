// Pfad-Werkzeug (Linien/Kurven durch Punkte) und Text-Werkzeug.
import { runEdit } from "../core/edit.js";
import { air, formatPattern, isSolidId, parsePattern, picker } from "../core/pattern.js";
import { BlockPermutation } from "@minecraft/server";
import { markDirty } from "../core/state.js";
import { markBlock, spawn } from "../core/selection.js";
import { err, msg, targetOrAir } from "../core/util.js";
import { cardinal, fmt, k3, v } from "../core/vec.js";
import { Modal, menu } from "../ui/forms.js";
import { patternMenu } from "../ui/common.js";
import { FONT } from "./font.js";
import { NATURAL } from "./terrain.js";
import { SEL_MODES, applySel, selInfo } from "./select.js";
import { SET_LIMIT } from "../core/selection.js";

/**
 * Catmull-Rom-Kurve durch Punkte abtasten.
 * @param {{x:number,y:number,z:number}[]} pts
 * @param {boolean} smooth
 */
export function samplePath(pts, smooth) {
  /** @type {{x:number,y:number,z:number}[]} */
  const out = [];
  if (pts.length === 1) return [{ ...pts[0] }];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
    const steps = Math.max(1, Math.ceil(segLen * 3));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (!smooth) {
        out.push(v(p1.x + (p2.x - p1.x) * t, p1.y + (p2.y - p1.y) * t, p1.z + (p2.z - p1.z) * t));
        continue;
      }
      const t2 = t * t;
      const t3 = t2 * t;
      /** @param {"x"|"y"|"z"} a */
      const f = (a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
      out.push(v(f("x"), f("y"), f("z")));
    }
  }
  return out;
}

/** @param {import("../core/state.js").Session} ses */
function buildPath(ses) {
  const pts = ses.pathPoints;
  if (pts.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
  const c = ses.s.path;
  const samples = samplePath(pts, c.smooth);
  const pick = picker(ses.s.pattern);
  const r = c.radius;
  const rr = (r + 0.5) * (r + 0.5);
  const inner = (r - 0.5) * (r - 0.5);
  runEdit(ses.player, { label: "Pfad", symmetry: true }, function* (es) {
    const done = new Set();
    let n = 0;
    for (const s of samples) {
      const ri = Math.ceil(r);
      const ry = c.flat ? 0 : ri;
      for (let dx = -ri; dx <= ri; dx++)
        for (let dy = -ry; dy <= ry; dy++)
          for (let dz = -ri; dz <= ri; dz++) {
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > rr) continue;
            const x = Math.round(s.x + dx);
            const y = Math.round(s.y + dy);
            const z = Math.round(s.z + dz);
            const k = k3(x, y, z);
            if (done.has(k)) continue;
            done.add(k);
            if (c.hollow && !c.flat && r >= 1 && d2 < inner) continue;
            es.set(x, y, z, pick());
            if (c.flat && c.support) {
              // Unterbau bis zum Boden (max. 48 Blöcke)
              for (let yy = y - 1; yy > y - 48; yy--) {
                const id = es.id(x, yy, z);
                if (!id || isSolidId(id)) break;
                es.set(x, yy, z, pick());
              }
            }
            if (++n % 256 === 0) yield;
          }
      yield;
    }
  });
}

/**
 * Punkt-in-Polygon (XZ-Ebene, Strahltest).
 * @param {{x:number,z:number}[]} poly @param {number} x @param {number} z
 */
export function inPolygon(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Lasso: alle Blöcke, deren Mitte im Umriss der Pfadpunkte liegt, zwischen tiefstem und höchstem Punkt (± Rand).
 * @param {import("../core/state.js").Session} ses @param {number} below @param {number} above @param {boolean} solidOnly
 */
function lassoSelect(ses, below, above, solidOnly) {
  const pts = ses.pathPoints.map((p) => ({ x: p.x + 0.5, z: p.z + 0.5 }));
  const xs = ses.pathPoints.map((p) => p.x);
  const zs = ses.pathPoints.map((p) => p.z);
  const ys = ses.pathPoints.map((p) => p.y);
  const dim = ses.player.dimension;
  const y0 = Math.max(dim.heightRange.min, Math.min(...ys) - below);
  const y1 = Math.min(dim.heightRange.max - 1, Math.max(...ys) + above);
  const keys = new Set();
  for (let x = Math.min(...xs); x <= Math.max(...xs); x++)
    for (let z = Math.min(...zs); z <= Math.max(...zs); z++) {
      if (!inPolygon(pts, x + 0.5, z + 0.5)) continue;
      for (let y = y0; y <= y1; y++) {
        if (solidOnly) {
          try {
            const b = dim.getBlock({ x, y, z });
            if (!b || !isSolidId(b.typeId)) continue;
          } catch {
            continue;
          }
        }
        keys.add(k3(x, y, z));
        if (keys.size > SET_LIMIT) return err(ses.player, "Lasso-Fläche zu groß.");
      }
    }
  if (!keys.size) return err(ses.player, "Nichts innerhalb des Lassos gefunden.");
  const part = {
    kind: /** @type {"set"} */ ("set"),
    dim: dim.id,
    keys,
    min: v(Math.min(...xs), y0, Math.min(...zs)),
    max: v(Math.max(...xs), y1, Math.max(...zs)),
  };
  if (applySel(ses, part)) msg(ses.player, `Lasso: ${keys.size} Blöcke → ${selInfo(ses)}`);
}

/**
 * Fluss: entlang der Pfadpunkte ein Bett ausheben (tiefste Stelle in der Mitte) und mit Wasser füllen.
 * Wasseroberfläche = Höhe der Pfadpunkte − 1 (Punkte werden auf den Boden gesetzt).
 * @param {import("../core/state.js").Session} ses
 */
function buildRiver(ses) {
  const c = ses.s.river;
  let bed;
  try {
    bed = picker(parsePattern(c.bed))();
  } catch (e) {
    return err(ses.player, "Flussbett-Block ungültig: " + e);
  }
  const W = BlockPermutation.resolve("minecraft:water");
  const samples = samplePath(ses.pathPoints, true);
  const r = c.width;
  runEdit(ses.player, { label: "Fluss" }, function* (es) {
    /** @type {Map<string, {y:number, depth:number}>} */
    const cols = new Map();
    for (const s of samples) {
      const wy = Math.round(s.y) - 1;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r + 0.4) continue;
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const depth = Math.max(1, Math.round(c.depth * (1 - (d / (r + 0.5)) ** 2)));
          const k = x + "," + z;
          const old = cols.get(k);
          // Tiefere Stelle bzw. niedrigerer Wasserspiegel gewinnt (Gefälle)
          if (!old || wy < old.y || (wy === old.y && depth > old.depth)) cols.set(k, { y: wy, depth });
        }
      yield;
    }
    let n = 0;
    for (const [k, col] of cols) {
      const [x, z] = k.split(",").map(Number);
      // Ufer oberhalb des Wasserspiegels freiräumen (bis 4 Blöcke)
      for (let y = col.y + 1; y <= col.y + 4; y++) {
        const id = es.id(x, y, z);
        if (id && isSolidId(id)) es.set(x, y, z, air());
      }
      for (let y = col.y - col.depth + 1; y <= col.y; y++) es.set(x, y, z, W);
      es.set(x, col.y - col.depth, z, bed);
      if (++n % 64 === 0) yield;
    }
    if (c.banks !== false) {
      // Ufer: 2 Blöcke breiter Streifen neben dem Wasser wird Sand (nur natürlicher Boden)
      const SAND = BlockPermutation.resolve("minecraft:sand");
      const done = new Set();
      for (const [k, col] of cols) {
        const [x0, z0] = k.split(",").map(Number);
        for (let dx = -2; dx <= 2; dx++)
          for (let dz = -2; dz <= 2; dz++) {
            const x = x0 + dx;
            const z = z0 + dz;
            const bk = x + "," + z;
            if (cols.has(bk) || done.has(bk)) continue;
            done.add(bk);
            for (let y = col.y + 3; y >= col.y - 2; y--) {
              const id = es.id(x, y, z);
              if (!id || !isSolidId(id)) continue;
              if (NATURAL.test(id)) es.set(x, y, z, SAND);
              break;
            }
          }
        if (++n % 64 === 0) yield;
      }
    }
  });
}

/**
 * Stadtmauer entlang der Punkte (gerade Abschnitte): Mauer aus Muster 1 vom Boden bis zur Wehrgang-Höhe, Zinnen auf
 * beiden Seiten, an jedem Punkt ein runder, hohler Turm mit Zinnenkranz.
 * @param {import("../core/state.js").Session} ses
 * @param {{height:number, thick:number, towers:boolean}} o
 */
export function buildCityWall(ses, o) {
  const pts = ses.pathPoints;
  if (pts.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
  const wall = picker(ses.s.pattern);
  const T = Math.max(1, o.thick);
  const Hh = Math.max(3, o.height);
  const half = (T - 1) / 2;
  const A = air();
  /** @param {any} es @param {number} x @param {number} z @param {number} from */
  const down = (es, x, z, from) => {
    for (let y = from; y > from - 40; y--) {
      const id = es.id(x, y, z);
      if (id && isSolidId(id)) return y;
    }
    return from - 40;
  };
  runEdit(ses.player, { label: "Stadtmauer", symmetry: true }, function* (es) {
    /** @type {Set<string>} */
    const done = new Set();
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const L = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
      const ux = (b.x - a.x) / L;
      const uz = (b.z - a.z) / L;
      for (let s = 0; s <= L; s += 0.5) {
        const base = Math.round(a.y + ((b.y - a.y) * s) / L) - 1;
        const top = base + Hh;
        for (let k = -half - 0.01; k <= half + 0.01; k += 0.5) {
          const x = Math.round(a.x + ux * s - uz * k);
          const z = Math.round(a.z + uz * s + ux * k);
          const key = x + "," + z;
          if (done.has(key)) continue;
          done.add(key);
          const g = down(es, x, z, base);
          for (let y = g + 1; y <= top; y++) es.set(x, y, z, wall());
          // Zinnen an den Außenkanten, jeder zweite Block
          const edge = Math.abs(k) >= half - 0.01;
          if (edge && Math.floor(s) % 2 === 0) es.set(x, top + 1, z, wall());
        }
      }
      yield;
    }
    if (o.towers === false) return;
    // Türme an allen Punkten
    const r = Math.ceil(half) + 2;
    for (const p of pts) {
      const base = p.y - 1;
      const top = base + Hh + 3;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r + 0.5) continue;
          const x = p.x + dx;
          const z = p.z + dz;
          const ring = d > r - 0.5;
          const g = down(es, x, z, base);
          for (let y = g + 1; y <= top; y++) es.set(x, y, z, ring || y === base + Hh || y <= g + 1 ? wall() : A);
          if (ring && (dx + dz) % 2 === 0) es.set(x, top + 1, z, wall());
        }
      yield;
    }
  });
}

/**
 * Hafenmole entlang der Punkte (weiche Kurve): ein Damm aus Muster 1 vom Grund (auch unter Wasser) bis einen Block
 * über die Höhe der Punkte, auf Wunsch mit niedriger Brüstung an beiden Seiten, am letzten Punkt ein kleines
 * Leuchtfeuer (Säule mit Seelaterne).
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, rail:boolean}} o width = halbe Breite
 */
export function buildPier(ses, o) {
  const pts = ses.pathPoints;
  if (pts.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen – vom Ufer hinaus aufs Wasser.");
  const stone = picker(ses.s.pattern);
  const W = Math.max(1, o.width);
  const samples = samplePath(pts, true);
  /** @param {any} es @param {number} x @param {number} z @param {number} from */
  const down = (es, x, z, from) => {
    for (let y = from; y > from - 48; y--) {
      const id = es.id(x, y, z);
      if (id && isSolidId(id)) return y;
    }
    return from - 48;
  };
  runEdit(ses.player, { label: "Hafenmole", symmetry: true }, function* (es) {
    /** @type {Map<string, {top:number, d:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      const q = samples[Math.min(samples.length - 1, i + 1)];
      const o0 = samples[Math.max(0, i - 1)];
      let ux = q.x - o0.x;
      let uz = q.z - o0.z;
      const L = Math.hypot(ux, uz) || 1;
      ux /= L;
      uz /= L;
      for (let k = -W - 0.01; k <= W + 0.01; k += 0.5) {
        const x = Math.round(p.x - uz * k);
        const z = Math.round(p.z + ux * k);
        const key = x + "," + z;
        const d = Math.hypot(x - p.x, z - p.z);
        const prev = cols.get(key);
        // Abstand zur Mittellinie merken: Brüstung nur ganz außen
        if (!prev || d < prev.d) cols.set(key, { top: Math.round(p.y), d });
      }
    }
    let n = 0;
    for (const [key, c] of cols) {
      const [x, z] = key.split(",").map(Number);
      const g = down(es, x, z, c.top);
      for (let y = g + 1; y <= c.top; y++) es.set(x, y, z, stone());
      if (o.rail && c.d > W - 0.5) es.set(x, c.top + 1, z, stone());
      if (++n % 64 === 0) yield;
    }
    // Leuchtfeuer am Ende
    const e = pts[pts.length - 1];
    const top = Math.round(e.y);
    for (let y = top + 1; y <= top + 3; y++) es.set(e.x, y, e.z, stone());
    es.set(e.x, top + 4, e.z, BlockPermutation.resolve("minecraft:sea_lantern"));
    es.set(e.x, top + 5, e.z, stone());
  });
}

/**
 * Holzsteg entlang der Punkte (weiche Kurve): ein Bohlenweg aus Muster 1 auf Höhe der Punkte, an beiden Seiten alle
 * 3 Blöcke ein Pfahl aus Muster 2 bis zum Grund (auch unter Wasser) und auf Wunsch ein Zaungeländer.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, rail:boolean}} o width = halbe Breite
 */
export function buildBoardwalk(ses, o) {
  const pts = ses.pathPoints;
  if (pts.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen – vom Ufer hinaus aufs Wasser.");
  const deck = picker(ses.s.pattern);
  const post = picker(ses.s.pattern2);
  const wood = /^minecraft:(\w+)_planks$/.exec(ses.s.pattern[0]?.id ?? "")?.[1];
  let fence;
  try {
    fence = BlockPermutation.resolve(wood ? `minecraft:${wood}_fence` : "minecraft:oak_fence");
  } catch {
    fence = BlockPermutation.resolve("minecraft:oak_fence");
  }
  const W = Math.max(1, o.width);
  const samples = samplePath(pts, true);
  /** @param {any} es @param {number} x @param {number} z @param {number} from */
  const down = (es, x, z, from) => {
    for (let y = from; y > from - 48; y--) {
      const id = es.id(x, y, z);
      if (id && isSolidId(id)) return y;
    }
    return from - 48;
  };
  runEdit(ses.player, { label: "Holzsteg", symmetry: true }, function* (es) {
    /** @type {Map<string, {top:number, d:number, along:number}>} */
    const cols = new Map();
    let along = 0;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      if (i > 0) along += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z);
      const q = samples[Math.min(samples.length - 1, i + 1)];
      const o0 = samples[Math.max(0, i - 1)];
      let ux = q.x - o0.x;
      let uz = q.z - o0.z;
      const L = Math.hypot(ux, uz) || 1;
      ux /= L;
      uz /= L;
      for (let k = -W - 0.01; k <= W + 0.01; k += 0.5) {
        const x = Math.round(p.x - uz * k);
        const z = Math.round(p.z + ux * k);
        const key = x + "," + z;
        const d = Math.hypot(x - p.x, z - p.z);
        const prev = cols.get(key);
        if (!prev || d < prev.d) cols.set(key, { top: Math.round(p.y) - 1, d, along });
      }
    }
    let n = 0;
    for (const [key, c] of cols) {
      const [x, z] = key.split(",").map(Number);
      es.set(x, c.top, z, deck());
      const edge = c.d > W - 0.5;
      if (edge && Math.round(c.along) % 3 === 0) {
        // Pfahl bis zum Grund
        const g = down(es, x, z, c.top - 1);
        for (let y = g + 1; y < c.top; y++) es.set(x, y, z, post());
      }
      if (edge && o.rail) es.set(x, c.top + 1, z, fence);
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Hängebrücke vom ersten zum letzten Punkt: gerader Belag (Muster 1), an beiden Enden Pfeilertürme (Muster 2) bis
 * zum Boden, Tragketten im Bogen von Turm zu Turm und senkrechte Hängeketten zum Belag.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, tower:number}} o
 */
export function buildSuspension(ses, o) {
  const pts = ses.pathPoints;
  if (pts.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen (Anfang und Ende der Brücke).");
  const A0 = pts[0];
  const A1 = pts[pts.length - 1];
  const dx = A1.x - A0.x;
  const dz = A1.z - A0.z;
  const L = Math.hypot(dx, dz);
  if (L < 4) return err(ses.player, "Die Brücke muss mindestens 4 Blöcke lang sein.");
  const ux = dx / L;
  const uz = dz / L;
  const W = Math.max(0, Math.floor((o.width - 1) / 2));
  const TH = Math.max(4, o.tower);
  const deck = picker(ses.s.pattern);
  const pylon = picker(ses.s.pattern2);
  let chain;
  try {
    chain = BlockPermutation.resolve("minecraft:chain");
  } catch {
    chain = BlockPermutation.resolve("minecraft:iron_bars");
  }
  runEdit(ses.player, { label: "Hängebrücke", symmetry: true }, function* (es) {
    const at = (/** @type {number} */ s, /** @type {number} */ side) => ({
      x: Math.round(A0.x + ux * s - uz * side),
      z: Math.round(A0.z + uz * s + ux * side),
      y: Math.round(A0.y + ((A1.y - A0.y) * s) / L) - 1,
    });
    // Belag
    for (let s = 0; s <= L; s += 0.5) {
      for (let k = -W; k <= W; k++) {
        const p = at(s, k);
        es.set(p.x, p.y, p.z, deck());
      }
    }
    yield;
    // Türme an beiden Enden, jeweils links und rechts neben dem Belag
    for (const s of [0, L])
      for (const side of [-(W + 1), W + 1]) {
        const p = at(s, side);
        for (let y = p.y + TH; y >= p.y - 40; y--) {
          if (y < p.y) {
            const id = es.id(p.x, y, p.z);
            if (id && isSolidId(id)) break;
          }
          es.set(p.x, y, p.z, pylon());
        }
      }
    yield;
    // Tragketten (Bogen nach unten) und Hängeketten
    for (const side of [-(W + 1), W + 1]) {
      let lastHanger = -9;
      for (let s = 0.5; s < L; s += 0.5) {
        const p = at(s, side);
        const t = (2 * s) / L - 1;
        const cy = p.y + 1 + Math.round((TH - 1) * t * t);
        es.set(p.x, cy, p.z, chain);
        if (s - lastHanger >= 2 && cy > p.y + 1) {
          lastHanger = s;
          for (let y = p.y + 1; y < cy; y++) es.set(p.x, y, p.z, chain);
        }
      }
      yield;
    }
  });
}

/**
 * Bogengang (Arkaden) entlang der Punkte: Säulen aus Muster 2 im festen Abstand, dazwischen Rundbögen aus Muster 1,
 * oben ein durchgehender Balken. Die Unterkante folgt der Höhe der Punkte.
 * @param {import("../core/state.js").Session} ses
 * @param {{span:number, height:number, depth:number}} o
 */
export function buildArcade(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
  const samples = samplePath(ses.pathPoints, ses.s.path.smooth);
  const wall = picker(ses.s.pattern);
  const col = picker(ses.s.pattern2);
  const span = Math.max(3, o.span);
  const Hp = Math.max(2, o.height);
  const a = (span - 1) / 2;
  const c = (span + 1) / 2;
  const top = Hp + Math.ceil(a) + 1;
  const D = Math.max(1, o.depth);
  runEdit(ses.player, { label: "Bogengang", symmetry: true }, function* (es) {
    /** @type {Set<string>} */
    const done = new Set();
    let s = 0;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      if (i > 0) s += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z);
      const q = samples[Math.min(samples.length - 1, i + 1)];
      const r0 = samples[Math.max(0, i - 1)];
      let dx = q.x - r0.x;
      let dz = q.z - r0.z;
      const L = Math.hypot(dx, dz) || 1;
      dx /= L;
      dz /= L;
      // Position im Joch, so verschoben, dass die Säule genau auf jedem Vielfachen von „span“ steht
      const u = (s + 0.5) % span;
      const last = i === samples.length - 1;
      const pillar = u < 1 || last;
      for (let k = 0; k < D; k++) {
        const off = k - (D - 1) / 2;
        const x = Math.round(p.x - dz * off);
        const z = Math.round(p.z + dx * off);
        const key = x + "," + z;
        if (done.has(key)) continue;
        done.add(key);
        const y0 = Math.round(p.y);
        for (let y = 0; y <= top; y++) {
          let solid;
          if (pillar) solid = y < top;
          else if (y < Hp) solid = false;
          else solid = (u - c) ** 2 + (y - Hp) ** 2 > a * a;
          if (y === top) solid = true;
          if (solid) es.set(x, y0 + y, z, pillar && y < top ? col() : wall());
        }
      }
      if (i % 8 === 0) yield;
    }
  });
}

/**
 * Brücke: Belag entlang der Punkte mit Bogen nach oben und Geländer an beiden Rändern.
 * @param {import("../core/state.js").Session} ses
 */
function buildBridge(ses) {
  const c = ses.s.bridge;
  let deck;
  let rail;
  try {
    deck = picker(c.deck.trim() ? parsePattern(c.deck) : ses.s.pattern);
    rail = c.railing.trim() ? picker(parsePattern(c.railing)) : null;
  } catch (e) {
    return err(ses.player, "Block ungültig: " + e);
  }
  const samples = samplePath(ses.pathPoints, ses.s.path.smooth);
  // Länge entlang des Pfads für den Bogen
  const acc = [0];
  for (let i = 1; i < samples.length; i++) acc.push(acc[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = acc[acc.length - 1] || 1;
  const W = c.width;
  runEdit(ses.player, { label: "Brücke", symmetry: true }, function* (es) {
    const done = new Set();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const y = Math.round(s.y + c.arch * Math.sin(Math.PI * (acc[i] / total)));
      for (let w = -W - (rail ? 1 : 0); w <= W + (rail ? 1 : 0); w++) {
        const x = Math.round(s.x - dz * w);
        const z = Math.round(s.z + dx * w);
        const edge = Math.abs(w) === W + 1;
        const k = `${x},${y},${z},${edge ? 1 : 0}`;
        if (done.has(k)) continue;
        done.add(k);
        if (!edge) es.set(x, y, z, deck());
        else if (rail) {
          es.set(x, y, z, deck());
          es.set(x, y + 1, z, rail());
        }
      }
      // Stützpfeiler unter der Mittellinie bis zum festen Boden (durch Wasser hindurch)
      if (c.pillars > 0 && i > 0 && i < samples.length - 1 && Math.floor(acc[i] / c.pillars) !== Math.floor(acc[i - 1] / c.pillars)) {
        const px = Math.round(s.x);
        const pz = Math.round(s.z);
        for (let yy = y - 1; yy > y - 96; yy--) {
          const id = es.id(px, yy, pz);
          if (!id || isSolidId(id)) break;
          es.set(px, yy, pz, deck());
        }
      }
      if (i % 8 === 0) yield;
    }
  });
}

/** @type {import("./registry.js").Tool} */
export const pathTool = {
  id: "axiom:path",
  name: "Pfad",
  help: "Benutzen: Punkt hinzufügen. Schlagen: letzten Punkt entfernen. Schleichen+Benutzen: Pfad bauen / Einstellungen.",
  onUse(ses) {
    const t = targetOrAir(ses.player, ses.s);
    ses.pathPoints.push(t.hit ? t.adjacent : t.pos);
    msg(ses.player, `Punkt ${ses.pathPoints.length}: §e${fmt(ses.pathPoints[ses.pathPoints.length - 1])}§r (Schleichen+Benutzen zum Bauen)`);
  },
  onHit(ses) {
    const p = ses.pathPoints.pop();
    if (p) msg(ses.player, `Punkt entfernt (${ses.pathPoints.length} übrig).`);
  },
  preview(ses) {
    const pts = ses.pathPoints;
    for (const p of pts) markBlock(ses.player, "axiom:marker", p);
    if (pts.length >= 2) {
      const s = samplePath(pts, ses.s.path.smooth);
      const step = Math.max(1, Math.floor(s.length / 200));
      for (let i = 0; i < s.length; i += step) spawn(ses.player, "axiom:sel", v(s[i].x + 0.5, s[i].y + 0.5, s[i].z + 0.5));
    }
  },
  hud: (ses) => `${ses.pathPoints.length} Punkte · Radius ${ses.s.path.radius}${ses.s.path.flat ? " · flach" : ""}${ses.s.path.smooth ? " · Kurve" : " · gerade"} · §e${formatPattern(ses.s.pattern)}`,
  async menu(ses) {
    await menu(ses.player, "Pfad", `${ses.pathPoints.length} Punkte gesetzt.`, [
      { text: "§aPfad bauen", run: () => buildPath(ses) },
      {
        text: "Brücke entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen (Anfang und Ende der Brücke).");
          const c = ses.s.bridge;
          const r = await new Modal("Brücke")
            .slider("width", "Halbe Breite (1 = 3 Blöcke breit)", 0, 6, 1, c.width)
            .slider("arch", "Bogenhöhe in der Mitte", 0, 16, 1, c.arch)
            .text("deck", "Belag (leer = aktives Muster)", formatPattern(ses.s.pattern), c.deck)
            .text("railing", "Geländer (leer = keins)", "oak_fence", c.railing)
            .slider("pillars", "Stützpfeiler alle N Blöcke (0 = keine)", 0, 32, 1, c.pillars)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { width: r.width, arch: r.arch, deck: String(r.deck), railing: String(r.railing), pillars: r.pillars });
          markDirty(ses);
          buildBridge(ses);
        },
      },
      {
        text: "Fluss entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.river;
          const r = await new Modal("Fluss")
            .slider("width", "Breite (Radius)", 1, 12, 1, c.width)
            .slider("depth", "Tiefe", 1, 8, 1, c.depth)
            .text("bed", "Flussbett-Block", "sand", c.bed)
            .toggle("banks", "Sandufer neben dem Wasser", c.banks !== false)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { width: r.width, depth: r.depth, bed: String(r.bed) || "sand", banks: r.banks });
          markDirty(ses);
          buildRiver(ses);
        },
      },
      {
        text: "Stadtmauer mit Türmen entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.citywall;
          const r = await new Modal("Stadtmauer")
            .slider("height", "Höhe der Mauer (bis zum Wehrgang)", 3, 20, 1, c.height)
            .slider("thick", "Dicke der Mauer", 1, 5, 1, c.thick)
            .toggle("towers", "Türme an jedem Punkt", c.towers)
            .toggle("pat", "Danach Block wählen (Muster 1)", false)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { height: r.height, thick: r.thick, towers: r.towers });
          markDirty(ses);
          if (r.pat) await patternMenu(ses);
          buildCityWall(ses, c);
        },
      },
      {
        text: "Holzsteg auf Pfählen entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.boardwalk;
          const r = await new Modal("Holzsteg")
            .slider("width", "Breite (halbe Breite)", 1, 4, 1, c.width)
            .toggle("rail", "Geländer aus Zaun", c.rail)
            .toggle("pat", "Danach Blöcke wählen (Bohlen = Muster 1, Pfähle = Muster 2)", false)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { width: r.width, rail: r.rail });
          markDirty(ses);
          if (r.pat) {
            await patternMenu(ses);
            await patternMenu(ses, "pattern2");
          }
          buildBoardwalk(ses, c);
        },
      },
      {
        text: "Hafenmole mit Leuchtfeuer entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.pier;
          const r = await new Modal("Hafenmole")
            .slider("width", "Breite (halbe Breite)", 1, 5, 1, c.width)
            .toggle("rail", "Niedrige Brüstung an den Seiten", c.rail)
            .toggle("pat", "Danach Block wählen (Muster 1)", false)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { width: r.width, rail: r.rail });
          markDirty(ses);
          if (r.pat) await patternMenu(ses);
          buildPier(ses, c);
        },
      },
      {
        text: "Hängebrücke vom ersten zum letzten Punkt",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.suspension;
          const r = await new Modal("Hängebrücke")
            .slider("width", "Breite des Belags", 1, 7, 1, c.width)
            .slider("tower", "Höhe der Türme über dem Belag", 4, 24, 1, c.tower)
            .toggle("pat", "Danach Blöcke wählen (Belag = Muster 1, Türme = Muster 2)", false)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { width: r.width, tower: r.tower });
          markDirty(ses);
          if (r.pat) {
            await patternMenu(ses);
            await patternMenu(ses, "pattern2");
          }
          buildSuspension(ses, c);
        },
      },
      {
        text: "Bogengang (Arkaden) entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.arcade;
          const r = await new Modal("Bogengang")
            .slider("span", "Abstand der Säulen", 3, 15, 1, c.span)
            .slider("height", "Höhe der Säulen (bis zum Bogenansatz)", 2, 12, 1, c.height)
            .slider("depth", "Tiefe (Dicke der Wand)", 1, 4, 1, c.depth)
            .toggle("pat", "Danach Blöcke wählen (Bögen = Muster 1, Säulen = Muster 2)", false)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { span: r.span, height: r.height, depth: r.depth });
          markDirty(ses);
          if (r.pat) {
            await patternMenu(ses);
            await patternMenu(ses, "pattern2");
          }
          buildArcade(ses, c);
        },
      },
      {
        text: "Küste entlang der Punkte (Strand, Klippe, Dünen, Mangroven, Basalt)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.coast;
          const r = await new Modal("Küste")
            .dropdown(
              "side",
              "Wo ist das Meer? (in Richtung der Punkte gesehen)",
              [
                ["right", "Rechts"],
                ["left", "Links"],
              ],
              c.side
            )
            .dropdown(
              "style",
              "Landseite",
              [
                ["beach", "Sandstrand (flach)"],
                ["cliff", "Felsklippe (steil)"],
                ["dunes", "Dünenküste mit Strandhafer"],
                ["mangrove", "Mangrovenküste (Schlammwasser, Stelzwurzeln)"],
                ["basalt", "Basaltküste (Säulen-Treppe ins Meer)"],
              ],
              c.style
            )
            .slider("width", "Breite des Meeres-Streifens", 3, 24, 1, c.width)
            .slider("cliff", "Klippenhöhe über dem Wasser (Dünen: doppelte Dünenhöhe)", 3, 20, 1, c.cliff)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { coast } = await import("./terrain.js");
          coast(ses, c);
        },
      },
      {
        text: "Natürliche Felsbrücke (erster → letzter Punkt)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.rockBridge;
          const r = await new Modal("Felsbrücke")
            .slider("height", "Höhe des Bogens", 3, 30, 1, c.height)
            .slider("width", "Breite (halbe Breite)", 1, 6, 1, c.width)
            .toggle("river", "Flussbett darunter graben", c.river)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { rockBridge } = await import("./terrain.js");
          rockBridge(ses, c);
        },
      },
      {
        text: "Steilküste mit Höhlen und Felsnadeln",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.seaCliffs;
          const r = await new Modal("Steilküste")
            .dropdown(
              "side",
              "Wo ist das Meer? (in Richtung der Punkte gesehen)",
              [
                ["right", "Rechts"],
                ["left", "Links"],
              ],
              c.side
            )
            .slider("width", "Breite des Meeres-Streifens", 6, 24, 1, c.width)
            .slider("cliff", "Höhe der Felswand über dem Wasser", 5, 30, 1, c.cliff)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { seaCliffs } = await import("./terrain.js");
          seaCliffs(ses, c);
        },
      },
      {
        text: "Klamm (enge Schlucht mit Bach) entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.gorge;
          const r = await new Modal("Klamm")
            .slider("width", "Breite (halbe Breite, 0 = 1 Block)", 0, 4, 1, c.width)
            .slider("depth", "Tiefe", 4, 30, 1, c.depth)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { gorge } = await import("./terrain.js");
          gorge(ses, c);
        },
      },
      {
        text: "Wasserfall-Schlucht mit Hängebrücke (oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.fallGorge;
          const r = await new Modal("Wasserfall-Schlucht")
            .slider("width", "Halbe Breite", 1, 4, 1, c.width)
            .slider("depth", "Tiefe oben", 6, 30, 1, c.depth)
            .slider("falls", "Anzahl Wasserfälle", 1, 6, 1, c.falls)
            .slider("step", "Höhe je Wasserfall", 2, 6, 1, c.step)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { waterfallGorge } = await import("./terrain.js");
          waterfallGorge(ses, c);
        },
      },
      {
        text: "Felsenküste mit Gezeitentümpeln (Punkte = Uferlinie)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.tidePools;
          const r = await new Modal("Gezeitentümpel")
            .slider("width", "Breite der Felsplatten", 6, 24, 1, c.width)
            .dropdown(
              "side",
              "Meer liegt (in Laufrichtung)",
              [
                ["right", "Rechts"],
                ["left", "Links"],
              ],
              c.side,
            )
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { tidePools } = await import("./terrain.js");
          tidePools(ses, c);
        },
      },
      {
        text: "Bachmündung mit Sandbänken am See (Mündung zuletzt)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.brookMouth;
          const r = await new Modal("Bachmündung")
            .slider("width", "Bachbreite", 1, 6, 1, c.width)
            .slider("lake", "Radius des Sees", 5, 14, 1, c.lake)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { brookMouth } = await import("./terrain.js");
          brookMouth(ses, c);
        },
      },
      {
        text: "Felsbogen-Küste mit Brandungstor (Punkte = Uferlinie)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.seaArch;
          const r = await new Modal("Felsbogen-Küste")
            .slider("width", "Breite des Meeres", 10, 28, 1, c.width)
            .slider("height", "Höhe der Felswand", 6, 24, 1, c.height)
            .dropdown(
              "side",
              "Meer liegt (in Laufrichtung)",
              [
                ["right", "Rechts"],
                ["left", "Links"],
              ],
              c.side,
            )
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { seaArchCoast } = await import("./terrain.js");
          seaArchCoast(ses, c);
        },
      },
      {
        text: "Hohlweg im Wald entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.sunkenLane;
          const r = await new Modal("Hohlweg")
            .slider("width", "Halbe Breite des Wegs", 1, 3, 1, c.width)
            .slider("depth", "Tiefe", 2, 7, 1, c.depth)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { sunkenLane } = await import("./terrain.js");
          sunkenLane(ses, c);
        },
      },
      {
        text: "Lavaröhre unter der Erde entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.lavaTube;
          const r = await new Modal("Lavaröhre")
            .slider("radius", "Radius der Röhre", 2, 5, 1, c.radius)
            .slider("cover", "Gestein über der Decke", 2, 12, 1, c.cover)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { lavaTube } = await import("./terrain.js");
          lavaTube(ses, c);
        },
      },
      {
        text: "Lavastrom durch eine Basaltwüste (oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.lavaFlow;
          const r = await new Modal("Lavastrom")
            .slider("width", "Halbe Breite des Stroms", 1, 5, 1, c.width)
            .slider("desert", "Halbe Breite der Wüste", 5, 20, 1, c.desert)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { lavaFlow } = await import("./terrain.js");
          lavaFlow(ses, c);
        },
      },
      {
        text: "Flussinsel mit Burgberg (oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.islandHill;
          const r = await new Modal("Flussinsel mit Burgberg")
            .slider("width", "Breite jedes Flussarms", 2, 8, 1, c.width)
            .slider("island", "Halbe Breite der Insel", 4, 12, 1, c.island)
            .slider("height", "Höhe des Bergs", 4, 30, 1, c.height)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { islandHill } = await import("./terrain.js");
          islandHill(ses, c);
        },
      },
      {
        text: "Sandsteinschlucht (Slot Canyon) entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.slotCanyon;
          const r = await new Modal("Sandsteinschlucht")
            .slider("width", "Halbe Breite unten", 1, 3, 1, c.width)
            .slider("depth", "Tiefe", 8, 40, 1, c.depth)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { slotCanyon } = await import("./terrain.js");
          slotCanyon(ses, c);
        },
      },
      {
        text: "Chinesische Mauer mit Wachtürmen (folgt dem Gelände)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.greatWall;
          const r = await new Modal("Chinesische Mauer")
            .slider("height", "Höhe der Mauer", 4, 16, 1, c.height)
            .slider("spacing", "Abstand der Wachtürme", 10, 40, 1, c.spacing)
            .toggle("pat", "Danach Block wählen (Muster 1)", false)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, { height: r.height, spacing: r.spacing });
          markDirty(ses);
          if (r.pat) await patternMenu(ses);
          const { greatWall } = await import("./terrain.js");
          greatWall(ses, c);
        },
      },
      {
        text: "Vulkanische Spalte mit Lava entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.fissure;
          const r = await new Modal("Vulkanische Spalte")
            .slider("width", "Breite (halbe Breite, 0 = 1 Block)", 0, 4, 1, c.width)
            .slider("depth", "Tiefe bis zur Lava", 3, 20, 1, c.depth)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { fissure } = await import("./terrain.js");
          fissure(ses, c);
        },
      },
      {
        text: "Fjord entlang der Punkte (vom Land zum Meer)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.fjord;
          const r = await new Modal("Fjord")
            .slider("width", "Breite des Wassers (halbe Breite)", 2, 16, 1, c.width)
            .slider("cliff", "Höhe der Felswände über dem Wasser", 4, 40, 1, c.cliff)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { fjord } = await import("./terrain.js");
          fjord(ses, c);
        },
      },
      {
        text: "Quelltopf am ersten Punkt (Bach zu den weiteren Punkten)",
        run: async () => {
          if (ses.pathPoints.length < 1) return err(ses.player, "Mindestens 1 Punkt setzen (die Quelle).");
          const c = ses.s.spring;
          const r = await new Modal("Quelltopf")
            .slider("radius", "Radius des Quellsees", 2, 10, 1, c.radius)
            .slider("depth", "Tiefe in der Mitte", 2, 16, 1, c.depth)
            .slider("width", "Breite des abfließenden Bachs", 1, 7, 1, c.width)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { spring } = await import("./terrain.js");
          spring(ses, c);
        },
      },
      {
        text: "Fluss mit Insel und Kiesbank (oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.riverIsland;
          const r = await new Modal("Flussinsel")
            .slider("width", "Breite jedes Flussarms", 2, 8, 1, c.width)
            .slider("island", "Halbe Breite der Insel", 2, 10, 1, c.island)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { riverIsland } = await import("./terrain.js");
          riverIsland(ses, c);
        },
      },
      {
        text: "Flussinsel-Labyrinth wie im Spreewald (oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.spreewald;
          const r = await new Modal("Spreewald")
            .slider("width", "Halbe Breite des Labyrinths", 8, 30, 1, c.width)
            .slider("canal", "Breite der Kanäle", 2, 4, 1, c.canal)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { spreewald } = await import("./terrain.js");
          spreewald(ses, c);
        },
      },
      {
        text: "Gletscherzunge entlang der Punkte (oben im Tal anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.glacierTongue;
          const r = await new Modal("Gletscherzunge")
            .slider("width", "Halbe Breite oben", 3, 16, 1, c.width)
            .slider("thick", "Eisdicke oben", 3, 20, 1, c.thick)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { glacierTongue } = await import("./terrain.js");
          glacierTongue(ses, c);
        },
      },
      {
        text: "Karawanenweg durch Dünen mit Oasen (Oase an jedem Punkt)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.caravan;
          const r = await new Modal("Karawanenweg")
            .slider("width", "Halbe Breite der Wüste", 8, 30, 1, c.width)
            .slider("dune", "Dünenhöhe", 2, 10, 1, c.dune)
            .slider("oasis", "Radius der Oasen", 2, 6, 1, c.oasis)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { caravanDunes } = await import("./terrain.js");
          caravanDunes(ses, c);
        },
      },
      {
        text: "Blockgletscher (Schuttstrom mit Eis, oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.rockGlacier;
          const r = await new Modal("Blockgletscher")
            .slider("width", "Halbe Breite", 3, 16, 1, c.width)
            .slider("thick", "Dicke", 3, 14, 1, c.thick)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { rockGlacier } = await import("./terrain.js");
          rockGlacier(ses, c);
        },
      },
      {
        text: "Vulkaninsel-Kette (jeder Punkt wird eine Insel)",
        run: async () => {
          if (ses.pathPoints.length < 1) return err(ses.player, "Mindestens 1 Punkt aufs Meer setzen.");
          const c = ses.s.volcanoChain;
          const r = await new Modal("Vulkaninseln").slider("size", "Inselradius", 4, 14, 1, c.size).show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { volcanoChain } = await import("./terrain.js");
          volcanoChain(ses, c);
        },
      },
      {
        text: "Terrassen-Wasserfälle wie Plitvice (jeder Punkt ein See)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.plitvice;
          const r = await new Modal("Terrassen-Wasserfälle")
            .slider("radius", "Seeradius", 2, 10, 1, c.radius)
            .slider("step", "Stufe zwischen den Seen", 1, 8, 1, c.step)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { travertineLakes } = await import("./terrain.js");
          travertineLakes(ses, c);
        },
      },
      {
        text: "Wattenmeer mit Prielen entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.mudflats;
          const r = await new Modal("Wattenmeer").slider("width", "Halbe Breite des Watts", 6, 30, 1, c.width).show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { mudflats } = await import("./terrain.js");
          mudflats(ses, c);
        },
      },
      {
        text: "Schlucht mit Felsbogen entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.canyonArch;
          const r = await new Modal("Schlucht mit Felsbogen")
            .slider("width", "Halbe Breite unten", 2, 10, 1, c.width)
            .slider("depth", "Tiefe", 6, 40, 1, c.depth)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { canyonArch } = await import("./terrain.js");
          canyonArch(ses, c);
        },
      },
      {
        text: "Eisfall an der Felswand (oben auf die Kante, unten davor)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.icefall;
          const r = await new Modal("Eisfall").slider("width", "Halbe Breite unten", 1, 8, 1, c.width).show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { icefall } = await import("./terrain.js");
          icefall(ses, c);
        },
      },
      {
        text: "Flussdelta mit Schilfinseln (Mündung zuletzt)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.riverDelta;
          const r = await new Modal("Flussdelta")
            .slider("width", "Breite des Flusses", 2, 8, 1, c.width)
            .slider("arms", "Anzahl Arme", 2, 5, 1, c.arms)
            .slider("spread", "Auffächerung (Blöcke)", 4, 30, 1, c.spread)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { riverDelta } = await import("./terrain.js");
          riverDelta(ses, c);
        },
      },
      {
        text: "Flussschleife mit Altarm (oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.oxbow;
          const r = await new Modal("Flussschleife mit Altarm")
            .slider("width", "Breite des Flusses", 2, 8, 1, c.width)
            .slider("radius", "Größe des Altarms", 5, 20, 1, c.radius)
            .dropdown(
              "side",
              "Seite des Altarms (in Fließrichtung)",
              [
                ["right", "Rechts"],
                ["left", "Links"],
              ],
              c.side
            )
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { oxbowRiver } = await import("./terrain.js");
          oxbowRiver(ses, c);
        },
      },
      {
        text: "Bach mit Trittsteinen entlang der Punkte (oben anfangen)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.brook;
          const r = await new Modal("Bachtal")
            .slider("width", "Breite des Bachs", 1, 7, 1, c.width)
            .slider("stones", "Abstand der Trittsteine (0 = keine)", 0, 20, 2, c.stones)
            .slider("reeds", "Schilf an den Ufern in %", 0, 100, 10, c.reeds)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { brook } = await import("./terrain.js");
          brook(ses, c);
        },
      },
      {
        text: "Trampelpfad entlang der Punkte (folgt dem Boden)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.trail;
          const r = await new Modal("Trampelpfad")
            .slider("width", "Breite", 1, 7, 1, c.width)
            .dropdown(
              "style",
              "Art",
              [
                ["dirt", "Erdweg (Trampelpfad)"],
                ["gravel", "Kiesweg"],
                ["stone", "Pflaster (Bruchstein, bemoost)"],
                ["sand", "Kamelpfad (festgetretener Sand durch Dünen)"],
              ],
              c.style
            )
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { trail } = await import("./terrain.js");
          trail(ses, c);
        },
      },
      {
        text: "Wasserfall-Kaskade entlang der Punkte (oben → unten)",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const r = await new Modal("Wasserfall-Kaskade").slider("pool", "Größe der Becken (Radius)", 1, 5, 1, ses.s.cascade.pool).show(ses.player);
          if (!r) return;
          ses.s.cascade.pool = r.pool;
          markDirty(ses);
          const { cascade } = await import("./terrain.js");
          cascade(ses, ses.s.cascade);
        },
      },
      {
        text: "Hügelkette entlang der Punkte",
        run: async () => {
          if (ses.pathPoints.length < 2) return err(ses.player, "Mindestens 2 Punkte setzen.");
          const c = ses.s.terrain;
          const r = await new Modal("Hügelkette")
            .slider("radius", "Breite (Radius)", 2, 32, 1, c.radius)
            .slider("strength", "Höhe (×4 Blöcke)", 1, 10, 1, c.strength)
            .slider("jag", "Zackigkeit (0 = glatt)", 0, 10, 1, c.jag)
            .toggle("biome", "Biom-Malen (Gras, Fels an Hängen, Schnee oben)", c.biome)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
          const { ridge } = await import("./terrain.js");
          ridge(ses, c);
        },
      },
      {
        text: "Lasso: Fläche innerhalb der Punkte auswählen",
        run: async () => {
          if (ses.pathPoints.length < 3) return err(ses.player, "Für das Lasso mindestens 3 Punkte setzen.");
          const r = await new Modal("Lasso-Auswahl")
            .slider("below", "Blöcke unter dem tiefsten Punkt", 0, 64, 1, 3)
            .slider("above", "Blöcke über dem höchsten Punkt", 0, 64, 1, 3)
            .toggle("solid", "Nur feste Blöcke auswählen", false)
            .dropdown("sel", "Auswahl-Modus", SEL_MODES, ses.s.selMode)
            .show(ses.player);
          if (!r) return;
          ses.s.selMode = r.sel;
          markDirty(ses);
          lassoSelect(ses, r.below, r.above, r.solid);
        },
      },
      {
        text: "Einstellungen",
        run: async () => {
          const c = ses.s.path;
          const r = await new Modal("Pfad")
            .slider("radius", "Dicke (Radius, 0 = 1 Block)", 0, 10, 1, c.radius)
            .toggle("smooth", "Weiche Kurve (statt gerader Linien)", c.smooth)
            .toggle("hollow", "Hohl (Röhre)", c.hollow)
            .toggle("flat", "Flach (Straße / Rampe statt Rohr)", c.flat)
            .toggle("support", "Rampe: Unterbau bis zum Boden auffüllen", c.support)
            .show(ses.player);
          if (!r) return;
          Object.assign(c, r);
          markDirty(ses);
        },
      },
      { text: "Block/Muster wählen", run: () => patternMenu(ses) },
      {
        text: "§cAlle Punkte löschen",
        run: () => {
          ses.pathPoints = [];
          msg(ses.player, "Pfadpunkte gelöscht.");
        },
      },
    ]);
  },
};

// ---------- Text ----------

/** Fertige Pixel-Art-Motive: [Name, Zeilen, Legende] */
export const PIXEL_TEMPLATES = /** @type {[string, string, string][]} */ ([
  ["Herz", ".rr.rr./rrrrrrr/rrrrrrr/.rrrrr./..rrr../...r...", "r=red_wool"],
  ["Creeper-Gesicht", "gggggggg/gggggggg/gbbggbbg/gbbggbbg/gggbbggg/ggbbbbgg/ggbbbbgg/ggbggbgg", "g=lime_wool, b=black_wool"],
  ["Schwert", "......ww/.....wsw/....wsw./.k.wsw../..kws.../..bk..../.b.k..../b......", "w=white_concrete, s=light_gray_concrete, k=brown_wool, b=dark_oak_planks"],
  ["Smiley", "..yyyy../.yyyyyy./yykyykyy/yyyyyyyy/ykyyyyky/yykkkkyy/.yyyyyy./..yyyy..", "y=yellow_wool, k=black_wool"],
  ["Stern", "....y..../....y..../...yyy.../yyyyyyyyy/.yyyyyyy./..yyyyy../..yy.yy../.yy...yy.", "y=gold_block"],
  ["Pfeil nach oben", "...r.../..rrr../.rrrrr./rrrrrrr/..rrr../..rrr../..rrr..", "r=red_concrete"],
  ["Haus", "....r..../...rrr.../..rrrrr../.rrrrrrr./rrrrrrrrr/.wwwwwww./.wbwwwgw./.wbwwwww./.wbwwwww.", "r=red_wool, w=white_concrete, b=brown_wool, g=light_blue_stained_glass"],
]);

/**
 * Legende „r=red_wool, w=white_wool“ einlesen.
 * @param {string} legend
 * @returns {Map<string, import("@minecraft/server").BlockPermutation>}
 */
export function parseLegend(legend) {
  const map = new Map();
  for (const part of legend.split(",")) {
    const m = part.trim().match(/^(.)\s*=\s*(.+)$/);
    if (!m) continue;
    map.set(m[1], picker(parsePattern(m[2]))());
  }
  return map;
}

/** Pixel-Art aus Zeichen-Zeilen am Blickziel setzen (wie Text: Wand oder Boden). @param {import("../core/state.js").Session} ses */
function pixelArt(ses) {
  const c = ses.s.text;
  let legend;
  try {
    legend = parseLegend(c.legend);
  } catch (e) {
    return err(ses.player, "Legende ungültig: " + e);
  }
  if (!legend.size) return err(ses.player, "Legende ist leer (Format: r=red_wool, w=white_wool).");
  const rows = c.pixel.split("/");
  const W = Math.max(...rows.map((r) => [...r].length));
  const H = rows.length;
  const t = targetOrAir(ses.player, ses.s);
  const f = cardinal(ses.player.getViewDirection(), true);
  const right = v(-f.z, 0, f.x);
  const S = Math.max(1, c.scale);
  const base = t.hit ? t.adjacent : t.pos;
  const wall = c.orient === "wall";
  const missing = new Set();
  runEdit(ses.player, { label: "Pixel-Art" }, function* (es) {
    const u0 = -Math.floor((W * S) / 2);
    for (let row = 0; row < H; row++) {
      const chars = [...rows[row]];
      for (let col = 0; col < chars.length; col++) {
        const ch = chars[col];
        if (ch === "." || ch === " ") continue;
        const perm = legend.get(ch);
        if (!perm) {
          missing.add(ch);
          continue;
        }
        for (let sx = 0; sx < S; sx++)
          for (let sy = 0; sy < S; sy++) {
            const u = u0 + col * S + sx;
            const w = (H - 1 - row) * S + sy;
            const p = wall ? v(base.x + right.x * u, base.y + w, base.z + right.z * u) : v(base.x + right.x * u + f.x * w, base.y, base.z + right.z * u + f.z * w);
            es.set(p.x, p.y, p.z, perm);
          }
      }
      yield;
    }
    if (missing.size) err(ses.player, "Zeichen ohne Legende übersprungen: " + [...missing].join(" "));
  });
}

/** @type {import("./registry.js").Tool} */
export const textTool = {
  id: "axiom:text",
  name: "Text",
  help: "Benutzen: Text aus Blöcken an das Blickziel schreiben. Schleichen+Benutzen: Text, Größe, Ausrichtung.",
  onUse(ses) {
    const c = ses.s.text;
    if (c.mode === "pixel") return pixelArt(ses);
    const t = targetOrAir(ses.player, ses.s);
    const f = cardinal(ses.player.getViewDirection(), true);
    const right = v(-f.z, 0, f.x);
    const chars = [...c.text.toUpperCase()];
    const S = Math.max(1, c.scale);
    const glyphW = 5 * S + c.spacing;
    const totalW = chars.length * glyphW - c.spacing;
    const pick = picker(ses.s.pattern);
    const base = t.hit ? t.adjacent : t.pos;
    const wall = c.orient === "wall";
    runEdit(ses.player, { label: "Text" }, function* (es) {
      let col0 = -Math.floor(totalW / 2);
      for (const ch of chars) {
        const g = FONT[ch] ?? FONT["?"];
        for (let row = 0; row < 7; row++)
          for (let col = 0; col < 5; col++) {
            if (g[row][col] !== "#") continue;
            for (let sx = 0; sx < S; sx++)
              for (let sy = 0; sy < S; sy++) {
                const u = col0 + col * S + sx; // nach rechts
                const w = (6 - row) * S + sy; // nach oben (Wand) bzw. vom Spieler weg (Boden)
                const p = wall
                  ? v(base.x + right.x * u, base.y + w, base.z + right.z * u)
                  : v(base.x + right.x * u + f.x * w, base.y, base.z + right.z * u + f.z * w);
                es.set(p.x, p.y, p.z, pick());
              }
          }
        col0 += glyphW;
        yield;
      }
    });
  },
  hud: (ses) => (ses.s.text.mode === "pixel" ? `Pixel-Art ${ses.s.text.pixel.split("/").length} Zeilen` : `„${ses.s.text.text}“`) + ` · Größe ${ses.s.text.scale} · ${ses.s.text.orient === "wall" ? "Wand" : "Boden"} · §e${formatPattern(ses.s.pattern)}`,
  async menu(ses) {
    const c = ses.s.text;
    const r = await new Modal("Text")
      .dropdown(
        "mode",
        "Was schreiben?",
        [
          ["text", "Text"],
          ["pixel", "Pixel-Art (Zeichen → Blöcke)"],
        ],
        c.mode
      )
      .text("text", "Text (A–Z, 0–9, ÄÖÜ, Satzzeichen)", "Hallo", c.text)
      .text("pixel", "Pixel-Art: Zeilen mit / trennen, Punkt = leer. z.B. rr.rr/rrrrr/.rrr./..r..", "rr.rr/rrrrr", c.pixel)
      .text("legend", "Pixel-Art: Zeichen=Block, Komma-getrennt. z.B. r=red_wool, w=white_wool", "r=red_wool", c.legend)
      .dropdown(
        "tpl",
        "Pixel-Art-Vorlage (überschreibt Zeilen & Legende)",
        [["", "Keine Vorlage"], ...PIXEL_TEMPLATES.map((t) => /** @type {[string,string]} */ ([t[0], t[0]]))],
        ""
      )
      .slider("scale", "Größe", 1, 8, 1, c.scale)
      .slider("spacing", "Abstand zwischen Buchstaben", 0, 4, 1, c.spacing)
      .dropdown(
        "orient",
        "Ausrichtung",
        [
          ["wall", "Senkrecht (Wand, zu dir gedreht)"],
          ["floor", "Flach auf dem Boden"],
        ],
        c.orient
      )
      .toggle("pat", "Danach Block/Muster wählen", false)
      .show(ses.player);
    if (!r) return;
    const tpl = PIXEL_TEMPLATES.find((t) => t[0] === r.tpl);
    if (tpl) {
      r.mode = "pixel";
      r.pixel = tpl[1];
      r.legend = tpl[2];
    }
    Object.assign(c, {
      mode: r.mode,
      text: String(r.text).slice(0, 64) || "AXIOM",
      pixel: String(r.pixel).slice(0, 2000),
      legend: String(r.legend).slice(0, 500),
      scale: r.scale,
      spacing: r.spacing,
      orient: r.orient,
    });
    markDirty(ses);
    if (r.pat) await patternMenu(ses);
  },
};
