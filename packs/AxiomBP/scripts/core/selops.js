// Operationen auf der Auswahl: Füllen, Ersetzen, Wände, Hohl, Überziehen, Natürlich, Glätten,
// Stapeln, Verschieben, Drehen, Spiegeln, Analysieren, Kopieren/Ausschneiden.
import { BlockPermutation } from "@minecraft/server";
import { fillBox, runEdit } from "./edit.js";
import { air, isSolidId, normId, parsePattern, picker, shortId, isAirId } from "./pattern.js";
import { selContains, selPositions, selSize, shiftSel, selDims, recomputeBounds, SET_LIMIT } from "./selection.js";
import { copySelection, freeClip, getClip, pasteClip, rotatedSize } from "./clipboard.js";
import { err, fmtNum, msg } from "./util.js";
import { v, vmax, vmin } from "./vec.js";
import { fbm } from "./noise.js";
import { brookGen, FLOWER_SETS, groundY, growMangrove, growPalm, MESA_BANDS, STAIR_DIRS, surfaceFor } from "../tools/terrain.js";
import { samplePath } from "../tools/path.js";

/** @param {import("./state.js").Session} ses */
function need(ses) {
  const sel = ses.sel;
  if (!sel) {
    err(ses.player, "Keine Auswahl – erst mit Box-, Magischer oder Pinsel-Auswahl etwas auswählen.");
    return null;
  }
  if (sel.dim !== ses.player.dimension.id) {
    err(ses.player, "Die Auswahl liegt in einer anderen Dimension.");
    return null;
  }
  return sel;
}

/**
 * Jede Position der Auswahl mit einer Funktion bearbeiten.
 * @param {import("./state.js").Session} ses
 * @param {string} label
 * @param {(es: import("./edit.js").EditSession, x:number, y:number, z:number) => void} fn
 * @param {{useMask?: boolean}} [o]
 */
function perBlock(ses, label, fn, o = {}) {
  const sel = need(ses);
  if (!sel) return;
  runEdit(ses.player, { label, region: { min: sel.min, max: sel.max }, useMask: o.useMask }, function* (es) {
    let n = 0;
    for (const p of selPositions(sel)) {
      fn(es, p.x, p.y, p.z);
      if (++n % 512 === 0) yield;
    }
  });
}

/** Füllen mit aktivem Muster (Quader + ein Block + keine Maske -> schneller Weg). @param {import("./state.js").Session} ses @param {import("./pattern.js").PatternEntry[]} [pattern] */
export function opFill(ses, pattern = ses.s.pattern, label = "Füllen") {
  const sel = need(ses);
  if (!sel) return;
  if (sel.kind === "box" && pattern.length === 1 && ses.s.mask.mode === "none") {
    const perm = picker(pattern)();
    runEdit(ses.player, { label, region: { min: sel.min, max: sel.max }, forceRegion: true }, function* (es) {
      es.count = yield* fillBox(es.dim, sel.min, sel.max, perm);
    });
    return;
  }
  const pick = picker(pattern);
  perBlock(ses, label, (es, x, y, z) => es.set(x, y, z, pick()));
}

/** @param {import("./state.js").Session} ses */
export function opClear(ses) {
  opFill(ses, [{ id: "minecraft:air", w: 1 }], "Leeren");
}

/** @param {import("./state.js").Session} ses @param {string[]} fromIds */
export function opReplace(ses, fromIds) {
  const set = new Set(fromIds);
  const pick = picker(ses.s.pattern);
  perBlock(
    ses,
    "Ersetzen",
    (es, x, y, z) => {
      const id = es.id(x, y, z);
      if (set.has(id)) es.set(x, y, z, pick());
    },
    { useMask: false }
  );
}

/** Außenhülle / Wände. @param {import("./state.js").Session} ses @param {"walls"|"outline"|"hollow"} kind */
export function opShell(ses, kind) {
  const sel = need(ses);
  if (!sel) return;
  const pick = picker(ses.s.pattern);
  const A = air();
  /** @param {number} x @param {number} y @param {number} z */
  const inside = (x, y, z) => selContains(sel, x, y, z);
  /** @param {number} x @param {number} y @param {number} z */
  const border = (x, y, z) => !inside(x + 1, y, z) || !inside(x - 1, y, z) || !inside(x, y, z + 1) || !inside(x, y, z - 1) || (kind !== "walls" && (!inside(x, y + 1, z) || !inside(x, y - 1, z)));
  const label = kind === "walls" ? "Wände" : kind === "outline" ? "Umriss" : "Aushöhlen";
  perBlock(ses, label, (es, x, y, z) => {
    const b = border(x, y, z);
    if (kind === "hollow") {
      if (!b) es.set(x, y, z, A);
    } else if (b) es.set(x, y, z, pick());
  });
}

/** Spaltenweise: oberster fester Block in der Auswahl. */
function* columns(/** @type {import("./selection.js").Selection} */ sel) {
  /** @type {Map<string, {x:number,z:number,ys:number[]}>} */
  const cols = new Map();
  for (const p of selPositions(sel)) {
    const k = p.x + "," + p.z;
    let c = cols.get(k);
    if (!c) cols.set(k, (c = { x: p.x, z: p.z, ys: [] }));
    c.ys.push(p.y);
  }
  for (const c of cols.values()) {
    c.ys.sort((a, b) => b - a);
    yield c;
  }
}

/** Oberfläche mit Muster überziehen. @param {import("./state.js").Session} ses @param {number} depth */
export function opOverlay(ses, depth) {
  const sel = need(ses);
  if (!sel) return;
  const pick = picker(ses.s.pattern);
  runEdit(ses.player, { label: "Überziehen", region: { min: sel.min, max: v(sel.max.x, sel.max.y + depth, sel.max.z) } }, function* (es) {
    let n = 0;
    for (const c of columns(sel)) {
      for (const y of c.ys) {
        const id = es.id(c.x, y, c.z);
        if (id && isSolidId(id)) {
          for (let d = 1; d <= depth; d++) es.set(c.x, y + d, c.z, pick());
          break;
        }
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/** Natürlich machen: Gras oben, 3 Erde, darunter Stein. @param {import("./state.js").Session} ses */
export function opNaturalize(ses) {
  const sel = need(ses);
  if (!sel) return;
  const G = BlockPermutation.resolve("minecraft:grass_block");
  const D = BlockPermutation.resolve("minecraft:dirt");
  const S = BlockPermutation.resolve("minecraft:stone");
  runEdit(ses.player, { label: "Natürlich machen", region: { min: sel.min, max: sel.max } }, function* (es) {
    let n = 0;
    for (const c of columns(sel)) {
      let depth = -1;
      for (const y of c.ys) {
        const id = es.id(c.x, y, c.z);
        if (!id || !isSolidId(id)) {
          depth = -1;
          continue;
        }
        depth++;
        es.set(c.x, y, c.z, depth === 0 ? G : depth <= 3 ? D : S);
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/** Höhen innerhalb der Auswahl glätten. @param {import("./state.js").Session} ses @param {number} iterations */
export function opSmooth(ses, iterations) {
  const sel = need(ses);
  if (!sel) return;
  runEdit(ses.player, { label: "Glätten", region: { min: sel.min, max: sel.max } }, function* (es) {
    /** @type {Map<string, {x:number,z:number,h:number,top:string,fill:string,ys:number[]}>} */
    const cols = new Map();
    for (const c of columns(sel)) {
      for (const y of c.ys) {
        const id = es.id(c.x, y, c.z);
        if (id && isSolidId(id)) {
          const below = es.id(c.x, y - 1, c.z);
          cols.set(c.x + "," + c.z, { x: c.x, z: c.z, h: y, top: id, fill: below && isSolidId(below) ? below : id, ys: c.ys });
          break;
        }
      }
      yield;
    }
    /** @type {Map<string, number>} */
    let hs = new Map([...cols].map(([k, c]) => [k, c.h]));
    for (let it = 0; it < iterations; it++) {
      /** @type {Map<string, number>} */
      const next = new Map();
      for (const [k, c] of cols) {
        let sum = 0;
        let cnt = 0;
        for (let dx = -2; dx <= 2; dx++)
          for (let dz = -2; dz <= 2; dz++) {
            const h = hs.get(c.x + dx + "," + (c.z + dz));
            if (h !== undefined) {
              sum += h;
              cnt++;
            }
          }
        next.set(k, sum / cnt);
      }
      hs = next;
      yield;
    }
    const A = air();
    /** @type {Map<string, BlockPermutation>} */
    const cache = new Map();
    const P = (/** @type {string} */ id) => cache.get(id) ?? cache.set(id, BlockPermutation.resolve(id)).get(id);
    let n = 0;
    for (const [k, c] of cols) {
      const target = Math.round(/** @type {number} */ (hs.get(k)));
      const lo = Math.min(...c.ys);
      const hi = Math.max(...c.ys);
      const tgt = Math.max(lo, Math.min(hi, target));
      if (tgt > c.h) {
        for (let y = c.h; y < tgt; y++) es.set(c.x, y, c.z, /** @type {BlockPermutation} */ (P(c.fill)));
        es.set(c.x, tgt, c.z, /** @type {BlockPermutation} */ (P(c.top)));
      } else if (tgt < c.h) {
        for (let y = c.h; y > tgt; y--) es.set(c.x, y, c.z, A);
        es.set(c.x, tgt, c.z, /** @type {BlockPermutation} */ (P(c.top)));
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Auswahl mehrfach in eine Richtung stapeln.
 * @param {import("./state.js").Session} ses
 * @param {{x:number,y:number,z:number}} dir Einheitsvektor
 * @param {number} count
 * @param {number} gap
 */
export function opStack(ses, dir, count, gap) {
  const sel = need(ses);
  if (!sel) return;
  const d = selDims(sel);
  const step = v(dir.x * (d.x + gap), dir.y * (d.y + gap), dir.z * (d.z + gap));
  const last = v(step.x * count, step.y * count, step.z * count);
  const min = vmin(sel.min, v(sel.min.x + last.x, sel.min.y + last.y, sel.min.z + last.z));
  const max = vmax(sel.max, v(sel.max.x + last.x, sel.max.y + last.y, sel.max.z + last.z));
  const player = ses.player;
  runEdit(player, { label: `Stapeln ×${count}`, region: { min, max }, forceRegion: true, useMask: false }, function* (es) {
    const clip = yield* copySelection(player, sel, false, true);
    try {
      for (let i = 1; i <= count; i++) {
        const o = v(sel.min.x + step.x * i, sel.min.y + step.y * i, sel.min.z + step.z * i);
        es.count += yield* pasteClip(player, clip, es.dim, o, { rotation: 0, mirror: "None", air: true, entities: false }, false);
      }
    } finally {
      freeClip(clip);
    }
  });
}

/**
 * Gespiegelte Kopie direkt neben die Auswahl setzen (z.B. zweiter Gebäudeflügel).
 * @param {import("./state.js").Session} ses
 * @param {{x:number,y:number,z:number}} dir horizontale Blickrichtung (Einheitsvektor)
 * @param {number} gap Abstand zwischen Original und Kopie
 */
export function opMirrorCopy(ses, dir, gap) {
  const sel = need(ses);
  if (!sel) return;
  if (dir.y !== 0) return err(ses.player, "Gespiegelte Kopie nur seitlich (nach Norden/Süden/Osten/Westen schauen).");
  const d = selDims(sel);
  const off = v(dir.x * (d.x + gap), 0, dir.z * (d.z + gap));
  const o = v(sel.min.x + off.x, sel.min.y, sel.min.z + off.z);
  const min = vmin(sel.min, o);
  const max = vmax(sel.max, v(o.x + d.x - 1, o.y + d.y - 1, o.z + d.z - 1));
  const mirror = dir.x !== 0 ? "X" : "Z";
  const player = ses.player;
  return runEdit(player, { label: "Gespiegelte Kopie", region: { min, max }, forceRegion: true, useMask: false }, function* (es) {
    const clip = yield* copySelection(player, sel, false, true);
    try {
      es.count += yield* pasteClip(player, clip, es.dim, o, { rotation: 0, mirror, air: sel.kind === "box", entities: false }, false);
    } finally {
      freeClip(clip);
    }
  });
}

/**
 * Array: Kopien mit frei wählbarem Versatz und optionaler Drehung pro Kopie (z.B. Wendeltreppen, Säulenreihen).
 * @param {import("./state.js").Session} ses
 * @param {{x:number,y:number,z:number}} off Versatz pro Kopie
 * @param {number} count
 * @param {number} rotStep Drehung pro Kopie in Grad (0/90/180/270)
 */
export function opArray(ses, off, count, rotStep) {
  const sel = need(ses);
  if (!sel) return;
  const size = selDims(sel);
  const cx = sel.min.x + (size.x - 1) / 2;
  const cz = sel.min.z + (size.z - 1) / 2;
  /** @type {{rot:number, min:{x:number,y:number,z:number}}[]} */
  const copies = [];
  let min = { ...sel.min };
  let max = { ...sel.max };
  for (let i = 1; i <= count; i++) {
    const rot = (rotStep * i) % 360;
    const rs = rotatedSize(size, rot);
    const m = v(Math.round(cx + off.x * i - (rs.x - 1) / 2), sel.min.y + off.y * i, Math.round(cz + off.z * i - (rs.z - 1) / 2));
    copies.push({ rot, min: m });
    min = vmin(min, m);
    max = vmax(max, v(m.x + rs.x - 1, m.y + rs.y - 1, m.z + rs.z - 1));
  }
  const player = ses.player;
  runEdit(player, { label: `Array ×${count}`, region: { min, max }, forceRegion: true, useMask: false }, function* (es) {
    const clip = yield* copySelection(player, sel, false, true);
    try {
      for (const c of copies) es.count += yield* pasteClip(player, clip, es.dim, c.min, { rotation: c.rot, mirror: "None", air: sel.kind === "box", entities: false }, false);
    } finally {
      freeClip(clip);
    }
  });
}

/**
 * Auswahl verschieben (Inhalt + Auswahl).
 * @param {import("./state.js").Session} ses
 * @param {{x:number,y:number,z:number}} dir Einheitsvektor
 * @param {number} dist
 */
export function opMove(ses, dir, dist) {
  const sel = need(ses);
  if (!sel) return;
  const off = v(dir.x * dist, dir.y * dist, dir.z * dist);
  const min = vmin(sel.min, v(sel.min.x + off.x, sel.min.y + off.y, sel.min.z + off.z));
  const max = vmax(sel.max, v(sel.max.x + off.x, sel.max.y + off.y, sel.max.z + off.z));
  const player = ses.player;
  runEdit(player, { label: "Verschieben", region: { min, max }, forceRegion: true, useMask: false }, function* (es) {
    const clip = yield* copySelection(player, sel, false, true);
    try {
      const A = air();
      let n = 0;
      for (const p of selPositions(sel)) {
        es.set(p.x, p.y, p.z, A);
        if (++n % 512 === 0) yield;
      }
      es.count += yield* pasteClip(player, clip, es.dim, v(sel.min.x + off.x, sel.min.y + off.y, sel.min.z + off.z), { rotation: 0, mirror: "None", air: sel.kind === "box", entities: false }, false);
    } finally {
      freeClip(clip);
    }
    ses.sel = shiftSel(sel, off);
  });
}

/**
 * Auswahl an Ort und Stelle drehen/spiegeln.
 * @param {import("./state.js").Session} ses
 * @param {number} rotation
 * @param {string} mirror
 */
export function opTransform(ses, rotation, mirror) {
  const sel = need(ses);
  if (!sel) return;
  const size = selDims(sel);
  const rs = rotatedSize(size, rotation);
  const cx = sel.min.x + (size.x - 1) / 2;
  const cz = sel.min.z + (size.z - 1) / 2;
  const nmin = v(Math.round(cx - (rs.x - 1) / 2), sel.min.y, Math.round(cz - (rs.z - 1) / 2));
  const nmax = v(nmin.x + rs.x - 1, sel.max.y, nmin.z + rs.z - 1);
  const player = ses.player;
  runEdit(player, { label: rotation ? `Drehen ${rotation}°` : "Spiegeln", region: { min: vmin(sel.min, nmin), max: vmax(sel.max, nmax) }, forceRegion: true, useMask: false }, function* (es) {
    const clip = yield* copySelection(player, sel, false, true);
    try {
      const A = air();
      let n = 0;
      for (const p of selPositions(sel)) {
        es.set(p.x, p.y, p.z, A);
        if (++n % 512 === 0) yield;
      }
      es.count += yield* pasteClip(player, clip, es.dim, nmin, { rotation, mirror, air: sel.kind === "box", entities: false }, false);
    } finally {
      freeClip(clip);
    }
    ses.sel = { kind: "box", dim: sel.dim, min: nmin, max: nmax };
  });
}

/** Blöcke zählen. @param {import("./state.js").Session} ses */
export function opAnalyze(ses) {
  const sel = need(ses);
  if (!sel) return;
  const player = ses.player;
  runEdit(player, { label: "Analyse", quiet: true }, function* (es) {
    /** @type {Map<string, number>} */
    const cnt = new Map();
    let n = 0;
    for (const p of selPositions(sel)) {
      const id = es.id(p.x, p.y, p.z);
      if (id) cnt.set(id, (cnt.get(id) ?? 0) + 1);
      if (++n % 1024 === 0) yield;
    }
    const total = selSize(sel);
    const rows = [...cnt.entries()].sort((a, b) => b[1] - a[1]);
    const solid = rows.filter(([id]) => !isAirId(id)).reduce((a, [, c]) => a + c, 0);
    let text = `§dAnalyse§r: ${fmtNum(total)} Positionen, ${fmtNum(solid)} Blöcke (ohne Luft), ${rows.length} Sorten\n`;
    for (const [id, c] of rows.slice(0, 15)) text += `  §e${shortId(id)}§r: ${fmtNum(c)} (${((c / total) * 100).toFixed(1)}%)\n`;
    if (rows.length > 15) text += `  §7… und ${rows.length - 15} weitere`;
    player.sendMessage(text);
  });
}

/**
 * Eingeschlossene Hohlräume füllen: Luft, die nicht mit dem Rand der Auswahl verbunden ist.
 * @param {import("./state.js").Session} ses
 */
export function opFillEnclosed(ses) {
  const sel = need(ses);
  if (!sel) return;
  const pick = picker(ses.s.pattern);
  const { min, max } = sel;
  runEdit(ses.player, { label: "Hohlräume füllen", region: { min, max } }, function* (es) {
    /** @param {number} x @param {number} y @param {number} z */
    const open = (x, y, z) => {
      if (!selContains(sel, x, y, z)) return false;
      const id = es.id(x, y, z);
      return !!id && !isSolidId(id);
    };
    const outside = new Set();
    /** @type {[number,number,number][]} */
    const queue = [];
    // Startpunkte: offene Positionen am Rand der Auswahl
    for (const p of selPositions(sel)) {
      const edge =
        !selContains(sel, p.x + 1, p.y, p.z) || !selContains(sel, p.x - 1, p.y, p.z) || !selContains(sel, p.x, p.y + 1, p.z) ||
        !selContains(sel, p.x, p.y - 1, p.z) || !selContains(sel, p.x, p.y, p.z + 1) || !selContains(sel, p.x, p.y, p.z - 1);
      if (edge && open(p.x, p.y, p.z)) {
        const k = p.x + "," + p.y + "," + p.z;
        if (!outside.has(k)) {
          outside.add(k);
          queue.push([p.x, p.y, p.z]);
        }
      }
    }
    yield;
    let qi = 0;
    const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    while (qi < queue.length) {
      const [x, y, z] = queue[qi++];
      for (const [dx, dy, dz] of D) {
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        const k = nx + "," + ny + "," + nz;
        if (outside.has(k) || !open(nx, ny, nz)) continue;
        outside.add(k);
        queue.push([nx, ny, nz]);
      }
      if (qi % 512 === 0) yield;
    }
    let n = 0;
    for (const p of selPositions(sel)) {
      if (!outside.has(p.x + "," + p.y + "," + p.z) && open(p.x, p.y, p.z)) es.set(p.x, p.y, p.z, pick());
      if (++n % 512 === 0) yield;
    }
  });
}

const WATERISH = /^minecraft:(water|flowing_water|seagrass|tall_seagrass|kelp|kelp_plant|bubble_column)$/;

/** Wasser (inkl. Seegras/Seetang) in der Auswahl entfernen. @param {import("./state.js").Session} ses */
export function opDrain(ses) {
  const A = air();
  perBlock(
    ses,
    "Wasser ablassen",
    (es, x, y, z) => {
      if (WATERISH.test(es.id(x, y, z))) es.set(x, y, z, A);
    },
    { useMask: false }
  );
}

/** Luft in der Auswahl mit Wasser füllen. @param {import("./state.js").Session} ses */
export function opFlood(ses) {
  const W = BlockPermutation.resolve("minecraft:water");
  perBlock(
    ses,
    "Mit Wasser füllen",
    (es, x, y, z) => {
      const id = es.id(x, y, z);
      if (id && !isSolidId(id) && !WATERISH.test(id)) es.set(x, y, z, W);
    },
    { useMask: false }
  );
}

/**
 * Auswahl in 3D vergrößern (+n) oder verkleinern (-n).
 * @param {import("./state.js").Session} ses
 * @param {number} n
 */
export function selGrow(ses, n) {
  const sel = need(ses);
  if (!sel) return;
  if (sel.kind === "box") {
    const d = selDims(sel);
    if (n < 0 && (d.x <= -2 * n || d.y <= -2 * n || d.z <= -2 * n)) return err(ses.player, "Auswahl ist dafür zu klein.");
    ses.sel = { kind: "box", dim: sel.dim, min: v(sel.min.x - n, sel.min.y - n, sel.min.z - n), max: v(sel.max.x + n, sel.max.y + n, sel.max.z + n) };
    msg(ses.player, `Auswahl: ${fmtNum(selSize(ses.sel))} Blöcke`);
    return;
  }
  let keys = new Set(sel.keys);
  const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let i = 0; i < Math.abs(n); i++) {
    const next = new Set(n > 0 ? keys : []);
    for (const k of keys) {
      const [x, y, z] = k.split(",").map(Number);
      if (n > 0) {
        for (const [dx, dy, dz] of D) next.add(`${x + dx},${y + dy},${z + dz}`);
      } else if (D.every(([dx, dy, dz]) => keys.has(`${x + dx},${y + dy},${z + dz}`))) next.add(k);
    }
    if (next.size > SET_LIMIT) return err(ses.player, "Auswahl würde zu groß.");
    keys = next;
  }
  if (!keys.size) return err(ses.player, "Auswahl wäre danach leer.");
  /** @type {import("./selection.js").SetSel} */
  const out = { kind: "set", dim: sel.dim, keys, min: sel.min, max: sel.max };
  recomputeBounds(out);
  ses.sel = out;
  msg(ses.player, `Auswahl: ${fmtNum(keys.size)} Blöcke`);
}

/** Auswahl auf die Oberfläche begrenzen (feste Blöcke mit Luft darüber). @param {import("./state.js").Session} ses */
export function selSurface(ses) {
  const sel = need(ses);
  if (!sel) return;
  const dim = ses.player.dimension;
  const keys = new Set();
  let n = 0;
  for (const p of selPositions(sel)) {
    if (++n > 4000000) break;
    try {
      const b = dim.getBlock(p);
      const up = dim.getBlock({ x: p.x, y: p.y + 1, z: p.z });
      if (b && up && isSolidId(b.typeId) && !isSolidId(up.typeId)) keys.add(`${p.x},${p.y},${p.z}`);
    } catch {}
    if (keys.size > SET_LIMIT) return err(ses.player, "Zu viele Oberflächenblöcke.");
  }
  if (!keys.size) return err(ses.player, "Keine Oberfläche in der Auswahl gefunden.");
  /** @type {import("./selection.js").SetSel} */
  const out = { kind: "set", dim: sel.dim, keys, min: sel.min, max: sel.max };
  recomputeBounds(out);
  ses.sel = out;
  msg(ses.player, `Oberfläche: ${fmtNum(keys.size)} Blöcke ausgewählt`);
}

/**
 * Zwischenablage (z.B. geladene Baum-Blaupause) zufällig auf der Oberfläche der Auswahl verteilen.
 * @param {import("./state.js").Session} ses
 * @param {{count:number, spacing:number, rotate:boolean}} o
 */
export function opScatterClip(ses, o) {
  const sel = need(ses);
  if (!sel) return;
  const player = ses.player;
  const clip = getClip(player);
  if (!clip) return err(player, "Zwischenablage ist leer – erst eine Blaupause laden oder etwas kopieren.");
  const dim = player.dimension;
  // Oberflächenpunkte (oberster fester Block je Spalte mit Luft darüber) sammeln
  /** @type {{x:number,y:number,z:number}[]} */
  const spots = [];
  /** @type {Map<string, number>} */
  const top = new Map();
  for (const p of selPositions(sel)) {
    const k = p.x + "," + p.z;
    if ((top.get(k) ?? -Infinity) >= p.y) continue;
    try {
      const b = dim.getBlock(p);
      const up = dim.getBlock({ x: p.x, y: p.y + 1, z: p.z });
      if (b && up && isSolidId(b.typeId) && !isSolidId(up.typeId)) top.set(k, p.y);
    } catch {}
  }
  for (const [k, y] of top) {
    const [x, z] = k.split(",").map(Number);
    spots.push({ x, y, z });
  }
  if (!spots.length) return err(player, "Keine Oberfläche in der Auswahl gefunden.");
  // Zufällig wählen mit Mindestabstand
  /** @type {{x:number,y:number,z:number, rot:number}[]} */
  const chosen = [];
  for (let tries = 0; tries < o.count * 30 && chosen.length < o.count; tries++) {
    const s = spots[Math.floor(Math.random() * spots.length)];
    if (chosen.some((c) => (c.x - s.x) ** 2 + (c.z - s.z) ** 2 < o.spacing * o.spacing)) continue;
    chosen.push({ ...s, rot: o.rotate ? [0, 90, 180, 270][Math.floor(Math.random() * 4)] : 0 });
  }
  const R = Math.max(clip.size.x, clip.size.z);
  const min = v(sel.min.x - R, sel.min.y, sel.min.z - R);
  const max = v(sel.max.x + R, sel.max.y + clip.size.y + 1, sel.max.z + R);
  runEdit(player, { label: `Streuen ×${chosen.length}`, region: { min, max }, forceRegion: true, useMask: false }, function* (es) {
    for (const c of chosen) {
      const rs = rotatedSize(clip.size, c.rot);
      const origin = v(c.x - Math.floor(rs.x / 2), c.y + 1, c.z - Math.floor(rs.z / 2));
      es.count += yield* pasteClip(player, clip, es.dim, origin, { rotation: c.rot, mirror: "None", air: false, entities: false }, false);
    }
  });
}

/**
 * Verlauf in der Auswahl: Muster 1 → Muster 2 entlang einer Achse, mit zufällig gemischter Übergangszone.
 * Ersetzt nur feste Blöcke.
 * @param {import("./state.js").Session} ses
 * @param {{axis:string, blend:number, reverse:boolean}} o
 */
export function opGradient(ses, o) {
  const sel = need(ses);
  if (!sel) return;
  const p1 = picker(ses.s.pattern);
  const p2 = picker(ses.s.pattern2);
  const ax = /** @type {"x"|"y"|"z"} */ (o.axis);
  const lo = sel.min[ax];
  const hi = sel.max[ax];
  const span = Math.max(1, hi - lo);
  perBlock(ses, "Verlauf", (es, x, y, z) => {
    const id = es.id(x, y, z);
    if (!id || !isSolidId(id)) return;
    let f = (({ x, y, z })[ax] - lo) / span;
    if (o.reverse) f = 1 - f;
    // Übergangszone: je größer „blend", desto breiter die Mischung um die Mitte
    const width = Math.min(1, o.blend / 10);
    const pr = width <= 0 ? (f >= 0.5 ? 1 : 0) : Math.max(0, Math.min(1, (f - 0.5) / width + 0.5));
    es.set(x, y, z, Math.random() < pr ? p2() : p1());
  });
}

/**
 * Auswahl ausdünnen: zufällig X % der festen Blöcke entfernen (oder durch das Muster ersetzen).
 * @param {import("./state.js").Session} ses
 * @param {{percent:number, replace:boolean}} o
 */
export function opThin(ses, o) {
  const A = air();
  const pick = picker(ses.s.pattern);
  perBlock(ses, "Ausdünnen", (es, x, y, z) => {
    const id = es.id(x, y, z);
    if (!id || !isSolidId(id) || Math.random() * 100 >= o.percent) return;
    es.set(x, y, z, o.replace ? pick() : A);
  });
}

/**
 * Landschaft in der Auswahl erzeugen: Höhen aus fraktalem Rauschen, Oberfläche passend (Gras, Fels an Hängen,
 * Sand am Wasser, Schnee oben), Wasser bis zur Meereshöhe. Die Auswahl wird komplett neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{scale:number, relief:number, sea:number, octaves:number}} o
 * @param {number} [seed] Zufallsversatz (fest für Tests)
 */
export function opLandscape(ses, o, seed = Math.random() * 1000) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  const seaY = o.sea > 0 ? min.y + Math.round(((sy - 1) * o.sea) / 100) : -Infinity;
  const snowY = min.y + Math.round((sy - 1) * 0.85);
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const n = fbm((x + seed) / o.scale, 0.37, (z + seed * 0.7) / o.scale, o.octaves);
      const t = Math.pow(Math.min(1, Math.max(0, 0.5 + n * 0.9)), 1.2);
      H.set(x + "," + z, min.y + Math.round(t * (sy - 1) * (o.relief / 100)));
    }
  writeTerrain(ses, sel, H, seaY, snowY, "Landschaft");
}

/**
 * Höhenkarte in die Auswahl schreiben: Boden mit passender Oberfläche, darüber Wasser bis zur Meereshöhe, sonst Luft.
 * @param {import("./state.js").Session} ses
 * @param {import("./selection.js").Selection} sel
 * @param {Map<string, number>} H Bodenhöhe je Spalte
 * @param {number} seaY @param {number} snowY @param {string} label
 * @param {(es: import("./edit.js").EditSession) => Generator<any, void, any>} [after] zusätzliche Arbeit im selben Schritt
 */
function writeTerrain(ses, sel, H, seaY, snowY, label, after) {
  const { min, max } = sel;
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const W = P("minecraft:water");
  const A = air();
  runEdit(ses.player, { label, region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = /** @type {number} */ (H.get(x + "," + z));
        let slope = 0;
        let wet = h <= seaY + 1;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nh = H.get(x + dx + "," + (z + dz));
          if (nh === undefined) continue;
          slope = Math.max(slope, Math.abs(nh - h));
          if (nh < seaY) wet = wet || h <= seaY + 2;
        }
        let sf = surfaceFor(slope, wet, h, snowY, x, z);
        if (h < seaY) sf = h < seaY - 3 ? { top: "minecraft:gravel", sub: "minecraft:dirt" } : { top: "minecraft:sand", sub: "minecraft:sand" };
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          if (y > h) es.set(x, y, z, y <= seaY ? W : A);
          else if (y === h) es.set(x, y, z, P(sf.top));
          else es.set(x, y, z, P(h - y <= 3 ? sf.sub : "minecraft:stone"));
        }
      }
      yield;
    }
    if (after) yield* after(es);
  });
}

/**
 * Sandbank in der Auswahl: Meer mit einer flachen, unregelmäßigen Sandinsel – Sand über Sandstein, flaches Wasser
 * rundherum mit Seegras, auf der Insel tote Büsche, Zuckerrohr am Wasser und angespültes Treibholz.
 * Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{size:number, wood:number}} o size = Inselgröße in %, wood = Treibholz-Stücke
 * @param {() => number} [rand]
 */
export function opSandbar(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 6) return err(ses.player, "Die Auswahl ist zu flach – mindestens 6 Blöcke hoch.");
  const seaY = min.y + Math.max(3, Math.round((sy - 1) * 0.5));
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const rx = (sx / 2) * (o.size / 100);
  const rz = (sz / 2) * (o.size / 100) * 0.6;
  const seed = rand() * 1000;
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const wob = 1 + fbm(x / 7 + seed, 0.3, z / 7, 2) * 0.35;
      const q = Math.hypot((x - cx) / Math.max(1, rx), (z - cz) / Math.max(1, rz)) / wob;
      const h = q < 1 ? seaY + 1 + (q < 0.45 ? 1 : 0) : Math.round(seaY - 1 - Math.min(3, (q - 1) * 4));
      H.set(x + "," + z, Math.max(min.y + 1, h));
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) cache.set(k, (p = BlockPermutation.resolve(id, st)));
    return p;
  };
  const A = air();
  const W = P("minecraft:water");
  runEdit(ses.player, { label: "Sandbank", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = /** @type {number} */ (H.get(x + "," + z));
        const shore = h > seaY && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => (H.get(x + dx + "," + (z + dz)) ?? seaY) <= seaY);
        const r = rand();
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < h) b = P(h - y <= 2 ? "minecraft:sand" : "minecraft:sandstone");
          else if (y === h) b = P(h < seaY - 2 ? "minecraft:gravel" : "minecraft:sand");
          else if (y <= seaY) b = y === h + 1 && r < 0.2 && h < seaY - 1 ? P("minecraft:seagrass") : W;
          else if (y === h + 1 && h > seaY) {
            if (shore && r < 0.25) b = P("minecraft:reeds");
            else if (r < 0.06) b = P("minecraft:deadbush");
          }
          es.set(x, y, z, b);
        }
      }
      yield;
    }
    // Treibholz: liegende Stämme am Strand
    for (let i = 0; i < Math.max(0, Math.min(12, o.wood)); i++) {
      const alongX = rand() < 0.5;
      const len = 2 + Math.floor(rand() * 3);
      const x0 = Math.round(cx + (rand() - 0.5) * rx * 1.4);
      const z0 = Math.round(cz + (rand() - 0.5) * rz * 1.4);
      for (let k = 0; k < len; k++) {
        const x = x0 + (alongX ? k : 0);
        const z = z0 + (alongX ? 0 : k);
        const h = H.get(x + "," + z);
        if (h === undefined || h <= seaY || !selContains(sel, x, h + 1, z)) continue;
        es.set(x, h + 1, z, P("minecraft:stripped_oak_log", { pillar_axis: alongX ? "x" : "z" }));
      }
    }
  });
}

/**
 * Heidelandschaft in der Auswahl: sanfte Hügel mit Gras, Podsol und grober Erde, große Flecken lila Heidekraut
 * (Zierlauch), Farn und Gras, dazu einzelne Findlinge aus Stein und kleine Wacholderbüsche. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{flowers:number, boulders:number}} o flowers = Heidekraut in %, boulders = Anzahl Findlinge
 * @param {() => number} [rand]
 */
export function opHeath(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 8) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 8 Blöcke hoch.");
  const seed = rand() * 1000;
  const base = min.y + Math.max(2, Math.round((sy - 1) * 0.35));
  const relief = Math.min(4, max.y - 3 - base);
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++) for (let z = min.z; z <= max.z; z++) H.set(x + "," + z, Math.round(base + relief * (0.5 + fbm(x / 16 + seed, 0.6, z / 16, 2) * 0.6)));
  const thr = o.flowers <= 0 ? Infinity : 0.45 - (Math.min(100, o.flowers) / 100) * 0.9;
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) cache.set(k, (p = BlockPermutation.resolve(id, st)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Heidelandschaft", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = /** @type {number} */ (H.get(x + "," + z));
        const n = fbm(x / 6 + seed, 2.6, z / 6, 2);
        const heather = n > thr;
        const g = fbm(x / 4 + seed, 4.1, z / 4, 1);
        const top = g > 0.4 ? "minecraft:coarse_dirt" : g < -0.35 ? "minecraft:podzol" : "minecraft:grass_block";
        const r = rand();
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < h) b = P(h - y <= 3 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === h) b = P(top);
          else if (y === h + 1) {
            if (heather && r < 0.7) b = P("minecraft:allium");
            else if (r < 0.15) b = P("minecraft:fern");
            else if (r < 0.4) b = P("minecraft:short_grass");
          }
          es.set(x, y, z, b);
        }
      }
      yield;
    }
    const leaves = P("minecraft:spruce_leaves", { persistent_bit: true });
    const log = P("minecraft:spruce_log");
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
      if (selContains(sel, x, y, z)) es.set(x, y, z, b);
    };
    // Findlinge: kleine runde Felsbrocken, halb im Boden
    for (let i = 0; i < Math.max(0, Math.min(20, o.boulders)); i++) {
      const cx = Math.round(min.x + 2 + rand() * (sx - 5));
      const cz = Math.round(min.z + 2 + rand() * (sz - 5));
      const g = /** @type {number} */ (H.get(cx + "," + cz));
      const r = 1 + rand() * 1.2;
      for (let dx = -2; dx <= 2; dx++)
        for (let dy = -1; dy <= 2; dy++)
          for (let dz = -2; dz <= 2; dz++)
            if (dx * dx + dy * dy * 1.4 + dz * dz <= r * r) put(cx + dx, g + dy, cz + dz, P(rand() < 0.3 ? "minecraft:mossy_cobblestone" : rand() < 0.5 ? "minecraft:andesite" : "minecraft:stone"));
      yield;
    }
    // Wacholderbüsche
    const bushes = Math.round((sx * sz) / 120);
    for (let i = 0; i < bushes; i++) {
      const x = Math.round(min.x + 1 + rand() * (sx - 3));
      const z = Math.round(min.z + 1 + rand() * (sz - 3));
      const g = /** @type {number} */ (H.get(x + "," + z));
      if (g + 3 > max.y) continue;
      if (rand() < 0.5) {
        put(x, g + 1, z, log);
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + ox, g + 1, z + oz, leaves);
        put(x, g + 2, z, leaves);
      } else put(x, g + 1, z, leaves);
    }
  });
}

/**
 * Sinterterrassen in der Auswahl (wie in Pamukkale): ein weißer Kalkhang aus Calcit, der in Blickrichtung Stufe um
 * Stufe abfällt. Jede Stufe ist ein flaches Wasserbecken, eingefasst von einem geschwungenen Kalkrand, über den es
 * scheinbar ins nächste Becken überläuft. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{step:number}} o step = Höhe jeder Stufe
 * @param {{x:number, z:number}} dir Blickrichtung (bergab)
 * @param {() => number} [rand]
 */
export function opTravertine(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  const step = Math.max(1, Math.min(3, o.step));
  if (sy < step * 2 + 3) return err(ses.player, "Die Auswahl ist zu niedrig für mehrere Stufen.");
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const sgn = (alongX ? dir.x : dir.z) >= 0 ? 1 : -1;
  const [u0, u1] = alongX ? [min.x, max.x] : [min.z, max.z];
  const [w0, w1] = alongX ? [min.z, max.z] : [min.x, max.x];
  const top = max.y - 2;
  const nTer = Math.max(2, Math.floor((top - min.y - 1) / step));
  const len = Math.max(3, Math.ceil((u1 - u0 + 1) / nTer));
  const seed = rand() * 1000;
  /** Stufe je Spalte (0 = oben). @param {number} a @param {number} b */
  const terrace = (a, b) => {
    const u = sgn > 0 ? a - u0 : u1 - a;
    const lip = Math.round(fbm(b / 4 + seed, 0.5, Math.floor(u / len), 2) * len * 0.5);
    return Math.max(0, Math.min(nTer - 1, Math.floor((u + lip) / len)));
  };
  const calcite = BlockPermutation.resolve("minecraft:calcite");
  const W = BlockPermutation.resolve("minecraft:water");
  const A = air();
  runEdit(ses.player, { label: "Sinterterrassen", region: { min, max } }, function* (es) {
    for (let a = u0; a <= u1; a++) {
      for (let b = w0; b <= w1; b++) {
        const k = terrace(a, b);
        const T = top - k * step; // Boden des Beckens
        const next = a + sgn <= u1 && a + sgn >= u0 ? terrace(a + sgn, b) : k + 1;
        const prevSide = [b - 1, b + 1].some((bb) => bb < w0 || bb > w1 || terrace(a, bb) > k);
        const rim = next > k || prevSide || b === w0 || b === w1 || (sgn > 0 ? a === u0 : a === u1);
        const x = alongX ? a : b;
        const z = alongX ? b : a;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let blk = A;
          if (y <= T) blk = calcite;
          else if (y === T + 1) blk = rim ? calcite : W;
          es.set(x, y, z, blk);
        }
      }
      yield;
    }
  });
}

/**
 * Abstand zur nächsten Grenze in einem zufälligen Vieleck-Muster (Voronoi): klein = auf einer Grenzlinie.
 * Für Frostmuster, Salzkrusten u.ä. @param {number} x @param {number} z @param {number} cell Größe der Vielecke @param {number} seed
 */
function voronoiBorder(x, z, cell, seed) {
  const site = (/** @type {number} */ i, /** @type {number} */ j) => {
    let h = (i * 374761393 + j * 668265263 + Math.floor(seed) * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const a = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    const b = (((h * 31) ^ (h >>> 7)) >>> 0) / 4294967296;
    return { x: (i + 0.2 + a * 0.6) * cell, z: (j + 0.2 + b * 0.6) * cell };
  };
  const i0 = Math.floor(x / cell);
  const j0 = Math.floor(z / cell);
  let d1 = Infinity;
  let d2 = Infinity;
  for (let i = i0 - 1; i <= i0 + 1; i++)
    for (let j = j0 - 1; j <= j0 + 1; j++) {
      const p = site(i, j);
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < d1) ((d2 = d1), (d1 = d));
      else if (d < d2) d2 = d;
    }
  return d2 - d1;
}

/**
 * Kleiner Laubbaum (Stamm + runde Krone aus dauerhaften Blättern) für Landschaften in der Auswahl.
 * @param {import("./edit.js").EditSession} es @param {import("./selection.js").Selection} sel
 * @param {number} x @param {number} y Boden @param {number} z @param {string} kind Holzart @param {number} h Stammhöhe
 */
function smallTree(es, sel, x, y, z, kind, h) {
  const log = BlockPermutation.resolve(`minecraft:${kind}_log`);
  const leaves = BlockPermutation.resolve(`minecraft:${kind}_leaves`, { persistent_bit: true });
  for (let k = 1; k <= h; k++) if (selContains(sel, x, y + k, z)) es.set(x, y + k, z, log);
  for (let dx = -2; dx <= 2; dx++)
    for (let dz = -2; dz <= 2; dz++)
      for (let dy = -1; dy <= 1; dy++) {
        if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy) * 2 > 3) continue;
        const px = x + dx;
        const py = y + h + dy;
        const pz = z + dz;
        if (!selContains(sel, px, py, pz)) continue;
        if (es.id(px, py, pz) === "minecraft:air") es.set(px, py, pz, leaves);
      }
}

/**
 * Weinberg: der Hang in der Auswahl wird zu Terrassen (Stufenhöhe einstellbar) mit Trockenmauern aus Bruchstein an
 * den Kanten. Auf den Terrassen stehen Rebenreihen quer zum Hang (in Blickrichtung geht es bergauf oder bergab):
 * Zaunpfosten mit Blättern, dazwischen Wege aus grober Erde.
 * @param {import("./state.js").Session} ses
 * @param {{step:number}} o step = Stufenhöhe
 * @param {{x:number, z:number}} dir Blickrichtung (quer zu den Reihen)
 */
export function opVineyard(ses, o, dir) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const step = Math.max(1, Math.min(4, o.step));
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  /** @type {Map<string, number>} */
  const T = new Map();
  runEdit(ses.player, { label: "Weinberg", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) T.set(x + "," + z, min.y + Math.floor((g - min.y) / step) * step);
      }
    yield;
    const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => BlockPermutation.resolve(id, st);
    const A = air();
    const fence = P("minecraft:oak_fence");
    const vine = P("minecraft:oak_leaves", { persistent_bit: true });
    let n = 0;
    for (const [k, t] of T) {
      const [x, z] = k.split(",").map(Number);
      const lower = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => {
        const nt = T.get(x + ox + "," + (z + oz));
        return nt !== undefined && nt < t;
      });
      for (let y = max.y; y > t; y--) if (selContains(sel, x, y, z)) es.set(x, y, z, A);
      if (lower) {
        // Trockenmauer an der Terrassenkante
        for (let y = t - step + 1; y <= t; y++) if (selContains(sel, x, y, z)) es.set(x, y, z, P(hashCell(x, y, z) < 0.3 ? "minecraft:mossy_cobblestone" : "minecraft:cobblestone"));
        continue;
      }
      const u = alongX ? x : z;
      const w = alongX ? z : x;
      const row = ((u - (alongX ? min.x : min.z)) % 3 + 3) % 3 === 1;
      es.set(x, t, z, P(row ? "minecraft:grass_block" : "minecraft:coarse_dirt"));
      if (row && t + 2 <= max.y) {
        es.set(x, t + 1, z, w % 4 === 0 ? fence : vine);
        es.set(x, t + 2, z, vine);
      }
      if (++n % 128 === 0) yield;
    }
  });
}

/**
 * Waldlichtung in der Auswahl: auf dem vorhandenen Boden wächst ein dichter Wald (Eichen, Birken, ein paar Fichten)
 * mit Farnen, Pilzen und Podsol am Boden. In der Mitte bleibt eine runde, leicht ausgefranste Lichtung mit Gras und
 * Blumen, am Rand der Lichtung stehen Pilze, in der Mitte liegt ein kleiner Teich mit Seerosen.
 * @param {import("./state.js").Session} ses
 * @param {{clearing:number, pond:number, density:number}} o clearing = Lichtung in % der Auswahl, pond = Teich-Radius (0 = kein Teich), density = Walddichte in %
 * @param {() => number} [rand]
 */
export function opForestClearing(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (sx < 12 || sz < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const R = (Math.min(sx, sz) / 2) * Math.max(0.15, Math.min(0.85, o.clearing / 100));
  const Pr = Math.max(0, Math.min(Math.floor(R) - 2, o.pond));
  const seed = rand() * 6.28;
  const edge = (/** @type {number} */ x, /** @type {number} */ z) => R * (0.85 + 0.15 * Math.sin(3 * Math.atan2(z - cz, x - cx) + seed));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const FLOWERS = ["minecraft:poppy", "minecraft:dandelion", "minecraft:oxeye_daisy", "minecraft:azure_bluet", "minecraft:cornflower"];
  runEdit(ses.player, { label: "Waldlichtung", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null && g < max.y) G.set(x + "," + z, g);
      }
    yield;
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
      if (selContains(sel, x, y, z)) es.set(x, y, z, b);
    };
    const free = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => es.id(x, y, z) === "minecraft:air";
    // Teich in der Mitte: Wasserspiegel = tiefster Boden im Teichbereich, Ufer ringsum dicht
    if (Pr > 0) {
      let level = Infinity;
      for (const [k, g] of G) {
        const [x, z] = k.split(",").map(Number);
        if (Math.hypot(x - cx, z - cz) <= Pr + 1) level = Math.min(level, g);
      }
      if (level < Infinity && level - 2 > min.y) {
        for (const [k, g] of G) {
          const [x, z] = k.split(",").map(Number);
          const d = Math.hypot(x - cx, z - cz);
          if (d <= Pr) {
            const depth = d < Pr - 1 ? 2 : 1;
            for (let y = g; y > level; y--) put(x, y, z, A);
            for (let y = level - depth + 1; y <= level; y++) put(x, y, z, P("minecraft:water"));
            put(x, level - depth, z, P(rand() < 0.5 ? "minecraft:clay" : "minecraft:dirt"));
            if (d < Pr - 1 && rand() < 0.12) put(x, level + 1, z, P("minecraft:waterlily"));
            G.set(k, -Infinity); // Teich: nichts darauf pflanzen
          } else if (d <= Pr + 1.5) {
            // Ufer: Boden auf Wasserhöhe abtragen bzw. auffüllen, damit nichts ausläuft
            for (let y = g; y > level; y--) put(x, y, z, A);
            for (let y = g + 1; y < level; y++) put(x, y, z, P("minecraft:dirt"));
            put(x, level, z, P("minecraft:grass_block"));
            if (level - 1 > g) put(x, level - 1, z, P("minecraft:dirt"));
            G.set(k, level);
          }
        }
      }
      yield;
    }
    // Boden: Lichtung mit Gras und Blumen, Wald mit Podsol, Farnen und Pilzen
    let n = 0;
    for (const [k, g] of G) {
      if (g === -Infinity) continue;
      const [x, z] = k.split(",").map(Number);
      const d = Math.hypot(x - cx, z - cz);
      const e = edge(x, z);
      const top = es.id(x, g, z);
      const soil = /^minecraft:(grass_block|dirt|podzol|coarse_dirt)$/.test(top);
      const r = rand();
      if (d < e) {
        if (soil) put(x, g, z, P("minecraft:grass_block"));
        if (!free(x, g + 1, z) || !soil || d <= Pr + 1.5) continue;
        if (d > e * 0.75 && r < 0.1) put(x, g + 1, z, P(r < 0.04 ? "minecraft:red_mushroom" : "minecraft:brown_mushroom"));
        else if (r < 0.18) put(x, g + 1, z, P(FLOWERS[Math.floor(rand() * FLOWERS.length)]));
        else if (r < 0.45) put(x, g + 1, z, P("minecraft:short_grass"));
      } else {
        if (soil && r < 0.25) put(x, g, z, P(r < 0.15 ? "minecraft:podzol" : "minecraft:coarse_dirt"));
        if (!free(x, g + 1, z) || !soil) continue;
        const q = rand();
        if (q < 0.2) put(x, g + 1, z, P("minecraft:fern"));
        else if (q < 0.24) put(x, g + 1, z, P(q < 0.22 ? "minecraft:brown_mushroom" : "minecraft:red_mushroom"));
      }
      if (++n % 256 === 0) yield;
    }
    yield;
    // Bäume auf einem verwackelten Raster, nur außerhalb der Lichtung
    const step = 3;
    for (let gx = min.x + 1; gx <= max.x - 1; gx += step)
      for (let gz = min.z + 1; gz <= max.z - 1; gz += step) {
        if (rand() * 100 >= o.density) continue;
        const x = Math.min(max.x - 1, gx + Math.floor(rand() * 2));
        const z = Math.min(max.z - 1, gz + Math.floor(rand() * 2));
        if (Math.hypot(x - cx, z - cz) < edge(x, z) + 1.5) continue;
        const g = G.get(x + "," + z);
        if (g === undefined || g === -Infinity) continue;
        if (!/^minecraft:(grass_block|dirt|podzol|coarse_dirt)$/.test(es.id(x, g, z))) continue;
        const kr = rand();
        const kind = kr < 0.55 ? "oak" : kr < 0.85 ? "birch" : "spruce";
        const h = 4 + Math.floor(rand() * 3);
        if (g + h + 1 > max.y) continue;
        put(x, g + 1, z, A); // Farn/Pilz am Stamm weg
        smallTree(es, sel, x, g, z, kind, h);
        if (++n % 16 === 0) yield;
      }
  });
}

/**
 * Herbstwald in der Auswahl: auf dem vorhandenen Boden wachsen Bäume mit bunten Kronen – rot (Netherwarzenblock),
 * orange (Honigwabenblock), gelb (Birkenlaub) und ein paar noch grüne (Eichenlaub). Am Boden liegt ein Laubteppich
 * mit Podsol und grober Erde, dazwischen umgefallene, teils bemooste Stämme, Pilze und vereinzelt Kürbisse. Auf Wunsch
 * (Ahornhain) zieht ein Bach vom höchsten zum tiefsten Randpunkt hindurch, und bemooste Felsbrocken liegen verstreut.
 * @param {import("./state.js").Session} ses
 * @param {{density:number, fallen:number, litter:number, rocks?:number, brook?:boolean}} o density = Walddichte in %, fallen = umgefallene Stämme in %, litter = Laubteppich in %, rocks = Felsbrocken, brook = Bach (Ahornhain)
 * @param {() => number} [rand]
 */
export function opAutumnForest(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (sx < 8 || sz < 8) return err(ses.player, "Die Auswahl ist zu klein – mindestens 8 × 8 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  /** Block mit Zuständen; fällt auf den Block ohne Zustände bzw. auf `alt` zurück. */
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}, /** @type {string} */ alt = id) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        try {
          p = BlockPermutation.resolve(id);
        } catch {
          p = BlockPermutation.resolve(alt);
        }
      }
      cache.set(k, p);
    }
    return p;
  };
  const CROWNS = [
    ["minecraft:nether_wart_block", "minecraft:nether_wart_block", "minecraft:honeycomb_block"], // rot
    ["minecraft:honeycomb_block", "minecraft:honeycomb_block", "minecraft:nether_wart_block"], // orange
    ["minecraft:birch_leaves", "minecraft:birch_leaves", "minecraft:honeycomb_block"], // gelb
    ["minecraft:oak_leaves", "minecraft:oak_leaves", "minecraft:honeycomb_block"], // noch grün
  ];
  const leafOf = (/** @type {string} */ id) => (id.endsWith("_leaves") ? P(id, { persistent_bit: true }) : P(id));
  const SOIL = /^minecraft:(grass_block|dirt|podzol|coarse_dirt)$/;
  const A = air();
  runEdit(ses.player, { label: "Herbstwald", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null && g < max.y) G.set(x + "," + z, g);
      }
    yield;
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
      if (selContains(sel, x, y, z)) es.set(x, y, z, b);
    };
    const free = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => selContains(sel, x, y, z) && es.id(x, y, z) === "minecraft:air";
    // Waldboden: Laubteppich, Podsol, grobe Erde, Pilze, Kürbisse
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      if (!SOIL.test(es.id(x, g, z))) continue;
      const r = rand();
      if (r < 0.2) put(x, g, z, P(r < 0.12 ? "minecraft:podzol" : "minecraft:coarse_dirt"));
      if (!free(x, g + 1, z)) continue;
      const q = rand();
      if (q * 100 < o.litter) put(x, g + 1, z, P("minecraft:leaf_litter", { growth: Math.floor(rand() * 4) }, "minecraft:air"));
      else if (rand() < 0.04) put(x, g + 1, z, P(rand() < 0.5 ? "minecraft:brown_mushroom" : "minecraft:red_mushroom"));
      else if (rand() < 0.01) put(x, g + 1, z, P("minecraft:pumpkin"));
      if (++n % 256 === 0) yield;
    }
    yield;
    // Bach (Ahornhain): vom höchsten zum tiefsten Randpunkt, die Bäume halten Abstand
    /** @type {{x:number, y:number, z:number}[]} */
    let brook = [];
    if (o.brook && sx >= 16 && sz >= 16) {
      let hi = { x: min.x, z: min.z, g: -Infinity };
      let lo = { x: max.x, z: max.z, g: Infinity };
      for (const [k, g] of G) {
        const [x, z] = k.split(",").map(Number);
        if (!(x === min.x || x === max.x || z === min.z || z === max.z)) continue;
        if (g > hi.g) hi = { x, z, g };
        if (g < lo.g) lo = { x, z, g };
      }
      const inner = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a + 4, Math.min(b - 4, v));
      let p0 = { x: inner(hi.x, min.x, max.x), y: hi.g + 1, z: inner(hi.z, min.z, max.z) };
      let p1 = { x: inner(lo.x, min.x, max.x), y: lo.g + 1, z: inner(lo.z, min.z, max.z) };
      if (Math.hypot(p0.x - p1.x, p0.z - p1.z) < 8) {
        p0 = { x: min.x + 4, y: hi.g + 1, z: Math.round((min.z + max.z) / 2) - 2 };
        p1 = { x: max.x - 4, y: lo.g + 1, z: Math.round((min.z + max.z) / 2) + 2 };
      }
      brook = samplePath([p0, p1], true);
      yield* brookGen(es, brook, { stones: 8, reeds: 0 }, 0.8, Math.floor(rand() * 100000));
    }
    const nearBrook = (/** @type {number} */ x, /** @type {number} */ z) => brook.some((b) => Math.hypot(b.x - x, b.z - z) < 3.5);
    // Bemooste Felsbrocken
    for (let i = 0; i < Math.round(o.rocks ?? 0); i++) {
      const x = min.x + 1 + Math.floor(rand() * (sx - 2));
      const z = min.z + 1 + Math.floor(rand() * (sz - 2));
      const g = G.get(x + "," + z);
      if (g === undefined || nearBrook(x, z)) continue;
      put(x, g + 1, z, P(rand() < 0.5 ? "minecraft:mossy_cobblestone" : "minecraft:andesite"));
      if (rand() < 0.5) put(x + 1, g + 1, z, P("minecraft:cobblestone"));
      if (rand() < 0.3) put(x, g + 2, z, P("minecraft:moss_carpet"));
    }
    // Bäume auf einem verwackelten Raster
    const step = 4;
    for (let gx = min.x + 2; gx <= max.x - 2; gx += step)
      for (let gz = min.z + 2; gz <= max.z - 2; gz += step) {
        if (rand() * 100 >= o.density) continue;
        const x = Math.min(max.x - 1, gx + Math.floor(rand() * 2));
        const z = Math.min(max.z - 1, gz + Math.floor(rand() * 2));
        const g = G.get(x + "," + z);
        if (g === undefined || !SOIL.test(es.id(x, g, z)) || nearBrook(x, z)) continue;
        const h = 4 + Math.floor(rand() * 3);
        if (g + h + 3 > max.y) continue;
        const crown = CROWNS[Math.floor(rand() * CROWNS.length)];
        const logId = crown[0] === "minecraft:birch_leaves" ? "minecraft:birch_log" : rand() < 0.3 ? "minecraft:dark_oak_log" : "minecraft:oak_log";
        const log = P(logId);
        for (let k = 1; k <= h; k++) put(x, g + k, z, log);
        // Krone: abgeflachte Kugel um die Stammspitze, gemischt aus den Farben des Baums
        for (let dx = -2; dx <= 2; dx++)
          for (let dz = -2; dz <= 2; dz++)
            for (let dy = -1; dy <= 2; dy++) {
              const dd = dx * dx + dz * dz + (dy - 0.3) * (dy - 0.3) * 1.6;
              if (dd > 6.2 || (dd > 4.5 && rand() < 0.5)) continue;
              const px = x + dx;
              const py = g + h + dy;
              const pz = z + dz;
              if (free(px, py, pz) || es.id(px, py, pz) === "minecraft:leaf_litter") put(px, py, pz, leafOf(crown[Math.floor(rand() * crown.length)]));
            }
        if (++n % 8 === 0) yield;
      }
    yield;
    // Umgefallene Stämme
    const tries = Math.round((sx * sz * o.fallen) / 4000);
    for (let i = 0; i < tries; i++) {
      const alongX = rand() < 0.5;
      const len = 3 + Math.floor(rand() * 3);
      const x0 = min.x + 1 + Math.floor(rand() * Math.max(1, sx - 2 - (alongX ? len : 0)));
      const z0 = min.z + 1 + Math.floor(rand() * Math.max(1, sz - 2 - (alongX ? 0 : len)));
      const g0 = G.get(x0 + "," + z0);
      if (g0 === undefined) continue;
      const cells = [];
      let ok = true;
      for (let j = 0; j < len; j++) {
        const x = x0 + (alongX ? j : 0);
        const z = z0 + (alongX ? 0 : j);
        const g = G.get(x + "," + z);
        const above = es.id(x, g0 + 1, z);
        if (g !== g0 || !(above === "minecraft:air" || above === "minecraft:leaf_litter")) ok = false;
        cells.push([x, z]);
      }
      if (!ok) continue;
      const lid = rand() < 0.5 ? "minecraft:oak_log" : "minecraft:birch_log";
      const log = P(lid, { pillar_axis: alongX ? "x" : "z" });
      for (const [x, z] of cells) {
        put(x, g0 + 1, z, log);
        if (rand() < 0.4 && free(x, g0 + 2, z)) put(x, g0 + 2, z, P("minecraft:moss_carpet"));
      }
    }
  });
}

/**
 * Biberdamm in der Auswahl: in Fließrichtung schauen (Blickrichtung = bachabwärts). Kurz vor dem unteren Ende der
 * Auswahl entsteht quer ein zwei Blöcke dicker Damm aus Stämmen und Schlamm, oben mit Wurzelgeflecht und Ästen
 * (Zäune). Dahinter ist ein ovaler Teich aufgestaut (Wasserspiegel = mittlere Bodenhöhe), in dem eine Biberburg aus
 * Stämmen und Schlamm aus dem Wasser ragt. Das Ufer wird bis zur Wasserhöhe dicht gemacht.
 * @param {import("./state.js").Session} ses
 * @param {{depth:number, lodge:boolean}} o depth = Teichtiefe, lodge = Biberburg bauen
 * @param {{x:number, z:number}} dir Blickrichtung (Fließrichtung)
 * @param {() => number} [rand]
 */
export function opBeaverDam(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const s = (alongX ? dir.x : dir.z) >= 0 ? 1 : -1;
  const La = alongX ? max.x - min.x + 1 : max.z - min.z + 1;
  const Wb = alongX ? max.z - min.z + 1 : max.x - min.x + 1;
  if (La < 10 || Wb < 7) return err(ses.player, "Die Auswahl ist zu klein – mindestens 10 Blöcke in Fließrichtung und 7 quer dazu.");
  /** a = Abstand vom oberen Ende (bachaufwärts), b = quer @param {number} a @param {number} b */
  const xz = (a, b) => (alongX ? [s > 0 ? min.x + a : max.x - a, min.z + b] : [min.x + b, s > 0 ? min.z + a : max.z - a]);
  const damA = La - 3;
  const ac = (La - 3) / 2;
  const ra = ac - 0.5;
  const bc = (Wb - 1) / 2;
  const rb = Wb / 2 - 1.5;
  const q = (/** @type {number} */ a, /** @type {number} */ b) => ((a - ac) / ra) ** 2 + ((b - bc) / rb) ** 2;
  const depthMax = Math.max(1, Math.min(6, o.depth));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const crossAxis = alongX ? "z" : "x";
  const LOGS = ["minecraft:oak_log", "minecraft:spruce_log", "minecraft:birch_log", "minecraft:dark_oak_log"];
  const log = () => P(LOGS[Math.floor(rand() * LOGS.length)], { pillar_axis: crossAxis });
  const A = air();
  runEdit(ses.player, { label: "Biberdamm", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let sum = 0;
    let cnt = 0;
    for (let a = 0; a < La; a++)
      for (let b = 0; b < Wb; b++) {
        const [x, z] = xz(a, b);
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(a + "," + b, g);
        if (q(a, b) <= 1) {
          sum += g;
          cnt++;
        }
      }
    if (!cnt) return;
    const wl = Math.round(sum / cnt);
    if (wl + 2 > max.y || wl - depthMax - 1 < min.y) return;
    yield;
    // Teich und Ufer
    for (let a = 0; a < damA; a++) {
      for (let b = 0; b < Wb; b++) {
        const g = G.get(a + "," + b);
        if (g === undefined) continue;
        const [x, z] = xz(a, b);
        const qq = q(a, b);
        if (qq <= 1) {
          const depth = Math.max(1, Math.round(depthMax * (1 - qq)));
          for (let y = Math.max(g, wl + 1); y > wl; y--) es.set(x, y, z, A);
          const plant = es.id(x, Math.max(g, wl) + 1, z);
          if (plant && plant !== "minecraft:air" && !isSolidId(plant)) es.set(x, Math.max(g, wl) + 1, z, A);
          for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:water"));
          es.set(x, wl - depth, z, P(rand() < 0.5 ? "minecraft:mud" : "minecraft:dirt"));
        } else if (g < wl) {
          for (let y = g + 1; y < wl; y++) es.set(x, y, z, P("minecraft:dirt"));
          es.set(x, wl, z, P("minecraft:grass_block"));
        }
      }
      yield;
    }
    // Damm: zwei Reihen quer über die ganze Breite
    for (let a = damA; a <= damA + 1; a++) {
      for (let b = 0; b < Wb; b++) {
        const [x, z] = xz(a, b);
        // vom Teichgrund bis zur Wasserhöhe dicht aus Stämmen und Schlamm
        for (let y = wl - depthMax; y <= wl; y++) es.set(x, y, z, rand() < 0.65 ? log() : P("minecraft:mud"));
        // Krone: Wurzelgeflecht und Stämme, obenauf ein paar Äste
        es.set(x, wl + 1, z, rand() < 0.45 ? P("minecraft:mangrove_roots") : log());
        if (rand() < 0.3 && wl + 2 <= max.y) es.set(x, wl + 2, z, P(rand() < 0.5 ? "minecraft:oak_fence" : "minecraft:spruce_fence"));
      }
      yield;
    }
    // Biberburg: Kuppel aus Stämmen und Schlamm im Teich
    if (o.lodge !== false) {
      const la = Math.round(ac - ra / 3);
      const lb = Math.round(bc);
      for (let da = -2; da <= 2; da++)
        for (let db = -2; db <= 2; db++) {
          const dd = Math.hypot(da, db);
          if (dd > 2.3) continue;
          const a = la + da;
          const b = lb + db;
          if (q(a, b) > 1) continue;
          const [x, z] = xz(a, b);
          const top = wl + (dd < 0.5 ? 2 : dd < 1.5 ? 1 : 0);
          for (let y = wl - depthMax; y <= top; y++) {
            if (y <= wl && es.id(x, y, z) !== "minecraft:water") continue;
            es.set(x, y, z, y === top && y > wl && rand() < 0.4 ? P("minecraft:mangrove_roots") : rand() < 0.6 ? log() : P("minecraft:mud"));
          }
        }
    }
  });
}

/**
 * Steinbruch in der Auswahl: eine gestufte Abbaugrube von oben nach unten – jede Stufe ist um die Absatzbreite nach
 * innen versetzt. Die freigelegten Wände bestehen aus Stein, Andesit und Tuff mit Erzadern (Kohle, Eisen, Kupfer,
 * selten Gold), die Absätze aus Stein und Kies. Von einer Schmalseite führt eine Rampe aus Treppenstufen bis
 * zum Grund, unten liegt auf Wunsch ein eingefasster Wassertümpel.
 * @param {import("./state.js").Session} ses
 * @param {{step:number, ores:number, water:boolean}} o step = Stufenhöhe, ores = Erzadern in %, water = Wasser am Grund
 * @param {() => number} [rand]
 */
export function opQuarry(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const W = max.x - min.x + 1;
  const D = max.z - min.z + 1;
  if (Math.min(W, D) < 9) return err(ses.player, "Die Auswahl ist zu klein – mindestens 9 × 9 Blöcke.");
  const step = Math.max(2, Math.min(6, o.step));
  const ledge = 2;
  const alongX = W >= D;
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const ROCK = ["minecraft:stone", "minecraft:stone", "minecraft:andesite", "minecraft:tuff"];
  const ORES = ["minecraft:coal_ore", "minecraft:coal_ore", "minecraft:iron_ore", "minecraft:copper_ore", "minecraft:iron_ore", "minecraft:gold_ore"];
  const h3 = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ salt) => {
    let v = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791) ^ (salt * 2654435761);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const seed = Math.floor(rand() * 100000);
  /** Wandblock: Fels mit Erzadern (Adern als Klumpen aus 2×2×2-Zellen) */
  const wall = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    const cx = Math.floor(x / 2);
    const cy = Math.floor(y / 2);
    const cz = Math.floor(z / 2);
    if (h3(cx, cy, cz, seed) * 100 < o.ores * 0.25) return P(ORES[Math.floor(h3(cx, cy, cz, seed + 1) * ORES.length)]);
    return P(ROCK[Math.floor(h3(x, y, z, seed + 2) * ROCK.length)]);
  };
  const A = air();
  runEdit(ses.player, { label: "Steinbruch", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let top = -Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        top = Math.max(top, Math.min(g, max.y));
      }
    if (top === -Infinity) return;
    // Oberkante = niedrigster Rand, damit die oberste Stufe überall im Boden liegt
    let rimLow = Infinity;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      if (x === min.x || x === max.x || z === min.z || z === max.z) rimLow = Math.min(rimLow, g);
    }
    const ref = Math.min(top, rimLow);
    const kMax = Math.max(1, Math.floor((ref - (min.y + 1)) / step));
    const maxInset = Math.floor((Math.min(W, D) - 1) / 2);
    const levelOf = (/** @type {number} */ x, /** @type {number} */ z) => {
      const e = Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
      return Math.min(kMax, Math.floor(e / ledge), Math.floor(maxInset / ledge));
    };
    const kBot = Math.min(kMax, Math.floor(maxInset / ledge));
    // Rampe: Streifen (3 breit) auf der Mittellinie der längeren Seite, fällt 1 Block pro Block bis zum Grund
    const r0 = Math.floor(alongX ? (min.z + max.z) / 2 : (min.x + max.x) / 2) - 1;
    const startU = alongX ? min.x + 1 : min.z + 1;
    const floorOf = (/** @type {number} */ x, /** @type {number} */ z) => {
      const k = levelOf(x, z);
      let f = ref - k * step;
      const w = alongX ? z : x;
      const u = alongX ? x : z;
      if (k > 0 && w >= r0 && w < r0 + 3) f = Math.max(f, Math.min(ref, ref - (u - startU) + 1));
      return f;
    };
    const ramp = (/** @type {number} */ x, /** @type {number} */ z) => {
      const w = alongX ? z : x;
      const k = levelOf(x, z);
      return k > 0 && w >= r0 && w < r0 + 3 && floorOf(x, z) > ref - k * step;
    };
    yield;
    // Aushub und Absätze
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const f = floorOf(x, z);
      if (f >= g) continue;
      for (let y = Math.min(g + 1, max.y); y > f; y--) es.set(x, y, z, A);
      es.set(x, f, z, ramp(x, z) ? P("minecraft:cobblestone") : P(h3(x, f, z, seed + 3) < 0.3 ? "minecraft:gravel" : "minecraft:stone"));
      if (++n % 64 === 0) yield;
    }
    yield;
    // Freigelegte Wände: zum tieferen Nachbarn hin Fels mit Erzadern
    for (const [k] of G) {
      const [x, z] = k.split(",").map(Number);
      const f = Math.min(floorOf(x, z), G.get(k) ?? 0);
      let low = f;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = x + ox + "," + (z + oz);
        if (!G.has(nk)) continue;
        low = Math.min(low, floorOf(x + ox, z + oz));
      }
      for (let y = low + 1; y < f; y++) es.set(x, y, z, wall(x, y, z));
      if (f > low && ref - f >= 1 && !ramp(x, z)) es.set(x, f, z, wall(x, f, z));
      if (++n % 64 === 0) yield;
    }
    yield;
    // Rampe mit Treppenstufen (steigt zum Anfang hin an)
    const [dx, dz] = alongX ? [-1, 0] : [0, -1];
    const dirId = STAIR_DIRS.find(([a, b]) => a === dx && b === dz)?.[2] ?? 0;
    for (const [k] of G) {
      const [x, z] = k.split(",").map(Number);
      if (!ramp(x, z)) continue;
      const f = floorOf(x, z);
      const nf = floorOf(x + dx, z + dz);
      if (nf > f && es.id(x, f + 1, z) === "minecraft:air") es.set(x, f + 1, z, P("minecraft:stone_stairs", { weirdo_direction: dirId, upside_down_bit: false }));
    }
    // Wasser am Grund: Tümpel im Boden der untersten Stufe, ringsum fester Boden
    if (o.water !== false) {
      const fy = ref - kBot * step;
      for (const [k] of G) {
        const [x, z] = k.split(",").map(Number);
        const e = Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
        if (levelOf(x, z) !== kBot || ramp(x, z) || e < kBot * ledge + 1) continue;
        let ok = true;
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (ramp(x + ox, z + oz)) ok = false;
        if (!ok || fy - 2 <= min.y) continue;
        es.set(x, fy, z, P("minecraft:water"));
        es.set(x, fy - 1, z, P("minecraft:water"));
        es.set(x, fy - 2, z, P("minecraft:gravel"));
      }
    }
  });
}

/**
 * Felsenmeer (Blockhalde) in der Auswahl: auf dem vorhandenen Boden liegen viele große, runde Felsblöcke aus Stein,
 * Andesit, Bruchstein und Tuff, halb eingesunken und dicht an dicht. Oben auf den Blöcken wächst Moos (Moosblock,
 * Moosteppich), dazwischen Farne, grobe Erde und Kies.
 * @param {import("./state.js").Session} ses
 * @param {{density:number, size:number, moss:number}} o density = Dichte in %, size = größter Radius, moss = Moos in %
 * @param {() => number} [rand]
 */
export function opBoulderField(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (sx < 6 || sz < 6) return err(ses.player, "Die Auswahl ist zu klein – mindestens 6 × 6 Blöcke.");
  const Rmax = Math.max(1, Math.min(4, o.size));
  const ROCK = ["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone", "minecraft:tuff", "minecraft:stone"];
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  runEdit(ses.player, { label: "Felsenmeer", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null && g < max.y) G.set(x + "," + z, g);
      }
    yield;
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
      if (selContains(sel, x, y, z)) es.set(x, y, z, b);
    };
    // Boden zwischen den Blöcken
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      if (!/^minecraft:(grass_block|dirt|podzol)$/.test(es.id(x, g, z) ?? "")) continue;
      const r = rand();
      if (r < 0.2) put(x, g, z, P(r < 0.12 ? "minecraft:coarse_dirt" : "minecraft:gravel"));
      else if (r < 0.32 && es.id(x, g + 1, z) === "minecraft:air") put(x, g + 1, z, P("minecraft:fern"));
    }
    yield;
    // Felsblöcke: zufällige Mittelpunkte, Abstand ≈ Summe der Radien (leicht überlappend)
    /** @type {{x:number, z:number, r:number}[]} */
    const placed = [];
    const tries = Math.round((sx * sz * o.density) / (Rmax * Rmax * 6));
    let n = 0;
    for (let i = 0; i < tries; i++) {
      const r = 1 + rand() * (Rmax - 1) + 0.4;
      const cx = min.x + r * 0.6 + rand() * (sx - 1 - r * 1.2);
      const cz = min.z + r * 0.6 + rand() * (sz - 1 - r * 1.2);
      if (!placed.every((p) => Math.hypot(p.x - cx, p.z - cz) >= (p.r + r) * 0.8)) continue;
      const g = G.get(Math.round(cx) + "," + Math.round(cz));
      if (g === undefined) continue;
      placed.push({ x: cx, z: cz, r });
      const cy = g + 1 + r * 0.2 - 0.6; // halb eingesunken
      const ry = r * 0.8;
      const rock = ROCK[Math.floor(rand() * ROCK.length)];
      const R = Math.ceil(r);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(cx) + dx;
          const z = Math.round(cz) + dz;
          let topY = -Infinity;
          for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
            const q = ((x - cx) / r) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / r) ** 2;
            if (q > 1) continue;
            put(x, y, z, P(rand() < 0.2 ? "minecraft:mossy_cobblestone" : rock));
            topY = Math.max(topY, y);
          }
          // Moos auf der Oberseite
          if (topY > -Infinity && selContains(sel, x, topY, z) && rand() * 100 < o.moss) {
            if (rand() < 0.5) put(x, topY, z, P("minecraft:moss_block"));
            else if (es.id(x, topY + 1, z) === "minecraft:air") put(x, topY + 1, z, P("minecraft:moss_carpet"));
          }
        }
      if (++n % 4 === 0) yield;
    }
  });
}

/**
 * Sandsteinbögen (Arches) in der Auswahl: der Boden wird zur roten Wüste (roter Sand, vereinzelt tote Büsche), darauf
 * stehen natürliche Felsbögen aus rotem Sandstein mit waagerechten Bändern (Sandstein, glatter Sandstein, Terrakotta)
 * und rauen Kanten, dazu ein paar schlanke Felstürme (Hoodoos).
 * @param {import("./state.js").Session} ses
 * @param {{count:number, hoodoos:number}} o count = Anzahl Bögen, hoodoos = Anzahl Felstürme
 * @param {() => number} [rand]
 */
export function opArches(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 10) return err(ses.player, "Die Auswahl ist zu klein – mindestens 10 × 10 Blöcke.");
  const BANDS = ["minecraft:red_sandstone", "minecraft:red_sandstone", "minecraft:smooth_red_sandstone", "minecraft:orange_terracotta", "minecraft:red_sandstone", "minecraft:red_terracotta"];
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const band = (/** @type {number} */ y) => P(BANDS[((Math.floor(y / 2) % BANDS.length) + BANDS.length) % BANDS.length]);
  const h3 = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    let v = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const alongX = sx >= sz;
  const n = Math.max(1, Math.min(4, o.count));
  const NATURAL_TOP = /^minecraft:(grass_block|dirt|sand|coarse_dirt|podzol|gravel|red_sand|stone|mycelium)$/;
  runEdit(ses.player, { label: "Sandsteinbögen", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y) continue;
        G.set(x + "," + z, g);
        // rote Wüste
        if (NATURAL_TOP.test(es.id(x, g, z) ?? "")) {
          es.set(x, g, z, P("minecraft:red_sand"));
          if (es.id(x, g - 1, z) !== "minecraft:air") es.set(x, g - 1, z, P("minecraft:red_sandstone"));
        }
        const above = es.id(x, g + 1, z);
        if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, g + 1, z, air());
        if (h3(x, 0, z) < 0.02) es.set(x, g + 1, z, P("minecraft:deadbush"));
      }
    yield;
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      if (selContains(sel, x, y, z)) es.set(x, y, z, band(y));
    };
    const L = alongX ? sx : sz;
    const W = alongX ? sz : sx;
    // Bögen nebeneinander entlang der längeren Seite, je quer oder längs ausgerichtet
    const slot = L / n;
    for (let i = 0; i < n; i++) {
      const span = Math.max(5, Math.min(18, Math.floor(Math.min(slot, W) * 0.7) - 2));
      const th = Math.max(2, Math.round(span / 4)); // Dicke des Bogens
      const ri = span / 2;
      const ro = ri + th;
      const cu = (alongX ? min.x : min.z) + slot * (i + 0.5);
      const cw = (alongX ? min.z : min.x) + W / 2 + (rand() - 0.5) * Math.max(0, W - 2 * ro - 2);
      const cx = Math.round(alongX ? cu : cw);
      const cz = Math.round(alongX ? cw : cu);
      const g0 = G.get(cx + "," + cz);
      if (g0 === undefined) continue;
      const turn = rand() < 0.5; // Bogen in x- oder z-Richtung
      const lift = Math.round(span * 0.35); // gerade Beine unter dem Halbkreis
      const yc = g0 + lift;
      if (yc + ro > max.y) continue;
      const half = Math.ceil(ro) + 1;
      for (let a = -half; a <= half; a++)
        for (let w = -th; w <= th; w++) {
          const x = turn ? cx + a : cx + w;
          const z = turn ? cz + w : cz + a;
          const gg = G.get(x + "," + z);
          if (gg === undefined) continue;
          for (let y = gg + 1; y <= yc + ro + 1; y++) {
            const v = y - yc;
            const wob = (h3(x, y, z) - 0.5) * 0.9;
            const wd = Math.abs(w) + (v > 0 ? 0 : 0.3);
            if (wd > th * 0.75 + wob * 0.5) continue;
            let inside;
            if (v >= 0) {
              const d = Math.hypot(a, v);
              inside = d >= ri + wob && d <= ro + wob;
            } else inside = Math.abs(a) >= ri + wob && Math.abs(a) <= ro + wob + (-v / (lift + 1)) * 1.2; // Beine, unten breiter
            if (inside) put(x, y, z);
          }
        }
      yield;
    }
    // Felstürme (Hoodoos): schlanke Säulen mit breiterem Kopf
    for (let i = 0; i < o.hoodoos; i++) {
      const x = min.x + 1 + Math.floor(rand() * (sx - 2));
      const z = min.z + 1 + Math.floor(rand() * (sz - 2));
      const g = G.get(x + "," + z);
      if (g === undefined || es.id(x, g + 1, z) !== "minecraft:air") continue;
      const hh = 4 + Math.floor(rand() * 5);
      if (g + hh + 1 > max.y) continue;
      for (let y = g + 1; y <= g + hh; y++) {
        put(x, y, z);
        if (y - g <= 2) for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (h3(x + ox, y, z + oz) < 0.6) put(x + ox, y, z + oz);
      }
      for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + ox, g + hh + 1, z + oz);
    }
  });
}

/**
 * Sumpf-Bayou in der Auswahl: flaches Wasser (1–2 tief) über Schlamm, dazwischen kleine Inseln aus Schlamm, Gras und
 * Moos. Hohe Bäume mit Wurzelgeflecht (Mangrovenwurzeln) am Fuß, breiter, flacher Krone und herabhängenden Ranken,
 * dazu Seerosen. Der Wasserspiegel liegt eins unter der mittleren Bodenhöhe, der Rand der Auswahl bleibt Ufer.
 * @param {import("./state.js").Session} ses
 * @param {{trees:number, lilies:number}} o trees = Baumdichte in %, lilies = Seerosen in %
 * @param {() => number} [rand]
 */
export function opBayou(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 10) return err(ses.player, "Die Auswahl ist zu klein – mindestens 10 × 10 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const seed = rand() * 1000;
  const A = air();
  runEdit(ses.player, { label: "Bayou", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let sum = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        sum += g;
      }
    if (!G.size) return;
    const wl = Math.round(sum / G.size) - 1;
    if (wl - 3 < min.y || wl + 10 > max.y) return err(ses.player, "Die Auswahl braucht mehr Höhe – etwa 4 Blöcke unter und 10 über dem Boden.");
    yield;
    /** Inseln: Rauschen über der Schwelle; Rand der Auswahl immer Ufer */
    const island = (/** @type {number} */ x, /** @type {number} */ z) => {
      if (x === min.x || x === max.x || z === min.z || z === max.z) return true;
      return fbm(x / 9 + seed, 0.3, z / 9, 2) > 0.2; // ca. 15 % Inseln
    };
    /** @type {{x:number, z:number}[]} */
    const islands = [];
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      for (let y = Math.min(max.y, g + 1); y > wl + 1; y--) es.set(x, y, z, A);
      if (island(x, z)) {
        // Insel/Ufer: Oberkante eins über dem Wasser
        for (let y = Math.min(g, wl); y <= wl; y++) es.set(x, y, z, P("minecraft:mud"));
        const r = rand();
        es.set(x, wl + 1, z, P(r < 0.5 ? "minecraft:grass_block" : r < 0.75 ? "minecraft:mud" : "minecraft:moss_block"));
        if (wl + 1 < g) for (let y = wl + 2; y <= g; y++) es.set(x, y, z, A);
        if (!(x === min.x || x === max.x || z === min.z || z === max.z)) islands.push({ x, z });
      } else {
        const depth = fbm(x / 5, 0.9, z / 5 + seed, 1) > 0.1 ? 2 : 1;
        es.set(x, wl + 1, z, A);
        for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:water"));
        es.set(x, wl - depth, z, P(rand() < 0.7 ? "minecraft:mud" : "minecraft:clay"));
        if (rand() * 100 < o.lilies * 0.25) es.set(x, wl + 1, z, P("minecraft:waterlily"));
      }
      if (++n % 128 === 0) yield;
    }
    yield;
    // Bäume: im Wasser und auf Inseln, mit Wurzeln, flacher Krone und Ranken
    // Richtung zum Blatt → vine_direction_bits (1 Süd, 2 West, 4 Nord, 8 Ost: Seite, an der die Ranke hängt)
    const VINE = /** @type {[number, number, number][]} */ ([
      [1, 0, 8],
      [-1, 0, 2],
      [0, 1, 1],
      [0, -1, 4],
    ]);
    const log = P("minecraft:mangrove_log");
    const leaves = P("minecraft:mangrove_leaves", { persistent_bit: true });
    const roots = P("minecraft:mangrove_roots");
    const step = 6;
    for (let gx = min.x + 3; gx <= max.x - 3; gx += step)
      for (let gz = min.z + 3; gz <= max.z - 3; gz += step) {
        if (rand() * 100 >= o.trees) continue;
        const x = gx + Math.floor(rand() * 3) - 1;
        const z = gz + Math.floor(rand() * 3) - 1;
        const th = 7 + Math.floor(rand() * 4);
        if (wl + th + 3 > max.y) continue;
        // Stamm vom Grund bis zur Krone
        let y0 = wl;
        while (y0 > min.y && !isSolidId(es.id(x, y0, z) ?? "minecraft:air")) y0--;
        for (let y = y0 + 1; y <= wl + th; y++) es.set(x, y, z, log);
        // Wurzelgeflecht ringsum bis knapp über das Wasser
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          if (rand() < 0.3) continue;
          for (let y = wl - 1; y <= wl + 1 + (Math.abs(ox) + Math.abs(oz) === 1 ? 1 : 0); y++) {
            const id = es.id(x + ox, y, z + oz);
            if (id === "minecraft:water" || id === "minecraft:air" || id === "minecraft:waterlily") es.set(x + ox, y, z + oz, roots);
          }
        }
        // flache, breite Krone
        const top = wl + th;
        for (let dx = -4; dx <= 4; dx++)
          for (let dz = -4; dz <= 4; dz++)
            for (let dy = 0; dy <= 1; dy++) {
              const r = Math.hypot(dx, dz);
              if (r > 4.2 - dy * 1.5 || (r > 3.4 && rand() < 0.4)) continue;
              if (selContains(sel, x + dx, top + dy, z + dz) && es.id(x + dx, top + dy, z + dz) === "minecraft:air") es.set(x + dx, top + dy, z + dz, leaves);
            }
        // Ranken an den Kronenrändern
        for (let dx = -5; dx <= 5; dx++)
          for (let dz = -5; dz <= 5; dz++) {
            const vx = x + dx;
            const vz = z + dz;
            if (es.id(vx, top, vz) !== "minecraft:air" || rand() > 0.35 || !selContains(sel, vx, top, vz)) continue;
            const att = VINE.find(([ox, oz]) => es.id(vx + ox, top, vz + oz) === "minecraft:mangrove_leaves");
            if (!att) continue;
            const len = 2 + Math.floor(rand() * 4);
            for (let k = 0; k < len; k++) {
              const y = top - k;
              if (y <= wl + 1 || es.id(vx, y, vz) !== "minecraft:air") break;
              es.set(vx, y, vz, P("minecraft:vine", { vine_direction_bits: att[2] }));
            }
          }
        yield;
      }
  });
}

/**
 * Geysirfeld in der Auswahl: der Boden wird zu weißem Sinter (Kalzit, Diorit, weiße Terrakotta). Darin liegen runde
 * heiße Quellen – tiefblaues Wasser in Kalzit-Becken mit gelben und orangen Rändern, in der Mitte Seelensand, der das
 * Wasser sprudeln lässt –, ein Geysirkegel mit Dampfsäule (Lagerfeuer auf Heu) und kleine Dampflöcher mit Schwefelrand.
 * @param {import("./state.js").Session} ses
 * @param {{pools:number, vents:number}} o pools = Anzahl Quellen, vents = Anzahl Dampflöcher
 * @param {() => number} [rand]
 */
export function opGeyserField(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 10) return err(ses.player, "Die Auswahl ist zu klein – mindestens 10 × 10 Blöcke.");
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  runEdit(ses.player, { label: "Geysirfeld", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y || g - 6 < min.y) continue;
        G.set(x + "," + z, g);
        // Sinterkruste
        const r = rand();
        es.set(x, g, z, P(r < 0.6 ? "minecraft:calcite" : r < 0.8 ? "minecraft:white_terracotta" : r < 0.92 ? "minecraft:diorite" : "minecraft:yellow_terracotta"));
        const above = es.id(x, g + 1, z);
        if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, g + 1, z, A);
      }
    yield;
    /** @type {{x:number, z:number, r:number}[]} */
    const used = [];
    const freeSpot = (/** @type {number} */ r) => {
      for (let tries = 0; tries < 30; tries++) {
        const x = Math.round(min.x + r + 2 + rand() * (sx - 2 * r - 5));
        const z = Math.round(min.z + r + 2 + rand() * (sz - 2 * r - 5));
        if (used.every((u) => Math.hypot(u.x - x, u.z - z) > u.r + r + 2)) {
          used.push({ x, z, r });
          return { x, z };
        }
      }
      return null;
    };
    // Geysirkegel mit Dampfsäule
    const gc = freeSpot(3);
    if (gc) {
      const g = G.get(gc.x + "," + gc.z);
      if (g !== undefined)
        for (let dx = -3; dx <= 3; dx++)
          for (let dz = -3; dz <= 3; dz++) {
            const d = Math.hypot(dx, dz);
            if (d > 3.3) continue;
            const h = d < 0.5 ? 0 : Math.max(0, Math.round(3 - d));
            for (let y = 1; y <= h; y++) es.set(gc.x + dx, g + y, gc.z + dz, P(y === h && d < 1.6 ? "minecraft:yellow_terracotta" : "minecraft:calcite"));
            if (d < 0.5) {
              es.set(gc.x, g - 1, gc.z, P("minecraft:hay_block"));
              es.set(gc.x, g, gc.z, P("minecraft:campfire"));
              for (let y = 1; y <= 3; y++) es.set(gc.x, g + y, gc.z, A);
            }
          }
    }
    yield;
    // Heiße Quellen
    for (let i = 0; i < o.pools; i++) {
      const r = 2 + Math.floor(rand() * 3);
      const c = freeSpot(r + 2);
      if (!c) continue;
      let wl = Infinity;
      for (let dx = -r - 2; dx <= r + 2; dx++)
        for (let dz = -r - 2; dz <= r + 2; dz++) {
          const g = G.get(c.x + dx + "," + (c.z + dz));
          if (g !== undefined && Math.hypot(dx, dz) <= r + 2) wl = Math.min(wl, g);
        }
      if (wl === Infinity) continue;
      wl -= 1; // Wasser eins unter dem Sinter
      for (let dx = -r - 2; dx <= r + 2; dx++)
        for (let dz = -r - 2; dz <= r + 2; dz++) {
          const d = Math.hypot(dx, dz);
          const x = c.x + dx;
          const z = c.z + dz;
          const g = G.get(x + "," + z);
          if (g === undefined || d > r + 2.4) continue;
          if (d <= r + 0.4) {
            const depth = d < r * 0.4 ? 4 : d < r * 0.75 ? 2 : 1;
            for (let y = g; y > wl; y--) es.set(x, y, z, A);
            for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:water"));
            es.set(x, wl - depth, z, P(d < 1 ? "minecraft:soul_sand" : "minecraft:calcite"));
          } else {
            // farbige Ränder: innen gelb, außen orange – Oberkante auf Wasserhöhe + 1
            const col = d <= r + 1.4 ? "minecraft:yellow_terracotta" : "minecraft:orange_terracotta";
            for (let y = Math.min(g, wl); y <= wl; y++) es.set(x, y, z, P("minecraft:calcite"));
            for (let y = g; y > wl + 1; y--) es.set(x, y, z, A);
            es.set(x, wl + 1, z, P(col));
          }
        }
      yield;
    }
    // Dampflöcher mit Schwefelrand
    for (let i = 0; i < o.vents; i++) {
      const c = freeSpot(1);
      if (!c) continue;
      const g = G.get(c.x + "," + c.z);
      if (g === undefined) continue;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) es.set(c.x + ox, G.get(c.x + ox + "," + (c.z + oz)) ?? g, c.z + oz, P("minecraft:yellow_terracotta"));
      es.set(c.x, g - 1, c.z, P("minecraft:hay_block"));
      es.set(c.x, g, c.z, P("minecraft:campfire"));
      es.set(c.x, g + 1, c.z, A);
    }
  });
}

/**
 * Oasen-Palmenhain in der Auswahl: in der Mitte ein Wasserloch mit Grasrand und Schilf, ringsum Sand mit vereinzelten
 * Büschen und Palmen mit gebogenen Stämmen (Tropenholz), die sich zum Wasser neigen, und Fächerkronen aus Wedeln,
 * die nach außen herabhängen.
 * @param {import("./state.js").Session} ses
 * @param {{palms:number, pond:number}} o palms = Anzahl Palmen, pond = Radius des Wasserlochs
 * @param {() => number} [rand]
 */
export function opPalmGrove(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  const cx = Math.round((min.x + max.x) / 2);
  const cz = Math.round((min.z + max.z) / 2);
  const rw = Math.max(2, Math.min(Math.floor(Math.min(sx, sz) / 2) - 4, o.pond));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Palmenhain", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null && g < max.y) G.set(x + "," + z, g);
      }
    yield;
    // Wasserloch: Spiegel = niedrigster Boden in der Nähe
    let wl = Infinity;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      if (Math.hypot(x - cx, z - cz) <= rw + 2) wl = Math.min(wl, g);
    }
    if (wl === Infinity || wl - 3 < min.y) return;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const d = Math.hypot(x - cx, z - cz);
      if (d <= rw + 0.4) {
        const depth = d < rw * 0.5 ? 3 : d < rw * 0.8 ? 2 : 1;
        for (let y = g + 1; y > wl; y--) es.set(x, y, z, A);
        for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:water"));
        es.set(x, wl - depth, z, P("minecraft:sand"));
        if (d > rw - 1.5 && rand() < 0.12) es.set(x, wl + 1, z, P("minecraft:waterlily"));
        G.set(k, -Infinity);
      } else {
        const ring = d <= rw + 2.5;
        if (g < wl) for (let y = g + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:sand"));
        const top = Math.max(g, wl);
        G.set(k, top);
        if (top - 1 >= min.y && !isSolidId(es.id(x, top - 1, z) ?? "")) es.set(x, top - 1, z, P("minecraft:sandstone"));
        es.set(x, top, z, P(ring ? "minecraft:grass_block" : "minecraft:sand"));
        const above = es.id(x, top + 1, z);
        if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, top + 1, z, A);
        const r = rand();
        if (ring && d <= rw + 1.4 && r < 0.3) for (let j = 1; j <= 1 + Math.floor(rand() * 3); j++) es.set(x, top + j, z, P("minecraft:reeds"));
        else if (ring && r < 0.5) es.set(x, top + 1, z, P(r < 0.42 ? "minecraft:short_grass" : "minecraft:fern"));
        else if (!ring && r < 0.025) es.set(x, top + 1, z, P("minecraft:deadbush"));
      }
    }
    yield;
    // Palmen: im Kreis um das Wasser, Stamm neigt sich zum Wasser
    const log = P("minecraft:jungle_log");
    const leaves = P("minecraft:jungle_leaves", { persistent_bit: true });
    /** @type {{x:number, z:number}[]} */
    const placed = [];
    const rMax = Math.min(sx, sz) / 2 - 3;
    for (let tries = 0; tries < o.palms * 8 && placed.length < o.palms; tries++) {
      const a = rand() * Math.PI * 2;
      const dist = rw + 2 + rand() * Math.max(1, rMax - rw - 2);
      const x = Math.round(cx + Math.cos(a) * dist);
      const z = Math.round(cz + Math.sin(a) * dist);
      const g = G.get(x + "," + z);
      if (g === undefined || g === -Infinity) continue;
      if (!placed.every((p) => Math.hypot(p.x - x, p.z - z) >= 4)) continue;
      const H = 6 + Math.floor(rand() * 4);
      if (g + H + 2 > max.y) continue;
      placed.push({ x, z });
      // Neigung zum Wasser: quadratisch zunehmend
      const lean = 1.5 + rand() * 1.5;
      const ux = (cx - x) / (dist || 1);
      const uz = (cz - z) / (dist || 1);
      let tx = x;
      let tz = z;
      for (let i = 1; i <= H; i++) {
        const off = lean * (i / H) ** 2;
        tx = Math.round(x + ux * off);
        tz = Math.round(z + uz * off);
        if (selContains(sel, tx, g + i, tz)) es.set(tx, g + i, tz, log);
      }
      const top = g + H;
      // Fächerkrone: 8 Wedel, die nach außen herabhängen
      const leaf = (/** @type {number} */ a2, /** @type {number} */ b2, /** @type {number} */ c2) => {
        if (selContains(sel, a2, b2, c2) && es.id(a2, b2, c2) === "minecraft:air") es.set(a2, b2, c2, leaves);
      };
      leaf(tx, top + 1, tz);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const len = ox && oz ? 3 : 4;
        for (let k = 1; k <= len; k++) leaf(tx + ox * k, top + (k <= 1 ? 1 : k <= 2 ? 0 : k === 3 ? -1 : -2), tz + oz * k);
      }
      yield;
    }
  });
}

/**
 * Felsnadeln im Meer (wie die Halong-Bucht) in der Auswahl: steile, leicht bauchige Kalksteinfelsen aus Stein, Andesit
 * und Tuff ragen aus dem Wasser, an der Wasserlinie ausgewaschen, oben mit grüner Kuppe (Gras, Laub, Büsche) und
 * herabhängenden Ranken. Liegt in der Auswahl noch kein Wasser, wird sie zuerst zum Meer (Rand bleibt Ufer).
 * @param {import("./state.js").Session} ses
 * @param {{count:number, height:number}} o count = Anzahl Felsen, height = größte Höhe über dem Wasser
 * @param {() => number} [rand]
 */
export function opSeaStacks(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 10) return err(ses.player, "Die Auswahl ist zu klein – mindestens 10 × 10 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const ROCK = ["minecraft:stone", "minecraft:stone", "minecraft:andesite", "minecraft:tuff", "minecraft:diorite"];
  const A = air();
  runEdit(ses.player, { label: "Felsnadeln", region: { min, max } }, function* (es) {
    // Wasserspiegel: höchstes Wasser in der Auswahl
    let wl = -Infinity;
    /** @type {Map<string, number>} */
    const G = new Map();
    let sum = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        for (let y = max.y; y >= min.y; y--) {
          const id = es.id(x, y, z);
          if (id === "minecraft:water") {
            wl = Math.max(wl, y);
            break;
          }
          if (id && isSolidId(id)) break;
        }
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) {
          G.set(x + "," + z, g);
          sum += g;
        }
      }
    if (!G.size) return;
    if (wl === -Infinity) {
      // noch kein Meer: Auswahl fluten, Rand bleibt Ufer
      wl = Math.round(sum / G.size) - 1;
      if (wl - 4 < min.y) return err(ses.player, "Die Auswahl braucht mehr Tiefe – etwa 5 Blöcke unter dem Boden.");
      for (const [k, g] of G) {
        const [x, z] = k.split(",").map(Number);
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        for (let y = Math.min(max.y, g + 1); y > wl; y--) es.set(x, y, z, A);
        if (edge) {
          for (let y = Math.min(g, wl) + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:sand"));
          es.set(x, wl + 1, z, P("minecraft:sand"));
          continue;
        }
        const depth = 3;
        for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:water"));
        es.set(x, wl - depth, z, P(rand() < 0.6 ? "minecraft:sand" : "minecraft:gravel"));
      }
      yield;
    }
    const hMax = Math.max(6, Math.min(max.y - wl - 2, o.height));
    /** @type {{x:number, z:number, r:number}[]} */
    const placed = [];
    for (let tries = 0; tries < o.count * 10 && placed.length < o.count; tries++) {
      const r = 1.5 + rand() * 2.5;
      const cx = min.x + r + 2 + rand() * (sx - 2 * r - 4);
      const cz = min.z + r + 2 + rand() * (sz - 2 * r - 4);
      if (!placed.every((p) => Math.hypot(p.x - cx, p.z - cz) > p.r + r + 2)) continue;
      placed.push({ x: cx, z: cz, r });
      const H = Math.round(hMax * (0.55 + 0.45 * rand()));
      const top = wl + H;
      const R = Math.ceil(r + 1.5);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(cx) + dx;
          const z = Math.round(cz) + dz;
          const d = Math.hypot(x - cx, z - cz);
          let y = top + 1;
          let colTop = -Infinity;
          for (y = top + 1; y > min.y; y--) {
            const t = (y - wl) / H; // 0 an der Wasserlinie, 1 oben
            // bauchig in der Mitte, an der Wasserlinie ausgewaschen, oben gerundet
            let rr = r * (1 + 0.25 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))));
            if (t >= -0.1 && t < 0.15) rr -= 0.8;
            if (t > 0.85) rr *= Math.sqrt(Math.max(0, (1 - t) / 0.15 + 0.05));
            const cur = es.id(x, y, z);
            if (t < -0.1 && cur && isSolidId(cur) && cur !== "minecraft:water") break; // Meeresgrund erreicht
            if (d > rr + (hashCell(x + y, z, 3) - 0.5) * 0.6) continue;
            es.set(x, y, z, P(ROCK[Math.floor(rand() * ROCK.length)]));
            colTop = Math.max(colTop, y);
          }
          if (colTop > wl + 2) {
            // grüne Kuppe
            es.set(x, colTop, z, P("minecraft:grass_block"));
            if (selContains(sel, x, colTop + 1, z) && rand() < 0.45) es.set(x, colTop + 1, z, P(rand() < 0.5 ? "minecraft:azalea_leaves" : "minecraft:oak_leaves", { persistent_bit: true }));
          }
        }
      // Ranken an den Seiten der Kuppe
      for (let dx = -R - 1; dx <= R + 1; dx++)
        for (let dz = -R - 1; dz <= R + 1; dz++) {
          const x = Math.round(cx) + dx;
          const z = Math.round(cz) + dz;
          if (rand() > 0.3) continue;
          for (let y = top; y > top - 4; y--) {
            if (es.id(x, y, z) !== "minecraft:air" || !selContains(sel, x, y, z)) continue;
            const att = /** @type {[number, number, number][]} */ ([[1, 0, 8], [-1, 0, 2], [0, 1, 1], [0, -1, 4]]).find(([ox, oz]) => /stone|andesite|tuff|diorite|grass_block/.test(es.id(x + ox, y, z + oz) ?? ""));
            if (!att) continue;
            const len = 2 + Math.floor(rand() * 5);
            for (let k = 0; k < len && y - k > wl + 1 && es.id(x, y - k, z) === "minecraft:air"; k++) es.set(x, y - k, z, P("minecraft:vine", { vine_direction_bits: att[2] }));
            break;
          }
        }
      yield;
    }
  });
}

/**
 * Höhlensee mit Lichtschacht in der Auswahl (die Auswahl reicht von der Oberfläche in die Tiefe): unter der Erde wird
 * eine große, gewölbte Höhle ausgehöhlt, deren Boden ein See füllt. Durch ein rundes Loch in der Decke fällt
 * Tageslicht auf eine kleine Moosinsel mit einem Azaleenbusch im See; von der Decke hängen Tropfsteine, am Ufer
 * wächst Moos. Die Höhlendecke bleibt mindestens 3 Blöcke dick.
 * @param {import("./state.js").Session} ses
 * @param {{depth:number, drip:number}} o depth = Seetiefe, drip = Tropfsteine in %
 * @param {() => number} [rand]
 */
export function opCaveLake(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 10) return err(ses.player, "Die Auswahl ist zu klein – mindestens 10 × 10 Blöcke.");
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const ecx = (min.x + max.x) / 2;
  const ecz = (min.z + max.z) / 2;
  const rx = sx / 2 - 1.5;
  const rz = sz / 2 - 1.5;
  runEdit(ses.player, { label: "Höhlensee", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let gMin = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        gMin = Math.min(gMin, g);
      }
    const yb = min.y + 1;
    const yt = gMin - 3;
    if (yt - yb < 6) return err(ses.player, "Die Auswahl reicht nicht tief genug – unter der Oberfläche werden mindestens 10 Blöcke gebraucht.");
    const cy = (yb + yt) / 2;
    const ry = (yt - yb) / 2;
    const wl = Math.min(Math.floor(cy), yb + Math.max(1, Math.min(8, o.depth)) - 1);
    const inside = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      const q = ((x - ecx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - ecz) / rz) ** 2;
      // oberhalb des Wassers etwas rau, darunter glatt (damit der See dicht bleibt)
      return y > wl ? q <= 1 + (hashCell(x, y, z) - 0.5) * 0.12 : q <= 1;
    };
    // Lichtschacht über dem See, etwas aus der Mitte
    const shx = Math.round(ecx + rx / 3);
    const shz = Math.round(ecz);
    const shR = 1.6;
    for (let x = min.x + 1; x < max.x; x++) {
      for (let z = min.z + 1; z < max.z; z++)
        for (let y = yb; y <= yt; y++) {
          if (!inside(x, y, z)) continue;
          es.set(x, y, z, y <= wl ? P("minecraft:water") : A);
        }
      yield;
    }
    // Ufer: Moos und Kies auf dem Höhlenboden über dem Wasser
    for (let x = min.x + 1; x < max.x; x++)
      for (let z = min.z + 1; z < max.z; z++)
        for (let y = wl + 1; y <= yt; y++) {
          if (!inside(x, y, z) || inside(x, y - 1, z)) continue;
          const r = rand();
          es.set(x, y - 1, z, P(r < 0.55 ? "minecraft:moss_block" : r < 0.8 ? "minecraft:gravel" : "minecraft:stone"));
          if (r < 0.2) es.set(x, y, z, P("minecraft:moss_carpet"));
          break;
        }
    yield;
    // Tropfsteine an der Decke
    for (let x = min.x + 1; x < max.x; x++)
      for (let z = min.z + 1; z < max.z; z++) {
        if (Math.hypot(x - shx, z - shz) <= shR + 1 || rand() * 100 >= o.drip * 0.3) continue;
        for (let y = yt; y > wl + 2; y--) {
          if (!inside(x, y, z)) continue;
          if (!inside(x, y - 1, z) || !inside(x, y - 2, z)) break;
          es.set(x, y, z, P("minecraft:pointed_dripstone", { dripstone_thickness: "tip", hanging: true }));
          break;
        }
      }
    // Schacht nach oben und Moosinsel darunter
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        const dd = Math.hypot(dx, dz);
        const x = shx + dx;
        const z = shz + dz;
        if (dd > shR + 0.5) continue;
        const g = G.get(x + "," + z) ?? yt + 3;
        for (let y = wl + 1; y <= g + 1; y++) es.set(x, y, z, A);
        es.set(x, wl, z, P("minecraft:moss_block"));
        es.set(x, wl + 1, z, dd < 0.5 ? P("minecraft:azalea") : P("minecraft:moss_carpet"));
      }
  });
}

/**
 * Tafelberg mit Wasserfall in der Auswahl: ein steiler Berg mit flacher Hochebene (Felswände aus Stein, Andesit und
 * Tuff in Bändern, Geröll am Fuß), oben Gras, ein paar Bäume und ein kleiner See. Aus dem See führt eine Rinne zur
 * Kante auf deiner Seite, von dort stürzt ein Wasserfall in ein Becken am Fuß des Bergs.
 * @param {import("./state.js").Session} ses
 * @param {{height:number, trees:number}} o height = Höhe der Hochebene über dem Boden, trees = Anzahl Bäume oben
 * @param {{x:number, z:number}} dir Blickrichtung (der Wasserfall liegt auf der Seite zu dir)
 * @param {() => number} [rand]
 */
export function opTableMountain(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20 × 20 Blöcke.");
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const rx = sx / 2 - 5;
  const rz = sz / 2 - 5;
  const seed = rand() * 6.28;
  const inside = (/** @type {number} */ x, /** @type {number} */ z) => {
    const a = Math.atan2(z - cz, x - cx);
    const q = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2;
    return q <= (1 + 0.12 * Math.sin(3 * a + seed) + 0.06 * Math.sin(7 * a + seed * 2)) ** 2;
  };
  const BANDS = ["minecraft:stone", "minecraft:andesite", "minecraft:stone", "minecraft:tuff", "minecraft:stone", "minecraft:diorite"];
  // Seite zum Spieler: auf eine Hauptrichtung runden
  const [ux, uz] = Math.abs(dir.x) >= Math.abs(dir.z) ? [-Math.sign(dir.x) || -1, 0] : [0, -Math.sign(dir.z) || -1];
  runEdit(ses.player, { label: "Tafelberg", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let gMin = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        gMin = Math.min(gMin, g);
      }
    if (gMin === Infinity) return;
    const top = Math.min(max.y - 8, gMin + Math.max(8, o.height));
    if (top - gMin < 6) return err(ses.player, "Die Auswahl ist zu niedrig für einen Tafelberg.");
    // Berg und Geröllhalde
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      if (inside(x, z)) {
        for (let y = g + 1; y <= top; y++) {
          const b = y === top ? "minecraft:grass_block" : y >= top - 2 ? "minecraft:dirt" : BANDS[(((y >> 1) % BANDS.length) + BANDS.length) % BANDS.length];
          es.set(x, y, z, P(b));
        }
        if (g >= top) es.set(x, top, z, P("minecraft:grass_block"));
      } else {
        // Geröll am Fuß: je näher an der Wand, desto höher
        let near = 0;
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) if (inside(x + ox, z + oz)) near = Math.max(near, Math.abs(ox) + Math.abs(oz) === 1 ? 2 : 1);
        for (let y = g + 1; y <= g + near; y++) es.set(x, y, z, P(hashCell(x, y, z) < 0.6 ? "minecraft:gravel" : "minecraft:cobblestone"));
      }
    }
    yield;
    // Kante auf deiner Seite suchen
    let ex = Math.round(cx);
    let ez = Math.round(cz);
    while (inside(ex + ux, ez + uz)) {
      ex += ux;
      ez += uz;
    }
    // See oben in der Mitte und Rinne zur Kante (Wasser auf Höhe der Oberkante, ringsum Gras)
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.hypot(dx, dz) > 2.3) continue;
        const x = Math.round(cx) + dx;
        const z = Math.round(cz) + dz;
        es.set(x, top, z, P("minecraft:water"));
        es.set(x, top - 1, z, P("minecraft:water"));
        es.set(x, top - 2, z, P("minecraft:gravel"));
      }
    for (let x = Math.round(cx), z = Math.round(cz); ; x += ux, z += uz) {
      es.set(x, top, z, P("minecraft:water"));
      es.set(x, top - 1, z, P("minecraft:stone"));
      // Seitenwände der Rinne sicherstellen (falls die Kante dort zurückspringt)
      for (const s of [-1, 1]) {
        const wx = x + uz * s;
        const wz = z + ux * s;
        if (!inside(wx, wz)) {
          const gg = G.get(wx + "," + wz) ?? gMin;
          for (let y = gg + 1; y <= top; y++) es.set(wx, y, wz, P(BANDS[(((y >> 1) % BANDS.length) + BANDS.length) % BANDS.length]));
        }
      }
      if (x === ex && z === ez) break;
    }
    // Becken am Fuß unter dem Wasserfall
    const px = ex + ux * 2;
    const pz = ez + uz * 2;
    const gp = G.get(px + "," + pz) ?? gMin;
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -3; dz <= 3; dz++) {
        const d = Math.hypot(dx, dz);
        const x = px + dx;
        const z = pz + dz;
        if (!G.has(x + "," + z) || inside(x, z)) continue;
        if (d <= 2.4) {
          for (let y = gp + 3; y > gp; y--) es.set(x, y, z, A);
          es.set(x, gp, z, P("minecraft:water"));
          es.set(x, gp - 1, z, P("minecraft:water"));
          es.set(x, gp - 2, z, P("minecraft:gravel"));
        } else if (d <= 3.6) {
          const gg = G.get(x + "," + z) ?? gp;
          for (let y = gg + 1; y <= gp; y++) es.set(x, y, z, P("minecraft:dirt"));
          if (!isSolidId(es.id(x, gp, z) ?? "")) es.set(x, gp, z, P("minecraft:mossy_cobblestone"));
        }
      }
    yield;
    // Bäume oben
    let placed = 0;
    for (let tries = 0; tries < o.trees * 10 && placed < o.trees; tries++) {
      const x = Math.round(cx + (rand() - 0.5) * rx * 1.4);
      const z = Math.round(cz + (rand() - 0.5) * rz * 1.4);
      if (!inside(x, z) || Math.hypot(x - cx, z - cz) < 4 || es.id(x, top, z) !== "minecraft:grass_block" || es.id(x, top + 1, z) !== "minecraft:air") continue;
      if (top + 7 > max.y) break;
      smallTree(es, sel, x, top, z, rand() < 0.5 ? "oak" : "birch", 4 + Math.floor(rand() * 2));
      placed++;
    }
  });
}

/**
 * Erdpyramiden in der Auswahl: auf dem vorhandenen Boden stehen schlanke, nach oben spitz zulaufende Lehmsäulen
 * (Terrakotta, gestampfter Schlamm, grobe Erde in Schichten), viele tragen einen Felsblock als Hut. Der Boden dazwischen
 * ist ausgewaschen (grobe Erde, Kies, Schlamm) mit vereinzelten Grasflecken und toten Büschen.
 * @param {import("./state.js").Session} ses
 * @param {{count:number, height:number}} o count = Anzahl Säulen, height = größte Höhe
 * @param {() => number} [rand]
 */
export function opEarthPillars(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 8) return err(ses.player, "Die Auswahl ist zu klein – mindestens 8 × 8 Blöcke.");
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const LAYERS = ["minecraft:hardened_clay", "minecraft:brown_terracotta", "minecraft:packed_mud", "minecraft:hardened_clay", "minecraft:coarse_dirt"];
  const CAP = ["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone", "minecraft:mossy_cobblestone"];
  runEdit(ses.player, { label: "Erdpyramiden", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y) continue;
        G.set(x + "," + z, g);
        // ausgewaschener Boden
        const r = rand();
        es.set(x, g, z, P(r < 0.4 ? "minecraft:coarse_dirt" : r < 0.6 ? "minecraft:gravel" : r < 0.75 ? "minecraft:packed_mud" : r < 0.9 ? "minecraft:dirt" : "minecraft:grass_block"));
        const above = es.id(x, g + 1, z);
        if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, g + 1, z, air());
        if (r > 0.97) es.set(x, g + 1, z, P("minecraft:deadbush"));
      }
    yield;
    const hMax = Math.max(5, Math.min(max.y - min.y - 4, o.height));
    /** @type {{x:number, z:number, r:number}[]} */
    const placed = [];
    for (let tries = 0; tries < o.count * 12 && placed.length < o.count; tries++) {
      const r0 = 1.2 + rand() * 1.3;
      const cx = min.x + 2 + rand() * (sx - 4);
      const cz = min.z + 2 + rand() * (sz - 4);
      if (!placed.every((p) => Math.hypot(p.x - cx, p.z - cz) >= p.r + r0 + 0.5)) continue;
      const g = G.get(Math.round(cx) + "," + Math.round(cz));
      if (g === undefined) continue;
      const H = Math.round(hMax * (0.45 + 0.55 * rand()));
      if (g + H + 3 > max.y) continue;
      placed.push({ x: cx, z: cz, r: r0 });
      const capped = rand() < 0.75;
      const R = Math.ceil(r0) + 1;
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(cx) + dx;
          const z = Math.round(cz) + dz;
          const gg = G.get(x + "," + z);
          if (gg === undefined) continue;
          const d = Math.hypot(x - cx, z - cz);
          for (let y = gg + 1; y <= g + H; y++) {
            const t = (y - g) / H;
            // Kegel mit leicht gewelltem Rand
            const rr = r0 * (1 - 0.65 * t) + 0.3 + 0.25 * Math.sin(y * 1.3 + cx);
            if (d > rr) continue;
            es.set(x, y, z, P(LAYERS[((y % LAYERS.length) + LAYERS.length) % LAYERS.length]));
          }
        }
      if (capped) {
        // Felsblock als Hut, breiter als die Spitze
        const cr = 1.3 + rand() * 0.6;
        for (let dx = -2; dx <= 2; dx++)
          for (let dz = -2; dz <= 2; dz++)
            for (let dy = 0; dy <= 2; dy++) {
              const x = Math.round(cx) + dx;
              const z = Math.round(cz) + dz;
              if ((dx / cr) ** 2 + (dz / cr) ** 2 + ((dy - 0.8) / 1.1) ** 2 > 1) continue;
              es.set(x, g + H + 1 + dy, z, P(CAP[Math.floor(rand() * CAP.length)]));
            }
      }
      yield;
    }
  });
}

/**
 * Sicheldünen (Barchane) in der Auswahl: auf einer flachen Sandebene stehen einzelne halbmondförmige Dünen. Zum Wind hin
 * steigen sie flach an, hinter dem scharfen Kamm fällt eine steile Rutschfläche ab, und die beiden Hörner zeigen in
 * Windrichtung (= Blickrichtung). Oben Sand, darunter Sandstein; die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{count:number, size:number}} o count = Anzahl Dünen, size = größter Radius
 * @param {{x:number, z:number}} wind Windrichtung (wohin der Wind weht)
 * @param {() => number} [rand]
 */
export function opBarchans(ses, o, wind, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  const sy = max.y - min.y + 1;
  if (Math.min(sx, sz) < 16 || sy < 8) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke und 8 hoch.");
  const L = Math.hypot(wind.x, wind.z) || 1;
  const wx = wind.x / L;
  const wz = wind.z / L;
  const b = min.y + Math.max(2, Math.round((sy - 1) * 0.25)); // Ebene
  const Rmax = Math.max(5, Math.min(16, o.size));
  /** @type {{x:number, z:number, R:number, H:number}[]} */
  const dunes = [];
  for (let tries = 0; tries < o.count * 15 && dunes.length < o.count; tries++) {
    const R = Math.max(4, Rmax * (0.5 + 0.5 * rand()));
    const x = min.x + R + rand() * Math.max(1, sx - 2 * R);
    const z = min.z + R + rand() * Math.max(1, sz - 2 * R);
    if (!dunes.every((d) => Math.hypot(d.x - x, d.z - z) > (d.R + R) * 0.9)) continue;
    dunes.push({ x, z, R, H: Math.min(max.y - b - 1, R * 0.5) });
  }
  /** Dünenhöhe über der Ebene an (x, z) */
  const height = (/** @type {number} */ x, /** @type {number} */ z) => {
    let best = 0;
    for (const d of dunes) {
      const dx = x - d.x;
      const dz = z - d.z;
      const a = dx * wx + dz * wz; // entlang des Windes
      const c = -dx * wz + dz * wx; // quer
      const q = c / d.R;
      if (Math.abs(q) > 1) continue;
      const w = Math.sqrt(1 - q * q);
      const crest = d.R * 0.8 * q * q; // Kamm biegt sich in Windrichtung → Hörner
      let h;
      if (a <= crest) h = d.H * w * (1 - (crest - a) / (d.R * 0.9)); // flache Luvseite
      else h = d.H * w - (a - crest) * 1.6; // steile Rutschfläche
      // innen hinter dem Kamm ausgehöhlt (Sichelform)
      if (a > crest && Math.abs(q) < 0.6) h -= (a - crest) * 0.8;
      best = Math.max(best, h);
    }
    return best;
  };
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  runEdit(ses.player, { label: "Sicheldünen", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        if (!selContains(sel, x, b, z)) continue;
        const top = b + Math.round(height(x, z));
        for (let y = min.y; y <= max.y; y++) {
          let blk = A;
          if (y <= top) blk = y >= top - 2 ? P("minecraft:sand") : P("minecraft:sandstone");
          else if (y === top + 1 && top === b && hashCell(x, z, 9) < 0.004) blk = P("minecraft:deadbush");
          es.set(x, y, z, blk);
        }
      }
      yield;
    }
  });
}

/**
 * Moränensee mit Findlingen in der Auswahl: in der Mitte ein ovaler, türkiser Bergsee (Grund aus Ton, Sand und
 * Prismarin), umschlossen von einem Moränenwall aus Kies, Geröll und Andesit mit Grasflecken. Ringsum und auf dem Wall
 * liegen große, einzelne Felsblöcke (Findlinge) aus Granit, Diorit und Andesit mit Moos obendrauf, einer ragt als
 * kleine Insel aus dem See.
 * @param {import("./state.js").Session} ses
 * @param {{depth:number, boulders:number}} o depth = Seetiefe, boulders = Anzahl Findlinge
 * @param {() => number} [rand]
 */
export function opMoraineLake(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const rx = sx / 2 - 5;
  const rz = sz / 2 - 5;
  const D = Math.max(2, Math.min(10, o.depth));
  const seed = rand() * 6.28;
  /** normierter Abstand zum Seemittelpunkt (1 = Seeufer) */
  const q = (/** @type {number} */ x, /** @type {number} */ z) => {
    const a = Math.atan2(z - cz, x - cx);
    return Math.hypot((x - cx) / rx, (z - cz) / rz) / (1 + 0.1 * Math.sin(3 * a + seed));
  };
  const ROCK = ["minecraft:granite", "minecraft:diorite", "minecraft:andesite", "minecraft:stone"];
  runEdit(ses.player, { label: "Moränensee", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let wl = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        if (q(x, z) <= 1.15) wl = Math.min(wl, g);
      }
    if (wl === Infinity || wl - D - 1 < min.y || wl + 6 > max.y) return err(ses.player, "Die Auswahl braucht mehr Höhe – etwa " + (D + 2) + " Blöcke unter und 6 über dem Boden.");
    // See und Moränenwall
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const qq = q(x, z);
      if (qq <= 1) {
        const depth = Math.max(1, Math.round(D * (1 - qq * qq)));
        for (let y = Math.max(g, wl) + 2; y > wl; y--) es.set(x, y, z, A);
        for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:water"));
        const r = hashCell(x, z, 5);
        es.set(x, wl - depth, z, P(r < 0.4 ? "minecraft:clay" : r < 0.7 ? "minecraft:prismarine" : "minecraft:sand"));
      } else if (qq <= 1.6) {
        // Wall: steigt vom Ufer an und fällt nach außen ab
        const t = (qq - 1) / 0.6;
        const h = wl + 1 + Math.round(3 * Math.sin(Math.PI * Math.min(1, t * 1.1)));
        const top = Math.max(g, h);
        for (let y = g + 1; y <= top; y++) {
          const r = hashCell(x, y, z);
          es.set(x, y, z, P(r < 0.5 ? "minecraft:gravel" : r < 0.8 ? "minecraft:cobblestone" : "minecraft:andesite"));
        }
        if (top <= g) es.set(x, top, z, P(hashCell(z, x, 7) < 0.5 ? "minecraft:gravel" : "minecraft:grass_block"));
        else if (hashCell(z, x, 7) < 0.3) es.set(x, top, z, P("minecraft:grass_block"));
      }
    }
    yield;
    // Findlinge: Ellipsoid-Felsblöcke, oben bemoost
    /** @type {{x:number, z:number, r:number}[]} */
    const placed = [];
    const boulder = (/** @type {number} */ bx, /** @type {number} */ bz, /** @type {number} */ r, /** @type {number} */ baseY) => {
      const id = ROCK[Math.floor(rand() * ROCK.length)];
      const R = Math.ceil(r);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          let topY = -Infinity;
          for (let dy = -1; dy <= R; dy++) {
            if ((dx / r) ** 2 + (dz / r) ** 2 + ((dy - r * 0.2) / (r * 0.8)) ** 2 > 1) continue;
            const x = Math.round(bx) + dx;
            const z = Math.round(bz) + dz;
            if (!selContains(sel, x, baseY + dy, z)) continue;
            es.set(x, baseY + dy, z, P(id));
            topY = baseY + dy;
          }
          if (topY > -Infinity && rand() < 0.5) es.set(Math.round(bx) + dx, topY, Math.round(bz) + dz, P("minecraft:moss_block"));
        }
    };
    // einer als Insel im See
    boulder(cx + rx * 0.3, cz, 2, wl);
    placed.push({ x: cx + rx * 0.3, z: cz, r: 2 });
    for (let tries = 0; tries < o.boulders * 12 && placed.length < o.boulders + 1; tries++) {
      const x = min.x + 2 + rand() * (sx - 4);
      const z = min.z + 2 + rand() * (sz - 4);
      if (q(x, z) < 1.05) continue;
      const r = 1.5 + rand() * 1.5;
      if (!placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r + 1)) continue;
      const g = groundY(es, Math.round(x), Math.round(z), max.y, max.y - min.y);
      if (g === null || g + r + 1 > max.y) continue;
      placed.push({ x, z, r });
      boulder(x, z, r, g + 1);
      yield;
    }
  });
}

/**
 * Bergwiese mit Almhütte in der Auswahl (am besten an einem Hang): auf dem vorhandenen Boden wächst eine Bergwiese mit
 * Gras und Blumengruppen (Kornblumen, Margeriten, Glockenblumen …), dazwischen kleine Findlinge. Vom höchsten Punkt
 * der Auswahl fließt ein schmaler Bach zum tiefsten, und auf einem eingeebneten Platz seitlich davon steht eine kleine
 * Almhütte aus Fichtenstämmen mit Satteldach, Tür, Fenster und Bank davor.
 * @param {import("./state.js").Session} ses
 * @param {{flowers:number, brook:boolean}} o flowers = Blumen in %, brook = Bach anlegen
 * @param {() => number} [rand]
 */
export function opAlpineMeadow(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 24) return err(ses.player, "Die Auswahl ist zu klein – mindestens 24 × 24 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const FLOWERS = FLOWER_SETS.high.concat(FLOWER_SETS.mid);
  const A = air();
  const seed = Math.floor(rand() * 100000);
  runEdit(ses.player, { label: "Bergwiese", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let hi = { x: 0, z: 0, g: -Infinity };
    let lo = { x: 0, z: 0, g: Infinity };
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 6) continue;
        G.set(x + "," + z, g);
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        if (edge && g > hi.g) hi = { x, z, g };
        if (edge && g < lo.g) lo = { x, z, g };
      }
    if (!G.size) return;
    // Wiese mit Blumengruppen
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      es.set(x, g, z, P("minecraft:grass_block"));
      const above = es.id(x, g + 1, z);
      if (above !== "minecraft:air" && !(above && isSolidId(above))) es.set(x, g + 1, z, A);
      const patch = fbm(x / 5 + seed, 0.2, z / 5, 2);
      const r = rand();
      if (patch > 0.1 && r * 100 < o.flowers) es.set(x, g + 1, z, P(FLOWERS[Math.floor(hashCell(Math.floor(x / 4), Math.floor(z / 4), seed) * FLOWERS.length)]));
      else if (r < 0.3) es.set(x, g + 1, z, P("minecraft:short_grass"));
    }
    yield;
    // Hütte: seitlich neben der Bachlinie (vom höchsten zum tiefsten Randpunkt), damit der Bach an ihr vorbeifließt
    const cx = (min.x + max.x) / 2;
    const cz = (min.z + max.z) / 2;
    const bl = Math.hypot(lo.x - hi.x, lo.z - hi.z);
    const px = bl ? -(lo.z - hi.z) / bl : 1;
    const pz = bl ? (lo.x - hi.x) / bl : 0;
    const off = Math.min(sx, sz) * 0.3;
    const hx = Math.round(cx + px * off);
    const hz = Math.round(cz + pz * off);
    const hg = G.get(hx + "," + hz) ?? Math.round((hi.g + lo.g) / 2);
    const logX = P("minecraft:spruce_log", { pillar_axis: "x" });
    const logZ = P("minecraft:spruce_log", { pillar_axis: "z" });
    const logY = P("minecraft:spruce_log");
    const roof = P("minecraft:dark_oak_planks");
    for (let dx = -4; dx <= 4; dx++)
      for (let dz = -4; dz <= 4; dz++) {
        const x = hx + dx;
        const z = hz + dz;
        if (!selContains(sel, x, hg, z)) continue;
        const g = G.get(x + "," + z) ?? hg;
        for (let y = g + 1; y <= hg; y++) es.set(x, y, z, P("minecraft:dirt"));
        for (let y = hg + 1; y <= Math.max(g, hg) + 1; y++) es.set(x, y, z, A);
        es.set(x, hg, z, P(Math.abs(dx) <= 3 && Math.abs(dz) <= 2 ? "minecraft:cobblestone" : "minecraft:grass_block"));
        G.set(x + "," + z, hg);
      }
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        const ex = Math.abs(dx) === 3;
        const ez = Math.abs(dz) === 2;
        for (let y = 1; y <= 3; y++) {
          let b = A;
          if (ex && ez) b = logY;
          else if (ez) b = logX;
          else if (ex) b = logZ;
          if (dz === 2 && dx === 0 && y <= 2) b = A; // Tür (Richtung +z)
          if (y === 2 && ez && dx === -2) b = P("minecraft:glass_pane");
          es.set(hx + dx, hg + y, hz + dz, b);
        }
      }
    for (let k = 0; k <= 3; k++)
      for (let dx = -4; dx <= 4; dx++)
        for (let dz = -3 + k; dz <= 3 - k; dz++) {
          const y = hg + 4 + k;
          if (Math.abs(dz) === 3 - k) es.set(hx + dx, y, hz + dz, roof);
          else if (Math.abs(dx) === 3) es.set(hx + dx, y, hz + dz, logZ);
          else if (Math.abs(dx) < 3) es.set(hx + dx, y, hz + dz, A);
        }
    es.set(hx + 2, hg + 1, hz + 3, P("minecraft:spruce_stairs")); // Bank vor der Hütte
    yield;
    // Findlinge
    for (let i = 0; i < Math.round((sx * sz) / 120); i++) {
      const x = min.x + 1 + Math.floor(rand() * (sx - 2));
      const z = min.z + 1 + Math.floor(rand() * (sz - 2));
      if (Math.abs(x - hx) <= 5 && Math.abs(z - hz) <= 5) continue;
      const g = G.get(x + "," + z);
      if (g === undefined) continue;
      const id = rand() < 0.5 ? "minecraft:mossy_cobblestone" : "minecraft:andesite";
      es.set(x, g + 1, z, P(id));
      if (rand() < 0.5) es.set(x + 1, g + 1, z, P("minecraft:cobblestone"));
    }
    // Bach vom höchsten zum tiefsten Randpunkt, um die Hütte herum
    if (o.brook !== false && hi.g - lo.g >= 0) {
      const mid = { x: Math.round(cx), y: Math.round((hi.g + lo.g) / 2) + 1, z: Math.round(cz) };
      // Endpunkte 5 Blöcke nach innen ziehen, damit der Bach samt Ufer in der Auswahl bleibt (Rückgängig)
      const inner = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a + 5, Math.min(b - 5, v));
      const pts = [
        { x: inner(hi.x, min.x, max.x), y: hi.g + 1, z: inner(hi.z, min.z, max.z) },
        { x: inner(mid.x, min.x, max.x), y: mid.y, z: inner(mid.z, min.z, max.z) },
        { x: inner(lo.x, min.x, max.x), y: lo.g + 1, z: inner(lo.z, min.z, max.z) },
      ];
      yield* brookGen(es, samplePath(pts, true), { stones: 12, reeds: 0 }, 0.6, seed);
    }
  });
}

/**
 * Kalksteinhöhle mit Sinterbecken in der Auswahl (von der Oberfläche in die Tiefe): unter der Erde wird eine gewölbte
 * Höhle ausgehöhlt, deren Boden in Terrassen abfällt. Jede Terrasse ist ein flaches Sinterbecken mit Wasser, an der
 * Kante eingefasst von einem Rand aus Kalzit. Von der Decke hängen Tropfsteine, auf den Rändern wachsen kleine
 * Stalagmiten, und einzelne Tropfsteinsäulen reichen vom Boden bis zur Decke. Die Decke bleibt mindestens 3 Blöcke dick.
 * @param {import("./state.js").Session} ses
 * @param {{step:number, drip:number}} o step = Länge einer Terrasse, drip = Tropfsteine in %
 * @param {() => number} [rand]
 */
export function opLimestoneCave(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const ecx = (min.x + max.x) / 2;
  const ecz = (min.z + max.z) / 2;
  const rx = sx / 2 - 1.5;
  const rz = sz / 2 - 1.5;
  const step = Math.max(2, Math.min(6, o.step));
  runEdit(ses.player, { label: "Kalksteinhöhle", region: { min, max } }, function* (es) {
    let gMin = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) gMin = Math.min(gMin, g);
      }
    const yb = min.y + 1;
    const yt = gMin - 3;
    if (yt - yb < 8) return err(ses.player, "Die Auswahl reicht nicht tief genug – unter der Oberfläche werden mindestens 12 Blöcke gebraucht.");
    const cy = (yb + yt) / 2;
    const ry = (yt - yb) / 2;
    const inside = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => ((x - ecx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - ecz) / rz) ** 2 <= 1;
    // Terrassenboden: fällt in x-Richtung stufenweise ab, höchstens bis zur Mitte der Höhle
    const nSteps = Math.ceil(sx / step);
    const floorY = (/** @type {number} */ x) => Math.min(Math.floor(cy), yb + 1 + Math.min(nSteps, Math.floor((max.x - x) / step)));
    const isRim = (/** @type {number} */ x) => floorY(x) !== floorY(x + 1); // letzte Spalte vor der nächsten, tieferen Stufe
    const calcite = P("minecraft:calcite");
    for (let x = min.x + 1; x < max.x; x++) {
      const fy = floorY(x);
      for (let z = min.z + 1; z < max.z; z++)
        for (let y = yb; y <= yt; y++) {
          if (!inside(x, y, z)) continue;
          let b = A;
          if (y < fy) b = P(hashCell(x, y, z) < 0.7 ? "minecraft:stone" : "minecraft:dripstone_block");
          else if (y === fy) b = calcite;
          else if (y === fy + 1) b = isRim(x) ? calcite : P("minecraft:water");
          es.set(x, y, z, b);
        }
      yield;
    }
    // Tropfsteine: an der Decke hängend, auf den Rändern stehend, einzelne Säulen
    const tipDown = P("minecraft:pointed_dripstone", { dripstone_thickness: "tip", hanging: true });
    const tipUp = P("minecraft:pointed_dripstone", { dripstone_thickness: "tip", hanging: false });
    for (let x = min.x + 2; x < max.x - 1; x++)
      for (let z = min.z + 2; z < max.z - 1; z++) {
        const fy = floorY(x);
        let ceil = -1;
        for (let y = yt; y > fy + 2; y--) if (inside(x, y, z) && !inside(x, y + 1, z)) ceil = y;
        if (ceil < 0) continue;
        const r = rand() * 100;
        if (r < o.drip * 0.04 && inside(x, fy + 2, z)) {
          // Säule vom Boden bis zur Decke
          for (let y = fy + 1; y <= ceil; y++) es.set(x, y, z, P("minecraft:dripstone_block"));
        } else if (r < o.drip * 0.3 && es.id(x, ceil - 1, z) === "minecraft:air") es.set(x, ceil, z, tipDown);
        else if (isRim(x) && r < o.drip * 0.45 && es.id(x, fy + 2, z) === "minecraft:air") es.set(x, fy + 2, z, tipUp);
      }
  });
}

/**
 * Wanderdüne am Waldrand in der Auswahl: auf dem vorhandenen Boden steht ein Wald; vom Wind her (Blickrichtung =
 * Windrichtung) schiebt sich eine große Sanddüne hinein. Auf der Luvseite steigt sie flach an, hinter dem Kamm fällt
 * eine steile Rutschfläche in den noch grünen Wald ab. Bäume in der Düne sind halb begraben – nur Stämme und kahle
 * Kronenreste ragen aus dem Sand, vorn liegen tote Büsche.
 * @param {import("./state.js").Session} ses
 * @param {{height:number, trees:number}} o height = Dünenhöhe, trees = Walddichte in %
 * @param {{x:number, z:number}} wind Windrichtung (wohin der Wind weht)
 * @param {() => number} [rand]
 */
export function opWanderingDune(ses, o, wind, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const alongX = Math.abs(wind.x) >= Math.abs(wind.z);
  const s = (alongX ? wind.x : wind.z) >= 0 ? 1 : -1;
  const La = alongX ? sx : sz;
  /** Abstand vom Luv-Rand in Windrichtung */
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (alongX ? (s > 0 ? x - min.x : max.x - x) : s > 0 ? z - min.z : max.z - z);
  const crest = La * 0.55;
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  runEdit(ses.player, { label: "Wanderdüne", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null && g < max.y) G.set(x + "," + z, g);
      }
    const Hd = Math.max(4, Math.min(max.y - Math.max(...G.values()) - 2, o.height));
    const duneH = (/** @type {number} */ a, /** @type {number} */ c) => {
      const wav = 1 + 0.15 * Math.sin(c / 4);
      const h = a <= crest ? Hd * (a / crest) * wav : Hd * wav - (a - crest) * 1.4;
      return Math.max(0, Math.round(h));
    };
    // Wald auf dem ganzen Gelände
    const step = 4;
    for (let gx = min.x + 2; gx <= max.x - 2; gx += step)
      for (let gz = min.z + 2; gz <= max.z - 2; gz += step) {
        if (rand() * 100 >= o.trees) continue;
        const x = gx + Math.floor(rand() * 2);
        const z = gz + Math.floor(rand() * 2);
        const g = G.get(x + "," + z);
        if (g === undefined || g + 9 > max.y) continue;
        smallTree(es, sel, x, g, z, rand() < 0.6 ? "oak" : "birch", 5 + Math.floor(rand() * 2));
      }
    yield;
    // Düne: Sand über dem Boden, Stämme bleiben stehen, Laub im Sand verschwindet, über dem Sand teils kahl
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const a = along(x, z);
      const c = alongX ? z : x;
      const h = duneH(a, c);
      if (h <= 0) continue;
      for (let y = g + 1; y <= g + h; y++) {
        const id = es.id(x, y, z) ?? "";
        if (/_log$/.test(id) && y > g + h - 2) continue; // Stämme schauen oben heraus
        if (selContains(sel, x, y, z)) es.set(x, y, z, P(y >= g + h - 1 ? "minecraft:sand" : "minecraft:sandstone"));
      }
      es.set(x, g, z, P("minecraft:sandstone"));
      // Kronen über der Düne sterben ab
      for (let y = g + h + 1; y <= Math.min(max.y, g + h + 8); y++) if (/_leaves$/.test(es.id(x, y, z) ?? "") && hashCell(x, y, z) < 0.65) es.set(x, y, z, A);
      if (a < crest * 0.8 && es.id(x, g + h + 1, z) === "minecraft:air" && hashCell(x, z, 31) < 0.03) es.set(x, g + h + 1, z, P("minecraft:deadbush"));
    }
  });
}

/**
 * Steppensee mit Salzkruste in der Auswahl: auf dem vorhandenen Boden liegt in der Mitte ein flacher, ovaler See
 * (1 Block Wasser über Ton), umgeben von einem weißen Salzrand aus Kalzit und Diorit. Dahinter trockener, rissiger
 * Schlammboden (gestampfter Schlamm mit Rissen aus grober Erde) und außen Steppe mit Gras, Büschen und toten Sträuchern.
 * @param {import("./state.js").Session} ses
 * @param {{salt:number}} o salt = Breite des Salzrands
 * @param {() => number} [rand]
 */
export function opSteppeLake(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 14) return err(ses.player, "Die Auswahl ist zu klein – mindestens 14 × 14 Blöcke.");
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const rx = sx / 2 - 1;
  const rz = sz / 2 - 1;
  const lake = 0.45; // Seeradius relativ zur Auswahl
  const saltW = Math.max(1, Math.min(6, o.salt)) / Math.min(rx, rz);
  const seed = rand() * 6.28;
  runEdit(ses.player, { label: "Steppensee", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let wl = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
      }
    const q = (/** @type {number} */ x, /** @type {number} */ z) => {
      const a = Math.atan2(z - cz, x - cx);
      return Math.hypot((x - cx) / rx, (z - cz) / rz) / (1 + 0.08 * Math.sin(4 * a + seed));
    };
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      if (q(x, z) <= lake + saltW + 0.15) wl = Math.min(wl, g);
    }
    if (wl === Infinity || wl - 2 < min.y) return;
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const qq = q(x, z);
      const clear = (/** @type {number} */ top) => {
        for (let y = top + 1; y <= Math.max(g, top) + 2; y++) if (es.id(x, y, z) !== "minecraft:air") es.set(x, y, z, A);
      };
      if (qq <= lake) {
        // flacher See
        clear(wl);
        es.set(x, wl, z, P("minecraft:water"));
        es.set(x, wl - 1, z, P(hashCell(x, z, 3) < 0.7 ? "minecraft:clay" : "minecraft:sand"));
      } else if (qq <= lake + saltW) {
        // Salzkruste auf Höhe des Wassers (dicht)
        clear(wl);
        for (let y = Math.min(g, wl); y <= wl; y++) es.set(x, y, z, P(hashCell(x, y, z) < 0.75 ? "minecraft:calcite" : "minecraft:diorite"));
      } else if (qq <= lake + saltW + 0.15) {
        // rissiger Schlamm
        const top = Math.max(g, wl);
        clear(top);
        for (let y = g + 1; y <= top; y++) es.set(x, y, z, P("minecraft:dirt"));
        const crack = (x + z) % 4 === 0 || (x - z + 1000) % 5 === 0;
        es.set(x, top, z, P(crack ? "minecraft:coarse_dirt" : "minecraft:packed_mud"));
      } else {
        // Steppe
        const r = rand();
        if (/grass_block|dirt/.test(es.id(x, g, z) ?? "")) es.set(x, g, z, P(r < 0.25 ? "minecraft:coarse_dirt" : "minecraft:grass_block"));
        if (es.id(x, g + 1, z) === "minecraft:air") {
          if (r > 0.97) es.set(x, g + 1, z, P("minecraft:deadbush"));
          else if (r > 0.6) es.set(x, g + 1, z, P("minecraft:short_grass"));
        }
      }
      if (++n % 128 === 0) yield;
    }
  });
}

/**
 * Salzwiesen mit Prielen am Deich in der Auswahl (Blickrichtung zählt): auf deiner Seite liegt hinter dem Deich eine
 * eingezäunte Schafweide mit Heuballen, dann quer durch die Auswahl ein grüner Deich mit schrägen Flanken und einem
 * Weg oben. Davor (in Blickrichtung) erstreckt sich flach die Salzwiese aus Gras mit Schlick- und Tonflecken, durch die
 * sich verzweigte Priele mit Schlammgrund ziehen, und Lahnungen (Zaunreihen) reichen Richtung Meer.
 * Deichhöhe und Anzahl der Priele einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{height:number, creeks:number}} o
 * @param {{x:number, z:number}} view
 * @param {() => number} [rand]
 */
export function opSaltMarsh(ses, o, view, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20 × 20 Blöcke.");
  const d = Math.abs(view.x) >= Math.abs(view.z) ? { x: Math.sign(view.x) || 1, z: 0 } : { x: 0, z: Math.sign(view.z) || 1 };
  const Hd = Math.max(2, Math.min(6, Math.round(o.height)));
  const nC = Math.max(1, Math.min(5, Math.round(o.creeks)));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const len = d.x ? sx : sz;
  const wid = d.x ? sz : sx;
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (d.x > 0 ? x - min.x : d.x < 0 ? max.x - x : d.z > 0 ? z - min.z : max.z - z);
  const across = (/** @type {number} */ x, /** @type {number} */ z) => (d.x ? z - min.z : x - min.x);
  const toXZ = (/** @type {number} */ t, /** @type {number} */ c) => (d.x ? [d.x > 0 ? min.x + t : max.x - t, min.z + c] : [min.x + c, d.z > 0 ? min.z + t : max.z - t]);
  const halfBase = 2 * Hd + 1;
  const tc = Math.max(halfBase + 6, Math.round(len * 0.35)); // Deichkrone
  const dikeH = (/** @type {number} */ t) => Math.max(0, Math.round(Hd - Math.max(0, Math.abs(t - tc) - 1) / 2));
  // Priele: vom Meeresrand Richtung Deich, mit Verzweigungen
  /** @type {Map<string, number>} 1 = Seitenpriel, 2 = Hauptpriel */
  const creek = new Map();
  const mark = (/** @type {number} */ t, /** @type {number} */ c, /** @type {number} */ w) => {
    if (t < tc + halfBase + 3 || t > len - 2 || c < 1 || c > wid - 2) return;
    const k = t + "," + c;
    creek.set(k, Math.max(creek.get(k) ?? 0, w));
  };
  for (let i = 0; i < nC; i++) {
    let c = Math.round(((i + 0.5) / nC) * wid);
    const ph = rand() * 6;
    for (let t = len - 2; t >= tc + halfBase + 3; t--) {
      c += Math.round(Math.sin(t / 4 + ph) * 0.8);
      const main = t > len * 0.6;
      mark(t, c, 2);
      if (main) mark(t, c + 1, 2);
      if ((len - t) % 7 === 3 && rand() < 0.8) {
        const s = rand() < 0.5 ? -1 : 1;
        let bc = c;
        for (let k = 1; k <= 4 + Math.floor(rand() * 5); k++) {
          bc += s;
          mark(t - Math.floor(k / 2), bc, 1);
        }
      }
    }
  }
  runEdit(ses.player, { label: "Salzwiese", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        low = Math.min(low, g);
      }
    if (!G.size) return;
    const base = Math.max(min.y + 3, Math.min(max.y - Hd - 3, low));
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const t = along(x, z);
      const c = across(x, z);
      const dh = dikeH(t);
      const top = base + dh;
      for (let y = Math.min(g, base - 3) + 1; y <= top; y++) es.set(x, y, z, P("minecraft:dirt"));
      for (let y = top + 1; y <= Math.min(max.y, Math.max(g, top) + 2); y++) es.set(x, y, z, A);
      if (dh > 0) {
        // Deich: Gras, oben ein Weg
        es.set(x, top, z, P(dh === Hd && Math.abs(t - tc) <= 0 ? "minecraft:grass_path" : "minecraft:grass_block"));
      } else if (t < tc) {
        // Schafweide hinter dem Deich
        es.set(x, top, z, P("minecraft:grass_block"));
        const fenceRow = t === 1 || t === tc - halfBase - 1 || c === 2 || c === wid - 3;
        const inside = t >= 1 && t <= tc - halfBase - 1 && c >= 2 && c <= wid - 3;
        const gate = t === 1 && c === Math.floor(wid / 2);
        if (inside && fenceRow && !gate) es.set(x, top + 1, z, P("minecraft:oak_fence"));
        else if (inside && hashCell(x, z, seed) < 0.012) es.set(x, top + 1, z, P("minecraft:hay_block"));
        else if (rand() < 0.3) es.set(x, top + 1, z, P("minecraft:short_grass"));
      } else {
        // Salzwiese mit Prielen
        const w = creek.get(t + "," + c) ?? 0;
        if (w > 0) {
          es.set(x, base, z, A);
          es.set(x, base - 1, z, P("minecraft:water"));
          if (w === 2) es.set(x, base - 2, z, P("minecraft:water"));
          es.set(x, w === 2 ? base - 3 : base - 2, z, P("minecraft:mud"));
        } else {
          const f = fbm(x / 5 + seed, 0.6, z / 5, 1);
          es.set(x, base, z, P(f > 0.35 ? "minecraft:mud" : f < -0.4 ? "minecraft:clay" : "minecraft:grass_block"));
          const lahnung = t > len * 0.7 && (c % 9 === 4 || c % 9 === 5) && t % 2 === 0;
          if (lahnung) es.set(x, base + 1, z, P("minecraft:oak_fence"));
          else if (f <= 0.35 && rand() < 0.35) es.set(x, base + 1, z, P(rand() < 0.9 ? "minecraft:short_grass" : "minecraft:allium"));
        }
      }
      if (++n % 256 === 0) yield;
    }
    // Treppe über den Deich aus Erdweg (in der Mitte)
    const cm = Math.floor(wid / 2);
    for (let t = tc - halfBase; t <= tc + halfBase; t++) {
      const [x, z] = toXZ(t, cm);
      if (!G.has(x + "," + z)) continue;
      es.set(x, base + dikeH(t), z, P("minecraft:grass_path"));
    }
  });
}

/**
 * Wasserfallkaskade im Dschungel in der Auswahl (Blickrichtung zählt): der Boden steigt in Blickrichtung in mehreren
 * Felsstufen an. Auf jeder Stufe liegt ein Becken mit bemoostem Rand, und aus jedem Becken fällt in der Mitte ein
 * Wasserfall über die Stufenkante ins nächste Becken darunter. An den Felswänden hängen Lianen, ringsum wachsen
 * Bambus, Dschungelbüsche, Farne und kleine Urwaldbäume mit Ranken. Anzahl Becken und Stufenhöhe einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{pools:number, step:number}} o
 * @param {{x:number, z:number}} view
 * @param {() => number} [rand]
 */
export function opJungleCascade(ses, o, view, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const d = Math.abs(view.x) >= Math.abs(view.z) ? { x: Math.sign(view.x) || 1, z: 0 } : { x: 0, z: Math.sign(view.z) || 1 };
  const len = d.x ? sx : sz;
  const wid = d.x ? sz : sx;
  const n = Math.max(2, Math.min(6, Math.round(o.pools), Math.floor(len / 6)));
  const st = Math.max(2, Math.min(5, Math.round(o.step)));
  const Lk = Math.floor(len / n);
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ stt = {}) => {
    const k = id + JSON.stringify(stt);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, stt);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (d.x > 0 ? x - min.x : d.x < 0 ? max.x - x : d.z > 0 ? z - min.z : max.z - z);
  const across = (/** @type {number} */ x, /** @type {number} */ z) => (d.x ? z - min.z : x - min.x);
  const cc = Math.floor(wid / 2);
  const vine = P("minecraft:vine", { vine_direction_bits: d.x > 0 ? 8 : d.x < 0 ? 2 : d.z > 0 ? 1 : 4 });
  runEdit(ses.player, { label: "Dschungel-Kaskade", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        low = Math.min(low, g);
      }
    if (!G.size) return;
    const base = Math.max(min.y + 4, Math.min(max.y - 10 - st * (n - 1), low));
    const segOf = (/** @type {number} */ t) => Math.min(n - 1, Math.floor(t / Lk));
    const hwAt = (/** @type {number} */ t) => Math.max(2, Math.round(wid * 0.22 + Math.sin(t / 2.5 + seed) * 1.2));
    /** Lage im Becken? @param {number} t @param {number} c */
    const inPool = (t, c) => {
      const k = segOf(t);
      const t0 = k * Lk + 1;
      const t1 = k === n - 1 ? Math.min(len - 3, (k + 1) * Lk - 2) : (k + 1) * Lk - 1;
      if (t < t0 || t > t1) return false;
      const edge = Math.min(t - t0, t1 - t);
      return Math.abs(c - cc) <= hwAt(t) - (edge < 1 ? 1 : 0);
    };
    let cnt = 0;
    /** @type {[number, number, number][]} */
    const trees = [];
    for (const [key, g] of G) {
      const [x, z] = key.split(",").map(Number);
      const t = along(x, z);
      const c = across(x, z);
      const k = segOf(t);
      const top = base + st * k;
      for (let y = Math.min(g, base - 3) + 1; y <= top; y++) es.set(x, y, z, P(y >= top - 1 ? "minecraft:dirt" : hashCell(x, y, z + seed) < 0.3 ? "minecraft:mossy_cobblestone" : "minecraft:stone"));
      for (let y = top + 1; y <= Math.min(max.y, Math.max(g, top) + 3); y++) es.set(x, y, z, A);
      const pool = inPool(t, c);
      // Wasserfall: Rinne an der vorderen Kante jeder höheren Stufe
      const fall = k > 0 && t === k * Lk && Math.abs(c - cc) <= 0;
      if (pool) {
        es.set(x, top, z, P("minecraft:water"));
        es.set(x, top - 1, z, P("minecraft:water"));
        es.set(x, top - 2, z, P(hashCell(x, z, seed) < 0.5 ? "minecraft:clay" : "minecraft:gravel"));
      } else if (fall) {
        es.set(x, top, z, P("minecraft:water"));
        es.set(x, top - 1, z, P("minecraft:mossy_cobblestone"));
      } else {
        const nearPool = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ot, oc]) => inPool(t + ot, c + oc));
        const step = k > 0 && t === k * Lk;
        es.set(x, top, z, P(nearPool || step ? (hashCell(z, x, seed) < 0.5 ? "minecraft:moss_block" : "minecraft:mossy_cobblestone") : hashCell(x, z, seed + 1) < 0.25 ? "minecraft:podzol" : "minecraft:grass_block"));
        const r = rand();
        if (top + 4 <= max.y && !nearPool && !step) {
          if (r < 0.06) {
            const h = 2 + Math.floor(rand() * 4);
            for (let y = 1; y <= h; y++) es.set(x, top + y, z, P("minecraft:bamboo"));
          } else if (r < 0.1) {
            es.set(x, top + 1, z, P("minecraft:jungle_log"));
            for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (selContains(sel, x + ox, top + 2, z + oz)) es.set(x + ox, top + 2, z + oz, P("minecraft:jungle_leaves", { persistent_bit: true }));
          } else if (r < 0.35) es.set(x, top + 1, z, P(r < 0.25 ? "minecraft:fern" : "minecraft:short_grass"));
          else if (r < 0.355 && top + 9 <= max.y) trees.push([x, top, z]);
        }
      }
      if (++cnt % 256 === 0) yield;
    }
    yield;
    // Lianen an den Stufenwänden (über dem Becken darunter, nicht am Wasserfall)
    for (const [key] of G) {
      const [x, z] = key.split(",").map(Number);
      const t = along(x, z);
      const c = across(x, z);
      const k = segOf(t + 1); // Stufe, deren Wand direkt hinter dieser Spalte steht
      if (k === 0 || t + 1 !== k * Lk || Math.abs(c - cc) <= 1 || hashCell(x, z, seed + 3) < 0.4) continue;
      const len2 = 1 + Math.floor(hashCell(z, x, seed + 4) * (st - 1));
      const topHi = base + st * k;
      for (let i = 0; i < len2; i++) if (es.id(x, topHi - i, z) === "minecraft:air") es.set(x, topHi - i, z, vine);
    }
    // Kleine Urwaldbäume mit Ranken
    for (const [x, y, z] of trees) {
      const h = 5 + Math.floor(rand() * 3);
      for (let k = 1; k <= h; k++) es.set(x, y + k, z, P("minecraft:jungle_log"));
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++)
          for (let dy = 0; dy <= 1; dy++) {
            if (Math.abs(dx) + Math.abs(dz) > 3 - dy) continue;
            const px = x + dx;
            const pz = z + dz;
            if (!selContains(sel, px, y + h + dy, pz) || es.id(px, y + h + dy, pz) !== "minecraft:air") continue;
            es.set(px, y + h + dy, pz, P("minecraft:jungle_leaves", { persistent_bit: true }));
          }
    }
  });
}

/**
 * Eiszeit-Findlingsfeld mit Toteisseen in der Auswahl: der Boden wird zu einer welligen Moränenlandschaft aus Gras mit
 * Kies- und Geröllflecken. In Senken liegen kleine, runde Toteisseen mit Schilf am Ufer, und überall liegen große,
 * halb eingesunkene Findlinge aus Granit, Diorit, Andesit und Stein, dazu ein paar Birken. Hügelhöhe, Anzahl Seen und
 * Findlinge einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{relief:number, lakes:number, boulders:number}} o
 * @param {() => number} [rand]
 */
export function opGlacialField(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20 × 20 Blöcke.");
  const relief = Math.max(2, Math.min(10, Math.round(o.relief)));
  const nL = Math.max(0, Math.min(8, Math.round(o.lakes)));
  const nB = Math.max(0, Math.min(20, Math.round(o.boulders)));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  runEdit(ses.player, { label: "Findlingsfeld", region: { min, max } }, function* (es) {
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) low = Math.min(low, g);
      }
    if (low === Infinity) return;
    const base = Math.max(min.y + 5, Math.min(max.y - relief - 6, low));
    // Höhenkarte: wellige Moränenhügel, zum Rand hin auslaufend
    /** @type {Map<string, number>} */
    const H = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const e = Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
        const fade = Math.min(1, e / 4);
        const f = (fbm(x / 9 + seed, 0.2, z / 9, 2) + 0.6) / 1.2;
        H.set(x + "," + z, base + Math.round(Math.max(0, f) * relief * fade));
      }
    // Toteisseen in Senken
    /** @type {{x:number, z:number, r:number, wl:number}[]} */
    const lakes = [];
    for (let tries = 0; lakes.length < nL && tries < nL * 40; tries++) {
      const r = 2 + rand() * 3;
      const x = Math.round(min.x + r + 3 + rand() * (sx - 2 * r - 6));
      const z = Math.round(min.z + r + 3 + rand() * (sz - 2 * r - 6));
      if (lakes.some((l) => Math.hypot(l.x - x, l.z - z) < l.r + r + 3)) continue;
      // Wasserspiegel: tiefster Punkt auf dem Uferring minus 1
      let rim = Infinity;
      for (let a = 0; a < 24; a++) {
        const th = (a / 24) * Math.PI * 2;
        const hx = Math.round(x + Math.cos(th) * (r + 1.5));
        const hz = Math.round(z + Math.sin(th) * (r + 1.5));
        rim = Math.min(rim, H.get(hx + "," + hz) ?? Infinity);
      }
      if (rim === Infinity) continue;
      lakes.push({ x, z, r, wl: rim - 1 });
    }
    let cnt = 0;
    for (const [key, h] of H) {
      const [x, z] = key.split(",").map(Number);
      const g = groundY(es, x, z, max.y, max.y - min.y) ?? base;
      const lake = lakes.find((l) => Math.hypot(x - l.x, z - l.z) <= l.r);
      const shore = !lake && lakes.find((l) => Math.hypot(x - l.x, z - l.z) <= l.r + 1.6);
      let top = h;
      if (shore) top = Math.max(h, shore.wl + 1);
      if (lake) top = lake.wl - 1 - Math.round(2 * (1 - Math.hypot(x - lake.x, z - lake.z) / lake.r));
      for (let y = Math.min(g, base - 3) + 1; y <= top; y++) es.set(x, y, z, P(y < top - 2 ? "minecraft:gravel" : "minecraft:dirt"));
      for (let y = top + 1; y <= Math.min(max.y, Math.max(g, top) + 2); y++) es.set(x, y, z, A);
      if (lake) {
        es.set(x, top, z, P(hashCell(x, z, seed) < 0.5 ? "minecraft:mud" : "minecraft:clay"));
        for (let y = top + 1; y <= lake.wl; y++) es.set(x, y, z, P("minecraft:water"));
      } else {
        const f = fbm(x / 4 + seed, 0.9, z / 4, 1);
        es.set(x, top, z, P(f > 0.4 ? "minecraft:gravel" : f < -0.45 ? "minecraft:coarse_dirt" : "minecraft:grass_block"));
        const r = rand();
        if (shore && r < 0.3 && top + 2 <= max.y) for (let y = 1; y <= 2; y++) es.set(x, top + y, z, P("minecraft:reeds"));
        else if (f <= 0.4 && r < 0.3) es.set(x, top + 1, z, P("minecraft:short_grass"));
      }
      if (++cnt % 256 === 0) yield;
    }
    yield;
    // Findlinge: große, halb eingesunkene Felsblöcke
    const ROCK = ["minecraft:granite", "minecraft:diorite", "minecraft:andesite", "minecraft:stone", "minecraft:granite"];
    for (let i = 0, tries = 0; i < nB && tries < nB * 20; tries++) {
      const R = 1.5 + rand() * 1.5;
      const x = Math.round(min.x + R + 2 + rand() * (sx - 2 * R - 4));
      const z = Math.round(min.z + R + 2 + rand() * (sz - 2 * R - 4));
      if (lakes.some((l) => Math.hypot(l.x - x, l.z - z) < l.r + R + 1)) continue;
      const g = H.get(x + "," + z) ?? base;
      const kind = ROCK[Math.floor(rand() * ROCK.length)];
      const cy = g + Math.round(R * 0.4);
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++)
          for (let dy = -3; dy <= 3; dy++) {
            if ((dx * dx + dz * dz) / (R * R) + (dy * dy) / (R * R * 0.6) > 1) continue;
            if (!selContains(sel, x + dx, cy + dy, z + dz)) continue;
            es.set(x + dx, cy + dy, z + dz, P(hashCell(dx, dy, dz + i) < 0.15 ? "minecraft:mossy_cobblestone" : kind));
          }
      i++;
    }
    // ein paar Birken
    for (let i = 0; i < Math.round((sx * sz) / 300); i++) {
      const x = min.x + 3 + Math.floor(rand() * (sx - 6));
      const z = min.z + 3 + Math.floor(rand() * (sz - 6));
      if (lakes.some((l) => Math.hypot(l.x - x, l.z - z) < l.r + 3)) continue;
      const g = H.get(x + "," + z) ?? base;
      if (es.id(x, g, z) !== "minecraft:grass_block" || g + 8 > max.y) continue;
      smallTree(es, sel, x, g, z, "birch", 4 + Math.floor(rand() * 2));
    }
  });
}

/**
 * Rhododendron-Bergheide in der Auswahl: auf dem vorhandenen Boden eine Bergheide aus Gras, Podsol, grober Erde und
 * Moos mit vielen Zwergsträuchern – Polster aus blühendem Azaleenlaub in Rosa und Grün, blühende Azaleen, Zierlauch in
 * Lila und rosa Blütenblätter –, dazwischen bemooste Felsblöcke aus Granit und Andesit. Ein schmales Rinnsal zieht vom
 * höchsten zum tiefsten Randpunkt. Strauchdichte, Felsblöcke und Rinnsal einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{shrubs:number, rocks:number, brook:boolean}} o shrubs = Sträucher in %
 * @param {() => number} [rand]
 */
export function opRhodoHeath(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const pct = Math.max(0, Math.min(50, o.shrubs));
  const nR = Math.max(0, Math.min(20, Math.round(o.rocks)));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const GROUND = ["minecraft:grass_block", "minecraft:grass_block", "minecraft:podzol", "minecraft:coarse_dirt", "minecraft:moss_block"];
  runEdit(ses.player, { label: "Rhododendron-Heide", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let hi = { x: 0, z: 0, g: -Infinity };
    let lo = { x: 0, z: 0, g: Infinity };
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 4) continue;
        G.set(x + "," + z, g);
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        if (edge && g > hi.g) hi = { x, z, g };
        if (edge && g < lo.g) lo = { x, z, g };
      }
    if (!G.size) return;
    let n = 0;
    const flower = P("minecraft:flowering_azalea_leaves", { persistent_bit: true });
    const green = P("minecraft:azalea_leaves", { persistent_bit: true });
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      for (let y = g + 1; y <= Math.min(max.y, g + 2); y++) {
        const a = es.id(x, y, z);
        if (a !== "minecraft:air" && !(a && isSolidId(a))) es.set(x, y, z, A);
      }
      es.set(x, g, z, P(GROUND[Math.floor(hashCell(x, z, seed) * GROUND.length)]));
      const patch = fbm(x / 5 + seed, 0.4, z / 5, 1) > 0.05; // Strauchgruppen
      const r = rand() * 100;
      if (patch && r < pct) {
        es.set(x, g + 1, z, rand() < 0.65 ? flower : green);
        if (rand() < 0.3 && g + 2 <= max.y) es.set(x, g + 2, z, flower);
      } else if (r < pct + 8) es.set(x, g + 1, z, P(r < pct + 3 ? "minecraft:flowering_azalea" : r < pct + 5 ? "minecraft:allium" : "minecraft:pink_petals", { growth: 3 }));
      else if (r < pct + 30) es.set(x, g + 1, z, P("minecraft:short_grass"));
      if (++n % 256 === 0) yield;
    }
    yield;
    // Bemooste Felsblöcke
    const keys = [...G.keys()];
    for (let i = 0; i < nR; i++) {
      const [x, z] = keys[Math.floor(rand() * keys.length)].split(",").map(Number);
      const g = G.get(x + "," + z) ?? 0;
      const kind = rand() < 0.5 ? "minecraft:granite" : "minecraft:andesite";
      for (const [ox, oz, dy] of [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1], [0, 0, 2], [1, 0, 2]]) {
        if (!selContains(sel, x + ox, g + dy, z + oz)) continue;
        es.set(x + ox, g + dy, z + oz, P(dy === 2 && rand() < 0.5 ? "minecraft:moss_block" : kind));
      }
    }
    // Rinnsal vom höchsten zum tiefsten Randpunkt
    if (o.brook !== false) {
      const inner = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a + 4, Math.min(b - 4, v));
      let p0 = { x: inner(hi.x, min.x, max.x), y: hi.g + 1, z: inner(hi.z, min.z, max.z) };
      let p1 = { x: inner(lo.x, min.x, max.x), y: lo.g + 1, z: inner(lo.z, min.z, max.z) };
      if (Math.hypot(p0.x - p1.x, p0.z - p1.z) < 8) {
        // ebener Boden: einfach quer durch die Auswahl
        p0 = { x: min.x + 4, y: hi.g + 1, z: Math.round((min.z + max.z) / 2) };
        p1 = { x: max.x - 4, y: lo.g + 1, z: Math.round((min.z + max.z) / 2) + 3 };
      }
      yield* brookGen(es, samplePath([p0, p1], true), { stones: 0, reeds: 0 }, 0.5, seed);
    }
  });
}

/**
 * Schneefeld mit Gletschertor in der Auswahl (Blickrichtung = bergauf): vorne ein Vorfeld aus Kies und Geröll, dahinter
 * steigt ein verschneiter Hang an. In der Mitte liegt eine Gletscherzunge aus Packeis mit Schneedecke, die zu dir hin
 * mit einer steilen Eiswand endet. In der Wand öffnet sich ein Gletschertor – eine gewölbte Eishöhle mit Wänden aus
 * Blaueis –, aus der ein Schmelzwasserbach über das Vorfeld fließt. Hanghöhe und Eisdicke einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{height:number, thick:number}} o
 * @param {{x:number, z:number}} view
 * @param {() => number} [rand]
 */
export function opGlacierGate(ses, o, view, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20 × 20 Blöcke.");
  const d = Math.abs(view.x) >= Math.abs(view.z) ? { x: Math.sign(view.x) || 1, z: 0 } : { x: 0, z: Math.sign(view.z) || 1 };
  const len = d.x ? sx : sz;
  const wid = d.x ? sz : sx;
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (d.x > 0 ? x - min.x : d.x < 0 ? max.x - x : d.z > 0 ? z - min.z : max.z - z);
  const across = (/** @type {number} */ x, /** @type {number} */ z) => (d.x ? z - min.z : x - min.x);
  const cc = Math.floor(wid / 2);
  const t0 = Math.round(len * 0.4); // Gletscherstirn
  const gw = Math.max(4, Math.round(wid * 0.28));
  const Hs = Math.max(4, Math.min(20, Math.round(o.height)));
  const Th = Math.max(5, Math.min(12, Math.round(o.thick)));
  const caveDepth = Math.min(8, len - t0 - 3);
  runEdit(ses.player, { label: "Gletschertor", region: { min, max } }, function* (es) {
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) low = Math.min(low, g);
      }
    if (low === Infinity) return;
    const base = Math.max(min.y + 3, Math.min(max.y - Hs - Th - 3, low));
    const slopeAt = (/** @type {number} */ t) => (t < t0 ? 0 : Math.round(((t - t0) / Math.max(1, len - t0)) * Hs));
    let n = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const t = along(x, z);
        const c = across(x, z);
        const g = groundY(es, x, z, max.y, max.y - min.y) ?? base;
        const ground = base + slopeAt(t);
        const dc = Math.abs(c - cc);
        const iceH = t >= t0 && dc <= gw ? Math.round(Th * Math.sqrt(Math.max(0, 1 - (dc / (gw + 0.5)) ** 2))) : 0;
        const top = ground + iceH;
        for (let y = Math.min(g, base - 2) + 1; y <= Math.min(max.y, Math.max(g, top) + 2); y++) {
          let b = A;
          if (y <= ground) b = y === ground ? P(t < t0 ? (hashCell(x, z, seed) < 0.6 ? "minecraft:gravel" : "minecraft:cobblestone") : iceH > 0 ? "minecraft:stone" : "minecraft:snow") : P("minecraft:stone");
          else if (y <= top) b = P(y === top ? "minecraft:snow" : t === t0 && hashCell(c, y, seed) < 0.4 ? "minecraft:blue_ice" : "minecraft:packed_ice");
          es.set(x, y, z, b);
        }
        // Gletschertor: gewölbte Höhle in der Stirn, Wände aus Blaueis
        if (t >= t0 && t <= t0 + caveDepth && dc <= 3) {
          for (let y = base + 1; y <= base + 5; y++) {
            const inside = (dc / 2.6) ** 2 + ((y - base) / 4.6) ** 2 <= 1;
            const shell = (dc / 3.6) ** 2 + ((y - base) / 5.6) ** 2 <= 1;
            if (inside) es.set(x, y, z, A);
            else if (shell && y <= top) es.set(x, y, z, P("minecraft:blue_ice"));
          }
          es.set(x, base, z, P("minecraft:gravel"));
        }
        // Schmelzwasserbach aus dem Tor über das Vorfeld
        if (dc === 0 && t >= 1 && t <= t0 + caveDepth) {
          es.set(x, base, z, P("minecraft:water"));
          es.set(x, base - 1, z, P("minecraft:gravel"));
        }
        if (++n % 256 === 0) yield;
      }
    yield;
    // Findlinge und Geröll auf dem Vorfeld
    for (let i = 0; i < Math.round(wid / 3); i++) {
      const t = 2 + Math.floor(rand() * (t0 - 4));
      const c = 1 + Math.floor(rand() * (wid - 2));
      if (Math.abs(c - cc) <= 2) continue;
      const [x, z] = d.x ? [d.x > 0 ? min.x + t : max.x - t, min.z + c] : [min.x + c, d.z > 0 ? min.z + t : max.z - t];
      es.set(x, base + 1, z, P(rand() < 0.5 ? "minecraft:andesite" : "minecraft:cobblestone"));
    }
  });
}

/**
 * Mangroven-Lagune in der Auswahl: flaches Wasser über Schlammgrund auf Höhe des tiefsten Bodens, dazwischen
 * Schlammbänke, auf denen Mangroven mit Stelzwurzeln und flacher Krone wachsen. Zwischen den Bänken winden sich
 * schmale, tiefere Wasserwege, im Flachwasser stehen Seegras und Seerosen, am Rand liegt ein Schlammufer.
 * Anzahl der Mangroven und Anteil der Schlammbänke einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{trees:number, banks:number}} o trees = Anzahl Mangroven, banks = Schlammbänke in %
 * @param {() => number} [rand]
 */
export function opMangroveLagoon(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const nT = Math.max(0, Math.min(20, Math.round(o.trees)));
  const bankThr = 0.35 - (Math.max(5, Math.min(60, o.banks)) / 100) * 0.7; // mehr Bänke = niedrigere Schwelle
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  runEdit(ses.player, { label: "Mangroven-Lagune", region: { min, max } }, function* (es) {
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) low = Math.min(low, g);
      }
    if (low === Infinity) return;
    const wl = Math.max(min.y + 5, Math.min(max.y - 12, low));
    /** @type {[number, number][]} */
    const banks = [];
    let n = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y) ?? wl;
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        const f = fbm(x / 7 + seed, 0.3, z / 7, 2);
        const channel = Math.abs(fbm(x / 11 + seed, 4.1, z / 11, 1)) < 0.07;
        const bank = edge || (!channel && f > bankThr);
        const depth = channel ? 3 : f > bankThr - 0.15 ? 1 : 2;
        for (let y = Math.min(g, wl - 4) + 1; y <= Math.min(max.y, Math.max(g, wl + 1) + 2); y++) {
          let b = A;
          if (bank) b = y <= wl + 1 ? P(y === wl + 1 ? (hashCell(x, z, seed) < 0.2 ? "minecraft:moss_block" : "minecraft:mud") : "minecraft:mud") : A;
          else if (y <= wl - depth) b = P(y === wl - depth ? (hashCell(x, z, seed + 1) < 0.7 ? "minecraft:mud" : "minecraft:clay") : "minecraft:dirt");
          else if (y <= wl) b = P("minecraft:water");
          es.set(x, y, z, b);
        }
        if (!bank && hashCell(z, x, seed + 2) < 0.08) es.set(x, wl + 1, z, P("minecraft:waterlily"));
        else if (!bank && depth >= 2 && hashCell(x, z, seed + 3) < 0.15) es.set(x, wl - depth + 1, z, P("minecraft:seagrass"));
        if (bank && !edge && x > min.x + 4 && x < max.x - 4 && z > min.z + 4 && z < max.z - 4) banks.push([x, z]);
        if (++n % 256 === 0) yield;
      }
    yield;
    // Mangroven auf den Bänken, mit Abstand
    /** @type {[number, number][]} */
    const placed = [];
    for (let tries = 0; placed.length < nT && tries < nT * 30 && banks.length; tries++) {
      const [x, z] = banks[Math.floor(rand() * banks.length)];
      if (placed.some(([px, pz]) => Math.abs(px - x) + Math.abs(pz - z) < 6)) continue;
      if (wl + 11 > max.y) break;
      growMangrove(es, x, wl, z, rand());
      placed.push([x, z]);
      yield;
    }
  });
}

/**
 * Fichte (schmaler Kegel aus dauerhaften Fichtennadeln) für Landschaften in der Auswahl.
 * @param {import("./edit.js").EditSession} es @param {import("./selection.js").Selection} sel
 * @param {number} x @param {number} y Boden @param {number} z @param {number} h Stammhöhe
 */
function spruceCone(es, sel, x, y, z, h) {
  const log = BlockPermutation.resolve("minecraft:spruce_log");
  const leaves = BlockPermutation.resolve("minecraft:spruce_leaves", { persistent_bit: true });
  for (let k = 1; k <= h; k++) if (selContains(sel, x, y + k, z)) es.set(x, y + k, z, log);
  for (let k = 2; k <= h + 1; k++) {
    const r = k === h + 1 ? 0 : k >= h - 1 ? 1 : (h - k) % 2 === 0 ? 2 : 1;
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > r + (r === 2 ? 1 : 0)) continue;
        const px = x + dx;
        const py = y + k;
        const pz = z + dz;
        if (selContains(sel, px, py, pz) && es.id(px, py, pz) === "minecraft:air") es.set(px, py, pz, leaves);
      }
  }
}

/**
 * Zerklüftete Fjordküste in der Auswahl (Blickrichtung = zum Meer): hinten felsiges Hochland mit Fichten, das in
 * Steilklippen zum Meer abfällt. Mehrere schmale, gewundene Fjorde schneiden tief ins Land, zur Mündung hin breiter;
 * auch an ihren Ufern stehen Klippen. Draußen im Meer liegen kleine, flache Felsinseln (Schären) mit Moos. Die
 * Auswahl wird neu gefüllt. Anzahl Fjorde, Schären und Klippenhöhe einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{fjords:number, skerries:number, cliff:number}} o
 * @param {{x:number, z:number}} dir Blickrichtung (zum Meer hin)
 * @param {() => number} [rand]
 */
export function opFjordCoast(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 16 || Math.min(sx, sz) < 32) return err(ses.player, "Die Auswahl ist zu klein – mindestens 32×16×32 Blöcke.");
  const d = Math.abs(dir.x) >= Math.abs(dir.z) ? { x: Math.sign(dir.x) || 1, z: 0 } : { x: 0, z: Math.sign(dir.z) || 1 };
  const len = d.x ? sx : sz;
  const wid = d.x ? sz : sx;
  const seaY = min.y + Math.max(5, Math.round((sy - 1) * 0.3));
  const cliffH = Math.max(4, Math.min(max.y - seaY - 4, Math.round(o.cliff)));
  const seed = rand() * 1000;
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (d.x > 0 ? x - min.x : d.x < 0 ? max.x - x : d.z > 0 ? z - min.z : max.z - z);
  const across = (/** @type {number} */ x, /** @type {number} */ z) => (d.x ? z - min.z : x - min.x);
  const idx = (/** @type {number} */ x, /** @type {number} */ z) => (x - min.x) * sz + (z - min.z);
  const coastT = (/** @type {number} */ c) => len * 0.55 + fbm(c / 9 + seed, 0.3, 0.7, 2) * len * 0.08;
  const N = Math.max(0, Math.min(5, Math.round(o.fjords)));
  const fj = Array.from({ length: N }, (_, k) => ({
    c: wid * ((k + 0.5) / N) + (rand() - 0.5) * (wid / N) * 0.3,
    tEnd: len * (0.1 + rand() * 0.15),
    ph: rand() * 6.28,
  }));
  // Wasser-Maske: Meer vor der Küstenlinie und die Fjorde
  const water = new Uint8Array(sx * sz);
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const t = along(x, z);
      const c = across(x, z);
      const ct = coastT(c);
      let w = t > ct;
      for (const f of fj) {
        if (w || t < f.tEnd) continue;
        const cc = f.c + Math.sin(t / 7 + f.ph) * 3;
        const hw = 1.2 + 2.8 * Math.min(1, (t - f.tEnd) / Math.max(1, ct - f.tEnd));
        if (Math.abs(c - cc) <= hw) w = true;
      }
      if (w) water[idx(x, z)] = 1;
    }
  // Abstand zum Wasser (an Land) bzw. zum Land (im Wasser)
  const bfs = (/** @type {number} */ from) => {
    const dist = new Int16Array(sx * sz).fill(-1);
    /** @type {number[]} */
    let q = [];
    for (let i = 0; i < sx * sz; i++) if (water[i] === from) ((dist[i] = 0), q.push(i));
    while (q.length) {
      /** @type {number[]} */
      const nq = [];
      for (const i of q) {
        const x = Math.floor(i / sz);
        const z = i % sz;
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + ox;
          const nz = z + oz;
          if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue;
          const j = nx * sz + nz;
          if (dist[j] >= 0) continue;
          dist[j] = dist[i] + 1;
          nq.push(j);
        }
      }
      q = nq;
    }
    return dist;
  };
  const dLand = bfs(1); // an Land: Abstand zum Wasser
  const dSea = bfs(0); // im Wasser: Abstand zum Land
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const i = idx(x, z);
      const t = along(x, z);
      let h;
      if (water[i]) h = seaY - 1 - Math.min(8, Math.round(dSea[i] * 0.8));
      else {
        const rise = Math.min(1, dLand[i] / 3); // Steilklippe in drei Blöcken
        h = seaY + 1 + Math.round(cliffH * rise + (1 - t / len) * 4 * Math.min(1, dLand[i] / 6) + fbm(x / 6 + seed, 1.1, z / 6, 2) * 2);
      }
      H.set(x + "," + z, Math.max(min.y + 1, Math.min(max.y - 3, h)));
    }
  // Schären: kleine flache Felsinseln draußen im Meer
  /** @type {Set<string>} */
  const skerry = new Set();
  const K = Math.max(0, Math.min(20, Math.round(o.skerries)));
  for (let k = 0, tries = 0; k < K && tries < K * 30; tries++) {
    const x = min.x + 2 + Math.floor(rand() * (sx - 4));
    const z = min.z + 2 + Math.floor(rand() * (sz - 4));
    const i = idx(x, z);
    if (!water[i] || dSea[i] < 4) continue;
    const r = 1.5 + rand() * 1.8;
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -3; dz <= 3; dz++) {
        const q = Math.hypot(dx, dz) / r + (hashCell(x + dx, z + dz, k) - 0.5) * 0.3;
        if (q > 1) continue;
        const key = x + dx + "," + (z + dz);
        if (!H.has(key)) continue;
        H.set(key, seaY + 1 + Math.round((1 - q) * 2));
        skerry.add(key);
      }
    k++;
  }
  function* after(/** @type {import("./edit.js").EditSession} */ es) {
    const STONE = BlockPermutation.resolve("minecraft:stone");
    const MOSS = BlockPermutation.resolve("minecraft:moss_block");
    const ANDE = BlockPermutation.resolve("minecraft:andesite");
    for (const key of skerry) {
      const [x, z] = key.split(",").map(Number);
      const h = /** @type {number} */ (H.get(key));
      const v = hashCell(x, h, z + 7);
      es.set(x, h, z, v < 0.35 ? MOSS : v < 0.6 ? ANDE : STONE);
      for (let y = h - 1; y >= seaY - 2; y--) es.set(x, y, z, STONE);
    }
    yield;
    // Fichten im Hochland, nicht direkt an der Klippenkante
    let n = 0;
    for (let x = min.x + 1; x < max.x; x++)
      for (let z = min.z + 1; z < max.z; z++) {
        const i = idx(x, z);
        if (water[i] || dLand[i] < 3) continue;
        if (hashCell(x, z, Math.floor(seed)) > 0.05) continue;
        const h = /** @type {number} */ (H.get(x + "," + z));
        const th = Math.min(5 + Math.floor(hashCell(z, x, 3) * 3), max.y - h - 2);
        if (th < 3 || es.id(x, h, z) !== "minecraft:grass_block") continue;
        spruceCone(es, /** @type {import("./selection.js").Selection} */ (sel), x, h, z, th);
        if (++n % 8 === 0) yield;
      }
  }
  writeTerrain(ses, sel, H, seaY, max.y + 10, "Fjordküste", after);
}

/**
 * Terrassierte Teeplantage am Hang in der Auswahl (Blickrichtung = bergauf): der Boden wird zu schmalen Terrassen, die
 * in Blickrichtung Stufe um Stufe ansteigen. Jede Terrasse trägt Reihen grüner Teebüsche, dazwischen Pfade aus
 * Erdweg; die Stufenkanten sind mit Bruchstein gemauert. In der Mitte führt eine Treppe bis ganz nach oben, und auf der
 * obersten Terrasse steht eine kleine Holzhütte. Stufenhöhe einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{step:number}} o
 * @param {{x:number, z:number}} view
 * @param {() => number} [rand]
 */
export function opTeaPlantation(ses, o, view, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const d = Math.abs(view.x) >= Math.abs(view.z) ? { x: Math.sign(view.x) || 1, z: 0 } : { x: 0, z: Math.sign(view.z) || 1 };
  const len = d.x ? sx : sz;
  const wid = d.x ? sz : sx;
  const st = Math.max(1, Math.min(3, Math.round(o.step)));
  const Lt = 4; // Tiefe einer Terrasse
  const n = Math.floor(len / Lt);
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ stt = {}) => {
    const k = id + JSON.stringify(stt);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, stt);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (d.x > 0 ? x - min.x : d.x < 0 ? max.x - x : d.z > 0 ? z - min.z : max.z - z);
  const across = (/** @type {number} */ x, /** @type {number} */ z) => (d.x ? z - min.z : x - min.x);
  const toXZ = (/** @type {number} */ t, /** @type {number} */ c) => (d.x ? [d.x > 0 ? min.x + t : max.x - t, min.z + c] : [min.x + c, d.z > 0 ? min.z + t : max.z - t]);
  const cc = Math.floor(wid / 2);
  const bush = P("minecraft:azalea_leaves", { persistent_bit: true });
  const stair = P("minecraft:stone_brick_stairs", { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === d.x && z === d.z)?.[2] ?? 0, upside_down_bit: false });
  runEdit(ses.player, { label: "Teeplantage", region: { min, max } }, function* (es) {
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) low = Math.min(low, g);
      }
    if (low === Infinity) return;
    const base = Math.max(min.y + 2, Math.min(max.y - 8 - st * (n - 1), low));
    let cnt = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const t = along(x, z);
        const c = across(x, z);
        const k = Math.min(n - 1, Math.floor(t / Lt));
        const j = t - k * Lt;
        const top = base + st * k;
        const g = groundY(es, x, z, max.y, max.y - min.y) ?? base;
        for (let y = Math.min(g, base - 2) + 1; y <= top; y++) es.set(x, y, z, P(j === 0 && k > 0 && y > top - st ? (hashCell(x, y, z + seed) < 0.3 ? "minecraft:mossy_cobblestone" : "minecraft:cobblestone") : "minecraft:dirt"));
        for (let y = top + 1; y <= Math.min(max.y, Math.max(g, top) + 2); y++) es.set(x, y, z, A);
        const path = Math.abs(c - cc) <= 1 || j % 2 === 0 || c === 0 || c === wid - 1;
        es.set(x, top, z, P(path ? "minecraft:grass_path" : "minecraft:grass_block"));
        if (!path && top + 1 <= max.y) es.set(x, top + 1, z, bush);
        if (++cnt % 256 === 0) yield;
      }
    yield;
    // Treppe in der Mitte bis nach oben
    for (let k = 1; k < n; k++)
      for (let i = 0; i < st; i++) {
        const t = k * Lt - st + i;
        const y = base + st * (k - 1) + 1 + i;
        for (const dc of [0, 1]) {
          const [x, z] = toXZ(t, cc - 1 + dc);
          for (let yy = base + st * (k - 1) + 1; yy < y; yy++) es.set(x, yy, z, P("minecraft:stone_bricks"));
          es.set(x, y, z, stair);
          if (y + 1 <= max.y) es.set(x, y + 1, z, A);
        }
      }
    yield;
    // Kleine Hütte auf der obersten Terrasse (am Rand)
    const top = base + st * (n - 1);
    const t0 = (n - 1) * Lt;
    if (top + 6 <= max.y)
      for (let t = t0; t <= Math.min(len - 1, t0 + 3); t++)
        for (let c = 1; c <= 5; c++) {
          const [x, z] = toXZ(t, c);
          const edge = t === t0 || t === Math.min(len - 1, t0 + 3) || c === 1 || c === 5;
          es.set(x, top, z, P("minecraft:spruce_planks"));
          for (let y = 1; y <= 3; y++) {
            let b = edge ? P((c === 1 || c === 5) && (t === t0 || t === Math.min(len - 1, t0 + 3)) ? "minecraft:spruce_log" : "minecraft:spruce_planks") : A;
            if (t === t0 && c === 3 && y <= 2) b = A; // Tür zu dir
            if (edge && y === 2 && (c === 1 || c === 5) && t === t0 + 1) b = P("minecraft:glass_pane");
            es.set(x, top + y, z, b);
          }
          es.set(x, top + 4, z, P("minecraft:dark_oak_planks"));
          if (c >= 2 && c <= 4) es.set(x, top + 5, z, P("minecraft:dark_oak_planks"));
        }
  });
}

/**
 * Wüstenoase mit Felsbögen und Dattelpalmen in der Auswahl: der Boden wird zu Wüstensand mit flachen Dünenwellen. In
 * der Mitte liegt ein Quellteich mit Grasrand, Schilf und Seerosen, ringsum ein Hain aus Dattelpalmen. Am Rand stehen
 * zwei große Felsbögen und einzelne Felsnadeln aus gebändertem rotem Sandstein. Anzahl Palmen und Teichgröße einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{palms:number, pond:number}} o
 * @param {() => number} [rand]
 */
export function opDesertOasis(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 24) return err(ses.player, "Die Auswahl ist zu klein – mindestens 24 × 24 Blöcke.");
  const nP = Math.max(0, Math.min(20, Math.round(o.palms)));
  const Rp = Math.max(2, Math.min(Math.min(sx, sz) / 4, o.pond));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const BANDS = ["minecraft:red_sandstone", "minecraft:orange_terracotta", "minecraft:smooth_red_sandstone", "minecraft:red_sandstone", "minecraft:hardened_clay"];
  const band = (/** @type {number} */ y) => P(BANDS[((Math.floor(y / 2) % BANDS.length) + BANDS.length) % BANDS.length]);
  runEdit(ses.player, { label: "Wüstenoase", region: { min, max } }, function* (es) {
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) low = Math.min(low, g);
      }
    if (low === Infinity) return;
    const base = Math.max(min.y + 4, Math.min(max.y - 14, low));
    let n = 0;
    /** @type {[number, number][]} */
    const ring = [];
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y) ?? base;
        const r = Math.hypot(x - cx, z - cz) + (hashCell(x, z, seed) - 0.5) * 0.8;
        const edge = Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
        const dune = r > Rp + 5 ? Math.round(Math.max(0, fbm(x / 7 + seed, 0.2, z / 7, 1) + 0.2) * 2 * Math.min(1, edge / 3)) : 0;
        const top = r <= Rp ? base : base + dune;
        for (let y = Math.min(g, base - 3) + 1; y <= Math.min(max.y, Math.max(g, top + 1) + 2); y++) {
          let b = A;
          if (r <= Rp) {
            const depth = 1 + Math.round(2 * (1 - r / Rp));
            b = y < base - depth ? P("minecraft:sand") : y === base - depth ? P("minecraft:clay") : y <= base ? P("minecraft:water") : A;
          } else if (y < top) b = P(y < top - 2 ? "minecraft:sandstone" : "minecraft:sand");
          else if (y === top) b = P(r <= Rp + 3 ? "minecraft:grass_block" : "minecraft:sand");
          es.set(x, y, z, b);
        }
        if (r <= Rp && r > Rp - 1.5 && hashCell(z, x, seed + 1) < 0.15) es.set(x, base + 1, z, P("minecraft:waterlily"));
        else if (r > Rp && r <= Rp + 1.5 && hashCell(x, z, seed + 2) < 0.3 && base + 2 <= max.y) for (let y = 1; y <= 2; y++) es.set(x, base + y, z, P("minecraft:reeds"));
        else if (r > Rp + 1.5 && r <= Rp + 3 && hashCell(x, z, seed + 3) < 0.3) es.set(x, base + 1, z, P("minecraft:short_grass"));
        else if (r > Rp + 5 && hashCell(z, x, seed + 4) < 0.01) es.set(x, top + 1, z, P("minecraft:deadbush"));
        if (r > Rp + 1.5 && r <= Rp + 6 && edge >= 4) ring.push([x, z]);
        if (++n % 256 === 0) yield;
      }
    yield;
    // Felsbögen und Felsnadeln am Rand
    const spots = [
      { x: min.x + Math.round(sx * 0.2), z: min.z + Math.round(sz * 0.25), axisX: true },
      { x: min.x + Math.round(sx * 0.78), z: min.z + Math.round(sz * 0.75), axisX: false },
    ];
    for (const s of spots) {
      const span = Math.min(10, Math.floor(Math.min(sx, sz) / 5));
      const hA = Math.min(max.y - base - 2, span + 2);
      for (let u = -span / 2 - 1; u <= span / 2 + 1; u++)
        for (let w = -1; w <= 1; w++) {
          const x = s.axisX ? s.x + u : s.x + w;
          const z = s.axisX ? s.z + w : s.z + u;
          if (!selContains(sel, x, base + 1, z)) continue;
          const leg = Math.abs(u) >= span / 2 - 0.5;
          const under = Math.round(Math.sqrt(Math.max(0, 1 - (u / (span / 2)) ** 2)) * (hA - 2));
          for (let y = base + 1; y <= base + hA; y++) if (leg || y > base + under) es.set(x, y, z, band(y));
        }
      yield;
    }
    for (let i = 0; i < 3; i++) {
      const x = min.x + 3 + Math.floor(rand() * (sx - 6));
      const z = min.z + 3 + Math.floor(rand() * (sz - 6));
      if (Math.hypot(x - cx, z - cz) < Rp + 7) continue;
      const h = 4 + Math.floor(rand() * Math.min(8, max.y - base - 3));
      for (let y = base + 1; y <= base + h; y++) for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (y <= base + h - 2 || (ox === 0 && oz === 0)) if (selContains(sel, x + ox, y, z + oz)) es.set(x + ox, y, z + oz, band(y));
    }
    // Dattelpalmen ringsum
    /** @type {[number, number][]} */
    const placed = [];
    for (let tries = 0; placed.length < nP && tries < nP * 30 && ring.length; tries++) {
      const [x, z] = ring[Math.floor(rand() * ring.length)];
      if (placed.some(([px, pz]) => Math.abs(px - x) + Math.abs(pz - z) < 4)) continue;
      if (base + 11 > max.y) break;
      growPalm(es, x, base + 1, z, rand());
      placed.push([x, z]);
    }
  });
}

/**
 * Blühende Kirschgarten-Terrassen in der Auswahl (Blickrichtung = bergauf): der Boden wird zu breiten Terrassen mit
 * gemauerten Kanten, die in Blickrichtung ansteigen. Auf den Terrassen stehen Kirschbäume mit rosa Kronen über einem
 * Teppich aus Blütenblättern, an den Wegen Steinlaternen. In der Mitte führt eine Treppe nach oben, und auf der
 * untersten Terrasse liegt ein Teich mit Seerosen und Trittsteinen. Stufenhöhe einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{step:number, trees:number}} o step = Stufenhöhe, trees = Baumdichte in %
 * @param {{x:number, z:number}} view
 * @param {() => number} [rand]
 */
export function opCherryTerraces(ses, o, view, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20 × 20 Blöcke.");
  const d = Math.abs(view.x) >= Math.abs(view.z) ? { x: Math.sign(view.x) || 1, z: 0 } : { x: 0, z: Math.sign(view.z) || 1 };
  const len = d.x ? sx : sz;
  const wid = d.x ? sz : sx;
  const st = Math.max(1, Math.min(4, Math.round(o.step)));
  const Lt = 7; // Tiefe einer Terrasse
  const n = Math.max(2, Math.floor(len / Lt));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ stt = {}) => {
    const k = id + JSON.stringify(stt);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, stt);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (d.x > 0 ? x - min.x : d.x < 0 ? max.x - x : d.z > 0 ? z - min.z : max.z - z);
  const across = (/** @type {number} */ x, /** @type {number} */ z) => (d.x ? z - min.z : x - min.x);
  const toXZ = (/** @type {number} */ t, /** @type {number} */ c) => (d.x ? [d.x > 0 ? min.x + t : max.x - t, min.z + c] : [min.x + c, d.z > 0 ? min.z + t : max.z - t]);
  const cc = Math.floor(wid / 2);
  const stair = P("minecraft:stone_brick_stairs", { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === d.x && z === d.z)?.[2] ?? 0, upside_down_bit: false });
  // Teich auf der untersten Terrasse, seitlich der Treppe
  const pc = { t: Math.floor(Lt / 2), c: Math.round(wid * 0.27) };
  const inPond = (/** @type {number} */ t, /** @type {number} */ c) => ((t - pc.t) / 2.6) ** 2 + ((c - pc.c) / Math.max(2.5, wid * 0.13)) ** 2 <= 1;
  runEdit(ses.player, { label: "Kirschgarten-Terrassen", region: { min, max } }, function* (es) {
    let low = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) low = Math.min(low, g);
      }
    if (low === Infinity) return;
    const base = Math.max(min.y + 3, Math.min(max.y - 10 - st * (n - 1), low));
    /** @type {Map<string, number>} */
    const TOP = new Map();
    let cnt = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const t = along(x, z);
        const c = across(x, z);
        const k = Math.min(n - 1, Math.floor(t / Lt));
        const j = t - k * Lt;
        const top = base + st * k;
        TOP.set(x + "," + z, top);
        const g = groundY(es, x, z, max.y, max.y - min.y) ?? base;
        for (let y = Math.min(g, base - 3) + 1; y <= top; y++) es.set(x, y, z, P(j === 0 && k > 0 && y > top - st ? (hashCell(x, y, z + seed) < 0.3 ? "minecraft:mossy_stone_bricks" : "minecraft:stone_bricks") : "minecraft:dirt"));
        for (let y = top + 1; y <= Math.min(max.y, Math.max(g, top) + 2); y++) es.set(x, y, z, A);
        const path = Math.abs(c - cc) <= 1 || j === 1;
        if (k === 0 && inPond(t, c)) {
          const deep = ((t - pc.t) / 2.6) ** 2 + ((c - pc.c) / Math.max(2.5, wid * 0.13)) ** 2 < 0.4;
          es.set(x, top, z, P("minecraft:water"));
          es.set(x, top - 1, z, P(deep ? "minecraft:water" : "minecraft:clay"));
          if (deep) es.set(x, top - 2, z, P("minecraft:clay"));
          if (hashCell(z, x, seed) < 0.12) es.set(x, top + 1, z, P("minecraft:waterlily"));
          else if (!deep && hashCell(x, z, seed + 9) < 0.15) es.set(x, top, z, P("minecraft:mossy_cobblestone")); // Trittstein
        } else {
          es.set(x, top, z, P(path ? "minecraft:gravel" : "minecraft:grass_block"));
          if (!path && hashCell(x, z, seed + 1) < 0.55) es.set(x, top + 1, z, P("minecraft:pink_petals", { growth: Math.floor(hashCell(z, x, 4) * 4) }));
        }
        if (++cnt % 256 === 0) yield;
      }
    yield;
    // Treppe in der Mitte
    for (let k = 1; k < n; k++)
      for (let i = 0; i < st; i++) {
        const t = k * Lt - st + i;
        const y = base + st * (k - 1) + 1 + i;
        for (const dc of [-1, 0, 1]) {
          const [x, z] = toXZ(t, cc + dc);
          for (let yy = base + st * (k - 1) + 1; yy < y; yy++) es.set(x, yy, z, P("minecraft:stone_bricks"));
          es.set(x, y, z, stair);
          for (let yy = y + 1; yy <= Math.min(max.y, y + 2); yy++) es.set(x, yy, z, A);
        }
      }
    yield;
    // Steinlaternen links und rechts der Treppe auf jeder Terrasse
    const lantern = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      if (y + 3 > max.y) return;
      es.set(x, y + 1, z, P("minecraft:stone_brick_wall"));
      es.set(x, y + 2, z, P("minecraft:lantern"));
      es.set(x, y + 3, z, P("minecraft:stone_brick_slab"));
    };
    for (let k = 0; k < n; k++)
      for (const dc of [-2, 2]) {
        const [x, z] = toXZ(k * Lt + 3, cc + dc);
        lantern(x, base + st * k, z);
      }
    yield;
    // Kirschbäume auf den Terrassen
    const log = P("minecraft:cherry_log");
    const leaves = P("minecraft:cherry_leaves", { persistent_bit: true });
    const leaf = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      if (!selContains(sel, x, y, z)) return;
      const id = es.id(x, y, z);
      if (!id || id === "minecraft:air" || id === "minecraft:pink_petals") es.set(x, y, z, leaves);
    };
    /** @type {{x:number, z:number}[]} */
    const trees = [];
    const tries = Math.round((sx * sz * Math.max(0, o.trees)) / 1500);
    for (let i = 0; i < tries; i++) {
      const t = Math.floor(rand() * len);
      const c = 2 + Math.floor(rand() * (wid - 4));
      const k = Math.min(n - 1, Math.floor(t / Lt));
      const j = t - k * Lt;
      if (j < 2 || j > Lt - 2 || Math.abs(c - cc) <= 3 || (k === 0 && inPond(t, c)) || (k === 0 && Math.hypot(t - pc.t, c - pc.c) < wid * 0.2)) continue;
      const [x, z] = toXZ(t, c);
      if (trees.some((q) => Math.hypot(q.x - x, q.z - z) < 6)) continue;
      const g = /** @type {number} */ (TOP.get(x + "," + z));
      const tH = 4 + Math.floor(rand() * 2);
      if (g + tH + 3 > max.y) continue;
      trees.push({ x, z });
      for (let kk = 1; kk <= tH; kk++) es.set(x, g + kk, z, log);
      const top = g + tH;
      for (let dy = -1; dy <= 2; dy++) {
        const r = dy === 2 ? 1.5 : dy === 1 ? 2.6 : dy === 0 ? 3.2 : 2.2;
        for (let dx = -4; dx <= 4; dx++)
          for (let dz = -4; dz <= 4; dz++) {
            const dd = Math.hypot(dx, dz);
            if (dd > r || (dy === -1 && dd < 1.5)) continue;
            leaf(x + dx, top + dy, z + dz);
          }
      }
      yield;
    }
  });
}

/**
 * Sumpfiger Urwald mit Baumriesen auf dem vorhandenen Boden in der Auswahl: riesige Bäume mit 2 × 2 dickem Stamm,
 * flügelartigen Brettwurzeln am Fuß und einer weiten, flachen Krone, von der Lianen herabhängen; auch an den Stämmen
 * ranken Lianen. Dazwischen liegen Tümpel mit Schlammrand, der Boden ist aus Schlamm, Moos und Podsol mit Farnen und
 * kleinen Urwaldbüschen. Anzahl Baumriesen und Tümpel einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{giants:number, pools:number}} o giants = Anzahl Baumriesen, pools = Tümpel in %
 * @param {() => number} [rand]
 */
export function opSwampJungle(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16 || max.y - min.y < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke und 17 hoch.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = rand() * 1000;
  const VINE = /** @type {[number, number, number][]} */ ([
    [1, 0, 8],
    [-1, 0, 2],
    [0, 1, 1],
    [0, -1, 4],
  ]);
  const poolLevel = 0.55 - Math.max(0, Math.min(100, o.pools)) / 100 * 0.6;
  runEdit(ses.player, { label: "Sumpf-Urwald", region: { min, max } }, function* (es) {
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
      if (selContains(sel, x, y, z)) es.set(x, y, z, b);
    };
    const free = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => selContains(sel, x, y, z) && es.id(x, y, z) === "minecraft:air";
    /** @type {Map<string, number>} */
    const G = new Map();
    /** @type {Set<string>} */
    const pool = new Set();
    let cnt = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 2) continue;
        G.set(x + "," + z, g);
        const edge = Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
        const f = fbm(x / 7 + seed, 0.6, z / 7, 2) + 0.5;
        if (edge >= 2 && f < poolLevel) {
          // Tümpel (1–2 tief), dicht eingefasst
          const depth = f < poolLevel - 0.15 ? 2 : 1;
          for (let y = g - depth + 1; y <= g; y++) put(x, y, z, P("minecraft:water"));
          put(x, g - depth, z, P("minecraft:mud"));
          pool.add(x + "," + z);
          if (hashCell(x, z, 11) < 0.08) put(x, g + 1, z, P("minecraft:waterlily"));
        } else {
          const r = hashCell(x, z, 12);
          put(x, g, z, P(f < poolLevel + 0.12 ? "minecraft:mud" : r < 0.35 ? "minecraft:moss_block" : r < 0.6 ? "minecraft:podzol" : "minecraft:grass_block"));
          if (free(x, g + 1, z)) {
            const q = hashCell(z, x, 13);
            if (q < 0.12) put(x, g + 1, z, P("minecraft:fern"));
            else if (q < 0.17 && free(x, g + 2, z)) {
              put(x, g + 1, z, P("minecraft:large_fern", { upper_block_bit: false }));
              put(x, g + 2, z, P("minecraft:large_fern", { upper_block_bit: true }));
            } else if (q < 0.22) put(x, g + 1, z, P("minecraft:moss_carpet"));
          }
        }
        if (++cnt % 256 === 0) yield;
      }
    // Tümpel dicht machen: Nachbarn ohne Boden auf Wasserhöhe werden Schlamm
    for (const k of pool) {
      const [x, z] = k.split(",").map(Number);
      const g = /** @type {number} */ (G.get(k));
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = x + ox + "," + (z + oz);
        if (pool.has(nk)) continue;
        const ng = G.get(nk);
        if (ng === undefined || ng < g) for (let y = (ng ?? g - 3) + 1; y <= g; y++) put(x + ox, y, z + oz, P("minecraft:mud"));
      }
    }
    yield;
    const log = P("minecraft:jungle_log");
    const leaves = P("minecraft:jungle_leaves", { persistent_bit: true });
    const oakLeaves = P("minecraft:oak_leaves", { persistent_bit: true });
    // Baumriesen
    /** @type {{x:number, z:number}[]} */
    const giants = [];
    const want = Math.max(0, Math.min(8, Math.round(o.giants)));
    for (let tries = 0; giants.length < want && tries < want * 40; tries++) {
      const x = min.x + 5 + Math.floor(rand() * Math.max(1, sx - 11));
      const z = min.z + 5 + Math.floor(rand() * Math.max(1, sz - 11));
      if (giants.some((t) => Math.hypot(t.x - x, t.z - z) < 11)) continue;
      const cells = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([ox, oz]) => x + ox + "," + (z + oz));
      if (cells.some((k) => !G.has(k) || pool.has(k))) continue;
      const g = Math.min(...cells.map((k) => /** @type {number} */ (G.get(k))));
      const tH = Math.min(max.y - g - 5, 12 + Math.floor(rand() * 7));
      if (tH < 8) continue;
      giants.push({ x, z });
      for (let k = 0; k <= tH; k++) for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(x + ox, g + k, z + oz, log);
      // Brettwurzeln: Flügel in vier Richtungen, nach außen niedriger
      for (const [dx, dz, ox, oz] of [[1, 0, 1, 0], [-1, 0, 0, 0], [0, 1, 0, 1], [0, -1, 0, 0]]) {
        const sideA = dx !== 0 ? [0, 1] : [0, 1];
        const off = sideA[Math.floor(hashCell(x + dx, z + dz, 3) * 2)];
        for (let s = 1; s <= 3; s++) {
          const bx = x + ox + dx * s + (dz !== 0 ? off : 0);
          const bz = z + oz + dz * s + (dx !== 0 ? off : 0);
          const bg = G.get(bx + "," + bz) ?? g;
          for (let y = Math.min(bg, g) + 1; y <= g + 4 - s; y++) put(bx, y, bz, P("minecraft:jungle_log", { pillar_axis: dx !== 0 ? "x" : "z" }));
        }
      }
      // Äste und weite, flache Krone
      const top = g + tH;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        for (let s = 1; s <= 3; s++) put(x + (dx > 0 ? 1 : 0) + dx * s, top - 2 + Math.floor(s / 2), z + (dz > 0 ? 1 : 0) + dz * s, P("minecraft:jungle_log", { pillar_axis: dx !== 0 ? "x" : "z" }));
      const cx = x + 0.5;
      const cz = z + 0.5;
      const R = 5 + Math.floor(rand() * 2);
      /** @type {[number, number, number][]} */
      const rim = [];
      for (let dy = -1; dy <= 2; dy++) {
        const r = dy === 2 ? R - 3 : dy === 1 ? R - 1 : dy === 0 ? R : R - 1.5;
        for (let px = Math.floor(cx - R); px <= Math.ceil(cx + R); px++)
          for (let pz = Math.floor(cz - R); pz <= Math.ceil(cz + R); pz++) {
            const dd = Math.hypot(px - cx, pz - cz) + (hashCell(px, top + dy, pz) - 0.5) * 0.8;
            if (dd > r || (dy === -1 && dd < 2.5)) continue;
            if (free(px, top + dy, pz)) put(px, top + dy, pz, leaves);
            if (dy === 0 && dd > r - 1.2) rim.push([px, top + dy, pz]);
          }
      }
      // Lianen von der Krone und am Stamm
      for (const [lx, ly, lz] of rim) {
        if (hashCell(lx, lz, 21) > 0.35) continue;
        for (const [vx, vz, bit] of VINE) {
          const ax = lx - vx;
          const az = lz - vz;
          if (!free(ax, ly, az)) continue;
          const lenV = 2 + Math.floor(hashCell(ax, az, 22) * Math.min(8, tH - 3));
          for (let k = 0; k < lenV && free(ax, ly - k, az); k++) put(ax, ly - k, az, P("minecraft:vine", { vine_direction_bits: bit }));
          break;
        }
      }
      for (const [vx, vz, bit] of VINE) {
        // Ranke an der Außenseite des Stamms (vx,vz zeigt von der Ranke zum Stamm)
        const ax = x + (vx < 0 ? 2 : vx > 0 ? -1 : 0);
        const az = z + (vz < 0 ? 2 : vz > 0 ? -1 : 0);
        if (hashCell(ax, az, 23) > 0.6) continue;
        for (let k = tH - 3; k >= 5; k--) if (free(ax, g + k, az)) put(ax, g + k, az, P("minecraft:vine", { vine_direction_bits: bit }));
      }
      yield;
    }
    // Kleine Urwaldbüsche
    for (const [k, g] of G) {
      if (pool.has(k) || hashCell(g, ...(/** @type {[number, number]} */ (k.split(",").map(Number)))) > 0.025) continue;
      const [x, z] = k.split(",").map(Number);
      if (giants.some((t) => Math.hypot(t.x - x, t.z - z) < 5) || !free(x, g + 1, z) || g + 3 > max.y) continue;
      put(x, g + 1, z, log);
      for (const [ox, oy, oz] of [[0, 2, 0], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1], [1, 2, 0], [-1, 2, 0], [0, 2, 1], [0, 2, -1]]) if (free(x + ox, g + oy, z + oz) || es.id(x + ox, g + oy, z + oz).endsWith("fern")) put(x + ox, g + oy, z + oz, oakLeaves);
    }
  });
}

/**
 * Bergsturz in der Auswahl (an einem Hang, in Fallrichtung schauen): oben bricht eine Nische mit frischer, heller
 * Abbruchkante aus dem Hang, unten liegt ein fächerförmiger Schuttkegel aus Kies, Geröll und Fels mit großen
 * Felsblöcken, die am weitesten gerollt sind. Tiefe der Nische einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{depth:number, boulders:number}} o depth = Tiefe der Abbruchnische, boulders = Anzahl großer Blöcke
 * @param {{x:number, z:number}} dir Blickrichtung (bergab)
 * @param {() => number} [rand]
 */
export function opRockslide(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const s = (alongX ? dir.x : dir.z) >= 0 ? 1 : -1;
  const La = alongX ? max.x - min.x + 1 : max.z - min.z + 1;
  const Wc = alongX ? max.z - min.z + 1 : max.x - min.x + 1;
  if (La < 16 || Wc < 10) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 Blöcke bergab und 10 quer dazu.");
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  /** a = Abstand vom oberen Rand bergab, c = quer (0 = Mitte) */
  const ac = (/** @type {number} */ x, /** @type {number} */ z) => {
    const a = alongX ? (s > 0 ? x - min.x : max.x - x) : s > 0 ? z - min.z : max.z - z;
    const c = alongX ? z - (min.z + max.z) / 2 : x - (min.x + max.x) / 2;
    return [a, c];
  };
  const xz = (/** @type {number} */ a, /** @type {number} */ c) => {
    const cc = Math.round(c + (alongX ? (min.z + max.z) / 2 : (min.x + max.x) / 2));
    return alongX ? [s > 0 ? min.x + a : max.x - a, cc] : [cc, s > 0 ? min.z + a : max.z - a];
  };
  const D = Math.max(2, Math.min(16, o.depth));
  const FRESH = ["minecraft:stone", "minecraft:andesite", "minecraft:diorite", "minecraft:tuff"];
  const DEBRIS = ["minecraft:gravel", "minecraft:cobblestone", "minecraft:gravel", "minecraft:stone", "minecraft:andesite"];
  runEdit(ses.player, { label: "Bergsturz", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) G.set(x + "," + z, g);
      }
    const nicheEnd = La * 0.35;
    const coneStart = La * 0.45;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const [a, c] = ac(x, z);
      // Abbruchnische: halbrund, in der Mitte am tiefsten
      const nw = Wc * 0.35 * Math.sqrt(Math.max(0, 1 - ((a - nicheEnd * 0.55) / (nicheEnd * 0.55)) ** 2));
      if (a <= nicheEnd && Math.abs(c) <= nw + (hashCell(x, z, 1) - 0.5)) {
        const cut = Math.round(D * (1 - (Math.abs(c) / (nw + 0.5)) ** 2) * Math.min(1, (a + 1) / 3));
        const top = Math.max(min.y + 1, g - cut);
        for (let y = g; y > top; y--) es.set(x, y, z, A);
        es.set(x, top, z, P(FRESH[Math.floor(hashCell(x, top, z) * FRESH.length)]));
        continue;
      }
      // Schuttkegel: Fächer, oben schmal, unten breit, zum Ende flacher
      if (a >= coneStart) {
        const t = (a - coneStart) / (La - coneStart);
        const hw = Wc * (0.2 + 0.25 * t);
        if (Math.abs(c) > hw) continue;
        const hgt = Math.round(D * 0.6 * (1 - Math.abs(c) / hw) * (1 - t * 0.8));
        for (let y = g + 1; y <= Math.min(max.y, g + hgt); y++) es.set(x, y, z, P(DEBRIS[Math.floor(hashCell(x, y, z) * DEBRIS.length)]));
      }
    }
    yield;
    // Frische Wände der Nische (an den Rändern des Ausbruchs)
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ng = G.get(x + ox + "," + (z + oz));
        if (ng === undefined) continue;
        const own = groundY(es, x, z, g + 2, g - min.y);
        const nb = groundY(es, x + ox, z + oz, ng + 2, ng - min.y);
        if (own === null || nb === null || own <= nb + 1) continue;
        for (let y = nb + 1; y <= own; y++) es.set(x, y, z, P(FRESH[Math.floor(hashCell(x, y, z) * FRESH.length)]));
      }
    }
    yield;
    // Große Felsblöcke: am unteren Ende des Kegels am meisten
    for (let i = 0; i < o.boulders; i++) {
      const t = 0.4 + 0.6 * Math.sqrt(rand());
      const a = coneStart + t * (La - coneStart - 2);
      const hw = Wc * (0.2 + 0.25 * t);
      const c = (rand() * 2 - 1) * hw;
      const [bx, bz] = xz(Math.round(a), c);
      const g = groundY(es, bx, bz, max.y, max.y - min.y);
      if (g === null) continue;
      const r = 1 + rand() * 1.5;
      const R = Math.ceil(r);
      const id = FRESH[Math.floor(rand() * FRESH.length)];
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++)
          for (let dy = 0; dy <= R * 2; dy++) {
            if ((dx / r) ** 2 + (dz / r) ** 2 + ((dy - r * 0.6) / r) ** 2 > 1) continue;
            if (selContains(sel, bx + dx, g + dy, bz + dz)) es.set(bx + dx, g + dy, bz + dz, P(id));
          }
    }
  });
}

/**
 * Kraterfeld in der Auswahl: auf dem vorhandenen Boden schlagen mehrere Meteoriten verschiedener Größe ein. Jeder
 * Krater ist eine schüsselförmige Mulde mit aufgeworfenem Ringwall aus Kies, Tuff und Schwarzstein, in der Mitte
 * dunkles, verglastes Gestein (Basalt, Obsidian) und beim größten ein glühender Meteoritenrest. Auswurf-Strahlen ziehen
 * vom Krater nach außen. Anzahl und größter Radius einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{count:number, size:number}} o
 * @param {() => number} [rand]
 */
export function opCraterField(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const Rmax = Math.max(3, Math.min(16, o.size));
  const RIM = ["minecraft:gravel", "minecraft:tuff", "minecraft:gravel", "minecraft:blackstone", "minecraft:coarse_dirt"];
  const CORE = ["minecraft:basalt", "minecraft:blackstone", "minecraft:obsidian", "minecraft:basalt"];
  /** @type {{x:number, z:number, r:number}[]} */
  const craters = [];
  for (let tries = 0; tries < o.count * 12 && craters.length < o.count; tries++) {
    const r = craters.length === 0 ? Rmax : 2 + rand() * (Rmax - 2) * 0.7;
    const x = min.x + r * 1.5 + rand() * Math.max(1, sx - r * 3);
    const z = min.z + r * 1.5 + rand() * Math.max(1, sz - r * 3);
    if (!craters.every((c) => Math.hypot(c.x - x, c.z - z) > (c.r + r) * 0.9)) continue;
    craters.push({ x, z, r });
  }
  runEdit(ses.player, { label: "Kraterfeld", region: { min, max } }, function* (es) {
    for (let ci = 0; ci < craters.length; ci++) {
      const c = craters[ci];
      const R = Math.ceil(c.r * 1.8);
      const depth = Math.max(2, Math.round(c.r * 0.45));
      const rimH = Math.max(1, Math.round(c.r * 0.2));
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(c.x) + dx;
          const z = Math.round(c.z) + dz;
          if (x < min.x || x > max.x || z < min.z || z > max.z) continue;
          const g = groundY(es, x, z, max.y, max.y - min.y);
          if (g === null) continue;
          const q = Math.hypot(x - c.x, z - c.z) / c.r;
          if (q > 1.8) continue;
          let top;
          if (q <= 1) top = g + rimH - Math.round((depth + rimH) * (1 - q * q)); // Schüssel
          else top = g + Math.round(rimH * (1 - (q - 1) / 0.8) ** 1.5); // Wall, außen flacher
          top = Math.max(min.y + 1, Math.min(max.y - 1, top));
          for (let y = Math.max(g, top) + 2; y > top; y--) if (es.id(x, y, z) !== "minecraft:air") es.set(x, y, z, A);
          for (let y = g + 1; y <= top; y++) es.set(x, y, z, P(RIM[Math.floor(hashCell(x, y, z) * RIM.length)]));
          const mat = q < 0.45 ? CORE[Math.floor(hashCell(x, top, z) * CORE.length)] : q <= 1.3 ? RIM[Math.floor(hashCell(z, top, x) * RIM.length)] : null;
          if (mat) es.set(x, top, z, P(mat));
        }
      // Auswurf-Strahlen
      const rays = 5 + Math.floor(rand() * 4);
      for (let k = 0; k < rays; k++) {
        const ang = rand() * Math.PI * 2;
        for (let s = c.r * 1.8; s < c.r * 3.2; s += 1) {
          if (rand() < 0.4) continue;
          const x = Math.round(c.x + Math.cos(ang) * s);
          const z = Math.round(c.z + Math.sin(ang) * s);
          if (x < min.x || x > max.x || z < min.z || z > max.z) continue;
          const g = groundY(es, x, z, max.y, max.y - min.y);
          if (g !== null) es.set(x, g, z, P(rand() < 0.5 ? "minecraft:gravel" : "minecraft:blackstone"));
        }
      }
      // Meteoritenrest im größten Krater
      if (ci === 0) {
        const x = Math.round(c.x);
        const z = Math.round(c.z);
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g !== null) {
          es.set(x, g + 1, z, P("minecraft:magma"));
          es.set(x + 1, g + 1, z, P("minecraft:crying_obsidian"));
          es.set(x, g + 2, z, P("minecraft:obsidian"));
        }
      }
      yield;
    }
  });
}

/**
 * Sanddorn-Heide an der Küste in der Auswahl: am Wasser ein Streifen Sand mit Strandhafer, dahinter eine Küstenheide
 * aus Gras mit Flecken aus grober Erde und Sand, Heidekraut (Zierlauch), Farnen und Gras. Darauf wachsen
 * Sanddorn-Büsche aus Azaleenlaub mit Beerensträuchern, und schmale Wanderwege schlängeln sich durch die Heide – über
 * Sand werden sie zu Bohlenwegen aus Holz. Ohne Wasser in der Auswahl entsteht nur die Heide mit Sandflecken.
 * @param {import("./state.js").Session} ses
 * @param {{bushes:number, paths:number}} o bushes = Dichte der Büsche in %, paths = Anzahl Wanderwege (0–3)
 * @param {() => number} [rand]
 */
export function opCoastHeath(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const nPaths = Math.max(0, Math.min(3, Math.round(o.paths)));
  const bushPct = Math.max(0, Math.min(40, o.bushes));
  runEdit(ses.player, { label: "Sanddorn-Heide", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    /** @type {Map<string, number>} Abstand zum Wasser (Schritte) */
    const D = new Map();
    /** @type {string[]} */
    let front = [];
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 3) continue;
        const k = x + "," + z;
        if (/water/.test(es.id(x, g + 1, z) ?? "")) {
          D.set(k, 0);
          front.push(k);
        } else G.set(k, g);
      }
    if (!G.size) return;
    // Abstand zum Wasser per Breitensuche (bis 6)
    for (let step = 1; step <= 6 && front.length; step++) {
      /** @type {string[]} */
      const next = [];
      for (const k of front) {
        const [x, z] = k.split(",").map(Number);
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k2 = x + ox + "," + (z + oz);
          if (G.has(k2) && !D.has(k2)) {
            D.set(k2, step);
            next.push(k2);
          }
        }
      }
      front = next;
    }
    yield;
    /** @type {Set<string>} */
    const sandy = new Set();
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const d = D.get(k) ?? 99;
      const patch = fbm(x / 7 + seed, 0.4, z / 7, 1);
      const h = hashCell(x, z, seed);
      const sand = d <= 2 || (d <= 4 && h < 0.5) || patch > 0.3;
      const above = es.id(x, g + 1, z);
      if (above !== "minecraft:air" && !(above && isSolidId(above))) es.set(x, g + 1, z, A);
      if (sand) {
        sandy.add(k);
        es.set(x, g, z, P("minecraft:sand"));
        if (g > min.y) es.set(x, g - 1, z, P("minecraft:sandstone"));
        if (rand() < (d <= 1 ? 0.2 : 0.4)) es.set(x, g + 1, z, P(rand() < 0.8 ? "minecraft:short_grass" : "minecraft:deadbush")); // Strandhafer
      } else {
        es.set(x, g, z, P(patch < -0.35 ? "minecraft:coarse_dirt" : "minecraft:grass_block"));
        const r = rand();
        const heather = fbm(x / 4 + seed, 1.7, z / 4, 1) > 0.1;
        if (heather && r < 0.35) es.set(x, g + 1, z, P("minecraft:allium"));
        else if (r < 0.45) es.set(x, g + 1, z, P(r < 0.38 ? "minecraft:short_grass" : "minecraft:fern"));
      }
      if (++n % 256 === 0) yield;
    }
    yield;
    // Sanddorn-Büsche: Laub-Klumpen, auf Gras mit Beerensträuchern
    const leaf = P("minecraft:azalea_leaves", { persistent_bit: true });
    const berry = P("minecraft:sweet_berry_bush", { growth: 3 });
    for (const [k, g] of G) {
      if ((D.get(k) ?? 99) <= 1) continue;
      if (rand() * 100 >= bushPct / 6) continue;
      const [x, z] = k.split(",").map(Number);
      es.set(x, g + 1, z, leaf);
      if (rand() < 0.5 && selContains(sel, x, g + 2, z)) es.set(x, g + 2, z, leaf);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k2 = x + ox + "," + (z + oz);
        const g2 = G.get(k2);
        if (g2 === undefined || Math.abs(g2 - g) > 1 || rand() < 0.4) continue;
        const onGrass = !sandy.has(k2);
        es.set(x + ox, g2 + 1, z + oz, onGrass && rand() < 0.35 ? berry : leaf);
      }
    }
    yield;
    // Wanderwege: geschwungene Linien quer durch die Auswahl, über Sand als Bohlenweg
    const plank = P("minecraft:oak_planks");
    const pathB = P("minecraft:grass_path");
    for (let i = 0; i < nPaths; i++) {
      const alongX = (i % 2 === 0) === sx >= sz;
      const len = alongX ? sx : sz;
      const cross = alongX ? sz : sx;
      const base = (cross * (i + 1)) / (nPaths + 1);
      const amp = Math.min(cross * 0.15, 6) * (0.5 + rand() * 0.5);
      const ph = rand() * Math.PI * 2;
      const fr = (Math.PI * 2 * (0.6 + rand() * 0.8)) / len;
      /** @type {Set<string>} */
      const done = new Set();
      for (let u = 0; u < len; u += 0.5) {
        const c = base + Math.sin(u * fr + ph) * amp;
        for (let w = -0.6; w <= 0.6; w += 0.6) {
          const x = alongX ? min.x + Math.round(u) : min.x + Math.round(c + w);
          const z = alongX ? min.z + Math.round(c + w) : min.z + Math.round(u);
          const k = x + "," + z;
          if (done.has(k)) continue;
          done.add(k);
          const g = G.get(k);
          if (g === undefined) continue;
          es.set(x, g, z, sandy.has(k) ? plank : pathB);
          for (let y = g + 1; y <= Math.min(g + 2, max.y); y++) if (es.id(x, y, z) !== "minecraft:air") es.set(x, y, z, A);
        }
      }
    }
  });
}

/**
 * Vulkanische Schlammtöpfe in der Auswahl: der Boden wird kahl und grau (Tuff, Kies, grobe Erde, Andesit, hellgraue
 * Terrakotta). Darin liegen runde Schlammtöpfe – Mulden mit Schlamm am Rand und brodelndem Wasser über Magma in der
 * Mitte (Blasenstrudel) – umgeben von gelben und orangen Schwefelrändern. Dazu kommen Fumarolen: kleine Kegel aus Tuff,
 * aus denen Rauch (Lagerfeuer auf Heu) aufsteigt, und ein paar tote Büsche.
 * @param {import("./state.js").Session} ses
 * @param {{pots:number, vents:number}} o pots = Anzahl Schlammtöpfe, vents = Anzahl Fumarolen
 * @param {() => number} [rand]
 */
export function opMudPots(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const nPots = Math.max(1, Math.min(20, Math.round(o.pots)));
  const nVents = Math.max(0, Math.min(12, Math.round(o.vents)));
  const GROUND = ["minecraft:tuff", "minecraft:gravel", "minecraft:coarse_dirt", "minecraft:andesite", "minecraft:light_gray_terracotta"];
  runEdit(ses.player, { label: "Schlammtöpfe", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 4 || g <= min.y + 2) continue;
        G.set(x + "," + z, g);
      }
    if (!G.size) return;
    // Kahler, grauer Boden, Pflanzen weg
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const f = fbm(x / 6 + seed, 0.7, z / 6, 1);
      const id = f > 0.3 ? GROUND[4] : f > 0.1 ? GROUND[0] : f < -0.3 ? GROUND[2] : GROUND[Math.floor(hashCell(x, z, seed) * 4)];
      es.set(x, g, z, P(id));
      for (let y = g + 1; y <= Math.min(g + 2, max.y); y++) {
        const a = es.id(x, y, z);
        if (a !== "minecraft:air" && !(a && isSolidId(a))) es.set(x, y, z, A);
      }
      if (rand() < 0.015) es.set(x, g + 1, z, P("minecraft:deadbush"));
      if (++n % 256 === 0) yield;
    }
    yield;
    // Schlammtöpfe: nicht zu nah am Rand, nicht überlappend
    /** @type {{x:number, z:number, r:number}[]} */
    const pots = [];
    for (let tries = 0; pots.length < nPots && tries < nPots * 30; tries++) {
      const r = 1.5 + rand() * 2;
      const m = Math.ceil(r) + 2;
      if (sx <= 2 * m || sz <= 2 * m) break;
      const x = min.x + m + Math.floor(rand() * (sx - 2 * m));
      const z = min.z + m + Math.floor(rand() * (sz - 2 * m));
      if (pots.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + 2.5)) continue;
      pots.push({ x, z, r });
    }
    for (const p of pots) {
      const R = Math.ceil(p.r) + 2;
      // Wasserspiegel: tiefster Boden am Rand des Topfes
      let wl = Infinity;
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const g = G.get(p.x + dx + "," + (p.z + dz));
          if (g !== undefined && Math.hypot(dx, dz) <= p.r + 1.5) wl = Math.min(wl, g);
        }
      if (wl === Infinity) continue;
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = p.x + dx;
          const z = p.z + dz;
          const g = G.get(x + "," + z);
          if (g === undefined) continue;
          const d = Math.hypot(dx, dz);
          if (d <= p.r) {
            // Mulde: Mitte 2 tief mit Wasser über Magma, außen Schlamm
            for (let y = wl + 1; y <= g + 1; y++) es.set(x, y, z, A);
            if (d <= p.r - 1) {
              const deep = d <= p.r * 0.5;
              es.set(x, wl, z, P("minecraft:water"));
              es.set(x, wl - 1, z, deep ? P("minecraft:water") : P("minecraft:mud"));
              if (deep) es.set(x, wl - 2, z, P(dx === 0 && dz === 0 ? "minecraft:magma" : "minecraft:mud"));
            } else es.set(x, wl, z, P("minecraft:mud"));
            G.set(x + "," + z, wl);
          } else if (d <= p.r + 1.5) {
            // Schwefelrand
            const h = hashCell(x, z, seed + 3);
            es.set(x, g, z, P(h < 0.55 ? "minecraft:yellow_terracotta" : h < 0.8 ? "minecraft:orange_terracotta" : "minecraft:mud"));
            if (g < wl) for (let y = g; y <= wl; y++) es.set(x, y, z, P("minecraft:yellow_terracotta"));
          }
        }
      yield;
    }
    // Fumarolen: kleiner Tuffkegel, oben Rauch
    let made = 0;
    for (let tries = 0; made < nVents && tries < nVents * 30; tries++) {
      const x = min.x + 2 + Math.floor(rand() * (sx - 4));
      const z = min.z + 2 + Math.floor(rand() * (sz - 4));
      if (pots.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 3)) continue;
      const g = G.get(x + "," + z);
      if (g === undefined || g + 2 > max.y) continue;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const gg = G.get(x + dx + "," + (z + dz));
          if (gg === undefined || (dx === 0 && dz === 0)) continue;
          es.set(x + dx, gg + 1, z + dz, P(hashCell(x + dx, z + dz, seed + 5) < 0.5 ? "minecraft:tuff" : "minecraft:yellow_terracotta"));
        }
      es.set(x, g, z, P("minecraft:hay_block"));
      es.set(x, g + 1, z, P("minecraft:campfire"));
      made++;
    }
  });
}

/**
 * Flussterrassen im Tal in der Auswahl: entlang der längeren Seite der Auswahl fließt ein leicht geschwungener Fluss
 * auf Höhe des tiefsten Bodens. Zu beiden Seiten steigt das Tal in Stufen an: unten eine flache Aue mit Kies- und
 * Sandbänken und Schilf am Wasser, darüber grasbewachsene Terrassen, deren Stufenkanten aus Kies bestehen. Auf den
 * oberen Terrassen stehen vereinzelt Bäume. Breite des Flusses und Anzahl der Terrassen einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{width:number, steps:number}} o width = halbe Flussbreite, steps = Anzahl Terrassen je Seite
 * @param {() => number} [rand]
 */
export function opRiverTerraces(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const rw = Math.max(1, Math.min(6, Math.round(o.width)));
  const n = Math.max(1, Math.min(4, Math.round(o.steps)));
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const alongX = sx >= sz;
  const len = alongX ? sx : sz;
  const cross = alongX ? sz : sx;
  const hc = (cross - 1) / 2;
  const amp = Math.min(hc * 0.2, 4);
  const ph = rand() * Math.PI * 2;
  const tw = Math.max(2, Math.floor((hc - rw - 1) / (n + 1))); // Breite von Aue und Terrassen
  const hs = 3; // Stufenhöhe
  runEdit(ses.player, { label: "Flussterrassen", region: { min, max } }, function* (es) {
    // Flussniveau: tiefster Boden in der Auswahl
    let low = Infinity;
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        low = Math.min(low, g);
      }
    if (low === Infinity) return;
    const base = Math.max(min.y + 3, low); // Wasserspiegel
    const cap = max.y - 2;
    let cnt = 0;
    /** @type {[number, number, number][]} */
    const trees = [];
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const s = alongX ? x - min.x : z - min.z;
        const v = alongX ? z - min.z : x - min.x;
        const c = hc + amp * Math.sin((s / len) * Math.PI * 2 * 1.2 + ph);
        const u = Math.abs(v - c);
        const g = G.get(x + "," + z) ?? base;
        const endRow = s === 0 || s === len - 1;
        const isRiver = u <= rw && !endRow;
        // Stufe k (0 = Aue), Kanten leicht wellig
        const jit = fbm(s / 6 + seed, 0.3, (v < c ? 1 : 2) * 3.1, 1) * 1.5;
        const k = Math.max(0, Math.min(n, Math.floor((u - rw - 0.5 + jit) / tw)));
        let top = isRiver ? base - 2 : Math.min(cap, base + 1 + k * hs);
        // Stufenkante: erste Reihe einer Terrasse (Nachbar zur Flussseite ist tiefer)
        const kIn = Math.max(0, Math.min(n, Math.floor((u - 1 - rw - 0.5 + jit) / tw)));
        const edge = !isRiver && k > 0 && kIn < k;
        const lowTop = Math.min(cap, base + 1 + kIn * hs);
        for (let y = Math.min(g, top) + 1; y <= top; y++) es.set(x, y, z, P("minecraft:dirt"));
        for (let y = top + 1; y <= Math.min(max.y, Math.max(g, top) + 2); y++) es.set(x, y, z, A);
        if (isRiver) {
          es.set(x, base - 2, z, P(hashCell(x, z, seed) < 0.6 ? "minecraft:gravel" : "minecraft:sand"));
          es.set(x, base - 1, z, P("minecraft:water"));
          es.set(x, base, z, P("minecraft:water"));
        } else if (edge) {
          for (let y = lowTop + 1; y <= top; y++) es.set(x, y, z, P(hashCell(x, y, z + seed) < 0.8 ? "minecraft:gravel" : "minecraft:cobblestone"));
        } else if (k === 0) {
          const bar = u <= rw + 1.5 && fbm(x / 5 + seed, 0.9, z / 5, 1) > 0.15;
          es.set(x, top, z, P(bar ? (hashCell(x, z, seed + 1) < 0.5 ? "minecraft:gravel" : "minecraft:sand") : "minecraft:grass_block"));
          if (!bar && u <= rw + 1.5 && hashCell(x, z, seed + 2) < 0.2 && top + 2 <= max.y) {
            es.set(x, top + 1, z, P("minecraft:reeds"));
            es.set(x, top + 2, z, P("minecraft:reeds"));
          } else if (!bar && rand() < 0.3) es.set(x, top + 1, z, P("minecraft:short_grass"));
        } else {
          es.set(x, top, z, P("minecraft:grass_block"));
          const r = rand();
          if (k >= 2 && r < 0.012) trees.push([x, top, z]);
          else if (r < 0.25) es.set(x, top + 1, z, P(r < 0.03 ? "minecraft:dandelion" : "minecraft:short_grass"));
        }
        if (++cnt % 256 === 0) yield;
      }
    for (const [x, y, z] of trees) smallTree(es, sel, x, y, z, rand() < 0.6 ? "oak" : "birch", 4);
  });
}

/**
 * Moorauge im Hochmoor in der Auswahl: in der Mitte ein kreisrunder, dunkler Moorsee (tief, über Schlamm), ringsum
 * ein Gürtel aus Torfmoos (Moos mit Moosteppich), dahinter nasser Moorboden aus Podsol, Schlamm, grober und
 * durchwurzelter Erde mit Wollgras (Porzellansternchen), Gras, Farn und ein paar Krüppelbirken. Ein Bohlenweg aus
 * Fichtenstufen führt vom Rand der Auswahl zu einer kleinen Aussichtsplattform am Ufer.
 * @param {import("./state.js").Session} ses
 * @param {{radius:number, walk:boolean}} o radius = Radius des Moorauges, walk = Bohlenweg anlegen
 * @param {() => number} [rand]
 */
export function opBogEye(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  const R = Math.max(2, Math.min(Math.round(o.radius), Math.floor(Math.min(sx, sz) / 2) - 4));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const cx = Math.round((min.x + max.x) / 2);
  const cz = Math.round((min.z + max.z) / 2);
  const PEAT = ["minecraft:podzol", "minecraft:mud", "minecraft:coarse_dirt", "minecraft:dirt_with_roots", "minecraft:podzol"];
  runEdit(ses.player, { label: "Moorauge", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let wl = Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 3 || g <= min.y + 4) continue;
        G.set(x + "," + z, g);
        if (Math.hypot(x - cx, z - cz) <= R + 2) wl = Math.min(wl, g);
      }
    if (wl === Infinity) return;
    let n = 0;
    /** @type {[number, number, number][]} */
    const birches = [];
    for (const [k, g0] of G) {
      const [x, z] = k.split(",").map(Number);
      const dd = Math.hypot(x - cx, z - cz) + (hashCell(x, z, seed) - 0.5) * 0.8;
      for (let y = g0 + 1; y <= Math.min(max.y, g0 + 2); y++) {
        const a = es.id(x, y, z);
        if (a !== "minecraft:air" && !(a && isSolidId(a))) es.set(x, y, z, A);
      }
      if (dd <= R) {
        // Moorauge: steile Wände, dunkler Schlammgrund
        const depth = dd < R * 0.6 ? 4 : dd < R - 1 ? 3 : 2;
        for (let y = wl + 1; y <= g0; y++) es.set(x, y, z, A);
        for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, P("minecraft:water"));
        es.set(x, wl - depth, z, P("minecraft:mud"));
        G.set(k, wl - depth);
      } else if (dd <= R + 2) {
        // Torfmoos-Gürtel, auf Wasserhöhe abgesenkt bzw. aufgefüllt
        for (let y = wl + 1; y <= g0; y++) es.set(x, y, z, A);
        for (let y = g0 + 1; y < wl; y++) es.set(x, y, z, P("minecraft:mud"));
        es.set(x, wl, z, P("minecraft:moss_block"));
        if (hashCell(z, x, seed + 1) < 0.45) es.set(x, wl + 1, z, P("minecraft:moss_carpet"));
        G.set(k, wl);
      } else {
        const f = fbm(x / 5 + seed, 0.5, z / 5, 1);
        es.set(x, g0, z, P(f > 0.3 ? "minecraft:moss_block" : PEAT[Math.floor(hashCell(x, z, seed + 2) * PEAT.length)]));
        const r = rand();
        if (r < 0.18) es.set(x, g0 + 1, z, P("minecraft:azure_bluet")); // Wollgras
        else if (r < 0.4) es.set(x, g0 + 1, z, P(r < 0.3 ? "minecraft:short_grass" : "minecraft:fern"));
        else if (r < 0.408 && dd > R + 4) birches.push([x, g0, z]);
      }
      if (++n % 256 === 0) yield;
    }
    yield;
    // Bohlenweg vom Rand (Seite mit kleinstem z) zur Plattform am Ufer
    if (o.walk !== false) {
      const slab = P("minecraft:spruce_slab");
      const plank = P("minecraft:spruce_planks");
      const lay = (/** @type {number} */ x, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
        const g = G.get(x + "," + z);
        if (g === undefined || g + 1 > max.y) return;
        es.set(x, g + 1, z, b);
        if (g + 2 <= max.y && es.id(x, g + 2, z) !== "minecraft:air") es.set(x, g + 2, z, A);
      };
      const endZ = cz - R - 1;
      for (let z = min.z; z < endZ - 1; z++) for (const x of [cx, cx + 1]) lay(x, z, slab);
      for (let x = cx - 1; x <= cx + 2; x++) for (let z = endZ - 1; z <= endZ; z++) lay(x, z, plank);
      for (const [x, z] of [[cx - 1, endZ - 1], [cx + 2, endZ - 1], [cx - 1, endZ], [cx + 2, endZ]]) {
        const g = G.get(x + "," + z);
        if (g !== undefined && g + 2 <= max.y) es.set(x, g + 2, z, P("minecraft:spruce_fence"));
      }
    }
    for (const [x, y, z] of birches) smallTree(es, sel, x, y, z, "birch", 2 + Math.floor(rand() * 2));
  });
}

/**
 * Kalksteinpflaster (Karren) in der Auswahl: der Boden wird zu flachen Kalkplatten aus Kalzit, Diorit und glattem
 * Stein, getrennt durch schmale, tiefe Risse in einem unregelmäßigen Gitter. Unten in den Rissen liegt Erde mit Moos
 * und Farn, auf den Platten stehen einzelne kleine Regenwasser-Pfützen, und aus den Rissen wachsen ein paar niedrige
 * Krüppelbäume.
 * @param {import("./state.js").Session} ses
 * @param {{depth:number, trees:number}} o depth = Tiefe der Risse, trees = Anzahl Krüppelbäume
 * @param {() => number} [rand]
 */
export function opLimestonePavement(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 10) return err(ses.player, "Die Auswahl ist zu klein – mindestens 10 × 10 Blöcke.");
  const D = Math.max(2, Math.min(6, Math.round(o.depth)));
  const nTrees = Math.max(0, Math.min(12, Math.round(o.trees)));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const STONE = ["minecraft:calcite", "minecraft:calcite", "minecraft:diorite", "minecraft:smooth_stone", "minecraft:stone"];
  // Unregelmäßiges Gitter: Längsrisse alle 4–6 Blöcke, je Band versetzt; Querrisse ebenso
  const off = (/** @type {number} */ band, /** @type {number} */ salt) => Math.floor(hashCell(band, salt, seed) * 5);
  const grike = (/** @type {number} */ x, /** @type {number} */ z) => {
    const lx = x - min.x;
    const lz = z - min.z;
    const bz = Math.floor(lz / 5);
    const bx = Math.floor(lx / 6);
    return (lx + off(bz, 1)) % 5 === 0 || (lz + off(bx, 2)) % 6 === 0;
  };
  runEdit(ses.player, { label: "Kalksteinpflaster", region: { min, max } }, function* (es) {
    /** @type {[number, number, number][]} */
    const cracks = [];
    let n = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 2 || g - D - 1 < min.y) continue;
        for (let y = g + 1; y <= Math.min(max.y, g + 2); y++) {
          const a = es.id(x, y, z);
          if (a !== "minecraft:air" && !(a && isSolidId(a))) es.set(x, y, z, A);
        }
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        if (grike(x, z) && !edge) {
          for (let y = g - D + 2; y <= g; y++) es.set(x, y, z, A);
          es.set(x, g - D + 1, z, P(hashCell(x, z, seed + 3) < 0.5 ? "minecraft:moss_block" : "minecraft:dirt"));
          const r = rand();
          if (r < 0.35) es.set(x, g - D + 2, z, P(r < 0.25 ? "minecraft:fern" : "minecraft:short_grass"));
          cracks.push([x, g - D + 1, z]);
        } else {
          for (let y = g - D + 1; y <= g; y++) es.set(x, y, z, P(STONE[Math.floor(hashCell(x, y, z + seed) * STONE.length)]));
          // Lösungspfanne mit Regenwasser
          const dry = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => grike(x + ox, z + oz) || groundY(es, x + ox, z + oz, g + 2, 3) !== g);
          if (!edge && !dry && hashCell(z, x, seed + 4) < 0.03) es.set(x, g, z, P("minecraft:water"));
        }
        if (++n % 256 === 0) yield;
      }
    yield;
    // Krüppelbäume aus den Rissen
    for (let i = 0; i < nTrees && cracks.length; i++) {
      const [x, y, z] = cracks[Math.floor(rand() * cracks.length)];
      smallTree(es, sel, x, y, z, rand() < 0.5 ? "oak" : "birch", D);
    }
  });
}

/**
 * Vulkanischer Kratersee mit Inselkegel in der Auswahl: ein runder Kraterwall aus Stein, Andesit, Basalt und Tuff,
 * innen steil, außen flacher, oben mit Gras und grober Erde, umschließt einen tiefen Calderasee. In der Mitte ragt ein
 * kleiner Aschekegel aus Tuff, Kies und Schwarzstein als Insel heraus, mit einem eigenen kleinen Krater, aus dem Rauch
 * aufsteigt. Höhe des Kraterwalls und des Inselkegels einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{rim:number, cone:number}} o rim = Höhe des Walls über dem See, cone = Höhe des Kegels über dem See
 * @param {() => number} [rand]
 */
export function opCalderaLake(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20 × 20 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const Rmax = Math.min(sx, sz) / 2 - 0.5; // Außenfuß des Walls
  const Rl = Rmax - Math.max(4, Math.round(Rmax * 0.3)); // Seeufer
  const Ri = Math.max(2.5, Rl * 0.28); // Inselkegel
  const ROCK = ["minecraft:stone", "minecraft:andesite", "minecraft:basalt", "minecraft:tuff", "minecraft:stone"];
  runEdit(ses.player, { label: "Kratersee", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let sum = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        sum += g;
      }
    if (!G.size) return;
    const wl = Math.max(min.y + 8, Math.min(max.y - 4, Math.round(sum / G.size)));
    const Hr = Math.max(2, Math.min(max.y - wl - 1, Math.round(o.rim)));
    const Hi = Math.max(2, Math.min(max.y - wl - 2, Math.round(o.cone)));
    const crest = Rl + Math.max(1.5, (Rmax - Rl) * 0.35);
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const dd = Math.hypot(x - cx, z - cz) + (hashCell(x, z, seed) - 0.5) * 1.2;
      if (dd > Rmax) continue;
      if (dd >= Rl) {
        // Kraterwall: innen steil bis zum Grat, außen flacher bis zum alten Boden
        const tIn = Math.min(1, (dd - Rl) / (crest - Rl));
        const tOut = Math.max(0, (Rmax - dd) / (Rmax - crest));
        const hAbove = dd <= crest ? wl + 1 + Math.round((Hr - 1) * Math.sqrt(tIn)) : Math.round(g + (wl + Hr - g) * Math.min(1, tOut) ** 1.5);
        const top = Math.max(dd <= crest ? wl + 1 : g, Math.min(max.y - 1, hAbove));
        for (let y = Math.min(g, wl - 8) + 1; y <= top; y++) {
          const surf = y === top;
          const b = surf ? (top > wl + Hr * 0.6 ? (hashCell(x, z, seed + 1) < 0.5 ? "minecraft:coarse_dirt" : "minecraft:grass_block") : "minecraft:grass_block") : ROCK[Math.floor(hashCell(x, y, z + seed) * ROCK.length)];
          es.set(x, y, z, P(b));
        }
        for (let y = top + 1; y <= Math.min(max.y, Math.max(g, top) + 2); y++) es.set(x, y, z, A);
      } else {
        // See bzw. Inselkegel
        const depth = Math.round(3 + 4 * (1 - dd / Rl));
        const floor = wl - depth;
        for (let y = Math.min(g, floor - 3) + 1; y <= floor; y++) es.set(x, y, z, P(y === floor ? (hashCell(x, z, seed + 2) < 0.5 ? "minecraft:gravel" : "minecraft:tuff") : "minecraft:stone"));
        let coneTop = -Infinity;
        if (dd <= Ri + 2) coneTop = wl + Math.round(Hi * Math.max(0, 1 - dd / (Ri + 2)) ** 0.8);
        for (let y = floor + 1; y <= Math.max(g, wl + Hi + 2); y++) {
          if (y > max.y) break;
          let b = y <= wl ? P("minecraft:water") : A;
          if (y <= coneTop) {
            const r = hashCell(x, y, z + seed + 3);
            b = P(y === coneTop ? (r < 0.5 ? "minecraft:gravel" : "minecraft:tuff") : r < 0.45 ? "minecraft:tuff" : r < 0.75 ? "minecraft:blackstone" : "minecraft:gravel");
          }
          es.set(x, y, z, b);
        }
      }
      if (++n % 256 === 0) yield;
    }
    yield;
    // Kleiner Krater oben auf dem Kegel mit Rauch
    const kx = Math.round(cx);
    const kz = Math.round(cz);
    const kTop = wl + Hi;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > 1) continue;
        es.set(kx + dx, kTop, kz + dz, A);
        es.set(kx + dx, kTop - 1, kz + dz, P("minecraft:blackstone"));
      }
    es.set(kx, kTop - 2, kz, P("minecraft:hay_block"));
    es.set(kx, kTop - 1, kz, P("minecraft:campfire"));
  });
}

/**
 * Blumenwiese am Hang mit Bienenstöcken in der Auswahl: die Wiese wird nach Höhenlage in bunte Streifen geteilt –
 * unten Mohn, Tulpen und Löwenzahn, in der Mitte Margeriten und Zierlauch, oben Kornblumen und Porzellansternchen.
 * Entlang der Höhenlinien zwischen den Streifen ziehen sich Trockenmauern aus Bruchstein mit Lücken, und an einzelnen
 * Bäumen hängen Bienennester. Auf ebenem Boden verlaufen die Streifen entlang der längeren Seite.
 * @param {import("./state.js").Session} ses
 * @param {{bands:number, trees:number, walls:boolean}} o bands = Anzahl Streifen, trees = Bäume mit Bienennest, walls = Trockenmauern
 * @param {() => number} [rand]
 */
export function opBeeMeadow(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 12) return err(ses.player, "Die Auswahl ist zu klein – mindestens 12 × 12 Blöcke.");
  const nB = Math.max(2, Math.min(6, Math.round(o.bands)));
  const nT = Math.max(0, Math.min(12, Math.round(o.trees)));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const SETS = [FLOWER_SETS.low, ["minecraft:red_tulip", "minecraft:orange_tulip", "minecraft:poppy"], FLOWER_SETS.mid, ["minecraft:allium", "minecraft:oxeye_daisy"], FLOWER_SETS.high, ["minecraft:cornflower", "minecraft:azure_bluet"]];
  runEdit(ses.player, { label: "Blumenwiese", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 3) continue;
        G.set(x + "," + z, g);
        lo = Math.min(lo, g);
        hi = Math.max(hi, g);
      }
    if (!G.size) return;
    const flat = hi - lo < nB;
    // Streifen-Nummer je Spalte: nach Höhe, auf ebenem Boden entlang der längeren Seite; leicht wellige Grenzen
    const bandOf = (/** @type {number} */ x, /** @type {number} */ z) => {
      const g = G.get(x + "," + z);
      if (g === undefined) return -1;
      const t = flat ? (sx >= sz ? (x - min.x) / sx : (z - min.z) / sz) : (g - lo) / (hi - lo + 1);
      const wob = flat ? fbm(x / 7 + seed, 0.3, z / 7, 1) * 0.08 : 0;
      return Math.max(0, Math.min(nB - 1, Math.floor((t + wob) * nB)));
    };
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const b = bandOf(x, z);
      es.set(x, g, z, P("minecraft:grass_block"));
      for (let y = g + 1; y <= Math.min(max.y, g + 2); y++) {
        const a = es.id(x, y, z);
        if (a !== "minecraft:air" && !(a && isSolidId(a))) es.set(x, y, z, A);
      }
      // Trockenmauer an der Grenze zum höheren Streifen
      const border = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => bandOf(x + ox, z + oz) > b);
      if (o.walls !== false && border && hashCell(Math.floor(x / 3), Math.floor(z / 3), seed + 4) > 0.15) {
        es.set(x, g + 1, z, P(hashCell(x, z, seed + 1) < 0.35 ? "minecraft:mossy_cobblestone" : "minecraft:cobblestone"));
        continue;
      }
      const set = SETS[Math.round((b / Math.max(1, nB - 1)) * (SETS.length - 1))];
      const r = rand();
      if (r < 0.55) es.set(x, g + 1, z, P(set[Math.floor(hashCell(x, z, seed + 2) * set.length)]));
      else if (r < 0.75) es.set(x, g + 1, z, P("minecraft:short_grass"));
      if (++n % 256 === 0) yield;
    }
    yield;
    // Bäume mit Bienennestern
    const keys = [...G.keys()];
    /** @type {[number, number][]} */
    const placed = [];
    for (let tries = 0; placed.length < nT && tries < nT * 40; tries++) {
      const [x, z] = keys[Math.floor(rand() * keys.length)].split(",").map(Number);
      if (x < min.x + 3 || x > max.x - 3 || z < min.z + 3 || z > max.z - 3) continue;
      if (placed.some(([px, pz]) => Math.abs(px - x) + Math.abs(pz - z) < 6)) continue;
      const g = G.get(x + "," + z) ?? 0;
      if (g + 7 > max.y) continue;
      const h = 4 + Math.floor(rand() * 2);
      for (let y = g + 1; y <= g + 2; y++) for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (es.id(x + ox, y, z + oz) !== "minecraft:air") es.set(x + ox, y, z + oz, A);
      smallTree(es, sel, x, g, z, rand() < 0.6 ? "oak" : "birch", h);
      es.set(x + 1, g + h - 1, z, P("minecraft:bee_nest", { direction: 3 }));
      placed.push([x, z]);
    }
  });
}

/**
 * Bergwald mit Lichtungen und Bachlauf in der Auswahl (am besten an einem Hang): ein dichter Fichtenwald mit hohen,
 * kegelförmigen Bäumen auf Podsol, Moos und grober Erde mit Farn und Beerensträuchern. Dazwischen liegen runde
 * Lichtungen mit Gras und Blumen, umgestürzte Stämme mit Moos obendrauf, und vom höchsten zum tiefsten Randpunkt
 * fließt ein Bach mit Trittsteinen. Walddichte, Anzahl Lichtungen und Bach einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{density:number, clearings:number, brook:boolean}} o density = Bäume je 100 Blöcke, clearings = Anzahl Lichtungen
 * @param {() => number} [rand]
 */
export function opMountainForest(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20 × 20 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const dens = Math.max(2, Math.min(30, o.density));
  const nC = Math.max(0, Math.min(6, Math.round(o.clearings)));
  const FLOOR = ["minecraft:podzol", "minecraft:podzol", "minecraft:coarse_dirt", "minecraft:grass_block", "minecraft:moss_block"];
  runEdit(ses.player, { label: "Bergwald", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let hi = { x: 0, z: 0, g: -Infinity };
    let lo = { x: 0, z: 0, g: Infinity };
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null || g >= max.y - 12) continue;
        G.set(x + "," + z, g);
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        if (edge && g > hi.g) hi = { x, z, g };
        if (edge && g < lo.g) lo = { x, z, g };
      }
    if (!G.size) return;
    // Lichtungen
    /** @type {{x:number, z:number, r:number}[]} */
    const clear = [];
    for (let tries = 0; clear.length < nC && tries < nC * 30; tries++) {
      const r = 3 + rand() * 3;
      const x = min.x + r + 2 + rand() * (sx - 2 * r - 4);
      const z = min.z + r + 2 + rand() * (sz - 2 * r - 4);
      if (clear.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + 3)) continue;
      clear.push({ x, z, r });
    }
    const inClear = (/** @type {number} */ x, /** @type {number} */ z) => clear.some((c) => Math.hypot(c.x - x, c.z - z) <= c.r);
    // Waldboden
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      for (let y = g + 1; y <= Math.min(max.y, g + 2); y++) {
        const a = es.id(x, y, z);
        if (a !== "minecraft:air" && !(a && isSolidId(a))) es.set(x, y, z, A);
      }
      const r = rand();
      if (inClear(x, z)) {
        es.set(x, g, z, P("minecraft:grass_block"));
        if (r < 0.2) es.set(x, g + 1, z, P(FLOWER_SETS.high[Math.floor(hashCell(x, z, seed) * FLOWER_SETS.high.length)]));
        else if (r < 0.5) es.set(x, g + 1, z, P("minecraft:short_grass"));
      } else {
        es.set(x, g, z, P(FLOOR[Math.floor(hashCell(x, z, seed + 1) * FLOOR.length)]));
        if (r < 0.18) es.set(x, g + 1, z, P("minecraft:fern"));
        else if (r < 0.22) es.set(x, g + 1, z, P("minecraft:sweet_berry_bush", { growth: 3 }));
        else if (r < 0.26) es.set(x, g + 1, z, P("minecraft:moss_carpet"));
      }
      if (++n % 256 === 0) yield;
    }
    yield;
    // Bach vom höchsten zum tiefsten Randpunkt (Endpunkte nach innen, damit alles in der Auswahl bleibt)
    /** @type {{x:number, y:number, z:number}[]} */
    let brook = [];
    if (o.brook !== false) {
      const inner = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a + 5, Math.min(b - 5, v));
      const pts = [
        { x: inner(hi.x, min.x, max.x), y: hi.g + 1, z: inner(hi.z, min.z, max.z) },
        { x: inner(lo.x, min.x, max.x), y: lo.g + 1, z: inner(lo.z, min.z, max.z) },
      ];
      if (Math.hypot(pts[0].x - pts[1].x, pts[0].z - pts[1].z) >= 6) {
        brook = samplePath(pts, true);
        yield* brookGen(es, brook, { stones: 10, reeds: 0 }, 0.8, seed);
      }
    }
    const nearBrook = (/** @type {number} */ x, /** @type {number} */ z) => brook.some((s) => Math.hypot(s.x - x, s.z - z) < 4);
    // Umgestürzte Stämme mit Moos
    const logs = Math.max(1, Math.round((sx * sz) / 250));
    for (let i = 0; i < logs; i++) {
      const alongX = rand() < 0.5;
      const len = 4 + Math.floor(rand() * 3);
      const x0 = min.x + 2 + Math.floor(rand() * (sx - 4 - (alongX ? len : 0)));
      const z0 = min.z + 2 + Math.floor(rand() * (sz - 4 - (alongX ? 0 : len)));
      const log = P("minecraft:spruce_log", { pillar_axis: alongX ? "x" : "z" });
      for (let k = 0; k < len; k++) {
        const x = alongX ? x0 + k : x0;
        const z = alongX ? z0 : z0 + k;
        const g = G.get(x + "," + z);
        if (g === undefined || nearBrook(x, z)) continue;
        es.set(x, g + 1, z, log);
        if (hashCell(x, z, seed + 3) < 0.6) es.set(x, g + 2, z, P("minecraft:moss_carpet"));
      }
    }
    yield;
    // Fichten: Kegel aus Nadelblättern, außerhalb von Lichtungen und Bach
    const spruceLog = P("minecraft:spruce_log");
    const needles = P("minecraft:spruce_leaves", { persistent_bit: true });
    const want = Math.round(((sx - 4) * (sz - 4) * dens) / 100 / 4);
    /** @type {[number, number][]} */
    const trees = [];
    for (let tries = 0; trees.length < want && tries < want * 12; tries++) {
      const x = min.x + 2 + Math.floor(rand() * (sx - 4));
      const z = min.z + 2 + Math.floor(rand() * (sz - 4));
      if (inClear(x, z) || nearBrook(x, z) || trees.some(([tx, tz]) => Math.abs(tx - x) + Math.abs(tz - z) < 4)) continue;
      const g = G.get(x + "," + z);
      if (g === undefined) continue;
      const id = es.id(x, g + 1, z);
      if (id && id !== "minecraft:air" && isSolidId(id)) continue;
      const H = Math.min(max.y - g - 2, 7 + Math.floor(rand() * 5));
      if (H < 5) continue;
      for (let y = g + 1; y <= g + H; y++) es.set(x, y, z, spruceLog);
      // Nadelkranz von unten (breit) nach oben (schmal), abwechselnd Radius 2/1
      for (let y = g + 3; y <= g + H + 1; y++) {
        const fromTop = g + H + 1 - y;
        const r = fromTop === 0 ? 0 : fromTop % 2 === 1 ? Math.min(2, 1 + Math.floor(fromTop / 3)) : Math.max(1, Math.floor(fromTop / 3));
        for (let dx = -r; dx <= r; dx++)
          for (let dz = -r; dz <= r; dz++) {
            if (Math.abs(dx) + Math.abs(dz) > r + (r > 1 ? 1 : 0)) continue;
            if (!selContains(sel, x + dx, y, z + dz)) continue;
            if (es.id(x + dx, y, z + dz) === "minecraft:air") es.set(x + dx, y, z + dz, needles);
          }
      }
      trees.push([x, z]);
      if (trees.length % 8 === 0) yield;
    }
  });
}

/**
 * Teichlandschaft mit Seerosen und Steg in der Auswahl: mehrere runde Teiche, durch schmale Gräben zu einer Kette
 * verbunden, liegen auf gleicher Wasserhöhe in einer flachen Wiese. Zur Mitte werden sie tiefer (Schlamm- und
 * Tongrund), auf dem Wasser schwimmen Seerosen, am Ufer steht ein Schilfgürtel. In den größten Teich führt ein Holzsteg
 * auf Pfählen. Anzahl der Teiche und Schilfdichte einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{ponds:number, reeds:number}} o ponds = Anzahl Teiche, reeds = Schilf in %
 * @param {() => number} [rand]
 */
export function opPondLandscape(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const nP = Math.max(1, Math.min(6, Math.round(o.ponds)));
  const reedPct = Math.max(0, Math.min(80, o.reeds));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  // Teiche entlang einer Kette über die längere Seite
  const alongX = sx >= sz;
  /** @type {{x:number, z:number, r:number}[]} */
  const ponds = [];
  for (let i = 0; i < nP; i++) {
    const r = Math.max(2.5, Math.min(6, Math.min(sx, sz) / 2 - 5)) * (0.7 + rand() * 0.3);
    const t = (i + 0.5) / nP;
    const m = r + 4;
    const ax = alongX ? min.x + m + t * (sx - 2 * m) : min.x + m + rand() * (sx - 2 * m);
    const az = alongX ? min.z + m + rand() * (sz - 2 * m) : min.z + m + t * (sz - 2 * m);
    ponds.push({ x: ax, z: az, r });
  }
  /** Abstand eines Punktes zur Strecke a–b @param {number} x @param {number} z @param {{x:number,z:number}} a @param {{x:number,z:number}} b */
  const segDist = (x, z, a, b) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
  };
  /** < 0 im Wasser, Wert = Abstand zum Ufer @param {number} x @param {number} z */
  const field = (x, z) => {
    let f = Infinity;
    for (const p of ponds) f = Math.min(f, Math.hypot(x - p.x, z - p.z) + (hashCell(x, z, seed) - 0.5) * 0.8 - p.r);
    for (let i = 1; i < ponds.length; i++) f = Math.min(f, segDist(x, z, ponds[i - 1], ponds[i]) - 1.2);
    return f;
  };
  runEdit(ses.player, { label: "Teichlandschaft", region: { min, max } }, function* (es) {
    /** @type {number[]} */
    const gs = [];
    /** @type {Map<string, number>} */
    const G = new Map();
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        gs.push(g);
      }
    if (!gs.length) return;
    gs.sort((a, b) => a - b);
    const wl = Math.max(min.y + 5, Math.min(max.y - 4, gs[gs.length >> 1]));
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const f = field(x, z);
      if (f > 3.5) continue;
      for (let y = Math.min(g, wl - 4) + 1; y <= Math.max(g, wl + 1) + 2; y++) {
        if (y > max.y) break;
        let b = A;
        if (f <= 0) {
          const depth = 1 + Math.round(2 * Math.min(1, -f / 2.5));
          if (y < wl - depth) b = P("minecraft:dirt");
          else if (y === wl - depth) b = P(hashCell(x, z, seed + 1) < 0.6 ? "minecraft:mud" : "minecraft:clay");
          else if (y <= wl) b = P("minecraft:water");
        } else if (y < wl + 1) b = P("minecraft:dirt");
        else if (y === wl + 1) b = P(f < 1.2 && hashCell(x, z, seed + 2) < 0.3 ? "minecraft:mud" : "minecraft:grass_block");
        es.set(x, y, z, b);
      }
      if (f <= 0 && f < -0.8 && hashCell(z, x, seed + 3) < 0.12) es.set(x, wl + 1, z, P("minecraft:waterlily"));
      else if (f > 0 && f < 1.6 && rand() * 100 < reedPct) {
        const h = 1 + Math.floor(hashCell(x, z, seed + 4) * 3);
        for (let y = wl + 2; y < wl + 2 + h && y <= max.y; y++) es.set(x, y, z, P("minecraft:reeds"));
      } else if (f > 0 && rand() < 0.3 && wl + 2 <= max.y) es.set(x, wl + 2, z, P(rand() < 0.85 ? "minecraft:short_grass" : "minecraft:blue_orchid"));
      if (++n % 256 === 0) yield;
    }
    yield;
    // Holzsteg in den größten Teich (von der Seite zum Rand der Auswahl hin)
    const big = ponds.reduce((a, b) => (b.r > a.r ? b : a));
    const dir = alongX ? { x: 0, z: big.z - min.z < max.z - big.z ? -1 : 1 } : { x: big.x - min.x < max.x - big.x ? -1 : 1, z: 0 };
    const cx = Math.round(big.x);
    const cz = Math.round(big.z);
    const len = Math.round(big.r) + 3;
    for (let k = 1; k <= len; k++) {
      const x = cx + dir.x * k;
      const z = cz + dir.z * k;
      for (const w of [0, 1]) {
        const xx = x + (dir.x === 0 ? w : 0);
        const zz = z + (dir.z === 0 ? w : 0);
        if (!selContains(sel, xx, wl + 1, zz)) continue;
        es.set(xx, wl + 1, zz, P("minecraft:spruce_planks"));
        if (wl + 2 <= max.y) es.set(xx, wl + 2, zz, A);
        if (k % 2 === 0 && field(xx, zz) <= 0) for (let y = wl - 3; y <= wl; y++) if (es.id(xx, y, zz) === "minecraft:water") es.set(xx, y, zz, P("minecraft:spruce_log"));
      }
    }
  });
}

/**
 * Hochplateau mit Schluchtrand in der Auswahl (Blickrichtung zählt): der vordere Teil der Auswahl (auf deiner Seite)
 * wird zu einer flachen Hochebene aus geschichtetem Fels mit Gras, die in Blickrichtung an einer unregelmäßigen Kante
 * senkrecht abbricht. Dahinter liegt tief unten eine Ebene mit Geröllhalden am Fuß der Wand, und davor ragen schlanke
 * Felsnadeln mit grünen Kuppen auf. Höhe und Anzahl der Felsnadeln einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{height:number, needles:number}} o
 * @param {{x:number, z:number}} view Blickrichtung
 * @param {() => number} [rand]
 */
export function opPlateauRim(ses, o, view, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  const d = Math.abs(view.x) >= Math.abs(view.z) ? { x: Math.sign(view.x) || 1, z: 0 } : { x: 0, z: Math.sign(view.z) || 1 };
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const len = d.x ? sx : sz;
  // Lage entlang der Blickrichtung (0 = deine Seite)
  const along = (/** @type {number} */ x, /** @type {number} */ z) => (d.x > 0 ? x - min.x : d.x < 0 ? max.x - x : d.z > 0 ? z - min.z : max.z - z);
  const across = (/** @type {number} */ x, /** @type {number} */ z) => (d.x ? z : x);
  const rimAt = (/** @type {number} */ c) => Math.round(len * 0.5 + fbm(c / 6 + seed, 0.5, 1.3, 2) * 4);
  const BANDS = ["minecraft:stone", "minecraft:andesite", "minecraft:stone", "minecraft:tuff", "minecraft:stone", "minecraft:granite"];
  const band = (/** @type {number} */ y) => P(BANDS[((Math.floor(y / 2) % BANDS.length) + BANDS.length) % BANDS.length]);
  runEdit(ses.player, { label: "Hochplateau", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let low = Infinity;
    let high = -Infinity;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        G.set(x + "," + z, g);
        low = Math.min(low, g);
        high = Math.max(high, g);
      }
    if (!G.size) return;
    const base = Math.max(min.y + 2, low);
    const top = Math.min(max.y - 3, Math.max(high, base) + Math.max(6, Math.min(30, Math.round(o.height))));
    let n = 0;
    for (const [k, g] of G) {
      const [x, z] = k.split(",").map(Number);
      const t = along(x, z);
      const rim = rimAt(across(x, z));
      if (t < rim) {
        // Hochebene
        for (let y = Math.min(g, base) + 1; y <= top; y++) es.set(x, y, z, y === top ? P("minecraft:grass_block") : band(y));
        for (let y = top + 1; y <= Math.min(max.y, top + 2); y++) es.set(x, y, z, A);
        const r = hashCell(x, z, seed);
        if (r < 0.2 && top + 1 <= max.y) es.set(x, top + 1, z, P(r < 0.04 ? "minecraft:dandelion" : "minecraft:short_grass"));
      } else {
        // Ebene unten mit Geröllhalde am Wandfuß
        for (let y = base + 1; y <= Math.min(max.y, Math.max(g, base) + 2); y++) es.set(x, y, z, A);
        const dist = t - rim;
        const scree = Math.max(0, Math.round(3 - dist * 0.8 + (hashCell(x, z, seed + 1) - 0.5) * 1.5));
        es.set(x, base, z, P(dist < 4 ? "minecraft:gravel" : "minecraft:grass_block"));
        for (let y = 1; y <= scree; y++) es.set(x, base + y, z, P(hashCell(x, y, z + seed) < 0.6 ? "minecraft:gravel" : "minecraft:cobblestone"));
        if (!scree && dist >= 4 && hashCell(z, x, seed + 2) < 0.2) es.set(x, base + 1, z, P("minecraft:short_grass"));
      }
      if (++n % 256 === 0) yield;
    }
    yield;
    // Felsnadeln vor der Wand
    const want = Math.max(0, Math.min(12, Math.round(o.needles)));
    /** @type {[number, number][]} */
    const placed = [];
    const keys = [...G.keys()];
    for (let tries = 0; placed.length < want && tries < want * 40; tries++) {
      const [x, z] = keys[Math.floor(rand() * keys.length)].split(",").map(Number);
      const dist = along(x, z) - rimAt(across(x, z));
      if (dist < 4 || x < min.x + 2 || x > max.x - 2 || z < min.z + 2 || z > max.z - 2) continue;
      if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5)) continue;
      const H = Math.round((top - base) * (0.5 + rand() * 0.4));
      const r0 = 1.2 + rand() * 0.8;
      for (let h = 1; h <= H; h++) {
        const r = r0 * (1 - 0.45 * (h / H));
        for (let dx = -2; dx <= 2; dx++)
          for (let dz = -2; dz <= 2; dz++) {
            if (Math.hypot(dx, dz) > r + 0.3) continue;
            es.set(x + dx, base + h, z + dz, h === H ? P("minecraft:moss_block") : band(base + h));
          }
      }
      placed.push([x, z]);
    }
  });
}

/**
 * Steppe mit Erdhügeln und Felsen in der Auswahl: weite, trockene Graslandschaft aus Gras mit Flecken von grober Erde,
 * Sand und Kies, viel Gras und einzelnen toten Büschen. Darin liegen sanft gewölbte kleine Erdhügel (Kurgane),
 * verstreute Felsbrocken aus Andesit, Stein, Tuff und Bruchstein und einzelne niedrige Büsche. Anzahl der Hügel, Felsen
 * und Büsche einstellbar.
 * @param {import("./state.js").Session} ses
 * @param {{hills:number, rocks:number, bushes:number}} o
 * @param {() => number} [rand]
 */
export function opSteppe(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16 × 16 Blöcke.");
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const seed = Math.floor(rand() * 100000);
  const nH = Math.max(0, Math.min(12, Math.round(o.hills)));
  const nR = Math.max(0, Math.min(30, Math.round(o.rocks)));
  const nB = Math.max(0, Math.min(30, Math.round(o.bushes)));
  // Hügel vorab festlegen
  /** @type {{x:number, z:number, r:number, h:number}[]} */
  const hills = [];
  for (let tries = 0; hills.length < nH && tries < nH * 30; tries++) {
    const r = 3 + rand() * 3;
    const x = min.x + r + 1 + rand() * (sx - 2 * r - 2);
    const z = min.z + r + 1 + rand() * (sz - 2 * r - 2);
    if (hills.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + r + 2)) continue;
    hills.push({ x, z, r, h: 1 + Math.round(rand() * 2) });
  }
  const hillAt = (/** @type {number} */ x, /** @type {number} */ z) => {
    let best = 0;
    for (const h of hills) {
      const d = Math.hypot(x - h.x, z - h.z) / h.r;
      if (d < 1) best = Math.max(best, Math.round(h.h * Math.cos((d * Math.PI) / 2) ** 0.7));
    }
    return best;
  };
  runEdit(ses.player, { label: "Steppe", region: { min, max } }, function* (es) {
    /** @type {Map<string, number>} */
    const G = new Map();
    let n = 0;
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g0 = groundY(es, x, z, max.y, max.y - min.y);
        if (g0 === null || g0 >= max.y - 5) continue;
        const h = hillAt(x, z);
        const g = g0 + h;
        for (let y = g0 + 1; y <= g; y++) es.set(x, y, z, P("minecraft:dirt"));
        for (let y = g + 1; y <= Math.min(max.y, g + 2); y++) {
          const a = es.id(x, y, z);
          if (a !== "minecraft:air" && !(a && isSolidId(a))) es.set(x, y, z, A);
        }
        const f = fbm(x / 6 + seed, 0.8, z / 6, 1);
        const top = f > 0.42 ? "minecraft:sand" : f > 0.3 ? "minecraft:coarse_dirt" : f < -0.4 ? "minecraft:gravel" : hashCell(x, z, seed) < 0.12 ? "minecraft:coarse_dirt" : "minecraft:grass_block";
        es.set(x, g, z, P(top));
        G.set(x + "," + z, g);
        const r = rand();
        if (top === "minecraft:grass_block" && r < 0.45) es.set(x, g + 1, z, P("minecraft:short_grass"));
        else if (r < 0.48 && top !== "minecraft:gravel") es.set(x, g + 1, z, P("minecraft:deadbush"));
        if (++n % 256 === 0) yield;
      }
    yield;
    const keys = [...G.keys()];
    const pick = () => {
      const [x, z] = keys[Math.floor(rand() * keys.length)].split(",").map(Number);
      return { x, z, g: G.get(x + "," + z) ?? 0 };
    };
    // Felsbrocken (1–3 Blöcke, manchmal größer)
    const ROCK = ["minecraft:andesite", "minecraft:stone", "minecraft:tuff", "minecraft:cobblestone", "minecraft:mossy_cobblestone"];
    for (let i = 0; i < nR; i++) {
      const { x, z, g } = pick();
      if (x <= min.x || x >= max.x || z <= min.z || z >= max.z) continue;
      const big = rand() < 0.3;
      const cells = big ? [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1], [0, 0, 2], [1, 0, 2]] : [[0, 0, 1], [rand() < 0.5 ? 1 : 0, rand() < 0.5 ? 1 : 0, 1]];
      for (const [ox, oz, dy] of cells) {
        const gg = G.get(x + ox + "," + (z + oz));
        if (gg === undefined) continue;
        es.set(x + ox, gg + dy, z + oz, P(ROCK[Math.floor(rand() * ROCK.length)]));
      }
    }
    // Niedrige Büsche
    for (let i = 0; i < nB; i++) {
      const { x, z, g } = pick();
      if (x <= min.x || x >= max.x || z <= min.z || z >= max.z) continue;
      const leaf = P(rand() < 0.5 ? "minecraft:oak_leaves" : "minecraft:azalea_leaves", { persistent_bit: true });
      es.set(x, g + 1, z, leaf);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const gg = G.get(x + ox + "," + (z + oz));
        if (gg !== undefined && Math.abs(gg - g) <= 1 && rand() < 0.5) es.set(x + ox, gg + 1, z + oz, leaf);
      }
    }
  });
}

/**
 * Lavafeld in der Auswahl: ein erkaltetes, buckliges Lavafeld aus Basalt, Schwarzstein und glattem Basalt, durchzogen
 * von glühenden Rissen aus Magma in einem Vieleck-Muster, dazu kleine Lavatümpel. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{cells:number, pools:number}} o cells = Größe der Schollen, pools = Lavatümpel in %
 * @param {() => number} [rand]
 */
export function opLavaField(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 5) return err(ses.player, "Die Auswahl ist zu flach – mindestens 5 Blöcke hoch.");
  const seed = rand() * 1000;
  const base = min.y + Math.max(2, Math.round((sy - 1) * 0.4));
  const cell = Math.max(3, o.cells);
  const thr = o.pools <= 0 ? -Infinity : -0.7 + (Math.min(100, o.pools) / 100) * 0.5;
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Lavafeld", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        const h = Math.min(max.y - 1, base + Math.round((fbm(x / 7 + seed, 0.8, z / 7, 2) + 0.4) * 2));
        const crack = voronoiBorder(x, z, cell, seed) < 0.7;
        const pool = !edge && !crack && fbm(x / 5 + seed, 3.9, z / 5, 2) < thr;
        const r = hashCell(x, 5, z);
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (pool) {
            const top = base - 1;
            b = y < top ? P("minecraft:basalt") : y === top ? P("minecraft:lava") : A;
          } else if (y < h) b = P(y < base - 2 ? "minecraft:stone" : "minecraft:basalt");
          else if (y === h) b = crack ? P("minecraft:magma") : P(r < 0.4 ? "minecraft:basalt" : r < 0.75 ? "minecraft:blackstone" : "minecraft:smooth_basalt");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Eishöhle in der Auswahl: eine große, unregelmäßige Höhle, deren Wände, Decke und Boden mit Packeis und Blaueis
 * ausgekleidet sind. Von der Decke hängen Eiszapfen, am Boden liegen Schneeflecken, und in der tiefsten Mulde liegt ein
 * zugefrorener See. Am besten unter der Erde oder in einem Berg benutzen.
 * @param {import("./state.js").Session} ses
 * @param {{icicles:number}} o icicles = Eiszapfen in %
 * @param {() => number} [rand]
 */
export function opIceCave(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const d = selDims(sel);
  if (Math.min(d.x, d.y, d.z) < 6) return err(ses.player, "Die Auswahl ist zu klein – mindestens 6×6×6 Blöcke.");
  const c = v((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  const r = v(d.x / 2 - 1, d.y / 2 - 1, d.z / 2 - 1);
  const seed = rand() * 1000;
  const inCave = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    if (!selContains(sel, x, y, z)) return false;
    const q = ((x - c.x) / r.x) ** 2 + ((y - c.y) / r.y) ** 2 + ((z - c.z) / r.z) ** 2;
    return q + fbm(x / 6 + seed, y / 5, z / 6, 2) * 0.4 < 0.85;
  };
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const ICE = P("minecraft:ice");
  const PACKED = P("minecraft:packed_ice");
  const BLUE = P("minecraft:blue_ice");
  const SNOW = P("minecraft:snow_layer");
  runEdit(ses.player, { label: "Eishöhle", region: { min, max } }, function* (es) {
    let lowest = Infinity;
    for (let x = min.x; x <= max.x; x++) for (let z = min.z; z <= max.z; z++) for (let y = min.y; y <= max.y; y++) if (inCave(x, y, z)) ((lowest = Math.min(lowest, y)), (y = max.y + 1));
    if (lowest === Infinity) return;
    const lakeY = lowest + 1;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++)
        for (let y = min.y; y <= max.y; y++) {
          if (inCave(x, y, z)) {
            es.set(x, y, z, y <= lakeY ? ICE : A);
            continue;
          }
          // Hülle: fester Block direkt an der Höhle wird zu Eis
          const touch = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([ox, oy, oz]) => inCave(x + ox, y + oy, z + oz));
          if (touch) es.set(x, y, z, hashCell(x, y, z) < 0.35 ? BLUE : PACKED);
        }
      yield;
    }
    // Eiszapfen von der Decke, Schnee am Boden
    const dens = Math.max(0, o.icicles) / 100;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++)
        for (let y = min.y; y <= max.y; y++) {
          if (!inCave(x, y, z) || y <= lakeY) continue;
          if (!inCave(x, y + 1, z) && rand() < dens * 0.3) {
            let len = 1 + Math.floor(rand() * 3);
            for (let i = 0; i < len; i++) {
              if (!inCave(x, y - i - 1, z) || y - i - 1 <= lakeY) break;
              es.set(x, y - i, z, hashCell(x, i, z) < 0.5 ? BLUE : ICE);
            }
          } else if (!inCave(x, y - 1, z) && rand() < 0.4 && es.id(x, y, z) === "minecraft:air") es.set(x, y, z, SNOW);
        }
      yield;
    }
  });
}

/**
 * Blumenfelder in der Auswahl: ein flaches Feld mit langen, bunten Blumenreihen (Tulpen und mehr) in Blickrichtung,
 * jede Reihe eine Farbe, auf Wunsch mit schmalen Graswegen dazwischen. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{width:number, paths:boolean}} o width = Breite einer Reihe, paths = Graswege dazwischen
 * @param {{x:number, z:number}} dir Blickrichtung (Richtung der Reihen)
 */
export function opFlowerFields(ses, o, dir) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 3) return err(ses.player, "Die Auswahl ist zu flach – mindestens 3 Blöcke hoch.");
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const base = min.y + Math.max(1, Math.round((sy - 2) * 0.5));
  const wdt = Math.max(1, o.width);
  const period = wdt + (o.paths ? 1 : 0);
  const FLOWERS = ["minecraft:red_tulip", "minecraft:orange_tulip", "minecraft:pink_tulip", "minecraft:white_tulip", "minecraft:cornflower", "minecraft:allium", "minecraft:dandelion"];
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const grass = P("minecraft:grass_block");
  const path = P("minecraft:grass_path");
  runEdit(ses.player, { label: "Blumenfelder", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const w = (alongX ? z - min.z : x - min.x);
        const row = Math.floor(w / period);
        const isPath = o.paths && w % period === wdt;
        const flower = P(FLOWERS[row % FLOWERS.length]);
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < base) b = P(base - y <= 2 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === base) b = isPath ? path : grass;
          else if (y === base + 1 && !isPath) b = flower;
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Vulkan mit Kratersee in der Auswahl: ein erloschener, kegelförmiger Vulkan mit bewaldeten Hängen und einem
 * kreisrunden, tiefen See im Krater, rundherum grünes Tiefland. Der Kraterrand ist aus Fels. Die Auswahl wird neu
 * gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{trees:number, crater:number}} o trees = Wald in %, crater = Kratergröße in %
 * @param {() => number} [rand]
 */
export function opCraterLake(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 14 || Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20×14×20 Blöcke.");
  const seed = rand() * 1000;
  const low = min.y + 2;
  const rimH = max.y - 6;
  const qc = Math.max(0.15, Math.min(0.5, (o.crater / 100) * 0.5));
  const lakeY = rimH - 2;
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  /** @type {Map<string, {h:number, q:number}>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const q = Math.hypot((x - cx) / (sx / 2), (z - cz) / (sz / 2));
      let h;
      if (q < qc) h = Math.round(rimH - (rimH - lakeY + 4) * (1 - (q / qc) ** 2)); // Kraterschüssel
      else if (q < 1) h = Math.round(low + (rimH - low) * Math.pow((1 - q) / (1 - qc), 1.3) + fbm(x / 6 + seed, 0.3, z / 6, 2) * 0.9);
      else h = low;
      H.set(x + "," + z, { h: Math.max(min.y + 1, Math.min(max.y - 1, h)), q });
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Kratersee", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { h, q } = /** @type {{h:number, q:number}} */ (H.get(x + "," + z));
        const rim = q >= qc * 0.85 && q < qc + 0.08;
        const r = rand();
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < h) b = P(h - y <= 2 && !rim && q >= qc ? "minecraft:dirt" : y > low ? (r < 0.3 ? "minecraft:tuff" : "minecraft:stone") : "minecraft:stone");
          else if (y === h) b = P(q < qc * 0.85 ? "minecraft:gravel" : rim ? (r < 0.5 ? "minecraft:andesite" : "minecraft:stone") : "minecraft:grass_block");
          else if (y <= lakeY && q < qc) b = P("minecraft:water");
          else if (y === h + 1 && !rim && q >= qc && r > 0.85) b = P("minecraft:short_grass");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
    // Wald an den Hängen
    /** @type {{x:number, z:number}[]} */
    const trees = [];
    const tries = Math.round((sx * sz * o.trees) / 1500);
    for (let i = 0; i < tries; i++) {
      const x = Math.round(min.x + 2 + rand() * (sx - 5));
      const z = Math.round(min.z + 2 + rand() * (sz - 5));
      const c = H.get(x + "," + z);
      if (!c || c.q < qc + 0.12 || c.q > 1.05 || c.h + 7 > max.y) continue;
      if (!trees.every((t) => Math.abs(t.x - x) + Math.abs(t.z - z) >= 4)) continue;
      trees.push({ x, z });
      smallTree(es, sel, x, c.h, z, c.q < 0.6 ? "spruce" : "oak", 3 + Math.floor(rand() * 2));
    }
    yield;
  });
}

/**
 * Karstlandschaft (Kegelkarst) in der Auswahl: aus einer flachen, grünen Ebene ragen viele steile, oben bewaldete
 * Kalkhügel auf, dazwischen Wiesen und kleine Teiche. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{hills:number}} o hills = Anzahl Hügel
 * @param {() => number} [rand]
 */
export function opKarst(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 14) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 14 Blöcke hoch.");
  const seed = rand() * 1000;
  const base = min.y + 3;
  const peakMax = max.y - 6;
  /** @type {{x:number, z:number, r:number, h:number}[]} */
  const hills = [];
  for (let i = 0; i < Math.max(1, Math.min(40, o.hills)); i++) {
    const r = 2.5 + rand() * 3.5;
    hills.push({ x: min.x + r + rand() * (sx - 2 * r), z: min.z + r + rand() * (sz - 2 * r), r, h: (peakMax - base) * (0.55 + rand() * 0.45) });
  }
  /** @type {Map<string, {h:number, hill:boolean}>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      let h = base;
      for (const K of hills) {
        const d = Math.hypot(x - K.x, z - K.z) / K.r;
        if (d < 1) h = Math.max(h, base + K.h * Math.sqrt(1 - d * d));
      }
      H.set(x + "," + z, { h: Math.round(h), hill: h > base + 1 });
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Karstlandschaft", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { h, hill } = /** @type {{h:number, hill:boolean}} */ (H.get(x + "," + z));
        let steep = false;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ((H.get(x + dx + "," + (z + dz))?.h ?? h) < h - 1) steep = true;
        const inner = x > min.x && x < max.x && z > min.z && z < max.z;
        const pond = inner && !hill && fbm(x / 7 + seed, 1.5, z / 7, 2) < -0.45;
        const r = rand();
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < h) b = P(hill ? (hashCell(x, y, z) < 0.3 ? "minecraft:calcite" : "minecraft:stone") : h - y <= 2 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === h) b = P(pond ? "minecraft:water" : steep ? (r < 0.4 ? "minecraft:calcite" : "minecraft:moss_block") : "minecraft:grass_block");
          else if (y === h + 1 && !pond && !steep && r < 0.15) b = P(r < 0.04 ? "minecraft:poppy" : "minecraft:short_grass");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
    // Bäume auf den Hügelkuppen
    for (const K of hills) {
      const x = Math.round(K.x);
      const z = Math.round(K.z);
      const c = H.get(x + "," + z);
      if (!c || c.h + 6 > max.y) continue;
      smallTree(es, sel, x, c.h, z, "jungle", 2 + Math.floor(rand() * 2));
    }
    yield;
  });
}

/** Feste Zufallszahl 0..1 für eine Stelle. @param {number} a @param {number} b @param {number} c */
function hashCell(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Mäander-Fluss in der Auswahl: ein breiter Fluss schlängelt sich in Schleifen in Blickrichtung durch eine flache
 * Wiesenaue. Neben einigen Schleifen liegen abgeschnittene Altarme (sichelförmige Seen), die Ufer sind aus Sand,
 * auf der Wiese wachsen Gras und Blumen. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{width:number, bends:number}} o width = halbe Flussbreite, bends = Stärke der Schleifen in %
 * @param {{x:number, z:number}} dir Blickrichtung (Fließrichtung)
 * @param {() => number} [rand]
 */
export function opMeander(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 5) return err(ses.player, "Die Auswahl ist zu flach – mindestens 5 Blöcke hoch.");
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const [u0, u1] = alongX ? [min.x, max.x] : [min.z, max.z];
  const [w0, w1] = alongX ? [min.z, max.z] : [min.x, max.x];
  const wMid = (w0 + w1) / 2;
  const half = (w1 - w0) / 2;
  const W = Math.max(1, o.width);
  const amp = Math.max(0, half - W - 3) * (Math.min(100, o.bends) / 100);
  const lam = Math.max(16, (u1 - u0) / 2);
  const base = min.y + Math.max(3, Math.round((sy - 1) * 0.5));
  const seed = rand() * 1000;
  const center = (/** @type {number} */ u) => wMid + amp * Math.sin(((u - u0) / lam) * Math.PI * 2 + seed);
  // Altarme: sichelförmige Seen außen an jeder zweiten Schleife
  /** @type {{u:number, w:number, r:number}[]} */
  const oxbows = [];
  for (let k = 0; ; k++) {
    // Scheitel der Schleifen: sin = ±1
    const ph = (Math.PI / 2 + k * Math.PI - seed) / (Math.PI * 2);
    const u = u0 + (ph - Math.floor(ph)) * lam + Math.floor(k / 2) * lam;
    if (u > u1) break;
    if (k % 2 === 1 || amp < 3) continue;
    const side = Math.sign(Math.sin(((u - u0) / lam) * Math.PI * 2 + seed)) || 1;
    const r = Math.max(3, lam / 6);
    oxbows.push({ u, w: center(u) + side * (W + r + 2), r });
  }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const FLOWERS = ["minecraft:poppy", "minecraft:dandelion", "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:azure_bluet"];
  runEdit(ses.player, { label: "Mäander", region: { min, max } }, function* (es) {
    for (let a = u0; a <= u1; a++) {
      for (let b = w0; b <= w1; b++) {
        const x = alongX ? a : b;
        const z = alongX ? b : a;
        const d = Math.abs(b - center(a));
        let ox = Infinity;
        for (const O of oxbows) ox = Math.min(ox, Math.abs(Math.hypot(a - O.u, b - O.w) - O.r));
        const river = d <= W;
        const lake = !river && ox <= 0.9 && b > w0 && b < w1;
        const bank = !river && !lake && (d <= W + 1.5 || ox <= 1.9);
        const r = rand();
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let blk = A;
          if (river || lake) {
            const deep = river && d <= W * 0.5 ? 2 : 1;
            if (y < base - deep) blk = P(y < base - deep - 2 ? "minecraft:stone" : "minecraft:dirt");
            else if (y === base - deep) blk = P(deep === 2 ? "minecraft:gravel" : "minecraft:sand");
            else if (y <= base) blk = P("minecraft:water");
            else if (y === base + 1 && lake && r < 0.15) blk = P("minecraft:waterlily");
          } else if (y < base) blk = P(base - y <= 3 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === base) blk = P(bank ? "minecraft:sand" : "minecraft:grass_block");
          else if (y === base + 1 && !bank) {
            if (r < 0.05) blk = P(FLOWERS[Math.floor(rand() * FLOWERS.length)]);
            else if (r < 0.3) blk = P("minecraft:short_grass");
          }
          es.set(x, y, z, blk);
        }
      }
      yield;
    }
  });
}

/**
 * Basaltsäulen in der Auswahl (wie am Giant’s Causeway): dicht an dicht stehende, sechseckige Säulen aus Basalt in
 * verschiedenen Höhen, die zur Meerseite (in Blickrichtung) hin wie eine Treppe ins Wasser abfallen. Die Auswahl wird
 * neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{size:number}} o size = Durchmesser der Säulen
 * @param {{x:number, z:number}} dir Blickrichtung (zum Meer hin)
 * @param {() => number} [rand]
 */
export function opBasaltColumns(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 8) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 8 Blöcke hoch.");
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const sgn = (alongX ? dir.x : dir.z) >= 0 ? 1 : -1;
  const [u0, u1] = alongX ? [min.x, max.x] : [min.z, max.z];
  const seaY = min.y + 2;
  const size = Math.max(1, o.size) * 0.6;
  const salt = Math.floor(rand() * 100000);
  /** Sechseck-Zelle (axiale Koordinaten) einer Stelle. @param {number} x @param {number} z */
  const hex = (x, z) => {
    const q = ((2 / 3) * x) / size;
    const r = ((-1 / 3) * x + (Math.sqrt(3) / 3) * z) / size;
    // Würfelkoordinaten runden
    let rx = Math.round(q);
    let rz = Math.round(r);
    const ry = Math.round(-q - r);
    const dx = Math.abs(rx - q);
    const dz = Math.abs(rz - r);
    const dy = Math.abs(ry + q + r);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dz > dy) rz = -rx - ry;
    return [rx, rz];
  };
  const cellRand = (/** @type {number} */ i, /** @type {number} */ j) => {
    let h = (i * 374761393 + j * 668265263 + salt * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const basalt = BlockPermutation.resolve("minecraft:basalt");
  let topB;
  try {
    topB = BlockPermutation.resolve("minecraft:polished_basalt");
  } catch {
    topB = basalt;
  }
  const W = BlockPermutation.resolve("minecraft:water");
  const A = air();
  runEdit(ses.player, { label: "Basaltsäulen", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const a = alongX ? x : z;
        const u = (sgn > 0 ? a - u0 : u1 - a) / Math.max(1, u1 - u0); // 0 = Land, 1 = Meer
        const [i, j] = hex(x, z);
        const jitter = Math.floor(cellRand(i, j) * 3);
        const h = Math.min(max.y - 1, seaY - 2 + Math.round((1 - u) * (sy - 6)) + jitter);
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          es.set(x, y, z, y < h ? basalt : y === h ? topB : y <= seaY ? W : A);
        }
      }
      yield;
    }
  });
}

/**
 * Salzsee in der Auswahl: weite, flache, weiße Salzebene aus Calcit mit einem Wabenmuster aus Diorit-Rippen, am Rand
 * ein Ring aus flachem Wasser über Sand und ganz außen ein schmaler Uferstreifen. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{cells:number, water:boolean}} o cells = Größe der Waben, water = Wasserrand
 * @param {() => number} [rand]
 */
export function opSaltFlat(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 3) return err(ses.player, "Die Auswahl ist zu flach – mindestens 3 Blöcke hoch.");
  const seed = rand() * 1000;
  const base = min.y + Math.max(1, Math.round((sy - 1) * 0.5));
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const cell = Math.max(3, o.cells);
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Salzsee", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const q = Math.hypot((x - cx) / (sx / 2), (z - cz) / (sz / 2)) + fbm(x / 8 + seed, 0.5, z / 8, 2) * 0.06;
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        const water = o.water && !edge && q > 0.82 && q < 0.95;
        const shore = edge || q >= 0.95;
        const ridge = voronoiBorder(x, z, cell, seed) < 0.8;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < base - 1) b = P("minecraft:stone");
          else if (y === base - 1) b = P(water ? "minecraft:sand" : shore ? "minecraft:dirt" : "minecraft:calcite");
          else if (y === base) b = water ? P("minecraft:water") : shore ? P("minecraft:coarse_dirt") : P(ridge ? "minecraft:diorite" : "minecraft:calcite");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Tafelberg (Tepui) in der Auswahl: ringsum grünes Tiefland, in der Mitte ein riesiger Tafelberg mit senkrechten,
 * geschichteten Felswänden. Oben wächst Wald auf Gras und Podsol, und mehrere Bäche fließen in Rinnen zur Kante und
 * stürzen als Wasserfälle die Wand hinab. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{falls:number, trees:number}} o falls = Anzahl Wasserfälle, trees = Wald oben in %
 * @param {() => number} [rand]
 */
export function opTepui(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 16 || Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20×16×20 Blöcke.");
  const seed = rand() * 1000;
  const low = min.y + 2;
  const top = max.y - 8; // Platz für Bäume
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const hx = sx / 2;
  const hz = sz / 2;
  /** @type {Map<string, {h:number, plateau:boolean, q:number}>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const q = Math.hypot((x - cx) / hx, (z - cz) / hz) * (1 + fbm(x / 9 + seed, 0.4, z / 9, 2) * 0.18);
      const plateau = q < 0.62;
      const h = plateau ? top + (fbm(x / 6 + seed, 1.2, z / 6, 1) > 0.4 ? 1 : 0) : Math.round(low + (q < 0.75 ? 2 * (0.75 - q) * 8 : 0) + fbm(x / 10 + seed, 2.2, z / 10, 2) * 1.5);
      H.set(x + "," + z, { h: Math.max(min.y + 1, Math.min(max.y - 1, h)), plateau, q });
    }
  // Bäche: von der Mitte des Plateaus strahlenförmig zur Kante
  /** @type {Set<string>} */
  const stream = new Set();
  /** @type {Set<string>} */
  const lip = new Set();
  const N = Math.max(0, Math.min(6, o.falls));
  for (let i = 0; i < N; i++) {
    const a = ((i + rand() * 0.6) / Math.max(1, N)) * Math.PI * 2;
    for (let r = 0.2; ; r += 0.02) {
      const x = Math.round(cx + Math.cos(a) * hx * r);
      const z = Math.round(cz + Math.sin(a) * hz * r);
      const c = H.get(x + "," + z);
      if (!c) break;
      if (!c.plateau) break;
      stream.add(x + "," + z);
      const nx = Math.round(cx + Math.cos(a) * hx * (r + 0.02));
      const nz = Math.round(cz + Math.sin(a) * hz * (r + 0.02));
      if (!H.get(nx + "," + nz)?.plateau) {
        lip.add(x + "," + z);
        break;
      }
    }
  }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) cache.set(k, (p = BlockPermutation.resolve(id, st)));
    return p;
  };
  const A = air();
  const W = P("minecraft:water");
  const LAYERS = ["minecraft:stone", "minecraft:andesite", "minecraft:stone", "minecraft:tuff", "minecraft:granite"];
  runEdit(ses.player, { label: "Tafelberg", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { h, plateau } = /** @type {{h:number, plateau:boolean}} */ (H.get(x + "," + z));
        const k = x + "," + z;
        const isStream = stream.has(k);
        const r = rand();
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < h) b = plateau && y > low ? P(LAYERS[(y - low) % LAYERS.length]) : P(h - y <= 3 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === h) b = isStream ? W : P(plateau && r < 0.3 ? "minecraft:podzol" : "minecraft:grass_block");
          else if (y === h + 1 && !isStream && r > 0.9) b = P(r > 0.96 ? "minecraft:fern" : "minecraft:short_grass");
          es.set(x, y, z, b);
        }
        // Bachbett unter dem Wasser
        if (isStream) es.set(x, h - 1, z, P("minecraft:gravel"));
      }
      yield;
    }
    // Wald auf dem Plateau
    const leaves = P("minecraft:jungle_leaves", { persistent_bit: true });
    const log = P("minecraft:jungle_log");
    /** @type {{x:number, z:number}[]} */
    const trees = [];
    const tries = Math.round((sx * sz * o.trees) / 2000);
    for (let i = 0; i < tries; i++) {
      const x = Math.round(min.x + rand() * (sx - 1));
      const z = Math.round(min.z + rand() * (sz - 1));
      const c = H.get(x + "," + z);
      if (!c || !c.plateau || c.q > 0.55 || stream.has(x + "," + z)) continue;
      if (!trees.every((p) => Math.abs(p.x - x) + Math.abs(p.z - z) >= 4)) continue;
      trees.push({ x, z });
      const th = 3 + Math.floor(rand() * 3);
      for (let y = 1; y <= th; y++) es.set(x, c.h + y, z, log);
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++)
          for (let dy = 0; dy <= 1; dy++) {
            if (Math.abs(dx) + Math.abs(dz) > 3 - dy) continue;
            if (!dx && !dz && dy === 0) continue;
            const px = x + dx;
            const pz = z + dz;
            const py = c.h + th + dy;
            if (selContains(sel, px, py, pz) && es.id(px, py, pz) === "minecraft:air") es.set(px, py, pz, leaves);
          }
    }
    yield;
  });
}

/**
 * Tundra in der Auswahl: flache, karge Ebene mit Frostmustern – Steinkreise aus Kies und Bruchstein, die den Boden
 * in Vielecke teilen –, dazwischen Gras, grobe Erde, Schneeflecken, Schneedecken und kleine zugefrorene Tümpel.
 * Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{snow:number, pools:number}} o snow = Schnee in %, pools = Eistümpel in %
 * @param {() => number} [rand]
 */
export function opTundra(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 4) return err(ses.player, "Die Auswahl ist zu flach – mindestens 4 Blöcke hoch.");
  const seed = rand() * 1000;
  const base = min.y + Math.max(1, Math.round((sy - 1) * 0.5));
  const border = (/** @type {number} */ x, /** @type {number} */ z) => voronoiBorder(x, z, 5, seed);
  const poolThr = o.pools <= 0 ? -Infinity : -0.6 + (Math.min(100, o.pools) / 100) * 0.5;
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Tundra", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = base + (fbm(x / 18 + seed, 0.4, z / 18, 2) > 0.3 ? 1 : 0);
        const pool = fbm(x / 6 + seed, 3.3, z / 6, 2) < poolThr;
        const ring = !pool && border(x, z) < 0.9;
        const r = rand();
        const snowy = r * 100 < o.snow;
        let top;
        if (pool) top = "minecraft:ice";
        else if (ring) top = r < 0.6 ? "minecraft:gravel" : "minecraft:cobblestone";
        else if (snowy && r < o.snow / 300) top = "minecraft:snow";
        else top = fbm(x / 4 + seed, 5.5, z / 4, 1) > 0.3 ? "minecraft:coarse_dirt" : "minecraft:grass_block";
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < h) b = P(h - y <= 2 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === h) b = P(top);
          else if (y === h + 1 && !pool && !ring && top !== "minecraft:snow") {
            if (snowy) b = P("minecraft:snow_layer");
            else if (r > 0.92) b = P("minecraft:short_grass");
          }
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Korallenriff in der Auswahl: die Auswahl wird zu Meer (Wasser bis eine Lage unter die Oberkante). Auf dem
 * Sandgrund wachsen bunte Korallenhügel aus Korallenblöcken, darauf Korallen und Korallenfächer, dazwischen
 * Seegras, Seegurken und in den tieferen Sandflächen Seetang. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{density:number}} o density = Korallen in %
 * @param {() => number} [rand]
 */
export function opReef(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 6) return err(ses.player, "Die Auswahl ist zu flach – mindestens 6 Blöcke hoch.");
  const seaY = max.y - 1;
  const seed = rand() * 1000;
  const floor0 = min.y + 1;
  const thr = o.density <= 0 ? Infinity : 0.5 - (Math.min(100, o.density) / 100) * 0.9;
  const KINDS = ["tube", "brain", "bubble", "fire", "horn"];
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const W = P("minecraft:water");
  runEdit(ses.player, { label: "Korallenriff", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const ground = floor0 + Math.round((fbm(x / 10 + seed, 0.2, z / 10, 2) + 0.5) * 2);
        const n = fbm(x / 5 + seed, 1.7, z / 5, 2);
        const reef = n > thr;
        const mound = reef ? Math.max(0, Math.min(seaY - ground - 2, Math.round((n - thr) * 6))) : 0;
        const kind = KINDS[Math.floor(((fbm(x / 3 + seed, 3.3, z / 3, 1) + 1) / 2) * KINDS.length) % KINDS.length];
        const top = ground + mound;
        const r = rand();
        let deco = null;
        if (reef) deco = r < 0.35 ? `minecraft:${kind}_coral` : r < 0.55 ? `minecraft:${kind}_coral_fan` : r < 0.62 ? "minecraft:sea_pickle" : null;
        else deco = r < 0.25 ? "minecraft:seagrass" : null;
        const kelp = !reef && r > 0.93 ? 2 + Math.floor(rand() * Math.max(1, seaY - top - 3)) : 0;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b;
          if (y > seaY) b = A;
          else if (y <= ground) b = P(y < ground - 1 ? "minecraft:stone" : ground - floor0 > 2 ? "minecraft:gravel" : "minecraft:sand");
          else if (y <= top) b = P(`minecraft:${kind}_coral_block`);
          else if (y === top + 1 && deco) b = P(deco);
          else if (y > top && y <= top + kelp && y < seaY) b = P("minecraft:kelp");
          else b = W;
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Bambuswald in der Auswahl: sanfte Hügel, dichte Bambushaine auf Podsol (verschieden hohe Halme mit großen Blättern
 * oben) und dazwischen kleine Lichtungen mit Gras, Farn und Blumen. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{density:number, height:number}} o density = Anteil Bambus in %, height = höchste Halme
 * @param {() => number} [rand]
 */
export function opBambooForest(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  const hMax = Math.max(4, o.height);
  if (sy < hMax + 6) return err(ses.player, `Die Auswahl ist zu niedrig – mindestens ${hMax + 6} Blöcke hoch für so hohen Bambus.`);
  const seed = rand() * 1000;
  const base = min.y + Math.max(2, Math.round((sy - hMax - 2) * 0.5));
  // Rauschschwelle aus der Dichte: 0 % = kein Bambus, 100 % = fast alles
  const thr = o.density <= 0 ? Infinity : 0.6 - (Math.min(100, o.density) / 100) * 1.2;
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  const FLOWERS = ["minecraft:poppy", "minecraft:dandelion", "minecraft:azure_bluet", "minecraft:oxeye_daisy"];
  runEdit(ses.player, { label: "Bambuswald", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = Math.round(base + fbm(x / 15 + seed, 0.9, z / 15, 2) * 2);
        const n = fbm(x / 7 + seed, 2.1, z / 7, 2);
        const grove = n > thr;
        const r = rand();
        const stalk = grove && r < 0.55;
        const sh = stalk ? Math.max(3, Math.round(hMax * (0.5 + 0.5 * rand()))) : 0;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y < h) b = P(h - y <= 3 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === h) b = P(grove ? (r < 0.8 ? "minecraft:podzol" : "minecraft:coarse_dirt") : "minecraft:grass_block");
          else if (stalk && y <= h + sh) {
            const fromTop = h + sh - y;
            b = P("minecraft:bamboo", { bamboo_leaf_size: fromTop === 0 || fromTop === 1 ? "large_leaves" : fromTop === 2 ? "small_leaves" : "no_leaves", bamboo_stalk_thickness: "thick" });
          } else if (y === h + 1 && !grove) {
            if (r < 0.06) b = P(FLOWERS[Math.floor(rand() * FLOWERS.length)]);
            else if (r < 0.2) b = P("minecraft:fern");
            else if (r < 0.45) b = P("minecraft:short_grass");
          }
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Pilzwald in der Auswahl: sanfte Hügel mit Myzel, darauf Riesenpilze – rote mit gewölbtem, herabhängendem Hut und
 * braune mit breitem, flachem Hut – und kleine Pilze am Boden. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{density:number, red:number}} o density = Riesenpilze (Dichte in %), red = Anteil roter Pilze in %
 * @param {() => number} [rand]
 */
export function opMushroomForest(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 14) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 14 Blöcke hoch (für die Riesenpilze).");
  const seed = rand() * 1000;
  const base = min.y + Math.max(2, Math.round((sy - 1) * 0.25));
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++) for (let z = min.z; z <= max.z; z++) H.set(x + "," + z, Math.round(base + fbm(x / 14 + seed, 0.7, z / 14, 2) * 2));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) {
      try {
        p = BlockPermutation.resolve(id, st);
      } catch {
        p = BlockPermutation.resolve(id);
      }
      cache.set(k, p);
    }
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Pilzwald", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = /** @type {number} */ (H.get(x + "," + z));
        const r = rand();
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y === h + 1 && r < 0.03) b = P(r < 0.015 ? "minecraft:red_mushroom" : "minecraft:brown_mushroom");
          else if (y > h) b = A;
          else if (y === h) b = P("minecraft:mycelium");
          else b = P(h - y <= 3 ? "minecraft:dirt" : "minecraft:stone");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
    const stem = P("minecraft:mushroom_stem", { huge_mushroom_bits: 15 });
    const red = P("minecraft:red_mushroom_block", { huge_mushroom_bits: 14 });
    const brown = P("minecraft:brown_mushroom_block", { huge_mushroom_bits: 14 });
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
      if (selContains(sel, x, y, z)) es.set(x, y, z, b);
    };
    /** @type {{x:number, z:number}[]} */
    const placed = [];
    const tries = Math.round((sx * sz * o.density) / 2500);
    for (let i = 0; i < tries; i++) {
      const x = Math.round(min.x + 3 + rand() * (sx - 7));
      const z = Math.round(min.z + 3 + rand() * (sz - 7));
      if (!placed.every((p) => Math.hypot(p.x - x, p.z - z) >= 7)) continue;
      const g = /** @type {number} */ (H.get(x + "," + z));
      const isRed = rand() * 100 < o.red;
      const sh = (isRed ? 5 : 4) + Math.floor(rand() * 3);
      if (g + sh + 2 > max.y) continue;
      placed.push({ x, z });
      for (let k = 1; k <= sh; k++) put(x, g + k, z, stem);
      const top = g + sh + 1;
      if (isRed) {
        // gewölbter Hut: oben 3×3, darunter ein Ring mit Radius 2, der drei Lagen herabhängt
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) put(x + dx, top, z + dz, red);
        for (let dy = 1; dy <= 3; dy++)
          for (let dx = -2; dx <= 2; dx++)
            for (let dz = -2; dz <= 2; dz++) {
              if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2 || (Math.abs(dx) === 2 && Math.abs(dz) === 2)) continue;
              put(x + dx, top - dy, z + dz, red);
            }
      } else {
        // breiter, flacher Hut
        for (let dx = -3; dx <= 3; dx++)
          for (let dz = -3; dz <= 3; dz++) if (!(Math.abs(dx) === 3 && Math.abs(dz) === 3)) put(x + dx, top, z + dz, brown);
      }
      yield;
    }
  });
}

/**
 * Bergsee in der Auswahl: ringsum Berge (oben Fels und Schnee), in der Mitte eine Mulde mit See. Von der Seite in
 * Blickrichtung stürzt ein Bach in einer Rinne die Bergflanke hinab in den See (Wasserfall).
 * @param {import("./state.js").Session} ses
 * Auf Wunsch steht am Ufer auf deiner Seite ein Bootshaus mit Steg in den See, und Fichten säumen das Ufer.
 * @param {{lake:number, peaks:number, boathouse?:boolean}} o lake = Seegröße in %, peaks = Berghöhe in %, boathouse = Bootshaus, Steg und Fichten
 * @param {{x:number, z:number}} dir Blickrichtung (der Bach kommt von der gegenüberliegenden Seite)
 * @param {() => number} [rand]
 */
export function opMountainLake(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 16 || Math.min(sx, sz) < 20) return err(ses.player, "Die Auswahl ist zu klein – mindestens 20×16×20 Blöcke.");
  const lakeY = min.y + Math.max(4, Math.round((sy - 1) * 0.35));
  const peak = lakeY + 2 + Math.round((max.y - 2 - lakeY - 2) * (o.peaks / 100));
  const snowY = lakeY + Math.round((peak - lakeY) * 0.75);
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const hx = sx / 2;
  const hz = sz / 2;
  const lakeR = Math.max(0.15, Math.min(0.75, (o.lake / 100) * 0.7));
  const seed = rand() * 1000;
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const wob = 1 + fbm(x / 9 + seed, 0.5, z / 9, 2) * 0.12;
      const q = Math.hypot((x - cx) / hx, (z - cz) / hz) * wob;
      let h;
      if (q < lakeR) h = lakeY - 1 - Math.round(4 * (1 - q / lakeR));
      else {
        const t = Math.min(1, (q - lakeR) / (1 - lakeR));
        const ridge = 0.7 + 0.3 * Math.abs(fbm(x / 11 + seed, 2.4, z / 11, 3)) * 2;
        h = Math.round(lakeY + 1 + (peak - lakeY - 1) * Math.pow(t, 1.3) * Math.min(1, ridge));
      }
      H.set(x + "," + z, Math.max(min.y + 1, Math.min(max.y - 1, h)));
    }
  // Bach: von der Seite gegenüber dem Spieler (in Blickrichtung) zur Seemitte
  const L = Math.hypot(dir.x, dir.z) || 1;
  const ux = dir.x / L;
  const uz = dir.z / L;
  const reach = Math.min(Math.abs(ux) > 1e-6 ? hx / Math.abs(ux) : Infinity, Math.abs(uz) > 1e-6 ? hz / Math.abs(uz) : Infinity) - 2;
  function* after(/** @type {import("./edit.js").EditSession} */ es) {
    const W = BlockPermutation.resolve("minecraft:water");
    /** @type {Set<string>} */
    const done = new Set();
    for (let s = reach; s >= 0; s -= 0.5) {
      const bx = cx + ux * s;
      const bz = cz + uz * s;
      for (const off of [0, 1]) {
        const x = Math.round(bx - uz * off);
        const z = Math.round(bz + ux * off);
        const k = x + "," + z;
        const h = H.get(k);
        if (h === undefined || done.has(k)) continue;
        done.add(k);
        if (h <= lakeY) continue; // im See angekommen
        es.set(x, h, z, W); // Rinne mit Wasser, rinnt hangabwärts
      }
    }
    yield;
    if (!o.boathouse) return;
    // Bootshaus mit Steg am Ufer auf der Seite des Spielers (gegenüber dem Bach)
    const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
    const A = air();
    const cd = Math.abs(ux) >= Math.abs(uz) ? { x: -Math.sign(ux), z: 0 } : { x: 0, z: -Math.sign(uz) }; // vom See zu dir
    const c0x = Math.round(cx);
    const c0z = Math.round(cz);
    const cell = (/** @type {number} */ s, /** @type {number} */ off) => [c0x + cd.x * s - cd.z * off, c0z + cd.z * s + cd.x * off];
    const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {BlockPermutation} */ b) => {
      if (selContains(/** @type {import("./selection.js").Selection} */ (sel), x, y, z)) es.set(x, y, z, b);
    };
    let s0 = 0;
    const lim = (cd.x ? hx : hz) - 7;
    while (s0 < lim) {
      const [x, z] = cell(s0, 0);
      if ((H.get(x + "," + z) ?? lakeY) > lakeY) break;
      s0++;
    }
    const F = lakeY + 1;
    /** @type {[number, number][]} */
    const hut = [];
    if (s0 < lim && F + 6 <= max.y) {
      for (let s = s0; s <= s0 + 4; s++)
        for (let off = -2; off <= 3; off++) {
          const [x, z] = cell(s, off);
          hut.push([x, z]);
          const g = H.get(x + "," + z) ?? F;
          for (let y = Math.min(g, F) + 1; y < F; y++) set(x, y, z, P("minecraft:cobblestone"));
          set(x, F, z, P("minecraft:spruce_planks"));
          const edge = s === s0 || s === s0 + 4 || off === -2 || off === 3;
          const corner = (s === s0 || s === s0 + 4) && (off === -2 || off === 3);
          for (let y = 1; y <= 4; y++) {
            let b = edge && y <= 3 ? P(corner ? "minecraft:spruce_log" : "minecraft:spruce_planks") : A;
            if (s === s0 && (off === 0 || off === 1) && y <= 2) b = A; // Tor zum Steg
            if ((off === -2 || off === 3) && s === s0 + 2 && y === 2) b = P("minecraft:glass_pane");
            set(x, F + y, z, b);
          }
          set(x, F + 4, z, P("minecraft:dark_oak_planks"));
          if (off >= -1 && off <= 2) set(x, F + 5, z, P("minecraft:dark_oak_planks"));
          set(x, F + 6, z, A);
        }
      const [lx, lz] = cell(s0 + 2, 0);
      set(lx, F + 3, lz, P("minecraft:lantern"));
      // Steg in den See mit Pfählen
      for (let s = s0 - 1; s >= Math.max(1, s0 - 8); s--)
        for (const off of [0, 1]) {
          const [x, z] = cell(s, off);
          set(x, F, z, P("minecraft:spruce_planks"));
          if ((s0 - s) % 3 === 0) {
            const g = H.get(x + "," + z) ?? lakeY - 3;
            for (let y = g + 1; y < F; y++) set(x, y, z, P("minecraft:spruce_log"));
          }
        }
      yield;
    }
    // Fichten am Ufer
    let n = 0;
    for (const [k, h] of H) {
      if (h <= lakeY || h > lakeY + 5 || h + 9 > max.y) continue;
      const [x, z] = k.split(",").map(Number);
      if (hashCell(x, z, 31) > 0.08 || hut.some(([hx2, hz2]) => Math.abs(hx2 - x) + Math.abs(hz2 - z) < 4)) continue;
      if (es.id(x, h, z) !== "minecraft:grass_block") continue;
      spruceCone(es, /** @type {import("./selection.js").Selection} */ (sel), x, h, z, 5 + Math.floor(hashCell(z, x, 5) * 3));
      if (++n % 8 === 0) yield;
    }
  }
  writeTerrain(ses, sel, H, lakeY, snowY, "Bergsee", after);
}

/**
 * Inselgruppe in der Auswahl: Meer mit mehreren Inseln (Strand, Wiese, Fels, bei großen Inseln ein Gipfel).
 * @param {import("./state.js").Session} ses
 * @param {{count:number, size:number, sea:number}} o
 * @param {() => number} [rand]
 */
export function opIslands(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  const seaY = min.y + Math.max(2, Math.round(((sy - 1) * o.sea) / 100));
  const snowY = min.y + Math.round((sy - 1) * 0.9);
  const base = Math.min(sx, sz);
  /** @type {{x:number, z:number, r:number, h:number}[]} */
  const isl = [];
  for (let i = 0; i < o.count; i++) {
    const r = Math.max(3, (base / 2) * (o.size / 100) * (0.5 + rand() * 0.6));
    isl.push({
      x: min.x + r * 0.6 + rand() * Math.max(1, sx - r * 1.2),
      z: min.z + r * 0.6 + rand() * Math.max(1, sz - r * 1.2),
      r,
      h: (max.y - seaY) * (0.35 + rand() * 0.65),
    });
  }
  const seed = rand() * 1000;
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      // Meeresgrund mit leichten Wellen, Inseln als Hügel mit unregelmäßiger Küste
      let h = seaY - 4 + fbm(x / 12 + seed, 0.2, z / 12, 2) * 2;
      for (const I of isl) {
        const wob = 1 + fbm(x / 7 + seed, 0.6, z / 7 + I.x, 2) * 0.45;
        const d = Math.hypot(x - I.x, z - I.z) / (I.r * wob);
        if (d >= 1) continue;
        const q = 1 - d;
        h = Math.max(h, seaY - 2 + (I.h + 2) * Math.pow(q, 1.4) + (q > 0.15 ? 1.5 : 0));
      }
      H.set(x + "," + z, Math.max(min.y, Math.min(max.y, Math.round(h))));
    }
  writeTerrain(ses, sel, H, seaY, snowY, "Inselgruppe");
}

/**
 * Savanne mit Tafelbergen in der Auswahl: flaches, trockenes Grasland mit Flecken aus grober Erde, einzelnen Akazien
 * (schräger Stamm, flache Schirmkrone) und ein paar Tafelbergen – Felsplateaus mit steilen, geschichteten Wänden und
 * Gras obendrauf. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{mesas:number, trees:number}} o mesas = Anzahl Tafelberge, trees = Akazien (Dichte in %)
 * @param {() => number} [rand]
 */
export function opSavanna(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 14) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 14 Blöcke hoch.");
  const seed = rand() * 1000;
  const base = min.y + Math.max(2, Math.round((sy - 1) * 0.3));
  const plateau = Math.min(max.y - 1, base + Math.max(6, Math.round((max.y - base) * 0.6)));
  /** @type {{x:number, z:number, r:number}[]} */
  const mesas = [];
  for (let i = 0; i < Math.max(0, Math.min(8, o.mesas)); i++) {
    const r = Math.max(4, Math.min(sx, sz) * (0.08 + rand() * 0.08));
    mesas.push({ x: min.x + r + rand() * Math.max(1, sx - 2 * r), z: min.z + r + rand() * Math.max(1, sz - 2 * r), r });
  }
  /** @type {Map<string, {h:number, mesa:boolean}>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      let h = base + Math.round(fbm(x / 20 + seed, 0.3, z / 20, 2) * 1.5);
      let mesa = false;
      for (const M of mesas) {
        const wob = 1 + fbm(x / 5 + seed + M.x, 1.4, z / 5, 2) * 0.25;
        const q = Math.hypot(x - M.x, z - M.z) / (M.r * wob);
        if (q < 1) ((h = Math.max(h, plateau)), (mesa = true));
        else if (q < 1.3) h = Math.max(h, Math.round(base + (plateau - base) * 0.35 * (1 - (q - 1) / 0.3))); // Geröllhang
      }
      H.set(x + "," + z, { h: Math.max(min.y + 1, Math.min(max.y - 1, h)), mesa });
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) cache.set(k, (p = BlockPermutation.resolve(id, st)));
    return p;
  };
  const LAYERS = ["minecraft:orange_terracotta", "minecraft:stone", "minecraft:hardened_clay", "minecraft:andesite", "minecraft:red_terracotta", "minecraft:stone"];
  const A = air();
  runEdit(ses.player, { label: "Savanne", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { h, mesa } = /** @type {{h:number, mesa:boolean}} */ (H.get(x + "," + z));
        const n = fbm(x / 5 + seed, 3.1, z / 5, 1);
        const top = n > 0.35 ? "minecraft:coarse_dirt" : "minecraft:grass_block";
        const tuft = !mesa && top === "minecraft:grass_block" && rand() < 0.12;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y === h + 1 && tuft) b = P("minecraft:short_grass");
          else if (y > h) b = A;
          else if (y === h) b = P(top);
          else if (y > base) b = P(LAYERS[((y - base) % LAYERS.length + LAYERS.length) % LAYERS.length]); // Wände der Tafelberge
          else b = P(h - y <= 3 ? "minecraft:dirt" : "minecraft:stone");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
    // Akazien: schräger Stamm, flache Schirmkrone
    const log = P("minecraft:acacia_log");
    const leaves = P("minecraft:acacia_leaves", { persistent_bit: true });
    const tries = Math.round((sx * sz * o.trees) / 3000);
    /** @type {{x:number, z:number}[]} */
    const trees = [];
    for (let i = 0; i < tries; i++) {
      const x = Math.round(min.x + 3 + rand() * (sx - 7));
      const z = Math.round(min.z + 3 + rand() * (sz - 7));
      const col = H.get(x + "," + z);
      if (!col || col.mesa || col.h > base + 1) continue;
      if (!trees.every((t) => Math.hypot(t.x - x, t.z - z) >= 9)) continue;
      if (col.h + 9 > max.y) continue;
      trees.push({ x, z });
      const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rand() * 4)];
      let cx = x;
      let cz = z;
      const tH = 4 + Math.floor(rand() * 2);
      for (let k = 1; k <= tH; k++) {
        if (k >= 3) ((cx += dx), (cz += dz));
        es.set(cx, col.h + k, cz, log);
      }
      const ty = col.h + tH + 1;
      for (let ox = -3; ox <= 3; ox++)
        for (let oz = -3; oz <= 3; oz++) {
          const d = Math.hypot(ox, oz);
          if (d <= 3.2 && selContains(sel, cx + ox, ty, cz + oz)) es.set(cx + ox, ty, cz + oz, leaves);
          if (d <= 1.5 && selContains(sel, cx + ox, ty + 1, cz + oz)) es.set(cx + ox, ty + 1, cz + oz, leaves);
        }
      yield;
    }
  });
}

/**
 * Gletscherspalten in der Auswahl: ein dicker Eispanzer mit Schneedecke, durch den quer zur Blickrichtung (der
 * Fließrichtung des Gletschers) tiefe, schmale, leicht geschwungene Spalten laufen. Die Spaltenwände sind aus Blaueis,
 * oben liegen Schneewehen. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{spacing:number, depth:number}} o spacing = Abstand der Spalten, depth = Tiefe in % der Eisdicke
 * @param {{x:number, z:number}} dir Blickrichtung (Fließrichtung)
 * @param {() => number} [rand]
 */
export function opCrevasses(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 6) return err(ses.player, "Die Auswahl ist zu flach – mindestens 6 Blöcke hoch.");
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const top0 = min.y + Math.max(3, Math.round((sy - 1) * 0.6));
  const lam = Math.max(5, o.spacing);
  const seed = rand() * 1000;
  /** Abstand zur nächsten Spalte (0 = mitten drin) und ob dort eine Spalte ist. @param {number} x @param {number} z */
  const crev = (x, z) => {
    const u = alongX ? x : z;
    const w = alongX ? z : x;
    const ph = u / lam + fbm(w / 12 + seed, 0.4, seed, 2) * 0.5;
    const f = ph - Math.floor(ph);
    const dist = Math.min(f, 1 - f) * lam;
    const width = 0.6 + (fbm(w / 6 + seed, 1.9, Math.floor(ph), 1) > 0.2 ? 0.6 : 0);
    const open = fbm(w / 9 + seed, 3.7, Math.floor(ph) * 2.3, 2) > -0.25;
    return { open: open && dist <= width, near: open && dist <= width + 1.2, deep: Math.floor(ph) };
  };
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Gletscherspalten", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const top = Math.min(max.y - 1, top0 + Math.round(fbm(x / 14 + seed, 2.8, z / 14, 2) * 1.5));
        const c = crev(x, z);
        const D = Math.round((top - min.y) * (o.depth / 100) * (0.75 + 0.25 * Math.abs(Math.sin(c.deep * 1.7 + seed))));
        const bottom = top - Math.max(2, D);
        const drift = !c.near && fbm(x / 4 + seed, 5.2, z / 4, 1) > 0.35;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (y === min.y) b = P("minecraft:stone");
          else if (c.open && y > bottom) b = A;
          else if (c.open && y === bottom) b = P("minecraft:blue_ice");
          else if (y < top) b = P(c.near ? "minecraft:blue_ice" : "minecraft:packed_ice");
          else if (y === top) b = P(c.near ? "minecraft:packed_ice" : "minecraft:snow");
          else if (y === top + 1 && drift) b = P("minecraft:snow_layer");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Moorlandschaft in der Auswahl: flaches Land mit vielen Wasserlöchern und Tümpeln (Schlammgrund, Seerosen), dazwischen
 * Moos, dunkle Torferde und kleine Bulten, Gras und abgestorbene Bäume ohne Blätter. Der Rand der Auswahl bleibt Land,
 * damit kein Wasser ausläuft. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{wet:number, trees:number}} o wet = Wasseranteil in %, trees = tote Bäume (Dichte in %)
 * @param {() => number} [rand]
 */
export function opBog(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 10) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 10 Blöcke hoch.");
  const L = min.y + Math.max(3, Math.round((sy - 8) * 0.4));
  const seed = rand() * 1000;
  // Wasseranteil → Schwelle im Rauschen (ca. -0.5 … 0.3)
  const thr = o.wet <= 0 ? -Infinity : -0.5 + (Math.min(100, o.wet) / 100) * 0.8;
  /** @type {Map<string, {kind:"water"|"deep"|"land"|"bult", n:number}>} */
  const M = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const edge = x === min.x || x === max.x || z === min.z || z === max.z;
      const n = fbm(x / 7 + seed, 0.6, z / 7, 3);
      const kind = !edge && n < thr ? (n < thr - 0.25 ? "deep" : "water") : n > thr + 0.55 ? "bult" : "land";
      M.set(x + "," + z, { kind, n });
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) cache.set(k, (p = BlockPermutation.resolve(id, st)));
    return p;
  };
  const A = air();
  const W = P("minecraft:water");
  runEdit(ses.player, { label: "Moorlandschaft", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { kind, n } = /** @type {{kind:string, n:number}} */ (M.get(x + "," + z));
        const r = rand();
        const wet = kind === "water" || kind === "deep";
        const bed = kind === "deep" ? L - 2 : L - 1;
        const top = kind === "bult" ? L + 1 : L;
        const surface = r < 0.45 ? "minecraft:moss_block" : r < 0.75 ? "minecraft:podzol" : r < 0.9 ? "minecraft:coarse_dirt" : "minecraft:mud";
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          let b = A;
          if (wet) {
            if (y < bed) b = P(L - y <= 4 ? "minecraft:dirt" : "minecraft:stone");
            else if (y === bed) b = P("minecraft:mud");
            else if (y <= L) b = W;
            else if (y === L + 1 && r < 0.12) b = P("minecraft:waterlily");
          } else if (y < top) b = P(top - y <= 4 ? "minecraft:dirt" : "minecraft:stone");
          else if (y === top) b = P(surface);
          else if (y === top + 1 && surface === "minecraft:moss_block" && r < 0.15) b = P("minecraft:moss_carpet");
          else if (y === top + 1 && r > 0.93 + n * 0.02) b = P("minecraft:short_grass");
          es.set(x, y, z, b);
        }
      }
      yield;
    }
    // tote Bäume: kahler Stamm mit ein, zwei abgebrochenen Ästen
    const tries = Math.round(((max.x - min.x + 1) * (max.z - min.z + 1) * o.trees) / 4000);
    /** @type {{x:number, z:number}[]} */
    const trees = [];
    for (let i = 0; i < tries; i++) {
      const x = Math.round(min.x + 2 + rand() * (max.x - min.x - 4));
      const z = Math.round(min.z + 2 + rand() * (max.z - min.z - 4));
      const col = M.get(x + "," + z);
      if (!col || col.kind === "water" || col.kind === "deep") continue;
      if (!trees.every((t) => Math.abs(t.x - x) + Math.abs(t.z - z) >= 5)) continue;
      const g = col.kind === "bult" ? L + 1 : L;
      const H = 3 + Math.floor(rand() * 4);
      if (g + H + 1 > max.y) continue;
      trees.push({ x, z });
      const log = rand() < 0.5 ? "minecraft:spruce_log" : "minecraft:dark_oak_log";
      for (let k = 1; k <= H; k++) es.set(x, g + k, z, P(log, { pillar_axis: "y" }));
      const branches = 1 + Math.floor(rand() * 2);
      for (let b = 0; b < branches; b++) {
        const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rand() * 4)];
        const by = g + 2 + Math.floor(rand() * (H - 1));
        es.set(x + dx, by, z + dz, P(log, { pillar_axis: dx ? "x" : "z" }));
      }
      yield;
    }
  });
}

/**
 * Kirschblütenhain in der Auswahl: sanfte grüne Hügel mit Kirschbäumen (geschwungener Stamm, breite, flache
 * rosa Krone mit herabhängenden Blättern) und einem Teppich aus rosa Blütenblättern im Gras. Die Auswahl wird neu
 * gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{trees:number, petals:number}} o trees = Baumdichte in %, petals = Blütenteppich in %
 * @param {() => number} [rand]
 */
export function opCherryGrove(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 14) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 14 Blöcke hoch (für die Bäume).");
  const seed = rand() * 1000;
  const base = min.y + Math.max(2, Math.round((sy - 10) * 0.4));
  const relief = Math.max(1, Math.min(6, max.y - 10 - base));
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) H.set(x + "," + z, Math.round(base + relief * (0.5 + fbm(x / 16 + seed, 0.3, z / 16, 3) * 0.7)));
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) cache.set(k, (p = BlockPermutation.resolve(id, st)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Kirschblütenhain", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = /** @type {number} */ (H.get(x + "," + z));
        const petal = rand() * 100 < o.petals;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          if (y === h + 1 && petal) es.set(x, y, z, P("minecraft:pink_petals"));
          else if (y > h) es.set(x, y, z, A);
          else if (y === h) es.set(x, y, z, P("minecraft:grass_block"));
          else es.set(x, y, z, P(h - y <= 3 ? "minecraft:dirt" : "minecraft:stone"));
        }
      }
      yield;
    }
    // Bäume mit Abstand
    const log = P("minecraft:cherry_log");
    const leaves = P("minecraft:cherry_leaves", { persistent_bit: true });
    const inSel = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => selContains(sel, x, y, z);
    const leaf = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      if (!inSel(x, y, z)) return;
      const id = es.id(x, y, z);
      if (!id || id === "minecraft:air" || id === "minecraft:pink_petals") es.set(x, y, z, leaves);
    };
    /** @type {{x:number, z:number}[]} */
    const trees = [];
    const tries = Math.round(((max.x - min.x + 1) * (max.z - min.z + 1) * o.trees) / 2500);
    for (let i = 0; i < tries; i++) {
      const x = Math.round(min.x + 3 + rand() * (max.x - min.x - 6));
      const z = Math.round(min.z + 3 + rand() * (max.z - min.z - 6));
      if (!trees.every((t) => Math.hypot(t.x - x, t.z - z) >= 7)) continue;
      const g = /** @type {number} */ (H.get(x + "," + z));
      const tH = 4 + Math.floor(rand() * 3);
      if (g + tH + 3 > max.y) continue;
      trees.push({ x, z });
      // Stamm, oben ein Stück zur Seite geneigt
      const [lx, lz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rand() * 4)];
      let cx = x;
      let cz = z;
      for (let k = 1; k <= tH; k++) {
        if (k === tH - 1) {
          cx += lx;
          cz += lz;
        }
        es.set(cx, g + k, cz, log);
      }
      const top = g + tH;
      // breite, flache Krone und herabhängende Blätter am Rand
      for (let dy = -1; dy <= 2; dy++) {
        const r = dy === 2 ? 1.5 : dy === 1 ? 3 : dy === 0 ? 3.5 : 2.5;
        for (let dx = -4; dx <= 4; dx++)
          for (let dz = -4; dz <= 4; dz++) {
            const d = Math.hypot(dx, dz);
            if (d > r) continue;
            if (dy === -1 && d < 1.5) continue;
            leaf(cx + dx, top + dy, cz + dz);
            if (dy === 0 && d > 2.6 && rand() < 0.35) leaf(cx + dx, top - 1, cz + dz);
          }
      }
      yield;
    }
  });
}

/**
 * Tropfsteinhöhle in der Auswahl: eine große, unregelmäßige Höhle wird aus dem Gestein gegraben. Von der Decke hängen
 * Tropfsteine (Stalaktiten), vom Boden wachsen welche nach oben (Stalagmiten), Boden und Decke sind stellenweise aus
 * Tropfsteinblock, in der tiefsten Mulde liegt ein kleiner See. Am besten tief unter der Erde benutzen.
 * @param {import("./state.js").Session} ses
 * @param {{density:number, lake:number}} o density = Tropfsteine in %, lake = Seetiefe (0 = kein See)
 * @param {() => number} [rand]
 */
export function opDripCave(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const d = selDims(sel);
  if (Math.min(d.x, d.y, d.z) < 6) return err(ses.player, "Die Auswahl ist zu klein – mindestens 6×6×6 Blöcke.");
  const c = v((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  const r = v(d.x / 2 - 0.5, d.y / 2 - 0.5, d.z / 2 - 0.5);
  const seed = rand() * 1000;
  const inCave = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    if (!selContains(sel, x, y, z)) return false;
    const q = ((x - c.x) / r.x) ** 2 + ((y - c.y) / r.y) ** 2 + ((z - c.z) / r.z) ** 2;
    return q + fbm(x / 6 + seed, y / 5, z / 6, 2) * 0.45 < 0.85;
  };
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    const k = id + JSON.stringify(st);
    let p = cache.get(k);
    if (!p) cache.set(k, (p = BlockPermutation.resolve(id, st)));
    return p;
  };
  const A = air();
  const W = P("minecraft:water");
  const DB = P("minecraft:dripstone_block");
  /** Teile eines Tropfsteins von der Wurzel zur Spitze. @param {number} L */
  const parts = (L) => (L === 1 ? ["tip"] : L === 2 ? ["frustum", "tip"] : ["base", ...Array(L - 3).fill("middle"), "frustum", "tip"]);
  runEdit(ses.player, { label: "Tropfsteinhöhle", region: { min, max } }, function* (es) {
    // tiefster Höhlenboden → Seehöhe
    let lowest = Infinity;
    for (let x = min.x; x <= max.x; x++) for (let z = min.z; z <= max.z; z++) for (let y = min.y; y <= max.y; y++) if (inCave(x, y, z)) ((lowest = Math.min(lowest, y)), (y = max.y + 1));
    if (lowest === Infinity) return;
    const lakeY = o.lake > 0 ? lowest + o.lake - 1 : -Infinity;
    // Graben
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++)
        for (let y = min.y; y <= max.y; y++) if (inCave(x, y, z)) es.set(x, y, z, y <= lakeY ? W : A);
      yield;
    }
    // Decke und Boden verzieren
    const dens = Math.max(0, o.density) / 100;
    let n = 0;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++)
        for (let y = min.y; y <= max.y; y++) {
          if (!inCave(x, y, z)) continue;
          const above = !inCave(x, y + 1, z) && isSolidId(es.id(x, y + 1, z) ?? "");
          const below = !inCave(x, y - 1, z) && isSolidId(es.id(x, y - 1, z) ?? "") && y > lakeY;
          if (above) {
            if (rand() < 0.5 && selContains(sel, x, y + 1, z)) es.set(x, y + 1, z, DB);
            if (rand() < dens * 0.35) {
              // Stalaktit: nach unten, höchstens bis kurz über den Boden
              let space = 0;
              while (space < 6 && inCave(x, y - space - 1, z) && es.id(x, y - space - 1, z) === "minecraft:air") space++;
              const L = Math.min(1 + Math.floor(rand() * 4), space);
              if (L >= 1 && es.id(x, y, z) === "minecraft:air") parts(L).forEach((th, i) => es.set(x, y - i, z, P("minecraft:pointed_dripstone", { dripstone_thickness: th, hanging: true })));
            }
          }
          if (below) {
            if (rand() < 0.5 && selContains(sel, x, y - 1, z)) es.set(x, y - 1, z, DB);
            if (rand() < dens * 0.25 && es.id(x, y, z) === "minecraft:air") {
              let space = 0;
              while (space < 6 && inCave(x, y + space + 1, z) && es.id(x, y + space + 1, z) === "minecraft:air") space++;
              const L = Math.min(1 + Math.floor(rand() * 3), space);
              if (L >= 1) parts(L).forEach((th, i) => es.set(x, y + i, z, P("minecraft:pointed_dripstone", { dripstone_thickness: th, hanging: false })));
            }
          }
          if (++n % 256 === 0) yield;
        }
      yield;
    }
  });
}

/**
 * Canyonlandschaft in der Auswahl: Hochplateau, durch das sich eine gewundene Schlucht in Blickrichtung zieht, mit
 * schmaleren Seitenarmen, die zum Plateau hin ansteigen. Die Wände sind gestuft und in bunten Terrakotta-Schichten
 * gefärbt, oben roter Sand mit toten Büschen, unten auf Wunsch ein Fluss. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{arms:number, width:number, river:boolean}} o
 * @param {{x:number, z:number}} dir Blickrichtung (Verlauf der Schlucht)
 * @param {() => number} [rand]
 */
export function opCanyonland(ses, o, dir, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 8) return err(ses.player, "Die Auswahl ist zu flach – mindestens 8 Blöcke hoch.");
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const [u0, u1] = alongX ? [min.x, max.x] : [min.z, max.z];
  const [w0, w1] = alongX ? [min.z, max.z] : [min.x, max.x];
  const wMid = (w0 + w1) / 2;
  const half = (w1 - w0) / 2;
  const top = max.y - 2;
  const floorY = min.y + 2;
  const D = top - floorY;
  const fw = Math.max(1, o.width / 2); // halbe Bodenbreite der Hauptschlucht
  const sw = Math.max(3, D * 0.45); // Breite der gestuften Wand
  const seed = rand() * 1000;
  const center = (/** @type {number} */ u) => wMid + fbm(u / 18 + seed, 0.5, seed, 2) * half * 0.45;
  /** @type {{u:number, w:number, ang:number, len:number}[]} */
  const arms = [];
  for (let i = 0; i < Math.max(0, Math.min(8, o.arms)); i++) {
    const u = u0 + (u1 - u0) * ((i + 0.5 + (rand() - 0.5) * 0.6) / Math.max(1, o.arms));
    const side = i % 2 ? 1 : -1;
    arms.push({ u, w: center(u), ang: side * (0.9 + rand() * 0.5), len: half * (0.6 + rand() * 0.4) });
  }
  /** Gestufte Wand: Höhe je nach Abstand zur Mitte. @param {number} d @param {number} f Bodenbreite @param {number} fy Bodenhöhe */
  const profile = (d, f, fy) => {
    if (d <= f) return fy;
    const t = (d - f) / sw;
    if (t >= 1) return top;
    const steps = Math.max(1, Math.round((top - fy) / 3));
    return fy + Math.round((top - fy) * Math.min(1, Math.ceil(t * steps) / steps));
  };
  /** @type {Map<string, {h:number, main:boolean}>} */
  const H = new Map();
  for (let a = u0; a <= u1; a++)
    for (let b = w0; b <= w1; b++) {
      let h = Math.round(top + fbm(a / 9 + seed, 1.1, b / 9, 2) * 1.2);
      const dMain = Math.abs(b - center(a)) + fbm(a / 4 + seed, 2.3, b / 4, 2) * 0.8;
      const hm = profile(dMain, fw, floorY);
      const main = dMain <= fw;
      h = Math.min(h, hm);
      for (const A of arms) {
        // Abstand zum Seitenarm (Strecke vom Abzweig schräg nach außen)
        const ex = Math.cos(A.ang) * 0.5;
        const ew = Math.sin(A.ang);
        const L = Math.hypot(ex, ew);
        const px = a - A.u;
        const pw = b - A.w;
        const s = Math.max(0, Math.min(A.len, (px * ex + pw * ew) / L));
        const d = Math.hypot(px - (ex / L) * s, pw - (ew / L) * s);
        const k = s / A.len;
        const fy = Math.round(floorY + D * 0.75 * k);
        h = Math.min(h, profile(d, fw * 0.6 * (1 - k * 0.5), fy));
      }
      H.set(alongX ? a + "," + b : b + "," + a, { h: Math.max(min.y + 1, Math.min(max.y - 1, h)), main });
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  const WAT = P("minecraft:water");
  runEdit(ses.player, { label: "Canyonlandschaft", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { h, main } = /** @type {{h:number, main:boolean}} */ (H.get(x + "," + z));
        const river = o.river && main && h <= floorY;
        const plateau = h >= top - 1;
        const bush = plateau && fbm(x / 1.5 + seed, 6.6, z / 1.5, 1) > 0.62;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          if (y === h + 1 && bush) es.set(x, y, z, P("minecraft:deadbush"));
          else if (y > h) es.set(x, y, z, A);
          else if (y === h && river) es.set(x, y, z, WAT);
          else if (y === h && (plateau || h <= floorY)) es.set(x, y, z, P("minecraft:red_sand"));
          else if (y < floorY) es.set(x, y, z, P("minecraft:stone"));
          else es.set(x, y, z, P(MESA_BANDS[(((y - floorY) % MESA_BANDS.length) + MESA_BANDS.length) % MESA_BANDS.length]));
        }
      }
      yield;
    }
  });
}

/**
 * Reisterrassen: der Hang in der Auswahl wird zu flachen Stufen (Stufenhöhe einstellbar). Jede Stufe ist ein
 * Reisfeld – flaches Wasser über Schlamm, dazwischen Reispflanzen (Seegras) –, eingefasst von einem Gras-Damm an der
 * Kante zur nächsttieferen Stufe und am Rand der Auswahl, damit das Wasser nicht ausläuft.
 * @param {import("./state.js").Session} ses
 * @param {{step:number, plants:number}} o step = Stufenhöhe, plants = Pflanzen in %
 */
export function opRiceTerraces(ses, o) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const step = Math.max(1, Math.min(4, o.step));
  /** @type {Map<string, number>} */
  const T = new Map();
  runEdit(ses.player, { label: "Reisterrassen", region: { min, max } }, function* (es) {
    // Bodenhöhe je Spalte → auf Stufen abrunden
    for (let x = min.x; x <= max.x; x++)
      for (let z = min.z; z <= max.z; z++) {
        const g = groundY(es, x, z, max.y, max.y - min.y);
        if (g === null) continue;
        T.set(x + "," + z, min.y + Math.floor((g - min.y) / step) * step);
      }
    yield;
    /** @type {Map<string, BlockPermutation>} */
    const cache = new Map();
    const P = (/** @type {string} */ id) => {
      let p = cache.get(id);
      if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
      return p;
    };
    const A = air();
    let n = 0;
    for (const [k, t] of T) {
      const [x, z] = k.split(",").map(Number);
      // Damm: an der Auswahlkante oder wo ein Nachbar tiefer liegt (bzw. fehlt)
      const rim = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => {
        const nt = T.get(x + ox + "," + (z + oz));
        return nt === undefined || nt < t || !selContains(sel, x + ox, t, z + oz);
      });
      for (let y = max.y; y > t; y--) if (selContains(sel, x, y, z)) es.set(x, y, z, A);
      if (rim) {
        es.set(x, t, z, P("minecraft:grass_block"));
        if (t - 1 >= min.y) es.set(x, t - 1, z, P("minecraft:dirt"));
      } else {
        const plant = ((x * 31 + z * 17) % 100 + 100) % 100 < o.plants && (x + z) % 2 === 0;
        es.set(x, t, z, P(plant ? "minecraft:seagrass" : "minecraft:water"));
        if (t - 1 >= min.y) es.set(x, t - 1, z, P("minecraft:mud"));
      }
      if (++n % 128 === 0) yield;
    }
  });
}

/**
 * Vulkaninsel in der Auswahl: Meer mit einem großen Vulkankegel in der Mitte, oben ein Krater mit Lavasee. Mehrere
 * Lavaströme laufen in Rinnen den Hang hinab und erstarren an der Küste zu Basalt, der ein Stück ins Meer ragt.
 * Unten Gras, weiter oben Tuff und Schwarzstein, oben Basalt. Auf Wunsch liegt an der Küste ein schwarzer Sandstrand
 * und auf dem Grasgürtel dahinter stehen Palmen. Die Auswahl wird komplett neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{size:number, flows:number, beach?:boolean}} o beach = schwarzer Sandstrand mit Palmen
 * @param {() => number} [rand]
 */
export function opVolcanoIsland(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (sy < 10 || Math.min(sx, sz) < 16) return err(ses.player, "Die Auswahl ist zu klein – mindestens 16×10×16 Blöcke.");
  const seaY = min.y + Math.max(3, Math.round((sy - 1) * 0.3));
  const peak = max.y - 2;
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const R = (Math.min(sx, sz) / 2) * (o.size / 100);
  const cr = 0.16; // Kraterradius (Anteil)
  const seed = rand() * 1000;
  const rimH = (/** @type {number} */ q) => seaY - 3 + (peak - seaY + 3) * Math.pow(1 - q, 1.3);
  const craterFloor = Math.round(rimH(cr) - Math.max(2, R * 0.12));
  /** @type {Map<string, {h:number, kind:string}>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const wob = 1 + fbm(x / 8 + seed, 0.4, z / 8, 2) * 0.15;
      const q = Math.hypot(x - cx, z - cz) / (R * wob);
      let h;
      let kind = "slope";
      if (q < cr) {
        h = Math.max(craterFloor, Math.round(rimH(cr) - (rimH(cr) - craterFloor) * Math.min(1, (cr - q) / (cr * 0.5))));
        kind = h <= craterFloor ? "pool" : "crater";
      } else if (q < 1.15) h = Math.round(rimH(Math.min(1, q)) + fbm(x / 5 + seed, 1.7, z / 5, 2) * 1.5);
      else h = seaY - 4;
      if (h < seaY - 4) h = seaY - 4 + Math.round(fbm(x / 10 + seed, 2.2, z / 10, 2));
      H.set(x + "," + z, { h: Math.max(min.y + 1, Math.min(max.y - 1, h)), kind });
    }
  // Lavaströme: vom Kraterrand in Schlangenlinien hangabwärts bis ins Meer
  const N = Math.max(1, Math.min(8, o.flows));
  for (let i = 0; i < N; i++) {
    let a = ((i + rand() * 0.5) / N) * Math.PI * 2;
    let r = cr * R + 1;
    let px = cx + Math.cos(a) * r;
    let pz = cz + Math.sin(a) * r;
    let reef = 0;
    for (let step = 0; step < R * 2 && reef < 4; step++) {
      a += (rand() - 0.5) * 0.25;
      px += Math.cos(a);
      pz += Math.sin(a);
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1]]) {
        const k = Math.round(px + ox) + "," + Math.round(pz + oz);
        const col = H.get(k);
        if (!col || col.kind !== "slope") continue;
        if (col.h > seaY + 1) {
          // Rinne: Lava einen Block tiefer als der Hang, damit sie seitlich eingefasst ist
          col.kind = "lava";
          col.h -= 1;
        }
        else {
          // erstarrte Lava: Basalt bis knapp über den Wasserspiegel
          col.kind = "basalt";
          col.h = Math.max(col.h, seaY);
        }
      }
      const here = H.get(Math.round(px) + "," + Math.round(pz));
      if (!here || here.h <= seaY) reef++;
    }
  }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const W = P("minecraft:water");
  const LAVA = P("minecraft:lava");
  const A = air();
  const upper = seaY + (peak - seaY) * 0.6;
  const mid = seaY + (peak - seaY) * 0.25;
  runEdit(ses.player, { label: "Vulkaninsel", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { h, kind } = /** @type {{h:number, kind:string}} */ (H.get(x + "," + z));
        const n = fbm(x / 3 + seed, 4.4, z / 3, 1);
        let top;
        if (kind === "lava") top = "minecraft:lava";
        else if (kind === "basalt") top = "minecraft:basalt";
        else if (kind === "pool") top = "minecraft:lava";
        else if (kind === "crater") top = n > 0.2 ? "minecraft:magma" : "minecraft:blackstone";
        else if (h < seaY) top = "minecraft:gravel";
        else if (h <= seaY + 1) top = o.beach !== false ? "minecraft:black_concrete_powder" : n > 0 ? "minecraft:gravel" : "minecraft:tuff";
        else if (h > upper) top = n > 0 ? "minecraft:basalt" : "minecraft:blackstone";
        else if (h > mid) top = n > 0.25 ? "minecraft:blackstone" : "minecraft:tuff";
        else top = n > 0.45 ? "minecraft:coarse_dirt" : "minecraft:grass_block";
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          if (y > h) es.set(x, y, z, y <= seaY ? W : A);
          else if (y === h) es.set(x, y, z, top === "minecraft:lava" ? LAVA : P(top));
          else if (y === h - 1 && top === "minecraft:lava") es.set(x, y, z, P("minecraft:basalt"));
          else es.set(x, y, z, P(h - y <= 3 ? (top === "minecraft:grass_block" || top === "minecraft:coarse_dirt" ? "minecraft:dirt" : "minecraft:tuff") : "minecraft:stone"));
        }
      }
      yield;
    }
    // Palmen am Strand (auf dem Grasgürtel gleich hinter dem schwarzen Sand)
    if (o.beach === false) return;
    /** @type {[number, number][]} */
    const placed = [];
    const want = Math.max(2, Math.round(R / 2));
    for (let tries = 0; placed.length < want && tries < want * 40; tries++) {
      const x = Math.round(min.x + 4 + rand() * (sx - 8));
      const z = Math.round(min.z + 4 + rand() * (sz - 8));
      const col = H.get(x + "," + z);
      if (!col || col.kind !== "slope" || col.h < seaY + 2 || col.h > seaY + 4 || col.h + 11 > max.y) continue;
      if (placed.some(([px, pz]) => Math.abs(px - x) + Math.abs(pz - z) < 5)) continue;
      growPalm(es, x, col.h + 1, z, rand());
      placed.push([x, z]);
    }
  });
}

/**
 * Flussdelta in der Auswahl: Ein Fluss kommt von der hinteren Seite, teilt sich in mehrere geschwungene Arme und
 * mündet ins Meer an der vorderen Seite (in Blickrichtung). Flaches Schwemmland mit Gras, zum Meer hin Sand und
 * Sandbänke zwischen den Armen, Flussbett aus Sand und Kies. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{arms:number, width:number}} o
 * @param {{x:number, z:number}} dir Blickrichtung (zum Meer hin, nur waagerecht)
 * @param {number} [seed]
 */
export function opDelta(ses, o, dir, seed = Math.random() * 1000) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  if (sy < 5) return err(ses.player, "Die Auswahl ist zu flach – mindestens 5 Blöcke hoch.");
  const seaY = min.y + Math.max(3, Math.round((sy - 1) * 0.4));
  const alongX = Math.abs(dir.x) >= Math.abs(dir.z);
  const sgn = (alongX ? dir.x : dir.z) >= 0 ? 1 : -1;
  const [u0, u1] = alongX ? [min.x, max.x] : [min.z, max.z];
  const [w0, w1] = alongX ? [min.z, max.z] : [min.x, max.x];
  const half = (w1 - w0) / 2;
  const wMid = (w0 + w1) / 2;
  const N = Math.max(2, Math.min(6, o.arms));
  const W = Math.max(2, o.width);
  const split = 0.3;
  /** @type {Map<string, {h:number, water:boolean, sand:boolean}>} */
  const H = new Map();
  for (let a = u0; a <= u1; a++)
    for (let b = w0; b <= w1; b++) {
      const u = u1 > u0 ? (sgn > 0 ? a - u0 : u1 - a) / (u1 - u0) : 0;
      const w = b - wMid;
      const coast = 0.78 + fbm(b / 9 + seed, 0.4, seed, 2) * 0.06;
      // Flussarme: Abstand zur nächsten Mittellinie
      let dist = Infinity;
      let width = W;
      const wig = fbm(a / 11 + seed, 1.9, b / 40, 2) * W * 0.8;
      if (u < split) dist = Math.abs(w - wig);
      else {
        const f = Math.min(1, (u - split) / (coast - split));
        for (let i = 0; i < N; i++) {
          const spread = -1 + (2 * i) / (N - 1);
          const c = spread * half * 0.75 * Math.pow(f, 0.8) + fbm(a / 9 + seed + i * 7.3, 2.6, i, 2) * W * (0.4 + f);
          dist = Math.min(dist, Math.abs(w - c));
        }
        width = W * (1 - 0.35 * f);
      }
      const r = width / 2;
      let h;
      let water = false;
      let sand = false;
      if (u >= coast) {
        // Meer: flacher, nach außen tiefer werdender Grund
        h = seaY - 1 - Math.round(3 * Math.min(1, (u - coast) / Math.max(0.05, 1 - coast)));
        water = true;
        sand = true;
      } else if (dist <= r) {
        h = seaY - 1 - (dist < r * 0.5 ? 1 : 0);
        water = true;
        sand = true;
      } else {
        // Schwemmland: zum Meer hin flacher, Sandbänke nahe der Küste
        h = seaY + Math.round(2 * (1 - u / coast) + fbm(a / 6 + seed, 3.3, b / 6, 2) * 0.8);
        if (u > coast - 0.12) h = Math.min(h, seaY);
        sand = u > coast - 0.18 || dist <= r + 1.5;
        if (h < seaY) water = true;
      }
      H.set(alongX ? a + "," + b : b + "," + a, { h: Math.max(min.y, Math.min(max.y - 1, h)), water, sand });
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const WAT = P("minecraft:water");
  const A = air();
  runEdit(ses.player, { label: "Flussdelta", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const col = /** @type {{h:number, water:boolean, sand:boolean}} */ (H.get(x + "," + z));
        const top = col.water ? (fbm(x / 3 + seed, 5.1, z / 3, 1) > 0.3 ? "minecraft:gravel" : "minecraft:sand") : col.sand ? "minecraft:sand" : "minecraft:grass_block";
        const sub = col.sand || col.water ? "minecraft:sand" : "minecraft:dirt";
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          if (y > col.h) es.set(x, y, z, col.water && y <= seaY ? WAT : A);
          else if (y === col.h) es.set(x, y, z, P(top));
          else es.set(x, y, z, P(col.h - y <= 3 ? sub : "minecraft:stone"));
        }
      }
      yield;
    }
  });
}

/**
 * Dünenfeld in der Auswahl: viele Wanderdünen quer zum Wind – auf der Wind-Seite flach ansteigend, auf der
 * windabgewandten Seite steil abfallend. Die Kämme sind unterbrochen und leicht geschwungen, sodass einzelne Dünen
 * entstehen. Oben Sand, darunter Sandstein, in den Tälern ab und zu ein toter Busch. Die Auswahl wird neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{height:number, spacing:number}} o height = Dünenhöhe in % der Auswahlhöhe, spacing = Abstand der Kämme
 * @param {{x:number, z:number}} wind Windrichtung (wohin der Wind weht)
 * @param {number} [seed]
 */
export function opDunes(ses, o, wind, seed = Math.random() * 1000) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sy = max.y - min.y + 1;
  const L = Math.hypot(wind.x, wind.z) || 1;
  const wx = wind.x / L;
  const wz = wind.z / L;
  const base = min.y + Math.min(sy - 2, Math.max(1, Math.round((sy - 1) * 0.2)));
  const amp = Math.max(2, (max.y - 1 - base) * (o.height / 100));
  const lam = Math.max(6, o.spacing);
  /** @type {Map<string, number>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      const u = x * wx + z * wz; // entlang des Windes
      const w = -x * wz + z * wx; // quer zum Wind
      // geschwungene Kämme: Phase verschiebt sich quer zum Wind
      const ph = u / lam + fbm(w / (lam * 1.5) + seed, 0.3, seed * 0.1, 2) * 0.6;
      const t = ph - Math.floor(ph);
      // Sägezahn: 80 % flacher Anstieg (Luv), 20 % steiler Abfall (Lee)
      const prof = t < 0.8 ? Math.pow(t / 0.8, 1.3) : 1 - (t - 0.8) / 0.2;
      // Kämme in einzelne Dünen zerlegen
      const k = Math.max(0, Math.min(1, 0.8 + fbm(w / lam + seed, 2.7, Math.floor(ph) * 3.1, 2) * 1.1));
      const h = base + amp * prof * k + fbm(x / 9 + seed, 5.5, z / 9, 2) * 0.8;
      H.set(x + "," + z, Math.max(min.y, Math.min(max.y - 1, Math.round(h))));
    }
  const SAND = BlockPermutation.resolve("minecraft:sand");
  const STONE = BlockPermutation.resolve("minecraft:sandstone");
  const BUSH = BlockPermutation.resolve("minecraft:deadbush");
  const A = air();
  runEdit(ses.player, { label: "Dünenfeld", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const h = /** @type {number} */ (H.get(x + "," + z));
        const low = h <= base;
        const bush = low && fbm(x / 1.3 + seed, 7.7, z / 1.3, 1) > 0.6;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          if (y === h + 1 && bush) es.set(x, y, z, BUSH);
          else if (y > h) es.set(x, y, z, A);
          else es.set(x, y, z, h - y <= 3 + (h - base) ? SAND : STONE);
        }
      }
      yield;
    }
  });
}

/**
 * Mondlandschaft in der Auswahl: flacher grauer Boden mit vielen Kratern unterschiedlicher Größe (viele kleine,
 * wenige große) – runde Mulden mit aufgeworfenem Rand, die sich auch überlappen. Oben grauer Staub, Kraterböden
 * dunkler, Ränder aus Andesit und Tuff, ab und zu ein Felsbrocken. Die Auswahl wird komplett neu gefüllt.
 * @param {import("./state.js").Session} ses
 * @param {{count:number, size:number}} o
 * @param {() => number} [rand]
 */
export function opMoon(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  const ground = min.y + Math.max(3, Math.round((sy - 1) * 0.5));
  const big = Math.max(3, (Math.min(sx, sz) / 2) * (o.size / 100));
  /** @type {{x:number, z:number, r:number, d:number}[]} */
  const craters = [];
  for (let i = 0; i < o.count; i++) {
    // Potenzverteilung: meist kleine Krater, selten große
    const r = Math.max(2, big * Math.pow(rand(), 2.2) + 1.5);
    craters.push({ x: min.x + rand() * sx, z: min.z + rand() * sz, r, d: Math.min(ground - min.y - 1, r * (0.35 + rand() * 0.15)) });
  }
  const seed = rand() * 1000;
  /** @type {Map<string, {h:number, kind:"floor"|"rim"|"plain"}>} */
  const H = new Map();
  for (let x = min.x; x <= max.x; x++)
    for (let z = min.z; z <= max.z; z++) {
      let h = ground + fbm(x / 14 + seed, 0.5, z / 14, 2) * 1.5;
      /** @type {"floor"|"rim"|"plain"} */
      let kind = "plain";
      for (const C of craters) {
        const q = Math.hypot(x - C.x, z - C.z) / C.r;
        if (q < 1) {
          // Schüssel
          h -= C.d * (1 - q * q) - C.d * 0.15;
          if (q < 0.6) kind = "floor";
          else if (kind !== "floor") kind = "rim";
        } else if (q < 1.45) {
          // aufgeworfener Rand, nach außen auslaufend
          h += C.d * 0.3 * Math.pow(1 - (q - 1) / 0.45, 2);
          if (kind === "plain" && q < 1.2) kind = "rim";
        }
      }
      H.set(x + "," + z, { h: Math.max(min.y + 1, Math.min(max.y - 1, Math.round(h))), kind });
    }
  /** @type {Map<string, BlockPermutation>} */
  const cache = new Map();
  const P = (/** @type {string} */ id) => {
    let p = cache.get(id);
    if (!p) cache.set(id, (p = BlockPermutation.resolve(id)));
    return p;
  };
  const A = air();
  runEdit(ses.player, { label: "Mondlandschaft", region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const { h, kind } = /** @type {{h:number, kind:string}} */ (H.get(x + "," + z));
        const n = fbm(x / 3 + seed, 1.3, z / 3, 1);
        const top =
          kind === "floor" ? "minecraft:gray_concrete_powder" : kind === "rim" ? (n > 0 ? "minecraft:andesite" : "minecraft:tuff") : n > 0.35 ? "minecraft:andesite" : "minecraft:light_gray_concrete_powder";
        const boulder = kind !== "floor" && fbm(x / 1.7 + seed, 4.1, z / 1.7, 1) > 0.62;
        for (let y = min.y; y <= max.y; y++) {
          if (!selContains(sel, x, y, z)) continue;
          if (y === h + 1 && boulder) es.set(x, y, z, P("minecraft:tuff"));
          else if (y > h) es.set(x, y, z, A);
          else if (y === h) es.set(x, y, z, P(top));
          else es.set(x, y, z, P(h - y <= 2 ? "minecraft:andesite" : "minecraft:stone"));
        }
      }
      yield;
    }
  });
}

/**
 * Höhlen-Netz in der Auswahl: mehrere „Würmer“ graben sich in Schlangenlinien durch festen Boden, verzweigen sich
 * und öffnen unterwegs größere Kammern. Nur feste Blöcke werden zu Luft (Wasser, Luft bleiben).
 * @param {import("./state.js").Session} ses
 * @param {{tunnels:number, width:number, chambers:number}} o
 * @param {() => number} [rand]
 */
export function opCaves(ses, o, rand = Math.random) {
  const sel = need(ses);
  if (!sel) return;
  const { min, max } = sel;
  const size = selDims(sel);
  const len = Math.max(16, Math.round((size.x + size.y + size.z) * 1.2));
  const A = air();
  runEdit(ses.player, { label: "Höhlen-Netz", region: { min, max } }, function* (es) {
    /** @param {number} cx @param {number} cy @param {number} cz @param {number} r */
    const carve = (cx, cy, cz, r) => {
      const R = Math.ceil(r);
      for (let dx = -R; dx <= R; dx++)
        for (let dy = -R; dy <= R; dy++)
          for (let dz = -R; dz <= R; dz++) {
            if (dx * dx + dy * dy * 1.6 + dz * dz > r * r) continue;
            const x = Math.round(cx + dx);
            const y = Math.round(cy + dy);
            const z = Math.round(cz + dz);
            if (!selContains(sel, x, y, z)) continue;
            const id = es.id(x, y, z);
            if (id && isSolidId(id) && id !== "minecraft:bedrock") es.set(x, y, z, A);
          }
    };
    /** @type {{x:number,y:number,z:number,yaw:number,pitch:number,left:number}[]} */
    const worms = [];
    for (let i = 0; i < o.tunnels; i++)
      worms.push({
        x: min.x + rand() * size.x,
        y: min.y + size.y * (0.2 + rand() * 0.6),
        z: min.z + rand() * size.z,
        yaw: rand() * Math.PI * 2,
        pitch: (rand() - 0.5) * 0.4,
        left: len,
      });
    let steps = 0;
    while (worms.length) {
      const w = /** @type {typeof worms[0]} */ (worms.pop());
      while (w.left-- > 0) {
        const r = o.width / 2 + Math.sin(w.left * 0.3) * 0.4;
        carve(w.x, w.y, w.z, Math.max(1, r));
        // Kammer
        if (rand() < o.chambers * 0.004) carve(w.x, w.y, w.z, o.width + 2 + rand() * 2);
        // Abzweigung
        if (rand() < 0.02 && worms.length < o.tunnels * 3) worms.push({ ...w, yaw: w.yaw + (rand() < 0.5 ? 1 : -1) * 1.2, left: Math.floor(w.left / 2) });
        w.yaw += (rand() - 0.5) * 0.5;
        w.pitch = Math.max(-0.5, Math.min(0.5, w.pitch + (rand() - 0.5) * 0.2));
        w.x += Math.cos(w.yaw) * Math.cos(w.pitch);
        w.z += Math.sin(w.yaw) * Math.cos(w.pitch);
        w.y += Math.sin(w.pitch);
        // An den Rändern der Auswahl umkehren
        if (w.x < min.x || w.x > max.x) w.yaw = Math.PI - w.yaw;
        if (w.z < min.z || w.z > max.z) w.yaw = -w.yaw;
        if (w.y < min.y + 1 || w.y > max.y - 1) w.pitch = -w.pitch;
        w.x = Math.max(min.x, Math.min(max.x, w.x));
        w.y = Math.max(min.y + 1, Math.min(max.y - 1, w.y));
        w.z = Math.max(min.z, Math.min(max.z, w.z));
        if (++steps % 8 === 0) yield;
      }
    }
  });
}

/**
 * Dach auf eine Box-Auswahl setzen (oberhalb der Auswahl).
 * Satteldach: First entlang der längeren Seite, Giebeldreiecke werden mit dem aktiven Muster gefüllt.
 * Walmdach: auf allen vier Seiten geneigt.
 * @param {import("./state.js").Session} ses
 * @param {{type:string, stairs:string, overhang:number}} o
 */
export function opRoof(ses, o) {
  const sel = need(ses);
  if (!sel) return;
  if (sel.kind !== "box") return err(ses.player, "Dach geht nur auf eine Box-Auswahl (Grundriss des Hauses).");
  let stair;
  try {
    stair = normId(o.stairs);
    BlockPermutation.resolve(stair);
  } catch (e) {
    return err(ses.player, "Treppenblock ungültig: " + e);
  }
  const slab = stair === "minecraft:stone_stairs" ? "minecraft:cobblestone_slab" : stair.replace(/_stairs$/, "_slab");
  /** @param {number} dir 0 Ost, 1 West, 2 Süd, 3 Nord (Richtung, in die die Treppe ansteigt) */
  const S = (dir) => BlockPermutation.resolve(stair, { weirdo_direction: dir, upside_down_bit: false });
  let slabPerm;
  try {
    slabPerm = BlockPermutation.resolve(slab);
  } catch {
    slabPerm = S(0);
  }
  const wall = picker(ses.s.pattern);
  const x0 = sel.min.x - o.overhang;
  const x1 = sel.max.x + o.overhang;
  const z0 = sel.min.z - o.overhang;
  const z1 = sel.max.z + o.overhang;
  const base = sel.max.y + 1;
  const along = x1 - x0 >= z1 - z0 ? "x" : "z";
  const half = Math.ceil(((along === "x" ? z1 - z0 : x1 - x0) + 1) / 2);
  const height = o.type === "hip" ? Math.ceil((Math.min(x1 - x0, z1 - z0) + 1) / 2) : half;
  const region = { min: v(x0, base, z0), max: v(x1, base + height + 1, z1) };
  runEdit(ses.player, { label: o.type === "hip" ? "Walmdach" : "Satteldach", region, useMask: false }, function* (es) {
    if (o.type === "hip") {
      for (let k = 0; ; k++) {
        const ax = x0 + k;
        const bx = x1 - k;
        const az = z0 + k;
        const bz = z1 - k;
        if (ax > bx || az > bz) break;
        const y = base + k;
        if (ax === bx || az === bz) {
          for (let x = ax; x <= bx; x++) for (let z = az; z <= bz; z++) es.set(x, y, z, slabPerm);
          break;
        }
        for (let x = ax; x <= bx; x++) {
          es.set(x, y, az, S(2));
          es.set(x, y, bz, S(3));
        }
        for (let z = az + 1; z < bz; z++) {
          es.set(ax, y, z, S(0));
          es.set(bx, y, z, S(1));
        }
        yield;
      }
      return;
    }
    // Satteldach
    const lo = along === "x" ? z0 : x0;
    const hi = along === "x" ? z1 : x1;
    const a0 = along === "x" ? x0 : z0;
    const a1 = along === "x" ? x1 : z1;
    for (let k = 0; lo + k <= hi - k; k++) {
      const y = base + k;
      const p = lo + k;
      const q = hi - k;
      for (let a = a0; a <= a1; a++) {
        const at = (/** @type {number} */ c, /** @type {import("@minecraft/server").BlockPermutation} */ perm) =>
          along === "x" ? es.set(a, y, c, perm) : es.set(c, y, a, perm);
        if (p === q) at(p, slabPerm);
        else {
          at(p, S(along === "x" ? 2 : 0));
          at(q, S(along === "x" ? 3 : 1));
        }
      }
      // Giebel: unter dem Dach an beiden Enden (ohne Überstand) mit Wandmaterial füllen
      if (k > 0) {
        const g0 = along === "x" ? sel.min.x : sel.min.z;
        const g1 = along === "x" ? sel.max.x : sel.max.z;
        for (let c = p; c <= q; c++) {
          for (const g of [g0, g1]) {
            if (along === "x") es.set(g, y - 1, c, wall());
            else es.set(c, y - 1, g, wall());
          }
        }
      }
      yield;
    }
  });
}


/**
 * Fenster-Raster in eine Wand-Auswahl setzen (Wand = Box, die in X oder Z nur dünn ist). Fensterform eckig, mit
 * Rundbogen oder mit Spitzbogen (gotisch) obendrauf; als Block „air“ werden Öffnungen in die Wand geschnitten.
 * @param {import("./state.js").Session} ses
 * @param {{w:number, h:number, gap:number, sill:number, block:string, arch?:string}} o
 */
export function opWindows(ses, o) {
  const sel = need(ses);
  if (!sel) return;
  if (sel.kind !== "box") return err(ses.player, "Fenster-Raster geht nur auf eine Box-Auswahl (die Wand).");
  const d = selDims(sel);
  const along = d.x >= d.z ? "x" : "z";
  let glass;
  try {
    glass = picker(parsePattern(o.block));
  } catch (e) {
    return err(ses.player, "Fensterblock ungültig: " + e);
  }
  const len = along === "x" ? d.x : d.z;
  const step = o.w + o.gap;
  const count = Math.floor((len - o.gap) / step);
  if (count < 1) return err(ses.player, "Wand ist zu schmal für diese Fenstergröße.");
  // Bogen über dem geraden Teil: Zeilen und Test je Zeile (k = 1 …) und Spalte (0 … w-1)
  const arch = o.arch ?? "rect";
  const archH = arch === "round" ? Math.ceil(o.w / 2) : arch === "gothic" ? Math.ceil(o.w * 0.87) : 0;
  const inArch = (/** @type {number} */ k, /** @type {number} */ a) => {
    const yk = k - 0.5;
    if (arch === "round") return yk * yk + (a - (o.w - 1) / 2) ** 2 <= (o.w / 2) ** 2;
    // Spitzbogen: zwei Kreise mit Radius = Breite, Mittelpunkte an den Fensterkanten
    return (a + 0.5) ** 2 + yk * yk <= o.w * o.w && (a - o.w + 0.5) ** 2 + yk * yk <= o.w * o.w;
  };
  const fullH = o.h + archH;
  // Fenster mittig verteilen
  const start = Math.floor((len - (count * step - o.gap)) / 2);
  runEdit(ses.player, { label: "Fenster-Raster", region: { min: sel.min, max: sel.max }, useMask: false }, function* (es) {
    for (let y = sel.min.y + o.sill; y + fullH - 1 <= sel.max.y; y += fullH + Math.max(1, o.gap)) {
      for (let i = 0; i < count; i++) {
        const s0 = start + i * step;
        for (let a = s0; a < s0 + o.w; a++)
          for (let dy = 0; dy < fullH; dy++) {
            if (dy >= o.h && !inArch(dy - o.h + 1, a - s0)) continue;
            if (along === "x") for (let z = sel.min.z; z <= sel.max.z; z++) es.set(sel.min.x + a, y + dy, z, glass());
            else for (let x = sel.min.x; x <= sel.max.x; x++) es.set(x, y + dy, sel.min.z + a, glass());
          }
      }
      yield;
    }
  });
}

/** In Zwischenablage kopieren (optional ausschneiden). @param {import("./state.js").Session} ses @param {boolean} cut */
export function opCopy(ses, cut) {
  const sel = need(ses);
  if (!sel) return;
  const player = ses.player;
  const entities = ses.s.paste.entities;
  return runEdit(player, { label: cut ? "Ausschneiden" : "Kopieren", region: cut ? { min: sel.min, max: sel.max } : undefined, useMask: false, quiet: true }, function* (es) {
    const clip = yield* copySelection(player, sel, entities);
    if (cut) {
      const A = air();
      let n = 0;
      for (const p of selPositions(sel)) {
        es.set(p.x, p.y, p.z, A);
        if (++n % 512 === 0) yield;
      }
    }
    msg(player, `§a${cut ? "Ausgeschnitten" : "Kopiert"}§r: ${clip.size.x}×${clip.size.y}×${clip.size.z} – mit dem §eBaumeister§r einfügen.`);
  });
}

