// Terrain (Höhenkarte): Anheben, Absenken, Einebnen, Glätten, Hügel (Rauschen), Terrassen.
import { BlockPermutation } from "@minecraft/server";
import { runEdit } from "../core/edit.js";
import { air, isSolidId, picker } from "../core/pattern.js";
import { fbm } from "../core/noise.js";
import { markDirty } from "../core/state.js";
import { err, msg, now, target } from "../core/util.js";
import { v } from "../core/vec.js";
import { spawn } from "../core/selection.js";
import { samplePath } from "./path.js";
import { Modal } from "../ui/forms.js";
import { strokeId } from "./registry.js";

export const TERRAIN_MODES = /** @type {[string,string][]} */ ([
  ["raise", "Anheben"],
  ["lower", "Absenken"],
  ["flatten", "Einebnen (auf Zielhöhe)"],
  ["smooth", "Höhen glätten"],
  ["hills", "Hügel / Rauschen"],
  ["terrace", "Terrassen (Stufen)"],
  ["fields", "Terrassenfelder (ebene Stufen mit Stützmauern)"],
  ["mountain", "Stempel: Berg (ein Klick)"],
  ["crater", "Stempel: Krater (ein Klick)"],
  ["volcano", "Stempel: Vulkan (ein Klick)"],
  ["mesa", "Stempel: Hochplateau (ein Klick)"],
  ["island", "Stempel: Insel mit Strand (ein Klick)"],
  ["canyon", "Stempel: Schlucht in Blickrichtung (ein Klick)"],
  ["dune", "Stempel: Sanddüne (flach vorne, steil hinten)"],
  ["snowpeak", "Stempel: Schneegipfel (Fels & Schnee oben)"],
  ["cliff", "Stempel: Klippe (Felswand quer vor dir)"],
  ["rockarch", "Stempel: Felsbogen (steht quer vor dir)"],
  ["glacier", "Stempel: Gletscher (Eiszunge in Blickrichtung)"],
  ["iceberg", "Stempel: Eisberg (auf Wasser zielen)"],
  ["hoodoos", "Stempel: Felsnadeln (schlanke Steinsäulen mit Deckstein)"],
  ["flowers", "Blumenwiese malen (Pinsel, Blumen in Gruppen passend zur Höhe)"],
  ["oasis", "Oase: kleiner See mit Palmen, Gras und Schilf (auf Sand zielen)"],
  ["swamp", "Sumpf: Wasserläufe, Schlamm, Seerosen, Schilf (auf den Boden zielen)"],
  ["badlands", "Badlands: Hänge in bunte Terrakotta-Schichten färben (Pinsel)"],
  ["cave", "Stempel: Höhleneingang (in einen Hang zielen)"],
  ["ridge", "Hügelkette entlang der Pfad-Punkte"],
  ["lake", "See: Mulde bis zum Überlauf mit Wasser füllen (in die Mulde zielen)"],
  ["plant", "Bepflanzen: Bäume, Büsche, Gras & Blumen (Radius = Fläche)"],
  ["waterfall", "Stempel: Wasserfall (auf eine Felswand zielen)"],
  ["stairs", "Treppen/Stufen an Stufenkanten setzen"],
  ["biome", "Nur Oberfläche anpassen (Gras, Sand, Stein, Schnee)"],
  ["rain", "Erosion: Regen (Rinnen an Hängen)"],
  ["melt", "Erosion: Wind/Schmelzen (Kanten abrunden)"],
]);

export const BRUSHES = /** @type {[string,string][]} */ ([
  ["soft", "Weich (Mitte stärker, Rand sanft)"],
  ["spike", "Spitz (wie ein Gipfel)"],
  ["round", "Rund (wie eine Kuppel)"],
  ["plateau", "Plateau (flach oben, kurzer Rand)"],
  ["hard", "Hart (überall gleich stark)"],
]);

/**
 * Pinselform: wie stark wirkt der Pinsel im Abstand d vom Mittelpunkt (1 = voll, 0 = gar nicht).
 * @param {number} d @param {number} R @param {string} brush
 */
export function brushFalloff(d, R, brush) {
  const q = Math.min(1, d / (R + 0.5));
  switch (brush) {
    case "hard":
      return 1;
    case "spike":
      return (1 - q) ** 2;
    case "round":
      return Math.sqrt(Math.max(0, 1 - q * q));
    case "plateau":
      return q < 0.6 ? 1 : Math.max(0, Math.cos(((q - 0.6) / 0.4) * (Math.PI / 2)));
    default:
      return Math.max(0, Math.cos(q * (Math.PI / 2)));
  }
}

/** Stempel (ein Klick): Form über Zackigkeit, Drehung und Streckung einstellbar. */
export const STAMP_MODES = ["mountain", "crater", "volcano", "mesa", "island", "canyon", "dune", "snowpeak", "cliff", "rockarch", "cave", "glacier", "iceberg", "hoodoos"];

/**
 * Längsachse eines Stempels: Blickrichtung (waagerecht), um `rot` Grad gedreht.
 * @param {{x:number, z:number}} vd Blickrichtung @param {number} rot Grad
 */
export function stampAxis(vd, rot) {
  const vl = Math.hypot(vd.x, vd.z) || 1;
  const fx = vd.x / vl;
  const fz = vd.z / vl;
  const a = (rot * Math.PI) / 180;
  return { ax: fx * Math.cos(a) - fz * Math.sin(a), az: fx * Math.sin(a) + fz * Math.cos(a) };
}

/** Natürliche Bodenblöcke, die das Biom-Malen umfärben darf (Bauwerke bleiben unberührt). */
export const NATURAL =
  /^minecraft:(grass_block|grass|dirt|coarse_dirt|grass_path|podzol|mycelium|dirt_with_roots|stone|andesite|diorite|granite|tuff|calcite|deepslate|sand|red_sand|gravel|snow|clay|mud|moss_block|cobblestone|mossy_cobblestone|sandstone|red_sandstone|hardened_clay|\w+_terracotta)$/;

/**
 * Passende Oberfläche für eine Spalte (Biom-Malen).
 * @param {number} slope größter Höhenunterschied zu den Nachbarn
 * @param {boolean} wet Wasser in der Nähe
 * @param {number} y neue Höhe der Oberfläche
 * @param {number} snowY Schneegrenze
 * @param {number} x @param {number} z
 * @returns {{top:string, sub:string}}
 */
export function surfaceFor(slope, wet, y, snowY, x, z) {
  const rnd = ((x * 73856093) ^ (z * 19349663)) >>> 0;
  if (y >= snowY) return { top: slope >= 6 ? "minecraft:stone" : "minecraft:snow", sub: "minecraft:stone" };
  if (slope >= 3) return { top: rnd % 4 === 0 ? "minecraft:andesite" : "minecraft:stone", sub: "minecraft:stone" };
  if (wet) return { top: "minecraft:sand", sub: "minecraft:sand" };
  if (slope === 2 && rnd % 3 === 0) return { top: "minecraft:gravel", sub: "minecraft:dirt" };
  return { top: "minecraft:grass_block", sub: "minecraft:dirt" };
}

/** Richtung zur höheren Nachbarspalte -> weirdo_direction (0 Ost, 1 West, 2 Süd, 3 Nord) */
export const STAIR_DIRS = /** @type {[number, number, number][]} */ ([
  [1, 0, 0],
  [-1, 0, 1],
  [0, 1, 2],
  [0, -1, 3],
]);

const STAIR_MAP = /** @type {Record<string,string>} */ ({
  "minecraft:stone": "minecraft:normal_stone_stairs",
  "minecraft:cobblestone": "minecraft:stone_stairs",
  "minecraft:mossy_cobblestone": "minecraft:mossy_cobblestone_stairs",
  "minecraft:sandstone": "minecraft:sandstone_stairs",
  "minecraft:red_sandstone": "minecraft:red_sandstone_stairs",
  "minecraft:andesite": "minecraft:andesite_stairs",
  "minecraft:diorite": "minecraft:diorite_stairs",
  "minecraft:granite": "minecraft:granite_stairs",
  "minecraft:deepslate": "minecraft:cobbled_deepslate_stairs",
  "minecraft:cobbled_deepslate": "minecraft:cobbled_deepslate_stairs",
  "minecraft:stone_bricks": "minecraft:stone_brick_stairs",
  "minecraft:bricks": "minecraft:brick_stairs",
  "minecraft:oak_planks": "minecraft:oak_stairs",
  "minecraft:spruce_planks": "minecraft:spruce_stairs",
  "minecraft:blackstone": "minecraft:blackstone_stairs",
  "minecraft:mud_bricks": "minecraft:mud_brick_stairs",
});

/** Passende Treppe zum Material der höheren Stufe (Gras/Erde -> Bruchstein-Treppe). @param {string} id */
export function stairFor(id) {
  // In Bedrock heißt die Bruchsteintreppe „stone_stairs“
  return STAIR_MAP[id] ?? "minecraft:stone_stairs";
}

/** Passende Stufe (Platte) zur Treppe. @param {string} stair */
function slabFor(stair) {
  return stair === "minecraft:stone_stairs" ? "minecraft:cobblestone_slab" : stair.replace(/_stairs$/, "_slab");
}

const NOT_GROUND = /(leaves|log|wood|mushroom_block|vine|bamboo|cactus)/;

/**
 * Oberste Boden-Höhe einer Spalte suchen.
 * @param {import("../core/edit.js").EditSession} es
 * @param {number} x @param {number} z @param {number} from @param {number} range
 */
export function groundY(es, x, z, from, range) {
  for (let y = from; y >= from - range; y--) {
    const id = es.id(x, y, z);
    if (id && isSolidId(id) && !NOT_GROUND.test(id)) return y;
  }
  return null;
}

/**
 * Wasserfall: schmale Rinne von der getroffenen Stelle bis zur Oberkante in die Wand schneiden,
 * oben eine Wasserquelle setzen und unten ein kleines Becken ausheben.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {{radius:number, strength:number}} c
 */
function waterfall(ses, t, c) {
  const n = t.normal;
  if (n.y !== 0) return err(ses.player, "Für den Wasserfall auf eine senkrechte Felswand zielen (nicht auf Boden/Decke).");
  const W = BlockPermutation.resolve("minecraft:water");
  const pool = Math.max(1, Math.min(4, Math.round(c.radius / 2)));
  runEdit(ses.player, { label: "Wasserfall" }, function* (es) {
    const A = air();
    const p = t.pos;
    // Oberkante der Wand suchen (max. 64 Blöcke nach oben)
    let top = p.y;
    while (top < p.y + 64) {
      const above = es.id(p.x, top + 1, p.z);
      if (!above || !isSolidId(above)) break;
      top++;
    }
    // Rinne: 1 breit, 2 tief, von der Trefferhöhe bis zur Oberkante
    for (let y = p.y; y <= top; y++) {
      for (let d = 0; d <= 1; d++) es.set(p.x - n.x * d, y, p.z - n.z * d, A);
    }
    yield;
    // Quelle oben in der Rinne – das Wasser fließt die Wand hinunter
    es.set(p.x - n.x, top, p.z - n.z, W);
    // Becken vor der Wand am Boden
    const fx = p.x + n.x * (pool + 1);
    const fz = p.z + n.z * (pool + 1);
    let gy = p.y;
    while (gy > p.y - 64) {
      const id = es.id(fx, gy, fz);
      if (id && isSolidId(id)) break;
      gy--;
    }
    for (let dx = -pool; dx <= pool; dx++)
      for (let dz = -pool; dz <= pool; dz++) {
        if (dx * dx + dz * dz > pool * pool + pool) continue;
        for (let dy = 0; dy < 2; dy++) {
          const id = es.id(fx + dx, gy - dy, fz + dz);
          if (id && isSolidId(id)) es.set(fx + dx, gy - dy, fz + dz, W);
        }
      }
  });
}

/**
 * Regen-Erosion: Tropfen laufen den steilsten Weg bergab, tragen dabei Boden ab und lagern ihn in Senken ab.
 * Ergebnis: neue Höhe je Spalte (nur geänderte Spalten).
 * @param {(x:number, z:number) => number|null} H Höhenkarte
 * @param {number} cx @param {number} cz @param {number} R @param {number} strength
 * @param {() => number} [rand]
 */
export function rainErosion(H, cx, cz, R, strength, rand = Math.random) {
  /** @type {Map<string, number>} */
  const cur = new Map();
  const get = (/** @type {number} */ x, /** @type {number} */ z) => {
    const k = x + "," + z;
    if (cur.has(k)) return /** @type {number} */ (cur.get(k));
    return H(x, z);
  };
  const inside = (/** @type {number} */ x, /** @type {number} */ z) => (x - cx) ** 2 + (z - cz) ** 2 <= (R + 0.5) ** 2;
  const drops = Math.round(R * R * 0.6 * strength);
  const cap = Math.max(1, Math.ceil(strength / 2));
  for (let i = 0; i < drops; i++) {
    let x = cx + Math.round((rand() * 2 - 1) * R);
    let z = cz + Math.round((rand() * 2 - 1) * R);
    if (!inside(x, z)) continue;
    let load = 0;
    for (let step = 0; step < R * 3; step++) {
      const h = get(x, z);
      if (h === null) break;
      let bx = 0;
      let bz = 0;
      let bh = h;
      for (let ax = -1; ax <= 1; ax++)
        for (let az = -1; az <= 1; az++) {
          if (!ax && !az) continue;
          const nh = get(x + ax, z + az);
          if (nh !== null && nh < bh) {
            bh = nh;
            bx = ax;
            bz = az;
          }
        }
      if (bh >= h) {
        // Senke: mitgenommenen Boden ablagern
        if (load > 0) cur.set(x + "," + z, h + 1);
        break;
      }
      if (!inside(x + bx, z + bz)) break;
      // Nur an Hängen abtragen (mind. 1 Block Gefälle), nie tiefer als der nächste Schritt
      if (load < cap && h - 1 >= bh) {
        cur.set(x + "," + z, h - 1);
        load++;
      }
      x += bx;
      z += bz;
    }
  }
  /** @type {Map<string, number>} */
  const out = new Map();
  for (const [k, v] of cur) {
    const [x, z] = k.split(",").map(Number);
    if (H(x, z) !== v) out.set(k, v);
  }
  return out;
}

/** Felsblöcke gemischt (Stein, Andesit, Bruchstein) – fest pro Position. @param {number} x @param {number} y @param {number} z */
function rockId(x, y, z) {
  const h = ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0;
  return h % 7 === 0 ? "minecraft:cobblestone" : h % 4 === 0 ? "minecraft:andesite" : "minecraft:stone";
}

/** @type {Map<string, BlockPermutation>} */
const permCache = new Map();
/** @param {string} id */
function permOf(id) {
  let p = permCache.get(id);
  if (!p) {
    p = BlockPermutation.resolve(id);
    permCache.set(id, p);
  }
  return p;
}

/**
 * Felsbogen: halber Ring aus Fels, steht senkrecht entlang der Längsachse; die Füße reichen bis zum Boden.
 * Radius = halbe Spannweite, Stärke = Dicke, Zackigkeit = raue Kanten.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function rockArch(ses, t, c) {
  const { ax, az } = stampAxis(ses.player.getViewDirection(), c.rot ?? 0);
  const R = Math.max(2, c.radius);
  const r = Math.max(1, Math.round(c.strength * 0.7));
  const base = t.pos;
  runEdit(ses.player, { label: "Felsbogen", symmetry: true }, function* (es) {
    /** @type {Map<string, number>} unterste gesetzte Höhe je Spalte (für die Füße) */
    const feet = new Map();
    const span = R + r + 1;
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const u = dx * ax + dz * az;
        const w = -dx * az + dz * ax;
        if (Math.abs(w) > r + 1) continue;
        for (let y = 0; y <= R + r + 1; y++) {
          const x = base.x + dx;
          const z = base.z + dz;
          const rough = c.jag ? fbm(x / 3 + 11.3, (base.y + y) / 3, z / 3, 2) * c.jag * 0.12 : 0;
          const q = Math.hypot(u, y) - R;
          if (q * q + w * w > (r + 0.5 + rough) ** 2) continue;
          es.set(x, base.y + 1 + y, z, permOf(rockId(x, base.y + y, z)));
          if (y <= 1) feet.set(x + "," + z, base.y + 1 + y);
        }
      }
      yield;
    }
    // Füße bis zum Boden verlängern
    for (const [k, y0] of feet) {
      const [x, z] = k.split(",").map(Number);
      for (let y = y0 - 1; y > y0 - 40; y--) {
        const id = es.id(x, y, z);
        if (id && isSolidId(id)) break;
        es.set(x, y, z, permOf(rockId(x, y, z)));
      }
    }
  });
}

/**
 * Eisberg: auf eine Wasserfläche zielen (oder auf den Grund darunter). Über Wasser ein zerklüfteter Eisgipfel mit
 * Schnee oben, unter Wasser der größere Teil des Eisbergs. Radius = Breite, Stärke = Höhe über Wasser.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function iceberg(ses, t, c) {
  const p = t.pos;
  runEdit(ses.player, { label: "Eisberg", symmetry: true }, function* (es) {
    // Wasserspiegel über dem Ziel suchen
    let wl = null;
    for (let y = p.y; y <= p.y + 40; y++) {
      const id = es.id(p.x, y, p.z);
      if (id.includes("water")) wl = y;
      else if (wl !== null) break;
    }
    if (wl === null) return err(ses.player, "Für den Eisberg auf eine Wasserfläche zielen.");
    const R = Math.max(2, c.radius);
    const Ha = Math.max(2, c.strength * 2);
    const Db = Math.min(Ha * 2, 30);
    const PI = permOf("minecraft:packed_ice");
    const BI = permOf("minecraft:blue_ice");
    const SN = permOf("minecraft:snow");
    for (let dy = -Db; dy <= Ha; dy++) {
      const y = wl + dy;
      const k = dy >= 0 ? Math.pow(Math.max(0, 1 - dy / (Ha + 0.5)), 0.7) : Math.pow(Math.max(0, 1 - -dy / (Db + 0.5)), 0.5);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = p.x + dx;
          const z = p.z + dz;
          const wob = 1 + fbm(x / 4 + 5.1, y / 4, z / 4, 2) * 0.5 * (c.jag ? c.jag / 3 : 1);
          if (Math.hypot(dx, dz) > R * k * wob + 0.3) continue;
          const id = es.id(x, y, z);
          if (id && isSolidId(id) && !id.includes("ice") && id !== "minecraft:snow") continue;
          const topHere = Math.hypot(dx, dz) > R * Math.pow(Math.max(0, 1 - (dy + 1) / (Ha + 0.5)), 0.7) * wob + 0.3;
          es.set(x, y, z, dy >= 0 && topHere ? SN : dy < -2 && hash01(x, z, y) < 0.3 ? BI : PI);
        }
      yield;
    }
  });
}

/**
 * Sumpf: Fläche im Radius wird zu flachen Wasserläufen und Schlamminseln auf Höhe des Blickziels.
 * Dazu Seerosen, Seegras, Mangrovenwurzeln im Wasser und Schilf (Zuckerrohr) und Gras am Ufer.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function swamp(ses, t, c) {
  const ctr = t.pos;
  const R = Math.max(3, c.radius);
  const wl = ctr.y;
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Sumpf", symmetry: true }, function* (es) {
    /** @type {Map<string, {g:number, wet:boolean, deep:boolean, high:boolean}>} */
    const cols = new Map();
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > R + 0.5) continue;
        const x = ctr.x + dx;
        const z = ctr.z + dz;
        const g = groundY(es, x, z, wl + 16, 40);
        if (g === null || !NATURAL.test(es.id(x, g, z))) continue;
        const n = fbm(x / 6 + seed, 0.3, z / 6, 2) + Math.pow(d / (R + 0.5), 3) * 0.8;
        cols.set(x + "," + z, { g, wet: n < 0.08, deep: n < -0.2, high: n > 0.35 });
      }
    yield;
    const P = permOf;
    const W = P("minecraft:water");
    const A = air();
    const near = (/** @type {number} */ x, /** @type {number} */ z) =>
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => cols.get(x + ox + "," + (z + oz))?.wet);
    let n = 0;
    for (const [k, col] of cols) {
      const [x, z] = k.split(",").map(Number);
      const r = hash01(x, z, seed);
      for (let y = col.g; y > wl + 1; y--) es.set(x, y, z, A);
      if (col.wet) {
        const bottom = wl - (col.deep ? 2 : 1);
        for (let y = Math.min(col.g, bottom); y < bottom; y++) es.set(x, y, z, P("minecraft:dirt"));
        es.set(x, bottom, z, P("minecraft:mud"));
        for (let y = bottom + 1; y <= wl; y++) es.set(x, y, z, W);
        es.set(x, wl + 1, z, A);
        if (r < 0.06 && near(x, z)) {
          for (let y = bottom + 1; y <= wl + 1; y++) es.set(x, y, z, P("minecraft:mangrove_roots"));
        } else if (r < 0.2) es.set(x, wl + 1, z, P("minecraft:waterlily"));
        else if (r < 0.32 && wl - bottom >= 2) es.set(x, bottom + 1, z, P("minecraft:seagrass"));
      } else {
        const top = col.high ? wl + 1 : wl;
        for (let y = Math.min(col.g, top); y < top; y++) es.set(x, y, z, P("minecraft:dirt"));
        es.set(x, top, z, P(col.high || r > 0.45 ? "minecraft:grass_block" : "minecraft:mud"));
        if (top === wl + 1) es.set(x, wl + 1, z, P("minecraft:grass_block"));
        const above = top + 1;
        if (near(x, z) && r < 0.18) {
          const h = 1 + Math.floor(hash01(z, x, seed) * 3);
          for (let i = 0; i < h; i++) es.set(x, above + i, z, P("minecraft:reeds"));
        } else if (r > 0.6 && r < 0.8) es.set(x, above, z, P("minecraft:short_grass"));
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Oase: in der Mitte ein runder See (bis 3 tief, Sandgrund, Seerosen, Seegras), rundherum ein grünes Ufer mit Gras,
 * Farn, Schilf am Wasser und ein paar Palmen; nach außen geht es sanft in den Sand bzw. den alten Boden über.
 * Wasserspiegel = Höhe des Blickziels, Radius = Größe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function oasis(ses, t, c) {
  const ctr = t.pos;
  const R = Math.max(5, c.radius);
  const wl = ctr.y;
  const seed = Math.floor(Math.random() * 100000);
  const pondR = R * 0.45;
  const greenR = R * 0.78;
  runEdit(ses.player, { label: "Oase", symmetry: true }, function* (es) {
    const P = permOf;
    const W = P("minecraft:water");
    const A = air();
    const SAND = P("minecraft:sand");
    /** @type {Map<string, {g:number, d:number, wet:boolean, top:number, green:boolean}>} */
    const cols = new Map();
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        // leicht unregelmäßiger Rand
        const wob = 1 + fbm((ctr.x + dx) / 5 + seed, 0.7, (ctr.z + dz) / 5, 2) * 0.12;
        const d = Math.hypot(dx, dz) * wob;
        if (d > R + 0.5) continue;
        const x = ctr.x + dx;
        const z = ctr.z + dz;
        const g = groundY(es, x, z, wl + 16, 40);
        if (g === null || !NATURAL.test(es.id(x, g, z))) continue;
        const wet = d < pondR;
        const f = wet ? 0 : Math.pow(Math.min(1, (d - pondR) / (R - pondR)), 1.5);
        const top = wet ? wl : Math.round(wl + 1 + (g - wl - 1) * f);
        cols.set(x + "," + z, { g, d, wet, top, green: !wet && d < greenR + (hash01(x, z, seed) - 0.5) * 1.5 });
      }
    yield;
    const near = (/** @type {number} */ x, /** @type {number} */ z) =>
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => cols.get(x + ox + "," + (z + oz))?.wet);
    /** @type {{x:number, z:number, y:number}[]} */
    const spots = [];
    let n = 0;
    for (const [k, col] of cols) {
      const [x, z] = k.split(",").map(Number);
      const r = hash01(x, z, seed + 1);
      for (let y = Math.max(col.g, col.top + 2); y > col.top; y--) es.set(x, y, z, A);
      if (col.wet) {
        const depth = 1 + Math.round(2 * (1 - col.d / pondR));
        const bottom = wl - depth;
        for (let y = Math.min(col.g, bottom); y < bottom; y++) es.set(x, y, z, SAND);
        es.set(x, bottom, z, SAND);
        for (let y = bottom + 1; y <= wl; y++) es.set(x, y, z, W);
        if (r < 0.1) es.set(x, wl + 1, z, P("minecraft:waterlily"));
        else if (r < 0.3 && depth >= 2) es.set(x, bottom + 1, z, P("minecraft:seagrass"));
      } else {
        for (let y = Math.min(col.g, col.top - 3); y < col.top; y++) es.set(x, y, z, col.green ? P("minecraft:dirt") : SAND);
        es.set(x, col.top, z, col.green ? P("minecraft:grass_block") : SAND);
        const above = col.top + 1;
        if (col.green) {
          if (near(x, z) && col.top === wl + 1 && r < 0.35) {
            // Schilf (Zuckerrohr) direkt am Wasser
            const h = 1 + Math.floor(hash01(z, x, seed) * 3);
            for (let i = 0; i < h; i++) es.set(x, above + i, z, P("minecraft:reeds"));
          } else if (r < 0.12) spots.push({ x, z, y: above });
          else if (r < 0.45) es.set(x, above, z, P(r < 0.3 ? "minecraft:short_grass" : "minecraft:fern"));
        } else if (r > 0.97) es.set(x, above, z, P("minecraft:deadbush"));
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Palmen: einige Stellen am grünen Ufer, mit Abstand
    const want = Math.max(2, Math.round(R / 3));
    /** @type {{x:number, z:number}[]} */
    const palms = [];
    spots.sort((a, b) => hash01(a.x, a.z, seed + 9) - hash01(b.x, b.z, seed + 9));
    for (const s of spots) {
      if (palms.length >= want) break;
      if (!palms.every((p) => Math.abs(p.x - s.x) + Math.abs(p.z - s.z) >= 4)) continue;
      growPalm(es, s.x, s.y, s.z, hash01(s.z, s.x, seed));
      palms.push(s);
      yield;
    }
  });
}

/**
 * Palme: schlanker Stamm (Tropenholz), oben ein Blätterstern mit herabhängenden Wedeln.
 * @param {import("../core/edit.js").EditSession} es
 * @param {number} x @param {number} y Boden + 1 @param {number} z @param {number} r Zufall 0..1
 */
export function growPalm(es, x, y, z, r) {
  const log = permOf("minecraft:jungle_log");
  const leaves = BlockPermutation.resolve("minecraft:jungle_leaves", { persistent_bit: true });
  const H = 5 + Math.floor(r * 3);
  // leicht schräger Stamm: ab der Hälfte einen Block zur Seite
  const [lx, lz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r * 4) % 4];
  let cx = x;
  let cz = z;
  for (let i = 0; i < H; i++) {
    if (i === Math.ceil(H / 2) && r > 0.4) {
      cx += lx;
      cz += lz;
    }
    es.set(cx, y + i, cz, log);
  }
  const top = y + H;
  const leaf = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => {
    const id = es.id(a, b, c);
    if (!id || !isSolidId(id)) es.set(a, b, c, leaves);
  };
  leaf(cx, top, cz);
  for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const diag = ox && oz;
    const len = diag ? 2 : 3;
    for (let i = 1; i <= len; i++) leaf(cx + ox * i, top - (i === len ? 1 : 0), cz + oz * i);
    if (!diag) leaf(cx + ox * (len + 1), top - 2, cz + oz * (len + 1));
  }
}

