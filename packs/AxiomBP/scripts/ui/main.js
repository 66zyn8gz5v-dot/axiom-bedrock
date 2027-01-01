// Axiom-Hauptmenü: Werkzeuge, Muster, Maske, Auswahl, Zwischenablage, Verlauf, Fähigkeiten, Welt, Hotbars, Hilfe.
import { GameMode, ItemStack, world, WeatherType, system } from "@minecraft/server";
import { getSession, markDirty, setWorldFlag, worldFlag } from "../core/state.js";
import { describeMask, formatPattern, normId } from "../core/pattern.js";
import { err, msg, target, targetOrAir } from "../core/util.js";
import { boxSel, selDims, shiftSel } from "../core/selection.js";
import { cardinal, dirName, fmt, v } from "../core/vec.js";
import { getClip, listBlueprints, loadBlueprint, saveBlueprint, deleteBlueprint, renameBlueprint, rotatedSize } from "../core/clipboard.js";
import { getHistory, clearHistory } from "../core/history.js";
import * as ops from "../core/selops.js";
import { Modal, confirm, menu } from "./forms.js";
import { maskMenu, patternMenu } from "./common.js";
import { isEditor, overviewMenu, toggleEditor } from "./editor.js";
import { viewsMenu } from "./views.js";
import { notesMenu } from "./notes.js";
import { guideTextMenu, openGuide } from "./guide.js";
import { selInfo } from "../tools/select.js";
import { doUndo } from "../tools/misc.js";
import { TOOL_LIST } from "../tools/index.js";

/** @param {import("../core/state.js").Session} ses */
export async function mainMenu(ses) {
  const p = ses.player;
  const h = getHistory(p.id);
  const clip = getClip(p);
  await menu(
    p,
    "§l§dAxiom",
    `Muster: §e${formatPattern(ses.s.pattern)}§r\nMaske: §e${describeMask(ses.s.mask)}§r\nAuswahl: ${selInfo(ses)}\nZwischenablage: ${clip ? `${clip.size.x}×${clip.size.y}×${clip.size.z}` : "§7leer"}§r\nVerlauf: ${h.undo.length} zurück / ${h.redo.length} vor`,
    [
      { text: "§lÜbersicht (alle Werkzeuge)", icon: "textures/items/axiom_menu", run: () => overviewMenu(ses) },
      { text: isEditor(ses) ? "§cEditor-Modus aus" : "§aEditor-Modus an (Werkzeugleiste 1–9)", run: () => toggleEditor(ses) },
      { text: "Werkzeuge holen", icon: "textures/items/axiom_menu", run: () => toolsMenu(ses) },
      { text: "Block / Muster wählen", icon: "textures/blocks/stone", run: () => patternMenu(ses) },
      { text: "Maske", run: () => maskMenu(ses) },
      { text: "Auswahl bearbeiten", icon: "textures/items/axiom_box_select", run: () => selectionMenu(ses) },
      { text: "Zwischenablage & Blaupausen", icon: "textures/items/axiom_builder", run: () => clipboardMenu(ses) },
      { text: "Verlauf (Rückgängig)", icon: "textures/items/axiom_undo", run: () => historyMenu(ses) },
      { text: "Fähigkeiten", run: () => capsMenu(ses) },
      { text: "Symmetrie", run: () => symmetryMenu(ses) },
      { text: "Ansichten (Standpunkte)", run: () => viewsMenu(ses) },
      { text: "Anmerkungen (Bau-Notizen)", run: () => notesMenu(ses) },
      { text: "Welt (Zeit, Wetter, Regeln)", run: () => worldMenu(ses) },
      { text: "Hotbar-Sätze", run: () => hotbarMenu(ses) },
      { text: "Hilfe", run: () => helpMenu(ses) },
    ]
  );
}

/** Einzelnes Untermenü direkt öffnen (für die Übersicht). @param {import("../core/state.js").Session} ses @param {"selection"|"pattern"} which */
export function openSection(ses, which) {
  return which === "selection" ? selectionMenu(ses) : patternMenu(ses);
}

// ---------- Werkzeuge ----------
/** @param {import("../core/state.js").Session} ses */
async function toolsMenu(ses) {
  const p = ses.player;
  const give = (/** @type {string} */ id) => {
    const inv = p.getComponent("minecraft:inventory")?.container;
    if (!inv) return;
    for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return;
    inv.addItem(new ItemStack(id, 1));
  };
  await menu(p, "Werkzeuge", "Werkzeuge ins Inventar legen. Jedes Werkzeug: §eBenutzen§r = Aktion, §eSchleichen+Benutzen§r = Einstellungen, §eSchlagen§r = Pipette/Zusatzaktion.", [
    {
      text: "§aAlle Werkzeuge",
      run: () => {
        for (const t of TOOL_LIST) give(t.id);
        msg(p, "Alle Werkzeuge ins Inventar gelegt.");
      },
    },
    ...TOOL_LIST.map((t) => ({
      text: t.name,
      icon: "textures/items/" + t.id.replace("axiom:", "axiom_"),
      run: () => {
        give(t.id);
        msg(p, `§e${t.name}§r: ${t.help}`);
      },
    })),
  ]);
}

// ---------- Auswahl ----------
/** @param {import("../core/state.js").Session} ses */
function lookDir(ses) {
  return cardinal(ses.player.getViewDirection());
}

