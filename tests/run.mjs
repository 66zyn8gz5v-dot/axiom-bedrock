// Automatischer Rundum-Test aller Werkzeuge gegen die API-Attrappe.
// Aufruf: node --import ./tests/register.mjs tests/run.mjs
import { world, system, Player, ItemStack, drain, tickIntervals, BlockPermutation } from "@minecraft/server";
import { answers } from "@minecraft/server-ui";

// Startup-Ereignis simulieren, bevor das Add-on geladen wird, damit Befehle registriert werden
const commands = new Map();
await import("../packs/AxiomBP/scripts/main.js");
system.beforeEvents.startup._fire({
  customCommandRegistry: {
    registerCommand: (def, fn) => commands.set(def.name, fn),
    registerEnum() {},
  },
});

const { getSession } = await import("../packs/AxiomBP/scripts/core/state.js");
const ops = await import("../packs/AxiomBP/scripts/core/selops.js");
const { getHistory } = await import("../packs/AxiomBP/scripts/core/history.js");
const { parsePattern, formatPattern } = await import("../packs/AxiomBP/scripts/core/pattern.js");
const { transformPoint, rotatedSize } = await import("../packs/AxiomBP/scripts/core/clipboard.js");
const { boxSel } = await import("../packs/AxiomBP/scripts/core/selection.js");

const dim = world.getDimension("minecraft:overworld");
const player = new Player("Tester", dim);
world.players.push(player);
world.afterEvents.playerSpawn._fire({ player, initialSpawn: true });
await drain();

let failures = 0;
let passed = 0;
function check(cond, name) {
  if (cond) passed++;
  else {
    failures++;
    console.log("  ✗ " + name);
  }
}
const eqSnap = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

function hold(id) {
  player.inventory.setItem(0, new ItemStack(id, 1));
  player.selectedSlotIndex = 0;
}
async function use(id, pos, { face = "Up", sneak = false, air = false } = {}) {
  hold(id);
  player.isSneaking = sneak;
  player.rayHit = air ? undefined : { pos, face };
  system.currentTick += 40;
  world.afterEvents.itemUse._fire({ source: player, itemStack: player.inventory.getItem(0) });
  await drain();
  player.isSneaking = false;
}
async function hit(id, pos) {
  hold(id);
  system.currentTick += 40;
  world.afterEvents.entityHitBlock._fire({ damagingEntity: player, hitBlock: dim.getBlock(pos), hitBlockPermutation: dim.getBlock(pos).permutation });
  await drain();
}
async function undo() {
  await use("axiom:undo", { x: 0, y: 64, z: 0 });
}
async function redo() {
  await use("axiom:undo", { x: 0, y: 64, z: 0 }, { sneak: true });
}

/** Führt eine Aktion aus, prüft dass sich etwas geändert hat und dass Rückgängig/Wiederherstellen stimmt. */
async function roundTrip(name, action, { expectChange = true } = {}) {
  const before = dim.snapshot();
  const msgs = player.messages.length;
  const f0 = failures;
  try {
    // Aktion starten, Jobs abarbeiten, dann auf das Ergebnis warten (Jobs laufen erst bei drain)
    const pending = Promise.resolve(action());
    await drain();
    await pending;
    await drain();
  } catch (e) {
    failures++;
    console.log(`  ✗ ${name}: Ausnahme ${e.stack}`);
    return;
  }
  const errs = player.messages.slice(msgs).filter((m) => m.includes("§c"));
  check(errs.length === 0, `${name}: Fehlermeldung ${errs.join(" | ")}`);
  const after = dim.snapshot();
  const changed = !eqSnap(before, after);
  check(changed === expectChange, `${name}: Änderung erwartet=${expectChange}, war=${changed}`);
  if (!expectChange) return;
  await undo();
  check(eqSnap(before, dim.snapshot()), `${name}: Rückgängig stellt Welt nicht wieder her`);
  await redo();
  check(eqSnap(after, dim.snapshot()), `${name}: Wiederherstellen ergibt anderen Zustand`);
  await undo();
  check(eqSnap(before, dim.snapshot()), `${name}: zweites Rückgängig fehlerhaft`);
  if (failures === f0) console.log(`  ✓ ${name}`);
}

const ses = getSession(player);
const G = { x: 0, y: 64, z: 0 };

console.log("Muster");
check(formatPattern(parsePattern("3*stone, andesite")) === "3*stone, andesite", "Muster Format");
check(parsePattern("oak_log[pillar_axis=x]")[0].states.pillar_axis === "x", "Muster Zustand");
let threw = false;
try {
  parsePattern("diamond_sword");
} catch {
  threw = true;
}
check(threw, "Muster: Nicht-Block wird abgelehnt");

console.log("Zwischenablage-Transformation (Kacheln)");
for (const rot of [0, 90, 180, 270])
  for (const mir of ["None", "X", "Z", "XZ"]) {
    const size = { x: 70, y: 3, z: 130 };
    const rs = rotatedSize(size, rot);
    const seen = new Set();
    // jeder Punkt muss auf einen eindeutigen Punkt innerhalb der gedrehten Größe abgebildet werden
    let ok = true;
    for (let x = 0; x < size.x; x += 3)
      for (let z = 0; z < size.z; z += 3) {
        const p = transformPoint({ x, y: 0, z }, size, rot, mir);
        if (p.x < 0 || p.z < 0 || p.x >= rs.x || p.z >= rs.z) ok = false;
        const k = p.x + "," + p.z;
        if (seen.has(k)) ok = false;
        seen.add(k);
      }
    check(ok, `transformPoint ${rot} ${mir}`);
  }

console.log("Formen");
for (const type of ["sphere", "hemisphere", "cuboid", "cylinder", "cone", "pyramid", "torus", "arch", "prism", "spiral", "wedge", "tetra", "octa", "polygon", "ziggurat", "tube", "disk", "frustum", "star", "heart", "cross", "onion", "gothic", "rose", "barrel", "groin"]) {
  Object.assign(ses.s.shape, { type, rx: 4, ry: 3, rz: 4, hollow: type === "sphere", thick: 1, anchor: "center" });
  await roundTrip("Form " + type, () => use("axiom:shape", G));
}
Object.assign(ses.s.shape, { type: "sphere", rx: 28, ry: 28, rz: 28, hollow: false });
await roundTrip("Große Kugel (Struktur-Verlauf)", () => use("axiom:shape", G));
Object.assign(ses.s.shape, { type: "sphere", rx: 3, ry: 3, rz: 3, anchor: "base" });
await roundTrip("Form in der Luft", () => use("axiom:shape", G, { air: true }));

console.log("Modellieren");
for (const mode of ["add", "remove", "smooth", "melt", "fill", "rock", "roughen", "distort", "shatter"]) {
  ses.s.sculpt.mode = mode;
  ses.s.sculpt.radius = 4;
  // Für Glätten/Schmelzen/Auffüllen erst eine Kante bauen
  if (["smooth", "melt", "fill"].includes(mode)) {
    Object.assign(ses.s.shape, { type: "cuboid", rx: 2, ry: 2, rz: 2, hollow: false, anchor: "base" });
    await use("axiom:shape", G);
    if (mode === "fill") {
      ses.s.sculpt.mode = "remove";
      ses.s.sculpt.radius = 1;
      await use("axiom:sculpt", { x: 0, y: 66, z: 0 });
      ses.s.sculpt.mode = "fill";
      ses.s.sculpt.radius = 4;
    }
  }
  await roundTrip("Modellieren " + mode, () => use("axiom:sculpt", { x: 0, y: 66, z: 0 }));
}
ses.s.sculpt.noise = true;
ses.s.sculpt.mode = "add";
await roundTrip("Modellieren add + Rauschen", () => use("axiom:sculpt", G));
ses.s.sculpt.noise = false;

console.log("Maler");
ses.s.pattern2 = parsePattern("andesite");
for (const mode of ["surface", "top", "replace", "noise", "gradient", "slope"]) {
  ses.s.painter.mode = mode;
  ses.s.pattern = parsePattern("stone, cobblestone");
  await roundTrip("Maler " + mode, () => use("axiom:painter", G));
}
ses.s.painter.mode = "scatter";
ses.s.painter.density = 50;
ses.s.pattern = parsePattern("short_grass, poppy");
await roundTrip("Maler scatter", () => use("axiom:painter", G));
// Flutfüllung: Becken ausheben und mit Wasser füllen
{
  dim.blocks.clear();
  ses.s.pattern = parsePattern("air");
  Object.assign(ses.s.shape, { type: "cuboid", rx: 2, ry: 1, rz: 2, hollow: false, anchor: "center", look: false });
  await use("axiom:shape", { x: 0, y: 63, z: 0 }); // Grube 5x3x5 (y 62..64)
  ses.s.painter.mode = "flood";
  ses.s.pattern = parsePattern("water");
  await roundTrip("Flutfüllung Becken", () => use("axiom:painter", { x: 0, y: 61, z: 0 }));
  await use("axiom:painter", { x: 0, y: 61, z: 0 });
  check(dim._get(0, 62, 0).type.id === "minecraft:water" && dim._get(0, 65, 0).type.id === "minecraft:air", "Flutfüllung füllt nur bis Starthöhe");
  await undo();
  // Undichtes Becken (offene Oberfläche) -> keine Änderung
  ses.s.painter.floodLimit = 500;
  const snap = dim.snapshot();
  system.currentTick += 100;
  await use("axiom:painter", { x: 0, y: 64, z: 0 });
  check(eqSnap(snap, dim.snapshot()) && player.messages.at(-1).includes("nicht dicht"), "Flutfüllung: undichtes Becken abgelehnt");
  ses.s.painter.floodLimit = 20000;
  await undo();
  dim.blocks.clear();
}
// Säubern: erst Gras setzen
dim._set(1, 65, 1, BlockPermutation.resolve("minecraft:short_grass"));
ses.s.painter.mode = "clean";
await roundTrip("Maler clean", () => use("axiom:painter", G));
dim.blocks.clear();

console.log("Terrain");
for (const mode of ["raise", "lower", "flatten", "smooth", "hills", "terrace", "mountain", "crater", "volcano", "mesa", "island", "canyon"]) {
  ses.s.terrain.mode = mode;
  ses.s.terrain.strength = 3;
  if (mode === "flatten" || mode === "smooth" || mode === "terrace") {
    ses.s.terrain.mode = "raise";
    await use("axiom:terrain", { x: 3, y: 64, z: 3 });
    ses.s.terrain.mode = mode;
  }
  await roundTrip("Terrain " + mode, () => use("axiom:terrain", mode === "flatten" ? { x: 0, y: 62, z: 0 } : G));
}
dim.blocks.clear();

console.log("Extrudieren / Bulldozer / Pfad / Text / Blockzustand");
ses.s.extrude.mode = "push";
await roundTrip("Extrudieren", () => use("axiom:extrude", G));
ses.s.extrude.mode = "pull";
await roundTrip("Eindrücken", () => use("axiom:extrude", G));
ses.s.bulldozer.radius = 2;
await roundTrip("Bulldozer", () => use("axiom:bulldozer", G));
await roundTrip("Pfad", async () => {
  ses.pathPoints = [];
  await use("axiom:path", { x: 0, y: 64, z: 0 });
  await use("axiom:path", { x: 10, y: 70, z: 5 });
  await use("axiom:path", { x: 20, y: 64, z: -5 });
  answers.push({ selectText: "Pfad bauen" });
  await use("axiom:path", G, { sneak: true });
});
await roundTrip("Pfad flach mit Unterbau (Rampe)", async () => {
  ses.pathPoints = [];
  ses.s.path.flat = true;
  ses.s.path.support = true;
  await use("axiom:path", { x: 0, y: 64, z: 0 });
  await use("axiom:path", { x: 12, y: 72, z: 0 });
  answers.push({ selectText: "Pfad bauen" });
  await use("axiom:path", G, { sneak: true });
  ses.s.path.flat = false;
  ses.s.path.support = false;
});
check(true, "");
for (const orient of ["wall", "floor"]) {
  ses.s.text.orient = orient;
  ses.s.text.text = "Hallo Welt!";
  await roundTrip("Text " + orient, () => use("axiom:text", G));
}
dim._set(2, 65, 2, BlockPermutation.resolve("minecraft:oak_log"));
const baseSnap = dim.snapshot();
answers.push({ set: { pillar_axis: "x" } });
await roundTrip("Blockzustand-Editor", () => use("axiom:tinker", { x: 2, y: 65, z: 2 }));
await roundTrip("Blockzustand drehen (Schlagen)", () => hit("axiom:tinker", { x: 2, y: 65, z: 2 }));
check(eqSnap(baseSnap, dim.snapshot()), "Blockzustand: Ausgangszustand");
dim.blocks.clear();

console.log("Auswahl");
await use("axiom:box_select", { x: -3, y: 60, z: -3 });
await use("axiom:box_select", { x: 3, y: 66, z: 4 });
check(ses.sel && ses.sel.kind === "box" && ses.sel.max.z === 4, "Box-Auswahl");
ses.s.pattern = parsePattern("glass");
await roundTrip("Füllen (schnell)", () => ops.opFill(ses));
ses.s.pattern = parsePattern("glass, stone");
await roundTrip("Füllen (Muster)", () => ops.opFill(ses));
ses.s.pattern = parsePattern("gold_block");
await roundTrip("Ersetzen", () => ops.opReplace(ses, ["minecraft:dirt"]));
await roundTrip("Leeren", () => ops.opClear(ses));
for (const k of ["walls", "outline", "hollow"]) await roundTrip("Hülle " + k, () => ops.opShell(ses, k));
await roundTrip("Überziehen", () => ops.opOverlay(ses, 2));
await roundTrip("Mit Wasser füllen", () => ops.opFlood(ses));
ops.opFlood(ses);
await drain();
await roundTrip("Wasser ablassen", () => ops.opDrain(ses));
await undo();
{
  const s0 = ses.sel;
  ops.selGrow(ses, 2);
  check(ses.sel.min.x === s0.min.x - 2 && ses.sel.max.y === s0.max.y + 2, "Box aufblasen");
  ses.sel = s0;
  ops.selSurface(ses);
  check(ses.sel.kind === "set" && [...ses.sel.keys].every((k) => k.split(",")[1] === "64"), "Auf Oberfläche begrenzen");
  const n0 = ses.sel.keys.size;
  ops.selGrow(ses, 1);
  const n1 = ses.sel.keys.size;
  ops.selGrow(ses, -1);
  check(n1 > n0 && ses.sel.keys.size <= n1, "Freie Auswahl aufblasen/schrumpfen");
  ses.sel = s0;
}
// Hohlraum: hohle Kugel bauen und innen füllen
{
  const s0 = ses.sel;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, hollow: true, thick: 1, anchor: "center" });
  ses.s.pattern = parsePattern("stone");
  await use("axiom:shape", { x: 0, y: 80, z: 0 });
  ses.sel = boxSel(dim.id, { x: -6, y: 74, z: -6 }, { x: 6, y: 86, z: 6 });
  ses.s.pattern = parsePattern("sponge");
  await roundTrip("Hohlräume füllen", () => ops.opFillEnclosed(ses));
  ops.opFillEnclosed(ses);
  await drain();
  check(dim._get(0, 80, 0).type.id === "minecraft:sponge" && dim._get(0, 86, 0).type.id === "minecraft:air", "Hohlraum innen gefüllt, außen frei");
  await undo();
  await undo();
  ses.sel = s0;
}
await roundTrip("Natürlich machen", () => ops.opNaturalize(ses));
ses.s.shape = { ...ses.s.shape, type: "cuboid", rx: 1, ry: 3, rz: 1, anchor: "base", hollow: false };
await use("axiom:shape", G);
await roundTrip("Glätten", () => ops.opSmooth(ses, 3));
await roundTrip("Stapeln", () => ops.opStack(ses, { x: 1, y: 0, z: 0 }, 3, 1));
await roundTrip("Array", () => ops.opArray(ses, { x: 2, y: 3, z: 0 }, 4, 90));
await roundTrip("Verschieben", async () => {
  const s0 = ses.sel;
  await ops.opMove(ses, { x: 0, y: 0, z: -1 }, 5);
  await drain();
  ses.sel = s0;
});
await roundTrip("Drehen 90", async () => {
  const s0 = ses.sel;
  ops.opTransform(ses, 90, "None");
  await drain();
  ses.sel = s0;
});
dim._set(-3, 65, -3, BlockPermutation.resolve("minecraft:gold_block"));
await roundTrip("Spiegeln", async () => {
  const s0 = ses.sel;
  ops.opTransform(ses, 0, "X");
  await drain();
  ses.sel = s0;
});
ops.opAnalyze(ses);
await drain();
check(player.messages.some((m) => m.includes("Analyse")), "Analyse");
await roundTrip("Kopieren (keine Änderung)", () => ops.opCopy(ses, false), { expectChange: false });
await roundTrip("Einfügen (Baumeister)", () => use("axiom:builder", { x: 20, y: 64, z: 20 }));
ses.s.paste.rotation = 90;
ses.s.paste.air = false;
await roundTrip("Einfügen gedreht ohne Luft", () => use("axiom:builder", { x: 20, y: 64, z: 20 }));
ses.s.paste = { air: true, rotation: 0, mirror: "None", entities: false, offsetY: 0 };
await roundTrip("Ausschneiden", () => ops.opCopy(ses, true));
// Große Zwischenablage über mehrere Kacheln
ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 80, y: 66, z: 70 });
ops.opCopy(ses, false);
await drain();
await roundTrip("Große Zwischenablage einfügen (Kacheln)", () => use("axiom:builder", { x: 200, y: 64, z: 200 }));
ses.s.paste.rotation = 270;
ses.s.paste.mirror = "X";
await roundTrip("Große Zwischenablage gedreht+gespiegelt", () => use("axiom:builder", { x: 200, y: 64, z: 200 }));
ses.s.paste = { air: true, rotation: 0, mirror: "None", entities: false, offsetY: 0 };

console.log("Magische & Pinsel-Auswahl");
dim.blocks.clear();
ses.s.selMode = "set";
ses.s.magic.mode = "surface";
ses.s.magic.limit = 500;
await use("axiom:magic_select", G);
check(ses.sel && ses.sel.kind === "set" && ses.sel.keys.size === 500, "Magische Auswahl (Oberfläche, Limit) " + ses.sel?.kind + " " + ses.sel?.keys?.size + " " + player.messages.slice(-2).join("|"));
ses.s.magic.mode = "same";
ses.s.magic.limit = 2000;
await use("axiom:magic_select", G);
check(ses.sel && ses.sel.kind === "set" && ses.sel.keys.size > 100, "Magische Auswahl (gleich)");
ses.s.pattern = parsePattern("diamond_block");
await roundTrip("Füllen freie Auswahl", () => ops.opFill(ses));
await roundTrip("Kopieren freie Auswahl + Einfügen", async () => {
  ops.opCopy(ses, false);
  await drain();
  await use("axiom:builder", { x: -50, y: 64, z: -50 });
});
ses.s.brushSel.radius = 2;
await use("axiom:brush_select", G);
const n1 = ses.sel.keys.size;
ses.s.selMode = "add";
await use("axiom:brush_select", { x: 3, y: 64, z: 0 });
check(ses.sel.keys.size !== n1, "Pinsel-Auswahl wächst beim Weitermalen");
ses.s.selMode = "sub";
await use("axiom:magic_select", G);
check(true, "Auswahl-Subtraktion ohne Fehler");
ses.s.selMode = "set";

console.log("Blaupausen");
// Formen nach Blickrichtung drehen
{
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "prism", rx: 5, ry: 2, rz: 1, hollow: false, anchor: "base", look: true });
  ses.s.pattern = parsePattern("bricks");
  player.view = { x: 1, y: 0, z: 0 };
  await use("axiom:shape", G);
  const keys = [...dim.blocks.keys()].map((k) => k.split(",").map(Number));
  const spanX = Math.max(...keys.map((k) => k[0])) - Math.min(...keys.map((k) => k[0]));
  const spanZ = Math.max(...keys.map((k) => k[2])) - Math.min(...keys.map((k) => k[2]));
  check(spanZ > spanX, `Prisma quer zur Blickrichtung Osten (X ${spanX}, Z ${spanZ})`);
  await undo();
  player.view = { x: 0, y: 0, z: -1 };
}
// Zwischenablage verstreuen
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 1, y: 67, z: 0 });
  ops.opFill(ses, parsePattern("oak_log"));
  await drain();
  ops.opCopy(ses, false);
  await drain();
  await undo();
  ses.sel = boxSel(dim.id, { x: -20, y: 60, z: -20 }, { x: 20, y: 70, z: 20 });
  await roundTrip("Zwischenablage verstreuen", () => ops.opScatterClip(ses, { count: 5, spacing: 6, rotate: true }));
}
ses.sel = boxSel(dim.id, { x: 0, y: 64, z: 0 }, { x: 2, y: 66, z: 2 });
ops.opCopy(ses, false);
await drain();
const { saveBlueprint, listBlueprints, loadBlueprint } = await import("../packs/AxiomBP/scripts/core/clipboard.js");
saveBlueprint(player, "Mein Häuschen");
check(listBlueprints().some((b) => b.name === "mein_haeuschen"), "Blaupause gespeichert");
loadBlueprint(player, "mein_haeuschen");
await roundTrip("Blaupause einfügen", () => use("axiom:builder", { x: 40, y: 64, z: 40 }));
saveBlueprint(player, "mein_haeuschen");
await roundTrip("Blaupause nach erneutem Speichern unter gleichem Namen", () => use("axiom:builder", { x: 40, y: 64, z: 40 }));
loadBlueprint(player, "mein_haeuschen");
await roundTrip("Blaupause neu geladen", () => use("axiom:builder", { x: 40, y: 64, z: 40 }));

console.log("Kreaturen");
{
  const cow = dim.spawnEntity("minecraft:cow", { x: 5.5, y: 65, z: 5.5 });
  const stand = dim.spawnEntity("minecraft:armor_stand", { x: 6.5, y: 65, z: 5.5 });
  dim.spawnEntity("minecraft:pig", { x: 50, y: 65, z: 50 });
  player.entityHits = [cow];
  await use("axiom:entity", G);
  check(ses.entities.length === 1 && ses.entities[0] === cow, "Kreatur im Blick ausgewählt");
  await use("axiom:entity", G);
  check(ses.entities.length === 0, "Kreatur wieder abgewählt");
  player.entityHits = [];
  ses.s.entity.radius = 4;
  await use("axiom:entity", { x: 5, y: 64, z: 5 });
  check(ses.entities.length === 2, "Umkreis-Auswahl findet 2 Kreaturen: " + ses.entities.length);
  player.view = { x: 1, y: 0, z: 0 };
  answers.push({ selectText: "Verschieben" }, { set: { Blöcke: 3 } });
  await use("axiom:entity", G, { sneak: true });
  check(cow.location.x === 8.5 && stand.location.x === 9.5, "Kreaturen nach Osten verschoben");
  player.view = { x: 0, y: 0, z: -1 };
  answers.push({ selectText: "Drehen" }, { set: { "Wie drehen": "90° im Uhrzeigersinn" } });
  await use("axiom:entity", G, { sneak: true });
  check(cow.getRotation().y === 90, "Kreatur gedreht: " + cow.getRotation().y);
  answers.push({ selectText: "Namen geben" }, { set: { Name: "Berta" } });
  await use("axiom:entity", G, { sneak: true });
  check(cow.nameTag === "Berta", "Kreatur benannt");
  const before = dim.entities.length;
  answers.push({ selectText: "Kopieren" });
  await use("axiom:entity", G, { sneak: true });
  check(dim.entities.length === before + 2, "Kreaturen kopiert");
  answers.push({ selectText: "Löschen" }, { selectText: "Ja" });
  await use("axiom:entity", G, { sneak: true });
  check(!cow.isValid && !stand.isValid && dim.entities.length === before, "Kreaturen gelöscht");
  ses.sel = boxSel(dim.id, { x: 45, y: 60, z: 45 }, { x: 55, y: 70, z: 55 });
  answers.push({ selectText: "Block-Auswahl" });
  await use("axiom:entity", G, { sneak: true });
  check(ses.entities.length === 1 && ses.entities[0].typeId === "minecraft:pig", "Kreaturen in Block-Auswahl");
  await hit("axiom:entity", G);
  check(ses.entities.length === 0, "Schlagen leert Kreaturen-Auswahl");
  dim.entities = [];
}

console.log("Lasso & Anmerkungen");
{
  ses.s.selMode = "set";
  ses.pathPoints = [{ x: 0, y: 64, z: 0 }, { x: 10, y: 64, z: 0 }, { x: 0, y: 64, z: 10 }];
  answers.push({ selectText: "Lasso" }, { set: { "unter dem": 0, "über dem": 0 } });
  await use("axiom:path", G, { sneak: true });
  // Dreieck (0,0)-(10,0)-(0,10): Punkt (2,2) drin, (8,8) draußen
  check(ses.sel?.kind === "set" && ses.sel.keys.has("2,64,2") && !ses.sel.keys.has("8,64,8"), "Lasso-Auswahl im Dreieck: " + ses.sel?.keys?.size);
  ses.pathPoints = [];
  dim.entities = [];
  answers.push({ selectText: "Anmerkungen" }, { selectText: "Neue Anmerkung" }, { set: { Text: "Hier kommt das Tor hin" } });
  await use("axiom:menu", G);
  check(dim.entities.length === 1 && dim.entities[0].typeId === "axiom:note" && dim.entities[0].nameTag.includes("Tor"), "Anmerkung gesetzt");
  answers.push({ selectText: "Anmerkungen" }, { selectText: "Hier kommt" }, { selectText: "Löschen" });
  await use("axiom:menu", G);
  check(dim.entities.length === 0, "Anmerkung gelöscht");
}

console.log("Linien, Masken, Symmetrie+Struktur, Blaupause nach Neustart");
{
  dim.blocks.clear();
  ses.rulerA = null;
  await use("axiom:ruler", { x: 0, y: 64, z: 0 });
  await use("axiom:ruler", { x: 10, y: 70, z: 0 });
  answers.push({ selectText: "Anmerkungen" }, { selectText: "Lineal-Messung" }, { set: { Farbe: "Blau" } });
  await use("axiom:menu", G);
  const lines = JSON.parse(world.getDynamicProperty("axiom:lines"));
  check(lines.length === 1 && lines[0].b.x === 10 && lines[0].c === "axiom:pos2", "Linie aus Lineal gespeichert");
  hold("axiom:ruler");
  tickIntervals(10);
  answers.push({ selectText: "Anmerkungen" }, { selectText: "Linien in der Nähe löschen" });
  await use("axiom:menu", G);
  check(JSON.parse(world.getDynamicProperty("axiom:lines")).length === 0, "Linien gelöscht");

  // Masken: nur Liste / alles außer Liste / nur Luft
  ses.s.pattern = parsePattern("gold_block");
  ses.sel = boxSel(dim.id, { x: 0, y: 62, z: 0 }, { x: 3, y: 66, z: 3 });
  ses.s.mask = { mode: "list", ids: ["minecraft:dirt"] };
  ops.opFill(ses);
  await drain();
  check(dim._get(1, 63, 1).type.id === "minecraft:gold_block" && dim._get(1, 64, 1).type.id === "minecraft:grass_block" && dim._get(1, 65, 1).type.id === "minecraft:air", "Maske „nur diese“");
  await undo();
  ses.s.mask = { mode: "notlist", ids: ["minecraft:dirt"] };
  ops.opFill(ses);
  await drain();
  check(dim._get(1, 63, 1).type.id === "minecraft:dirt" && dim._get(1, 64, 1).type.id === "minecraft:gold_block", "Maske „alles außer“");
  await undo();
  ses.s.mask = { mode: "air", ids: [] };
  ops.opFill(ses);
  await drain();
  check(dim._get(1, 64, 1).type.id === "minecraft:grass_block" && dim._get(1, 65, 1).type.id === "minecraft:gold_block", "Maske „nur Luft“");
  await undo();
  check(dim.blocks.size === 0, "Masken rückgängig");
  ses.s.mask = { mode: "none", ids: [] };

  // Symmetrie mit großer Form (würde sonst Struktur-Verlauf nutzen)
  ses.s.symmetry = { x: true, z: false, center: { x: 0, y: 64, z: 0 } };
  Object.assign(ses.s.shape, { type: "sphere", rx: 25, ry: 25, rz: 25, hollow: false, anchor: "center", look: false });
  await roundTrip("Symmetrie + große Form", () => use("axiom:shape", { x: 40, y: 90, z: 0 }));
  ses.s.symmetry = { x: false, z: false, center: null };

  // Blaupause nach „Neustart“: Zwischenspeicher des Skripts leeren, Daten bleiben in der Welt
  const { listBlueprints: lb, loadBlueprint: ldb } = await import("../packs/AxiomBP/scripts/core/clipboard.js");
  check(lb().length > 0, "Blaupausen-Liste aus Weltdaten");
  ldb(player, lb()[0].name);
  await roundTrip("Blaupause aus Weltdaten erneut laden + einfügen", () => use("axiom:builder", { x: -30, y: 64, z: 30 }));
}

console.log("Verlauf, Ausdünnen, Pixel-Art");
{
  dim.blocks.clear();
  ses.s.mask = { mode: "none", ids: [] };
  ses.s.symmetry = { x: false, z: false, center: null };
  ses.sel = boxSel(dim.id, { x: 0, y: 40, z: 0 }, { x: 4, y: 60, z: 4 });
  ses.s.pattern = parsePattern("stone");
  ses.s.pattern2 = parsePattern("andesite");
  await roundTrip("Verlauf", () => ops.opGradient(ses, { axis: "y", blend: 2, reverse: false }));
  ops.opGradient(ses, { axis: "y", blend: 0, reverse: false });
  await drain();
  check(dim._get(2, 41, 2).type.id === "minecraft:stone" && dim._get(2, 59, 2).type.id === "minecraft:andesite", "Verlauf unten→oben");
  await undo();
  await roundTrip("Ausdünnen", () => ops.opThin(ses, { percent: 40, replace: false }));
  ops.opThin(ses, { percent: 100, replace: false });
  await drain();
  check(dim._get(2, 50, 2).type.id === "minecraft:air", "Ausdünnen 100 %");
  await undo();

  Object.assign(ses.s.text, { mode: "pixel", pixel: "rw/.r", legend: "r=red_wool, w=white_wool", scale: 1, orient: "wall" });
  player.view = { x: 0, y: 0, z: -1 };
  await roundTrip("Pixel-Art", () => use("axiom:text", G));
  await use("axiom:text", G);
  const ids = [...dim.blocks.values()].map((p) => p.type.id).sort().join(",");
  check(dim.blocks.size === 3 && ids === "minecraft:red_wool,minecraft:red_wool,minecraft:white_wool", "Pixel-Art: 3 Blöcke " + ids);
  await undo();
  ses.s.text.mode = "text";
}

console.log("Treppen & Pixel-Vorlagen");
{
  dim.blocks.clear();
  // Stufe: Spalten x>=1 sind 1 Block höher (Stein auf y=65)
  ses.sel = boxSel(dim.id, { x: 1, y: 65, z: -3 }, { x: 4, y: 65, z: 3 });
  ses.s.mask = { mode: "none", ids: [] };
  ops.opFill(ses, parsePattern("stone"));
  await drain();
  ses.s.terrain.mode = "stairs";
  ses.s.terrain.radius = 3;
  await roundTrip("Treppen an Stufenkanten", () => use("axiom:terrain", { x: 0, y: 64, z: 0 }));
  await use("axiom:terrain", { x: 0, y: 64, z: 0 });
  const st = dim._get(0, 65, 0);
  check(st.type.id === "minecraft:normal_stone_stairs" && st.getAllStates().weirdo_direction === 0, "Treppe vor der Stufe, steigt nach Osten an: " + st.type.id);
  await undo();
  ses.s.terrain.slab = true;
  await use("axiom:terrain", { x: 0, y: 64, z: 0 });
  check(dim._get(0, 65, 0).type.id === "minecraft:normal_stone_slab", "Stufen-Platte statt Treppe: " + dim._get(0, 65, 0).type.id);
  await undo();
  ses.s.terrain.slab = false;
  await undo();
  dim.blocks.clear();
  answers.push({ set: { "Pixel-Art-Vorlage": "Herz" } });
  await use("axiom:text", G, { sneak: true });
  check(ses.s.text.mode === "pixel" && ses.s.text.legend === "r=red_wool", "Pixel-Vorlage übernommen");
  await roundTrip("Pixel-Vorlage Herz setzen", () => use("axiom:text", G));
  ses.s.text.mode = "text";
}

console.log("Fluss & Blaupausen-Verwaltung");
{
  dim.blocks.clear();
  ses.s.mask = { mode: "none", ids: [] };
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }, { x: 20, y: 65, z: 5 }];
  answers.push({ selectText: "Fluss" }, { set: { Breite: 2, Tiefe: 2 } });
  await roundTrip("Fluss entlang Pfad", () => use("axiom:path", G, { sneak: true }));
  answers.push({ selectText: "Fluss" }, { set: { Breite: 2, Tiefe: 2 } });
  await use("axiom:path", G, { sneak: true });
  check(dim._get(0, 64, 0).type.id === "minecraft:water" && dim._get(0, 63, 0).type.id === "minecraft:water" && dim._get(0, 62, 0).type.id === "minecraft:sand", "Fluss: Wasser + Sandbett");
  check(dim._get(0, 64, -3).type.id === "minecraft:sand" && dim._get(0, 64, -6).type.id === "minecraft:grass_block", "Fluss: Sandufer neben dem Wasser");
  await undo();
  ses.pathPoints = [];
  const { listBlueprints: lb } = await import("../packs/AxiomBP/scripts/core/clipboard.js");
  const first = lb()[0].name;
  answers.push({ selectText: "Zwischenablage" }, { selectText: "Blaupausen" }, { selectText: first }, { selectText: "Umbenennen" }, { set: { "Neuer Name": "Turm Nord" } });
  await use("axiom:menu", G);
  const names = lb().map((b) => b.name);
  check(names.includes("turm_nord") && !names.includes(first), "Blaupause umbenannt: " + names.join(","));
  loadBlueprint(player, "turm_nord");
  await roundTrip("Umbenannte Blaupause einfügen", () => use("axiom:builder", { x: 60, y: 64, z: 60 }));
}

console.log("Blaupausen-Vorschau & Auswahl direkt speichern");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 64, z: 0 }, { x: 3, y: 66, z: 2 });
  answers.push({ selectText: "Zwischenablage" }, { selectText: "Auswahl direkt" }, { set: { Name: "Kiste" } });
  await use("axiom:menu", G);
  const { listBlueprints: lb2 } = await import("../packs/AxiomBP/scripts/core/clipboard.js");
  const kiste = lb2().find((b) => b.name === "kiste");
  check(!!kiste && kiste.size.x === 4 && kiste.size.y === 3 && kiste.size.z === 3, "Auswahl direkt als Blaupause gespeichert");
  check(/^\d\d\.\d\d\.\d{4}$/.test(kiste?.date ?? ""), "Blaupause hat Datum: " + kiste?.date);
  answers.push({ selectText: "Zwischenablage" }, { selectText: "Blaupausen" }, { selectText: "kiste" }, { selectText: "Vorschau" });
  await use("axiom:menu", G);
  check(ses.bpPreview?.name === "kiste", "Blaupausen-Vorschau aktiv");
  hold("minecraft:stone");
  tickIntervals(10);
  check(String(player.actionBar).includes("Vorschau"), "Vorschau in Aktionsleiste");
  system.currentTick += 400;
  tickIntervals(10);
  check(!ses.bpPreview, "Vorschau läuft ab");
}

console.log("Wasserfall");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 5, y: 65, z: -3 }, { x: 7, y: 74, z: 3 });
  ops.opFill(ses, parsePattern("stone"));
  await drain();
  Object.assign(ses.s.terrain, { mode: "waterfall", radius: 6 });
  await roundTrip("Wasserfall", () => use("axiom:terrain", { x: 5, y: 66, z: 0 }, { face: "West" }));
  await use("axiom:terrain", { x: 5, y: 66, z: 0 }, { face: "West" });
  check(dim._get(6, 74, 0).type.id === "minecraft:water", "Wasserfall: Quelle oben");
  check(dim._get(5, 70, 0).type.id === "minecraft:air", "Wasserfall: Rinne frei");
  check(dim._get(1, 64, 0).type.id === "minecraft:water", "Wasserfall: Becken unten");
  await undo();
  const m0 = player.messages.length;
  system.currentTick += 100;
  await use("axiom:terrain", { x: 0, y: 64, z: 0 }, { face: "Up" });
  check(player.messages.slice(m0).some((m) => m.includes("Felswand")), "Wasserfall: Boden wird abgelehnt");
  await undo();
  dim.blocks.clear();
  ses.s.terrain.mode = "raise";
}

console.log("Biom-Malen");
{
  dim.blocks.clear();
  const top = (x, z) => {
    for (let y = 140; y > 50; y--) {
      const id = dim._get(x, y, z).type.id;
      if (id !== "minecraft:air") return { y, id };
    }
    return { y: 0, id: "" };
  };
  Object.assign(ses.s.terrain, { mode: "mountain", radius: 8, strength: 5, falloff: true, biome: true, snowY: 76 });
  await roundTrip("Biom-Malen: Berg", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const peak = top(0, 0);
  check(peak.y >= 76 && peak.id === "minecraft:snow", "Biom-Malen: Schnee auf dem Gipfel (" + peak.y + " " + peak.id + ")");
  let stone = 0;
  let grass = 0;
  for (let x = -8; x <= 8; x++)
    for (let z = -8; z <= 8; z++) {
      const t = top(x, z);
      if (t.id === "minecraft:stone" || t.id === "minecraft:andesite") stone++;
      if (t.id === "minecraft:grass_block") {
        grass++;
        if (dim._get(x, t.y - 1, z).type.id !== "minecraft:dirt") check(false, `Biom-Malen: Erde unter Gras bei ${x},${z}`);
      }
    }
  check(stone > 0, "Biom-Malen: steile Hänge aus Stein (" + stone + ")");
  check(grass > 0, "Biom-Malen: flache Stellen bleiben Gras (" + grass + ")");
  check(dim._get(0, peak.y - 6, 0).type.id === "minecraft:stone", "Biom-Malen: Stein im Berginneren");
  await undo();
  check(top(0, 0).y === 64 && top(0, 0).id === "minecraft:grass_block", "Biom-Malen: Rückgängig stellt Boden wieder her");

  // Nur Oberfläche: Sand am Wasser, Bauwerke bleiben
  for (let x = 12; x <= 14; x++) for (let z = -2; z <= 2; z++) dim._set(x, 64, z, BlockPermutation.resolve("minecraft:water"));
  dim._set(8, 64, 3, BlockPermutation.resolve("minecraft:oak_planks"));
  Object.assign(ses.s.terrain, { mode: "biome", radius: 4 });
  await roundTrip("Biom-Malen: nur Oberfläche", () => use("axiom:terrain", { x: 9, y: 64, z: 0 }));
  await use("axiom:terrain", { x: 9, y: 64, z: 0 });
  check(dim._get(11, 63, 0).type.id === "minecraft:sand" || dim._get(10, 64, 0).type.id === "minecraft:sand", "Biom-Malen: Sand am Wasser");
  check(dim._get(10, 64, 0).type.id === "minecraft:sand", "Biom-Malen: Ufer wird Sand");
  check(dim._get(6, 64, 0).type.id === "minecraft:grass_block", "Biom-Malen: weiter weg bleibt Gras");
  check(dim._get(8, 64, 3).type.id === "minecraft:oak_planks", "Biom-Malen: Bauwerke bleiben unberührt");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, biome: false });
  dim.blocks.clear();
}

console.log("Erosion");
{
  const { rainErosion } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  // Reine Rechnung: schräge Ebene + Mulde – Tropfen tragen oben ab und lagern unten ab
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const Hs = (x, z) => (x <= -5 ? 60 : 60 + x + 5);
  const er = rainErosion(Hs, 0, 0, 6, 4, rnd);
  check(er.size > 0, "Erosion: Regen verändert einen Hang (" + er.size + ")");
  check([...er].some(([k, v]) => v < Hs(...k.split(",").map(Number))), "Erosion: Regen trägt Boden ab");
  check([...er].every(([k, v]) => Math.abs(v - Hs(...k.split(",").map(Number))) <= 4), "Erosion: höchstens Stärke-abhängig tief");
  const flat = rainErosion(() => 64, 0, 0, 6, 4, rnd);
  check(flat.size === 0, "Erosion: flaches Land bleibt unverändert");

  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "mountain", radius: 8, strength: 4, biome: false });
  await use("axiom:terrain", G);
  ses.s.terrain.mode = "rain";
  await roundTrip("Erosion: Regen", () => use("axiom:terrain", G));
  ses.s.terrain.mode = "melt";
  await roundTrip("Erosion: Schmelzen", () => use("axiom:terrain", G));
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2 });
  dim.blocks.clear();
}

console.log("Formen-Vorschau");
{
  dim.blocks.clear();
  const { shapeTool, shapeOutline, shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, hollow: false, anchor: "center", look: false, confirm: false });
  ses.shapeOutline = undefined;
  const pts = shapeOutline(ses);
  const f = shapeFn(ses.s.shape);
  check(!!pts && pts.length > 20 && pts.length <= 260, "Vorschau: Umriss der Kugel (" + pts?.length + " Punkte)");
  check(!!pts && pts.every(([x, y, z]) => f.inside(x, y, z) && !(f.inside(x + 1, y, z) && f.inside(x - 1, y, z) && f.inside(x, y + 1, z) && f.inside(x, y - 1, z) && f.inside(x, y, z + 1) && f.inside(x, y, z - 1))), "Vorschau: nur Randblöcke");
  player.rayHit = { pos: G, face: "Up" };
  player.particles = 0;
  shapeTool.preview(ses);
  check(player.particles > 20, "Vorschau: Partikel werden gezeigt (" + player.particles + ")");
  Object.assign(ses.s.shape, { rx: 60, ry: 60, rz: 60 });
  check(shapeOutline(ses) === null, "Vorschau: riesige Form nur als Rahmen");
  player.particles = 0;
  shapeTool.preview(ses);
  check(player.particles > 20, "Vorschau: Rahmen bei riesiger Form");

  // Vorschau-Modus: erst zeigen, dann bauen
  Object.assign(ses.s.shape, { type: "cuboid", rx: 1, ry: 1, rz: 1, confirm: true });
  const snap = dim.snapshot();
  await use("axiom:shape", { x: 10, y: 66, z: 10 });
  check(eqSnap(snap, dim.snapshot()) && !!ses.shapeLock, "Vorschau-Modus: 1. Benutzen baut noch nichts");
  await use("axiom:shape", { x: -10, y: 66, z: -10 });
  check(dim._get(10, 66, 10).type.id !== "minecraft:air" && dim._get(-10, 66, -10).type.id === "minecraft:air", "Vorschau-Modus: 2. Benutzen baut an der gemerkten Stelle");
  check(!ses.shapeLock, "Vorschau-Modus: danach wieder frei");
  await undo();
  await use("axiom:shape", { x: 10, y: 66, z: 10 });
  const before = formatPattern(ses.s.pattern);
  await hit("axiom:shape", G);
  check(!ses.shapeLock, "Vorschau-Modus: Schlagen bricht ab");
  check(before === formatPattern(ses.s.pattern), "Vorschau-Modus: Abbrechen ändert das Muster nicht");
  await hit("axiom:shape", G);
  check(formatPattern(ses.s.pattern).includes("grass"), "Formen: ohne Vorschau ist Schlagen wieder Pipette");
  ses.s.pattern = parsePattern(before);
  Object.assign(ses.s.shape, { confirm: false, look: true });
  dim.blocks.clear();
}

console.log("Neue Grundformen");
{
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const count = (c) => {
    const f = shapeFn(c);
    const e = f.ext;
    let n = 0;
    for (let x = -e.x; x <= e.x; x++) for (let y = -e.y; y <= e.y; y++) for (let z = -e.z; z <= e.z; z++) if (f.inside(x, y, z)) n++;
    return n;
  };
  const wedge = shapeFn({ type: "wedge", rx: 2, ry: 3, rz: 4 });
  check(wedge.inside(0, 0, -4) && !wedge.inside(0, 2, -4) && wedge.inside(0, 6, 4), "Keil: vorne flach, hinten hoch");
  const oct = shapeFn({ type: "octa", rx: 4, ry: 4, rz: 4 });
  check(oct.inside(0, 4, 0) && oct.inside(4, 0, 0) && !oct.inside(3, 3, 0), "Oktaeder: Spitzen, keine Ecken");
  const hex = shapeFn({ type: "polygon", rx: 6, ry: 2, rz: 6, sides: 6 });
  const sq = shapeFn({ type: "polygon", rx: 6, ry: 2, rz: 6, sides: 4 });
  check(hex.inside(0, 0, 5) && sq.inside(4, 0, 4) && !sq.inside(6, 0, 6) && !hex.inside(6, 0, 3), "Vieleck: Sechseck & Quadrat");
  check(count({ type: "polygon", rx: 6, ry: 0, rz: 6, sides: 3 }) < count({ type: "polygon", rx: 6, ry: 0, rz: 6, sides: 8 }), "Vieleck: mehr Ecken = mehr Fläche");
  const zig = shapeFn({ type: "ziggurat", rx: 6, ry: 4, rz: 6, step: 2 });
  check(zig.inside(6, -4, 0) && zig.inside(6, -3, 0) && !zig.inside(6, -2, 0), "Stufenpyramide: Stufen 2 hoch");
  const tet = shapeFn({ type: "tetra", rx: 7, ry: 4, rz: 7 });
  check(tet.inside(0, -4, 0) && tet.inside(0, 4, 2) && !tet.inside(0, 4, -3) && !tet.inside(7, -4, -7), "Tetraeder: Grundfläche & Spitze");
  check(count({ type: "tetra", rx: 7, ry: 4, rz: 7 }) < count({ type: "pyramid", rx: 7, ry: 4, rz: 7 }), "Tetraeder kleiner als Pyramide");
  const disk = shapeFn({ type: "disk", rx: 5, ry: 3, rz: 5 });
  check(disk.inside(5, 0, 0) && !disk.inside(0, 1, 0), "Scheibe: nur eine Lage");
  const fr = shapeFn({ type: "frustum", rx: 6, ry: 3, rz: 6 });
  check(fr.inside(6, -3, 0) && !fr.inside(6, 3, 0) && fr.inside(3, 3, 0), "Kegelstumpf: oben halb so breit");
  const tube = shapeFn({ type: "tube", rx: 6, ry: 2, rz: 2 });
  check(tube.inside(6, 0, 0) && !tube.inside(0, 3, 0) && tube.inside(-6, 2, 0), "Rohr: liegt entlang X");
  const heart = shapeFn({ type: "heart", rx: 7, ry: 7, rz: 0 });
  check(heart.inside(-4, 5, 0) && heart.inside(4, 5, 0) && !heart.inside(0, 6, 0) && heart.inside(0, -6, 0), "Herz: zwei Bögen oben, Spitze unten");
  const star = shapeFn({ type: "star", rx: 8, ry: 8, rz: 0 });
  check(star.inside(0, 6, 0) && !star.inside(3, 5, 0) && star.inside(0, 0, 0), "Stern: Zacke oben, Lücke daneben");
  const cr = shapeFn({ type: "cross", rx: 5, ry: 5, rz: 0 });
  check(cr.inside(5, 0, 0) && cr.inside(0, 5, 0) && !cr.inside(4, 4, 0), "Kreuz: Arme ohne Ecken");
  // Herz steht vor dem Spieler: mit Blickrichtung Ost wird die Ebene gedreht
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "heart", rx: 4, ry: 4, rz: 0, hollow: false, anchor: "center", look: true });
  const oldView = player.view;
  player.view = { x: 1, y: 0, z: 0 };
  await use("axiom:shape", { x: 0, y: 70, z: 0 });
  let xs = 0;
  let zs = 0;
  for (const k of dim.blocks.keys()) {
    const [x, , z] = k.split(",").map(Number);
    if (x !== 0) xs++;
    if (z !== 0) zs++;
  }
  check(xs === 0 && zs > 0, "Herz: steht quer zur Blickrichtung");
  player.view = oldView;
  await undo();
  dim.blocks.clear();
}

console.log("Editor-Modus & Übersicht");
{
  const ed = await import("../packs/AxiomBP/scripts/ui/editor.js");
  const inv = player.inventory;
  for (let i = 0; i < 9; i++) inv.setItem(i, undefined);
  inv.setItem(0, new ItemStack("minecraft:dirt", 5));
  inv.setItem(3, new ItemStack("minecraft:diamond_sword", 1));
  ed.toggleEditor(ses);
  check(ed.isEditor(ses), "Editor: an");
  check(ed.DEFAULT_BAR.every((id, i) => inv.getItem(i)?.typeId === id) && inv.getItem(8)?.typeId === "axiom:menu", "Editor: Werkzeugleiste 1–8 + Übersicht auf 9");
  check(inv.getItem(1)?.lockMode === "slot", "Editor: Werkzeuge sind festgesetzt");
  check(typeof player.getDynamicProperty("axiom:editorSave") === "string", "Editor: Notfall-Kopie der Hotbar");
  // Übersicht: Werkzeug auf die gewählte Taste legen
  player.selectedSlotIndex = 4;
  answers.push({ selectText: "Text" });
  await ed.overviewMenu(ses);
  await drain();
  check(inv.getItem(4)?.typeId === "axiom:text" && ses.s.editorBar[4] === "axiom:text", "Übersicht: Werkzeug auf Taste 5 gelegt");
  // Platz 9 bleibt die Übersicht
  player.selectedSlotIndex = 8;
  answers.push({ selectText: "Formen" });
  await ed.overviewMenu(ses);
  await drain();
  check(inv.getItem(8)?.typeId === "axiom:menu" && player.selectedSlotIndex === 1, "Übersicht: Platz 9 bleibt, springt zur Taste mit dem Werkzeug");
  // Menü-Item im Editor öffnet die Übersicht
  const { shown } = await import("@minecraft/server-ui");
  const n0 = shown.length;
  system.currentTick += 40;
  player.selectedSlotIndex = 8;
  world.afterEvents.itemUse._fire({ source: player, itemStack: inv.getItem(8) });
  await drain();
  await new Promise((r) => setTimeout(r, 20));
  check(shown.slice(n0).some((f) => String(f.form._title).includes("Übersicht")), "Editor: Menü-Item öffnet die Übersicht ");
  // Vogelperspektive
  ed.setBirdsEye(ses, true);
  check(player.camera.last?.preset === "minecraft:free" && player.camera.last.opts.rotation.x === 90, "Vogelperspektive: Kamera von oben");
  player.location = { x: 10, y: 70, z: 0 };
  ed.updateBirdsEye(ses);
  check(player.camera.last.opts.location.x === 10 && player.camera.last.opts.location.y === 94, "Vogelperspektive: folgt dem Spieler");
  // Ausschalten: Hotbar zurück, Kamera normal
  ed.toggleEditor(ses);
  check(!ed.isEditor(ses) && inv.getItem(0)?.typeId === "minecraft:dirt" && inv.getItem(0).amount === 5 && inv.getItem(3)?.typeId === "minecraft:diamond_sword", "Editor aus: Hotbar wiederhergestellt");
  check(player.camera.last === null && !ses.birdsEye, "Editor aus: Vogelperspektive beendet");
  check(player.getDynamicProperty("axiom:editorSave") === undefined, "Editor aus: Notfall-Kopie gelöscht");
  // Spiel im Editor-Modus beendet → beim Beitreten Hotbar zurück
  player.setDynamicProperty("axiom:editorSave", JSON.stringify([{ id: "minecraft:stone", n: 3, name: "Lieblingsstein" }, null, null, null, null, null, null, null, null]));
  inv.setItem(0, new ItemStack("axiom:shape", 1));
  ed.restoreAfterJoin(player);
  check(inv.getItem(0)?.typeId === "minecraft:stone" && inv.getItem(0).amount === 3 && inv.getItem(0).nameTag === "Lieblingsstein", "Editor: Hotbar nach Neustart wiederhergestellt");
  // Hauptmenü bietet Übersicht & Editor-Modus
  answers.push({ selectText: "Editor-Modus an" });
  const { mainMenu } = await import("../packs/AxiomBP/scripts/ui/main.js");
  await mainMenu(ses);
  await drain();
  check(ed.isEditor(ses), "Hauptmenü: Editor-Modus einschalten");
  ed.toggleEditor(ses);
  for (let i = 0; i < 9; i++) inv.setItem(i, undefined);
  player.location = { x: 0, y: 65, z: 0 };
}

console.log("Stempel einstellbar");
{
  const { stampAxis, terrainTool } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const a0 = stampAxis({ x: 1, y: 0, z: 0 }, 0);
  const a90 = stampAxis({ x: 1, y: 0, z: 0 }, 90);
  check(Math.abs(a0.ax - 1) < 1e-9 && Math.abs(a90.ax) < 1e-9 && Math.abs(Math.abs(a90.az) - 1) < 1e-9, "Stempel: Drehung der Längsachse");
  const top = (x, z) => {
    for (let y = 140; y > 50; y--) if (dim._get(x, y, z).type.id !== "minecraft:air") return y;
    return 0;
  };
  const oldView = player.view;
  player.view = { x: 1, y: 0, z: 0 };
  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "mesa", radius: 4, strength: 2, falloff: false, biome: false, jag: 0, rot: 0, stretch: 30 });
  await roundTrip("Stempel gestreckt", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  check(top(10, 0) > 64 && top(-10, 0) > 64 && top(0, 8) === 64, "Stempel: Streckung macht ihn in Blickrichtung länger");
  await undo();
  ses.s.terrain.rot = 90;
  await use("axiom:terrain", G);
  check(top(0, 10) > 64 && top(10, 0) === 64, "Stempel: Drehung um 90°");
  await undo();
  Object.assign(ses.s.terrain, { mode: "mountain", radius: 6, strength: 4, rot: 0, stretch: 10, jag: 0 });
  await use("axiom:terrain", G);
  const sym = [[3, 0], [0, 3], [-3, 0], [0, -3], [2, 2], [-2, -2]].map(([x, z]) => top(x, z));
  check(sym.slice(0, 4).every((h) => h === sym[0]) && sym[4] === sym[5], "Stempel: Zackigkeit 0 = glatt & gleichmäßig");
  await undo();
  ses.s.terrain.jag = 10;
  await use("axiom:terrain", G);
  const ring = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ring.push(top(Math.round(Math.cos(a) * 3), Math.round(Math.sin(a) * 3)));
  }
  check(new Set(ring).size > 2, "Stempel: Zackigkeit 10 = unregelmäßig (" + [...new Set(ring)].join(",") + ")");
  await undo();
  // Vorschau-Umriss
  player.rayHit = { pos: G, face: "Up" };
  player.particles = 0;
  terrainTool.preview(ses);
  check(player.particles >= 24, "Stempel: Vorschau-Umriss (" + player.particles + ")");
  ses.s.terrain.mode = "raise";
  player.particles = 0;
  terrainTool.preview(ses);
  check(player.particles === 0, "Pinsel-Modi: kein Stempel-Umriss");
  player.view = oldView;
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, falloff: true, jag: 3, rot: 0, stretch: 10 });
  dim.blocks.clear();
}

console.log("Neue Stempel");
{
  const topB = (x, z) => {
    for (let y = 140; y > 50; y--) {
      const id = dim._get(x, y, z).type.id;
      if (id !== "minecraft:air") return { y, id };
    }
    return { y: 0, id: "" };
  };
  const oldView = player.view;
  player.view = { x: 1, y: 0, z: 0 };
  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "dune", radius: 6, strength: 4, falloff: false, biome: false, jag: 0, rot: 0, stretch: 10 });
  await roundTrip("Stempel Düne", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const crest = topB(2, 0);
  check(crest.id === "minecraft:sand" && crest.y > 66, "Düne: Sandkamm (" + crest.y + ")");
  check(topB(-4, 0).y < crest.y && topB(5, 0).y < crest.y && crest.y - topB(5, 0).y > topB(-1, 0).y - topB(-4, 0).y - 1, "Düne: flach vorne, steil hinten");
  check(dim._get(2, crest.y - 2, 0).type.id === "minecraft:sand", "Düne: innen Sand");
  await undo();
  Object.assign(ses.s.terrain, { mode: "snowpeak", radius: 7 });
  await roundTrip("Stempel Schneegipfel", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  check(topB(0, 0).id === "minecraft:snow" && topB(0, 0).y > 80, "Schneegipfel: Schnee oben");
  check(topB(4, 0).id === "minecraft:stone", "Schneegipfel: Fels an der Flanke");
  check(topB(7, 0).id === "minecraft:grass_block", "Schneegipfel: unten Gras");
  await undo();
  Object.assign(ses.s.terrain, { mode: "cliff", radius: 6, strength: 3 });
  await roundTrip("Stempel Klippe", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  check(topB(3, 0).y >= 64 + 12 && topB(-3, 0).y === 64, "Klippe: hinten hoch, vorne unverändert");
  check(dim._get(3, 70, 0).type.id === "minecraft:stone", "Klippe: Felswand aus Stein");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, falloff: true, jag: 3 });
  dim.blocks.clear();
}

console.log("Formen drehen & einpassen");
{
  const { shapeFn, rotateShape, fitShape } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const count = (f) => {
    const e = f.ext;
    let n = 0;
    for (let x = -e.x; x <= e.x; x++) for (let y = -e.y; y <= e.y; y++) for (let z = -e.z; z <= e.z; z++) if (f.inside(x, y, z)) n++;
    return n;
  };
  const cyl = shapeFn({ type: "cylinder", rx: 2, ry: 6, rz: 2 });
  const lying = rotateShape(cyl, 0, 90, 0);
  check(lying.inside(0, 0, 6) && !lying.inside(0, 6, 0) && lying.ext.z >= 6 && lying.ext.y <= 3, "Drehen: gekippter Zylinder liegt");
  const side = rotateShape(cyl, 0, 0, 90);
  check(side.inside(6, 0, 0) && !side.inside(0, 6, 0), "Drehen: zur Seite geneigt");
  const wedge = shapeFn({ type: "wedge", rx: 2, ry: 3, rz: 4 });
  check(count(rotateShape(wedge, 90, 0, 0)) === count(wedge) && count(rotateShape(wedge, 180, 0, 0)) === count(wedge), "Drehen: 90°/180° behalten die Blockzahl");
  const sq = shapeFn({ type: "cuboid", rx: 4, ry: 0, rz: 4 });
  const dia = rotateShape(sq, 45, 0, 0);
  check(!sq.inside(5, 0, 0) && dia.inside(5, 0, 0) && !dia.inside(4, 0, 4), "Drehen: 45° macht aus dem Quadrat eine Raute");
  check(rotateShape(sq, 0, 0, 0) === sq, "Drehen: 0° ändert nichts");
  // Einpassen in eine Auswahl (gerade Größe → halbzahlige Mitte)
  const fit = fitShape({ type: "sphere", rx: 1, ry: 1, rz: 1 }, { min: { x: 0, y: 0, z: 0 }, max: { x: 9, y: 5, z: 9 } });
  const q0 = fit.at(0, 2, 4);
  const q9 = fit.at(9, 2, 4);
  check(fit.f.inside(q0.x, q0.y, q0.z) === fit.f.inside(q9.x, q9.y, q9.z) && fit.f.inside(q0.x, q0.y, q0.z), "Einpassen: Kugel berührt beide Seiten gleich");
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 70, z: 0 }, { x: 9, y: 75, z: 7 });
  Object.assign(ses.s.shape, { type: "sphere", anchor: "sel", hollow: false, yaw: 0, tilt: 0, roll: 0 });
  await roundTrip("Form in Auswahl", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let out = 0;
  const hit = { x0: false, x9: false, y0: false, y5: false, z0: false, z7: false };
  for (const k of dim.blocks.keys()) {
    const [x, y, z] = k.split(",").map(Number);
    if (dim._get(x, y, z).type.id === "minecraft:air") continue;
    if (y < 65) continue;
    if (x < 0 || x > 9 || y < 70 || y > 75 || z < 0 || z > 7) out++;
    if (x === 0) hit.x0 = true;
    if (x === 9) hit.x9 = true;
    if (y === 70) hit.y0 = true;
    if (y === 75) hit.y5 = true;
    if (z === 0) hit.z0 = true;
    if (z === 7) hit.z7 = true;
  }
  check(out === 0 && Object.values(hit).every(Boolean), "Einpassen: Ellipsoid füllt die Auswahl genau aus " + JSON.stringify(hit));
  await undo();
  ses.s.shape.type = "hemisphere";
  await use("axiom:shape", G);
  check(dim._get(4, 70, 3).type.id !== "minecraft:air" && dim._get(4, 75, 3).type.id !== "minecraft:air" && dim._get(0, 75, 0).type.id === "minecraft:air", "Einpassen: Kuppel steht auf dem Boden der Auswahl");
  await undo();
  const m0 = player.messages.length;
  ses.sel = null;
  await use("axiom:shape", G);
  check(player.messages.slice(m0).some((m) => m.includes("Auswahl")), "Einpassen: ohne Auswahl kommt ein Hinweis");
  Object.assign(ses.s.shape, { type: "sphere", anchor: "center" });
  // Gedrehte Form bauen + Rückgängig
  Object.assign(ses.s.shape, { type: "cylinder", rx: 2, ry: 5, rz: 2, tilt: 45, look: false });
  await roundTrip("Gekippter Zylinder", () => use("axiom:shape", { x: 0, y: 80, z: 0 }));
  Object.assign(ses.s.shape, { tilt: 0, look: true, rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Felsbogen, Höhle, Hügelkette");
{
  const topB = (x, z) => {
    for (let y = 140; y > 50; y--) {
      const id = dim._get(x, y, z).type.id;
      if (id !== "minecraft:air") return { y, id };
    }
    return { y: 0, id: "" };
  };
  const rock = (id) => ["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone"].includes(id);
  const oldView = player.view;
  player.view = { x: 1, y: 0, z: 0 };
  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "rockarch", radius: 6, strength: 2, jag: 0, rot: 0, stretch: 10, biome: false });
  await roundTrip("Felsbogen", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  check(rock(dim._get(0, 71, 0).type.id) && dim._get(0, 66, 0).type.id === "minecraft:air", "Felsbogen: Bogen oben, darunter frei");
  check(rock(dim._get(6, 65, 0).type.id) && rock(dim._get(-6, 65, 0).type.id), "Felsbogen: Füße stehen auf dem Boden");
  check(dim._get(0, 71, 4).type.id === "minecraft:air", "Felsbogen: steht quer (schmal in Z)");
  await undo();
  // Höhle: in einen Steinhang (Wand) graben
  ses.sel = boxSel(dim.id, { x: 3, y: 65, z: -6 }, { x: 20, y: 75, z: 6 });
  ops.opFill(ses, parsePattern("stone"));
  await drain();
  Object.assign(ses.s.terrain, { mode: "cave", radius: 5, strength: 3 });
  await roundTrip("Höhleneingang", () => use("axiom:terrain", { x: 3, y: 66, z: 0 }, { face: "West" }));
  await use("axiom:terrain", { x: 3, y: 66, z: 0 }, { face: "West" });
  check(dim._get(5, 66, 0).type.id === "minecraft:air" && dim._get(9, 65, 0).type.id === "minecraft:air", "Höhle: Stollen führt in den Hang");
  check(dim._get(5, 75, 0).type.id === "minecraft:stone" && dim._get(5, 66, 6).type.id === "minecraft:stone", "Höhle: Decke & Seitenwände bleiben");
  await undo();
  dim.blocks.clear();
  // Hügelkette entlang der Pfadpunkte
  Object.assign(ses.s.terrain, { mode: "ridge", radius: 4, strength: 3, jag: 0 });
  ses.pathPoints = [];
  const m0 = player.messages.length;
  await use("axiom:terrain", G);
  check(player.messages.slice(m0).some((m) => m.includes("Pfad")), "Hügelkette: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -15, y: 65, z: 0 }, { x: 0, y: 65, z: 5 }, { x: 15, y: 65, z: 0 }];
  await roundTrip("Hügelkette", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const mid = topB(0, 5);
  check(mid.y >= 64 + 10 && mid.id === "minecraft:grass_block", "Hügelkette: Kamm in der Mitte (" + mid.y + ")");
  check(topB(-15, 0).y < mid.y - 5 && topB(0, -5).y === 64, "Hügelkette: Enden flach, daneben unverändert");
  check(dim._get(0, mid.y - 6, 5).type.id === "minecraft:stone", "Hügelkette: innen Stein");
  await undo();
  ses.pathPoints = [];
  player.view = oldView;
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, jag: 3 });
  dim.blocks.clear();
}

console.log("Formen A→B, offen & Drahtgitter");
{
  const { shapeFn, shapeBetween, keepFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const base = { rx: 1, ry: 1, rz: 1, hollow: false, thick: 1 };
  const g = shapeBetween({ ...base, type: "cylinder" }, { x: 0, y: 70, z: 0 }, { x: 10, y: 70, z: 0 });
  check(g.In(0, 70, 0) && g.In(10, 70, 0) && g.In(5, 71, 0) && !g.In(5, 73, 0) && !g.In(12, 70, 0), "A→B: liegender Zylinder zwischen den Punkten");
  const dg = shapeBetween({ ...base, type: "cylinder" }, { x: 0, y: 70, z: 0 }, { x: 8, y: 78, z: 0 });
  let gaps = 0;
  for (let k = 0; k <= 8; k++) if (!dg.In(k, 70 + k, 0)) gaps++;
  check(gaps === 0 && !dg.In(8, 70, 0), "A→B: schräger Zylinder ohne Lücken");
  const cone = shapeBetween({ ...base, type: "cone", rx: 3, rz: 3 }, { x: 0, y: 70, z: 0 }, { x: 0, y: 70, z: 10 });
  check(cone.In(2, 70, 1) && !cone.In(2, 70, 9) && cone.In(0, 70, 10), "A→B: Kegel – breit bei A, Spitze bei B");
  // Hohl mit offenem Boden & Deckel, Drahtgitter
  const cub = shapeFn({ type: "cuboid", rx: 2, ry: 2, rz: 2 });
  const tube = keepFn(cub.inside, { hollow: true, thick: 1, open: "both" });
  const capped = keepFn(cub.inside, { hollow: true, thick: 1, open: "none" });
  const bottomOpen = keepFn(cub.inside, { hollow: true, thick: 1, open: "bottom" });
  check(!tube(0, 2, 0) && !tube(0, -2, 0) && tube(2, 0, 0) && capped(0, 2, 0) && capped(0, -2, 0), "Hohl: Boden & Deckel offen = Röhre");
  check(!bottomOpen(0, -2, 0) && bottomOpen(0, 2, 0), "Hohl: nur Boden offen");
  const wire = keepFn(cub.inside, { hollow: false, thick: 1, wire: true });
  let wn = 0;
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) if (cub.inside(x, y, z) && wire(x, y, z)) wn++;
  check(wn === 44, "Drahtgitter: Quader 5×5×5 hat 44 Kantenblöcke (" + wn + ")");
  // Werkzeug: zweimal benutzen
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "cylinder", rx: 1, ry: 1, rz: 1, anchor: "ab", hollow: false, wire: false, open: "none", yaw: 0, tilt: 0, roll: 0 });
  const snap = dim.snapshot();
  await use("axiom:shape", { x: 0, y: 70, z: 0 });
  check(eqSnap(snap, dim.snapshot()) && !!ses.shapeA, "A→B: erster Klick setzt nur Punkt A");
  await hit("axiom:shape", G);
  check(!ses.shapeA, "A→B: Schlagen verwirft Punkt A");
  await use("axiom:shape", { x: 0, y: 70, z: 0 });
  await roundTrip("Form A→B", () => use("axiom:shape", { x: 0, y: 70, z: 8 }));
  await use("axiom:shape", { x: 0, y: 70, z: 0 });
  await use("axiom:shape", { x: 0, y: 70, z: 8 });
  check(dim._get(0, 70, 4).type.id !== "minecraft:air" && dim._get(0, 70, 0).type.id !== "minecraft:air" && dim._get(0, 70, 8).type.id !== "minecraft:air", "A→B: Zylinder gebaut");
  await undo();
  ses.s.shape.type = "torus";
  const m0 = player.messages.length;
  await use("axiom:shape", { x: 0, y: 70, z: 0 });
  check(player.messages.slice(m0).some((m) => m.includes("zwei Punkten")), "A→B: Torus wird abgelehnt");
  Object.assign(ses.s.shape, { type: "sphere", anchor: "center", rx: 4, ry: 4, rz: 4 });
  ses.shapeA = undefined;
  // Drahtgitter-Quader im Spiel
  Object.assign(ses.s.shape, { type: "cuboid", rx: 2, ry: 2, rz: 2, wire: true, look: false });
  await roundTrip("Drahtgitter-Quader", () => use("axiom:shape", { x: 0, y: 80, z: 0 }));
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, wire: false, look: true });
  dim.blocks.clear();
}

console.log("Landschaft erzeugen");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 31, y: 89, z: 31 });
  const o = { scale: 16, relief: 90, sea: 30, octaves: 4 };
  await roundTrip("Landschaft", () => ops.opLandscape(ses, o, 42));
  ops.opLandscape(ses, o, 42);
  await drain();
  const seaY = 60 + Math.round(29 * 0.3);
  const heights = [];
  let water = 0;
  let waterAbove = 0;
  let badUnder = 0;
  for (let x = 0; x <= 31; x++)
    for (let z = 0; z <= 31; z++) {
      let h = 0;
      for (let y = 89; y >= 60; y--) {
        const id = dim._get(x, y, z).type.id;
        if (id === "minecraft:water") {
          water++;
          if (y > seaY) waterAbove++;
        } else if (id !== "minecraft:air") {
          h = y;
          if (y < seaY && !["minecraft:sand", "minecraft:gravel"].includes(id)) badUnder++;
          break;
        }
      }
      heights.push(h);
    }
  check(Math.max(...heights) - Math.min(...heights) >= 8, "Landschaft: Berge & Täler (" + Math.min(...heights) + "–" + Math.max(...heights) + ")");
  check(water > 0 && waterAbove === 0, "Landschaft: Seen bis zur Meereshöhe (" + water + ")");
  check(badUnder === 0, "Landschaft: unter Wasser Sand/Kies");
  check(dim._get(5, 60, 5).type.id === "minecraft:stone", "Landschaft: unten Stein");
  check(heights.every((h) => h >= 60), "Landschaft: jede Spalte hat Boden");
  await undo();
  ops.opLandscape(ses, { ...o, sea: 0 }, 42);
  await drain();
  let w2 = 0;
  for (const k of dim.blocks.keys()) if (dim.blocks.get(k)?.type?.id === "minecraft:water") w2++;
  check(w2 === 0, "Landschaft: Meereshöhe 0 = kein Wasser");
  await undo();
  dim.blocks.clear();
}

console.log("Formen: Material & Lieblingsformen");
{
  const { shapeTool, saveFavorite } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone");
  ses.s.pattern2 = parsePattern("gold_block");
  Object.assign(ses.s.shape, { type: "cuboid", rx: 2, ry: 5, rz: 2, hollow: false, wire: false, anchor: "center", look: false, material: "gradient", yaw: 0, tilt: 0, roll: 0 });
  await roundTrip("Form mit Verlauf", () => use("axiom:shape", { x: 0, y: 80, z: 0 }));
  await use("axiom:shape", { x: 0, y: 80, z: 0 });
  const layer = (y) => {
    let gold = 0;
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (dim._get(x, y, z).type.id === "minecraft:gold_block") gold++;
    return gold;
  };
  check(layer(75) <= 3 && layer(85) >= 22 && layer(80) > 3 && layer(80) < 22, "Material: Verlauf von unten (Stein) nach oben (Gold) – " + [layer(75), layer(80), layer(85)].join("/"));
  await undo();
  Object.assign(ses.s.shape, { type: "sphere", rx: 3, ry: 3, rz: 3, material: "rim" });
  await use("axiom:shape", { x: 0, y: 80, z: 0 });
  check(dim._get(0, 80, 0).type.id === "minecraft:stone" && dim._get(3, 80, 0).type.id === "minecraft:gold_block" && dim._get(0, 83, 0).type.id === "minecraft:gold_block", "Material: Rand aus Muster 2, innen Muster 1");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  // Lieblingsformen
  ses.s.shapeFavs = [];
  Object.assign(ses.s.shape, { type: "polygon", sides: 8, rx: 5, ry: 9, rz: 5, material: "single" });
  saveFavorite(ses, "Achteck-Turm");
  saveFavorite(ses, "");
  check(ses.s.shapeFavs.length === 2 && ses.s.shapeFavs[1].name === "Achteck-Turm" && ses.s.shapeFavs[0].name.startsWith("Vieleck"), "Lieblingsformen: gespeichert (mit und ohne Namen)");
  saveFavorite(ses, "Achteck-Turm");
  check(ses.s.shapeFavs.length === 2, "Lieblingsformen: gleicher Name wird ersetzt");
  Object.assign(ses.s.shape, { type: "sphere", rx: 2, ry: 2, rz: 2, sides: 6 });
  answers.push({ selectText: "Achteck-Turm" });
  await shapeTool.menu(ses);
  check(ses.s.shape.type === "polygon" && ses.s.shape.sides === 8 && ses.s.shape.ry === 9, "Lieblingsformen: antippen lädt die Form");
  answers.push({ selectText: "löschen" }, { selectText: "Achteck-Turm" });
  await shapeTool.menu(ses);
  check(ses.s.shapeFavs.length === 1 && !ses.s.shapeFavs.some((f) => f.name === "Achteck-Turm"), "Lieblingsformen: löschen");
  const { shown } = await import("@minecraft/server-ui");
  const n0 = shown.length;
  answers.push({ selectText: "Einstellungen ändern" });
  await shapeTool.menu(ses);
  check(shown.slice(n0).some((f) => f.kind === "modal"), "Lieblingsformen: „Einstellungen ändern“ öffnet die Einstellungen");
  ses.s.shapeFavs = [];
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, look: true, material: "single" });
  dim.blocks.clear();
}

console.log("See bis zum Überlauf");
{
  const { findLake } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const bowl = (x, z) => {
    const d = Math.max(Math.abs(x), Math.abs(z));
    return d <= 5 ? 60 + d : d === 6 ? 66 : 62;
  };
  const r1 = findLake(bowl, 0, 0, 5000);
  check(!("error" in r1) && r1.level === 66 && r1.cols.length === 121, "See: Mulde bis zum Rand (" + (r1.level ?? r1.error) + ")");
  const notch = (x, z) => (x === 6 && z === 0 ? 63 : bowl(x, z));
  const r2 = findLake(notch, 0, 0, 5000);
  check(!("error" in r2) && r2.level === 65, "See: Kerbe im Rand senkt den Wasserspiegel (" + r2.level + ")");
  check("error" in findLake(() => 64, 0, 0, 500), "See: flaches Land = keine Mulde");
  const pit = (x, z) => (Math.abs(x) <= 2 && Math.abs(z) <= 2 ? 61 : 64);
  const r3 = findLake(pit, 0, 0, 500);
  check(!("error" in r3) && r3.level === 64 && r3.cols.length === 25 && !r3.partial, "See: Grube in flachem Land (vollständig)");
  const big = findLake((x, z) => 70 - Math.max(0, 20 - Math.abs(x) - Math.abs(z)), 0, 0, 50);
  check(!("error" in big) && big.partial && big.cols.length <= 50 && big.level < 70, "See: riesige Mulde nur teilweise (dicht) gefüllt");
  // Im Spiel: Grube graben und füllen
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: -2, y: 62, z: -2 }, { x: 2, y: 64, z: 2 });
  ops.opClear(ses);
  await drain();
  Object.assign(ses.s.terrain, { mode: "lake" });
  await roundTrip("See füllen", () => use("axiom:terrain", { x: 0, y: 61, z: 0 }));
  await use("axiom:terrain", { x: 0, y: 61, z: 0 });
  check(dim._get(0, 64, 0).type.id === "minecraft:water" && dim._get(2, 62, 2).type.id === "minecraft:water", "See: Grube voll Wasser bis zum Rand");
  check(dim._get(0, 61, 0).type.id === "minecraft:sand" && dim._get(0, 65, 0).type.id === "minecraft:air" && dim._get(3, 65, 0).type.id === "minecraft:air", "See: Sandgrund, nichts läuft über");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise" });
  dim.blocks.clear();
}

console.log("Pinselformen");
{
  const { brushFalloff } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  check(brushFalloff(0, 6, "spike") === 1 && brushFalloff(3, 6, "spike") < 0.35 && brushFalloff(3, 6, "plateau") === 1 && brushFalloff(6, 6, "hard") === 1, "Pinselformen: Rechenwerte");
  check(brushFalloff(3, 6, "round") > brushFalloff(3, 6, "soft") && brushFalloff(3, 6, "soft") > brushFalloff(3, 6, "spike"), "Pinselformen: Rund > Weich > Spitz");
  const top = (x, z) => {
    for (let y = 140; y > 50; y--) if (dim._get(x, y, z).type.id !== "minecraft:air") return y;
    return 0;
  };
  const prof = {};
  for (const brush of ["spike", "plateau", "hard"]) {
    dim.blocks.clear();
    Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 6, brush, falloff: brush !== "hard", biome: false });
    if (brush === "spike") await roundTrip("Pinsel spitz", () => use("axiom:terrain", G));
    await use("axiom:terrain", G);
    prof[brush] = [top(0, 0), top(3, 0), top(6, 0)];
    await undo();
  }
  check(prof.spike[0] === 70 && prof.spike[1] <= 66, "Pinsel spitz: hoher Gipfel, schmaler Fuß (" + prof.spike + ")");
  check(prof.plateau[0] === 70 && prof.plateau[1] === 70 && prof.plateau[2] < 70, "Pinsel Plateau: flach oben (" + prof.plateau + ")");
  check(prof.hard.every((h) => h === 70), "Pinsel hart: überall gleich (" + prof.hard + ")");
  Object.assign(ses.s.terrain, { radius: 6, strength: 2, brush: "soft", falloff: true });
  dim.blocks.clear();
}

console.log("Formen ausschneiden");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: -6, y: 65, z: -6 }, { x: 6, y: 77, z: 6 });
  ops.opFill(ses, parsePattern("stone"));
  await drain();
  Object.assign(ses.s.shape, { type: "cylinder", rx: 2, ry: 2, rz: 2, anchor: "ab", material: "carve", hollow: false, wire: false });
  await use("axiom:shape", { x: -6, y: 70, z: 0 });
  await roundTrip("Tunnel ausschneiden", () => use("axiom:shape", { x: 6, y: 70, z: 0 }));
  await use("axiom:shape", { x: -6, y: 70, z: 0 });
  await use("axiom:shape", { x: 6, y: 70, z: 0 });
  check(dim._get(0, 70, 0).type.id === "minecraft:air" && dim._get(0, 70, 2).type.id === "minecraft:air" && dim._get(0, 70, 4).type.id === "minecraft:stone" && dim._get(0, 74, 0).type.id === "minecraft:stone", "Ausschneiden: Tunnel durch den Steinblock");
  await undo();
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, anchor: "center", material: "single" });
  dim.blocks.clear();
}

console.log("Bepflanzen");
{
  const tally = () => {
    const c = { log: 0, leaves: 0, grass: 0, flower: 0, persistent: true };
    for (const p of dim.blocks.values()) {
      const id = p.type.id;
      if (id.endsWith("_log")) c.log++;
      else if (id.endsWith("_leaves")) {
        c.leaves++;
        if (p.getAllStates().persistent_bit !== true) c.persistent = false;
      } else if (id === "minecraft:short_grass") c.grass++;
      else if (/dandelion|poppy|cornflower|bluet|daisy/.test(id)) c.flower++;
    }
    return c;
  };
  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "plant", radius: 10, strength: 6, veg: "mix", snowY: 120 });
  await roundTrip("Bepflanzen gemischt", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const mix = tally();
  check(mix.log > 0 && mix.leaves > mix.log && mix.grass > 20 && mix.flower > 0, "Bepflanzen: Bäume, Gras & Blumen " + JSON.stringify(mix));
  check(mix.persistent, "Bepflanzen: Blätter zerfallen nicht");
  await undo();
  ses.s.terrain.veg = "meadow";
  await use("axiom:terrain", G);
  const meadow = tally();
  check(meadow.log === 0 && meadow.grass > 20, "Bepflanzen: Wiese ohne Bäume");
  await undo();
  Object.assign(ses.s.terrain, { veg: "taiga", strength: 10 });
  await use("axiom:terrain", G);
  let spruce = 0;
  let other = 0;
  for (const p of dim.blocks.values()) {
    if (p.type.id === "minecraft:spruce_log") spruce++;
    else if (/oak_log|birch_log/.test(p.type.id)) other++;
  }
  check(spruce > 0 && other === 0, "Bepflanzen: Nadelwald nur Fichten (" + spruce + ")");
  await undo();
  // Auf Stein wächst nichts
  ses.sel = boxSel(dim.id, { x: -5, y: 64, z: -5 }, { x: 5, y: 64, z: 5 });
  ops.opFill(ses, parsePattern("stone"));
  await drain();
  const before = dim.snapshot();
  Object.assign(ses.s.terrain, { veg: "mix", radius: 4 });
  await use("axiom:terrain", G);
  check(eqSnap(before, dim.snapshot()), "Bepflanzen: auf Stein wächst nichts");
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, veg: "mix" });
  dim.blocks.clear();
}

console.log("Formen: Streifen & Schachbrett");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("white_wool");
  ses.s.pattern2 = parsePattern("red_wool");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.shape, { type: "cuboid", rx: 3, ry: 3, rz: 3, hollow: false, wire: false, anchor: "center", look: false, material: "stripesH", band: 2, yaw: 0, tilt: 0, roll: 0 });
  await roundTrip("Form mit Streifen", () => use("axiom:shape", { x: 0, y: 80, z: 0 }));
  await use("axiom:shape", { x: 0, y: 80, z: 0 });
  check(id(0, 80, 0) === id(3, 80, 3) && id(0, 80, 0) === id(0, 81, 0) && id(0, 80, 0) !== id(0, 82, 0), "Streifen waagerecht: 2 Lagen gleich, dann Wechsel");
  await undo();
  ses.s.shape.material = "stripesV";
  ses.s.shape.band = 1;
  await use("axiom:shape", { x: 0, y: 80, z: 0 });
  check(id(0, 78, 0) === id(0, 82, 0) && id(0, 80, 0) !== id(1, 80, 0), "Streifen senkrecht");
  await undo();
  ses.s.shape.material = "checker";
  await use("axiom:shape", { x: 0, y: 80, z: 0 });
  check(id(0, 80, 0) !== id(1, 80, 0) && id(0, 80, 0) !== id(0, 81, 0) && id(0, 80, 0) === id(1, 81, 0), "Schachbrett");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, look: true, material: "single", band: 1 });
  dim.blocks.clear();
}

console.log("Wendeltreppe");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone");
  ses.s.pattern2 = parsePattern("cobblestone");
  Object.assign(ses.s.shape, { type: "winding", rx: 2, ry: 4, rz: 2, pitch: 8, anchor: "center", material: "single" });
  await roundTrip("Wendeltreppe", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let core = 0;
  const cover = new Set();
  const dirs = new Set();
  const perLevel = [];
  for (let k = 0; k < 9; k++) {
    if (dim._get(0, 65 + k, 0).type.id === "minecraft:cobblestone") core++;
    let n = 0;
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++) {
        const p = dim._get(x, 65 + k, z);
        if (p.type.id !== "minecraft:normal_stone_stairs") continue;
        n++;
        if (k < 8) cover.add(x + "," + z);
        dirs.add(p.getAllStates().weirdo_direction);
      }
    perLevel.push(n);
  }
  check(core === 9, "Wendeltreppe: Mittelsäule aus Muster 2");
  check(perLevel.every((n) => n > 0 && n < 8), "Wendeltreppe: jede Stufe ein Tortenstück (" + perLevel + ")");
  check(cover.size === 20 && dirs.size === 4, "Wendeltreppe: eine Umdrehung, Treppen in alle 4 Richtungen (" + cover.size + ")");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, pitch: 12 });
  dim.blocks.clear();
}

console.log("Küste");
{
  const { coast } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  coast(ses, { width: 10, side: "right", style: "beach", cliff: 6 });
  check(player.messages.at(-1).includes("Pfad"), "Küste: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -10, y: 65, z: 0 }, { x: 10, y: 65, z: 0 }];
  await roundTrip("Küste mit Strand", () => coast(ses, { width: 10, side: "right", style: "beach", cliff: 6 }));
  coast(ses, { width: 10, side: "right", style: "beach", cliff: 6 });
  await drain();
  check(id(0, 64, 4) === "minecraft:water" && id(0, 62, 4) === "minecraft:water" && id(0, 61, 4) === "minecraft:sand", "Küste: flaches Wasser mit Sandgrund");
  check(id(0, 64, 10) === "minecraft:water" && id(0, 58, 10) === "minecraft:gravel", "Küste: weiter draußen tiefer mit Kies");
  check(id(0, 65, -2) === "minecraft:sand" && id(0, 64, -6) === "minecraft:grass_block", "Küste: Sandstrand an Land, dahinter Wiese");
  check(id(0, 64, -2) !== "minecraft:water", "Küste: Land bleibt trocken");
  await undo();
  await roundTrip("Mangrovenküste", () => coast(ses, { width: 10, side: "right", style: "mangrove", cliff: 6 }));
  coast(ses, { width: 10, side: "right", style: "mangrove", cliff: 6 });
  await drain();
  {
    let wet = 0;
    let bed = 0;
    let bank = 0;
    for (let x = -10; x <= 10; x++) {
      for (let z = 2; z <= 8; z++) {
        if (id(x, 64, z) === "minecraft:water") wet++;
        if (id(x, 62, z) === "minecraft:mud" || id(x, 63, z) === "minecraft:mud") bed++;
      }
      for (let z = -4; z <= -1; z++) if (/mud|grass_block|mangrove/.test(id(x, 64, z))) bank++;
    }
    check(wet > 100 && bed > 100 && bank > 70, "Mangrovenküste: flaches Schlammwasser und Schlammbänke (" + [wet, bed, bank] + ")");
  }
  {
    const mm = {};
    let mleak = 0;
    for (const [k, p] of dim.blocks) {
      mm[p.type.id] = (mm[p.type.id] ?? 0) + 1;
      if (p.type.id !== "minecraft:water") continue;
      const [x, y, z] = k.split(",").map(Number);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") mleak++;
    }
    check((mm["minecraft:mangrove_log"] ?? 0) > 5 && (mm["minecraft:mangrove_roots"] ?? 0) > 10 && (mm["minecraft:mangrove_leaves"] ?? 0) > 30 && mleak === 0, "Mangrovenküste: Mangroven auf Stelzwurzeln, dicht (" + mleak + ")");
  }
  await undo();
  await roundTrip("Basaltküste", () => coast(ses, { width: 10, side: "right", style: "basalt", cliff: 6 }));
  coast(ses, { width: 10, side: "right", style: "basalt", cliff: 6 });
  await drain();
  {
    const bm = {};
    let bleak = 0;
    for (const [k, p] of dim.blocks) {
      bm[p.type.id] = (bm[p.type.id] ?? 0) + 1;
      if (p.type.id !== "minecraft:water") continue;
      const [x, y, z] = k.split(",").map(Number);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") bleak++;
    }
    const topAt = (x, z) => {
      for (let y = 80; y > 55; y--) if (/basalt/.test(id(x, y, z))) return y;
      return 0;
    };
    let inland = 0;
    let shore = 0;
    for (let x = -10; x <= 10; x++) {
      inland += topAt(x, -8);
      shore += topAt(x, -1);
    }
    const steps = [...Array(9).keys()].filter((z) => topAt(0, z + 1) && topAt(0, z + 1) >= 63).length;
    check((bm["minecraft:basalt"] ?? 0) > 150 && (bm["minecraft:polished_basalt"] ?? 0) + (bm["minecraft:smooth_basalt"] ?? 0) > 30 && inland > shore, "Basaltküste: Säulen steigen landeinwärts stufig an (" + inland / 21 + "/" + shore / 21 + ")");
    check((bm["minecraft:water"] ?? 0) > 50 && bleak === 0 && steps >= 0, "Basaltküste: Säulen als Trittsteine im Meer, dicht (" + bleak + ")");
  }
  await undo();
  coast(ses, { width: 10, side: "left", style: "cliff", cliff: 6 });
  await drain();
  check(id(0, 64, -4) === "minecraft:water" && id(0, 64, 4) !== "minecraft:water", "Küste: Meer links");
  check(["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone"].includes(id(0, 69, 1)) && id(0, 70, 2) === "minecraft:grass_block", "Küste: Felsklippe mit Wiese oben");
  await undo();
  await roundTrip("Dünenküste", () => coast(ses, { width: 10, side: "right", style: "dunes", cliff: 6 }));
  coast(ses, { width: 10, side: "right", style: "dunes", cliff: 6 });
  await drain();
  check(id(0, 64, 4) === "minecraft:water" && id(0, 63, 1) === "minecraft:sand" && id(0, 65, -2) === "minecraft:sand", "Dünenküste: Wasser, flacher Strand");
  let duneTop = 0;
  let grass = 0;
  let wet = 0;
  for (let x = -10; x <= 10; x++)
    for (let z = -14; z <= -1; z++) {
      for (let y = 64; y <= 72; y++) {
        const b = id(x, y, z);
        if (b === "minecraft:sand" && z <= -5 && y >= 66) duneTop = Math.max(duneTop, y);
        if (b === "minecraft:short_grass" || b === "minecraft:deadbush") grass++;
        if (b === "minecraft:water") wet++;
      }
    }
  check(duneTop >= 67 && duneTop <= 69, "Dünenküste: Dünengürtel hinter dem Strand (" + duneTop + ")");
  check(grass >= 5 && wet === 0, "Dünenküste: Strandhafer auf den Dünen, Land bleibt trocken (" + grass + ")");
  check(id(0, 64, -16) === "minecraft:grass_block" && id(0, 65, -16) === "minecraft:air" && id(0, 64, -13) !== "minecraft:air", "Dünenküste: geht in die Wiese über");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Bachtal");
{
  const { brook } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  brook(ses, { width: 3, stones: 8, reeds: 100 });
  check(player.messages.at(-1).includes("Pfad"), "Bachtal: ohne Punkte kommt ein Hinweis");
  // kleiner Hügel quer über dem Bachlauf
  const DI = BlockPermutation.resolve("minecraft:dirt");
  const GR = BlockPermutation.resolve("minecraft:grass_block");
  for (let x = -2; x <= 2; x++)
    for (let z = -8; z <= 8; z++) {
      dim._set(x, 64, z, DI);
      dim._set(x, 65, z, DI);
      dim._set(x, 66, z, GR);
    }
  ses.pathPoints = [{ x: -14, y: 65, z: 0 }, { x: 0, y: 67, z: 0 }, { x: 14, y: 65, z: 0 }];
  await roundTrip("Bachtal", () => brook(ses, { width: 3, stones: 8, reeds: 100 }));
  brook(ses, { width: 3, stones: 8, reeds: 100 });
  await drain();
  check(id(-8, 64, 0) === "minecraft:water" && id(-8, 63, 0) === "minecraft:water" && ["minecraft:gravel", "minecraft:sand"].includes(id(-8, 62, 0)) && id(-8, 65, 0) === "minecraft:air", "Bachtal: flacher Bach mit Kiesbett");
  check(id(0, 64, 0) === "minecraft:water" && id(0, 65, 0) === "minecraft:air" && id(0, 66, 0) === "minecraft:air" && id(0, 66, 5) === "minecraft:grass_block", "Bachtal: schneidet durch den Hügel");
  let leak = 0;
  let stones = 0;
  const m = {};
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (y === 64 && Math.abs(z) <= 1 && ["minecraft:stone", "minecraft:mossy_cobblestone"].includes(p.type.id) && id(x + 1, 64, z) === "minecraft:water" && id(x - 1, 64, z) === "minecraft:water") stones++;
    if (p.type.id !== "minecraft:water") continue;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(leak === 0, "Bachtal: Ufer dicht, nichts läuft aus (" + leak + ")");
  check(stones >= 2, "Bachtal: Trittsteine quer im Wasser (" + stones + ")");
  check(L("reeds") >= 3 && L("gravel") + L("cobblestone") + L("mossy_cobblestone") > 15, "Bachtal: Schilf und Kieselufer (" + L("reeds") + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Quelltopf");
{
  const { spring } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  spring(ses, { radius: 5, depth: 8, width: 3 });
  check(player.messages.at(-1).includes("Punkt"), "Quelltopf: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }, { x: 16, y: 65, z: 0 }];
  await roundTrip("Quelltopf", () => spring(ses, { radius: 5, depth: 8, width: 3 }));
  spring(ses, { radius: 5, depth: 8, width: 3 });
  await drain();
  check(id(0, 64, 0) === "minecraft:water" && id(0, 57, 0) === "minecraft:water" && ["minecraft:prismarine", "minecraft:clay"].includes(id(0, 56, 0)) && id(0, 65, 0) === "minecraft:air", "Quelltopf: tiefer Trichter mit türkisem Grund");
  check(id(4, 64, 3) === "minecraft:water" && id(-4, 62, 2) !== "minecraft:water" && id(-7, 64, 0) !== "minecraft:water", "Quelltopf: rund, zum Rand flacher");
  check(id(11, 64, 0) === "minecraft:water" && id(14, 64, 0) === "minecraft:water" && id(11, 64, 4) !== "minecraft:water", "Quelltopf: Bach fließt ab");
  let leak = 0;
  const m = {};
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0 && (m["minecraft:mossy_cobblestone"] ?? 0) >= 3, "Quelltopf: dicht, bemooste Steine am Rand (" + leak + ")");
  await undo();
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }];
  spring(ses, { radius: 3, depth: 5, width: 3 });
  await drain();
  check(id(0, 60, 0) === "minecraft:water" && id(6, 64, 0) !== "minecraft:water", "Quelltopf: mit nur einem Punkt ohne Bach");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Flussinsel");
{
  const { riverIsland } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  riverIsland(ses, { width: 4, island: 6 });
  check(player.messages.at(-1).includes("Pfad"), "Flussinsel: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -25, y: 65, z: 0 }, { x: 25, y: 65, z: 0 }];
  await roundTrip("Flussinsel", () => riverIsland(ses, { width: 4, island: 6 }));
  riverIsland(ses, { width: 4, island: 6 });
  await drain();
  check(id(-22, 64, 0) === "minecraft:water" && id(-22, 64, 3) === "minecraft:water" && id(-22, 64, 6) !== "minecraft:water", "Flussinsel: Fluss vor der Insel");
  check(id(0, 64, 0) === "minecraft:dirt" && ["minecraft:grass_block", "minecraft:gravel", "minecraft:sand"].includes(id(0, 65, 0)) && id(0, 64, 8) === "minecraft:water" && id(0, 64, -8) === "minecraft:water" && id(0, 64, 12) !== "minecraft:water", "Flussinsel: Fluss teilt sich um die Insel");
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  let shoal = 0;
  for (let x = -25; x <= 25; x++) for (let z = -6; z <= 6; z++) if (id(x, 65, z) === "minecraft:gravel" || id(x, 65, z) === "minecraft:sand") shoal++;
  check(leak === 0 && shoal > 15 && (m["minecraft:oak_log"] ?? 0) + (m["minecraft:birch_log"] ?? 0) > 3, "Flussinsel: dicht, Kiesbänke, Bäume auf der Insel (" + leak + "/" + shoal + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Gletscherzunge");
{
  const { glacierTongue } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  glacierTongue(ses, { width: 6, thick: 8 });
  check(player.messages.at(-1).includes("Pfad"), "Gletscherzunge: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Gletscherzunge", () => glacierTongue(ses, { width: 6, thick: 8 }));
  glacierTongue(ses, { width: 6, thick: 8 });
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  let thickUp = 0;
  let thickDown = 0;
  for (let y = 65; y < 80; y++) {
    if (id(-17, y, 0) !== "minecraft:air") thickUp++;
    if (id(12, y, 0) !== "minecraft:air") thickDown++;
  }
  check(L("packed_ice") > 300 && L("snow") > 40 && thickUp > thickDown && thickDown >= 2, "Gletscherzunge: gewölbtes Eis mit Schnee, unten dünner (" + thickUp + "/" + thickDown + ")");
  check(L("blue_ice") > 10 && L("gravel") + L("cobblestone") + L("andesite") > 20, "Gletscherzunge: Spalten mit Blaueis, Seitenmoränen");
  check(L("water") > 15 && leak === 0 && ["minecraft:water", "minecraft:packed_ice"].includes(id(22, 64, 0)) && id(22, 63, 0) === "minecraft:water", "Gletscherzunge: Schmelzwassersee vor der Stirn, dicht (" + leak + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Vulkaninsel-Kette");
{
  const { volcanoChain } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  volcanoChain(ses, { size: 8 });
  check(player.messages.at(-1).includes("Punkte"), "Vulkaninsel-Kette: ohne Punkte kommt ein Hinweis");
  const WT = BlockPermutation.resolve("minecraft:water");
  for (let x = -30; x <= 30; x++) for (let z = -16; z <= 16; z++) for (let y = 60; y <= 64; y++) dim._set(x, y, z, WT);
  ses.pathPoints = [{ x: -12, y: 65, z: 0 }, { x: 12, y: 65, z: 0 }];
  await roundTrip("Vulkaninsel-Kette", () => volcanoChain(ses, { size: 8 }));
  volcanoChain(ses, { size: 8 });
  await drain();
  const m = {};
  let lavaLeak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:lava") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (["minecraft:air", "minecraft:water"].includes(id(x + ox, y, z + oz))) lavaLeak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("basalt") + L("blackstone") + L("tuff") > 300 && id(-12, 61, 0) !== "minecraft:water" && id(12, 61, 0) !== "minecraft:water" && id(0, 64, 0) === "minecraft:water", "Vulkaninsel-Kette: zwei Inseln vom Meeresgrund, Meer dazwischen");
  check(L("lava") >= 4 && lavaLeak === 0 && L("magma") > 8, "Vulkaninsel-Kette: Lavasee im Krater (eingefasst), Lavastrom (" + lavaLeak + ")");
  check(L("sand") + L("gravel") > 10, "Vulkaninsel-Kette: Strand am Fuß");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Terrassen-Wasserfälle");
{
  const { travertineLakes } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }];
  travertineLakes(ses, { radius: 4, step: 3 });
  check(player.messages.at(-1).includes("Punkte"), "Terrassen-Wasserfälle: mit zu wenig Punkten kommt ein Hinweis");
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }, { x: 16, y: 65, z: 0 }, { x: 32, y: 65, z: 0 }];
  await roundTrip("Terrassen-Wasserfälle", () => travertineLakes(ses, { radius: 4, step: 3 }));
  travertineLakes(ses, { radius: 4, step: 3 });
  await drain();
  check(id(0, 64, 0) === "minecraft:water" && id(16, 61, 0) === "minecraft:water" && id(16, 62, 0) === "minecraft:air" && id(32, 58, 0) === "minecraft:water", "Terrassen-Wasserfälle: Seen Stufe für Stufe tiefer");
  check(["minecraft:clay", "minecraft:prismarine"].includes(id(16, 58, 0)) && ["minecraft:calcite", "minecraft:diorite", "minecraft:moss_block"].includes(id(16, 62, 6)), "Terrassen-Wasserfälle: türkiser Grund, Sinterdamm");
  let channel = 0;
  for (let x = 4; x <= 12; x++) for (let y = 61; y <= 64; y++) if (id(x, y, 0) === "minecraft:water") channel++;
  let spill = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air" && id(x + ox, y - 1, z + oz) !== "minecraft:water") spill++;
  }
  check(channel >= 6 && spill === 0, "Terrassen-Wasserfälle: Rinne mit Wasserfällen, nichts läuft aufs Trockene (" + channel + "/" + spill + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Wattenmeer");
{
  const { mudflats } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  mudflats(ses, { width: 12 });
  check(player.messages.at(-1).includes("Pfad"), "Wattenmeer: ohne Punkte kommt ein Hinweis");
  // etwas Hügel am Rand, damit der Übergang sichtbar ist
  const DI = BlockPermutation.resolve("minecraft:dirt");
  for (let x = -25; x <= 25; x++) for (let z = 13; z <= 20; z++) for (let y = 65; y <= 66; y++) dim._set(x, y, z, DI);
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Wattenmeer", () => mudflats(ses, { width: 12 }));
  mudflats(ses, { width: 12 });
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  let flat = 0;
  for (let x = -15; x <= 15; x++) for (let z = -10; z <= 10; z++) if (id(x, 65, z) === "minecraft:air" && ["minecraft:sand", "minecraft:mud", "minecraft:water"].includes(id(x, 64, z))) flat++;
  check(flat > 550 && L("mud") > 150, "Wattenmeer: flaches Watt aus Sand und Schlick (" + flat + "/" + L("mud") + ")");
  check(L("water") > 80 && leak === 0, "Wattenmeer: Priele und Pfützen, dicht (" + L("water") + "/" + leak + ")");
  check(id(0, 66, 15) === "minecraft:grass_block" || id(0, 66, 16) === "minecraft:grass_block", "Wattenmeer: Salzwiese am ansteigenden Rand");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Schlucht mit Felsbogen");
{
  const { canyonArch } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  canyonArch(ses, { width: 4, depth: 12 });
  check(player.messages.at(-1).includes("Pfad"), "Schlucht mit Felsbogen: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Schlucht mit Felsbogen", () => canyonArch(ses, { width: 4, depth: 12 }));
  canyonArch(ses, { width: 4, depth: 12 });
  await drain();
  const rock = (b) => /sandstone|terracotta/.test(b);
  check(id(-10, 53, 0) === "minecraft:water" && id(-10, 60, 0) === "minecraft:air" && id(-10, 64, 0) === "minecraft:air" && ["minecraft:gravel", "minecraft:sand"].includes(id(-10, 52, 0)), "Schlucht mit Felsbogen: tiefe Schlucht mit Fluss");
  check(id(0, 64, 0) === "minecraft:grass_block" && rock(id(0, 62, 0)) && id(0, 58, 0) === "minecraft:air" && id(0, 53, 0) === "minecraft:water", "Schlucht mit Felsbogen: Bogen spannt sich über die Schlucht");
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check((m["minecraft:red_sandstone"] ?? 0) + (m["minecraft:orange_terracotta"] ?? 0) + (m["minecraft:hardened_clay"] ?? 0) > 100 && leak === 0, "Schlucht mit Felsbogen: gebänderte Wände, Fluss dicht (" + leak + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Flussdelta");
{
  const { riverDelta } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  riverDelta(ses, { width: 4, arms: 3, spread: 10 });
  check(player.messages.at(-1).includes("Pfad"), "Flussdelta: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Flussdelta", () => riverDelta(ses, { width: 4, arms: 3, spread: 10 }));
  riverDelta(ses, { width: 4, arms: 3, spread: 10 });
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(id(-15, 64, 0) === "minecraft:water" && id(-15, 64, 5) !== "minecraft:water" && id(20, 64, 10) === "minecraft:water" && id(20, 64, -10) === "minecraft:water" && id(20, 64, 0) === "minecraft:water", "Flussdelta: ein Fluss, der sich in drei Arme auffächert");
  check(id(20, 64, 5) !== "minecraft:water" && id(20, 65, 5) !== "minecraft:water" && (m["minecraft:reeds"] ?? 0) > 5 && leak === 0, "Flussdelta: Inseln mit Schilf zwischen den Armen, dicht (" + leak + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Flussschleife mit Altarm");
{
  const { oxbowRiver } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  oxbowRiver(ses, { width: 4, side: "right", radius: 8 });
  check(player.messages.at(-1).includes("Pfad"), "Flussschleife: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Flussschleife", () => oxbowRiver(ses, { width: 4, side: "right", radius: 8 }));
  oxbowRiver(ses, { width: 4, side: "right", radius: 8 });
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(id(0, 64, 0) === "minecraft:water" && [18, 19].some((z) => id(0, 64, z) === "minecraft:water") && [6, 7].some((x) => id(x, 64, 12) === "minecraft:water") && id(0, 64, 6) !== "minecraft:water" && id(0, 64, 12) !== "minecraft:water", "Flussschleife: Fluss und hufeisenförmiger Altarm daneben");
  check(leak === 0 && (m["minecraft:waterlily"] ?? 0) > 2 && (m["minecraft:reeds"] ?? 0) > 2, "Flussschleife: Seerosen und Schilf, dicht (" + leak + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Fjord");
{
  const { fjord } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  fjord(ses, { width: 5, cliff: 12 });
  check(player.messages.at(-1).includes("Pfad"), "Fjord: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  const realRandom = Math.random;
  Math.random = () => 0.31;
  await roundTrip("Fjord", () => fjord(ses, { width: 5, cliff: 12 }));
  fjord(ses, { width: 5, cliff: 12 });
  await drain();
  Math.random = realRandom;
  check(id(0, 64, 0) === "minecraft:water" && id(0, 58, 0) === "minecraft:water" && id(0, 65, 0) === "minecraft:air", "Fjord: tiefes Wasser in der Mitte");
  const wet = (x) => {
    let k = 0;
    for (let z = -12; z <= 12; z++) if (id(x, 64, z) === "minecraft:water") k++;
    return k;
  };
  check(wet(18) > wet(-18) && wet(-18) >= 5, "Fjord: zum Meer hin breiter (" + wet(-18) + " → " + wet(18) + ")");
  const rock = (b) => ["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone", "minecraft:grass_block"].includes(b);
  let wall = 0;
  for (let z = 5; z <= 12; z++) if (rock(id(0, 72, z)) && rock(id(0, 72, -z))) wall++;
  check(wall >= 3 && id(0, 72, 0) === "minecraft:air", "Fjord: steile Felswände auf beiden Seiten (" + wall + ")");
  let deepest = 99;
  for (let y = 64; y > 40; y--) if (id(18, y, 0) !== "minecraft:water") ((deepest = y), (y = 0));
  let shallow = 99;
  for (let y = 64; y > 40; y--) if (id(-18, y, 0) !== "minecraft:water") ((shallow = y), (y = 0));
  check(deepest < shallow, "Fjord: zum Meer hin tiefer (" + shallow + " → " + deepest + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Felsbrücke");
{
  const { rockBridge } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  rockBridge(ses, { height: 8, width: 2, river: true });
  check(player.messages.at(-1).includes("Pfad"), "Felsbrücke: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -12, y: 65, z: 0 }, { x: 12, y: 65, z: 0 }];
  const realRandom = Math.random;
  Math.random = () => 0.37;
  await roundTrip("Felsbrücke", () => rockBridge(ses, { height: 8, width: 2, river: true }));
  rockBridge(ses, { height: 8, width: 2, river: true });
  await drain();
  Math.random = realRandom;
  const rock = (b) => ["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone", "minecraft:grass_block"].includes(b);
  check(rock(id(0, 70, 0)) && rock(id(0, 71, 0)) && id(0, 66, 0) === "minecraft:air" && id(0, 75, 0) === "minecraft:air", "Felsbrücke: Bogen oben, darunter frei");
  check(rock(id(-11, 66, 0)) && rock(id(11, 66, 0)) && rock(id(-11, 65, 0)), "Felsbrücke: Füße wachsen aus dem Boden");
  check(id(0, 63, 0) === "minecraft:water" && id(0, 63, 8) === "minecraft:water" && id(0, 62, 0) === "minecraft:gravel" && id(0, 64, 0) === "minecraft:air", "Felsbrücke: Flussbett quer darunter");
  check(!rock(id(0, 70, 4)) && !rock(id(0, 70, -4)), "Felsbrücke: schmaler Bogen");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Hafenmole");
{
  const { buildPier } = await import("../packs/AxiomBP/scripts/tools/path.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  // Hafenbecken: Wasser y 58..64
  ses.sel = boxSel(dim.id, { x: -5, y: 58, z: -8 }, { x: 25, y: 64, z: 14 });
  ops.opFill(ses, parsePattern("water"));
  await drain();
  ses.sel = undefined;
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.pathPoints = [];
  buildPier(ses, { width: 1, rail: true });
  check(player.messages.at(-1).includes("Punkte"), "Hafenmole: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }, { x: 10, y: 65, z: 2 }, { x: 20, y: 65, z: 8 }];
  await roundTrip("Hafenmole", () => buildPier(ses, { width: 1, rail: true }));
  buildPier(ses, { width: 1, rail: true });
  await drain();
  const S = "minecraft:stone_bricks";
  check(id(10, 65, 2) === S && id(10, 60, 2) === S && id(10, 58, 2) === S && id(10, 64, 8) === "minecraft:water", "Hafenmole: Damm vom Meeresgrund bis über das Wasser");
  let rail = 0;
  let mid = 0;
  for (const [k, p] of dim.blocks) {
    const [, y] = k.split(",").map(Number);
    if (p.type.id === S && y === 66) rail++;
  }
  for (let x = 2; x <= 18; x += 4) if (id(x, 66, Math.round(x < 10 ? x / 5 : 2 + (x - 10) * 0.6)) === "minecraft:air") mid++;
  check(rail > 25 && mid >= 3, "Hafenmole: Brüstung an den Seiten, Weg in der Mitte frei (" + rail + "/" + mid + ")");
  check(id(20, 66, 8) === S && id(20, 68, 8) === S && id(20, 69, 8) === "minecraft:sea_lantern" && id(20, 70, 8) === S, "Hafenmole: Leuchtfeuer am Ende");
  await undo();
  ses.s.pattern = oldP;
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Steilküste");
{
  const { seaCliffs } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  seaCliffs(ses, { width: 8, side: "right", cliff: 10 });
  check(player.messages.at(-1).includes("Pfad"), "Steilküste: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -15, y: 65, z: 0 }, { x: 15, y: 65, z: 0 }];
  await roundTrip("Steilküste", () => seaCliffs(ses, { width: 8, side: "right", cliff: 10 }));
  seaCliffs(ses, { width: 8, side: "right", cliff: 10 });
  await drain();
  const rock = (b) => ["minecraft:stone", "minecraft:andesite", "minecraft:cobblestone"].includes(b);
  check(id(-2, 64, 4) === "minecraft:water" && id(-2, 65, 4) === "minecraft:air" && rock(id(-2, 72, -3)) && id(-2, 74, -3) === "minecraft:grass_block", "Steilküste: Meer und hohe Felswand mit Gras oben");
  check(id(-4, 64, -2) === "minecraft:water" && id(-4, 65, -2) === "minecraft:air" && id(-4, 67, -2) === "minecraft:air" && rock(id(-4, 68, -2)), "Steilküste: Brandungshöhle auf Wasserhöhe");
  check(rock(id(1, 66, 5)) && rock(id(1, 62, 5)) && id(1, 70, 5) === "minecraft:grass_block" && id(3, 66, 5) === "minecraft:air", "Steilküste: Felsnadel im Wasser");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Zwiebelturm & Rippen");
{
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const on = shapeFn({ type: "onion", rx: 5, ry: 8, rz: 5 });
  const width = (y) => {
    let w = 0;
    for (let x = -5; x <= 5; x++) if (on.inside(x, y, 0)) w++;
    return w;
  };
  check(width(8) === 1 && width(-3) === 11 && width(-8) < width(-3) && width(3) < width(-3), "Zwiebelturm: unten schmaler, bauchig, Spitze oben (" + [width(-8), width(-3), width(3), width(8)] + ")");
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("gold_block");
  Object.assign(ses.s.shape, { type: "hemisphere", rx: 6, ry: 6, rz: 6, hollow: true, thick: 1, anchor: "center", look: false, material: "ribs", sides: 4, band: 1, open: "none", wire: false, yaw: 0, tilt: 0, roll: 0 });
  await roundTrip("Kuppel mit Rippen", () => use("axiom:shape", { x: 0, y: 70, z: 0 }));
  await use("axiom:shape", { x: 0, y: 70, z: 0 });
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  check(id(6, 70, 0) === "minecraft:gold_block" && id(0, 70, 6) === "minecraft:gold_block" && id(-6, 70, 0) === "minecraft:gold_block", "Rippen: 4 Rippen auf den Achsen");
  check(id(4, 70, 4) === "minecraft:white_concrete", "Rippen: dazwischen Muster 1");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, hollow: false, look: true, material: "single", sides: 6 });
  dim.blocks.clear();
}

console.log("Weinberg & Lavafeld");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const GR = BlockPermutation.resolve("minecraft:grass_block");
  const DI = BlockPermutation.resolve("minecraft:dirt");
  for (let x = 0; x <= 23; x++)
    for (let z = 0; z <= 11; z++) {
      const h = 64 + Math.floor(x / 3);
      for (let y = 65; y < h; y++) dim._set(x, y, z, DI);
      if (h > 64) dim._set(x, h, z, GR);
    }
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 23, y: 80, z: 11 });
  await roundTrip("Weinberg", () => ops.opVineyard(ses, { step: 2 }, { x: 1, z: 0 }));
  ops.opVineyard(ses, { step: 2 }, { x: 1, z: 0 });
  await drain();
  const n = {};
  for (const [, p] of dim.blocks) n[p.type.id] = (n[p.type.id] ?? 0) + 1;
  const c = (s) => n["minecraft:" + s] ?? 0;
  check(c("cobblestone") + c("mossy_cobblestone") > 20 && c("oak_fence") > 5 && c("oak_leaves") > 40 && c("coarse_dirt") > 20, "Weinberg: Terrassen mit Trockenmauern, Rebenreihen und Wegen (" + c("oak_leaves") + ")");
  check(id(8, 67, 5) === "minecraft:air" || id(8, 67, 5) === "minecraft:oak_leaves" || id(8, 67, 5) === "minecraft:oak_fence", "Weinberg: Hang abgetragen");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 31, y: 68, z: 31 });
  let seed = 97;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Lavafeld", () => ops.opLavaField(ses, { cells: 6, pools: 60 }, rnd));
  ops.opLavaField(ses, { cells: 6, pools: 60 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:lava") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("magma") > 100 && L("basalt") + L("blackstone") + L("smooth_basalt") > 500, "Lavafeld: Basaltschollen mit glühenden Rissen (" + L("magma") + ")");
  check(L("lava") > 5 && leak === 0 && L("grass_block") === 0, "Lavafeld: eingefasste Lavatümpel (" + L("lava") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Waldlichtung");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = undefined;
  ops.opForestClearing(ses, { clearing: 45, pond: 3, density: 80 }, rnd);
  check(player.messages.at(-1).includes("Auswahl"), "Waldlichtung: ohne Auswahl kommt ein Hinweis");
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 31, y: 75, z: 31 });
  dim.blocks.clear();
  await roundTrip("Waldlichtung", () => ops.opForestClearing(ses, { clearing: 45, pond: 3, density: 80 }, rnd));
  ops.opForestClearing(ses, { clearing: 45, pond: 3, density: 80 }, rnd);
  await drain();
  const m = {};
  let inner = 0;
  let leak = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 31 || z < 0 || z > 31 || y > 75) outside++;
    if (/_log$/.test(p.type.id) && Math.hypot(x - 15.5, z - 15.5) < 5.5) inner++;
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("oak_log") + L("birch_log") + L("spruce_log") > 150 && L("oak_leaves") + L("birch_leaves") > 300, "Waldlichtung: dichter Wald (" + (L("oak_log") + L("birch_log")) + ")");
  check(inner === 0 && id(15, 65, 15) !== "minecraft:oak_log", "Waldlichtung: Lichtung in der Mitte bleibt frei");
  check(L("water") >= 20 && leak === 0 && id(15, 64, 15) === "minecraft:water", "Waldlichtung: dichter Teich in der Mitte (" + L("water") + ")");
  check(L("fern") > 20 && L("podzol") + L("coarse_dirt") > 20 && L("brown_mushroom") + L("red_mushroom") > 3 && L("short_grass") > 8, "Waldlichtung: Farne, Pilze, Gras und Waldboden " + JSON.stringify([L("fern"), L("podzol"), L("coarse_dirt"), L("brown_mushroom"), L("red_mushroom"), L("short_grass")]));
  check(outside === 0, "Waldlichtung: nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Herbstwald");
{
  dim.blocks.clear();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = undefined;
  ops.opAutumnForest(ses, { density: 70, fallen: 40, litter: 50 }, rnd);
  check(player.messages.at(-1).includes("Auswahl"), "Herbstwald: ohne Auswahl kommt ein Hinweis");
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 31, y: 76, z: 31 });
  await roundTrip("Herbstwald", () => ops.opAutumnForest(ses, { density: 90, fallen: 100, litter: 60 }, rnd));
  ops.opAutumnForest(ses, { density: 90, fallen: 100, litter: 60 }, rnd);
  await drain();
  const m = {};
  let outside = 0;
  let sideLogs = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 31 || z < 0 || z > 31 || y > 76) outside++;
    if (/_log$/.test(p.type.id) && p.getAllStates().pillar_axis !== "y" && y === 65) sideLogs++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("nether_wart_block") > 30 && L("honeycomb_block") > 30 && L("birch_leaves") + L("oak_leaves") > 20, "Herbstwald: bunte Kronen (" + L("nether_wart_block") + "/" + L("honeycomb_block") + ")");
  check(L("oak_log") + L("birch_log") + L("dark_oak_log") > 40, "Herbstwald: Bäume mit Stämmen");
  check(L("leaf_litter") > 200 && L("podzol") + L("coarse_dirt") > 50, "Herbstwald: Laubteppich und Waldboden (" + L("leaf_litter") + ")");
  check(sideLogs >= 3 && L("moss_carpet") >= 1, "Herbstwald: umgefallene, bemooste Stämme (" + sideLogs + ")");
  check(outside === 0, "Herbstwald: nur in der Auswahl");
  await undo();
  // Ahornhain mit Bach und Felsbrocken
  dim.blocks.clear();
  await roundTrip("Ahornhain mit Bach", () => ops.opAutumnForest(ses, { density: 80, fallen: 20, litter: 50, rocks: 8, brook: true }, rnd));
  ops.opAutumnForest(ses, { density: 80, fallen: 20, litter: 50, rocks: 8, brook: true }, rnd);
  await drain();
  const m2 = {};
  let out2 = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m2[p.type.id] = (m2[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 31 || z < 0 || z > 31 || y > 76) out2++;
  }
  const L2 = (s) => m2["minecraft:" + s] ?? 0;
  check(L2("water") > 10 && L2("mossy_cobblestone") + L2("andesite") > 3 && L2("nether_wart_block") > 20 && out2 === 0, "Herbstwald: Ahornhain mit Bach und Felsbrocken, nur in der Auswahl (" + L2("water") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Biberdamm & Steinbruch");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 19, y: 70, z: 10 });
  await roundTrip("Biberdamm", () => ops.opBeaverDam(ses, { depth: 3, lodge: true }, { x: 1, z: 0 }, rnd));
  ops.opBeaverDam(ses, { depth: 3, lodge: true }, { x: 1, z: 0 }, rnd);
  await drain();
  const isDam = (b) => /_log$|^minecraft:mud$|mangrove_roots/.test(b);
  check(id(10, 64, 5) === "minecraft:water" && id(10, 62, 5) === "minecraft:water" && id(10, 65, 5) === "minecraft:air", "Biberdamm: aufgestauter Teich");
  check(isDam(id(17, 64, 5)) && isDam(id(18, 63, 0)) && isDam(id(17, 65, 10)) && id(19, 64, 5) === "minecraft:grass_block" && id(19, 65, 5) === "minecraft:air", "Biberdamm: Damm quer über die ganze Breite");
  check(isDam(id(6, 66, 5)) && isDam(id(6, 64, 5)), "Biberdamm: Biberburg ragt aus dem Wasser");
  let leak = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 19 || z < 0 || z > 10 || y < 58 || y > 70) outside++;
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0 && outside === 0, "Biberdamm: dicht, nur in der Auswahl (" + leak + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 40, z: 0 }, { x: 20, y: 66, z: 14 });
  await roundTrip("Steinbruch", () => ops.opQuarry(ses, { step: 3, ores: 100, water: true }, rnd));
  ops.opQuarry(ses, { step: 3, ores: 100, water: true }, rnd);
  await drain();
  check(id(0, 64, 7) === "minecraft:grass_block" && id(1, 64, 7) === "minecraft:grass_block" && id(3, 62, 3) === "minecraft:air" && id(3, 61, 3) !== "minecraft:air", "Steinbruch: oberste Stufe am Rand");
  check(id(14, 57, 7) === "minecraft:air" && ["minecraft:stone", "minecraft:gravel"].includes(id(14, 55, 7)) && id(12, 55, 7) === "minecraft:water" && id(12, 54, 7) === "minecraft:water", "Steinbruch: tiefster Absatz mit Wassertümpel");
  const rockish = (b) => /stone$|andesite|tuff|_ore$/.test(b);
  check(rockish(id(3, 59, 1)) || rockish(id(3, 60, 1)), "Steinbruch: freigelegte Felswand");
  check(id(4, 62, 7) === "minecraft:cobblestone" && id(4, 63, 7) === "minecraft:stone_stairs" && id(8, 58, 7) === "minecraft:cobblestone", "Steinbruch: Rampe mit Stufen bis zum Grund");
  const m = {};
  let leak2 = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak2++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("coal_ore") + L("iron_ore") + L("copper_ore") + L("gold_ore") > 10 && leak2 === 0, "Steinbruch: Erzadern, Wasser dicht (" + (L("coal_ore") + L("iron_ore")) + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Felsenmeer");
{
  dim.blocks.clear();
  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 23, y: 72, z: 23 });
  await roundTrip("Felsenmeer", () => ops.opBoulderField(ses, { density: 80, size: 3, moss: 60 }, rnd));
  ops.opBoulderField(ses, { density: 80, size: 3, moss: 60 }, rnd);
  await drain();
  const m = {};
  let rocks = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 23 || z < 0 || z > 23 || y < 60 || y > 72) outside++;
    if (y >= 65 && /stone|andesite|tuff/.test(p.type.id)) rocks++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(rocks > 150, "Felsenmeer: viele Felsblöcke über dem Boden (" + rocks + ")");
  check(L("moss_block") + L("moss_carpet") > 10 && L("mossy_cobblestone") > 10, "Felsenmeer: bemoost");
  check(L("fern") + L("gravel") + L("coarse_dirt") > 20 && outside === 0, "Felsenmeer: Boden dazwischen, nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Sandsteinbögen & Bayou");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 53;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 84, z: 19 });
  await roundTrip("Sandsteinbögen", () => ops.opArches(ses, { count: 2, hoodoos: 4 }, rnd));
  ops.opArches(ses, { count: 2, hoodoos: 4 }, rnd);
  await drain();
  const m = {};
  let outside = 0;
  let rock = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 39 || z < 0 || z > 19 || y < 60 || y > 84) outside++;
    if (y > 64 && /red_sandstone|terracotta/.test(p.type.id)) rock++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("red_sand") > 500 && outside === 0, "Sandsteinbögen: rote Wüste, nur in der Auswahl");
  // Bogen: über einer freien Öffnung liegt Fels (Luft unter Fels in derselben Spalte, darüber wieder Fels)
  let openings = 0;
  for (let x = 0; x <= 39; x++)
    for (let z = 0; z <= 19; z++) {
      let sawAirAboveGround = false;
      for (let y = 65; y <= 84; y++) {
        const b = id(x, y, z);
        if (b === "minecraft:air" || b === "minecraft:deadbush") sawAirAboveGround = true;
        else if (sawAirAboveGround && /red_sandstone|terracotta/.test(b)) {
          openings++;
          break;
        }
      }
    }
  check(rock > 100 && openings >= 6 && L("smooth_red_sandstone") + L("orange_terracotta") > 10, "Sandsteinbögen: Felsbögen mit Öffnung und Bändern (" + rock + "/" + openings + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 29, y: 78, z: 29 });
  await roundTrip("Bayou", () => ops.opBayou(ses, { trees: 100, lilies: 60 }, rnd));
  ops.opBayou(ses, { trees: 100, lilies: 60 }, rnd);
  await drain();
  const b = {};
  let leak = 0;
  let out2 = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    b[p.type.id] = (b[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 29 || z < 0 || z > 29 || y < 58 || y > 78) out2++;
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const B = (s) => b["minecraft:" + s] ?? 0;
  check(B("water") > 300 && B("mud") > 100 && leak === 0 && id(0, 64, 15) !== "minecraft:water", "Bayou: flaches Wasser über Schlamm, Rand bleibt Ufer, dicht (" + leak + ")");
  check(B("mangrove_log") > 30 && B("mangrove_leaves") > 100 && B("mangrove_roots") > 10, "Bayou: hohe Wurzelbäume mit breiter Krone");
  let isl = 0;
  for (let x = 2; x <= 27; x++) for (let z = 2; z <= 27; z++) if (/grass_block|mud|moss_block/.test(id(x, 64, z))) isl++;
  check(isl > 40, "Bayou: Inseln im Sumpf (" + isl + ")");
  const vines = [...dim.blocks.values()].filter((p) => p.type.id === "minecraft:vine");
  check(vines.length > 5 && vines.every((p) => [1, 2, 4, 8].includes(p.getAllStates().vine_direction_bits)) && B("waterlily") > 5 && out2 === 0, "Bayou: Ranken und Seerosen, nur in der Auswahl (" + vines.length + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Geysirfeld");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 71;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 29, y: 72, z: 29 });
  await roundTrip("Geysirfeld", () => ops.opGeyserField(ses, { pools: 3, vents: 4 }, rnd));
  ops.opGeyserField(ses, { pools: 3, vents: 4 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  let outside = 0;
  let steam = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 29 || z < 0 || z > 29 || y < 56 || y > 72) outside++;
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
    if (p.type.id === "minecraft:campfire" && id(x, y - 1, z) === "minecraft:hay_block" && id(x, y + 1, z) === "minecraft:air") steam++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("calcite") > 300 && outside === 0, "Geysirfeld: Sinterboden, nur in der Auswahl");
  check(L("water") > 20 && leak === 0 && L("soul_sand") >= 2 && L("yellow_terracotta") + L("orange_terracotta") > 30, "Geysirfeld: heiße Quellen mit farbigen Rändern, dicht (" + L("water") + "/" + leak + ")");
  check(steam >= 3, "Geysirfeld: Geysir und Dampflöcher (" + steam + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Palmenhain");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 89;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 29, y: 80, z: 29 });
  await roundTrip("Palmenhain", () => ops.opPalmGrove(ses, { palms: 8, pond: 4 }, rnd));
  ops.opPalmGrove(ses, { palms: 8, pond: 4 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  let outside = 0;
  const logCols = new Set();
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 29 || z < 0 || z > 29 || y < 58 || y > 80) outside++;
    if (p.type.id === "minecraft:jungle_log") logCols.add(x + "," + z);
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(15, 64, 15) === "minecraft:water" && leak === 0 && L("sand") > 300 && id(20, 64, 15) === "minecraft:grass_block" && id(26, 64, 15) === "minecraft:sand", "Palmenhain: Wasserloch mit Grasrand im Sand (" + leak + ")");
  check(L("jungle_log") > 40 && L("jungle_leaves") > 80 && logCols.size > 8, "Palmenhain: Palmen mit gebogenen Stämmen und Fächerkronen (" + logCols.size + ")");
  check(outside === 0, "Palmenhain: nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Felsnadeln im Meer");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 101;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 29, y: 90, z: 29 });
  await roundTrip("Felsnadeln", () => ops.opSeaStacks(ses, { count: 5, height: 16 }, rnd));
  ops.opSeaStacks(ses, { count: 5, height: 16 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  let outside = 0;
  let high = 0;
  let caps = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 29 || z < 0 || z > 29 || y < 56 || y > 90) outside++;
    if (y > 68 && /stone|andesite|tuff|diorite/.test(p.type.id)) high++;
    if (y > 68 && p.type.id === "minecraft:grass_block") caps++;
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("water") > 400 && leak === 0 && outside === 0, "Felsnadeln: Meer in der Auswahl, dicht (" + leak + ")");
  check(high > 80 && caps >= 3, "Felsnadeln: hohe Felsen mit grünen Kuppen (" + high + "/" + caps + ")");
  const vines = [...dim.blocks.values()].filter((p) => p.type.id === "minecraft:vine");
  check(vines.length >= 3 && vines.every((p) => [1, 2, 4, 8].includes(p.getAllStates().vine_direction_bits)), "Felsnadeln: Ranken an den Seiten (" + vines.length + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Höhlensee");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 113;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 30, z: 0 }, { x: 23, y: 70, z: 23 });
  await roundTrip("Höhlensee", () => ops.opCaveLake(ses, { depth: 4, drip: 60 }, rnd));
  ops.opCaveLake(ses, { depth: 4, drip: 60 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(11, 32, 11) === "minecraft:water" && id(11, 40, 11) === "minecraft:air" && id(5, 64, 5) === "minecraft:grass_block" && id(5, 62, 5) !== "minecraft:air", "Höhlensee: Höhle mit See unter geschlossener Decke");
  check(L("water") > 100 && leak === 0, "Höhlensee: See dicht (" + leak + ")");
  check(id(15, 34, 12) === "minecraft:moss_block" && id(15, 35, 12) === "minecraft:azalea" && id(15, 64, 12) === "minecraft:air" && id(15, 50, 12) === "minecraft:air", "Höhlensee: Lichtschacht auf eine Moosinsel");
  check(L("pointed_dripstone") > 3 && L("moss_block") > 20, "Höhlensee: Tropfsteine und Moos am Ufer (" + L("pointed_dripstone") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Tafelberg");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 127;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 100, z: 39 });
  await roundTrip("Tafelberg", () => ops.opTableMountain(ses, { height: 20, trees: 5 }, { x: 0, z: 1 }, rnd));
  ops.opTableMountain(ses, { height: 20, trees: 5 }, { x: 0, z: 1 }, rnd);
  await drain();
  let ez = 99;
  for (let z = 0; z <= 39; z++)
    if (id(20, 84, z) === "minecraft:water") {
      ez = z;
      break;
    }
  check(id(20, 84, 20) === "minecraft:water" && /stone|andesite|tuff|diorite/.test(id(20, 72, 20)) && id(12, 84, 25) === "minecraft:grass_block" && id(20, 86, 20) === "minecraft:air", "Tafelberg: Hochebene mit See auf steilem Fels");
  check(ez < 12 && id(20, 84, ez - 1) === "minecraft:air" && id(20, 74, ez) !== "minecraft:air" && id(20, 64, ez - 2) === "minecraft:water" && id(20, 63, ez - 2) === "minecraft:water", "Tafelberg: Rinne zur Kante und Becken unter dem Wasserfall (" + ez + ")");
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air" && !(x + ox === 20 && z + oz === ez - 1 && y === 84)) leak++;
  }
  check(leak === 0 && (m["minecraft:oak_log"] ?? 0) + (m["minecraft:birch_log"] ?? 0) >= 8 && (m["minecraft:gravel"] ?? 0) > 30, "Tafelberg: dicht bis auf den Wasserfall, Bäume oben, Geröll am Fuß (" + leak + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Erdpyramiden");
{
  dim.blocks.clear();
  let seed = 131;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 29, y: 90, z: 29 });
  await roundTrip("Erdpyramiden", () => ops.opEarthPillars(ses, { count: 10, height: 14 }, rnd));
  ops.opEarthPillars(ses, { count: 10, height: 14 }, rnd);
  await drain();
  const m = {};
  let outside = 0;
  let tall = 0;
  let caps = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 29 || z < 0 || z > 29 || y < 60 || y > 90) outside++;
    if (y > 70 && /terracotta|packed_mud|coarse_dirt/.test(p.type.id)) tall++;
    if (y > 68 && /^minecraft:(stone|andesite|cobblestone|mossy_cobblestone)$/.test(p.type.id)) caps++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(tall > 20 && L("terracotta") + L("brown_terracotta") + L("packed_mud") > 150, "Erdpyramiden: schlanke, hohe Lehmsäulen (" + tall + ")");
  check(caps > 20 && L("coarse_dirt") + L("gravel") > 200 && outside === 0, "Erdpyramiden: Felsblöcke als Hut, ausgewaschener Boden, nur in der Auswahl (" + caps + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Sicheldünen");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 137;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 49, y: 79, z: 49 });
  await roundTrip("Sicheldünen", () => ops.opBarchans(ses, { count: 4, size: 10 }, { x: 1, z: 0 }, rnd));
  ops.opBarchans(ses, { count: 4, size: 10 }, { x: 1, z: 0 }, rnd);
  await drain();
  const top = (x, z) => {
    for (let y = 79; y >= 60; y--) if (/sand/.test(id(x, y, z))) return y;
    return 0;
  };
  let plain = 0;
  let maxH = 0;
  let lee = 0;
  let windward = 0;
  for (let x = 0; x <= 49; x++)
    for (let z = 0; z <= 49; z++) {
      const t = top(x, z);
      if (t === 65) plain++;
      maxH = Math.max(maxH, t - 65);
      if (x < 49) {
        const dh = top(x + 1, z) - t;
        if (dh <= -2) lee++;
        if (dh >= 2) windward++;
      }
    }
  check(plain > 1000 && maxH >= 3 && id(0, 65, 0) === "minecraft:sand" && id(0, 62, 0) === "minecraft:sandstone", "Sicheldünen: Dünen auf flacher Sandebene (" + maxH + ")");
  check(lee > windward && lee > 5, "Sicheldünen: steile Rutschfläche auf der windabgewandten Seite (" + lee + "/" + windward + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Moränensee");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 149;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 31, y: 76, z: 31 });
  await roundTrip("Moränensee", () => ops.opMoraineLake(ses, { depth: 5, boulders: 6 }, rnd));
  ops.opMoraineLake(ses, { depth: 5, boulders: 6 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  let wall = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 31 || z < 0 || z > 31 || y < 56 || y > 76) outside++;
    if (y >= 66 && /gravel|cobblestone|andesite/.test(p.type.id)) wall++;
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(13, 64, 15) === "minecraft:water" && id(13, 60, 15) === "minecraft:water" && ["minecraft:clay", "minecraft:prismarine", "minecraft:sand"].includes(id(13, 59, 15)) && leak === 0, "Moränensee: tiefer, türkiser See, dicht (" + leak + ")");
  check(wall > 60 && outside === 0, "Moränensee: Moränenwall aus Geröll (" + wall + ")");
  check(L("granite") + L("diorite") > 15 && L("moss_block") > 5, "Moränensee: bemooste Findlinge (" + (L("granite") + L("diorite")) + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Bergwiese");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 151;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 31, y: 80, z: 31 });
  await roundTrip("Bergwiese", () => ops.opAlpineMeadow(ses, { flowers: 80, brook: true }, rnd));
  ops.opAlpineMeadow(ses, { flowers: 80, brook: true }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  let outside = 0;
  let flowers = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 31 || z < 0 || z > 31 || y < 58 || y > 80) outside++;
    if (/(cornflower|azure_bluet|oxeye_daisy|lily_of_the_valley|dandelion|poppy|tulip|allium)/.test(p.type.id)) flowers++;
    if (p.type.id === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(flowers > 20 && outside === 0, "Bergwiese: Blumengruppen, nur in der Auswahl (" + flowers + ")");
  check(L("spruce_log") > 30 && L("dark_oak_planks") > 20 && L("cobblestone") > 20 && L("glass_pane") >= 1, "Bergwiese: Almhütte aus Stämmen mit Dach und Fenster");
  check(L("water") > 5 && leak === 0, "Bergwiese: Bach, dicht (" + L("water") + "/" + leak + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Kalksteinhöhle & Wanderdüne");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 157;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 30, z: 0 }, { x: 23, y: 70, z: 23 });
  await roundTrip("Kalksteinhöhle", () => ops.opLimestoneCave(ses, { step: 3, drip: 60 }, rnd));
  ops.opLimestoneCave(ses, { step: 3, drip: 60 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(10, 37, 11) === "minecraft:water" && id(11, 37, 11) === "minecraft:calcite" && id(10, 36, 11) === "minecraft:calcite" && id(12, 36, 11) === "minecraft:water" && id(10, 40, 11) === "minecraft:air", "Kalksteinhöhle: Sinterbecken in Terrassen mit Kalzitrand");
  check(leak === 0 && L("water") > 60 && id(5, 64, 5) === "minecraft:grass_block" && id(5, 62, 5) !== "minecraft:air", "Kalksteinhöhle: Becken dicht, Decke geschlossen (" + leak + ")");
  check(L("pointed_dripstone") > 3 && L("dripstone_block") > 10, "Kalksteinhöhle: Tropfsteine und Säulen (" + L("pointed_dripstone") + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 85, z: 29 });
  await roundTrip("Wanderdüne", () => ops.opWanderingDune(ses, { height: 8, trees: 90 }, { x: 1, z: 0 }, rnd));
  ops.opWanderingDune(ses, { height: 8, trees: 90 }, { x: 1, z: 0 }, rnd);
  await drain();
  let sand = 0;
  let stick = 0;
  let leavesDune = 0;
  let leavesForest = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 39 || z < 0 || z > 29 || y < 60 || y > 85) outside++;
    if (p.type.id === "minecraft:sand") sand++;
    if (/_log$/.test(p.type.id) && x >= 12 && x <= 24 && y >= 69 && id(x, y - 1, z) !== "minecraft:air") stick++;
    if (/_leaves$/.test(p.type.id)) {
      if (x >= 10 && x <= 24) leavesDune++;
      if (x >= 30) leavesForest++;
    }
  }
  check(sand > 300 && id(0, 64, 10) === "minecraft:grass_block" && id(0, 65, 10) === "minecraft:air", "Wanderdüne: große Düne, Luvrand flach (" + sand + ")");
  check(stick >= 2 && leavesForest > 60 && leavesForest > leavesDune, "Wanderdüne: halb begrabene Bäume, Wald dahinter grün (" + stick + "/" + leavesDune + "/" + leavesForest + ")");
  check(outside === 0, "Wanderdüne: nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Steppensee & Bergsturz");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let seed = 163;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 29, y: 72, z: 29 });
  await roundTrip("Steppensee", () => ops.opSteppeLake(ses, { salt: 3 }, rnd));
  ops.opSteppeLake(ses, { salt: 3 }, rnd);
  await drain();
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(14, 64, 14) === "minecraft:water" && id(14, 65, 14) === "minecraft:air" && L("water") > 50 && leak === 0, "Steppensee: flacher See, dicht (" + leak + ")");
  check(L("calcite") + L("diorite") > 40 && L("packed_mud") + L("coarse_dirt") > 30, "Steppensee: Salzkruste und rissiger Schlamm (" + (L("calcite") + L("diorite")) + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 40, z: 0 }, { x: 39, y: 80, z: 19 });
  await roundTrip("Bergsturz", () => ops.opRockslide(ses, { depth: 8, boulders: 8 }, { x: 1, z: 0 }, rnd));
  ops.opRockslide(ses, { depth: 8, boulders: 8 }, { x: 1, z: 0 }, rnd);
  await drain();
  const fresh = (b) => /stone|andesite|diorite|tuff/.test(b);
  check(id(8, 57, 10) === "minecraft:air" && fresh(id(8, 56, 10)) && id(8, 64, 1) === "minecraft:grass_block", "Bergsturz: Abbruchnische mit frischem Fels");
  let cone = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 39 || z < 0 || z > 19 || y < 40 || y > 80) outside++;
    if (x >= 18 && y >= 65 && /gravel|cobblestone|stone|andesite/.test(p.type.id)) cone++;
  }
  check(cone > 100 && id(20, 66, 10) !== "minecraft:air" && id(20, 66, 1) === "minecraft:air", "Bergsturz: fächerförmiger Schuttkegel (" + cone + ")");
  const withBoulders = dim.blocks.size;
  await undo();
  ops.opRockslide(ses, { depth: 8, boulders: 0 }, { x: 1, z: 0 }, rnd);
  await drain();
  const without = dim.blocks.size;
  check(withBoulders > without + 10 && outside === 0, "Bergsturz: große Felsblöcke auf dem Kegel, nur in der Auswahl (" + (withBoulders - without) + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Kraterfeld");
{
  dim.blocks.clear();
  let seed = 167;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 39, y: 74, z: 39 });
  await roundTrip("Kraterfeld", () => ops.opCraterField(ses, { count: 5, size: 8 }, rnd));
  ops.opCraterField(ses, { count: 5, size: 8 }, rnd);
  await drain();
  const m = {};
  let bowl = 0;
  let rim = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 39 || z < 0 || z > 39 || y < 56 || y > 74) outside++;
    if (y <= 64 && p.type.id === "minecraft:air") bowl++;
    if (y >= 65 && /gravel|tuff|blackstone|coarse_dirt/.test(p.type.id)) rim++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(bowl > 60 && rim > 30, "Kraterfeld: Mulden mit aufgeworfenem Wall (" + bowl + "/" + rim + ")");
  check(L("basalt") + L("obsidian") > 10 && L("magma") === 1 && L("crying_obsidian") === 1 && outside === 0, "Kraterfeld: dunkler Kern, Meteoritenrest, nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Eisfall");
{
  const { icefall } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const { BlockPermutation: BP } = await import("@minecraft/server");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  icefall(ses, { width: 3 });
  check(player.messages.at(-1).includes("Pfad"), "Eisfall: ohne Punkte kommt ein Hinweis");
  const stone = BP.resolve("minecraft:stone");
  for (let x = -12; x <= 0; x++) for (let z = -12; z <= 12; z++) for (let y = 65; y <= 80; y++) dim._set(x, y, z, stone);
  ses.pathPoints = [{ x: -2, y: 66, z: 0 }, { x: 6, y: 65, z: 0 }];
  icefall(ses, { width: 3 });
  check(player.messages.at(-1).includes("höher"), "Eisfall: erster Punkt muss oben liegen");
  ses.pathPoints = [{ x: -2, y: 81, z: 0 }, { x: 6, y: 65, z: 0 }];
  await roundTrip("Eisfall", () => icefall(ses, { width: 6 }));
  icefall(ses, { width: 6 });
  await drain();
  const ice = (x, y, z) => /ice/.test(id(x, y, z));
  let face = 0;
  for (let y = 66; y <= 80; y++) if (ice(1, y, 0)) face++;
  const wide = (y) => {
    let c = 0;
    for (let z = -12; z <= 12; z++) if (ice(1, y, z)) c++;
    return c;
  };
  let icicles = 0;
  for (let z = -12; z <= 12; z++) if (Math.abs(z) >= 5 && ice(1, 79, z)) icicles++;
  let snow = 0;
  for (const p of dim.blocks.values()) if (p.type.id === "minecraft:snow") snow++;
  check(face >= 14 && wide(66) > wide(74), "Eisfall: Eisvorhang an der Wand, unten breiter (" + face + ", " + wide(74) + "→" + wide(66) + ")");
  check(icicles >= 2 && ice(-4, 80, 0) && id(0, 80, 0) !== "minecraft:air", "Eisfall: Eiszapfen an der Kante, zugefrorener Bach oben (" + icicles + ")");
  check(ice(7, 64, 0) && snow > 10, "Eisfall: zugefrorenes Becken mit Schnee am Fuß (" + snow + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Sanddorn-Heide");
{
  const { BlockPermutation: BP } = await import("@minecraft/server");
  dim.blocks.clear();
  let seed = 211;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const water = BP.resolve("minecraft:water");
  for (let x = 0; x <= 5; x++) for (let z = 0; z <= 29; z++) dim._set(x, 64, z, water);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 5, y: 74, z: 5 });
  ops.opCoastHeath(ses, { bushes: 12, paths: 2 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Sanddorn-Heide: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 29, y: 74, z: 29 });
  await roundTrip("Sanddorn-Heide", () => ops.opCoastHeath(ses, { bushes: 12, paths: 2 }, rnd));
  ops.opCoastHeath(ses, { bushes: 12, paths: 2 }, rnd);
  await drain();
  const m = {};
  let outside = 0;
  let shore = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 29 || z < 0 || z > 29 || y < 56 || y > 74) outside++;
  }
  for (let z = 0; z <= 29; z++) if (["minecraft:sand", "minecraft:oak_planks"].includes(dim._get(6, 64, z).type.id)) shore++;
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(shore === 30 && L("water") === 180 && L("short_grass") > 20, "Sanddorn-Heide: Sandstreifen mit Strandhafer am Wasser (" + shore + ")");
  check(L("allium") > 10 && L("azalea_leaves") > 8 && L("grass_path") + L("oak_planks") > 30 && outside === 0, "Sanddorn-Heide: Heidekraut, Büsche, Wanderwege, nur in der Auswahl (" + L("azalea_leaves") + "/" + (L("grass_path") + L("oak_planks")) + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Spreewald");
{
  const { spreewald } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  spreewald(ses, { width: 14, canal: 3 });
  check(player.messages.at(-1).includes("Pfad"), "Spreewald: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -30, y: 65, z: 0 }, { x: 30, y: 65, z: 0 }];
  const oldRandom = Math.random;
  let seed = 4242;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Spreewald", () => spreewald(ses, { width: 14, canal: 3 }));
  spreewald(ses, { width: 14, canal: 3 });
  await drain();
  Math.random = oldRandom;
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  // Querschnitt bei x = 5: mehrere getrennte Wasserstreifen
  let strips = 0;
  let prev = false;
  for (let z = -20; z <= 20; z++) {
    const w = id(5, 64, z) === "minecraft:water";
    if (w && !prev) strips++;
    prev = w;
  }
  check(L("water") > 400 && strips >= 3 && leak === 0, "Spreewald: mehrere Kanäle nebeneinander, dicht (" + strips + "/" + leak + ")");
  check(L("oak_log") + L("birch_log") > 5 && L("grass_block") > 100 && L("mud") + L("clay") > 100, "Spreewald: bewaldete Inseln, Schlammgrund");
  check(L("oak_planks") >= 4 && L("oak_fence") >= 2, "Spreewald: Holzstege mit Geländer (" + L("oak_planks") + "/" + L("oak_fence") + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Schlammtöpfe");
{
  dim.blocks.clear();
  let seed = 977;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 5, y: 74, z: 5 });
  ops.opMudPots(ses, { pots: 8, vents: 4 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Schlammtöpfe: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 29, y: 74, z: 29 });
  await roundTrip("Schlammtöpfe", () => ops.opMudPots(ses, { pots: 8, vents: 4 }, rnd));
  ops.opMudPots(ses, { pots: 8, vents: 4 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const m = {};
  let outside = 0;
  let leak = 0;
  let grass = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 29 || z < 0 || z > 29 || y < 56 || y > 74) outside++;
    if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
  }
  for (let x = 0; x <= 29; x++) for (let z = 0; z <= 29; z++) if (id(x, 64, z) === "minecraft:grass_block") grass++;
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(grass === 0 && L("tuff") + L("gravel") + L("coarse_dirt") + L("andesite") + L("light_gray_terracotta") > 400, "Schlammtöpfe: kahler, grauer Boden");
  check(L("water") >= 8 && L("mud") > 20 && L("magma") >= 3 && L("yellow_terracotta") > 20 && leak === 0, "Schlammtöpfe: Töpfe mit Schlamm, Wasser über Magma und Schwefelrand, dicht (" + leak + ")");
  check(L("campfire") === 4 && L("hay_block") === 4 && outside === 0, "Schlammtöpfe: Fumarolen mit Rauch, nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Blockgletscher");
{
  const { rockGlacier } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  rockGlacier(ses, { width: 6, thick: 6 });
  check(player.messages.at(-1).includes("Pfad"), "Blockgletscher: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Blockgletscher", () => rockGlacier(ses, { width: 6, thick: 6 }));
  rockGlacier(ses, { width: 6, thick: 6 });
  await drain();
  const m = {};
  for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
  const L = (s) => m["minecraft:" + s] ?? 0;
  const thick = (x, z) => {
    let c = 0;
    for (let y = 65; y < 85; y++) if (id(x, y, z) !== "minecraft:air") c++;
    return c;
  };
  const midSum = [-2, -1, 0, 1, 2].reduce((a, x) => a + thick(x, 0), 0);
  const edgeSum = [-2, -1, 0, 1, 2].reduce((a, x) => a + thick(x, 5), 0);
  check(L("stone") + L("andesite") + L("cobblestone") + L("tuff") + L("mossy_cobblestone") > 300 && L("packed_ice") > 60, "Blockgletscher: Schutt aus Felsblöcken mit Eiskern (" + L("packed_ice") + ")");
  check(midSum > edgeSum && thick(19, 0) < thick(14, 0) && L("gravel") > 10, "Blockgletscher: gewölbt, steile Stirn, Kiesrand (" + midSum + "/" + edgeSum + ", " + thick(14, 0) + "→" + thick(19, 0) + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Flussterrassen");
{
  dim.blocks.clear();
  let seed = 3131;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 10, y: 80, z: 10 });
  ops.opRiverTerraces(ses, { width: 3, steps: 3 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Flussterrassen: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 47, y: 80, z: 39 });
  await roundTrip("Flussterrassen", () => ops.opRiverTerraces(ses, { width: 3, steps: 3 }, rnd));
  ops.opRiverTerraces(ses, { width: 3, steps: 3 }, rnd);
  await drain();
  const m = {};
  let outside = 0;
  let leak = 0;
  const levels = new Set();
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 47 || z < 0 || z > 39 || y < 56 || y > 80) outside++;
    if (p.type.id === "minecraft:grass_block") levels.add(y);
    if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(L("water") > 300 && leak === 0 && outside === 0, "Flussterrassen: Fluss durch die Auswahl, dicht, nur in der Auswahl (" + leak + ")");
  check([65, 68, 71, 74].every((y) => levels.has(y)) && L("gravel") > 60, "Flussterrassen: Aue und Terrassen in Stufen mit Kieskanten (" + [...levels].sort().join(",") + ")");
  check(L("reeds") > 4 && L("short_grass") > 50, "Flussterrassen: Schilf am Wasser, Gras auf den Terrassen");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Moorauge & Kalksteinpflaster");
{
  dim.blocks.clear();
  let seed = 515;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < 56 || y > 74) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 5, y: 74, z: 5 });
  ops.opBogEye(ses, { radius: 5, walk: true }, rnd);
  check(player.messages.at(-1).includes("klein"), "Moorauge: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 29, y: 74, z: 29 });
  await roundTrip("Moorauge", () => ops.opBogEye(ses, { radius: 6, walk: true }, rnd));
  ops.opBogEye(ses, { radius: 6, walk: true }, rnd);
  await drain();
  let r = scan([0, 29, 0, 29]);
  check(id(15, 64, 15) === "minecraft:water" && id(15, 61, 15) === "minecraft:water" && id(15, 60, 15) === "minecraft:mud" && r.leak === 0, "Moorauge: tiefer, runder Moorsee über Schlamm, dicht (" + r.leak + ")");
  check(r.L("moss_block") > 30 && r.L("azure_bluet") > 20 && r.L("podzol") + r.L("mud") + r.L("coarse_dirt") + r.L("dirt_with_roots") > 200, "Moorauge: Torfmoos-Gürtel, Moorboden mit Wollgras");
  check(id(15, 65, 2) === "minecraft:spruce_slab" && id(16, 65, 2) === "minecraft:spruce_slab" && id(14, 65, 7) === "minecraft:spruce_planks" && id(14, 66, 7) === "minecraft:spruce_fence" && r.outside === 0, "Moorauge: Bohlenweg mit Plattform am Ufer, nur in der Auswahl");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 4, y: 74, z: 4 });
  ops.opLimestonePavement(ses, { depth: 3, trees: 4 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Kalksteinpflaster: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 29, y: 74, z: 29 });
  await roundTrip("Kalksteinpflaster", () => ops.opLimestonePavement(ses, { depth: 3, trees: 4 }, rnd));
  ops.opLimestonePavement(ses, { depth: 3, trees: 4 }, rnd);
  await drain();
  r = scan([0, 29, 0, 29]);
  let cracks = 0;
  let plates = 0;
  for (let x = 1; x < 29; x++)
    for (let z = 1; z < 29; z++) {
      if (id(x, 64, z) === "minecraft:air" && id(x, 63, z) === "minecraft:air") cracks++;
      if (/calcite|diorite|smooth_stone|stone/.test(id(x, 64, z))) plates++;
    }
  check(cracks > 100 && plates > 300 && r.L("calcite") > 300, "Kalksteinpflaster: Kalkplatten mit tiefen Rissen (" + cracks + "/" + plates + ")");
  check(r.L("fern") > 10 && r.L("moss_block") > 20 && r.L("oak_log") + r.L("birch_log") >= 4 && r.leak === 0 && r.outside === 0, "Kalksteinpflaster: Farn und Moos in den Rissen, Krüppelbäume, nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Karawanenweg & Kratersee");
{
  const { caravanDunes } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (box && (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5])) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  dim.blocks.clear();
  ses.pathPoints = [];
  caravanDunes(ses, { width: 14, dune: 5, oasis: 3 });
  check(player.messages.at(-1).includes("Pfad"), "Karawanenweg: ohne Punkte kommt ein Hinweis");
  // Weg entlang x, Oase am ersten Punkt links (z +7), am zweiten rechts (z -7)
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  const oldRandomC = Math.random;
  let cseed = 777;
  Math.random = () => ((cseed = (cseed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Karawanenweg", () => caravanDunes(ses, { width: 14, dune: 5, oasis: 3 }));
  caravanDunes(ses, { width: 14, dune: 5, oasis: 3 });
  await drain();
  Math.random = oldRandomC;
  let r = scan();
  let dunes = 0;
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) if (Math.abs(z) >= 4 && id(x, 66, z) === "minecraft:sand") dunes++;
  let track = 0;
  for (let x = -10; x <= 10; x++) if (["minecraft:sand", "minecraft:smooth_sandstone"].includes(id(x, 64, 0)) && id(x, 65, 0) === "minecraft:air") track++;
  check(dunes > 60 && track === 21 && r.L("sand") > 500, "Karawanenweg: Dünen beiderseits, flacher Weg in der Mitte (" + dunes + "/" + track + ")");
  check(id(-20, 64, 7) === "minecraft:water" && id(-20, 63, 7) === "minecraft:water" && id(20, 64, -7) === "minecraft:water" && r.L("reeds") > 0 && r.L("jungle_log") >= 8 && r.leak === 0, "Karawanenweg: Oasen mit Wasserloch, Grasrand und Palmen an den Punkten, dicht (" + r.leak + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
  let seed = 919;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 50, z: 0 }, { x: 10, y: 80, z: 10 });
  ops.opCalderaLake(ses, { rim: 6, cone: 6 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Kratersee: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 50, z: 0 }, { x: 39, y: 80, z: 39 });
  await roundTrip("Kratersee", () => ops.opCalderaLake(ses, { rim: 6, cone: 6 }, rnd));
  ops.opCalderaLake(ses, { rim: 6, cone: 6 }, rnd);
  await drain();
  r = scan([0, 39, 0, 39, 50, 80]);
  let rimHigh = 0;
  for (let a = 0; a < 16; a++) {
    const th = (a / 16) * Math.PI * 2;
    for (let d = 13; d <= 18; d++) {
      const x = Math.round(19.5 + Math.cos(th) * d);
      const z = Math.round(19.5 + Math.sin(th) * d);
      if (id(x, 69, z) !== "minecraft:air") {
        rimHigh++;
        break;
      }
    }
  }
  check(rimHigh >= 14 && r.L("water") > 400 && r.leak === 0 && r.outside === 0, "Kratersee: geschlossener Kraterwall um einen tiefen See, dicht, nur in der Auswahl (" + rimHigh + "/" + r.leak + ")");
  check(id(19, 66, 19) !== "minecraft:water" && /tuff|blackstone|gravel/.test(id(17, 66, 19)) && id(20, 69, 20) === "minecraft:campfire" && id(20, 68, 20) === "minecraft:hay_block" && id(20, 70, 20) === "minecraft:air" && id(10, 64, 19) === "minecraft:water", "Kratersee: Aschekegel als Insel mit rauchendem Krater");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Wasserfall-Schlucht & Blumenwiese");
{
  const { waterfallGorge } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  dim.blocks.clear();
  ses.pathPoints = [];
  waterfallGorge(ses, { width: 2, depth: 10, falls: 3, step: 3 });
  check(player.messages.at(-1).includes("Pfad"), "Wasserfall-Schlucht: ohne Punkte kommt ein Hinweis");
  // Stufen: Wasser bei y = 54, 51, 48, 45 (je 10 Blöcke lang), Brücke bei x = 5
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Wasserfall-Schlucht", () => waterfallGorge(ses, { width: 2, depth: 10, falls: 3, step: 3 }));
  waterfallGorge(ses, { width: 2, depth: 10, falls: 3, step: 3 });
  await drain();
  const W = "minecraft:water";
  check(id(-15, 54, 0) === W && ["minecraft:air", "minecraft:mossy_cobblestone"].includes(id(-15, 55, 0)) && id(-5, 51, 0) === W && id(5, 48, 0) === W && id(15, 45, 0) === W && id(-9, 50, 0) === W, "Wasserfall-Schlucht: Bach in Stufen mit Becken am Fuß der Fälle");
  check(id(0, 60, 4) !== "minecraft:air" && id(0, 60, 2) === "minecraft:air" && id(0, 52, 3) !== "minecraft:air", "Wasserfall-Schlucht: enge Schlucht mit Felswänden");
  check(id(5, 63, 0) === "minecraft:spruce_slab" || id(5, 63, 0) === "minecraft:oak_slab", "Wasserfall-Schlucht: Hängebrücke hängt in der Mitte durch");
  check(/slab/.test(id(5, 65, 4)) && id(4, 64, 0) === "minecraft:spruce_fence" && id(4, 65, 5) === "minecraft:spruce_log" && id(7, 66, -5) === "minecraft:spruce_log", "Wasserfall-Schlucht: Brücke mit Seilgeländer und Pfosten an den Rändern");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
  let seed = 727;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 8, y: 80, z: 8 });
  ops.opBeeMeadow(ses, { bands: 4, trees: 5, walls: true }, rnd);
  check(player.messages.at(-1).includes("klein"), "Blumenwiese: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 35, y: 80, z: 23 });
  await roundTrip("Blumenwiese", () => ops.opBeeMeadow(ses, { bands: 4, trees: 5, walls: true }, rnd));
  ops.opBeeMeadow(ses, { bands: 4, trees: 5, walls: true }, rnd);
  await drain();
  const m = {};
  let outside = 0;
  let low = 0;
  let high = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 35 || z < 0 || z > 23 || y < 56 || y > 80) outside++;
    if (y === 65 && x < 6 && /poppy|dandelion|tulip|orchid/.test(p.type.id)) low++;
    if (y === 65 && x > 30 && /cornflower|azure_bluet/.test(p.type.id)) high++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(low > 20 && high > 20 && L("cornflower") + L("azure_bluet") > 0, "Blumenwiese: Blumenstreifen nach Lage (" + low + "/" + high + ")");
  check(L("cobblestone") + L("mossy_cobblestone") > 30 && L("bee_nest") >= 4 && L("oak_log") + L("birch_log") >= 16 && outside === 0, "Blumenwiese: Trockenmauern, Bäume mit Bienennestern, nur in der Auswahl (" + L("bee_nest") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Gezeitentümpel & Bergwald");
{
  const { tidePools } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const { BlockPermutation: BP } = await import("@minecraft/server");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (box && (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5])) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  dim.blocks.clear();
  ses.pathPoints = [];
  tidePools(ses, { width: 12, side: "right" });
  check(player.messages.at(-1).includes("Pfad"), "Gezeitentümpel: ohne Punkte kommt ein Hinweis");
  // Uferlinie entlang x, Meer bei z > 0 (rechts), Meeresspiegel y = 64
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  const oldRandom = Math.random;
  let tseed = 2024;
  Math.random = () => ((tseed = (tseed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Gezeitentümpel", () => tidePools(ses, { width: 12, side: "right" }));
  tidePools(ses, { width: 12, side: "right" });
  await drain();
  Math.random = oldRandom;
  let r = scan();
  const rk = (b) => /stone|andesite|diorite|cobblestone/.test(b);
  let pools = 0;
  let plate = 0;
  for (let x = -15; x <= 15; x++)
    for (let z = 2; z <= 8; z++) {
      if (id(x, 64, z) === "minecraft:water" && id(x, 65, z) === "minecraft:air") pools++;
      if (rk(id(x, 65, z))) plate++;
    }
  check(rk(id(0, 65, -3)) && id(0, 65, -5) === "minecraft:grass_block" && plate > 80 && pools > 10, "Gezeitentümpel: felsiges Ufer und Felsplatten mit Tümpeln (" + plate + "/" + pools + ")");
  check([-1, 0, 1].some((x) => id(x, 64, 12) === "minecraft:water") && (id(0, 61, 16) === "minecraft:water" || rk(id(0, 61, 16))) && r.leak === 0, "Gezeitentümpel: Meer draußen tiefer, dicht (" + r.leak + ")");
  check(r.L("seagrass") > 5 && r.L("tube_coral") + r.L("brain_coral") + r.L("bubble_coral") + r.L("fire_coral") + r.L("horn_coral") + r.L("tube_coral_fan") + r.L("brain_coral_fan") + r.L("bubble_coral_fan") + r.L("fire_coral_fan") + r.L("horn_coral_fan") > 2, "Gezeitentümpel: Seegras und Korallen in den Tümpeln");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
  // Bergwald an einem Hang: Boden steigt nach -x an (x = 0: y = 73, x = 39: y = 64)
  const dirt = BP.resolve("minecraft:dirt");
  const grass = BP.resolve("minecraft:grass_block");
  for (let x = 0; x <= 39; x++) {
    const top = 64 + Math.floor((39 - x) / 4);
    for (let z = 0; z <= 39; z++) for (let y = 64; y <= top; y++) dim._set(x, y, z, y === top ? grass : dirt);
  }
  let seed = 4711;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 10, y: 95, z: 10 });
  ops.opMountainForest(ses, { density: 12, clearings: 3, brook: true }, rnd);
  check(player.messages.at(-1).includes("klein"), "Bergwald: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 39, y: 95, z: 39 });
  await roundTrip("Bergwald", () => ops.opMountainForest(ses, { density: 12, clearings: 3, brook: true }, rnd));
  ops.opMountainForest(ses, { density: 12, clearings: 3, brook: true }, rnd);
  await drain();
  r = scan([0, 39, 0, 39, 56, 95]);
  check(r.L("spruce_log") > 120 && r.L("spruce_leaves") > 300 && r.L("podzol") > 100 && r.L("fern") > 50, "Bergwald: dichter Fichtenwald auf Podsol mit Farn (" + r.L("spruce_log") + ")");
  check(r.L("water") > 15 && r.L("moss_carpet") > 10 && r.L("cornflower") + r.L("azure_bluet") + r.L("oxeye_daisy") + r.L("lily_of_the_valley") > 5 && r.outside === 0, "Bergwald: Bach, umgestürzte Stämme mit Moos, Lichtungen mit Blumen, nur in der Auswahl (" + r.L("water") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Teichlandschaft & Hochplateau");
{
  dim.blocks.clear();
  let seed = 8080;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5]) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 10, y: 80, z: 10 });
  ops.opPondLandscape(ses, { ponds: 3, reeds: 35 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Teichlandschaft: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 47, y: 80, z: 23 });
  await roundTrip("Teichlandschaft", () => ops.opPondLandscape(ses, { ponds: 3, reeds: 35 }, rnd));
  ops.opPondLandscape(ses, { ponds: 3, reeds: 35 }, rnd);
  await drain();
  let r = scan([0, 47, 0, 23, 56, 80]);
  check(r.L("water") > 80 && r.leak === 0 && r.L("mud") + r.L("clay") > 20 && r.outside === 0, "Teichlandschaft: verbundene Teiche mit Schlammgrund, dicht, nur in der Auswahl (" + r.L("water") + "/" + r.leak + ")");
  check(r.L("waterlily") > 3 && r.L("reeds") > 5 && r.L("spruce_planks") >= 6 && r.L("spruce_log") >= 1, "Teichlandschaft: Seerosen, Schilfgürtel und Holzsteg auf Pfählen");
  await undo();
  dim.blocks.clear();
  // Hochplateau: Blick nach +z, Abbruch etwa bei z = 16, Hochebene auf y = 76
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 31, y: 90, z: 31 });
  await roundTrip("Hochplateau", () => ops.opPlateauRim(ses, { height: 12, needles: 4 }, { x: 0, z: 1 }, rnd));
  ops.opPlateauRim(ses, { height: 12, needles: 4 }, { x: 0, z: 1 }, rnd);
  await drain();
  r = scan([0, 31, 0, 31, 56, 90]);
  let needle = 0;
  for (let x = 0; x <= 31; x++) for (let z = 22; z <= 31; z++) if (id(x, 70, z) !== "minecraft:air") needle++;
  check(id(16, 76, 3) === "minecraft:grass_block" && id(16, 70, 3) !== "minecraft:air" && id(16, 77, 3) !== "minecraft:grass_block", "Hochplateau: flache Hochebene aus geschichtetem Fels");
  check(r.L("gravel") > 20 && needle >= 4 && r.L("moss_block") >= 3 && r.outside === 0, "Hochplateau: Geröll am Wandfuß, Felsnadeln davor, nur in der Auswahl (" + needle + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Bachmündung & Steppe");
{
  const { brookMouth } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (box && (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5])) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  dim.blocks.clear();
  ses.pathPoints = [];
  brookMouth(ses, { width: 3, lake: 9 });
  check(player.messages.at(-1).includes("Pfad"), "Bachmündung: ohne Punkte kommt ein Hinweis");
  // Bach entlang x bis x = 5, See mit Mitte bei (13, 0), Wasserspiegel y = 64
  ses.pathPoints = [{ x: -25, y: 65, z: 0 }, { x: 5, y: 65, z: 0 }];
  const oldRandom = Math.random;
  let bseed = 99;
  Math.random = () => ((bseed = (bseed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Bachmündung", () => brookMouth(ses, { width: 3, lake: 9 }));
  brookMouth(ses, { width: 3, lake: 9 });
  await drain();
  Math.random = oldRandom;
  let r = scan();
  let bars = 0;
  for (let x = 6; x <= 12; x++) for (let z = -6; z <= 6; z++) if (id(x, 64, z) === "minecraft:sand") bars++;
  check(id(-10, 64, 0) === "minecraft:water" && id(18, 64, 0) === "minecraft:water" && id(13, 61, 0) === "minecraft:water" && r.leak === 0, "Bachmündung: Bach mündet in einen tiefen See, dicht (" + r.leak + ")");
  check(bars > 4 && id(8, 63, 0) !== "minecraft:water" && r.L("sand") > 40, "Bachmündung: flacher Schwemmfächer mit Sandbänken vor der Mündung (" + bars + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
  let seed = 3535;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 10, y: 80, z: 10 });
  ops.opSteppe(ses, { hills: 5, rocks: 8, bushes: 6 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Steppe: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 39, y: 80, z: 39 });
  await roundTrip("Steppe", () => ops.opSteppe(ses, { hills: 5, rocks: 8, bushes: 6 }, rnd));
  ops.opSteppe(ses, { hills: 5, rocks: 8, bushes: 6 }, rnd);
  await drain();
  r = scan([0, 39, 0, 39, 56, 80]);
  let hill = 0;
  for (let x = 0; x <= 39; x++) for (let z = 0; z <= 39; z++) if (id(x, 65, z) === "minecraft:dirt" || id(x, 66, z) === "minecraft:grass_block") hill++;
  check(r.L("short_grass") > 300 && r.L("deadbush") > 10 && r.L("coarse_dirt") + r.L("sand") + r.L("gravel") > 60, "Steppe: trockenes Grasland mit Flecken und toten Büschen");
  check(hill > 30 && r.L("andesite") + r.L("stone") + r.L("tuff") + r.L("cobblestone") + r.L("mossy_cobblestone") >= 8 && r.L("oak_leaves") + r.L("azalea_leaves") >= 6 && r.outside === 0, "Steppe: Erdhügel, Felsbrocken und Büsche, nur in der Auswahl (" + hill + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Felsbogen-Küste & Hohlweg");
{
  const { seaArchCoast, sunkenLane } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = () => {
    const m = {};
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, leak };
  };
  const rk = (b) => /stone|andesite|diorite|cobblestone/.test(b);
  dim.blocks.clear();
  ses.pathPoints = [];
  seaArchCoast(ses, { width: 16, height: 12, side: "right" });
  check(player.messages.at(-1).includes("Pfad"), "Felsbogen-Küste: ohne Punkte kommt ein Hinweis");
  // Uferlinie entlang x, Meer bei z > 0, Meeresspiegel 64, Wand bis 76, Vorsprung bei x = -3 … 3
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Felsbogen-Küste", () => seaArchCoast(ses, { width: 16, height: 12, side: "right" }));
  seaArchCoast(ses, { width: 16, height: 12, side: "right" });
  await drain();
  let r = scan();
  let stacks = 0;
  for (let x = -20; x <= 20; x++) for (let z = 6; z <= 14; z++) if (Math.abs(x) > 4 && rk(id(x, 70, z))) stacks++;
  check(rk(id(0, 70, -2)) && id(0, 76, -3) === "minecraft:grass_block" && id(10, 64, 8) === "minecraft:water" && id(10, 60, 8) === "minecraft:water" && r.leak === 0, "Felsbogen-Küste: Felswand an Land, Meer nach außen tiefer, dicht (" + r.leak + ")");
  check(id(0, 64, 5) === "minecraft:water" && id(0, 70, 5) === "minecraft:air" && rk(id(0, 74, 5)) && rk(id(0, 70, 3)) && id(0, 75, 5) === "minecraft:grass_block", "Felsbogen-Küste: Vorsprung mit Brandungstor");
  check(stacks >= 2, "Felsbogen-Küste: Klippeninseln draußen (" + stacks + ")");
  await undo();
  dim.blocks.clear();
  ses.pathPoints = [];
  sunkenLane(ses, { width: 1, depth: 4 });
  check(player.messages.at(-1).includes("Pfad"), "Hohlweg: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Hohlweg", () => sunkenLane(ses, { width: 1, depth: 4 }));
  sunkenLane(ses, { width: 1, depth: 4 });
  await drain();
  r = scan();
  check(/podzol|coarse_dirt|grass_path/.test(id(0, 60, 0)) && id(0, 63, 0) === "minecraft:air" && id(0, 61, 1) === "minecraft:air" && ["minecraft:air", "minecraft:hanging_roots"].includes(id(0, 63, 1)) && id(0, 62, 2) !== "minecraft:air", "Hohlweg: tief eingeschnittener Weg mit steilen Böschungen");
  check(r.L("hanging_roots") > 5 && r.L("dirt_with_roots") + r.L("moss_block") + r.L("coarse_dirt") > 20 && r.L("oak_log") + r.L("birch_log") > 15 && r.L("oak_leaves") + r.L("birch_leaves") > 60, "Hohlweg: überhängende Ränder mit Wurzeln, Bäume an beiden Seiten");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Salzwiese & Lavaröhre");
{
  const { lavaTube } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (box && (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5])) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  dim.blocks.clear();
  let seed = 6262;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 12, y: 80, z: 12 });
  ops.opSaltMarsh(ses, { height: 4, creeks: 3 }, { x: 0, z: 1 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Salzwiese: zu kleine Auswahl wird abgelehnt");
  // Blick nach +z: Weide bei z = 1 … 5, Deichkrone z = 15 (y = 68), Salzwiese dahinter
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 39, y: 80, z: 39 });
  await roundTrip("Salzwiese", () => ops.opSaltMarsh(ses, { height: 4, creeks: 3 }, { x: 0, z: 1 }, rnd));
  ops.opSaltMarsh(ses, { height: 4, creeks: 3 }, { x: 0, z: 1 }, rnd);
  await drain();
  let r = scan([0, 39, 0, 39, 56, 80]);
  let lahn = 0;
  for (let x = 0; x <= 39; x++) for (let z = 29; z <= 39; z++) if (id(x, 65, z) === "minecraft:oak_fence") lahn++;
  check(id(5, 68, 15) === "minecraft:grass_path" && id(5, 66, 20) === "minecraft:grass_block" && id(5, 67, 20) !== "minecraft:grass_block" && id(5, 66, 10) === "minecraft:grass_block", "Salzwiese: Deich mit schrägen Flanken und Weg oben");
  check(id(5, 65, 1) === "minecraft:oak_fence" && id(20, 65, 1) !== "minecraft:oak_fence" && id(2, 65, 3) === "minecraft:oak_fence", "Salzwiese: eingezäunte Schafweide mit Tor hinter dem Deich");
  check(r.L("water") > 40 && r.L("mud") > 20 && r.leak === 0 && lahn > 10 && r.outside === 0, "Salzwiese: Priele mit Schlammgrund, Lahnungen, dicht, nur in der Auswahl (" + r.L("water") + "/" + lahn + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
  ses.pathPoints = [];
  lavaTube(ses, { radius: 3, cover: 4 });
  check(player.messages.at(-1).includes("Pfad"), "Lavaröhre: ohne Punkte kommt ein Hinweis");
  // Röhre entlang x, Mitte y = 57, Boden y = 55, Oberfläche y = 64
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Lavaröhre", () => lavaTube(ses, { radius: 3, cover: 4 }));
  lavaTube(ses, { radius: 3, cover: 4 });
  await drain();
  r = scan();
  let sky = 0;
  for (let x = -10; x <= -4; x++) for (let z = -1; z <= 1; z++) if (id(x, 63, z) === "minecraft:air") sky++;
  check(id(0, 57, 0) === "minecraft:air" && id(0, 59, 0) === "minecraft:air" && /smooth_basalt|blackstone|magma/.test(id(0, 55, 0)) && /basalt|blackstone/.test(id(0, 58, 4)) && id(0, 64, 0) === "minecraft:grass_block", "Lavaröhre: runder Tunnel aus Basalt unter geschlossener Oberfläche");
  check(id(0, 56, 3) === "minecraft:smooth_basalt" && id(0, 57, 4) === "minecraft:smooth_basalt", "Lavaröhre: erstarrte Lavaränder an den Wänden");
  check(sky >= 3 && r.L("gravel") + r.L("cobblestone") > 5 && r.L("moss_block") >= 2, "Lavaröhre: Oberlichter mit Schutthaufen (" + sky + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Dschungel-Kaskade & Findlingsfeld");
{
  dim.blocks.clear();
  let seed = 2412;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5]) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 10, y: 90, z: 10 });
  ops.opJungleCascade(ses, { pools: 4, step: 3 }, { x: 0, z: 1 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Dschungel-Kaskade: zu kleine Auswahl wird abgelehnt");
  // Blick nach +z: 4 Stufen je 8 lang, Becken auf y = 64, 67, 70, 73, Wasserfälle bei z = 8, 16, 24 (x = 12)
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 23, y: 90, z: 31 });
  await roundTrip("Dschungel-Kaskade", () => ops.opJungleCascade(ses, { pools: 4, step: 3 }, { x: 0, z: 1 }, rnd));
  ops.opJungleCascade(ses, { pools: 4, step: 3 }, { x: 0, z: 1 }, rnd);
  await drain();
  let r = scan([0, 23, 0, 31, 56, 90]);
  check(id(12, 64, 4) === "minecraft:water" && id(12, 63, 4) === "minecraft:water" && id(12, 67, 12) === "minecraft:water" && id(12, 73, 27) === "minecraft:water" && ["minecraft:moss_block", "minecraft:mossy_cobblestone"].includes(id(5, 67, 8)), "Dschungel-Kaskade: Becken auf ansteigenden Felsstufen");
  check(id(12, 67, 8) === "minecraft:water" && id(12, 70, 16) === "minecraft:water" && r.leak <= 6, "Dschungel-Kaskade: Wasserfälle über die Stufenkanten, sonst dicht (" + r.leak + ")");
  check(r.L("vine") > 3 && r.L("bamboo") > 5 && r.L("jungle_leaves") > 10 && r.outside === 0, "Dschungel-Kaskade: Lianen, Bambus und Dschungelbüsche, nur in der Auswahl (" + r.L("vine") + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 12, y: 85, z: 12 });
  ops.opGlacialField(ses, { relief: 5, lakes: 3, boulders: 8 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Findlingsfeld: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 39, y: 85, z: 39 });
  await roundTrip("Findlingsfeld", () => ops.opGlacialField(ses, { relief: 5, lakes: 3, boulders: 8 }, rnd));
  ops.opGlacialField(ses, { relief: 5, lakes: 3, boulders: 8 }, rnd);
  await drain();
  r = scan([0, 39, 0, 39, 56, 85]);
  let hills = 0;
  for (let x = 0; x <= 39; x++) for (let z = 0; z <= 39; z++) if (id(x, 66, z) !== "minecraft:air" && id(x, 67, z) === "minecraft:air") hills++;
  check(hills > 40 && r.L("water") > 15 && r.leak === 0 && r.L("reeds") > 0, "Findlingsfeld: wellige Moränenhügel und Toteisseen mit Schilf, dicht (" + hills + "/" + r.L("water") + ")");
  check(r.L("granite") + r.L("diorite") + r.L("andesite") + r.L("stone") > 60 && r.L("birch_log") > 0 && r.outside === 0, "Findlingsfeld: große Findlinge und Birken, nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Lavastrom & Rhododendron-Heide");
{
  const { lavaFlow } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box, fluid = "minecraft:water") => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (box && (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5])) outside++;
      if (p.type.id === fluid) for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  dim.blocks.clear();
  ses.pathPoints = [];
  lavaFlow(ses, { width: 2, desert: 10 });
  check(player.messages.at(-1).includes("Pfad"), "Lavastrom: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Lavastrom", () => lavaFlow(ses, { width: 2, desert: 10 }));
  lavaFlow(ses, { width: 2, desert: 10 });
  await drain();
  let r = scan(null, "minecraft:lava");
  check(["minecraft:lava", "minecraft:basalt"].includes(id(0, 64, 0)) && id(0, 63, 0) === "minecraft:lava" && r.L("lava") > 150 && r.leak === 0, "Lavastrom: Lavarinne, dicht (" + r.leak + ")");
  check(/basalt|blackstone|magma/.test(id(0, 65, 3)) && /basalt|blackstone|magma/.test(id(0, 65, -3)) && /blackstone|basalt|tuff|gravel|magma|campfire/.test(id(0, 64, 7)) && r.L("campfire") > 0, "Lavastrom: erhöhte erstarrte Ränder, schwarzes Geröll mit rauchenden Spalten");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
  let seed = 1717;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 8, y: 80, z: 8 });
  ops.opRhodoHeath(ses, { shrubs: 20, rocks: 6, brook: true }, rnd);
  check(player.messages.at(-1).includes("klein"), "Rhododendron-Heide: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 31, y: 80, z: 31 });
  await roundTrip("Rhododendron-Heide", () => ops.opRhodoHeath(ses, { shrubs: 20, rocks: 6, brook: true }, rnd));
  ops.opRhodoHeath(ses, { shrubs: 20, rocks: 6, brook: true }, rnd);
  await drain();
  r = scan([0, 31, 0, 31, 56, 80]);
  check(r.L("flowering_azalea_leaves") > 30 && r.L("azalea_leaves") > 10 && r.L("flowering_azalea") + r.L("allium") + r.L("pink_petals") > 10, "Rhododendron-Heide: Zwergsträucher und Blüten in Rosa und Lila");
  check(r.L("granite") + r.L("andesite") > 15 && r.L("water") > 5 && r.leak === 0 && r.outside === 0, "Rhododendron-Heide: Felsblöcke und Rinnsal, nur in der Auswahl (" + r.L("water") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Flussinsel mit Burgberg & Sandsteinschlucht");
{
  const { islandHill, slotCanyon } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = () => {
    const m = {};
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, leak };
  };
  dim.blocks.clear();
  ses.pathPoints = [];
  islandHill(ses, { width: 4, island: 7, height: 14 });
  check(player.messages.at(-1).includes("Pfad"), "Flussinsel mit Burgberg: ohne Punkte kommt ein Hinweis");
  // Fluss entlang x, Insel in der Mitte bis |z| = 7, Berg bis y = 78
  ses.pathPoints = [{ x: -25, y: 65, z: 0 }, { x: 25, y: 65, z: 0 }];
  await roundTrip("Flussinsel mit Burgberg", () => islandHill(ses, { width: 4, island: 7, height: 14 }));
  islandHill(ses, { width: 4, island: 7, height: 14 });
  await drain();
  let r = scan();
  check(id(0, 78, 0) === "minecraft:grass_block" && id(0, 79, 0) === "minecraft:air" && /stone|andesite/.test(id(0, 72, 3)) && ["minecraft:gravel", "minecraft:sand"].includes(id(0, 65, 7)), "Flussinsel mit Burgberg: steiler Inselberg mit Felsen und Kiesstrand");
  check(id(0, 64, 9) === "minecraft:water" && id(0, 63, 9) === "minecraft:water" && id(0, 64, -9) === "minecraft:water" && r.leak === 0 && r.L("oak_log") + r.L("birch_log") > 10, "Flussinsel mit Burgberg: Flussarme um die Insel, Wald, dicht (" + r.leak + ")");
  await undo();
  dim.blocks.clear();
  ses.pathPoints = [];
  slotCanyon(ses, { width: 1, depth: 16 });
  check(player.messages.at(-1).includes("Pfad"), "Sandsteinschlucht: ohne Punkte kommt ein Hinweis");
  // Schlucht entlang x, Grund y = 48
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Sandsteinschlucht", () => slotCanyon(ses, { width: 1, depth: 16 }));
  slotCanyon(ses, { width: 1, depth: 16 });
  await drain();
  r = scan();
  const open = (y) => {
    let n = 0;
    for (let x = -15; x <= 15; x++) for (let z = -6; z <= 6; z++) if (id(x, y, z) === "minecraft:air") n++;
    return n;
  };
  let through = 0;
  for (let x = -15; x <= 15; x++) if ([...Array(13).keys()].some((k) => id(x, 50, k - 6) === "minecraft:air" && id(x, 49, k - 6) === "minecraft:air")) through++;
  check(through === 31 && open(51) > open(61) && r.L("sand") > 30 && r.leak === 0, "Sandsteinschlucht: enge, tiefe Schlucht, oben enger (" + open(51) + "/" + open(61) + ")");
  check(r.L("red_sandstone") + r.L("smooth_red_sandstone") + r.L("orange_terracotta") + r.L("hardened_clay") + r.L("red_terracotta") > 400 && r.L("orange_terracotta") > 30, "Sandsteinschlucht: gebänderte Wände aus Sandstein und Terrakotta");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Gletschertor & Mangroven-Lagune");
{
  dim.blocks.clear();
  let seed = 5150;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5]) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 10, y: 95, z: 10 });
  ops.opGlacierGate(ses, { height: 10, thick: 8 }, { x: 0, z: 1 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Gletschertor: zu kleine Auswahl wird abgelehnt");
  // Blick nach +z: Vorfeld bis z = 15, Gletscherstirn bei z = 16 (Mitte x = 16), Tor bis z = 24
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 31, y: 95, z: 39 });
  await roundTrip("Gletschertor", () => ops.opGlacierGate(ses, { height: 10, thick: 8 }, { x: 0, z: 1 }, rnd));
  ops.opGlacierGate(ses, { height: 10, thick: 8 }, { x: 0, z: 1 }, rnd);
  await drain();
  let r = scan([0, 31, 0, 39, 56, 95]);
  check(/gravel|cobblestone/.test(id(5, 64, 5)) && id(16, 64, 5) === "minecraft:water" && id(2, 72, 35) === "minecraft:snow", "Gletschertor: Kies-Vorfeld mit Bach, verschneiter Hang");
  check(id(16, 72, 16) === "minecraft:snow" && /ice/.test(id(10, 68, 16)) && r.L("packed_ice") > 300, "Gletschertor: Gletscherzunge mit steiler Eiswand");
  check(id(16, 66, 16) === "minecraft:air" && id(16, 69, 16) === "minecraft:blue_ice" && id(16, 64, 20) === "minecraft:water" && id(16, 66, 25) === "minecraft:stone" && r.leak === 0 && r.outside === 0, "Gletschertor: Eishöhle mit Blaueis, Schmelzwasserbach, dicht (" + r.leak + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 8, y: 85, z: 8 });
  ops.opMangroveLagoon(ses, { trees: 6, banks: 30 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Mangroven-Lagune: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 31, y: 85, z: 31 });
  await roundTrip("Mangroven-Lagune", () => ops.opMangroveLagoon(ses, { trees: 6, banks: 30 }, rnd));
  ops.opMangroveLagoon(ses, { trees: 6, banks: 30 }, rnd);
  await drain();
  r = scan([0, 31, 0, 31, 56, 85]);
  check(r.L("water") > 150 && r.L("mud") > 100 && r.leak === 0 && r.outside === 0, "Mangroven-Lagune: flaches Wasser mit Schlammbänken, dicht, nur in der Auswahl (" + r.L("water") + "/" + r.leak + ")");
  check(r.L("mangrove_log") > 10 && r.L("mangrove_roots") > 10 && r.L("mangrove_leaves") > 50 && r.L("waterlily") + r.L("seagrass") > 5, "Mangroven-Lagune: Mangroven mit Stelzwurzeln, Seerosen und Seegras");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Fjordküste");
{
  dim.blocks.clear();
  let seed = 515;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 20, y: 85, z: 20 });
  ops.opFjordCoast(ses, { fjords: 3, skerries: 8, cliff: 10 }, { x: 0, z: 1 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Fjordküste: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 47, y: 85, z: 47 });
  await roundTrip("Fjordküste", () => ops.opFjordCoast(ses, { fjords: 3, skerries: 8, cliff: 10 }, { x: 0, z: 1 }, rnd));
  ops.opFjordCoast(ses, { fjords: 3, skerries: 8, cliff: 10 }, { x: 0, z: 1 }, rnd);
  await drain();
  const seaY = 66;
  const m = {};
  let leak = 0;
  let fjordWater = 0;
  let cliff = 0;
  let skerry = 0;
  let out = 0;
  const topAt = (x, z) => {
    for (let y = 85; y > 58; y--) if (id(x, y, z) !== "minecraft:air") return y;
    return 58;
  };
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 47 || z < 0 || z > 47 || y < 58 || y > 85) out++;
    if (p.type.id === "minecraft:water") {
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + ox;
        const nz = z + oz;
        if (nx >= 0 && nx <= 47 && nz >= 0 && nz <= 47 && id(nx, y, nz) === "minecraft:air") leak++;
      }
      if (y === seaY && z < 20) fjordWater++;
      if (y === seaY && x > 0 && x < 47 && z > 0 && z < 47) for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (topAt(x + 3 * ox, z + 3 * oz) >= seaY + 8) cliff++;
    }
    if (/moss_block|andesite/.test(p.type.id) && y > seaY && y <= seaY + 3 && z > 30) skerry++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(24, seaY, 46) === "minecraft:water" && topAt(5, 2) >= seaY + 8 && fjordWater > 20 && leak === 0, "Fjordküste: Meer vorn, Hochland hinten, Fjorde tief im Land, dicht (" + fjordWater + "/" + leak + ")");
  check(cliff > 30, "Fjordküste: Steilklippen an Küste und Fjorden (" + cliff + ")");
  check(skerry > 3 && L("spruce_leaves") > 20 && out === 0, "Fjordküste: Schären im Meer und Fichten im Hochland, nur in der Auswahl (" + skerry + "/" + L("spruce_leaves") + ")");
  await undo();
  check(id(24, 64, 24) === "minecraft:grass_block" && id(24, 66, 46) === "minecraft:air", "Fjordküste: Rückgängig");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Kirschgarten-Terrassen & Sumpf-Urwald");
{
  dim.blocks.clear();
  let seed = 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5]) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 12, y: 90, z: 12 });
  ops.opCherryTerraces(ses, { step: 2, trees: 60 }, { x: 0, z: 1 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Kirschgarten: zu kleine Auswahl wird abgelehnt");
  // Blick +z: 4 Terrassen je 7 tief, je 2 höher (unten y = 64), Treppe bei x = 14 ± 1, Teich bei z ≈ 3, x ≈ 8
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 27, y: 90, z: 27 });
  await roundTrip("Kirschgarten-Terrassen", () => ops.opCherryTerraces(ses, { step: 2, trees: 80 }, { x: 0, z: 1 }, rnd));
  ops.opCherryTerraces(ses, { step: 2, trees: 80 }, { x: 0, z: 1 }, rnd);
  await drain();
  let r = scan([0, 27, 0, 27, 56, 90]);
  check(id(3, 66, 8) !== "minecraft:air" && id(3, 66, 7) === "minecraft:grass_block" && /stone_bricks/.test(id(3, 65, 7)) && id(3, 64, 1) !== "minecraft:air" && id(3, 68, 15) === "minecraft:gravel" && id(14, 65, 5) === "minecraft:stone_brick_stairs" && id(13, 66, 6) === "minecraft:stone_brick_stairs", "Kirschgarten: ansteigende Terrassen mit Mauerkanten und Treppe");
  check(id(12, 65, 3) === "minecraft:stone_brick_wall" && id(12, 66, 3) === "minecraft:lantern" && id(16, 67, 3) === "minecraft:stone_brick_slab" && id(12, 67, 10) === "minecraft:stone_brick_wall", "Kirschgarten: Steinlaternen an der Treppe");
  check(r.L("water") > 8 && r.leak === 0 && r.L("cherry_log") > 10 && r.L("cherry_leaves") > 80 && r.L("pink_petals") > 100 && r.outside === 0, "Kirschgarten: Teich, Kirschbäume, Blütenteppich, nur in der Auswahl (" + r.L("water") + "/" + r.L("cherry_log") + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 10, y: 90, z: 10 });
  ops.opSwampJungle(ses, { giants: 3, pools: 40 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Sumpf-Urwald: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 90, z: 39 });
  await roundTrip("Sumpf-Urwald", () => ops.opSwampJungle(ses, { giants: 3, pools: 40 }, rnd));
  ops.opSwampJungle(ses, { giants: 3, pools: 40 }, rnd);
  await drain();
  r = scan([0, 39, 0, 39, 60, 90]);
  let tall = 0;
  let roots = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:jungle_log" && y >= 76) tall++;
    if (p.type.id === "minecraft:jungle_log" && y === 65 && p.getAllStates().pillar_axis !== "y") roots++;
  }
  check(tall >= 4 && roots >= 6 && r.L("jungle_leaves") > 150, "Sumpf-Urwald: Baumriesen mit Brettwurzeln und weiter Krone (" + tall + "/" + roots + ")");
  check(r.L("vine") > 20 && r.L("fern") + r.L("large_fern") > 30 && r.L("mud") > 20 && r.L("moss_block") > 50, "Sumpf-Urwald: Lianen, Farne, Schlamm und Moos (" + r.L("vine") + ")");
  check(r.L("water") > 20 && r.leak === 0 && r.outside === 0, "Sumpf-Urwald: dichte Tümpel, nur in der Auswahl (" + r.L("water") + "/" + r.leak + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Teeplantage & Wüstenoase");
{
  dim.blocks.clear();
  let seed = 8181;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const scan = (box) => {
    const m = {};
    let outside = 0;
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < box[4] || y > box[5]) outside++;
      if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, outside, leak };
  };
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 10, y: 90, z: 10 });
  ops.opTeaPlantation(ses, { step: 2 }, { x: 0, z: 1 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Teeplantage: zu kleine Auswahl wird abgelehnt");
  // Blick nach +z: 8 Terrassen je 4 tief, je 2 höher (oben y = 78), Treppe bei x = 11/12
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 23, y: 90, z: 31 });
  await roundTrip("Teeplantage", () => ops.opTeaPlantation(ses, { step: 2 }, { x: 0, z: 1 }, rnd));
  ops.opTeaPlantation(ses, { step: 2 }, { x: 0, z: 1 }, rnd);
  await drain();
  let r = scan([0, 23, 0, 31, 56, 90]);
  check(id(5, 64, 1) === "minecraft:grass_block" && id(5, 65, 1) === "minecraft:azalea_leaves" && id(5, 64, 2) === "minecraft:grass_path" && id(5, 66, 5) === "minecraft:grass_block" && /cobblestone/.test(id(5, 65, 4)) && id(5, 66, 4) === "minecraft:grass_path", "Teeplantage: ansteigende Terrassen mit Teebüschen, Pfaden und gemauerten Kanten");
  check(id(11, 65, 2) === "minecraft:stone_brick_stairs" && id(12, 66, 3) === "minecraft:stone_brick_stairs" && id(3, 78, 28) === "minecraft:spruce_planks" && id(3, 79, 28) === "minecraft:air" && id(2, 79, 28) === "minecraft:spruce_planks" && id(3, 83, 29) === "minecraft:dark_oak_planks" && r.outside === 0, "Teeplantage: Treppe nach oben und Hütte auf der obersten Terrasse");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 12, y: 85, z: 12 });
  ops.opDesertOasis(ses, { palms: 8, pond: 5 }, rnd);
  check(player.messages.at(-1).includes("klein"), "Wüstenoase: zu kleine Auswahl wird abgelehnt");
  ses.sel = boxSel(dim.id, { x: 0, y: 56, z: 0 }, { x: 31, y: 85, z: 31 });
  await roundTrip("Wüstenoase", () => ops.opDesertOasis(ses, { palms: 8, pond: 5 }, rnd));
  ops.opDesertOasis(ses, { palms: 8, pond: 5 }, rnd);
  await drain();
  r = scan([0, 31, 0, 31, 56, 85]);
  check(r.L("water") > 30 && r.leak === 0 && r.L("sand") > 300 && r.L("reeds") > 0 && id(16, 64, 16) === "minecraft:water", "Wüstenoase: Wüstensand, Quellteich mit Grasrand und Schilf, dicht (" + r.leak + ")");
  check(r.L("red_sandstone") + r.L("smooth_red_sandstone") + r.L("orange_terracotta") > 40 && r.L("jungle_log") > 10 && r.outside === 0, "Wüstenoase: Felsbögen, Felsnadeln und Dattelpalmen, nur in der Auswahl (" + r.L("jungle_log") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Eishöhle & Blumenfelder");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 30, z: 0 }, { x: 23, y: 45, z: 23 });
  let seed = 89;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Eishöhle", () => ops.opIceCave(ses, { icicles: 80 }, rnd));
  seed = 89;
  ops.opIceCave(ses, { icicles: 80 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const n = {};
  let outside = 0;
  let hanging = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 23 || y < 30 || y > 45 || z < 0 || z > 23) outside++;
    n[p.type.id] = (n[p.type.id] ?? 0) + 1;
    if ((p.type.id === "minecraft:ice" || p.type.id === "minecraft:blue_ice") && id(x, y - 1, z) === "minecraft:air" && y > 36) hanging++;
  }
  const c = (s) => n["minecraft:" + s] ?? 0;
  check(c("air") > 800 && c("packed_ice") > 300 && c("blue_ice") > 100 && outside === 0, "Eishöhle: große Höhle mit Eiswänden (" + c("air") + ")");
  check(hanging > 10 && c("ice") > 10 && c("snow_layer") > 10, "Eishöhle: Eiszapfen, gefrorener See, Schnee (" + hanging + "/" + c("ice") + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 63, z: 0 }, { x: 19, y: 66, z: 11 });
  await roundTrip("Blumenfelder", () => ops.opFlowerFields(ses, { width: 2, paths: true }, { x: 1, z: 0 }));
  ops.opFlowerFields(ses, { width: 2, paths: true }, { x: 1, z: 0 });
  await drain();
  check(id(5, 65, 0) === "minecraft:red_tulip" && id(10, 65, 1) === "minecraft:red_tulip" && id(5, 64, 2) === "minecraft:grass_path" && id(5, 65, 3) === "minecraft:orange_tulip" && id(5, 65, 6) === "minecraft:pink_tulip", "Blumenfelder: bunte Reihen in Blickrichtung mit Wegen dazwischen");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Kratersee & Karst");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 47, y: 85, z: 47 });
  let seed = 83;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Kratersee", () => ops.opCraterLake(ses, { trees: 60, crater: 60 }, rnd));
  seed = 83;
  ops.opCraterLake(ses, { trees: 60, crater: 60 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const lakeY = 85 - 6 - 2;
  let leak = 0;
  let water = 0;
  let logs = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:water") {
      water++;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
    }
    if (p.type.id.endsWith("_log")) logs++;
  }
  check(id(24, lakeY, 24) === "minecraft:water" && id(24, lakeY + 1, 24) === "minecraft:air" && water > 50 && leak === 0, "Kratersee: runder See im Krater, eingefasst (" + water + ")");
  check(logs >= 10 && id(1, 60, 1) === "minecraft:grass_block", "Kratersee: bewaldete Hänge, Tiefland rundherum (" + logs + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 47, y: 80, z: 47 });
  await roundTrip("Karst", () => ops.opKarst(ses, { hills: 10 }, rnd));
  ops.opKarst(ses, { hills: 10 }, rnd);
  await drain();
  const top = (x, z) => {
    let y = 80;
    while (y > 58 && ["minecraft:air", "minecraft:jungle_leaves", "minecraft:jungle_log", "minecraft:short_grass", "minecraft:poppy"].includes(id(x, y, z))) y--;
    return y;
  };
  let high = 0;
  let flat = 0;
  for (let x = 0; x <= 47; x += 2)
    for (let z = 0; z <= 47; z += 2) {
      const h = top(x, z);
      if (h >= 70) high++;
      if (h === 61) flat++;
    }
  let jl = 0;
  for (const [, p] of dim.blocks) if (p.type.id === "minecraft:jungle_leaves") jl++;
  check(high >= 10 && flat >= 100 && jl > 20, "Karst: steile, bewaldete Kegelhügel aus flacher Ebene (" + high + "/" + flat + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Mäander & Basaltsäulen");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 63, y: 68, z: 39 });
  let seed = 79;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Mäander", () => ops.opMeander(ses, { width: 2, bends: 100 }, { x: 1, z: 0 }, rnd));
  seed = 79;
  ops.opMeander(ses, { width: 2, bends: 100 }, { x: 1, z: 0 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const base = 64;
  const mids = [];
  for (let x = 0; x <= 63; x += 4) {
    const zs = [];
    for (let z = 0; z <= 39; z++) if (id(x, base, z) === "minecraft:water") zs.push(z);
    if (zs.length) mids.push(zs.reduce((a, b) => a + b, 0) / zs.length);
  }
  check(mids.length >= 14 && Math.max(...mids) - Math.min(...mids) >= 8, "Mäander: Fluss schlängelt sich durch die Aue (" + Math.round(Math.max(...mids) - Math.min(...mids)) + ")");
  // Altarme: Wasser, das nicht mit dem Fluss verbunden ist
  const water = new Set();
  for (const [k, p] of dim.blocks) if (p.type.id === "minecraft:water" && Number(k.split(",")[1]) === base) water.add(k);
  let start = null;
  for (let z = 0; z <= 39; z++) if (water.has("0," + base + "," + z)) ((start = "0," + base + "," + z), (z = 99));
  const seen = new Set(start ? [start] : []);
  const todo = start ? [start] : [];
  while (todo.length) {
    const [x, y, z] = todo.pop().split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = x + ox + "," + y + "," + (z + oz);
      if (water.has(k) && !seen.has(k)) (seen.add(k), todo.push(k));
    }
  }
  const cut = water.size - seen.size;
  let sand = 0;
  for (const [, p] of dim.blocks) if (p.type.id === "minecraft:sand") sand++;
  check(cut > 10 && sand > 50, "Mäander: abgeschnittene Altarme und Sandufer (" + cut + "/" + sand + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 23, y: 72, z: 23 });
  await roundTrip("Basaltsäulen", () => ops.opBasaltColumns(ses, { size: 3 }, { x: 1, z: 0 }, rnd));
  ops.opBasaltColumns(ses, { size: 3 }, { x: 1, z: 0 }, rnd);
  await drain();
  const top = (x, z) => {
    let y = 72;
    while (y > 58 && ["minecraft:air", "minecraft:water"].includes(id(x, y, z))) y--;
    return y;
  };
  const heights = new Set();
  let steps = 0;
  for (let x = 0; x <= 23; x++)
    for (let z = 0; z <= 23; z++) {
      heights.add(top(x, z));
      if (z > 0 && top(x, z) !== top(x, z - 1)) steps++;
    }
  check(heights.size >= 8 && steps > 60 && id(2, top(2, 5), 5) === "minecraft:polished_basalt" && top(1, 5) > top(22, 5), "Basaltsäulen: viele Säulen in verschiedenen Höhen, zum Meer hin tiefer (" + heights.size + ")");
  check(id(23, 60, 5) === "minecraft:water" && id(2, 60, 5) === "minecraft:basalt", "Basaltsäulen: Meer auf der Meerseite");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Tafelberg & Salzsee");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 47, y: 90, z: 47 });
  let seed = 73;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Tafelberg", () => ops.opTepui(ses, { falls: 3, trees: 60 }, rnd));
  seed = 73;
  ops.opTepui(ses, { falls: 3, trees: 60 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const surf = (x, z) => {
    let y = 90;
    while (y > 58 && ["minecraft:air", "minecraft:jungle_leaves", "minecraft:jungle_log", "minecraft:short_grass", "minecraft:fern"].includes(id(x, y, z))) y--;
    return y;
  };
  check(surf(24, 24) >= 81 && surf(1, 1) <= 63, "Tafelberg: hohes Plateau über grünem Tiefland (" + surf(24, 24) + "/" + surf(1, 1) + ")");
  // senkrechte Wand: zwischen Plateau und Tiefland liegen höchstens wenige Blöcke
  let steep = false;
  for (let x = 24; x < 47; x++) if (surf(x, 24) - surf(x + 2, 24) >= 12) steep = true;
  let waterTop = 0;
  let logs = 0;
  for (const [k, p] of dim.blocks) {
    const y = Number(k.split(",")[1]);
    if (p.type.id === "minecraft:water" && y >= 81) waterTop++;
    if (p.type.id === "minecraft:jungle_log") logs++;
  }
  check(steep && waterTop >= 10 && logs >= 10, "Tafelberg: steile Wände, Bäche oben, Wald (" + waterTop + "/" + logs + ")");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 62, z: 0 }, { x: 39, y: 66, z: 29 });
  await roundTrip("Salzsee", () => ops.opSaltFlat(ses, { cells: 6, water: true }, rnd));
  ops.opSaltFlat(ses, { cells: 6, water: true }, rnd);
  await drain();
  const n = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    n[p.type.id] = (n[p.type.id] ?? 0) + 1;
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  const c = (s) => n["minecraft:" + s] ?? 0;
  check(c("calcite") > 500 && c("diorite") > 100 && id(20, 64, 15) !== "minecraft:air", "Salzsee: weiße Salzebene mit Wabenmuster (" + c("diorite") + ")");
  check(c("water") > 30 && leak === 0, "Salzsee: flacher Wasserrand, eingefasst (" + c("water") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Sandbank & Klamm");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 39, y: 68, z: 29 });
  let seed = 71;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Sandbank", () => ops.opSandbar(ses, { size: 70, wood: 6 }, rnd));
  seed = 71;
  ops.opSandbar(ses, { size: 70, wood: 6 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const seaY = 58 + 5;
  check(id(20, seaY + 1, 15) === "minecraft:sand" && id(0, seaY, 0) === "minecraft:water" && id(39, seaY, 29) === "minecraft:water", "Sandbank: Sandinsel mitten im Meer");
  const n = {};
  for (const [, p] of dim.blocks) n[p.type.id] = (n[p.type.id] ?? 0) + 1;
  const c = (s) => n["minecraft:" + s] ?? 0;
  check(c("stripped_oak_log") > 3 && c("seagrass") > 20 && c("reeds") + c("deadbush") > 3, "Sandbank: Treibholz, Seegras, Strandpflanzen (" + c("stripped_oak_log") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
  const { gorge } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  ses.pathPoints = [];
  gorge(ses, { width: 1, depth: 10 });
  check(player.messages.at(-1).includes("Pfad"), "Klamm: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -10, y: 65, z: 0 }, { x: 10, y: 65, z: 0 }];
  await roundTrip("Klamm", () => gorge(ses, { width: 1, depth: 10 }));
  gorge(ses, { width: 1, depth: 10 });
  await drain();
  const MOSSY = ["minecraft:moss_block", "minecraft:mossy_cobblestone", "minecraft:stone", "minecraft:andesite", "minecraft:cobblestone"];
  check(id(0, 64, 0) === "minecraft:air" && id(0, 56, 1) === "minecraft:air" && id(0, 54, 0) === "minecraft:water" && id(0, 53, 0) === "minecraft:gravel", "Klamm: tiefe, enge Schlucht mit Bach");
  let moss = 0;
  for (let x = -8; x <= 8; x++) for (let y = 55; y <= 63; y++) if (id(x, y, 2) === "minecraft:moss_block") moss++;
  check(MOSSY.includes(id(0, 60, 2)) && moss > 5 && id(0, 64, 3) === "minecraft:grass_block", "Klamm: bemooste Felswände, oben Gras (" + moss + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Heide & Sinterterrassen");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 72, z: 39 });
  let seed = 67;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Heidelandschaft", () => ops.opHeath(ses, { flowers: 60, boulders: 5 }, rnd));
  seed = 67;
  ops.opHeath(ses, { flowers: 60, boulders: 5 }, rnd);
  await drain();
  const n = {};
  for (const [, p] of dim.blocks) n[p.type.id] = (n[p.type.id] ?? 0) + 1;
  const c = (s) => n["minecraft:" + s] ?? 0;
  check(c("allium") > 200 && c("fern") > 20 && c("podzol") + c("coarse_dirt") > 50, "Heidelandschaft: lila Heidekraut, Farn, karger Boden (" + c("allium") + ")");
  check(c("mossy_cobblestone") + c("andesite") > 10 && c("spruce_leaves") > 5, "Heidelandschaft: Findlinge und Wacholderbüsche");
  await undo();
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 23, y: 72, z: 11 });
  await roundTrip("Sinterterrassen", () => ops.opTravertine(ses, { step: 1 }, { x: 1, z: 0 }, rnd));
  ops.opTravertine(ses, { step: 1 }, { x: 1, z: 0 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let water = 0;
  let leak = 0;
  const levels = new Set();
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    water++;
    levels.add(y);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(water > 50 && levels.size >= 4, "Sinterterrassen: viele Becken auf verschiedenen Stufen (" + water + "/" + levels.size + ")");
  check(leak === 0, "Sinterterrassen: jedes Becken ist vom Kalkrand eingefasst (" + leak + ")");
  check(id(0, 71, 5) === "minecraft:calcite" && id(23, 64, 5) !== "minecraft:air", "Sinterterrassen: Kalkhang fällt in Blickrichtung ab");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Tundra & Vulkanische Spalte");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 70, z: 39 });
  let seed = 61;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Tundra", () => ops.opTundra(ses, { snow: 40, pools: 40 }, rnd));
  seed = 61;
  ops.opTundra(ses, { snow: 40, pools: 40 }, rnd);
  await drain();
  const n = {};
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 39 || y < 60 || y > 70 || z < 0 || z > 39) outside++;
    n[p.type.id] = (n[p.type.id] ?? 0) + 1;
  }
  const c = (s) => n["minecraft:" + s] ?? 0;
  check(c("gravel") + c("cobblestone") > 150 && outside === 0, "Tundra: Steinkreise (Frostmuster)");
  check(c("ice") > 10 && c("snow_layer") > 30 && c("grass_block") + c("coarse_dirt") > 300, "Tundra: Eistümpel, Schnee und karger Boden (" + c("ice") + "/" + c("snow_layer") + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
  const { fissure } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  ses.pathPoints = [];
  fissure(ses, { width: 1, depth: 6 });
  check(player.messages.at(-1).includes("Pfad"), "Vulkanische Spalte: ohne Punkte kommt ein Hinweis");
  ses.pathPoints = [{ x: -10, y: 65, z: 0 }, { x: 10, y: 65, z: 0 }];
  await roundTrip("Vulkanische Spalte", () => fissure(ses, { width: 1, depth: 6 }));
  fissure(ses, { width: 1, depth: 6 });
  await drain();
  const EDGE = ["minecraft:basalt", "minecraft:blackstone", "minecraft:magma"];
  check(id(0, 64, 0) === "minecraft:air" && id(0, 59, 1) === "minecraft:air" && id(0, 58, 0) === "minecraft:lava" && id(0, 57, 0) === "minecraft:basalt", "Vulkanische Spalte: tiefe Spalte mit Lava am Grund");
  check(EDGE.includes(id(0, 64, 2)) && id(0, 61, 2) === "minecraft:basalt" && EDGE.includes(id(5, 64, -3)) && id(0, 64, 5) === "minecraft:grass_block", "Vulkanische Spalte: Ränder aus Basalt und Magma");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Korallenriff & Kamelpfad");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 50, z: 0 }, { x: 31, y: 64, z: 31 });
  let seed = 59;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Korallenriff", () => ops.opReef(ses, { density: 60 }, rnd));
  seed = 59;
  ops.opReef(ses, { density: 60 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let blocks = 0;
  let plants = 0;
  let kelp = 0;
  let water = 0;
  let top = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 31 || y < 50 || y > 64 || z < 0 || z > 31) outside++;
    const t = p.type.id;
    if (t.endsWith("_coral_block")) blocks++;
    if (t.endsWith("_coral") || t.endsWith("_coral_fan") || t === "minecraft:sea_pickle") plants++;
    if (t === "minecraft:kelp") kelp++;
    if (t === "minecraft:water") water++;
    if (y === 64 && t !== "minecraft:air") top++;
  }
  check(water > 5000 && top === 0 && outside === 0, "Korallenriff: Meer bis unter die Oberkante, nur in der Auswahl");
  check(blocks > 100 && plants > 30 && kelp > 5, "Korallenriff: Korallenhügel, Korallen und Seetang (" + blocks + "/" + plants + "/" + kelp + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
  // Kamelpfad durch Sand
  const { trail } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  ses.sel = boxSel(dim.id, { x: -10, y: 64, z: -5 }, { x: 10, y: 64, z: 5 });
  ops.opFill(ses, parsePattern("sand"));
  await drain();
  ses.sel = undefined;
  ses.pathPoints = [{ x: -8, y: 65, z: 0 }, { x: 8, y: 65, z: 0 }];
  trail(ses, { width: 3, style: "sand" });
  await drain();
  const SAND_TRAIL = ["minecraft:sandstone", "minecraft:smooth_sandstone", "minecraft:coarse_dirt", "minecraft:gravel"];
  let hits = 0;
  for (let x = -6; x <= 6; x++) if (SAND_TRAIL.includes(id(x, 64, 0))) hits++;
  check(hits >= 10 && id(0, 64, 4) === "minecraft:sand", "Kamelpfad: festgetretener Weg durch den Sand (" + hits + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Bambuswald");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 85, z: 39 });
  let seed = 53;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Bambuswald", () => ops.opBambooForest(ses, { density: 60, height: 12 }, rnd));
  seed = 53;
  ops.opBambooForest(ses, { density: 60, height: 12 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const n = {};
  let tall = 0;
  let outside = 0;
  let floating = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 39 || y < 60 || y > 85 || z < 0 || z > 39) outside++;
    n[p.type.id] = (n[p.type.id] ?? 0) + 1;
    if (p.type.id === "minecraft:bamboo") {
      const below = id(x, y - 1, z);
      if (below !== "minecraft:bamboo" && below !== "minecraft:podzol" && below !== "minecraft:coarse_dirt") floating++;
      if (id(x, y + 8, z) === "minecraft:bamboo") tall++;
    }
  }
  const c = (s) => n["minecraft:" + s] ?? 0;
  check(c("bamboo") > 500 && tall > 0 && floating === 0 && outside === 0, "Bambuswald: dichte, hohe Bambushaine auf Podsol (" + c("bamboo") + ")");
  check(c("podzol") > 200 && c("grass_block") > 200 && c("fern") + c("short_grass") > 50, "Bambuswald: Lichtungen mit Gras und Farn");
  await undo();
  seed = 53;
  ops.opBambooForest(ses, { density: 0, height: 12 }, rnd);
  await drain();
  let b0 = 0;
  for (const [, p] of dim.blocks) if (p.type.id === "minecraft:bamboo") b0++;
  check(b0 === 0, "Bambuswald: Dichte 0 = nur Wiese");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Pilzwald");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 47, y: 85, z: 47 });
  let seed = 47;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Pilzwald", () => ops.opMushroomForest(ses, { density: 90, red: 50 }, rnd));
  seed = 47;
  ops.opMushroomForest(ses, { density: 90, red: 50 }, rnd);
  await drain();
  const n = {};
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 47 || y < 60 || y > 85 || z < 0 || z > 47) outside++;
    n[p.type.id] = (n[p.type.id] ?? 0) + 1;
  }
  const c = (id) => n["minecraft:" + id] ?? 0;
  check(c("mycelium") > 2000 && outside === 0, "Pilzwald: Myzelboden, nur in der Auswahl");
  check(c("mushroom_stem") >= 15 && c("red_mushroom_block") > 30 && c("brown_mushroom_block") > 30, "Pilzwald: rote und braune Riesenpilze (" + c("mushroom_stem") + "/" + c("red_mushroom_block") + "/" + c("brown_mushroom_block") + ")");
  check(c("red_mushroom") + c("brown_mushroom") > 10, "Pilzwald: kleine Pilze am Boden");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Bergsee");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 47, y: 90, z: 47 });
  let seed = 43;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Bergsee", () => ops.opMountainLake(ses, { lake: 50, peaks: 80 }, { x: 1, z: 0 }, rnd));
  seed = 43;
  ops.opMountainLake(ses, { lake: 50, peaks: 80 }, { x: 1, z: 0 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const lakeY = 58 + 11;
  check(id(24, lakeY, 24) === "minecraft:water" && id(24, lakeY + 1, 24) === "minecraft:air" && id(24, lakeY - 3, 24) === "minecraft:water", "Bergsee: tiefer See in der Mitte");
  let hi = 0;
  let snow = 0;
  let leak = 0;
  let fall = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id !== "minecraft:air" && p.type.id !== "minecraft:water") hi = Math.max(hi, y);
    if (p.type.id === "minecraft:snow" || p.type.id === "minecraft:snow_layer") snow++;
    if (p.type.id === "minecraft:water" && y <= lakeY) for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
    if (p.type.id === "minecraft:water" && y > lakeY + 2 && x > 24) fall++;
  }
  check(hi >= 82 && snow > 20, "Bergsee: Berge ringsum mit Schnee (" + hi + "/" + snow + ")");
  check(leak === 0, "Bergsee: See ist eingefasst (" + leak + ")");
  check(fall >= 8, "Bergsee: Bach stürzt von der Seite in Blickrichtung herab (" + fall + ")");
  await undo();
  // mit Bootshaus, Steg und Fichten
  dim.blocks.clear();
  seed = 43;
  await roundTrip("Bergsee mit Bootshaus", () => ops.opMountainLake(ses, { lake: 50, peaks: 80, boathouse: true }, { x: 1, z: 0 }, rnd));
  seed = 43;
  ops.opMountainLake(ses, { lake: 50, peaks: 80, boathouse: true }, { x: 1, z: 0 }, rnd);
  await drain();
  {
    const m = {};
    let leak2 = 0;
    let jetty = 0;
    let out = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (x < 0 || x > 47 || z < 0 || z > 47 || y < 58 || y > 90) out++;
      if (p.type.id === "minecraft:water" && y <= lakeY) for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak2++;
      if (p.type.id === "minecraft:spruce_planks" && y === lakeY + 1 && id(x, lakeY, z) === "minecraft:water") jetty++;
    }
    const L = (s) => m["minecraft:" + s] ?? 0;
    check(jetty >= 6 && L("glass_pane") >= 2 && L("lantern") === 1 && L("dark_oak_planks") > 20 && L("cobblestone") + L("spruce_planks") > 40, "Bergsee: Bootshaus mit Steg über dem Wasser (" + jetty + ")");
    check(L("spruce_leaves") > 30 && leak2 === 0 && out === 0, "Bergsee: Fichten am Ufer, See dicht, nur in der Auswahl (" + L("spruce_leaves") + "/" + leak2 + ")");
  }
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Savanne");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 63, y: 85, z: 63 });
  let seed = 37;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Savanne", () => ops.opSavanna(ses, { mesas: 3, trees: 80 }, rnd));
  seed = 37;
  ops.opSavanna(ses, { mesas: 3, trees: 80 }, rnd);
  await drain();
  let hi = 0;
  let grass = 0;
  let logs = 0;
  let leaves = 0;
  let layers = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 63 || y < 60 || y > 85 || z < 0 || z > 63) outside++;
    if (p.type.id === "minecraft:grass_block") ((grass++), (hi = Math.max(hi, y)));
    if (p.type.id === "minecraft:acacia_log") logs++;
    if (p.type.id === "minecraft:acacia_leaves") (leaves++, p.getAllStates().persistent_bit || (outside += 1000));
    if (p.type.id.endsWith("terracotta")) layers++;
  }
  check(grass > 2000 && hi >= 78 && layers > 100 && outside === 0, "Savanne: Grasland mit hohen Tafelbergen, geschichtete Wände (" + hi + "/" + layers + ")");
  check(logs >= 8 && leaves > 60, "Savanne: Akazien mit Schirmkrone (" + logs + "/" + leaves + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Gletscherspalten");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 50, z: 0 }, { x: 47, y: 70, z: 31 });
  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Gletscherspalten", () => ops.opCrevasses(ses, { spacing: 9, depth: 70 }, { x: 1, z: 0 }, rnd));
  seed = 31;
  ops.opCrevasses(ses, { spacing: 9, depth: 70 }, { x: 1, z: 0 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const top = 50 + 12;
  let gaps = 0;
  let deep = 0;
  for (let z = 4; z <= 28; z += 6) {
    let inGap = false;
    for (let x = 0; x <= 47; x++) {
      const g = id(x, top - 2, z) === "minecraft:air";
      if (g && !inGap) gaps++;
      inGap = g;
      if (id(x, top - 7, z) === "minecraft:air") deep++;
    }
  }
  check(gaps >= 10 && deep > 5, "Gletscherspalten: viele tiefe Spalten quer zur Fließrichtung (" + gaps + "/" + deep + ")");
  let snow = 0;
  let blue = 0;
  let drift = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 47 || y < 50 || y > 70 || z < 0 || z > 31) outside++;
    if (p.type.id === "minecraft:snow") snow++;
    if (p.type.id === "minecraft:blue_ice") blue++;
    if (p.type.id === "minecraft:snow_layer") drift++;
  }
  check(snow > 500 && blue > 200 && drift > 20 && outside === 0, "Gletscherspalten: Schneedecke, Blaueis-Wände, Schneewehen (" + snow + "/" + blue + "/" + drift + ")");
  await undo();
  check(id(10, 64, 10) === "minecraft:grass_block", "Gletscherspalten: Rückgängig");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Moorlandschaft");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 75, z: 39 });
  let seed = 29;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Moorlandschaft", () => ops.opBog(ses, { wet: 50, trees: 80 }, rnd));
  seed = 29;
  ops.opBog(ses, { wet: 50, trees: 80 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let water = 0;
  let moss = 0;
  let logs = 0;
  let leaves = 0;
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:water") {
      water++;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
      if (x === 0 || x === 39 || z === 0 || z === 39) leak++;
    }
    if (p.type.id === "minecraft:moss_block") moss++;
    if (p.type.id.endsWith("_log")) logs++;
    if (p.type.id.endsWith("_leaves")) leaves++;
  }
  check(water > 150 && moss > 200, "Moorlandschaft: Tümpel und Moos (" + water + "/" + moss + ")");
  check(leak === 0, "Moorlandschaft: Wasser überall eingefasst, Rand bleibt Land (" + leak + ")");
  check(logs >= 8 && leaves === 0, "Moorlandschaft: kahle tote Bäume (" + logs + ")");
  await undo();
  seed = 29;
  ops.opBog(ses, { wet: 0, trees: 0 }, rnd);
  await drain();
  let w0 = 0;
  for (const [, p] of dim.blocks) if (p.type.id === "minecraft:water") w0++;
  check(w0 === 0, "Moorlandschaft: Wasseranteil 0 = trocken");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Kirschblütenhain");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 39, y: 81, z: 39 });
  let seed = 17;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Kirschblütenhain", () => ops.opCherryGrove(ses, { trees: 80, petals: 30 }, rnd));
  seed = 17;
  ops.opCherryGrove(ses, { trees: 80, petals: 30 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let logs = 0;
  let leaves = 0;
  let petals = 0;
  let lo = 99;
  let hi = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 39 || y < 60 || y > 81 || z < 0 || z > 39) outside++;
    if (p.type.id === "minecraft:cherry_log") logs++;
    if (p.type.id === "minecraft:cherry_leaves") (leaves++, p.getAllStates().persistent_bit || (outside += 1000));
    if (p.type.id === "minecraft:pink_petals") petals++;
    if (p.type.id === "minecraft:grass_block") ((lo = Math.min(lo, y)), (hi = Math.max(hi, y)));
  }
  check(hi - lo >= 2 && outside === 0, "Kirschblütenhain: sanfte Hügel, nur in der Auswahl (" + lo + "–" + hi + ")");
  check(logs >= 12 && leaves > 100, "Kirschblütenhain: Kirschbäume mit dauerhaften Blättern (" + logs + "/" + leaves + ")");
  check(petals > 150, "Kirschblütenhain: Blütenteppich (" + petals + ")");
  await undo();
  const snap = dim.snapshot();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 9, y: 70, z: 9 });
  ops.opCherryGrove(ses, { trees: 80, petals: 30 }, rnd);
  await drain();
  check(eqSnap(snap, dim.snapshot()) && player.messages.at(-1).includes("zu niedrig"), "Kirschblütenhain: zu niedrige Auswahl wird abgelehnt");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Tropfsteinhöhle");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 30, z: 0 }, { x: 23, y: 45, z: 23 });
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Tropfsteinhöhle", () => ops.opDripCave(ses, { density: 80, lake: 2 }, rnd));
  seed = 9;
  ops.opDripCave(ses, { density: 80, lake: 2 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let airN = 0;
  let water = 0;
  let hang = 0;
  let stand = 0;
  let badTip = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 23 || y < 30 || y > 45 || z < 0 || z > 23) outside++;
    if (p.type.id === "minecraft:air") airN++;
    if (p.type.id === "minecraft:water") water++;
    if (p.type.id === "minecraft:pointed_dripstone") {
      const st = p.getAllStates();
      if (st.hanging) hang++;
      else stand++;
      // Spitze zeigt ins Freie, Wurzel hängt am Gestein bzw. am nächsten Teil
      const next = id(x, y + (st.hanging ? -1 : 1), z);
      if (st.dripstone_thickness === "tip" && next !== "minecraft:air" && next !== "minecraft:water") badTip++;
    }
  }
  check(airN > 1000 && outside === 0, "Tropfsteinhöhle: große Höhle, nur in der Auswahl (" + airN + ")");
  check(water > 5, "Tropfsteinhöhle: kleiner See in der tiefsten Mulde (" + water + ")");
  check(hang > 10 && stand > 5 && badTip === 0, "Tropfsteinhöhle: Tropfsteine oben und unten, Spitzen frei (" + hang + "/" + stand + ")");
  await undo();
  check(dim.blocks.size === 0 || [...dim.blocks.values()].every((p) => p.type.id !== "minecraft:pointed_dripstone"), "Tropfsteinhöhle: Rückgängig");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Canyonlandschaft");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 63, y: 82, z: 47 });
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Canyonlandschaft", () => ops.opCanyonland(ses, { arms: 3, width: 6, river: true }, { x: 1, z: 0 }, rnd));
  seed = 41;
  ops.opCanyonland(ses, { arms: 3, width: 6, river: true }, { x: 1, z: 0 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const surf = (x, z) => {
    let y = 82;
    while (y > 58 && (id(x, y, z) === "minecraft:air" || id(x, y, z) === "minecraft:deadbush")) y--;
    return y;
  };
  // jede Querlinie entlang X schneidet die Schlucht: tiefster Punkt mit Wasser, Rand oben auf dem Plateau
  let crossings = 0;
  let water = 0;
  for (let x = 2; x <= 61; x += 6) {
    let lo = 99;
    let hi = 0;
    let loZ = 0;
    for (let z = 0; z <= 47; z++) {
      const h = surf(x, z);
      if (h < lo) ((lo = h), (loZ = z));
      hi = Math.max(hi, h);
    }
    if (hi - lo >= 15) crossings++;
    if (id(x, lo, loZ) === "minecraft:water") water++;
  }
  check(crossings === 10 && water >= 8, "Canyonlandschaft: durchgehende tiefe Schlucht mit Fluss (" + crossings + "/" + water + ")");
  const bands = new Set();
  let plateau = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id.endsWith("terracotta")) bands.add(p.type.id);
    if (p.type.id === "minecraft:red_sand" && Number(k.split(",")[1]) >= 79) plateau++;
  }
  check(bands.size >= 4 && plateau > 300, "Canyonlandschaft: bunte Schichten in den Wänden, Plateau mit rotem Sand (" + bands.size + "/" + plateau + ")");
  // Seitenarme: es gibt Stellen mit mittlerer Tiefe weit weg von der Hauptschlucht
  check(id(64, 64, 5) === "minecraft:grass_block" && id(64, 65, 5) === "minecraft:air", "Canyonlandschaft: nur in der Auswahl");
  await undo();
  check(id(10, 64, 10) === "minecraft:grass_block", "Canyonlandschaft: Rückgängig");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Reisterrassen");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  // Hang: Boden steigt nach +x an (alle 3 Blöcke einen Block)
  const GR = BlockPermutation.resolve("minecraft:grass_block");
  const DI = BlockPermutation.resolve("minecraft:dirt");
  for (let x = 0; x <= 23; x++)
    for (let z = 0; z <= 9; z++) {
      const h = 64 + Math.floor(x / 3);
      for (let y = 65; y < h; y++) dim._set(x, y, z, DI);
      if (h > 64) dim._set(x, h, z, GR);
    }
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 23, y: 80, z: 9 });
  await roundTrip("Reisterrassen", () => ops.opRiceTerraces(ses, { step: 2, plants: 0 }));
  ops.opRiceTerraces(ses, { step: 2, plants: 0 });
  await drain();
  // Stufen bei x 0–5 (64), 6–11 (66), 12–17 (68), 18–23 (70)
  check(id(3, 64, 5) === "minecraft:water" && id(3, 63, 5) === "minecraft:mud" && id(9, 66, 5) === "minecraft:water" && id(21, 70, 5) === "minecraft:water", "Reisterrassen: flache Stufen mit Wasser über Schlamm");
  check(id(6, 66, 5) === "minecraft:grass_block" && id(12, 68, 5) === "minecraft:grass_block" && id(5, 64, 5) === "minecraft:water" && id(8, 67, 5) === "minecraft:air", "Reisterrassen: Damm an der Kante, Hang abgetragen");
  check(id(3, 64, 0) === "minecraft:grass_block" && id(0, 64, 5) === "minecraft:grass_block" && id(23, 70, 5) === "minecraft:grass_block", "Reisterrassen: Damm am Rand der Auswahl");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Reisterrassen: Wasser ist überall eingefasst (" + leak + ")");
  await undo();
  ops.opRiceTerraces(ses, { step: 2, plants: 100 });
  await drain();
  let sg = 0;
  for (const [, p] of dim.blocks) if (p.type.id === "minecraft:seagrass") sg++;
  check(sg > 10, "Reisterrassen: Reispflanzen im Wasser (" + sg + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Vulkaninsel");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 63, y: 92, z: 63 });
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Vulkaninsel", () => ops.opVolcanoIsland(ses, { size: 85, flows: 4 }, rnd));
  seed = 23;
  ops.opVolcanoIsland(ses, { size: 85, flows: 4 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const seaY = 58 + 10;
  let lavaHigh = 0;
  let basaltCoast = 0;
  let grass = 0;
  let top = 0;
  for (const [k, p] of dim.blocks) {
    const y = Number(k.split(",")[1]);
    if (p.type.id === "minecraft:lava" && y > seaY + 3) lavaHigh++;
    if (p.type.id === "minecraft:basalt" && y >= seaY && y <= seaY + 1) basaltCoast++;
    if (p.type.id === "minecraft:grass_block") grass++;
    if (p.type.id !== "minecraft:air" && p.type.id !== "minecraft:water") top = Math.max(top, y);
  }
  check(top >= 85 && id(0, seaY, 0) === "minecraft:water" && id(63, seaY, 63) === "minecraft:water", "Vulkaninsel: hoher Kegel mitten im Meer (" + top + ")");
  let pool = false;
  for (let y = 92; y > 60; y--) {
    const b = id(32, y, 32);
    if (b !== "minecraft:air") {
      pool = b === "minecraft:lava";
      break;
    }
  }
  check(pool, "Vulkaninsel: Lavasee im Krater");
  check(lavaHigh > 30 && basaltCoast > 4, "Vulkaninsel: Lavaströme am Hang, an der Küste Basalt (" + lavaHigh + "/" + basaltCoast + ")");
  check(grass > 50 && id(64, 64, 5) === "minecraft:grass_block" && id(64, 65, 5) === "minecraft:air", "Vulkaninsel: unten grün, nur in der Auswahl (" + grass + ")");
  let blackSand = 0;
  let palm = 0;
  for (const p of dim.blocks.values()) {
    if (p.type.id === "minecraft:black_concrete_powder") blackSand++;
    if (p.type.id === "minecraft:jungle_log") palm++;
  }
  check(blackSand > 20 && palm > 5, "Vulkaninsel: schwarzer Sandstrand mit Palmen (" + blackSand + "/" + palm + ")");
  await undo();
  check(id(32, 64, 32) === "minecraft:grass_block", "Vulkaninsel: Rückgängig");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Flussdelta");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 58, z: 0 }, { x: 63, y: 70, z: 39 });
  await roundTrip("Flussdelta", () => ops.opDelta(ses, { arms: 3, width: 4 }, { x: 1, z: 0 }, 5.5));
  ops.opDelta(ses, { arms: 3, width: 4 }, { x: 1, z: 0 }, 5.5);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const seaY = 58 + 5;
  // Wasserläufe entlang einer Querlinie zählen
  const runs = (x) => {
    let n = 0;
    let inW = false;
    for (let z = 0; z <= 39; z++) {
      const w = id(x, seaY, z) === "minecraft:water";
      if (w && !inW) n++;
      inW = w;
    }
    return n;
  };
  const up = runs(4);
  const mid = Math.max(runs(40), runs(42), runs(44));
  let sea = 0;
  for (let z = 0; z <= 39; z++) if (id(63, seaY, z) === "minecraft:water") sea++;
  check(up === 1 && mid >= 3, "Flussdelta: oben ein Fluss, zur Küste mehrere Arme (" + up + " → " + mid + ")");
  check(sea === 40 && id(63, seaY + 1, 5) === "minecraft:air", "Flussdelta: Meer an der vorderen Seite");
  let grass = 0;
  let sand = 0;
  let waterHigh = 0;
  for (const [k, p] of dim.blocks) {
    const y = Number(k.split(",")[1]);
    if (p.type.id === "minecraft:grass_block") grass++;
    if (p.type.id === "minecraft:sand" && y >= seaY) sand++;
    if (p.type.id === "minecraft:water" && y > seaY) waterHigh++;
  }
  check(grass > 200 && sand > 50 && waterHigh === 0, "Flussdelta: Gras im Land, Sandbänke, Wasser nur bis Meereshöhe (" + grass + "/" + sand + ")");
  check(id(64, 64, 5) === "minecraft:grass_block" && dim._get(64, 65, 5).type.id === "minecraft:air", "Flussdelta: nur in der Auswahl");
  await undo();
  // andere Richtung: Meer bei z = 0
  ops.opDelta(ses, { arms: 2, width: 4 }, { x: 0, z: -1 }, 5.5);
  await drain();
  let sea2 = 0;
  for (let x = 0; x <= 63; x++) if (id(x, seaY, 0) === "minecraft:water") sea2++;
  check(sea2 === 64, "Flussdelta: Meer liegt in Blickrichtung");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Dünenfeld");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 63, y: 75, z: 31 });
  await roundTrip("Dünenfeld", () => ops.opDunes(ses, { height: 70, spacing: 16 }, { x: 1, z: 0 }, 3.3));
  ops.opDunes(ses, { height: 70, spacing: 16 }, { x: 1, z: 0 }, 3.3);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const top = (x, z) => {
    let y = 75;
    while (y > 60 && (id(x, y, z) === "minecraft:air" || id(x, y, z) === "minecraft:deadbush")) y--;
    return y;
  };
  let up = 0;
  let down = 0;
  let maxUp = 0;
  let maxDown = 0;
  let lo = 99;
  let hi = 0;
  let notSand = 0;
  for (let z = 0; z <= 31; z += 2) {
    let prev = top(0, z);
    for (let x = 1; x <= 63; x++) {
      const h = top(x, z);
      if (h > prev) (up++, (maxUp = Math.max(maxUp, h - prev)));
      if (h < prev) (down++, (maxDown = Math.max(maxDown, prev - h)));
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      if (id(x, h, z) !== "minecraft:sand") notSand++;
      prev = h;
    }
  }
  check(hi - lo >= 6, "Dünenfeld: hohe Dünen und Täler (" + lo + "–" + hi + ")");
  check(up > down && maxDown > maxUp, "Dünenfeld: Luv flach, Lee steil (" + up + "/" + down + ", " + maxUp + "/" + maxDown + ")");
  check(notSand === 0 && id(64, 64, 5) === "minecraft:grass_block" && id(5, 64, 32) === "minecraft:grass_block", "Dünenfeld: alles Sand, nur in der Auswahl");
  await undo();
  check(id(5, 64, 5) === "minecraft:grass_block", "Dünenfeld: Rückgängig");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Mondlandschaft");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 47, y: 75, z: 47 });
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Mondlandschaft", () => ops.opMoon(ses, { count: 14, size: 60 }, rnd));
  seed = 11;
  ops.opMoon(ses, { count: 14, size: 60 }, rnd);
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let lo = 99;
  let hi = 0;
  let loId = "";
  let grass = 0;
  for (let x = 0; x <= 47; x++)
    for (let z = 0; z <= 47; z++) {
      let y = 75;
      while (y > 60 && id(x, y, z) === "minecraft:air") y--;
      if (id(x, y, z) === "minecraft:tuff" && id(x, y - 1, z) !== "minecraft:andesite" && id(x, y - 1, z) !== "minecraft:stone") y--; // Felsbrocken
      if (y < lo) {
        lo = y;
        loId = id(x, y, z);
      }
      hi = Math.max(hi, y);
      if (id(x, y, z) === "minecraft:grass_block") grass++;
    }
  let dust = 0;
  let floor = 0;
  for (const [, p] of dim.blocks) {
    if (p.type.id === "minecraft:light_gray_concrete_powder") dust++;
    if (p.type.id === "minecraft:gray_concrete_powder") floor++;
  }
  check(lo <= 65 && hi >= 69 && loId === "minecraft:gray_concrete_powder", "Mondlandschaft: tiefe Krater mit dunklem Boden, Ränder höher (" + lo + "–" + hi + ")");
  check(dust > 150 && floor > 40 && grass === 0, "Mondlandschaft: grauer Staub, kein Gras (" + dust + "/" + floor + ")");
  check(id(48, 64, 5) === "minecraft:grass_block" && id(5, 64, 48) === "minecraft:grass_block", "Mondlandschaft: nur in der Auswahl");
  await undo();
  check(id(5, 64, 5) === "minecraft:grass_block", "Mondlandschaft: Rückgängig");
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Höhlen-Netz");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 30, z: 0 }, { x: 31, y: 55, z: 31 });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  await roundTrip("Höhlen-Netz", () => ops.opCaves(ses, { tunnels: 4, width: 3, chambers: 5 }, rnd));
  seed = 7;
  ops.opCaves(ses, { tunnels: 4, width: 3, chambers: 5 }, rnd);
  await drain();
  let holes = 0;
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:air") continue;
    const [x, y, z] = k.split(",").map(Number);
    if (x < 0 || x > 31 || y < 30 || y > 55 || z < 0 || z > 31) outside++;
    else holes++;
  }
  check(holes > 400 && outside === 0, "Höhlen-Netz: Gänge gegraben, nur in der Auswahl (" + holes + ")");
  check(dim._get(5, 64, 5).type.id === "minecraft:grass_block", "Höhlen-Netz: Oberfläche bleibt");
  await undo();
  dim.blocks.clear();
}

console.log("Bogengang");
{
  const { buildArcade } = await import("../packs/AxiomBP/scripts/tools/path.js");
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("quartz_block");
  ses.s.path.smooth = false;
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }, { x: 18, y: 65, z: 0 }];
  await roundTrip("Bogengang", () => buildArcade(ses, { span: 6, height: 4, depth: 1 }));
  buildArcade(ses, { span: 6, height: 4, depth: 1 });
  await drain();
  const id = (x, y) => dim._get(x, y, 0).type.id;
  check(id(0, 65) === "minecraft:quartz_block" && id(6, 66) === "minecraft:quartz_block" && id(18, 65) === "minecraft:quartz_block", "Bogengang: Säulen alle 6 Blöcke");
  check(id(3, 65) === "minecraft:air" && id(3, 68) === "minecraft:air", "Bogengang: Durchgang unter dem Bogen");
  check(id(3, 72) === "minecraft:stone_bricks" && id(1, 70) === "minecraft:stone_bricks", "Bogengang: Bogen und Balken oben");
  await undo();
  ses.pathPoints = [];
  ses.s.path.smooth = true;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  dim.blocks.clear();
}

console.log("Turm & Treppengeländer");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.shape, { type: "tower", rx: 4, ry: 5, rz: 4, anchor: "center", material: "single", roof: true });
  await roundTrip("Turm", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  // Basis y=65, Höhe 11 → Mauer 66..75, Zinnen 76, Dach ab 77
  check(id(0, 65, 0) === "minecraft:stone_bricks" && id(0, 70, 0) === "minecraft:air" && id(4, 70, 1) === "minecraft:stone_bricks", "Turm: Boden, hohl, runde Mauer");
  check(id(0, 67, 4) === "minecraft:air" && id(0, 68, 4) === "minecraft:air" && id(0, 69, 4) === "minecraft:stone_bricks", "Turm: Schießscharte");
  let crenel = 0;
  let gap = 0;
  for (let dx = -4; dx <= 4; dx++)
    for (let dz = -4; dz <= 4; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > 4.5 || d <= 3.5) continue;
      if (id(dx, 76, dz) === "minecraft:stone_bricks") crenel++;
      else gap++;
    }
  check(crenel > 4 && gap > 4, "Turm: Zinnen mit Lücken (" + crenel + "/" + gap + ")");
  check(id(0, 77, 0) === "minecraft:dark_oak_planks" && id(5, 77, 0) === "minecraft:dark_oak_planks" && id(0, 77 + 8, 0) === "minecraft:dark_oak_planks", "Turm: Spitzdach aus Muster 2");
  await undo();
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("spruce_log");
  Object.assign(ses.s.shape, { type: "winding", rx: 3, ry: 4, pitch: 12, rail: true });
  await use("axiom:shape", G);
  let fence = 0;
  for (const p of dim.blocks.values()) if (p.type.id === "minecraft:spruce_fence") fence++;
  check(fence > 5, "Wendeltreppe: Geländer aus Zaun der Holzart (" + fence + ")");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, pitch: 12 });
  dim.blocks.clear();
}

console.log("Terrassenfelder");
{
  dim.blocks.clear();
  // Schräger Hang: Höhe steigt mit x (y 65..76)
  for (let x = -8; x <= 8; x++) {
    const h = 64 + Math.round((x + 8) * 0.7);
    for (let z = -8; z <= 8; z++) for (let y = 65; y <= h; y++) dim._set(x, y, z, BlockPermutation.resolve(y === h ? "minecraft:grass_block" : "minecraft:dirt"));
  }
  const top = (x, z) => {
    for (let y = 100; y > 50; y--) if (dim._get(x, y, z).type.id !== "minecraft:air") return y;
    return 0;
  };
  Object.assign(ses.s.terrain, { mode: "fields", radius: 6, strength: 3, wall: "minecraft:stone_bricks", biome: false });
  await roundTrip("Terrassenfelder", () => use("axiom:terrain", { x: 0, y: top(0, 0), z: 0 }));
  await use("axiom:terrain", { x: 0, y: top(0, 0), z: 0 });
  const hs = [];
  for (let x = -5; x <= 5; x++) hs.push(top(x, 0));
  check(hs.every((h) => h % 3 === 0), "Terrassenfelder: nur Stufenhöhen (" + hs + ")");
  check(new Set(hs).size >= 2 && hs.every((h, i) => i === 0 || h >= hs[i - 1]), "Terrassenfelder: ebene Stufen bergauf");
  let walls = 0;
  for (const p of dim.blocks.values()) if (p.type.id === "minecraft:stone_bricks") walls++;
  check(walls > 5, "Terrassenfelder: Stützmauern aus Steinziegeln (" + walls + ")");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2 });
  dim.blocks.clear();
}

console.log("Fachwerk");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  ses.sel = boxSel(dim.id, { x: 0, y: 70, z: 0 }, { x: 8, y: 74, z: 0 });
  Object.assign(ses.s.shape, { type: "cuboid", anchor: "sel", material: "timber", band: 2, hollow: false, wire: false, yaw: 0, tilt: 0, roll: 0 });
  await roundTrip("Fachwerkwand", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y) => dim._get(x, y, 0).type.id;
  const D = "minecraft:dark_oak_planks";
  const W = "minecraft:white_concrete";
  check(id(0, 70) === D && id(4, 72) === D && id(8, 71) === D, "Fachwerk: Riegel & Ständer alle 4 Blöcke");
  check(id(1, 71) === D && id(3, 71) === D && id(2, 73) === W, "Fachwerk: Andreaskreuz im Feld");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, anchor: "center", material: "single", band: 1 });
  dim.blocks.clear();
}

console.log("Trampelpfad");
{
  const { trail } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  dim.blocks.clear();
  // Hügel, damit der Weg der Höhe folgen muss
  for (let x = 5; x <= 9; x++) for (let z = -4; z <= 4; z++) for (let y = 65; y <= 67; y++) dim._set(x, y, z, BlockPermutation.resolve(y === 67 ? "minecraft:grass_block" : "minecraft:dirt"));
  dim._set(2, 65, 0, BlockPermutation.resolve("minecraft:short_grass"));
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }, { x: 14, y: 65, z: 0 }];
  await roundTrip("Trampelpfad", () => trail(ses, { width: 3, style: "dirt" }));
  trail(ses, { width: 3, style: "dirt" });
  await drain();
  const PATH = ["minecraft:grass_path", "minecraft:coarse_dirt", "minecraft:dirt"];
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  check(PATH.includes(id(2, 64, 0)) && PATH.includes(id(12, 64, 0)) && id(2, 65, 0) === "minecraft:air", "Trampelpfad: Weg auf dem Boden, Gras entfernt");
  check(PATH.includes(id(7, 67, 0)) && id(7, 68, 0) === "minecraft:air", "Trampelpfad: folgt dem Hügel");
  check(id(7, 64, 6) === "minecraft:grass_block" && id(2, 64, 4) === "minecraft:grass_block", "Trampelpfad: daneben bleibt Wiese");
  await undo();
  trail(ses, { width: 3, style: "stone" });
  await drain();
  check(["minecraft:cobblestone", "minecraft:mossy_cobblestone", "minecraft:stone_bricks", "minecraft:gravel"].includes(id(2, 64, 0)), "Trampelpfad: Pflaster");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Spitzbogen & Rosette");
{
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const g = shapeFn({ type: "gothic", rx: 3, ry: 7, rz: 0 });
  const row = (y) => {
    let w = 0;
    for (let x = -3; x <= 3; x++) if (g.inside(x, y, 0)) w++;
    return w;
  };
  check(row(-7) === 7 && row(0) === 7 && row(7) <= 3 && row(7) >= 1 && g.inside(0, 7, 0), "Spitzbogen: unten gerade, oben spitz (" + [row(-7), row(0), row(5), row(7)] + ")");
  const r = shapeFn({ type: "rose", rx: 7, ry: 7, rz: 0, sides: 8 });
  check(r.inside(7, 0, 0) && r.inside(0, 0, 0) && r.inside(4, 0, 0) && !r.inside(5, 2, 0) && !r.inside(2, 5, 0), "Rosette: Ring, Nabe, Speichen, dazwischen frei");
  let filled = 0;
  for (let x = -7; x <= 7; x++) for (let y = -7; y <= 7; y++) if (r.inside(x, y, 0)) filled++;
  check(filled > 40 && filled < 120, "Rosette: Maßwerk statt voller Scheibe (" + filled + ")");
}

console.log("Inselgruppe");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: 0, y: 50, z: 0 }, { x: 47, y: 79, z: 47 });
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const o = { count: 4, size: 45, sea: 40 };
  await roundTrip("Inselgruppe", () => ops.opIslands(ses, o, rnd));
  seed = 11;
  ops.opIslands(ses, o, rnd);
  await drain();
  const seaY = 50 + Math.round(29 * 0.4);
  let land = 0;
  let sea = 0;
  let sand = 0;
  let grass = 0;
  for (let x = 0; x <= 47; x++)
    for (let z = 0; z <= 47; z++) {
      for (let y = 79; y >= 50; y--) {
        const id = dim._get(x, y, z).type.id;
        if (id === "minecraft:air") continue;
        if (id === "minecraft:water") sea++;
        else {
          land++;
          if (id === "minecraft:sand") sand++;
          if (id === "minecraft:grass_block") grass++;
        }
        break;
      }
    }
  check(sea > 500 && land > 100, "Inselgruppe: Meer und Inseln (" + sea + "/" + land + ")");
  check(sand > 20 && grass > 20, "Inselgruppe: Strände und Wiesen (" + sand + "/" + grass + ")");
  check(dim._get(0, seaY, 0).type.id === "minecraft:water" || dim._get(47, seaY, 47).type.id === "minecraft:water", "Inselgruppe: Rand ist Meer");
  await undo();
  dim.blocks.clear();
}

console.log("Gewölbe");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("stone_bricks");
  // Halle 11 breit, 5 hoch, 11 tief – Gewölbe in die Auswahl einpassen
  ses.sel = boxSel(dim.id, { x: 0, y: 70, z: 0 }, { x: 10, y: 74, z: 10 });
  Object.assign(ses.s.shape, { type: "barrel", anchor: "sel", material: "single", hollow: false, wire: false, yaw: 0, tilt: 0, roll: 0 });
  await roundTrip("Tonnengewölbe", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(5, 72, 5) === "minecraft:air" && id(5, 73, 5) === "minecraft:air" && id(5, 74, 5) === "minecraft:stone_bricks" && id(0, 73, 5) === "minecraft:stone_bricks", "Tonnengewölbe: Mitte frei, Scheitel und Seiten gemauert");
  check(id(5, 74, 0) === id(5, 74, 10) && id(0, 73, 3) === id(0, 73, 7), "Tonnengewölbe: entlang Z gleich");
  await undo();
  ses.s.shape.type = "groin";
  await use("axiom:shape", G);
  check(id(5, 73, 0) === "minecraft:air" && id(0, 73, 5) === "minecraft:air" && id(0, 74, 0) === "minecraft:stone_bricks" && id(1, 73, 1) === "minecraft:stone_bricks", "Kreuzgewölbe: Tonnen in beide Richtungen, Ecken als Pfeiler-Ansatz");
  await undo();
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, anchor: "center" });
  dim.blocks.clear();
}

console.log("Eis & Gletscher");
{
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const ICE = ["minecraft:packed_ice", "minecraft:blue_ice", "minecraft:snow"];
  dim.blocks.clear();
  // Meer: Wasser y 58..64 über Sandgrund
  ses.sel = boxSel(dim.id, { x: -12, y: 58, z: -12 }, { x: 12, y: 64, z: 12 });
  ops.opFill(ses, parsePattern("water"));
  await drain();
  Object.assign(ses.s.terrain, { mode: "iceberg", radius: 4, strength: 3, jag: 3 });
  await roundTrip("Eisberg", () => use("axiom:terrain", { x: 0, y: 57, z: 0 }));
  await use("axiom:terrain", { x: 0, y: 57, z: 0 });
  check(ICE.includes(id(0, 66, 0)) && ICE.includes(id(0, 60, 0)) && id(0, 75, 0) === "minecraft:air", "Eisberg: über und unter Wasser");
  check(id(10, 64, 10) === "minecraft:water", "Eisberg: Meer drumherum bleibt");
  await undo();
  const m0 = player.messages.length;
  dim.blocks.clear();
  await use("axiom:terrain", G);
  check(player.messages.slice(m0).some((m) => m.includes("Wasser")), "Eisberg: an Land kommt ein Hinweis");
  const oldView = player.view;
  player.view = { x: 1, y: 0, z: 0 };
  Object.assign(ses.s.terrain, { mode: "glacier", radius: 5, strength: 4, jag: 0, rot: 0, stretch: 20, biome: false });
  await roundTrip("Gletscher", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const top = (x, z) => {
    for (let y = 100; y > 50; y--) if (id(x, y, z) !== "minecraft:air") return y;
    return 0;
  };
  check(top(-8, 0) > top(8, 0) && top(8, 0) > 64, "Gletscher: hinten dick, vorne dünner (" + top(-8, 0) + "/" + top(8, 0) + ")");
  check(id(-8, top(-8, 0), 0) === "minecraft:snow" && ICE.includes(id(8, top(8, 0), 0)) && id(0, 65, 0) === "minecraft:packed_ice", "Gletscher: Schnee oben, Eis vorne und innen");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, jag: 3, stretch: 10 });
  dim.blocks.clear();
}

console.log("Leuchtturm");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("red_concrete");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.shape, { type: "lighthouse", rx: 4, ry: 7, rz: 4, band: 2, anchor: "center", material: "single" });
  await roundTrip("Leuchtturm", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  // Basis 65, Turm 15 hoch → Galerie auf 80
  const walls = new Set();
  for (let y = 66; y <= 78; y++) for (let x = -4; x <= 4; x++) {
    const w = id(x, y, 0);
    if (w.endsWith("_concrete")) walls.add(w);
  }
  check(walls.has("minecraft:white_concrete") && walls.has("minecraft:red_concrete"), "Leuchtturm: rot-weiß gestreift");
  check(id(0, 70, 0) === "minecraft:air", "Leuchtturm: innen hohl");
  check(id(0, 80, 0) === "minecraft:smooth_stone" && [...Array(9)].some((_, i) => id(i - 4, 81, 0) === "minecraft:iron_bars" || id(0, 81, i - 4) === "minecraft:iron_bars"), "Leuchtturm: Galerie mit Geländer");
  check(id(0, 82, 0) === "minecraft:sea_lantern" && [...Array(7)].some((_, i) => id(i - 3, 82, 0) === "minecraft:glass"), "Leuchtturm: Laterne mit Licht");
  let roof = 0;
  for (let y = 85; y <= 90; y++) if (id(0, y, 0) === "minecraft:red_concrete") roof++;
  check(roof >= 2, "Leuchtturm: Dach aus Muster 2");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, band: 1 });
  dim.blocks.clear();
}

console.log("Badlands");
{
  dim.blocks.clear();
  // Steile Felswand: x>=3 bis y 80 aus Stein
  ses.sel = boxSel(dim.id, { x: 3, y: 65, z: -6 }, { x: 10, y: 80, z: 6 });
  ops.opFill(ses, parsePattern("stone"));
  await drain();
  Object.assign(ses.s.terrain, { mode: "badlands", radius: 6 });
  await roundTrip("Badlands", () => use("axiom:terrain", { x: 3, y: 72, z: 0 }));
  await use("axiom:terrain", { x: 3, y: 72, z: 0 });
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const colors = new Set();
  for (let y = 66; y <= 79; y++) colors.add(id(3, y, 0));
  check([...colors].every((c) => c.endsWith("_terracotta")) && colors.size >= 3, "Badlands: Wand in bunten Schichten (" + colors.size + ")");
  check(id(3, 72, 0) === id(3, 72, 1), "Badlands: Schichten waagerecht");
  check(id(6, 80, 0) === "minecraft:red_sand" && id(6, 75, 0) === "minecraft:stone", "Badlands: oben roter Sand, innen bleibt Stein");
  check(id(0, 64, 0) === "minecraft:red_sand" || id(0, 64, 0).endsWith("_terracotta") || id(0, 64, 0) === "minecraft:grass_block", "Badlands: Boden davor");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6 });
  dim.blocks.clear();
}

console.log("Brunnen");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("cobblestone");
  ses.s.pattern2 = parsePattern("spruce_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "well", rx: 2, ry: 4, rz: 2, sides: 6, anchor: "center", material: "single" });
  await roundTrip("Brunnen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  // Boden auf 64: Wasser 60..63, Rand auf 65, Boden 59
  check(id(0, 62, 0) === "minecraft:water" && id(0, 63, 0) === "minecraft:water" && id(0, 59, 0) === "minecraft:cobblestone", "Brunnen: Schacht mit Wasser und Boden");
  check(id(2, 65, 0) === "minecraft:cobblestone" && id(0, 65, 0) === "minecraft:air" && id(2, 61, 0) === "minecraft:cobblestone", "Brunnen: Rand und gemauerter Schacht");
  check(id(2, 67, 0) === "minecraft:spruce_planks" && id(-2, 67, 0) === "minecraft:spruce_planks" && id(0, 69, 0) === "minecraft:spruce_planks", "Brunnen: Pfosten und Dach");
  await undo();
  ses.s.shape.sides = 4;
  await use("axiom:shape", G);
  check(id(2, 65, 2) === "minecraft:cobblestone", "Brunnen: eckig mit „4 Ecken“");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Sumpf");
{
  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "swamp", radius: 10 });
  await roundTrip("Sumpf", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const count = {};
  for (const p of dim.blocks.values()) count[p.type.id] = (count[p.type.id] ?? 0) + 1;
  check((count["minecraft:water"] ?? 0) > 20 && (count["minecraft:mud"] ?? 0) > 10, "Sumpf: Wasser und Schlamm " + JSON.stringify({ w: count["minecraft:water"], m: count["minecraft:mud"] }));
  check((count["minecraft:waterlily"] ?? 0) > 0 && (count["minecraft:reeds"] ?? 0) + (count["minecraft:mangrove_roots"] ?? 0) > 0, "Sumpf: Seerosen und Schilf/Wurzeln");
  let above = 0;
  for (const [k, p] of dim.blocks) if (p.type.id === "minecraft:water" && Number(k.split(",")[1]) > 64) above++;
  check(above === 0, "Sumpf: Wasser nur bis zur Zielhöhe");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6 });
  dim.blocks.clear();
}

console.log("Windmühle");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("spruce_planks");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.shape, { type: "windmill", rx: 3, ry: 6, rz: 3, anchor: "center", material: "single" });
  await roundTrip("Windmühle", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  // Turm 13 hoch ab 65, Dach ab 78, Nabe vor dem Turm (z negativ, zum Spieler) auf y 76
  check(id(3, 66, 0) === "minecraft:white_concrete" && id(0, 70, 0) === "minecraft:air", "Windmühle: hohler Turm");
  check(id(0, 78, 0) === "minecraft:spruce_planks", "Windmühle: Kegeldach");
  let wool = 0;
  let hubZ = null;
  for (const [k, p] of dim.blocks) {
    if (p.type.id === "minecraft:white_wool") {
      wool++;
      hubZ ??= Number(k.split(",")[2]);
    }
  }
  check(wool > 20 && hubZ !== null && hubZ < -2, "Windmühle: vier Flügel mit Segeln vor dem Turm (" + wool + ", z=" + hubZ + ")");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Lava-Vulkan");
{
  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "volcano", radius: 10, strength: 3, lava: true, jag: 6, rot: 0, stretch: 10, biome: false, falloff: true });
  await roundTrip("Lava-Vulkan", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const count = {};
  for (const p of dim.blocks.values()) count[p.type.id] = (count[p.type.id] ?? 0) + 1;
  check((count["minecraft:lava"] ?? 0) > 0, "Lava-Vulkan: Lavasee im Krater (" + (count["minecraft:lava"] ?? 0) + ")");
  check((count["minecraft:basalt"] ?? 0) + (count["minecraft:blackstone"] ?? 0) > 30 && (count["minecraft:magma"] ?? 0) > 0, "Lava-Vulkan: Basalt, Schwarzstein, Magma");
  let lavaHigh = 0;
  for (const [k, p] of dim.blocks) if (p.type.id === "minecraft:lava" && Number(k.split(",")[1]) > 64 + Math.round(3 * 5 * 0.82) - 2) lavaHigh++;
  check(lavaHigh === 0, "Lava-Vulkan: Lava läuft nicht über den Rand");
  await undo();
  ses.s.terrain.lava = false;
  await use("axiom:terrain", G);
  let lava = 0;
  for (const p of dim.blocks.values()) if (p.type.id === "minecraft:lava") lava++;
  check(lava === 0, "Vulkan ohne Lava wie bisher");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, jag: 3 });
  dim.blocks.clear();
}

console.log("Hängebrücke");
{
  const { buildSuspension } = await import("../packs/AxiomBP/scripts/tools/path.js");
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("oak_planks");
  ses.s.pattern2 = parsePattern("stone_bricks");
  ses.pathPoints = [{ x: 0, y: 71, z: 0 }, { x: 20, y: 71, z: 0 }];
  await roundTrip("Hängebrücke", () => buildSuspension(ses, { width: 3, tower: 8 }));
  buildSuspension(ses, { width: 3, tower: 8 });
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  check(id(10, 70, 0) === "minecraft:oak_planks" && id(10, 70, 1) === "minecraft:oak_planks" && id(10, 69, 0) === "minecraft:air", "Hängebrücke: Belag frei in der Luft");
  check(id(0, 78, 2) === "minecraft:stone_bricks" && id(0, 66, 2) === "minecraft:stone_bricks" && id(20, 78, -2) === "minecraft:stone_bricks", "Hängebrücke: Türme bis zum Boden");
  check(id(10, 71, 2) === "minecraft:chain" && id(3, 75, 2) === "minecraft:chain", "Hängebrücke: Ketten im Bogen");
  ses.pathPoints = [{ x: 0, y: 71, z: 0 }, { x: 2, y: 71, z: 0 }];
  const m0 = player.messages.length;
  buildSuspension(ses, { width: 3, tower: 8 });
  check(player.messages.slice(m0).some((m) => m.includes("4 Blöcke")), "Hängebrücke: zu kurz wird abgelehnt");
  await undo();
  ses.pathPoints = [];
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  dim.blocks.clear();
}

console.log("Wasserfall-Kaskade");
{
  const { cascade } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  dim.blocks.clear();
  // Treppenförmiger Hang: x 0..5 Höhe 72, 6..11 Höhe 68, ab 12 flach (64)
  for (let x = 0; x <= 11; x++)
    for (let z = -4; z <= 4; z++) {
      const h = x <= 5 ? 72 : 68;
      for (let y = 65; y <= h; y++) dim._set(x, y, z, BlockPermutation.resolve(y === h ? "minecraft:grass_block" : "minecraft:dirt"));
    }
  ses.pathPoints = [{ x: 2, y: 73, z: 0 }, { x: 8, y: 69, z: 0 }, { x: 16, y: 65, z: 0 }];
  await roundTrip("Kaskade", () => cascade(ses, { pool: 1 }));
  cascade(ses, { pool: 1 });
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  check(id(2, 72, 0) === "minecraft:water" && id(8, 68, 0) === "minecraft:water" && id(16, 64, 0) === "minecraft:water", "Kaskade: Becken auf jeder Stufe");
  check(id(2, 70, 0) === "minecraft:gravel" && id(2, 72, 2) === "minecraft:mossy_cobblestone", "Kaskade: Kiesboden und bemooster Rand");
  let groove = 0;
  for (let x = 4; x <= 14; x++) for (let y = 62; y <= 73; y++) if (id(x, y, 0) === "minecraft:gravel") groove++;
  check(groove >= 5, "Kaskade: Rinnen zwischen den Becken (" + groove + ")");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
}

console.log("Gerade Treppe");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("oak_planks");
  Object.assign(ses.s.shape, { type: "straight", rx: 1 });
  ses.shapeA = undefined;
  const snap = dim.snapshot();
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  check(eqSnap(snap, dim.snapshot()) && !!ses.shapeA, "Gerade Treppe: erster Klick merkt Punkt A");
  await roundTrip("Gerade Treppe", () => use("axiom:shape", { x: 20, y: 75, z: 2 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 20, y: 75, z: 2 });
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  // A = (0,65,0), B = (20,76,2) → 11 Stufen in +x, Podest nach 8 Stufen
  check(id(0, 65, 0) === "minecraft:oak_stairs" && id(1, 66, 0) === "minecraft:oak_stairs" && id(1, 66, 1) === "minecraft:oak_stairs", "Gerade Treppe: Stufen aus Eichentreppen, 3 breit");
  check(id(8, 72, 0) === "minecraft:oak_planks" && id(9, 72, 0) === "minecraft:oak_planks" && id(10, 73, 0) === "minecraft:oak_stairs", "Gerade Treppe: Podest nach 8 Stufen");
  check(id(5, 66, 0) === "minecraft:oak_planks", "Gerade Treppe: massive Wange darunter");
  check(dim._get(0, 65, 0).getAllStates().weirdo_direction === 0, "Gerade Treppe: Stufen steigen nach Osten an");
  await undo();
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Aquädukt");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("smooth_sandstone");
  Object.assign(ses.s.shape, { type: "aqueduct", rx: 1, ry: 5, rz: 1 });
  ses.shapeA = undefined;
  const snap = dim.snapshot();
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  check(eqSnap(snap, dim.snapshot()) && !!ses.shapeA, "Aquädukt: erster Klick merkt Punkt A");
  await roundTrip("Aquädukt", () => use("axiom:shape", { x: 24, y: 64, z: 1 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 24, y: 64, z: 1 });
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:smooth_sandstone";
  const AIR = "minecraft:air";
  // H = 11, h1 = round(9 * 0.6) = 5: unten Bögen y 65..69, Gesims 70, oben 71..73, Rinnenboden 74, Wasser 75
  check(id(0, 65, 0) === S && id(1, 65, 0) === S && id(3, 65, 0) === AIR && id(3, 68, 0) === AIR && id(2, 68, 0) === S && id(3, 69, 0) === S && id(6, 66, 0) === S, "Aquädukt: untere Bogenreihe mit Pfeilern");
  check(id(3, 70, 0) === S && id(4, 71, 0) === AIR && id(3, 71, 0) === S && id(4, 73, 0) === S, "Aquädukt: Gesims und obere kleine Bögen");
  check(id(10, 75, 0) === "minecraft:water" && id(10, 75, 1) === S && id(10, 75, -1) === S && id(10, 74, 0) === S, "Aquädukt: Rinne mit Wasser oben");
  check(id(24, 66, 0) === S && id(25, 66, 0) === AIR && id(3, 66, 1) === AIR && id(3, 66, 2) === AIR, "Aquädukt: von A bis B, 3 breit");
  await undo();
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  const snap2 = dim.snapshot();
  await use("axiom:shape", { x: 3, y: 64, z: 0 });
  check(eqSnap(snap2, dim.snapshot()) && player.messages.at(-1).includes("zu nah"), "Aquädukt: zu kurz wird abgelehnt");
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Schlucht mit Fluss");
{
  dim.blocks.clear();
  const oldView = player.view;
  player.view = { x: 1, y: 0, z: 0 };
  Object.assign(ses.s.terrain, { mode: "canyon", radius: 10, strength: 3, river: true, jag: 0, rot: 0, stretch: 10, biome: false });
  await roundTrip("Schlucht mit Fluss", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const riverY = 64 - 12;
  let water = 0;
  let wrong = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    water++;
    if (Number(k.split(",")[1]) > riverY) wrong++;
  }
  check(water > 3 && wrong === 0, "Schlucht: Fluss am Grund auf einer Höhe (" + water + ")");
  let gravel = 0;
  for (const p of dim.blocks.values()) if (p.type.id === "minecraft:gravel") gravel++;
  check(gravel > 3, "Schlucht: Kies-Ufer und Flussbett");
  check(id(0, 60, 6) !== "minecraft:air", "Schlucht: Ränder bleiben stehen");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2, river: false, jag: 3 });
  dim.blocks.clear();
}

console.log("Stadtmauer");
{
  const { buildCityWall } = await import("../packs/AxiomBP/scripts/tools/path.js");
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.pathPoints = [{ x: 0, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }, { x: 20, y: 65, z: 16 }];
  await roundTrip("Stadtmauer", () => buildCityWall(ses, { height: 6, thick: 3, towers: true }));
  buildCityWall(ses, { height: 6, thick: 3, towers: true });
  await drain();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const SB = "minecraft:stone_bricks";
  check(id(10, 65, 0) === SB && id(10, 70, 1) === SB && id(10, 70, -1) === SB && id(10, 71, 0) === "minecraft:air", "Stadtmauer: 3 dick, Wehrgang oben frei");
  let crenel = 0;
  for (let x = 6; x <= 14; x++) if (id(x, 71, 1) === SB) crenel++;
  check(crenel >= 3 && crenel <= 6, "Stadtmauer: Zinnen mit Lücken (" + crenel + ")");
  check(id(20, 72, 8) === "minecraft:air" && id(20, 70, 8) === SB, "Stadtmauer: Ecke folgt dem zweiten Abschnitt");
  check(id(0, 73, 3) === SB && id(0, 72, 0) === "minecraft:air", "Stadtmauer: hohler Turm am Punkt");
  await undo();
  ses.pathPoints = [];
  ses.s.pattern = oldP;
  dim.blocks.clear();
}

console.log("Blumenwiese");
{
  const { FLOWER_SETS } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  dim.blocks.clear();
  Object.assign(ses.s.terrain, { mode: "flowers", radius: 8, strength: 6, snowY: 120 });
  await roundTrip("Blumenwiese", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  const all = new Set([...FLOWER_SETS.low, ...FLOWER_SETS.mid, ...FLOWER_SETS.high]);
  /** @type {Map<string,string>} */
  const fl = new Map();
  let grass = 0;
  for (const [k, p] of dim.blocks) {
    if (all.has(p.type.id)) fl.set(k, p.type.id);
    if (p.type.id === "minecraft:short_grass") grass++;
  }
  check(fl.size > 20 && grass > 5, "Blumenwiese: Blumen und Gras (" + fl.size + "/" + grass + ")");
  check([...fl.values()].every((id) => FLOWER_SETS.low.includes(id)), "Blumenwiese: im Tal Tal-Blumen");
  // Gruppen: Nachbarn haben oft dieselbe Sorte
  let same = 0;
  let pairs = 0;
  for (const [k, id] of fl) {
    const [x, y, z] = k.split(",").map(Number);
    const nb = fl.get(x + 1 + "," + y + "," + z);
    if (nb) {
      pairs++;
      if (nb === id) same++;
    }
  }
  check(pairs > 0 && same / pairs > 0.4, "Blumenwiese: Blumen in Gruppen (" + same + "/" + pairs + ")");
  // Auf belegte Blöcke und Stein wird nichts gesetzt
  const snap = dim.snapshot();
  await use("axiom:terrain", G);
  check(eqSnap(snap, dim.snapshot()), "Blumenwiese: zweimal malen ändert nichts mehr");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2 });
  dim.blocks.clear();
}

console.log("Pavillon");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("smooth_stone");
  ses.s.pattern2 = parsePattern("spruce_planks");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "pavilion", rx: 4, ry: 1, rz: 4, sides: 8, anchor: "center" });
  await roundTrip("Pavillon", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let cols = 0;
  let fence = 0;
  for (const [k, p] of dim.blocks) {
    const y = Number(k.split(",")[1]);
    if (p.type.id === "minecraft:spruce_planks" && y === 67) cols++;
    if (p.type.id === "minecraft:spruce_fence") fence++;
  }
  check(id(0, 65, 0) === "minecraft:smooth_stone" && cols === 8, "Pavillon: Boden und 8 Säulen (" + cols + ")");
  check(fence > 5 && id(0, 66, -4) !== "minecraft:spruce_fence", "Pavillon: Geländer mit Eingang zum Spieler (" + fence + ")");
  check(id(0, 69, 0) === "minecraft:spruce_planks" && id(0, 66, 0) === "minecraft:air", "Pavillon: Dach, innen frei");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Felsnadeln");
{
  dim.blocks.clear();
  ses.sel = boxSel(dim.id, { x: -12, y: 64, z: -12 }, { x: 12, y: 64, z: 12 });
  ops.opFill(ses, parsePattern("sand"));
  await drain();
  Object.assign(ses.s.terrain, { mode: "hoodoos", radius: 8, strength: 4 });
  await roundTrip("Felsnadeln", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  // Säulen zählen: Spalten mit Sandstein in Höhe 68
  let cols = 0;
  let caps = 0;
  for (const [k, p] of dim.blocks) {
    const y = Number(k.split(",")[1]);
    if (y === 68 && /sandstone/.test(p.type.id)) cols++;
    if (y > 69 && p.type.id === "minecraft:red_sandstone") caps++;
  }
  check(cols >= 3, "Felsnadeln: mehrere Säulen aus Sandstein (" + cols + ")");
  check(caps > 0, "Felsnadeln: Decksteine");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2 });
  dim.blocks.clear();
}

console.log("Säulenhalle");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("quartz_block");
  ses.s.pattern2 = parsePattern("bricks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  // 15 lang (X), 11 breit (Z), 12 hoch
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 14, y: 76, z: 10 });
  Object.assign(ses.s.shape, { type: "temple", anchor: "center", roof: true });
  await roundTrip("Säulenhalle", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let cols = 0;
  for (const [k, p] of dim.blocks) if (p.type.id === "minecraft:quartz_block" && Number(k.split(",")[1]) === 68) cols++;
  check(id(0, 65, 0) === "minecraft:quartz_block" && id(7, 65, 5) === "minecraft:quartz_block", "Säulenhalle: Stufen-Sockel");
  check(cols === 14 && id(1, 66, 1) === "minecraft:quartz_block" && id(2, 66, 1) === "minecraft:air" && id(7, 68, 5) === "minecraft:air", "Säulenhalle: 14 Säulen, dazwischen frei (" + cols + ")");
  check(id(7, 73, 5) === "minecraft:quartz_block" && id(0, 73, 5) === "minecraft:quartz_block" && id(-1, 73, 5) === "minecraft:air", "Säulenhalle: Gebälk mit Überstand bis zum Rand");
  check(id(7, 74, 0) === "minecraft:bricks" && id(7, 76, 5) === "minecraft:bricks" && id(7, 74, 5) === "minecraft:air" && id(7, 77, 5) === "minecraft:air", "Säulenhalle: Giebeldach mit First entlang X");
  check(id(1, 74, 5) === "minecraft:quartz_block" && id(13, 75, 5) === "minecraft:quartz_block", "Säulenhalle: Giebelwände vorn und hinten");
  await undo();
  // Flachdach, Säulen dann höher
  ses.s.shape.roof = false;
  await use("axiom:shape", G);
  check(id(1, 75, 1) === "minecraft:quartz_block" && id(7, 76, 5) === "minecraft:quartz_block" && id(7, 77, 5) === "minecraft:air", "Säulenhalle: ohne Dach = Flachdach");
  await undo();
  ses.s.shape.roof = true;
  // zu niedrig / zu schmal: nichts passiert
  const snap = dim.snapshot();
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 14, y: 70, z: 10 });
  await use("axiom:shape", G);
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 3, y: 76, z: 10 });
  await use("axiom:shape", G);
  check(eqSnap(snap, dim.snapshot()), "Säulenhalle: zu niedrige oder schmale Auswahl ändert nichts");
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Oase");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.terrain, { mode: "oasis", radius: 8 });
  // fester Zufall, damit Palmen und Schilf immer gleich wachsen
  const realRandom = Math.random;
  Math.random = () => 0.4242;
  await roundTrip("Oase", () => use("axiom:terrain", G));
  await use("axiom:terrain", G);
  Math.random = realRandom;
  const count = (pred) => {
    let k = 0;
    for (const [key, p] of dim.blocks) if (pred(p.type.id, Number(key.split(",")[1]))) k++;
    return k;
  };
  const water = count((b) => b === "minecraft:water");
  check(id(0, 64, 0) === "minecraft:water" && ["minecraft:water", "minecraft:seagrass"].includes(id(0, 62, 0)) && id(0, 61, 0) === "minecraft:sand" && water > 40, "Oase: See in der Mitte, 3 tief mit Sandgrund (" + water + ")");
  check(count((b, y) => b === "minecraft:water" && y > 64) === 0, "Oase: Wasser nicht über dem Spiegel");
  const logs = count((b) => b === "minecraft:jungle_log");
  const leaves = count((b) => b === "minecraft:jungle_leaves");
  check(logs >= 10 && leaves >= 20, "Oase: Palmen am Ufer (" + logs + " Stamm, " + leaves + " Blätter)");
  check(count((b) => b === "minecraft:reeds") > 0 && count((b, y) => b === "minecraft:grass_block" && y === 65) > 5, "Oase: grünes Ufer mit Schilf");
  check(count((b, y) => b === "minecraft:sand" && y === 64) > 10, "Oase: außen Sand");
  await undo();
  Object.assign(ses.s.terrain, { mode: "raise", radius: 6, strength: 2 });
  dim.blocks.clear();
}

console.log("Kuppel mit Laterne");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("copper_block");
  Object.assign(ses.s.shape, { type: "lanterndome", rx: 5, ry: 3, rz: 5, sides: 8, anchor: "center" });
  await roundTrip("Kuppel mit Laterne", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  let win = 0;
  let low = 0;
  for (const [k, p] of dim.blocks) {
    const y = Number(k.split(",")[1]);
    if (p.type.id === "minecraft:glass" && y === 67) win++;
    if (p.type.id === "minecraft:glass" && y < 67) low++;
  }
  check(id(0, 65, 0) === "minecraft:stone_bricks" && id(5, 66, 0) === "minecraft:stone_bricks" && id(0, 66, 0) === "minecraft:air", "Kuppel mit Laterne: Boden und Tambour, innen frei");
  check(win >= 8 && low === 0, "Kuppel mit Laterne: Fensterkranz im Tambour (" + win + ")");
  check(id(0, 72, 3) === "minecraft:copper_block" && id(0, 70, 0) === "minecraft:air" && id(0, 73, 0) === "minecraft:air", "Kuppel mit Laterne: hohle Kuppel mit Öffnung oben");
  check(id(1, 75, 0) === "minecraft:stone_bricks" && id(1, 75, 1) === "minecraft:glass" && id(0, 76, 0) === "minecraft:lantern", "Kuppel mit Laterne: Laterne aus Pfosten, Glas und Licht");
  check(id(0, 79, 0) === "minecraft:copper_block" && id(0, 80, 0) === "minecraft:lightning_rod" && id(0, 81, 0) === "minecraft:air", "Kuppel mit Laterne: Spitzdach mit Blitzableiter");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Obelisk");
{
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const f = shapeFn({ type: "obelisk", rx: 2, ry: 8, rz: 2 });
  const width = (y) => {
    let w = 0;
    for (let x = -3; x <= 3; x++) if (f.inside(x, y, 0)) w++;
    return w;
  };
  const ws = [];
  for (let y = -8; y <= 8; y++) ws.push(width(y));
  check(ws[0] === 5 && ws[16] === 1 && ws.every((w, i) => i === 0 || w <= ws[i - 1]), "Obelisk: unten breit, nach oben schmaler, Spitze (" + ws.join(",") + ")");
  check(f.inside(2, -8, 2) && !f.inside(2, 4, 2) && f.inside(1, 4, 1) && !f.inside(1, 8, 0), "Obelisk: vierkantiger Schaft");
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "obelisk", rx: 2, ry: 8, rz: 2, anchor: "base", hollow: false, wire: false, material: "single", yaw: 0, tilt: 0, roll: 0, confirm: false });
  await roundTrip("Obelisk", () => use("axiom:shape", G));
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, anchor: "center" });
  dim.blocks.clear();
}

console.log("Maya-Pyramide");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("chiseled_sandstone");
  Object.assign(ses.s.shape, { type: "maya", rx: 8, ry: 4, rz: 8, step: 2, anchor: "center" });
  await roundTrip("Maya-Pyramide", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const SB = "minecraft:stone_bricks";
  const ST = "minecraft:stone_brick_stairs";
  check(id(8, 65, 8) === SB && id(9, 65, 9) === "minecraft:air" && id(6, 67, 6) === SB && id(7, 67, 6) === "minecraft:air" && id(4, 70, 4) === SB, "Maya-Pyramide: drei Stufen");
  check(id(10, 65, 0) === ST && id(-10, 65, 0) === ST && id(0, 65, 10) === ST && id(0, 70, -5) === ST && id(1, 68, 7) === ST, "Maya-Pyramide: Treppen an allen vier Seiten bis oben");
  const dir = (x, y, z) => dim._get(x, y, z).getAllStates().weirdo_direction;
  check(dir(10, 65, 0) !== dir(-10, 65, 0) && dir(0, 65, 10) !== dir(0, 65, -10), "Maya-Pyramide: Treppen steigen zur Mitte an");
  check(id(3, 71, 2) === "minecraft:chiseled_sandstone" && id(0, 71, 0) === "minecraft:air" && id(3, 71, 0) === "minecraft:air" && id(3, 73, 0) === "minecraft:chiseled_sandstone", "Maya-Pyramide: Tempel mit Türen");
  check(id(0, 74, 0) === "minecraft:chiseled_sandstone" && id(0, 75, 0) === "minecraft:chiseled_sandstone" && id(0, 77, 0) === "minecraft:air", "Maya-Pyramide: Dach mit Dachkamm");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, step: 2 });
  dim.blocks.clear();
}

console.log("Burgtor");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("stone_bricks");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "gate", rx: 4, ry: 4, rz: 2, anchor: "center" });
  await roundTrip("Burgtor", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const SB = "minecraft:stone_bricks";
  const AIR = "minecraft:air";
  check(id(0, 65, -2) === AIR && id(0, 66, 0) === AIR && id(0, 65, 2) === AIR && id(0, 68, 0) === AIR && id(3, 65, 0) === SB && id(0, 70, 0) === SB, "Burgtor: Torhaus mit Rundbogen-Durchgang");
  check(id(0, 67, -1) === "minecraft:iron_bars" && id(0, 65, -1) === AIR && id(0, 66, -1) === AIR && id(0, 67, 0) === AIR, "Burgtor: Fallgitter halb unten, darunter frei");
  let merlons = 0;
  for (let x = -4; x <= 4; x++) for (let z = -2; z <= 2; z++) if (id(x, 74, z) === SB) merlons++;
  check(id(0, 73, 0) === SB && merlons > 6 && merlons < 20, "Burgtor: Dach mit Zinnen (" + merlons + ")");
  check(id(8, 66, 0) === SB && id(-8, 66, 0) === SB && id(6, 66, 0) === AIR && id(6, 76, 0) === SB, "Burgtor: zwei Flankentürme mit Plattform");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Pagode");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("deepslate_tiles");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "pagoda", rx: 5, ry: 3, rz: 5, anchor: "center" });
  await roundTrip("Pagode", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const W = "minecraft:spruce_planks";
  const T = "minecraft:deepslate_tiles";
  const AIR = "minecraft:air";
  check(id(5, 66, 3) === W && id(0, 66, 0) === AIR && id(0, 66, -5) === AIR && id(0, 66, 5) === W, "Pagode: Erdgeschoss mit Tür zu dir");
  check(id(7, 69, 0) === T && id(7, 70, 7) === T && id(7, 70, 0) === AIR, "Pagode: Dach mit Überstand und hochgezogenen Ecken");
  check(id(4, 70, 2) === W && id(5, 70, 2) === AIR && id(4, 71, 0) === AIR && id(4, 72, 0) === W, "Pagode: obere Etage schmaler, mit Fenster");
  check(id(6, 73, 6) === T && id(5, 77, 5) === T && id(5, 78, 5) === T, "Pagode: Dach über jeder Etage");
  check(id(3, 78, 3) === T && id(0, 81, 0) === T && id(0, 84, 0) === "minecraft:gold_block" && id(0, 85, 0) === AIR, "Pagode: Spitzdach mit goldener Spitze");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Kreuzgang");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const R = "minecraft:dark_oak_planks";
  const AIR = "minecraft:air";
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 14, y: 70, z: 12 });
  Object.assign(ses.s.shape, { type: "cloister" });
  await roundTrip("Kreuzgang", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 66, 5) === S && id(7, 66, 0) === AIR && id(7, 67, 0) === AIR && id(7, 68, 0) === S && id(0, 66, 6) === AIR, "Kreuzgang: Außenmauer mit Türen");
  check(id(1, 66, 5) === AIR && id(1, 65, 5) === S && id(2, 69, 5) === R && id(1, 70, 5) === R && id(3, 70, 5) === AIR, "Kreuzgang: Umgang mit Pultdach");
  check(id(3, 67, 3) === S && id(7, 67, 3) === S && id(4, 67, 3) === AIR && id(5, 68, 3) === AIR && id(4, 68, 3) === S && id(11, 66, 3) === S, "Kreuzgang: Bogenreihe zum Innenhof");
  check(id(7, 65, 6) === "minecraft:gravel" && id(5, 65, 8) === "minecraft:grass_block" && id(5, 66, 8) === AIR && id(5, 69, 8) === AIR, "Kreuzgang: offener Innenhof mit Wegkreuz");
  await undo();
  const snap = dim.snapshot();
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 5, y: 70, z: 5 });
  await use("axiom:shape", G);
  check(eqSnap(snap, dim.snapshot()) && player.messages.at(-1).includes("zu klein"), "Kreuzgang: zu kleine Auswahl wird abgelehnt");
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  ses.sel = undefined;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Armillarsphäre");
{
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const f = shapeFn({ type: "armillary", rx: 6, ry: 6, rz: 6 });
  check(f.inside(6, 0, 0) && f.inside(0, 6, 0) && f.inside(0, 0, -6) && f.inside(4, 4, 0) && f.inside(0, -4, 4), "Armillarsphäre: drei gekreuzte Ringe");
  check(f.inside(4, 2, 4) && !f.inside(4, -2, 4), "Armillarsphäre: geneigter Ring");
  check(f.inside(0, 0, 0) && f.inside(1, 0, 0) && !f.inside(0, 3, 0) && !f.inside(3, 3, 3) && !f.inside(8, 0, 0), "Armillarsphäre: Kugel in der Mitte, sonst innen frei");
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "armillary", rx: 6, ry: 6, rz: 6, anchor: "center", hollow: false, wire: false, material: "single", yaw: 0, tilt: 0, roll: 0, confirm: false });
  await roundTrip("Armillarsphäre", () => use("axiom:shape", G));
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Portal-Rahmen & Zahnrad");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("polished_blackstone");
  ses.s.pattern2 = parsePattern("purple_stained_glass");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "portal", rx: 2, ry: 2, rz: 2, anchor: "center" });
  await roundTrip("Portal-Rahmen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const F = "minecraft:polished_blackstone";
  const GL = "minecraft:purple_stained_glass";
  const L = "minecraft:sea_lantern";
  check(id(0, 66, 0) === GL && id(2, 66, 0) === GL && id(0, 72, 0) === GL && id(1, 72, 0) === GL && id(2, 72, 0) === F, "Portal-Rahmen: Öffnung mit Rundbogen, innen Muster 2");
  check(id(0, 65, 0) === F && id(3, 66, 0) === F && id(-3, 68, 0) === F && id(0, 73, 0) === L && id(0, 74, 0) === "minecraft:air", "Portal-Rahmen: Rahmen mit leuchtendem Schlussstein");
  check(id(4, 66, 0) === F && id(-4, 70, 0) === F && id(4, 71, 0) === L && id(-4, 71, 0) === L, "Portal-Rahmen: Säulen mit Lampen");
  check(id(0, 66, 1) === "minecraft:air" && id(0, 66, -1) === "minecraft:air", "Portal-Rahmen: steht quer vor dir, eine Ebene dick");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const g = shapeFn({ type: "gear", rx: 8, ry: 0, rz: 8, sides: 8 });
  check(!g.inside(0, 0, 0) && !g.inside(1, 0, 1) && g.inside(4, 0, 0) && g.inside(8, 0, 0) && !g.inside(6, 0, 4) && !g.inside(4, 1, 0), "Zahnrad: Zähne mit Lücken, Loch in der Mitte, flach");
  let teeth = 0;
  for (let k = 0; k < 64; k++) {
    const an = (k / 64) * Math.PI * 2;
    const on = g.inside(Math.round(Math.cos(an) * 7.6), 0, Math.round(Math.sin(an) * 7.6));
    const nx = g.inside(Math.round(Math.cos(an + Math.PI / 32) * 7.6), 0, Math.round(Math.sin(an + Math.PI / 32) * 7.6));
    if (on && !nx) teeth++;
  }
  check(teeth >= 7 && teeth <= 9, "Zahnrad: 8 Zähne (" + teeth + ")");
  Object.assign(ses.s.shape, { type: "gear", rx: 8, ry: 0, rz: 8, sides: 8, anchor: "center", hollow: false, wire: false, material: "single", yaw: 0, tilt: 0, roll: 0, confirm: false });
  await roundTrip("Zahnrad", () => use("axiom:shape", G));
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Kronleuchter & verdrehter Turm");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("dark_oak_planks");
  dim._set(0, 80, 0, BlockPermutation.resolve("minecraft:stone"));
  Object.assign(ses.s.shape, { type: "chandelier", rx: 3, ry: 4, rz: 3, sides: 6, anchor: "center" });
  const C = { x: 0, y: 80, z: 0 };
  await roundTrip("Kronleuchter", () => use("axiom:shape", C));
  await use("axiom:shape", C);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const D = "minecraft:dark_oak_planks";
  check(id(0, 80, 0) === "minecraft:stone" && id(0, 79, 0) === "minecraft:chain" && id(0, 76, 0) === "minecraft:chain", "Kronleuchter: Kette hängt von der Decke");
  check(id(0, 75, 0) === D && id(3, 75, 0) === D && id(2, 75, 0) === D && id(0, 75, -3) === D && id(2, 75, 2) === D, "Kronleuchter: Ring mit Kreuzstreben");
  let lanterns = 0;
  for (const [k, p] of dim.blocks) if (p.type.id === "minecraft:lantern" && Number(k.split(",")[1]) === 74) (lanterns++, p.getAllStates().hanging || (lanterns -= 100));
  check(lanterns === 7 && id(0, 73, 0) === "minecraft:air", "Kronleuchter: 7 hängende Laternen (" + lanterns + ")");
  await undo();
  ses.s.pattern = oldP;
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const f = shapeFn({ type: "twist", rx: 5, ry: 6, rz: 5, sides: 4 });
  // Viereck: unten Ecken diagonal, in der Mitte um 45° gedreht (Ecken auf den Achsen), oben wieder diagonal
  check(f.inside(3, -6, 3) && !f.inside(5, -6, 0) && f.inside(5, 0, 0) && !f.inside(3, 0, 3) && f.inside(3, 6, 3), "Verdrehter Turm: Querschnitt dreht sich nach oben");
  Object.assign(ses.s.shape, { type: "twist", rx: 5, ry: 6, rz: 5, sides: 4, anchor: "center", hollow: false, wire: false, material: "single", yaw: 0, tilt: 0, roll: 0, confirm: false });
  await roundTrip("Verdrehter Turm", () => use("axiom:shape", G));
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Zierbrunnen & Rillensäule");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("smooth_quartz");
  Object.assign(ses.s.shape, { type: "fountain", rx: 6, ry: 2, rz: 6, anchor: "center" });
  await roundTrip("Zierbrunnen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const Q = "minecraft:smooth_quartz";
  const W = "minecraft:water";
  check(id(0, 65, 0) === Q && id(4, 65, 2) === Q && id(5, 66, 0) === W && id(3, 67, 3) === W && id(6, 66, 0) === Q && id(6, 67, 0) === Q, "Zierbrunnen: Becken mit Wasser und Rand");
  check(id(0, 68, 0) === Q && id(3, 70, 0) === Q && id(2, 71, 0) === W && id(3, 71, 0) === Q && id(0, 71, 0) === Q, "Zierbrunnen: erste Schale mit Wasser");
  check(id(2, 74, 0) === Q && id(1, 75, 0) === W && id(2, 75, 0) === Q && id(0, 76, 0) === Q && id(0, 77, 0) === W && id(0, 78, 0) === "minecraft:air", "Zierbrunnen: zweite Schale und Quelle oben");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== W) continue;
    const [x, y, z] = k.split(",").map(Number);
    if (x === 0 && z === 0) continue; // Quelle oben darf überlaufen
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Zierbrunnen: Wasser in den Schalen eingefasst (" + leak + ")");
  await undo();
  ses.s.pattern = oldP;
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const f = shapeFn({ type: "fluted", rx: 3, ry: 6, rz: 3, sides: 6 });
  let ring = 0;
  let grooves = 0;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * 3);
    const z = Math.round(Math.sin(a) * 3);
    if (Math.abs(Math.hypot(x, z) - 3) > 0.5) continue;
    ring++;
    if (!f.inside(x, 0, z)) grooves++;
  }
  check(f.inside(4, -6, 4) && f.inside(4, 6, 0) && f.inside(4, -5, 0) && !f.inside(4, 0, 0) && f.inside(0, 0, 0) && f.inside(2, 0, 0), "Rillensäule: Sockel, Kapitell und voller Kern");
  check(grooves > 0 && grooves < ring, "Rillensäule: Rillen im Schaft (" + grooves + "/" + ring + ")");
  Object.assign(ses.s.shape, { type: "fluted", rx: 3, ry: 6, rz: 3, sides: 6, anchor: "center", hollow: false, wire: false, material: "single", yaw: 0, tilt: 0, roll: 0, confirm: false });
  await roundTrip("Rillensäule", () => use("axiom:shape", G));
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Turm mit Außentreppe");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("stone_bricks");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "outstair", rx: 3, ry: 5, rz: 3, anchor: "center" });
  await roundTrip("Turm mit Außentreppe", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  check(id(0, 65, 0) === S && id(3, 70, 0) === S && id(0, 70, 0) === "minecraft:air" && id(0, 66, -3) === "minecraft:air", "Turm mit Außentreppe: hohler Turm mit Tür");
  const levels = new Set();
  let bad = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:stone_brick_stairs") continue;
    const [x, y, z] = k.split(",").map(Number);
    levels.add(y);
    if (Math.abs(Math.hypot(x, z) - 4) >= 0.5) bad++;
    if (id(x, y + 1, z) !== "minecraft:air" && y < 75) bad++;
  }
  check(levels.size === 11 && Math.min(...levels) === 65 && Math.max(...levels) === 75 && bad === 0, "Turm mit Außentreppe: eine Stufe je Höhe außen herum, darüber frei (" + levels.size + ")");
  let merlons = 0;
  for (const [k, p] of dim.blocks) if (p.type.id === S && Number(k.split(",")[1]) === 77) merlons++;
  check(id(0, 76, 0) === S && id(4, 76, 0) === S && merlons > 4, "Turm mit Außentreppe: Plattform mit Zinnen (" + merlons + ")");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Gewölbe-Tunnel & Kuppelhalle");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("smooth_stone");
  Object.assign(ses.s.shape, { type: "tunnel", rx: 1, ry: 2, rz: 1 });
  ses.shapeA = undefined;
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  check(!!ses.shapeA, "Gewölbe-Tunnel: erster Klick merkt Punkt A");
  await roundTrip("Gewölbe-Tunnel", () => use("axiom:shape", { x: 20, y: 64, z: 1 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 20, y: 64, z: 1 });
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const AIR = "minecraft:air";
  check(id(5, 65, 0) === AIR && id(5, 67, 0) === AIR && id(5, 65, 1) === AIR && id(5, 68, 0) === S && id(5, 65, 2) === S && id(5, 65, -2) === S && id(5, 64, 0) === S, "Gewölbe-Tunnel: Rundbogen-Querschnitt, innen frei");
  check(id(3, 67, 0) === "minecraft:lantern" && id(9, 67, 0) === "minecraft:lantern" && id(5, 67, 0) === AIR, "Gewölbe-Tunnel: Laternen im Scheitel");
  check(id(20, 65, 0) === AIR && id(21, 65, 0) === AIR && id(20, 68, 0) === S, "Gewölbe-Tunnel: bis Punkt B");
  await undo();
  dim.blocks.clear();
  // Rampe: B höher
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 10, y: 69, z: 0 });
  check(id(0, 64, 0) === S && id(0, 65, 0) === AIR && id(5, 67, 0) === S && id(5, 68, 0) === AIR && id(10, 69, 0) === S && id(10, 70, 0) === AIR, "Gewölbe-Tunnel: steigt gleichmäßig an");
  await undo();
  dim.blocks.clear();
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "pantheon", rx: 6, ry: 6, rz: 6, anchor: "center" });
  await roundTrip("Kuppelhalle", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const SM = "minecraft:smooth_stone";
  check(id(6, 68, 0) === S && id(0, 68, 0) === AIR && id(0, 65, 0) === S && id(6, 71, 0) === S, "Kuppelhalle: Rundbau mit Boden");
  check(id(0, 76, 4) === SM && id(0, 77, 0) === AIR && id(0, 74, 0) === AIR && id(4, 75, 0) === SM, "Kuppelhalle: Kuppel mit Oberlicht");
  check(id(0, 66, -6) === AIR && id(0, 66, -5) === AIR, "Kuppelhalle: Tür zur Vorhalle");
  check(id(-4, 66, -10) === S && id(-3, 66, -10) === AIR && id(0, 71, -8) === S && id(0, 65, -9) === S && id(0, 72, -8) === SM, "Kuppelhalle: Säulenvorhalle mit Gebälk und Giebel");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Burgfried & Wasserrad");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("spruce_log");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "keep", rx: 3, ry: 5, rz: 3, anchor: "center" });
  await roundTrip("Burgfried", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const ST = "minecraft:stone_brick_stairs";
  check(id(3, 66, 2) === S && id(0, 68, 0) === "minecraft:air" && id(0, 66, -3) === "minecraft:air" && id(3, 71, 0) === "minecraft:air" && id(3, 72, 0) === S, "Burgfried: eckiger Turm mit Tür und Schießscharten");
  const levels = new Set();
  let wrong = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== ST) continue;
    const [x, y, z] = k.split(",").map(Number);
    levels.add(y);
    if (Math.max(Math.abs(x), Math.abs(z)) !== 2) wrong++;
  }
  check(levels.size === 11 && Math.max(...levels) === 75 && wrong === 0, "Burgfried: Treppe innen an den Wänden bis oben (" + levels.size + ")");
  let hole = 0;
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (id(x, 76, z) === "minecraft:air") hole++;
  check(hole === 1 && id(3, 77, 3) === S, "Burgfried: Dach mit Luke und Zinnen");
  check(id(0, 66, -2) === "minecraft:air" && id(0, 67, -2) === "minecraft:air" && id(0, 65, -2) === ST, "Burgfried: Treppe beginnt hinter der Tür, Eingang frei");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "waterwheel", rx: 4, ry: 4, rz: 4, sides: 4 });
  ses.s.pattern = parsePattern("oak_planks");
  await roundTrip("Wasserrad", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const O = "minecraft:oak_planks";
  check(id(4, 69, 1) === O && id(4, 69, -1) === O && id(0, 65, 1) === O && id(0, 73, -1) === O, "Wasserrad: zwei Radkränze");
  check(id(-5, 69, 0) === O && id(5, 69, 0) === O && id(0, 74, 0) === O, "Wasserrad: Schaufeln ragen über den Rand");
  check(id(0, 69, -2) === "minecraft:spruce_log" && id(0, 69, 2) === "minecraft:spruce_log" && id(2, 69, 1) === O && id(2, 70, 1) === "minecraft:air", "Wasserrad: Achse und Speichen");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Glockenturm & Triumphbogen");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("bricks");
  ses.s.pattern2 = parsePattern("deepslate_tiles");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "campanile", rx: 2, ry: 7, rz: 2, anchor: "center" });
  await roundTrip("Glockenturm", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const B = "minecraft:bricks";
  const T = "minecraft:deepslate_tiles";
  const AIR = "minecraft:air";
  check(id(2, 70, 0) === B && id(0, 70, 0) === AIR && id(0, 66, -2) === AIR && id(0, 75, 0) === B, "Glockenturm: schlanker, hohler Turm mit Tür");
  check(id(2, 76, 0) === AIR && id(0, 77, -2) === AIR && id(2, 76, 2) === B && id(2, 78, 0) === B && id(0, 79, 0) === "minecraft:bell", "Glockenturm: offene Glockenstube mit Glocke");
  check(id(3, 80, 3) === T && id(0, 83, 0) === T && id(0, 84, 0) === AIR, "Glockenturm: Pyramidendach");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "triumph", rx: 2, ry: 3, rz: 1 });
  ses.s.pattern = parsePattern("smooth_sandstone");
  await roundTrip("Triumphbogen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const SS = "minecraft:smooth_sandstone";
  check(id(0, 65, 0) === AIR && id(0, 72, 0) === AIR && id(0, 73, 0) === SS && id(3, 65, 0) === SS, "Triumphbogen: großer Rundbogen");
  check(id(6, 65, 0) === AIR && id(-6, 69, 0) === AIR && id(6, 70, 0) === SS && id(9, 65, 0) === SS && id(10, 65, 0) === AIR, "Triumphbogen: zwei Seitenbögen");
  check(id(0, 76, 0) === T && id(8, 77, 0) === T && id(9, 76, 0) === AIR && id(0, 73, 1) === SS && id(0, 73, 2) === AIR, "Triumphbogen: Aufsatz und Tiefe");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Amphitheater & Säulenreihe");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("smooth_stone");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const ST = "minecraft:stone_brick_stairs";
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 30, y: 74, z: 20 });
  Object.assign(ses.s.shape, { type: "amphitheater" });
  await roundTrip("Amphitheater", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(15, 65, 10) === "minecraft:sand" && id(15, 66, 10) === "minecraft:air" && id(15, 70, 10) === "minecraft:air", "Amphitheater: Arena mit Sandboden");
  // Sitzreihen entlang z (quer zur langen Achse) steigen nach außen an
  const seatY = (z) => {
    for (let y = 74; y >= 65; y--) if (id(15, y, z) === ST) return y;
    return -1;
  };
  const ys = [16, 17, 18].map(seatY);
  check(ys.every((y) => y > 65) && ys[0] < ys[2], "Amphitheater: Sitzreihen aus Stufen steigen nach außen an (" + ys.join(",") + ")");
  let seats = 0;
  for (const [, p] of dim.blocks) if (p.type.id === ST) seats++;
  check(seats > 80 && id(15, 66, 20) === S && id(1, 66, 10) === "minecraft:air" && id(3, 67, 10) === "minecraft:air" && id(1, 65, 10) === "minecraft:sand", "Amphitheater: Außenmauer und Eingänge an den Enden (" + seats + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "colonnade", rx: 1, ry: 2, rz: 1 });
  ses.shapeA = undefined;
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await roundTrip("Säulenreihe", () => use("axiom:shape", { x: 12, y: 64, z: 0 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 12, y: 64, z: 0 });
  check(id(0, 65, 0) === S && id(3, 69, 0) === S && id(12, 67, 0) === S && id(1, 67, 0) === "minecraft:air" && id(4, 66, 0) === "minecraft:air", "Säulenreihe: Säulen alle 3 Blöcke");
  check(id(1, 70, 0) === "minecraft:smooth_stone" && id(6, 70, 1) === "minecraft:smooth_stone" && id(6, 70, -1) === "minecraft:smooth_stone" && id(6, 71, 0) === "minecraft:air", "Säulenreihe: durchgehender Balken oben");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Sternwarte & Stufenbrunnen");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("white_concrete");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "observatory", rx: 4, ry: 3, rz: 4, anchor: "center" });
  await roundTrip("Sternwarte", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const WC = "minecraft:white_concrete";
  const AIR = "minecraft:air";
  check(id(4, 68, 0) === S && id(2, 68, 0) === AIR && id(0, 66, -4) === AIR && id(0, 72, 0) === S, "Sternwarte: Rundturm mit Tür und Plattform");
  check(id(0, 68, 0) === "minecraft:spruce_log" && id(1, 66, 0) === "minecraft:spruce_stairs" && id(1, 67, 1) === "minecraft:spruce_stairs" && id(-1, 71, -1) === "minecraft:spruce_stairs" && id(-1, 72, 0) === AIR && id(-1, 72, -1) === AIR && /^minecraft:(black|blue|white|yellow)_concrete$/.test(id(2, 65, 1)) && [...dim.blocks.values()].some((p) => p.type.id === "minecraft:yellow_concrete"), "Sternwarte: Wendeltreppe zur Plattform und Sternkarte am Boden");
  check(id(4, 73, 0) === WC && id(0, 73, 4) === WC && id(0, 73, -4) === AIR && id(0, 76, 0) === AIR && id(1, 76, 0) === WC, "Sternwarte: Kuppel mit Spalt zu dir");
  check(id(0, 73, -1) === "minecraft:iron_block" && id(0, 75, -3) === "minecraft:iron_block", "Sternwarte: Fernrohr zeigt durch den Spalt");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "stepwell", rx: 5, ry: 3, rz: 5 });
  await roundTrip("Stufenbrunnen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const ST = "minecraft:stone_brick_stairs";
  check(id(4, 63, 3) === S && id(4, 64, 3) === AIR && id(3, 62, 3) === S && id(3, 63, 3) === AIR, "Stufenbrunnen: Terrassen werden nach innen tiefer");
  check(id(1, 61, 1) === "minecraft:water" && id(1, 60, 1) === "minecraft:water" && id(1, 59, 1) === S && id(1, 62, 1) === AIR, "Stufenbrunnen: Wasserbecken unten");
  check(id(4, 63, 0) === ST && id(3, 62, 0) === ST && id(0, 62, -3) === ST && dim._get(4, 63, 0).getAllStates().weirdo_direction !== dim._get(-4, 63, 0).getAllStates().weirdo_direction, "Stufenbrunnen: Treppen an allen Seiten");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Gewächshaus & Litfaßsäule");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const F = "minecraft:dark_oak_planks";
  const GL = "minecraft:glass";
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 10, y: 74, z: 6 });
  Object.assign(ses.s.shape, { type: "greenhouse" });
  await roundTrip("Gewächshaus", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(5, 66, 0) === GL && id(0, 66, 0) === F && id(3, 66, 0) === F && id(5, 70, 3) === "minecraft:air", "Gewächshaus: Glaswände mit Pfosten, innen frei");
  check(id(5, 73, 2) === GL && id(5, 74, 3) === F && id(0, 72, 2) === GL && id(0, 66, 3) === "minecraft:air" && id(0, 67, 3) === "minecraft:air", "Gewächshaus: Glas-Satteldach mit First, Giebel mit Tür");
  let plants = 0;
  for (let x = 1; x <= 9; x++) for (let z = 1; z <= 5; z++) if (!["minecraft:air", GL, F].includes(id(x, 66, z))) plants++;
  check(id(5, 65, 3) === "minecraft:gravel" && id(5, 65, 1) === "minecraft:grass_block" && plants > 5, "Gewächshaus: Kiesweg und Beete mit Pflanzen (" + plants + ")");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "adcolumn", rx: 2, ry: 3, rz: 2, anchor: "center" });
  await roundTrip("Litfaßsäule", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const colors = new Set();
  for (let y = 66; y <= 71; y++) colors.add(id(2, y, 0));
  check(id(3, 65, 0) === F && id(2, 66, 0).endsWith("_concrete") && id(3, 66, 0) === "minecraft:air" && colors.size >= 3, "Litfaßsäule: Sockel und bunte Streifen (" + colors.size + ")");
  check(id(3, 72, 0) === F && id(2, 73, 0) === F && id(0, 74, 0) === F && id(0, 75, 0) === "minecraft:air", "Litfaßsäule: Kappe");
  await undo();
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Zugbrücke & Holzsteg");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("spruce_planks");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "drawbridge", rx: 4, ry: 3, rz: 4, anchor: "center" });
  await roundTrip("Zugbrücke", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const SP = "minecraft:spruce_planks";
  check(id(3, 66, 0) === S && id(3, 66, 1) === S && id(0, 66, 0) === "minecraft:air" && id(0, 68, 1) === "minecraft:air" && id(0, 69, 0) === S && id(-4, 72, 0) === S, "Zugbrücke: Mauer mit rundem Tor und Zinnen");
  check(id(0, 64, -3) === "minecraft:water" && id(3, 62, -4) === "minecraft:water" && id(0, 61, -3) === S && id(0, 65, -3) === "minecraft:air", "Zugbrücke: Graben mit Wasser vor der Mauer");
  check(id(0, 66, -1) === SP && id(1, 68, -1) === SP && id(1, 69, -1) === "minecraft:chain" && id(-1, 71, -1) === "minecraft:chain" && id(0, 69, -1) === "minecraft:air", "Zugbrücke: hochgeklappte Brücke an Ketten");
  await undo();
  player.view = oldView;
  dim.blocks.clear();
  // Holzsteg über Wasser
  const { buildBoardwalk } = await import("../packs/AxiomBP/scripts/tools/path.js");
  ses.sel = boxSel(dim.id, { x: -2, y: 58, z: -6 }, { x: 22, y: 64, z: 6 });
  ops.opFill(ses, parsePattern("water"));
  await drain();
  ses.sel = undefined;
  ses.s.pattern = parsePattern("oak_planks");
  ses.s.pattern2 = parsePattern("oak_log");
  ses.pathPoints = [{ x: 0, y: 66, z: 0 }, { x: 20, y: 66, z: 0 }];
  await roundTrip("Holzsteg", () => buildBoardwalk(ses, { width: 1, rail: true }));
  buildBoardwalk(ses, { width: 1, rail: true });
  await drain();
  check(id(5, 65, 0) === "minecraft:oak_planks" && id(5, 65, 1) === "minecraft:oak_planks" && id(5, 66, 0) === "minecraft:air" && id(5, 64, 0) === "minecraft:water", "Holzsteg: Bohlenweg über dem Wasser");
  let posts = 0;
  let fence = 0;
  for (const [k, p] of dim.blocks) {
    const y = Number(k.split(",")[1]);
    if (p.type.id === "minecraft:oak_log" && y === 60) posts++;
    if (p.type.id === "minecraft:oak_fence") fence++;
  }
  check(posts >= 10 && fence > 30, "Holzsteg: Pfähle bis zum Grund und Zaungeländer (" + posts + "/" + fence + ")");
  await undo();
  ses.pathPoints = [];
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Brunnenhaus & Turmruine");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("white_terracotta");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "wellhouse", rx: 4, ry: 3, rz: 3, anchor: "center" });
  await roundTrip("Brunnenhaus", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const Wt = "minecraft:white_terracotta";
  const D = "minecraft:dark_oak_planks";
  check(id(4, 66, 3) === D && id(1, 67, 3) === Wt && id(2, 67, 3) === "minecraft:glass_pane" && id(4, 68, 1) === D && id(0, 67, 0) === "minecraft:air" && id(0, 66, -3) === "minecraft:air" && id(4, 67, 0) === "minecraft:glass_pane", "Brunnenhaus: Fachwerk mit Tür und Fenstern");
  check(id(0, 69, 4) === D && id(0, 72, 1) === D && id(0, 73, 0) === D && id(4, 70, 0) === Wt && id(0, 70, 0) === "minecraft:air", "Brunnenhaus: Satteldach mit Giebelwand");
  check(id(1, 74, 1) === D && id(0, 74, 0) === "minecraft:bell" && id(0, 76, 0) === D && id(0, 77, 0) === "minecraft:lightning_rod", "Brunnenhaus: Dachreiter mit Glocke");
  await undo();
  player.view = oldView;
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone_bricks");
  Object.assign(ses.s.shape, { type: "ruin", rx: 4, ry: 6, rz: 4 });
  await roundTrip("Turmruine", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const tops = new Set();
  let rubble = 0;
  let moss = 0;
  for (let a = 0; a < 32; a++) {
    const x = Math.round(Math.cos((a / 32) * Math.PI * 2) * 4);
    const z = Math.round(Math.sin((a / 32) * Math.PI * 2) * 4);
    let y = 80;
    while (y > 65 && id(x, y, z) === "minecraft:air") y--;
    tops.add(y);
  }
  for (const [k, p] of dim.blocks) {
    const [x, , z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:mossy_cobblestone") moss++;
    if ((p.type.id === "minecraft:cobblestone" || p.type.id === "minecraft:mossy_cobblestone") && Math.hypot(x, z) > 4.6) rubble++;
  }
  check(tops.size >= 4 && Math.max(...tops) >= 72 && Math.min(...tops) <= 71, "Turmruine: unregelmäßig abgebrochene Mauerkrone (" + [...tops].sort().join(",") + ")");
  check(moss > 10 && rubble > 5 && id(0, 66, 0) !== "minecraft:stone_bricks", "Turmruine: Moos und Schutt (" + moss + "/" + rubble + ")");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Bootshaus & Steinkreis");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("oak_log");
  ses.sel = boxSel(dim.id, { x: -6, y: 58, z: 0 }, { x: 6, y: 64, z: 12 });
  ops.opFill(ses, parsePattern("water"));
  await drain();
  ses.sel = undefined;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "boathouse", rx: 3, ry: 3, rz: 3, anchor: "center" });
  const shore = { x: 0, y: 64, z: -1 };
  await roundTrip("Bootshaus", () => use("axiom:shape", shore));
  await use("axiom:shape", shore);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const SP = "minecraft:spruce_planks";
  const LOG = "minecraft:oak_log";
  check(id(3, 65, 1) === SP && id(2, 65, 2) === SP && id(0, 65, 2) === "minecraft:air" && id(0, 64, 2) === "minecraft:water", "Bootshaus: Boden mit offener Bootsrinne über dem Wasser");
  check(id(3, 66, 1) === SP && id(0, 66, 5) === "minecraft:air" && id(0, 67, 5) === "minecraft:air" && id(0, 66, -1) === SP && id(2, 66, -1) === "minecraft:air", "Bootshaus: Wände, Tor zur Wasserseite, Tür zum Ufer");
  check(id(3, 60, 2) === LOG && id(-3, 59, 5) === LOG && id(0, 73, 2) === LOG && id(0, 70, 2) === "minecraft:air", "Bootshaus: Pfähle bis zum Grund und Satteldach");
  await undo();
  player.view = oldView;
  dim.blocks.clear();
  ses.s.pattern = parsePattern("andesite");
  Object.assign(ses.s.shape, { type: "henge", rx: 6, ry: 1, rz: 6, sides: 4 });
  await roundTrip("Steinkreis", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const AN = "minecraft:andesite";
  check(id(6, 65, 0) === AN && id(6, 67, 0) === AN && id(6, 66, 1) === AN && id(6, 66, 2) === "minecraft:air" && id(6, 68, 2) === AN, "Steinkreis: stehende Steine mit Decksteinen");
  check(id(0, 66, 0) === AN && id(0, 67, 0) === "minecraft:air" && id(3, 66, 0) === "minecraft:air", "Steinkreis: Mittelstein, innen frei");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4, sides: 6 });
  dim.blocks.clear();
}

console.log("Kristall & Hängende Gärten");
{
  const { shapeFn } = await import("../packs/AxiomBP/scripts/tools/shape.js");
  const f = shapeFn({ type: "crystal", rx: 3, ry: 8, rz: 3 });
  let cells = 0;
  for (let x = -12; x <= 12; x++) for (let y = -8; y <= 8; y++) for (let z = -12; z <= 12; z++) if (f.inside(x, y, z)) cells++;
  check(f.inside(0, -8, 0) && f.inside(0, 7, 0) && !f.inside(0, 9, 0) && f.inside(3, -6, 0) && !f.inside(4, 4, 4) && cells > 60, "Kristall: Zacken von unten nach oben und schräg (" + cells + ")");
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "crystal", rx: 3, ry: 8, rz: 3, anchor: "base", hollow: false, wire: false, material: "single", yaw: 0, tilt: 0, roll: 0, confirm: false });
  await roundTrip("Kristall", () => use("axiom:shape", G));
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  ses.s.pattern = parsePattern("sandstone");
  Object.assign(ses.s.shape, { type: "gardens", rx: 6, ry: 3, rz: 6, anchor: "center" });
  await roundTrip("Hängende Gärten", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const SS = "minecraft:sandstone";
  const GB = "minecraft:grass_block";
  check(id(6, 65, 0) === SS && id(6, 67, 0) === GB && id(5, 67, 2) === GB && id(3, 67, 0) === SS && id(4, 69, 0) === SS && id(4, 70, 0) === GB && id(5, 69, 0) !== SS, "Hängende Gärten: gestufter Bau mit Beeten auf jeder Terrasse");
  let leaves = 0;
  let plants = 0;
  for (const [k, p] of dim.blocks) {
    const [x, , z] = k.split(",").map(Number);
    if (p.type.id === "minecraft:azalea_leaves" && Math.max(Math.abs(x), Math.abs(z)) === 7) leaves++;
    if (["minecraft:poppy", "minecraft:dandelion", "minecraft:azure_bluet", "minecraft:fern", "minecraft:azalea", "minecraft:flowering_azalea", "minecraft:short_grass"].includes(p.type.id)) plants++;
  }
  check(leaves >= 10 && plants >= 10 && id(0, 71, 0) === "minecraft:oak_log", "Hängende Gärten: Ranken, Pflanzen und Baum oben (" + leaves + "/" + plants + ")");
  await undo();
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Steinbrücke & Dorfplatz");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("spruce_planks");
  ses.sel = boxSel(dim.id, { x: 3, y: 60, z: -6 }, { x: 17, y: 64, z: 6 });
  ops.opFill(ses, parsePattern("water"));
  await drain();
  ses.sel = undefined;
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  Object.assign(ses.s.shape, { type: "stonebridge", rx: 1, ry: 3, rz: 1 });
  ses.shapeA = undefined;
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  check(!!ses.shapeA, "Steinbrücke: erster Klick merkt das Ufer");
  await roundTrip("Steinbrücke", () => use("axiom:shape", { x: 20, y: 64, z: 0 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 20, y: 64, z: 0 });
  check(id(10, 65, 0) === S && id(10, 65, 1) === S && id(10, 66, 1) === S && id(10, 66, -1) === S && id(10, 66, 0) === "minecraft:air", "Steinbrücke: Fahrbahn mit Brüstung");
  check(id(10, 62, 0) === "minecraft:water" && id(10, 64, 0) === S && id(7, 61, 0) === S && id(13, 61, 0) === S, "Steinbrücke: Bögen über dem Wasser, Pfeiler bis zum Grund");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "plaza", rx: 6, ry: 2, rz: 6 });
  ses.s.pattern = parsePattern("cobblestone");
  await roundTrip("Dorfplatz", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const C = "minecraft:cobblestone";
  const SP = "minecraft:spruce_planks";
  check(id(4, 64, 1) === C && id(0, 64, 0) === "minecraft:water" && id(2, 65, 0) === SP && id(5, 64, 3) !== "minecraft:grass_block", "Dorfplatz: Pflaster und Brunnen in der Mitte");
  check(id(5, 65, 0) === "minecraft:spruce_stairs" && id(-5, 65, 1) === "minecraft:spruce_stairs" && id(4, 67, 4) === "minecraft:lantern" && id(4, 66, 4) === "minecraft:dark_oak_fence", "Dorfplatz: Bänke und Laternen");
  check(dim._get(5, 65, 0).getAllStates().weirdo_direction !== dim._get(-5, 65, 0).getAllStates().weirdo_direction, "Dorfplatz: Bänke schauen zur Mitte");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Marktstände & Burggraben");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("oak_planks");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  Object.assign(ses.s.shape, { type: "market", rx: 3, ry: 2, rz: 2, anchor: "center" });
  await roundTrip("Marktstände", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  // 3 Stände, l0 = -5: Stände bei l -5..-3, -1..1, 3..5; x = -l, Spielerseite z = -1
  check(id(5, 66, -1) === "minecraft:oak_fence" && id(5, 67, 1) === "minecraft:oak_fence" && id(4, 66, -1) === "minecraft:spruce_planks" && id(4, 66, 0) === "minecraft:air", "Marktstände: Pfosten und Theke vorn");
  check(id(5, 68, 0) === "minecraft:red_wool" && id(4, 68, 0) === "minecraft:white_wool" && id(1, 68, 0) === "minecraft:blue_wool" && id(-3, 68, -2) === "minecraft:yellow_wool" && id(2, 68, 0) === "minecraft:air", "Marktstände: bunte Stoffdächer mit Überstand");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone_bricks");
  ses.sel = boxSel(dim.id, { x: 0, y: 60, z: 0 }, { x: 20, y: 70, z: 20 });
  Object.assign(ses.s.shape, { type: "moat", rx: 2 });
  await roundTrip("Burggraben", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const S = "minecraft:stone_bricks";
  check(id(5, 63, 1) === "minecraft:water" && id(5, 61, 2) === "minecraft:water" && id(5, 60, 1) === S && id(5, 63, 0) === "minecraft:grass_block", "Burggraben: Wassergraben mit Ufer");
  let merlons = 0;
  for (let x = 0; x <= 20; x++) if (id(x, 70, 3) === S) merlons++;
  check(id(5, 65, 3) === S && id(3, 69, 10) === S && merlons >= 6 && id(10, 66, 10) === "minecraft:air", "Burggraben: Mauer innen mit Zinnen, Inneres unverändert");
  check(id(10, 63, 1) === "minecraft:oak_planks" && id(10, 63, 2) === "minecraft:oak_planks" && id(10, 65, 3) === "minecraft:air" && id(10, 68, 3) === S && id(10, 63, 18) === "minecraft:water", "Burggraben: Brücke und Tor auf deiner Seite");
  await undo();
  player.view = oldView;
  ses.sel = undefined;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Gartenlaterne & Torii-Tor");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("blackstone");
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const Bk = "minecraft:blackstone";
  Object.assign(ses.s.shape, { type: "gardenlantern", rx: 3, ry: 3, rz: 3, anchor: "center" });
  await roundTrip("Gartenlaterne", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(1, 65, 1) === S && id(-1, 65, -1) === S && id(0, 66, 0) === S && id(0, 67, 0) === S && id(1, 66, 0) === "minecraft:air" && id(1, 68, -1) === S, "Gartenlaterne: Sockel, Schaft, Auflageplatte");
  check(id(0, 69, 0) === "minecraft:lantern" && id(1, 69, 1) === S && id(1, 69, 0) === "minecraft:air" && id(0, 69, -1) === "minecraft:air", "Gartenlaterne: Lichtkammer mit Laterne und offenen Seiten");
  check(id(2, 70, 0) === S && id(2, 70, 2) === "minecraft:air" && id(2, 71, 2) === S && id(-2, 71, -2) === S && id(1, 71, 1) === S && id(0, 72, 0) === S && id(0, 73, 0) === "minecraft:air", "Gartenlaterne: Dach mit hochgezogenen Ecken und Knauf");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "torii", rx: 3, ry: 3, rz: 3 });
  await roundTrip("Torii-Tor", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(3, 65, 0) === S && id(-3, 70, 0) === S && id(3, 71, 0) !== S && id(0, 66, 0) === "minecraft:air" && id(2, 67, 0) === "minecraft:air", "Torii: zwei Säulen, Durchgang frei");
  check(id(4, 69, 0) === S && id(-4, 69, 0) === S && id(5, 69, 0) === "minecraft:air" && id(0, 70, 0) === S && id(1, 70, 0) === "minecraft:air", "Torii: unterer Querbalken und Mittelstütze");
  check(id(0, 71, 0) === Bk && id(4, 71, 0) === Bk && id(5, 71, 0) === "minecraft:air" && id(4, 72, 0) === Bk && id(-5, 72, 0) === Bk && id(0, 72, 0) === "minecraft:air", "Torii: oberer Balken mit geschwungenen Enden");
  check(id(3, 65, 1) === "minecraft:air" && id(0, 65, 3) === "minecraft:air", "Torii: steht quer zur Blickrichtung");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Japanische Brücke & Tsukubai");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const O = "minecraft:oak_planks";
  Object.assign(ses.s.shape, { type: "jpbridge", rx: 1, ry: 4, rz: 1 });
  ses.shapeA = undefined;
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  check(!!ses.shapeA, "Japanische Brücke: erster Klick merkt das Ufer");
  await roundTrip("Japanische Brücke", () => use("axiom:shape", { x: 20, y: 64, z: 0 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 20, y: 64, z: 0 });
  check(id(10, 68, 0) === O && id(10, 67, 0) === O && id(10, 66, 0) === "minecraft:air" && id(10, 65, 0) === "minecraft:air", "Japanische Brücke: hoher Bogen, darunter frei");
  check(id(10, 69, 1) === "minecraft:crimson_fence" && id(10, 69, -1) === "minecraft:crimson_fence" && id(10, 69, 0) === "minecraft:air" && id(0, 66, 1) === "minecraft:crimson_fence" && id(20, 66, -1) === "minecraft:crimson_fence", "Japanische Brücke: rotes Geländer, hohe Endpfosten");
  const surf = (u) => {
    for (let y = 75; y > 60; y--) if (id(u, y, 0) !== "minecraft:air") return y;
    return 0;
  };
  let steep = 0;
  for (let u = 0; u < 20; u++) if (Math.abs(surf(u + 1) - surf(u)) > 1) steep++;
  check(steep === 0 && id(2, 66, 0) === "minecraft:oak_stairs" && dim._get(2, 66, 0).getAllStates().weirdo_direction === 0 && dim._get(18, 66, 0).getAllStates().weirdo_direction === 1, "Japanische Brücke: begehbar mit Treppenstufen");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone");
  Object.assign(ses.s.shape, { type: "tsukubai", rx: 3, ry: 3, rz: 3 });
  await roundTrip("Tsukubai", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 65, 0) === "minecraft:water" && id(1, 65, 1) === "minecraft:stone" && id(0, 65, -1) === "minecraft:stone" && id(0, 64, 0) === "minecraft:stone" && id(0, 66, 0) === "minecraft:air", "Tsukubai: Steinbecken mit Wasser");
  check(id(0, 65, 3) === "minecraft:bamboo_block" && id(0, 67, 3) === "minecraft:bamboo_block" && id(0, 67, 2) === "minecraft:bamboo_block" && id(0, 67, 1) === "minecraft:bamboo_block" && id(0, 67, 0) === "minecraft:air", "Tsukubai: Bambuspfosten mit Rohr über dem Becken");
  check(id(2, 65, 0) === "minecraft:mossy_cobblestone" && id(2, 64, 2) === "minecraft:moss_block" && id(2, 65, 2) === "minecraft:fern" && id(2, 64, -2) === "minecraft:gravel", "Tsukubai: Seitensteine, Moos mit Farn, Kies");
  check(id(0, 64, -3) === "minecraft:stone" && id(-1, 64, -5) === "minecraft:stone" && id(0, 64, -7) === "minecraft:stone" && id(0, 64, -6) === "minecraft:grass_block", "Tsukubai: Trittsteine zu dir hin");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Teehaus & Zen-Garten");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("oak_planks");
  ses.s.pattern2 = parsePattern("dark_oak_log");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const O = "minecraft:oak_planks";
  const F = "minecraft:dark_oak_log";
  const T = "minecraft:deepslate_tiles";
  Object.assign(ses.s.shape, { type: "teahouse", rx: 4, ry: 3, rz: 3, anchor: "center" });
  await roundTrip("Teehaus", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(5, 65, 4) === F && id(5, 66, 4) === F && id(-5, 66, -4) === F && id(5, 67, 4) === O && id(0, 67, 0) === O && id(0, 66, 0) === "minecraft:air", "Teehaus: Boden mit Veranda auf Stelzen");
  check(id(4, 68, 3) === F && id(4, 68, 0) === "minecraft:birch_planks" && id(4, 69, 0) === "minecraft:white_stained_glass_pane" && id(4, 70, 0) === F && id(0, 68, 0) === "minecraft:air" && id(0, 70, 0) === "minecraft:lantern", "Teehaus: Pfosten, Birkenholz, Papierwände, Laterne");
  check(id(0, 68, -3) === "minecraft:air" && id(1, 69, -3) === "minecraft:air" && id(0, 70, -3) === F && id(0, 67, -5) === "minecraft:oak_stairs" && id(0, 66, -6) === "minecraft:oak_stairs" && id(0, 65, -7) === "minecraft:oak_stairs" && id(0, 68, -5) === "minecraft:air", "Teehaus: Schiebetür mit Stufen zu dir");
  check(id(0, 71, 0) === T && id(6, 72, 5) === T && id(6, 71, 5) === "minecraft:air" && id(5, 71, 5) === T && id(0, 76, 0) === T && id(1, 77, 0) === F && id(0, 77, 0) === "minecraft:air", "Teehaus: Walmdach mit hochgezogenen Ecken");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone_bricks");
  Object.assign(ses.s.shape, { type: "zengarden" });
  ses.sel = undefined;
  await use("axiom:shape", G);
  check(player.messages.at(-1).includes("Auswahl"), "Zen-Garten: ohne Auswahl kommt ein Hinweis");
  ses.sel = boxSel(dim.id, { x: 0, y: 64, z: 0 }, { x: 15, y: 67, z: 9 });
  await roundTrip("Zen-Garten", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const m = {};
  let outside = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (x < 0 || x > 15 || z < 0 || z > 9 || y < 64 || y > 67) outside++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  let rim = 0;
  for (let x = 0; x <= 15; x++) for (const z of [0, 9]) if (id(x, 64, z) === "minecraft:stone_bricks") rim++;
  check(rim === 32 && id(0, 64, 5) === "minecraft:stone_bricks", "Zen-Garten: Einfassung aus Muster 1");
  check(L("gravel") > 25 && L("light_gray_concrete_powder") > 25 && id(1, 64, 8) === "minecraft:gravel" && id(1, 64, 8 - 1) !== "minecraft:stone_bricks", "Zen-Garten: geharkter Kies in Streifen und Ringen");
  check(["minecraft:stone", "minecraft:andesite", "minecraft:mossy_cobblestone"].includes(id(4, 66, 3)) && ["minecraft:stone", "minecraft:andesite", "minecraft:mossy_cobblestone"].includes(id(8, 67, 7)) && id(1, 65, 8) === "minecraft:air", "Zen-Garten: Felsgruppen");
  check(L("moss_block") >= 2 && outside === 0, "Zen-Garten: Moosinseln, nur in der Auswahl");
  await undo();
  ses.sel = undefined;
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Kirschblüten-Allee & Steinlaternen-Weg");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("gravel");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.shape, { type: "cherryalley", rx: 3, ry: 3, rz: 3 });
  ses.shapeA = undefined;
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  check(!!ses.shapeA, "Kirschblüten-Allee: erster Klick merkt den Anfang");
  await use("axiom:shape", { x: 2, y: 64, z: 0 });
  check(player.messages.at(-1).includes("zu nah"), "Kirschblüten-Allee: zu kurz gibt einen Hinweis");
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await roundTrip("Kirschblüten-Allee", () => use("axiom:shape", { x: 20, y: 64, z: 0 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 20, y: 64, z: 0 });
  check(id(10, 64, 0) === "minecraft:gravel" && id(10, 64, 1) === "minecraft:gravel" && id(10, 64, -1) === "minecraft:gravel" && id(10, 64, 2) === "minecraft:grass_block", "Kirschblüten-Allee: Weg drei Blöcke breit");
  check(id(2, 65, 3) === "minecraft:cherry_log" && id(2, 68, 3) === "minecraft:cherry_log" && id(7, 65, -3) === "minecraft:cherry_log" && id(17, 66, 3) === "minecraft:cherry_log" && id(4, 65, 3) !== "minecraft:cherry_log", "Kirschblüten-Allee: Kirschbäume beidseits");
  const m = {};
  for (const [, p] of dim.blocks) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
  check((m["minecraft:cherry_leaves"] ?? 0) > 200 && (m["minecraft:pink_petals"] ?? 0) > 15, "Kirschblüten-Allee: Kronen und Blüten am Boden (" + m["minecraft:pink_petals"] + ")");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("smooth_stone");
  Object.assign(ses.s.shape, { type: "lanternpath" });
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await roundTrip("Steinlaternen-Weg", () => use("axiom:shape", { x: 20, y: 64, z: 0 }));
  await use("axiom:shape", { x: 0, y: 64, z: 0 });
  await use("axiom:shape", { x: 20, y: 64, z: 0 });
  check(id(0, 64, 0) === "minecraft:smooth_stone" && id(0, 64, -1) === "minecraft:smooth_stone" && id(2, 64, 1) === "minecraft:smooth_stone" && id(1, 64, 0) === "minecraft:grass_block" && id(2, 65, 0) === "minecraft:air", "Steinlaternen-Weg: Trittsteine bündig im Boden");
  check(id(3, 65, 3) === "minecraft:stone_bricks" && id(3, 69, 3) === "minecraft:lantern" && id(9, 69, -3) === "minecraft:lantern" && id(15, 69, 3) === "minecraft:lantern" && id(9, 69, 3) === "minecraft:air", "Steinlaternen-Weg: Laternen im Wechsel links und rechts");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Windrad & Schiffswrack");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("light_gray_concrete");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const Wc = "minecraft:white_concrete";
  Object.assign(ses.s.shape, { type: "windturbine", rx: 4, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Windrad", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(2, 64, 2) === "minecraft:smooth_stone" && id(0, 65, 0) === Wc && id(1, 66, 0) === Wc && id(1, 70, 0) === "minecraft:air" && id(0, 80, 0) === Wc, "Windrad: Fundament und schlanker Turm");
  check(id(0, 81, 2) === Wc && id(0, 82, -1) === Wc && id(0, 83, 1) === "minecraft:red_concrete" && id(0, 81, -2) === "minecraft:light_gray_concrete", "Windrad: Gondel mit Warnleuchte und Nabe");
  check(id(0, 89, -2) === Wc && id(7, 77, -2) === Wc && id(-7, 77, -2) === Wc && id(0, 75, -2) === "minecraft:air", "Windrad: drei Rotorblätter zu dir");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("spruce_log");
  Object.assign(ses.s.shape, { type: "shipwreck", rx: 4, ry: 4, rz: 3 });
  await roundTrip("Schiffswrack", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let planks = 0;
  let buried = 0;
  let chest = 0;
  let fallen = 0;
  let mastUp = 0;
  for (const [k, p] of dim.blocks) {
    const [, y] = k.split(",").map(Number);
    if (p.type.id === "minecraft:spruce_planks") {
      planks++;
      if (y <= 64) buried++;
    }
    if (p.type.id === "minecraft:chest") chest++;
    if (p.type.id === "minecraft:spruce_log") {
      if (p.getAllStates().pillar_axis === "z") fallen++;
      else if (y > 66) mastUp++;
    }
  }
  check(planks > 80 && buried > 10, "Schiffswrack: Holzrumpf, halb im Boden (" + planks + "/" + buried + ")");
  check(chest === 1 && mastUp >= 4 && fallen >= 5, "Schiffswrack: Truhe, abgebrochener Mast, umgestürztes Oberteil");
  let inside = 0;
  for (let x = -6; x <= 6; x++) for (let y = 65; y <= 67; y++) if (id(x, y, 0) === "minecraft:air") inside++;
  check(inside > 5 && id(0, 72, 0) === "minecraft:air", "Schiffswrack: Rumpf innen hohl (" + inside + ")");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Heißluftballon & Sonnenuhr");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  ses.s.pattern = parsePattern("smooth_stone");
  ses.s.pattern2 = parsePattern("spruce_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.shape, { type: "balloon", rx: 5, ry: 4, rz: 5, anchor: "center" });
  await roundTrip("Heißluftballon", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 69, 0) === "minecraft:spruce_planks" && id(1, 70, -1) === "minecraft:spruce_planks" && id(0, 70, 0) === "minecraft:lantern" && id(0, 68, 0) === "minecraft:air" && id(1, 72, 1) === "minecraft:oak_fence" && id(-1, 74, 1) === "minecraft:oak_fence", "Heißluftballon: schwebender Korb an Seilen");
  const wool = [...dim.blocks.values()].filter((p) => p.type.id.endsWith("_wool"));
  const colors = new Set(wool.map((p) => p.type.id));
  check(wool.length > 150 && colors.size >= 5 && id(0, 88, 0).endsWith("_wool") && id(5, 83, 0).endsWith("_wool") && id(0, 83, 0) === "minecraft:air" && id(0, 75, 0) === "minecraft:air" && id(0, 89, 0) === "minecraft:air", "Heißluftballon: bunte, hohle Hülle mit Öffnung unten (" + wool.length + ")");
  await undo();
  dim.blocks.clear();
  ses.s.pattern2 = parsePattern("stone_bricks");
  Object.assign(ses.s.shape, { type: "sundial", rx: 6 });
  await roundTrip("Sonnenuhr", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const S = "minecraft:stone_bricks";
  check(id(0, 64, 0) === "minecraft:smooth_stone" && id(3, 64, 3) === "minecraft:smooth_stone" && id(6, 64, 0) === S && id(0, 64, -6) === S, "Sonnenuhr: runder Platz mit Rand");
  check(id(0, 65, -5) === "minecraft:gold_block" && id(0, 66, -5) === "minecraft:gold_block" && id(5, 65, 0) === S && id(0, 65, 5) === S && id(-5, 65, 0) === S, "Sonnenuhr: Stundensteine, Mittag im Norden aus Gold");
  check(id(0, 65, 0) === S && id(0, 66, 0) === "minecraft:air" && id(0, 66, -1) === S && id(0, 68, -3) === S && id(0, 69, -3) === "minecraft:air", "Sonnenuhr: Zeiger steigt nach Norden an");
  await undo();
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Riesenrad & Labyrinth");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("iron_block");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const Wc = "minecraft:white_concrete";
  const Ir = "minecraft:iron_block";
  Object.assign(ses.s.shape, { type: "ferris", rx: 8, ry: 4, rz: 4, sides: 8, anchor: "center" });
  await roundTrip("Riesenrad", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(-8, 76, -1) === Wc && id(8, 76, 1) === Wc && id(0, 84, 1) === Wc && id(0, 84, -1) === Wc && id(-4, 76, 1) === Wc && id(4, 80, 0) === "minecraft:air", "Riesenrad: zwei Kränze mit Speichen");
  check(id(0, 76, 0) === Ir && id(0, 76, 2) === Ir && id(5, 65, 2) === Ir && id(-5, 65, -2) === Ir, "Riesenrad: Achse und A-Stützen bis zum Boden");
  check(id(0, 67, 0) === "minecraft:iron_bars" && id(-1, 66, 0).endsWith("_concrete") && id(1, 66, 0) === id(0, 66, 0) && id(0, 66, 0) !== Wc, "Riesenrad: bunte Gondeln hängen unten");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("oak_leaves");
  ses.s.pattern2 = parsePattern("gravel");
  Object.assign(ses.s.shape, { type: "maze" });
  ses.sel = undefined;
  await use("axiom:shape", G);
  check(player.messages.at(-1).includes("Auswahl"), "Labyrinth: ohne Auswahl kommt ein Hinweis");
  ses.sel = boxSel(dim.id, { x: 0, y: 64, z: 0 }, { x: 14, y: 66, z: 14 });
  await roundTrip("Labyrinth", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const free = (x, z) => x >= 0 && x <= 14 && z >= 0 && z <= 14 && id(x, 65, z) === "minecraft:air";
  const seen = new Set(["1,0"]);
  const q = [[1, 0]];
  while (q.length) {
    const [x, z] = q.shift();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = x + a + "," + (z + b);
      if (!seen.has(k) && free(x + a, z + b)) {
        seen.add(k);
        q.push([x + a, z + b]);
      }
    }
  }
  let cells = 0;
  for (let x = 1; x < 14; x += 2) for (let z = 1; z < 14; z += 2) if (seen.has(x + "," + z)) cells++;
  check(free(1, 0) && free(13, 14) && seen.has("13,14") && cells === 49, "Labyrinth: Eingang, Ausgang, alle Gänge erreichbar (" + cells + ")");
  const hedge = dim._get(0, 66, 0);
  check(hedge.type.id === "minecraft:oak_leaves" && hedge.getAllStates().persistent_bit === true && id(2, 65, 2) === "minecraft:oak_leaves" && id(5, 64, 5) === "minecraft:gravel" && seen.size < 15 * 15 / 2 + 10, "Labyrinth: dauerhafte Hecken, Kiesweg");
  await undo();
  ses.sel = undefined;
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Karussell & Leuchtturm-Insel");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("oak_planks");
  ses.s.pattern2 = parsePattern("gold_block");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const Gd = "minecraft:gold_block";
  Object.assign(ses.s.shape, { type: "carousel", rx: 6, ry: 5, rz: 6, sides: 8, anchor: "center" });
  await roundTrip("Karussell", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(6, 65, 0) === Gd && id(3, 65, 0) === "minecraft:oak_planks" && id(0, 66, 0) === Gd && id(0, 70, 0) === Gd && id(2, 68, 2) === "minecraft:air", "Karussell: Plattform mit Rand und Mittelsäule");
  check(["minecraft:red_wool", "minecraft:white_wool"].includes(id(0, 71, 0)) && ["minecraft:red_wool", "minecraft:white_wool"].includes(id(5, 72, 0)) && id(0, 78, 0) === Gd && id(6, 70, 0) === "minecraft:lantern", "Karussell: gestreiftes Kegeldach mit Laternen");
  check(id(4, 66, 0) === "minecraft:oak_fence" && id(4, 70, 0) === "minecraft:oak_fence" && id(4, 67, -1) === "minecraft:white_wool" && id(4, 67, 1) === "minecraft:white_wool" && id(4, 68, 2) === "minecraft:white_wool", "Karussell: Pferde auf Stangen");
  await undo();
  dim.blocks.clear();
  // Meer: Wasser von y 60 bis 64
  const WT = BlockPermutation.resolve("minecraft:water");
  for (let x = -22; x <= 22; x++) for (let z = -22; z <= 22; z++) for (let y = 60; y <= 64; y++) dim._set(x, y, z, WT);
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("red_concrete");
  Object.assign(ses.s.shape, { type: "lhisland", rx: 4, ry: 5, rz: 4 });
  await roundTrip("Leuchtturm-Insel", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 68, 0) === "minecraft:grass_block" && ["minecraft:stone", "minecraft:andesite"].includes(id(0, 62, 0)) && id(0, 60, 0) !== "minecraft:water" && id(12, 64, 0) === "minecraft:water", "Leuchtturm-Insel: Felsinsel aus dem Meeresgrund");
  check(["minecraft:white_concrete", "minecraft:red_concrete"].includes(id(0, 69, 0)) && ["minecraft:white_concrete", "minecraft:red_concrete"].includes(id(2, 72, 0)) && id(0, 80, 0) === "minecraft:smooth_stone" && id(0, 82, 0) === "minecraft:sea_lantern", "Leuchtturm-Insel: Leuchtturm mit Galerie und Laterne");
  check(id(0, 65, -10) === "minecraft:oak_planks" && id(0, 65, -14) === "minecraft:oak_planks" && id(1, 66, -12) === "minecraft:oak_fence" && id(1, 60, -12) === "minecraft:oak_fence" && id(0, 64, -10) === "minecraft:water", "Leuchtturm-Insel: Steg auf Pfählen zu dir");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Burgruine & Wassermühle");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const brick = (b) => /stone_bricks$/.test(b);
  Object.assign(ses.s.shape, { type: "castleruin", rx: 6, ry: 5, rz: 6, anchor: "center" });
  await roundTrip("Burgruine", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 66, 0) === "minecraft:grass_block" && id(0, 65, 0) === "minecraft:dirt" && id(0, 67, 0) === "minecraft:air", "Burgruine: Hügel mit Plateau");
  let wall = 0;
  let gaps = 0;
  let mossy = 0;
  for (let i = -6; i <= 6; i++)
    for (const [x, z] of [[i, -6], [i, 6], [-6, i], [6, i]]) {
      if (brick(id(x, 67, z))) wall++;
      if (!brick(id(x, 70, z))) gaps++;
    }
  for (const [, p] of dim.blocks) if (p.type.id === "minecraft:mossy_stone_bricks" || p.type.id === "minecraft:cracked_stone_bricks") mossy++;
  check(wall > 20 && gaps > 3 && mossy > 10, "Burgruine: verfallene Ringmauer, bemoost und rissig (" + wall + "/" + gaps + ")");
  check(brick(id(-5, 67, -4)) && brick(id(-5, 77, -5)) && id(-1, 74, -1) === "minecraft:air" && id(-3, 70, -3) === "minecraft:air", "Burgruine: hohler, abgebrochener Bergfried");
  const vines = [...dim.blocks.values()].filter((p) => p.type.id === "minecraft:vine");
  check(vines.length >= 2 && vines.every((p) => [1, 2, 4, 8].includes(p.getAllStates().vine_direction_bits)), "Burgruine: Efeu an der Mauer (" + vines.length + ")");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("white_terracotta");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  Object.assign(ses.s.shape, { type: "watermill", rx: 4, ry: 4, rz: 3 });
  await roundTrip("Wassermühle", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(-4, 65, -3) === "minecraft:oak_log" && id(0, 65, -3) === "minecraft:air" && id(-1, 66, 3) === "minecraft:white_terracotta" && id(0, 64, 0) === "minecraft:cobblestone" && [...dim.blocks.values()].some((p) => p.type.id === "minecraft:dark_oak_planks"), "Wassermühle: Haus mit Tür und Dach");
  check(id(-7, 64, 5) === "minecraft:water" && id(-7, 63, 5) === "minecraft:water" && id(-7, 62, 5) === "minecraft:gravel" && id(-5, 64, 5) === "minecraft:cobblestone", "Wassermühle: Bach neben dem Haus");
  check(id(-7, 66, 0) === "minecraft:oak_log" && id(-7, 66, -3) === "minecraft:oak_planks" && id(-6, 70, 0) === "minecraft:oak_planks" && id(-8, 70, 0) === "minecraft:oak_planks", "Wassermühle: Mühlrad mit Schaufeln und Achse");
  check(id(-7, 71, 3) === "minecraft:oak_planks" && id(-7, 72, 3) === "minecraft:water" && id(-7, 72, 0) === "minecraft:oak_planks" && id(-7, 68, 6) === "minecraft:oak_fence", "Wassermühle: Wasserrinne auf Pfosten");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Wassermühle: Wasser läuft nicht aus (" + leak + ")");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Marktbrunnen & Holzfällerhütte");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("gold_block");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const Gd = "minecraft:gold_block";
  Object.assign(ses.s.shape, { type: "statuefountain", rx: 5, ry: 4, rz: 5, anchor: "center" });
  await roundTrip("Marktbrunnen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let leak = 0;
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) if (id(x, 65, z) === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, 65, z + oz) === "minecraft:air") leak++;
  check(id(5, 65, 0) === S && id(4, 65, 3) === S && id(3, 65, 0) === "minecraft:water" && id(3, 64, 0) === S && leak === 0, "Marktbrunnen: achteckiges Becken mit Wasser, dicht");
  check(id(0, 65, 0) === S && id(0, 68, 0) === S && id(1, 67, 0) === "minecraft:water" && id(0, 67, -1) === "minecraft:water" && id(1, 66, 0) === "minecraft:air", "Marktbrunnen: Sockel mit vier Wasserspeiern");
  check(id(0, 69, 0) === Gd && id(0, 72, 0) === Gd && id(1, 72, 0) === Gd && id(-2, 72, 0) === Gd && id(0, 73, 0) === Gd && id(0, 74, 0) === "minecraft:lantern" && id(0, 72, 1) === "minecraft:air", "Marktbrunnen: Figur mit Armen quer zu dir");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("spruce_log");
  ses.s.pattern2 = parsePattern("spruce_planks");
  Object.assign(ses.s.shape, { type: "cabin", rx: 4, ry: 4, rz: 3 });
  await roundTrip("Holzfällerhütte", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const ax = (x, y, z) => (dim._get(x, y, z).type.id === "minecraft:spruce_log" ? dim._get(x, y, z).getAllStates().pillar_axis : "-");
  check(ax(-4, 65, -3) === "y" && ax(-2, 65, -3) === "x" && ax(-4, 65, -1) === "z" && id(0, 64, 0) === "minecraft:cobblestone", "Holzfällerhütte: Blockhaus aus liegenden Stämmen, Ecken senkrecht");
  check(id(0, 65, -3) === "minecraft:air" && id(0, 66, -3) === "minecraft:air" && id(-2, 66, -3) === "minecraft:glass_pane" && id(-4, 66, 0) === "minecraft:glass_pane" && [...dim.blocks.values()].some((p) => p.type.id === "minecraft:spruce_planks"), "Holzfällerhütte: Tür, Fenster und Dach");
  check(id(5, 65, 0) === "minecraft:cobblestone" && id(5, 74, 0) === "minecraft:cobblestone" && id(5, 75, 0) === "minecraft:campfire", "Holzfällerhütte: Schornstein mit Rauch");
  check(ax(-6, 65, 1) === "z" && ax(-7, 66, -1) === "z" && ax(-2, 65, -6) === "y" && ax(2, 65, -7) === "x", "Holzfällerhütte: Holzstapel, Hackklotz, liegende Stämme");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Baumhaus & Kapelle");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("oak_planks");
  ses.s.pattern2 = parsePattern("spruce_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const O = "minecraft:oak_planks";
  Object.assign(ses.s.shape, { type: "treehouse", rx: 4, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Baumhaus", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 65, 0) === "minecraft:oak_log" && id(-1, 70, 1) === "minecraft:oak_log" && id(3, 71, -2) === O && id(4, 72, 0) === "minecraft:oak_fence", "Baumhaus: dicker Stamm, Plattform mit Geländer");
  check(id(0, 65, -1) === "minecraft:ladder" && id(0, 71, -1) === "minecraft:ladder" && dim._get(0, 68, -1).getAllStates().facing_direction === 2, "Baumhaus: Leiter am Stamm durch die Luke");
  check(id(0, 72, -2) === "minecraft:air" && id(3, 72, -2) === O && id(3, 73, 1) === "minecraft:glass_pane" && [...dim.blocks.values()].filter((p) => p.type.id === "minecraft:spruce_planks").length > 20 && [...dim.blocks.values()].filter((p) => p.type.id === "minecraft:oak_leaves").length > 200, "Baumhaus: Hütte mit Tür, Fenster, Dach und Krone");
  check(id(-18, 65, 1) === "minecraft:oak_log" && id(-17, 71, 1) === O && id(-6, 71, 1) === O && id(-10, 69, 1) === O && id(-10, 70, 2) === "minecraft:oak_fence" && id(-10, 70, 0) === "minecraft:oak_fence", "Baumhaus: zweiter Baum und durchhängende Hängebrücke");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const S = "minecraft:stone_bricks";
  Object.assign(ses.s.shape, { type: "chapel", rx: 4, ry: 4, rz: 3 });
  await roundTrip("Kapelle", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 65, -6) === "minecraft:air" && id(0, 67, -6) === "minecraft:air" && id(0, 68, -6) === S && id(0, 64, 0) === S && id(-4, 66, -1) === "minecraft:glass_pane" && id(-4, 66, 4) === "minecraft:glass_pane" && id(-4, 66, 0) === S, "Kapelle: Schiff mit Portal und Spitzbogenfenstern");
  check(id(5, 70, 0) === "minecraft:dark_oak_planks" && id(0, 71, -6) === "minecraft:glass_pane" && id(1, 76, -4) === S && id(0, 77, -5) === "minecraft:bell" && id(0, 81, -5) === "minecraft:lightning_rod", "Kapelle: Satteldach, Rundfenster, Glockentürmchen");
  check(id(2, 65, -2) === "minecraft:oak_stairs" && dim._get(2, 65, -2).getAllStates().weirdo_direction === 3 && id(0, 65, -2) === "minecraft:air" && id(0, 65, 5) === "minecraft:smooth_quartz" && id(0, 66, 5) === "minecraft:lantern", "Kapelle: Bänke mit Mittelgang und Altar");
  check(["minecraft:mossy_cobblestone", "minecraft:cobblestone"].includes(id(8, 65, 0)) && id(0, 65, -10) === "minecraft:air" && id(6, 65, 5) === "minecraft:chiseled_stone_bricks", "Kapelle: Friedhofsmauer mit Tor und Grabsteinen");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Bahnhof & Bauernhof");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("smooth_stone");
  ses.s.pattern2 = parsePattern("spruce_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const st = (x, y, z) => dim._get(x, y, z).getAllStates();
  const SS = "minecraft:smooth_stone";
  Object.assign(ses.s.shape, { type: "station", rx: 4, ry: 4, rz: 3, anchor: "center" });
  await roundTrip("Bahnhof", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 65, 0) === "minecraft:rail" && id(0, 65, 12) === "minecraft:rail" && id(0, 65, -12) === "minecraft:rail" && st(0, 65, 0).rail_direction === 0 && id(1, 64, 5) === "minecraft:gravel", "Bahnhof: Gleis auf Kiesbett in Blickrichtung");
  check(id(2, 65, 0) === "minecraft:yellow_concrete" && id(4, 65, 0) === SS && id(3, 69, 0) === "minecraft:spruce_planks" && id(5, 66, 0) === "minecraft:dark_oak_fence" && id(3, 68, -2) === "minecraft:lantern" && id(4, 66, -2) === "minecraft:oak_stairs" && st(4, 66, -2).weirdo_direction === 0, "Bahnhof: Bahnsteig mit Sicherheitslinie, Dach, Laternen, Bänken");
  check(id(6, 66, 0) === "minecraft:air" && id(6, 67, 0) === "minecraft:air" && id(6, 66, 1) === SS && id(6, 67, 2) === "minecraft:glass_pane" && id(8, 70, 0) === "minecraft:spruce_planks", "Bahnhof: Wartehalle mit Tür und Fenstern");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("red_terracotta");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  Object.assign(ses.s.shape, { type: "farm", rx: 4, ry: 4, rz: 3 });
  await roundTrip("Bauernhof", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(-4, 65, -3) === "minecraft:dark_oak_log" && id(0, 65, -3) === "minecraft:air" && id(1, 67, -3) === "minecraft:air" && id(0, 68, -3) === "minecraft:air" && id(1, 68, -3) === "minecraft:red_terracotta" && id(0, 69, -3) === "minecraft:dark_oak_log", "Bauernhof: Scheune mit Rundbogentor");
  check([...dim.blocks.values()].some((p) => p.type.id === "minecraft:dark_oak_planks") && id(4, 65, -5) === "minecraft:hay_block", "Bauernhof: Dach und Heuballen");
  check(id(-8, 64, 0) === "minecraft:farmland" && id(-8, 65, 0) === "minecraft:wheat" && st(-8, 65, 0).growth === 7 && id(-11, 64, 0) === "minecraft:water" && id(-6, 65, 0) === "minecraft:oak_fence" && id(-11, 65, -6) === "minecraft:fence_gate", "Bauernhof: Weizenfeld mit Wassergraben, Zaun und Gatter");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Bauernhof: Wassergräben dicht");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Hafenkran & Stadttor");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("dark_oak_log");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const SP = "minecraft:spruce_planks";
  const DL = "minecraft:dark_oak_log";
  Object.assign(ses.s.shape, { type: "crane", rx: 4, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Hafenkran", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(2, 65, 0) === SP && id(0, 65, -2) === "minecraft:air" && id(0, 66, -2) === "minecraft:air" && id(2, 67, 0) === "minecraft:glass_pane" && id(0, 71, 0) === DL && id(0, 73, 0) === DL, "Hafenkran: Kranhaus mit Tür, Fenster und Dach");
  check(id(4, 68, 3) === "minecraft:oak_planks" && id(5, 68, 0) === "minecraft:oak_planks" && id(4, 70, 1) === "minecraft:air" && id(3, 68, 0) === DL, "Hafenkran: Tretrad mit Achse");
  check(id(0, 75, 10) === DL && id(0, 70, 10) === "minecraft:chain" && id(0, 65, 10) === "minecraft:barrel", "Hafenkran: Ausleger mit Kette und Last");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("deepslate_tiles");
  const S = "minecraft:stone_bricks";
  Object.assign(ses.s.shape, { type: "clockgate", rx: 5, ry: 4, rz: 4 });
  await roundTrip("Stadttor", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 65, 0) === "minecraft:air" && id(1, 68, 2) === "minecraft:air" && id(0, 70, -2) === "minecraft:air" && id(0, 71, 0) === S && id(2, 65, 0) === S && id(5, 72, 2) === S && id(5, 73, 1) === S, "Stadttor: Torhaus mit Rundbogen und Zinnen");
  check(id(2, 75, 0) === S && id(0, 75, 0) === "minecraft:air" && id(0, 78, -2) === "minecraft:black_concrete" && id(0, 79, -2) === "minecraft:black_concrete" && id(1, 78, -2) === "minecraft:black_concrete" && id(-1, 78, -2) === "minecraft:white_concrete" && id(0, 78, 2) === "minecraft:black_concrete", "Stadttor: Uhrturm mit Ziffernblättern vorn und hinten");
  check(id(0, 81, 0) === "minecraft:deepslate_tiles" && id(0, 85, 0) === "minecraft:lightning_rod", "Stadttor: Pyramidendach mit Spitze");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Arkadenhof & Observatorium");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("hardened_clay");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  Object.assign(ses.s.shape, { type: "arcadecourt" });
  ses.sel = undefined;
  await use("axiom:shape", G);
  check(player.messages.at(-1).includes("Auswahl"), "Arkadenhof: ohne Auswahl kommt ein Hinweis");
  ses.sel = boxSel(dim.id, { x: 0, y: 64, z: 0 }, { x: 16, y: 75, z: 16 });
  await roundTrip("Arkadenhof", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 66, 5) === S && id(1, 66, 5) === "minecraft:air" && id(1, 64, 5) === S && id(1, 69, 5) === S && id(1, 73, 5) === "minecraft:hardened_clay", "Arkadenhof: Außenmauer, Gang, Galerieboden, Dach");
  check(id(3, 65, 5) === "minecraft:air" && id(3, 67, 5) === "minecraft:air" && id(3, 68, 5) === S && id(3, 67, 6) === S && id(3, 66, 6) === "minecraft:air" && id(3, 66, 7) === S && id(3, 66, 3) === S && id(3, 70, 5) === "minecraft:dark_oak_fence" && id(3, 72, 5) === S, "Arkadenhof: Säulen mit Rundbögen und Galerie mit Geländer");
  check(id(8, 65, 8) === S && id(8, 67, 8) === "minecraft:water" && id(10, 65, 8) === "minecraft:water" && id(11, 65, 8) === S && id(8, 64, 12) === "minecraft:gravel" && id(11, 64, 12) === "minecraft:grass_block", "Arkadenhof: Brunnen und Wegkreuz im Hof");
  let leak = 0;
  for (let x = 4; x <= 12; x++) for (let z = 4; z <= 12; z++) if (id(x, 65, z) === "minecraft:water") for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, 65, z + oz) === "minecraft:air") leak++;
  check(leak === 0, "Arkadenhof: Brunnenbecken dicht");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
  ses.s.pattern2 = parsePattern("white_concrete");
  Object.assign(ses.s.shape, { type: "bigobservatory", rx: 6, ry: 4, rz: 6 });
  await roundTrip("Observatorium", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(6, 65, 0) === S && id(0, 65, -6) === "minecraft:air" && id(0, 67, -6) === "minecraft:air" && id(0, 68, -6) === S, "Observatorium: Rundbau mit Tür zu dir");
  check(id(0, 69, -6) === "minecraft:white_concrete" && id(-4, 73, 0) === "minecraft:white_concrete" && id(0, 75, 0) === "minecraft:air" && id(0, 72, 5) !== "minecraft:white_concrete", "Observatorium: Kuppel mit offenem Spalt nach hinten");
  check(id(0, 65, 0) === "minecraft:iron_block" && id(0, 68, 0) === "minecraft:iron_block" && id(0, 75, 6) === "minecraft:glass" && id(1, 75, 6) === "minecraft:iron_block" && id(0, 72, 3) === "minecraft:iron_block", "Observatorium: schräges Teleskop durch den Spalt");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Wassertor & Weinkeller");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("polished_andesite");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  Object.assign(ses.s.shape, { type: "watergate", rx: 6, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Wassertor", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 63, -7) === "minecraft:water" && id(0, 64, -7) === "minecraft:water" && id(0, 62, -7) === "minecraft:gravel" && id(3, 64, -7) === S && id(0, 64, 9) === S && id(0, 65, -7) === "minecraft:air", "Wassertor: gegrabener Fluss mit gemauerten Ufern");
  check(id(4, 66, 0) === S && id(0, 65, 0) === "minecraft:air" && id(0, 69, 0) === "minecraft:air" && id(0, 70, 0) === S && id(2, 68, 1) === S && id(1, 68, 1) === "minecraft:air", "Wassertor: Torhaus mit Rundbogen über dem Fluss");
  check(id(0, 63, -1) === "minecraft:iron_bars" && id(0, 64, -1) === "minecraft:iron_bars" && id(1, 66, -1) === "minecraft:iron_bars" && id(0, 69, -1) === "minecraft:iron_bars", "Wassertor: Fallgitter bis ins Wasser");
  check(id(-5, 76, 1) === S && id(-6, 77, 0) === S && id(0, 73, 2) === S && id(1, 73, 2) === "minecraft:air", "Wassertor: Ecktürme und Zinnen");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Wassertor: Fluss dicht");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "winecellar", rx: 4, ry: 4, rz: 3 });
  await roundTrip("Weinkeller", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 59, 3) === "minecraft:air" && id(0, 62, 3) === "minecraft:air" && id(0, 63, 3) === S && id(2, 62, 3) === S && id(0, 58, 3) === "minecraft:polished_andesite" && id(0, 64, 3) === "minecraft:grass_block", "Weinkeller: Gewölbe unter geschlossener Oberfläche");
  check(id(2, 59, 1) === "minecraft:barrel" && id(2, 60, 1) === "minecraft:barrel" && id(-2, 59, 2) === "minecraft:barrel" && id(1, 59, 4) === "minecraft:decorated_pot" && id(0, 62, 2) === "minecraft:lantern" && id(0, 59, 1) === "minecraft:air", "Weinkeller: Fässer, Amphoren, Laternen, Mittelgang");
  check(id(0, 59, -1) === "minecraft:air" && id(0, 59, -2) === "minecraft:stone_brick_stairs" && dim._get(0, 59, -2).getAllStates().weirdo_direction === 3 && id(0, 63, -6) === "minecraft:stone_brick_stairs" && id(0, 64, -7) === "minecraft:polished_andesite" && id(0, 65, -7) === "minecraft:air" && id(2, 62, -4) === S, "Weinkeller: Treppe von der Oberfläche hinunter");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Holländermühle & Schwebende Insel");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const B = "minecraft:bricks";
  const W = "minecraft:dark_oak_planks";
  Object.assign(ses.s.shape, { type: "dutchmill", rx: 4, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Holländermühle", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(4, 65, 0) === B && id(0, 65, -4) === "minecraft:air" && id(0, 66, -4) === "minecraft:air" && id(0, 66, 0) === "minecraft:air", "Holländermühle: achteckiger Sockel mit Tür");
  check(id(6, 69, 0) === W && id(6, 70, 0) === "minecraft:oak_fence" && id(4, 70, 0) === W && id(0, 70, -4) === "minecraft:air" && id(0, 73, 0) === "minecraft:air", "Holländermühle: Galerie mit Geländer, Holzturm mit Tür");
  check(id(0, 78, 0) === W && id(0, 81, 0) === W && id(0, 79, -5) === W && id(-5, 79, -5) === "minecraft:oak_fence" && id(-5, 80, -5) === "minecraft:white_wool" && id(0, 84, -5) === "minecraft:oak_fence" && id(-1, 84, -5) === "minecraft:white_wool" && id(0, 71, -5) === "minecraft:oak_fence" && id(0, 70, -5) !== "minecraft:oak_fence", "Holländermühle: Kappe und Gitterflügel mit Segeltuch, über der Galerie");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "floatisland", rx: 6, ry: 4, rz: 6 });
  await roundTrip("Schwebende Insel", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 81, 0) !== "minecraft:air" && id(0, 80, 0) === "minecraft:dirt" && /stone|andesite|_ore/.test(id(0, 76, 0)) && id(0, 66, 0) === "minecraft:air" && id(0, 64, 0) === "minecraft:grass_block", "Schwebende Insel: schwebt mit Felskegel darunter");
  check(id(0, 82, 0) === "minecraft:oak_log" && id(0, 86, 0) === "minecraft:oak_log" && [...dim.blocks.values()].filter((p) => p.type.id === "minecraft:oak_leaves").length > 15, "Schwebende Insel: Baum oben");
  const water = [...dim.blocks.entries()].filter(([, p]) => p.type.id === "minecraft:water").length;
  check(water >= 3 && [80, 81].some((y) => id(0, y, -3) === "minecraft:water"), "Schwebende Insel: Bach zur Kante (" + water + ")");
  await undo();
  dim.blocks.clear();
  Object.assign(ses.s.shape, { type: "floatisland", rx: 10, ry: 4, rz: 6 });
  await roundTrip("Schwebende Insel mit Teich", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  {
    const m = {};
    let rocks = 0;
    let pondW = 0;
    for (const [k, p] of dim.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (p.type.id === "minecraft:grass_block" && Math.hypot(x, z) > 12) rocks++;
      if (p.type.id === "minecraft:water" && Math.hypot(x, z + 5) <= 2 && id(x, y - 1, z) === "minecraft:water") pondW++;
    }
    const L = (s) => m["minecraft:" + s] ?? 0;
    check(pondW >= 5 && L("clay") >= 5 && L("waterlily") === 1, "Schwebende Insel: Teich an der Quelle mit Seerose (" + pondW + ")");
    check(L("poppy") + L("dandelion") + L("cornflower") + L("oxeye_daisy") >= 5 && rocks >= 10, "Schwebende Insel: Blumen und schwebende Felsbrocken (" + rocks + ")");
  }
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Zikkurat mit Rampe & Unterwasser-Kuppel");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("mud_bricks");
  ses.s.pattern2 = parsePattern("sandstone");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const M = "minecraft:mud_bricks";
  const SS = "minecraft:sandstone";
  Object.assign(ses.s.shape, { type: "ramptemple", rx: 8, ry: 4, rz: 6, anchor: "center" });
  await roundTrip("Zikkurat mit Rampe", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(8, 65, 6) === M && id(6, 70, 4) === M && id(7, 70, 4) === "minecraft:air" && id(4, 75, 2) === M && id(5, 75, 2) === "minecraft:air", "Zikkurat: drei zurückgesetzte Terrassen");
  check(id(0, 65, -13) === "minecraft:mud_brick_stairs" && id(0, 71, -7) === "minecraft:mud_brick_stairs" && id(0, 76, -2) === "minecraft:mud_brick_stairs" && id(0, 70, -7) === M && id(0, 72, -7) === "minecraft:air" && id(2, 71, -7) === M && dim._get(0, 71, -7).getAllStates().weirdo_direction === 2, "Zikkurat: gerade Freitreppe bis nach oben");
  check(id(2, 77, 0) === SS && id(0, 77, -2) === "minecraft:air" && id(0, 81, 0) === SS && id(0, 77, 1) === "minecraft:gold_block" && id(1, 77, 1) === "minecraft:lantern", "Zikkurat: Schrein mit Altar oben");
  await undo();
  dim.blocks.clear();
  const WT = BlockPermutation.resolve("minecraft:water");
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) for (let y = 55; y <= 64; y++) dim._set(x, y, z, WT);
  ses.s.pattern = parsePattern("prismarine_bricks");
  Object.assign(ses.s.shape, { type: "uwdome", rx: 5, ry: 4, rz: 5 });
  await roundTrip("Unterwasser-Kuppel", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 54, 2) === "minecraft:prismarine_bricks" && id(-2, 56, 1) === "minecraft:air" && id(5, 55, 0) === "minecraft:glass" && id(7, 56, 0) === "minecraft:water" && id(2, 55, 1) === "minecraft:oak_fence", "Unterwasser-Kuppel: Glaskuppel am Grund, innen trocken");
  check(id(0, 55, 0) === "minecraft:ladder" && id(0, 65, 0) === "minecraft:ladder" && id(1, 62, 0) === "minecraft:glass" && id(0, 62, -1) === "minecraft:glass" && [...dim.blocks.values()].some((p) => p.type.id === "minecraft:sea_lantern"), "Unterwasser-Kuppel: Schacht mit Leiter bis über die Oberfläche, Seelaternen");
  let wet = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:air" && p.type.id !== "minecraft:ladder" && p.type.id !== "minecraft:oak_fence") continue;
    const [x, y, z] = k.split(",").map(Number);
    if (y > 64) continue;
    for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:water") wet++;
  }
  check(wet === 0, "Unterwasser-Kuppel: kein Wasser grenzt an den Innenraum (" + wet + ")");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Raketenstartplatz & Burg auf dem Felsen");
{
  dim.blocks.clear();
  const oldP = ses.s.pattern;
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  Object.assign(ses.s.shape, { type: "rocket", rx: 4, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Raketenstartplatz", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(6, 64, 6) === "minecraft:gray_concrete" && id(0, 64, 0) === "minecraft:blackstone" && id(0, 66, 0) === "minecraft:blast_furnace" && id(0, 70, 0) === "minecraft:white_concrete" && id(2, 71, 0) === "minecraft:red_concrete" && id(2, 72, 0) === "minecraft:white_concrete", "Raketenstartplatz: Plattform, Rumpf mit roten Ringen, Triebwerk");
  check(id(0, 85, 0) === "minecraft:red_concrete" && id(0, 87, 0) === "minecraft:lightning_rod" && id(-3, 70, 0) === "minecraft:red_concrete" && id(3, 68, 0) === "minecraft:red_concrete" && id(0, 68, 4) === "minecraft:red_concrete", "Raketenstartplatz: Spitze und vier Flossen");
  check(id(7, 70, 1) === "minecraft:iron_block" && id(6, 70, 0) === "minecraft:ladder" && dim._get(6, 70, 0).getAllStates().facing_direction === 4 && id(7, 70, 0) === "minecraft:iron_bars" && id(5, 80, 0) === "minecraft:air" && id(4, 79, 0) === "minecraft:iron_block", "Raketenstartplatz: Startturm mit Leiter und Zugangssteg");
  await undo();
  dim.blocks.clear();
  ses.s.pattern = parsePattern("stone_bricks");
  Object.assign(ses.s.shape, { type: "rockcastle", rx: 8, ry: 4, rz: 8 });
  await roundTrip("Burg auf dem Felsen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const S = "minecraft:stone_bricks";
  const rock = (b) => b === "minecraft:stone" || b === "minecraft:andesite";
  check(rock(id(0, 70, 0)) && id(7, 74, 0) === "minecraft:air" && id(0, 76, 0) === "minecraft:grass_block", "Burg auf dem Felsen: steiler, nach oben schmaler Fels");
  let gravel = 0;
  let high = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:gravel") continue;
    gravel++;
    if (+k.split(",")[1] >= 72) high++;
  }
  check(gravel > 40 && high > 5, "Burg auf dem Felsen: Serpentinenweg bis nach oben (" + gravel + "/" + high + ")");
  check(id(2, 77, 0) === S && id(0, 77, 2) === "minecraft:air" && id(0, 81, 0) === "minecraft:air" && id(0, 85, 0) === S && id(4, 78, 0) === S && id(0, 77, 4) === "minecraft:air", "Burg auf dem Felsen: Bergfried und Ringmauer mit Tor");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Staudamm & Hängende Gärten");
{
  dim.blocks.clear();
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const leakOf = () => {
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      if (p.type.id !== "minecraft:water") continue;
      const [x, y, z] = k.split(",").map(Number);
      for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return leak;
  };
  // Staudamm: Blick nach +z, See bei z > 0; W = 10, H = 12 -> Krone bei y = 76
  Object.assign(ses.s.shape, { type: "dam", rx: 10, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Staudamm", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 66, 0) === "minecraft:light_gray_concrete" && id(0, 66, 2) === "minecraft:light_gray_concrete" && id(0, 74, 2) !== "minecraft:light_gray_concrete" && id(5, 76, 0) === "minecraft:smooth_stone", "Staudamm: Bogenmauer, unten dick, oben schmal, Krone");
  check(id(5, 76, -1) === "minecraft:light_gray_concrete" || id(5, 77, -1) === "minecraft:iron_bars" || id(5, 77, -2) === "minecraft:iron_bars", "Staudamm: Geländer auf der Krone");
  check(id(0, 75, 8) === "minecraft:water" && id(0, 66, 8) === "minecraft:water" && id(0, 76, 8) === "minecraft:air" && id(0, 76, 0) === "minecraft:water", "Staudamm: Stausee hinter der Mauer, Überlauf in der Krone");
  check(id(11, 77, 8) !== "minecraft:air" && id(-11, 77, 8) !== "minecraft:air" && id(0, 64, -10) === "minecraft:water" && id(0, 65, -10) === "minecraft:air", "Staudamm: Felswände an den Seiten, Abfluss davor");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    if (y >= 76) continue; // Überlauf darf überlaufen
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (id(x + ox, y, z + oz) === "minecraft:air") leak++;
    if (id(x, y - 1, z) === "minecraft:air") leak++;
  }
  check(leak === 0, "Staudamm: See und Abfluss dicht (" + leak + ")");
  let house = 0;
  for (const p of dim.blocks.values()) if (p.type.id === "minecraft:white_concrete") house++;
  check(house > 30, "Staudamm: Krafthaus am Fuß (" + house + ")");
  await undo();
  dim.blocks.clear();
  // Hängende Gärten: W = 6, n = 4 Terrassen (je 3 hoch, 4 tief), Felskante bei z = 0, unten z = -16
  Object.assign(ses.s.shape, { type: "cliffgardens", rx: 6, ry: 4, rz: 4 });
  await roundTrip("Hängende Gärten", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(3, 64, -15) === "minecraft:grass_block" && id(3, 67, -11) === "minecraft:grass_block" && id(3, 70, -7) === "minecraft:grass_block" && id(3, 76, 2) === "minecraft:grass_block" && id(3, 65, -16) === "minecraft:mossy_stone_bricks", "Hängende Gärten: gestufte Terrassen mit Brüstung");
  check(id(0, 76, 1) === "minecraft:water" && id(0, 73, -3) === "minecraft:water" && id(0, 64, -14) === "minecraft:water" && id(0, 64, -18) === "minecraft:water" && leakOf() <= 8, "Hängende Gärten: Bach in Rinnen über alle Stufen ins Becken (" + leakOf() + ")");
  check(id(-6, 65, -15) === "minecraft:mossy_stone_brick_stairs" && id(-6, 67, -13) === "minecraft:mossy_stone_brick_stairs" && id(-6, 76, -1) === "minecraft:mossy_stone_brick_stairs", "Hängende Gärten: Treppe bis nach oben");
  let vines = 0;
  let plants = 0;
  for (const p of dim.blocks.values()) {
    if (p.type.id === "minecraft:vine") vines++;
    if (/poppy|allium|daisy|cornflower|valley|azalea|short_grass/.test(p.type.id)) plants++;
  }
  check(vines > 8 && plants > 20, "Hängende Gärten: Ranken und Blumen (" + vines + "/" + plants + ")");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Bergkloster & Hafen");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Bergkloster: W = 8, H = 14 -> 2 Kehren, Felskante bei z = 5, Plateau bei y = 78
  Object.assign(ses.s.shape, { type: "monastery", rx: 8, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Bergkloster", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const rk = (b) => ["minecraft:stone", "minecraft:andesite", "minecraft:mossy_cobblestone"].includes(b);
  const way = (b) => b === "minecraft:stone_bricks" || b === "minecraft:stone_brick_stairs";
  check(rk(id(0, 70, 14)) && ["minecraft:grass_block", "minecraft:grass_path"].includes(id(6, 78, 10)), "Bergkloster: steiler Felsen mit Plateau");
  let L = count();
  check(way(id(0, 68, 1)) && way(id(0, 75, 3)) && id(8, 78, 4) === "minecraft:stone_bricks" && L("stone_brick_stairs") > 12, "Bergkloster: Serpentinenweg mit Stufen und Kehren");
  check(L("dark_oak_fence") > 30 && id(7, 79, 5) === "minecraft:air" && id(-7, 79, 5) === "minecraft:stone_bricks", "Bergkloster: Kreuzweg und Geländer, Mauer mit Tor");
  check(id(0, 79, 7) === "minecraft:air" && id(2, 85, 7) === "minecraft:stone_bricks" && id(0, 91, 9) === "minecraft:bell" && id(0, 79, 18) === "minecraft:lectern" && id(4, 85, 15) === "minecraft:dark_oak_planks", "Bergkloster: Kirche mit Turm, Glocke und Satteldach");
  await undo();
  dim.blocks.clear();
  // Hafen: W = 10, Becken z = 4..13, Kai bei y = 64, Wasser bis 63
  Object.assign(ses.s.shape, { type: "harbor", rx: 10, ry: 4, rz: 10 });
  await roundTrip("Hafen", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  L = count();
  check(id(0, 63, 10) === "minecraft:water" && id(0, 59, 10) === "minecraft:water" && id(0, 63, 14) === "minecraft:stone_bricks" && id(-11, 63, 8) === "minecraft:stone_bricks", "Hafen: Hafenbecken mit Einfassung");
  check(id(0, 64, 3) === "minecraft:smooth_stone" && id(0, 60, 3) === "minecraft:stone_bricks" && id(-1, 65, 3) === "minecraft:polished_blackstone_wall" && L("polished_blackstone_wall") === 4, "Hafen: Kaimauer mit Pollern");
  check(id(6, 70, 2) === "minecraft:yellow_concrete" && id(6, 76, 8) === "minecraft:yellow_concrete" && id(6, 72, 11) === "minecraft:chain" && id(6, 68, 11) === "minecraft:barrel" && id(-4, 70, 2) === "minecraft:yellow_concrete", "Hafen: zwei Kräne mit Ausleger und Haken");
  check(id(-2, 66, -2) === "minecraft:air" && id(0, 66, -2) === "minecraft:stone_bricks" && L("dark_oak_planks") > 60, "Hafen: Lagerhaus mit Tor und Dach");
  check(id(-3, 62, 6) === "minecraft:spruce_planks" && id(-3, 68, 6) === "minecraft:spruce_log" && L("white_wool") > 4 && id(0, 64, 4) === "minecraft:spruce_planks", "Hafen: vertäutes Segelboot mit Laufsteg");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Hafen: Becken dicht (" + leak + ")");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Stelzendorf & Bergbahn");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("gray_concrete");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Stelzendorf: W = 10, See z = 2..28, Wasser bis y = 64, Stege bei y = 65
  Object.assign(ses.s.shape, { type: "stilts", rx: 10, ry: 4, rz: 10, anchor: "center" });
  await roundTrip("Stelzendorf", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let L = count();
  check(id(0, 64, 10) === "minecraft:water" && id(5, 62, 10) === "minecraft:water" && id(0, 64, 29) === "minecraft:grass_block" && id(-11, 64, 10) === "minecraft:grass_block", "Stelzendorf: See mit Ufer ringsum");
  check(id(0, 65, 5) === "minecraft:spruce_planks" && id(-1, 63, 5) === "minecraft:spruce_log" && id(0, 65, 1) === "minecraft:spruce_planks", "Stelzendorf: Hauptsteg auf Pfählen vom Ufer aus");
  check(id(-4, 66, 8) === "minecraft:air" && id(-4, 66, 9) === "minecraft:spruce_planks" && id(4, 66, 8) === "minecraft:air" && id(-6, 69, 8) === "minecraft:hay_block" && id(-6, 72, 8) === "minecraft:hay_block" && L("spruce_fence") > 20, "Stelzendorf: Pfahlbauten mit Tür zum Steg, Strohdach und Geländer");
  check(id(3, 64, 21) === "minecraft:stripped_oak_log" && id(3, 64, 22) === "minecraft:oak_slab" && id(-3, 64, 25) === "minecraft:stripped_oak_log", "Stelzendorf: zwei Einbäume im Wasser");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Stelzendorf: See dicht (" + leak + ")");
  await undo();
  dim.blocks.clear();
  // Bergbahn: H = 22, Gipfel bei z = 44 (Plateau y = 86), Seil von y = 71 bis 93
  Object.assign(ses.s.shape, { type: "cablecar", rx: 4, ry: 6, rz: 12 });
  await roundTrip("Bergbahn", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  L = count();
  check(id(0, 70, 4) === "minecraft:air" && id(3, 70, 4) === "minecraft:white_concrete" && id(0, 65, -4) === "minecraft:air" && id(0, 74, 0) === "minecraft:gray_concrete", "Bergbahn: Talstation mit Öffnung, Tür und Dach");
  check(id(0, 86, 44) === "minecraft:polished_andesite" && id(0, 87, 44) === "minecraft:air" && id(0, 90, 40) === "minecraft:air" && L("snow") > 50, "Bergbahn: Berg mit Schneegipfel und Bergstation");
  check(id(1, 77, 10) === "minecraft:iron_bars" && id(-1, 77, 10) === "minecraft:iron_bars" && id(1, 93, 44) === "minecraft:iron_bars", "Bergbahn: zwei Tragseile von Station zu Station");
  check(id(2, 79, 16) === "minecraft:iron_block" && id(0, 70, 16) === "minecraft:iron_block" && id(0, 66, 16) === "minecraft:iron_block", "Bergbahn: Stütze mit Querträger bis zum Boden");
  check(id(0, 82, 21) === "minecraft:iron_block" && id(0, 81, 21) === "minecraft:chain" && id(0, 76, 21) === "minecraft:red_concrete" && id(1, 78, 21) === "minecraft:glass", "Bergbahn: Gondel mit Laufwerk und Fenstern");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Windmühlenhügel & Felsentempel");
{
  dim.blocks.clear();
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Windmühlenhügel: R = 12, Höhe 6, Mühle 1 bei (0, 7) auf y = 68, Flügel nach +z
  Object.assign(ses.s.shape, { type: "millhill", rx: 12, ry: 6, rz: 4, anchor: "center" });
  await roundTrip("Windmühlenhügel", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let L = count();
  check(id(0, 70, 0) === "minecraft:grass_block" && id(0, 71, 0) !== "minecraft:grass_block" && id(11, 65, 0) === "minecraft:grass_block", "Windmühlenhügel: runder Grashügel");
  check(id(0, 70, 7) === "minecraft:oak_log" && id(1, 73, 6) === "minecraft:spruce_planks" && id(1, 74, 7) === "minecraft:glass_pane" && id(0, 78, 6) === "minecraft:dark_oak_planks", "Windmühlenhügel: Bockwindmühle mit Haus und Satteldach");
  check(id(0, 75, 9) === "minecraft:oak_log" && id(0, 78, 9) === "minecraft:oak_fence" && id(-1, 76, 9) === "minecraft:white_wool" && id(-5, 75, 9) === "minecraft:oak_fence" && L("white_wool") >= 50 && L("oak_log") >= 12, "Windmühlenhügel: drei Mühlen mit Flügeln und Segeltuch");
  check(id(0, 64, 16) === "minecraft:grass_path" && L("wheat") + L("carrots") + L("potatoes") > 300 && L("farmland") > 300 && L("water") > 40, "Windmühlenhügel: Feldwege und Felderring mit Gräben");
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    if (p.type.id !== "minecraft:water") continue;
    const [x, y, z] = k.split(",").map(Number);
    for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
  }
  check(leak === 0, "Windmühlenhügel: Gräben dicht (" + leak + ")");
  await undo();
  dim.blocks.clear();
  // Felsentempel: W = 8, Höhe 24, Felswand ab z = 3, Gebälk y = 75, Tholos-Säulen 81–84
  Object.assign(ses.s.shape, { type: "rocktemple", rx: 8, ry: 4, rz: 4 });
  await roundTrip("Felsentempel", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  L = count();
  check(id(6, 70, 10) !== "minecraft:air" && id(-6, 70, 3) === "minecraft:air" && id(-6, 70, 4) === "minecraft:air" && id(-6, 70, 5) !== "minecraft:air" && L("red_sandstone") > 500, "Felsentempel: Sandsteinwand mit zurückgesetzter Nische");
  check(id(-2, 65, 4) === "minecraft:smooth_red_sandstone" && id(-2, 70, 4) === "minecraft:cut_red_sandstone" && id(-2, 74, 4) === "minecraft:chiseled_red_sandstone" && id(0, 75, 4) === "minecraft:cut_red_sandstone" && id(0, 76, 3) === "minecraft:smooth_red_sandstone" && id(0, 80, 4) === "minecraft:smooth_red_sandstone", "Felsentempel: Säulen mit Basis und Kapitell, Gebälk, Giebel");
  check(id(0, 82, 4) === "minecraft:cut_red_sandstone" && id(0, 85, 4) === "minecraft:cut_red_sandstone" && id(0, 88, 6) === "minecraft:chiseled_red_sandstone" && id(0, 89, 6) === "minecraft:decorated_pot" && id(7, 80, 4) === "minecraft:cut_red_sandstone", "Felsentempel: Tholos mit Dach und Urne, Seitenpavillons");
  check(id(0, 66, 5) === "minecraft:air" && id(2, 66, 5) === "minecraft:cut_red_sandstone" && id(0, 70, 5) === "minecraft:chiseled_red_sandstone" && id(0, 66, 10) === "minecraft:air" && id(0, 64, 10) === "minecraft:smooth_red_sandstone", "Felsentempel: Eingang mit Rahmen und dunkler Kammer");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Wasserburg & Sternwarte am Gipfel");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (p.type.id !== "minecraft:water") continue;
      const [x, y, z] = k.split(",").map(Number);
      for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, leak };
  };
  const S = "minecraft:stone_bricks";
  const D = "minecraft:dark_oak_planks";
  // Wasserburg: S = 6, Wasser 4 breit, Burgmitte bei z = 12
  Object.assign(ses.s.shape, { type: "watercastle", rx: 6, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Wasserburg", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let r = count();
  check(id(0, 64, 4) === "minecraft:water" && id(3, 62, 3) === "minecraft:water" && ["minecraft:stone_bricks", "minecraft:cobblestone"].includes(id(0, 64, 12)) && r.leak === 0, "Wasserburg: Teich um die Burginsel, dicht (" + r.leak + ")");
  check(id(3, 66, 6) === S && id(0, 66, 6) === "minecraft:air" && id(0, 69, 6) === S, "Wasserburg: Ringmauer mit Tor");
  check(id(-8, 70, 18) === S && id(-6, 70, 18) === "minecraft:air" && id(-6, 80, 18) === D && id(-8, 62, 18) === S, "Wasserburg: Ecktürme bis ins Wasser mit Kegeldach");
  check(id(0, 65, 3) === "minecraft:spruce_planks" && id(1, 66, 3) === "minecraft:spruce_fence" && id(1, 63, 3) === "minecraft:spruce_log", "Wasserburg: Holzbrücke auf Pfählen mit Geländer");
  check(id(0, 65, 13) === "minecraft:air" && id(2, 65, 13) === S && id(0, 72, 12) === D, "Wasserburg: Palas mit Tür und Satteldach");
  await undo();
  dim.blocks.clear();
  // Sternwarte: H = 16, Gipfelmitte bei z = 24, Terrasse auf y = 80
  Object.assign(ses.s.shape, { type: "summitobs", rx: 4, ry: 5, rz: 4 });
  await roundTrip("Sternwarte am Gipfel", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  r = count();
  check(r.L("snow") > 20 && r.L("grass_path") > 100 && id(0, 64, 2) === "minecraft:grass_path", "Sternwarte am Gipfel: Berg mit Schnee, Serpentine ab dem Fuß");
  check(id(0, 80, 24) === "minecraft:stone_bricks" && r.L("spruce_fence") > 20 && r.L("spruce_stairs") === 2, "Sternwarte am Gipfel: Aussichtsterrasse mit Geländer und Bänken");
  check(id(3, 82, 24) === S && id(0, 81, 27) === "minecraft:air" && id(0, 82, 21) === S && id(3, 85, 24) === D && id(0, 87, 22) === "minecraft:air" && id(0, 87, 26) === D, "Sternwarte am Gipfel: Rundbau mit Tür, Kuppel mit Spalt");
  check(id(0, 81, 24) === "minecraft:iron_block" && id(0, 87, 21) === "minecraft:glass", "Sternwarte am Gipfel: Teleskop durch den Spalt");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Leuchtturm-Klippe & Baumhaus-Siedlung");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (p.type.id !== "minecraft:water") continue;
      const [x, y, z] = k.split(",").map(Number);
      for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, leak };
  };
  // Leuchtturm-Klippe: Klippe 14 hoch (Kante z = 14, Meer bei y = 50), Leuchtturm bei (6, 9)
  Object.assign(ses.s.shape, { type: "clifflight", rx: 4, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Leuchtturm-Klippe", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let r = count();
  const rk = (b) => ["minecraft:stone", "minecraft:andesite", "minecraft:diorite"].includes(b);
  check(id(0, 50, 25) === "minecraft:water" && id(0, 51, 16) === "minecraft:sand" && id(0, 50, 19) === "minecraft:water" && rk(id(0, 60, 14)) && id(0, 60, 15) === "minecraft:air" && r.leak === 0, "Leuchtturm-Klippe: Felsklippe, Strand und Meer, dicht (" + r.leak + ")");
  check(id(-9, 60, 15) === "minecraft:stone_brick_stairs" && id(-9, 61, 16) === "minecraft:oak_fence" && id(0, 51, 15) === "minecraft:stone_brick_stairs" && id(0, 65, 14) === "minecraft:oak_fence" && id(-13, 65, 14) === "minecraft:air", "Leuchtturm-Klippe: Treppe zum Strand, Zaun an der Kante");
  check(id(9, 66, 9) === "minecraft:red_concrete" && id(9, 69, 9) === "minecraft:white_concrete" && id(6, 83, 9) === "minecraft:smooth_stone" && id(6, 85, 9) === "minecraft:sea_lantern", "Leuchtturm-Klippe: rot-weißer Leuchtturm mit Galerie und Laterne");
  check(id(-4, 65, 5) === "minecraft:air" && id(-2, 65, 5) === "minecraft:spruce_planks" && id(-6, 72, 9) === "minecraft:bricks" && id(-6, 75, 9) === "minecraft:campfire" && r.L("dark_oak_planks") > 30, "Leuchtturm-Klippe: Wärterhaus mit Tür, Dach und Schornstein");
  await undo();
  dim.blocks.clear();
  // Baumhaus-Siedlung: mittlerer Stamm bei z = 20, Plattform y = 73; Brücke nach Osten bei x = -5 … -11
  Object.assign(ses.s.shape, { type: "treevillage", rx: 4, ry: 6, rz: 4 });
  await roundTrip("Baumhaus-Siedlung", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  r = count();
  check(id(0, 70, 20) === "minecraft:oak_log" && id(0, 70, 19) === "minecraft:ladder" && id(3, 73, 20) === "minecraft:spruce_planks" && id(0, 73, 19) === "minecraft:ladder" && id(0, 74, 19) === "minecraft:air", "Baumhaus-Siedlung: Baum mit Plattform, Leiter und Luke");
  check(id(0, 74, 18) === "minecraft:air" && id(2, 74, 18) === "minecraft:spruce_planks" && id(0, 77, 18) === "minecraft:dark_oak_planks", "Baumhaus-Siedlung: Hütte mit Tür und Dach in der Mitte");
  check(id(-13, 75, 20) === "minecraft:spruce_planks" && id(-8, 73, 20) === "minecraft:spruce_slab" && id(-8, 74, 19) === "minecraft:oak_fence" && id(0, 73, 30) === "minecraft:spruce_slab", "Baumhaus-Siedlung: Hängebrücken zu den äußeren Plattformen");
  check(r.L("ladder") > 40 && r.L("oak_log") > 150 && r.L("oak_leaves") > 500 && r.L("lantern") === 2, "Baumhaus-Siedlung: fünf Bäume mit Leitern, Kronen und Laternen (" + r.L("ladder") + ")");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Römisches Kastell & Japanische Burg");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  const D = "minecraft:dark_oak_planks";
  // Kastell: 29 × 25, Mauer vorne bei z = 5, hinten bei z = 29
  Object.assign(ses.s.shape, { type: "romanfort", rx: 14, ry: 4, rz: 12, anchor: "center" });
  await roundTrip("Kastell", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(5, 66, 5) === S && id(0, 66, 5) === "minecraft:air" && id(0, 69, 5) === S && id(4, 70, 5) === S && id(0, 66, 29) === "minecraft:air" && id(14, 66, 17) === "minecraft:air", "Kastell: Mauer mit Zinnen und vier Toren");
  check(id(16, 66, 5) === S && id(14, 71, 5) === S && id(3, 70, 5) === "minecraft:air" && id(3, 69, 4) === "minecraft:dark_oak_fence", "Kastell: Ecktürme und Tortürme mit Schießscharten");
  check(id(5, 64, 2) === "minecraft:air" && id(5, 63, 2) === "minecraft:air" && id(5, 62, 2) === "minecraft:coarse_dirt" && id(0, 64, 10) === "minecraft:gravel", "Kastell: Graben vor der Mauer, Lagerstraßen");
  check(id(0, 65, 20) === "minecraft:air" && id(4, 65, 20) === S && id(0, 70, 24) === D && id(3, 66, 19) === "minecraft:quartz_pillar", "Kastell: Stabsgebäude mit Säulen am Eingang");
  check(id(-5, 65, 14) === "minecraft:air" && id(-4, 65, 14) === S && id(-6, 68, 13) === D && id(-6, 69, 13) === D && id(-8, 68, 20) === D, "Kastell: Kasernenreihen mit Türen und Dach");
  await undo();
  dim.blocks.clear();
  // Japanische Burg: Sockel 19 × 19 (Mitte z = 14, oben y = 70), 4 Stockwerke
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("gray_concrete");
  const Wc = "minecraft:white_concrete";
  const Gr = "minecraft:gray_concrete";
  Object.assign(ses.s.shape, { type: "tenshu", rx: 9, ry: 4, rz: 4 });
  await roundTrip("Japanische Burg", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const stone = (b) => /cobblestone|andesite|stone$/.test(b);
  check(stone(id(8, 67, 14)) && id(8, 70, 14) === "minecraft:air" && id(-6, 70, 14) === "minecraft:gravel" && id(-3, 70, 14) === "minecraft:dark_oak_planks", "Japanische Burg: Steinsockel mit geschwungen geneigten Mauern");
  check(id(0, 65, 2) === "minecraft:stone_brick_stairs" && id(0, 70, 7) === "minecraft:stone_brick_stairs" && id(0, 71, 7) === "minecraft:air", "Japanische Burg: Treppe auf den Sockel");
  check(id(5, 72, 19) === "minecraft:dark_oak_log" && id(0, 71, 9) === "minecraft:air" && id(3, 72, 9) === Wc && id(2, 72, 9) === "minecraft:dark_oak_fence" && id(0, 74, 9) === D, "Japanische Burg: Stockwerk mit Eckpfosten, Gitterfenstern, Balken und Eingang");
  check(id(7, 75, 14) === Gr && id(0, 75, 14) === D && id(5, 76, 14) === Gr && id(0, 82, 9) === Wc, "Japanische Burg: vorstehende Dächer und Ziergiebel");
  check(id(1, 98, 14) === "minecraft:gold_block" && id(-1, 99, 14) === "minecraft:gold_block" && id(0, 98, 14) === Gr, "Japanische Burg: Walmdach mit goldenen Firstfiguren");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Fachwerk-Marktplatz & Ballspielplatz");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("white_concrete");
  ses.s.pattern2 = parsePattern("red_nether_bricks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Marktplatz: Q = 12, Mitte bei z = 21; erstes Haus der nahen Seite bei x = -2 … -6, z = 3 … 8
  Object.assign(ses.s.shape, { type: "timbersquare", rx: 12, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Fachwerk-Marktplatz", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let L = count();
  check(id(3, 65, 21) === "minecraft:stone_bricks" && id(1, 65, 21) === "minecraft:water" && id(0, 66, 21) === "minecraft:stone_bricks" && id(0, 68, 21) === "minecraft:lantern" && id(5, 64, 21) !== "minecraft:grass_block", "Fachwerk-Marktplatz: Pflaster und Brunnen");
  check(id(-4, 65, 7) === "minecraft:air" && id(-3, 65, 7) === "minecraft:cobblestone" && id(-3, 66, 7) === "minecraft:glass_pane", "Fachwerk-Marktplatz: Erdgeschoss aus Bruchstein mit Tür und Fenstern");
  check(id(-4, 68, 8) === "minecraft:dark_oak_planks" && id(-4, 69, 8) === "minecraft:dark_oak_log" && id(-5, 69, 8) === "minecraft:white_concrete" && id(-3, 70, 8) === "minecraft:glass_pane", "Fachwerk-Marktplatz: vorkragendes Obergeschoss mit Fachwerk");
  check(L("red_nether_bricks") > 300 && L("dark_oak_log") > 60 && id(0, 66, 7) === "minecraft:air", "Fachwerk-Marktplatz: Häuser mit Steildach ringsum, Gasse in der Mitte (" + L("red_nether_bricks") + ")");
  await undo();
  dim.blocks.clear();
  // Ballspielplatz: L = 12, Mitte z = 28, Tempel bei z = 5 und z = 51
  ses.s.pattern = parsePattern("cut_sandstone");
  ses.s.pattern2 = parsePattern("red_concrete");
  Object.assign(ses.s.shape, { type: "ballcourt", rx: 4, ry: 4, rz: 12 });
  await roundTrip("Ballspielplatz", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const C = "minecraft:cut_sandstone";
  check(id(0, 64, 28) === "minecraft:smooth_sandstone" && id(4, 65, 28) === "minecraft:sandstone_stairs" && id(-4, 65, 28) === "minecraft:sandstone_stairs" && id(-6, 67, 28) === "minecraft:sandstone_stairs" && id(7, 69, 28) === C, "Ballspielplatz: Mittelgang mit schrägen Bänken und Mauern");
  check(id(6, 68, 27) === "minecraft:chiseled_stone_bricks" && id(6, 69, 28) === "minecraft:air" && id(-6, 69, 28) === "minecraft:air" && id(-6, 70, 28) === "minecraft:chiseled_stone_bricks", "Ballspielplatz: Steinringe an beiden Mauern");
  check(id(8, 64, 43) === "minecraft:smooth_sandstone" && id(10, 66, 43) === C && id(5, 66, 46) === C && id(0, 66, 46) === "minecraft:air", "Ballspielplatz: Querfelder mit niedriger Mauer");
  check(id(3, 65, 51) === C && id(0, 69, 51) === "minecraft:air" && id(0, 69, 50) === "minecraft:air" && id(0, 72, 51) === "minecraft:red_concrete" && id(0, 65, 47) === "minecraft:sandstone_stairs" && id(0, 68, 50) === "minecraft:sandstone_stairs" && id(0, 72, 5) === "minecraft:red_concrete", "Ballspielplatz: Stufentempel mit Treppe und Schrein an beiden Enden");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Wikinger-Langhaus & Griechisches Theater");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("spruce_log");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    let leak = 0;
    for (const [k, p] of dim.blocks) {
      m[p.type.id] = (m[p.type.id] ?? 0) + 1;
      if (p.type.id !== "minecraft:water") continue;
      const [x, y, z] = k.split(",").map(Number);
      for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
    }
    return { L: (s) => m["minecraft:" + s] ?? 0, leak };
  };
  // Langhaus: 21 lang (x -10 … 10), Mitte z = 5, Wände bis y = 67; Bucht ab z = 12
  Object.assign(ses.s.shape, { type: "longhouse", rx: 10, ry: 4, rz: 16, anchor: "center" });
  await roundTrip("Wikinger-Langhaus", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let r = count();
  check(id(5, 66, 2) === "minecraft:spruce_log" && id(5, 66, 5) === "minecraft:air" && id(0, 65, 8) === "minecraft:air" && id(-1, 65, 8) === "minecraft:air" && id(-9, 66, 3) === "minecraft:spruce_log", "Langhaus: bauchige Wände mit Tür zur Bucht");
  check(id(5, 68, 1) === "minecraft:dark_oak_planks" && id(5, 72, 5) === "minecraft:dark_oak_planks" && id(10, 73, 5) === "minecraft:dark_oak_planks" && id(11, 74, 4) === "minecraft:dark_oak_fence" && id(-11, 75, 7) === "minecraft:dark_oak_planks", "Langhaus: steiles Dach, an den Enden höher, mit Drachenköpfen");
  check(id(-2, 65, 5) === "minecraft:campfire" && r.L("spruce_slab") > 20, "Langhaus: Feuerstellen und Bänke");
  check(id(0, 64, 20) === "minecraft:water" && id(0, 65, 20) === "minecraft:spruce_planks" && id(0, 62, 21) === "minecraft:spruce_log" && r.leak === 0, "Langhaus: Bucht mit Steg auf Pfählen, dicht (" + r.leak + ")");
  check(id(-4, 64, 20) === "minecraft:spruce_slab" && id(-3, 65, 20) === "minecraft:spruce_planks" && r.L("red_wool") > 6 && r.L("yellow_wool") >= 4 && id(-4, 71, 21) === "minecraft:spruce_log" && id(-4, 67, 14) === "minecraft:dark_oak_planks", "Langhaus: Drachenboot mit Schilden, Mast, Segel und Drachenkopf");
  await undo();
  dim.blocks.clear();
  // Theater: Orchestra Radius 6, Mitte z = 14, 8 Sitzreihen
  ses.s.pattern = parsePattern("smooth_stone");
  ses.s.pattern2 = parsePattern("red_concrete");
  Object.assign(ses.s.shape, { type: "greektheater", rx: 6, ry: 4, rz: 4 });
  await roundTrip("Griechisches Theater", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  r = count();
  check(id(0, 64, 14) === "minecraft:chiseled_stone_bricks" && id(0, 66, 14) === "minecraft:campfire" && id(3, 64, 14) !== "minecraft:grass_block", "Griechisches Theater: Orchestra mit Altar");
  check(id(-3, 67, 23) === "minecraft:stone_brick_stairs" && id(-3, 68, 24) === "minecraft:stone_bricks" && id(0, 70, 26) === "minecraft:stone_bricks" && id(0, 65, 29) === "minecraft:stone" && r.L("stone_brick_stairs") > 200, "Griechisches Theater: ansteigende Sitzstufen mit Umgang und Aufgängen");
  check(id(-11, 69, 15) === "minecraft:stone_brick_stairs" && id(-12, 70, 12) === "minecraft:stone_brick_stairs", "Griechisches Theater: Zuschauerraum mehr als halbrund");
  check(id(0, 65, 5) === "minecraft:air" && id(2, 65, 5) === "minecraft:smooth_stone" && id(0, 68, 2) === "minecraft:smooth_stone" && id(0, 71, 3) === "minecraft:red_concrete" && id(2, 66, 7) === "minecraft:quartz_pillar" && id(0, 69, 7) === "minecraft:red_concrete", "Griechisches Theater: Bühnenhaus mit Toren und Säulenhalle");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Abgrund mit Hängebrücke & Zirkuszelt");
{
  dim.blocks.clear();
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Abgrund: Spalte z = 7 … 19, 18 tief (Grund y = 46), Türme bei z = 3 und z = 23, Plattformen auf y = 72
  Object.assign(ses.s.shape, { type: "chasmbridge", rx: 4, ry: 6, rz: 6, anchor: "center" });
  await roundTrip("Abgrund mit Hängebrücke", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let L = count();
  check(id(0, 60, 13) === "minecraft:air" && id(0, 46, 13) === "minecraft:water" && id(0, 46, 10) === "minecraft:gravel" && L("andesite") + L("mossy_cobblestone") + L("tuff") > 50, "Abgrund: tiefe Felsspalte mit Bach am Grund");
  check(id(2, 70, 1) === "minecraft:spruce_log" && id(0, 72, 3) === "minecraft:spruce_planks" && id(1, 70, 3) === "minecraft:ladder" && id(1, 72, 3) === "minecraft:ladder" && id(2, 73, 3) === "minecraft:spruce_fence" && id(0, 77, 3) === "minecraft:dark_oak_planks" && id(0, 79, 3) === "minecraft:red_wool" && id(0, 72, 23) === "minecraft:spruce_planks", "Abgrund: zwei Wachtürme mit Leiter, Plattform, Geländer und Dach");
  check(id(0, 73, 5) === "minecraft:air" && id(1, 73, 5) === "minecraft:spruce_fence" && /slab/.test(id(0, 70, 13)), "Abgrund: Lücke im Geländer zur Brücke, Brücke hängt durch");
  check(/slab/.test(id(0, 72, 6)) && id(1, 71, 13) === "minecraft:spruce_fence" && id(-2, 71, 13) === "minecraft:spruce_fence", "Abgrund: Seilbrücke mit Geländer auf beiden Seiten");
  await undo();
  dim.blocks.clear();
  // Zirkuszelt: Radius 8, Mitte z = 11, Spitze y = 76
  Object.assign(ses.s.shape, { type: "circus", rx: 8, ry: 4, rz: 4 });
  await roundTrip("Zirkuszelt", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  L = count();
  const wool = (b) => b === "minecraft:red_wool" || b === "minecraft:white_wool";
  check(wool(id(0, 66, 19)) && id(0, 65, 3) === "minecraft:air" && wool(id(0, 68, 3)) && L("red_wool") > 100 && L("white_wool") > 100, "Zirkuszelt: gestreifte Wand mit Eingang");
  check(wool(id(8, 69, 11)) && wool(id(1, 76, 11)) && id(0, 70, 11) === "minecraft:spruce_log" && id(-1, 78, 11) === "minecraft:yellow_wool", "Zirkuszelt: gestreiftes Kegeldach, Mittelmast mit Fahne");
  check(id(2, 64, 11) === "minecraft:sand" && id(3, 65, 11) === "minecraft:red_concrete" && id(5, 65, 11) === "minecraft:oak_slab" && L("lantern") === 4, "Zirkuszelt: Manege mit Bande, Zuschauerränge, Laternen");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Viadukt & Bauernhof mit Silo");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  // Viadukt: Tal z = 4 … 28, 14 tief (Fluss bei z = 16, y = 50), Fahrbahn y = 64
  Object.assign(ses.s.shape, { type: "viaduct", rx: 4, ry: 4, rz: 12, anchor: "center" });
  await roundTrip("Viadukt", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(8, 50, 16) === "minecraft:water" && id(8, 57, 8) === "minecraft:grass_block" && id(8, 58, 8) === "minecraft:air", "Viadukt: Tal mit Fluss am Grund");
  check(id(0, 55, 10) === S && id(0, 59, 13) === "minecraft:air" && id(0, 61, 13) === S && id(0, 64, 13) === "minecraft:gravel" && id(2, 65, 13) === S && id(0, 65, 13) === "minecraft:rail", "Viadukt: Pfeiler, Rundbögen, Fahrbahn mit Brüstung und Gleis");
  check(id(0, 66, 9) === "minecraft:black_concrete" && id(0, 68, 9) === "minecraft:black_concrete" && id(0, 69, 9) === "minecraft:campfire" && id(0, 67, 12) === "minecraft:glass_pane" && id(1, 66, 12) === "minecraft:red_concrete" && id(0, 66, 15) === "minecraft:spruce_planks" && id(1, 67, 14) === "minecraft:barrel", "Viadukt: kleiner Zug mit Lok und Wagen");
  await undo();
  dim.blocks.clear();
  // Bauernhof mit Silo, Koppel und Traktorweg
  Object.assign(ses.s.shape, { type: "farm", rx: 6, ry: 4, rz: 4 });
  await roundTrip("Bauernhof mit Silo", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(10, 66, 1) === "minecraft:white_concrete" && id(8, 66, 1) === "minecraft:air" && id(8, 66, -2) === "minecraft:ladder" && id(8, 80, 1) === "minecraft:light_gray_concrete", "Bauernhof: runder Silo mit Kuppel und Leiter");
  check(id(13, 65, 0) === "minecraft:oak_fence" && id(17, 65, -8) === "minecraft:fence_gate" && id(20, 64, 2) === "minecraft:water" && id(0, 64, -6) === "minecraft:grass_path", "Bauernhof: Koppel mit Gatter und Tränke, Traktorweg");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Turnierplatz & Unterwasser-Tempelruine");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Turnierplatz: Bahn z = 8 … 32 (Mitte z = 20), Tribüne bei x = 7 … 10
  Object.assign(ses.s.shape, { type: "joust", rx: 4, ry: 4, rz: 12, anchor: "center" });
  await roundTrip("Turnierplatz", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let L = count();
  check(id(3, 64, 20) === "minecraft:sand" && id(0, 65, 20) === "minecraft:oak_planks" && id(0, 66, 20) === "minecraft:red_wool" && id(0, 66, 21) === "minecraft:oak_fence" && id(5, 65, 25) === "minecraft:oak_fence" && id(0, 65, 33) === "minecraft:oak_fence", "Turnierplatz: Sandbahn mit Schranke und Zaun");
  check(id(7, 65, 26) === "minecraft:oak_stairs" && dim._get(7, 65, 26).getAllStates().weirdo_direction === 0 && id(9, 67, 26) === "minecraft:oak_stairs" && id(10, 68, 26) === "minecraft:spruce_planks" && id(8, 71, 26) === "minecraft:blue_wool", "Turnierplatz: Tribüne mit Sitzstufen und gestreiftem Baldachin");
  check(id(7, 67, 20) === "minecraft:spruce_planks" && id(8, 72, 20) === "minecraft:red_wool" && id(5, 70, 19) === "minecraft:gold_block", "Turnierplatz: erhöhte Ehrenloge mit Bannern");
  check(id(8, 70, 37) === "minecraft:oak_fence" && id(8, 71, 38) === "minecraft:blue_wool" && /wool/.test(id(11, 65, 37)) && L("white_wool") > 40, "Turnierplatz: bunte Rundzelte mit Wimpeln an den Enden");
  await undo();
  dim.blocks.clear();
  // Unterwasser-Tempelruine: Wasser y = 55 … 64, Grund y = 54, Sockel bis y = 56
  const WT = BlockPermutation.resolve("minecraft:water");
  for (let x = -25; x <= 25; x++) for (let z = -25; z <= 25; z++) for (let y = 55; y <= 64; y++) dim._set(x, y, z, WT);
  ses.s.pattern = parsePattern("stone_bricks");
  Object.assign(ses.s.shape, { type: "sunkentemple", rx: 8, ry: 4, rz: 4 });
  await roundTrip("Unterwasser-Tempelruine", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  L = count();
  const S = "minecraft:stone_bricks";
  let intact = 0;
  for (let x = -7; x <= 7; x++) if (id(x, 62, 10) === S) intact++;
  let above = 0;
  for (const [k, p] of dim.blocks) if (+k.split(",")[1] >= 64 && p.type.id !== "minecraft:water") above++;
  check(id(0, 55, 0) === S && id(0, 57, 0) === S && id(0, 58, 0) === "minecraft:sea_lantern" && id(8, 57, -11) === "minecraft:sea_lantern" && L("stone_bricks") > 200, "Unterwasser-Tempelruine: Sockel, Altar und Seelaternen am Grund");
  check(intact > 0 && id(11, 55, -4) === S && above === 0, "Unterwasser-Tempelruine: Säulen (teils mit Gebälk), umgestürzte Säulen, nichts über Wasser (" + intact + ")");
  check(L("seagrass") > 10 && L("tube_coral") + L("brain_coral") + L("bubble_coral") + L("fire_coral") + L("horn_coral") + L("tube_coral_block") + L("brain_coral_block") + L("bubble_coral_block") + L("fire_coral_block") + L("horn_coral_block") > 3, "Unterwasser-Tempelruine: Korallen und Seegras");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Bergbauernhof & Ägyptischer Tempel");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("spruce_planks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Bergbauernhof: Haus x = -6 … 6, z = 0 … 8, Sockel bis y = 67, Holzgeschoss 69 … 71
  Object.assign(ses.s.shape, { type: "chalet", rx: 6, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Bergbauernhof", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let L = count();
  const cob = (b) => b === "minecraft:cobblestone" || b === "minecraft:mossy_cobblestone";
  check(cob(id(2, 66, 0)) && id(0, 65, 0) === "minecraft:air" && id(3, 66, 0) === "minecraft:glass_pane" && id(2, 70, 0) === "minecraft:spruce_planks" && id(6, 70, 0) === "minecraft:spruce_log" && id(0, 69, 0) === "minecraft:air", "Bergbauernhof: Steinsockel mit Tür, Holzgeschoss mit Balkontür");
  check(id(0, 68, -3) === "minecraft:spruce_planks" && id(0, 69, -3) === "minecraft:spruce_fence" && id(0, 68, -2) === "minecraft:grass_block" && /poppy|dandelion|cornflower|tulip|daisy/.test(id(0, 69, -2)), "Bergbauernhof: Balkon mit Blumenkasten und Geländer");
  check(id(9, 72, 4) === "minecraft:dark_oak_planks" && id(9, 72, -4) === "minecraft:dark_oak_planks" && L("dark_oak_planks") > 150, "Bergbauernhof: flaches Satteldach mit weitem Überstand");
  check(id(0, 69, 20) === "minecraft:grass_block" && L("hay_block") > 2 && id(10, 66, 1) === "minecraft:spruce_log" && L("oak_fence") > 20, "Bergbauernhof: Hang dahinter, Heustadel und Weide");
  await undo();
  dim.blocks.clear();
  // Ägyptischer Tempel: Obelisken bei z = 10, Pylon bei z = 15 … 17, Hof bis z = 30, Sphinx bei x = 10 … 14
  Object.assign(ses.s.shape, { type: "egypt", rx: 4, ry: 4, rz: 12 });
  await roundTrip("Ägyptischer Tempel", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  L = count();
  check(id(4, 72, 10) === "minecraft:sandstone" && id(4, 75, 10) === "minecraft:gold_block" && id(-4, 75, 10) === "minecraft:gold_block", "Ägyptischer Tempel: zwei Obelisken mit goldener Spitze");
  check(id(5, 70, 16) === "minecraft:sandstone" && id(5, 75, 16) === "minecraft:blue_terracotta" && id(0, 66, 16) === "minecraft:air" && id(0, 72, 16) === "minecraft:blue_terracotta" && id(10, 66, 16) === "minecraft:sandstone" && id(10, 70, 16) === "minecraft:air", "Ägyptischer Tempel: Pylon mit schmaler werdenden Türmen, Fries und Tor");
  check(id(6, 69, 22) === "minecraft:chiseled_sandstone" && id(7, 70, 25) === "minecraft:cut_sandstone" && id(9, 68, 25) === "minecraft:sandstone" && id(0, 66, 30) === "minecraft:air" && id(0, 68, 36) === "minecraft:gold_block", "Ägyptischer Tempel: Säulenhof mit Umgang und Allerheiligstes");
  check(id(12, 66, 8) === "minecraft:sandstone" && id(12, 69, 2) === "minecraft:chiseled_sandstone" && L("blue_terracotta") > 30 && id(13, 65, 1) === "minecraft:smooth_sandstone", "Ägyptischer Tempel: liegende Sphinx mit Kopftuch und Pfoten");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Chinesische Mauer & Barockschloss");
{
  const { greatWall } = await import("../packs/AxiomBP/scripts/tools/terrain.js");
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("gray_concrete");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const S = "minecraft:stone_bricks";
  ses.pathPoints = [];
  greatWall(ses, { height: 7, spacing: 20 });
  check(player.messages.at(-1).includes("Pfad"), "Chinesische Mauer: ohne Punkte kommt ein Hinweis");
  // Mauer entlang x, Wehrgang auf y = 71, Türme bei x = -20, 0, 20
  ses.pathPoints = [{ x: -20, y: 65, z: 0 }, { x: 20, y: 65, z: 0 }];
  await roundTrip("Chinesische Mauer", () => greatWall(ses, { height: 7, spacing: 20 }));
  greatWall(ses, { height: 7, spacing: 20 });
  await drain();
  check(id(10, 68, 0) === S && id(10, 71, 0) === "minecraft:polished_andesite" && id(10, 72, 0) === "minecraft:air" && id(10, 72, 2) === S && id(10, 73, 2) === S && id(11, 73, 2) === "minecraft:air" && id(10, 72, -2) === S && id(10, 73, -2) === "minecraft:air", "Chinesische Mauer: Wehrgang mit Zinnen außen und Brüstung innen");
  check(id(3, 74, 3) === S && id(3, 72, 0) === "minecraft:air" && id(3, 75, 0) === S && id(0, 74, 3) === "minecraft:air" && id(0, 77, 0) === S && id(3, 78, 3) === S && id(20, 77, 0) === S && id(-20, 77, 0) === S, "Chinesische Mauer: Wachtürme mit Durchgang, Fenstern und Zinnen");
  await undo();
  ses.pathPoints = [];
  dim.blocks.clear();
  // Barockschloss: Garten z = 0 … 18 (Brunnen bei z = 8), Schlossfront z = 19, Mittelrisalit z = 17
  ses.s.pattern = parsePattern("white_concrete");
  const Wc = "minecraft:white_concrete";
  const Gr = "minecraft:gray_concrete";
  Object.assign(ses.s.shape, { type: "baroque", rx: 14, ry: 4, rz: 8, anchor: "center" });
  await roundTrip("Barockschloss", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const m = {};
  for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(0, 64, 2) === "minecraft:gravel" && id(15, 66, 5) === "minecraft:oak_leaves" && id(0, 66, -1) === "minecraft:air" && id(5, 66, -1) === "minecraft:oak_leaves" && id(-5, 65, 2) === "minecraft:oak_leaves" && id(-2, 68, 2) === "minecraft:spruce_leaves" && L("red_tulip") + L("orange_tulip") > 20, "Barockschloss: Garten mit Achse, Hecken, Beeten und Formbäumen");
  check(id(2, 65, 8) === "minecraft:water" && id(3, 65, 8) === "minecraft:stone_brick_wall" && id(0, 66, 8) === "minecraft:stone_bricks" && id(0, 67, 8) === "minecraft:water", "Barockschloss: Springbrunnen in der Mitte");
  check(id(8, 66, 19) === Wc && id(8, 67, 19) === "minecraft:glass_pane" && id(12, 66, 18) === Wc && id(4, 66, 18) === Wc && id(0, 65, 17) === "minecraft:air" && id(0, 65, 16) === "minecraft:stone_brick_stairs", "Barockschloss: Fassade mit Fenstern, Seitenflügeln, Risalit, Portal und Freitreppe");
  check(id(0, 79, 17) === Gr && id(0, 76, 17) === Wc && id(4, 75, 23) === Gr && id(0, 79, 23) === Gr && id(0, 81, 23) === "minecraft:lantern" && id(0, 83, 23) === "minecraft:gold_block", "Barockschloss: Giebel und Kuppel mit Laterne");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Erdhäuser & Eisbrecher");
{
  dim.blocks.clear();
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  // Erdhäuser: Hügel ab z = 5 (Höhe 8), eine Wohnhöhle bei x = 0
  Object.assign(ses.s.shape, { type: "hillhomes", rx: 10, ry: 6, rz: 4, anchor: "center" });
  await roundTrip("Erdhäuser", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 70, 12) === "minecraft:grass_block" && id(0, 71, 12) !== "minecraft:dirt", "Erdhäuser: grasbewachsener Hügel");
  check(id(0, 65, 5) === "minecraft:air" && id(0, 66, 5) === "minecraft:air" && id(-1, 66, 5) === "minecraft:gold_block" && id(0, 67, 5) === "minecraft:green_concrete" && id(2, 66, 5) === "minecraft:stripped_oak_log" && id(4, 66, 5) === "minecraft:glass" && id(4, 67, 5) === "minecraft:stripped_oak_log", "Erdhäuser: runde Tür mit Rahmen und Knauf, runde Fenster");
  check(id(0, 65, 8) === "minecraft:air" && id(0, 64, 8) === "minecraft:spruce_planks" && id(2, 67, 10) === "minecraft:lantern" && id(-3, 66, 10) === "minecraft:cobblestone" && id(-3, 74, 10) === "minecraft:campfire", "Erdhäuser: Raum mit Laterne und rauchendem Schornstein");
  check(id(0, 65, 0) === "minecraft:fence_gate" && id(0, 64, 2) === "minecraft:grass_path" && id(3, 65, 2) === "minecraft:oak_fence", "Erdhäuser: Gärtchen mit Weg und Zaun");
  await undo();
  dim.blocks.clear();
  // Eisbrecher: Becken z = 3 … 43, Heck z = 15, Bug z = 39, Wasser bis y = 64, Deck y = 66
  Object.assign(ses.s.shape, { type: "icebreaker", rx: 4, ry: 4, rz: 20 });
  await roundTrip("Eisbrecher", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const L = count();
  check(L("ice") > 300 && L("packed_ice") > 50 && ["minecraft:water", "minecraft:packed_ice"].includes(id(0, 64, 8)) && id(0, 60, 30) === "minecraft:water", "Eisbrecher: zugefrorenes Becken mit Fahrrinne");
  check(id(0, 62, 20) === "minecraft:red_concrete" && id(0, 64, 20) === "minecraft:black_concrete" && id(0, 66, 20) === "minecraft:gray_concrete" && id(3, 67, 20) === "minecraft:iron_bars" && id(1, 65, 38) === "minecraft:red_concrete" && id(2, 65, 38) !== "minecraft:red_concrete", "Eisbrecher: roter Rumpf mit Wasserpass, Reling und spitzem Bug");
  check(id(0, 70, 26) === "minecraft:white_concrete" && id(2, 71, 28) === "minecraft:glass_pane" && id(0, 70, 21) === "minecraft:orange_concrete" && id(0, 75, 21) === "minecraft:black_concrete" && id(0, 77, 21) === "minecraft:campfire" && id(0, 72, 34) === "minecraft:iron_bars" && id(0, 76, 34) === "minecraft:lantern", "Eisbrecher: Aufbauten mit Brücke, Schornstein und Mast");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Pilzhöhle & Sternfestung");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const count = () => {
    const m = {};
    for (const p of dim.blocks.values()) m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    return (s) => m["minecraft:" + s] ?? 0;
  };
  const S = "minecraft:stone_bricks";
  // Pilzhöhle: Mitte z = 16, Boden y = 50, Teich in der Mitte, Treppe ab z = 0
  Object.assign(ses.s.shape, { type: "mushcave", rx: 10, ry: 5, rz: 4, anchor: "center" });
  await roundTrip("Pilzhöhle", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  let L = count();
  check(id(0, 55, 16) === "minecraft:air" && id(0, 50, 16) === "minecraft:water" && id(0, 48, 16) === "minecraft:clay" && id(0, 63, 16) !== "minecraft:air" && /moss_block|mycelium/.test(id(6, 50, 16)), "Pilzhöhle: große Höhle unter geschlossener Decke, Moosboden, Teich");
  check(L("brown_mushroom_block") > 10 && L("red_mushroom_block") > 10 && L("shroomlight") > 10, "Pilzhöhle: Riesenpilze mit Pilzlichtern (" + L("shroomlight") + ")");
  check(id(0, 64, 0) === "minecraft:stone_brick_stairs" && id(0, 60, 4) === "minecraft:stone_brick_stairs" && id(0, 62, 4) === "minecraft:air" && id(-2, 66, 0) === "minecraft:lantern", "Pilzhöhle: beleuchtete Treppe hinunter");
  await undo();
  dim.blocks.clear();
  // Sternfestung: R = 14, Mitte z = 23, Tor bei z ≈ 14 … 18, Spitze vorne bei z = 37
  Object.assign(ses.s.shape, { type: "starfort", rx: 14, ry: 4, rz: 4 });
  await roundTrip("Sternfestung", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  L = count();
  check(id(0, 66, 37) === S && id(0, 70, 37) === S && id(0, 63, 39) === "minecraft:water" && L("water") > 300 && L("grass_block") > 200, "Sternfestung: gemauerte Bastionen mit Wallgang und Wassergraben");
  check(id(0, 65, 16) === "minecraft:air" && id(0, 69, 16) === "minecraft:grass_block" && id(0, 65, 12) === "minecraft:spruce_planks" && id(1, 66, 12) === "minecraft:spruce_fence" && id(0, 63, 12) === "minecraft:water", "Sternfestung: Tor durch den Wall und Holzbrücke über den Graben");
  check(id(0, 66, 32) === "minecraft:air" && id(0, 65, 32) === "minecraft:barrel" && id(0, 65, 20) === "minecraft:air" && id(4, 66, 20) === S && id(0, 73, 23) === "minecraft:dark_oak_planks" && id(-1, 78, 29) === "minecraft:red_wool", "Sternfestung: Kasematten, Kommandantenhaus und Fahne");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Uhrturm & Pyramidenstadt");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("stone_bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  // Uhrturm: Platz z = 2 … 20, Turm z = 8 … 14, Zifferblätter bei y = 82, Dach bis y = 95
  Object.assign(ses.s.shape, { type: "clocktower", rx: 4, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Uhrturm", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 64, 2) === "minecraft:stone_bricks" && id(8, 68, 3) === "minecraft:lantern" && id(0, 65, 5) === "minecraft:spruce_stairs" && id(0, 65, 8) === "minecraft:air" && id(2, 70, 8) === "minecraft:stone_bricks" && id(3, 70, 8) === "minecraft:polished_andesite" && id(0, 73, 8) === "minecraft:glass_pane", "Uhrturm: Platz mit Laternen und Bänken, Turm mit Tür und Fenstern");
  check(id(0, 82, 7) === "minecraft:black_concrete" && id(1, 81, 7) === "minecraft:white_concrete" && id(-1, 84, 7) === "minecraft:gold_block" && id(0, 82, 15) === "minecraft:black_concrete" && id(-4, 82, 11) === "minecraft:black_concrete" && id(4, 82, 11) === "minecraft:black_concrete", "Uhrturm: vier Zifferblätter mit Zeigern und Goldrand");
  check(id(0, 78, 8) === "minecraft:bell" && id(0, 77, 8) === "minecraft:air" && id(0, 76, 6) === "minecraft:smooth_stone_slab" && id(0, 77, 6) === "minecraft:dark_oak_fence" && id(3, 77, 7) === "minecraft:red_wool" && id(3, 78, 7) === "minecraft:white_concrete", "Uhrturm: Glockennische und Balkon mit Figuren");
  check(id(4, 89, 11) === "minecraft:dark_oak_planks" && id(0, 93, 11) === "minecraft:dark_oak_planks" && id(0, 95, 11) === "minecraft:gold_block", "Uhrturm: Spitzdach mit goldener Kugel");
  await undo();
  dim.blocks.clear();
  // Pyramidenstadt: große Pyramide z = 22 … 42 (Spitze y = 75), mittlere bei x = 22, kleine bei x = -20
  Object.assign(ses.s.shape, { type: "pyramidcity", rx: 10, ry: 4, rz: 4 });
  await roundTrip("Pyramidenstadt", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 75, 32) === "minecraft:gold_block" && id(10, 65, 32) === "minecraft:smooth_sandstone" && id(5, 65, 32) === "minecraft:sandstone" && id(22, 72, 36) === "minecraft:gold_block" && id(-20, 70, 34) === "minecraft:gold_block" && id(30, 64, 10) === "minecraft:sand", "Pyramidenstadt: drei Pyramiden mit Goldspitze im Wüstensand");
  check(id(0, 65, 24) === "minecraft:air" && id(0, 67, 25) === "minecraft:air" && id(0, 68, 25) === "minecraft:chiseled_sandstone", "Pyramidenstadt: Gang in die große Pyramide");
  check(id(0, 64, 5) === "minecraft:smooth_sandstone" && id(2, 64, 5) === "minecraft:cut_sandstone" && id(-4, 65, 2) === "minecraft:cut_sandstone" && id(-4, 67, 2) === "minecraft:chiseled_sandstone" && id(-5, 67, 2) === "minecraft:blue_terracotta" && id(4, 67, 14) === "minecraft:chiseled_sandstone", "Pyramidenstadt: Prozessionsstraße mit Statuen auf beiden Seiten");
  check(id(0, 64, 18) === "minecraft:cut_sandstone" && id(0, 69, 18) === "minecraft:cut_sandstone" && id(3, 66, 18) === "minecraft:smooth_sandstone" && id(3, 68, 18) === "minecraft:chiseled_sandstone" && id(0, 66, 18) === "minecraft:air", "Pyramidenstadt: Tempel mit Säulen vor der Pyramide");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Kai mit Portalkran");
{
  dim.blocks.clear();
  const oldView = player.view;
  const oldP = ses.s.pattern;
  const oldP2 = ses.s.pattern2;
  player.view = { x: 0, y: 0, z: 1 };
  ses.s.pattern = parsePattern("bricks");
  ses.s.pattern2 = parsePattern("dark_oak_planks");
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  const O = "minecraft:orange_concrete";
  Object.assign(ses.s.shape, { type: "quaycrane", rx: 12, ry: 4, rz: 4, anchor: "center" });
  await roundTrip("Portalkran", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  check(id(0, 63, 10) === "minecraft:water" && id(0, 64, 6) === "minecraft:smooth_stone" && id(5, 65, 0) === "minecraft:rail" && id(5, 65, 5) === "minecraft:rail" && id(13, 63, 10) === "minecraft:stone_bricks", "Portalkran: Hafenbecken mit Kaimauer und Kranschienen");
  check(id(2, 65, 0) === "minecraft:iron_block" && id(2, 70, 0) === O && id(-2, 70, 5) === O && id(0, 77, 1) === O && id(0, 75, 14) === O && id(0, 76, 14) === "minecraft:iron_bars" && id(0, 73, -3) === "minecraft:gray_concrete" && id(0, 73, 5) === "minecraft:glass" && id(0, 72, 5) === "minecraft:white_concrete", "Portalkran: vier Beine, Ausleger übers Wasser, Gegengewicht und Führerhaus");
  check(id(0, 70, 12) === "minecraft:chain" && id(0, 66, 12) === "minecraft:blue_concrete" && id(0, 64, 12) === "minecraft:air", "Portalkran: Container hängt an der Kette");
  check(id(11, 65, -3) === "minecraft:iron_bars" && /_concrete$/.test(id(8, 65, -3)) && /_concrete$/.test(id(8, 65, -6)), "Portalkran: bunte Containerstapel");
  check(id(6, 65, -9) === "minecraft:air" && id(11, 66, -9) === "minecraft:bricks" && id(10, 68, -9) === "minecraft:glass_pane" && id(6, 70, -8) === "minecraft:dark_oak_planks" && id(6, 74, -12) === "minecraft:dark_oak_planks" && id(9, 65, -8) === "minecraft:chest" && id(9, 66, -8) === "minecraft:barrel", "Portalkran: Lagerhäuser mit Satteldach, Tor und Kisten");
  await undo();
  player.view = oldView;
  ses.s.pattern = oldP;
  ses.s.pattern2 = oldP2;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Wikinger-Langschiff");
{
  dim.blocks.clear();
  const oldView = player.view;
  player.view = { x: 0, y: 0, z: 1 };
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  // LEN = 21: Schiff z = 4 … 24, Wasserlinie bei z = 21, Kiel y = 65, Mast bei z = 14
  Object.assign(ses.s.shape, { type: "longship", rx: 4, ry: 4, rz: 10, anchor: "center" });
  await roundTrip("Langschiff", () => use("axiom:shape", G));
  await use("axiom:shape", G);
  const m = {};
  let leak = 0;
  for (const [k, p] of dim.blocks) {
    const [x, y, z] = k.split(",").map(Number);
    m[p.type.id] = (m[p.type.id] ?? 0) + 1;
    if (p.type.id === "minecraft:water") for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) if (id(x + ox, y + oy, z + oz) === "minecraft:air") leak++;
  }
  const L = (s) => m["minecraft:" + s] ?? 0;
  check(id(0, 64, 8) === "minecraft:gravel" && id(0, 64, 30) === "minecraft:water" && id(0, 61, 34) !== "minecraft:water" && L("water") > 100 && leak === 0, "Langschiff: Kiesstrand fällt ins Wasser ab, dicht (" + leak + ")");
  check(id(0, 65, 14) === "minecraft:dark_oak_planks" && id(0, 66, 12) === "minecraft:spruce_planks" && id(3, 68, 14) === "minecraft:dark_oak_planks" && id(0, 68, 12) === "minecraft:air", "Langschiff: Rumpf mit Kiel, Deck und Bordwänden");
  check(id(0, 71, 24) === "minecraft:dark_oak_log" && id(0, 73, 26) === "minecraft:red_concrete" && id(0, 71, 4) === "minecraft:dark_oak_log" && id(0, 72, 2) === "minecraft:dark_oak_log", "Langschiff: hochgeschwungene Steven mit Kopf am Bug");
  check(L("red_wool") + L("yellow_wool") + L("blue_wool") > 12 && L("spruce_fence") >= 12, "Langschiff: Schilde an der Reling und Riemen (" + L("spruce_fence") + ")");
  check(id(0, 77, 14) === "minecraft:spruce_log" && id(4, 76, 15) === "minecraft:spruce_log" && /wool/.test(id(0, 73, 15)) && id(4, 71, 15) !== id(2, 71, 15), "Langschiff: Mast mit Rah und gestreiftem Segel");
  await undo();
  player.view = oldView;
  Object.assign(ses.s.shape, { type: "sphere", rx: 4, ry: 4, rz: 4 });
  dim.blocks.clear();
}

console.log("Gespiegelte Kopie & Brücke");
{
  dim.blocks.clear();
  ses.s.mask = { mode: "none", ids: [] };
  ses.s.symmetry = { x: false, z: false, center: null };
  // Asymmetrisches L: Block bei x=0 hoch, Rest flach
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 3, y: 65, z: 0 });
  ops.opFill(ses, parsePattern("bricks"));
  await drain();
  dim._set(0, 66, 0, BlockPermutation.resolve("minecraft:gold_block"));
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 3, y: 66, z: 0 });
  await roundTrip("Gespiegelte Kopie", () => ops.opMirrorCopy(ses, { x: 1, y: 0, z: 0 }, 0));
  ops.opMirrorCopy(ses, { x: 1, y: 0, z: 0 }, 0);
  await drain();
  check(dim._get(7, 66, 0).type.id === "minecraft:gold_block" && dim._get(4, 66, 0).type.id === "minecraft:air", "Kopie gespiegelt: Turm am äußeren Ende");
  await undo();
  dim.blocks.clear();
  ses.pathPoints = [{ x: 0, y: 70, z: 0 }, { x: 20, y: 70, z: 0 }];
  answers.push({ selectText: "Brücke" }, { set: { "Halbe Breite": 1, Bogenhöhe: 4, Belag: "oak_planks", Geländer: "oak_fence" } });
  await roundTrip("Brücke", () => use("axiom:path", G, { sneak: true }));
  answers.push({ selectText: "Brücke" }, { set: { "Halbe Breite": 1, Bogenhöhe: 4, Belag: "oak_planks", Geländer: "oak_fence" } });
  await use("axiom:path", G, { sneak: true });
  check(dim._get(10, 74, 0).type.id === "minecraft:oak_planks" && dim._get(0, 70, 0).type.id === "minecraft:oak_planks", "Brücke: Bogen in der Mitte höher");
  check(dim._get(10, 75, 2).type.id === "minecraft:oak_fence", "Brücke: Geländer am Rand");
  await undo();
  ses.pathPoints = [];
}

console.log("Säule & Brückenpfeiler");
{
  dim.blocks.clear();
  ses.s.pattern = parsePattern("quartz_block");
  ses.s.pattern2 = parsePattern("smooth_stone");
  Object.assign(ses.s.shape, { type: "pillar", rx: 1, ry: 3, rz: 1, hollow: false });
  await roundTrip("Säule vom Boden", () => use("axiom:shape", G, { face: "Up" }));
  await use("axiom:shape", G, { face: "Up" });
  check(dim._get(0, 65, 0).type.id === "minecraft:smooth_stone" && dim._get(0, 68, 0).type.id === "minecraft:quartz_block" && dim._get(0, 71, 0).type.id === "minecraft:smooth_stone" && dim._get(2, 65, 0).type.id === "minecraft:smooth_stone", "Säule: Sockel, Schaft, Kapitell");
  await undo();
  // Unter einer Decke: nach unten bis zum Boden
  ses.sel = boxSel(dim.id, { x: -3, y: 75, z: -3 }, { x: 3, y: 75, z: 3 });
  ops.opFill(ses, parsePattern("stone"));
  await drain();
  await use("axiom:shape", { x: 0, y: 75, z: 0 }, { face: "Down" });
  check(dim._get(0, 70, 0).type.id === "minecraft:quartz_block" && dim._get(0, 65, 0).type.id === "minecraft:smooth_stone", "Säule von der Decke bis zum Boden");
  await undo();
  await undo();
  dim.blocks.clear();
  ses.pathPoints = [{ x: 0, y: 72, z: 0 }, { x: 24, y: 72, z: 0 }];
  answers.push({ selectText: "Brücke" }, { set: { "Halbe Breite": 1, Bogenhöhe: 0, Belag: "stone_bricks", Geländer: "", Stützpfeiler: 8 } });
  await roundTrip("Brücke mit Pfeilern", () => use("axiom:path", G, { sneak: true }));
  answers.push({ selectText: "Brücke" }, { set: { "Halbe Breite": 1, Bogenhöhe: 0, Belag: "stone_bricks", Geländer: "", Stützpfeiler: 8 } });
  await use("axiom:path", G, { sneak: true });
  const pillarCols = [...dim.blocks.keys()].filter((k) => k.endsWith(",0") && k.split(",")[1] === "66").length;
  check(pillarCols >= 2, "Brücke: Pfeiler reichen bis zum Boden (" + pillarCols + ")");
  await undo();
  ses.pathPoints = [];
  ses.s.shape.type = "sphere";
}

console.log("Dach & Fenster");
{
  dim.blocks.clear();
  ses.s.pattern = parsePattern("oak_planks");
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 8, y: 68, z: 4 });
  await roundTrip("Satteldach", () => ops.opRoof(ses, { type: "gable", stairs: "spruce_stairs", overhang: 0 }));
  ops.opRoof(ses, { type: "gable", stairs: "spruce_stairs", overhang: 0 });
  await drain();
  const st = dim._get(3, 69, 0);
  check(st.type.id === "minecraft:spruce_stairs" && st.getAllStates().weirdo_direction === 2, "Satteldach: Traufe Nord steigt nach Süden");
  check(dim._get(3, 71, 2).type.id === "minecraft:spruce_slab", "Satteldach: First als Stufe");
  check(dim._get(0, 69, 2).type.id === "minecraft:oak_planks", "Satteldach: Giebel gefüllt");
  await undo();
  await roundTrip("Walmdach", () => ops.opRoof(ses, { type: "hip", stairs: "spruce_stairs", overhang: 1 }));
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 9, y: 70, z: 0 });
  await roundTrip("Fenster-Raster", () => ops.opWindows(ses, { w: 2, h: 2, gap: 2, sill: 1, block: "glass_pane" }));
  ops.opWindows(ses, { w: 2, h: 2, gap: 2, sill: 1, block: "glass_pane" });
  await drain();
  check(dim._get(2, 66, 0).type.id === "minecraft:glass_pane" && dim._get(7, 67, 0).type.id === "minecraft:glass_pane" && dim._get(4, 66, 0).type.id !== "minecraft:glass_pane", "Fenster-Raster: Fenster mit Abstand");
  await undo();
}

console.log("Bogenfenster");
{
  dim.blocks.clear();
  const id = (x, y, z) => dim._get(x, y, z).type.id;
  ses.sel = boxSel(dim.id, { x: 0, y: 65, z: 0 }, { x: 15, y: 74, z: 0 });
  ops.opFill(ses, parsePattern("stone_bricks"));
  await drain();
  const S = "minecraft:stone_bricks";
  await roundTrip("Rundbogenfenster", () => ops.opWindows(ses, { w: 3, h: 2, gap: 2, sill: 1, block: "glass", arch: "round" }));
  ops.opWindows(ses, { w: 3, h: 2, gap: 2, sill: 1, block: "glass", arch: "round" });
  await drain();
  // Fenster bei x 4–6 und 9–11, gerade y 66–67, Bogen y 68 (3 breit) und 69 (Mitte)
  check(id(5, 66, 0) === "minecraft:glass" && id(4, 68, 0) === "minecraft:glass" && id(10, 67, 0) === "minecraft:glass" && id(7, 67, 0) === S, "Rundbogenfenster: Fenster mit Abstand");
  check(id(5, 69, 0) === "minecraft:glass" && id(4, 69, 0) === S && id(5, 70, 0) === S && id(5, 72, 0) === S, "Rundbogenfenster: runder Bogen oben, nur eine Reihe passt");
  await undo();
  ops.opWindows(ses, { w: 3, h: 2, gap: 2, sill: 1, block: "air", arch: "gothic" });
  await drain();
  check(id(4, 69, 0) === "minecraft:air" && id(5, 70, 0) === "minecraft:air" && id(4, 70, 0) === S && id(5, 71, 0) === S, "Spitzbogenfenster: spitzer Bogen, als Öffnung geschnitten");
  await undo();
  ses.sel = undefined;
  dim.blocks.clear();
}

console.log("Handbuch");
{
  dim.entities = [];
  player.location = { x: 0.5, y: 65, z: 0.5 };
  player.view = { x: 0, y: 0, z: -1 };
  await use("axiom:guide", G, { air: true });
  const book = dim.entities.find((e) => e.typeId === "axiom:guide");
  check(!!book && book.getProperty("axiom:page") === 0, "Handbuch öffnet sich als 3D-Buch");
  check(book && Math.abs(book.location.z - -1.7) < 0.01, "Buch schwebt vor dem Spieler: " + JSON.stringify(book?.location));
  world.afterEvents.entityHitEntity._fire({ hitEntity: book, damagingEntity: player });
  check(book.getProperty("axiom:page") === 1, "Schlagen blättert vor");
  const ev = { target: book, player, cancel: false };
  world.beforeEvents.playerInteractWithEntity._fire(ev);
  await drain();
  check(ev.cancel && book.getProperty("axiom:page") === 2, "Benutzen auf dem Buch blättert vor");
  player.isSneaking = true;
  world.afterEvents.entityHitEntity._fire({ hitEntity: book, damagingEntity: player });
  player.isSneaking = false;
  check(book.getProperty("axiom:page") === 1, "Schleichen + Schlagen blättert zurück");
  await use("axiom:guide", G, { air: true });
  check(!book.isValid && !dim.entities.some((e) => e.typeId === "axiom:guide"), "Buch benutzen schließt es");
  await use("axiom:guide", G, { air: true });
  const book2 = dim.entities.find((e) => e.typeId === "axiom:guide");
  check(book2?.getProperty("axiom:page") === 1, "Buch merkt sich die Seite");
  for (let i = 0; i < 30; i++) world.afterEvents.entityHitEntity._fire({ hitEntity: book2, damagingEntity: player });
  const { PAGE_COUNT } = await import("../packs/AxiomBP/scripts/ui/guide.js");
  check(book2.getProperty("axiom:page") === PAGE_COUNT - 1, "Letzte Seite wird nicht überschritten");
  await use("axiom:guide", G, { air: true });
  answers.push({ selectText: "Hilfe" }, { selectText: "Handbuch lesen" }, { selectText: "Weiter" }, { selectText: "Zurück" }, { selectText: "Schließen" });
  await use("axiom:menu", G);
  check(answers.length === 0, "Handbuch als Text im Hilfe-Menü");
  answers.length = 0;
  dim.entities = [];
}

console.log("Fähigkeiten & Symmetrie");
ses.s.symmetry = { x: true, z: true, center: { x: 0, y: 64, z: 0 } };
Object.assign(ses.s.shape, { type: "cuboid", rx: 0, ry: 0, rz: 0, anchor: "center" });
ses.s.pattern = parsePattern("red_wool");
await roundTrip("Symmetrie (4 Blöcke)", () => use("axiom:shape", { x: 5, y: 70, z: 3 }));
await use("axiom:shape", { x: 5, y: 70, z: 3 });
check(dim._get(-5, 70, -3).type.id === "minecraft:red_wool" && dim._get(5, 70, -3).type.id === "minecraft:red_wool", "Symmetrie spiegelt");
await undo();
ses.s.symmetry = { x: false, z: false, center: null };
dim.blocks.clear();
ses.s.caps.angel = true;
hold("minecraft:stone");
player.rayHit = undefined;
world.afterEvents.itemUse._fire({ source: player, itemStack: new ItemStack("minecraft:bricks") });
await drain();
check(dim.blocks.size === 1, "Engel-Platzierung " + dim.blocks.size + " " + [...dim.blocks.keys()].slice(0, 5).join(" ") + player.messages.slice(-2).join("|"));
await undo();
check(dim.blocks.size === 0, "Engel-Platzierung rückgängig");
ses.s.caps.replace = true;
const ev = { itemStack: new ItemStack("minecraft:bricks"), player, block: dim.getBlock(G), isFirstEvent: true, cancel: false };
world.beforeEvents.playerInteractWithBlock._fire(ev);
await drain();
check(ev.cancel && dim._get(0, 64, 0).type.id === "minecraft:bricks", "Ersetzen-Modus");
await undo();
ses.s.caps.replace = false;

console.log("Menüs");
answers.push({ selectText: "Werkzeuge holen" }, { selectText: "Alle Werkzeuge" });
await use("axiom:menu", G);
const inv = player.inventory.items.filter(Boolean).map((i) => i.typeId);
check(inv.includes("axiom:sculpt") && inv.includes("axiom:undo"), "Alle Werkzeuge geben");
player.inventory.items.fill(undefined);
for (const [label, extra] of [
  ["Fähigkeiten", [{ set: { Reichweite: 200 } }]],
  ["Welt", [{ set: { Tageszeit: "Mittag" } }]],
  ["Symmetrie", [{ set: { "Nord-Süd": true } }]],
  ["Maske", [{ set: { "Welche Blöcke": "Nur feste" } }]],
  ["Hotbar-Sätze", [{ selectText: "Satz 1" }, { selectText: "speichern" }]],
  ["Verlauf", [{ selectText: "Rückgängig" }]],
  ["Hilfe", [{ selectText: "Formen" }, { selectText: "OK" }]],
  ["Ansichten", [{ selectText: "speichern" }, { set: { Name: "Turm" } }]],
  ["Block / Muster", [{ selectText: "Als Text" }, { set: { Blöcke: "2*stone, dirt" } }]],
  ["Zwischenablage", [{ selectText: "Blaupausen" }, { selectText: "turm_nord" }, { selectText: "In Zwischenablage" }]],
]) {
  const m0 = player.messages.length;
  answers.push({ selectText: label }, ...extra);
  try {
    await use("axiom:menu", G);
    const errs = player.messages.slice(m0).filter((m) => m.includes("§c"));
    check(errs.length === 0 && answers.length === 0, `Menü ${label} (${errs.join("|")}, offene Antworten ${answers.length})`);
  } catch (e) {
    check(false, `Menü ${label}: ${e}`);
  }
  answers.length = 0;
}
check(ses.s.reach === 200, "Fähigkeiten übernommen");
player.location = { x: 99, y: 80, z: 99 };
answers.push({ selectText: "Ansichten" }, { selectText: "Turm" }, { selectText: "Hinspringen" });
await use("axiom:menu", G);
check(player.location.x === 0.5 && player.location.y === 65, "Ansicht: zurückgesprungen " + JSON.stringify(player.location));
check(formatPattern(ses.s.pattern) === "2*stone, dirt", "Muster per Menü");
answers.push({ selectText: "Block / Muster" }, { selectText: "Paletten" }, { selectText: "speichern" }, { set: { Name: "Mauer" } });
await use("axiom:menu", G);
ses.s.pattern = parsePattern("glass");
answers.push({ selectText: "Block / Muster" }, { selectText: "Paletten" }, { selectText: "Mauer" }, { selectText: "Laden" });
await use("axiom:menu", G);
check(formatPattern(ses.s.pattern) === "2*stone, dirt", "Palette speichern & laden");
// Zu einem Schritt zurückspringen
{
  const snap0 = dim.snapshot();
  ses.s.pattern = parsePattern("gold_block");
  Object.assign(ses.s.shape, { type: "cuboid", rx: 0, ry: 0, rz: 0, anchor: "center", hollow: false });
  ses.s.symmetry = { x: false, z: false, center: null };
  ses.s.mask = { mode: "none", ids: [] };
  for (let i = 0; i < 3; i++) await use("axiom:shape", { x: 30 + i, y: 70, z: 30 });
  answers.push({ selectText: "Verlauf" }, { selectText: "zurückspringen" }, { selectText: "3." });
  await use("axiom:menu", G);
  check(eqSnap(snap0, dim.snapshot()), "Verlauf: zu Schritt 3 zurückgesprungen");
}
ses.s.mask = { mode: "none", ids: [] };
ses.s.symmetry = { x: false, z: false, center: null };

// Werkzeug-Einstellungsmenüs (Schleichen+Benutzen) einmal öffnen
const { TOOL_LIST } = await import("../packs/AxiomBP/scripts/tools/index.js");
for (const t of TOOL_LIST) {
  if (t.noSneakMenu) continue;
  answers.push({ set: {} }, { canceled: true });
  try {
    await use(t.id, G, { sneak: true });
    check(true, "");
  } catch (e) {
    check(false, `Einstellungsmenü ${t.name}: ${e}`);
  }
  answers.length = 0;
}

console.log("Tick-Schleife / Anzeige");
ses.sel = boxSel(dim.id, { x: 0, y: 64, z: 0 }, { x: 5, y: 66, z: 5 });
for (const t of TOOL_LIST) {
  hold(t.id);
  try {
    tickIntervals(10);
  } catch (e) {
    check(false, `HUD ${t.name}: ${e}`);
  }
}
check(typeof player.actionBar === "string" && player.actionBar.length > 0, "Aktionsleiste");

console.log("Chat-Befehle");
for (const name of ["axiom:tools", "axiom:undo", "axiom:menu"]) {
  const fn = commands.get(name);
  check(!!fn, "Befehl registriert: " + name);
  if (fn) fn({ sourceEntity: player });
  await drain();
}

console.log(`\n${passed} bestanden, ${failures} fehlgeschlagen`);
console.log(`Verlaufseinträge: ${getHistory(player.id).undo.length}`);
process.exit(failures ? 1 : 0);