/** Blumen je Höhenlage: Tal, Wiese, Bergwiese. */
export const FLOWER_SETS = {
  low: ["minecraft:poppy", "minecraft:dandelion", "minecraft:red_tulip", "minecraft:orange_tulip", "minecraft:blue_orchid"],
  mid: ["minecraft:oxeye_daisy", "minecraft:dandelion", "minecraft:poppy", "minecraft:pink_tulip", "minecraft:white_tulip", "minecraft:allium"],
  high: ["minecraft:cornflower", "minecraft:azure_bluet", "minecraft:oxeye_daisy", "minecraft:lily_of_the_valley"],
};

/**
 * Blumenwiese-Pinsel: setzt auf freie Grasblöcke im Radius Blumen in natürlichen Gruppen (jede Gruppe eine Sorte),
 * dazwischen Gras. Die Sorten richten sich nach der Höhe (Tal, Wiese, Bergwiese nahe der Schneegrenze).
 * Dichte = Stärke.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function flowers(ses, t, c) {
  const ctr = t.pos;
  const R = c.radius;
  const dens = Math.max(1, c.strength) / 10;
  runEdit(ses.player, { label: "Blumenwiese", stroke: strokeId(ses, "terrain"), symmetry: true }, function* (es) {
    const SG = permOf("minecraft:short_grass");
    let n = 0;
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        if (dx * dx + dz * dz > (R + 0.5) ** 2) continue;
        const x = ctr.x + dx;
        const z = ctr.z + dz;
        const g = groundY(es, x, z, ctr.y + 12, 32);
        if (g === null || es.id(x, g, z) !== "minecraft:grass_block" || es.id(x, g + 1, z) !== "minecraft:air") continue;
        const r = hash01(x, z, 4242);
        if (r > dens) continue;
        const set = g >= c.snowY - 30 ? FLOWER_SETS.high : g <= 64 ? FLOWER_SETS.low : FLOWER_SETS.mid;
        // Gruppen: Rauschen wählt die Sorte, sodass Nachbarn meist dieselbe Blume bekommen
        const k = Math.floor((fbm(x / 6 + 9.1, 0.4, z / 6 + 2.7, 2) + 1) * 0.5 * set.length * 1.6) % set.length;
        es.set(x, g + 1, z, r < dens * 0.6 ? permOf(set[(k + set.length) % set.length]) : SG);
        if (++n % 64 === 0) yield;
      }
      yield;
    }
  });
}

/** Schichtfolge der Badlands (von unten nach oben, wiederholt sich). */
export const MESA_BANDS = [
  "minecraft:orange_terracotta",
  "minecraft:orange_terracotta",
  "minecraft:red_terracotta",
  "minecraft:white_terracotta",
  "minecraft:orange_terracotta",
  "minecraft:brown_terracotta",
  "minecraft:yellow_terracotta",
  "minecraft:orange_terracotta",
  "minecraft:light_gray_terracotta",
  "minecraft:red_terracotta",
  "minecraft:red_terracotta",
  "minecraft:orange_terracotta",
];

/**
 * Badlands-Pinsel: freiliegende Hänge im Radius in waagerechte Terrakotta-Schichten färben (leicht gewellt),
 * flache Oberseiten werden roter Sand. Nur natürlicher Boden wird verändert.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function badlands(ses, t, c) {
  const ctr = t.pos;
  const R = c.radius;
  runEdit(ses.player, { label: "Badlands", stroke: strokeId(ses, "terrain"), symmetry: true }, function* (es) {
    /** @type {Map<string, number|null>} */
    const hm = new Map();
    const H = (/** @type {number} */ x, /** @type {number} */ z) => {
      const k = x + "," + z;
      if (!hm.has(k)) hm.set(k, groundY(es, x, z, ctr.y + 48, 96));
      return hm.get(k) ?? null;
    };
    const RS = permOf("minecraft:red_sand");
    let n = 0;
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        if (dx * dx + dz * dz > (R + 0.5) ** 2) continue;
        const x = ctr.x + dx;
        const z = ctr.z + dz;
        const g = H(x, z);
        if (g === null) continue;
        let low = g;
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nh = H(x + ox, z + oz);
          if (nh !== null) low = Math.min(low, nh);
        }
        const wave = Math.round(fbm(x / 18 + 3.7, 0.5, z / 18 + 1.3, 2) * 2);
        for (let y = g; y >= Math.min(g, low + 1) - 1 && y > g - 48; y--) {
          const id = es.id(x, y, z);
          if (!NATURAL.test(id)) break;
          const flatTop = y === g && low >= g - 1;
          const band = MESA_BANDS[(((y + wave) % MESA_BANDS.length) + MESA_BANDS.length) % MESA_BANDS.length];
          es.set(x, y, z, flatTop ? RS : permOf(band));
        }
        if (++n % 64 === 0) yield;
      }
      yield;
    }
  });
}

/**
 * Felsnadeln (Hoodoos): mehrere schlanke Steinsäulen im Radius, unten etwas breiter, oben schmal mit breiterem
 * Deckstein. Auf Sand aus Sandstein in Schichten, sonst aus Stein/Andesit. Anzahl & Höhe = Stärke.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function hoodoos(ses, t, c) {
  const ctr = t.pos;
  const R = Math.max(3, c.radius);
  const count = Math.max(1, Math.round(c.strength * 1.5));
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Felsnadeln", symmetry: true }, function* (es) {
    /** @type {{x:number, z:number}[]} */
    const placed = [];
    for (let i = 0; i < count * 4 && placed.length < count; i++) {
      const a = hash01(i, 1, seed) * Math.PI * 2;
      const d = Math.sqrt(hash01(i, 2, seed)) * R;
      const x = Math.round(ctr.x + Math.cos(a) * d);
      const z = Math.round(ctr.z + Math.sin(a) * d);
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
      const g = groundY(es, x, z, ctr.y + 16, 40);
      if (g === null) continue;
      placed.push({ x, z });
      const sandy = /sand|terracotta/.test(es.id(x, g, z));
      const H = 4 + Math.floor(hash01(i, 3, seed) * (2 + c.strength * 2.5));
      const layer = (/** @type {number} */ y) =>
        sandy
          ? permOf(["minecraft:sandstone", "minecraft:red_sandstone", "minecraft:sandstone", "minecraft:smooth_sandstone"][Math.floor(y / 2) % 4])
          : permOf(rockId(x, y, z));
      for (let k = 1; k <= H; k++) {
        const f = k / H;
        const r = f < 0.25 ? 1.5 : f < 0.8 ? 1 : 0.6;
        for (let dx = -2; dx <= 2; dx++)
          for (let dz = -2; dz <= 2; dz++) if (Math.hypot(dx, dz) <= r + 0.2) es.set(x + dx, g + k, z + dz, layer(g + k));
      }
      // Deckstein
      const cap = permOf(sandy ? "minecraft:red_sandstone" : "minecraft:cobblestone");
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.hypot(dx, dz) <= 1.6) es.set(x + dx, g + H + 1, z + dz, cap);
      yield;
    }
  });
}

/**
 * Höhleneingang: Stollen in Blickrichtung in den Hang graben, leicht abfallend, mit rauen Wänden.
 * Radius = Länge/Breite, Stärke = Höhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function cave(ses, t, c) {
  const { ax, az } = stampAxis(ses.player.getViewDirection(), c.rot ?? 0);
  const len = Math.max(4, Math.round(c.radius * 2 * Math.max(1, (c.stretch ?? 10) / 10)));
  const wide = Math.max(1.5, c.radius * 0.35);
  const high = Math.max(2, 1 + c.strength * 0.8);
  const start = t.face === "Up" ? v(t.pos.x, t.pos.y + 1, t.pos.z) : t.adjacent;
  runEdit(ses.player, { label: "Höhleneingang", symmetry: true }, function* (es) {
    const A = air();
    for (let i = 0; i <= len; i++) {
      // Eingang etwas größer, nach hinten schmaler und abfallend
      const k = i / len;
      const mouth = i < 3 ? 1.25 : 1;
      const cx = start.x + ax * i;
      const cz = start.z + az * i;
      const cy = start.y - i * 0.25;
      const ww = wide * mouth * (1 - 0.3 * k);
      const hh = high * mouth * (1 - 0.25 * k);
      const reach = Math.ceil(Math.max(ww, hh)) + 1;
      for (let a = -reach; a <= reach; a++)
        for (let y = -1; y <= reach; y++) {
          const x = Math.round(cx - az * a);
          const z = Math.round(cz + ax * a);
          const yy = Math.round(cy + y);
          const rough = c.jag ? fbm(x / 3 + 7.1, yy / 3, z / 3, 2) * c.jag * 0.08 : 0;
          // Querschnitt: unten flach, oben gewölbt
          const ey = y < 0 ? 0 : y / hh;
          if ((a / ww) ** 2 + ey ** 2 > 1 + rough) continue;
          const id = es.id(x, yy, z);
          if (id && isSolidId(id)) es.set(x, yy, z, A);
        }
      yield;
    }
  });
}

/**
 * Hügelkette entlang der Pfad-Punkte: Kamm folgt der Kurve, Enden laufen flach aus.
 * Radius = Breite, Stärke = Höhe, Zackigkeit = unregelmäßige Gipfel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
export function ridge(ses, c) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – die Hügelkette folgt ihnen.");
  const samples = samplePath(ses.pathPoints, true);
  const acc = [0];
  for (let i = 1; i < samples.length; i++) acc.push(acc[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = acc[acc.length - 1] || 1;
  const R = Math.max(2, c.radius);
  const peak = c.strength * 4;
  runEdit(ses.player, { label: "Hügelkette", symmetry: true }, function* (es) {
    /** @type {Map<string, number>} gewünschte Erhöhung je Spalte */
    const lift = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const along = acc[i] / total;
      const taper = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, along))), 0.5);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x + 0.5 - (s.x + 0.5), z + 0.5 - (s.z + 0.5));
          if (d > R + 0.5) continue;
          const f = Math.max(0, 1 - d / (R + 0.5));
          let hgt = peak * taper * Math.pow(f, 1.3);
          if (c.jag) hgt *= Math.max(0, 1 + fbm(x / 7 + 3.3, 0.4, z / 7 + 9.1, 3) * c.jag * 0.12);
          const k = x + "," + z;
          if (hgt > (lift.get(k) ?? 0)) lift.set(k, hgt);
        }
      if (i % 8 === 0) yield;
    }
    // Boden suchen und Spalten anheben
    const top = Math.round(Math.max(...samples.map((p) => p.y))) + 24;
    /** @type {Map<string, number>} */
    const ground = new Map();
    for (const k of lift.keys()) {
      const [x, z] = k.split(",").map(Number);
      const g = groundY(es, x, z, top, 64);
      if (g !== null) ground.set(k, g);
    }
    yield;
    let n = 0;
    for (const [k, l] of lift) {
      const add = Math.round(l);
      const g = ground.get(k);
      if (!add || g === undefined) continue;
      const [x, z] = k.split(",").map(Number);
      const target = g + add;
      let topId = es.id(x, g, z);
      let sub = "minecraft:dirt";
      if (c.biome && NATURAL.test(topId)) {
        let slope = 0;
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nk = x + ox + "," + (z + oz);
          const ng = ground.get(nk);
          if (ng !== undefined) slope = Math.max(slope, Math.abs(ng + Math.round(lift.get(nk) ?? 0) - target));
        }
        const sf = surfaceFor(slope, false, target, c.snowY, x, z);
        topId = sf.top;
        sub = sf.sub;
      }
      for (let y = g; y < target; y++) es.set(x, y, z, permOf(target - y <= 3 ? sub : "minecraft:stone"));
      es.set(x, target, z, permOf(topId));
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Wasserspiegel einer Mulde finden. Spalten werden nach Bodenhöhe aufsteigend abgelaufen (wie steigendes Wasser).
 * Jedes Mal, wenn ein neuer, höherer Rand erreicht wird, ist der See bis zu diesem Rand dicht – das merken wir uns.
 * Wird die Fläche danach riesig (Wasser liefe ins Umland), gilt der zuletzt gemerkte Wasserspiegel.
 * Generator: gibt zwischendurch die Kontrolle ab (große Mulden über mehrere Ticks).
 * @param {(x:number, z:number) => number|null} H Bodenhöhe
 * @param {number} sx @param {number} sz Startspalte @param {number} limit max. Spalten
 * @returns {Generator<void, {level:number, cols:{x:number, z:number, h:number}[], partial:boolean} | {error:string}>}
 */
export function* findLakeGen(H, sx, sz, limit) {
  const h0 = H(sx, sz);
  if (h0 === null) return { error: "Kein Boden gefunden." };
  /** @type {{x:number, z:number, h:number}[]} Min-Heap nach Höhe */
  const heap = [];
  const push = (/** @type {{x:number, z:number, h:number}} */ e) => {
    heap.push(e);
    let i = heap.length - 1;
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (heap[q].h <= heap[i].h) break;
      [heap[q], heap[i]] = [heap[i], heap[q]];
      i = q;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = /** @type {{x:number, z:number, h:number}} */ (heap.pop());
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].h < heap[m].h) m = l;
        if (r < heap.length && heap[r].h < heap[m].h) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const seen = new Set([sx + "," + sz]);
  push({ x: sx, z: sz, h: h0 });
  let max = h0;
  let level = -Infinity;
  let wetCount = 0;
  /** @type {{x:number, z:number, h:number}[]} */
  const cols = [];
  let partial = false;
  while (heap.length) {
    const c = pop();
    if (c.h > max) {
      // Neuer höchster Rand: alles bisher Erreichte liegt tiefer und ist rundum eingefasst
      max = c.h;
      level = c.h;
      wetCount = cols.length;
    }
    cols.push(c);
    if (cols.length > limit) {
      // Nur „teilweise“, wenn es noch höhere Ränder gäbe (bei ebenem Umland ist der See bereits voll)
      partial = heap.some((e) => e.h > max);
      break;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + dx;
      const z = c.z + dz;
      const k = x + "," + z;
      if (seen.has(k)) continue;
      seen.add(k);
      const h = H(x, z);
      if (h !== null) push({ x, z, h });
    }
    if (cols.length % 128 === 0) yield;
  }
  const wet = cols.slice(0, wetCount).filter((c) => c.h < level);
  if (!wet.length) return { error: "Hier ist keine Mulde – auf eine tiefe Stelle zielen, die rundum höher eingefasst ist." };
  return { level, cols: wet, partial };
}

/** Wie findLakeGen, aber auf einmal (für Tests). @param {(x:number, z:number) => number|null} H @param {number} sx @param {number} sz @param {number} limit */
export function findLake(H, sx, sz, limit) {
  const g = findLakeGen(H, sx, sz, limit);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/**
 * See: Mulde am Blickziel bis zum Überlauf mit Wasser füllen, Grund unter Wasser wird Sand/Kies.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 */
function lake(ses, t) {
  const p = t.pos;
  runEdit(ses.player, { label: "See" }, function* (es) {
    /** @type {Map<string, number|null>} */
    const hm = new Map();
    const H = (/** @type {number} */ x, /** @type {number} */ z) => {
      const k = x + "," + z;
      if (!hm.has(k)) hm.set(k, groundY(es, x, z, p.y + 48, 96));
      return hm.get(k) ?? null;
    };
    const res = yield* findLakeGen(H, p.x, p.z, 8000);
    if ("error" in res) return err(ses.player, res.error);
    yield;
    const W = permOf("minecraft:water");
    let n = 0;
    for (const c of res.cols) {
      const top = es.id(c.x, c.h, c.z);
      if (NATURAL.test(top)) es.set(c.x, c.h, c.z, permOf(res.level - c.h > 3 ? "minecraft:gravel" : "minecraft:sand"));
      for (let y = c.h + 1; y <= res.level; y++) {
        const id = es.id(c.x, y, c.z);
        if (!id || !isSolidId(id)) es.set(c.x, y, c.z, W);
      }
      if (++n % 64 === 0) yield;
    }
    msg(
      ses.player,
      `See gefüllt: ${res.cols.length} Spalten, Wasserspiegel auf Höhe ${res.level}.` +
        (res.partial ? " §7(Sehr große Mulde oder ebenes Umland – zur Sicherheit nur so weit gefüllt, wie das Wasser sicher eingefasst ist.)" : "")
    );
  });
}

/**
 * Sechseck-Zelle (axiale Koordinaten) für eine Spalte.
 * @param {number} x @param {number} z @param {number} size
 */
function hexCell(x, z, size) {
  const q = ((2 / 3) * x) / size;
  const r = ((-1 / 3) * x + (Math.sqrt(3) / 3) * z) / size;
  let cx = Math.round(q);
  let cz = Math.round(r);
  const cy = Math.round(-q - r);
  const dx = Math.abs(cx - q);
  const dz = Math.abs(cz - r);
  const dy = Math.abs(cy + q + r);
  if (dx > dz && dx > dy) cx = -cz - cy;
  else if (dz > dy) cz = -cx - cy;
  return { q: cx, r: cz };
}

/**
 * Küste entlang der Pfad-Punkte: die Punkte sind die Uferlinie. Auf der Meeresseite wird das Wasser nach außen
 * tiefer (Sand, weiter draußen Kies), auf der Landseite entsteht ein flacher Sandstrand, eine Felsklippe oder
 * ein Strand mit Dünengürtel (Sandhügel mit Strandhafer).
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, side:string, style:string, cliff:number}} o
 */
export function coast(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der gewünschten Uferlinie setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const sea = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length) - 1;
  const W = Math.max(3, o.width);
  const DW = 8; // Breite des Dünengürtels hinter dem Strand
  const beach = o.style === "cliff" ? 2 : o.style === "dunes" ? 4 + DW : o.style === "basalt" ? 10 : 4; // Mangroven: 4 wie Strand
  const duneH = Math.max(2, Math.min(8, Math.ceil(o.cliff / 2)));
  const seed = Math.random() * 6.28;
  const sign = o.side === "left" ? -1 : 1;
  const xs = samples.map((p) => p.x);
  const zs = samples.map((p) => p.z);
  const min = v(Math.floor(Math.min(...xs)) - W - beach, 0, Math.floor(Math.min(...zs)) - W - beach);
  const max = v(Math.ceil(Math.max(...xs)) + W + beach, 0, Math.ceil(Math.max(...zs)) + W + beach);
  const mSeed = Math.floor(Math.random() * 100000);
  /** @type {Map<string, number>} Höhe je Basaltsäule */
  const basaltH = new Map();
  const basaltP = BlockPermutation.resolve("minecraft:basalt");
  runEdit(ses.player, { label: "Küste" }, function* (es) {
    const Wt = permOf("minecraft:water");
    const A = air();
    /** @type {[number, number][]} */
    const treeSpots = [];
    let n = 0;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        // Nächster Punkt auf der Uferlinie und Seite (Kreuzprodukt mit der Laufrichtung)
        let best = Infinity;
        let side = 0;
        for (let i = 0; i < samples.length - 1; i++) {
          const a = samples[i];
          const b = samples[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const L2 = dx * dx + dz * dz || 1;
          const tt = Math.max(0, Math.min(1, ((x + 0.5 - a.x - 0.5) * dx + (z + 0.5 - a.z - 0.5) * dz) / L2));
          const px = a.x + dx * tt;
          const pz = a.z + dz * tt;
          const d = Math.hypot(x - px, z - pz);
          if (d < best) {
            best = d;
            side = Math.sign(dx * (z - a.z) - dz * (x - a.x)) || 1;
          }
        }
        const s = best * side * sign; // > 0 = Meer, < 0 = Land
        if (s > W + 0.5 || s < -(beach + 0.5)) continue;
        const g = groundY(es, x, z, sea + 24, 48);
        if (g === null) continue;
        const top = es.id(x, g, z);
        if (o.style === "basalt") {
          // Basaltküste: sechseckige Säulen, die zum Meer hin stufig abfallen und als Trittsteine ins Wasser reichen
          const cell = hexCell(x, z, 1.6);
          const ck = cell.q + "," + cell.r;
          let ch = basaltH.get(ck);
          if (ch === undefined) {
            const j = hash01(cell.q, cell.r, mSeed + 5);
            if (s < 0) ch = Math.min(sea + 8, sea + 1 + Math.floor(-s / 1.6) + (j < 0.3 ? 1 : 0));
            else ch = s < W * 0.55 && j < 0.55 ? sea + 1 - Math.floor(s / 1.5) - (j < 0.2 ? 1 : 0) : -Infinity;
            basaltH.set(ck, ch);
          }
          // Fugen zwischen den Säulen eine Stufe tiefer
          const n1 = hexCell(x + 1, z, 1.6);
          const n2 = hexCell(x, z + 1, 1.6);
          const seam = (n1.q !== cell.q || n1.r !== cell.r || n2.q !== cell.q || n2.r !== cell.r) && ch > sea + 1;
          const bedS = Math.min(g, sea - 1 - Math.min(5, Math.floor(Math.max(0, s) / 2)));
          if (ch === -Infinity) {
            // offenes Wasser
            for (let y = Math.max(g, sea) + 2; y > sea; y--) es.set(x, y, z, A);
            for (let y = bedS + 1; y <= sea; y++) es.set(x, y, z, Wt);
            if (bedS < g || NATURAL.test(es.id(x, bedS, z) ?? "")) es.set(x, bedS, z, permOf("minecraft:gravel"));
          } else {
            const h = seam ? ch - 1 : ch;
            const from = Math.min(g, bedS);
            for (let y = from; y <= h; y++) es.set(x, y, z, basaltP);
            if (h >= from) es.set(x, h, z, permOf(hash01(x, z, mSeed + 6) < 0.7 ? "minecraft:polished_basalt" : "minecraft:smooth_basalt"));
            for (let y = h + 1; y <= sea; y++) es.set(x, y, z, Wt); // untergetauchte Säulen
            for (let y = Math.max(h, sea) + 1; y <= Math.max(g, sea) + 2; y++) es.set(x, y, z, A);
          }
        } else if (o.style === "mangrove" && s >= -4) {
          // Mangrovenküste: flaches Schlammwasser (1–2 tief) und Schlammbänke an Land
          if (s >= 0) {
            const bed = Math.min(g, sea - 1 - (s > 2 ? 1 : 0));
            for (let y = Math.max(g, sea) + 2; y > sea; y--) es.set(x, y, z, A);
            for (let y = bed + 1; y <= sea; y++) es.set(x, y, z, Wt);
            es.set(x, bed, z, permOf("minecraft:mud"));
            if (hash01(x, z, mSeed) < 0.06) es.set(x, sea + 1, z, permOf("minecraft:waterlily"));
          } else {
            const h = sea + (s < -2 ? 1 : 0);
            for (let y = Math.max(g, h) + 2; y > h; y--) es.set(x, y, z, A);
            for (let y = Math.min(g, h) + 1; y <= h; y++) es.set(x, y, z, permOf("minecraft:mud"));
            es.set(x, h, z, permOf(hash01(z, x, mSeed) < 0.6 ? "minecraft:mud" : "minecraft:grass_block"));
            if (NATURAL.test(es.id(x, h - 1, z) ?? "")) es.set(x, h - 1, z, permOf("minecraft:mud"));
          }
          if (s > -1.5 && s < W - 1 && hash01(x, z, mSeed + 1) < 0.05) treeSpots.push([x, z]);
        } else if (s >= 0) {
          // Meer: Grund fällt nach außen ab (max. 6 tief)
          const bed = Math.min(g, sea - 1 - Math.min(5, Math.floor(s / 2)));
          for (let y = g; y > bed; y--) es.set(x, y, z, A);
          if (NATURAL.test(es.id(x, bed, z)) || bed < g) es.set(x, bed, z, permOf(sea - bed > 3 ? "minecraft:gravel" : "minecraft:sand"));
          for (let y = bed + 1; y <= sea; y++) es.set(x, y, z, Wt);
          for (let y = sea + 1; y <= g; y++) es.set(x, y, z, A);
        } else if (o.style === "cliff") {
          // Klippe: Land steigt direkt am Ufer senkrecht auf
          const h = Math.max(g, sea + Math.max(3, o.cliff));
          for (let y = g; y < h; y++) es.set(x, y, z, permOf(rockId(x, y, z)));
          es.set(x, h, z, permOf(s > -1.5 ? rockId(x, h, z) : NATURAL.test(top) ? "minecraft:grass_block" : top));
        } else if (o.style === "dunes" && -s > 4) {
          // Dünengürtel hinter dem Strand: Sandhügel, die zum Land hin in den alten Boden übergehen,
          // oben Strandhafer (Gras) und vereinzelt tote Büsche
          const u = Math.min(1, (-s - 4) / DW);
          const vary = 0.65 + 0.35 * Math.sin(0.4 * x + seed) * Math.cos(0.4 * z + seed);
          const hump = Math.round(duneH * Math.sin(Math.PI * u) * vary);
          const h = Math.round(sea + 2 + (g - (sea + 2)) * u) + hump;
          for (let y = g; y > h; y--) es.set(x, y, z, A);
          const topId = u > 0.9 && hump === 0 && NATURAL.test(top) ? top : "minecraft:sand";
          for (let y = Math.min(g, h) + 1; y <= h; y++) es.set(x, y, z, permOf(y === h ? topId : "minecraft:sand"));
          if (h <= g && NATURAL.test(es.id(x, h, z))) es.set(x, h, z, permOf(topId));
          if (NATURAL.test(es.id(x, h - 1, z))) es.set(x, h - 1, z, permOf("minecraft:sandstone"));
          const r = hash01(x, z, 11);
          if (hump >= 1 && es.id(x, h + 1, z) === "minecraft:air") {
            if (r < 0.32) es.set(x, h + 1, z, permOf("minecraft:short_grass"));
            else if (r < 0.36) es.set(x, h + 1, z, permOf("minecraft:deadbush"));
          }
        } else {
          // Strand: flach aus dem Wasser ansteigend, Sand oben, Sandstein darunter
          const h = sea + Math.ceil(-s / 2);
          for (let y = g; y > h; y--) es.set(x, y, z, A);
          for (let y = Math.min(g, h) + 1; y <= h; y++) es.set(x, y, z, permOf("minecraft:sand"));
          if (NATURAL.test(es.id(x, h, z)) || h > g) es.set(x, h, z, permOf("minecraft:sand"));
          if (NATURAL.test(es.id(x, h - 1, z))) es.set(x, h - 1, z, permOf("minecraft:sandstone"));
        }
        if (++n % 64 === 0) yield;
      }
      yield;
    }
    // Mangroven auf Stelzwurzeln
    /** @type {[number, number][]} */
    const trees = [];
    for (const [x, z] of treeSpots) {
      if (!trees.every(([a, b]) => Math.abs(a - x) + Math.abs(b - z) >= 5)) continue;
      trees.push([x, z]);
      growMangrove(es, x, sea, z, hash01(x, z, mSeed + 2));
      yield;
    }
  });
}