/** @param {import("../core/state.js").Session} ses */
export async function selectionMenu(ses) {
  const p = ses.player;
  await menu(p, "Auswahl bearbeiten", `Auswahl: ${selInfo(ses)}\nMuster: §e${formatPattern(ses.s.pattern)}`, [
    { text: "Füllen (mit Muster)", run: () => ops.opFill(ses) },
    {
      text: "Ersetzen …",
      run: async () => {
        const r = await new Modal("Ersetzen").text("from", "Welche Blöcke ersetzen? (Komma-getrennt)", "dirt, grass_block", "").toggle("look", "Stattdessen: Block im Blick ersetzen", false).show(p);
        if (!r) return;
        let ids = String(r.from)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .map(normId);
        if (r.look) {
          const t = target(p, ses.s);
          if (!t) return err(p, "Kein Block im Blick.");
          ids = [t.block.typeId];
        }
        if (!ids.length) return err(p, "Keine Blöcke angegeben.");
        ops.opReplace(ses, ids);
      },
    },
    { text: "Leeren (Luft)", run: () => ops.opClear(ses) },
    { text: "Hohlräume füllen (Innenräume)", run: () => ops.opFillEnclosed(ses) },
    { text: "Wasser ablassen", run: () => ops.opDrain(ses) },
    { text: "Mit Wasser füllen", run: () => ops.opFlood(ses) },
    {
      text: "Verlauf (Muster 1 → Muster 2)",
      run: async () => {
        const c = ses.s.gradient;
        const r = await new Modal("Verlauf")
          .dropdown(
            "axis",
            `Richtung (Muster 1: ${formatPattern(ses.s.pattern)} → Muster 2: ${formatPattern(ses.s.pattern2)})`,
            [
              ["y", "Von unten nach oben"],
              ["x", "Von West nach Ost"],
              ["z", "Von Nord nach Süd"],
            ],
            c.axis
          )
          .toggle("reverse", "Umkehren", c.reverse)
          .slider("blend", "Breite der Übergangszone", 0, 10, 1, c.blend)
          .toggle("pat2", "Vorher Muster 2 wählen", false)
          .show(p);
        if (!r) return;
        Object.assign(c, { axis: r.axis, reverse: r.reverse, blend: r.blend });
        markDirty(ses);
        if (r.pat2) await patternMenu(ses, "pattern2");
        ops.opGradient(ses, c);
      },
    },
    {
      text: "Dach aufsetzen (Sattel-/Walmdach)",
      run: async () => {
        const c = ses.s.roof;
        const r = await new Modal("Dach")
          .dropdown(
            "type",
            "Dachform (Giebel aus aktivem Muster)",
            [
              ["gable", "Satteldach (First entlang der langen Seite)"],
              ["hip", "Walmdach (alle Seiten geneigt)"],
            ],
            c.type
          )
          .text("stairs", "Treppenblock", "spruce_stairs", c.stairs)
          .slider("overhang", "Dachüberstand", 0, 3, 1, c.overhang)
          .show(p);
        if (!r) return;
        Object.assign(c, { type: r.type, stairs: String(r.stairs) || "spruce_stairs", overhang: r.overhang });
        markDirty(ses);
        ops.opRoof(ses, c);
      },
    },
    {
      text: "Fenster-Raster / Bogenfenster (Wand-Auswahl)",
      run: async () => {
        const c = ses.s.windows;
        const r = await new Modal("Fenster-Raster")
          .dropdown(
            "arch",
            "Fensterform",
            [
              ["rect", "Eckig"],
              ["round", "Rundbogen"],
              ["gothic", "Spitzbogen (gotisch)"],
            ],
            c.arch ?? "rect"
          )
          .slider("w", "Fensterbreite", 1, 8, 1, c.w)
          .slider("h", "Fensterhöhe (gerader Teil unter dem Bogen)", 1, 8, 1, c.h)
          .slider("gap", "Abstand zwischen Fenstern", 1, 8, 1, c.gap)
          .slider("sill", "Höhe der Fensterbank über dem Boden", 0, 8, 1, c.sill)
          .text("block", "Fensterblock („air“ = Öffnung schneiden)", "glass_pane", c.block)
          .show(p);
        if (!r) return;
        Object.assign(c, { arch: String(r.arch), w: r.w, h: r.h, gap: r.gap, sill: r.sill, block: String(r.block) || "glass_pane" });
        markDirty(ses);
        ops.opWindows(ses, c);
      },
    },
    {
      text: "Inselgruppe im Meer erzeugen",
      run: async () => {
        const c = ses.s.islands;
        const r = await new Modal("Inselgruppe")
          .slider("count", "Anzahl Inseln", 1, 12, 1, c.count)
          .slider("size", "Größe der Inseln in %", 10, 100, 5, c.size)
          .slider("sea", "Meereshöhe in % der Auswahlhöhe", 10, 80, 5, c.sea)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opIslands(ses, c);
      },
    },
    {
      text: "Weinberg am Hang anlegen (Reihen quer zur Blickrichtung)",
      run: async () => {
        const c = ses.s.vineyard;
        const r = await new Modal("Weinberg").slider("step", "Stufenhöhe der Terrassen", 1, 4, 1, c.step).show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opVineyard(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Waldlichtung anlegen (Wald mit Lichtung und Teich)",
      run: async () => {
        const c = ses.s.forestClearing;
        const r = await new Modal("Waldlichtung")
          .slider("clearing", "Größe der Lichtung in %", 20, 80, 5, c.clearing)
          .slider("pond", "Teich in der Mitte (Radius, 0 = keiner)", 0, 8, 1, c.pond)
          .slider("density", "Walddichte in %", 30, 100, 10, c.density)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opForestClearing(ses, c);
      },
    },
    {
      text: "Herbstwald / Ahornhain mit Bach (bunte Kronen, Laub am Boden)",
      run: async () => {
        const c = ses.s.autumnForest;
        const r = await new Modal("Herbstwald")
          .slider("density", "Walddichte in %", 20, 100, 10, c.density)
          .slider("fallen", "Umgefallene Stämme in %", 0, 100, 10, c.fallen)
          .slider("litter", "Laubteppich am Boden in %", 0, 100, 10, c.litter)
          .slider("rocks", "Bemooste Felsbrocken", 0, 20, 1, c.rocks ?? 0)
          .toggle("brook", "Bach durch den Hain", c.brook === true)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opAutumnForest(ses, c);
      },
    },
    {
      text: "Biberdamm bauen (in Fließrichtung schauen)",
      run: async () => {
        const c = ses.s.beaverDam;
        const r = await new Modal("Biberdamm")
          .slider("depth", "Tiefe des Teichs", 1, 6, 1, c.depth)
          .toggle("lodge", "Biberburg im Teich", c.lodge)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opBeaverDam(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Steinbruch graben (Stufen, Rampe, Erzadern)",
      run: async () => {
        const c = ses.s.quarry;
        const r = await new Modal("Steinbruch")
          .slider("step", "Höhe jeder Stufe", 2, 6, 1, c.step)
          .slider("ores", "Erzadern in %", 0, 100, 10, c.ores)
          .toggle("water", "Wasser am Grund", c.water)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opQuarry(ses, c);
      },
    },
    {
      text: "Felsenmeer (bemooste Felsblöcke) verteilen",
      run: async () => {
        const c = ses.s.boulderField;
        const r = await new Modal("Felsenmeer")
          .slider("density", "Dichte in %", 10, 100, 10, c.density)
          .slider("size", "Größte Blöcke (Radius)", 1, 4, 1, c.size)
          .slider("moss", "Moos in %", 0, 100, 10, c.moss)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opBoulderField(ses, c);
      },
    },
    {
      text: "Sandsteinbögen (rote Wüste mit Felsbögen)",
      run: async () => {
        const c = ses.s.arches;
        const r = await new Modal("Sandsteinbögen")
          .slider("count", "Anzahl Bögen", 1, 4, 1, c.count)
          .slider("hoodoos", "Felstürme", 0, 12, 1, c.hoodoos)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opArches(ses, c);
      },
    },
    {
      text: "Sumpf-Bayou (flaches Wasser, Wurzelbäume, Ranken)",
      run: async () => {
        const c = ses.s.bayou;
        const r = await new Modal("Bayou")
          .slider("trees", "Baumdichte in %", 10, 100, 10, c.trees)
          .slider("lilies", "Seerosen in %", 0, 100, 10, c.lilies)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opBayou(ses, c);
      },
    },
    {
      text: "Geysirfeld (Sinter, heiße Quellen, Dampf)",
      run: async () => {
        const c = ses.s.geyserField;
        const r = await new Modal("Geysirfeld")
          .slider("pools", "Heiße Quellen", 0, 8, 1, c.pools)
          .slider("vents", "Dampflöcher", 0, 12, 1, c.vents)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opGeyserField(ses, c);
      },
    },
    {
      text: "Oasen-Palmenhain (Wasserloch, gebogene Palmen)",
      run: async () => {
        const c = ses.s.palmGrove;
        const r = await new Modal("Palmenhain")
          .slider("palms", "Anzahl Palmen", 2, 20, 1, c.palms)
          .slider("pond", "Radius des Wasserlochs", 2, 8, 1, c.pond)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opPalmGrove(ses, c);
      },
    },
    {
      text: "Felsnadeln im Meer (wie die Halong-Bucht)",
      run: async () => {
        const c = ses.s.seaStacks;
        const r = await new Modal("Felsnadeln")
          .slider("count", "Anzahl Felsen", 1, 16, 1, c.count)
          .slider("height", "Größte Höhe über dem Wasser", 6, 40, 2, c.height)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opSeaStacks(ses, c);
      },
    },
    {
      text: "Höhlensee mit Lichtschacht (unter der Oberfläche)",
      run: async () => {
        const c = ses.s.caveLake;
        const r = await new Modal("Höhlensee")
          .slider("depth", "Tiefe des Sees", 1, 8, 1, c.depth)
          .slider("drip", "Tropfsteine in %", 0, 100, 10, c.drip)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opCaveLake(ses, c);
      },
    },
    {
      text: "Tafelberg mit Wasserfall (Fall zeigt zu dir)",
      run: async () => {
        const c = ses.s.tableMountain;
        const r = await new Modal("Tafelberg")
          .slider("height", "Höhe der Hochebene", 8, 60, 2, c.height)
          .slider("trees", "Bäume oben", 0, 15, 1, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opTableMountain(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Erdpyramiden (Lehmsäulen mit Steinhut)",
      run: async () => {
        const c = ses.s.earthPillars;
        const r = await new Modal("Erdpyramiden")
          .slider("count", "Anzahl Säulen", 1, 30, 1, c.count)
          .slider("height", "Größte Höhe", 5, 30, 1, c.height)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opEarthPillars(ses, c);
      },
    },
    {
      text: "Sicheldünen (Barchane, Hörner in Blickrichtung)",
      run: async () => {
        const c = ses.s.barchans;
        const r = await new Modal("Sicheldünen")
          .slider("count", "Anzahl Dünen", 1, 20, 1, c.count)
          .slider("size", "Größter Radius", 5, 16, 1, c.size)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opBarchans(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Moränensee mit Findlingen",
      run: async () => {
        const c = ses.s.moraineLake;
        const r = await new Modal("Moränensee")
          .slider("depth", "Seetiefe", 2, 10, 1, c.depth)
          .slider("boulders", "Findlinge", 0, 20, 1, c.boulders)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opMoraineLake(ses, c);
      },
    },
    {
      text: "Bergwiese mit Almhütte",
      run: async () => {
        const c = ses.s.alpineMeadow;
        const r = await new Modal("Bergwiese")
          .slider("flowers", "Blumen in %", 0, 100, 10, c.flowers)
          .toggle("brook", "Bach anlegen", c.brook)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opAlpineMeadow(ses, c);
      },
    },
    {
      text: "Kalksteinhöhle mit Sinterbecken (unter der Oberfläche)",
      run: async () => {
        const c = ses.s.limestoneCave;
        const r = await new Modal("Kalksteinhöhle")
          .slider("step", "Länge einer Terrasse", 2, 6, 1, c.step)
          .slider("drip", "Tropfsteine in %", 0, 100, 10, c.drip)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opLimestoneCave(ses, c);
      },
    },
    {
      text: "Wanderdüne am Waldrand (Wind = Blickrichtung)",
      run: async () => {
        const c = ses.s.wanderingDune;
        const r = await new Modal("Wanderdüne")
          .slider("height", "Dünenhöhe", 4, 20, 1, c.height)
          .slider("trees", "Walddichte in %", 20, 100, 10, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opWanderingDune(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Steppensee mit Salzkruste",
      run: async () => {
        const c = ses.s.steppeLake;
        const r = await new Modal("Steppensee").slider("salt", "Breite des Salzrands", 1, 6, 1, c.salt).show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opSteppeLake(ses, c);
      },
    },
    {
      text: "Bergsturz (am Hang, bergab schauen)",
      run: async () => {
        const c = ses.s.rockslide;
        const r = await new Modal("Bergsturz")
          .slider("depth", "Tiefe der Abbruchnische", 2, 16, 1, c.depth)
          .slider("boulders", "Große Felsblöcke", 0, 20, 1, c.boulders)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opRockslide(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Kraterfeld (Meteoriteneinschläge)",
      run: async () => {
        const c = ses.s.craterField;
        const r = await new Modal("Kraterfeld")
          .slider("count", "Anzahl Krater", 1, 15, 1, c.count)
          .slider("size", "Größter Kraterradius", 3, 16, 1, c.size)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opCraterField(ses, c);
      },
    },
    {
      text: "Sanddorn-Heide an der Küste",
      run: async () => {
        const c = ses.s.coastHeath;
        const r = await new Modal("Sanddorn-Heide")
          .slider("bushes", "Büsche (Dichte in %)", 0, 40, 1, c.bushes)
          .slider("paths", "Wanderwege", 0, 3, 1, c.paths)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opCoastHeath(ses, c);
      },
    },
    {
      text: "Vulkanische Schlammtöpfe",
      run: async () => {
        const c = ses.s.mudPots;
        const r = await new Modal("Schlammtöpfe")
          .slider("pots", "Anzahl Schlammtöpfe", 1, 20, 1, c.pots)
          .slider("vents", "Anzahl Fumarolen (Rauch)", 0, 12, 1, c.vents)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opMudPots(ses, c);
      },
    },
    {
      text: "Flussterrassen im Tal",
      run: async () => {
        const c = ses.s.riverTerraces;
        const r = await new Modal("Flussterrassen")
          .slider("width", "Halbe Flussbreite", 1, 6, 1, c.width)
          .slider("steps", "Terrassen je Seite", 1, 4, 1, c.steps)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opRiverTerraces(ses, c);
      },
    },
    {
      text: "Moorauge im Hochmoor",
      run: async () => {
        const c = ses.s.bogEye;
        const r = await new Modal("Moorauge")
          .slider("radius", "Radius des Moorauges", 2, 16, 1, c.radius)
          .toggle("walk", "Bohlenweg anlegen", c.walk)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opBogEye(ses, c);
      },
    },
    {
      text: "Kalksteinpflaster (Karren)",
      run: async () => {
        const c = ses.s.limePavement;
        const r = await new Modal("Kalksteinpflaster")
          .slider("depth", "Tiefe der Risse", 2, 6, 1, c.depth)
          .slider("trees", "Krüppelbäume", 0, 12, 1, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opLimestonePavement(ses, c);
      },
    },
    {
      text: "Kratersee mit Inselkegel",
      run: async () => {
        const c = ses.s.calderaLake;
        const r = await new Modal("Kratersee")
          .slider("rim", "Höhe des Kraterwalls", 2, 16, 1, c.rim)
          .slider("cone", "Höhe des Inselkegels", 2, 14, 1, c.cone)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opCalderaLake(ses, c);
      },
    },
    {
      text: "Blumenwiese am Hang mit Bienenstöcken",
      run: async () => {
        const c = ses.s.beeMeadow;
        const r = await new Modal("Blumenwiese")
          .slider("bands", "Blumenstreifen", 2, 6, 1, c.bands)
          .slider("trees", "Bäume mit Bienennest", 0, 12, 1, c.trees)
          .toggle("walls", "Trockenmauern zwischen den Streifen", c.walls)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opBeeMeadow(ses, c);
      },
    },
    {
      text: "Bergwald mit Lichtungen und Bachlauf",
      run: async () => {
        const c = ses.s.mountainForest;
        const r = await new Modal("Bergwald")
          .slider("density", "Walddichte", 2, 30, 1, c.density)
          .slider("clearings", "Lichtungen", 0, 6, 1, c.clearings)
          .toggle("brook", "Bach anlegen", c.brook)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opMountainForest(ses, c);
      },
    },
    {
      text: "Teichlandschaft mit Seerosen und Steg",
      run: async () => {
        const c = ses.s.ponds;
        const r = await new Modal("Teichlandschaft")
          .slider("ponds", "Anzahl Teiche", 1, 6, 1, c.ponds)
          .slider("reeds", "Schilf am Ufer (%)", 0, 80, 5, c.reeds)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opPondLandscape(ses, c);
      },
    },
    {
      text: "Hochplateau mit Schluchtrand (Blickrichtung = Abbruch)",
      run: async () => {
        const c = ses.s.plateauRim;
        const r = await new Modal("Hochplateau")
          .slider("height", "Höhe der Felswand", 6, 30, 1, c.height)
          .slider("needles", "Felsnadeln", 0, 12, 1, c.needles)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opPlateauRim(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Steppe mit Erdhügeln und Felsen",
      run: async () => {
        const c = ses.s.steppe;
        const r = await new Modal("Steppe")
          .slider("hills", "Erdhügel", 0, 12, 1, c.hills)
          .slider("rocks", "Felsbrocken", 0, 30, 1, c.rocks)
          .slider("bushes", "Büsche", 0, 30, 1, c.bushes)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opSteppe(ses, c);
      },
    },
    {
      text: "Salzwiese mit Prielen am Deich (Blickrichtung = Meer)",
      run: async () => {
        const c = ses.s.saltMarsh;
        const r = await new Modal("Salzwiese")
          .slider("height", "Deichhöhe", 2, 6, 1, c.height)
          .slider("creeks", "Priele", 1, 5, 1, c.creeks)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opSaltMarsh(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Wasserfallkaskade im Dschungel (Blickrichtung = bergauf)",
      run: async () => {
        const c = ses.s.jungleCascade;
        const r = await new Modal("Dschungel-Kaskade")
          .slider("pools", "Anzahl Becken", 2, 6, 1, c.pools)
          .slider("step", "Höhe je Stufe", 2, 5, 1, c.step)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opJungleCascade(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Eiszeit-Findlingsfeld mit Toteisseen",
      run: async () => {
        const c = ses.s.glacialField;
        const r = await new Modal("Findlingsfeld")
          .slider("relief", "Höhe der Moränenhügel", 2, 10, 1, c.relief)
          .slider("lakes", "Toteisseen", 0, 8, 1, c.lakes)
          .slider("boulders", "Findlinge", 0, 20, 1, c.boulders)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opGlacialField(ses, c);
      },
    },
    {
      text: "Rhododendron-Bergheide",
      run: async () => {
        const c = ses.s.rhodoHeath;
        const r = await new Modal("Rhododendron-Heide")
          .slider("shrubs", "Zwergsträucher (%)", 0, 50, 5, c.shrubs)
          .slider("rocks", "Felsblöcke", 0, 20, 1, c.rocks)
          .toggle("brook", "Rinnsal anlegen", c.brook)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opRhodoHeath(ses, c);
      },
    },
    {
      text: "Schneefeld mit Gletschertor (Blickrichtung = bergauf)",
      run: async () => {
        const c = ses.s.glacierGate;
        const r = await new Modal("Gletschertor")
          .slider("height", "Höhe des Hangs", 4, 20, 1, c.height)
          .slider("thick", "Eisdicke", 5, 12, 1, c.thick)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opGlacierGate(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Mangroven-Lagune",
      run: async () => {
        const c = ses.s.mangroveLagoon;
        const r = await new Modal("Mangroven-Lagune")
          .slider("trees", "Mangroven", 0, 20, 1, c.trees)
          .slider("banks", "Schlammbänke (%)", 5, 60, 5, c.banks)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opMangroveLagoon(ses, c);
      },
    },
    {
      text: "Fjordküste mit Schären (Blickrichtung = zum Meer)",
      run: async () => {
        const c = ses.s.fjordCoast;
        const r = await new Modal("Fjordküste")
          .slider("fjords", "Anzahl Fjorde", 0, 5, 1, c.fjords)
          .slider("skerries", "Schären (kleine Felsinseln)", 0, 20, 1, c.skerries)
          .slider("cliff", "Höhe der Klippen", 4, 20, 1, c.cliff)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opFjordCoast(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Kirschgarten-Terrassen (Blickrichtung = bergauf)",
      run: async () => {
        const c = ses.s.cherryTerraces;
        const r = await new Modal("Kirschgarten-Terrassen")
          .slider("step", "Höhe je Terrasse", 1, 4, 1, c.step)
          .slider("trees", "Kirschbäume in %", 0, 100, 10, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opCherryTerraces(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Sumpfiger Urwald mit Baumriesen (auf dem Boden)",
      run: async () => {
        const c = ses.s.swampJungle;
        const r = await new Modal("Sumpf-Urwald")
          .slider("giants", "Baumriesen", 0, 8, 1, c.giants)
          .slider("pools", "Tümpel in %", 0, 100, 10, c.pools)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opSwampJungle(ses, c);
      },
    },
    {
      text: "Teeplantage am Hang (Blickrichtung = bergauf)",
      run: async () => {
        const c = ses.s.teaPlantation;
        const r = await new Modal("Teeplantage").slider("step", "Höhe je Terrasse", 1, 3, 1, c.step).show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opTeaPlantation(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Wüstenoase mit Felsbögen und Dattelpalmen",
      run: async () => {
        const c = ses.s.desertOasis;
        const r = await new Modal("Wüstenoase")
          .slider("palms", "Dattelpalmen", 0, 20, 1, c.palms)
          .slider("pond", "Radius des Quellteichs", 2, 10, 1, c.pond)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opDesertOasis(ses, c);
      },
    },
    {
      text: "Lavafeld erzeugen",
      run: async () => {
        const c = ses.s.lavaField;
        const r = await new Modal("Lavafeld")
          .slider("cells", "Größe der Schollen", 3, 12, 1, c.cells)
          .slider("pools", "Lavatümpel in %", 0, 100, 10, c.pools)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opLavaField(ses, c);
      },
    },
    {
      text: "Eishöhle graben",
      run: async () => {
        const c = ses.s.iceCave;
        const r = await new Modal("Eishöhle").slider("icicles", "Eiszapfen in %", 0, 100, 10, c.icicles).show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opIceCave(ses, c);
      },
    },
    {
      text: "Blumenfelder anlegen (Reihen in Blickrichtung)",
      run: async () => {
        const c = ses.s.flowerFields;
        const r = await new Modal("Blumenfelder")
          .slider("width", "Breite einer Blumenreihe", 1, 6, 1, c.width)
          .toggle("paths", "Graswege zwischen den Reihen", c.paths)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opFlowerFields(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Vulkan mit Kratersee erzeugen",
      run: async () => {
        const c = ses.s.craterLake;
        const r = await new Modal("Kratersee")
          .slider("crater", "Größe des Kraters in %", 30, 100, 5, c.crater)
          .slider("trees", "Wald an den Hängen in %", 0, 100, 10, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opCraterLake(ses, c);
      },
    },
    {
      text: "Karstlandschaft (Kegelhügel) erzeugen",
      run: async () => {
        const c = ses.s.karst;
        const r = await new Modal("Karstlandschaft").slider("hills", "Anzahl Hügel", 1, 40, 1, c.hills).show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opKarst(ses, c);
      },
    },
    {
      text: "Mäander-Fluss erzeugen (fließt in Blickrichtung)",
      run: async () => {
        const c = ses.s.meander;
        const r = await new Modal("Mäander")
          .slider("width", "Flussbreite (halbe Breite)", 1, 8, 1, c.width)
          .slider("bends", "Stärke der Schleifen in %", 0, 100, 10, c.bends)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opMeander(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Basaltsäulen-Küste erzeugen (Meer in Blickrichtung)",
      run: async () => {
        const c = ses.s.basalt;
        const r = await new Modal("Basaltsäulen").slider("size", "Dicke der Säulen", 2, 6, 1, c.size).show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opBasaltColumns(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Tafelberg (Tepui) mit Wasserfällen erzeugen",
      run: async () => {
        const c = ses.s.tepui;
        const r = await new Modal("Tafelberg")
          .slider("falls", "Anzahl Wasserfälle", 0, 6, 1, c.falls)
          .slider("trees", "Wald oben in %", 0, 100, 10, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opTepui(ses, c);
      },
    },
    {
      text: "Salzsee erzeugen",
      run: async () => {
        const c = ses.s.saltflat;
        const r = await new Modal("Salzsee")
          .slider("cells", "Größe der Salzwaben", 3, 12, 1, c.cells)
          .toggle("water", "Flaches Wasser am Rand", c.water)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opSaltFlat(ses, c);
      },
    },
    {
      text: "Sandbank im Meer erzeugen",
      run: async () => {
        const c = ses.s.sandbar;
        const r = await new Modal("Sandbank")
          .slider("size", "Größe der Sandinsel in %", 20, 100, 5, c.size)
          .slider("wood", "Treibholz-Stücke", 0, 12, 1, c.wood)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opSandbar(ses, c);
      },
    },
    {
      text: "Heidelandschaft erzeugen",
      run: async () => {
        const c = ses.s.heath;
        const r = await new Modal("Heidelandschaft")
          .slider("flowers", "Heidekraut in %", 0, 100, 10, c.flowers)
          .slider("boulders", "Anzahl Findlinge", 0, 20, 1, c.boulders)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opHeath(ses, c);
      },
    },
    {
      text: "Sinterterrassen erzeugen (fällt in Blickrichtung ab)",
      run: async () => {
        const c = ses.s.travertine;
        const r = await new Modal("Sinterterrassen").slider("step", "Höhe jeder Stufe", 1, 3, 1, c.step).show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opTravertine(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Tundra mit Frostmustern erzeugen",
      run: async () => {
        const c = ses.s.tundra;
        const r = await new Modal("Tundra")
          .slider("snow", "Schnee in %", 0, 100, 10, c.snow)
          .slider("pools", "Eistümpel in %", 0, 100, 10, c.pools)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opTundra(ses, c);
      },
    },
    {
      text: "Korallenriff unter Wasser erzeugen",
      run: async () => {
        const c = ses.s.reef;
        const r = await new Modal("Korallenriff")
          .slider("density", "Korallen in % (Rest Sand mit Seegras und Tang)", 0, 100, 10, c.density)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opReef(ses, c);
      },
    },
    {
      text: "Bambuswald erzeugen",
      run: async () => {
        const c = ses.s.bamboo;
        const r = await new Modal("Bambuswald")
          .slider("density", "Bambus in % (Rest Lichtungen)", 0, 100, 10, c.density)
          .slider("height", "Höhe der höchsten Halme", 4, 16, 1, c.height)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opBambooForest(ses, c);
      },
    },
    {
      text: "Pilzwald erzeugen",
      run: async () => {
        const c = ses.s.mushrooms;
        const r = await new Modal("Pilzwald")
          .slider("density", "Riesenpilze (Dichte in %)", 10, 100, 10, c.density)
          .slider("red", "Anteil roter Pilze in %", 0, 100, 10, c.red)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opMushroomForest(ses, c);
      },
    },
    {
      text: "Bergsee mit Wasserfall, Bootshaus und Steg (Bach kommt von vorn)",
      run: async () => {
        const c = ses.s.mountainLake;
        const r = await new Modal("Bergsee")
          .slider("lake", "Größe des Sees in %", 10, 100, 5, c.lake)
          .slider("peaks", "Höhe der Berge in %", 30, 100, 5, c.peaks)
          .toggle("boathouse", "Bootshaus mit Steg und Fichten am Ufer", c.boathouse === true)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opMountainLake(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Savanne mit Tafelbergen erzeugen",
      run: async () => {
        const c = ses.s.savanna;
        const r = await new Modal("Savanne")
          .slider("mesas", "Anzahl Tafelberge", 0, 8, 1, c.mesas)
          .slider("trees", "Akazien (Dichte in %)", 0, 100, 10, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opSavanna(ses, c);
      },
    },
    {
      text: "Gletscher mit Spalten erzeugen (fließt in Blickrichtung)",
      run: async () => {
        const c = ses.s.crevasses;
        const r = await new Modal("Gletscherspalten")
          .slider("spacing", "Abstand der Spalten", 5, 24, 1, c.spacing)
          .slider("depth", "Tiefe der Spalten in % der Eisdicke", 20, 100, 5, c.depth)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opCrevasses(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Moorlandschaft erzeugen",
      run: async () => {
        const c = ses.s.bog;
        const r = await new Modal("Moorlandschaft")
          .slider("wet", "Wasserlöcher in %", 0, 100, 5, c.wet)
          .slider("trees", "Tote Bäume (Dichte in %)", 0, 100, 10, c.trees)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opBog(ses, c);
      },
    },
    {
      text: "Kirschblütenhain erzeugen",
      run: async () => {
        const c = ses.s.cherry;
        const r = await new Modal("Kirschblütenhain")
          .slider("trees", "Bäume (Dichte in %)", 0, 100, 10, c.trees)
          .slider("petals", "Blütenteppich in %", 0, 100, 10, c.petals)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opCherryGrove(ses, c);
      },
    },
    {
      text: "Tropfsteinhöhle graben",
      run: async () => {
        const c = ses.s.dripCave;
        const r = await new Modal("Tropfsteinhöhle")
          .slider("density", "Tropfsteine in %", 0, 100, 10, c.density)
          .slider("lake", "Tiefe des Sees (0 = kein See)", 0, 4, 1, c.lake)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opDripCave(ses, c);
      },
    },
    {
      text: "Canyonlandschaft erzeugen (Schlucht in Blickrichtung)",
      run: async () => {
        const c = ses.s.canyonland;
        const r = await new Modal("Canyonlandschaft")
          .slider("width", "Breite des Schluchtbodens", 2, 16, 1, c.width)
          .slider("arms", "Anzahl Seitenarme", 0, 8, 1, c.arms)
          .toggle("river", "Fluss am Boden", c.river)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opCanyonland(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Reisterrassen am Hang anlegen",
      run: async () => {
        const c = ses.s.rice;
        const r = await new Modal("Reisterrassen")
          .slider("step", "Stufenhöhe", 1, 4, 1, c.step)
          .slider("plants", "Reispflanzen in %", 0, 100, 10, c.plants)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opRiceTerraces(ses, c);
      },
    },
    {
      text: "Vulkaninsel mit Lavaströmen und schwarzem Strand",
      run: async () => {
        const c = ses.s.volcanoIsland;
        const r = await new Modal("Vulkaninsel")
          .slider("size", "Größe der Insel in %", 40, 100, 5, c.size)
          .slider("flows", "Anzahl Lavaströme", 1, 8, 1, c.flows)
          .toggle("beach", "Schwarzer Sandstrand mit Palmen", c.beach !== false)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opVolcanoIsland(ses, c);
      },
    },
    {
      text: "Flussdelta erzeugen (Meer in Blickrichtung)",
      run: async () => {
        const c = ses.s.delta;
        const r = await new Modal("Flussdelta")
          .slider("arms", "Anzahl Flussarme", 2, 6, 1, c.arms)
          .slider("width", "Breite des Flusses", 2, 10, 1, c.width)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opDelta(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Dünenfeld erzeugen (Wind in Blickrichtung)",
      run: async () => {
        const c = ses.s.dunes;
        const r = await new Modal("Dünenfeld")
          .slider("height", "Dünenhöhe in % der Auswahlhöhe", 10, 100, 5, c.height)
          .slider("spacing", "Abstand der Dünenkämme", 6, 40, 1, c.spacing)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        const d = p.getViewDirection();
        ops.opDunes(ses, c, { x: d.x, z: d.z });
      },
    },
    {
      text: "Mondlandschaft (Krater) erzeugen",
      run: async () => {
        const c = ses.s.moon;
        const r = await new Modal("Mondlandschaft")
          .slider("count", "Anzahl Krater", 1, 40, 1, c.count)
          .slider("size", "Größe der größten Krater in %", 10, 100, 5, c.size)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opMoon(ses, c);
      },
    },
    {
      text: "Höhlen-Netz graben",
      run: async () => {
        const c = ses.s.caves;
        const r = await new Modal("Höhlen-Netz")
          .slider("tunnels", "Anzahl Gänge", 1, 12, 1, c.tunnels)
          .slider("width", "Breite der Gänge", 2, 8, 1, c.width)
          .slider("chambers", "Kammern (0 = keine)", 0, 10, 1, c.chambers)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opCaves(ses, c);
      },
    },
    {
      text: "Landschaft erzeugen (Gelände füllen)",
      run: async () => {
        const c = ses.s.landscape;
        const r = await new Modal("Landschaft erzeugen")
          .slider("scale", "Größe der Hügel (klein = viele kleine, groß = weite Täler)", 6, 96, 2, c.scale)
          .slider("relief", "Höhe der Berge in % der Auswahlhöhe", 10, 100, 5, c.relief)
          .slider("sea", "Meereshöhe in % (0 = kein Wasser)", 0, 80, 5, c.sea)
          .slider("octaves", "Feinheit (mehr = rauer)", 1, 6, 1, c.octaves)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opLandscape(ses, c);
      },
    },
    {
      text: "Ausdünnen (Ruinen / Verfall)",
      run: async () => {
        const c = ses.s.thin;
        const r = await new Modal("Ausdünnen")
          .slider("percent", "Anteil der Blöcke in %", 1, 100, 1, c.percent)
          .toggle("replace", "Durch aktives Muster ersetzen statt entfernen (z.B. bemooster Bruchstein)", c.replace)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opThin(ses, c);
      },
    },
    { text: "Wände", run: () => ops.opShell(ses, "walls") },
    { text: "Umriss (Hülle)", run: () => ops.opShell(ses, "outline") },
    { text: "Aushöhlen", run: () => ops.opShell(ses, "hollow") },
    {
      text: "Überziehen (Schicht oben drauf)",
      run: async () => {
        const r = await new Modal("Überziehen").slider("d", "Dicke", 1, 5, 1, 1).show(p);
        if (r) ops.opOverlay(ses, r.d);
      },
    },
    { text: "Natürlich machen (Gras/Erde/Stein)", run: () => ops.opNaturalize(ses) },
    {
      text: "Glätten",
      run: async () => {
        const r = await new Modal("Glätten").slider("it", "Stärke (Durchgänge)", 1, 10, 1, 3).show(p);
        if (r) ops.opSmooth(ses, r.it);
      },
    },
    { text: "Kopieren", run: () => ops.opCopy(ses, false) },
    { text: "Ausschneiden", run: () => ops.opCopy(ses, true) },
    {
      text: "Stapeln (in Blickrichtung)",
      run: async () => {
        const d = lookDir(ses);
        const r = await new Modal(`Stapeln nach ${dirName(d)}`)
          .slider("count", "Anzahl Kopien", 1, 64, 1, ses.s.stack.count)
          .slider("gap", "Abstand dazwischen", 0, 32, 1, ses.s.stack.gap)
          .show(p);
        if (!r) return;
        ses.s.stack = { count: r.count, gap: r.gap };
        markDirty(ses);
        ops.opStack(ses, d, r.count, r.gap);
      },
    },
    {
      text: "Array (Versatz + Drehung pro Kopie)",
      run: async () => {
        const r = await new Modal("Array")
          .slider("count", "Anzahl Kopien", 1, 64, 1, 4)
          .slider("dx", "Versatz X (Ost +)", -64, 64, 1, 0)
          .slider("dy", "Versatz Y (hoch +)", -64, 64, 1, 1)
          .slider("dz", "Versatz Z (Süd +)", -64, 64, 1, 0)
          .dropdown(
            "rot",
            "Drehung pro Kopie",
            [
              [0, "keine"],
              [90, "90°"],
              [180, "180°"],
              [270, "270°"],
            ],
            0
          )
          .show(p);
        if (!r) return;
        ops.opArray(ses, v(r.dx, r.dy, r.dz), r.count, r.rot);
      },
    },
    {
      text: "Verschieben (in Blickrichtung)",
      run: async () => {
        const d = lookDir(ses);
        const r = await new Modal(`Verschieben nach ${dirName(d)}`).slider("dist", "Blöcke", 1, 128, 1, ses.s.move.distance).show(p);
        if (!r) return;
        ses.s.move.distance = r.dist;
        markDirty(ses);
        ops.opMove(ses, d, r.dist);
      },
    },
    {
      text: "Drehen / Spiegeln",
      run: () =>
        menu(p, "Drehen / Spiegeln", "Der Inhalt der Auswahl wird an Ort und Stelle gedreht.", [
          { text: "90° im Uhrzeigersinn", run: () => ops.opTransform(ses, 90, "None") },
          { text: "180°", run: () => ops.opTransform(ses, 180, "None") },
          { text: "90° gegen Uhrzeigersinn", run: () => ops.opTransform(ses, 270, "None") },
          { text: "Ost-West spiegeln", run: () => ops.opTransform(ses, 0, "X") },
          { text: "Nord-Süd spiegeln", run: () => ops.opTransform(ses, 0, "Z") },
          {
            text: "Gespiegelte Kopie in Blickrichtung daneben",
            run: async () => {
              const d = cardinal(p.getViewDirection(), true);
              const r = await new Modal(`Gespiegelte Kopie nach ${dirName(d)}`).slider("gap", "Abstand", 0, 32, 1, 0).show(p);
              if (r) ops.opMirrorCopy(ses, d, r.gap);
            },
          },
        ]),
    },
    {
      text: "Zwischenablage verstreuen (z.B. Bäume)",
      run: async () => {
        const c = ses.s.scatter;
        const r = await new Modal("Verstreuen")
          .slider("count", "Anzahl", 1, 100, 1, c.count)
          .slider("spacing", "Mindestabstand", 1, 64, 1, c.spacing)
          .toggle("rotate", "Zufällig drehen", c.rotate)
          .show(p);
        if (!r) return;
        Object.assign(c, r);
        markDirty(ses);
        ops.opScatterClip(ses, c);
      },
    },
    { text: "Analysieren (Blöcke zählen)", run: () => ops.opAnalyze(ses) },
    { text: "Auswahl anpassen …", run: () => adjustSelection(ses) },
    {
      text: "§cAuswahl aufheben",
      run: () => {
        ses.sel = null;
        ses.nextCorner = 1;
        msg(p, "Auswahl aufgehoben.");
      },
    },
  ]);
}

/** @param {import("../core/state.js").Session} ses */
async function adjustSelection(ses) {
  const p = ses.player;
  const sel = ses.sel;
  if (!sel) return err(p, "Keine Auswahl.");
  const d = cardinal(p.getViewDirection());
  await menu(p, "Auswahl anpassen", `Blickrichtung: §e${dirName(d)}§r\n${selInfo(ses)}`, [
    {
      text: "Erweitern in Blickrichtung",
      run: async () => {
        const r = await new Modal("Erweitern").slider("n", "Blöcke", 1, 128, 1, 5).show(p);
        if (!r || !ses.sel) return;
        grow(ses, d, r.n);
      },
    },
    {
      text: "Verkleinern von Blickrichtung",
      run: async () => {
        const r = await new Modal("Verkleinern").slider("n", "Blöcke", 1, 128, 1, 1).show(p);
        if (!r || !ses.sel) return;
        grow(ses, d, -r.n);
      },
    },
    {
      text: "In alle Richtungen vergrößern (3D)",
      run: async () => {
        const r = await new Modal("Aufblasen").slider("n", "Blöcke", 1, 16, 1, 1).show(p);
        if (r) ops.selGrow(ses, r.n);
      },
    },
    {
      text: "In alle Richtungen verkleinern (3D)",
      run: async () => {
        const r = await new Modal("Schrumpfen").slider("n", "Blöcke", 1, 16, 1, 1).show(p);
        if (r) ops.selGrow(ses, -r.n);
      },
    },
    { text: "Auf Oberfläche begrenzen", run: () => ops.selSurface(ses) },
    {
      text: "Nach oben & unten bis zum Weltrand",
      run: () => {
        if (!ses.sel || ses.sel.kind !== "box") return err(p, "Nur für Box-Auswahl.");
        const hr = p.dimension.heightRange;
        ses.sel = boxSel(ses.sel.dim, v(ses.sel.min.x, hr.min, ses.sel.min.z), v(ses.sel.max.x, hr.max - 1, ses.sel.max.z));
        msg(p, selInfo(ses));
      },
    },
    {
      text: "Auswahl verschieben (ohne Inhalt)",
      run: async () => {
        const r = await new Modal("Auswahl verschieben").slider("n", "Blöcke", 1, 128, 1, 1).show(p);
        if (!r || !ses.sel) return;
        ses.sel = shiftSel(ses.sel, v(d.x * r.n, d.y * r.n, d.z * r.n));
        msg(p, selInfo(ses));
      },
    },
    {
      text: "Koordinaten eingeben",
      run: async () => {
        const s = ses.sel;
        const r = await new Modal("Box-Auswahl per Koordinaten")
          .text("a", "Ecke 1 (x y z)", "0 64 0", s ? fmt(s.min) : "")
          .text("b", "Ecke 2 (x y z)", "10 70 10", s ? fmt(s.max) : "")
          .show(p);
        if (!r) return;
        const pa = String(r.a).trim().split(/[\s,]+/).map(Number);
        const pb = String(r.b).trim().split(/[\s,]+/).map(Number);
        if (pa.length !== 3 || pb.length !== 3 || [...pa, ...pb].some((x) => !Number.isFinite(x))) return err(p, "Ungültige Koordinaten.");
        ses.sel = boxSel(p.dimension.id, v(pa[0], pa[1], pa[2]), v(pb[0], pb[1], pb[2]));
        msg(p, selInfo(ses));
      },
    },
  ]);
}

/** Box-Auswahl in eine Richtung vergrößern/verkleinern. @param {import("../core/state.js").Session} ses @param {{x:number,y:number,z:number}} d @param {number} n */
function grow(ses, d, n) {
  const s = ses.sel;
  if (!s) return;
  if (s.kind !== "box") return err(ses.player, "Nur für Box-Auswahl.");
  const min = { ...s.min };
  const max = { ...s.max };
  if (d.x > 0) max.x += n;
  if (d.x < 0) min.x -= n;
  if (d.y > 0) max.y += n;
  if (d.y < 0) min.y -= n;
  if (d.z > 0) max.z += n;
  if (d.z < 0) min.z -= n;
  ses.sel = boxSel(s.dim, min, max);
  const dd = selDims(ses.sel);
  msg(ses.player, `Auswahl: ${dd.x}×${dd.y}×${dd.z}`);
}

// ---------- Zwischenablage ----------
/** @param {import("../core/state.js").Session} ses */
async function clipboardMenu(ses) {
  const p = ses.player;
  const clip = getClip(p);
  await menu(p, "Zwischenablage & Blaupausen", clip ? `Zwischenablage: ${clip.size.x}×${clip.size.y}×${clip.size.z}${clip.name ? " („" + clip.name + "“)" : ""}` : "Zwischenablage ist leer.", [
    { text: "Auswahl kopieren", run: () => ops.opCopy(ses, false) },
    { text: "Auswahl ausschneiden", run: () => ops.opCopy(ses, true) },
    {
      text: "Als Blaupause speichern",
      run: async () => {
        if (!clip) return err(p, "Zwischenablage ist leer.");
        const r = await new Modal("Blaupause speichern").text("name", "Name", "mein_haus", clip.name ?? "").show(p);
        if (!r) return;
        try {
          const n = saveBlueprint(p, String(r.name));
          msg(p, `Blaupause §e${n}§r gespeichert.`);
        } catch (e) {
          err(p, String(e));
        }
      },
    },
    {
      text: "Auswahl direkt als Blaupause speichern",
      run: async () => {
        if (!ses.sel) return err(p, "Keine Auswahl.");
        const r = await new Modal("Auswahl als Blaupause").text("name", "Name", "mein_haus", "").show(p);
        if (!r) return;
        await ops.opCopy(ses, false);
        try {
          const n = saveBlueprint(p, String(r.name));
          msg(p, `Auswahl als Blaupause §e${n}§r gespeichert.`);
        } catch (e) {
          err(p, String(e));
        }
      },
    },
    {
      text: "Blaupausen (laden, umbenennen, löschen)",
      run: () => blueprintMenu(ses),
    },
  ]);
}

/** Blaupausen-Verwaltung. @param {import("../core/state.js").Session} ses */
async function blueprintMenu(ses) {
  const p = ses.player;
  const list = listBlueprints();
  if (!list.length) return err(p, "Noch keine Blaupausen gespeichert.");
  await menu(
    p,
    "Blaupausen",
    `${list.length} gespeichert. Wählen zum Laden, Umbenennen oder Löschen.`,
    list.map((b) => ({
      text: `${b.name}\n§8${b.size.x}×${b.size.y}×${b.size.z} · ${b.author}${b.date ? " · " + b.date : ""}`,
      run: () =>
        menu(p, b.name, `Größe ${b.size.x}×${b.size.y}×${b.size.z}\nvon ${b.author}${b.date ? " am " + b.date : ""}`, [
          {
            text: "Vorschau am Blickziel (15 Sekunden)",
            run: () => {
              ses.bpPreview = { size: rotatedSize(b.size, ses.s.paste.rotation), until: system.currentTick + 300, name: b.name };
              msg(p, "Vorschau-Rahmen (blau) folgt deinem Blick – so groß würde die Blaupause.");
            },
          },
          {
            text: "§aIn Zwischenablage laden",
            run: () => {
              try {
                loadBlueprint(p, b.name);
                msg(p, `Blaupause §e${b.name}§r geladen – mit dem §eBaumeister§r einfügen.`);
              } catch (e) {
                err(p, String(e));
              }
            },
          },
          {
            text: "Umbenennen",
            run: async () => {
              const r = await new Modal("Umbenennen").text("name", "Neuer Name", "burg_tor", b.name).show(p);
              if (!r) return;
              try {
                const n = renameBlueprint(b.name, String(r.name));
                msg(p, `Umbenannt in §e${n}§r.`);
              } catch (e) {
                err(p, String(e));
              }
            },
          },
          {
            text: "§cLöschen",
            run: async () => {
              if (await confirm(p, "Löschen?", `Blaupause „${b.name}“ wirklich löschen?`)) {
                deleteBlueprint(b.name);
                msg(p, "Gelöscht.");
              }
            },
          },
        ]),
    }))
  );
}

// ---------- Verlauf ----------
/** @param {import("../core/state.js").Session} ses */
async function historyMenu(ses) {
  const p = ses.player;
  const h = getHistory(p.id);
  const list = h.undo
    .slice(-10)
    .reverse()
    .map((e, i) => `${i + 1}. ${e.label}`)
    .join("\n");
  await menu(p, "Verlauf", `Letzte Schritte:\n${list || "§7(leer)"}`, [
    { text: "Rückgängig", run: () => doUndo(p, false) },
    { text: "Wiederherstellen", run: () => doUndo(p, true) },
    {
      text: "Zu einem Schritt zurückspringen …",
      run: async () => {
        if (!h.undo.length) return err(p, "Verlauf ist leer.");
        const entries = h.undo.slice(-20).reverse();
        await menu(
          p,
          "Zurückspringen",
          "Alles bis einschließlich des gewählten Schritts wird rückgängig gemacht.",
          entries.map((e, i) => ({
            text: `${i + 1}. ${e.label}`,
            run: async () => {
              for (let k = 0; k <= i; k++) {
                doUndo(p, false);
                await system.waitTicks(2);
                while (getSession(p).busy) await system.waitTicks(2);
              }
            },
          }))
        );
      },
    },
    {
      text: "Mehrere Schritte rückgängig …",
      run: async () => {
        if (h.undo.length < 2) return doUndo(p, false);
        const r = await new Modal("Mehrere Schritte").slider("n", "Anzahl", 1, h.undo.length, 1, 1).show(p);
        if (!r) return;
        for (let i = 0; i < r.n; i++) {
          doUndo(p, false);
          await system.waitTicks(4);
          while (getSession(p).busy) await system.waitTicks(2);
        }
      },
    },
    {
      text: "§cVerlauf löschen",
      run: () => {
        clearHistory(p.id);
        msg(p, "Verlauf gelöscht.");
      },
    },
  ]);
}

// ---------- Fähigkeiten ----------
/** @param {import("../core/state.js").Session} ses */
async function capsMenu(ses) {
  const p = ses.player;
  const c = ses.s.caps;
  const spectator = p.getGameMode() === GameMode.Spectator;
  const r = await new Modal("Fähigkeiten")
    .slider("reach", "Reichweite der Werkzeuge (Blöcke)", 8, 512, 8, ses.s.reach)
    .slider("airDist", "Abstand für Platzieren in der Luft", 2, 32, 1, ses.s.airDist)
    .toggle("liquids", "Wasser, Lava & Pflanzen anvisieren", ses.s.liquids)
    .toggle("farPlace", "Weit platzieren: normale Blöcke auf große Entfernung setzen", c.farPlace)
    .toggle("angel", "Engel-Platzierung: Blöcke in die Luft setzen", c.angel)
    .toggle("replace", "Ersetzen-Modus: angeklickten Block ersetzen statt daneben bauen", c.replace)
    .toggle("nightVision", "Nachtsicht", c.nightVision)
    .toggle("noclip", "Durch Wände fliegen (Zuschauer-Modus)", spectator)
    .toggle("showSel", "Auswahl immer anzeigen (nicht nur mit Werkzeug)", ses.s.showSel)
    .toggle("ops", "Nur Operatoren dürfen Axiom benutzen (Welt-Einstellung)", worldFlag("ops_only"))
    .show(p);
  if (!r) return;
  ses.s.reach = r.reach;
  ses.s.airDist = r.airDist;
  ses.s.liquids = r.liquids;
  ses.s.showSel = r.showSel;
  Object.assign(c, { farPlace: r.farPlace, angel: r.angel, replace: r.replace, nightVision: r.nightVision });
  if (!r.nightVision) p.removeEffect("night_vision");
  if (r.noclip !== spectator) p.setGameMode(r.noclip ? GameMode.Spectator : GameMode.Creative);
  if (r.ops !== worldFlag("ops_only")) setWorldFlag("ops_only", r.ops);
  markDirty(ses);
  msg(p, "Fähigkeiten gespeichert.");
}

// ---------- Symmetrie ----------
/** @param {import("../core/state.js").Session} ses */
async function symmetryMenu(ses) {
  const p = ses.player;
  const s = ses.s.symmetry;
  const r = await new Modal("Symmetrie")
    .toggle("x", "Spiegeln an Nord-Süd-Linie (links/rechts, X)", s.x)
    .toggle("z", "Spiegeln an Ost-West-Linie (vorne/hinten, Z)", s.z)
    .dropdown(
      "center",
      `Mittelpunkt (aktuell: ${s.center ? fmt(s.center) : "keiner"})`,
      [
        ["keep", "Beibehalten"],
        ["look", "Blickziel als Mittelpunkt"],
        ["feet", "Meine Position als Mittelpunkt"],
      ],
      s.center ? "keep" : "look"
    )
    .show(p);
  if (!r) return;
  s.x = r.x;
  s.z = r.z;
  if (r.center === "look") s.center = targetOrAir(p, ses.s).pos;
  else if (r.center === "feet") s.center = v(Math.floor(p.location.x), Math.floor(p.location.y), Math.floor(p.location.z));
  markDirty(ses);
  msg(p, s.x || s.z ? `Symmetrie aktiv um §e${s.center ? fmt(s.center) : "?"}§r – gilt für Werkzeuge und normales Bauen/Abbauen.` : "Symmetrie aus.");
}

// ---------- Welt ----------
/** @param {import("../core/state.js").Session} ses */
async function worldMenu(ses) {
  const p = ses.player;
  const g = world.gameRules;
  const r = await new Modal("Welt")
    .dropdown(
      "time",
      "Tageszeit",
      [
        ["keep", "Nicht ändern"],
        [1000, "Morgen"],
        [6000, "Mittag"],
        [12000, "Sonnenuntergang"],
        [13000, "Nacht"],
        [18000, "Mitternacht"],
        [23000, "Sonnenaufgang"],
      ],
      "keep"
    )
    .toggle("dayCycle", "Tageszeit läuft weiter", g.doDayLightCycle)
    .dropdown(
      "weather",
      "Wetter",
      [
        ["keep", "Nicht ändern"],
        ["clear", "Klar"],
        ["rain", "Regen"],
        ["thunder", "Gewitter"],
      ],
      "keep"
    )
    .toggle("weatherCycle", "Wetter wechselt", g.doWeatherCycle)
    .toggle("mobs", "Monster/Tiere spawnen", g.doMobSpawning)
    .toggle("fire", "Feuer breitet sich aus", g.doFireTick)
    .toggle("grief", "Creeper & Co. zerstören Blöcke", g.mobGriefing)
    .slider("tick", "Zufalls-Tick (Pflanzenwachstum, 0 = aus)", 0, 20, 1, g.randomTickSpeed)
    .toggle("coords", "Koordinaten anzeigen", g.showCoordinates)
    .show(p);
  if (!r) return;
  if (r.time !== "keep") world.setTimeOfDay(r.time);
  if (r.weather !== "keep") p.dimension.setWeather(r.weather === "clear" ? WeatherType.Clear : r.weather === "rain" ? WeatherType.Rain : WeatherType.Thunder, 20 * 60 * 20);
  g.doDayLightCycle = r.dayCycle;
  g.doWeatherCycle = r.weatherCycle;
  g.doMobSpawning = r.mobs;
  g.doFireTick = r.fire;
  g.mobGriefing = r.grief;
  g.randomTickSpeed = r.tick;
  g.showCoordinates = r.coords;
  msg(p, "Welt-Einstellungen übernommen.");
}

// ---------- Hotbar-Sätze ----------
const HOTBAR_KEY = "axiom:hotbars";

/** @param {import("@minecraft/server").Player} p @returns {(({id:string, n:number}|null)[] | null)[]} */
function loadHotbars(p) {
  try {
    const raw = p.getDynamicProperty(HOTBAR_KEY);
    if (typeof raw === "string") return JSON.parse(raw);
  } catch {}
  return Array(9).fill(null);
}

/** @param {import("../core/state.js").Session} ses */
async function hotbarMenu(ses) {
  const p = ses.player;
  const bars = loadHotbars(p);
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const describe = (/** @type {({id:string, n:number}|null)[] | null} */ b) =>
    b
      ? b
          .filter(Boolean)
          .map((x) => /** @type {{id:string}} */ (x).id.replace(/^.*:/, ""))
          .slice(0, 4)
          .join(", ") + (b.filter(Boolean).length > 4 ? " …" : "")
      : "§7leer";
  await menu(
    p,
    "Hotbar-Sätze",
    "Wie bei Axiom: bis zu 9 Hotbars speichern und schnell wechseln.\n§7(Gespeichert werden Item-Art und Anzahl – keine Verzauberungen/Namen.)",
    bars.map((b, i) => ({
      text: `Satz ${i + 1}: ${describe(b)}`,
      run: () =>
        menu(p, `Hotbar-Satz ${i + 1}`, describe(b), [
          {
            text: "§aLaden (aktuelle Hotbar ersetzen)",
            run: () => {
              if (!b) return err(p, "Dieser Satz ist leer.");
              for (let s = 0; s < 9; s++) {
                const e = b[s];
                try {
                  inv.setItem(s, e ? new ItemStack(e.id, Math.max(1, e.n)) : undefined);
                } catch {
                  inv.setItem(s, undefined);
                }
              }
              msg(p, `Hotbar-Satz ${i + 1} geladen.`);
            },
          },
          {
            text: "Aktuelle Hotbar hier speichern",
            run: () => {
              const cur = [];
              for (let s = 0; s < 9; s++) {
                const it = inv.getItem(s);
                cur.push(it ? { id: it.typeId, n: it.amount } : null);
              }
              bars[i] = cur;
              p.setDynamicProperty(HOTBAR_KEY, JSON.stringify(bars));
              msg(p, `Hotbar in Satz ${i + 1} gespeichert.`);
            },
          },
          {
            text: "§cSatz leeren",
            run: () => {
              bars[i] = null;
              p.setDynamicProperty(HOTBAR_KEY, JSON.stringify(bars));
            },
          },
        ]),
    }))
  );
}

// ---------- Hilfe ----------
/** @param {import("../core/state.js").Session} ses */
async function helpMenu(ses) {
  const p = ses.player;
  await menu(
    p,
    "Hilfe",
    "§lSteuerung (Controller)§r\n" +
      "§eBenutzen§r (linker Trigger) = Werkzeug-Aktion\n" +
      "§eSchleichen + Benutzen§r = Werkzeug-Einstellungen\n" +
      "§eSchlagen§r (rechter Trigger) auf Block = Pipette (Block als Muster übernehmen) bzw. Zusatzaktion\n\n" +
      "§lEditor-Modus§r (Axiom-Menü → Editor-Modus an, oder /axiom:editor)\nDie Hotbar wird zur Werkzeugleiste: Tasten 1–8 = Werkzeuge, 9 = Übersicht. Mit Tastatur & Maus: Rechtsklick = Benutzen, Linksklick = Schlagen, Shift = Schleichen. Ausschalten gibt deine Hotbar zurück.\n\n" +
      "§lAblauf§r\n1. Mit Box-/Magischer/Pinsel-Auswahl etwas auswählen\n2. Im Axiom-Menü → Auswahl bearbeiten\n3. Kopieren → mit dem Baumeister einfügen\n4. Fehler? Rückgängig-Werkzeug benutzen\n\n" +
      "§lChat-Befehle§r (PC/Handy): /axiom:menu, /axiom:editor, /axiom:overview, /axiom:undo, /axiom:redo, /axiom:tools, /axiom:guide\n\nWähle ein Werkzeug für Details:",
    [
      { text: "§lHandbuch lesen (Text)", run: () => guideTextMenu(p) },
      { text: "§l3D-Handbuch öffnen", run: () => openGuide(p) },
      ...TOOL_LIST.map((t) => ({ text: t.name, run: () => menu(p, t.name, t.help, [{ text: "OK", run: () => helpMenu(ses) }]) })),
    ]
  );
}

