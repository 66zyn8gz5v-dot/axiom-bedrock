// Spieler-Sitzungen: gespeicherte Einstellungen (dynamische Eigenschaften) + Laufzeitdaten.
import { world } from "@minecraft/server";

const SETTINGS_KEY = "axiom:settings";

export function defaultSettings() {
  return {
    /** Aktives Muster (gewichtete Blockliste) */
    pattern: [{ id: "minecraft:stone", w: 1 }],
    /** Zweites Muster (z.B. für Rauschen-Maler) */
    pattern2: [{ id: "minecraft:andesite", w: 1 }],
    /** Maske: welche Blöcke Werkzeuge verändern dürfen */
    mask: { mode: "none", ids: /** @type {string[]} */ ([]) },
    reach: 160,
    airDist: 6,
    liquids: false,
    caps: { angel: false, replace: false, farPlace: false, nightVision: false },
    symmetry: { x: false, z: false, center: /** @type {{x:number,y:number,z:number}|null} */ (null) },
    selMode: "set",
    showSel: true,
    magic: { mode: "same", limit: 20000, diagonal: false },
    brushSel: { radius: 2 },
    shape: { type: "sphere", rx: 5, ry: 5, rz: 5, hollow: false, thick: 1, anchor: "center", look: true, pitch: 12, confirm: false, sides: 6, step: 2, yaw: 0, tilt: 0, roll: 0, open: "none", wire: false, material: "single", band: 1, roof: true, rail: true },
    /** Lieblingsformen (Name + Einstellungen) */
    shapeFavs: /** @type {{name:string, cfg:Record<string, any>}[]} */ ([]),
    sculpt: { mode: "add", radius: 4, noise: false },
    painter: { mode: "surface", radius: 4, depth: 1, scale: 8, threshold: 0, density: 8, slopeDeg: 40, floodLimit: 20000 },
    scatter: { count: 10, spacing: 6, rotate: true },
    terrain: { mode: "raise", radius: 6, strength: 2, falloff: true, brush: "soft", veg: "mix", lava: false, river: false, wall: "minecraft:stone_bricks", slab: false, biome: false, snowY: 120, jag: 3, rot: 0, stretch: 10 },
    extrude: { mode: "push", sameType: true, limit: 4096 },
    path: { radius: 1, smooth: true, hollow: false, flat: false, support: false },
    /** Gespeicherte Muster-Paletten: Name -> Muster */
    /** Werkzeugleiste im Editor-Modus (Platz 1–8) */
    editorBar: /** @type {string[]} */ ([]),
    palettes: /** @type {Record<string, {id:string, states?:Record<string, string|number|boolean>, w:number}[]>} */ ({}),
    text: { text: "AXIOM", scale: 1, orient: "wall", spacing: 1, mode: "text", pixel: "rr.rr/rrrrr/.rrr./..r..", legend: "r=red_wool" },
    river: { width: 3, depth: 3, bed: "sand", banks: true },
    roof: { type: "gable", stairs: "spruce_stairs", overhang: 1 },
    windows: { w: 2, h: 2, gap: 2, sill: 1, block: "glass_pane", arch: "rect" },
    bridge: { width: 1, arch: 3, railing: "oak_fence", deck: "", pillars: 0 },
    gradient: { axis: "y", blend: 3, reverse: false },
    thin: { percent: 30, replace: false },
    cascade: { pool: 2 },
    trail: { width: 3, style: "dirt" },
    brook: { width: 3, stones: 8, reeds: 40 },
    spring: { radius: 5, depth: 8, width: 3 },
    riverIsland: { width: 4, island: 4 },
    spreewald: { width: 14, canal: 3 },
    glacierTongue: { width: 7, thick: 8 },
    rockGlacier: { width: 6, thick: 6 },
    caravan: { width: 14, dune: 5, oasis: 3 },
    volcanoChain: { size: 8 },
    plitvice: { radius: 5, step: 3 },
    mudflats: { width: 12 },
    canyonArch: { width: 4, depth: 16 },
    icefall: { width: 3 },
    riverDelta: { width: 4, arms: 3, spread: 10 },
    oxbow: { width: 4, side: "right", radius: 8 },
    citywall: { height: 6, thick: 3, towers: true },
    suspension: { width: 3, tower: 8 },
    arcade: { span: 6, height: 4, depth: 1 },
    coast: { width: 8, side: "right", style: "beach", cliff: 6 },
    fjord: { width: 5, cliff: 14 },
    fissure: { width: 1, depth: 8 },
    gorge: { width: 1, depth: 10 },
    fallGorge: { width: 2, depth: 10, falls: 3, step: 3 },
    tidePools: { width: 12, side: "right" },
    brookMouth: { width: 3, lake: 9 },
    seaArch: { width: 16, height: 12, side: "right" },
    sunkenLane: { width: 1, depth: 4 },
    lavaTube: { radius: 3, cover: 4 },
    lavaFlow: { width: 2, desert: 10 },
    islandHill: { width: 4, island: 7, height: 14 },
    slotCanyon: { width: 1, depth: 16 },
    greatWall: { height: 7, spacing: 20 },
    seaCliffs: { width: 10, side: "right", cliff: 12 },
    pier: { width: 1, rail: true },
    boardwalk: { width: 1, rail: true },
    rockBridge: { height: 8, width: 2, river: true },
    islands: { count: 4, size: 45, sea: 40 },
    caves: { tunnels: 4, width: 3, chambers: 4 },
    moon: { count: 14, size: 50 },
    dunes: { height: 60, spacing: 16 },
    delta: { arms: 3, width: 4 },
    volcanoIsland: { size: 85, flows: 4, beach: true },
    rice: { step: 1, plants: 40 },
    canyonland: { arms: 3, width: 6, river: true },
    dripCave: { density: 50, lake: 2 },
    cherry: { trees: 50, petals: 30 },
    bog: { wet: 45, trees: 40 },
    crevasses: { spacing: 9, depth: 70 },
    savanna: { mesas: 3, trees: 50 },
    mountainLake: { lake: 50, peaks: 80, boathouse: true },
    mushrooms: { density: 50, red: 50 },
    bamboo: { density: 60, height: 12 },
    reef: { density: 50 },
    tundra: { snow: 40, pools: 30 },
    heath: { flowers: 50, boulders: 5 },
    travertine: { step: 1 },
    sandbar: { size: 70, wood: 4 },
    saltflat: { cells: 6, water: true },
    tepui: { falls: 3, trees: 50 },
    meander: { width: 3, bends: 80 },
    basalt: { size: 3 },
    craterLake: { trees: 50, crater: 60 },
    karst: { hills: 10 },
    iceCave: { icicles: 50 },
    flowerFields: { width: 2, paths: true },
    vineyard: { step: 2 },
    lavaField: { cells: 6, pools: 30 },
    forestClearing: { clearing: 45, pond: 3, density: 80 },
    autumnForest: { density: 70, fallen: 40, litter: 50, rocks: 4, brook: true },
    beaverDam: { depth: 3, lodge: true },
    quarry: { step: 3, ores: 40, water: true },
    boulderField: { density: 60, size: 3, moss: 50 },
    arches: { count: 2, hoodoos: 4 },
    bayou: { trees: 60, lilies: 40 },
    geyserField: { pools: 3, vents: 5 },
    palmGrove: { palms: 8, pond: 4 },
    seaStacks: { count: 6, height: 18 },
    caveLake: { depth: 4, drip: 40 },
    tableMountain: { height: 20, trees: 5 },
    earthPillars: { count: 10, height: 12 },
    barchans: { count: 5, size: 10 },
    moraineLake: { depth: 5, boulders: 8 },
    alpineMeadow: { flowers: 60, brook: true },
    limestoneCave: { step: 3, drip: 50 },
    wanderingDune: { height: 8, trees: 70 },
    steppeLake: { salt: 3 },
    rockslide: { depth: 8, boulders: 6 },
    craterField: { count: 5, size: 8 },
    coastHeath: { bushes: 12, paths: 2 },
    mudPots: { pots: 8, vents: 4 },
    riverTerraces: { width: 3, steps: 3 },
    bogEye: { radius: 5, walk: true },
    limePavement: { depth: 3, trees: 4 },
    calderaLake: { rim: 6, cone: 6 },
    beeMeadow: { bands: 4, trees: 5, walls: true },
    mountainForest: { density: 12, clearings: 3, brook: true },
    ponds: { ponds: 3, reeds: 35 },
    plateauRim: { height: 12, needles: 4 },
    steppe: { hills: 5, rocks: 8, bushes: 6 },
    saltMarsh: { height: 4, creeks: 3 },
    jungleCascade: { pools: 4, step: 3 },
    glacialField: { relief: 5, lakes: 3, boulders: 8 },
    rhodoHeath: { shrubs: 20, rocks: 6, brook: true },
    glacierGate: { height: 10, thick: 8 },
    mangroveLagoon: { trees: 6, banks: 30 },
    teaPlantation: { step: 2 },
    cherryTerraces: { step: 2, trees: 60 },
    swampJungle: { giants: 3, pools: 40 },
    fjordCoast: { fjords: 3, skerries: 8, cliff: 10 },
    desertOasis: { palms: 8, pond: 5 },
    landscape: { scale: 32, relief: 80, sea: 30, octaves: 4 },
    paste: { air: true, rotation: 0, mirror: "None", entities: false, offsetY: 0 },
    bulldozer: { radius: 0 },
    stack: { count: 2, gap: 0 },
    move: { distance: 1 },
    entity: { radius: 4 },
  };
}