/**
 * Mangrove: Stamm über dem Wasser auf bogenförmigen Stelzwurzeln (Mangrovenwurzeln), flache Krone aus Mangrovenlaub.
 * @param {import("../core/edit.js").EditSession} es
 * @param {number} x @param {number} sea Wasserspiegel @param {number} z @param {number} r Zufall 0..1
 */
export function growMangrove(es, x, sea, z, r) {
  const log = permOf("minecraft:mangrove_log");
  const roots = permOf("minecraft:mangrove_roots");
  const leaves = BlockPermutation.resolve("minecraft:mangrove_leaves", { persistent_bit: true });
  const H = 5 + Math.floor(r * 3);
  const y0 = sea + 2; // Stamm beginnt über den Wurzeln
  for (let y = y0; y < y0 + H; y++) es.set(x, y, z, log);
  // Stelzwurzeln: von der Stammbasis schräg nach außen bis in den Schlamm
  for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    es.set(x + ox, y0, z + oz, roots);
    let y = y0 - 1;
    while (y > sea - 4) {
      const id = es.id(x + ox * 2, y, z + oz * 2);
      if (id && isSolidId(id) && id !== "minecraft:mangrove_roots") break;
      es.set(x + ox * 2, y, z + oz * 2, roots);
      y--;
    }
  }
  es.set(x, y0 - 1, z, roots);
  const top = y0 + H - 1;
  for (let dx = -3; dx <= 3; dx++)
    for (let dz = -3; dz <= 3; dz++)
      for (let dy = -1; dy <= 1; dy++) {
        const d = Math.hypot(dx, dz);
        if (d > 3.2 - (dy === 1 ? 1.2 : 0) || (dy === -1 && d < 1.5)) continue;
        const id = es.id(x + dx, top + dy, z + dz);
        if (!id || id === "minecraft:air") es.set(x + dx, top + dy, z + dz, leaves);
      }
}

/**
 * Fjord entlang der Pfad-Punkte: schmale, tiefe Meeresbucht vom ersten (innen) zum letzten Punkt (zum Meer hin).
 * U-förmiges Tal unter Wasser, das zum Meer hin breiter und tiefer wird, und links und rechts steile Felswände
 * (oben mit etwas Gras). Wasserspiegel = mittlere Höhe der Punkte − 1.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, cliff:number}} o
 */
export function fjord(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang des Fjords setzen (vom Land zum Meer).");
  const samples = samplePath(ses.pathPoints, true);
  const sea = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length) - 1;
  const W = Math.max(2, o.width);
  const cliff = Math.max(4, o.cliff);
  const wallW = Math.round(cliff * 0.5) + 3;
  // Länge entlang des Pfads für den Fortschritt 0..1
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  const maxW = W * 1.2 + wallW + 1;
  const xs = samples.map((p) => p.x);
  const zs = samples.map((p) => p.z);
  const min = v(Math.floor(Math.min(...xs) - maxW), 0, Math.floor(Math.min(...zs) - maxW));
  const max = v(Math.ceil(Math.max(...xs) + maxW), 0, Math.ceil(Math.max(...zs) + maxW));
  const seed = Math.floor(Math.random() * 1000);
  runEdit(ses.player, { label: "Fjord" }, function* (es) {
    const Wt = permOf("minecraft:water");
    const A = air();
    let n = 0;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        let best = Infinity;
        let along = 0;
        for (let i = 0; i < samples.length - 1; i++) {
          const a = samples[i];
          const b = samples[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const L2 = dx * dx + dz * dz || 1;
          const tt = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
          const d = Math.hypot(x - (a.x + dx * tt), z - (a.z + dz * tt));
          if (d < best) {
            best = d;
            along = cum[i] + tt * Math.sqrt(L2);
          }
        }
        const t = along / total;
        const half = W * (0.6 + 0.6 * t) + fbm(x / 7 + seed, 0.2, z / 7, 2) * 0.8;
        if (best > half + wallW + 0.5) continue;
        const g = groundY(es, x, z, sea + cliff + 24, cliff + 48);
        if (g === null) continue;
        if (best <= half) {
          // Wasser: U-förmiger Grund, zum Meer hin tiefer
          const depth = Math.round((4 + 6 * t) * (1 - (best / half) ** 2));
          const bed = Math.min(g, sea - 1 - depth);
          for (let y = Math.max(g, sea + 1); y > sea; y--) es.set(x, y, z, A);
          for (let y = Math.min(g, sea); y > bed; y--) es.set(x, y, z, Wt);
          for (let y = g + 1; y <= sea; y++) es.set(x, y, z, Wt);
          es.set(x, bed, z, permOf(depth > 3 ? "minecraft:gravel" : rockId(x, bed, z)));
        } else {
          // Felswand: steigt direkt am Wasser steil auf, oben flacher mit Gras
          const k = Math.min(1, (best - half) / 1.5);
          const h = Math.round(sea + cliff * k + fbm(x / 5 + seed, 1.1, z / 5, 2) * 2 * k);
          if (h <= g) continue;
          for (let y = g; y < h; y++) es.set(x, y, z, permOf(rockId(x, y, z)));
          es.set(x, h, z, permOf(best - half > 2.5 && hash01(x, z, seed) < 0.7 ? "minecraft:grass_block" : rockId(x, h, z)));
        }
        if (++n % 64 === 0) yield;
      }
      yield;
    }
  });
}

/**
 * Natürliche Felsbrücke vom ersten zum letzten Pfad-Punkt: ein unregelmäßiger Felsbogen spannt sich zwischen den
 * beiden Punkten, die Füße wachsen aus dem Boden, oben in der Mitte etwas Gras. Auf Wunsch wird darunter quer ein
 * Flussbett mit Wasser gegraben.
 * @param {import("../core/state.js").Session} ses
 * @param {{height:number, width:number, river:boolean}} o
 */
export function rockBridge(ses, o) {
  const pts = ses.pathPoints;
  if (pts.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug zwei Punkte setzen – links und rechts vom Fluss, wo die Felsbrücke stehen soll.");
  const A = pts[0];
  const B = pts[pts.length - 1];
  const L = Math.hypot(B.x - A.x, B.z - A.z);
  if (L < 6) return err(ses.player, "Die Punkte liegen zu nah beieinander – mindestens 6 Blöcke Abstand.");
  const ux = (B.x - A.x) / L;
  const uz = (B.z - A.z) / L;
  const W = Math.max(1, o.width);
  const Hh = Math.max(3, o.height);
  const th = Math.max(2, Math.round(L / 8));
  const rw = Math.max(2, Math.round(L / 6));
  const seed = Math.floor(Math.random() * 1000);
  const ext = W + 10;
  const xs = [A.x, B.x];
  const zs = [A.z, B.z];
  const min = v(Math.floor(Math.min(...xs)) - ext - 2, 0, Math.floor(Math.min(...zs)) - ext - 2);
  const max = v(Math.ceil(Math.max(...xs)) + ext + 2, 0, Math.ceil(Math.max(...zs)) + ext + 2);
  runEdit(ses.player, { label: "Felsbrücke" }, function* (es) {
    const gA = groundY(es, Math.round(A.x), Math.round(A.z), A.y + 16, 48) ?? A.y - 1;
    const gB = groundY(es, Math.round(B.x), Math.round(B.z), B.y + 16, 48) ?? B.y - 1;
    const base = Math.min(gA, gB);
    const Wt = permOf("minecraft:water");
    const Ar = air();
    let n = 0;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const px = x - A.x;
        const pz = z - A.z;
        const sAl = px * ux + pz * uz; // entlang der Brücke
        const q = -px * uz + pz * ux; // quer dazu
        const g = groundY(es, x, z, base + Hh + 16, Hh + 48);
        if (g === null) continue;
        // Flussbett quer unter der Mitte
        if (o.river && Math.abs(sAl - L / 2) <= rw + fbm(x / 4 + seed, 0.5, z / 4, 1) * 0.8 && Math.abs(q) <= ext) {
          for (let y = g; y > base - 1; y--) es.set(x, y, z, Ar);
          es.set(x, base - 2, z, permOf("minecraft:gravel"));
          es.set(x, base - 1, z, Wt);
        }
        // Felsbogen
        const wob = 1 + fbm(x / 3 + seed, 2.2, z / 3, 2) * 0.3;
        if (Math.abs(q) > W * wob || sAl < -2 || sAl > L + 2) continue;
        const k = Math.max(-1, Math.min(1, (sAl - L / 2) / (L / 2)));
        const yc = base + Hh * Math.sqrt(Math.max(0, 1 - k * k));
        const bottom = Math.abs(k) > 0.7 ? Math.min(g, base) : Math.round(yc - th + fbm(x / 2 + seed, 3.3, z / 2, 1));
        const top = Math.round(yc + th * 0.5 + fbm(x / 3 + seed, 4.4, z / 3, 1) * 0.8);
        for (let y = bottom; y <= top; y++) es.set(x, y, z, permOf(y === top && Math.abs(k) < 0.5 && Math.abs(q) < W ? "minecraft:grass_block" : rockId(x, y, z)));
        if (++n % 64 === 0) yield;
      }
      yield;
    }
  });
}

/**
 * Steilküste entlang der Pfad-Punkte (die Punkte sind die Uferlinie): auf der Landseite eine hohe Felswand mit Gras
 * oben, in die auf Wasserhöhe Brandungshöhlen geschlagen sind; auf der Meerseite tiefer werdendes Wasser mit
 * einzelnen Felsnadeln (Brandungspfeilern), die aus dem Meer ragen.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, side:string, cliff:number}} o
 */
export function seaCliffs(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der gewünschten Uferlinie setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const sea = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length) - 1;
  const W = Math.max(6, o.width);
  const cliff = Math.max(5, o.cliff);
  const land = 6;
  const sign = o.side === "left" ? -1 : 1;
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const xs = samples.map((p) => p.x);
  const zs = samples.map((p) => p.z);
  const min = v(Math.floor(Math.min(...xs)) - W - land, 0, Math.floor(Math.min(...zs)) - W - land);
  const max = v(Math.ceil(Math.max(...xs)) + W + land, 0, Math.ceil(Math.max(...zs)) + W + land);
  const stackS = Math.round(W * 0.6);
  runEdit(ses.player, { label: "Steilküste" }, function* (es) {
    const Wt = permOf("minecraft:water");
    const A = air();
    let n = 0;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        let best = Infinity;
        let side = 0;
        let along = 0;
        for (let i = 0; i < samples.length - 1; i++) {
          const a = samples[i];
          const b = samples[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const L2 = dx * dx + dz * dz || 1;
          const tt = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
          const d = Math.hypot(x - (a.x + dx * tt), z - (a.z + dz * tt));
          if (d < best) {
            best = d;
            side = Math.sign(dx * (z - a.z) - dz * (x - a.x)) || 1;
            along = cum[i] + tt * Math.sqrt(L2);
          }
        }
        const s = best * side * sign; // > 0 = Meer, < 0 = Land
        if (s > W + 0.5 || s < -(land + 0.5)) continue;
        const g = groundY(es, x, z, sea + cliff + 24, cliff + 48);
        if (g === null) continue;
        // Felsnadel: alle 10 Blöcke ein Pfeiler draußen im Wasser
        const ka = Math.round((along - 6) / 10);
        const stack = s > 0 && Math.hypot(along - (6 + 10 * ka), s - stackS) <= 1.3;
        // Brandungshöhle: alle 10 Blöcke (versetzt) ein Gang in die Wand
        const kc = Math.round((along - 1) / 10);
        const cave = s < 0 && s > -5 && Math.abs(along - (1 + 10 * kc)) <= 1.6;
        if (s >= 0) {
          const bed = Math.min(g, sea - 1 - Math.min(6, Math.floor(s / 2)));
          for (let y = Math.max(g, sea + cliff); y > bed; y--) es.set(x, y, z, stack && y <= sea + Math.round(cliff * 0.6) ? permOf(rockId(x, y, z)) : y <= sea ? Wt : A);
          if (stack) es.set(x, sea + Math.round(cliff * 0.6), z, permOf("minecraft:grass_block"));
          es.set(x, bed, z, permOf(sea - bed > 3 ? "minecraft:gravel" : "minecraft:sand"));
        } else {
          const h = Math.max(g, sea + cliff);
          for (let y = Math.min(g, sea - 2); y < h; y++) es.set(x, y, z, permOf(rockId(x, y, z)));
          es.set(x, h, z, permOf(s < -1.5 ? "minecraft:grass_block" : rockId(x, h, z)));
          if (cave) {
            const top = sea + 3 - (s < -3.5 ? 1 : 0); // Höhle wird nach hinten niedriger
            es.set(x, sea, z, Wt);
            for (let y = sea + 1; y <= top; y++) es.set(x, y, z, A);
          }
        }
        if (++n % 64 === 0) yield;
      }
      yield;
    }
  });
}

/**
 * Vulkanische Spalte entlang der Pfad-Punkte: eine lange, schmale Erdspalte, die dem Boden folgt, unten glüht Lava,
 * die Wände sind aus Basalt, die Ränder oben aus Basalt, Schwarzstein und Magma.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, depth:number}} o width = halbe Breite, depth = Tiefe bis zur Lava
 */
export function fissure(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der gewünschten Spalte setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const w = Math.max(0, Math.min(4, o.width));
  const D = Math.max(3, o.depth);
  const rim = w + 2;
  const xs = samples.map((p) => p.x);
  const zs = samples.map((p) => p.z);
  const min = v(Math.floor(Math.min(...xs)) - rim - 1, 0, Math.floor(Math.min(...zs)) - rim - 1);
  const max = v(Math.ceil(Math.max(...xs)) + rim + 1, 0, Math.ceil(Math.max(...zs)) + rim + 1);
  const ref = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length);
  runEdit(ses.player, { label: "Vulkanische Spalte" }, function* (es) {
    const L = permOf("minecraft:lava");
    const A = air();
    let n = 0;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        let best = Infinity;
        for (const p of samples) best = Math.min(best, Math.hypot(x - p.x, z - p.z));
        if (best > rim + 0.5) continue;
        const g = groundY(es, x, z, ref + 16, 48);
        if (g === null) continue;
        if (best <= w + 0.5) {
          for (let y = g; y > g - D; y--) es.set(x, y, z, A);
          es.set(x, g - D, z, L);
          es.set(x, g - D - 1, z, permOf("minecraft:basalt"));
        } else {
          // Wand und Rand der Spalte
          for (let y = g - D; y < g; y++) es.set(x, y, z, permOf("minecraft:basalt"));
          const h = hash01(x, z, 7);
          es.set(x, g, z, permOf(h < 0.25 ? "minecraft:magma" : h < 0.6 ? "minecraft:blackstone" : "minecraft:basalt"));
        }
        if (++n % 64 === 0) yield;
      }
      yield;
    }
  });
}

/**
 * Klamm entlang der Pfad-Punkte: eine enge, tiefe Schlucht, die dem Boden folgt. Unten fließt ein Bach über
 * Kiesgrund (wo der Boden abfällt, entstehen kleine Wasserfälle), die steilen Felswände sind mit Moos bewachsen,
 * oben an den Rändern wachsen Farn und Gras.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, depth:number}} o width = halbe Breite, depth = Tiefe
 */
export function gorge(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der gewünschten Schlucht setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const w = Math.max(0, Math.min(4, o.width));
  const D = Math.max(4, o.depth);
  const rim = w + 2;
  const xs = samples.map((p) => p.x);
  const zs = samples.map((p) => p.z);
  const min = v(Math.floor(Math.min(...xs)) - rim - 1, 0, Math.floor(Math.min(...zs)) - rim - 1);
  const max = v(Math.ceil(Math.max(...xs)) + rim + 1, 0, Math.ceil(Math.max(...zs)) + rim + 1);
  const ref = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length);
  runEdit(ses.player, { label: "Klamm" }, function* (es) {
    const Wt = permOf("minecraft:water");
    const A = air();
    let n = 0;
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        let best = Infinity;
        for (const p of samples) best = Math.min(best, Math.hypot(x - p.x, z - p.z));
        if (best > rim + 0.5) continue;
        const g = groundY(es, x, z, ref + 24, 64);
        if (g === null) continue;
        const h = hash01(x, z, 11);
        if (best <= w + 0.5) {
          for (let y = g + 2; y > g - D; y--) es.set(x, y, z, A);
          es.set(x, g - D, z, Wt);
          es.set(x, g - D - 1, z, permOf("minecraft:gravel"));
        } else {
          // bemooste Felswand
          for (let y = g - D - 1; y <= g; y++) es.set(x, y, z, permOf(hash01(x, y, z) < 0.3 ? "minecraft:moss_block" : hash01(z, y, x) < 0.2 ? "minecraft:mossy_cobblestone" : rockId(x, y, z)));
          es.set(x, g, z, permOf("minecraft:grass_block"));
          if (h < 0.35) es.set(x, g + 1, z, permOf(h < 0.18 ? "minecraft:fern" : "minecraft:short_grass"));
        }
        if (++n % 64 === 0) yield;
      }
      yield;
    }
  });
}

/**
 * Wasserfall-Schlucht mit Hängebrücke entlang der Pfad-Punkte (vom ersten oben zum letzten unten): eine enge, tiefe
 * Schlucht, deren Grund in mehreren Felsstufen abfällt. Auf jeder Stufe liegt ein Bach mit Kiesgrund und einem
 * tieferen Becken am Fuß, über jede Stufenkante stürzt ein Wasserfall. Die Wände sind bemoost, oben wachsen Farn und
 * Gras, und in der Mitte spannt sich eine durchhängende Hängebrücke aus Brettern mit Seilgeländer und Pfosten quer
 * über die Schlucht. Breite, Tiefe, Anzahl und Höhe der Stufen einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, depth:number, falls:number, step:number}} o
 */
export function waterfallGorge(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const w = Math.max(1, Math.min(4, o.width));
  const D = Math.max(6, Math.min(30, o.depth));
  const nF = Math.max(1, Math.min(6, Math.round(o.falls)));
  const st = Math.max(2, Math.min(6, o.step));
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < (nF + 1) * 5) return err(ses.player, "Die Schlucht ist zu kurz für so viele Stufen – mindestens " + (nF + 1) * 5 + " Blöcke.");
  const seed = Math.floor(Math.random() * 100000);
  const segLen = total / (nF + 1);
  const rimW = w + 2;
  runEdit(ses.player, { label: "Wasserfall-Schlucht", symmetry: true }, function* (es) {
    const rim0 = groundY(es, Math.round(samples[0].x), Math.round(samples[0].z), Math.round(samples[0].y) + 16, 48) ?? Math.round(samples[0].y) - 1;
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(rimW + 1);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > rimW + 0.5) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    const Wt = permOf("minecraft:water");
    const wallB = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => permOf(hash01(x, y, z) < 0.3 ? "minecraft:moss_block" : hash01(z, y, x) < 0.2 ? "minecraft:mossy_cobblestone" : rockId(x, y, z));
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const along = cum[c.i];
      const seg = Math.min(nF, Math.floor(along / segLen));
      const fl = rim0 - D - seg * st; // Wasserspiegel dieser Stufe
      const g = groundY(es, x, z, rim0 + 16, 64) ?? rim0;
      const inSeg = along - seg * segLen;
      if (c.d <= w + 0.5) {
        const plunge = seg > 0 && inSeg < 3; // Becken am Fuß des Falls
        for (let y = Math.max(g, fl) + 2; y > fl; y--) es.set(x, y, z, A);
        es.set(x, fl, z, Wt);
        if (plunge) es.set(x, fl - 1, z, Wt);
        es.set(x, plunge ? fl - 2 : fl - 1, z, permOf(hash01(x, z, seed) < 0.6 ? "minecraft:gravel" : "minecraft:cobblestone"));
        if (!plunge && hash01(z, x, seed + 1) < 0.06) es.set(x, fl + 1, z, permOf("minecraft:mossy_cobblestone")); // Felsbrocken
      } else {
        // bemooste Wand bis unter die tiefste Stelle der Nachbarschaft
        for (let y = fl - st - 3; y <= g; y++) es.set(x, y, z, wallB(x, y, z));
        es.set(x, g, z, permOf("minecraft:grass_block"));
        const h = hash01(x, z, seed + 2);
        if (h < 0.3) es.set(x, g + 1, z, permOf(h < 0.15 ? "minecraft:fern" : "minecraft:short_grass"));
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Hängebrücke in der Mitte, quer zur Schlucht
    // mitten in einer Stufe, nicht an einem Fall
    const target = (Math.floor((nF + 1) / 2) + 0.5) * segLen;
    const bi = cum.findIndex((cv) => cv >= target);
    const bIdx = Math.max(1, Math.min(samples.length - 2, bi < 0 ? samples.length >> 1 : bi));
    const b = samples[bIdx];
    const pa = samples[bIdx - 1];
    const pb = samples[bIdx + 1];
    const tl = Math.hypot(pb.x - pa.x, pb.z - pa.z) || 1;
    const tx = (pb.x - pa.x) / tl;
    const tz = (pb.z - pa.z) / tl;
    const nx = -tz;
    const nz = tx;
    const span = rimW;
    const gl = groundY(es, Math.round(b.x + nx * span), Math.round(b.z + nz * span), rim0 + 16, 64) ?? rim0;
    const gr = groundY(es, Math.round(b.x - nx * span), Math.round(b.z - nz * span), rim0 + 16, 64) ?? rim0;
    const deck0 = Math.min(gl, gr);
    for (let u = -span; u <= span; u++) {
      const sag = Math.round(1.5 * (1 - (u / span) ** 2));
      const y = deck0 + 1 - sag;
      for (const s of [0, 1]) {
        const x = Math.round(b.x + nx * u + tx * s);
        const z = Math.round(b.z + nz * u + tz * s);
        es.set(x, y, z, permOf(hash01(u, s, seed) < 0.15 ? "minecraft:oak_slab" : "minecraft:spruce_slab"));
        for (let yy = y + 1; yy <= y + 3; yy++) es.set(x, yy, z, A);
      }
      for (const s of [-1, 2]) {
        const x = Math.round(b.x + nx * u + tx * s);
        const z = Math.round(b.z + nz * u + tz * s);
        es.set(x, y + 1, z, permOf("minecraft:spruce_fence"));
      }
    }
    // Pfosten an den Enden
    for (const u of [-span - 1, span + 1])
      for (const s of [-1, 2]) {
        const x = Math.round(b.x + nx * u + tx * s);
        const z = Math.round(b.z + nz * u + tz * s);
        const g = groundY(es, x, z, rim0 + 16, 64) ?? deck0;
        for (let y = g + 1; y <= g + 2; y++) es.set(x, y, z, permOf("minecraft:spruce_log"));
      }
  });
}

/**
 * Felsenküste mit Gezeitentümpeln entlang der Pfad-Punkte (die Punkte sind die Uferlinie): an Land steigt ein
 * felsiges Ufer an, am Wasser liegen flache Felsplatten knapp über dem Meer. In die Platten sind Gezeitentümpel
 * eingelassen – kleine, zwei Blöcke tiefe Becken mit Sandgrund, Seegras, Korallen, Korallenfächern und Seegurken.
 * Draußen fällt der Meeresgrund ab, dort liegen einzelne Felsen. Breite und Seite des Meeres einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, side:string}} o width = Breite der Felsplatten bis zum tiefen Wasser, side = Meerseite in Laufrichtung
 */
export function tidePools(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der Uferlinie setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(6, Math.min(24, o.width));
  const sign = o.side === "left" ? -1 : 1;
  const sea = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length) - 1;
  const seed = Math.floor(Math.random() * 100000);
  const KINDS = ["tube", "brain", "bubble", "fire", "horn"];
  const LAND = 6;
  runEdit(ses.player, { label: "Gezeitentümpel", symmetry: true }, function* (es) {
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    const reach = W + 4;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(reach);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > reach) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    const Wt = permOf("minecraft:water");
    const rock = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => permOf(hash01(x, y, z) < 0.25 ? "minecraft:andesite" : hash01(z, y, x) < 0.15 ? "minecraft:diorite" : hash01(y, x, z) < 0.1 ? "minecraft:mossy_cobblestone" : "minecraft:stone");
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const a = samples[Math.max(0, c.i - 1)];
      const b = samples[Math.min(samples.length - 1, c.i + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const u = ((b.x - a.x) * (z - samples[c.i].z) - (b.z - a.z) * (x - samples[c.i].x)) / tl;
      const s = u * sign; // > 0 Meer, < 0 Land
      if (s < -LAND) continue;
      const g = groundY(es, x, z, sea + 24, 48) ?? sea;
      if (s < 0) {
        // felsiges Ufer, steigt landeinwärts an
        const top = Math.max(sea + 1, Math.min(g, sea + 2 + Math.floor(-s / 1.5)));
        for (let y = sea - 4; y <= top; y++) es.set(x, y, z, y === top && -s > 3.5 ? permOf("minecraft:grass_block") : rock(x, y, z));
        for (let y = top + 1; y <= Math.max(g, top) + 2; y++) es.set(x, y, z, A);
        continue;
      }
      for (let y = sea + 1; y <= Math.max(g, sea + 1) + 2; y++) es.set(x, y, z, A);
      if (s <= W * 0.7) {
        // Felsplatte mit Gezeitentümpeln
        const pool = fbm(x / 3.5 + seed, 0.4, z / 3.5, 1) > 0.25 && s > 1;
        for (let y = sea - 4; y <= sea + 1; y++) es.set(x, y, z, rock(x, y, z));
        if (pool) {
          es.set(x, sea + 1, z, A);
          es.set(x, sea, z, Wt);
          es.set(x, sea - 1, z, Wt);
          es.set(x, sea - 2, z, permOf(hash01(x, z, seed) < 0.6 ? "minecraft:sand" : "minecraft:gravel"));
          const r = hash01(z, x, seed + 1);
          const kind = KINDS[Math.floor(hash01(x, z, seed + 2) * KINDS.length)];
          if (r < 0.3) es.set(x, sea - 1, z, permOf("minecraft:seagrass"));
          else if (r < 0.45) es.set(x, sea - 1, z, permOf(`minecraft:${kind}_coral`));
          else if (r < 0.55) es.set(x, sea - 1, z, permOf(`minecraft:${kind}_coral_fan`));
          else if (r < 0.6) es.set(x, sea - 1, z, permOf("minecraft:sea_pickle"));
          else if (r < 0.68) es.set(x, sea - 2, z, permOf(`minecraft:${kind}_coral_block`));
        } else if (hash01(x, z, seed + 3) < 0.05) es.set(x, sea + 1, z, permOf("minecraft:mossy_cobblestone"));
      } else {
        // Meer, nach außen tiefer
        const depth = Math.min(4, 1 + Math.floor((s - W * 0.7) / 2));
        for (let y = sea - depth + 1; y <= sea; y++) es.set(x, y, z, Wt);
        es.set(x, sea - depth, z, permOf(hash01(x, z, seed + 4) < 0.5 ? "minecraft:sand" : "minecraft:gravel"));
        for (let y = sea - 5; y < sea - depth; y++) es.set(x, y, z, rock(x, y, z));
        if (hash01(z, x, seed + 5) < 0.04) for (let y = sea - depth + 1; y <= sea + 1; y++) es.set(x, y, z, rock(x, y, z)); // Felsen im Wasser
        else if (hash01(z, x, seed + 6) < 0.2) es.set(x, sea - depth + 1, z, permOf("minecraft:seagrass"));
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Bachmündung mit Sandbänken am See entlang der Pfad-Punkte (vom ersten oben zum letzten an der Mündung): ein Bach mit
 * Kiesbett folgt dem Boden und mündet hinter dem letzten Punkt in einen runden See. Vor der Mündung schüttet er einen
 * flachen Schwemmfächer auf – Sandbänke knapp über Wasser, dazwischen schmale Rinnen, auf den Bänken etwas Schilf. Zur
 * Seemitte wird es tiefer, ringsum liegt ein Sand- und Grasufer. Bachbreite und Seeradius einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, lake:number}} o width = Bachbreite, lake = Radius des Sees
 */
export function brookMouth(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, an der Mündung aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const Rb = Math.max(0.5, Math.max(1, Math.min(6, o.width)) / 2);
  const RL = Math.max(5, Math.min(14, o.lake));
  const seed = Math.floor(Math.random() * 100000);
  const last = samples[samples.length - 1];
  const prev = samples[Math.max(0, samples.length - 4)];
  const dl = Math.hypot(last.x - prev.x, last.z - prev.z) || 1;
  const dx = (last.x - prev.x) / dl;
  const dz = (last.z - prev.z) / dl;
  const cx = last.x + dx * (RL - 1);
  const cz = last.z + dz * (RL - 1);
  runEdit(ses.player, { label: "Bachmündung", symmetry: true }, function* (es) {
    // Wasserspiegel an der Mündung = tiefster Boden entlang des Bachs (wie beim Bach selbst)
    let wl = Infinity;
    for (const s of samples) {
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
      if (g !== null) wl = Math.min(wl, g);
    }
    if (wl === Infinity) return;
    yield* brookGen(es, samples, { stones: 0, reeds: 20 }, Rb, seed);
    const A = air();
    const Wt = permOf("minecraft:water");
    const SAND = permOf("minecraft:sand");
    const R2 = Math.ceil(RL + 3);
    let n = 0;
    for (let ox = -R2; ox <= R2; ox++)
      for (let oz = -R2; oz <= R2; oz++) {
        const x = Math.round(cx + ox);
        const z = Math.round(cz + oz);
        const dd = Math.hypot(x - cx, z - cz) + (hash01(x, z, seed) - 0.5) * 0.8;
        if (dd > RL + 2.5) continue;
        const g = groundY(es, x, z, wl + 16, 40) ?? wl;
        if (dd <= RL) {
          // Schwemmfächer: vor der Mündung flach, Sandbänke mit Rinnen dazwischen
          const mx = x - last.x;
          const mz = z - last.z;
          const md = Math.hypot(mx, mz);
          const fan = md < RL * 0.75 && (mx * dx + mz * dz) / (md || 1) > -0.1;
          const bar = fan && md > Rb + 1 && fbm(x / 2.5 + seed, 0.3, z / 2.5, 1) > 0.12;
          const depth = fan ? 1 : 1 + Math.round(3 * Math.min(1, (RL - dd) / (RL * 0.6)));
          for (let y = Math.max(g, wl) + 3; y > wl; y--) es.set(x, y, z, A);
          for (let y = Math.min(g, wl - depth - 1); y < wl - depth; y++) es.set(x, y, z, permOf("minecraft:dirt"));
          es.set(x, wl - depth, z, permOf(fan || hash01(x, z, seed + 1) < 0.5 ? "minecraft:sand" : hash01(z, x, seed + 1) < 0.5 ? "minecraft:gravel" : "minecraft:clay"));
          for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, Wt);
          if (bar) {
            es.set(x, wl, z, SAND);
            if (hash01(x, z, seed + 2) < 0.18) for (let y = 1; y <= 2; y++) es.set(x, wl + y, z, permOf("minecraft:reeds"));
          }
        } else {
          // Ufer: bis zur Wasserhöhe dicht, Sand am Wasser, dahinter Gras
          for (let y = Math.min(g, wl - 4); y <= wl; y++) {
            const id = es.id(x, y, z) ?? "minecraft:air";
            if (!isSolidId(id) || /water/.test(id)) es.set(x, y, z, permOf("minecraft:dirt"));
          }
          for (let y = wl + 1; y <= Math.max(g, wl) + 2; y++) es.set(x, y, z, A);
          es.set(x, wl, z, dd < RL + 1.3 ? SAND : permOf("minecraft:grass_block"));
        }
        if (++n % 64 === 0) yield;
      }
  });
}

/**
 * Felsbogen-Küste mit Brandungstor entlang der Pfad-Punkte (die Punkte sind die Uferlinie): an Land steht eine
 * senkrechte Felswand mit Gras obendrauf, davor liegt das Meer, das nach außen tiefer wird. In der Mitte ragt ein
 * Felsvorsprung ins Wasser, durch den die Brandung ein großes Tor gewaschen hat – man kann unter dem Bogen
 * hindurchschwimmen. Draußen stehen kleine Klippeninseln mit grüner Kuppe. Meerbreite, Wandhöhe und Seite einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, height:number, side:string}} o
 */
export function seaArchCoast(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der Küstenlinie setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(10, Math.min(28, o.width));
  const Hc = Math.max(6, Math.min(24, o.height));
  const sign = o.side === "left" ? -1 : 1;
  const sea = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length) - 1;
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 16) return err(ses.player, "Die Küste ist zu kurz – mindestens 16 Blöcke von erstem bis letztem Punkt.");
  const mid = total / 2;
  const Lp = Math.round(W * 0.65); // Länge des Vorsprungs
  const archH = Math.max(3, Math.round(Hc * 0.6));
  const LAND = 5;
  // Klippeninseln: feste Stellen draußen im Meer, nicht am Vorsprung
  /** @type {{s:number, t:number, r:number}[]} */
  const stacks = [];
  for (let k = 0; k < Math.max(2, Math.round(total / 14)); k++) {
    const t = ((k + 0.5) / Math.max(2, Math.round(total / 14))) * total;
    if (Math.abs(t - mid) < 7) continue;
    stacks.push({ t, s: Math.round(W * (0.45 + hash01(k, 3, seed) * 0.35)), r: 1 + hash01(k, 4, seed) * 1.2 });
  }
  runEdit(ses.player, { label: "Felsbogen-Küste", symmetry: true }, function* (es) {
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    const reach = W + 2;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(reach);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > reach) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    const Wt = permOf("minecraft:water");
    const rock = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => permOf(hash01(x, y, z) < 0.3 ? "minecraft:andesite" : hash01(z, y, x) < 0.15 ? "minecraft:diorite" : hash01(y, x, z) < 0.08 ? "minecraft:mossy_cobblestone" : "minecraft:stone");
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const a = samples[Math.max(0, c.i - 1)];
      const b = samples[Math.min(samples.length - 1, c.i + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const tx = (b.x - a.x) / tl;
      const tz = (b.z - a.z) / tl;
      const px = x - samples[c.i].x;
      const pz = z - samples[c.i].z;
      const s = (tx * pz - tz * px) * sign; // > 0 Meer
      const along = cum[c.i] + px * tx + pz * tz;
      if (s < -LAND) continue;
      const g = groundY(es, x, z, sea + Hc + 16, Hc + 40) ?? sea;
      const top = sea + Hc;
      if (s <= 0) {
        // Felswand an Land
        for (let y = sea - 6; y <= top; y++) es.set(x, y, z, y === top ? permOf("minecraft:grass_block") : rock(x, y, z));
        for (let y = top + 1; y <= Math.max(g, top) + 2; y++) es.set(x, y, z, A);
        continue;
      }
      const depth = Math.min(5, 1 + Math.floor(s / 2));
      // Vorsprung mit Brandungstor
      const prom = Math.abs(along - mid) <= 3.5 - (s > Lp - 2 ? 1 : 0) && s <= Lp;
      // Klippeninsel?
      const stack = stacks.find((q) => Math.hypot(along - q.t, s - q.s) <= q.r);
      for (let y = sea - 6; y <= Math.max(g, top) + 2; y++) {
        let bl = A;
        if (y < sea - depth) bl = rock(x, y, z);
        else if (y === sea - depth) bl = permOf(hash01(x, z, seed) < 0.5 ? "minecraft:gravel" : "minecraft:sand");
        else if (y <= sea) bl = Wt;
        if (prom) {
          const ptop = top - Math.floor((s / Lp) * 2);
          const q = s - Lp * 0.55;
          const hy = y - sea;
          const hole = hy > -depth && hy <= archH && Math.abs(q) <= 2.2 * Math.sqrt(Math.max(0, 1 - (Math.max(0, hy) / archH) ** 2));
          if (y > sea - depth && y <= ptop) bl = hole ? (y <= sea ? Wt : A) : y === ptop ? permOf("minecraft:grass_block") : rock(x, y, z);
        } else if (stack) {
          const stop = sea + Math.round(Hc * 0.7);
          if (y > sea - depth && y <= stop) bl = y === stop ? permOf("minecraft:grass_block") : rock(x, y, z);
        }
        es.set(x, y, z, bl);
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Hohlweg im Wald entlang der Pfad-Punkte: ein tief in den Boden eingeschnittener Weg, der dem Gelände folgt. Die
 * steilen Böschungen bestehen aus Erde, durchwurzelter Erde, grober Erde und Moos, oben stehen die Ränder etwas über,
 * darunter hängen Wurzeln. Auf dem Weg liegen Podsol, grobe Erde und Moosteppich, am Rand wächst Farn, und auf beiden
 * Seiten stehen Bäume, deren Kronen den Weg überdachen. Breite und Tiefe einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, depth:number}} o width = halbe Breite des Wegs, depth = Tiefe
 */
export function sunkenLane(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang des Wegs setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const w = Math.max(1, Math.min(3, o.width)) + 0.5;
  const D = Math.max(2, Math.min(7, o.depth));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const BANK = ["minecraft:dirt", "minecraft:dirt_with_roots", "minecraft:coarse_dirt", "minecraft:dirt", "minecraft:moss_block"];
  runEdit(ses.player, { label: "Hohlweg", symmetry: true }, function* (es) {
    /** @type {number[]} */
    const lvl = samples.map((s) => groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40) ?? Math.round(s.y) - 1);
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(w + 3);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > w + 2.5) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const floor = lvl[c.i] - D;
      const g = Math.max(floor + 2, groundY(es, x, z, lvl[c.i] + 12, 40) ?? lvl[c.i]);
      const h = hash01(x, z, seed);
      if (c.d <= w - 1) {
        // Wegsohle
        for (let y = floor + 1; y <= g + 3; y++) es.set(x, y, z, A);
        es.set(x, floor, z, permOf(h < 0.45 ? "minecraft:podzol" : h < 0.8 ? "minecraft:coarse_dirt" : "minecraft:grass_path"));
        const r = hash01(z, x, seed + 1);
        if (r < 0.12) es.set(x, floor + 1, z, permOf("minecraft:moss_carpet"));
        else if (r < 0.2 && c.d > w - 2) es.set(x, floor + 1, z, permOf("minecraft:fern"));
      } else if (c.d <= w) {
        // überhängender Rand mit Wurzeln darunter
        for (let y = floor + 1; y < g; y++) es.set(x, y, z, A);
        es.set(x, floor, z, permOf("minecraft:coarse_dirt"));
        es.set(x, g, z, permOf("minecraft:grass_block"));
        if (h < 0.5) es.set(x, g - 1, z, permOf("minecraft:hanging_roots"));
      } else {
        // Böschung
        for (let y = floor; y < g; y++) es.set(x, y, z, permOf(BANK[Math.floor(hash01(x, y, z + seed) * BANK.length)]));
        es.set(x, g, z, permOf("minecraft:grass_block"));
        if (h < 0.3) es.set(x, g + 1, z, permOf(h < 0.15 ? "minecraft:fern" : "minecraft:short_grass"));
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Bäume auf beiden Seiten, deren Kronen über den Weg ragen
    const total = cum[cum.length - 1];
    for (let t = 3, k = 0; t < total - 2; t += 5, k++) {
      const i = cum.findIndex((cv) => cv >= t);
      if (i < 0) break;
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const side = k % 2 === 0 ? 1 : -1;
      const x = Math.round(samples[i].x - ((b.z - a.z) / tl) * side * (w + 2));
      const z = Math.round(samples[i].z + ((b.x - a.x) / tl) * side * (w + 2));
      const g = groundY(es, x, z, lvl[i] + 12, 40);
      if (g === null) continue;
      growTree(es, x, g + 1, z, hash01(x, z, seed + 2) < 0.6 ? "oak" : "birch", hash01(z, x, seed + 3));
    }
  });
}

/**
 * Lavaröhre entlang der Pfad-Punkte: ein runder Tunnel unter der Erde, der dem Gelände in gleicher Tiefe folgt. Die
 * Wände sind aus Basalt, Schwarzstein und glattem Basalt, an den Seiten ziehen sich helle Ränder erstarrter Lava
 * entlang, und im flachen Boden glühen vereinzelt Magmablöcke. Am Anfang, am Ende und in regelmäßigen Abständen ist
 * die Decke eingebrochen: Durch diese Oberlichter fällt Licht, darunter liegt ein Schutthaufen mit Moos.
 * Radius und Gesteinsdecke einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{radius:number, cover:number}} o radius = Radius der Röhre, cover = Gestein über der Decke
 */
export function lavaTube(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der Röhre setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const R = Math.max(2, Math.min(5, o.radius));
  const cover = Math.max(2, Math.min(12, o.cover));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  // Oberlichter: Anfang, Ende und etwa alle 14 Blöcke
  const nSky = Math.max(2, Math.round(total / 14) + 1);
  const sky = Array.from({ length: nSky }, (_, k) => (k / (nSky - 1)) * total);
  runEdit(ses.player, { label: "Lavaröhre", symmetry: true }, function* (es) {
    /** @type {number[]} */
    const cy = samples.map((s) => (groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40) ?? Math.round(s.y) - 1) - cover - R);
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const Rb = Math.ceil(R + 2);
      for (let dx = -Rb; dx <= Rb; dx++)
        for (let dz = -Rb; dz <= Rb; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > R + 1.5) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    const wall = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      const h = hash01(x, y, z);
      return permOf(h < 0.45 ? "minecraft:basalt" : h < 0.8 ? "minecraft:blackstone" : "minecraft:smooth_basalt");
    };
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const y0 = cy[c.i];
      const g = groundY(es, x, z, y0 + cover + R + 14, cover + R + 30) ?? y0 + cover + R;
      const floorY = y0 - R + 1;
      for (let y = y0 - R - 1; y <= y0 + R + 1; y++) {
        if (y >= g) break; // Oberfläche bleibt
        const r = Math.hypot(c.d, y - y0);
        if (r <= R && y > floorY) es.set(x, y, z, A);
        else if (r <= R && y === floorY) es.set(x, y, z, permOf(hash01(x, z, seed) < 0.06 ? "minecraft:magma" : hash01(z, x, seed) < 0.5 ? "minecraft:smooth_basalt" : "minecraft:blackstone"));
        else if (r <= R + 1.3) {
          // erstarrte Lavaränder auf halber Höhe
          const rim = (y === y0 - 1 || y === y0) && c.d > R - 1.5;
          es.set(x, y, z, rim ? permOf("minecraft:smooth_basalt") : wall(x, y, z));
        }
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Oberlichter mit Schutthaufen
    for (const st of sky) {
      let bi = cum.findIndex((cv) => cv >= st - 0.01);
      if (bi < 0) bi = samples.length - 1;
      const s = samples[bi];
      const y0 = cy[bi];
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z) + (hash01(x, z, seed + 1) - 0.5) * 0.6;
          if (d > 2.6) continue;
          const g = groundY(es, x, z, y0 + cover + R + 14, cover + R + 30);
          if (g === null) continue;
          if (d <= 1.6) {
            for (let y = y0 + 1; y <= g; y++) es.set(x, y, z, A);
            // Schutt am Boden
            es.set(x, y0 - R + 2, z, permOf(hash01(x, z, seed + 2) < 0.5 ? "minecraft:gravel" : "minecraft:cobblestone"));
            if (d < 0.8) es.set(x, y0 - R + 3, z, permOf("minecraft:moss_block"));
          } else {
            es.set(x, g, z, permOf(hash01(x, z, seed + 3) < 0.5 ? "minecraft:mossy_cobblestone" : "minecraft:cobblestone"));
            if (y0 - R + 2 <= g && hash01(z, x, seed + 4) < 0.5) es.set(x, y0 - R + 2, z, permOf("minecraft:moss_carpet"));
          }
        }
      yield;
    }
  });
}

/**
 * Lavastrom durch eine Basaltwüste entlang der Pfad-Punkte (vom ersten oben zum letzten unten): ein glühender
 * Lavafluss folgt dem Gelände (der Spiegel fällt nur), eingefasst von erstarrten, leicht erhöhten Rändern aus Basalt,
 * Schwarzstein und Magma; auf der Lava treiben einzelne Krustenschollen. Ringsum liegt ein breiter Streifen schwarzes
 * Geröll aus Basalt, Schwarzstein, Tuff und Kies mit rauchenden Spalten. Breite des Stroms und der Wüste einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, desert:number}} o width = halbe Breite des Lavastroms, desert = halbe Breite der Wüste
 */
export function lavaFlow(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(1, Math.min(5, o.width)) + 0.5;
  const B = Math.max(W + 3, Math.min(20, o.desert));
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Lavastrom", symmetry: true }, function* (es) {
    /** @type {number[]} */
    const lvl = [];
    let last = Infinity;
    for (const s of samples) {
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
      last = Math.min(last, g ?? last);
      lvl.push(last);
    }
    if (lvl[0] === Infinity) return;
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(B);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > B) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    const rubble = (/** @type {number} */ x, /** @type {number} */ z) => {
      const h = hash01(x, z, seed);
      return permOf(h < 0.35 ? "minecraft:blackstone" : h < 0.6 ? "minecraft:basalt" : h < 0.75 ? "minecraft:tuff" : h < 0.9 ? "minecraft:gravel" : "minecraft:smooth_basalt");
    };
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const y = lvl[c.i];
      const g = groundY(es, x, z, y + 14, 40) ?? y;
      if (c.d <= W) {
        // Lavarinne: 2 tief, Krustenschollen
        for (let yy = Math.max(g, y) + 2; yy > y; yy--) es.set(x, yy, z, A);
        const crust = c.d < W - 1 && hash01(x, z, seed + 1) < 0.05;
        es.set(x, y, z, crust ? permOf("minecraft:basalt") : permOf("minecraft:lava"));
        es.set(x, y - 1, z, permOf("minecraft:lava"));
        es.set(x, y - 2, z, permOf("minecraft:blackstone"));
      } else if (c.d <= W + 1.5) {
        // erstarrter Rand, einen Block erhöht
        for (let yy = Math.min(g, y) - 2; yy <= y + 1; yy++) es.set(x, yy, z, permOf(hash01(x, yy, z) < 0.15 ? "minecraft:magma" : hash01(z, yy, x) < 0.5 ? "minecraft:basalt" : "minecraft:blackstone"));
        for (let yy = y + 2; yy <= Math.max(g, y) + 2; yy++) es.set(x, yy, z, A);
      } else {
        // schwarzes Geröll, Pflanzen weg, rauchende Spalten
        const top = Math.max(y, g);
        for (let yy = Math.min(g, y) + 1; yy < top; yy++) es.set(x, yy, z, permOf("minecraft:blackstone"));
        es.set(x, top, z, rubble(x, z));
        for (let yy = top + 1; yy <= top + 2; yy++) {
          const id = es.id(x, yy, z);
          if (id && id !== "minecraft:air") es.set(x, yy, z, A);
        }
        const h = hash01(z, x, seed + 2);
        if (h < 0.012) {
          es.set(x, top - 1, z, permOf("minecraft:hay_block"));
          es.set(x, top, z, permOf("minecraft:campfire"));
        } else if (h < 0.04) es.set(x, top, z, permOf("minecraft:magma"));
        else if (h < 0.06) es.set(x, top + 1, z, permOf(hash01(x, z, seed + 3) < 0.5 ? "minecraft:basalt" : "minecraft:blackstone"));
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Flussinsel mit Burgberg entlang der Pfad-Punkte (vom ersten oben zum letzten unten): ein Fluss teilt sich im
 * mittleren Abschnitt um eine Insel, aus der ein steiler, felsiger Berg aufragt – unten Wald und Gras, oben nackter Fels
 * mit einer kleinen Grasfläche auf dem Gipfel. Am Inselrand liegen Kiesstrände, und an beiden Ufern wächst ein
 * Uferwald. Breite der Flussarme, Inselgröße und Berghöhe einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, island:number, height:number}} o
 */
export function islandHill(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(2, Math.min(8, o.width));
  const Iw = Math.max(4, Math.min(12, o.island));
  const Hh = Math.max(4, Math.min(30, o.height));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 20) return err(ses.player, "Der Flusslauf ist zu kurz – mindestens 20 Blöcke von erstem bis letztem Punkt.");
  const iwAt = (/** @type {number} */ t) => (t <= 0.15 || t >= 0.85 ? 0 : Iw * Math.sin((Math.PI * (t - 0.15)) / 0.7));
  const reach = Iw + W + 5;
  runEdit(ses.player, { label: "Flussinsel mit Burgberg", symmetry: true }, function* (es) {
    /** @type {number[]} */
    const lvl = [];
    let last = Infinity;
    for (const s of samples) {
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
      last = Math.min(last, g ?? last);
      lvl.push(last);
    }
    if (lvl[0] === Infinity) return;
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const Rb = Math.ceil(reach);
      for (let dx = -Rb; dx <= Rb; dx++)
        for (let dz = -Rb; dz <= Rb; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > reach) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const kind = (/** @type {{d:number, i:number}} */ c) => {
      const iw = iwAt(cum[c.i] / total);
      if (iw >= 1 && c.d <= iw) return "island";
      if (c.d <= iw + W) return "water";
      return "bank";
    };
    const A = air();
    const Wt = permOf("minecraft:water");
    /** @type {[number, number, number][]} */
    const trees = [];
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const y = lvl[c.i];
      const g = groundY(es, x, z, y + Hh + 12, Hh + 30) ?? y;
      const t = kind(c);
      if (t === "water") {
        for (let yy = Math.max(g, y + 2) + 1; yy > y; yy--) es.set(x, yy, z, A);
        es.set(x, y, z, Wt);
        es.set(x, y - 1, z, Wt);
        es.set(x, y - 2, z, permOf(hash01(x, z, seed) < 0.6 ? "minecraft:gravel" : "minecraft:sand"));
      } else if (t === "island") {
        // Burgberg: steiler Kegel mit Gipfelfläche
        const tt = cum[c.i] / total;
        const iw = iwAt(tt);
        const rel = c.d / iw;
        const peak = Math.sin((Math.PI * (tt - 0.15)) / 0.7);
        const h = rel > 0.8 ? 1 : Math.max(1, Math.round(Hh * peak * Math.min(1, ((0.8 - rel) / 0.55) ** 0.6)));
        const top = y + h;
        for (let yy = Math.min(g, y) + 1; yy <= top; yy++) es.set(x, yy, z, permOf(yy === top ? (rel > 0.8 ? (hash01(x, z, seed + 1) < 0.7 ? "minecraft:gravel" : "minecraft:sand") : h > Hh * 0.55 && rel > 0.15 ? "minecraft:stone" : "minecraft:grass_block") : hash01(x, yy, z) < 0.3 ? "minecraft:andesite" : "minecraft:stone"));
        for (let yy = top + 1; yy <= Math.max(g, top) + 2; yy++) es.set(x, yy, z, A);
        if (rel <= 0.8 && h <= Hh * 0.55 && hash01(z, x, seed + 2) < 0.07) trees.push([x, top + 1, z]);
      } else {
        // Ufer: dicht bis zur Wasserhöhe, Uferwald
        let need = -Infinity;
        for (let dx = -1; dx <= 1; dx++)
          for (let dz = -1; dz <= 1; dz++) {
            const nb = cols.get(x + dx + "," + (z + dz));
            if (nb && kind(nb) === "water") need = Math.max(need, lvl[nb.i] + 1);
          }
        const top = need === -Infinity ? g : Math.max(g, need);
        for (let yy = g + 1; yy <= top; yy++) es.set(x, yy, z, permOf(yy === top ? "minecraft:grass_block" : "minecraft:dirt"));
        if (c.d > iwAt(cum[c.i] / total) + W + 2 && hash01(x, z, seed + 3) < 0.05) trees.push([x, top + 1, z]);
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    for (const [x, y, z] of trees) growTree(es, x, y, z, hash01(x, z, seed + 4) < 0.6 ? "oak" : "birch", hash01(z, x, seed + 5));
  });
}

/**
 * Sandsteinschlucht (Slot Canyon) entlang der Pfad-Punkte: eine sehr enge, tiefe Schlucht, die sich zusätzlich hin und
 * her windet. Die Wände aus gebändertem rotem Sandstein, glattem Sandstein, Terrakotta und roter Terrakotta sind vom
 * Wasser in geschwungenen Wellen ausgewaschen und nach oben enger, sodass nur ein schmaler Lichtspalt bleibt. Unten
 * liegt Sand mit einzelnen Pfützen. Breite und Tiefe einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, depth:number}} o width = halbe Breite unten, depth = Tiefe
 */