/**
 * @typedef {ReturnType<typeof defaultSettings>} Settings
 * @typedef {{
 *   player: import("@minecraft/server").Player,
 *   s: Settings,
 *   sel: import("./selection.js").Selection | null,
 *   nextCorner: 1|2,
 *   corner1?: {x:number,y:number,z:number},
 *   selBase?: import("./selection.js").Selection | null,
 *   brushSelLast?: number,
 *   strokeId?: string,
 *   strokeLast?: number,
 *   pathPoints: {x:number,y:number,z:number}[],
 *   rulerA: {x:number,y:number,z:number} | null,
 *   rulerB?: {x:number,y:number,z:number},
 *   rulerLast?: {a:{x:number,y:number,z:number}, b:{x:number,y:number,z:number}},
 *   lastAction: number,
 *   lastHit?: number,
 *   floodLast?: number,
 *   guidePage?: number,
 *   birdsEye?: {height:number},
 *   bpPreview?: {size:{x:number,y:number,z:number}, until:number, name:string},
 *   shapeA?: {x:number,y:number,z:number},
 *   shapeLock?: {ctr:{x:number,y:number,z:number}, until:number},
 *   shapeOutline?: {key:string, pts:number[][]},
 *   entities?: import("@minecraft/server").Entity[],
 *   using: boolean,
 *   usingUntil: number,
 *   busy: boolean,
 *   dirty: boolean,
 * }} Session
 */

/** @type {Map<string, Session>} */
const sessions = new Map();

/**
 * Tiefes Zusammenführen: gespeicherte Werte über Standardwerte legen (neue Felder bleiben erhalten).
 * @param {any} base @param {any} saved
 */
function merge(base, saved) {
  if (saved === null || typeof saved !== "object" || Array.isArray(saved)) return saved ?? base;
  if (base === null || typeof base !== "object" || Array.isArray(base)) return saved;
  const out = { ...base };
  for (const k of Object.keys(saved)) out[k] = k in base ? merge(base[k], saved[k]) : saved[k];
  return out;
}

/** @param {import("@minecraft/server").Player} player @returns {Session} */
export function getSession(player) {
  let ses = sessions.get(player.id);
  if (ses) {
    ses.player = player;
    return ses;
  }
  let s = defaultSettings();
  try {
    const raw = player.getDynamicProperty(SETTINGS_KEY);
    if (typeof raw === "string") s = merge(s, JSON.parse(raw));
  } catch (e) {
    console.warn("[Axiom] Einstellungen konnten nicht geladen werden: " + e);
  }
  ses = {
    player,
    s,
    sel: null,
    nextCorner: 1,
    pathPoints: [],
    rulerA: null,
    lastAction: -100,
    using: false,
    usingUntil: 0,
    busy: false,
    dirty: false,
  };
  sessions.set(player.id, ses);
  return ses;
}

/** Einstellungen speichern (wird verzögert/gebündelt aufgerufen). @param {Session} ses */
export function saveSettings(ses) {
  try {
    ses.player.setDynamicProperty(SETTINGS_KEY, JSON.stringify(ses.s));
    ses.dirty = false;
  } catch (e) {
    console.warn("[Axiom] Einstellungen konnten nicht gespeichert werden: " + e);
  }
}

/** @param {Session} ses */
export function markDirty(ses) {
  ses.dirty = true;
}

export function flushAll() {
  for (const ses of sessions.values()) {
    if (ses.dirty && ses.player.isValid) saveSettings(ses);
  }
}

/** @param {string} id */
export function dropSession(id) {
  sessions.delete(id);
}

export function allSessions() {
  return sessions.values();
}

/** Welt-Einstellungen (für alle Spieler) */
export function worldFlag(/** @type {string} */ name, /** @type {boolean} */ def = false) {
  const v = world.getDynamicProperty("axiom:flag_" + name);
  return typeof v === "boolean" ? v : def;
}
export function setWorldFlag(/** @type {string} */ name, /** @type {boolean} */ value) {
  world.setDynamicProperty("axiom:flag_" + name, value);
}