export function slotCanyon(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der Schlucht setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const w = Math.max(1, Math.min(3, o.width)) + 0.3;
  const D = Math.max(8, Math.min(40, o.depth));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const BANDS = ["minecraft:red_sandstone", "minecraft:orange_terracotta", "minecraft:smooth_red_sandstone", "minecraft:hardened_clay", "minecraft:red_sandstone", "minecraft:red_terracotta"];
  runEdit(ses.player, { label: "Sandsteinschlucht", symmetry: true }, function* (es) {
    /** @type {number[]} */
    const lvl = samples.map((s) => groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40) ?? Math.round(s.y) - 1);
    /** @type {Map<string, {u:number, i:number}>} */
    const cols = new Map();
    const reach = w + 4;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      // Schlängeln: Mittellinie seitlich versetzt
      const off = Math.sin(cum[i] / 4.5 + seed) * 1.6;
      const cx = s.x - ((b.z - a.z) / tl) * off;
      const cz = s.z + ((b.x - a.x) / tl) * off;
      const R = Math.ceil(reach);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(cx + dx);
          const z = Math.round(cz + dz);
          const u = Math.hypot(x - cx, z - cz);
          if (u > reach) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || u < old.u) cols.set(k, { u, i });
        }
    }
    yield;
    const A = air();
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const floor = lvl[c.i] - D;
      const g = Math.max(floor + 2, groundY(es, x, z, lvl[c.i] + 12, D + 30) ?? lvl[c.i]);
      const along = cum[c.i];
      let open = false;
      for (let y = floor; y <= g; y++) {
        const h = (y - floor) / D;
        const wave = w * (1 - 0.45 * h) + 0.9 * Math.sin(y / 2.2 + along / 3.1 + seed);
        const hw = y - floor <= 3 ? Math.max(0.8, wave) : Math.max(0.3, wave); // unten immer begehbar
        if (y > floor && c.u <= hw) {
          es.set(x, y, z, A);
          open = true;
        } else if (c.u <= hw + 2.5 || y === floor) {
          es.set(x, y, z, permOf(BANDS[((Math.floor(y / 2) % BANDS.length) + BANDS.length) % BANDS.length]));
        }
      }
      if (open) {
        es.set(x, floor, z, permOf("minecraft:sand"));
        if (hash01(x, z, seed) < 0.04) {
          es.set(x, floor, z, permOf("minecraft:water"));
          es.set(x, floor - 1, z, permOf("minecraft:sand"));
        }
      } else if (c.u <= w + 3) es.set(x, g, z, permOf("minecraft:red_sand"));
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Chinesische Mauer mit Wachtürmen entlang der Pfad-Punkte: eine breite Mauer aus Muster 1, die dem Gelände folgt
 * (oben ein gepflasterter Wehrgang, der in einzelnen Stufen steigt und fällt), außen mit Zinnen, innen mit niedriger
 * Brüstung. In regelmäßigen Abständen und an beiden Enden steht ein quadratischer Wachturm mit Durchgängen für den
 * Wehrgang, Fenstern, flachem Dach und Zinnenkranz. Mauerhöhe und Turmabstand einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{height:number, spacing:number}} o
 */
export function greatWall(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der Mauer setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const H = Math.max(4, Math.min(16, o.height));
  const sp = Math.max(10, Math.min(40, o.spacing));
  const wallP = picker(ses.s.pattern);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  runEdit(ses.player, { label: "Chinesische Mauer", symmetry: true }, function* (es) {
    // Wehrgang-Höhe: Boden + Höhe, höchstens ein Block Unterschied je Stützpunkt
    /** @type {number[]} */
    const tops = samples.map((s) => (groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 16, 48) ?? Math.round(s.y) - 1) + H);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < tops.length; i++) tops[i] = Math.max(tops[i - 1] - 1, Math.min(tops[i - 1] + 1, tops[i]));
      for (let i = tops.length - 2; i >= 0; i--) tops[i] = Math.max(tops[i + 1] - 1, Math.min(tops[i + 1] + 1, tops[i]));
    }
    /** @type {Map<string, {d:number, i:number, u:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > 2.6) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          const u = ((b.x - a.x) * (z - s.z) - (b.z - a.z) * (x - s.x)) / tl;
          if (!old || d < old.d) cols.set(k, { d, i, u });
        }
    }
    yield;
    const A = air();
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const top = tops[c.i];
      const g = groundY(es, x, z, top + 10, H + 40) ?? top - H;
      for (let y = Math.min(g, top - H) + 1; y <= top; y++) es.set(x, y, z, wallP());
      for (let y = top + 1; y <= top + 3; y++) es.set(x, y, z, A);
      if (c.d > 1.6) {
        es.set(x, top + 1, z, wallP());
        if (c.u > 0 && Math.floor(cum[c.i]) % 2 === 0) es.set(x, top + 2, z, wallP()); // Zinnen außen
      } else es.set(x, top, z, permOf("minecraft:polished_andesite")); // Wehrgang
      if (++n % 64 === 0) yield;
    }
    yield;
    // Wachtürme
    const at = [];
    for (let t = 0; t <= total + 0.01; t += sp) at.push(t);
    if (total - at[at.length - 1] > sp / 2) at.push(total);
    for (const tt of at) {
      let bi = cum.findIndex((cv) => cv >= tt - 0.01);
      if (bi < 0) bi = samples.length - 1;
      const s = samples[bi];
      const cx = Math.round(s.x);
      const cz = Math.round(s.z);
      const top = tops[bi];
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++) {
          const x = cx + dx;
          const z = cz + dz;
          const ring = Math.max(Math.abs(dx), Math.abs(dz)) === 3;
          const g = groundY(es, x, z, top + 12, H + 40) ?? top - H;
          for (let y = Math.min(g, top - H) + 1; y <= top; y++) es.set(x, y, z, wallP());
          es.set(x, top, z, permOf("minecraft:polished_andesite"));
          // Durchgang dort, wo der Wehrgang durch den Turm läuft
          let walk = false;
          for (let j = Math.max(0, bi - 6); j <= Math.min(samples.length - 1, bi + 6); j++) if (Math.hypot(x - samples[j].x, z - samples[j].z) <= 1.6) walk = true;
          for (let y = 1; y <= 5; y++) {
            let b = ring ? wallP() : A;
            if (ring && walk && y <= 3) b = A;
            else if (ring && y === 3 && (dx === 0 || dz === 0)) b = A; // Fenster
            es.set(x, top + y, z, b);
          }
          es.set(x, top + 6, z, wallP());
          if (ring && (dx + dz) % 2 === 0) es.set(x, top + 7, z, wallP());
        }
      yield;
    }
  });
}

const TRAILS = /** @type {Record<string, [string, number][]>} */ ({
  dirt: [
    ["minecraft:grass_path", 0.7],
    ["minecraft:coarse_dirt", 0.2],
    ["minecraft:dirt", 0.1],
  ],
  gravel: [
    ["minecraft:gravel", 0.75],
    ["minecraft:coarse_dirt", 0.15],
    ["minecraft:cobblestone", 0.1],
  ],
  sand: [
    ["minecraft:sandstone", 0.5],
    ["minecraft:smooth_sandstone", 0.2],
    ["minecraft:coarse_dirt", 0.2],
    ["minecraft:gravel", 0.1],
  ],
  stone: [
    ["minecraft:cobblestone", 0.5],
    ["minecraft:mossy_cobblestone", 0.25],
    ["minecraft:stone_bricks", 0.15],
    ["minecraft:gravel", 0.1],
  ],
});

/**
 * Trampelpfad entlang der Pfad-Punkte, der dem Boden folgt: die Oberfläche wird zu Erdweg, Kies oder Pflaster,
 * die Ränder fransen aus, Gras und Blumen auf dem Weg verschwinden. Höhe der Punkte ist egal.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, style:string}} o
 */
export function trail(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – der Weg folgt ihnen.");
  const samples = samplePath(ses.pathPoints, true);
  const mix = TRAILS[o.style] ?? TRAILS.dirt;
  const W = Math.max(0.5, o.width / 2);
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Trampelpfad", symmetry: true }, function* (es) {
    /** @type {Map<string, {d:number, y:number}>} */
    const cols = new Map();
    for (const s of samples) {
      const R = Math.ceil(W + 1);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, y: s.y });
        }
    }
    yield;
    let n = 0;
    for (const [k, c] of cols) {
      // Ränder ausfransen: im Randbereich nur ein Teil der Blöcke
      const edge = (c.d - (W - 0.5)) / 1.5;
      const [x, z] = k.split(",").map(Number);
      if (edge > 0 && hash01(x, z, seed) < edge) continue;
      if (c.d > W + 1) continue;
      const g = groundY(es, x, z, Math.round(c.y) + 12, 32);
      if (g === null || !NATURAL.test(es.id(x, g, z))) continue;
      let r = hash01(z, x, seed + 1);
      let id = mix[0][0];
      for (const [mid, p] of mix) {
        if (r < p) {
          id = mid;
          break;
        }
        r -= p;
      }
      es.set(x, g, z, permOf(id));
      // Gras/Blumen auf dem Weg entfernen
      const above = es.id(x, g + 1, z);
      if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, g + 1, z, air());
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Bachtal mit Trittsteinen entlang der Pfad-Punkte (vom ersten Punkt oben zum letzten unten): ein flacher Bach, der
 * dem Boden folgt (Wasserspiegel fällt nur, steigt nie – Hügel werden durchschnitten), mit Kiesbett, einem Ufer aus
 * Kies und Bruchstein, Schilf (Zuckerrohr) an den Ufern und in regelmäßigen Abständen einer Reihe Trittsteine quer
 * durch das Wasser. Die Ufer werden bis zur Wasserhöhe dicht gemacht, damit nichts ausläuft.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, stones:number, reeds:number}} o width = Breite, stones = Abstand der Trittsteine (0 = keine), reeds = Schilf in %
 */
export function brook(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const R = Math.max(0.5, o.width / 2);
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Bachtal", symmetry: true }, function* (es) {
    yield* brookGen(es, samples, o, R, seed);
  });
}

/**
 * Bach-Erzeugung als Generator (auch für den Quelltopf).
 * @param {import("../core/edit.js").EditSession} es
 * @param {{x:number,y:number,z:number}[]} samples
 * @param {{stones:number, reeds:number}} o
 * @param {number} R halbe Breite
 * @param {number} seed
 */
export function* brookGen(es, samples, o, R, seed) {
  // Wasserspiegel je Abtastpunkt: Bodenhöhe, aber nie höher als weiter oben
  /** @type {number[]} */
  const lvl = [];
  let last = Infinity;
  for (const s of samples) {
    const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
    last = Math.min(last, g ?? last);
    lvl.push(last);
  }
  if (lvl[0] === Infinity) return;
  yield;
  // Spalten: nächster Abtastpunkt bestimmt Wasserspiegel, Abstand zur Mitte und Länge entlang des Bachs
  /** @type {Map<string, {d:number, y:number, along:number, i:number}>} */
  const cols = new Map();
  let along = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (i > 0) along += Math.hypot(s.x - samples[i - 1].x, s.z - samples[i - 1].z);
    const Rb = Math.ceil(R + 3);
    for (let dx = -Rb; dx <= Rb; dx++)
      for (let dz = -Rb; dz <= Rb; dz++) {
        const x = Math.round(s.x + dx);
        const z = Math.round(s.z + dz);
        const d = Math.hypot(x - s.x, z - s.z);
        if (d > R + 2.5) continue;
        const k = x + "," + z;
        const old = cols.get(k);
        if (!old || d < old.d) cols.set(k, { d, y: lvl[i], along, i });
      }
  }
  yield;
  const Wt = permOf("minecraft:water");
  const A = air();
  const water = (/** @type {{d:number}} */ c) => c.d <= R;
  let n = 0;
  // Bach: Wasser bis zum Spiegel, darunter Kiesbett, darüber frei
  for (const [k, c] of cols) {
    if (!water(c)) continue;
    const [x, z] = k.split(",").map(Number);
    const depth = c.d < R - 1 ? 2 : 1;
    const g = groundY(es, x, z, c.y + 12, 24) ?? c.y;
    for (let y = Math.max(g, c.y + 1); y > c.y; y--) es.set(x, y, z, A);
    // Pflanzen über der alten Oberfläche entfernen
    const above = es.id(x, Math.max(g, c.y) + 1, z);
    if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, Math.max(g, c.y) + 1, z, A);
    for (let y = c.y - depth + 1; y <= c.y; y++) es.set(x, y, z, Wt);
    es.set(x, c.y - depth, z, permOf(hash01(x, z, seed) < 0.3 ? "minecraft:sand" : "minecraft:gravel"));
    if (++n % 64 === 0) yield;
  }
  yield;
  // Ufer: bis zur höchsten benachbarten Wasserhöhe dicht, oben Kies/Bruchstein, Schilf
  for (const [k, c] of cols) {
    if (water(c)) continue;
    const [x, z] = k.split(",").map(Number);
    let need = -Infinity;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const nb = cols.get(x + dx + "," + (z + dz));
        if (nb && water(nb)) need = Math.max(need, nb.y);
      }
    const g = groundY(es, x, z, c.y + 12, 24);
    if (g === null) continue;
    let top = g;
    if (need > -Infinity && g < need) {
      for (let y = g + 1; y <= need; y++) es.set(x, y, z, permOf("minecraft:dirt"));
      top = need;
    }
    const wet = need > -Infinity;
    const r = hash01(x, z, seed + 1);
    if (wet && (NATURAL.test(es.id(x, top, z)) || top > g)) {
      if (r * 100 < o.reeds * 0.4 && es.id(x, top + 1, z) === "minecraft:air" && top === need) {
        // Schilf am Wasser: Sand darunter, 1–3 Rohre hoch
        es.set(x, top, z, permOf("minecraft:sand"));
        const h = 1 + Math.floor(hash01(z, x, seed + 2) * 3);
        for (let j = 1; j <= h; j++) es.set(x, top + j, z, permOf("minecraft:reeds"));
      } else es.set(x, top, z, permOf(r < 0.55 ? "minecraft:gravel" : r < 0.8 ? "minecraft:cobblestone" : "minecraft:mossy_cobblestone"));
    } else if (c.d <= R + 1.5 && NATURAL.test(es.id(x, g, z)) && r < 0.3) es.set(x, g, z, permOf("minecraft:gravel"));
    if (++n % 64 === 0) yield;
  }
  yield;
  // Trittsteine: quer über den Bach, bündig mit der Wasseroberfläche, jeder zweite Block
  if (o.stones > 0) {
    let next = o.stones / 2;
    let al = 0;
    for (let i = 1; i < samples.length - 1; i++) {
      al += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z);
      if (al < next) continue;
      next += o.stones;
      const a = samples[i - 1];
      const b = samples[i + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / L;
      const nz = (b.x - a.x) / L;
      /** @type {Set<string>} */
      const seen = new Set();
      // von der Mitte aus jeder zweite Block (0, ±2, ±4 …)
      for (const t of [0, 2, -2, 4, -4].filter((q) => Math.abs(q) <= R)) {
        const x = Math.round(samples[i].x + nx * t);
        const z = Math.round(samples[i].z + nz * t);
        const c = cols.get(x + "," + z);
        if (!c || !water(c) || seen.has(x + "," + z)) continue;
        seen.add(x + "," + z);
        es.set(x, c.y, z, permOf(hash01(x, z, seed + 3) < 0.4 ? "minecraft:mossy_cobblestone" : "minecraft:stone"));
      }
    }
  }
}

/**
 * Quelltopf: am ersten Pfad-Punkt ein kreisrunder, trichterförmig tiefer, klarer Quellsee mit türkisem Grund
 * (Prismarin, Ton, Sand), Wasserspiegel = Bodenhöhe dort. Bei weiteren Punkten fließt ein Bach (wie „Bach mit
 * Trittsteinen“, aber ohne Steine) vom Quelltopf ab. Ufer werden dicht gemacht, am Rand liegen bemooste Steine.
 * @param {import("../core/state.js").Session} ses
 * @param {{radius:number, depth:number, width:number}} o
 */
export function spring(ses, o) {
  if (ses.pathPoints.length < 1) return err(ses.player, "Erst mit dem Pfad-Werkzeug einen Punkt setzen (die Quelle) – weitere Punkte geben den Lauf des Bachs vor.");
  const c = ses.pathPoints[0];
  const R = Math.max(2, Math.min(10, o.radius));
  const D = Math.max(2, Math.min(16, o.depth));
  const seed = Math.floor(Math.random() * 100000);
  const samples = ses.pathPoints.length >= 2 ? samplePath(ses.pathPoints, true) : [];
  runEdit(ses.player, { label: "Quelltopf", symmetry: true }, function* (es) {
    const g0 = groundY(es, c.x, c.z, c.y + 12, 40);
    if (g0 === null) return;
    const wl = g0;
    if (samples.length) yield* brookGen(es, samples, { stones: 0, reeds: 30 }, Math.max(0.5, o.width / 2), seed);
    const A = air();
    const Wt = permOf("minecraft:water");
    let n = 0;
    for (let dx = -R - 2; dx <= R + 2; dx++)
      for (let dz = -R - 2; dz <= R + 2; dz++) {
        const d = Math.hypot(dx, dz);
        const x = c.x + dx;
        const z = c.z + dz;
        if (d <= R + 0.4) {
          // Trichter: in der Mitte am tiefsten
          const depth = Math.max(1, Math.round(D * (1 - Math.min(1, d / (R + 0.5)) ** 1.5)));
          for (let y = wl + 4; y > wl; y--) es.set(x, y, z, A);
          for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, Wt);
          const r = hash01(x, z, seed);
          es.set(x, wl - depth, z, permOf(d < R * 0.6 ? (r < 0.6 ? "minecraft:prismarine" : "minecraft:clay") : r < 0.5 ? "minecraft:clay" : "minecraft:sand"));
        } else if (d <= R + 2.4) {
          if (es.id(x, wl, z) === "minecraft:water") continue; // abfließender Bach
          const g = groundY(es, x, z, wl + 12, 24);
          if (g === null) continue;
          if (g < wl) {
            for (let y = g + 1; y < wl; y++) es.set(x, y, z, permOf("minecraft:dirt"));
            es.set(x, wl, z, permOf("minecraft:grass_block"));
          }
          const top = Math.max(g, wl);
          if (d <= R + 1.4 && hash01(z, x, seed + 1) < 0.25 && NATURAL.test(es.id(x, top, z))) {
            es.set(x, top, z, permOf("minecraft:mossy_cobblestone"));
          } else if (hash01(x, z, seed + 2) < 0.2 && es.id(x, top + 1, z) === "minecraft:air" && /grass_block|dirt/.test(es.id(x, top, z) ?? "")) {
            es.set(x, top + 1, z, permOf("minecraft:fern"));
          }
        }
        if (++n % 64 === 0) yield;
      }
  });
}

/**
 * Flussinsel mit Kiesbank entlang der Pfad-Punkte (vom ersten oben zum letzten unten): ein Fluss, der dem Boden folgt
 * (Wasserspiegel fällt nur) und sich im mittleren Abschnitt um eine längliche, bewaldete Insel teilt. Die Insel hat
 * an beiden Spitzen und am Rand Kiesbänke, innen Gras und Bäume. Die Ufer werden dicht gemacht.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, island:number}} o width = Breite jedes Flussarms, island = halbe Breite der Insel
 */
export function riverIsland(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(2, Math.min(8, o.width));
  const Iw = Math.max(2, Math.min(10, o.island));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 16) return err(ses.player, "Der Flusslauf ist zu kurz – mindestens 16 Blöcke von erstem bis letztem Punkt.");
  /** halbe Inselbreite an der Stelle t (0..1): Insel im mittleren Abschnitt, spitz zulaufend @param {number} t */
  const iwAt = (t) => (t <= 0.2 || t >= 0.8 ? 0 : Iw * Math.sin((Math.PI * (t - 0.2)) / 0.6));
  const reach = Iw + W + 3;
  runEdit(ses.player, { label: "Flussinsel", symmetry: true }, function* (es) {
    /** @type {number[]} */
    const lvl = [];
    let last = Infinity;
    for (const s of samples) {
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
      last = Math.min(last, g ?? last);
      lvl.push(last);
    }
    if (lvl[0] === Infinity) return;
    yield;
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const Rb = Math.ceil(reach);
      for (let dx = -Rb; dx <= Rb; dx++)
        for (let dz = -Rb; dz <= Rb; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > reach) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const kind = (/** @type {{d:number, i:number}} */ c) => {
      const iw = iwAt(cum[c.i] / total);
      if (iw >= 0.8 && c.d <= iw) return "island";
      if (c.d <= iw + W) return "water";
      return "bank";
    };
    const A = air();
    const Wt = permOf("minecraft:water");
    let n = 0;
    /** @type {[number, number, number][]} */
    const trees = [];
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const y = lvl[c.i];
      const g = groundY(es, x, z, y + 12, 24) ?? y;
      const t = kind(c);
      if (t === "bank") continue;
      for (let yy = Math.max(g, y + 1) + 1; yy > y + 1; yy--) es.set(x, yy, z, A);
      if (t === "water") {
        es.set(x, y + 1, z, A);
        const iw = iwAt(cum[c.i] / total);
        const mid = Math.abs(c.d - (iw + W / 2)) < W / 4 + 0.3;
        const depth = mid && W >= 3 ? 2 : 1;
        for (let yy = y - depth + 1; yy <= y; yy++) es.set(x, yy, z, Wt);
        es.set(x, y - depth, z, permOf(hash01(x, z, seed) < 0.6 ? "minecraft:gravel" : "minecraft:sand"));
      } else {
        // Insel: eins über dem Wasser, Rand und Spitzen als Kiesbank
        const iw = iwAt(cum[c.i] / total);
        for (let yy = Math.min(g, y) + 1; yy <= y; yy++) es.set(x, yy, z, permOf("minecraft:dirt"));
        es.set(x, y, z, permOf("minecraft:dirt"));
        const shoal = c.d > iw - 1.5 || iw < 2.5;
        es.set(x, y + 1, z, permOf(shoal ? (hash01(z, x, seed) < 0.75 ? "minecraft:gravel" : "minecraft:sand") : "minecraft:grass_block"));
        es.set(x, y + 2, z, A);
        if (!shoal && c.d < iw - 2 && hash01(x, z, seed + 5) < 0.08) trees.push([x, y + 2, z]);
        else if (!shoal && hash01(x, z, seed + 6) < 0.25) es.set(x, y + 2, z, permOf("minecraft:short_grass"));
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Ufer dicht bis zur höchsten benachbarten Wasserhöhe
    for (const [k, c] of cols) {
      if (kind(c) !== "bank") continue;
      const [x, z] = k.split(",").map(Number);
      let need = -Infinity;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const nb = cols.get(x + dx + "," + (z + dz));
          if (nb && kind(nb) === "water") need = Math.max(need, lvl[nb.i]);
        }
      if (need === -Infinity) continue;
      const g = groundY(es, x, z, need + 12, 24);
      if (g === null) continue;
      if (g < need) {
        for (let yy = g + 1; yy < need; yy++) es.set(x, yy, z, permOf("minecraft:dirt"));
        es.set(x, need, z, permOf(hash01(x, z, seed + 2) < 0.5 ? "minecraft:gravel" : "minecraft:grass_block"));
      } else if (NATURAL.test(es.id(x, g, z) ?? "") && hash01(x, z, seed + 3) < 0.5) es.set(x, g, z, permOf("minecraft:gravel"));
      if (++n % 64 === 0) yield;
    }
    // Bäume auf der Insel
    for (const [x, y, z] of trees) growTree(es, x, y, z, hash01(x, z, seed + 7) < 0.6 ? "oak" : "birch", hash01(z, x, seed + 8));
  });
}

/**
 * Flussinsel-Labyrinth wie im Spreewald entlang der Pfad-Punkte (vom ersten oben zum letzten unten): der Fluss teilt
 * sich in mehrere schmale, leicht geschwungene Kanäle, die durch Querkanäle verbunden sind. Dazwischen liegen flache,
 * mit Erlen und Birken bewaldete Inseln mit Farn und Gras. Über manche Kanäle führen Holzstege mit Geländer, unter
 * denen ein Boot hindurchpasst. Die Ufer am Rand werden dicht gemacht. Breite und Kanalbreite einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, canal:number}} o width = halbe Breite des Labyrinths, canal = Breite der Kanäle
 */
export function spreewald(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const B = Math.max(8, Math.min(30, o.width));
  const w = Math.max(2, Math.min(4, o.canal));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 20) return err(ses.player, "Der Flusslauf ist zu kurz – mindestens 20 Blöcke von erstem bis letztem Punkt.");
  // Längskanäle gleichmäßig über die Breite, der äußerste liegt am Rand
  const lanes = Math.max(2, Math.round((2 * B) / (w + 6)));
  const S = (2 * B) / lanes;
  const C = 12; // Abstand der Querkanäle
  /** seitliche Lage des Längskanals j an der Stelle s @param {number} j @param {number} s */
  const laneU = (j, s) => -B + j * S + (j > 0 && j < lanes ? 1.5 * Math.sin(s / 9 + j * 2.1 + seed) : 0);
  runEdit(ses.player, { label: "Spreewald", symmetry: true }, function* (es) {
    /** @type {number[]} */
    const lvl = [];
    let last = Infinity;
    for (const s of samples) {
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
      last = Math.min(last, g ?? last);
      lvl.push(last);
    }
    if (lvl[0] === Infinity) return;
    yield;
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    const reach = B + w / 2 + 2;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const Rb = Math.ceil(reach);
      for (let dx = -Rb; dx <= Rb; dx++)
        for (let dz = -Rb; dz <= Rb; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > reach) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    /** Lage einer Spalte: s = entlang, u = seitlich (mit Vorzeichen) @param {number} x @param {number} z @param {number} i */
    const su = (x, z, i) => {
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const tx = (b.x - a.x) / tl;
      const tz = (b.z - a.z) / tl;
      const px = x - samples[i].x;
      const pz = z - samples[i].z;
      return { s: cum[i] + px * tx + pz * tz, u: px * -tz + pz * tx };
    };
    /** "water", "island", "bridge" oder "bank" @param {number} s @param {number} u */
    const kind = (s, u) => {
      if (s < 0 || s > total) return "bank";
      if (u < -B - w / 2 || u > B + w / 2) return "bank";
      for (let j = 0; j <= lanes; j++) {
        if (Math.abs(u - laneU(j, s)) > w / 2) continue;
        // Steg über diesen Längskanal (nicht an den Außenkanälen)
        const k = Math.floor(s / C);
        if (j > 0 && j < lanes && s > 4 && s < total - 4 && Math.abs(s - (k * C + C / 2)) < 1 && hash01(k, j, seed + 9) < 0.5) return "bridge";
        return "water";
      }
      // Querkanäle zwischen zwei Längskanälen
      const k = Math.round(s / C);
      const j = Math.floor((u + B) / S);
      if (s > 3 && s < total - 3 && Math.abs(s - k * C) <= w / 2 && hash01(k, j, seed + 3) < 0.6) return "water";
      if (u < -B || u > B) return "bank";
      return "island";
    };
    const A = air();
    const Wt = permOf("minecraft:water");
    /** @type {Map<string, string>} */
    const kinds = new Map();
    /** @type {[number, number, number][]} */
    const trees = [];
    /** @type {[number, number, number, boolean][]} Stegbretter: x, y, z, Rand */
    const deck = [];
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const p = su(x, z, c.i);
      const t = kind(p.s, p.u);
      kinds.set(k, t);
      if (t === "bank") continue;
      const y = lvl[c.i];
      const g = groundY(es, x, z, y + 12, 24) ?? y;
      for (let yy = Math.max(g, y + 2) + 1; yy > y + 1; yy--) es.set(x, yy, z, A);
      if (t === "island") {
        for (let yy = Math.min(g, y) + 1; yy <= y; yy++) es.set(x, yy, z, permOf("minecraft:dirt"));
        es.set(x, y + 1, z, permOf(hash01(x, z, seed) < 0.1 ? "minecraft:podzol" : "minecraft:grass_block"));
        const h = hash01(z, x, seed + 1);
        if (h < 0.05) trees.push([x, y + 2, z]);
        else if (h < 0.3) es.set(x, y + 2, z, permOf(h < 0.15 ? "minecraft:fern" : "minecraft:short_grass"));
      } else {
        es.set(x, y + 1, z, A);
        es.set(x, y, z, Wt);
        es.set(x, y - 1, z, Wt);
        es.set(x, y - 2, z, permOf(hash01(x, z, seed + 2) < 0.5 ? "minecraft:mud" : "minecraft:clay"));
        if (t === "bridge") deck.push([x, y + 2, z, false]);
        else if (hash01(x, z, seed + 4) < 0.03) es.set(x, y + 1, z, permOf("minecraft:waterlily"));
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Stege: Bretter eins über der Insel, Geländer an den Stegrändern (dort, wo das Nachbarfeld kein Steg ist)
    const isDeck = (/** @type {number} */ x, /** @type {number} */ z) => kinds.get(x + "," + z) === "bridge";
    for (const [x, y, z] of deck) {
      es.set(x, y, z, permOf("minecraft:oak_planks"));
      const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => !isDeck(x + ox, z + oz) && kinds.get(x + ox + "," + (z + oz)) === "water");
      if (side) es.set(x, y + 1, z, permOf("minecraft:oak_fence"));
    }
    yield;
    // Ufer dicht bis zur höchsten benachbarten Wasserhöhe
    for (const [k, c] of cols) {
      if (kinds.get(k) !== "bank") continue;
      const [x, z] = k.split(",").map(Number);
      let need = -Infinity;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const nk = x + dx + "," + (z + dz);
          const nb = cols.get(nk);
          if (nb && kinds.get(nk) !== "bank") need = Math.max(need, lvl[nb.i] + 1);
        }
      if (need === -Infinity) continue;
      const g = groundY(es, x, z, need + 12, 24);
      if (g === null || g >= need) continue;
      for (let yy = g + 1; yy < need; yy++) es.set(x, yy, z, permOf("minecraft:dirt"));
      es.set(x, need, z, permOf("minecraft:grass_block"));
      if (++n % 64 === 0) yield;
    }
    // Erlen (Eichen) und Birken auf den Inseln
    for (const [x, y, z] of trees) growTree(es, x, y, z, hash01(x, z, seed + 7) < 0.6 ? "oak" : "birch", hash01(z, x, seed + 8));
  });
}

/**
 * Blockgletscher entlang der Pfad-Punkte (vom ersten oben im Kar zum letzten unten): ein langsam fließender
 * Schuttstrom aus Felsblöcken (Stein, Andesit, Bruchstein, Tuff, etwas Moos) mit einem Kern aus Packeis darunter. Die
 * Oberfläche ist buckelig, quer liegen bogenförmige Wülste, die zur Stirn hin kräftiger werden; die Stirn ist steil,
 * und dort sowie in einzelnen Spalten schaut das Eis heraus. An den Rändern liegt Kies. Breite und Dicke einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, thick:number}} o width = halbe Breite, thick = Dicke
 */
export function rockGlacier(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben im Kar anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(3, Math.min(16, o.width));
  const T = Math.max(3, Math.min(14, o.thick));
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 12) return err(ses.player, "Der Blockgletscher ist zu kurz – mindestens 12 Blöcke von erstem bis letztem Punkt.");
  const seed = Math.floor(Math.random() * 100000);
  const hw = (/** @type {number} */ t) => W * (0.8 + 0.3 * t); // unten etwas breiter (Zunge)
  const ROCKS = ["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone", "minecraft:tuff", "minecraft:andesite", "minecraft:mossy_cobblestone"];
  runEdit(ses.player, { label: "Blockgletscher", symmetry: true }, function* (es) {
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(W * 1.1 + 2);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > hw(cum[i] / total) + 1.5) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const along = cum[c.i];
      const t = along / total;
      const w = hw(t);
      const s = samples[c.i];
      const g = groundY(es, x, z, Math.round(s.y) + 20, 50);
      if (g === null) continue;
      if (c.d > w) {
        // Kiesrand
        if (NATURAL.test(es.id(x, g, z) ?? "") || hash01(x, z, seed) < 0.5) es.set(x, g, z, permOf(hash01(z, x, seed) < 0.7 ? "minecraft:gravel" : "minecraft:cobblestone"));
        continue;
      }
      // Querschnitt gewölbt, Stirn steil, oben flacher Anlauf
      const prof = Math.sqrt(Math.max(0, 1 - (c.d / (w + 0.5)) ** 2));
      const front = Math.min(1, (total - along) / 2.5);
      const back = Math.min(1, along / 6 + 0.3);
      // Wülste: Bögen quer zur Fließrichtung, zur Stirn hin höher
      const ridge = Math.max(0, Math.sin((along + (c.d * c.d) / (w * 1.5)) / 2.2)) * (0.8 + 1.6 * t);
      const bump = hash01(x, z, seed + 1) < 0.25 ? 1 : 0;
      const th = Math.max(1, Math.round((T * prof + ridge) * front * back) + bump);
      const top = g + th;
      const crack = t > 0.15 && t < 0.85 && c.d < w * 0.6 && hash01(x, z, seed + 2) < 0.025;
      const iceFront = front < 1 && hash01(z, x, seed + 3) < 0.5;
      for (let y = g + 1; y <= top; y++) {
        const fromTop = top - y;
        const core = fromTop >= 2 && c.d < w * 0.75;
        let b = core ? "minecraft:packed_ice" : ROCKS[Math.floor(hash01(x + y, z, seed + 4) * ROCKS.length)];
        if (iceFront && fromTop <= 1 && y > g + 1) b = "minecraft:packed_ice";
        if (crack && fromTop < 2) {
          es.set(x, y, z, A);
          continue;
        }
        es.set(x, y, z, permOf(b));
      }
      // Pflanzen über dem Schutt entfernen
      for (let y = top + 1; y <= top + 2; y++) {
        const id = es.id(x, y, z);
        if (id && id !== "minecraft:air" && !isSolidId(id)) es.set(x, y, z, A);
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Karawanenweg durch die Dünen entlang der Pfad-Punkte: ein breiter Streifen Wüste mit schräg verlaufenden Sanddünen,
 * durch die ein flacher, festgetretener Weg aus Sand mit Sandsteinplatten führt. An jedem Pfad-Punkt liegt neben dem
 * Weg eine kleine Oase – Wasserloch mit Grasrand, Schilf und Palmen –, um die herum die Dünen auslaufen. Auf den Dünen
 * stehen vereinzelt tote Büsche und Kakteen. Breite, Dünenhöhe und Größe der Oasen einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, dune:number, oasis:number}} o width = halbe Breite, dune = Dünenhöhe, oasis = Radius der Oasen
 */
export function caravanDunes(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – an jedem Punkt entsteht eine Oase.");
  const samples = samplePath(ses.pathPoints, true);
  const B = Math.max(8, Math.min(30, o.width));
  const Hd = Math.max(2, Math.min(10, o.dune));
  const Ro = Math.max(2, Math.min(6, o.oasis));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 12) return err(ses.player, "Der Weg ist zu kurz – mindestens 12 Blöcke von erstem bis letztem Punkt.");
  /** Tangente an der Stelle i @param {number} i */
  const tan = (i) => {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  };
  // Oasen neben dem Weg, abwechselnd links und rechts
  const oases = ses.pathPoints.map((p, j) => {
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dd = Math.hypot(samples[i].x - p.x, samples[i].z - p.z);
      if (dd < bd) {
        bd = dd;
        bi = i;
      }
    }
    const tg = tan(bi);
    const side = j % 2 === 0 ? 1 : -1;
    return { x: Math.round(p.x - tg.z * side * (Ro + 4)), z: Math.round(p.z + tg.x * side * (Ro + 4)), y: Math.round(p.y) };
  });
  runEdit(ses.player, { label: "Karawanenweg", symmetry: true }, function* (es) {
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(B);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > B) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    // Bodenhöhe je Stützpunkt
    /** @type {number[]} */
    const lvl = samples.map((s) => groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40) ?? Math.round(s.y) - 1);
    yield;
    const A = air();
    const SAND = permOf("minecraft:sand");
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const s = samples[c.i];
      const tg = tan(c.i);
      const u = (x - s.x) * -tg.z + (z - s.z) * tg.x;
      const along = cum[c.i] + (x - s.x) * tg.x + (z - s.z) * tg.z;
      const base = lvl[c.i];
      const g = groundY(es, x, z, base + Hd + 12, 40) ?? base;
      const au = Math.abs(u);
      // Dünen: schräge Kämme, zur Wegmitte und zum Rand hin flach, um Oasen herum auslaufend
      const ridge = Math.max(0, Math.sin((along + u * 0.8) / 4.5 + fbm(x / 9 + seed, 0.2, z / 9, 1) * 2));
      const inner = Math.min(1, Math.max(0, (au - 2.5) / 4));
      const outer = Math.min(1, Math.max(0, (B - au) / 4));
      const dO = Math.min(...oases.map((q) => Math.hypot(x - q.x, z - q.z)));
      const nearO = Math.min(1, Math.max(0, (dO - Ro - 3) / 4));
      const h = Math.round(Hd * ridge * ridge * inner * outer * nearO);
      const top = base + h;
      for (let y = Math.max(g, top) + 2; y > top; y--) es.set(x, y, z, A);
      for (let y = Math.min(g, top - 3); y <= top; y++) es.set(x, y, z, y < top - 2 ? permOf("minecraft:sandstone") : SAND);
      if (au <= 1.5) {
        if (hash01(x, z, seed) < 0.18) es.set(x, top, z, permOf("minecraft:smooth_sandstone")); // Wegplatten
      } else {
        const r = hash01(z, x, seed + 1);
        if (r < 0.012) es.set(x, top + 1, z, permOf("minecraft:deadbush"));
        else if (r < 0.016 && h <= 1) for (let y = 1; y <= 2; y++) es.set(x, top + y, z, permOf("minecraft:cactus"));
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Oasen
    for (const q of oases) {
      const og = groundY(es, q.x, q.z, q.y + Hd + 12, 40);
      if (og === null) continue;
      const R = Ro + 2;
      /** @type {[number, number][]} */
      const ring = [];
      for (let dx = -R - 1; dx <= R + 1; dx++)
        for (let dz = -R - 1; dz <= R + 1; dz++) {
          const dd = Math.hypot(dx, dz) + (hash01(q.x + dx, q.z + dz, seed + 2) - 0.5) * 0.6;
          if (dd > R + 0.5) continue;
          const x = q.x + dx;
          const z = q.z + dz;
          for (let y = og + 1; y <= og + Hd + 4; y++) es.set(x, y, z, A);
          if (dd <= Ro) {
            es.set(x, og - 2, z, SAND);
            es.set(x, og - 1, z, permOf("minecraft:water"));
            es.set(x, og, z, permOf("minecraft:water"));
            if (hash01(x, z, seed + 3) < 0.08) es.set(x, og + 1, z, permOf("minecraft:waterlily"));
          } else {
            for (let y = og - 3; y < og; y++) es.set(x, y, z, permOf("minecraft:dirt"));
            es.set(x, og, z, permOf("minecraft:grass_block"));
            const r = hash01(x, z, seed + 4);
            if (dd <= Ro + 1.2 && r < 0.35) for (let y = 1; y <= 2; y++) es.set(x, og + y, z, permOf("minecraft:reeds"));
            else if (r < 0.4) es.set(x, og + 1, z, permOf(r < 0.25 ? "minecraft:short_grass" : "minecraft:fern"));
            else if (dd > Ro + 1.2) ring.push([x, z]);
          }
        }
      // 2–3 Palmen am Rand
      ring.sort((a, b) => hash01(a[0], a[1], seed + 5) - hash01(b[0], b[1], seed + 5));
      /** @type {[number, number][]} */
      const placed = [];
      for (const [x, z] of ring) {
        if (placed.length >= 3) break;
        if (!placed.every(([px, pz]) => Math.abs(px - x) + Math.abs(pz - z) >= 4)) continue;
        growPalm(es, x, og + 1, z, hash01(z, x, seed + 6));
        placed.push([x, z]);
      }
      yield;
    }
  });
}

/**
 * Gletscherzunge entlang der Pfad-Punkte (vom ersten Punkt oben im Tal zum letzten unten): ein gewölbter Eisstrom aus
 * Packeis, oben mit Schnee, der zum Ende hin schmaler und dünner wird. Quer verlaufen Spalten mit Blaueis-Rändern,
 * an den Seiten liegen Moränen aus Kies und Geröll, und vor der Gletscherstirn liegt ein Schmelzwassersee mit
 * Eisschollen. Breite und Dicke einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, thick:number}} o width = halbe Breite oben, thick = Eisdicke oben
 */
export function glacierTongue(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben im Tal anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(3, Math.min(16, o.width));
  const T = Math.max(3, Math.min(20, o.thick));
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 12) return err(ses.player, "Der Gletscher ist zu kurz – mindestens 12 Blöcke von erstem bis letztem Punkt.");
  const seed = Math.floor(Math.random() * 100000);
  const hw = (/** @type {number} */ t) => W * (1 - 0.45 * t);
  const th = (/** @type {number} */ t) => 2 + (T - 2) * (1 - t);
  const last = samples[samples.length - 1];
  const prev = samples[Math.max(0, samples.length - 4)];
  const dl = Math.hypot(last.x - prev.x, last.z - prev.z) || 1;
  const Lr = Math.max(3, Math.round(hw(1) * 0.9));
  const lake = { x: Math.round(last.x + ((last.x - prev.x) / dl) * Lr * 0.7), z: Math.round(last.z + ((last.z - prev.z) / dl) * Lr * 0.7) };
  runEdit(ses.player, { label: "Gletscherzunge", symmetry: true }, function* (es) {
    /** @type {Map<string, {d:number, i:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(W + 3);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > hw(cum[i] / total) + 2.5) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, i });
        }
    }
    yield;
    const A = air();
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const t = cum[c.i] / total;
      const w = hw(t);
      const s = samples[c.i];
      const g = groundY(es, x, z, Math.round(s.y) + 24, 60);
      if (g === null) continue;
      if (c.d > w) {
        // Seitenmoräne
        const r = hash01(x, z, seed);
        if (NATURAL.test(es.id(x, g, z) ?? "") || c.d <= w + 1.2) es.set(x, g, z, permOf(r < 0.5 ? "minecraft:gravel" : r < 0.8 ? "minecraft:cobblestone" : "minecraft:andesite"));
        if (c.d <= w + 1.2 && r < 0.35) es.set(x, g + 1, z, permOf("minecraft:cobblestone"));
        continue;
      }
      const top = g + Math.max(1, Math.round(th(t) * Math.sqrt(Math.max(0, 1 - (c.d / (w + 0.5)) ** 2))));
      // Querspalten: alle 7 Blöcke, nicht am Rand
      const ph = (cum[c.i] + (hash01(c.i, 0, seed) - 0.5) * 0.6) % 7;
      const crevasse = t > 0.1 && t < 0.9 && c.d < w * 0.8 && ph < 0.9;
      const lip = t > 0.1 && t < 0.9 && c.d < w * 0.8 && ph >= 0.9 && ph < 2;
      for (let y = g + 1; y <= top; y++) {
        let b = "minecraft:packed_ice";
        if (crevasse && y > g + 1) b = "";
        else if (y === top) b = lip ? "minecraft:blue_ice" : t < 0.55 ? "minecraft:snow" : hash01(x, y, z) < 0.6 ? "minecraft:packed_ice" : "minecraft:snow";
        else if (crevasse || lip) b = "minecraft:blue_ice";
        es.set(x, y, z, b ? permOf(b) : A);
      }
      // Pflanzen über dem Eis entfernen
      for (let y = top + 1; y <= top + 2; y++) {
        const id = es.id(x, y, z);
        if (id && id !== "minecraft:air" && !isSolidId(id)) es.set(x, y, z, A);
      }
      if (++n % 64 === 0) yield;
    }
    yield;
    // Schmelzwassersee vor der Stirn
    let wl = Infinity;
    for (let dx = -Lr - 2; dx <= Lr + 2; dx++)
      for (let dz = -Lr - 2; dz <= Lr + 2; dz++) {
        if (Math.hypot(dx, dz) > Lr + 2) continue;
        const g = groundY(es, lake.x + dx, lake.z + dz, Math.round(last.y) + 24, 60);
        // nur echter Boden, nicht das Eis
        let y = g;
        while (y !== null && /ice|snow/.test(es.id(lake.x + dx, y, lake.z + dz) ?? "")) y--;
        if (y !== null) wl = Math.min(wl, y);
      }
    if (wl === Infinity) return;
    for (let dx = -Lr - 2; dx <= Lr + 2; dx++)
      for (let dz = -Lr - 2; dz <= Lr + 2; dz++) {
        const d = Math.hypot(dx, dz);
        const x = lake.x + dx;
        const z = lake.z + dz;
        if (d <= Lr + 0.4) {
          const depth = d < Lr * 0.5 ? 3 : d < Lr * 0.8 ? 2 : 1;
          for (let y = wl + 20; y > wl; y--) es.set(x, y, z, A); // auch Eis der Stirn abbrechen
          for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, permOf("minecraft:water"));
          es.set(x, wl - depth, z, permOf(hash01(x, z, seed + 4) < 0.5 ? "minecraft:gravel" : "minecraft:clay"));
          if (d < Lr - 1 && hash01(z, x, seed + 5) < 0.08) es.set(x, wl, z, permOf("minecraft:packed_ice")); // Eisscholle
        } else if (d <= Lr + 2.4) {
          if (isSolidId(es.id(x, wl, z) ?? "minecraft:air")) continue;
          let y = wl;
          while (y > wl - 12 && !isSolidId(es.id(x, y, z) ?? "minecraft:air")) y--;
          for (let yy = y + 1; yy <= wl; yy++) es.set(x, yy, z, permOf(yy === wl ? "minecraft:gravel" : "minecraft:dirt"));
        }
      }
  });
}

/**
 * Vulkaninsel-Kette: an jedem Pfad-Punkt (aufs Meer gesetzt) wächst vom Meeresgrund eine kleine Vulkaninsel – ein
 * Kegel aus Basalt, Schwarzstein und Tuff mit Sandstrand am Fuß, oben ein Krater mit Lavasee und an einer Flanke ein
 * glühender Lavastrom (Magma) bis zum Wasser. Größe einstellbar, die Inseln werden abwechselnd etwas größer/kleiner.
 * @param {import("../core/state.js").Session} ses
 * @param {{size:number}} o size = Inselradius
 */
export function volcanoChain(ses, o) {
  if (ses.pathPoints.length < 1) return err(ses.player, "Erst mit dem Pfad-Werkzeug Punkte aufs Meer setzen – jeder Punkt wird eine Insel.");
  const pts = ses.pathPoints.slice();
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Vulkaninseln", symmetry: true }, function* (es) {
    for (let n = 0; n < pts.length; n++) {
      const c = pts[n];
      const Ri = Math.max(4, Math.round(Math.max(4, Math.min(14, o.size)) * (n % 2 ? 0.75 : 1) * (0.9 + 0.2 * hash01(n, 0, seed))));
      const Hc = Math.max(5, Math.round(Ri * 1.3));
      // Wasserspiegel am Punkt suchen, sonst Boden
      let wl = c.y - 1;
      for (let y = c.y + 2; y >= c.y - 8; y--)
        if (es.id(c.x, y, c.z) === "minecraft:water") {
          wl = y;
          break;
        }
      const flowA = hash01(n, 1, seed) * Math.PI * 2; // Richtung des Lavastroms
      const fx = Math.cos(flowA);
      const fz = Math.sin(flowA);
      const cr = Math.max(1.5, Ri * 0.22); // Kraterradius
      const peak = wl + Hc;
      for (let dx = -Ri - 1; dx <= Ri + 1; dx++)
        for (let dz = -Ri - 1; dz <= Ri + 1; dz++) {
          const x = c.x + dx;
          const z = c.z + dz;
          const d = Math.hypot(dx, dz) * (0.92 + 0.16 * hash01(x, z, seed));
          if (d > Ri && Math.hypot(dx, dz) > cr + 1.6) continue;
          // Kegel, oben Krater
          let top = wl + Math.round(Hc * (1 - d / Ri) ** 1.2) - (d < Ri * 0.85 ? 0 : 1);
          const dt = Math.hypot(dx, dz); // Krater und Rand ohne Rauschen, damit die Lava sicher eingefasst ist
          const crater = dt <= cr;
          const rim = dt <= cr + 1.6;
          if (crater) top = peak - 3;
          else if (rim) top = Math.max(top, peak - 1);
          // Lavastrom: Streifen von der Kraterkante bergab
          const along = dx * fx + dz * fz;
          const across = Math.abs(-dx * fz + dz * fx);
          const flow = along > cr && across < 1.1 && top > wl;
          let y = top;
          while ((y > wl - 30 && !isSolidId(es.id(x, y, z) ?? "minecraft:air")) || y === top) {
            const r = hash01(x + y * 7, z, seed + 2);
            let id = r < 0.45 ? "minecraft:basalt" : r < 0.75 ? "minecraft:blackstone" : r < 0.9 ? "minecraft:tuff" : "minecraft:stone";
            if (y === top) {
              if (top <= wl + 1) id = r < 0.7 ? "minecraft:sand" : "minecraft:gravel";
              else if (flow) id = "minecraft:magma";
              else if (crater) id = "minecraft:magma";
            }
            es.set(x, y, z, permOf(id));
            y--;
          }
          for (let yy = top + 1; yy <= top + 3; yy++) {
            const cur = es.id(x, yy, z);
            if (cur && cur !== "minecraft:air" && !(crater && yy === top + 1)) es.set(x, yy, z, air());
          }
          if (crater) es.set(x, top + 1, z, permOf("minecraft:lava")); // Lavasee im Krater (Rand ist höher)
        }
      yield;
    }
  });
}

/**
 * Terrassen-Wasserfälle (wie Plitvice) entlang der Pfad-Punkte (vom ersten oben zum letzten unten): an jedem Punkt ein
 * runder, türkiser See, jeder eine Stufe tiefer als der vorige, eingefasst von bemoosten Sinterdämmen (Kalzit). Von
 * See zu See führt eine gemauerte Rinne mit kleinen Wasserfällen. Liegt das Gelände zu tief, werden Seen und Rinnen
 * auf Sintersockel gebaut.
 * @param {import("../core/state.js").Session} ses
 * @param {{radius:number, step:number}} o radius = Seeradius, step = Höhenunterschied zwischen den Seen
 */
export function travertineLakes(ses, o) {
  const pts = ses.pathPoints.slice();
  if (pts.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – jeder Punkt wird ein See, oben anfangen.");
  const R = Math.max(2, Math.min(10, o.radius));
  const step = Math.max(1, Math.min(8, o.step));
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Terrassen-Wasserfälle", symmetry: true }, function* (es) {
    const g0 = groundY(es, pts[0].x, pts[0].z, pts[0].y + 12, 40);
    if (g0 === null) return;
    const lvl = pts.map((_, i) => g0 - i * step);
    const W = permOf("minecraft:water");
    const A = air();
    const sinter = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => permOf(hash01(x + y * 3, z, seed) < 0.75 ? "minecraft:calcite" : "minecraft:diorite");
    /** Säule bis Höhe top mit Sinter auffüllen bzw. darüber freiräumen @param {number} x @param {number} z @param {number} top */
    const column = (x, z, top) => {
      const g = groundY(es, x, z, top + 16, 48) ?? top - 1;
      for (let y = g + 1; y <= top; y++) es.set(x, y, z, sinter(x, y, z));
      if (g >= top) for (let y = top - 1; y <= top; y++) es.set(x, y, z, sinter(x, y, z)); // Oberfläche wird Sinter
      for (let y = top + 1; y <= Math.max(g, top) + 2; y++) es.set(x, y, z, A);
    };
    // Seen
    for (let i = 0; i < pts.length; i++) {
      const c = pts[i];
      const wl = lvl[i];
      for (let dx = -R - 2; dx <= R + 2; dx++)
        for (let dz = -R - 2; dz <= R + 2; dz++) {
          const d = Math.hypot(dx, dz);
          const x = c.x + dx;
          const z = c.z + dz;
          if (d <= R + 0.4) {
            const depth = d < R * 0.5 ? 3 : d < R * 0.8 ? 2 : 1;
            column(x, z, wl - depth);
            es.set(x, wl - depth, z, permOf(hash01(x, z, seed + 1) < 0.5 ? "minecraft:clay" : "minecraft:prismarine"));
            for (let y = wl - depth + 1; y <= wl; y++) es.set(x, y, z, W);
          } else if (d <= R + 2.4) {
            // Sinterdamm, oben bemoost
            if (es.id(x, wl, z) === "minecraft:water") continue;
            column(x, z, wl + 1);
            if (hash01(z, x, seed + 2) < 0.45) es.set(x, wl + 1, z, permOf("minecraft:moss_block"));
          }
        }
      yield;
    }
    // Rinnen mit Wasserfällen zwischen den Seen
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const ux = (b.x - a.x) / L;
      const uz = (b.z - a.z) / L;
      const s0 = R - 0.5;
      const s1 = L - R + 0.5;
      if (s1 <= s0) continue;
      let prevLevel = lvl[i];
      /** @type {Set<string>} */
      const done = new Set();
      for (let s = s0; s <= s1 + 0.01; s += 0.5) {
        const f = (s - s0) / (s1 - s0);
        const level = lvl[i] - Math.round((lvl[i] - lvl[i + 1]) * f);
        const x = Math.round(a.x + ux * s);
        const z = Math.round(a.z + uz * s);
        const k = x + "," + z;
        if (done.has(k)) continue;
        done.add(k);
        // Wände links und rechts (über der vorigen Stufe), Boden darunter, Wasser in der Rinne
        for (const side of [-1, 1]) {
          const wx = Math.round(x - uz * side);
          const wz = Math.round(z + ux * side);
          if (es.id(wx, level, wz) === "minecraft:water" && Math.hypot(wx - b.x, wz - b.z) <= R + 0.4) continue;
          if (es.id(wx, level, wz) === "minecraft:water" && Math.hypot(wx - a.x, wz - a.z) <= R + 0.4) continue;
          column(wx, wz, Math.max(level, prevLevel) + 1);
        }
        column(x, z, level - 1);
        es.set(x, level, z, W);
        prevLevel = level;
      }
      yield;
    }
  });
}

/**
 * Wattenmeer entlang der Pfad-Punkte: ein breites, ganz flaches Watt aus Sand und Schlick auf Höhe des Wasserspiegels
 * (mittlere Höhe der Punkte − 1), durchzogen von einem geschwungenen Hauptpriel entlang der Punkte und schmalen,
 * verzweigten Seitenprielen, dazwischen kleine Pfützen. Am Rand steigt das Watt sanft zum alten Boden an und geht in
 * eine Salzwiese über.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number}} o width = halbe Breite des Watts
 */
export function mudflats(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang des Watts setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const wl = Math.round(samples.reduce((a, p) => a + p.y, 0) / samples.length) - 1;
  const W = Math.max(6, Math.min(30, o.width));
  const seed = Math.floor(Math.random() * 100000);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  runEdit(ses.player, { label: "Wattenmeer", symmetry: true }, function* (es) {
    /** @type {Map<string, {d:number, side:number, along:number}>} */
    const cols = new Map();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const nx = i + 1 < samples.length ? samples[i + 1].x - s.x : s.x - samples[i - 1].x;
      const nz = i + 1 < samples.length ? samples[i + 1].z - s.z : s.z - samples[i - 1].z;
      const R = Math.ceil(W + 4);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const d = Math.hypot(x - s.x, z - s.z);
          if (d > W + 4) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || d < old.d) cols.set(k, { d, side: Math.sign(nx * (z - s.z) - nz * (x - s.x)) || 1, along: cum[i] });
        }
    }
    yield;
    const A = air();
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const g = groundY(es, x, z, wl + 16, 40);
      if (g === null) continue;
      const v = c.d * c.side; // seitlicher Abstand mit Vorzeichen
      if (c.d > W) {
        // Rand: sanfter Anstieg zum alten Boden, Salzwiese
        const t = (c.d - W) / 4;
        const h = Math.max(wl, Math.round(wl + (g - wl) * t)); // nie unter dem Wasserspiegel (dicht)
        for (let y = Math.max(g, h) + 1; y > h; y--) es.set(x, y, z, A);
        for (let y = Math.min(g, h) + 1; y <= h; y++) es.set(x, y, z, permOf("minecraft:sand"));
        es.set(x, h, z, permOf(h > wl ? "minecraft:grass_block" : "minecraft:sand"));
        if (h > wl && hash01(x, z, seed) < 0.4) es.set(x, h + 1, z, permOf("minecraft:short_grass"));
        continue;
      }
      // Watt: flach auf Höhe wl
      for (let y = Math.max(g, wl) + 2; y > wl; y--) es.set(x, y, z, A);
      for (let y = Math.min(g, wl) + 1; y <= wl; y++) es.set(x, y, z, permOf("minecraft:sand"));
      const mudZone = fbm(x / 7 + seed, 0.4, z / 7, 2) > 0; // etwa die Hälfte Schlick
      es.set(x, wl, z, permOf(mudZone ? "minecraft:mud" : "minecraft:sand"));
      es.set(x, wl - 1, z, permOf(mudZone ? "minecraft:mud" : "minecraft:sand"));
      // Hauptpriel: schlängelt sich um die Mittellinie
      const meander = Math.sin(c.along / 9 + seed) * W * 0.25;
      const main = Math.abs(v - meander) <= 1.2;
      // Seitenpriele: alle ~10 Blöcke nach außen, leicht gewunden
      const ph = (c.along + Math.sin(c.d / 3 + seed) * 2.5) % 10;
      const side = Math.abs(v - meander) > 1.2 && c.d < W - 2 && ph < 0.9;
      const puddle = !main && !side && c.d < W - 1 && hash01(x, z, seed + 1) < 0.04;
      if (main) {
        es.set(x, wl, z, permOf("minecraft:water"));
        es.set(x, wl - 1, z, permOf("minecraft:water"));
        es.set(x, wl - 2, z, permOf("minecraft:mud"));
      } else if (side || puddle) {
        es.set(x, wl, z, permOf("minecraft:water"));
        es.set(x, wl - 1, z, permOf("minecraft:mud"));
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Schlucht mit Felsbogen entlang der Pfad-Punkte: eine breite, tiefe Schlucht mit nach oben etwas weiteren Wänden aus
 * gebändertem rotem Sandstein und Terrakotta, unten ein Fluss über Kies. In der Mitte des Pfads spannt sich ein
 * natürlicher Felsbogen quer über die Schlucht, oben mit Gras. Breite und Tiefe einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, depth:number}} o width = halbe Breite unten, depth = Tiefe
 */
export function canyonArch(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte entlang der Schlucht setzen.");
  const samples = samplePath(ses.pathPoints, true);
  const w0 = Math.max(2, Math.min(10, o.width));
  const D = Math.max(6, Math.min(40, o.depth));
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const mid = cum[cum.length - 1] / 2;
  const BANDS = ["minecraft:red_sandstone", "minecraft:orange_terracotta", "minecraft:red_sandstone", "minecraft:hardened_clay", "minecraft:smooth_red_sandstone", "minecraft:red_terracotta"];
  const band = (/** @type {number} */ y) => permOf(BANDS[((Math.floor(y / 2) % BANDS.length) + BANDS.length) % BANDS.length]);
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Schlucht mit Felsbogen", symmetry: true }, function* (es) {
    // Oberkante: höchster Boden entlang des Pfads, Sohle D darunter (fällt nur)
    /** @type {number[]} */
    const rimY = [];
    let low = Infinity;
    for (const s of samples) {
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 16, 48) ?? Math.round(s.y) - 1;
      low = Math.min(low, g);
      rimY.push(g);
    }
    /** @type {Map<string, {u:number, i:number}>} */
    const cols = new Map();
    const reach = w0 + D * 0.4 + 3;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const R = Math.ceil(reach);
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const x = Math.round(s.x + dx);
          const z = Math.round(s.z + dz);
          const u = Math.hypot(x - s.x, z - s.z);
          if (u > reach) continue;
          const k = x + "," + z;
          const old = cols.get(k);
          if (!old || u < old.u) cols.set(k, { u, i });
        }
    }
    yield;
    const floor = low - D;
    const wl = floor + 1;
    let n = 0;
    for (const [k, c] of cols) {
      const [x, z] = k.split(",").map(Number);
      const g = groundY(es, x, z, rimY[c.i] + 16, 60);
      if (g === null) continue;
      const along = cum[c.i];
      const inArch = Math.abs(along - mid) <= 2;
      let carved = false;
      for (let y = floor + 1; y <= g + 1; y++) {
        // Wände nach oben weiter (leicht V-förmig), etwas unregelmäßig
        const hw = w0 + (y - floor) * 0.35 + (hash01(Math.round(along), y, seed) - 0.5) * 1.2;
        if (c.u > hw) {
          // Fels an der Wand (nur unterhalb der Oberkante), Gras oben bleibt
          if (y <= g && c.u <= hw + 1.5 && y < g) es.set(x, y, z, band(y));
          continue;
        }
        if (inArch) {
          // Felsbogen: Unterseite als Halbkreis, oben 3 Blöcke Fels und Gras
          const span = w0 + (low - floor) * 0.35 + 1;
          const rise = Math.max(3, D - 5);
          // in der Mitte am höchsten (3 Blöcke dick), zu den Wänden hin tiefer
          const under = low - 3 - Math.round(rise * (1 - Math.sqrt(Math.max(0, 1 - (c.u / span) ** 2))));
          if (y >= under && y <= low) {
            es.set(x, y, z, y === low ? permOf("minecraft:grass_block") : band(y));
            continue;
          }
        }
        es.set(x, y, z, y <= wl ? permOf("minecraft:water") : air());
        carved = true;
      }
      if (carved) {
        es.set(x, floor, z, permOf(hash01(x, z, seed + 1) < 0.6 ? "minecraft:gravel" : "minecraft:sand"));
        if (es.id(x, floor - 1, z) === "minecraft:air") es.set(x, floor - 1, z, band(floor - 1));
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Eisfall entlang der Pfad-Punkte (erster Punkt oben auf der Felskante, letzter Punkt unten vor der Wand): ein
 * gefrorener Wasserfall, der sich an die Felswand schmiegt und nach unten breiter wird. Er besteht aus Packeis und
 * Eis mit Streifen aus Blaueis und einzelnen Eiswülsten; oben liegt ein zugefrorener Bach mit Schneerand, seitlich
 * hängen Eiszapfen von der Kante, und am Fuß liegt ein zugefrorenes Becken mit Schnee und Eisbrocken.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number}} o width = halbe Breite des Eisfalls unten
 */
export function icefall(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug 2 Punkte setzen – oben auf die Felskante, unten vor die Wand.");
  const T = ses.pathPoints[0];
  const F = ses.pathPoints[ses.pathPoints.length - 1];
  const W = Math.max(1, Math.min(8, o.width));
  const top = { x: Math.round(T.x), y: Math.round(T.y), z: Math.round(T.z) };
  const foot = { x: Math.round(F.x), y: Math.round(F.y), z: Math.round(F.z) };
  if (top.y - foot.y < 5) return err(ses.player, "Der erste Punkt muss mindestens 5 Blöcke höher liegen als der letzte (oben anfangen).");
  const hl = Math.hypot(foot.x - top.x, foot.z - top.z);
  if (hl < 1) return err(ses.player, "Den letzten Punkt ein Stück vor die Felswand setzen, nicht genau unter den ersten.");
  const dx = (foot.x - top.x) / hl;
  const dz = (foot.z - top.z) / hl;
  const nx = -dz;
  const nz = dx;
  const seed = Math.floor(Math.random() * 100000);
  const lip = top.y - 1;
  const H = lip - foot.y;
  const reach = Math.ceil(hl) + 4;
  runEdit(ses.player, { label: "Eisfall", symmetry: true }, function* (es) {
    /** @param {number} x @param {number} y @param {number} z */
    const clearPlant = (x, y, z) => {
      const id = es.id(x, y, z);
      if (id && id !== "minecraft:air" && !isSolidId(id)) es.set(x, y, z, air());
    };
    /** erste Luft vor der Wand in Höhe y, von der Linie quer versetzt um l @param {number} l @param {number} y */
    const face = (l, y) => {
      const bx = top.x + nx * l;
      const bz = top.z + nz * l;
      for (let a = 0; a <= reach; a++) {
        const x = Math.round(bx + dx * a);
        const z = Math.round(bz + dz * a);
        const id = es.id(x, y, z) ?? "minecraft:air";
        if (!isSolidId(id) || /water|leaves|vine/.test(id)) return { x, z, a };
      }
      return null;
    };
    // Zugefrorener Bach oben, der zur Kante führt
    const w0 = Math.max(1, Math.round(W * 0.6));
    for (let a = -5; a <= 0; a++)
      for (let l = -w0 - 1; l <= w0 + 1; l++) {
        const x = Math.round(top.x + dx * a + nx * l);
        const z = Math.round(top.z + dz * a + nz * l);
        const g = groundY(es, x, z, top.y + 3, 8);
        if (g === null) continue;
        es.set(x, g, z, permOf(Math.abs(l) > w0 ? "minecraft:snow" : hash01(x, z, seed) < 0.2 ? "minecraft:packed_ice" : "minecraft:ice"));
        clearPlant(x, g + 1, z);
      }
    yield;
    // Eisvorhang an der Wand, nach unten breiter
    const wTop = W * 0.6;
    let n = 0;
    for (let y = lip; y >= foot.y; y--) {
      const t = H > 0 ? (lip - y) / H : 1;
      const w = W * (0.6 + 0.4 * t);
      const R = Math.ceil(w + 1);
      for (let l = -R; l <= R; l++) {
        if (Math.abs(l) > w + (hash01(l, y, seed + 1) - 0.5) * 0.9) continue;
        const f = face(l, y);
        if (!f) continue;
        const stripe = hash01(l, 0, seed + 2) < 0.22;
        const r = hash01(f.x, y, f.z + seed);
        const b = stripe ? "minecraft:blue_ice" : r < 0.72 ? "minecraft:packed_ice" : "minecraft:ice";
        es.set(f.x, y, f.z, permOf(b));
        // dicker in der Mitte und in einzelnen Wülsten
        const bulge = hash01(Math.round(l / 2), Math.round(y / 3), seed + 3) < 0.3;
        if (Math.abs(l) < w * 0.5 || bulge) {
          const x2 = Math.round(f.x + dx);
          const z2 = Math.round(f.z + dz);
          if (!isSolidId(es.id(x2, y, z2) ?? "minecraft:air")) es.set(x2, y, z2, permOf(bulge ? "minecraft:packed_ice" : b));
        }
        if (++n % 64 === 0) yield;
      }
    }
    yield;
    // Eiszapfen seitlich an der Kante
    for (let side = -1; side <= 1; side += 2)
      for (let k = 1; k <= 3; k++) {
        const l = side * (Math.ceil(wTop) + k);
        const len = 2 + Math.floor(hash01(l, 7, seed + 4) * (k === 1 ? 5 : 3));
        for (let i = 0; i < len; i++) {
          const y = lip - i;
          if (y <= foot.y) break;
          const f = face(l, y);
          if (!f) break;
          es.set(f.x, y, f.z, permOf(i === len - 1 ? "minecraft:ice" : "minecraft:packed_ice"));
        }
      }
    yield;
    // Zugefrorenes Becken am Fuß mit Schnee und Eisbrocken
    const R = W + 2;
    const cx = foot.x + dx * Math.max(1, W * 0.5);
    const cz = foot.z + dz * Math.max(1, W * 0.5);
    for (let ox = -R - 2; ox <= R + 2; ox++)
      for (let oz = -R - 2; oz <= R + 2; oz++) {
        const x = Math.round(cx + ox);
        const z = Math.round(cz + oz);
        const d = Math.hypot(x - cx, z - cz);
        const h = hash01(x, z, seed + 5);
        if (d > R + 1 + h) continue;
        const g = groundY(es, x, z, foot.y + 1, 10);
        if (g === null || g > foot.y) continue;
        const id = es.id(x, g, z) ?? "";
        if (/ice/.test(id) && d > R * 0.65) continue; // Eisvorhang nicht überschreiben
        if (d <= R * 0.65) {
          es.set(x, g, z, permOf(h < 0.15 ? "minecraft:packed_ice" : "minecraft:ice"));
          clearPlant(x, g + 1, z);
        } else {
          es.set(x, g, z, permOf("minecraft:snow"));
          if (h < 0.18) es.set(x, g + 1, z, permOf("minecraft:packed_ice"));
          else clearPlant(x, g + 1, z);
        }
      }
  });
}

/**
 * Flussdelta mit Schilfinseln entlang der Pfad-Punkte (vom ersten oben zum letzten unten): ein Fluss, der dem Boden
 * folgt und sich nach gut der Hälfte des Weges in mehrere Arme auffächert. Zwischen den Armen liegen flache Inseln
 * aus Gras, Schlamm und Sand mit Schilf am Wasser. Breite, Anzahl der Arme und Auffächerung einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, arms:number, spread:number}} o
 */
export function riverDelta(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, die Mündung zuletzt.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(2, Math.min(8, o.width));
  const N = Math.max(2, Math.min(5, o.arms));
  const S = Math.max(4, Math.min(30, o.spread));
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const total = cum[cum.length - 1] || 1;
  if (total < 16) return err(ses.player, "Der Fluss ist zu kurz – mindestens 16 Blöcke von erstem bis letztem Punkt.");
  let fan = cum.findIndex((c) => c >= total * 0.55);
  if (fan < 1) fan = Math.floor(samples.length / 2);
  const seed = Math.floor(Math.random() * 100000);
  const F = samples[fan];
  const E = samples[samples.length - 1];
  const ex = E.x - F.x;
  const ez = E.z - F.z;
  const el = Math.hypot(ex, ez) || 1;
  const nx = -ez / el;
  const nz = ex / el;
  const M = samples[Math.round((fan + samples.length - 1) / 2)];
  runEdit(ses.player, { label: "Flussdelta", symmetry: true }, function* (es) {
    // Wasserspiegel am Fächerpunkt: wie beim Bach (fällt nur)
    let wlF = Infinity;
    for (let i = 0; i <= fan; i++) {
      const s = samples[i];
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
      if (g !== null) wlF = Math.min(wlF, g);
    }
    if (wlF === Infinity) return;
    // Hauptfluss bis zum Fächerpunkt
    yield* brookGen(es, samples.slice(0, fan + 1), { stones: 0, reeds: 25 }, W / 2, seed);
    // Arme: quadratische Kurven vom Fächerpunkt zur Mündung, seitlich versetzt
    const ra = Math.max(0.8, W / 2 - 0.4);
    /** @type {Map<string, number>} Abstand jeder Spalte zum nächsten Arm */
    const dist = new Map();
    for (let k = 0; k < N; k++) {
      const off = (k / (N - 1) - 0.5) * 2 * S;
      const P1 = { x: M.x + nx * off * 0.5, z: M.z + nz * off * 0.5 };
      const P2 = { x: E.x + nx * off, z: E.z + nz * off };
      for (let t = 0; t <= 1.0001; t += 0.02) {
        const u = 1 - t;
        const px = u * u * F.x + 2 * u * t * P1.x + t * t * P2.x;
        const pz = u * u * F.z + 2 * u * t * P1.z + t * t * P2.z;
        const R = Math.ceil(ra + 3);
        for (let dx = -R; dx <= R; dx++)
          for (let dz = -R; dz <= R; dz++) {
            const x = Math.round(px + dx);
            const z = Math.round(pz + dz);
            const d = Math.hypot(x - px, z - pz);
            const key = x + "," + z;
            if (d < (dist.get(key) ?? Infinity)) dist.set(key, d);
          }
      }
    }
    yield;
    const A = air();
    let n = 0;
    // erst Wasser in den Armen
    for (const [k, d] of dist) {
      if (d > ra) continue;
      const [x, z] = k.split(",").map(Number);
      const g = groundY(es, x, z, wlF + 12, 30) ?? wlF;
      for (let y = Math.max(g, wlF) + 2; y > wlF; y--) es.set(x, y, z, A);
      const depth = d < ra - 1 ? 2 : 1;
      for (let y = wlF - depth + 1; y <= wlF; y++) es.set(x, y, z, permOf("minecraft:water"));
      es.set(x, wlF - depth, z, permOf(hash01(x, z, seed) < 0.6 ? "minecraft:mud" : "minecraft:sand"));
      if (++n % 64 === 0) yield;
    }
    yield;
    // dann Inseln und Ufer: auf Wasserhöhe, mit Schilf am Wasser
    for (const [k, d] of dist) {
      if (d <= ra) continue;
      const [x, z] = k.split(",").map(Number);
      if (es.id(x, wlF, z) === "minecraft:water") continue;
      const g = groundY(es, x, z, wlF + 12, 30) ?? wlF - 1;
      const top = Math.max(g, wlF);
      for (let y = g + 1; y <= wlF; y++) es.set(x, y, z, permOf("minecraft:dirt"));
      if (top === wlF) {
        // flache Insel
        for (let y = wlF + 1; y <= wlF + 3; y++) {
          const id = es.id(x, y, z);
          if (id && id !== "minecraft:air") es.set(x, y, z, A);
        }
        const r = hash01(z, x, seed + 1);
        const wet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => es.id(x + ox, wlF, z + oz) === "minecraft:water");
        if (wet && r < 0.45) {
          es.set(x, wlF, z, permOf("minecraft:sand"));
          const h = 1 + Math.floor(hash01(x, z, seed + 2) * 3);
          for (let j = 1; j <= h; j++) es.set(x, wlF + j, z, permOf("minecraft:reeds"));
        } else {
          es.set(x, wlF, z, permOf(r < 0.6 ? "minecraft:grass_block" : r < 0.8 ? "minecraft:mud" : "minecraft:sand"));
          if (r < 0.35) es.set(x, wlF + 1, z, permOf("minecraft:short_grass"));
        }
      }
      if (++n % 64 === 0) yield;
    }
  });
}

/**
 * Flussschleife mit Altarm entlang der Pfad-Punkte (vom ersten oben zum letzten unten): ein Fluss, der dem Boden folgt,
 * und auf einer Seite neben der Mitte ein abgeschnittener, hufeisenförmiger Altarm – ein flacher, verlandender See
 * mit Seerosen und Schilf, dessen Enden zum Fluss hin versandet sind. Breite und Seite einstellbar.
 * @param {import("../core/state.js").Session} ses
 * @param {{width:number, side:string, radius:number}} o width = Flussbreite, side = Seite des Altarms, radius = Größe der Schleife
 */
export function oxbowRiver(ses, o) {
  if (ses.pathPoints.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug mindestens 2 Punkte setzen – oben anfangen, unten aufhören.");
  const samples = samplePath(ses.pathPoints, true);
  const W = Math.max(2, Math.min(8, o.width));
  const Ro = Math.max(5, Math.min(20, o.radius));
  const seed = Math.floor(Math.random() * 100000);
  const mi = Math.floor(samples.length / 2);
  const M = samples[mi];
  const a = samples[Math.max(0, mi - 3)];
  const b = samples[Math.min(samples.length - 1, mi + 3)];
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const sgn = o.side === "left" ? -1 : 1;
  const nx = (-(b.z - a.z) / L) * sgn;
  const nz = ((b.x - a.x) / L) * sgn;
  // Mittelpunkt der Schleife: neben dem Fluss, so dass die Enden 2 Blöcke vor dem Ufer enden
  const C = { x: M.x + nx * (Ro + W / 2 + 2), z: M.z + nz * (Ro + W / 2 + 2) };
  const awayA = Math.atan2(nz, nx);
  const wo = Math.max(2, Math.round(W * 0.8));
  runEdit(ses.player, { label: "Flussschleife", symmetry: true }, function* (es) {
    // Wasserspiegel in der Mitte (wie beim Bach: Bodenhöhe, fällt nur)
    let wl = Infinity;
    for (let i = 0; i <= mi; i++) {
      const s = samples[i];
      const g = groundY(es, Math.round(s.x), Math.round(s.z), Math.round(s.y) + 12, 40);
      if (g !== null) wl = Math.min(wl, g);
    }
    if (wl === Infinity) return;
    yield* brookGen(es, samples, { stones: 0, reeds: 30 }, W / 2, seed);
    // Altarm: Hufeisen um C, Öffnung zum Fluss hin
    /** @type {Map<string, boolean>} true = Wasser */
    const cells = new Map();
    const R = Math.ceil(Ro + 2);
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const x = Math.round(C.x + dx);
        const z = Math.round(C.z + dz);
        const d = Math.hypot(x - C.x, z - C.z);
        let ang = Math.atan2(z - C.z, x - C.x) - awayA;
        ang = Math.atan2(Math.sin(ang), Math.cos(ang));
        const inArc = Math.abs(ang) <= (Math.PI * 100) / 180;
        const water = inArc && d <= Ro && d >= Ro - wo;
        const bank = inArc ? d <= Ro + 1.5 && d >= Ro - wo - 1.5 : Math.abs(ang) <= (Math.PI * 115) / 180 && d <= Ro + 1.5 && d >= Ro - wo - 1.5;
        if (water) cells.set(x + "," + z, true);
        else if (bank && !cells.has(x + "," + z)) cells.set(x + "," + z, false);
      }
    yield;
    const A = air();
    for (const [k, w] of cells) {
      if (!w) continue;
      const [x, z] = k.split(",").map(Number);
      if (es.id(x, wl, z) === "minecraft:water") continue; // Fluss nicht anfassen
      const g = groundY(es, x, z, wl + 12, 30) ?? wl;
      for (let y = Math.max(g, wl) + 2; y > wl; y--) es.set(x, y, z, A);
      es.set(x, wl, z, permOf("minecraft:water"));
      es.set(x, wl - 1, z, permOf(hash01(x, z, seed) < 0.6 ? "minecraft:mud" : "minecraft:clay"));
      if (hash01(z, x, seed + 1) < 0.18) es.set(x, wl + 1, z, permOf("minecraft:waterlily"));
    }
    yield;
    // Ufer: dicht auf Wasserhöhe, Schilf am Wasser, Enden versandet
    for (const [k, w] of cells) {
      if (w) continue;
      const [x, z] = k.split(",").map(Number);
      if (es.id(x, wl, z) === "minecraft:water") continue;
      const g = groundY(es, x, z, wl + 12, 30) ?? wl - 1;
      for (let y = g + 1; y <= wl; y++) es.set(x, y, z, permOf("minecraft:dirt"));
      const top = Math.max(g, wl);
      const wet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => cells.get(x + ox + "," + (z + oz)) === true);
      if (top === wl) {
        for (let y = wl + 1; y <= wl + 3; y++) if (es.id(x, y, z) !== "minecraft:air") es.set(x, y, z, A);
        if (wet && hash01(x, z, seed + 2) < 0.4) {
          es.set(x, wl, z, permOf("minecraft:sand"));
          const h = 1 + Math.floor(hash01(z, x, seed + 3) * 3);
          for (let j = 1; j <= h; j++) es.set(x, wl + j, z, permOf("minecraft:reeds"));
        } else es.set(x, wl, z, permOf(wet ? "minecraft:mud" : "minecraft:grass_block"));
      }
    }
  });
}

/**
 * Wasserfall-Kaskade entlang der Pfad-Punkte (von oben nach unten setzen): an jedem Punkt ein Becken mit Wasser,
 * dazwischen eine Rinne im Boden, in der das Wasser zum nächsten Becken hinunterläuft. Stufen im Gelände werden so
 * zu Wasserfällen. Rand der Becken aus bemoostem Bruchstein.
 * @param {import("../core/state.js").Session} ses
 * @param {{pool:number}} o
 */
export function cascade(ses, o) {
  const pts = ses.pathPoints;
  if (pts.length < 2) return err(ses.player, "Erst mit dem Pfad-Werkzeug Punkte setzen – oben anfangen, unten aufhören.");
  const r = Math.max(1, o.pool);
  runEdit(ses.player, { label: "Wasserfall-Kaskade", symmetry: true }, function* (es) {
    const W = permOf("minecraft:water");
    const RIM = permOf("minecraft:mossy_cobblestone");
    const BED = permOf("minecraft:gravel");
    const A = air();
    /** @param {number} x @param {number} z @param {number} near */
    const ground = (x, z, near) => groundY(es, x, z, near + 12, 40);
    // Becken
    /** @type {Set<string>} */
    const poolCols = new Set();
    for (const p of pts) {
      const g = ground(p.x, p.z, p.y);
      if (g === null) continue;
      for (let dx = -r - 1; dx <= r + 1; dx++)
        for (let dz = -r - 1; dz <= r + 1; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r + 1.5) continue;
          const x = p.x + dx;
          const z = p.z + dz;
          if (d > r + 0.5) {
            // Rand auf Wasserhöhe, damit nichts seitlich ausläuft
            es.set(x, g, z, RIM);
            continue;
          }
          poolCols.add(x + "," + z);
          for (let y = g + 1; y <= g + 3; y++) es.set(x, y, z, A);
          es.set(x, g - 2, z, BED);
          es.set(x, g - 1, z, W);
          es.set(x, g, z, W);
        }
      yield;
    }
    // Rinnen zwischen den Becken
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const L = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
      let lastSource = -99;
      for (let s = 0; s <= L; s++) {
        const x = Math.round(a.x + ((b.x - a.x) * s) / L);
        const z = Math.round(a.z + ((b.z - a.z) * s) / L);
        if (poolCols.has(x + "," + z)) continue;
        const g = ground(x, z, Math.round(a.y + ((b.y - a.y) * s) / L));
        if (g === null) continue;
        for (let y = g + 1; y <= g + 2; y++) es.set(x, y, z, A);
        es.set(x, g - 1, z, BED);
        // Quellen in Abständen, damit das Wasser auch über lange Strecken fließt
        if (s - lastSource >= 6) {
          es.set(x, g, z, W);
          lastSource = s;
        } else es.set(x, g, z, A);
      }
      yield;
    }
  });
}

export const VEGETATION = /** @type {[string,string][]} */ ([
  ["mix", "Gemischt (Bäume, Büsche, Wiese)"],
  ["forest", "Laubwald (dicht, Eiche & Birke)"],
  ["taiga", "Nadelwald (Fichten)"],
  ["meadow", "Wiese (Gras & Blumen, keine Bäume)"],
]);

const FLOWERS = ["minecraft:dandelion", "minecraft:poppy", "minecraft:cornflower", "minecraft:azure_bluet", "minecraft:oxeye_daisy"];
const PLANT_ON = /^minecraft:(grass_block|dirt|podzol|coarse_dirt|moss_block)$/;

/** Feste Zufallszahl 0..1 je Spalte (gleiches Ergebnis bei gleicher Stelle). @param {number} x @param {number} z @param {number} salt */
function hash01(x, z, salt) {
  let h = (x * 374761393 + z * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Baum aufbauen (Stamm + Krone). Blätter sind dauerhaft (zerfallen nicht).
 * @param {import("../core/edit.js").EditSession} es
 * @param {number} x @param {number} y Boden + 1 @param {number} z
 * @param {"oak"|"birch"|"spruce"} kind @param {number} r Zufall 0..1
 */
function growTree(es, x, y, z, kind, r) {
  const log = permOf(`minecraft:${kind}_log`);
  const leaves = BlockPermutation.resolve(`minecraft:${kind}_leaves`, { persistent_bit: true });
  const free = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => {
    const id = es.id(a, b, c);
    return !id || !isSolidId(id) || id.endsWith("_leaves");
  };
  const leaf = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => {
    const id = es.id(a, b, c);
    if (!id || !isSolidId(id)) es.set(a, b, c, leaves);
  };
  const H = kind === "spruce" ? 6 + Math.floor(r * 4) : kind === "birch" ? 5 + Math.floor(r * 3) : 4 + Math.floor(r * 3);
  for (let i = 0; i < H; i++) if (!free(x, y + i, z)) return false;
  for (let i = 0; i < H; i++) es.set(x, y + i, z, log);
  const top = y + H;
  if (kind === "spruce") {
    // Kegel: oben spitz, nach unten breiter, Lagen abwechselnd
    leaf(x, top, z);
    leaf(x, top + 1, z);
    for (let k = 0; k < H - 2; k++) {
      const ly = top - 1 - k;
      const rad = Math.min(3, 1 + Math.floor(k / 2)) - (k % 2);
      for (let dx = -rad; dx <= rad; dx++)
        for (let dz = -rad; dz <= rad; dz++) if ((dx || dz) && Math.abs(dx) + Math.abs(dz) <= rad + 1) leaf(x + dx, ly, z + dz);
    }
    return true;
  }
  // Laubbaum: zwei breite Lagen, zwei schmale darüber
  for (let ly = top - 2; ly <= top + 1; ly++) {
    const rad = ly >= top ? 1 : 2;
    for (let dx = -rad; dx <= rad; dx++)
      for (let dz = -rad; dz <= rad; dz++) {
        if (Math.abs(dx) === rad && Math.abs(dz) === rad && (ly === top + 1 || hash01(x + dx, z + dz, ly) < 0.5)) continue;
        if (!dx && !dz && ly < top) continue;
        leaf(x + dx, ly, z + dz);
      }
  }
  return true;
}

/**
 * Bepflanzen: auf Gras/Erde im Radius Bäume, Büsche, Gras und Blumen setzen – passend zur Höhe
 * (oben Fichten) und mit Abstand zwischen den Bäumen. Dichte = Stärke.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/util.js").Target} t
 * @param {import("../core/state.js").Settings["terrain"]} c
 */
function plant(ses, t, c) {
  const ctr = t.pos;
  const R = c.radius;
  const kind = c.veg ?? "mix";
  const dens = Math.max(1, c.strength) / 10;
  const seed = Math.floor(Math.random() * 100000);
  runEdit(ses.player, { label: "Bepflanzen", symmetry: true }, function* (es) {
    const SG = permOf("minecraft:short_grass");
    const bush = BlockPermutation.resolve("minecraft:oak_leaves", { persistent_bit: true });
    /** @type {{x:number, z:number}[]} */
    const trees = [];
    const spacing = kind === "mix" ? 5 : 3;
    let n = 0;
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        if (dx * dx + dz * dz > (R + 0.5) ** 2) continue;
        const x = ctr.x + dx;
        const z = ctr.z + dz;
        const g = groundY(es, x, z, ctr.y + 24, 48);
        if (g === null || !PLANT_ON.test(es.id(x, g, z))) continue;
        const above = es.id(x, g + 1, z);
        if (above && above !== "minecraft:air") continue;
        const r = hash01(x, z, seed);
        const treeChance = kind === "meadow" ? 0 : kind === "mix" ? 0.05 * dens : 0.12 * dens;
        if (r < treeChance && trees.every((p) => Math.abs(p.x - x) + Math.abs(p.z - z) >= spacing)) {
          const high = g >= c.snowY - 25;
          const type = kind === "taiga" || high ? "spruce" : hash01(x, z, seed + 7) < 0.3 ? "birch" : "oak";
          if (growTree(es, x, g + 1, z, /** @type {"oak"|"birch"|"spruce"} */ (type), hash01(z, x, seed))) trees.push({ x, z });
        } else if (kind === "mix" && r < treeChance + 0.04 * dens) {
          es.set(x, g + 1, z, bush);
        } else if (kind !== "taiga" && r < treeChance + 0.45 * dens) {
          es.set(x, g + 1, z, hash01(x, z, seed + 3) < 0.2 ? permOf(FLOWERS[Math.floor(hash01(z, x, seed + 5) * FLOWERS.length)]) : SG);
        } else if (kind === "taiga" && r < treeChance + 0.15 * dens) {
          es.set(x, g + 1, z, SG);
        }
        if (++n % 64 === 0) yield;
      }
    }
  });
}

/** @type {import("./registry.js").Tool} */
export const terrainTool = {
  id: "axiom:terrain",
  name: "Terrain",
  brush: true,
  help: "Benutzen (gedrückt halten): Gelände anheben/absenken/glätten … Schleichen+Benutzen: Modus, Radius, Stärke.",
  onUse(ses) {
    const t = target(ses.player, ses.s);
    if (!t) return;
    const c = { ...ses.s.terrain };
    if ([...STAMP_MODES, "waterfall", "ridge", "lake", "plant", "swamp", "oasis"].includes(c.mode)) {
      // Stempel nur einmal pro Tastendruck
      const last = ses.floodLast ?? -100;
      ses.floodLast = now();
      if (now() - last < 20) return;
    }
    if (c.mode === "waterfall") return waterfall(ses, t, c);
    if (c.mode === "rockarch") return rockArch(ses, t, c);
    if (c.mode === "iceberg") return iceberg(ses, t, c);
    if (c.mode === "hoodoos") return hoodoos(ses, t, c);
    if (c.mode === "badlands") return badlands(ses, t, c);
    if (c.mode === "swamp") return swamp(ses, t, c);
    if (c.mode === "oasis") return oasis(ses, t, c);
    if (c.mode === "flowers") return flowers(ses, t, c);
    if (c.mode === "cave") return cave(ses, t, c);
    if (c.mode === "ridge") return ridge(ses, c);
    if (c.mode === "lake") return lake(ses, t);
    if (c.mode === "plant") return plant(ses, t, c);
    const ctr = t.pos;
    const R = c.radius;
    // Stempel: Längsachse (Blickrichtung + Drehung) und Streckung → ovaler Grundriss
    const stamp = STAMP_MODES.includes(c.mode);
    const el = stamp ? Math.max(1, (c.stretch ?? 10) / 10) : 1;
    const { ax, az } = stampAxis(ses.player.getViewDirection(), stamp ? (c.rot ?? 0) : 0);
    const RR = Math.ceil(R * el);
    const seed = 77.37;
    runEdit(ses.player, { label: "Terrain", stroke: strokeId(ses, "terrain"), symmetry: true }, function* (es) {
      const A = air();
      const scanTop = ctr.y + Math.max(24, R * 2);
      const range = Math.max(48, R * 4);
      /** @type {Map<string, number|null>} */
      const hm = new Map();
      const H = (/** @type {number} */ x, /** @type {number} */ z) => {
        const k = x + "," + z;
        if (!hm.has(k)) hm.set(k, groundY(es, x, z, scanTop, range));
        return hm.get(k) ?? null;
      };
      const pad = c.mode === "smooth" ? 2 : c.mode === "stairs" ? 1 : 0;
      for (let dx = -RR - pad; dx <= RR + pad; dx++) {
        for (let dz = -RR - pad; dz <= RR + pad; dz++) H(ctr.x + dx, ctr.z + dz);
        yield;
      }
      /** @type {Map<string, BlockPermutation>} */
      const cache = new Map();
      const perm = (/** @type {string} */ id) => {
        let p = cache.get(id);
        if (!p) {
          p = BlockPermutation.resolve(id);
          cache.set(id, p);
        }
        return p;
      };
      // Wasserspiegel des Schlucht-Flusses: knapp über dem tiefsten Punkt, überall gleich hoch
      const riverY = (H(ctr.x, ctr.z) ?? ctr.y) - Math.round(c.strength * 4);
      /** @type {Map<string, number>|null} */
      const eroded = c.mode === "rain" ? rainErosion(H, ctr.x, ctr.z, R, c.strength) : null;
      /** @type {{x:number, z:number, h:number, target:number, topOverride?:string, fillOverride?:string, lavaTo?:number, waterTo?:number}[]} */
      const plan = [];
      /** @type {Map<string, number>} */
      const newH = new Map();
      for (let dx = -RR; dx <= RR; dx++) {
        for (let dz = -RR; dz <= RR; dz++) {
          const along = dx * ax + dz * az;
          const across = -dx * az + dz * ax;
          const d = stamp ? Math.hypot(along / el, across) : Math.sqrt(dx * dx + dz * dz);
          if (d > R + 0.5) continue;
          const x = ctr.x + dx;
          const z = ctr.z + dz;
          const h = H(x, z);
          if (h === null) continue;
          if (c.mode === "stairs") {
            // Stufe genau 1 Block höher daneben? -> Treppe davor setzen, die zur höheren Seite ansteigt
            const above = es.id(x, h + 1, z);
            if (!above || isSolidId(above)) continue;
            for (const [dx2, dz2, dir] of STAIR_DIRS) {
              if (H(x + dx2, z + dz2) !== h + 1) continue;
              const stair = stairFor(es.id(x + dx2, h + 1, z + dz2));
              try {
                if (c.slab) es.set(x, h + 1, z, BlockPermutation.resolve(slabFor(stair)));
                else es.set(x, h + 1, z, BlockPermutation.resolve(stair, { weirdo_direction: dir, upside_down_bit: false }));
              } catch {}
              break;
            }
            continue;
          }
          const fall = brushFalloff(d, R, c.falloff === false ? "hard" : c.brush ?? "soft");
          /** @type {string|undefined} */
          let topOverride;
          /** @type {string|undefined} */
          let fillOverride;
          /** @type {number|undefined} Lava bis zu dieser Höhe auffüllen */
          let lavaTo;
          /** @type {number|undefined} Wasser bis zu dieser Höhe auffüllen */
          let waterTo;
          let target = h;
          switch (c.mode) {
            case "raise":
              target = h + Math.round(c.strength * fall);
              break;
            case "lower":
              target = h - Math.round(c.strength * fall);
              break;
            case "flatten":
              target = Math.round(h + (ctr.y - h) * Math.min(1, fall * (c.strength / 4)));
              break;
            case "smooth": {
              let sum = 0;
              let cnt = 0;
              for (let ax = -2; ax <= 2; ax++)
                for (let az = -2; az <= 2; az++) {
                  const hh = H(x + ax, z + az);
                  if (hh !== null) {
                    sum += hh;
                    cnt++;
                  }
                }
              if (cnt) target = Math.round(h + (sum / cnt - h) * Math.min(1, fall * (c.strength / 3)));
              break;
            }
            case "hills":
              target = h + Math.round(fbm(x / 16 + seed, 0.5, z / 16 + 13.71, 3) * c.strength * 3 * fall);
              break;
            case "mountain": {
              // Spitze Bergform mit etwas Rauschen
              const f = Math.max(0, 1 - d / (R + 0.5));
              target = h + Math.round(c.strength * 4 * Math.pow(f, 1.6));
              break;
            }
            case "crater": {
              // Mulde in der Mitte, aufgeworfener Rand außen
              const q = d / (R + 0.5);
              if (q < 0.7) target = h - Math.round(c.strength * 3 * (1 - (q / 0.7) ** 2));
              else target = h + Math.round(c.strength * Math.sin(((q - 0.7) / 0.3) * Math.PI) * 0.9);
              break;
            }
            case "volcano": {
              // Kegel mit Krater oben
              const q = d / (R + 0.5);
              const cone = c.strength * 5 * Math.max(0, 1 - q);
              const pit = q < 0.18 ? c.strength * 2.5 * (1 - q / 0.18) : 0;
              target = h + Math.round(cone - pit);
              if (c.lava) {
                // Lava-Vulkan: Basalt & Schwarzstein an den Flanken, Magma am Kraterrand, Lavasee im Krater
                fillOverride = "minecraft:blackstone";
                if (q < 0.18) topOverride = "minecraft:magma";
                else if (q < 0.3) topOverride = hash01(x, z, 7) < 0.5 ? "minecraft:magma" : "minecraft:blackstone";
                else if (q < 0.75) topOverride = hash01(x, z, 8) < 0.5 ? "minecraft:basalt" : "minecraft:blackstone";
                if (q < 0.18) lavaTo = h + Math.round(c.strength * 5 * 0.82) - 2;
                else if (q < 0.3) lavaTo = -Infinity; // Kraterrand (für die Begrenzung unten)
              }
              break;
            }
            case "mesa": {
              // Flache Oberseite, steile Flanken
              const q = d / (R + 0.5);
              const top = c.strength * 3;
              target = h + Math.round(q < 0.65 ? top : top * Math.max(0, 1 - (q - 0.65) / 0.35) ** 0.6);
              break;
            }
            case "island": {
              // Flacher Hügel, außen Sandstrand
              const q = d / (R + 0.5);
              target = h + Math.round(c.strength * 2.5 * Math.max(0, 1 - q * q));
              if (q > 0.65) topOverride = "minecraft:sand";
              break;
            }
            case "canyon": {
              // Langgezogene Schlucht entlang der Längsachse (Blickrichtung + Drehung)
              const ac = Math.abs(across);
              const w = Math.max(1.5, R * 0.35);
              if (ac > w) break;
              target = h - Math.round(c.strength * 4 * (1 - (ac / w) ** 2) * (1 - (Math.abs(along) / (RR + 0.5)) ** 4));
              if (c.river) {
                // Fluss am Grund: Rinne in der Mitte mit Wasser auf fester Höhe, Kies-Ufer daneben
                if (ac < Math.max(1, w * 0.35)) {
                  target -= 1;
                  if (target < riverY) {
                    waterTo = riverY;
                    topOverride = "minecraft:gravel";
                  }
                } else if (ac < w * 0.65 && target < h) topOverride = "minecraft:gravel";
              }
              break;
            }
            case "glacier": {
              // Eiszunge: hinten dick, nach vorne (Blickrichtung) dünner, gerundete Ränder; oben Schnee, vorne Eis
              const u = Math.max(-1, Math.min(1, along / (RR + 0.5)));
              const side = Math.max(0, 1 - (across / (R + 0.5)) ** 2);
              target = h + Math.round(c.strength * 2 * Math.sqrt(side) * (0.35 + 0.65 * (1 - u) / 2));
              fillOverride = "minecraft:packed_ice";
              topOverride = u < 0.2 ? "minecraft:snow" : hash01(x, z, 99) < 0.15 ? "minecraft:blue_ice" : "minecraft:packed_ice";
              break;
            }
            case "dune": {
              // Windseite flach ansteigend, Leeseite steil (Kamm bei 40 % der Länge)
              const u = along / (RR + 0.5);
              const prof = u < 0.4 ? (u + 1) / 1.4 : Math.max(0, (1 - u) / 0.6);
              const side = Math.max(0, 1 - (across / (R + 0.5)) ** 2);
              target = h + Math.round(c.strength * 2.2 * prof * side);
              topOverride = fillOverride = "minecraft:sand";
              break;
            }
            case "snowpeak": {
              // Hoher, spitzer Gipfel: unten Gras, Mitte Fels, oben Schnee
              const f = Math.max(0, 1 - d / (R + 0.5));
              target = h + Math.round(c.strength * 5.5 * Math.pow(f, 1.35));
              fillOverride = "minecraft:stone";
              if (f > 0.55) topOverride = "minecraft:snow";
              else if (f > 0.3) topOverride = "minecraft:stone";
              break;
            }
            case "cliff": {
              // Senkrechte Felswand quer zur Blickrichtung: dahinter erhöht, davor bleibt alles
              if (along < 0) break;
              const edge = Math.min(1, (R + 0.5 - Math.abs(across)) / 2);
              target = h + Math.round(c.strength * 4 * Math.max(0, edge));
              fillOverride = "minecraft:stone";
              break;
            }
            case "biome":
              break;
            case "rain":
              target = eroded?.get(x + "," + z) ?? h;
              break;
            case "melt": {
              // Spitzen und Grate abtragen, Löcher füllen – je nachdem, wie viele Nachbarn tiefer/höher liegen
              let lower = 0;
              let higher = 0;
              for (let ax = -1; ax <= 1; ax++)
                for (let az = -1; az <= 1; az++) {
                  if (!ax && !az) continue;
                  const hh = H(x + ax, z + az);
                  if (hh === null) continue;
                  if (hh < h) lower++;
                  else if (hh > h) higher++;
                }
              if (lower >= 5 && Math.random() < 0.35 + c.strength * 0.065) target = h - 1;
              else if (higher >= 6 && Math.random() < 0.35 + c.strength * 0.065) target = h + 1;
              break;
            }
            case "terrace": {
              const step = Math.max(2, c.strength);
              target = Math.round(h + (Math.floor(h / step) * step - h) * fall);
              break;
            }
            case "fields": {
              // Ganz ebene Stufen (auf- oder abgerundet zur nächsten Stufenhöhe), Mauern folgen unten
              const step = Math.max(2, c.strength);
              target = Math.round(h / step) * step;
              break;
            }
          }
          // Zackigkeit: Höhenänderung der Stempel mit Rauschen verformen (0 = glatt)
          if (stamp && target !== h && c.jag) {
            const n = fbm(x / 6 + 31.7, 0.7, z / 6 + 5.3, 3);
            target = h + Math.round((target - h) * Math.max(0, 1 + n * c.jag * 0.12));
          }
          if (target === h && !topOverride && !c.biome) continue;
          plan.push({ x, z, h, target, topOverride, fillOverride, lavaTo, waterTo });
          newH.set(x + "," + z, target);
        }
        yield;
      }
      if (c.mode === "stairs") return;
      // Biom-Malen: Wasser in der Nähe merken, solange das Gelände noch unverändert ist
      /** @type {Map<string, boolean>} */
      const water = new Map();
      const hasWater = (/** @type {number} */ x, /** @type {number} */ z) => {
        const k = x + "," + z;
        if (!water.has(k)) {
          const g = H(x, z);
          water.set(k, g !== null && es.id(x, g + 1, z).includes("water"));
        }
        return water.get(k);
      };
      /** @type {Map<string, {top:string, sub:string}>} */
      const surf = new Map();
      if (c.biome) {
        const NH = (/** @type {number} */ x, /** @type {number} */ z) => newH.get(x + "," + z) ?? H(x, z);
        for (const q of plan) {
          let slope = 0;
          for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const n = NH(q.x + ox, q.z + oz);
            if (n !== null) slope = Math.max(slope, Math.abs(n - q.target));
          }
          let wet = false;
          for (let ax = -2; ax <= 2 && !wet; ax++) for (let az = -2; az <= 2 && !wet; az++) wet = !!hasWater(q.x + ax, q.z + az);
          surf.set(q.x + "," + q.z, surfaceFor(slope, wet, q.target, c.snowY, q.x, q.z));
        }
        yield;
      }
      let n = 0;
      for (const { x, z, h, target, topOverride, fillOverride } of plan) {
        const oldTop = es.id(x, h, z);
        const sf = !topOverride && NATURAL.test(oldTop) ? surf.get(x + "," + z) : undefined;
        const topId = topOverride ?? sf?.top ?? oldTop;
        const belowId = es.id(x, h - 1, z);
        const fillId = fillOverride ?? (belowId && isSolidId(belowId) ? belowId : topId);
        if (target > h) {
          // Oberfläche nach oben verschieben: alte Oberfläche wird Füllmaterial
          for (let y = h; y < target; y++) {
            const fid = sf ? (target - y <= 3 ? sf.sub : "minecraft:stone") : fillId;
            es.set(x, y, z, perm(fid));
          }
          es.set(x, target, z, perm(topId));
        } else {
          for (let y = h; y > target; y--) es.set(x, y, z, A);
          if (es.id(x, target, z) !== topId) es.set(x, target, z, perm(topId));
        }
        if (sf) {
          // Schicht unter der Oberfläche (Erde/Sand) – nur natürliche Blöcke umfärben
          for (let k = 1; k <= 3; k++) {
            const y = target - k;
            if (y < h || target <= h) {
              const id = es.id(x, y, z);
              if (id !== sf.sub && NATURAL.test(id)) es.set(x, y, z, perm(sf.sub));
            }
          }
        }
        if (++n % 64 === 0) yield;
      }
      // Lavasee im Krater (nur Luft wird zu Lava)
      const lava = perm("minecraft:lava");
      // Nie höher als der niedrigste Kraterrand (auch mit Zackigkeit) – sonst liefe die Lava über
      let rim = Infinity;
      for (const q of plan) if (q.lavaTo === -Infinity) rim = Math.min(rim, q.target);
      for (const { x, z, target, lavaTo: lt } of plan) {
        if (lt === undefined || lt === -Infinity) continue;
        const lavaTo = Math.min(lt, rim - 1);
        for (let y = target + 1; y <= lavaTo; y++) if (es.id(x, y, z) === "minecraft:air") es.set(x, y, z, lava);
      }
      // Fluss in der Schlucht (nur Luft wird zu Wasser)
      const riverWater = perm("minecraft:water");
      for (const { x, z, target, waterTo } of plan) {
        if (waterTo === undefined) continue;
        for (let y = target + 1; y <= waterTo; y++) if (es.id(x, y, z) === "minecraft:air") es.set(x, y, z, riverWater);
      }
      if (c.mode === "fields") {
        // Stützmauern: wo der Nachbar tiefer liegt, wird die freie Seite der Stufe gemauert
        const wall = perm(c.wall || "minecraft:stone_bricks");
        const NH = (/** @type {number} */ x, /** @type {number} */ z) => newH.get(x + "," + z) ?? H(x, z);
        for (const { x, z, target } of plan) {
          let low = target;
          for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nh = NH(x + ox, z + oz);
            if (nh !== null && nh < low) low = nh;
          }
          for (let y = low + 1; y < target; y++) es.set(x, y, z, wall);
          if (++n % 64 === 0) yield;
        }
      }
    });
  },
  preview(ses) {
    const c = ses.s.terrain;
    if (!STAMP_MODES.includes(c.mode)) return;
    const t = target(ses.player, ses.s);
    if (!t) return;
    // Umriss des Stempels (Oval) und Längsachse als Partikel
    const el = Math.max(1, (c.stretch ?? 10) / 10);
    const { ax, az } = stampAxis(ses.player.getViewDirection(), c.rot ?? 0);
    const R = c.radius + 0.5;
    const y = t.pos.y + 1.2;
    const cx = t.pos.x + 0.5;
    const cz = t.pos.z + 0.5;
    const n = Math.min(96, Math.max(24, Math.round(R * el * 6)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const u = Math.cos(a) * R * el;
      const w = Math.sin(a) * R;
      spawn(ses.player, "axiom:marker", { x: cx + u * ax - w * az, y, z: cz + u * az + w * ax });
    }
    if (el > 1 || c.mode === "canyon")
      for (let k = -4; k <= 4; k++) spawn(ses.player, "axiom:pos2", { x: cx + (k / 4) * R * el * ax, y, z: cz + (k / 4) * R * el * az });
  },
  hud(ses) {
    const c = ses.s.terrain;
    return `${TERRAIN_MODES.find((m) => m[0] === c.mode)?.[1]} · Radius ${c.radius} · Stärke ${c.strength}${c.brush && c.brush !== "soft" ? " · " + BRUSHES.find((b) => b[0] === c.brush)?.[1].split(" ")[0] : ""}${c.biome ? " · §aBiom" : ""}`;
  },
  async menu(ses) {
    const c = ses.s.terrain;
    const r = await new Modal("Terrain")
      .dropdown("mode", "Modus", TERRAIN_MODES, c.mode)
      .slider("radius", "Radius", 1, 32, 1, c.radius)
      .slider("strength", "Stärke (Blöcke pro Anwendung / Stufenhöhe)", 1, 10, 1, c.strength)
      .text("wall", "Terrassenfelder: Mauerblock", "stone_bricks", (c.wall ?? "minecraft:stone_bricks").replace("minecraft:", ""))
      .toggle("lava", "Vulkan-Stempel: mit Lavasee, Basalt & Magma", c.lava ?? false)
      .toggle("river", "Schlucht-Stempel: mit Fluss am Grund", c.river ?? false)
      .dropdown("veg", "Bepflanzen: Art (Stärke = Dichte)", VEGETATION, c.veg ?? "mix")
      .dropdown("brush", "Pinselform (Anheben, Absenken, Einebnen, Glätten, Hügel, Terrassen)", BRUSHES, c.falloff === false ? "hard" : c.brush ?? "soft")
      .toggle("slab", "Treppen-Modus: Stufen (Platten) statt Treppen", c.slab)
      .slider("jag", "Stempel: Zackigkeit (0 = glatt)", 0, 10, 1, c.jag)
      .slider("rot", "Stempel: Drehung in Grad (0 = Blickrichtung)", 0, 345, 15, c.rot)
      .slider("stretch", "Stempel: Streckung (10 = rund, 30 = dreimal so lang)", 10, 30, 2, c.stretch)
      .toggle("biome", "Biom-Malen: Oberfläche passend färben (Gras, Sand am Wasser, Stein an Hängen, Schnee oben)", c.biome)
      .slider("snowY", "Biom-Malen: Schneegrenze (Höhe Y)", 60, 300, 5, Math.max(60, Math.min(300, c.snowY)))
      .show(ses.player);
    if (!r) return;
    Object.assign(c, r);
    const w = String(r.wall ?? "").trim();
    c.wall = w ? (w.includes(":") ? w : "minecraft:" + w) : "minecraft:stone_bricks";
    try {
      BlockPermutation.resolve(c.wall);
    } catch {
      err(ses.player, `Unbekannter Mauerblock „${w}“ – nehme Steinziegel.`);
      c.wall = "minecraft:stone_bricks";
    }
    c.falloff = c.brush !== "hard";
    markDirty(ses);
  },
};
