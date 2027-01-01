// Formen-Werkzeug: Kugel, Quader, Zylinder, Kegel, Pyramiden, Torus, Bogen, Keil, Vieleck, Stern, Herz u.v.m.
import { runEdit } from "../core/edit.js";
import { formatPattern, isSolidId, picker, air } from "../core/pattern.js";
import { markDirty } from "../core/state.js";
import { markBlock, selContains, spawn } from "../core/selection.js";
import { drawFrame } from "./builder.js";
import { groundY, STAIR_DIRS, stairFor } from "./terrain.js";
import { BlockPermutation, system } from "@minecraft/server";
import { err, msg, target, targetOrAir } from "../core/util.js";
import { cardinal, v } from "../core/vec.js";
import { Modal, menu } from "../ui/forms.js";
import { patternMenu } from "../ui/common.js";

export const SHAPES = /** @type {[string,string][]} */ ([
  ["sphere", "Kugel / Ellipsoid"],
  ["hemisphere", "Halbkugel (Kuppel)"],
  ["cuboid", "Quader"],
  ["cylinder", "Zylinder (senkrecht)"],
  ["cone", "Kegel"],
  ["pyramid", "Pyramide"],
  ["fluted", "Säule mit Rillen (Kannelierung, Sockel & Kapitell – Rillen = 2 × Ecken)"],
  ["twist", "Verdrehter Turm (Vieleck, dreht sich nach oben um 90°)"],
  ["crystal", "Kristall (Büschel spitzer Zacken, z.B. aus Amethyst)"],
  ["gear", "Zahnrad (flach, Zähne = Ecken-Regler, Loch in der Mitte)"],
  ["armillary", "Armillarsphäre (drei Ringe + schräger Ring um eine Kugel, Radius X)"],
  ["obelisk", "Obelisk (schlanke Säule, oben schmaler, mit Spitze)"],
  ["torus", "Torus (Ring)"],
  ["arch", "Bogen"],
  ["prism", "Prisma (Dach, entlang X)"],
  ["spiral", "Spirale (Wendelrampe)"],
  ["pillar", "Säule mit Sockel & Kapitell (bis zum Boden)"],
  ["onion", "Zwiebelturm (Kuppel mit Spitze)"],
  ["gothic", "Spitzbogen (gotisches Fenster/Tor, steht vor dir)"],
  ["rose", "Rosettenfenster (Maßwerk-Rad, steht vor dir)"],
  ["barrel", "Tonnengewölbe (Decke, gewölbt entlang Z)"],
  ["groin", "Kreuzgewölbe (Decke, zwei Tonnen über Kreuz)"],
  ["aqueduct", "Aquädukt (zwei Bogenreihen übereinander, Wasserrinne oben – Punkt A → B)"],
  ["pagoda", "Pagode (mehrere Etagen mit geschwungenen Dächern – Radius Y = Etagen)"],
  ["gate", "Burgtor (Torhaus mit Bogen, Fallgitter, zwei Türme – zu dir gedreht)"],
  ["maya", "Maya-Pyramide (Stufen, Treppen an allen 4 Seiten, Tempel oben)"],
  ["lanterndome", "Kuppel mit Laterne (Tambour mit Fensterkranz, Kuppel, Türmchen obendrauf)"],
  ["rocket", "Raketenstartplatz (Rakete auf Startplattform, Startturm mit Leiter)"],
  ["rockcastle", "Burg auf dem Felsen (steiler Fels, Serpentinenweg, Burg oben)"],
  ["dam", "Staudamm mit Stausee (Bogenmauer, Überlauf, See dahinter)"],
  ["cliffgardens", "Hängende Gärten am Felshang (Terrassen, Bach, Treppe)"],
  ["monastery", "Bergkloster am Steilhang (Felsen, Serpentinenweg, Kirche)"],
  ["harbor", "Hafen mit Kai und Kränen (Kaimauer, Kräne, Lagerhaus, Boot)"],
  ["stilts", "Stelzendorf am See (Pfahlbauten, Stege, Einbäume)"],
  ["cablecar", "Bergbahn mit Tal- und Bergstation (Seile, Stützen, Gondel)"],
  ["millhill", "Windmühlenhügel (drei Bockwindmühlen, Feldwege, Felder)"],
  ["rocktemple", "Felsentempel wie Petra (Fassade in der Sandsteinwand)"],
  ["watercastle", "Wasserburg (Burg mit Ecktürmen im Teich, Holzbrücke)"],
  ["summitobs", "Sternwarte auf dem Berggipfel (Serpentine, Terrasse, Kuppel)"],
  ["clifflight", "Leuchtturm-Klippe mit Wärterhaus (Klippe, Strand, Treppe)"],
  ["treevillage", "Baumhaus-Siedlung (fünf Bäume, Plattformen, Hängebrücken)"],
  ["romanfort", "Römisches Kastell (Mauer, vier Tore, Türme, Kasernen)"],
  ["tenshu", "Japanische Burg (Steinsockel, gestufter Turm, Dächer)"],
  ["timbersquare", "Marktplatz mit Fachwerkhäusern (Brunnen, Giebelhäuser)"],
  ["ballcourt", "Aztekischer Ballspielplatz (I-Form, Ringe, Tempelchen)"],
  ["longhouse", "Wikinger-Langhaus mit Hafen (Drachenboot, Steg)"],
  ["greektheater", "Griechisches Theater am Hang (Sitzstufen, Bühnenhaus)"],
  ["chasmbridge", "Abgrund mit Hängebrücke und zwei Wachtürmen"],
  ["circus", "Zirkuszelt (gestreift, Manege, Zuschauerränge)"],
  ["viaduct", "Eisenbahn-Viadukt über ein Tal (Bögen, Gleis, kleiner Zug)"],
  ["joust", "Burg-Turnierplatz (Turnierbahn, Tribüne mit Baldachin, Zelte)"],
  ["sunkentemple", "Unterwasser-Tempelruine (aufs Wasser zielen: Säulenhalle am Grund)"],
  ["chalet", "Bergbauernhof am Hang (Steinsockel, Balkon, Heustadel, Weide)"],
  ["egypt", "Ägyptischer Tempel mit Sphinx (Pylon, Säulenhof, Obelisken)"],
  ["baroque", "Schloss mit Barockgarten (Mittelrisalit, Kuppel, Parterre, Brunnen)"],
  ["hillhomes", "Erdhäuser im Hügel (runde Türen, Fenster, Schornsteine, Gärtchen)"],
  ["icebreaker", "Eisbrecher im Packeis (roter Rumpf, Aufbauten, Fahrrinne)"],
  ["mushcave", "Leuchtende Pilzhöhle (unter der Erde: Riesenpilze, Pilzlicht, Teich)"],
  ["starfort", "Sternförmige Festung (fünf Bastionen, Wassergraben, Tor mit Brücke)"],
  ["clocktower", "Uhrturm mit Glockenspiel am Platz (vier Zifferblätter, Figuren)"],
  ["pyramidcity", "Pyramidenstadt in der Wüste (drei Pyramiden, Statuen-Straße)"],
  ["quaycrane", "Kai mit Portalkran und Lagerhäusern (Container, Satteldächer, Kisten)"],
  ["longship", "Wikinger-Langschiff am Kiesstrand (Drachenkopf, Schilde, Rahsegel)"],
  ["ramptemple", "Zikkurat mit Rampe (drei Terrassen, gerade Freitreppe zu dir, Schrein oben)"],
  ["uwdome", "Unterwasser-Kuppel (aufs Wasser zielen: Glaskuppel am Grund, trocken innen, Schacht nach oben)"],
  ["dutchmill", "Holländische Windmühle (achteckig, Galerie, Kappe, Gitterflügel mit Segeln – zu dir)"],
  ["floatisland", "Schwebende Insel (Wiese mit Baum, Felskegel, Bach stürzt über die Kante)"],
  ["watergate", "Wehrturm mit Wassertor (Torhaus über einem Fluss, Fallgitter im Wasser – in Flussrichtung schauen)"],
  ["winecellar", "Weinkeller (Gewölbe unter der Erde, Treppe, Fässer, Amphoren)"],
  ["arcadecourt", "Arkadenhof mit Brunnen (in die Box-Auswahl: zweistöckige Bogengänge, Brunnen)"],
  ["bigobservatory", "Großes Observatorium (Kuppel mit offenem Spalt, schräges Teleskop)"],
  ["crane", "Hafenkran (Tretradkran mit Ausleger, Kette und Last – Blick zum Wasser)"],
  ["clockgate", "Stadttor mit Uhrturm (Torbogen, Zinnen, Uhr vorn und hinten)"],
  ["station", "Bahnhof mit Gleis (Schienen in Blickrichtung, Bahnsteig mit Dach, Wartehalle)"],
  ["farm", "Bauernhof (Scheune, Silo, Weizenfeld, Koppel, Traktorweg)"],
  ["treehouse", "Baumhaus (Hütte in einer großen Eiche, Leiter, Hängebrücke zum zweiten Baum)"],
  ["chapel", "Kapelle (Spitzbogenfenster, Glockentürmchen, Friedhofsmauer)"],
  ["statuefountain", "Marktbrunnen mit Statue (achteckiges Becken, Figur, Wasserspeier)"],
  ["cabin", "Holzfällerhütte (Blockhaus aus Stämmen, Holzstapel, Hackklotz)"],
  ["castleruin", "Burgruine mit Bergfried (auf einem Hügel, verfallene Mauer, Efeu)"],
  ["watermill", "Wassermühle am Bach (Haus, Mühlrad im Bach, Wasserrinne)"],
  ["carousel", "Karussell (Plattform, gestreiftes Dach, Pferde auf Stangen)"],
  ["lhisland", "Leuchtturm-Insel (aufs Wasser zielen: Felsinsel, Leuchtturm, Steg zu dir)"],
  ["ferris", "Riesenrad (großes Rad mit Speichen und bunten Gondeln, zu dir gedreht)"],
  ["maze", "Labyrinth (in die Box-Auswahl: zufälliges Heckenlabyrinth mit Ein- und Ausgang)"],
  ["balloon", "Heißluftballon (bunte Hülle, Korb an Seilen, schwebt über dem Ziel)"],
  ["sundial", "Sonnenuhr-Platz (runder Platz, Stundensteine, Zeiger nach Norden)"],
  ["windturbine", "Windrad (moderner weißer Turm, Gondel, drei Rotorblätter zu dir)"],
  ["shipwreck", "Schiffswrack (gekippter Holzrumpf halb im Boden, gebrochener Mast)"],
  ["cherryalley", "Kirschblüten-Allee (Weg mit Kirschbäumen beidseits, Punkt A → B)"],
  ["lanternpath", "Steinlaternen-Weg (Trittsteine mit Gartenlaternen im Wechsel, Punkt A → B)"],
  ["teahouse", "Teehaus (japanisches Haus auf Stelzen mit Veranda, Papierwänden und geschwungenem Dach)"],
  ["zengarden", "Zen-Steingarten (in die Box-Auswahl: geharkter Kies mit Felsen und Moosinseln)"],
  ["jpbridge", "Japanische Brücke (hoch gewölbte Holzbrücke mit rotem Geländer, Punkt A → B)"],
  ["tsukubai", "Tsukubai (Steinbecken mit Wasser, Bambusrohr, Kies und Trittsteinen)"],
  ["gardenlantern", "Gartenlaterne (kleine japanische Steinlaterne mit Licht, Höhe = Schaft)"],
  ["torii", "Torii-Tor (zwei Säulen, zwei Querbalken, oben geschwungen – quer vor dir)"],
  ["market", "Marktstände (Reihe kleiner Stände mit bunten Stoffdächern, zu dir)"],
  ["moat", "Burggraben (in die Box-Auswahl: Wassergraben ringsum, Mauer innen, Tor mit Brücke zu dir)"],
  ["stonebridge", "Steinerne Bogenbrücke (mehrere Rundbögen, Punkt A → B über einen Fluss)"],
  ["plaza", "Dorfplatz mit Brunnen (runder gepflasterter Platz, Bänke, Laternen)"],
  ["gardens", "Hängende Gärten (Terrassenbau mit Beeten und herabhängenden Ranken)"],
  ["boathouse", "Bootshaus (auf Pfählen übers Wasser, offenes Tor zur Wasserseite – vom Ufer aus)"],
  ["henge", "Steinkreis (Ring aus großen Steinen mit Decksteinen, Mittelstein)"],
  ["wellhouse", "Brunnenhaus (Fachwerkhäuschen mit Satteldach und Dachreiter mit Glocke)"],
  ["ruin", "Turmruine (halb eingestürzter Rundturm mit Moos und Schutt)"],
  ["drawbridge", "Zugbrücke (Mauer mit Tor, Graben mit Wasser, hochgeklappte Brücke an Ketten – zu dir)"],
  ["greenhouse", "Gewächshaus (in die Box-Auswahl: Glashaus mit Satteldach, Beete, Weg)"],
  ["adcolumn", "Litfaßsäule (runde Säule mit bunten Streifen und Kappe)"],
  ["observatory", "Sternwarte (Rundturm mit Kuppel, Spalt und Fernrohr)"],
  ["stepwell", "Stufenbrunnen (in den Boden versenkt, Terrassen und Treppen bis zum Wasser)"],
  ["amphitheater", "Amphitheater (in die Box-Auswahl: Arena mit ansteigenden Sitzreihen)"],
  ["colonnade", "Säulenreihe mit Gebälk (Punkt A → B)"],
  ["campanile", "Glockenturm (schlank, offene Glockenstube mit Glocke, Pyramidendach)"],
  ["triumph", "Triumphbogen (großer Bogen, zwei Seitenbögen, Aufsatz – steht vor dir)"],
  ["keep", "Burgfried (eckiger Turm, innen Treppe bis aufs Dach mit Zinnen)"],
  ["waterwheel", "Wasserrad (Rad mit Schaufeln und Achse, steht vor dir)"],
  ["pantheon", "Kuppelhalle (Rundbau mit Kuppel, Oberlicht und Säulenvorhalle zu dir)"],
  ["tunnel", "Gewölbe-Tunnel (Rundbogen, Punkt A → B, mit Laternen)"],
  ["outstair", "Turm mit Außentreppe (Treppe läuft außen herum nach oben)"],
  ["fountain", "Zierbrunnen (Becken, Schalen übereinander, Wasser)"],
  ["chandelier", "Kronleuchter (an die Decke zielen: Kette, Ring, Laternen)"],
  ["portal", "Portal-Rahmen (Torbogen mit Lichtern, innen Muster 2 – steht vor dir)"],
  ["cloister", "Kreuzgang (in die Box-Auswahl: Umgang mit Bögen um einen Innenhof)"],
  ["temple", "Säulenhalle / Tempel (in die Box-Auswahl: Stufen, Säulen, Giebeldach)"],
  ["pavilion", "Pavillon (Säulen, Geländer, Zeltdach – Ecken über den Ecken-Regler)"],
  ["straight", "Gerade Treppe mit Podest (Punkt A unten, Punkt B oben)"],
  ["windmill", "Windmühle (Turm, Kegeldach, vier Flügel zu dir)"],
  ["well", "Brunnen (Schacht mit Wasser, Rand, Pfosten & Dach)"],
  ["lighthouse", "Leuchtturm (gestreift, Galerie, Laterne mit Licht)"],
  ["tower", "Turm (Rundturm mit Zinnen, Schießscharten, Spitzdach)"],
  ["winding", "Wendeltreppe mit echten Treppen (Radius X, Höhe = 2×Radius Y+1)"],
  ["wedge", "Keil / Rampe (steigt von dir weg an)"],
  ["tetra", "Dreieck-Pyramide (Tetraeder)"],
  ["octa", "Doppelpyramide (Oktaeder)"],
  ["polygon", "Vieleck-Turm (3–12 Ecken)"],
  ["ziggurat", "Stufenpyramide"],
  ["tube", "Rohr / Walze (liegend)"],
  ["disk", "Scheibe (flacher Kreis)"],
  ["frustum", "Kegelstumpf"],
  ["star", "Stern (steht vor dir)"],
  ["heart", "Herz (steht vor dir)"],
  ["cross", "Kreuz / Plus (steht vor dir)"],
]);

/**
 * Punkt-in-Vieleck-Test (Strahlverfahren).
 * @param {number} x @param {number} y @param {number[][]} poly
 */
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Liefert Test-Funktion (dx,dy,dz) -> innerhalb? und die Ausdehnung.
 * @param {{type:string, rx:number, ry:number, rz:number, pitch?:number, sides?:number, step?:number}} c
 * @returns {{inside:(x:number,y:number,z:number)=>boolean, ext:{x:number,y:number,z:number}, yMin:number}}
 */
export function shapeFn(c) {
  const rx = c.rx + 0.5;
  const ry = c.ry + 0.5;
  const rz = c.rz + 0.5;
  switch (c.type) {
    case "hemisphere":
      return {
        inside: (x, y, z) => y >= 0 && (x * x) / (rx * rx) + (y * y) / (ry * ry) + (z * z) / (rz * rz) <= 1,
        ext: v(c.rx, c.ry, c.rz),
        yMin: 0,
      };
    case "cuboid":
      return { inside: (x, y, z) => Math.abs(x) <= c.rx && Math.abs(y) <= c.ry && Math.abs(z) <= c.rz, ext: v(c.rx, c.ry, c.rz), yMin: -c.ry };
    case "cylinder":
      return { inside: (x, y, z) => Math.abs(y) <= c.ry && (x * x) / (rx * rx) + (z * z) / (rz * rz) <= 1, ext: v(c.rx, c.ry, c.rz), yMin: -c.ry };
    case "cone":
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const f = (c.ry - y) / (2 * c.ry + 1) + 0.5 / (2 * c.ry + 1);
          const a = rx * f;
          const b = rz * f;
          return (x * x) / (a * a) + (z * z) / (b * b) <= 1;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    case "pyramid":
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const f = (c.ry - y) / (2 * c.ry + 1);
          return Math.abs(x) <= c.rx * f + 0.5 && Math.abs(z) <= c.rz * f + 0.5;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    case "torus": {
      // rx = Hauptradius, ry = Rohrradius
      const R = c.rx;
      const r = c.ry + 0.5;
      return {
        inside: (x, y, z) => {
          const q = Math.sqrt(x * x + z * z) - R;
          return q * q + y * y <= r * r;
        },
        ext: v(c.rx + c.ry + 1, c.ry, c.rx + c.ry + 1),
        yMin: -c.ry,
      };
    }
    case "arch": {
      // Halbkreis-Bogen in X-Richtung, Dicke rz (Tiefe), Wandstärke über "hohl"
      return {
        inside: (x, y, z) => y >= 0 && Math.abs(z) <= c.rz && (x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1,
        ext: v(c.rx, c.ry, c.rz),
        yMin: 0,
      };
    }
    case "prism":
      // Dreieckiger Querschnitt (Satteldach): unten breit (rz), oben spitz, Länge rx
      return {
        inside: (x, y, z) => {
          if (Math.abs(x) > c.rx || y < 0 || y > 2 * c.ry) return false;
          const f = 1 - y / (2 * c.ry + 1);
          return Math.abs(z) <= c.rz * f + 0.5;
        },
        ext: v(c.rx, 2 * c.ry, c.rz),
        yMin: 0,
      };
    case "spiral": {
      // Wendelrampe: Radius rx, Breite rz, Höhe 2*ry+1, 12 Blöcke Steigung pro Umdrehung
      const pitch = Math.max(3, c.pitch ?? 12);
      const w = Math.max(1, c.rz);
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const rho = Math.sqrt(x * x + z * z);
          if (rho > c.rx + 0.5 || rho < c.rx - w + 0.5) return false;
          const th = (Math.atan2(z, x) + Math.PI) / (2 * Math.PI);
          const d = (((y + c.ry - th * pitch) % pitch) + pitch) % pitch;
          return d < 1.2;
        },
        ext: v(c.rx, c.ry, c.rx),
        yMin: -c.ry,
      };
    }
    case "barrel":
    case "groin": {
      // Gewölbe-Decke: der Raum unter der Wölbung bleibt frei, darüber bis zur Oberkante massiv (mind. 1 Block Scheitel)
      const ru = Math.max(0.5, c.ry - 0.5);
      const under = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
        const a = (x * x) / (rx * rx) + (y * y) / (ru * ru) < 1;
        if (c.type === "barrel") return a;
        return a || (z * z) / (rz * rz) + (y * y) / (ru * ru) < 1;
      };
      return {
        inside: (x, y, z) => y >= 0 && y <= c.ry && Math.abs(x) <= c.rx && Math.abs(z) <= c.rz && !under(x, y, z),
        ext: v(c.rx, c.ry, c.rz),
        yMin: 0,
      };
    }
    case "gothic": {
      // Spitzbogen: unten senkrechte Seiten, oben zwei Kreisbögen (Radius = Breite), die sich in der Spitze treffen
      const W = c.rx + 0.5;
      const top = c.ry + 0.5;
      const spring = top - W * Math.sqrt(3);
      return {
        inside: (x, y, z) => {
          if (Math.abs(z) > c.rz || Math.abs(x) > c.rx || Math.abs(y) > c.ry) return false;
          if (y < spring) return true;
          const yy = y - spring;
          return (x - W) ** 2 + yy * yy <= 4 * W * W && (x + W) ** 2 + yy * yy <= 4 * W * W;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    }
    case "rose": {
      // Rosette: äußerer Ring, mittlerer Ring, Nabe und Speichen (Anzahl = Ecken-Regler) als steinernes Maßwerk
      const R = Math.max(c.rx, c.ry);
      const n = Math.max(3, c.sides ?? 8);
      return {
        inside: (x, y, z) => {
          if (Math.abs(z) > c.rz) return false;
          const r = Math.hypot(x, y);
          if (r > R + 0.5) return false;
          if (r >= R - 0.5 || r <= 1.2 || Math.abs(r - R * 0.55) < 0.5) return true;
          const seg = (Math.PI * 2) / n;
          const a = ((Math.atan2(y, x) % seg) + seg) % seg;
          return Math.abs(r * Math.sin(Math.min(a, seg - a))) < 0.55;
        },
        ext: v(R, R, c.rz),
        yMin: -R,
      };
    }
    case "onion":
      // Zwiebelform: unten schmaler, in der unteren Hälfte bauchig, dann zur Spitze eingezogen
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const t = (y + c.ry + 0.5) / (2 * c.ry + 1);
          const f = t < 0.35 ? 0.7 + 0.3 * Math.sin((t / 0.35) * (Math.PI / 2)) : Math.pow(Math.max(0, 1 - (t - 0.35) / 0.65), 1.6);
          if (x === 0 && z === 0) return true;
          if (f <= 0) return false;
          return (x * x) / (rx * rx * f * f) + (z * z) / (rz * rz * f * f) <= 1;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    case "wedge":
      // Rampe: vorne (z = -rz) flach, hinten (z = +rz) volle Höhe 2·ry+1
      return {
        inside: (x, y, z) => Math.abs(x) <= c.rx && Math.abs(z) <= c.rz && y >= 0 && y <= Math.max(0, ((z + c.rz + 1) / (2 * c.rz + 1)) * (2 * c.ry + 1) - 1),
        ext: v(c.rx, 2 * c.ry, c.rz),
        yMin: 0,
      };
    case "tetra": {
      // Dreieckige Grundfläche (Umkreisradius rx/rz), Spitze oben
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const f = (c.ry - y + 0.5) / (2 * c.ry + 1);
          const X = x / rx;
          const Z = z / rz - 0.25; // Dreieck mittig in den Hüllquader rücken
          for (let k = 0; k < 3; k++) {
            const a = Math.PI / 2 + (k * 2 * Math.PI) / 3;
            if (X * Math.cos(a) + Z * Math.sin(a) > 0.5 * f + 0.06) return false;
          }
          return true;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    }
    case "octa":
      return { inside: (x, y, z) => Math.abs(x) / rx + Math.abs(y) / ry + Math.abs(z) / rz <= 1, ext: v(c.rx, c.ry, c.rz), yMin: -c.ry };
    case "polygon": {
      const n = Math.max(3, Math.min(12, c.sides ?? 6));
      const ap = Math.cos(Math.PI / n);
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const X = x / rx;
          const Z = z / rz;
          for (let k = 0; k < n; k++) {
            const a = (k * 2 * Math.PI) / n + Math.PI / 2;
            if (X * Math.cos(a) + Z * Math.sin(a) > ap) return false;
          }
          return true;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    }
    case "fluted": {
      // Runde Säule mit senkrechten Rillen, breiterem Sockel und Kapitell
      const R = Math.max(2, Math.max(c.rx, c.rz));
      const n = Math.max(6, Math.min(24, (c.sides ?? 6) * 2));
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const d = Math.hypot(x, z);
          const fromEnd = c.ry - Math.abs(y);
          if (fromEnd === 0) return Math.max(Math.abs(x), Math.abs(z)) <= R + 1; // eckige Platte
          if (fromEnd === 1) return d <= R + 1; // Wulst
          if (d > R + 0.5) return false;
          if (d <= R - 0.5) return true;
          const f = (((Math.atan2(z, x) / (2 * Math.PI)) * n) % 1 + 1) % 1;
          return f >= 0.4; // Rille
        },
        ext: v(R + 1, c.ry, R + 1),
        yMin: -c.ry,
      };
    }
    case "twist": {
      // Vieleck-Turm, dessen Querschnitt sich von unten nach oben um 90° dreht
      const n = Math.max(3, Math.min(12, c.sides ?? 6));
      const ap = Math.cos(Math.PI / n);
      const R = Math.max(c.rx, c.rz);
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const th = c.ry ? ((y + c.ry) / (2 * c.ry)) * (Math.PI / 2) : 0;
          const X = (x * Math.cos(th) + z * Math.sin(th)) / rx;
          const Z = (-x * Math.sin(th) + z * Math.cos(th)) / rz;
          for (let k = 0; k < n; k++) {
            const a = (k * 2 * Math.PI) / n + Math.PI / 2;
            if (X * Math.cos(a) + Z * Math.sin(a) > ap) return false;
          }
          return true;
        },
        ext: v(R, c.ry, R),
        yMin: -c.ry,
      };
    }
    case "crystal": {
      // Büschel aus spitzen Zacken, die von einem Punkt unten ausgehen: einer senkrecht, sechs schräg, drei steil
      const H = Math.max(3, c.ry);
      const rb = Math.max(1, c.rx * 0.35);
      /** @type {[number, number, number, number][]} Richtung (normiert) und Länge */
      const spikes = [[0, 1, 0, 2 * H]];
      for (let k = 0; k < 6; k++) {
        const az = (k * Math.PI) / 3;
        const el = (35 * Math.PI) / 180;
        spikes.push([Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az), 2 * H * 0.6]);
      }
      for (let k = 0; k < 3; k++) {
        const az = (k * 2 * Math.PI) / 3 + Math.PI / 6;
        const el = (65 * Math.PI) / 180;
        spikes.push([Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az), 2 * H * 0.8]);
      }
      const R = Math.ceil(Math.max(c.rx, 2 * H * 0.6 * Math.cos((35 * Math.PI) / 180) + rb));
      return {
        inside: (x, y, z) => {
          const py = y + H; // Ursprung unten
          if (py < 0 || y > H) return false;
          for (const [ux, uy, uz, L] of spikes) {
            const t = x * ux + py * uy + z * uz;
            if (t < -0.5 || t > L) continue;
            const r = Math.hypot(x - ux * t, py - uy * t, z - uz * t);
            if (r <= rb * (1 - Math.max(0, t) / L) + 0.35) return true;
          }
          return false;
        },
        ext: v(R, H, R),
        yMin: -H,
      };
    }
    case "gear": {
      // Flaches Zahnrad in der X-Z-Ebene: Zähne abwechselnd mit Lücken, Loch in der Mitte
      const R = Math.max(3, c.rx);
      const n = Math.max(6, Math.min(24, c.sides ?? 8));
      const rb = R - Math.max(1, Math.round(R * 0.2));
      const rh = Math.max(1, R * 0.25);
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const d = Math.hypot(x, z);
          if (d <= rh) return false;
          const f = (((Math.atan2(z, x) / (2 * Math.PI)) * n) % 1 + 1) % 1;
          return d <= (f < 0.5 ? R + 0.3 : rb + 0.3);
        },
        ext: v(R, c.ry, R),
        yMin: -c.ry,
      };
    }
    case "armillary": {
      // Drei senkrecht gekreuzte Ringe, ein um 23,5° geneigter Ring (Ekliptik) und eine kleine Kugel in der Mitte
      const R = Math.max(2, c.rx);
      const t = 0.7;
      const ball = Math.max(1, R * 0.18);
      const ca = Math.cos((23.5 * Math.PI) / 180);
      const sa = Math.sin((23.5 * Math.PI) / 180);
      const ring = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ n) => Math.hypot(Math.hypot(a, b) - R, n) <= t;
      return {
        inside: (x, y, z) =>
          ring(x, z, y) || ring(x, y, z) || ring(y, z, x) || ring(x, y * sa + z * ca, y * ca - z * sa) || x * x + y * y + z * z <= ball * ball,
        ext: v(R + 1, R + 1, R + 1),
        yMin: -R - 1,
      };
    }
    case "obelisk": {
      // Vierkantiger Schaft, nach oben auf 60 % verjüngt, darauf eine kleine Pyramide (Pyramidion) mit Spitze
      const H = 2 * c.ry + 1;
      const top = 0.6;
      const ph = Math.min(H - 1, Math.max(2, Math.round(Math.max(c.rx, c.rz) * top * 2)));
      const shaft = H - ph;
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const yy = y + c.ry;
          const f = yy < shaft ? 1 - (1 - top) * (shaft > 1 ? yy / (shaft - 1) : 0) : (top * (ph - 1 - (yy - shaft))) / ph;
          return Math.abs(x) <= c.rx * f + 0.5 && Math.abs(z) <= c.rz * f + 0.5;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    }
    case "ziggurat": {
      const st = Math.max(1, c.step ?? 2);
      const H = 2 * c.ry + 1;
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const band = Math.floor((y + c.ry) / st) * st;
          const f = 1 - band / H;
          return Math.abs(x) <= c.rx * f + 0.5 && Math.abs(z) <= c.rz * f + 0.5;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    }
    case "tube":
      // Liegende Walze entlang X (mit „Hohl“ ein Rohr)
      return { inside: (x, y, z) => Math.abs(x) <= c.rx && (y * y) / (ry * ry) + (z * z) / (rz * rz) <= 1, ext: v(c.rx, c.ry, c.rz), yMin: -c.ry };
    case "disk":
      return { inside: (x, y, z) => y === 0 && (x * x) / (rx * rx) + (z * z) / (rz * rz) <= 1, ext: v(c.rx, 0, c.rz), yMin: 0 };
    case "frustum":
      // Kegelstumpf: oben halb so breit wie unten
      return {
        inside: (x, y, z) => {
          if (Math.abs(y) > c.ry) return false;
          const t = c.ry ? (y + c.ry) / (2 * c.ry) : 0;
          const f = 1 - 0.5 * t;
          return (x * x) / (rx * rx * f * f) + (z * z) / (rz * rz * f * f) <= 1;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    case "star": {
      // Fünfzackiger Stern in der X-Y-Ebene, Dicke über Radius Z
      /** @type {number[][]} */
      const poly = [];
      for (let k = 0; k < 10; k++) {
        const a = Math.PI / 2 + (k * Math.PI) / 5;
        const r = k % 2 ? 0.42 : 1;
        poly.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return { inside: (x, y, z) => Math.abs(z) <= c.rz && inPoly(x / rx, y / ry + 0.1, poly), ext: v(c.rx, c.ry, c.rz), yMin: -c.ry };
    }
    case "heart":
      return {
        inside: (x, y, z) => {
          if (Math.abs(z) > c.rz) return false;
          const X = (x / rx) * 1.15;
          const Y = (y / ry) * 1.15 + 0.12;
          const q = X * X + Y * Y - 1;
          return q * q * q - X * X * Y * Y * Y <= 0;
        },
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    case "cross": {
      const w = Math.max(0, Math.round(Math.min(c.rx, c.ry) / 4));
      return {
        inside: (x, y, z) => Math.abs(z) <= c.rz && ((Math.abs(x) <= c.rx && Math.abs(y) <= w) || (Math.abs(y) <= c.ry && Math.abs(x) <= w)),
        ext: v(c.rx, c.ry, c.rz),
        yMin: -c.ry,
      };
    }
    default:
      return { inside: (x, y, z) => (x * x) / (rx * rx) + (y * y) / (ry * ry) + (z * z) / (rz * rz) <= 1, ext: v(c.rx, c.ry, c.rz), yMin: -c.ry };
  }
}

/**
 * Form ggf. nach Blickrichtung drehen: schaut der Spieler nach Osten/Westen, werden X und Z getauscht,
 * damit Bogen, Prisma, Quader usw. immer quer zum Spieler stehen.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 * @returns {ReturnType<typeof shapeFn>}
 */
export function orientedShape(ses, c) {
  let f = shapeFn(c);
  if (c.look) {
    const d = cardinal(ses.player.getViewDirection(), true);
    if (d.x !== 0) {
      const g = f;
      f = { inside: (x, y, z) => g.inside(z, y, x), ext: v(g.ext.z, g.ext.y, g.ext.x), yMin: g.yMin };
    }
  }
  return rotateShape(f, c.yaw ?? 0, c.tilt ?? 0, c.roll ?? 0);
}

/**
 * Form frei drehen: um die senkrechte Achse (yaw), nach vorne kippen (tilt, um X) und seitlich neigen (roll, um Z).
 * Jeder Weltblock wird in die Form zurückgedreht und dort getestet – so entstehen keine Löcher.
 * @param {ReturnType<typeof shapeFn>} f @param {number} yaw @param {number} tilt @param {number} roll Grad
 * @returns {ReturnType<typeof shapeFn>}
 */
export function rotateShape(f, yaw, tilt, roll) {
  if (!yaw && !tilt && !roll) return f;
  const r = Math.PI / 180;
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(yaw * r), Math.sin(yaw * r), Math.cos(tilt * r), Math.sin(tilt * r), Math.cos(roll * r), Math.sin(roll * r)];
  // M = Ry · Rx · Rz (lokal → Welt); zurück mit der Transponierten
  const M = [
    [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
    [cx * sz, cx * cz, -sx],
    [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx],
  ];
  const e = f.ext;
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (const px of [-e.x, e.x])
    for (const py of [f.yMin, e.y])
      for (const pz of [-e.z, e.z]) {
        mx = Math.max(mx, Math.abs(M[0][0] * px + M[0][1] * py + M[0][2] * pz));
        my = Math.max(my, Math.abs(M[1][0] * px + M[1][1] * py + M[1][2] * pz));
        mz = Math.max(mz, Math.abs(M[2][0] * px + M[2][1] * py + M[2][2] * pz));
      }
  return {
    inside: (x, y, z) =>
      f.inside(
        Math.round(M[0][0] * x + M[1][0] * y + M[2][0] * z),
        Math.round(M[0][1] * x + M[1][1] * y + M[2][1] * z),
        Math.round(M[0][2] * x + M[1][2] * y + M[2][2] * z)
      ),
    ext: v(Math.ceil(mx), Math.ceil(my), Math.ceil(mz)),
    yMin: -Math.ceil(my),
  };
}

/** Formen, die unten bei y = 0 beginnen: Anteil von Radius Y an der Höhe (zum Einpassen in eine Auswahl). */
const BASE_SHAPES = /** @type {Record<string, number>} */ ({ hemisphere: 1, arch: 1, prism: 0.5, wedge: 0.5, disk: 0, barrel: 1, groin: 1 });

/**
 * Form genau in eine Auswahl einpassen: Radien aus der Auswahlgröße, Mitte = Mitte der Auswahl.
 * @param {import("../core/state.js").Settings["shape"]} c
 * @param {{min:{x:number,y:number,z:number}, max:{x:number,y:number,z:number}}} sel
 * @returns {{f: ReturnType<typeof shapeFn>, at: (x:number, y:number, z:number) => {x:number,y:number,z:number}}}
 */
export function fitShape(c, sel) {
  const sx = sel.max.x - sel.min.x + 1;
  const sy = sel.max.y - sel.min.y + 1;
  const sz = sel.max.z - sel.min.z + 1;
  const c2 = { ...c, rx: (sx - 1) / 2, ry: (sy - 1) / 2, rz: (sz - 1) / 2 };
  const base = c.type in BASE_SHAPES;
  if (base && BASE_SHAPES[c.type]) c2.ry = (sy - 1) * BASE_SHAPES[c.type];
  if (c.type === "torus") {
    c2.ry = Math.min(c2.ry, (Math.min(sx, sz) - 3) / 4);
    c2.rx = Math.max(0, (Math.min(sx, sz) - 1) / 2 - c2.ry - 1);
  }
  const f = shapeFn(c2);
  const mx = (sel.min.x + sel.max.x) / 2;
  const my = base ? sel.min.y : (sel.min.y + sel.max.y) / 2;
  const mz = (sel.min.z + sel.max.z) / 2;
  // Weltblock → Formkoordinate (bei gerader Größe halbzahlig)
  return { f, at: (x, y, z) => v(x - mx, y - my, z - mz) };
}

/** Größte Form (Blöcke im Hüllquader), für die noch ein genauer Partikel-Umriss berechnet wird. */
const OUTLINE_MAX = 70000;
const OUTLINE_BUDGET = 260;

/**
 * Randpunkte einer Form (Blöcke mit mindestens einer freien Seite), ausgedünnt auf ein Partikel-Budget.
 * Wird zwischengespeichert, solange sich Form und Blickrichtung nicht ändern.
 * @param {import("../core/state.js").Session} ses
 * @returns {number[][] | null} null = zu groß, nur Rahmen zeichnen
 */
export function shapeOutline(ses) {
  const c = ses.s.shape;
  const d = c.look ? cardinal(ses.player.getViewDirection(), true) : v(0, 0, 1);
  const key = JSON.stringify([c.type, c.rx, c.ry, c.rz, c.pitch, c.sides, c.step, c.look && d.x !== 0, c.yaw, c.tilt, c.roll]);
  if (ses.shapeOutline?.key === key) return ses.shapeOutline.pts.length ? ses.shapeOutline.pts : null;
  const f = orientedShape(ses, c);
  const e = f.ext;
  /** @type {number[][]} */
  let pts = [];
  if ((2 * e.x + 1) * (2 * e.y + 1) * (2 * e.z + 1) <= OUTLINE_MAX) {
    for (let x = -e.x; x <= e.x; x++)
      for (let y = -e.y; y <= e.y; y++)
        for (let z = -e.z; z <= e.z; z++) {
          if (!f.inside(x, y, z)) continue;
          if (f.inside(x + 1, y, z) && f.inside(x - 1, y, z) && f.inside(x, y + 1, z) && f.inside(x, y - 1, z) && f.inside(x, y, z + 1) && f.inside(x, y, z - 1))
            continue;
          pts.push([x, y, z]);
        }
    if (pts.length > OUTLINE_BUDGET) {
      const stride = pts.length / OUTLINE_BUDGET;
      /** @type {number[][]} */
      const thin = [];
      for (let i = 0; i < pts.length; i += stride) thin.push(pts[Math.floor(i)]);
      pts = thin;
    }
  }
  ses.shapeOutline = { key, pts };
  return pts.length ? pts : null;
}

/** @param {import("../core/state.js").Session} ses */
function center(ses) {
  const c = ses.s.shape;
  const t = targetOrAir(ses.player, ses.s);
  const f = orientedShape(ses, c);
  if (c.anchor === "base") return v(t.adjacent.x, t.adjacent.y - f.yMin, t.adjacent.z);
  return t.hit ? t.pos : t.adjacent;
}

/**
 * Säule: runder Schaft (Radius X) mit breiterem Sockel unten und Kapitell oben (Muster 2).
 * Auf den Boden zielen = nach oben bauen (Höhe 2×Radius Y + 1); auf Decke/Wand/Luft zielen = nach unten bis zum Boden.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function pillar(ses, c) {
  const t = target(ses.player, ses.s);
  const air0 = targetOrAir(ses.player, ses.s);
  const shaft = picker(ses.s.pattern);
  const deco = picker(ses.s.pattern2);
  const r = c.rx;
  runEdit(ses.player, { label: "Säule", symmetry: true }, function* (es) {
    let bottom;
    let top;
    if (t && t.face === "Up") {
      bottom = t.adjacent.y;
      top = bottom + 2 * c.ry;
    } else {
      // Von oben nach unten bis zum festen Boden
      const start = t ? t.adjacent : air0.pos;
      top = start.y;
      bottom = top;
      for (let y = top - 1; y > top - 128; y--) {
        const id = es.id(start.x, y, start.z);
        if (!id || isSolidId(id)) break;
        bottom = y;
      }
    }
    const base = t ? t.adjacent : air0.pos;
    for (let y = bottom; y <= top; y++) {
      const ring = y === bottom || y === top ? r + 1 : r;
      const pick = y === bottom || y === top ? deco : shaft;
      for (let dx = -ring; dx <= ring; dx++)
        for (let dz = -ring; dz <= ring; dz++) {
          if (dx * dx + dz * dz > ring * ring + ring * 0.8) continue;
          es.set(base.x + dx, y, base.z + dz, pick());
        }
      yield;
    }
  });
}

/**
 * Material einer Form: ein Muster, Verlauf von unten (Muster 1) nach oben (Muster 2) oder Rand aus Muster 2.
 * @param {import("../core/state.js").Session} ses
 * @param {{material?:string, band?:number, sides?:number}} c
 * @param {(x:number, y:number, z:number) => boolean} In Weltkoordinaten
 * @param {number} y0 unterste Höhe @param {number} y1 oberste Höhe (Welt)
 * @param {{x:number, z:number}} [mid] Mitte der Form (für Rippen)
 * @returns {(x:number, y:number, z:number) => import("@minecraft/server").BlockPermutation}
 */
export function paintFn(ses, c, In, y0, y1, mid = { x: 0, z: 0 }) {
  const cx = mid.x;
  const cz = mid.z;
  if (c.material === "carve") {
    // Ausschneiden: die Form wird zu Luft (Loch, Tunnel, Fensteröffnung)
    const A = air();
    return () => A;
  }
  const p1 = picker(ses.s.pattern);
  if (!c.material || c.material === "single") return () => p1();
  const p2 = picker(ses.s.pattern2);
  const w = Math.max(1, c.band ?? 1);
  const band = (/** @type {number} */ n) => Math.floor(n / w) & 1;
  if (c.material === "stripesH") return (x, y, z) => (band(y) ? p2() : p1());
  if (c.material === "stripesV") return (x, y, z) => (band(x + z) ? p2() : p1());
  if (c.material === "timber") {
    // Fachwerk: Rahmen aus Balken (Muster 2) – waagerechte Riegel, senkrechte Ständer und Andreaskreuze in jedem Feld
    const P = w + 2;
    return (x, y, z) => {
      const u = (((x + z) % P) + P) % P;
      const v = (((y - y0) % P) + P) % P;
      return u === 0 || v === 0 || u === v || u === P - v ? p2() : p1();
    };
  }
  if (c.material === "ribs") {
    // Rippen: senkrechte Bänder rund um die Mitte (Anzahl = Ecken-Regler), z.B. Kuppel mit Rippen
    const n = Math.max(3, c.sides ?? 6);
    const seg = (Math.PI * 2) / n;
    const half = Math.min(seg / 2, (seg / 2) * 0.3 * w);
    return (x, y, z) => {
      const r = ((Math.atan2(z - cz, x - cx) % seg) + seg) % seg;
      return r < half || seg - r < half ? p2() : p1();
    };
  }
  if (c.material === "checker") return (x, y, z) => (band(x) ^ band(y) ^ band(z) ? p2() : p1());
  if (c.material === "gradient") {
    const span = Math.max(1, y1 - y0);
    return (x, y, z) => {
      // Fließender Übergang: zufällig gestreut, aber fest pro Block
      const r = (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) / 4294967296;
      return r < (y - y0) / span ? p2() : p1();
    };
  }
  // Rand: Blöcke mit freier Seite aus Muster 2, innen Muster 1
  return (x, y, z) =>
    !In(x + 1, y, z) || !In(x - 1, y, z) || !In(x, y + 1, z) || !In(x, y - 1, z) || !In(x, y, z + 1) || !In(x, y, z - 1) ? p2() : p1();
}

/**
 * Welche Blöcke einer Form werden gesetzt? Voll, hohl (mit Wandstärke, Boden/Deckel offen) oder nur die Kanten.
 * @param {(x:number, y:number, z:number) => boolean} In liegt der Block in der Form?
 * @param {{hollow:boolean, thick:number, open?:string, wire?:boolean}} c
 * @returns {(x:number, y:number, z:number) => boolean}
 */
export function keepFn(In, c) {
  const th = Math.max(1, c.thick);
  if (c.wire) {
    // Drahtgitter: Block liegt an mindestens zwei Seiten (verschiedene Achsen) am Rand
    return (x, y, z) => {
      const ax = !In(x + 1, y, z) || !In(x - 1, y, z) ? 1 : 0;
      const ay = !In(x, y + 1, z) || !In(x, y - 1, z) ? 1 : 0;
      const az = !In(x, y, z + 1) || !In(x, y, z - 1) ? 1 : 0;
      return ax + ay + az >= 2;
    };
  }
  if (!c.hollow) return () => true;
  const openBottom = c.open === "bottom" || c.open === "both";
  const openTop = c.open === "top" || c.open === "both";
  return (x, y, z) =>
    !In(x + th, y, z) ||
    !In(x - th, y, z) ||
    !In(x, y, z + th) ||
    !In(x, y, z - th) ||
    (!openTop && !In(x, y + th, z)) ||
    (!openBottom && !In(x, y - th, z));
}

/**
 * Form zwischen zwei Punkten: Achse (Höhe) der Form läuft von A nach B, Radius X/Z bleibt.
 * @param {import("../core/state.js").Settings["shape"]} c
 * @param {{x:number,y:number,z:number}} A @param {{x:number,y:number,z:number}} B
 */
export function shapeBetween(c, A, B) {
  const d = v(B.x - A.x, B.y - A.y, B.z - A.z);
  const L = Math.hypot(d.x, d.y, d.z);
  const a = L ? v(d.x / L, d.y / L, d.z / L) : v(0, 1, 0);
  // Senkrechte Richtungen zur Achse
  let e1 = Math.abs(a.y) > 0.9 ? v(1, 0, 0) : v(-a.z, 0, a.x);
  const n1 = Math.hypot(e1.x, e1.y, e1.z);
  e1 = v(e1.x / n1, e1.y / n1, e1.z / n1);
  const e2 = v(a.y * e1.z - a.z * e1.y, a.z * e1.x - a.x * e1.z, a.x * e1.y - a.y * e1.x);
  const type = c.type === "tube" ? "cylinder" : c.type;
  const f = shapeFn({ ...c, type, ry: L / 2 });
  const M = v((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  const r = Math.max(c.rx, c.rz) + 1;
  return {
    min: v(Math.floor(Math.min(A.x, B.x) - r), Math.floor(Math.min(A.y, B.y) - r), Math.floor(Math.min(A.z, B.z) - r)),
    max: v(Math.ceil(Math.max(A.x, B.x) + r), Math.ceil(Math.max(A.y, B.y) + r), Math.ceil(Math.max(A.z, B.z) + r)),
    In: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
      const px = x - M.x;
      const py = y - M.y;
      const pz = z - M.z;
      return f.inside(px * e1.x + py * e1.y + pz * e1.z, px * a.x + py * a.y + pz * a.z, px * e2.x + py * e2.y + pz * e2.z);
    },
  };
}

/** Formen, die sich nicht zwischen zwei Punkte legen lassen. */
const NO_AB = ["pillar", "disk", "spiral", "torus", "winding", "tower", "lighthouse", "well", "windmill", "straight", "pavilion", "temple", "lanterndome", "maya", "gate", "pagoda", "aqueduct", "cloister", "portal", "chandelier", "fountain", "outstair", "pantheon", "tunnel", "keep", "waterwheel", "campanile", "triumph", "amphitheater", "colonnade", "observatory", "stepwell", "greenhouse", "adcolumn", "drawbridge", "wellhouse", "ruin", "boathouse", "henge", "gardens", "stonebridge", "plaza", "market", "moat", "gardenlantern", "torii", "jpbridge", "tsukubai", "teahouse", "zengarden", "cherryalley", "lanternpath", "windturbine", "shipwreck", "balloon", "sundial", "ferris", "maze", "carousel", "lhisland", "castleruin", "watermill", "statuefountain", "cabin", "treehouse", "chapel", "station", "farm", "crane", "clockgate", "arcadecourt", "bigobservatory", "watergate", "winecellar", "dutchmill", "floatisland", "ramptemple", "uwdome", "rocket", "rockcastle", "dam", "cliffgardens", "monastery", "harbor", "stilts", "cablecar", "millhill", "rocktemple", "watercastle", "summitobs", "clifflight", "treevillage", "romanfort", "tenshu", "timbersquare", "ballcourt", "longhouse", "greektheater", "chasmbridge", "circus", "viaduct", "joust", "sunkentemple", "chalet", "egypt", "baroque", "hillhomes", "icebreaker", "mushcave", "starfort", "clocktower", "pyramidcity", "quaycrane", "longship"];

/**
 * Zwei-Punkte-Modus: 1. Benutzen = Punkt A, 2. Benutzen = Punkt B und bauen.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildBetween(ses, c) {
  if (NO_AB.includes(c.type)) return err(ses.player, "Diese Form geht nicht zwischen zwei Punkten – nimm z.B. Zylinder, Kegel, Pyramide oder Quader.");
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.pos : t.adjacent;
  if (!ses.shapeA) {
    ses.shapeA = p;
    return msg(ses.player, `Punkt A gesetzt: §e${p.x} ${p.y} ${p.z}§r – jetzt auf Punkt B zielen und benutzen (Schlagen bricht ab).`);
  }
  const A = ses.shapeA;
  ses.shapeA = undefined;
  const g = shapeBetween(c, A, p);
  const keep = keepFn(g.In, c);
  const paint = paintFn(ses, c, g.In, g.min.y, g.max.y, { x: (g.min.x + g.max.x) / 2, z: (g.min.z + g.max.z) / 2 });
  runEdit(ses.player, { label: "Form A→B: " + (SHAPES.find((s) => s[0] === c.type)?.[1] ?? c.type), symmetry: true, region: { min: g.min, max: g.max } }, function* (es) {
    let n = 0;
    for (let x = g.min.x; x <= g.max.x; x++)
      for (let z = g.min.z; z <= g.max.z; z++)
        for (let y = g.min.y; y <= g.max.y; y++) {
          if (!g.In(x, y, z) || !keep(x, y, z)) continue;
          es.set(x, y, z, paint(x, y, z));
          if (++n % 256 === 0) yield;
        }
  });
}

/**
 * Form in die aktuelle Auswahl einpassen und bauen.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildInSelection(ses, c) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Zum Einpassen erst eine Auswahl machen (z.B. Box-Auswahl).");
  const { f, at } = fitShape(c, sel);
  const In = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    const q = at(x, y, z);
    return selContains(sel, x, y, z) && f.inside(q.x, q.y, q.z);
  };
  const keep = keepFn(In, c);
  const paint = paintFn(ses, c, In, sel.min.y, sel.max.y, { x: (sel.min.x + sel.max.x) / 2, z: (sel.min.z + sel.max.z) / 2 });
  runEdit(ses.player, { label: "Form in Auswahl: " + (SHAPES.find((s) => s[0] === c.type)?.[1] ?? c.type), symmetry: true, region: { min: sel.min, max: sel.max } }, function* (es) {
    let n = 0;
    for (let x = sel.min.x; x <= sel.max.x; x++)
      for (let z = sel.min.z; z <= sel.max.z; z++)
        for (let y = sel.min.y; y <= sel.max.y; y++) {
          if (!In(x, y, z) || !keep(x, y, z)) continue;
          es.set(x, y, z, paint(x, y, z));
          if (++n % 256 === 0) yield;
        }
  });
}

/**
 * Wendeltreppe: Mittelsäule (Muster 2) und Stufen aus echten Treppenblöcken, die sich nach oben drehen.
 * Treppenart passend zum Muster (Stein → Steintreppe, Eichenholz → Eichentreppe …). Stufen pro Umdrehung =
 * „Spirale: Höhe pro Umdrehung“. Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function windingStairs(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(2, c.rx);
  const H = 2 * c.ry + 1;
  const per = Math.max(4, c.pitch ?? 12);
  const core = picker(ses.s.pattern2);
  const mat = ses.s.pattern[0]?.id ?? "minecraft:stone";
  let stair = stairFor(mat);
  try {
    BlockPermutation.resolve(stair);
  } catch {
    stair = "minecraft:stone_stairs";
  }
  /** @param {number} dx @param {number} dz */
  const dirOf = (dx, dz) => {
    const [sx, sz] = Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
    return STAIR_DIRS.find(([a, b]) => a === sx && b === sz)?.[2] ?? 0;
  };
  // Geländer passend zum Material: Holz → Zaun der Holzart, sonst Eisengitter
  const wood = /^minecraft:(\w+)_planks$/.exec(mat)?.[1];
  let rail = null;
  if (c.rail !== false) {
    try {
      rail = BlockPermutation.resolve(wood ? `minecraft:${wood}_fence` : "minecraft:iron_bars");
    } catch {
      rail = BlockPermutation.resolve("minecraft:oak_fence");
    }
  }
  runEdit(ses.player, { label: "Wendeltreppe", symmetry: true }, function* (es) {
    for (let k = 0; k < H; k++) {
      const y = base.y + k;
      es.set(base.x, y, base.z, core());
      const a0 = (k / per) * Math.PI * 2;
      const a1 = ((k + 1) / per) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      // Stufe steigt in Drehrichtung an (Tangente)
      const perm = BlockPermutation.resolve(stair, { weirdo_direction: dirOf(-Math.sin(mid), Math.cos(mid)), upside_down_bit: false });
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          if (!dx && !dz) continue;
          const d = Math.hypot(dx, dz);
          if (d > R + 0.5) continue;
          let a = Math.atan2(dz, dx);
          if (a < 0) a += Math.PI * 2;
          const s0 = ((a0 % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          let rel = a - s0;
          if (rel < -1e-9) rel += Math.PI * 2; // Rundungsfehler an der Sektorgrenze nicht als volle Runde werten
          else if (rel < 0) rel = 0;
          if (rel >= a1 - a0) continue;
          es.set(base.x + dx, y, base.z + dz, perm);
          // Geländer am Außenrand der Stufe
          if (rail && d > R - 0.5) es.set(base.x + dx, y + 1, base.z + dz, rail);
        }
      yield;
    }
  });
}

/**
 * Turm-Baukasten: runde Mauer (Muster 1) mit Boden, Schießscharten in alle vier Richtungen, Zinnenkranz oben und
 * auf Wunsch spitzem Kegeldach (Muster 2). Radius X = Turmradius, Höhe = 2 × Radius Y + 1. Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTower(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(2, c.rx);
  const H = Math.max(5, 2 * c.ry + 1);
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const A = air();
  const ring = (/** @type {number} */ dx, /** @type {number} */ dz) => {
    const d = Math.hypot(dx, dz);
    return d <= R + 0.5 && d > R - 0.5;
  };
  runEdit(ses.player, { label: "Turm", symmetry: true }, function* (es) {
    for (let y = 0; y < H; y++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > R + 0.5) continue;
          const x = base.x + dx;
          const z = base.z + dz;
          if (y === 0) {
            es.set(x, base.y, z, wall());
            continue;
          }
          if (!ring(dx, dz)) {
            es.set(x, base.y + y, z, A);
            continue;
          }
          // Schießscharten: schmale Schlitze (2 hoch) in den vier Himmelsrichtungen, alle 5 Blöcke
          const slit = y % 5 === 2 || y % 5 === 3;
          if (slit && y < H - 2 && ((dx === 0 && Math.abs(dz) >= R - 0.5) || (dz === 0 && Math.abs(dx) >= R - 0.5))) es.set(x, base.y + y, z, A);
          else es.set(x, base.y + y, z, wall());
        }
      yield;
    }
    // Tür unten (Richtung Spieler)
    const dir = cardinal(ses.player.getViewDirection(), true);
    for (let y = 1; y <= 2; y++) es.set(base.x - dir.x * R, base.y + y, base.z - dir.z * R, A);
    // Zinnen: jeder zweite Block des Rings eine Lage höher
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++)
        if (ring(dx, dz) && (dx + dz) % 2 === 0) es.set(base.x + dx, base.y + H, base.z + dz, wall());
    yield;
    if (c.roof !== false) {
      // Spitzdach: Kegel, etwas breiter als der Turm, über den Zinnen
      const rr = R + 1;
      const rh = Math.round(rr * 1.6);
      for (let k = 0; k <= rh; k++) {
        const r = rr * (1 - k / (rh + 1));
        for (let dx = -rr; dx <= rr; dx++)
          for (let dz = -rr; dz <= rr; dz++) if (Math.hypot(dx, dz) <= r + 0.3 || (!dx && !dz)) es.set(base.x + dx, base.y + H + 1 + k, base.z + dz, roof());
        yield;
      }
    }
  });
}

/**
 * Aquädukt: 1. Benutzen = Punkt A, 2. Benutzen = Punkt B. Entlang der Hauptrichtung von A nach B zwei Reihen
 * Rundbögen übereinander (unten große, oben je zwei kleine), dazwischen ein Gesims und oben eine Rinne mit Wasser.
 * Alles aus Muster 1. Breite = 2 × Radius X + 1, Höhe = 2 × Radius Y + 1 (mindestens 9).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildAqueduct(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  if (!ses.shapeA) {
    ses.shapeA = p;
    return msg(ses.player, "Aquädukt: Anfang (Punkt A) gesetzt – jetzt auf das Ende (Punkt B) zielen und benutzen.");
  }
  const A = ses.shapeA;
  ses.shapeA = undefined;
  const ddx = p.x - A.x;
  const ddz = p.z - A.z;
  const [sx, sz] = Math.abs(ddx) >= Math.abs(ddz) ? [Math.sign(ddx) || 1, 0] : [0, Math.sign(ddz) || 1];
  const L = Math.abs(sx ? ddx : ddz);
  if (L < 6) return err(ses.player, "Punkt B ist zu nah – das Aquädukt braucht mindestens 7 Blöcke Länge.");
  const W = Math.max(1, c.rx);
  const H = Math.max(9, 2 * c.ry + 1);
  const y0 = Math.min(A.y, p.y);
  const h1 = Math.round((H - 2) * 0.6); // untere Bogenreihe
  const P1 = 6; // Pfeiler (2) + Öffnung (4)
  const P2 = 3; // Pfeiler (1) + Öffnung (2)
  const solid = picker(ses.s.pattern);
  const Air = air();
  const Wt = BlockPermutation.resolve("minecraft:water");
  /** Ist (u, y) in einer Bogenöffnung? @param {number} u @param {number} y @param {number} per @param {number} pier @param {number} yb Unterkante @param {number} th Höhe der Reihe */
  const opening = (u, y, per, pier, yb, th) => {
    if (u >= L - pier + 1) return false; // Endpfeiler
    const q = u % per;
    if (q < pier) return false;
    const r = (per - pier) / 2;
    const x = q - pier + 0.5 - r;
    const spring = yb + th - 1 - r;
    return y <= spring || (y - spring) ** 2 + x * x <= (r - 0.3) ** 2;
  };
  runEdit(ses.player, { label: "Aquädukt", symmetry: true }, function* (es) {
    for (let u = 0; u <= L; u++) {
      for (let w = -W; w <= W; w++) {
        const x = A.x + sx * u - sz * w;
        const z = A.z + sz * u + sx * w;
        for (let y = 0; y < H; y++) {
          let b;
          if (y < h1) b = opening(u, y, P1, 2, 0, h1) ? Air : solid();
          else if (y === h1 || y === H - 2) b = solid(); // Gesims und Boden der Rinne
          else if (y < H - 2) b = opening(u, y, P2, 1, h1 + 1, H - 3 - h1) ? Air : solid();
          else b = Math.abs(w) === W ? solid() : Wt; // Rinne mit Wasser
          es.set(x, y0 + y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Pagode: mehrere Etagen (Muster 1), jede einen Block schmaler als die darunter, mit Eckpfosten, Tür unten zu dir
 * und Fenstern in den oberen Etagen. Über jeder Etage ein weit überstehendes Dach (Muster 2) mit hochgezogenen
 * Ecken, ganz oben ein Spitzdach mit Turmspitze und goldener Kugel.
 * Radius X = halbe Breite unten, Radius Y = Anzahl Etagen (2–9). Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildPagoda(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const n = Math.max(2, Math.min(9, c.ry));
  const fh = 4; // 3 Wand + 1 Dach/Boden
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const A = air();
  const gold = BlockPermutation.resolve("minecraft:gold_block");
  const d = cardinal(ses.player.getViewDirection(), true);
  const rAt = (/** @type {number} */ k) => Math.max(2, R - k);
  runEdit(ses.player, { label: "Pagode", symmetry: true }, function* (es) {
    for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) es.set(base.x + x, base.y, base.z + z, wall());
    for (let k = 0; k < n; k++) {
      const r = rAt(k);
      const y0 = base.y + k * fh;
      // Wände mit Eckpfosten, innen frei
      for (let y = y0 + 1; y <= y0 + 3; y++)
        for (let x = -r; x <= r; x++)
          for (let z = -r; z <= r; z++) {
            const edge = Math.abs(x) === r || Math.abs(z) === r;
            // Fenster: Mitte jeder Seite in den oberen Etagen
            const win = k > 0 && y === y0 + 2 && edge && (x === 0 || z === 0);
            es.set(base.x + x, y, base.z + z, edge && !win ? wall() : A);
          }
      if (k === 0) for (let y = y0 + 1; y <= y0 + 2; y++) es.set(base.x - d.x * r, y, base.z - d.z * r, A);
      // Dach mit Überstand und hochgezogenen Ecken (zugleich Boden der nächsten Etage)
      const er = r + 2;
      const yr = y0 + fh;
      for (let x = -er; x <= er; x++) for (let z = -er; z <= er; z++) es.set(base.x + x, yr, base.z + z, roof());
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) es.set(base.x + sx * er, yr + 1, base.z + sz * er, roof());
      yield;
    }
    // Spitzdach, Turmspitze, goldene Kugel
    const yt = base.y + n * fh;
    let r = rAt(n - 1);
    let y = yt + 1;
    for (; r >= 0; r--, y++) for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) es.set(base.x + x, y, base.z + z, roof());
    es.set(base.x, y, base.z, roof());
    es.set(base.x, y + 1, base.z, roof());
    es.set(base.x, y + 2, base.z, gold);
  });
}

/**
 * Burgtor: massives Torhaus (Muster 1) mit rundem Torbogen in Blickrichtung, halb heruntergelassenem Fallgitter aus
 * Eisengittern, Zinnen obendrauf und zwei runden Flankentürmen mit Plattform und Zinnenkranz.
 * Radius X = halbe Breite des Torhauses, Höhe = 2 × Radius Y + 1, Radius Z = halbe Tiefe. Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildGate(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const H = Math.max(6, 2 * c.ry + 1);
  const D = Math.max(1, c.rz);
  const gw = Math.max(1, Math.floor(R / 3)); // halbe Breite des Durchgangs
  const ph = gw + 2; // gerade Höhe des Durchgangs bis zum Bogenansatz
  const tr = Math.max(2, Math.ceil(R / 2));
  const TH = H + 3;
  const wall = picker(ses.s.pattern);
  const A = air();
  const bars = BlockPermutation.resolve("minecraft:iron_bars");
  const d = cardinal(ses.player.getViewDirection(), true);
  // a = entlang der Durchfahrt (Blickrichtung), l = quer dazu
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const inArch = (/** @type {number} */ l, /** @type {number} */ y) => Math.abs(l) <= gw && (y < ph || (y - ph) ** 2 + l * l <= (gw + 0.5) ** 2);
  runEdit(ses.player, { label: "Burgtor", symmetry: true }, function* (es) {
    // Torhaus mit Durchgang
    for (let y = 0; y < H; y++) {
      for (let l = -R; l <= R; l++)
        for (let a = -D; a <= D; a++) {
          const [x, z] = at(l, a);
          es.set(x, base.y + y, z, inArch(l, y) ? A : wall());
        }
      yield;
    }
    // Fallgitter: knapp hinter der Vorderseite, unten 2 Blöcke frei
    for (let y = 2; y < ph + gw + 1; y++)
      for (let l = -gw; l <= gw; l++) {
        if (!inArch(l, y)) continue;
        const [x, z] = at(l, -D + 1);
        es.set(x, base.y + y, z, bars);
      }
    // Zinnen auf dem Torhaus (Rand, jeder zweite Block)
    for (let l = -R; l <= R; l++)
      for (let a = -D; a <= D; a++) {
        if (Math.abs(l) !== R && Math.abs(a) !== D) continue;
        if ((l + a + R + D) % 2) continue;
        const [x, z] = at(l, a);
        es.set(x, base.y + H, z, wall());
      }
    yield;
    // Flankentürme
    for (const side of [-1, 1]) {
      const cl = side * (R + tr);
      for (let y = 0; y <= TH; y++) {
        for (let dl = -tr; dl <= tr; dl++)
          for (let da = -tr; da <= tr; da++) {
            const dd = Math.hypot(dl, da);
            if (dd > tr + 0.5) continue;
            const ring = dd > tr - 0.5;
            const [x, z] = at(cl + dl, da);
            if (y === TH) {
              if (ring && (dl + da + tr) % 2 === 0) es.set(x, base.y + y, z, wall());
            } else if (y === 0 || y === TH - 1 || ring) es.set(x, base.y + y, z, wall());
            else es.set(x, base.y + y, z, A);
          }
        yield;
      }
    }
  });
}

/**
 * Maya-Pyramide: Stufenpyramide (Muster 1) mit breiten Treppen aus echten Treppenblöcken an allen vier Seiten, die bis
 * zur obersten Plattform führen, und einem kleinen Tempel (Muster 2) mit vier Türen, Flachdach und Dachkamm.
 * Radius X = halbe Breite unten, „Stufenpyramide: Stufenhöhe“ = Höhe jeder Stufe. Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildMaya(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(5, c.rx);
  const th = Math.max(1, Math.min(4, c.step ?? 2));
  const n = Math.floor((R - 3) / 2) + 1; // Anzahl Stufen, oben bleibt eine Plattform mit halber Breite ≥ 3
  const Rt = R - 2 * (n - 1);
  const Ht = n * th;
  const body = picker(ses.s.pattern);
  const temple = picker(ses.s.pattern2);
  const A = air();
  const mat = ses.s.pattern[0]?.id ?? "minecraft:stone";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:stone_stairs";
  }
  /** Treppe, die zur Mitte hin ansteigt. @param {number} sx @param {number} sz */
  const stairTo = (sx, sz) => BlockPermutation.resolve(stairId, { weirdo_direction: STAIR_DIRS.find(([a, b]) => a === sx && b === sz)?.[2] ?? 0, upside_down_bit: false });
  runEdit(ses.player, { label: "Maya-Pyramide", symmetry: true }, function* (es) {
    // Stufenkörper
    for (let k = 0; k < n; k++) {
      const r = R - 2 * k;
      for (let y = k * th; y < (k + 1) * th; y++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) es.set(base.x + dx, base.y + y, base.z + dz, body());
      yield;
    }
    // Treppen an allen vier Seiten (3 breit), darunter massiv
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const step = stairTo(-nx, -nz);
      for (let j = 0; j < Ht; j++) {
        const dist = Rt + Ht - j;
        for (let w = -1; w <= 1; w++) {
          const x = base.x + nx * dist + nz * w;
          const z = base.z + nz * dist + nx * w;
          for (let y = 0; y < j; y++) es.set(x, base.y + y, z, body());
          es.set(x, base.y + j, z, step);
          es.set(x, base.y + j + 1, z, A);
          es.set(x, base.y + j + 2, z, A);
        }
      }
      yield;
    }
    // Tempel oben: Wände 3 hoch, Türen in alle Richtungen, Flachdach, Dachkamm
    const tr = Rt - 1;
    const y0 = base.y + Ht;
    for (let y = 0; y < 3; y++)
      for (let dx = -tr; dx <= tr; dx++)
        for (let dz = -tr; dz <= tr; dz++) {
          const wall = Math.abs(dx) === tr || Math.abs(dz) === tr;
          const door = y < 2 && (dx === 0 || dz === 0);
          es.set(base.x + dx, y0 + y, base.z + dz, wall && !door ? temple() : A);
        }
    for (let dx = -tr; dx <= tr; dx++) for (let dz = -tr; dz <= tr; dz++) es.set(base.x + dx, y0 + 3, base.z + dz, temple());
    for (let k = 1; k <= 2; k++) for (let w = -(tr - k); w <= tr - k; w++) es.set(base.x + w, y0 + 3 + k, base.z, temple());
  });
}

/**
 * Kuppel mit Laterne (wie bei Kirchen): runder Boden und Tambour (Muster 1) mit Fensterkranz aus Glas
 * (Anzahl = Ecken-Regler), darauf eine hohle Kuppel (Muster 2) mit Öffnung oben und darüber die Laterne – ein kleines
 * Türmchen aus Pfosten und Glas mit Licht, Spitzdach (Muster 2) und Blitzableiter als Spitze.
 * Radius X = Kuppelradius, Radius Y = Höhe des Tambours. Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildLanternDome(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const hd = Math.max(2, c.ry);
  const nWin = Math.max(4, Math.min(12, c.sides ?? 8));
  const wall = picker(ses.s.pattern);
  const dome = picker(ses.s.pattern2);
  const A = air();
  const glass = BlockPermutation.resolve("minecraft:glass");
  let light;
  try {
    light = BlockPermutation.resolve("minecraft:lantern", { hanging: true });
  } catch {
    light = BlockPermutation.resolve("minecraft:sea_lantern");
  }
  let rod;
  try {
    rod = BlockPermutation.resolve("minecraft:lightning_rod");
  } catch {
    rod = BlockPermutation.resolve("minecraft:iron_bars");
  }
  const lr = Math.max(1, Math.round(R / 4));
  const yc = base.y + hd; // Mittelpunkt der Kuppel = Oberkante des Tambours
  const top = yc + R;
  /** Liegt die Spalte in einem Fenster? (Winkelabstand zur nächsten Fenstermitte) @param {number} dx @param {number} dz */
  const inWindow = (dx, dz) => {
    const a = Math.atan2(dz, dx);
    const step = (2 * Math.PI) / nWin;
    const rel = ((a % step) + step) % step;
    return Math.min(rel, step - rel) * Math.hypot(dx, dz) < 0.75;
  };
  runEdit(ses.player, { label: "Kuppel mit Laterne", symmetry: true }, function* (es) {
    // Boden und Tambour mit Fensterkranz (mittlere Reihen)
    for (let y = 0; y <= hd; y++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > R + 0.5) continue;
          const x = base.x + dx;
          const z = base.z + dz;
          if (y === 0) es.set(x, base.y, z, wall());
          else if (d <= R - 0.5) es.set(x, base.y + y, z, A);
          else if (y > (hd >= 3 ? 1 : 0) && y < hd && inWindow(dx, dz)) es.set(x, base.y + y, z, glass);
          else es.set(x, base.y + y, z, wall());
        }
      yield;
    }
    // Hohle Kuppel mit Öffnung (Opaion) unter der Laterne
    for (let dy = 1; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const h = Math.hypot(dx, dz);
          const d = Math.hypot(h, dy);
          if (d > R + 0.5) continue;
          const shell = d > R - 1;
          es.set(base.x + dx, yc + dy, base.z + dz, shell && h > lr - 0.5 ? dome() : A);
        }
      yield;
    }
    // Laterne: Ring aus Pfosten (Muster 1) und Glas, 3 hoch, unten bis auf die Kuppel verlängert
    for (let dx = -lr; dx <= lr; dx++)
      for (let dz = -lr; dz <= lr; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > lr + 0.5) continue;
        if (d <= lr - 0.5) {
          for (let y = top + 1; y <= top + 3; y++) es.set(base.x + dx, y, base.z + dz, A);
          continue;
        }
        const post = dx === 0 || dz === 0 || (lr > 1 && Math.abs(dx) === Math.abs(dz));
        const from = yc + Math.floor(Math.sqrt(Math.max(0, R * R - d * d)));
        for (let y = from; y <= top + 3; y++) es.set(base.x + dx, y, base.z + dz, post || y <= top ? wall() : glass);
      }
    yield;
    // Spitzdach der Laterne, Licht darunter, Blitzableiter obendrauf
    const cr = lr + 1;
    for (let k = 0; k <= cr; k++) {
      const r = cr - k;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.hypot(dx, dz) <= r + 0.3) es.set(base.x + dx, top + 4 + k, base.z + dz, dome());
    }
    es.set(base.x, top + 3, base.z, light);
    es.set(base.x, top + 5 + cr, base.z, rod);
  });
}

/** Feste Zufallszahl 0..1 für eine Stelle (gleiches Ergebnis beim Wiederholen). @param {number} a @param {number} b @param {number} c */
function hashAt(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Raketenstartplatz: auf den Boden zielen. Eine Startplattform aus grauem Beton mit Flammenschacht, darauf eine
 * weiße Rakete mit roten Ringen, roten Flossen, Triebwerk und Spitze; daneben (links) ein Startturm aus Eisen mit
 * Gitterstreben, Leiter innen und einem Zugangsarm zur Rakete. Radius Y = Raketenhöhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildRocketPad(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const H = Math.max(12, Math.min(60, 2 * c.ry + 8));
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const white = P("minecraft:white_concrete");
  const red = P("minecraft:red_concrete");
  const pad = P("minecraft:gray_concrete");
  const iron = P("minecraft:iron_block");
  const bars = P("minecraft:iron_bars");
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const y0 = base.y;
  const yb = y0 + 2; // Unterkante des Rumpfs
  runEdit(ses.player, { label: "Raketenstartplatz", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Plattform 17×13, in der Mitte ein Flammenschacht
    for (let l = -8; l <= 8; l++)
      for (let f = -6; f <= 6; f++) {
        put(l, f, y0 - 1, Math.abs(l) <= 1 && Math.abs(f) <= 1 ? P("minecraft:blackstone") : pad);
        for (let y = y0; y <= y0 + H + 6; y++) put(l, f, y, A);
      }
    // Rumpf: Zylinder Radius 2, rote Ringe
    for (let y = yb; y < yb + H; y++)
      for (let l = -2; l <= 2; l++)
        for (let f = -2; f <= 2; f++) {
          if (Math.hypot(l, f) > 2.3) continue;
          const ring = (y - yb) % 6 === 4;
          put(l, f, y, ring ? red : white);
        }
    yield;
    // Spitze
    for (let k = 0; k < 4; k++) {
      const r = 2.3 - k * 0.7;
      for (let l = -2; l <= 2; l++) for (let f = -2; f <= 2; f++) if (Math.hypot(l, f) <= r) put(l, f, yb + H + k, k >= 2 ? red : white);
    }
    put(0, 0, yb + H + 4, P("minecraft:lightning_rod"));
    // Triebwerk und Flossen
    put(0, 0, yb - 1, P("minecraft:blast_furnace"));
    for (const [l, f] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(l, f, yb - 1, iron);
    for (const [l, f] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      for (let k = 3; k <= 4; k++)
        for (let y = 0; y <= 4 - (k - 3) * 2; y++) put(l * k, f * k, yb - 1 + y, red);
    yield;
    // Startturm links (l = -7 … -5), 3×3 aus Eisen mit Gitter, Leiter innen an der Rückwand (zeigt zur Rakete)
    const facing = sx > 0 ? 5 : sx < 0 ? 4 : sz > 0 ? 3 : 2;
    const ladder = P("minecraft:ladder", { facing_direction: facing });
    for (let y = y0; y <= yb + H; y++)
      for (let l = -7; l <= -5; l++)
        for (let f = -1; f <= 1; f++) {
          const corner = (l === -7 || l === -5) && Math.abs(f) === 1;
          const inner = l === -6 && f === 0;
          if (corner) put(l, f, y, iron);
          else if (inner) put(l, f, y, ladder);
          else if (l === -7 && f === 0) put(l, f, y, (y - y0) % 4 === 0 ? iron : bars); // Rückwand für die Leiter
          else if ((y - y0) % 4 === 0) put(l, f, y, iron);
          else put(l, f, y, bars);
        }
    // Zugangsarm oben: Durchgang in der Turmwand und Steg aus Eisen bis an die Rakete
    const ay = yb + H - 3;
    put(-5, 0, ay, A);
    put(-5, 0, ay + 1, A);
    for (const l of [-5, -4, -3]) put(l, 0, ay - 1, iron);
  });
}

/**
 * Burg auf dem Felsen: auf den Boden zielen. Ein steiler, unregelmäßiger Felsen aus Stein und Andesit wächst nach oben
 * schmaler, um ihn windet sich ein in den Fels gehauener Serpentinenweg bis oben. Auf dem Plateau steht eine Burg aus
 * Muster 1: Ringmauer mit Zinnen und Tor am Ende des Wegs, in der Mitte ein Bergfried mit Tür und Zinnen.
 * Radius X = Felsradius, Radius Y = Felshöhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildRockCastle(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const Rr = Math.max(7, Math.min(20, c.rx));
  const Hr = Math.max(8, Math.min(40, 2 * c.ry + 4));
  const wall = picker(ses.s.pattern);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const cx = base.x;
  const cz = base.z;
  const y0 = base.y;
  const topY = y0 + Hr - 1; // Plateau-Oberfläche
  const rAt = (/** @type {number} */ h, /** @type {number} */ ang) => Rr * (1 - 0.4 * (h / Hr)) * (1 + 0.06 * Math.sin(3 * ang + h * 0.3));
  const rTop = Rr * 0.6;
  runEdit(ses.player, { label: "Burg auf dem Felsen", symmetry: true }, function* (es) {
    // Fels
    for (let dx = -Rr - 1; dx <= Rr + 1; dx++)
      for (let dz = -Rr - 1; dz <= Rr + 1; dz++) {
        const ang = Math.atan2(dz, dx);
        const dd = Math.hypot(dx, dz);
        for (let h = 0; h < Hr; h++) {
          if (dd > rAt(h, ang)) continue;
          const y = y0 + h;
          es.set(cx + dx, y, cz + dz, P(h === Hr - 1 ? "minecraft:grass_block" : hashAt(cx + dx, y, cz + dz) < 0.3 ? "minecraft:andesite" : "minecraft:stone"));
        }
      }
    yield;
    // Serpentinenweg: Schraube um den Fels, 1,25 Umläufe, in den Fels gehauen
    const turns = 1.25;
    const a0 = 0;
    let endAng = 0;
    const steps = Math.ceil(Hr * 10);
    for (let i = 0; i <= steps; i++) {
      const tt = i / steps;
      const h = Math.min(Hr - 1, Math.floor(tt * (Hr - 1)));
      const ang = a0 + tt * turns * Math.PI * 2;
      endAng = ang;
      const r = rAt(h, ang) - 1;
      const px = cx + Math.cos(ang) * r;
      const pz = cz + Math.sin(ang) * r;
      for (let ox = -1; ox <= 1; ox++)
        for (let oz = -1; oz <= 1; oz++) {
          const x = Math.round(px + ox * 0.7);
          const z = Math.round(pz + oz * 0.7);
          es.set(x, y0 + h, z, P("minecraft:gravel"));
          for (let y = y0 + h + 1; y <= Math.min(topY, y0 + h + 3); y++) es.set(x, y, z, A);
        }
    }
    yield;
    // Ringmauer auf dem Plateau, Tor am Ende des Wegs
    const gx = cx + Math.cos(endAng) * (rTop - 0.5);
    const gz = cz + Math.sin(endAng) * (rTop - 0.5);
    for (let dx = -Rr; dx <= Rr; dx++)
      for (let dz = -Rr; dz <= Rr; dz++) {
        const dd = Math.hypot(dx, dz);
        if (Math.abs(dd - (rTop - 0.5)) > 0.5) continue;
        const x = cx + dx;
        const z = cz + dz;
        const gate = Math.hypot(x - gx, z - gz) < 1.8;
        for (let y = 1; y <= 4; y++) es.set(x, topY + y, z, gate && y <= 3 ? A : wall());
        if ((dx + dz) % 2 === 0) es.set(x, topY + 5, z, wall());
      }
    // Bergfried in der Mitte
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        for (let y = 1; y <= 9; y++) {
          let b = edge ? wall() : A;
          if (dz === 2 && dx === 0 && y <= 2) b = A;
          if (edge && y === 6 && (dx === 0 || dz === 0)) b = A; // Schießscharten
          es.set(cx + dx, topY + y, cz + dz, b);
        }
        if (edge && (dx + dz) % 2 === 0) es.set(cx + dx, topY + 10, cz + dz, wall());
        if (!edge) es.set(cx + dx, topY + 9, cz + dz, wall());
      }
  });
}

/**
 * Staudamm mit Stausee: auf den Boden zielen, in Blickrichtung liegt der See. Eine gebogene Bogenstaumauer aus
 * hellgrauem Beton (unten dick, oben schmal, zum See hin gewölbt) sperrt ein Tal zwischen zwei Felswänden ab. Oben
 * führt eine Dammkrone mit Geländer und Laternen entlang, in der Mitte läuft Wasser über einen Überlauf. Dahinter liegt
 * der gestaute See, dessen Grund nach hinten ansteigt; vor der Mauer ein Tosbecken, ein Abfluss und ein Krafthaus.
 * Radius X = halbe Breite der Mauer, Radius Y = Höhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildDam(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(8, Math.min(24, c.rx));
  const H = Math.max(8, Math.min(30, 2 * c.ry + 4));
  const L = W + 14; // Länge des Sees
  const Rc = W * 1.5;
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const conc = P("minecraft:light_gray_concrete");
  const water = P("minecraft:water");
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, a = vom Spieler weg (zum See)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1; // Talboden
  const yc = g0 + H; // Dammkrone
  const wl = yc - 1; // Wasserspiegel
  const aC = (/** @type {number} */ l) => Math.sqrt(Math.max(0, Rc * Rc - l * l)) - Rc;
  const th = (/** @type {number} */ y) => 2 + 3 * (1 - (y - g0) / H); // Dicke der Mauer
  runEdit(ses.player, { label: "Staudamm", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    const rock = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y) => P(hashAt(l * 7 + a, y, a) < 0.3 ? "minecraft:andesite" : hashAt(a, l, y) < 0.08 ? "minecraft:mossy_cobblestone" : "minecraft:stone");
    for (let l = -W - 8; l <= W + 8; l++) {
      const k = Math.abs(l) - W;
      for (let a = -14; a <= L + 4; a++) {
        if (k >= 1) {
          // Felswände des Tals: innen senkrecht bis über die Krone, nach außen abfallend
          const top = g0 + Math.max(1, k <= 3 ? H + 1 + Math.round(hashAt(l, a, 3) * 2) : H + 1 - (k - 3) * Math.round(H / 5));
          for (let y = g0; y <= top; y++) put(l, a, y, y === top ? P("minecraft:grass_block") : rock(l, a, y));
          continue;
        }
        const ac = aC(l);
        const up = a > ac;
        // See: Grund steigt nach hinten an; Unterwasser: Talboden mit Abfluss und Tosbecken
        const fl = up ? g0 + Math.max(0, Math.round(((a - L * 0.4) / (L * 0.6)) * (H + 1))) : g0;
        const foot = ac - th(g0) / 2; // luftseitiger Mauerfuß
        const pool = !up && Math.abs(l) <= 2 && a >= foot - 4 && a < foot;
        const river = !up && (Math.abs(l) <= 1 || pool);
        if (!up) {
          put(l, a, g0 - 1, pool ? water : P(river ? "minecraft:gravel" : "minecraft:dirt"));
          if (pool) put(l, a, g0 - 2, P("minecraft:gravel"));
        }
        for (let y = g0; y <= yc + 3; y++) {
          const half = y === yc ? 1.5 : th(y) / 2;
          if (y <= yc && Math.abs(a - ac) <= half) put(l, a, y, y === yc ? P("minecraft:smooth_stone") : conc);
          else if (up && y < fl) put(l, a, y, rock(l, a, y));
          else if (up && y === fl) put(l, a, y, P(fl >= wl ? "minecraft:grass_block" : hashAt(l, a, 5) < 0.5 ? "minecraft:sand" : "minecraft:gravel"));
          else if (up && y <= wl) put(l, a, y, water);
          else if (!up && y === g0) put(l, a, y, river ? water : P("minecraft:grass_block"));
          else put(l, a, y, A);
        }
      }
      yield;
    }
    // Dammkrone: Geländer auf beiden Seiten, Laternen
    for (let l = -W; l <= W; l++) {
      const ac = aC(l);
      const lo = Math.ceil(ac - 1.5);
      const hi = Math.floor(ac + 1.5);
      for (const a of [lo, hi]) put(l, a, yc + 1, P("minecraft:iron_bars"));
      if (l % 6 === 0 && l !== 0) put(l, hi, yc + 2, P("minecraft:lantern"));
    }
    // Überlauf in der Mitte: Kerbe in der Krone, Wasser läuft über die Luftseite
    for (let l = -1; l <= 1; l++) {
      const ac = aC(l);
      for (let a = Math.ceil(ac - 1.5); a <= Math.floor(ac + 1.5); a++) {
        put(l, a, yc + 1, A);
        put(l, a, yc, water);
        put(l, a, yc - 1, conc);
      }
    }
    yield;
    // Krafthaus am Fuß der Mauer (rechts vom Abfluss)
    const ha = Math.floor(aC(7) - th(g0) / 2) - 1;
    for (let l = 3; l <= 7; l++)
      for (let a = ha - 4; a <= ha; a++)
        for (let y = g0; y <= g0 + 5; y++) {
          const edge = l === 3 || l === 7 || a === ha - 4 || a === ha;
          let b = y === g0 ? conc : y === g0 + 5 ? P("minecraft:gray_concrete") : edge ? P("minecraft:white_concrete") : A;
          if (edge && y === g0 + 3 && (l === 5 || a === ha - 2)) b = P("minecraft:glass");
          if (l === 3 && a === ha - 2 && (y === g0 + 1 || y === g0 + 2)) b = A; // Tür zum Fluss
          put(l, a, y, b);
        }
  });
}

/**
 * Hängende Gärten am Felshang: auf den Boden zielen, in Blickrichtung steigt der Hang an. Eine Felswand ist in
 * Terrassen gestuft; jede Terrasse ist ein Garten mit Gras, Blumen und Azaleen hinter einer bemoosten Brüstung, und
 * an den Stufen hängen Ranken herab. In der Mitte fließt ein Bach von einer Quelle oben in Rinnen über alle Terrassen
 * und fällt als kleiner Wasserfall von Stufe zu Stufe in ein Becken unten; rechts führt eine Treppe bis nach oben.
 * Radius X = halbe Breite, Radius Y = Höhe (× 2, je Terrasse 3 Blöcke).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildCliffGardens(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(5, Math.min(20, c.rx));
  const n = Math.max(3, Math.min(10, Math.round((2 * c.ry + 4) / 3)));
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const water = P("minecraft:water");
  const grass = P("minecraft:grass_block");
  const parapet = P("minecraft:mossy_stone_bricks");
  const sdir = STAIR_DIRS.find(([x, z]) => x === d.x && z === d.z)?.[2] ?? 0;
  const stair = P("minecraft:mossy_stone_brick_stairs", { weirdo_direction: sdir, upside_down_bit: false });
  const vineBits = d.x > 0 ? 8 : d.x < 0 ? 2 : d.z > 0 ? 1 : 4; // Ranke hängt an der Wand in Blickrichtung
  const vine = P("minecraft:vine", { vine_direction_bits: vineBits });
  const PLANTS = ["minecraft:poppy", "minecraft:allium", "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:lily_of_the_valley", "minecraft:azalea", "minecraft:flowering_azalea", "minecraft:short_grass"];
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const s = (/** @type {number} */ k) => -4 * (n - k); // Vorderkante der Terrasse k (k = n: Felskante oben)
  const top = (/** @type {number} */ k) => g0 + 3 * k;
  const stairs = (/** @type {number} */ l) => l >= W - 1;
  runEdit(ses.player, { label: "Hängende Gärten", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    const rock = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y) => P(hashAt(l, y, a) < 0.25 ? "minecraft:mossy_cobblestone" : hashAt(a, l, y) < 0.3 ? "minecraft:andesite" : "minecraft:stone");
    // Fels und Terrassen
    for (let l = -W; l <= W; l++) {
      for (let a = s(0) - 4; a <= 6; a++) {
        const k = a < s(0) ? -1 : Math.min(n, Math.floor((a - s(0)) / 4));
        const ty = k < 0 ? g0 : top(k);
        for (let y = g0 - 1; y <= ty; y++) put(l, a, y, y === ty ? grass : rock(l, a, y));
        for (let y = ty + 1; y <= top(n) + 4; y++) put(l, a, y, A);
        if (k < 0) {
          // Becken vor dem untersten Garten
          if (Math.abs(l) <= 2 && a >= s(0) - 3) {
            put(l, a, g0, water);
            put(l, a, g0 - 1, P("minecraft:gravel"));
          }
          continue;
        }
        if (k < n && a === s(k)) {
          // Brüstung an der Vorderkante, Lücken für Bach und Treppe
          if (l !== 0 && !stairs(l)) put(l, a, ty + 1, parapet);
          if (l === 0) put(l, a, ty, water);
        } else if (l === 0 && (k < n || a <= 3)) {
          put(l, a, ty, water); // Rinne bzw. Quelle oben
        } else if (k < n && !stairs(l) && Math.abs(l) > 1) {
          const h = hashAt(l * 3 + k, a, 11);
          if (h < 0.55) put(l, a, ty + 1, P(PLANTS[Math.floor(hashAt(l, k, 12) * PLANTS.length)]));
        }
      }
      yield;
    }
    // Quelltopf oben etwas breiter
    for (let l = -1; l <= 1; l++) for (let a = 2; a <= 3; a++) put(l, a, top(n), water);
    // Treppe rechts: auf jeder Terrasse drei Stufen bis zur nächsten
    for (let k = 0; k < n; k++)
      for (let l = W - 1; l <= W; l++)
        for (let i = 1; i <= 3; i++) {
          const a = s(k) + i;
          for (let y = top(k) + 1; y < top(k) + i; y++) put(l, a, y, rock(l, a, y));
          put(l, a, top(k) + i, stair);
        }
    yield;
    // Ranken an den Stufen (hängen von der Kante der höheren Terrasse)
    for (let k = 1; k <= n; k++)
      for (let l = -W; l <= W; l++) {
        if (Math.abs(l) <= 1 || stairs(l) || hashAt(l, k, 13) < 0.35) continue;
        const len = 1 + Math.floor(hashAt(k, l, 14) * 2);
        for (let i = 0; i < len; i++) put(l, s(k) - 1, top(k) - i, vine);
      }
  });
}

/**
 * Bergkloster am Steilhang: auf den Boden zielen, in Blickrichtung erhebt sich ein steiler Felsvorsprung. Ein
 * Serpentinenweg mit Treppenstufen und Geländer führt in Kehren an der Felswand hinauf, an seinem Rand stehen die
 * Kreuze eines Kreuzwegs. Oben steht das Kloster hinter einer Mauer mit Tor: eine Kirche aus Muster 1 mit Satteldach
 * aus Muster 2 und hohem Kirchturm mit Glockenstube und Spitze, daneben ein Klostergebäude und ein Klostergarten.
 * Radius X = halbe Breite des Felsens, Radius Y = Höhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildMonastery(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(8, Math.min(16, c.rx));
  const H = Math.max(10, Math.min(36, 2 * c.ry + 6));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, a = vom Spieler weg
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const top = g0 + H; // Oberfläche des Plateaus
  const legs = Math.ceil(H / W);
  const aF = 2 * legs + 1; // Vorderkante des Felsens
  const aB = aF + 2 * W; // Hinterkante
  const rise = H / legs;
  const fence = P("minecraft:dark_oak_fence");
  runEdit(ses.player, { label: "Bergkloster", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    const rock = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y) => P(hashAt(l, y, a) < 0.3 ? "minecraft:andesite" : hashAt(a, l, y) < 0.1 ? "minecraft:mossy_cobblestone" : "minecraft:stone");
    // Felsen: senkrechte, leicht zerklüftete Wände, hinten und seitlich etwas Schutt am Fuß
    for (let l = -W - 3; l <= W + 3; l++)
      for (let a = aF; a <= aB + 3; a++) {
        const out = Math.max(0, Math.abs(l) - W, a - aB);
        const h = out === 0 ? H : Math.round((H * (3 - out)) / 4 + hashAt(l, a, 1) * 2) - 1;
        for (let y = g0; y <= g0 + h; y++) put(l, a, y, y === g0 + h ? P(out === 0 ? "minecraft:grass_block" : "minecraft:stone") : rock(l, a, y));
        for (let y = g0 + Math.max(h, 0) + 1; y <= top + 20; y++) put(l, a, y, A);
      }
    yield;
    // Serpentinenweg: Kehren vor der Felswand, jede höhere näher am Fels
    /** @type {[number, number, number][]} Wegzellen für den Kreuzweg (l, a, y) */
    const pathCells = [];
    let endL = 0;
    for (let k = 0; k < legs; k++) {
      const dir = k % 2 === 0 ? 1 : -1;
      const aRow = aF - 2 - 2 * (legs - 1 - k); // zwei Reihen breit: aRow, aRow + 1
      const sdir = STAIR_DIRS.find(([x, z]) => x === sx * dir && z === sz * dir)?.[2] ?? 0;
      const stair = P("minecraft:stone_brick_stairs", { weirdo_direction: sdir, upside_down_bit: false });
      let prev = -1;
      for (let i = 0; i <= 2 * W; i++) {
        const l = -dir * W + dir * i;
        const hp = g0 + Math.round(k * rise + (i / (2 * W)) * rise);
        const step = prev >= 0 && hp > prev;
        for (const a of [aRow, aRow + 1]) {
          for (let y = g0; y < hp; y++) put(l, a, y, rock(l, a, y));
          put(l, a, hp, step ? stair : P("minecraft:stone_bricks"));
          for (let y = hp + 1; y <= hp + 3; y++) put(l, a, y, A);
        }
        // Geländer außen (nur wo der Weg darunter genug Kopffreiheit behält), an den Kehren offen
        const below = k === 0 ? -Infinity : g0 + Math.round((k - 1) * rise + ((2 * W - i) / (2 * W)) * rise);
        if (i > 1 && i < 2 * W - 1 && hp - below >= 3) put(l, aRow - 1, hp + 1, fence);
        if (i > 1 && i < 2 * W - 1 && i % 6 === 3 && hp - below >= 4) pathCells.push([l, aRow - 1, hp]);
        prev = hp;
        endL = l;
      }
      // Kehre: Absatz bis zur nächsten Reihe bzw. bis zum Plateau
      const hEnd = g0 + Math.round((k + 1) * rise);
      const aTo = k === legs - 1 ? aF - 1 : aRow + 3;
      for (let a = aRow; a <= aTo; a++)
        for (const l of [endL, endL - dir]) {
          for (let y = g0; y < hEnd; y++) put(l, a, y, rock(l, a, y));
          put(l, a, hEnd, P("minecraft:stone_bricks"));
          for (let y = hEnd + 1; y <= hEnd + 3; y++) put(l, a, y, A);
        }
      yield;
    }
    // Kreuzweg: Kreuze aus Holz am äußeren Wegrand
    for (const [l, a, y] of pathCells.slice(0, 14)) {
      for (let k = 1; k <= 3; k++) put(l, a, y + k, fence);
      put(l - 1, a, y + 2, fence);
      put(l + 1, a, y + 2, fence);
    }
    // Klostermauer am Rand des Plateaus, Tor dort, wo der Weg ankommt
    for (let l = -W; l <= W; l++)
      for (let a = aF; a <= aB; a++) {
        const edge = Math.abs(l) === W || a === aF || a === aB;
        if (!edge) continue;
        const gate = a === aF && Math.abs(l - (endL - Math.sign(endL))) <= 1;
        for (let y = 1; y <= 3; y++) put(l, a, top + y, gate ? A : wallP());
        if (!gate && (l + a) % 2 === 0) put(l, a, top + 4, wallP());
      }
    yield;
    // Kirche: Schiff mit Satteldach, Turm vorne
    const n0 = aF + 7;
    const n1 = Math.min(aB - 2, aF + 17);
    for (let a = n0; a <= n1; a++)
      for (let l = -3; l <= 3; l++) {
        const edge = Math.abs(l) === 3 || a === n1 || a === n0;
        for (let y = 1; y <= 6; y++) {
          let b = edge ? wallP() : A;
          if (edge && Math.abs(l) === 3 && (y === 3 || y === 4) && (a - n0) % 3 === 2) b = P("minecraft:glass_pane");
          if (a === n0 && Math.abs(l) <= 1 && y <= 3) b = A; // Durchgang vom Turm
          put(l, a, top + y, b);
        }
        if (!edge && a === n1 - 1 && l === 0) put(l, a, top + 1, P("minecraft:lectern"));
      }
    for (let k = 0; k <= 4; k++)
      for (let a = n0; a <= n1 + 1; a++)
        for (let l = -4 + k; l <= 4 - k; l++) {
          const y = top + 7 + k;
          if (Math.abs(l) === 4 - k || k === 4) put(l, a, y, roofP());
          else if (a === n0 || a === n1 + 1) put(l, a, y, wallP()); // Giebel
        }
    // Turm 5 × 5 vor dem Schiff, Tür nach vorne, Glockenstube oben
    const T0 = aF + 2;
    const TH = 16;
    for (let a = T0; a <= T0 + 4; a++)
      for (let l = -2; l <= 2; l++) {
        const edge = Math.abs(l) === 2 || a === T0 || a === T0 + 4;
        for (let y = 1; y <= TH; y++) {
          let b = edge ? wallP() : A;
          if (a === T0 && l === 0 && y <= 2) b = A; // Tür
          if (a === T0 + 4 && Math.abs(l) <= 1 && y <= 3) b = A; // Durchgang ins Schiff
          if (edge && y >= TH - 3 && y <= TH - 1 && (l === 0 || a === T0 + 2)) b = A; // Schallöffnungen
          put(l, a, top + y, b);
        }
      }
    for (let a = T0; a <= T0 + 4; a++) for (let l = -2; l <= 2; l++) put(l, a, top + TH - 4, wallP()); // Boden der Glockenstube
    put(0, T0 + 2, top + TH - 3, P("minecraft:bell"));
    for (let k = 0; k <= 2; k++)
      for (let a = T0 + k; a <= T0 + 4 - k; a++) for (let l = -2 + k; l <= 2 - k; l++) put(l, a, top + TH + 1 + k * 2, roofP());
    for (let k = 0; k <= 2; k++) for (let a = T0 + k; a <= T0 + 4 - k; a++) for (let l = -2 + k; l <= 2 - k; l++) put(l, a, top + TH + 2 + k * 2, roofP());
    put(0, T0 + 2, top + TH + 7, P("minecraft:lightning_rod"));
    yield;
    // Klostergebäude rechts, Garten links
    const r0 = 5;
    const r1 = W - 2;
    if (r1 - r0 >= 3)
      for (let a = n0; a <= n1; a++)
        for (let l = r0; l <= r1; l++) {
          const edge = l === r0 || l === r1 || a === n0 || a === n1;
          for (let y = 1; y <= 4; y++) {
            let b = edge ? wallP() : A;
            if (edge && y === 2 && (a + l) % 3 === 0 && !(l === r0 && a === n0 + 3)) b = P("minecraft:glass_pane");
            if (l === r0 && a === n0 + 3 && y <= 2) b = A; // Tür zur Kirche
            put(l, a, top + y, b);
          }
          put(l, a, top + 5, roofP());
        }
    for (let a = n0; a <= n1; a++)
      for (let l = -W + 2; l <= -5; l++) {
        const h = hashAt(l, a, 21);
        const row = (l + a) % 3 === 0;
        put(l, a, top, P(row ? "minecraft:grass_path" : "minecraft:grass_block"));
        if (!row && h < 0.5) put(l, a, top + 1, P(["minecraft:lily_of_the_valley", "minecraft:allium", "minecraft:oxeye_daisy", "minecraft:sweet_berry_bush"][Math.floor(h * 8)]));
      }
  });
}

/**
 * Hafen mit Kai und Kränen: auf den Boden zielen, in Blickrichtung liegt das Hafenbecken. Eine Kaimauer aus Steinziegeln
 * mit gepflastertem Kai und Pollern fasst das Becken ein; auf dem Kai stehen zwei kleine gelbe Hafenkräne mit
 * Führerhaus, Ausleger über dem Wasser und Haken an einer Kette. Dahinter steht ein Lagerhaus aus Muster 1 mit Dach
 * aus Muster 2, großem Tor und Fässern davor, und am Kai liegt ein vertäutes Segelboot. Radius X = halbe Breite,
 * Radius Z = Länge des Beckens.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildHarbor(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(10, Math.min(24, c.rx));
  const Dw = Math.max(8, Math.min(24, c.rz));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const water = P("minecraft:water");
  const brick = P("minecraft:stone_bricks");
  const yellow = P("minecraft:yellow_concrete");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1; // Kai-Oberfläche
  const wl = g0 - 1; // Wasserspiegel
  const bed = g0 - 6; // Grund
  const Q = 3; // Kaikante bei a = Q
  runEdit(ses.player, { label: "Hafen", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Becken, Kai und Einfassung
    for (let l = -W - 1; l <= W + 1; l++)
      for (let a = -12; a <= Q + Dw + 1; a++) {
        const basin = a > Q && a <= Q + Dw && Math.abs(l) <= W;
        const rim = !basin && a > Q;
        for (let y = bed; y <= g0 + 12; y++) {
          let b = A;
          if (basin) b = y === bed ? P(hashAt(l, a, 1) < 0.5 ? "minecraft:gravel" : "minecraft:sand") : y <= wl ? water : A;
          else if (rim) b = y <= g0 ? brick : A;
          else if (y < g0) b = a === Q || y >= g0 - 2 ? brick : P("minecraft:stone");
          else if (y === g0) b = a === Q ? P("minecraft:smooth_stone") : P(hashAt(l, a, 2) < 0.5 ? "minecraft:polished_andesite" : "minecraft:andesite");
          put(l, a, y, b);
        }
      }
    yield;
    // Poller an der Kaikante
    for (let l = -W + 1; l <= W - 1; l += 5) put(l, Q, g0 + 1, P("minecraft:polished_blackstone_wall"));
    // Zwei Hafenkräne: Sockel, Mast, Führerhaus, Ausleger, Kette mit Haken
    for (const cl of [-W + 4, W - 6]) {
      const ca = Q - 1;
      for (let l = cl - 1; l <= cl + 1; l++) for (let a = ca - 1; a <= ca + 1; a++) put(l, a, g0 + 1, P("minecraft:iron_block"));
      for (let y = g0 + 2; y <= g0 + 9; y++) put(cl, ca, y, yellow);
      for (let l = cl - 1; l <= cl + 1; l++)
        for (let a = ca - 1; a <= ca + 1; a++)
          for (let y = g0 + 10; y <= g0 + 12; y++) put(l, a, y, y === g0 + 11 && a === ca + 1 ? P("minecraft:glass") : yellow);
      for (let a = ca + 2; a <= ca + 9; a++) {
        put(cl, a, g0 + 12, yellow);
        if (a % 2 === 0) put(cl, a, g0 + 11, P("minecraft:iron_bars"));
      }
      for (let y = g0 + 11; y >= g0 + 5; y--) put(cl, ca + 9, y, P("minecraft:chain"));
      put(cl, ca + 9, g0 + 4, P("minecraft:barrel"));
      put(cl, ca - 2, g0 + 11, P("minecraft:iron_block")); // Gegengewicht
      put(cl, ca - 2, g0 + 12, yellow);
    }
    yield;
    // Lagerhaus hinter dem Kai
    const l0 = -4;
    const l1 = Math.min(W - 1, 10);
    const a0 = -11;
    const a1 = -2;
    for (let l = l0; l <= l1; l++)
      for (let a = a0; a <= a1; a++) {
        const edge = l === l0 || l === l1 || a === a0 || a === a1;
        for (let y = 1; y <= 5; y++) {
          let b = edge ? wallP() : A;
          if (a === a1 && Math.abs(l - (l0 + l1) / 2) <= 1.5 && y <= 4) b = A; // Tor zum Kai
          if (edge && y === 4 && (l === l0 || l === l1) && (a - a0) % 3 === 1) b = P("minecraft:glass_pane");
          put(l, a, g0 + y, b);
        }
      }
    const half = Math.ceil((a1 - a0 + 2) / 2) - 1;
    for (let k = 0; k <= half; k++)
      for (let l = l0 - 1; l <= l1 + 1; l++)
        for (let a = a0 - 1 + k; a <= a1 + 1 - k; a++) {
          const y = g0 + 6 + k;
          if (a === a0 - 1 + k || a === a1 + 1 - k || a0 - 1 + k >= a1 + 1 - k - 1) put(l, a, y, roofP());
          else if (l === l0 || l === l1) put(l, a, y, wallP()); // Giebel
        }
    for (const [l, a, h] of [[l0 + 1, a1 + 1, 2], [l0 + 2, a1 + 1, 1], [l1 - 1, a1 + 1, 2], [l1 - 1, a1 + 2, 1]])
      for (let y = 1; y <= h; y++) put(l, a, g0 + y, P("minecraft:barrel"));
    yield;
    // Vertäutes Segelboot am Kai
    const bl0 = -2;
    const bl1 = 8;
    const ba = Q + 3; // Mittellinie
    for (let l = bl0; l <= bl1; l++) {
      const taper = l === bl0 || l === bl1 ? 0 : 1;
      for (let a = ba - taper; a <= ba + taper; a++) {
        put(l, a, wl - 1, P("minecraft:spruce_planks"));
        const side = Math.abs(a - ba) === taper;
        put(l, a, wl, side ? P("minecraft:spruce_planks") : P("minecraft:spruce_slab"));
        put(l, a, wl + 1, side && taper > 0 ? P("minecraft:spruce_fence") : A);
      }
      if (taper === 0) put(l, ba, wl + 1, P("minecraft:spruce_planks"));
    }
    const ml = Math.round((bl0 + bl1) / 2);
    for (let y = wl + 1; y <= wl + 8; y++) put(ml, ba, y, P("minecraft:spruce_log"));
    for (let y = wl + 3; y <= wl + 7; y++) for (let l = ml + 1; l <= ml + 3; l++) if (l - ml <= (y - wl) - 2) put(l, ba, y, P("minecraft:white_wool"));
    // Laufsteg vom Kai aufs Boot
    put(bl0 + 2, Q + 1, g0, P("minecraft:spruce_planks"));
    put(bl0 + 2, ba - 1, wl + 1, A);
  });
}

/**
 * Stelzendorf am See: auf den Boden am Ufer zielen, in Blickrichtung entsteht ein flacher See. Vom Ufer führt ein
 * breiter Hauptsteg auf Pfählen hinaus, links und rechts stehen Pfahlbauten: Hütten aus Fichtenholz mit Strohdach aus
 * Heuballen auf einer Plattform mit Geländer, durch kurze Stege mit dem Hauptsteg verbunden. Am Ende des Stegs liegen
 * zwei Einbäume im Wasser, dazu Seerosen. Radius X = halbe Breite des Sees, Radius Z = Länge (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildStiltVillage(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(10, Math.min(24, c.rx));
  const D = Math.max(20, Math.min(48, 2 * c.rz + 6));
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const water = P("minecraft:water");
  const plank = P("minecraft:spruce_planks");
  const post = P("minecraft:spruce_log");
  const fence = P("minecraft:spruce_fence");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1; // Ufer und Wasserspiegel
  const deck = g0 + 1;
  const a0 = 2;
  const a1 = a0 + D;
  const rows = Math.max(1, Math.floor((D - 6) / 9));
  const axisA = d.x !== 0 ? "x" : "z"; // Stämme längs der Blickrichtung
  runEdit(ses.player, { label: "Stelzendorf", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // See mit Ufer ringsum
    for (let l = -W - 1; l <= W + 1; l++)
      for (let a = a0 - 1; a <= a1 + 1; a++) {
        const lake = Math.abs(l) <= W && a >= a0 && a <= a1;
        for (let y = g0 - 3; y <= g0 + 14; y++) {
          let b = A;
          if (lake) {
            if (y === g0 - 3) b = P(hashAt(l, a, 1) < 0.5 ? "minecraft:mud" : hashAt(l, a, 2) < 0.5 ? "minecraft:clay" : "minecraft:sand");
            else if (y <= g0) b = water;
          } else if (y < g0) b = P("minecraft:dirt");
          else if (y === g0) b = P("minecraft:grass_block");
          put(l, a, y, b);
        }
        if (lake && Math.abs(l) > 2 && hashAt(a, l, 3) < 0.03) put(l, a, g0 + 1, P("minecraft:waterlily"));
      }
    yield;
    // Hauptsteg (3 breit) mit Pfählen
    for (let a = a0 - 1; a <= a1 - 3; a++)
      for (let l = -1; l <= 1; l++) {
        put(l, a, deck, plank);
        if (Math.abs(l) === 1 && (a - a0) % 3 === 0 && a >= a0) for (let y = g0 - 2; y < deck; y++) put(l, a, y, post);
      }
    // Pfahlbauten links und rechts
    for (let r = 0; r < rows; r++)
      for (const side of [-1, 1]) {
        const ca = a0 + 6 + 9 * r;
        if (ca + 3 > a1 - 9) continue; // Platz für die Einbäume lassen
        const cl = side * 6;
        // Plattform 7 × 7 mit Pfählen und Geländer
        for (let dl = -3; dl <= 3; dl++)
          for (let da = -3; da <= 3; da++) {
            const l = cl + dl;
            const a = ca + da;
            put(l, a, deck, plank);
            if (Math.abs(dl) === 3 && Math.abs(da) === 3) for (let y = g0 - 2; y < deck; y++) put(l, a, y, post);
            const rim = Math.abs(dl) === 3 || Math.abs(da) === 3;
            const toPier = dl === -3 * side && Math.abs(da) <= 0;
            if (rim && !toPier) put(l, a, deck + 1, fence);
          }
        // Verbindungssteg zum Hauptsteg
        for (let l = Math.min(side * 2, side * 3); l <= Math.max(side * 2, side * 3); l++) put(l, ca, deck, plank);
        // Hütte 5 × 5, Tür zum Hauptsteg
        for (let dl = -2; dl <= 2; dl++)
          for (let da = -2; da <= 2; da++) {
            const edge = Math.abs(dl) === 2 || Math.abs(da) === 2;
            for (let y = 1; y <= 3; y++) {
              let b = edge ? (Math.abs(dl) === 2 && Math.abs(da) === 2 ? post : plank) : A;
              if (dl === -2 * side && da === 0 && y <= 2) b = A; // Tür
              if (dl === 2 * side && da === 0 && y === 2) b = P("minecraft:glass_pane");
              if (da === 2 && dl === 0 && y === 2) b = A; // Fensterluke
              put(cl + dl, ca + da, deck + y, b);
            }
          }
        // Strohdach aus Heuballen (Pyramide)
        for (let k = 0; k <= 3; k++)
          for (let dl = -3 + k; dl <= 3 - k; dl++) for (let da = -3 + k; da <= 3 - k; da++) put(cl + dl, ca + da, deck + 4 + k, P("minecraft:hay_block"));
        yield;
      }
    // Einbäume am Stegende
    for (const l of [-3, 3]) {
      for (let k = 0; k < 5; k++) {
        const a = a1 - 7 + k;
        const end = k === 0 || k === 4;
        put(l, a, g0, end ? P("minecraft:stripped_oak_log", { pillar_axis: axisA }) : P("minecraft:oak_slab"));
      }
      put(l, a1 - 5, g0 + 1, P("minecraft:oak_fence")); // Paddel
    }
  });
}

/**
 * Bergbahn mit Tal- und Bergstation: auf den Boden zielen, in Blickrichtung steht ein Berg mit Schneegipfel. Zwei
 * Tragseile aus Eisengittern spannen sich von der Talstation über Stützen aus Eisen mit Querträger bis zur Bergstation
 * auf dem Gipfel. Etwa in der Mitte hängt eine rote Gondel mit Fenstern an einem Laufwerk. Die Stationen haben Wände
 * aus Muster 1, ein flaches Dach aus Muster 2 und eine große Öffnung für Seil und Gondel.
 * Radius Y = Berghöhe (× 2), Radius Z = Entfernung zum Berg (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildCableCar(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const H = Math.max(12, Math.min(50, 2 * c.ry + 10));
  const Lh = Math.max(H, Math.max(24, Math.min(80, 2 * c.rz + 16)));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const iron = P("minecraft:iron_block");
  const bars = P("minecraft:iron_bars");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const mA = Lh + 4; // Gipfelmitte
  const top = g0 + H; // Gipfelplateau
  const c0 = g0 + 7; // Seilhöhe Tal (bei a = -3)
  const c1 = top + 7; // Seilhöhe Berg (bei a = mA)
  const cableY = (/** @type {number} */ a) => Math.round(c0 + ((a + 3) / (mA + 3)) * (c1 - c0));
  runEdit(ses.player, { label: "Bergbahn", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Berg: Kegel mit Plateau, Flanke 2:1, oben Schnee
    const R0 = Math.ceil(4 + H * 0.5);
    for (let l = -R0; l <= R0; l++)
      for (let a = mA - R0; a <= mA + R0; a++) {
        const dd = Math.hypot(l, a - mA) + (hashAt(l, a, 1) - 0.5) * 1.2;
        const h = dd <= 4 ? H : Math.round(H - (dd - 4) * 2);
        if (h <= 0) continue;
        for (let y = g0; y <= g0 + h; y++) {
          const surf = y === g0 + h;
          const id = surf ? (y > g0 + H * 0.65 ? "minecraft:snow" : y > g0 + H * 0.4 ? "minecraft:stone" : "minecraft:grass_block") : hashAt(l, y, a) < 0.3 ? "minecraft:andesite" : "minecraft:stone";
          put(l, a, y, P(id));
        }
      }
    yield;
    // Stationen
    /** @param {number} sa @param {number} floor @param {number} open Seite der Öffnung (+1 / -1 in a) */
    const station = (sa, floor, open) => {
      for (let l = -4; l <= 4; l++)
        for (let a = sa - 4; a <= sa + 4; a++) {
          // Fundament bis zum Boden
          const [fx, fz] = at(l, a);
          for (let y = floor - 1; y > g0 - 2 && !isSolidId(es.id(fx, y, fz) ?? "minecraft:air"); y--) es.set(fx, y, fz, P("minecraft:stone"));
          put(l, a, floor, P("minecraft:polished_andesite"));
          const edge = Math.abs(l) === 4 || Math.abs(a - sa) === 4;
          for (let k = 1; k <= 9; k++) {
            let b = edge ? wallP() : A;
            if (a - sa === 4 * open && Math.abs(l) <= 2 && k <= 8) b = A; // Öffnung für Seil und Gondel
            if (a - sa === -4 * open && l === 0 && k <= 2) b = A; // Tür
            put(l, a, floor + k, b);
          }
          put(l, a, floor + 10, roofP());
        }
    };
    station(0, g0, 1);
    station(mA, top, -1);
    yield;
    // Stützen
    for (let a = 16; a < mA - 8; a += 16) {
      const cy = cableY(a);
      const [x, z] = at(0, a);
      let y = cy - 2;
      while (y > g0 - 1 && !isSolidId(es.id(x, y, z) ?? "minecraft:air")) {
        put(0, a, y, iron);
        for (const l of [-1, 1]) if ((cy - y) % 3 === 0) put(l, a, y, bars);
        y--;
      }
      for (let l = -2; l <= 2; l++) put(l, a, cy - 1, iron);
    }
    // Tragseile
    for (let a = -3; a <= mA; a++) for (const l of [-1, 1]) put(l, a, cableY(a), bars);
    yield;
    // Gondel in der Mitte der Strecke
    let ga = Math.round((mA - 3) / 2);
    if (ga % 16 <= 2 || ga % 16 >= 14) ga += 4; // nicht an einer Stütze
    const gy = cableY(ga);
    for (const a of [ga - 1, ga, ga + 1]) put(0, a, gy, iron); // Laufwerk
    put(0, ga, gy - 1, P("minecraft:chain"));
    put(0, ga, gy - 2, P("minecraft:chain"));
    for (let l = -1; l <= 1; l++)
      for (let a = ga - 1; a <= ga + 1; a++)
        for (let y = gy - 6; y <= gy - 3; y++) {
          const shell = y === gy - 6 || y === gy - 3;
          const win = !shell && y === gy - 4 && (Math.abs(l) === 1 ? a === ga : true) && !(l === 0 && a === ga);
          put(l, a, y, shell ? P("minecraft:red_concrete") : win ? P("minecraft:glass") : l === 0 && a === ga ? A : P("minecraft:red_concrete"));
        }
  });
}

/**
 * Windmühlenhügel: auf den Boden zielen, dort entsteht ein runder, sanfter Grashügel mit drei kleinen
 * Bockwindmühlen oben – Holzhaus auf einem Bock aus Stein und Stamm, Satteldach, vier Flügel mit Segeltuch nach außen
 * und ein Steert nach hinten. Von jeder Mühle führt ein Feldweg den Hügel hinab durch einen Ring aus Getreide-,
 * Karotten- und Kartoffelfeldern mit Bewässerungsgräben. Radius X = Hügelradius, Radius Y = Hügelhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildMillHill(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(12, Math.min(24, c.rx));
  const Hh = Math.max(4, Math.min(12, c.ry));
  const RF = R + 9; // Außenrand der Felder
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const cx = base.x;
  const cz = base.z;
  const g0 = base.y - 1;
  const hAt = (/** @type {number} */ r) => (r >= R ? 0 : Math.round(Hh * Math.cos((Math.PI / 2) * (r / R))));
  const rm = Math.round(R * 0.55); // weit genug auseinander für die Flügel
  const mills = [90, 210, 330].map((deg) => {
    const th = (deg * Math.PI) / 180;
    const mx = Math.round(cx + Math.cos(th) * rm);
    const mz = Math.round(cz + Math.sin(th) * rm);
    // Flügel zeigen nach außen (auf die nächste Achse gerundet)
    const ox = Math.cos(th);
    const oz = Math.sin(th);
    const f = Math.abs(ox) >= Math.abs(oz) ? { x: Math.sign(ox), z: 0 } : { x: 0, z: Math.sign(oz) };
    return { x: mx, z: mz, th, f, g: g0 + hAt(Math.hypot(mx - cx, mz - cz)) };
  });
  const CROPS = [P("minecraft:wheat", { growth: 7 }), P("minecraft:carrots", { growth: 7 }), P("minecraft:potatoes", { growth: 7 })];
  const farmland = P("minecraft:farmland", { moisturized_amount: 7 });
  runEdit(ses.player, { label: "Windmühlenhügel", symmetry: true }, function* (es) {
    // Hügel und Felderring
    for (let dx = -RF; dx <= RF; dx++) {
      for (let dz = -RF; dz <= RF; dz++) {
        const r = Math.hypot(dx, dz);
        if (r > RF + 0.5) continue;
        const x = cx + dx;
        const z = cz + dz;
        if (r < R) {
          const top = g0 + hAt(r);
          for (let y = g0; y < top; y++) es.set(x, y, z, P("minecraft:dirt"));
          es.set(x, top, z, P("minecraft:grass_block"));
          for (let y = top + 1; y <= top + 2; y++) es.set(x, y, z, A);
          if (hashAt(x, top, z) < 0.15) es.set(x, top + 1, z, P(hashAt(z, x, 3) < 0.15 ? "minecraft:poppy" : "minecraft:short_grass"));
        } else if (r > R + 1) {
          // Felder: Sektoren mit verschiedenen Früchten, quer laufende Gräben
          const sector = Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * 6);
          const ditch = (Math.abs(dx) > Math.abs(dz) ? dz : dx) % 5 === 0 && r < RF - 0.5;
          es.set(x, g0 - 1, z, P("minecraft:dirt"));
          if (ditch) {
            es.set(x, g0, z, P("minecraft:water"));
            es.set(x, g0 + 1, z, A);
          } else {
            es.set(x, g0, z, farmland);
            es.set(x, g0 + 1, z, CROPS[sector % 3]);
          }
        } else {
          es.set(x, g0, z, P("minecraft:grass_block"));
          es.set(x, g0 + 1, z, A);
        }
      }
      yield;
    }
    // Feldwege von jeder Mühle hinab bis zum Rand
    for (const m of mills) {
      const ux = Math.cos(m.th);
      const uz = Math.sin(m.th);
      for (let r = rm + 2; r <= RF; r += 0.5)
        for (const w of [-0.5, 0.5]) {
          const x = Math.round(cx + ux * r - uz * w);
          const z = Math.round(cz + uz * r + ux * w);
          const top = g0 + hAt(Math.hypot(x - cx, z - cz));
          es.set(x, top, z, P("minecraft:grass_path"));
          es.set(x, top + 1, z, A);
          if (top === g0) es.set(x, g0 - 1, z, P("minecraft:dirt"));
        }
    }
    yield;
    // Bockwindmühlen
    for (const m of mills) {
      const fx = m.f.x;
      const fz = m.f.z;
      const sx = -fz;
      const sz = fx;
      // l = seitlich, a = nach außen (Flügelseite)
      const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => es.set(m.x + sx * l + fx * a, y, m.z + sz * l + fz * a, b);
      // Plattform einebnen
      for (let l = -2; l <= 2; l++)
        for (let a = -3; a <= 3; a++) {
          const x = m.x + sx * l + fx * a;
          const z = m.z + sz * l + fz * a;
          for (let y = g0; y < m.g; y++) es.set(x, y, z, P("minecraft:dirt"));
          es.set(x, m.g, z, P("minecraft:grass_block"));
          for (let y = m.g + 1; y <= m.g + 14; y++) es.set(x, y, z, A);
        }
      // Bock: Steinsockel, Mittelpfosten
      for (let l = -1; l <= 1; l++) for (let a = -1; a <= 1; a++) if (Math.abs(l) + Math.abs(a) === 2) put(l, a, m.g + 1, P("minecraft:cobblestone"));
      for (let y = m.g + 1; y <= m.g + 3; y++) put(0, 0, y, P("minecraft:oak_log"));
      // Mühlenhaus 3 breit, 4 tief, 4 hoch
      const yb = m.g + 4;
      for (let l = -1; l <= 1; l++)
        for (let a = -2; a <= 1; a++)
          for (let y = yb; y <= yb + 3; y++) {
            const edge = Math.abs(l) === 1 || a === -2 || a === 1 || y === yb;
            let b = edge ? P("minecraft:spruce_planks") : A;
            if (a === -2 && l === 0 && (y === yb + 1 || y === yb + 2)) b = A; // Tür hinten
            if (Math.abs(l) === 1 && a === 0 && y === yb + 2) b = P("minecraft:glass_pane");
            put(l, a, y, b);
          }
      // Satteldach
      for (let a = -2; a <= 1; a++) {
        for (const l of [-2, 2]) put(l, a, yb + 4, P("minecraft:dark_oak_planks"));
        for (const l of [-1, 1]) put(l, a, yb + 5, P("minecraft:dark_oak_planks"));
        put(0, a, yb + 6, P("minecraft:dark_oak_planks"));
        for (const l of [-1, 1]) put(l, a, yb + 4, P("minecraft:spruce_planks"));
        const gable = a === -2 || a === 1;
        put(0, a, yb + 4, gable ? P("minecraft:spruce_planks") : A);
        put(0, a, yb + 5, gable ? P("minecraft:spruce_planks") : A);
      }
      // Flügel: Nabe vorne, vier Arme mit Segeltuch
      const hy = yb + 3;
      put(0, 2, hy, P("minecraft:oak_log"));
      for (let k = 1; k <= 5; k++) {
        put(0, 2, hy + k, P("minecraft:oak_fence"));
        put(1, 2, hy + k, P("minecraft:white_wool"));
        put(0, 2, hy - k, P("minecraft:oak_fence"));
        put(-1, 2, hy - k, P("minecraft:white_wool"));
        put(k, 2, hy, P("minecraft:oak_fence"));
        put(k, 2, hy - 1, P("minecraft:white_wool"));
        put(-k, 2, hy, P("minecraft:oak_fence"));
        put(-k, 2, hy + 1, P("minecraft:white_wool"));
      }
      // Steert hinten schräg zum Boden
      for (let k = 1; k <= 3; k++) put(0, -2 - k, yb - k + 1, P("minecraft:oak_fence"));
      put(1, 3, m.g + 1, P("minecraft:hay_block"));
      yield;
    }
  });
}

/**
 * Felsentempel (wie Petra): auf den Boden zielen, in Blickrichtung steht eine Wand aus gebändertem rotem Sandstein. In
 * eine zurückgesetzte Nische ist eine zweistöckige Tempelfassade gehauen: unten Säulen mit Basis und Kapitell,
 * Gebälk und ein Dreiecksgiebel über dem dunklen Eingang; oben in der Mitte ein Rundtempel (Tholos) mit Säulen und
 * kegelförmigem Dach mit Urne, links und rechts Seitenpavillons mit halben Giebeln. Hinter dem Eingang liegt eine
 * dunkle Kammer. Radius X = halbe Fassadenbreite, Radius Y = Höhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildRockTemple(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(7, Math.min(14, c.rx));
  const HT = Math.max(24, Math.min(40, 2 * c.ry + 14));
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const cut = P("minecraft:cut_red_sandstone");
  const chis = P("minecraft:chiseled_red_sandstone");
  const smooth = P("minecraft:smooth_red_sandstone");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const A0 = 3; // Felswand
  const h1 = Math.round(HT * 0.4); // Höhe des Untergeschosses
  const yE = g0 + h1 + 1; // Gebälk
  const yU = yE + 3; // Beginn Obergeschoss
  const yT = g0 + HT; // Oberkante der Fassade
  const band = (/** @type {number} */ y, /** @type {number} */ l, /** @type {number} */ a) => {
    const k = ((Math.floor(y / 2) % 5) + 5) % 5;
    if (hashAt(l, y, a) < 0.05) return P("minecraft:orange_terracotta");
    return k === 1 || k === 3 ? smooth : k === 4 ? P("minecraft:hardened_clay") : P("minecraft:red_sandstone");
  };
  runEdit(ses.player, { label: "Felsentempel", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Felswand mit unregelmäßiger Oberkante, Sand davor
    for (let l = -W - 6; l <= W + 6; l++) {
      for (let a = -3; a <= A0 + 10; a++) {
        if (a < A0) {
          put(l, a, g0, P("minecraft:red_sand"));
          for (let y = g0 + 1; y <= yT + 8; y++) put(l, a, y, A);
          continue;
        }
        const topY = yT + 3 + Math.round(hashAt(l, a, 7) * 3) - Math.max(0, Math.abs(l) - W - 3);
        for (let y = g0; y <= yT + 8; y++) put(l, a, y, y <= topY ? band(y, l, a) : A);
      }
      yield;
    }
    // Nische: unten 2 tief, oben 4 tief
    for (let l = -W; l <= W; l++)
      for (let y = g0 + 1; y <= yT + (Math.abs(l) <= 4 ? 2 : 0); y++) {
        const depth = y >= yU ? 4 : 2;
        for (let a = A0; a < A0 + depth; a++) put(l, a, y, A);
      }
    for (let l = -W; l <= W; l++) for (let a = A0; a < A0 + 2; a++) put(l, a, g0, smooth);
    yield;
    // Untergeschoss: Säulen
    /** @param {number} l @param {number} a @param {number} y0 @param {number} y1 */
    const column = (l, a, y0, y1) => {
      for (let y = y0; y <= y1; y++) put(l, a, y, y === y0 ? smooth : y === y1 ? chis : cut);
    };
    for (let l = 2; l <= W - 1; l += 3) for (const s of [-1, 1]) column(s * l, A0 + 1, g0 + 1, g0 + h1);
    // Gebälk und Gesims
    for (let l = -W; l <= W; l++) {
      put(l, A0 + 1, yE, cut);
      put(l, A0 + 1, yE + 1, l % 2 === 0 ? chis : cut);
      put(l, A0, yE + 1, smooth);
    }
    // Dreiecksgiebel über der Mitte
    const pw = Math.min(Math.round(W * 0.6), 3 + Math.floor((HT - 24) / 6));
    for (let k = 0; k <= pw; k++) for (let l = -pw + k; l <= pw - k; l++) put(l, A0 + 1, yE + 2 + k, Math.abs(l) === pw - k ? smooth : cut);
    yield;
    // Obergeschoss: Tholos in der Mitte
    const ta = A0 + 4; // Mittelpunkt in der Rückwand
    const yTh = yT - 4; // Oberkante der Tholos-Säulen
    const yU2 = yE + 2 + pw + 1; // über dem Giebel
    for (const deg of [0, 45, 90, 135, 180]) {
      const th = (deg * Math.PI) / 180;
      const l = Math.round(3 * Math.cos(th));
      const a = Math.round(ta - 3 * Math.sin(th));
      column(l, a, yU2, yTh);
    }
    for (let l = -3; l <= 3; l++)
      for (let a = ta - 3; a <= ta; a++) {
        const r = Math.hypot(l, a - ta);
        if (r <= 3.4) put(l, a, yTh + 1, cut);
        if (r <= 2.4) put(l, a, yTh + 2, smooth);
        if (r <= 1.4) put(l, a, yTh + 3, smooth);
      }
    put(0, ta - 1, yTh + 4, chis); // Urne
    put(0, ta - 1, yTh + 5, P("minecraft:decorated_pot"));
    // Seitenpavillons mit halben Giebeln
    for (const s of [-1, 1]) {
      for (const l of [W - 1, W - 4]) column(s * l, A0 + 1, yU, yTh);
      for (let l = W - 5; l <= W; l++) put(s * l, A0 + 1, yTh + 1, cut);
      for (let k = 0; k <= 2; k++) for (let l = W - 5 + k; l <= W - 3; l++) put(s * l, A0 + 1, yTh + 2 + k, Math.abs(l - (W - 5 + k)) === 0 ? smooth : cut);
    }
    yield;
    // Eingang und dunkle Kammer
    for (let l = -3; l <= 3; l++)
      for (let a = A0 + 2; a <= A0 + 9; a++)
        for (let y = g0 + 1; y <= g0 + 6; y++) {
          const door = Math.abs(l) <= 1 && y <= g0 + 5;
          if (a === A0 + 2 && !door) continue;
          put(l, a, y, A);
        }
    for (let l = -3; l <= 3; l++) for (let a = A0 + 2; a <= A0 + 9; a++) put(l, a, g0, smooth);
    for (let y = g0 + 1; y <= g0 + 6; y++) for (const l of [-2, 2]) put(l, A0 + 2, y, y === g0 + 6 ? chis : cut); // Türrahmen
    for (let l = -2; l <= 2; l++) put(l, A0 + 2, g0 + 6, chis);
  });
}

/**
 * Wasserburg: auf den Boden am Ufer zielen, in Blickrichtung liegt ein Teich mit einer quadratischen Burg auf einer
 * Insel. Ringmauer aus Muster 1 mit Zinnen und Wehrgang, an den Ecken runde Türme bis ins Wasser mit Kegeldach aus
 * Muster 2, auf deiner Seite ein Tor, zu dem eine Holzbrücke auf Pfählen mit Geländer führt. Im Hof steht an der
 * hinteren Mauer ein Palas mit Satteldach, Tür und Fenstern. Radius X = halbe Burgbreite, Radius Z = Breite des Wassers.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWaterCastle(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const S = Math.max(5, Math.min(12, c.rx));
  const Ww = Math.max(3, Math.min(8, c.rz));
  const RP = S + Ww; // Teichrand
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const water = P("minecraft:water");
  const sx = -d.z;
  const sz = d.x;
  const cA = RP + 2; // Burgmitte in Blickrichtung
  // l = seitlich, a = relativ zur Burgmitte (negativ = zu dir)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + cA), base.z + sz * l + d.z * (a + cA)];
  const g0 = base.y - 1;
  const Hw = 6;
  const Ht = 10;
  const pond = (/** @type {number} */ l, /** @type {number} */ a) => (Math.abs(l) ** 4 + Math.abs(a) ** 4) ** 0.25;
  runEdit(ses.player, { label: "Wasserburg", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Teich, Ufer und Insel
    for (let l = -RP - 2; l <= RP + 2; l++) {
      for (let a = -RP - 2; a <= RP + 2; a++) {
        const pd = pond(l, a);
        if (pd > RP + 1.5) continue;
        const island = Math.max(Math.abs(l), Math.abs(a)) <= S + 1;
        const wet = pd <= RP && !island;
        for (let y = g0 - 3; y <= g0 + Ht + 6; y++) {
          let b = A;
          if (y === g0 - 3) b = P(hashAt(l, a, 1) < 0.5 ? "minecraft:clay" : "minecraft:gravel");
          else if (wet) b = y <= g0 ? water : A;
          else if (y < g0) b = P("minecraft:dirt");
          else if (y === g0) b = island ? P(hashAt(l, a, 2) < 0.6 ? "minecraft:cobblestone" : "minecraft:stone_bricks") : P("minecraft:grass_block");
          put(l, a, y, b);
        }
        if (wet && hashAt(a, l, 3) < 0.03) put(l, a, g0 + 1, P("minecraft:waterlily"));
      }
      yield;
    }
    // Ringmauer mit Wehrgang und Zinnen, Tor zu dir
    for (let l = -S; l <= S; l++)
      for (let a = -S; a <= S; a++) {
        if (Math.max(Math.abs(l), Math.abs(a)) !== S) continue;
        const gate = a === -S && Math.abs(l) <= 1;
        for (let y = 1; y <= Hw; y++) put(l, a, g0 + y, gate && y <= 4 ? A : wallP());
        if ((l + a) % 2 === 0) put(l, a, g0 + Hw + 1, wallP());
      }
    // Wehrgang innen
    for (let l = -S + 1; l <= S - 1; l++)
      for (let a = -S + 1; a <= S - 1; a++) if (Math.max(Math.abs(l), Math.abs(a)) === S - 1) put(l, a, g0 + Hw - 1, P("minecraft:spruce_slab"));
    yield;
    // Ecktürme bis zum Grund, mit Kegeldach
    for (const tl of [-S, S])
      for (const ta of [-S, S]) {
        for (let l = -3; l <= 3; l++)
          for (let a = -3; a <= 3; a++) {
            const r = Math.hypot(l, a);
            if (r > 2.6) continue;
            const shell = r > 1.5;
            for (let y = g0 - 2; y <= g0 + Ht; y++) {
              let b = y <= g0 || shell ? wallP() : A;
              if (shell && y === g0 + 4 && (l === 0 || a === 0)) b = P("minecraft:glass_pane");
              put(tl + l, ta + a, y, b);
            }
            if (shell && (l + a) % 2 === 0) put(tl + l, ta + a, g0 + Ht + 1, wallP());
          }
        for (let k = 0; k <= 4; k++)
          for (let l = -3; l <= 3; l++)
            for (let a = -3; a <= 3; a++) if (Math.hypot(l, a) <= 2.6 - k * 0.6) put(tl + l, ta + a, g0 + Ht + 2 + k, roofP());
      }
    yield;
    // Holzbrücke vom Ufer zum Tor
    for (let a = -RP - 1; a <= -S - 1; a++)
      for (let l = -1; l <= 1; l++) {
        put(l, a, g0 + 1, P("minecraft:spruce_planks"));
        if (Math.abs(l) === 1) {
          put(l, a, g0 + 2, P("minecraft:spruce_fence"));
          if ((a + S) % 3 === 0) for (let y = g0 - 2; y <= g0; y++) put(l, a, y, P("minecraft:spruce_log"));
        }
      }
    for (let l = -1; l <= 1; l++) put(l, -S, g0 + 1, P("minecraft:spruce_planks")); // Schwelle im Tor
    // Palas an der hinteren Mauer
    const p0 = S - 5;
    for (let l = -S + 1; l <= S - 1; l++)
      for (let a = p0; a <= S - 1; a++) {
        const edge = Math.abs(l) === S - 1 || a === p0 || a === S - 1;
        for (let y = 1; y <= 7; y++) {
          let b = edge ? wallP() : A;
          if (a === p0 && l === 0 && y <= 2) b = A; // Tür zum Hof
          if (a === p0 && y === 5 && Math.abs(l) % 3 === 2) b = P("minecraft:glass_pane");
          put(l, a, g0 + y, b);
        }
      }
    const half = Math.ceil((S - p0 + 1) / 2);
    for (let k = 0; k <= half; k++)
      for (let l = -S + 1; l <= S - 1; l++)
        for (let a = p0 - 1 + k; a <= S - k; a++) {
          const y = g0 + 8 + k;
          if (a === p0 - 1 + k || a === S - k || a + 1 >= S - k) put(l, a, y, roofP());
          else if (Math.abs(l) === S - 1) put(l, a, y, wallP());
        }
    put(0, -2, g0 + 1, P("minecraft:lantern"));
  });
}

/**
 * Sternwarte auf dem Berggipfel: auf den Boden zielen, in Blickrichtung steht ein kegelförmiger Berg mit Gras unten,
 * Fels und Schnee oben. Eine Serpentine aus Erdweg windet sich vom Fuß auf deiner Seite um den Berg bis zum Gipfel.
 * Oben liegt eine runde Aussichtsterrasse aus Steinziegeln mit Geländer und Bänken, in der Mitte eine kleine
 * Sternwarte aus Muster 1 mit Kuppel aus Muster 2, Teleskopspalt und Teleskop. Radius Y = Berghöhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildSummitObservatory(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const H = Math.max(10, Math.min(32, 2 * c.ry + 6));
  const Rt = 7; // Gipfelplateau
  const Rm = Rt + H; // Fußradius (45°-Hänge)
  const wallP = picker(ses.s.pattern);
  const domeP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const mA = Rm + 1; // Bergmitte in Blickrichtung
  // l = seitlich, a = relativ zur Bergmitte (negativ = zu dir)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + mA), base.z + sz * l + d.z * (a + mA)];
  const g0 = base.y - 1;
  const top = g0 + H;
  const rAt = (/** @type {number} */ h) => Rt + (H - h);
  runEdit(ses.player, { label: "Sternwarte am Gipfel", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Berg
    for (let l = -Rm - 1; l <= Rm + 1; l++) {
      for (let a = -Rm - 1; a <= Rm + 1; a++) {
        const r = Math.hypot(l, a) + (hashAt(l, a, 1) - 0.5) * 1.2;
        const h = r <= Rt ? H : Math.round(H - (r - Rt));
        if (h < 0) continue;
        for (let y = g0; y <= g0 + h; y++) {
          const surf = y === g0 + h;
          const id = surf ? (h > H * 0.75 ? "minecraft:snow" : h > H * 0.45 ? (hashAt(l, a, 2) < 0.5 ? "minecraft:stone" : "minecraft:andesite") : "minecraft:grass_block") : hashAt(l, y, a) < 0.3 ? "minecraft:andesite" : "minecraft:stone";
          put(l, a, y, P(id));
        }
        for (let y = g0 + h + 1; y <= top + 14; y++) put(l, a, y, A);
      }
      yield;
    }
    // Serpentine: 1,5 Umläufe vom Fuß (auf deiner Seite) bis zum Plateau
    const turns = 1.5;
    const a0 = -Math.PI / 2; // Richtung zu dir (a negativ)
    let endAng = a0;
    const steps = Math.ceil(H * 14);
    for (let i = 0; i <= steps; i++) {
      const tt = i / steps;
      const h = Math.min(H, Math.round(tt * H));
      const ang = a0 + tt * turns * Math.PI * 2;
      endAng = ang;
      const r = rAt(h) - 1.2;
      for (const w of [-0.6, 0, 0.6]) {
        const l = Math.round(Math.cos(ang) * (r + w));
        const a = Math.round(Math.sin(ang) * (r + w));
        put(l, a, g0 + h, P("minecraft:grass_path"));
        for (let y = g0 + h + 1; y <= g0 + h + 3; y++) put(l, a, y, A);
      }
    }
    yield;
    // Aussichtsterrasse mit Geländer (Lücke am Wegende) und Bänken
    const el = Math.cos(endAng);
    const ea = Math.sin(endAng);
    for (let l = -Rt; l <= Rt; l++)
      for (let a = -Rt; a <= Rt; a++) {
        const r = Math.hypot(l, a);
        if (r > Rt - 0.5) continue;
        put(l, a, top, P(r > Rt - 1.5 ? "minecraft:polished_andesite" : "minecraft:stone_bricks"));
        const gap = (l * el + a * ea) / (r || 1) > 0.85;
        if (r > Rt - 1.5 && !gap) put(l, a, top + 1, P("minecraft:spruce_fence"));
      }
    // Sternwarte: rund (Radius 3), Tür zum Wegende, Kuppel mit Spalt auf der Gegenseite
    for (let l = -3; l <= 3; l++)
      for (let a = -3; a <= 3; a++) {
        const r = Math.hypot(l, a);
        if (r > 3.5) continue;
        const toDoor = (l * el + a * ea) / (r || 1);
        for (let y = 1; y <= 4; y++) {
          let b = r > 2.5 ? wallP() : A;
          if (r > 2.5 && toDoor > 0.9 && y <= 2) b = A;
          put(l, a, top + y, b);
        }
        for (let y = 0; y <= 3; y++) {
          const r3 = Math.hypot(l, a, y);
          const shell = r3 <= 3.5 && r3 > 2.5;
          const slit = Math.abs(l * ea - a * el) <= 0.6 && toDoor < 0.2;
          put(l, a, top + 5 + y, shell && !slit ? domeP() : A);
        }
      }
    // Teleskop: Säule und Rohr schräg durch den Spalt
    put(0, 0, top + 1, P("minecraft:iron_block"));
    put(0, 0, top + 2, P("minecraft:iron_block"));
    for (let k = 1; k <= 5; k++) put(Math.round(-el * k * 0.6), Math.round(-ea * k * 0.6), top + 2 + k, k === 5 ? P("minecraft:glass") : P("minecraft:iron_block"));
    // Bänke auf der Terrasse
    for (const s of [-1, 1]) put(Math.round(-ea * s * 5), Math.round(el * s * 5), top + 1, P("minecraft:spruce_stairs"));
  });
}

/**
 * Leuchtturm-Klippe mit Wärterhaus: auf den Boden zielen, in Blickrichtung bricht das Land an einer Felsklippe zum Meer
 * ab. Oben an der Kante steht ein rot-weiß gestreifter Leuchtturm mit Galerie und Laterne, daneben ein kleines
 * Wärterhaus aus Muster 1 mit Satteldach aus Muster 2 und Schornstein, an der Kante ein Zaun. Eine Treppe führt an der
 * Klippe entlang hinunter zum Sandstrand, dahinter liegt das Meer. Radius Y = Klippenhöhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildCliffLighthouse(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Hc = Math.max(8, Math.min(24, 2 * c.ry + 6));
  const W = Math.max(16, Math.ceil((Hc + 8) / 2));
  const Ac = 14; // Klippenkante
  const Ds = 16; // Meer bis zur hinteren Wand
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1; // Klippenoberkante
  const sea = g0 - Hc; // Meeresspiegel
  const rock = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y) => P(hashAt(l, y, a) < 0.3 ? "minecraft:andesite" : hashAt(a, l, y) < 0.12 ? "minecraft:diorite" : "minecraft:stone");
  runEdit(ses.player, { label: "Leuchtturm-Klippe", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Klippe, Strand und Meer in einer Felsbucht
    for (let l = -W - 2; l <= W + 2; l++) {
      for (let a = Ac - 1; a <= Ac + Ds + 2; a++) {
        const wall = a <= Ac || Math.abs(l) > W || a > Ac + Ds;
        for (let y = sea - 5; y <= g0 + 3; y++) {
          let b = A;
          if (wall) b = y < g0 ? rock(l, a, y) : y === g0 ? P("minecraft:grass_block") : A;
          else if (y === sea - 5) b = rock(l, a, y);
          else if (a <= Ac + 4) b = y <= sea + 1 ? P(y === sea + 1 || hashAt(l, a, y) < 0.7 ? "minecraft:sand" : "minecraft:sandstone") : A; // Strand
          else b = y === sea - 4 ? P(hashAt(l, a, 1) < 0.6 ? "minecraft:sand" : "minecraft:gravel") : y <= sea ? P("minecraft:water") : A;
          put(l, a, y, b);
        }
        if (!wall && a <= Ac + 4 && hashAt(a, l, 2) < 0.04) put(l, a, sea + 2, P("minecraft:cobblestone")); // Steine am Strand
      }
      yield;
    }
    // Treppe an der Klippe hinunter (läuft nach links abwärts), mit Geländer zur Meerseite
    const sdir = STAIR_DIRS.find(([x, z]) => x === sx && z === sz)?.[2] ?? 0;
    const stair = P("minecraft:stone_brick_stairs", { weirdo_direction: sdir, upside_down_bit: false });
    const l0 = W - 3;
    for (let k = 0; k < Hc; k++) {
      const l = l0 - k;
      const y = g0 - k;
      for (let yy = sea + 2; yy < y; yy++) put(l, Ac + 1, yy, rock(l, Ac + 1, yy));
      put(l, Ac + 1, y, stair);
      for (let yy = y + 1; yy <= y + 3; yy++) put(l, Ac + 1, yy, A);
      put(l, Ac + 2, y + 1, P("minecraft:oak_fence"));
    }
    // Zaun an der Kante, Lücke an der Treppe
    for (let l = -W; l <= W; l++) if (Math.abs(l - l0) > 1) put(l, Ac, g0 + 1, P("minecraft:oak_fence"));
    put(l0 + 1, Ac + 1, g0, P("minecraft:stone_bricks")); // Absatz oben
    yield;
    // Leuchtturm nahe der Kante (rot-weiß)
    const lc = at(-6, Ac - 5);
    yield* lighthouseGen(es, { x: lc[0], y: g0 + 1, z: lc[1] }, 3, Math.max(14, Hc + 4), () => P("minecraft:red_concrete"), () => P("minecraft:white_concrete"), 3, d);
    // Wärterhaus mit Satteldach und Schornstein
    for (let l = 1; l <= 7; l++)
      for (let a = Ac - 9; a <= Ac - 4; a++) {
        const edge = l === 1 || l === 7 || a === Ac - 9 || a === Ac - 4;
        put(l, a, g0, P("minecraft:oak_planks"));
        for (let y = 1; y <= 4; y++) {
          let b = edge ? wallP() : A;
          if (a === Ac - 9 && l === 4 && y <= 2) b = A; // Tür zu dir
          if (edge && y === 2 && (l === 1 || l === 7) && (a === Ac - 7 || a === Ac - 6)) b = P("minecraft:glass_pane");
          if (a === Ac - 4 && y === 2 && (l === 3 || l === 5)) b = P("minecraft:glass_pane"); // Blick aufs Meer
          put(l, a, g0 + y, b);
        }
      }
    for (let k = 0; k <= 3; k++)
      for (let a = Ac - 10; a <= Ac - 3; a++)
        for (let l = k; l <= 8 - k; l++) {
          const y = g0 + 5 + k;
          if (l === k || l === 8 - k || k === 3) put(l, a, y, roofP());
          else if (a === Ac - 9 || a === Ac - 4) put(l, a, y, wallP()); // Giebel
        }
    for (let y = g0 + 5; y <= g0 + 10; y++) put(6, Ac - 5, y, P("minecraft:bricks"));
    put(6, Ac - 5, g0 + 11, P("minecraft:campfire"));
    put(2, Ac - 10, g0 + 1, P("minecraft:lantern"));
  });
}

/**
 * Baumhaus-Siedlung: auf den Boden zielen, in Blickrichtung stehen fünf große Bäume mit 2×2-Stämmen – einer in der
 * Mitte, vier rundherum. Jeder trägt in anderer Höhe eine Plattform aus Muster 1 mit Geländer; in der Mitte steht eine
 * Hütte mit Dach aus Muster 2, auf zwei äußeren Plattformen Unterstände, auf den anderen Laternen. Hängebrücken mit
 * Seilgeländer verbinden die mittlere Plattform mit allen anderen, und an jedem Stamm führt eine Leiter durch eine
 * Luke hinauf. Radius Y = Höhe der Plattformen.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTreeVillage(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const hp = Math.max(5, Math.min(18, c.ry + 2));
  const deck = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const log = P("minecraft:oak_log");
  const leaves = P("minecraft:oak_leaves", { persistent_bit: true });
  const fence = P("minecraft:oak_fence");
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const CA = 20; // Mitte der Siedlung in Blickrichtung
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const out = { x: -d.x, z: -d.z }; // Leiter auf der Stammseite zu dir
  const ladder = P("minecraft:ladder", { facing_direction: out.z < 0 ? 2 : out.z > 0 ? 3 : out.x < 0 ? 4 : 5 });
  const y0 = base.y;
  const DT = 14;
  // Bäume: [l, a, Plattformhöhe, Plattform-Radius, Ausstattung]
  const trees = /** @type {[number, number, number, number, string][]} */ ([
    [0, 0, hp, 3, "hut"],
    [DT, 0, hp + 2, 2, "shelter"],
    [-DT, 0, hp - 1, 2, "lantern"],
    [0, DT, hp + 1, 2, "shelter"],
    [0, -DT, hp, 2, "lantern"],
  ]);
  runEdit(ses.player, { label: "Baumhaus-Siedlung", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    const free = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y) => {
      const [x, z] = at(l, a);
      return es.id(x, y, z) === "minecraft:air";
    };
    const trunk = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ cl, /** @type {number} */ ca) => l >= cl && l <= cl + 1 && a >= ca && a <= ca + 1;
    for (const [cl, ca, h, r, kind] of trees) {
      const py = y0 + h;
      for (let y = y0; y < py + 7; y++) for (const [l, a] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(cl + l, ca + a, y, log);
      // Plattform mit Geländer und Luke
      for (let l = cl - r; l <= cl + 1 + r; l++)
        for (let a = ca - r; a <= ca + 1 + r; a++) {
          if (trunk(l, a, cl, ca)) continue;
          const hatch = l === cl && a === ca - 1;
          put(l, a, py, hatch ? A : deck());
          for (let y = py + 1; y <= py + 4; y++) if (!trunk(l, a, cl, ca)) put(l, a, y, A);
          const edge = l === cl - r || l === cl + 1 + r || a === ca - r || a === ca + 1 + r;
          // Lücken für die Brücken (Mitte jeder Seite)
          const gap = (l === cl || l === cl + 1) && (a === ca - r || a === ca + 1 + r) || (a === ca || a === ca + 1) && (l === cl - r || l === cl + 1 + r);
          if (edge && !gap) put(l, a, py + 1, fence);
        }
      for (let y = y0; y <= py; y++) put(cl, ca - 1, y, ladder);
      if (kind === "hut") {
        // Hütte um den Stamm, Tür zu dir (neben der Luke)
        for (let l = cl - 2; l <= cl + 3; l++)
          for (let a = ca - 2; a <= ca + 3; a++) {
            const edge = l === cl - 2 || l === cl + 3 || a === ca - 2 || a === ca + 3;
            if (!edge) continue;
            for (let y = py + 1; y <= py + 3; y++) {
              let b = deck();
              if (a === ca - 2 && (l === cl || l === cl + 1) && y <= py + 2) b = A;
              else if (y === py + 2 && (l === cl - 2 || l === cl + 3) && (a === ca || a === ca + 1)) b = P("minecraft:glass_pane");
              put(l, a, y, b);
            }
          }
        for (let l = cl - 3; l <= cl + 4; l++) for (let a = ca - 3; a <= ca + 4; a++) if (!trunk(l, a, cl, ca)) put(l, a, py + 4, roof());
      } else if (kind === "shelter") {
        for (const [l, a] of [[cl - 2, ca - 2], [cl + 3, ca - 2], [cl - 2, ca + 3], [cl + 3, ca + 3]]) for (let y = py + 1; y <= py + 3; y++) put(l, a, y, fence);
        for (let l = cl - 2; l <= cl + 3; l++) for (let a = ca - 2; a <= ca + 3; a++) if (!trunk(l, a, cl, ca)) put(l, a, py + 4, roof());
      } else {
        put(cl - 2, ca + 3, py + 1, fence);
        put(cl - 2, ca + 3, py + 2, P("minecraft:lantern"));
      }
      yield;
    }
    // Hängebrücken von der Mitte zu den äußeren Plattformen
    const [, , hc, rc] = trees[0];
    for (const [cl, ca, h, r] of trees.slice(1)) {
      const alongL = ca === 0;
      const sgn = alongL ? Math.sign(cl) : Math.sign(ca);
      const s0 = sgn > 0 ? 2 + rc : -1 - rc; // erstes Feld hinter der mittleren Plattform
      const s1 = sgn > 0 ? (alongL ? cl : ca) - r - 1 : (alongL ? cl : ca) + 2 + r;
      const n = Math.abs(s1 - s0);
      for (let k = 0; k <= n; k++) {
        const s = s0 + sgn * k;
        const tt = n ? k / n : 0;
        const y = Math.round(y0 + hc + (h - hc) * tt - 1.5 * Math.sin(Math.PI * tt));
        for (const q of [0, 1]) {
          const [l, a] = alongL ? [s, q] : [q, s];
          put(l, a, y, P("minecraft:spruce_slab"));
          for (let yy = y + 1; yy <= y + 3; yy++) put(l, a, yy, A);
        }
        for (const q of [-1, 2]) {
          const [l, a] = alongL ? [s, q] : [q, s];
          put(l, a, y + 1, fence);
        }
      }
      yield;
    }
    // Kronen
    for (const [cl, ca, h, r] of trees) {
      const cy = y0 + h + 8;
      const R = r + 3;
      for (let dl = -R; dl <= R + 1; dl++)
        for (let da = -R; da <= R + 1; da++)
          for (let dy = -2; dy <= R - 1; dy++) {
            if ((dl - 0.5) ** 2 + (da - 0.5) ** 2 + dy * dy * 1.6 > R * R + 0.5) continue;
            if (free(cl + dl, ca + da, cy + dy)) put(cl + dl, ca + da, cy + dy, leaves);
          }
      yield;
    }
  });
}

/**
 * Römisches Kastell: auf den Boden zielen, in Blickrichtung entsteht ein rechteckiges Lager. Die Mauer aus Muster 1
 * (Stein oder z.B. Stämme für eine Palisade) hat einen Wehrgang mit Zinnen, eckige Ecktürme und an jeder Seite ein Tor
 * zwischen zwei Tortürmen; davor läuft ein trockener Graben mit Durchgängen an den Toren. Innen kreuzen sich zwei
 * Kieswege, hinten in der Mitte steht das Stabsgebäude, und in den vier Vierteln liegen lange Kasernenreihen mit Türen
 * und Dächern aus Muster 2. Radius X = halbe Breite, Radius Z = halbe Tiefe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildRomanFort(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const HL = Math.max(14, Math.min(30, c.rx));
  const HA = Math.max(12, Math.min(26, c.rz));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const CA = HA + 5; // Mitte des Lagers in Blickrichtung
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const Hw = 5;
  const Ht = 8;
  const gate = (/** @type {number} */ l, /** @type {number} */ a) => (Math.abs(a) === HA && Math.abs(l) <= 1) || (Math.abs(l) === HL && Math.abs(a) <= 1);
  runEdit(ses.player, { label: "Kastell", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Gelände einebnen, Graben ringsum (2 breit, 2 tief), Durchgänge an den Toren
    for (let l = -HL - 5; l <= HL + 5; l++) {
      for (let a = -HA - 5; a <= HA + 5; a++) {
        const ring = Math.max(Math.abs(l) - HL, Math.abs(a) - HA);
        const ditch = ring >= 3 && ring <= 4 && !(Math.abs(l) <= 2 || Math.abs(a) <= 2);
        put(l, a, g0, ditch ? A : P(ring <= 0 ? "minecraft:grass_path" : "minecraft:grass_block"));
        if (ditch) {
          put(l, a, g0 - 1, A);
          put(l, a, g0 - 2, P("minecraft:coarse_dirt"));
        } else put(l, a, g0 - 1, P("minecraft:dirt"));
        for (let y = g0 + 1; y <= g0 + Ht + 4; y++) put(l, a, y, A);
        if (ring <= -1 && !(Math.abs(l) <= 1 || Math.abs(a) <= 1)) put(l, a, g0, P(hashAt(l, a, 1) < 0.7 ? "minecraft:grass_block" : "minecraft:coarse_dirt"));
        if (ring <= 0 && (Math.abs(l) <= 1 || Math.abs(a) <= 1)) put(l, a, g0, P("minecraft:gravel")); // Lagerstraßen
      }
      yield;
    }
    // Mauer mit Wehrgang und Zinnen
    for (let l = -HL; l <= HL; l++)
      for (let a = -HA; a <= HA; a++) {
        const edge = Math.abs(l) === HL || Math.abs(a) === HA;
        if (!edge) {
          if (Math.abs(l) === HL - 1 || Math.abs(a) === HA - 1) put(l, a, g0 + Hw - 1, P("minecraft:spruce_slab"));
          continue;
        }
        const g = gate(l, a);
        for (let y = 1; y <= Hw; y++) put(l, a, g0 + y, g && y <= 4 ? A : wallP());
        if ((l + a) % 2 === 0) put(l, a, g0 + Hw + 1, wallP());
      }
    // Türme: Ecken (4×4) und Tortürme (3×3) links und rechts jedes Tors
    /** @param {number} l0 @param {number} a0 @param {number} r */
    const tower = (l0, a0, r) => {
      for (let l = l0 - r; l <= l0 + r; l++)
        for (let a = a0 - r; a <= a0 + r; a++) {
          const shell = Math.abs(l - l0) === r || Math.abs(a - a0) === r;
          for (let y = 1; y <= Ht; y++) put(l, a, g0 + y, shell || y === Ht - 1 ? wallP() : A);
          if (shell && (l + a) % 2 === 0) put(l, a, g0 + Ht + 1, wallP());
          if (shell && (l === l0 || a === a0)) put(l, a, g0 + Ht - 3, P("minecraft:dark_oak_fence")); // Schießscharte
        }
    };
    for (const sl of [-1, 1]) for (const sa of [-1, 1]) tower(sl * HL, sa * HA, 2);
    for (const s of [-1, 1]) {
      for (const o of [-3, 3]) {
        tower(o, s * HA, 1);
        tower(s * HL, o, 1);
      }
    }
    yield;
    // Stabsgebäude hinten in der Mitte, Eingang zur Kreuzung
    const p0 = 3;
    const p1 = Math.min(HA - 4, 11);
    for (let l = -5; l <= 5; l++)
      for (let a = p0; a <= p1; a++) {
        const edge = Math.abs(l) === 5 || a === p0 || a === p1;
        for (let y = 1; y <= 5; y++) {
          let b = edge ? wallP() : A;
          if (a === p0 && Math.abs(l) <= 1 && y <= 3) b = A;
          if (edge && y === 3 && Math.abs(l) === 5 && (a - p0) % 2 === 1) b = P("minecraft:glass_pane");
          put(l, a, g0 + y, b);
        }
        put(l, a, g0 + 6, roofP());
      }
    for (const l of [-3, 3]) for (let y = 1; y <= 5; y++) put(l, p0 - 1, g0 + y, P("minecraft:quartz_pillar")); // Säulen am Eingang
    for (let l = -3; l <= 3; l++) put(l, p0 - 1, g0 + 6, roofP());
    yield;
    // Kasernenreihen in den vier Vierteln
    /** @param {number} la @param {number} lb @param {number} a0 Vorderwand (Türen) @param {number} dir +1: Baracke nach hinten */
    const barrack = (la, lb, a0, dir) => {
      for (let l = la; l <= lb; l++)
        for (let k = 0; k <= 3; k++) {
          const a = a0 + dir * k;
          const edge = l === la || l === lb || k === 0 || k === 3;
          for (let y = 1; y <= 3; y++) {
            let b = edge ? wallP() : A;
            if (k === 0 && y <= 2 && (l - la) % 4 === 2) b = A; // Türen
            put(l, a, g0 + y, b);
          }
          put(l, a, g0 + 4, roofP());
          if (k === 1 || k === 2) put(l, a, g0 + 5, roofP());
        }
    };
    for (const s of [-1, 1]) {
      const [la, lb] = s < 0 ? [-HL + 3, -3] : [3, HL - 3];
      for (let a0 = -3; a0 - 3 >= -HA + 3; a0 -= 6) barrack(la, lb, a0, -1);
      const [ka, kb] = s < 0 ? [-HL + 3, -7] : [7, HL - 3];
      if (kb - ka >= 4) for (let a0 = 3; a0 + 3 <= HA - 3; a0 += 6) barrack(ka, kb, a0, 1);
      yield;
    }
  });
}

/**
 * Japanische Burg (Tenshu): auf den Boden zielen, in Blickrichtung steht auf einem hohen Steinsockel mit geschwungen
 * geneigten Mauern ein gestufter Burgturm. Jedes Stockwerk hat helle Wände aus Muster 1 mit dunklen Eckpfosten,
 * Balken und Gitterfenstern und darüber ein weit vorstehendes Dach aus Muster 2 mit hochgezogenen Ecken; vorne sitzen
 * Ziergiebel. Oben schließt ein Walmdach mit zwei goldenen Firstfiguren ab. Eine breite Steintreppe führt vorne auf den
 * Sockel. Radius X = halbe Breite des Sockels, Radius Y = Anzahl Stockwerke (3–6).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildJapaneseCastle(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const B0 = Math.max(9, Math.min(16, c.rx));
  const nT = Math.max(3, Math.min(6, Math.round(c.ry)));
  const Hb = 6;
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const post = P("minecraft:dark_oak_log");
  const beam = P("minecraft:dark_oak_planks");
  const lattice = P("minecraft:dark_oak_fence");
  const gold = P("minecraft:gold_block");
  const sx = -d.z;
  const sz = d.x;
  const CA = B0 + 5;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const top = g0 + Hb; // Oberkante des Sockels
  const Bt = B0 - 3; // halbe Breite oben auf dem Sockel
  const halfAt = (/** @type {number} */ h) => B0 - Math.round((3 * h * h) / (Hb * Hb)); // geschwungene Neigung
  const sdir = STAIR_DIRS.find(([x, z]) => x === d.x && z === d.z)?.[2] ?? 0;
  const stair = P("minecraft:stone_brick_stairs", { weirdo_direction: sdir, upside_down_bit: false });
  runEdit(ses.player, { label: "Japanische Burg", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Steinsockel mit geschwungenen Mauern
    for (let h = 0; h <= Hb; h++) {
      const s = halfAt(h);
      for (let l = -B0 - 1; l <= B0 + 1; l++)
        for (let a = -B0 - 1; a <= B0 + 1; a++) {
          const inside = Math.abs(l) <= s && Math.abs(a) <= s;
          const r = hashAt(l, h, a);
          put(l, a, g0 + h, inside ? P(h === Hb ? "minecraft:gravel" : r < 0.35 ? "minecraft:cobblestone" : r < 0.6 ? "minecraft:andesite" : r < 0.75 ? "minecraft:mossy_cobblestone" : "minecraft:stone") : h === 0 ? P("minecraft:gravel") : A);
        }
    }
    // gerade Treppe vorne hinauf (3 breit), oberste Stufe direkt an der Sockelkante
    for (let k = 0; k < Hb; k++) {
      const a = -Bt - Hb + k;
      for (let l = -1; l <= 1; l++) {
        for (let y = g0; y <= g0 + k; y++) put(l, a, y, P("minecraft:stone_bricks"));
        put(l, a, g0 + k + 1, stair);
        for (let y = g0 + k + 2; y <= top + 3; y++) put(l, a, y, A);
      }
    }
    yield;
    // Stockwerke
    let y0 = top + 1;
    for (let k = 0; k < nT; k++) {
      const S = Math.max(2, Bt - 1 - k * Math.max(1, Math.floor((Bt - 3) / nT)));
      const h = 4;
      for (let l = -S; l <= S; l++)
        for (let a = -S; a <= S; a++) {
          put(l, a, y0 - 1, beam);
          const edge = Math.abs(l) === S || Math.abs(a) === S;
          for (let y = 0; y < h; y++) {
            let b = edge ? wallP() : A;
            if (edge && Math.abs(l) === S && Math.abs(a) === S) b = post;
            else if (edge && y === h - 1) b = beam;
            else if (edge && y === 1 && (Math.abs(l) === S ? a : l) % 2 === 0 && Math.abs(Math.abs(l) === S ? a : l) < S - 1) b = lattice;
            if (k === 0 && a === -S && Math.abs(l) <= 1 && y <= 2) b = A; // Eingang
            put(l, a, y0 + y, b);
          }
        }
      const ye = y0 + h; // Traufe
      const last = k === nT - 1;
      if (!last) {
        // vorstehendes Dach mit hochgezogenen Ecken
        for (let l = -S - 2; l <= S + 2; l++)
          for (let a = -S - 2; a <= S + 2; a++) {
            const m = Math.max(Math.abs(l), Math.abs(a));
            const corner = Math.abs(l) === S + 2 && Math.abs(a) === S + 2;
            put(l, a, ye, m <= S ? beam : roofP()); // Decke und Traufe
            if (m === S || corner) put(l, a, ye + 1, roofP());
          }
        // Ziergiebel vorne und hinten auf jedem zweiten Stockwerk
        if (k % 2 === 1)
          for (const s of [-1, 1])
            for (let j = 0; j <= 2; j++) for (let l = -2 + j; l <= 2 - j; l++) put(l, s * (S + 1), ye + 1 + j, Math.abs(l) === 2 - j ? roofP() : wallP());
        y0 = ye + 2;
      } else {
        // Walmdach (First längs) mit goldenen Firstfiguren
        for (let l = -S; l <= S; l++) for (let a = -S; a <= S; a++) put(l, a, ye, beam);
        for (let j = 0; j <= S + 2; j++) {
          const ea = S + 2 - j;
          const el = ea + 1;
          for (let l = -el; l <= el; l++)
            for (let a = -ea; a <= ea; a++) if (Math.abs(l) === el || Math.abs(a) === ea || ea === 0) put(l, a, ye + 1 + j, roofP());
        }
        const yr = ye + S + 3;
        for (const s of [-1, 1]) {
          put(s * 1, 0, yr, gold);
          put(s * 1, 0, yr + 1, gold);
        }
        y0 = yr;
      }
      yield;
    }
  });
}

/**
 * Mittelalterlicher Marktplatz mit Fachwerkhäusern: auf den Boden zielen, in Blickrichtung entsteht ein gepflasterter
 * Platz mit achteckigem Brunnen in der Mitte. An allen vier Seiten stehen schmale Fachwerkhäuser mit dem Giebel zum
 * Platz: Erdgeschoss aus Bruchstein mit Tür und Fenstern, darüber ein oder zwei vorkragende Obergeschosse mit dunklem
 * Fachwerk (Pfosten und Balken) und Gefachen aus Muster 1 und ein steiles Satteldach aus Muster 2. In der Mitte jeder
 * Seite führt eine Gasse hinaus. Radius X = halbe Platzgröße.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTimberSquare(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Q = Math.max(8, Math.min(16, c.rx));
  const fill = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const post = P("minecraft:dark_oak_log");
  const beam = P("minecraft:dark_oak_planks");
  const sx = -d.z;
  const sz = d.x;
  const CA = Q + 9; // Platzmitte in Blickrichtung
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const R = Q + 8;
  runEdit(ses.player, { label: "Fachwerk-Marktplatz", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Pflaster und Platz freiräumen
    for (let l = -R; l <= R; l++) {
      for (let a = -R; a <= R; a++) {
        const h = hashAt(l, a, 1);
        put(l, a, g0, P(h < 0.45 ? "minecraft:cobblestone" : h < 0.75 ? "minecraft:stone_bricks" : h < 0.9 ? "minecraft:andesite" : "minecraft:mossy_cobblestone"));
        for (let y = g0 + 1; y <= g0 + 18; y++) put(l, a, y, A);
      }
      yield;
    }
    // Brunnen: achteckiges Becken mit Säule
    for (let l = -3; l <= 3; l++)
      for (let a = -3; a <= 3; a++) {
        const r = Math.max(Math.abs(l), Math.abs(a)) + Math.min(Math.abs(l), Math.abs(a)) * 0.4;
        if (r > 3.3) continue;
        put(l, a, g0, P("minecraft:stone_bricks"));
        put(l, a, g0 + 1, r > 2.3 ? P("minecraft:stone_bricks") : P("minecraft:water"));
      }
    for (let y = g0 + 1; y <= g0 + 3; y++) put(0, 0, y, P("minecraft:stone_bricks"));
    put(0, 0, g0 + 4, P("minecraft:lantern"));
    // Häuser: (u, v) je Seite, v = Abstand nach außen
    const sides = /** @type {((u: number, v: number) => [number, number])[]} */ ([(u, v) => [u, -v], (u, v) => [-u, v], (u, v) => [v, u], (u, v) => [-v, -u]]);
    let hn = 0;
    for (const side of sides) {
      const put2 = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
        const [l, a] = side(u, v);
        put(l, a, y, b);
      };
      const nH = Math.floor((Q - 1) / 5);
      for (const sg of [-1, 1])
        for (let i = 0; i < nH; i++) {
          const u0 = sg > 0 ? 2 + 5 * i : -(2 + 5 * i) - 4;
          const F = 2 + (hashAt(hn++, 7, 3) < 0.5 ? 1 : 0); // Stockwerke
          const v0 = Q + 1; // Vorderkante der Obergeschosse (kragt einen Block vor)
          const v1 = Q + 6;
          // Erdgeschoss
          for (let u = u0; u <= u0 + 4; u++)
            for (let v = v0 + 1; v <= v1; v++) {
              const edge = u === u0 || u === u0 + 4 || v === v0 + 1 || v === v1;
              for (let y = 1; y <= 3; y++) {
                let b = edge ? P("minecraft:cobblestone") : A;
                if (v === v0 + 1 && u === u0 + 2 && y <= 2) b = A; // Tür
                else if (v === v0 + 1 && (u === u0 + 1 || u === u0 + 3) && y === 2) b = P("minecraft:glass_pane");
                put2(u, v, g0 + y, b);
              }
            }
          // Obergeschosse mit Fachwerk
          for (let k = 1; k < F; k++) {
            const yb = g0 + 1 + 3 * k; // Balkenlage
            for (let u = u0; u <= u0 + 4; u++)
              for (let v = v0; v <= v1; v++) {
                put2(u, v, yb, beam);
                const edge = u === u0 || u === u0 + 4 || v === v0 || v === v1;
                for (let y = 1; y <= 2; y++) {
                  let b = edge ? fill() : A;
                  if (edge && (u === u0 || u === u0 + 4 || u === u0 + 2) && (v === v0 || v === v1)) b = post;
                  else if (edge && (v === v0 + 2 || v === v1 - 2) && (u === u0 || u === u0 + 4)) b = post;
                  else if (edge && y === 2 && (v === v0 || v === v1) && (u === u0 + 1 || u === u0 + 3)) b = P("minecraft:glass_pane");
                  put2(u, v, yb + y, b);
                }
              }
          }
          // steiles Satteldach (First zum Platz hin), Giebel mit Fachwerk
          const top = g0 + 3 * F;
          for (let k = 0; k <= 2; k++)
            for (let v = v0 - 1; v <= v1 + 1; v++)
              for (let dy = 0; dy <= 1; dy++) {
                const y = top + 1 + 2 * k + dy;
                put2(u0 + k, v, y, roofP());
                put2(u0 + 4 - k, v, y, roofP());
                for (let u = u0 + k + 1; u <= u0 + 3 - k; u++) put2(u, v, y, v === v0 || v === v1 ? (u === u0 + 2 ? post : fill()) : A);
              }
          put2(u0 + 2, v0 - 1, top + 2, P("minecraft:dark_oak_fence")); // Ausleger am Giebel
          yield;
        }
    }
  });
}

/**
 * Aztekischer Ballspielplatz: auf den Boden zielen, in Blickrichtung liegt ein langer Platz in I-Form. Den schmalen
 * Mittelgang begleiten auf beiden Seiten schräge Bänke aus Treppenstufen und darüber senkrechte Mauern aus Muster 1,
 * in deren Mitte je ein steinerner Ring hängt. An beiden Enden öffnen sich breite Querfelder mit niedriger Mauer, und
 * dahinter steht jeweils ein kleiner Stufentempel mit Treppe und Schrein (Dach aus Muster 2). Radius Z = halbe Länge.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildBallCourt(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const L = Math.max(10, Math.min(24, c.rz));
  const w = 3;
  const E = w + 7;
  const Hw = 6;
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const CA = L + 16;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const stairTo = (/** @type {number} */ vx, /** @type {number} */ vz, /** @type {string} */ id) => P(id, { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === vx && z === vz)?.[2] ?? 0, upside_down_bit: false });
  runEdit(ses.player, { label: "Ballspielplatz", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Boden und freiräumen
    for (let l = -E - 1; l <= E + 1; l++) {
      for (let a = -L - 16; a <= L + 16; a++) {
        const court = (Math.abs(l) <= w && Math.abs(a) <= L + 5) || (Math.abs(l) <= E && Math.abs(a) > L && Math.abs(a) <= L + 5);
        put(l, a, g0, P(court ? "minecraft:smooth_sandstone" : "minecraft:grass_block"));
        for (let y = g0 + 1; y <= g0 + 14; y++) put(l, a, y, A);
      }
      yield;
    }
    // Schräge Bänke (Treppen steigen nach außen) und senkrechte Mauern entlang des Mittelgangs
    for (const s of [-1, 1]) {
      const st = stairTo(sx * s, sz * s, "minecraft:sandstone_stairs");
      for (let a = -L; a <= L; a++) {
        for (let k = 1; k <= 3; k++) {
          const l = s * (w + k);
          for (let y = 1; y < k; y++) put(l, a, g0 + y, wallP());
          put(l, a, g0 + k, st);
        }
        for (let k = 4; k <= 6; k++) for (let y = 1; y <= Hw; y++) put(s * (w + k), a, g0 + y, wallP());
        put(s * (w + 6), a, g0 + Hw + 1, (a & 1) === 0 ? wallP() : A);
      }
      // Steinring in der Mitte, senkrecht an der Mauer
      for (let a = -1; a <= 1; a++) for (let y = Hw - 2; y <= Hw; y++) put(s * (w + 3), a, g0 + y, a === 0 && y === Hw - 1 ? A : P("minecraft:chiseled_stone_bricks"));
      yield;
    }
    // Niedrige Mauern um die Querfelder (Lücke nach hinten zum Tempel)
    for (const sa of [-1, 1]) {
      for (let a = L + 1; a <= L + 6; a++) for (const s of [-1, 1]) for (let y = 1; y <= 3; y++) put(s * E, sa * a, g0 + y, wallP());
      for (let l = -E; l <= E; l++) if (Math.abs(l) > 1) for (let y = 1; y <= 3; y++) put(l, sa * (L + 6), g0 + y, wallP());
      // Stufentempel hinter dem Querfeld
      const at0 = sa * (L + 11);
      for (let l = -3; l <= 3; l++)
        for (let da = -3; da <= 3; da++) {
          const m = Math.max(Math.abs(l), Math.abs(da));
          for (let y = 1; y <= 4; y++) if (m <= (y <= 2 ? 3 : 2)) put(l, at0 + da, g0 + y, wallP());
        }
      // Treppe zum Platz hin
      const st = stairTo(d.x * sa, d.z * sa, "minecraft:sandstone_stairs");
      for (let k = 0; k <= 3; k++) put(0, at0 - sa * (4 - k), g0 + 1 + k, st);
      // Schrein mit Tür zum Platz
      for (let l = -1; l <= 1; l++)
        for (let da = -1; da <= 1; da++) {
          const edge = Math.abs(l) === 1 || Math.abs(da) === 1;
          for (let y = 5; y <= 7; y++) put(l, at0 + da, g0 + y, edge && !(l === 0 && da === -sa && y <= 6) ? wallP() : A);
        }
      for (let l = -2; l <= 2; l++) for (let da = -2; da <= 2; da++) put(l, at0 + da, g0 + 8, roofP());
      for (let l = -1; l <= 1; l++) for (let da = -1; da <= 1; da++) put(l, at0 + da, g0 + 9, roofP());
      yield;
    }
  });
}

/**
 * Wikinger-Langhaus mit Hafen: auf den Boden zielen. Quer vor dir steht ein langes, leicht bauchiges Haus mit Wänden
 * aus Muster 1, einem steilen Satteldach aus Muster 2, das an den Enden höher steht, und gekreuzten Drachenköpfen auf
 * den Giebeln; innen eine Feuerstelle und Bänke. Dahinter liegt eine Bucht mit Kiesstrand, ein Steg auf Pfählen führt
 * hinaus, und daneben liegt ein Drachenboot mit Schilden, Mast und gestreiftem Segel. Radius X = halbe Hauslänge,
 * Radius Z = Länge der Bucht.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildLonghouse(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Lh = Math.max(8, Math.min(16, c.rx));
  const D = Math.max(14, Math.min(26, c.rz));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const hc = 5; // Hausmitte (a)
  const top = g0 + 3; // Oberkante der Wände
  const B0 = 12; // Beginn der Bucht
  const B1 = B0 + D;
  const W = Lh + 5;
  const half = (/** @type {number} */ l) => (Math.abs(l) >= Lh - 1 ? 2 : 3); // bauchige Form
  runEdit(ses.player, { label: "Wikinger-Langhaus", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Gelände, Strand und Bucht
    for (let l = -W - 1; l <= W + 1; l++) {
      for (let a = -1; a <= B1 + 1; a++) {
        const bay = a >= B0 && a <= B1 && Math.abs(l) <= W;
        for (let y = g0 - 4; y <= g0 + 12; y++) {
          let b = A;
          if (bay) b = y === g0 - 4 ? P(hashAt(l, a, 1) < 0.5 ? "minecraft:gravel" : "minecraft:sand") : y <= g0 ? P("minecraft:water") : A;
          else if (y < g0) b = P(y === g0 - 4 ? "minecraft:stone" : "minecraft:dirt");
          else if (y === g0) b = P(a >= B0 - 2 && a < B0 ? "minecraft:gravel" : "minecraft:grass_block");
          put(l, a, y, b);
        }
      }
      yield;
    }
    // Langhaus: bauchige Wände, Tür zur Bucht, Feuerstelle und Bänke
    for (let l = -Lh; l <= Lh; l++)
      for (let a = hc - 3; a <= hc + 3; a++) {
        const hw = half(l);
        if (Math.abs(a - hc) > hw) continue;
        put(l, a, g0, P("minecraft:spruce_planks"));
        const edge = Math.abs(l) === Lh || Math.abs(a - hc) === hw;
        for (let y = 1; y <= 3; y++) {
          let b = edge ? wallP() : A;
          if (a === hc + hw && (l === 0 || l === 1) && y <= 2) b = A; // Tür zur Bucht
          if (a === hc - hw && l === 0 && y <= 2) b = A; // Hintertür
          put(l, a, g0 + y, b);
        }
      }
    for (const l of [-Lh + 3, -2, 2, Lh - 3]) {
      put(l, hc, g0, P("minecraft:cobblestone"));
      put(l, hc, g0 + 1, P("minecraft:campfire"));
    }
    for (let l = -Lh + 2; l <= Lh - 2; l++) for (const s of [-1, 1]) if (l !== 0 && l !== 1) put(l, hc + s * 2, g0 + 1, P("minecraft:spruce_slab"));
    // Steiles Satteldach, an den Enden einen Block höher, Giebel aus Muster 1
    let ridge = 0;
    for (let l = -Lh - 1; l <= Lh + 1; l++) {
      const lift = Math.abs(l) >= Lh ? 1 : 0;
      for (let k = 0; k <= 4; k++) {
        const y = top + 1 + k + lift;
        for (const s of [-1, 1]) put(l, hc + s * (4 - k), y, roofP());
        if (Math.abs(l) === Lh) for (let a = hc - 3 + k; a <= hc + 3 - k; a++) put(l, a, y, wallP());
        if (k === 4) ridge = Math.max(ridge, y);
      }
      if (Math.abs(l) === Lh) for (let a = hc - 3; a <= hc + 3; a++) put(l, a, top + 1, Math.abs(a - hc) === 3 ? roofP() : wallP());
    }
    // Gekreuzte Drachenköpfe auf beiden Giebeln
    for (const s of [-1, 1]) {
      const l = s * (Lh + 1);
      put(l, hc - 1, ridge + 1, P("minecraft:dark_oak_fence"));
      put(l, hc + 1, ridge + 1, P("minecraft:dark_oak_fence"));
      put(l, hc - 2, ridge + 2, P("minecraft:dark_oak_planks"));
      put(l, hc + 2, ridge + 2, P("minecraft:dark_oak_planks"));
    }
    yield;
    // Steg auf Pfählen
    const pierEnd = B0 + Math.floor(D * 0.6);
    for (let a = B0 - 2; a <= pierEnd; a++)
      for (const l of [0, 1]) {
        put(l, a, g0 + 1, P("minecraft:spruce_planks"));
        if (a >= B0 && (a - B0) % 3 === 0) for (let y = g0 - 3; y <= g0; y++) put(l, a, y, P("minecraft:spruce_log"));
      }
    // Drachenboot neben dem Steg (längs zur Bucht)
    const a0 = B0 + 3;
    const a1 = a0 + Math.min(12, D - 5);
    for (let a = a0; a <= a1; a++) {
      const end = a === a0 || a === a1;
      for (const l of [3, 4, 5]) {
        if (end && l !== 4) continue;
        put(l, a, g0 - 1, P("minecraft:spruce_planks"));
        put(l, a, g0, l === 4 && !end ? P("minecraft:spruce_slab") : P("minecraft:spruce_planks"));
        if (l !== 4) put(l, a, g0 + 1, P("minecraft:spruce_planks"));
      }
      if (!end && (a - a0) % 2 === 1) for (const l of [2, 6]) put(l, a, g0 + 1, P((a - a0) % 4 === 1 ? "minecraft:red_wool" : "minecraft:yellow_wool")); // Schilde
    }
    // Steven mit Drachenkopf und Heck
    for (const [a, s] of [[a0, -1], [a1, 1]]) {
      put(4, a, g0 + 1, P("minecraft:spruce_planks"));
      put(4, a + s, g0 + 2, P("minecraft:dark_oak_planks"));
      put(4, a + s, g0 + 3, P("minecraft:dark_oak_planks"));
      put(4, a + 2 * s, g0 + 4, P("minecraft:dark_oak_fence"));
    }
    // Mast mit gestreiftem Segel quer zum Boot
    const am = Math.round((a0 + a1) / 2);
    for (let y = g0 + 1; y <= g0 + 8; y++) put(4, am, y, P("minecraft:spruce_log"));
    for (let l = 2; l <= 6; l++) for (let y = g0 + 4; y <= g0 + 7; y++) if (l !== 4) put(l, am, y, P(l % 2 === 0 ? "minecraft:red_wool" : "minecraft:white_wool"));
  });
}

/**
 * Griechisches Theater am Hang: auf den Boden zielen. In Blickrichtung liegt eine runde Orchestra mit Altar, um die
 * sich ein etwas mehr als halbrunder Zuschauerraum aus ansteigenden Sitzstufen (Treppenstufen zur Mitte) wie in einen
 * Hang legt, mit Aufgängen und einem Umgang in halber Höhe. Auf deiner Seite steht das Bühnenhaus aus Muster 1 mit drei
 * Toren, davor eine Säulenhalle mit Dach aus Muster 2. Radius X = Radius der Orchestra, Radius Y = Sitzreihen (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildGreekTheater(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Ro = Math.max(4, Math.min(9, c.rx));
  const N = Math.max(6, Math.min(16, 2 * c.ry));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const CA = Ro + 8; // Mitte der Orchestra
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const R = Ro + N + 2;
  /** Treppe, deren Rückenlehne nach außen zeigt (steigt von der Mitte weg) @param {number} l @param {number} a */
  const seat = (l, a) => {
    const vx = sx * l + d.x * a;
    const vz = sz * l + d.z * a;
    const dir = Math.abs(vx) >= Math.abs(vz) ? [Math.sign(vx), 0] : [0, Math.sign(vz)];
    return P("minecraft:stone_brick_stairs", { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === dir[0] && z === dir[1])?.[2] ?? 0, upside_down_bit: false });
  };
  runEdit(ses.player, { label: "Griechisches Theater", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    const mid = Ro + Math.round(N / 2);
    for (let l = -R; l <= R; l++) {
      for (let a = -Ro - 8; a <= R; a++) {
        const r = Math.hypot(l, a);
        for (let y = g0 + 1; y <= g0 + N + 4; y++) put(l, a, y, A);
        if (r <= Ro + 0.5) {
          put(l, a, g0, P(r < 1 ? "minecraft:chiseled_stone_bricks" : (Math.floor(r) % 2 ? "minecraft:smooth_stone" : "minecraft:polished_andesite")));
          continue;
        }
        put(l, a, g0, P("minecraft:grass_block"));
        // Zuschauerraum: etwas mehr als ein Halbkreis, nach hinten (weg von dir)
        if (a / r < -0.26 || r > Ro + N + 1.5) continue;
        const row = Math.min(N + 1, Math.floor(r - Ro));
        const h = row;
        for (let y = g0 + 1; y < g0 + h; y++) put(l, a, y, P("minecraft:stone"));
        const ang = Math.atan2(l, a);
        const aisle = Math.abs(((ang / (Math.PI / 6)) % 1 + 1) % 1 - 0.5) > 0.44 && row <= N;
        if (row > N) put(l, a, g0 + h, P("minecraft:grass_block"));
        else if (Math.floor(r - Ro) === mid - Ro || aisle) put(l, a, g0 + h, P("minecraft:stone_bricks"));
        else put(l, a, g0 + h, seat(l, a));
      }
      yield;
    }
    // Altar in der Mitte
    put(0, 0, g0 + 1, P("minecraft:chiseled_stone_bricks"));
    put(0, 0, g0 + 2, P("minecraft:campfire"));
    // Bühnenhaus auf deiner Seite mit drei Toren, davor Säulenhalle
    const s0 = -Ro - 6;
    const s1 = -Ro - 3;
    const SW = Ro + 4;
    for (let l = -SW; l <= SW; l++)
      for (let a = s0; a <= s1; a++) {
        const edge = Math.abs(l) === SW || a === s0 || a === s1;
        put(l, a, g0, P("minecraft:smooth_stone"));
        for (let y = 1; y <= 6; y++) {
          let b = edge ? wallP() : A;
          if (a === s1 && y <= 3 && (l === 0 || Math.abs(l) === Math.round(SW / 2))) b = A; // Tore
          put(l, a, g0 + y, b);
        }
        put(l, a, g0 + 7, roofP());
      }
    for (let l = -SW; l <= SW; l++) {
      for (let a = s1 + 1; a <= s1 + 2; a++) put(l, a, g0, P("minecraft:smooth_stone"));
      if (l % 2 === 0) for (let y = 1; y <= 4; y++) put(l, s1 + 2, g0 + y, P("minecraft:quartz_pillar"));
      for (let a = s1 + 1; a <= s1 + 2; a++) put(l, a, g0 + 5, roofP());
    }
  });
}

/**
 * Hängebrücke über einen Abgrund mit zwei Wachtürmen: auf den Boden zielen. Vor dir öffnet sich quer eine tiefe
 * Felsspalte mit zerklüfteten Wänden und einem Bach am Grund. Auf beiden Seiten steht ein hölzerner Wachturm mit
 * Leiter, Aussichtsplattform, Geländer und Dach, und zwischen den Plattformen hängt eine lange Seilbrücke aus Brettern
 * mit Seilgeländer, die in der Mitte durchhängt. Radius Y = Tiefe (× 2), Radius Z = Breite der Spalte (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildChasmBridge(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Dc = Math.max(10, Math.min(40, 2 * c.ry + 6));
  const Wc = Math.max(8, Math.min(30, 2 * c.rz));
  const Lc = 18;
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const logP = P("minecraft:spruce_log");
  const plank = P("minecraft:spruce_planks");
  const fence = P("minecraft:spruce_fence");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const A1 = 7;
  const A2 = A1 + Wc;
  const ladder = P("minecraft:ladder", { facing_direction: sz < 0 ? 2 : sz > 0 ? 3 : sx < 0 ? 4 : 5 });
  const rock = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y) => P(hashAt(l, y, a) < 0.3 ? "minecraft:andesite" : hashAt(a, l, y) < 0.15 ? "minecraft:mossy_cobblestone" : hashAt(y, a, l) < 0.1 ? "minecraft:tuff" : "minecraft:stone");
  const deckY = g0 + 8;
  runEdit(ses.player, { label: "Abgrund mit Hängebrücke", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Spalte: zu den Enden schmaler, Wände zerklüftet, Bach am Grund
    for (let l = -Lc - 1; l <= Lc + 1; l++) {
      const shrink = Math.max(0, Math.abs(l) - (Lc - 5)) * (Wc / 10);
      for (let a = A1 - 2; a <= A2 + 2; a++) {
        const jag = Math.round((hashAt(l, a, 3) - 0.5) * 1.5);
        const lo = A1 + shrink / 2 + jag;
        const hi = A2 - shrink / 2 + jag;
        const inside = a >= lo && a <= hi && Math.abs(l) <= Lc && hi - lo >= 1;
        const wall = !inside && a >= lo - 1 && a <= hi + 1 && Math.abs(l) <= Lc + 1;
        if (!inside && !wall) continue;
        for (let y = g0 - Dc - 1; y <= g0; y++) {
          if (inside) {
            const mid = Math.abs(a - (lo + hi) / 2) <= 1;
            put(l, a, y, y === g0 - Dc - 1 ? rock(l, a, y) : y === g0 - Dc ? (mid ? P("minecraft:water") : P("minecraft:gravel")) : A);
          } else put(l, a, y, y === g0 ? P("minecraft:grass_block") : rock(l, a, y));
        }
        if (inside) for (let y = g0 + 1; y <= g0 + 3; y++) put(l, a, y, A);
      }
      yield;
    }
    // Wachtürme an beiden Rändern
    for (const [ac, s] of [[A1 - 4, 1], [A2 + 4, -1]]) {
      for (let l = -2; l <= 2; l++)
        for (let a = ac - 2; a <= ac + 2; a++) {
          const corner = Math.abs(l) === 2 && Math.abs(a - ac) === 2;
          for (let y = g0 + 1; y <= g0 + 12; y++) put(l, a, y, corner ? logP : A);
          put(l, a, g0, P("minecraft:cobblestone"));
          put(l, a, deckY, plank);
          const rim = Math.abs(l) === 2 || Math.abs(a - ac) === 2;
          const gap = a === ac + 2 * s && (l === 0 || l === 1);
          if (rim && !corner && !gap) put(l, a, deckY + 1, fence);
          put(l, a, g0 + 12, P("minecraft:dark_oak_planks"));
        }
      for (let l = -1; l <= 1; l++) for (let a = ac - 1; a <= ac + 1; a++) put(l, a, g0 + 13, P("minecraft:dark_oak_planks"));
      put(0, ac, g0 + 14, P("minecraft:dark_oak_planks"));
      put(0, ac, g0 + 15, P("minecraft:red_wool")); // Wimpel
      // Leiter innen an der linken Seite, durch die Plattform
      for (let y = g0 + 1; y <= deckY; y++) {
        put(-2, ac, y, plank);
        put(-1, ac, y, ladder);
      }
      put(0, ac, g0 + 1, P("minecraft:barrel"));
      yield;
    }
    // Seilbrücke zwischen den Plattformen, hängt in der Mitte durch
    const b0 = A1 - 1;
    const b1 = A2 + 1;
    const sag = Math.min(4, Math.round(Wc / 6));
    for (let a = b0; a <= b1; a++) {
      const tt = (a - b0) / (b1 - b0);
      const y = Math.round(deckY - sag * Math.sin(Math.PI * tt));
      for (const l of [0, 1]) {
        put(l, a, y, P(hashAt(a, l, 5) < 0.15 ? "minecraft:oak_slab" : "minecraft:spruce_slab"));
        for (let yy = y + 1; yy <= y + 3; yy++) put(l, a, yy, A);
      }
      for (const l of [-1, 2]) put(l, a, y + 1, fence);
    }
  });
}

/**
 * Zirkuszelt: auf den Boden zielen, in Blickrichtung steht ein großes rundes Zelt mit rot-weiß gestreiften Wänden und
 * spitzem, ebenso gestreiftem Kegeldach, oben ein Mittelmast mit Fahne. Vorne ist ein breiter Eingang. Innen liegt eine
 * runde Manege mit Sägemehl (Sand) und roter Bande, ringsum steigen Zuschauerränge aus Holzstufen an, und vom Dach
 * hängen Laternen. Radius X = Zeltradius.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildCircusTent(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R = Math.max(6, Math.min(16, c.rx));
  const H = Math.round(R * 0.8) + 6; // Spitze über dem Boden
  const Hw = 4;
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const CA = R + 3;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const stripe = (/** @type {number} */ l, /** @type {number} */ a) => P(Math.floor(((Math.atan2(l, a) + Math.PI) / (Math.PI * 2)) * 16) % 2 ? "minecraft:white_wool" : "minecraft:red_wool");
  const Rm = Math.max(3, Math.round(R * 0.4)); // Manege
  const roofR = (/** @type {number} */ y) => (R + 0.5) * (1 - (y - (g0 + Hw)) / (H - Hw)); // Kegel
  runEdit(ses.player, { label: "Zirkuszelt", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    for (let l = -R - 1; l <= R + 1; l++) {
      for (let a = -R - 1; a <= R + 1; a++) {
        const r = Math.hypot(l, a);
        if (r > R + 0.5) continue;
        for (let y = g0 + 1; y <= g0 + H + 2; y++) put(l, a, y, A);
        // Boden: Manege mit Sand, Bande, Ränge aus Holz
        if (r <= Rm - 0.5) put(l, a, g0, P("minecraft:sand"));
        else if (r <= Rm + 0.5) {
          put(l, a, g0, P("minecraft:sand"));
          put(l, a, g0 + 1, P("minecraft:red_concrete"));
        } else {
          put(l, a, g0, P("minecraft:spruce_planks"));
          const row = Math.floor((r - Rm - 1.5) / 2); // Ränge alle 2 Blöcke eine Stufe höher
          const entrance = a < 0 && Math.abs(l) <= 1;
          if (row >= 0 && r <= R - 1.5 && !entrance) {
            for (let y = 1; y <= row; y++) put(l, a, g0 + y, P("minecraft:spruce_planks"));
            put(l, a, g0 + row + 1, P("minecraft:oak_slab"));
          }
        }
        // Wand: gestreift, vorne Eingang (3 breit, 3 hoch)
        if (r > R - 0.5) for (let y = 1; y <= Hw; y++) put(l, a, g0 + y, a < 0 && Math.abs(l) <= 1 && y <= 3 ? A : stripe(l, a));
        // Dach: Kegelmantel
        for (let y = g0 + Hw + 1; y <= g0 + H; y++) {
          const ro = roofR(y - 1);
          const ri = roofR(y) - 0.9;
          if (r <= ro && r > ri) put(l, a, y, stripe(l, a));
        }
      }
      yield;
    }
    // Mittelmast mit Fahne, Laternen unter dem Dach
    for (let y = g0 + 1; y <= g0 + H + 2; y++) put(0, 0, y, P("minecraft:spruce_log"));
    put(1, 0, g0 + H + 2, P("minecraft:yellow_wool"));
    put(2, 0, g0 + H + 2, P("minecraft:yellow_wool"));
    put(0, 0, g0 + 1, P("minecraft:spruce_log"));
    for (const [l, a] of [[Rm + 1, 0], [-Rm - 1, 0], [0, Rm + 1], [0, -Rm - 1]]) {
      const yTop = g0 + Math.floor(Hw + (H - Hw) * (1 - Math.hypot(l, a) / (R + 0.5))) - 1;
      for (let y = yTop; y > yTop - 2; y--) put(l, a, y, P("minecraft:chain"));
      put(l, a, yTop - 2, P("minecraft:lantern"));
    }
  });
}

/**
 * Eisenbahn-Viadukt über ein Tal: auf den Boden zielen. In Blickrichtung senkt sich ein Tal mit einem Fluss am Grund,
 * darüber führt in Bodenhöhe ein Viadukt aus Muster 1: hohe Pfeiler und Rundbögen in Reihe, oben eine Fahrbahn mit
 * Brüstung und einem Gleis. In der Mitte steht ein kleiner Zug aus Lok mit Schornstein und Führerhaus und zwei Wagen.
 * Radius Y = Taltiefe (× 2), Radius Z = Länge (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildViaduct(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Dv = Math.max(8, Math.min(30, 2 * c.ry + 6));
  const Lv = Math.max(18, Math.min(60, 2 * c.rz));
  const Wv = 14;
  const stoneP = picker(ses.s.pattern);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1; // Fahrbahn
  const v0 = 4;
  const v1 = v0 + Lv;
  const depth = (/** @type {number} */ a) => (a <= v0 || a >= v1 ? 0 : Math.round(Dv * Math.sin((Math.PI * (a - v0)) / Lv)));
  const rail = P("minecraft:rail", { rail_direction: d.x !== 0 ? 1 : 0 });
  runEdit(ses.player, { label: "Viadukt", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Tal mit Fluss
    const mid = (v0 + v1) / 2;
    for (let l = -Wv; l <= Wv; l++) {
      for (let a = v0; a <= v1; a++) {
        const h = depth(a);
        if (h <= 0) continue;
        const gy = g0 - h;
        for (let y = gy + 1; y <= g0 + 8; y++) put(l, a, y, A);
        const river = Math.abs(a - mid) <= 1.5 && h >= Dv - 1;
        put(l, a, gy, river ? P("minecraft:water") : P(h > Dv * 0.85 ? "minecraft:gravel" : "minecraft:grass_block"));
        if (river) put(l, a, gy - 1, P("minecraft:gravel"));
      }
      yield;
    }
    // Pfeiler und Bögen
    const span = 6;
    for (let a = v0 - 2; a <= v1 + 2; a++) {
      const h = depth(a);
      const k = ((a - v0) % span + span) % span;
      const pier = k === 0 || k === 1;
      const cA = Math.floor((a - v0) / span) * span + v0 + 3.5; // Bogenmitte
      const rise = Math.min(h - 1, 3);
      for (let l = -2; l <= 2; l++) {
        if (pier) {
          for (let y = g0 - h; y <= g0; y++) put(l, a, y, stoneP());
        } else {
          // Bogen: Laibung als Halbkreis unter der Fahrbahn
          const under = g0 - 1 - Math.round(rise * Math.sqrt(Math.max(0, 1 - ((a - cA) / 2.5) ** 2)));
          for (let y = Math.max(g0 - h, under); y <= g0; y++) put(l, a, y, stoneP());
        }
      }
      // Fahrbahn, Brüstung, Gleis
      for (const l of [-2, 2]) put(l, a, g0 + 1, stoneP());
      for (let l = -1; l <= 1; l++) {
        put(l, a, g0, P("minecraft:gravel"));
        put(l, a, g0 + 1, A);
        put(l, a, g0 + 2, A);
      }
      put(0, a, g0 + 1, rail);
    }
    yield;
    // Kleiner Zug in der Mitte: Lok und zwei Wagen
    const tz = Math.round(mid) - 7;
    for (let k = 0; k < 4; k++)
      for (let l = -1; l <= 1; l++) {
        const a = tz + k;
        if (k < 3) {
          // Kessel und Schornstein
          put(l, a, g0 + 2, P(l === 0 ? "minecraft:black_concrete" : "minecraft:gray_concrete"));
          if (l === 0) put(l, a, g0 + 3, P("minecraft:black_concrete"));
        } else {
          for (let y = 2; y <= 4; y++) put(l, a, g0 + y, P(y === 3 && l === 0 ? "minecraft:glass_pane" : "minecraft:red_concrete"));
          put(l, a, g0 + 5, P("minecraft:black_concrete"));
        }
      }
    put(0, tz, g0 + 4, P("minecraft:black_concrete"));
    put(0, tz, g0 + 5, P("minecraft:campfire")); // Dampf aus dem Schornstein
    for (let w = 0; w < 2; w++) {
      const a0 = tz + 5 + w * 4;
      for (let k = 0; k < 3; k++)
        for (let l = -1; l <= 1; l++) {
          put(l, a0 + k, g0 + 2, P("minecraft:spruce_planks"));
          if (l !== 0 || k !== 1) put(l, a0 + k, g0 + 3, P(w === 0 ? "minecraft:barrel" : "minecraft:oak_planks"));
        }
    }
  });
}

/**
 * Burg-Turnierplatz: auf den Boden zielen, in Blickrichtung liegt eine lange Turnierbahn aus Sand mit einer Schranke in
 * der Mitte und einem niedrigen Zaun ringsum. Rechts steht in der Mitte eine Tribüne mit Sitzstufen und einem
 * gestreiften Baldachin aus Wolle auf Pfosten, in der Mitte eine erhöhte Ehrenloge mit Bannern. An beiden Enden der
 * Bahn stehen bunte Rundzelte mit Wimpeln. Radius Z = halbe Bahnlänge.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildJoust(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Lj = Math.max(12, Math.min(26, c.rz));
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const fence = P("minecraft:oak_fence");
  const sx = -d.z;
  const sz = d.x;
  const CA = Lj + 8;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  // Sitzstufen steigen nach außen (weg von der Bahn) an
  const seat = P("minecraft:oak_stairs", { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === -sx && z === -sz)?.[2] ?? 0, upside_down_bit: false });
  runEdit(ses.player, { label: "Turnierplatz", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Gelände, Bahn, Zaun und Schranke
    for (let l = -14; l <= 14; l++) {
      for (let a = -Lj - 8; a <= Lj + 8; a++) {
        const lane = Math.abs(l) <= 4 && Math.abs(a) <= Lj;
        put(l, a, g0, P(lane ? "minecraft:sand" : "minecraft:grass_block"));
        for (let y = g0 + 1; y <= g0 + 9; y++) put(l, a, y, A);
        if (Math.abs(l) === 5 && Math.abs(a) <= Lj && Math.abs(a) > 2) put(l, a, g0 + 1, fence);
        if ((Math.abs(a) === Lj + 1) && Math.abs(l) <= 5) put(l, a, g0 + 1, fence);
        if (l === 0 && Math.abs(a) <= Lj - 3) {
          put(l, a, g0 + 1, P("minecraft:oak_planks"));
          put(l, a, g0 + 2, (a & 3) === 0 ? P("minecraft:red_wool") : fence);
        }
      }
      yield;
    }
    // Tribüne rechts in der Mitte
    const half = Math.min(10, Lj - 2);
    for (let a = -half; a <= half; a++) {
      for (let k = 0; k < 3; k++) {
        const l = -7 - k; // drei Stufen nach außen
        for (let y = 1; y <= k; y++) put(l, a, g0 + y, P("minecraft:oak_planks"));
        put(l, a, g0 + k + 1, seat);
      }
      for (let y = 1; y <= 6; y++) put(-10, a, g0 + y, P("minecraft:spruce_planks")); // Rückwand
      // Baldachin: gestreifte Wolle auf Pfosten
      for (let l = -10; l <= -6; l++) put(l, a, g0 + 7, P(a % 2 === 0 ? "minecraft:blue_wool" : "minecraft:yellow_wool"));
      if (a % 4 === 0) for (let y = 1; y <= 6; y++) put(-6, a, g0 + y, fence);
    }
    // Ehrenloge in der Mitte, etwas höher, mit Bannern
    for (let a = -2; a <= 2; a++)
      for (let l = -9; l <= -6; l++) {
        for (let y = 1; y <= 3; y++) put(l, a, g0 + y, P("minecraft:spruce_planks"));
        put(l, a, g0 + 4, A);
        put(l, a, g0 + 5, A);
        put(l, a, g0 + 8, P("minecraft:red_wool"));
      }
    for (const a of [-2, 2]) for (let y = 4; y <= 7; y++) put(-6, a, g0 + y, fence);
    for (const a of [-1, 1]) for (let y = 4; y <= 6; y++) put(-5, a, g0 + y, P(y === 6 ? "minecraft:gold_block" : "minecraft:red_wool"));
    put(-8, 0, g0 + 4, P("minecraft:oak_stairs"));
    yield;
    // Bunte Rundzelte an beiden Enden
    const COLORS = [["minecraft:red_wool", "minecraft:white_wool"], ["minecraft:blue_wool", "minecraft:white_wool"]];
    for (const sa of [-1, 1])
      for (const sl of [-1, 1]) {
        const cl = sl * 8;
        const ca = sa * (Lj + 5);
        const [c1, c2] = COLORS[(sa + 1) / 2];
        for (let dl = -3; dl <= 3; dl++)
          for (let da = -3; da <= 3; da++) {
            const r = Math.hypot(dl, da);
            if (r > 3.2) continue;
            const b = P(Math.floor(((Math.atan2(dl, da) + Math.PI) / (Math.PI * 2)) * 8) % 2 ? c2 : c1);
            for (let y = 1; y <= 2; y++) if (r > 2.2) put(cl + dl, ca + da, g0 + y, sa * da < -2 && Math.abs(dl) <= 0 ? A : b); // Eingang zur Bahn
            for (let k = 0; k <= 3; k++) if (r <= 3.2 - k && r > 2.2 - k) put(cl + dl, ca + da, g0 + 3 + k, b);
          }
        put(cl, ca, g0 + 6, P("minecraft:oak_fence"));
        put(cl, ca, g0 + 7, P("minecraft:oak_fence"));
        put(cl, ca + sa, g0 + 7, P(c1)); // Wimpel
      }
  });
}

/**
 * Unterwasser-Tempelruine: aufs Wasser zielen. Auf dem Meeresgrund unter dem Ziel liegt eine halb versunkene
 * Säulenhalle aus Muster 1: zweistufiger Sockel, ringsum Säulen – manche noch mit Gebälk, viele abgebrochen –,
 * verfallene Mauerreste der Cella, zwei umgestürzte Säulen und Sandverwehungen. Seelaternen an den Ecken und auf dem
 * Altar leuchten, dazwischen wachsen Korallen, Seegras und Seegurken. Radius X = halbe Breite.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildSunkenTemple(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(5, Math.min(12, c.rx));
  const D = W + 3;
  const stoneP = picker(ses.s.pattern);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [p.x + sx * l + d.x * a, p.z + sz * l + d.z * a];
  const KINDS = ["tube", "brain", "bubble", "fire", "horn"];
  runEdit(ses.player, { label: "Unterwasser-Tempelruine", symmetry: true }, function* (es) {
    let surf = p.y - 1;
    for (let y = p.y + 3; y >= p.y - 6; y--)
      if (es.id(p.x, y, p.z) === "minecraft:water") {
        surf = y;
        break;
      }
    let bed = surf;
    while (bed > surf - 64 && !isSolidId(es.id(p.x, bed, p.z) ?? "minecraft:air")) bed--;
    if (surf - bed < 6) return;
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      if (y >= surf) return; // nichts über die Wasseroberfläche
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    const fy = bed;
    const top = fy + 2; // Oberfläche des Sockels
    const maxH = Math.min(7, surf - top - 2);
    // Sockel in zwei Stufen, Sandgrund ringsum
    for (let l = -W - 4; l <= W + 4; l++)
      for (let a = -D - 4; a <= D + 4; a++) {
        const m = Math.max(Math.abs(l) - W, Math.abs(a) - D);
        put(l, a, fy, P("minecraft:sand"));
        if (m <= 1) put(l, a, fy + 1, stoneP());
        if (m <= 0) put(l, a, fy + 2, stoneP());
        if (m > 1) {
          const h = hashAt(l, a, 1);
          if (h < 0.18) put(l, a, fy + 1, P("minecraft:seagrass"));
          else if (h < 0.22) put(l, a, fy + 1, P(`minecraft:${KINDS[Math.floor(hashAt(a, l, 2) * 5)]}_coral`));
          else if (h < 0.25) put(l, a, fy + 1, P("minecraft:sea_pickle"));
        }
      }
    yield;
    // Säulen ringsum: manche ganz mit Gebälk, viele abgebrochen
    /** @type {[number, number][]} */
    const cols = [];
    for (let l = -W + 1; l <= W - 1; l += 2) for (const a of [-D + 1, D - 1]) cols.push([l, a]);
    for (let a = -D + 3; a <= D - 3; a += 2) for (const l of [-W + 1, W - 1]) cols.push([l, a]);
    for (const [l, a] of cols) {
      const intact = a > 0 && hashAt(l, a, 3) < 0.6;
      const h = intact ? maxH : 1 + Math.floor(hashAt(a, l, 4) * (maxH - 1));
      for (let y = 1; y <= h; y++) put(l, a, top + y, stoneP());
      if (intact) for (let k = -1; k <= 1; k++) put(l + (Math.abs(a) === D - 1 ? k : 0), a + (Math.abs(a) === D - 1 ? 0 : k), top + maxH + 1, stoneP()); // Gebälk-Stück
      else if (hashAt(l, a, 5) < 0.5) put(l, a, top + h + 1, P(`minecraft:${KINDS[Math.floor(hashAt(l, a, 6) * 5)]}_coral_fan`));
    }
    // Verfallene Cella-Mauern
    for (let l = -W + 3; l <= W - 3; l++)
      for (let a = -D + 3; a <= D - 3; a++) {
        if (Math.abs(l) !== W - 3 && Math.abs(a) !== D - 3) continue;
        const h = Math.floor(hashAt(l, a, 7) * 4);
        if (a === -D + 3 && Math.abs(l) <= 1) continue; // Eingang
        for (let y = 1; y <= h; y++) put(l, a, top + y, stoneP());
      }
    // Altar mit Seelaterne, Seelaternen an den Ecken
    put(0, 0, top + 1, stoneP());
    put(0, 0, top + 2, P("minecraft:sea_lantern"));
    for (const [l, a] of [[-W, -D], [W, -D], [-W, D], [W, D]]) put(l, a, top + 1, P("minecraft:sea_lantern"));
    yield;
    // Umgestürzte Säulen und Sandverwehungen, Korallen auf dem Sockel
    for (const s of [-1, 1]) {
      const a0 = s * Math.round(D / 3);
      for (let k = 0; k < 5; k++) put(s * (W + 1 + k), a0, fy + 1, stoneP());
    }
    for (let l = -W; l <= W; l++)
      for (let a = -D; a <= D; a++) {
        const h = hashAt(l, a, 8);
        const [x, z] = at(l, a);
        if (Math.abs(a) > D - 3 && h < 0.25 && es.id(x, top + 1, z) === "minecraft:water") put(l, a, top + 1, P("minecraft:sand"));
        else if (h > 0.93) put(l, a, top + 1, P(`minecraft:${KINDS[Math.floor(hashAt(a, l, 9) * 5)]}_coral_block`));
        else if (h > 0.86) put(l, a, top + 1, P("minecraft:seagrass"));
      }
  });
}

/**
 * Bergbauernhof am Hang: auf den Boden zielen, in Blickrichtung steigt hinter dem Haus ein Hang an. Das Haus hat einen
 * gemauerten Sockel aus Bruchstein mit Tür und kleinen Fenstern, darüber ein Holzgeschoss aus Muster 1 mit Balken,
 * einen Balkon über die ganze Front mit Blumenkasten und Geländer und ein flaches Satteldach aus Muster 2, das weit
 * übersteht. Rechts steht ein Heustadel mit Lattenwänden und Heuballen, links eine eingezäunte Weide mit Blumen.
 * Radius X = halbe Hausbreite.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildChalet(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(4, Math.min(8, c.rx));
  const wood = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const logP = P("minecraft:spruce_log");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const D = 8; // Haustiefe
  const FLOWERS = ["minecraft:poppy", "minecraft:dandelion", "minecraft:cornflower", "minecraft:red_tulip", "minecraft:oxeye_daisy"];
  runEdit(ses.player, { label: "Bergbauernhof", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Hang: hinter dem Haus steigt das Gelände an
    for (let l = -W - 14; l <= W + 10; l++) {
      for (let a = -6; a <= D + 16; a++) {
        const rise = a > D + 1 ? Math.min(7, Math.floor((a - D - 1) / 2)) : 0;
        for (let y = g0; y <= g0 + rise; y++) put(l, a, y, y === g0 + rise ? P("minecraft:grass_block") : P("minecraft:dirt"));
        for (let y = g0 + rise + 1; y <= g0 + 16; y++) put(l, a, y, A);
        if (rise > 0 && hashAt(l, a, 1) < 0.12) put(l, a, g0 + rise + 1, P(hashAt(a, l, 2) < 0.5 ? "minecraft:short_grass" : FLOWERS[Math.floor(hashAt(l, a, 3) * 5)]));
      }
      yield;
    }
    // Sockel aus Bruchstein (Erdgeschoss), Tür und kleine Fenster
    for (let l = -W; l <= W; l++)
      for (let a = 0; a <= D; a++) {
        const edge = Math.abs(l) === W || a === 0 || a === D;
        put(l, a, g0, P("minecraft:cobblestone"));
        for (let y = 1; y <= 3; y++) {
          let b = edge ? P(hashAt(l, a + y, 4) < 0.25 ? "minecraft:mossy_cobblestone" : "minecraft:cobblestone") : A;
          if (a === 0 && l === 0 && y <= 2) b = A;
          else if (edge && y === 2 && (a === 0 ? Math.abs(l) === 3 : (Math.abs(l) === W && a === 4))) b = P("minecraft:glass_pane");
          put(l, a, g0 + y, b);
        }
        put(l, a, g0 + 4, P("minecraft:spruce_planks")); // Decke / Boden oben
      }
    // Holzgeschoss mit Balken und Fenstern
    for (let l = -W; l <= W; l++)
      for (let a = 0; a <= D; a++) {
        const edge = Math.abs(l) === W || a === 0 || a === D;
        if (!edge) {
          for (let y = 5; y <= 7; y++) put(l, a, g0 + y, A);
          continue;
        }
        const corner = Math.abs(l) === W && (a === 0 || a === D);
        for (let y = 5; y <= 7; y++) {
          let b = corner || y === 7 ? logP : wood();
          if (a === 0 && l === 0 && y <= 6) b = A; // Balkontür
          else if (y === 6 && (a === 0 ? Math.abs(l) === 3 : a === D ? Math.abs(l) === 2 : a === 4)) b = P("minecraft:glass_pane");
          put(l, a, g0 + y, b);
        }
      }
    // Balkon über die ganze Front: Boden, Blumenkasten, Geländer, Stützbalken
    for (let l = -W - 1; l <= W + 1; l++) {
      for (const a of [-1, -2, -3]) put(l, a, g0 + 4, P("minecraft:spruce_planks"));
      put(l, -2, g0 + 4, P("minecraft:grass_block"));
      put(l, -2, g0 + 5, P(FLOWERS[(l + W + 10) % FLOWERS.length]));
      put(l, -3, g0 + 5, P("minecraft:spruce_fence"));
    }
    for (const l of [-W, W]) for (let y = 1; y <= 3; y++) put(l, -3, g0 + y, logP);
    yield;
    // Flaches Satteldach, First zur Front, weiter Überstand
    const RW = W + 3;
    for (let k = 0; k <= RW; k++) {
      const y = g0 + 8 + Math.floor(k / 2);
      for (let a = -4; a <= D + 3; a++) {
        put(-(RW - k), a, y, roofP());
        put(RW - k, a, y, roofP());
        if (a === 0 || a === D)
          for (let l = -(RW - k) + 1; l <= RW - k - 1; l++) if (Math.abs(l) < W + 1) put(l, a, y, k % 2 === 0 && Math.abs(l) === 0 ? logP : wood());
      }
    }
    put(0, 0, g0 + 9, P("minecraft:glass_pane"));
    // Schornstein
    for (let y = g0 + 1; y <= g0 + 8 + Math.floor(RW / 2) + 2; y++) put(W - 2, D - 2, y, P("minecraft:cobblestone"));
    put(W - 2, D - 2, g0 + 8 + Math.floor(RW / 2) + 3, P("minecraft:campfire"));
    yield;
    // Heustadel rechts
    const h0 = -W - 9;
    for (let l = h0; l <= h0 + 5; l++)
      for (let a = 1; a <= 6; a++) {
        const edge = l === h0 || l === h0 + 5 || a === 1 || a === 6;
        const corner = (l === h0 || l === h0 + 5) && (a === 1 || a === 6);
        put(l, a, g0, P("minecraft:spruce_planks"));
        for (let y = 1; y <= 4; y++) put(l, a, g0 + y, corner ? logP : edge ? (a === 1 && Math.abs(l - h0 - 2.5) <= 1 && y <= 3 ? A : P("minecraft:spruce_fence")) : A);
        if (!edge && y0ok(l, a)) for (let y = 1; y <= 2; y++) put(l, a, g0 + y, P("minecraft:hay_block"));
      }
    for (let k = 0; k <= 3; k++) for (let a = 0; a <= 7; a++) for (const l of [h0 - 1 + k, h0 + 6 - k]) put(l, a, g0 + 5 + k, roofP());
    // Weide links mit Zaun und Gatter
    const w0 = W + 3;
    const w1 = W + 10;
    for (let l = w0; l <= w1; l++)
      for (let a = -4; a <= 6; a++) {
        const edge = l === w0 || l === w1 || a === -4 || a === 6;
        if (edge) put(l, a, g0 + 1, a === -4 && l === w0 + 3 ? P("minecraft:fence_gate") : P("minecraft:oak_fence"));
        else if (hashAt(l, a, 5) < 0.15) put(l, a, g0 + 1, P(FLOWERS[Math.floor(hashAt(a, l, 6) * 5)]));
      }
    /** Heuballen nur in einem Teil des Stadels @param {number} l @param {number} a */
    function y0ok(l, a) {
      return a >= 4 && l <= h0 + 3;
    }
  });
}

/**
 * Ägyptischer Tempel mit Sphinx: auf den Boden zielen, in Blickrichtung führt ein Weg zwischen zwei Obelisken mit
 * goldener Spitze zu einem mächtigen Pylon-Tor aus zwei nach oben schmaler werdenden Türmen mit blauem Fries. Dahinter
 * liegt ein Säulenhof mit Papyrussäulen und schattigem Umgang, am Ende das dunkle Allerheiligste. Links vom Weg liegt
 * eine große Sphinx aus Sandstein mit Kopftuch in Blau und Gold. Radius Z = Länge des Hofs.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildEgyptTemple(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Lc = Math.max(10, Math.min(24, c.rz));
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const SS = P("minecraft:sandstone");
  const SM = P("minecraft:smooth_sandstone");
  const CUT = P("minecraft:cut_sandstone");
  const CH = P("minecraft:chiseled_sandstone");
  const BLUE = P("minecraft:blue_terracotta");
  const GOLD = P("minecraft:gold_block");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const aP = 16; // Pylon
  const c0 = aP + 2;
  const c1 = c0 + Lc; // Hofende
  const s1 = c1 + 8; // Ende des Allerheiligsten
  runEdit(ses.player, { label: "Ägyptischer Tempel", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Sandboden, Weg, freiräumen
    for (let l = -16; l <= 12; l++) {
      for (let a = -2; a <= s1 + 2; a++) {
        put(l, a, g0, Math.abs(l) <= 1 && a < aP ? SM : P("minecraft:sand"));
        for (let y = g0 + 1; y <= g0 + 16; y++) put(l, a, y, A);
      }
      yield;
    }
    // Obelisken links und rechts vom Weg
    for (const l0 of [-4, 4]) {
      for (let y = 1; y <= 10; y++) {
        const r = y <= 2 ? 1 : 0;
        for (let dl = -r; dl <= r; dl++) for (let da = -r; da <= r; da++) put(l0 + dl, 10 + da, g0 + y, y <= 2 ? CUT : SS);
      }
      put(l0, 10, g0 + 11, GOLD);
    }
    // Pylon: zwei Türme, nach oben schmaler, Tor in der Mitte mit Sturz
    for (const s of [-1, 1])
      for (let y = 1; y <= 12; y++) {
        const shrink = Math.floor((y - 1) / 4);
        for (let l = 2 + shrink; l <= 10 - shrink; l++)
          for (let a = aP - 1 + Math.floor(shrink / 2); a <= aP + 1; a++) put(s * l, a, g0 + y, y === 11 ? BLUE : y === 12 ? CUT : SS);
      }
    for (let l = -1; l <= 1; l++) {
      for (let a = aP - 1; a <= aP + 1; a++) for (let y = 7; y <= 8; y++) put(l, a, g0 + y, y === 8 ? BLUE : CH);
    }
    yield;
    // Säulenhof: Umfassungsmauer, Papyrussäulen, schattiger Umgang
    for (let l = -9; l <= 9; l++)
      for (let a = c0; a <= c1; a++) {
        put(l, a, g0, SM);
        const wall = Math.abs(l) === 9 || a === c1;
        if (wall) for (let y = 1; y <= 6; y++) put(l, a, g0 + y, a === c1 && Math.abs(l) <= 1 && y <= 4 ? A : SS);
        if (Math.abs(l) >= 6 && Math.abs(l) <= 8) put(l, a, g0 + 6, CUT); // Dach über dem Umgang
      }
    for (const l of [-6, 6])
      for (let a = c0 + 1; a < c1; a += 3) {
        for (let y = 1; y <= 5; y++) put(l, a, g0 + y, y === 5 ? CH : SM);
      }
    // Allerheiligstes: dunkler Raum mit Statue
    for (let l = -6; l <= 6; l++)
      for (let a = c1; a <= s1; a++) {
        const edge = Math.abs(l) === 6 || a === s1 || a === c1;
        put(l, a, g0, SM);
        for (let y = 1; y <= 7; y++) put(l, a, g0 + y, edge ? (a === c1 && Math.abs(l) <= 1 && y <= 4 ? A : SS) : A);
        put(l, a, g0 + 8, CUT);
      }
    for (let y = 1; y <= 4; y++) put(0, s1 - 2, g0 + y, y === 4 ? GOLD : CH);
    yield;
    // Liegende Sphinx links vom Weg, Blick zu dir
    const L0 = -12;
    for (let a = 4; a <= 13; a++)
      for (let l = L0 - 2; l <= L0 + 2; l++) for (let y = 1; y <= (a <= 6 ? 3 : 4); y++) put(l, a, g0 + y, SS);
    for (const l of [L0 - 2, L0 + 1]) for (let a = 0; a <= 3; a++) for (let dl = 0; dl <= 1; dl++) put(l + dl, a, g0 + 1, SM); // Vorderpfoten
    for (let l = L0 - 1; l <= L0 + 1; l++)
      for (let a = 2; a <= 5; a++)
        for (let y = 4; y <= 7; y++) {
          const face = a === 2;
          const side = Math.abs(l - L0) === 1;
          put(l, a, g0 + y, face && !side && y <= 6 ? CH : y === 7 || (side && !face) ? (y % 2 === 0 ? BLUE : GOLD) : SS);
        }
    for (let a = 14; a <= 16; a++) put(L0 + 1, a, g0 + 1, SM); // Schwanz
  });
}

/**
 * Schloss mit Barockgarten: auf den Boden zielen. In Blickrichtung liegt zuerst ein symmetrischer Barockgarten: eine
 * Mittelachse aus Kies, ein Querweg, vier Beete mit Buchsbaumhecken und Blumenornamenten, kegelförmige Formbäume an
 * den Ecken, in der Mitte ein runder Springbrunnen und ringsum eine hohe Hecke. Dahinter steht quer das Schloss aus
 * Muster 1: zwei Geschosse mit Fensterreihen, vorspringende Seitenflügel und ein höherer Mittelrisalit mit Giebel,
 * Portal und Freitreppe, darüber eine Kuppel mit Laterne. Dach und Kuppel aus Muster 2.
 * Radius X = halbe Schlossbreite, Radius Z = Gartenlänge (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildBaroquePalace(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(14, Math.min(28, c.rx));
  const Gl = Math.max(14, Math.min(40, 2 * c.rz));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const hedge = P("minecraft:oak_leaves", { persistent_bit: true });
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const a0 = Gl + 3; // Schlossfront
  const Dp = 8; // Tiefe des Schlosses
  const Hp = 8; // zwei Geschosse
  const midA = Math.round(Gl / 2);
  runEdit(ses.player, { label: "Barockschloss", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Garten
    for (let l = -W - 2; l <= W + 2; l++) {
      for (let a = -1; a <= a0 + Dp + 3; a++) {
        for (let y = g0 + 1; y <= g0 + Hp + 12; y++) put(l, a, y, A);
        put(l, a, g0, P("minecraft:grass_block"));
        if (a > Gl + 2) continue;
        const border = Math.abs(l) === W + 1 || a === -1;
        if (border) {
          if (!(a === -1 && Math.abs(l) <= 1)) for (let y = 1; y <= 3; y++) put(l, a, g0 + y, hedge); // hohe Hecke, Eingang auf der Achse
          continue;
        }
        const path = Math.abs(l) <= 1 || Math.abs(a - midA) <= 1 || a <= 1 || a >= Gl + 1 || Math.abs(l) >= W - 1;
        if (path) {
          put(l, a, g0, P("minecraft:gravel"));
          continue;
        }
        // Beet: Buchsbaum-Rand, innen Blumenornament
        const qa = a < midA ? [2, midA - 2] : [midA + 2, Gl];
        const ql = l < 0 ? [-W + 2, -2] : [2, W - 2];
        const edge = a === qa[0] || a === qa[1] || l === ql[0] || l === ql[1];
        if (edge) put(l, a, g0 + 1, hedge);
        else {
          const orn = (Math.abs(l) + a) % 4;
          put(l, a, g0 + 1, P(orn === 0 ? "minecraft:red_tulip" : orn === 2 ? "minecraft:orange_tulip" : (Math.abs(l) - a) % 6 === 0 ? "minecraft:white_tulip" : "minecraft:short_grass"));
        }
        // Formbäume (Kegel) an den Beetecken
        const corner = (a === qa[0] || a === qa[1]) && (l === ql[0] || l === ql[1]);
        if (corner) for (let y = 1; y <= 4; y++) put(l, a, g0 + y, P("minecraft:spruce_leaves", { persistent_bit: true }));
      }
      yield;
    }
    // Springbrunnen in der Mitte
    for (let l = -3; l <= 3; l++)
      for (let a = midA - 3; a <= midA + 3; a++) {
        const r = Math.hypot(l, a - midA);
        if (r > 3.3) continue;
        put(l, a, g0, P("minecraft:stone_bricks"));
        put(l, a, g0 + 1, r > 2.3 ? P("minecraft:stone_brick_wall") : P("minecraft:water"));
      }
    for (let y = 1; y <= 2; y++) put(0, midA, g0 + y, P("minecraft:stone_bricks"));
    put(0, midA, g0 + 3, P("minecraft:water"));
    yield;
    // Schloss: Hauptbau, Seitenflügel (1 vor), Mittelrisalit (2 vor, 2 höher)
    for (let l = -W; l <= W; l++) {
      const wing = Math.abs(l) >= W - 4;
      const risalit = Math.abs(l) <= 4;
      const front = a0 - (risalit ? 2 : wing ? 1 : 0);
      const H = risalit ? Hp + 2 : Hp;
      for (let a = front; a <= a0 + Dp; a++) {
        // Seitenwände der vorspringenden Teile (Risalit, Flügel)
        const sideStep = a < a0 && ((risalit && Math.abs(l) === 4) || (wing && Math.abs(l) === W - 4));
        const edge = Math.abs(l) === W || a === front || a === a0 + Dp || sideStep;
        put(l, a, g0, P("minecraft:polished_andesite"));
        for (let y = 1; y <= H; y++) {
          let b = edge ? wallP() : A;
          if (edge && (y === 3 || y === 7) && l % 2 === 0 && Math.abs(l) !== W) b = P("minecraft:glass_pane");
          if (a === front && risalit && Math.abs(l) <= 1 && y <= 4) b = A; // Portal
          if (!edge && y === 5) b = P("minecraft:spruce_planks"); // Zwischendecke
          put(l, a, g0 + y, b);
        }
        // Mansarddach
        put(l, a, g0 + H + 1, roofP());
        if (a > front && a < a0 + Dp && Math.abs(l) < W) put(l, a, g0 + H + 2, roofP());
      }
      // Gesims vor der Front
      put(l, front - 1, g0 + H, P("minecraft:smooth_stone_slab"));
    }
    // Giebel über dem Mittelrisalit
    for (let k = 0; k <= 4; k++) for (let l = -4 + k; l <= 4 - k; l++) put(l, a0 - 2, g0 + Hp + 3 + k, Math.abs(l) === 4 - k ? roofP() : wallP());
    // Freitreppe vor dem Portal
    const st = P("minecraft:stone_brick_stairs", { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === d.x && z === d.z)?.[2] ?? 0, upside_down_bit: false });
    for (let l = -2; l <= 2; l++) put(l, a0 - 3, g0 + 1, st);
    yield;
    // Kuppel mit Laterne über der Mitte
    const kc = a0 + Math.round(Dp / 2);
    const ky = g0 + Hp + 3;
    for (let l = -4; l <= 4; l++)
      for (let a = kc - 4; a <= kc + 4; a++)
        for (let y = 0; y <= 4; y++) {
          const r = Math.hypot(l, a - kc, y);
          if (r <= 4.4 && r > 3.4) put(l, a, ky + y, roofP());
          else if (r <= 3.4) put(l, a, ky + y, A);
        }
    for (let y = 5; y <= 7; y++)
      for (const [l, a] of [[-1, kc - 1], [1, kc - 1], [-1, kc + 1], [1, kc + 1]]) put(l, a, ky + y, y === 7 ? roofP() : P("minecraft:oak_fence"));
    put(0, kc, ky + 6, P("minecraft:lantern"));
    put(0, kc, ky + 8, P("minecraft:gold_block"));
  });
}

/**
 * Erdhäuser im Hügel: auf den Boden zielen. In Blickrichtung erhebt sich ein langer, grasbewachsener Hügel mit
 * steiler Vorderseite. In die Front sind mehrere kleine Wohnhöhlen gebaut: jede mit runder, farbiger Tür in einem
 * Holzrahmen, runden Fenstern daneben, einem gemütlichen Raum mit Holzboden, Laterne, Tisch und Fass dahinter und einem
 * Schornstein, der oben aus dem Gras raucht. Vor jeder Tür liegt ein Gärtchen mit Weg, Blumen und Zaun mit Gatter.
 * Radius X = halbe Hügellänge, Radius Y = Hügelhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildHillHomes(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Rl = Math.max(10, Math.min(26, c.rx));
  const H = Math.max(6, Math.min(12, c.ry + 2));
  const Ra = 10;
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const F = 5; // Front des Hügels (a)
  const hAt = (/** @type {number} */ l, /** @type {number} */ a) => {
    const q = 1 - (l / Rl) ** 2 - ((a - F) / Ra) ** 2 * 0.8;
    return a < F || q <= 0 ? 0 : Math.round(H * Math.sqrt(q));
  };
  const DOORS = ["minecraft:green_concrete", "minecraft:yellow_concrete", "minecraft:blue_concrete", "minecraft:red_concrete"];
  const FLOWERS = ["minecraft:poppy", "minecraft:dandelion", "minecraft:cornflower", "minecraft:oxeye_daisy", "minecraft:allium"];
  runEdit(ses.player, { label: "Erdhäuser", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Hügel
    for (let l = -Rl - 1; l <= Rl + 1; l++) {
      for (let a = 0; a <= F + Ra + 1; a++) {
        const h = hAt(l, a);
        put(l, a, g0, P("minecraft:grass_block"));
        for (let y = 1; y <= H + 4; y++) put(l, a, g0 + y, y < h ? P("minecraft:dirt") : y === h ? P("minecraft:grass_block") : A);
        if (h > 0 && hashAt(l, a, 1) < 0.15) put(l, a, g0 + h + 1, P(hashAt(a, l, 2) < 0.7 ? "minecraft:short_grass" : FLOWERS[Math.floor(hashAt(l, a, 3) * 5)]));
      }
      yield;
    }
    // Wohnhöhlen in der Front
    const n = Math.max(1, Math.floor((2 * Rl - 6) / 9));
    for (let i = 0; i < n; i++) {
      const cl = Math.round(-Rl + 4 + (i + 0.5) * ((2 * Rl - 8) / n));
      const doorP = P(DOORS[i % DOORS.length]);
      // Raum hinter der Tür
      for (let l = cl - 4; l <= cl + 4; l++)
        for (let a = F + 1; a <= F + 5; a++) {
          put(l, a, g0, P("minecraft:spruce_planks"));
          for (let y = 1; y <= 3; y++) put(l, a, g0 + y, A);
          put(l, a, g0 + 4, P("minecraft:spruce_planks"));
        }
      put(cl - 2, F + 5, g0 + 3, P("minecraft:lantern"));
      put(cl + 1, F + 4, g0 + 1, P("minecraft:oak_fence"));
      put(cl + 1, F + 4, g0 + 2, P("minecraft:oak_pressure_plate"));
      put(cl - 2, F + 4, g0 + 1, P("minecraft:barrel"));
      // Runde Tür im Holzrahmen, Durchgang in der Mitte
      for (let dl = -2; dl <= 2; dl++)
        for (let y = 1; y <= 4; y++) {
          const r = Math.hypot(dl, (y - 2) * 1.1);
          let b = null;
          if (r <= 1.3) b = doorP;
          else if (r <= 2.3) b = P("minecraft:stripped_oak_log");
          if (dl === 0 && (y === 1 || y === 2)) b = A;
          if (b) put(cl + dl, F, g0 + y, b);
        }
      put(cl + 1, F, g0 + 2, P("minecraft:gold_block")); // Türknauf
      // Runde Fenster links und rechts
      for (const s of [-1, 1]) {
        const wl = cl + s * 4;
        put(wl, F, g0 + 2, P("minecraft:glass"));
        for (const [ol, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(wl + ol, F, g0 + 2 + oy, P("minecraft:stripped_oak_log"));
      }
      // Schornstein durch den Hügel
      const top = hAt(cl + 3, F + 5);
      for (let y = 1; y <= Math.max(top, 4) + 2; y++) put(cl + 3, F + 5, g0 + y, P("minecraft:cobblestone"));
      put(cl + 3, F + 5, g0 + Math.max(top, 4) + 3, P("minecraft:campfire"));
      // Gärtchen mit Weg, Blumen und Zaun
      for (let l = cl - 3; l <= cl + 3; l++)
        for (let a = 0; a < F; a++) {
          const border = Math.abs(l - cl) === 3 || a === 0;
          if (border) put(l, a, g0 + 1, a === 0 && l === cl ? P("minecraft:fence_gate") : P("minecraft:oak_fence"));
          else if (l === cl) put(l, a, g0, P("minecraft:grass_path"));
          else if (hashAt(l, a, 4 + i) < 0.6) put(l, a, g0 + 1, P(FLOWERS[Math.floor(hashAt(a, l, 5 + i) * 5)]));
        }
      yield;
    }
  });
}

/**
 * Eisbrecher im Packeis: auf den Boden zielen, in Blickrichtung liegt ein zugefrorenes Meeresbecken. Darin steckt ein
 * großer Eisbrecher mit rotem Rumpf, schwarzem Wasserpass und spitzem Bug, der sich in die Eisdecke schiebt; mittschiffs
 * stehen weiße Aufbauten mit Brücke und Fensterreihen, dahinter ein Schornstein, vorne ein Mast mit Laternen und an Deck
 * eine Reling. Hinter dem Schiff liegt eine offene Fahrrinne mit treibenden Eisschollen, ringsum Packeis mit Rissen.
 * Radius Z = Länge des Beckens (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildIcebreaker(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Lb = Math.max(36, Math.min(60, 2 * c.rz));
  const Wb = 14;
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const wl = base.y - 1; // Wasserspiegel = Boden
  const b0 = 3;
  const b1 = b0 + Lb;
  const s0 = b0 + Math.round(Lb * 0.3); // Heck
  const LEN = 25;
  const bowA = s0 + LEN - 1;
  const halfW = (/** @type {number} */ a) => {
    const k = a - s0;
    if (k < 0 || k >= LEN) return -1;
    if (k >= LEN - 7) return Math.max(0, Math.round((3 * (LEN - 1 - k)) / 6));
    if (k < 2) return 2;
    return 3;
  };
  runEdit(ses.player, { label: "Eisbrecher", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Becken mit Eisdecke, Fahrrinne hinter dem Schiff
    for (let l = -Wb - 1; l <= Wb + 1; l++) {
      for (let a = b0 - 1; a <= b1 + 1; a++) {
        const inside = Math.abs(l) <= Wb && a >= b0 && a <= b1;
        for (let y = wl - 6; y <= wl + 14; y++) {
          let b = A;
          if (!inside) b = y <= wl ? P(y === wl ? "minecraft:snow" : "minecraft:stone") : A;
          else if (y === wl - 6) b = P("minecraft:gravel");
          else if (y < wl) b = P("minecraft:water");
          else if (y === wl) {
            const lane = Math.abs(l) <= 5 && a < s0 + 2;
            const h = hashAt(l, a, 1);
            b = lane ? (h < 0.18 ? P("minecraft:packed_ice") : P("minecraft:water")) : h < 0.08 ? P("minecraft:water") : h < 0.3 ? P("minecraft:packed_ice") : P("minecraft:ice");
          } else if (y === wl + 1 && Math.abs(l) > 5 && hashAt(a, l, 2) < 0.05) b = P("minecraft:packed_ice"); // aufgetürmte Schollen
          put(l, a, y, b);
        }
      }
      yield;
    }
    // Rumpf: rot, schwarzer Wasserpass, Deck
    const deck = wl + 2;
    for (let a = s0; a < s0 + LEN; a++) {
      const w = halfW(a);
      for (let l = -w; l <= w; l++)
        for (let y = wl - 3; y <= deck; y++) put(l, a, y, P(y === deck ? "minecraft:gray_concrete" : y === wl ? "minecraft:black_concrete" : "minecraft:red_concrete"));
      // Reling
      for (const s of [-1, 1]) if (w > 0) put(s * w, a, deck + 1, P("minecraft:iron_bars"));
      // zerbrochenes Eis um den Bug
      if (a >= bowA - 5) for (const s of [-1, 1]) for (let k = 1; k <= 2; k++) put(s * (w + k), a, wl, P(k === 1 ? "minecraft:water" : "minecraft:packed_ice"));
    }
    put(0, bowA, deck + 1, P("minecraft:iron_bars"));
    put(0, bowA + 1, wl, P("minecraft:water"));
    yield;
    // Aufbauten mittschiffs mit Brücke
    for (let a = s0 + 9; a <= s0 + 16; a++)
      for (let l = -2; l <= 2; l++)
        for (let y = 1; y <= 7; y++) {
          const lvl = y <= 3 ? 0 : y <= 6 ? 1 : 2;
          if (lvl === 1 && (a < s0 + 11 || a > s0 + 16)) continue;
          if (lvl === 2 && (a < s0 + 13 || a > s0 + 16)) continue;
          const win = (y === 2 || y === 5) && (Math.abs(l) === 2 || a === s0 + 16) && (a + l) % 2 === 0;
          put(l, a, deck + y, P(y === 7 || y === 4 ? "minecraft:white_concrete" : win ? "minecraft:glass_pane" : "minecraft:white_concrete"));
        }
    for (let l = -3; l <= 3; l++) put(l, s0 + 16, deck + 4, P("minecraft:white_concrete")); // Brückennock
    // Schornstein
    for (let y = 1; y <= 10; y++) for (const l of [-1, 0, 1]) for (const a of [s0 + 6, s0 + 7]) put(l, a, deck + y, P(y >= 9 ? "minecraft:black_concrete" : "minecraft:orange_concrete"));
    put(0, s0 + 6, deck + 11, P("minecraft:campfire"));
    // Mast vorne mit Laternen
    for (let y = 1; y <= 9; y++) put(0, s0 + 19, deck + y, P("minecraft:iron_bars"));
    put(0, s0 + 19, deck + 10, P("minecraft:lantern"));
    put(1, s0 + 19, deck + 7, P("minecraft:lantern"));
    put(-1, s0 + 19, deck + 7, P("minecraft:lantern"));
  });
}

/**
 * Leuchtende Pilzhöhle: auf den Boden zielen. Eine Treppe führt in Blickrichtung hinunter in eine große, gewölbte Höhle
 * unter der Erde. Auf ihrem Boden aus Moos und Myzel stehen riesige rote und braune Pilze, unter deren Hüten
 * Pilzlichter leuchten, dazu kleine Pilze, Moosteppiche und Sporenblüten an der Decke. In der tiefsten Mulde liegt ein
 * unterirdischer Teich. Radius X = Höhlenradius, Radius Y = Höhlenhöhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildMushroomCave(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R = Math.max(8, Math.min(20, c.rx));
  const Hc = Math.max(8, Math.min(20, 2 * c.ry));
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const g0 = base.y - 1;
  const cy = g0 - 4 - Hc; // Höhlenboden
  const CA = R + 6;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const red = P("minecraft:red_mushroom_block", { huge_mushroom_bits: 14 });
  const brown = P("minecraft:brown_mushroom_block", { huge_mushroom_bits: 14 });
  const stem = P("minecraft:brown_mushroom_block", { huge_mushroom_bits: 10 });
  const stairBlock = P("minecraft:stone_brick_stairs", { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === -d.x && z === -d.z)?.[2] ?? 0, upside_down_bit: false });
  runEdit(ses.player, { label: "Pilzhöhle", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Höhle: abgeflachte Halbkugel, Fels als Schale, Boden aus Moos und Myzel
    for (let l = -R - 1; l <= R + 1; l++) {
      for (let a = -R - 1; a <= R + 1; a++) {
        const r = Math.hypot(l, a) + (hashAt(l, a, 1) - 0.5) * 1.2;
        if (r > R + 1) continue;
        const hgt = Math.round(Hc * Math.sqrt(Math.max(0, 1 - (r / R) ** 2)));
        const fl = cy + (r > R * 0.8 ? 1 : 0) - (r < R * 0.25 ? 2 : 0); // Mulde in der Mitte
        for (let y = fl - 2; y <= cy + hgt + 1; y++) {
          let b = P(hashAt(l, y, a) < 0.3 ? "minecraft:tuff" : "minecraft:stone");
          if (r <= R && y > fl && y <= cy + hgt) b = A;
          else if (r <= R && y === fl) b = P(r < R * 0.25 ? "minecraft:clay" : hashAt(a, l, 2) < 0.5 ? "minecraft:moss_block" : "minecraft:mycelium");
          put(l, a, y, b);
        }
        if (r < R * 0.25) for (let y = fl + 1; y <= cy; y++) put(l, a, y, P("minecraft:water")); // Teich
        else if (r <= R && hashAt(l, a, 3) < 0.12) put(l, a, fl + 1, P(hashAt(a, l, 4) < 0.5 ? "minecraft:moss_carpet" : hashAt(l, a, 5) < 0.5 ? "minecraft:red_mushroom" : "minecraft:brown_mushroom"));
        if (r <= R * 0.85 && hgt > 3 && hashAt(l, a, 6) < 0.03) put(l, a, cy + hgt, P("minecraft:spore_blossom"));
      }
      yield;
    }
    // Riesenpilze ringsum
    const nM = Math.max(3, Math.round(R / 2.5));
    for (let i = 0; i < nM; i++) {
      const th = (i / nM) * Math.PI * 2 + 0.4;
      const rr = R * (0.45 + 0.25 * hashAt(i, 7, 8));
      const ml = Math.round(Math.sin(th) * rr);
      const ma = Math.round(Math.cos(th) * rr);
      const isRed = i % 2 === 0;
      const h = Math.min(Hc - 3, 5 + Math.floor(hashAt(i, 9, 10) * 4));
      for (let y = 1; y <= h; y++) put(ml, ma, cy + y, stem);
      const capR = isRed ? 2 : 3;
      for (let dl = -capR; dl <= capR; dl++)
        for (let da = -capR; da <= capR; da++) {
          const rd = Math.hypot(dl, da);
          if (rd > capR + 0.3) continue;
          if (isRed) {
            put(ml + dl, ma + da, cy + h + 1, red);
            if (rd > capR - 0.7) put(ml + dl, ma + da, cy + h, red);
          } else put(ml + dl, ma + da, cy + h + 1, brown);
          if (rd <= 1.2 && !(dl === 0 && da === 0)) put(ml + dl, ma + da, cy + h, P("minecraft:shroomlight")); // Licht unter dem Hut
        }
      yield;
    }
    // Treppe von dir hinunter in die Höhle
    const steps = g0 - cy;
    for (let k = 0; k < steps; k++) {
      const a = -R - 6 + k;
      const y = g0 - k;
      for (let l = -1; l <= 1; l++) {
        put(l, a, y, stairBlock);
        for (let yy = y + 1; yy <= y + 3; yy++) put(l, a, yy, A);
        put(l, a, y - 1, P("minecraft:stone"));
      }
      if (k % 4 === 0) put(2, a, y + 2, P("minecraft:lantern"));
    }
  });
}

/**
 * Sternförmige Festung: auf den Boden zielen. In Blickrichtung liegt eine Festung mit fünf spitzen Bastionen: Wälle aus
 * Muster 1 mit grasbedecktem Wallgang und Brüstung, davor ein Wassergraben und ein Glacis aus Gras. Auf deiner Seite
 * führt eine Holzbrücke zu einem Tor durch den Wall, in den Bastionsspitzen liegen gewölbte Kasematten, und auf dem
 * Exerzierplatz in der Mitte steht ein Kommandantenhaus mit Dach aus Muster 2 und Fahnenmast. Radius X = Größe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildStarFort(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R = Math.max(14, Math.min(28, c.rx));
  const Ri = R * 0.62;
  const Hw = 5;
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const CA = R + 9;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  // Sternradius je Winkel (Spitzen bei 0°, 72°, …; zu dir zeigt eine Kurtine)
  const rs = (/** @type {number} */ th) => {
    const u = (((th / ((Math.PI * 2) / 5)) % 1) + 1) % 1;
    return Ri + (R - Ri) * Math.abs(1 - 2 * u);
  };
  // Wallstärke: an den Bastionsspitzen dicker (Platz für Kasematten)
  const thick = (/** @type {number} */ th) => 4 + 3 * ((rs(th) - Ri) / (R - Ri));
  runEdit(ses.player, { label: "Sternfestung", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    const M = Math.ceil(R + 6);
    for (let l = -M; l <= M; l++) {
      for (let a = -M; a <= M; a++) {
        const r = Math.hypot(l, a);
        const th = Math.atan2(l, a);
        const s = rs(th);
        for (let y = g0 + 1; y <= g0 + Hw + 8; y++) put(l, a, y, A);
        if (r > s + 5.5) continue;
        if (r <= s - thick(th)) put(l, a, g0, P("minecraft:gravel")); // Exerzierplatz
        else if (r <= s) {
          // Wall: außen gemauert, innen Erde mit Gras, Brüstung außen
          const outer = r > s - 1.2;
          for (let y = g0 - 3; y <= g0 + Hw; y++) put(l, a, y, outer ? wallP() : y === g0 + Hw ? P("minecraft:grass_block") : P("minecraft:dirt"));
          if (outer) put(l, a, g0 + Hw + 1, wallP());
        } else if (r <= s + 3) {
          // Wassergraben
          put(l, a, g0 - 3, P("minecraft:clay"));
          for (let y = g0 - 2; y <= g0; y++) put(l, a, y, P("minecraft:water"));
        } else {
          for (let y = g0 - 3; y < g0; y++) put(l, a, y, P("minecraft:dirt"));
          put(l, a, g0, P("minecraft:grass_block")); // Glacis
        }
      }
      yield;
    }
    // Tor durch den Wall auf deiner Seite und Holzbrücke über den Graben
    const sGate = rs(Math.PI);
    for (let a = -Math.ceil(sGate + 4); a <= -Math.floor(sGate - 5); a++)
      for (let l = -1; l <= 1; l++) {
        const r = Math.abs(a);
        if (r <= sGate) {
          for (let y = g0 + 1; y <= g0 + 3; y++) put(l, a, y, A);
          put(l, a, g0, P("minecraft:gravel"));
        } else if (r <= sGate + 3.5) {
          put(l, a, g0 + 1, P("minecraft:spruce_planks"));
          if (Math.abs(l) === 1) put(l, a, g0 + 2, P("minecraft:spruce_fence"));
        }
      }
    for (const l of [-2, 2]) for (let y = 1; y <= Hw + 2; y++) put(l, -Math.round(sGate), g0 + y, wallP()); // Torpfeiler
    yield;
    // Kasematten in den Bastionsspitzen (Gewölberaum mit Bogen zur Mitte)
    for (let k = 0; k < 5; k++) {
      const th = (k * Math.PI * 2) / 5;
      const ul = Math.sin(th);
      const ua = Math.cos(th);
      const rc = R - 5;
      for (let q = -1; q <= 1; q++)
        for (let p = -2; p <= 1; p++) {
          const l = Math.round(ul * (rc + p) + ua * q);
          const a = Math.round(ua * (rc + p) - ul * q);
          for (let y = 1; y <= 3; y++) if (!(y === 3 && Math.abs(q) === 1)) put(l, a, g0 + y, A);
          put(l, a, g0, P("minecraft:stone_bricks"));
        }
      put(Math.round(ul * rc), Math.round(ua * rc), g0 + 1, P("minecraft:barrel"));
    }
    // Kommandantenhaus und Fahnenmast
    for (let l = -4; l <= 4; l++)
      for (let a = -3; a <= 3; a++) {
        const edge = Math.abs(l) === 4 || Math.abs(a) === 3;
        for (let y = 1; y <= 4; y++) {
          let b = edge ? wallP() : A;
          if (a === -3 && l === 0 && y <= 2) b = A;
          if (edge && y === 3 && (l % 2 === 0) && Math.abs(a) === 3) b = P("minecraft:glass_pane");
          put(l, a, g0 + y, b);
        }
      }
    for (let k = 0; k <= 4; k++) for (let l = -5 + k; l <= 5 - k; l++) for (let a = -4; a <= 4; a++) if (Math.abs(l) === 5 - k || k === 4) put(l, a, g0 + 5 + k, roofP());
    for (let y = 1; y <= 14; y++) put(0, 6, g0 + y, P("minecraft:spruce_fence"));
    put(1, 6, g0 + 14, P("minecraft:red_wool"));
    put(2, 6, g0 + 14, P("minecraft:white_wool"));
    put(1, 6, g0 + 13, P("minecraft:white_wool"));
    put(2, 6, g0 + 13, P("minecraft:red_wool"));
  });
}

/**
 * Uhrturm mit Glockenspiel am Platz: auf den Boden zielen. In Blickrichtung liegt ein gepflasterter Platz mit Bänken
 * und Laternen, in der Mitte steht ein hoher, eckiger Turm aus Muster 1 mit Tür. Oben hat er an allen vier Seiten ein
 * rundes Zifferblatt mit Stundenmarken und Zeigern, darunter vorne einen Balkon mit Geländer und bunten Figuren und eine
 * Nische mit Glocken, ganz oben ein spitzes Dach aus Muster 2 mit goldener Kugel. Radius Y = Turmhöhe (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildClockTower(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Ht = Math.max(18, Math.min(40, 2 * c.ry + 16));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const PL = 9; // halbe Platzgröße
  const CA = PL + 2;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const yc = g0 + Ht - 6; // Mitte der Zifferblätter
  runEdit(ses.player, { label: "Uhrturm", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Platz mit Pflaster, Bänken und Laternen
    for (let l = -PL; l <= PL; l++) {
      for (let a = -PL; a <= PL; a++) {
        const h = hashAt(l, a, 1);
        put(l, a, g0, P(Math.max(Math.abs(l), Math.abs(a)) === PL ? "minecraft:stone_bricks" : h < 0.5 ? "minecraft:polished_andesite" : h < 0.85 ? "minecraft:stone_bricks" : "minecraft:andesite"));
        for (let y = g0 + 1; y <= g0 + Ht + 8; y++) put(l, a, y, A);
      }
      yield;
    }
    for (const [l, a] of [[-PL + 1, -PL + 1], [PL - 1, -PL + 1], [-PL + 1, PL - 1], [PL - 1, PL - 1]]) {
      for (let y = 1; y <= 3; y++) put(l, a, g0 + y, P("minecraft:dark_oak_fence"));
      put(l, a, g0 + 4, P("minecraft:lantern"));
    }
    const seatTo = (/** @type {number} */ vx, /** @type {number} */ vz) => P("minecraft:spruce_stairs", { weirdo_direction: STAIR_DIRS.find(([x, z]) => x === vx && z === vz)?.[2] ?? 0, upside_down_bit: false });
    for (let k = -2; k <= 2; k++) {
      put(k, -6, g0 + 1, seatTo(-d.x, -d.z)); // Bänke vor dem Turm, Lehne zu dir
      put(-6, k, g0 + 1, seatTo(-sx, -sz));
      put(6, k, g0 + 1, seatTo(sx, sz));
    }
    // Turm 7 × 7, hohl, Tür zu dir, Schlitzfenster
    for (let l = -3; l <= 3; l++)
      for (let a = -3; a <= 3; a++) {
        const edge = Math.abs(l) === 3 || Math.abs(a) === 3;
        for (let y = 1; y <= Ht; y++) {
          let b = edge ? wallP() : A;
          if (a === -3 && l === 0 && y <= 3) b = A;
          if (edge && (l === 0 || a === 0) && y % 6 === 3 && y > 3 && y < Ht - 12) b = P("minecraft:glass_pane");
          if (edge && Math.abs(l) === 3 && Math.abs(a) === 3) b = P("minecraft:polished_andesite"); // Eckquader
          put(l, a, g0 + y, b);
        }
      }
    yield;
    // Zifferblätter an allen vier Seiten
    const faces = /** @type {[(u: number, v: number) => [number, number], string][]} */ ([
      [(u, v) => [u, -4], "front"],
      [(u, v) => [-u, 4], "back"],
      [(u, v) => [4, u], "right"],
      [(u, v) => [-4, -u], "left"],
    ]);
    for (const [map] of faces)
      for (let u = -3; u <= 3; u++)
        for (let v = -3; v <= 3; v++) {
          const r = Math.hypot(u, v);
          if (r > 2.8) continue;
          const [l, a] = map(u, v);
          let b = P(r > 2.2 ? "minecraft:gold_block" : "minecraft:white_concrete");
          const mark = (u === 0 && Math.abs(v) === 2) || (v === 0 && Math.abs(u) === 2);
          if (mark) b = P("minecraft:black_concrete");
          if ((u === 0 && v >= 0 && v <= 1) || (v === 0 && u >= 0 && u <= 2 && u !== 2) || (u === 0 && v === 0)) b = P("minecraft:black_concrete"); // Zeiger
          put(l, a, yc + v, b);
        }
    // Glockennische und Balkon mit Figuren vorne
    const yb = yc - 6;
    for (let l = -2; l <= 2; l++) {
      for (let y = 1; y <= 2; y++) put(l, -3, yb + y, A);
      put(l, -2, yb + 3, wallP());
    }
    for (const l of [-2, 0, 2]) put(l, -3, yb + 2, P("minecraft:bell"));
    for (let l = -3; l <= 3; l++) {
      put(l, -4, yb, P("minecraft:smooth_stone_slab"));
      put(l, -5, yb, P("minecraft:smooth_stone_slab"));
      put(l, -5, yb + 1, P("minecraft:dark_oak_fence"));
    }
    const COL = ["minecraft:red_wool", "minecraft:blue_wool", "minecraft:green_wool", "minecraft:yellow_wool"];
    [-3, -1, 1, 3].forEach((l, i) => {
      put(l, -4, yb + 1, P(COL[i]));
      put(l, -4, yb + 2, P("minecraft:white_concrete"));
    });
    yield;
    // Spitzdach mit goldener Kugel
    for (let k = 0; k <= 4; k++) for (let l = -4 + k; l <= 4 - k; l++) for (let a = -4 + k; a <= 4 - k; a++) if (Math.max(Math.abs(l), Math.abs(a)) === 4 - k || k === 4) put(l, a, g0 + Ht + 1 + k, roofP());
    put(0, 0, g0 + Ht + 6, P("minecraft:iron_bars"));
    put(0, 0, g0 + Ht + 7, P("minecraft:gold_block"));
  });
}

/**
 * Pyramidenstadt in der Wüste: auf den Boden zielen. Eine gepflasterte Prozessionsstraße führt in Blickrichtung zwischen
 * zwei Reihen sitzender Statuen auf eine große Pyramide zu, links und rechts dahinter stehen eine mittlere und eine
 * kleine Pyramide. Alle sind aus Sandstein mit glatter Verkleidung und goldener Spitze; vor jeder liegt ein kleiner
 * Tempel mit Säulen, und in die große führt ein dunkler Gang. Radius X = Größe der großen Pyramide.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildPyramidCity(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R1 = Math.max(10, Math.min(20, c.rx));
  const R2 = Math.round(R1 * 0.7);
  const R3 = Math.round(R1 * 0.45);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const SS = P("minecraft:sandstone");
  const SM = P("minecraft:smooth_sandstone");
  const CUT = P("minecraft:cut_sandstone");
  const CH = P("minecraft:chiseled_sandstone");
  const GOLD = P("minecraft:gold_block");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1;
  const avenue = 16; // Länge der Prozessionsstraße
  const p1 = { l: 0, a: avenue + 6 + R1, r: R1 };
  const p2 = { l: -(R1 + R2 + 5), a: avenue + 10 + R1, r: R2 };
  const p3 = { l: R1 + R3 + 5, a: avenue + 8 + R1, r: R3 };
  runEdit(ses.player, { label: "Pyramidenstadt", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Wüstensand und freiräumen
    const Lmax = p3.l + p3.r + 3;
    const Lmin = p2.l - p2.r - 3;
    for (let l = Lmin; l <= Lmax; l++) {
      for (let a = -1; a <= p2.a + p2.r + 3; a++) {
        put(l, a, g0, P("minecraft:sand"));
        for (let y = g0 + 1; y <= g0 + R1 + 4; y++) put(l, a, y, A);
      }
      yield;
    }
    // Pyramiden: Sandsteinkern, glatte Verkleidung, goldene Spitze
    for (const py of [p1, p2, p3]) {
      for (let k = 0; k <= py.r; k++) {
        const s = py.r - k;
        for (let l = -s; l <= s; l++)
          for (let a = -s; a <= s; a++) put(py.l + l, py.a + a, g0 + 1 + k, Math.max(Math.abs(l), Math.abs(a)) === s ? SM : SS);
      }
      put(py.l, py.a, g0 + 1 + py.r, GOLD);
      // kleiner Tempel vor der Pyramide mit Säulen
      const ta = py.a - py.r - 4;
      for (let l = -3; l <= 3; l++)
        for (let a = ta - 2; a <= ta + 2; a++) {
          put(py.l + l, a, g0, CUT);
          const col = Math.abs(l) === 3 && (a - ta) % 2 === 0;
          for (let y = 1; y <= 4; y++) if (col) put(py.l + l, a, g0 + y, y === 4 ? CH : SM);
          put(py.l + l, a, g0 + 5, CUT);
        }
      yield;
    }
    // Gang in die große Pyramide
    for (let a = p1.a - p1.r; a <= p1.a - p1.r + 6; a++)
      for (let y = 1; y <= 3; y++) put(0, a, g0 + y, A);
    put(0, p1.a - p1.r + 3, g0 + 4, CH); // Sturz über dem Eingang in der Verkleidung
    // Prozessionsstraße mit Statuen (sitzende Figuren, Blick zur Straße)
    for (let a = 0; a <= p1.a - p1.r - 6; a++)
      for (let l = -2; l <= 2; l++) put(l, a, g0, Math.abs(l) === 2 ? CUT : SM);
    for (let a = 2; a <= p1.a - p1.r - 8; a += 4)
      for (const s of [-1, 1]) {
        put(s * 4, a, g0 + 1, CUT); // Sockel
        put(s * 4, a, g0 + 2, SS); // Körper
        put(s * 4 + s, a, g0 + 2, SS); // Rücken
        put(s * 4, a, g0 + 3, CH); // Kopf
        put(s * 4 + s, a, g0 + 3, P("minecraft:blue_terracotta")); // Kopftuch
      }
  });
}

/**
 * Kai mit Portalkran und Lagerhäusern: auf den Boden zielen, in Blickrichtung liegt das Hafenbecken hinter einer
 * Kaimauer aus Steinziegeln mit Pollern. Auf dem Kai laufen zwei Kranschienen, darauf steht ein großer orangefarbener
 * Portalkran mit vier Beinen, Führerhaus, langem Ausleger über dem Wasser, Gegengewicht und einem Container an der
 * Kette. Dahinter stapeln sich bunte Container, und ganz hinten stehen zwei Lagerhäuser aus Muster 1 mit Satteldach aus
 * Muster 2, Toren zum Kai und Kisten davor. Radius X = halbe Breite des Kais.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildQuayCrane(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(12, Math.min(24, c.rx));
  const wallP = picker(ses.s.pattern);
  const roofP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g0 = base.y - 1; // Kai
  const wl = g0 - 1; // Wasserspiegel
  const bed = g0 - 6;
  const Q = 6; // Kaikante
  const Dw = 10; // Beckentiefe in Blickrichtung
  const ORANGE = P("minecraft:orange_concrete");
  const COLORS = ["minecraft:red_concrete", "minecraft:blue_concrete", "minecraft:green_concrete", "minecraft:orange_concrete", "minecraft:white_concrete", "minecraft:cyan_concrete"];
  runEdit(ses.player, { label: "Portalkran", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Becken, Kaimauer und Kai
    for (let l = -W - 1; l <= W + 1; l++) {
      for (let a = -16; a <= Q + Dw + 1; a++) {
        const basin = a > Q && a <= Q + Dw && Math.abs(l) <= W;
        const rim = !basin && a > Q;
        for (let y = bed; y <= g0 + 17; y++) {
          let b = A;
          if (basin) b = y === bed ? P("minecraft:gravel") : y <= wl ? P("minecraft:water") : A;
          else if (rim) b = y <= g0 ? P("minecraft:stone_bricks") : A;
          else if (y < g0) b = a === Q || y >= g0 - 2 ? P("minecraft:stone_bricks") : P("minecraft:stone");
          else if (y === g0) b = a === Q ? P("minecraft:smooth_stone") : P(hashAt(l, a, 3) < 0.5 ? "minecraft:polished_andesite" : "minecraft:andesite");
          put(l, a, y, b);
        }
      }
      yield;
    }
    for (let l = -W + 1; l <= W - 1; l += 5) put(l, Q, g0 + 1, P("minecraft:polished_blackstone_wall")); // Poller
    // Kranschienen
    for (let l = -W; l <= W; l++) for (const a of [0, Q - 1]) put(l, a, g0 + 1, P("minecraft:rail"));
    // Portalkran
    const cl = 0;
    for (const l of [cl - 2, cl + 2])
      for (const a of [0, Q - 1]) {
        put(l, a, g0 + 1, P("minecraft:iron_block")); // Fahrwerk auf der Schiene
        for (let y = 2; y <= 10; y++) put(l, a, g0 + y, ORANGE);
      }
    for (let a = 0; a <= Q - 1; a++) for (const l of [cl - 2, cl + 2]) put(l, a, g0 + 10, ORANGE);
    for (let l = cl - 2; l <= cl + 2; l++) for (const a of [0, Q - 1]) put(l, a, g0 + 10, ORANGE);
    // Ausleger mit Unterzug, Katze und Kette mit Container
    for (let a = -5; a <= Q + Dw - 1; a++) {
      put(cl, a, g0 + 11, ORANGE);
      if (a % 2 === 0) put(cl, a, g0 + 12, P("minecraft:iron_bars"));
    }
    for (let y = 12; y <= 15; y++) put(cl, 1, g0 + y, ORANGE); // Turmspitze
    for (let a = -3; a <= -2; a++) for (let l = cl - 1; l <= cl + 1; l++) for (let y = 9; y <= 10; y++) put(l, a, g0 + y, P("minecraft:gray_concrete")); // Gegengewicht
    for (let l = cl - 1; l <= cl + 1; l++)
      for (let a = Q - 2; a <= Q - 1; a++)
        for (let y = 8; y <= 9; y++) put(l, a, g0 + y, a === Q - 1 && y === 9 ? P("minecraft:glass") : P("minecraft:white_concrete")); // Führerhaus
    const ta = Q + 6;
    put(cl, ta, g0 + 10, P("minecraft:gray_concrete")); // Katze
    for (let y = 4; y <= 9; y++) put(cl, ta, g0 + y, P("minecraft:chain"));
    for (let l = cl - 2; l <= cl + 2; l++) for (let a = ta - 1; a <= ta + 1; a++) for (let y = 2; y <= 3; y++) put(l, a, g0 + y, P("minecraft:blue_concrete"));
    yield;
    // Containerstapel hinter dem Kran (je 6 lang, 2 breit, 2 hoch)
    let n = 0;
    for (const a0 of [-3, -6])
      for (let l0 = -W + 1; l0 + 5 <= W - 1; l0 += 7) {
        const stack = 1 + (hashAt(l0, a0, 5) < 0.6 ? 1 : 0);
        for (let s = 0; s < stack; s++) {
          const col = P(COLORS[(n++ + s * 2) % COLORS.length]);
          for (let l = l0; l <= l0 + 5; l++)
            for (let a = a0; a <= a0 + 1; a++)
              for (let y = 1; y <= 2; y++) put(l, a, g0 + s * 2 + y, l === l0 ? P("minecraft:iron_bars") : col);
        }
      }
    yield;
    // Zwei Lagerhäuser mit Satteldach ganz hinten
    const a0 = -15;
    const a1 = -9;
    for (const [l0, l1] of [[-W + 1, -2], [2, W - 1]]) {
      const lm = Math.round((l0 + l1) / 2);
      for (let l = l0; l <= l1; l++)
        for (let a = a0; a <= a1; a++) {
          const edge = l === l0 || l === l1 || a === a0 || a === a1;
          for (let y = 1; y <= 5; y++) {
            let b = edge ? wallP() : A;
            if (a === a1 && Math.abs(l - lm) <= 1 && y <= 4) b = A; // Tor zum Kai
            if (edge && y === 4 && a === a1 && Math.abs(l - lm) >= 3 && (l - l0) % 3 === 1) b = P("minecraft:glass_pane");
            put(l, a, g0 + y, b);
          }
        }
      const half = Math.ceil((a1 - a0 + 2) / 2) - 1;
      for (let k = 0; k <= half + 1; k++)
        for (let l = l0 - 1; l <= l1 + 1; l++)
          for (let a = a0 - 1 + k; a <= a1 + 1 - k; a++) {
            const y = g0 + 6 + k;
            if (a === a0 - 1 + k || a === a1 + 1 - k || a0 - 1 + k >= a1 + 1 - k - 1) put(l, a, y, roofP());
            else if (l === l0 || l === l1) put(l, a, y, wallP()); // Giebel
          }
      // Kisten und Fässer vor dem Tor
      for (const [l, a, h] of [[lm - 3, a1 + 1, 2], [lm - 2, a1 + 1, 1], [lm + 3, a1 + 1, 1], [lm + 3, a1 + 2, 1]])
        for (let y = 1; y <= h; y++) put(l, a, g0 + y, P(y === 1 && l < lm ? "minecraft:chest" : "minecraft:barrel"));
      yield;
    }
  });
}

/**
 * Wikinger-Langschiff am Strand: auf den Boden zielen. In Blickrichtung liegt ein Kiesstrand, der ins Wasser abfällt;
 * darauf ist ein langes, schmales Holzschiff an Land gezogen, der Bug zeigt zum Wasser. Bug und Heck schwingen hoch
 * und enden in geschnitzten Köpfen, an der Reling hängen bunte Rundschilde, aus den Ruderlöchern ragen Riemen, und der
 * Mast trägt ein rot-weiß gestreiftes Rahsegel. Radius Z = halbe Schiffslänge.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildLongship(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const LEN = Math.max(15, Math.min(35, 2 * c.rz + 1));
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  const CA = 4;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * (a + CA), base.z + sz * l + d.z * (a + CA)];
  const g0 = base.y - 1;
  const sA = LEN - 4; // Wasserlinie am Strand
  const HULL = P("minecraft:dark_oak_planks");
  const DECK = P("minecraft:spruce_planks");
  const POST = P("minecraft:dark_oak_log");
  const SHIELDS = ["minecraft:red_wool", "minecraft:yellow_wool", "minecraft:blue_wool", "minecraft:white_wool"];
  // halbe Breite je Abschnitt (spitz zu Bug und Heck)
  const half = (/** @type {number} */ a) => 3 * Math.pow(Math.sin((Math.PI * (a + 0.5)) / LEN), 0.6);
  runEdit(ses.player, { label: "Langschiff", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Kiesstrand, der ins Wasser abfällt
    for (let l = -10; l <= 10; l++) {
      for (let a = -5; a <= LEN + 10; a++) {
        const depth = a <= sA ? 0 : Math.min(3, Math.ceil((a - sA) / 3));
        for (let y = g0 - 4; y <= g0 + 18; y++) {
          let b = A;
          if (y < g0 - depth) b = P(y < g0 - 2 - depth ? "minecraft:stone" : "minecraft:gravel");
          else if (y === g0 - depth) b = P(hashAt(l, a, 1) < 0.2 ? "minecraft:cobblestone" : "minecraft:gravel");
          else if (y <= g0) b = P("minecraft:water");
          put(l, a, y, b);
        }
      }
      yield;
    }
    // Rumpf: Kiel, gewölbte Bordwände, Deck
    const k0 = g0 + 1; // Kiel
    for (let a = 0; a < LEN; a++) {
      const hw = half(a);
      for (let lvl = 0; lvl <= 3; lvl++) {
        const w = Math.round(hw * [0.2, 0.6, 0.85, 1][lvl]);
        for (let l = -w; l <= w; l++) {
          const side = Math.abs(l) === w;
          if (lvl === 0 || side) put(l, a, k0 + lvl, HULL);
          else if (lvl === 1) put(l, a, k0 + lvl, DECK);
        }
      }
      // Schilde außen an der Reling, Riemen schräg nach unten
      const w3 = Math.round(hw);
      if (a >= 3 && a <= LEN - 4 && w3 >= 2) {
        if (a % 2 === 1) for (const s of [-1, 1]) put(s * (w3 + 1), a, k0 + 3, P(SHIELDS[(a + (s > 0 ? 1 : 0)) % SHIELDS.length]));
        if (a % 4 === 2)
          for (const s of [-1, 1])
            for (let k = 1; k <= 3; k++) put(s * (w3 + k), a, k0 + 3 - k, P("minecraft:spruce_fence"));
      }
    }
    yield;
    // Geschwungene Steven mit geschnitzten Köpfen (Bug zum Wasser, Heck zum Land)
    for (const [a0, dir] of [[LEN - 1, 1], [0, -1]]) {
      for (let y = 1; y <= 6; y++) put(0, a0, k0 + y, POST);
      put(0, a0 + dir, k0 + 6, POST);
      put(0, a0 + dir, k0 + 7, POST);
      put(0, a0 + 2 * dir, k0 + 7, POST);
      if (dir > 0) {
        put(0, a0 + 2 * dir, k0 + 8, P("minecraft:red_concrete")); // Kopf mit Auge
        put(0, a0 + 3 * dir, k0 + 7, P("minecraft:red_concrete"));
      } else put(0, a0 + 2 * dir, k0 + 6, POST); // eingerollter Schwanz
    }
    // Mast mit Rah und gestreiftem Rahsegel
    const am = Math.floor(LEN / 2);
    const top = k0 + 12;
    for (let y = k0 + 1; y <= top; y++) put(0, am, y, P("minecraft:spruce_log"));
    for (let l = -4; l <= 4; l++) put(l, am + 1, top - 1, P("minecraft:spruce_log", { pillar_axis: d.x ? "z" : "x" }));
    for (let l = -4; l <= 4; l++) for (let y = top - 6; y <= top - 2; y++) put(l, am + 1, y, P(Math.floor((l + 4) / 2) % 2 === 0 ? "minecraft:red_wool" : "minecraft:white_wool"));
    // Fässer und eine Truhe an Bord
    put(1, am - 4, k0 + 2, P("minecraft:barrel"));
    put(-1, am - 5, k0 + 2, P("minecraft:barrel"));
    put(0, am + 4, k0 + 2, P("minecraft:chest"));
  });
}

/**
 * Zikkurat mit Rampe: auf den Boden zielen. Ein rechteckiger Tempelberg aus drei zurückgesetzten Terrassen aus
 * Muster 1 (z.B. Lehmziegel), von dir aus führt eine lange, gerade Freitreppe aus Treppenstufen in der Mitte bis
 * ganz nach oben. Oben steht ein Schrein aus Muster 2 mit Tür und einem Altar mit Laternen. Radius X = halbe Breite,
 * Radius Z = halbe Tiefe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildRampTemple(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(7, Math.min(24, c.rx));
  const D = Math.max(6, Math.min(20, c.rz));
  const step = 2; // Rücksprung je Terrasse
  const th = 4; // Höhe je Terrasse
  const brick = picker(ses.s.pattern);
  const shrine = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const mat = ses.s.pattern[0]?.id ?? "minecraft:mud_bricks";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:stone_stairs";
  }
  // Treppe steigt vom Spieler weg an
  const sdir = STAIR_DIRS.find(([a, b]) => a === d.x && b === d.z)?.[2] ?? 0;
  const stair = P(stairId, { weirdo_direction: sdir, upside_down_bit: false });
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, a = vom Spieler weg (Vorderseite bei a = -D)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const y0 = base.y;
  const levels = 3;
  runEdit(ses.player, { label: "Zikkurat", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Terrassen
    for (let k = 0; k < levels; k++) {
      const w = W - k * step;
      const dd = D - k * step;
      for (let l = -w; l <= w; l++)
        for (let a = -dd; a <= dd; a++)
          for (let y = k * th; y < (k + 1) * th; y++) put(l, a, y0 + y, brick());
      yield;
    }
    const topY = y0 + levels * th; // Oberfläche oben
    // Freitreppe: 3 breit, gerade hinauf, endet an der Vorderkante der obersten Terrasse
    const startA = -(D - (levels - 1) * step) - (levels * th - 1);
    for (let k = 0; k < levels * th; k++) {
      const a = startA + k;
      for (let l = -1; l <= 1; l++) {
        put(l, a, y0 + k, stair);
        for (let y = y0 + k + 1; y <= topY + 1; y++) put(l, a, y, A);
        for (let y = y0; y < y0 + k; y++) put(l, a, y, brick()); // Unterbau
      }
      // Wangen links und rechts
      for (const l of [-2, 2]) for (let y = y0; y <= y0 + k; y++) put(l, a, y, brick());
    }
    yield;
    // Schrein oben (5×5), Tür zur Treppe, Altar mit Laternen
    const aS = 0;
    for (let l = -2; l <= 2; l++)
      for (let a = aS - 2; a <= aS + 2; a++)
        for (let y = 0; y <= 4; y++) {
          const edge = Math.abs(l) === 2 || Math.abs(a - aS) === 2;
          let b = A;
          if (y === 4) b = shrine();
          else if (edge) b = shrine();
          if (a === aS - 2 && l === 0 && y <= 1) b = A; // Tür zur Treppe
          put(l, a, topY + y, b);
        }
    put(0, aS + 1, topY, P("minecraft:gold_block"));
    put(-1, aS + 1, topY, P("minecraft:lantern"));
    put(1, aS + 1, topY, P("minecraft:lantern"));
  });
}

/**
 * Unterwasser-Kuppel: aufs Wasser zielen. Auf dem Meeresgrund entsteht eine Glaskuppel mit trockenem Innenraum (das
 * Wasser wird verdrängt), Boden aus Muster 1, einem Ring aus Seelaternen und einem kleinen Tisch. Ein gläserner
 * Schacht mit Leiter führt vom Scheitel bis über die Wasseroberfläche. Radius X = Kuppelradius.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildUnderwaterDome(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  const R = Math.max(4, Math.min(16, c.rx));
  const floor = picker(ses.s.pattern);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const glass = P("minecraft:glass");
  const lamp = P("minecraft:sea_lantern");
  runEdit(ses.player, { label: "Unterwasser-Kuppel", symmetry: true }, function* (es) {
    // Wasseroberfläche und Meeresgrund unter dem Ziel suchen
    let surf = p.y - 1;
    for (let y = p.y + 3; y >= p.y - 6; y--)
      if (es.id(p.x, y, p.z) === "minecraft:water") {
        surf = y;
        break;
      }
    let bed = surf;
    while (bed > surf - 64 && !isSolidId(es.id(p.x, bed, p.z) ?? "minecraft:air")) bed--;
    const fy = bed; // Boden der Kuppel ersetzt den Grund
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const dd = Math.hypot(dx, dz);
        if (dd > R + 0.5) continue;
        const x = p.x + dx;
        const z = p.z + dz;
        es.set(x, fy, z, dd > R - 1.5 && dd <= R - 0.5 && (Math.round(Math.atan2(dz, dx) * 4) % 2 === 0) ? lamp : floor());
        for (let y = 1; y <= R; y++) {
          const r3 = Math.hypot(dx, dz, y);
          if (r3 > R + 0.5) continue;
          es.set(x, fy + y, z, r3 > R - 0.5 ? glass : A);
        }
      }
    yield;
    // Tisch in der Mitte
    es.set(p.x + 2, fy + 1, p.z + 1, P("minecraft:oak_fence"));
    es.set(p.x + 2, fy + 2, p.z + 1, P("minecraft:oak_pressure_plate"));
    // Schacht vom Scheitel bis über die Oberfläche: Glas außen, innen Luft mit Leiter (an der Nordwand)
    const top = Math.max(fy + R, surf + 1);
    for (let y = fy + 1; y <= top; y++)
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const inner = dx === 0 && dz === 0;
          if (inner) es.set(p.x, y, p.z, P("minecraft:ladder", { facing_direction: 3 }));
          else if (y >= fy + R) es.set(p.x + dx, y, p.z + dz, glass);
        }
    // Leiter braucht eine Wand: Glas nördlich der Leiter auch im Kuppelinneren
    for (let y = fy + 1; y < fy + R; y++) es.set(p.x, y, p.z - 1, glass);
  });
}

/**
 * Holländische Windmühle (Galerieholländer): auf den Boden zielen. Ein achteckiger, gemauerter Sockel aus Muster 1 mit
 * Tür zu dir, darauf eine umlaufende Galerie mit Geländer, darüber ein achteckiger, nach oben schmaler werdender
 * Holzturm aus Muster 2 mit Fenstern und eine runde Kappe. Vorn an der Kappe drehen sich vier Gitterflügel (Zäune) mit
 * Segeltuch (weiße Wolle) – zu dir gedreht. Radius X = Turmradius, Radius Y = Höhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildDutchMill(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R = Math.max(3, Math.min(8, c.rx));
  const Hs = 4; // Sockel
  const Ht = Math.max(6, Math.min(30, 2 * c.ry)); // Holzturm
  const brick = picker(ses.s.pattern);
  const wood = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const fence = P("minecraft:oak_fence");
  const cloth = P("minecraft:white_wool");
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const oct = (/** @type {number} */ a, /** @type {number} */ b) => Math.max(Math.abs(a), Math.abs(b), (Math.abs(a) + Math.abs(b)) / 1.414);
  const y0 = base.y;
  runEdit(ses.player, { label: "Holländermühle", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Sockel
    for (let l = -R - 2; l <= R + 2; l++)
      for (let f = -R - 2; f <= R + 2; f++) {
        const o = oct(l, f);
        if (o > R + 0.5) continue;
        put(l, f, y0 - 1, brick());
        for (let y = 0; y < Hs; y++) {
          let b = o > R - 0.5 ? brick() : A;
          if (f === R && l === 0 && y <= 1) b = A; // Tür
          put(l, f, y0 + y, b);
        }
      }
    // Galerie mit Geländer
    for (let l = -R - 2; l <= R + 2; l++)
      for (let f = -R - 2; f <= R + 2; f++) {
        const o = oct(l, f);
        if (o > R + 2.5) continue;
        put(l, f, y0 + Hs, wood());
        if (o > R + 1.5) put(l, f, y0 + Hs + 1, fence);
      }
    yield;
    // Holzturm, oben schmaler
    const rTop = Math.max(2, R - 2);
    for (let y = 1; y <= Ht; y++) {
      const r = R + (rTop - R) * (y / Ht);
      for (let l = -R; l <= R; l++)
        for (let f = -R; f <= R; f++) {
          const o = oct(l, f);
          if (o > r + 0.5) continue;
          let b = o > r - 0.5 ? wood() : A;
          if (o > r - 0.5 && y % 4 === 2 && (l === 0 || f === 0)) b = P("minecraft:glass_pane");
          if (f > 0 && l === 0 && y <= 2 && o > r - 0.5) b = A; // Tür zur Galerie
          put(l, f, y0 + Hs + y, b);
        }
    }
    yield;
    // Kappe: halbe Kugel
    const cy = y0 + Hs + Ht + 1;
    for (let l = -rTop - 1; l <= rTop + 1; l++)
      for (let f = -rTop - 1; f <= rTop + 1; f++)
        for (let y = 0; y <= rTop + 1; y++) if (Math.hypot(l, f, y) <= rTop + 1.3) put(l, f, cy + y, wood());
    // Flügel: vier Gitterarme in einer Ebene vor dem Turm (vor dem breitesten Teil), enden über der Galerie
    const hubF = R + 1;
    const hubY = cy + 1;
    for (let f = rTop; f <= hubF; f++) put(0, f, hubY, wood()); // Welle aus der Kappe
    const len = hubY - (y0 + Hs + 2);
    for (const [dl, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let k = 1; k <= len; k++) {
        const l = dl * k;
        const y = hubY + dy * k;
        if (y < y0 + 1) break;
        put(l, hubF, y, fence); // Rute
        if (k >= 3) {
          // Gitter mit Segeltuch auf einer Seite der Rute
          const pl = dy !== 0 ? 1 : 0;
          const py = dl !== 0 ? 1 : 0;
          for (let w = 1; w <= 2; w++) put(l + pl * w * (dy || 1), hubF, y + py * w * (dl || 1), k % 2 ? cloth : fence);
        }
      }
    }
  });
}

/**
 * Schwebende Insel: auf einen Punkt zielen. Darüber schwebt eine Insel – oben eine gewölbte Wiese mit Baum und einer
 * kleinen Quelle, deren Bach über die Kante ins Leere stürzt, unten ein unregelmäßiger, umgedrehter Felskegel mit
 * Erzadern und herabhängenden Wurzeln. Ab Radius 7 liegt an der Quelle ein kleiner Teich mit Seerose, auf der Wiese
 * blühen Blumen, und ringsum schweben drei kleine Felsbrocken mit Gras. Radius X = Inselradius, Radius Y = Schwebehöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildFloatingIsland(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R = Math.max(4, Math.min(20, c.rx));
  const lift = Math.max(4, Math.min(80, 2 * c.ry + R));
  const T = base.y + lift; // Oberkante
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const h = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    let v = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const cx = base.x;
  const cz = base.z;
  runEdit(ses.player, { label: "Schwebende Insel", symmetry: true }, function* (es) {
    /** @type {Map<string, number>} */
    const tops = new Map();
    for (let dx = -R - 1; dx <= R + 1; dx++)
      for (let dz = -R - 1; dz <= R + 1; dz++) {
        const a = Math.atan2(dz, dx);
        const dd = Math.hypot(dx, dz) / (1 + 0.12 * Math.sin(3 * a) + 0.06 * Math.sin(5 * a + 1));
        if (dd > R) continue;
        const x = cx + dx;
        const z = cz + dz;
        const top = T + Math.round(1.5 * (1 - (dd / R) ** 2));
        const depth = Math.round((R - dd) * 1.3 * (0.8 + 0.4 * h(x, 0, z))) + 1;
        for (let y = top - depth; y <= top; y++) {
          let b;
          if (y === top) b = "minecraft:grass_block";
          else if (y >= top - 2) b = "minecraft:dirt";
          else {
            const r = h(x, y, z);
            b = r < 0.04 ? "minecraft:coal_ore" : r < 0.06 ? "minecraft:iron_ore" : r < 0.3 ? "minecraft:andesite" : "minecraft:stone";
          }
          es.set(x, y, z, P(b));
        }
        tops.set(dx + "," + dz, top);
        // Wurzeln unter dem Rand
        if (dd > R * 0.6 && h(x, 7, z) < 0.2) es.set(x, top - depth - 1, z, P("minecraft:hanging_roots"));
      }
    yield;
    // Baum in der Mitte
    const t0 = tops.get("0,0") ?? T;
    for (let y = 1; y <= 5; y++) es.set(cx, t0 + y, cz, P("minecraft:oak_log"));
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++)
        for (let dy = 4; dy <= 7; dy++) {
          if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy - 5) * 2 > 3) continue;
          if (dx === 0 && dz === 0 && dy <= 5) continue;
          es.set(cx + dx, t0 + dy, cz + dz, BlockPermutation.resolve("minecraft:oak_leaves", { persistent_bit: true }));
        }
    // Quelle mit Bach zur Kante auf deiner Seite (zum Spieler hin)
    const ux = -d.x;
    const uz = -d.z;
    for (let k = 2; k <= R + 1; k++) {
      const dx = ux * k;
      const dz = uz * k;
      const top = tops.get(dx + "," + dz);
      if (top === undefined) break;
      es.set(cx + dx, top, cz + dz, P("minecraft:water")); // Rinne in der Wiese
      es.set(cx + dx, top - 1, cz + dz, P("minecraft:dirt"));
    }
    yield;
    // Teich an der Quelle (eingefasst, 2 tief) mit Seerose
    /** @type {Set<string>} */
    const pond = new Set();
    if (R >= 7) {
      const pk = Math.round(R * 0.45);
      const px = ux * pk;
      const pz = uz * pk;
      const pr = 1.8;
      const pt = tops.get(px + "," + pz) ?? T;
      for (let dx = px - 3; dx <= px + 3; dx++)
        for (let dz = pz - 3; dz <= pz + 3; dz++) {
          const top = tops.get(dx + "," + dz);
          if (top === undefined) continue;
          const r = Math.hypot(dx - px, dz - pz);
          if (r <= pr) {
            pond.add(dx + "," + dz);
            for (let y = top; y > pt; y--) es.set(cx + dx, y, cz + dz, A);
            es.set(cx + dx, pt, cz + dz, P("minecraft:water"));
            es.set(cx + dx, pt - 1, cz + dz, P("minecraft:water"));
            es.set(cx + dx, pt - 2, cz + dz, P("minecraft:clay"));
          } else if (r <= pr + 1.3 && top < pt) for (let y = top + 1; y <= pt; y++) es.set(cx + dx, y, cz + dz, P(y === pt ? "minecraft:grass_block" : "minecraft:dirt")); // Rand
        }
      es.set(cx + px, pt + 1, cz + pz, P("minecraft:waterlily"));
    }
    // Blumen auf der Wiese
    const FLOW = ["minecraft:poppy", "minecraft:dandelion", "minecraft:cornflower", "minecraft:oxeye_daisy"];
    for (const [k, top] of tops) {
      const [dx, dz] = k.split(",").map(Number);
      if (pond.has(k) || Math.abs(dx) + Math.abs(dz) <= 1 || h(dx, 9, dz) > 0.1) continue;
      if (es.id(cx + dx, top, cz + dz) !== "minecraft:grass_block" || es.id(cx + dx, top + 1, cz + dz) !== "minecraft:air") continue;
      es.set(cx + dx, top + 1, cz + dz, P(FLOW[Math.floor(h(dz, 3, dx) * FLOW.length)]));
    }
    yield;
    // Drei kleine schwebende Felsbrocken (nicht im Wasserfall)
    for (let i = 0; i < 3; i++) {
      const ang = Math.atan2(uz, ux) + Math.PI * (0.5 + i * 0.5);
      const dist = R + 4 + i;
      const bx = cx + Math.round(Math.cos(ang) * dist);
      const bz = cz + Math.round(Math.sin(ang) * dist);
      const by = T - 2 + i * 2;
      const br = 1 + (i % 2);
      for (let dx = -br; dx <= br; dx++)
        for (let dz = -br; dz <= br; dz++) {
          if (Math.hypot(dx, dz) > br + 0.3) continue;
          const dep = br + 1 - Math.round(Math.hypot(dx, dz));
          for (let y = by - dep; y < by; y++) es.set(bx + dx, y, bz + dz, P(h(bx + dx, y, bz + dz) < 0.3 ? "minecraft:andesite" : "minecraft:stone"));
          es.set(bx + dx, by, bz + dz, P("minecraft:grass_block"));
        }
    }
  });
}

/**
 * Wehrturm mit Wassertor: auf den Boden zielen, in Flussrichtung schauen. Ein Torhaus aus Muster 1 steht quer über
 * einem 5 Blöcke breiten, 2 tiefen Fluss (wird gegraben, Ufer gemauert), der in Blickrichtung durch einen Rundbogen
 * fließt. Ein Fallgitter aus Eisenstäben reicht bis ins Wasser, an den Seiten stehen zwei höhere Ecktürme, oben
 * Zinnen. Radius X = halbe Breite des Torhauses, Radius Y = Höhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWaterGate(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(5, Math.min(12, c.rx));
  const H = Math.max(7, Math.min(24, 2 * c.ry));
  const D = 2;
  const wall = picker(ses.s.pattern);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const Wt = P("minecraft:water");
  const bars = P("minecraft:iron_bars");
  const sx = -d.z;
  const sz = d.x;
  // l = quer zum Fluss, a = in Flussrichtung (Blickrichtung)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g = base.y - 1;
  const inArch = (/** @type {number} */ l, /** @type {number} */ y) => Math.abs(l) <= 2 && (y <= 3 || (y - 3) ** 2 + l * l <= 4.5);
  const L = D + 7; // halbe Länge des gegrabenen Flusslaufs
  runEdit(ses.player, { label: "Wassertor", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Fluss: 5 breit, 2 tief, gemauerte Ufer und Enden
    for (let a = -L; a <= L; a++)
      for (let l = -3; l <= 3; l++) {
        const end = Math.abs(a) === L;
        if (Math.abs(l) === 3 || end) {
          for (let y = g - 2; y <= g; y++) put(l, a, y, wall());
          continue;
        }
        put(l, a, g - 2, P("minecraft:gravel"));
        put(l, a, g - 1, Wt);
        put(l, a, g, Wt);
        for (let y = g + 1; y <= g + 3; y++) if (Math.abs(a) > D) put(l, a, y, A);
      }
    yield;
    // Torhaus quer über dem Fluss
    for (let l = -W; l <= W; l++)
      for (let a = -D; a <= D; a++)
        for (let y = 1; y <= H; y++) put(l, a, g + y, inArch(l, y) ? A : wall());
    // Fallgitter knapp hinter der Vorderseite, bis ins Wasser
    for (let l = -2; l <= 2; l++)
      for (let y = -1; y <= 5; y++) {
        if (y >= 1 && !inArch(l, y)) continue;
        put(l, -D + 1, g + y, bars);
      }
    // Ecktürme (3×3, 4 höher) und Zinnen
    for (const s of [-1, 1])
      for (let l = W - 2; l <= W; l++)
        for (let a = -D; a <= D; a++) {
          if (a === 0 && l === W - 1) continue;
          for (let y = H + 1; y <= H + 4; y++) put(s * l, a, g + y, wall());
          if ((l + a) % 2 === 0) put(s * l, a, g + H + 5, wall());
        }
    for (let l = -W + 3; l <= W - 3; l++) for (const a of [-D, D]) if ((l + 100) % 2 === 0) put(l, a, g + H + 1, wall());
  });
}

/**
 * Weinkeller: auf den Boden zielen. Unter der Oberfläche liegt ein Gewölbekeller aus Muster 1 mit Boden aus Muster 2,
 * in Blickrichtung lang gestreckt. Eine Treppe führt von dir aus hinunter; an den Wänden stehen Fässer in zwei Lagen,
 * dazwischen Amphoren (verzierte Krüge), von der Decke hängen Laternen. Radius Z = Kellerlänge (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWineCellar(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const L = Math.max(4, Math.min(16, 2 * c.rz));
  const stone = picker(ses.s.pattern);
  const floorP = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, a = in Blickrichtung (vom Spieler weg)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const g = base.y - 1;
  const f0 = g - 6; // Kellerboden
  const stairDir = STAIR_DIRS.find(([a, b]) => a === -d.x && b === -d.z)?.[2] ?? 0;
  const step = P(ses.s.pattern[0]?.id === "minecraft:stone_bricks" ? "minecraft:stone_brick_stairs" : "minecraft:cobblestone_stairs", { weirdo_direction: stairDir, upside_down_bit: false });
  const barrel = P("minecraft:barrel");
  const pot = P("minecraft:decorated_pot");
  const lantern = P("minecraft:lantern", { hanging: true });
  runEdit(ses.player, { label: "Weinkeller", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Gewölbe: Hülle aus Muster 1, innen frei
    for (let a = -1; a <= L + 1; a++)
      for (let l = -3; l <= 3; l++)
        for (let y = f0; y <= f0 + 5; y++) {
          const h = y - f0;
          const inside = a >= 0 && a <= L && ((Math.abs(l) <= 2 && h >= 1 && h <= 3) || (Math.abs(l) <= 1 && h === 4));
          const door = a === -1 && Math.abs(l) <= 1 && h >= 1 && h <= 3;
          let b = inside || door ? A : stone();
          if (h === 0 && a >= 0 && a <= L && Math.abs(l) <= 2) b = floorP();
          put(l, a, y, b);
        }
    yield;
    // Treppe von der Oberfläche hinunter (zum Spieler hin ansteigend)
    for (let k = 1; k <= 6; k++) {
      const a = -1 - k;
      for (let l = -2; l <= 2; l++)
        for (let y = f0; y <= g + 1; y++) {
          let b = A;
          if (Math.abs(l) === 2) b = y <= g ? stone() : A; // Seitenwände des Abgangs
          else if (y < f0 + k) b = stone();
          else if (y === f0 + k) b = k === 6 ? floorP() : step; // oberste Stufe auf Bodenhöhe
          put(l, a, y, b);
        }
    }
    yield;
    // Fässer an den Wänden, Amphoren, Laternen
    for (let a = 1; a <= L - 1; a++) {
      for (const s of [-1, 1]) {
        if (a % 4 === 0) {
          put(s, a, f0 + 1, pot);
          continue;
        }
        put(s * 2, a, f0 + 1, barrel);
        put(s * 2, a, f0 + 2, barrel);
      }
      if (a % 4 === 2) put(0, a, f0 + 4, lantern);
    }
  });
}

/**
 * Arkadenhof mit Brunnen in die Box-Auswahl: ein zweistöckiger Innenhof wie in einem Palast. Ringsum eine Außenmauer
 * aus Muster 1, davor auf allen Seiten ein überdachter Bogengang (Säulen alle 3 Blöcke, Rundbögen), darüber eine
 * Galerie mit Geländer und ein flaches Dach aus Muster 2. Im Hof Gras mit einem Wegkreuz aus Kies und in der Mitte ein
 * runder Brunnen mit Wassersäule. Die Auswahl muss mindestens 13×13 groß und 10 hoch sein.
 * @param {import("../core/state.js").Session} ses
 */
function buildArcadeCourt(ses) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für den Arkadenhof erst eine Box-Auswahl machen (Grundfläche und Höhe).");
  const { min, max } = sel;
  const W = max.x - min.x + 1;
  const D = max.z - min.z + 1;
  if (Math.min(W, D) < 13) return err(ses.player, "Die Auswahl ist zu schmal – mindestens 13×13 Blöcke.");
  if (max.y - min.y + 1 < 10) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 10 Blöcke hoch.");
  const stone = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const W2 = P("minecraft:water");
  const rail = P("minecraft:dark_oak_fence");
  const y0 = min.y;
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  runEdit(ses.player, { label: "Arkadenhof", symmetry: true, region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        // Abstand zum Rand (0 = Außenmauer) und Lage entlang der Bogenreihe
        const e = Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
        const alongX = Math.min(z - min.z, max.z - z) === e; // Reihe läuft entlang x
        const along = alongX ? x - min.x : z - min.z;
        const corner = Math.min(x - min.x, max.x - x) === 3 && Math.min(z - min.z, max.z - z) === 3;
        const m4 = along % 4;
        const column = e === 3 && (m4 === 3 || corner); // Säulen alle 4 Blöcke
        for (let y = y0; y <= max.y; y++) {
          const h = y - y0;
          let b = A;
          if (e === 0) b = h <= 8 ? stone() : A; // Außenmauer
          else if (e < 3) {
            // Gang: Boden, Decke (= Galerieboden), Dach
            if (h === 0 || h === 5) b = stone();
            else if (h === 9) b = roof();
          } else if (e === 3) {
            if (column && h <= 8) b = stone();
            else if (h === 0 || h === 4 || h === 5 || h === 8) b = stone(); // Boden, Bogenscheitel, Galerieboden, Sturz
            else if (h === 3 && m4 !== 1) b = stone(); // Rundbogen: neben den Säulen eine Stufe tiefer
            else if (h === 6) b = rail; // Geländer der Galerie
            else if (h === 9) b = roof();
          } else {
            // Hof
            const dd = Math.hypot(x - cx, z - cz);
            if (h === 0) {
              const path = Math.abs(x - cx) < 1 || Math.abs(z - cz) < 1;
              b = dd <= 3.4 ? stone() : P(path ? "minecraft:gravel" : "minecraft:grass_block");
            } else if (dd < 0.8 && h >= 1 && h <= 2) b = stone(); // Säule
            else if (dd < 0.8 && h === 3) b = W2; // Wassersäule oben
            else if (h === 1 && dd <= 3.4) b = dd > 2.4 ? stone() : W2; // Brunnenbecken
          }
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Großes Observatorium: auf den Boden zielen. Ein runder Bau aus Muster 1 mit Tür zu dir, darauf eine große Kuppel
 * aus Muster 2 mit einem breiten, offenen Spalt vom Scheitel nach hinten. Innen steht auf einer Säule ein großes
 * Teleskop (Eisenrohr mit Glaslinse), das schräg durch den Spalt zum Himmel zeigt. Radius X = Radius des Baus.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildBigObservatory(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R = Math.max(5, Math.min(14, c.rx));
  const Hw = 4;
  const wall = picker(ses.s.pattern);
  const dome = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const iron = P("minecraft:iron_block");
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, a = vom Spieler weg (dort liegt der Spalt)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const y0 = base.y;
  const cy = y0 + Hw; // Kuppelmitte
  runEdit(ses.player, { label: "Observatorium", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    for (let l = -R - 1; l <= R + 1; l++)
      for (let a = -R - 1; a <= R + 1; a++) {
        const dd = Math.hypot(l, a);
        if (dd > R + 0.5) continue;
        put(l, a, y0 - 1, wall());
        for (let y = 0; y < Hw; y++) {
          let b = dd > R - 0.5 ? wall() : A;
          if (a <= -R + 1 && Math.abs(l) <= 1 && y <= 2 && dd > R - 1.5) b = A; // Tür zu dir
          put(l, a, y0 + y, b);
        }
        // Kuppel: Halbkugel-Schale, Spalt (3 breit) vom Scheitel nach hinten
        for (let y = 0; y <= R; y++) {
          const r3 = Math.hypot(l, a, y);
          const shell = r3 <= R + 0.5 && r3 > R - 0.5;
          const slit = Math.abs(l) <= 1 && a >= -1;
          put(l, a, cy + y, shell && !slit ? dome() : A);
        }
      }
    yield;
    // Teleskop: Säule in der Mitte, Rohr (3×3) schräg nach hinten oben durch den Spalt
    for (let y = 0; y < Hw; y++) put(0, 0, y0 + y, iron);
    const len = R + 2;
    for (let k = 0; k <= len * 2; k++) {
      const s = k / 2;
      const a = Math.round(s * 0.71);
      const y = cy + Math.round(s * 0.71);
      const end = k === len * 2;
      for (let dl = -1; dl <= 1; dl++) for (const dy of [-1, 0, 1]) put(dl, a, y + dy, end && dl === 0 && dy === 0 ? P("minecraft:glass") : iron);
    }
    put(0, -2, y0, P("minecraft:lantern"));
  });
}

/**
 * Hafenkran (Tretradkran): auf die Kaikante zielen, Blick zum Wasser. Ein hölzernes Kranhaus aus Muster 1 mit Tür zu
 * dir und Pyramidendach aus Muster 2, an der linken Seite ein großes Tretrad mit Speichen und Achse, oben ein schräger
 * Ausleger aus Muster 2 in Blickrichtung. Von seiner Spitze hängt eine Kette mit einem Fass als Last.
 * Radius X = Länge des Auslegers (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildHarborCrane(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const J = Math.max(6, Math.min(24, 2 * c.rx));
  const Hb = 6;
  const wall = picker(ses.s.pattern);
  const beam = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, a = in Blickrichtung (vom Spieler weg)
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  const y0 = base.y;
  runEdit(ses.player, { label: "Hafenkran", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ a, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, a);
      es.set(x, y, z, b);
    };
    // Kranhaus 5×5, hohl, Tür zu dir
    for (let l = -2; l <= 2; l++)
      for (let a = -2; a <= 2; a++) {
        put(l, a, y0 - 1, wall());
        const edge = Math.abs(l) === 2 || Math.abs(a) === 2;
        for (let y = 0; y < Hb; y++) {
          let b = edge ? wall() : A;
          if (a === -2 && l === 0 && y <= 1) b = A;
          if (edge && y === 2 && (l === 0 || a === 0) && !(a === -2 && l === 0)) b = P("minecraft:glass_pane");
          put(l, a, y0 + y, b);
        }
      }
    // Pyramidendach
    for (let k = 0; k <= 2; k++) for (let l = -3 + k; l <= 3 - k; l++) for (let a = -3 + k; a <= 3 - k; a++) put(l, a, y0 + Hb + k, beam());
    yield;
    // Tretrad links (Ebene a/y), Radius 3, Achse ins Haus
    const R = 3;
    const cy = y0 + R;
    for (let a = -R; a <= R; a++)
      for (let y = -R; y <= R; y++) {
        const dd = Math.hypot(a, y);
        if (Math.abs(dd - R) < 0.5 || (dd <= R && (a === 0 || y === 0))) for (const l of [-4, -5]) put(l, a, cy + y, P("minecraft:oak_planks"));
      }
    put(-3, 0, cy, beam());
    yield;
    // Ausleger schräg nach oben in Blickrichtung
    const ya = y0 + Hb;
    let tipA = 2;
    let tipY = ya;
    for (let k = 0; k <= J * 2; k++) {
      const a = 2 + Math.round(k / 2);
      const y = ya + Math.round(k / 4);
      put(0, a, y, beam());
      tipA = a;
      tipY = y;
    }
    // Kette mit Last
    let y = tipY - 1;
    const bottom = y0 - 1;
    while (y > bottom + 1) put(0, tipA, y--, P("minecraft:chain"));
    put(0, tipA, y, P("minecraft:barrel"));
  });
}

/**
 * Stadttor mit Uhrturm: auf den Boden zielen. Ein Torhaus aus Muster 1 quer vor dir mit Rundbogen-Durchgang und
 * Zinnen, darüber ein Uhrturm mit Ziffernblättern (weiß, Zeiger schwarz) zu dir und nach hinten, oben ein
 * Pyramidendach aus Muster 2 mit Spitze. Radius X = halbe Breite des Torhauses, Radius Y = Turmhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildClockGate(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(4, Math.min(12, c.rx));
  const Ht = Math.max(5, Math.min(24, 2 * c.ry));
  const Hg = 8;
  const D = 2;
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const y0 = base.y;
  const inArch = (/** @type {number} */ l, /** @type {number} */ y) => Math.abs(l) <= 1 && (y < 4 || (y - 4) ** 2 + l * l <= 2.3);
  runEdit(ses.player, { label: "Stadttor", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Torhaus mit Durchgang
    for (let l = -W; l <= W; l++)
      for (let f = -D; f <= D; f++)
        for (let y = 0; y < Hg; y++) put(l, f, y0 + y, inArch(l, y) ? A : wall());
    // Zinnen ringsum
    for (let l = -W; l <= W; l++)
      for (let f = -D; f <= D; f++)
        if ((Math.abs(l) === W || Math.abs(f) === D) && (l + f + 100) % 2 === 0) put(l, f, y0 + Hg, wall());
    yield;
    // Uhrturm 5×5 mittig
    const ty = y0 + Hg;
    for (let y = 0; y < Ht; y++)
      for (let l = -2; l <= 2; l++)
        for (let f = -2; f <= 2; f++) {
          const edge = Math.abs(l) === 2 || Math.abs(f) === 2;
          put(l, f, ty + y, edge ? wall() : A);
        }
    // Ziffernblätter vorn und hinten, 3×3 weiß, Zeiger auf 12 und 3
    const cy = ty + Ht - 3;
    for (const f of [-2, 2])
      for (let l = -1; l <= 1; l++)
        for (let y = -1; y <= 1; y++) {
          const hand = (l === 0 && y >= 0) || (y === 0 && l === (f > 0 ? -1 : 1)); // Mitte, nach oben, nach „rechts“
          put(l, f, cy + y, P(hand ? "minecraft:black_concrete" : "minecraft:white_concrete"));
        }
    yield;
    // Pyramidendach mit Spitze
    const ry = ty + Ht;
    for (let k = 0; k <= 3; k++) for (let l = -3 + k; l <= 3 - k; l++) for (let f = -3 + k; f <= 3 - k; f++) put(l, f, ry + k, roof());
    put(0, 0, ry + 4, P("minecraft:lightning_rod"));
  });
}

/**
 * Bahnhof mit Gleis: auf den Boden zielen. Ein Gleis aus Schienen auf Kiesbett läuft in Blickrichtung durch das Ziel,
 * links daneben ein erhöhter Bahnsteig aus Muster 1 mit gelber Sicherheitslinie, Bänken und einem Dach aus Muster 2
 * auf Pfosten mit hängenden Laternen, dahinter eine kleine Wartehalle mit Fenstern und Tür zum Bahnsteig.
 * Radius X = Länge (× 3), Radius Z = halbe Bahnsteiglänge (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildStation(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Lt = Math.max(10, Math.min(48, 3 * c.rx));
  const Pl = Math.max(5, Math.min(Lt - 2, 2 * c.rz));
  const floor = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const rail = P("minecraft:rail", { rail_direction: d.x !== 0 ? 1 : 0 });
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich (links negativ), f = entlang des Gleises (zum Spieler hin positiv)
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const g = base.y - 1;
  // Bank: Lehne vom Gleis weg (nach links), man schaut aufs Gleis
  const benchDir = STAIR_DIRS.find(([a, b]) => a === -sx && b === -sz)?.[2] ?? 0;
  const bench = P("minecraft:oak_stairs", { weirdo_direction: benchDir, upside_down_bit: false });
  runEdit(ses.player, { label: "Bahnhof", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Gleis auf Kiesbett, darüber frei
    for (let f = -Lt; f <= Lt; f++) {
      for (let l = -1; l <= 1; l++) {
        put(l, f, g, P("minecraft:gravel"));
        for (let y = g + 1; y <= g + 5; y++) put(l, f, y, A);
      }
      put(0, f, g + 1, rail);
    }
    yield;
    // Bahnsteig links (l −2 … −5), eine Stufe hoch
    for (let f = -Pl; f <= Pl; f++)
      for (let l = -5; l <= -2; l++) {
        put(l, f, g, floor());
        put(l, f, g + 1, l === -2 ? P("minecraft:yellow_concrete") : floor());
        for (let y = g + 2; y <= g + 6; y++) put(l, f, y, A);
      }
    // Dach auf Pfosten mit Laternen
    for (let f = -Pl; f <= Pl; f++) {
      if (f % 4 === 0) for (let y = g + 2; y <= g + 4; y++) put(-5, f, y, P("minecraft:dark_oak_fence"));
      for (let l = -5; l <= -1; l++) put(l, f, g + 5, roof());
      if (f % 4 === 2) put(-3, f, g + 4, P("minecraft:lantern", { hanging: true }));
      if (f % 4 === 2 && Math.abs(f) < Pl) put(-4, f, g + 2, bench);
    }
    yield;
    // Wartehalle hinter dem Bahnsteig (l −6 … −10), Tür zum Bahnsteig
    const H = 4;
    for (let l = -10; l <= -6; l++)
      for (let f = -3; f <= 3; f++) {
        put(l, f, g, floor());
        put(l, f, g + 1, floor());
        const edge = l === -10 || l === -6 || Math.abs(f) === 3;
        for (let y = g + 2; y <= g + 1 + H; y++) {
          let b = A;
          if (edge) {
            b = floor();
            if (l === -6 && f === 0 && y <= g + 3) b = A; // Tür
            else if (y === g + 3 && Math.abs(f) === 3 && l === -8) b = P("minecraft:glass_pane");
            else if (y === g + 3 && l === -6 && Math.abs(f) === 2) b = P("minecraft:glass_pane");
          }
          put(l, f, y, b);
        }
        put(l, f, g + 2 + H, roof());
      }
  });
}

/**
 * Bauernhof: auf den Boden zielen. Eine Scheune aus Muster 1 mit Fachwerk-Ecken und Satteldach aus Muster 2 und einem
 * großen Rundbogentor zu dir, davor Heuballen. Rechts daneben ein umzäuntes Feld mit reifem Weizen auf Ackerboden und
 * Wassergräben alle vier Reihen, das Gatter zeigt zu dir. Links hinter der Scheune steht ein runder Silo mit Kuppel und
 * Leiter, daneben eine eingezäunte Koppel mit Tränke und Heu, und ein Traktorweg führt vom Tor zu dir und zum Feld.
 * Radius X = halbe Feldbreite (× 2), Radius Z = Scheunengröße.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildFarm(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const L = 4;
  const D = Math.max(3, Math.min(7, c.rz));
  const Fw = Math.max(6, Math.min(30, 2 * c.rx));
  const Hw = 5;
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const logY = P("minecraft:dark_oak_log");
  const wheat = P("minecraft:wheat", { growth: 7 });
  const farmland = P("minecraft:farmland", { moisturized_amount: 7 });
  const fence = P("minecraft:oak_fence");
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const g = base.y - 1;
  runEdit(ses.player, { label: "Bauernhof", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Scheune
    for (let l = -L; l <= L; l++)
      for (let f = -D; f <= D; f++) {
        put(l, f, g, P("minecraft:cobblestone"));
        const edge = Math.abs(l) === L || Math.abs(f) === D;
        const corner = Math.abs(l) === L && Math.abs(f) === D;
        for (let y = 1; y <= Hw; y++) {
          let b = A;
          if (edge) {
            b = corner || y === Hw ? logY : wall();
            // Rundbogentor (3 breit) zu dir: unten gerade, oben gerundet
            if (f === D && (Math.abs(l) <= 1 && y <= 3 || (l === 0 && y === 4))) b = A;
          }
          put(l, f, g + y, b);
        }
      }
    yield;
    // Satteldach (First entlang f), Giebel aus Muster 1
    for (let k = 0; k <= L + 1; k++) {
      const y = g + Hw + 1 + k;
      for (let l = -(L + 1); l <= L + 1; l++)
        for (let f = -D - 1; f <= D + 1; f++) {
          if (Math.abs(l) === L + 1 - k) put(l, f, y, roof());
          else if (Math.abs(l) < L + 1 - k && Math.abs(f) === D) put(l, f, y, wall());
          else if (Math.abs(l) < L + 1 - k) put(l, f, y, A);
        }
    }
    // Heuballen vor der Scheune
    for (const [l, f, y] of [[-L, D + 2, 1], [-L + 1, D + 2, 1], [-L, D + 2, 2], [L, D + 2, 1]]) put(l, f, g + y, P("minecraft:hay_block"));
    yield;
    // Feld rechts: Ackerboden mit Weizen, Wassergräben alle 4 Reihen, Zaun mit Gatter zu dir
    const l0 = L + 3;
    const l1 = l0 + Fw;
    const Fd = D + 2;
    for (let l = l0 - 1; l <= l1 + 1; l++)
      for (let f = -Fd - 1; f <= Fd + 1; f++) {
        const border = l === l0 - 1 || l === l1 + 1 || Math.abs(f) === Fd + 1;
        for (let y = g + 1; y <= g + 3; y++) put(l, f, y, A);
        if (border) {
          put(l, f, g, P("minecraft:grass_block"));
          const gate = f === Fd + 1 && l === Math.round((l0 + l1) / 2);
          put(l, f, g + 1, gate ? P("minecraft:fence_gate") : fence);
          continue;
        }
        if ((l - l0) % 5 === 4) {
          put(l, f, g, P("minecraft:water"));
          put(l, f, g - 1, P("minecraft:dirt"));
        } else {
          put(l, f, g, farmland);
          put(l, f, g + 1, wheat);
        }
      }
    yield;
    // Silo links hinter der Scheune: runder Turm mit Kuppel und Leiter
    const sl = -L - 4;
    const sf = -D + 3;
    const Hs = Hw + 8;
    for (let dl = -3; dl <= 3; dl++)
      for (let df = -3; df <= 3; df++) {
        const r = Math.hypot(dl, df);
        if (r > 2.6) continue;
        put(sl + dl, sf + df, g, P("minecraft:stone_bricks"));
        for (let y = 1; y <= Hs; y++) put(sl + dl, sf + df, g + y, r > 1.6 ? P(y % 4 === 0 ? "minecraft:light_gray_concrete" : "minecraft:white_concrete") : A);
        const dome = Math.round(Math.sqrt(Math.max(0, 6.8 - r * r)));
        for (let y = 1; y <= dome; y++) put(sl + dl, sf + df, g + Hs + y, P("minecraft:light_gray_concrete"));
      }
    for (let y = 1; y <= Hs; y++) put(sl, sf + 3, g + y, P("minecraft:ladder", { facing_direction: d.z > 0 ? 2 : d.z < 0 ? 3 : d.x > 0 ? 4 : 5 }));
    // Koppel links: Zaun mit Gatter zu dir, Tränke und Heu
    const k0 = -L - 18;
    const k1 = -L - 9;
    const kf0 = -D;
    const kf1 = D + 4;
    for (let l = k0; l <= k1; l++)
      for (let f = kf0; f <= kf1; f++) {
        put(l, f, g, P("minecraft:grass_block"));
        for (let y = g + 1; y <= g + 2; y++) put(l, f, y, A);
        const border = l === k0 || l === k1 || f === kf0 || f === kf1;
        if (border) put(l, f, g + 1, f === kf1 && l === Math.round((k0 + k1) / 2) ? P("minecraft:fence_gate") : fence);
      }
    for (const l of [k0 + 2, k0 + 3]) {
      put(l, kf0 + 2, g, P("minecraft:water"));
      put(l, kf0 + 2, g - 1, P("minecraft:cobblestone"));
    }
    put(k1 - 2, kf0 + 2, g + 1, P("minecraft:hay_block"));
    // Traktorweg vom Scheunentor zu dir und Abzweig zum Feldgatter
    for (let f = D + 1; f <= D + 9; f++) for (let l = -1; l <= 1; l++) put(l, f, g, P("minecraft:grass_path"));
    const gl = Math.round((l0 + l1) / 2);
    for (let l = 2; l <= gl; l++) put(l, Fd + 3, g, P("minecraft:grass_path"));
    for (let f = Fd + 2; f <= Fd + 3; f++) put(gl, f, g, P("minecraft:grass_path"));
  });
}

/**
 * Baumhaus: auf den Boden zielen. Eine große Eiche mit dickem Stamm (2×2) und breiter Krone, auf halber Höhe eine
 * Plattform aus Muster 1 mit Geländer und einer kleinen Hütte (Wände aus Muster 1, Dach aus Muster 2, Tür zu dir).
 * Eine Leiter führt am Stamm hinauf durch eine Luke; rechts steht ein zweiter Baum mit kleiner Plattform, verbunden
 * durch eine durchhängende Hängebrücke. Radius Y = Höhe der Plattform.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTreehouse(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const hp = Math.max(5, Math.min(20, c.ry + 2)); // Plattformhöhe über dem Boden
  const deck = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const log = P("minecraft:oak_log");
  const leaves = P("minecraft:oak_leaves", { persistent_bit: true });
  const fence = P("minecraft:oak_fence");
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  // Leiter hängt an der Stammseite zum Spieler; facing_direction zeigt vom Stamm weg (2 N, 3 S, 4 W, 5 O)
  const out = { x: -d.x, z: -d.z };
  const facing = out.z < 0 ? 2 : out.z > 0 ? 3 : out.x < 0 ? 4 : 5;
  const ladder = P("minecraft:ladder", { facing_direction: facing });
  const y0 = base.y;
  const py = y0 + hp; // Plattform
  const bridgeL = 12;
  runEdit(ses.player, { label: "Baumhaus", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    const free = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y) => {
      const [x, z] = at(l, f);
      return es.id(x, y, z) === "minecraft:air";
    };
    /** Krone als abgeflachte Kugel @param {number} l0 @param {number} f0 @param {number} y0c @param {number} r */
    const crown = (l0, f0, y0c, r) => {
      for (let dl = -r; dl <= r; dl++)
        for (let df = -r; df <= r; df++)
          for (let dy = -2; dy <= r - 1; dy++) {
            if (dl * dl + df * df + dy * dy * 1.6 > r * r + 0.5) continue;
            if (free(l0 + dl, f0 + df, y0c + dy)) put(l0 + dl, f0 + df, y0c + dy, leaves);
          }
    };
    // Großer Baum: 2×2-Stamm (l 0..1, f -1..0), Krone über der Hütte
    const Ht = hp + 8;
    for (let y = y0; y < y0 + Ht; y++) for (const [l, f] of [[0, 0], [1, 0], [0, -1], [1, -1]]) put(l, f, y, log);
    yield;
    // Plattform 9×9 mit Geländer, Luke über der Leiter
    for (let l = -4; l <= 5; l++)
      for (let f = -5; f <= 4; f++) {
        if ((l === 0 || l === 1) && (f === 0 || f === -1)) continue;
        const hatch = l === 0 && f === 1;
        put(l, f, py, hatch ? A : deck());
        const edge = l === -4 || l === 5 || f === -5 || f === 4;
        if (edge && !(l === 5 && f === -1)) put(l, f, py + 1, fence); // Lücke zur Brücke rechts
      }
    // Leiter vom Boden bis zur Plattform
    for (let y = y0; y <= py; y++) put(0, 1, y, ladder);
    // Hütte auf der Plattform (um den Stamm herum), Tür zu dir
    for (let l = -3; l <= 4; l++)
      for (let f = -4; f <= 2; f++) {
        const edge = l === -3 || l === 4 || f === -4 || f === 2;
        if (!edge) continue;
        for (let y = py + 1; y <= py + 3; y++) {
          let b = deck();
          if (f === 2 && (l === 0 || l === 1) && y <= py + 2) b = A; // Tür
          else if (y === py + 2 && ((l === -3 || l === 4) && f === -1)) b = P("minecraft:glass_pane");
          put(l, f, y, b);
        }
      }
    // Dach (Pultdach-Stufen) aus Muster 2, Stamm wächst hindurch
    for (let k = 0; k <= 2; k++)
      for (let l = -4 + k; l <= 5 - k; l++)
        for (let f = -5 + k; f <= 3 - k; f++) {
          if ((l === 0 || l === 1) && (f === 0 || f === -1)) continue;
          if (k < 2 && l > -4 + k && l < 5 - k && f > -5 + k && f < 3 - k) continue;
          put(l, f, py + 4 + k, roof());
        }
    yield;
    crown(0, -1, y0 + Ht, 6);
    yield;
    // Zweiter Baum rechts mit kleiner Plattform
    const l2 = bridgeL + 6;
    for (let y = y0; y < py + 6; y++) put(l2, -1, y, log);
    for (let l = l2 - 2; l <= l2 + 2; l++)
      for (let f = -3; f <= 1; f++) {
        if (l === l2 && f === -1) continue;
        put(l, f, py, deck());
        if ((l === l2 + 2 || f === -3 || f === 1) && !(l === l2 - 2)) put(l, f, py + 1, fence);
      }
    crown(l2, -1, py + 7, 4);
    yield;
    // Hängebrücke zwischen den Plattformen, hängt in der Mitte durch
    const a0 = 6;
    const a1 = l2 - 3;
    for (let l = a0; l <= a1; l++) {
      const s = (l - a0) / (a1 - a0);
      const y = py - Math.round(2 * Math.sin(Math.PI * s));
      put(l, -1, y, deck());
      put(l, -2, y + 1, fence);
      put(l, 0, y + 1, fence);
    }
  });
}

/**
 * Kapelle: auf den Boden zielen. Ein kleines Kirchenschiff aus Muster 1, Längsachse in Blickrichtung, Satteldach aus
 * Muster 2, hohe Spitzbogenfenster an den Seiten, ein Rundfenster über dem Portal zu dir und ein offenes
 * Glockentürmchen mit Glocke auf dem First. Innen Bänke und ein Altar. Ringsum eine niedrige, bemooste
 * Friedhofsmauer mit Tor und ein paar Grabsteinen. Radius X = halbe Breite, Radius Z = halbe Länge (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildChapel(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const W = Math.max(3, Math.min(6, c.rx));
  const Lh = Math.max(5, Math.min(12, 2 * c.rz));
  const Hw = 5;
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const A = air();
  const pane = P("minecraft:glass_pane");
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin (Portal bei f = +Lh)
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const g = base.y - 1;
  // Bänke: Lehne zum Portal, man sitzt mit Blick zum Altar
  const pewDir = STAIR_DIRS.find(([a, b]) => a === -d.x && b === -d.z)?.[2] ?? 0;
  const pew = P("minecraft:oak_stairs", { weirdo_direction: pewDir, upside_down_bit: false });
  runEdit(ses.player, { label: "Kapelle", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Friedhof: Boden frei räumen, Mauer mit Tor, Grabsteine
    const Wo = W + 4;
    const Lo = Lh + 4;
    for (let l = -Wo; l <= Wo; l++)
      for (let f = -Lo; f <= Lo; f++) {
        for (let y = g + 1; y <= g + Hw + W + 8; y++) put(l, f, y, A);
        const edge = Math.abs(l) === Wo || Math.abs(f) === Lo;
        if (edge && !(f === Lo && Math.abs(l) <= 1)) put(l, f, g + 1, P(((l + f) & 3) === 0 ? "minecraft:cobblestone" : "minecraft:mossy_cobblestone"));
      }
    for (const l of [-(W + 2), W + 2])
      for (let f = -Lh + 1; f <= Lh - 1; f += 3) {
        put(l, f, g + 1, P("minecraft:chiseled_stone_bricks"));
        put(l, f + 1, g, P("minecraft:coarse_dirt"));
      }
    yield;
    // Kirchenschiff
    for (let l = -W; l <= W; l++)
      for (let f = -Lh; f <= Lh; f++) {
        put(l, f, g, wall());
        const side = Math.abs(l) === W;
        const end = Math.abs(f) === Lh;
        if (!side && !end) continue;
        for (let y = 1; y <= Hw; y++) {
          let b = wall();
          if (f === Lh && l === 0 && y <= 3) b = A; // Portal
          else if (side && !end && Math.abs(f) % 3 === 1 && Math.abs(f) < Lh - 1 && y >= 2 && y <= 4) b = pane; // Spitzbogenfenster
          put(l, f, g + y, b);
        }
      }
    yield;
    // Satteldach (First entlang f) mit Giebeln; Rundfenster über dem Portal
    for (let k = 0; k <= W + 1; k++) {
      const y = g + Hw + 1 + k;
      for (let l = -(W + 1); l <= W + 1; l++)
        for (let f = -Lh - 1; f <= Lh + 1; f++) {
          if (Math.abs(l) === W + 1 - k) put(l, f, y, roof());
          else if (Math.abs(l) < W + 1 - k && Math.abs(f) === Lh) put(l, f, y, k === 1 && l === 0 && f === Lh ? pane : wall());
        }
    }
    yield;
    // Glockentürmchen vorn auf dem First
    const ridge = g + Hw + 1 + W + 1;
    for (const [l, f] of [[-1, Lh - 2], [-1, Lh], [1, Lh - 2], [1, Lh]]) for (let y = 1; y <= 3; y++) put(l, f, ridge + y, wall());
    put(0, Lh - 1, ridge + 1, wall());
    put(0, Lh - 1, ridge + 2, P("minecraft:bell"));
    for (let l = -1; l <= 1; l++) for (let f = Lh - 2; f <= Lh; f++) put(l, f, ridge + 4, roof());
    put(0, Lh - 1, ridge + 5, roof());
    put(0, Lh - 1, ridge + 6, P("minecraft:lightning_rod"));
    // Innen: Bänke beidseits des Mittelgangs, Altar hinten mit Laterne
    for (let f = -Lh + 4; f <= Lh - 2; f += 2) for (let l = -W + 1; l <= W - 1; l++) if (l !== 0) put(l, f, g + 1, pew);
    for (let l = -1; l <= 1; l++) put(l, -Lh + 1, g + 1, P("minecraft:smooth_quartz"));
    put(0, -Lh + 1, g + 2, P("minecraft:lantern"));
  });
}

/**
 * Marktbrunnen mit Statue: auf den Boden zielen. Ein achteckiges Becken aus Muster 1 mit Wasser, in der Mitte ein
 * Sockel, auf dem eine Figur aus Muster 2 steht (Beine, Körper, ausgebreitete Arme, Kopf – wie ein Rüstungsständer)
 * mit einer Laterne als Krone. Aus vier Wasserspeiern am Sockel fällt Wasser ins Becken. Radius X = Beckenradius.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildStatueFountain(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const g = t.hit ? t.pos.y : t.pos.y - 1;
  const cx = t.pos.x;
  const cz = t.pos.z;
  const R = Math.max(3, Math.min(12, c.rx));
  const stone = picker(ses.s.pattern);
  const figure = picker(ses.s.pattern2);
  const W = BlockPermutation.resolve("minecraft:water");
  const A = air();
  const d = cardinal(ses.player.getViewDirection(), true);
  const oct = (/** @type {number} */ dx, /** @type {number} */ dz) => Math.max(Math.abs(dx), Math.abs(dz), (Math.abs(dx) + Math.abs(dz)) / 1.414);
  const y0 = g + 1; // Beckenrand / Wasserhöhe
  const ped = y0 + 3; // Oberkante Sockel
  runEdit(ses.player, { label: "Marktbrunnen", symmetry: true }, function* (es) {
    for (let dx = -R - 1; dx <= R + 1; dx++)
      for (let dz = -R - 1; dz <= R + 1; dz++) {
        const o = oct(dx, dz);
        if (o > R + 0.5) continue;
        const x = cx + dx;
        const z = cz + dz;
        es.set(x, g, z, stone());
        if (o > R - 0.5) {
          es.set(x, y0, z, stone()); // Beckenrand
        } else es.set(x, y0, z, W);
        for (let y = y0 + 1; y <= ped + 7; y++) es.set(x, y, z, A);
      }
    yield;
    // Sockel (schmale Säule, damit die Speier direkt ins Becken fallen)
    for (let y = y0; y <= ped; y++) es.set(cx, y, cz, stone());
    // Wasserspeier: Quellen an allen vier Seiten des Sockels, das Wasser fällt ins Becken
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) es.set(cx + ox, ped - 1, cz + oz, W);
    // Figur, Blick zu dir: Füße/Beine, Körper, Arme quer, Kopf
    const sx = -d.z;
    const sz = d.x;
    es.set(cx, ped + 1, cz, figure());
    es.set(cx, ped + 2, cz, figure());
    es.set(cx, ped + 3, cz, figure());
    es.set(cx, ped + 4, cz, figure());
    for (const s of [-1, 1]) {
      es.set(cx + sx * s, ped + 4, cz + sz * s, figure()); // ausgebreitete Arme
      es.set(cx + sx * s * 2, ped + 4, cz + sz * s * 2, figure());
    }
    es.set(cx, ped + 5, cz, figure()); // Kopf
    es.set(cx, ped + 6, cz, BlockPermutation.resolve("minecraft:lantern")); // Laterne auf dem Kopf als Krone
  });
}

/**
 * Holzfällerhütte: auf den Boden zielen. Ein Blockhaus aus liegenden Stämmen (Holzart aus Muster 1, Ecken senkrecht)
 * auf einem Bruchsteinsockel, Satteldach aus Muster 2, Tür zu dir, Fenster und ein Schornstein mit rauchendem
 * Lagerfeuer. Daneben ein Holzstapel, ein Hackklotz und ein paar liegende Stämme. Radius X/Z = Hausgröße.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildLoggerCabin(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const L = Math.max(3, Math.min(8, c.rx));
  const D = Math.max(2, Math.min(6, c.rz));
  const Hw = 3;
  const roof = picker(ses.s.pattern2);
  const id0 = ses.s.pattern[0]?.id ?? "minecraft:spruce_log";
  const logId = id0.endsWith("_log") ? id0 : "minecraft:spruce_log";
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const sx = -d.z;
  const sz = d.x;
  const axL = sx !== 0 ? "x" : "z"; // Achse entlang l
  const axF = sx !== 0 ? "z" : "x"; // Achse entlang f
  const logL = P(logId, { pillar_axis: axL });
  const logF = P(logId, { pillar_axis: axF });
  const logY = P(logId, { pillar_axis: "y" });
  const pane = P("minecraft:glass_pane");
  const cobble = P("minecraft:cobblestone");
  const A = air();
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const g = base.y - 1;
  runEdit(ses.player, { label: "Holzfällerhütte", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    for (let l = -L; l <= L; l++)
      for (let f = -D; f <= D; f++) {
        put(l, f, g, cobble);
        const sideL = Math.abs(f) === D; // Wand verläuft entlang l
        const sideF = Math.abs(l) === L;
        for (let y = 1; y <= Hw; y++) {
          let b = A;
          if (sideL && sideF) b = logY;
          else if (sideL) b = logL;
          else if (sideF) b = logF;
          if (f === D && l === 0 && y <= 2) b = A; // Tür
          if (y === 2 && sideL && !sideF && Math.abs(l) === Math.ceil(L / 2)) b = pane;
          if (y === 2 && sideF && !sideL && f === 0) b = pane;
          put(l, f, g + y, b);
        }
      }
    yield;
    // Satteldach (First entlang l), Giebel aus Stämmen
    for (let k = 0; k <= D + 1; k++) {
      const y = g + Hw + 1 + k;
      for (let l = -L - 1; l <= L + 1; l++)
        for (let f = -(D + 1); f <= D + 1; f++) {
          if (Math.abs(f) === D + 1 - k) put(l, f, y, roof());
          else if (Math.abs(f) < D + 1 - k && Math.abs(l) === L) put(l, f, y, logF);
          else if (Math.abs(f) < D + 1 - k && Math.abs(l) < L) put(l, f, y, A);
        }
      yield;
    }
    // Schornstein an der linken Giebelseite mit Lagerfeuer (Rauch)
    const ch = g + Hw + D + 4;
    for (let y = g + 1; y <= ch; y++) put(-L - 1, 0, y, cobble);
    put(-L - 1, 0, ch + 1, P("minecraft:campfire"));
    // Holzstapel rechts neben der Hütte: liegende Stämme, 3 lang, 2 hoch, 2 tief
    for (let f = -1; f <= 1; f++) for (let y = 1; y <= 2; y++) for (const l of [L + 2, L + 3]) put(l, f, g + y, logF);
    // Hackklotz vor der Hütte und ein paar liegende Stämme
    put(2, D + 3, g + 1, logY);
    for (let l = -3; l <= -1; l++) put(l, D + 4, g + 1, logL);
  });
}

/**
 * Burgruine mit Bergfried: auf den Boden zielen. Ein flacher Hügel wird aufgeschüttet, oben steht eine verfallene,
 * quadratische Ringmauer aus Muster 1 (bemoost und rissig) mit Lücken und Zinnenresten, in einer Ecke ein hohler,
 * oben abgebrochener Bergfried mit Schießscharten. Efeu (Ranken) wächst an den Mauern, Schutt liegt herum.
 * Radius X = halbe Seitenlänge der Mauer, Radius Y = Höhe des Bergfrieds.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildCastleRuin(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const g0 = t.hit ? t.pos.y : t.pos.y - 1;
  const cx = t.pos.x;
  const cz = t.pos.z;
  const R = Math.max(5, Math.min(16, c.rx));
  const Hk = Math.max(8, Math.min(30, 2 * c.ry + 2));
  const Rh = R + 5;
  const hh = Math.max(2, Math.round(R / 3));
  const top = g0 + hh; // Plateau
  const mat = picker(ses.s.pattern);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const h = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    let v = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  /** Mauerblock: Muster 1, teils bemoost/rissig */
  const stone = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    const b = mat();
    const r = h(x, y, z);
    if (b.type.id === "minecraft:stone_bricks") return r < 0.25 ? P("minecraft:mossy_stone_bricks") : r < 0.4 ? P("minecraft:cracked_stone_bricks") : b;
    return r < 0.15 ? P("minecraft:mossy_cobblestone") : b;
  };
  const A = air();
  const Hw = 5;
  runEdit(ses.player, { label: "Burgruine", symmetry: true }, function* (es) {
    // Hügel mit flachem Plateau
    for (let dx = -Rh; dx <= Rh; dx++)
      for (let dz = -Rh; dz <= Rh; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > Rh + 0.5) continue;
        const x = cx + dx;
        const z = cz + dz;
        const ht = d <= R + 1.5 ? top : g0 + Math.round(hh * (1 - ((d - R - 1.5) / (Rh - R - 1)) ** 2));
        for (let y = g0 + 1; y < ht; y++) es.set(x, y, z, P("minecraft:dirt"));
        if (ht > g0) es.set(x, ht, z, P("minecraft:grass_block"));
        for (let y = ht + 1; y <= top + Hk + 2; y++) es.set(x, y, z, A);
      }
    yield;
    // Ringmauer mit verfallenen Abschnitten
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== R) continue;
        const x = cx + dx;
        const z = cz + dz;
        // Verfall: in Abschnitten von 3 Blöcken, manche ganz eingestürzt
        const seg = h(Math.floor((dx + dz + 100) / 3), 7, Math.floor((dx - dz + 100) / 3));
        const wh = seg < 0.2 ? Math.floor(h(x, 1, z) * 2) : seg < 0.5 ? 2 + Math.floor(h(x, 2, z) * 3) : Hw;
        for (let y = 1; y <= wh; y++) es.set(x, top + y, z, stone(x, top + y, z));
        if (wh === Hw && (dx + dz) % 2 === 0) es.set(x, top + Hw + 1, z, stone(x, top + Hw + 1, z));
        // Schutt vor eingestürzten Stellen
        if (wh < Hw && h(x, 3, z) < 0.5) {
          const ox = Math.abs(dx) === R ? Math.sign(dx) : 0;
          const oz = Math.abs(dz) === R && !ox ? Math.sign(dz) : 0;
          es.set(x + ox, top + 1, z + oz, P(h(x, 4, z) < 0.5 ? "minecraft:cobblestone" : "minecraft:mossy_cobblestone"));
        }
      }
    yield;
    // Bergfried in der hinteren linken Ecke (innen an der Mauer), oben schräg abgebrochen
    const kx = cx - R + 3;
    const kz = cz - R + 3;
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        const x = kx + dx;
        const z = kz + dz;
        const broken = Hk - Math.round((dx + dz + 4) * 0.9) - Math.floor(h(x, 5, z) * 2);
        for (let y = 1; y <= Hk; y++) {
          if (!edge) {
            es.set(x, top + y, z, A);
            continue;
          }
          if (y > broken) continue;
          const slit = (dx === 0 || dz === 0) && y % 4 === 2 && y > 1;
          const door = dz === 2 && dx === 0 && y <= 2;
          es.set(x, top + y, z, slit || door ? A : stone(x, top + y, z));
        }
      }
    yield;
    // Efeu an den Außenseiten der Mauer
    for (let dx = -R - 1; dx <= R + 1; dx++)
      for (let dz = -R - 1; dz <= R + 1; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== R + 1 || h(cx + dx, 9, cz + dz) > 0.35) continue;
        const x = cx + dx;
        const z = cz + dz;
        // Richtung zur Mauer
        const att = /** @type {[number, number, number][]} */ ([[1, 0, 8], [-1, 0, 2], [0, 1, 1], [0, -1, 4]]).find(([ox, oz]) => Math.max(Math.abs(dx + ox), Math.abs(dz + oz)) === R && es.id(x + ox, top + 3, z + oz) !== "minecraft:air");
        if (!att) continue;
        for (let y = top + 3; y >= top + 1; y--) {
          if (es.id(x, y, z) !== "minecraft:air" || es.id(x + att[0], y, z + att[1]) === "minecraft:air") break;
          es.set(x, y, z, P("minecraft:vine", { vine_direction_bits: att[2] }));
        }
      }
  });
}

/**
 * Wassermühle am Bach: auf den Boden zielen. Ein Mühlenhaus aus Muster 1 mit Satteldach aus Muster 2, Tür zu dir und
 * Fenstern; an der rechten Seite läuft ein gegrabener Bach, in dem ein Mühlrad mit Schaufeln steht (Achse ins Haus).
 * Darüber führt eine Holzrinne mit Wasser auf Pfosten bis über das Rad. Radius X/Z = Hausgröße.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWatermill(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const L = Math.max(3, Math.min(8, c.rx));
  const D = Math.max(3, Math.min(8, c.rz));
  const Hw = 4;
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const planks = P("minecraft:oak_planks");
  const logB = P("minecraft:oak_log");
  const fence = P("minecraft:oak_fence");
  const pane = P("minecraft:glass_pane");
  const Wt = P("minecraft:water");
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich (rechts positiv), f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const g = base.y - 1;
  const Rw = 3;
  const wl = L + 3; // Lage des Rads (Mitte des Bachs)
  const wy = g + Rw - 1; // Radmitte: unten taucht es ins Wasser
  runEdit(ses.player, { label: "Wassermühle", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Haus
    for (let l = -L; l <= L; l++)
      for (let f = -D; f <= D; f++) {
        const edge = Math.abs(l) === L || Math.abs(f) === D;
        const corner = Math.abs(l) === L && Math.abs(f) === D;
        put(l, f, g, P("minecraft:cobblestone"));
        for (let y = 1; y <= Hw; y++) {
          let b = A;
          if (edge) {
            if (corner) b = logB;
            else if (f === D && l === 0 && y <= 2) b = A;
            else if (y === 2 && ((Math.abs(f) === D && Math.abs(l) === Math.ceil(L / 2)) || (Math.abs(l) === L && f === 0))) b = pane;
            else b = wall();
          }
          put(l, f, g + y, b);
        }
      }
    yield;
    // Satteldach (First entlang l), Giebel aus Muster 1
    for (let k = 0; k <= D + 1; k++) {
      const y = g + Hw + 1 + k;
      for (let l = -L - 1; l <= L + 1; l++)
        for (let f = -(D + 1); f <= D + 1; f++) {
          if (Math.abs(f) === D + 1 - k) put(l, f, y, roof());
          else if (Math.abs(f) < D + 1 - k && Math.abs(l) === L) put(l, f, y, wall());
          else if (Math.abs(f) < D + 1 - k && Math.abs(l) < L) put(l, f, y, A);
        }
      yield;
    }
    // Bach rechts neben dem Haus (3 breit, 2 tief), Enden und Ufer bleiben natürlicher Boden
    for (let l = wl - 1; l <= wl + 1; l++)
      for (let f = -D - 3; f <= D + 3; f++) {
        for (let y = g + 1; y <= g + Rw * 2 + 1; y++) put(l, f, y, A);
        put(l, f, g, Wt);
        put(l, f, g - 1, Wt);
        put(l, f, g - 2, P("minecraft:gravel"));
      }
    // Ufer zwischen Haus und Bach sowie gegenüber
    for (const l of [L + 1, wl + 2]) for (let f = -D - 3; f <= D + 3; f++) put(l, f, g, P("minecraft:cobblestone"));
    yield;
    // Mühlrad in der Ebene (f, y): Kranz, Speichen, Schaufeln quer über den Bach
    for (let f = -Rw - 1; f <= Rw + 1; f++)
      for (let y = -Rw - 1; y <= Rw + 1; y++) {
        const dd = Math.hypot(f, y);
        if (Math.abs(dd - Rw) < 0.5 || (dd <= Rw && (f === 0 || y === 0))) put(wl, f, wy + y, planks);
      }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const f = Math.round(Math.cos(a) * (Rw + 1));
      const y = Math.round(Math.sin(a) * (Rw + 1));
      for (let l = wl - 1; l <= wl + 1; l++) put(l, f, wy + y, planks);
    }
    for (let l = L; l <= wl + 1; l++) put(l, 0, wy, logB); // Achse ins Haus
    yield;
    // Rinne über das Rad: von hinten bis knapp hinter die Radmitte, Wasser innen, Enden geschlossen
    const ty = wy + Rw + 2;
    for (let f = -D - 3; f <= 0; f++) {
      put(wl, f, ty, planks);
      put(wl - 1, f, ty + 1, planks);
      put(wl + 1, f, ty + 1, planks);
      put(wl, f, ty + 1, f === -D - 3 || f === 0 ? planks : Wt);
      if (f % 3 === 0 && f < -Rw - 1) for (let y = ty - 1; y > g; y--) put(wl, f, y, fence);
    }
  });
}

/**
 * Karussell: auf den Boden zielen. Runde Plattform aus Muster 1 mit Rand aus Muster 2, eine Mittelsäule aus Muster 2,
 * ein kegelförmiges Dach mit rot-weißen Streifen und Behang, darunter hängende Laternen. Im Kreis Pferde aus Wolle
 * auf Stangen. Radius X = Radius, Ecken-Regler = Anzahl Pferde.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildCarousel(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(4, Math.min(12, c.rx));
  const N = Math.max(4, Math.min(16, c.sides ?? 8));
  const floor = picker(ses.s.pattern);
  const trim = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const RED = P("minecraft:red_wool");
  const WHITE = P("minecraft:white_wool");
  const pole = P("minecraft:oak_fence");
  const lantern = P("minecraft:lantern", { hanging: true });
  const HORSES = ["minecraft:white_wool", "minecraft:brown_wool", "minecraft:light_gray_wool", "minecraft:black_wool"].map((id) => P(id));
  const A = air();
  const Hr = base.y + 6; // unterste Dachlage
  const stripe = (/** @type {number} */ dx, /** @type {number} */ dz) => (Math.floor(((Math.atan2(dz, dx) + Math.PI) / (2 * Math.PI)) * 12) % 2 ? RED : WHITE);
  runEdit(ses.player, { label: "Karussell", symmetry: true }, function* (es) {
    // Plattform und Freiraum darüber
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > R + 0.5) continue;
        es.set(base.x + dx, base.y, base.z + dz, d > R - 0.5 ? trim() : floor());
        for (let y = base.y + 1; y < Hr; y++) es.set(base.x + dx, y, base.z + dz, A);
      }
    // Mittelsäule
    for (let y = base.y + 1; y < Hr; y++) es.set(base.x, y, base.z, trim());
    yield;
    // Kegeldach mit Streifen, Behang am Rand
    for (let k = 0; R + 1 - k >= 0; k++) {
      const r = R + 1 - k;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r + 0.4 || (k > 0 && d < r - 1.2)) continue; // ab der 2. Lage nur die Haut
          es.set(base.x + dx, Hr + k, base.z + dz, r === 0 ? trim() : stripe(dx, dz));
        }
    }
    for (let dx = -R - 1; dx <= R + 1; dx++)
      for (let dz = -R - 1; dz <= R + 1; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > R + 1.4 || d <= R + 0.4) continue;
        if ((dx + dz) % 2 === 0) es.set(base.x + dx, Hr - 1, base.z + dz, stripe(dx, dz));
      }
    yield;
    // Laternen unter dem Dach
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      es.set(base.x + Math.round(Math.cos(a) * (R - 0.5)), Hr - 1, base.z + Math.round(Math.sin(a) * (R - 0.5)), lantern);
    }
    // Pferde auf Stangen
    const rr = Math.max(2, R - 2);
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const px = base.x + Math.round(Math.cos(a) * rr);
      const pz = base.z + Math.round(Math.sin(a) * rr);
      // Laufrichtung: Tangente, auf eine Hauptrichtung gerundet
      const tx = -Math.sin(a);
      const tz = Math.cos(a);
      const [ux, uz] = Math.abs(tx) >= Math.abs(tz) ? [Math.sign(tx), 0] : [0, Math.sign(tz)];
      for (let y = base.y + 1; y < Hr; y++) es.set(px, y, pz, pole);
      const horse = HORSES[k % HORSES.length];
      const hy = base.y + 2 + (k % 2); // abwechselnd hoch und tief
      for (const s of [-1, 0, 1]) es.set(px + ux * s, hy, pz + uz * s, horse);
      es.set(px + ux * 2, hy + 1, pz + uz * 2, horse); // Kopf
      es.set(px - ux, hy - 1, pz - uz, horse); // Hinterbein
      es.set(px + ux, hy - 1, pz + uz, horse); // Vorderbein
    }
  });
}

/**
 * Leuchtturm-Insel: aufs Wasser zielen. Aus dem Meeresgrund wächst eine kleine Felsinsel mit Sand am Rand und Gras
 * oben, darauf ein gestreifter Leuchtturm (Muster 1/2) mit Galerie und Laterne, und zu dir hin führt ein Holzsteg auf
 * Pfählen. Radius X = Inselradius, Radius Y = Turmhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildLighthouseIsland(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const Ri = Math.max(5, Math.min(16, c.rx + 3));
  const H = Math.max(9, Math.min(40, 2 * c.ry + 1));
  const p1 = picker(ses.s.pattern);
  const p2 = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const h = (/** @type {number} */ x, /** @type {number} */ z) => {
    let v = (x * 73856093) ^ (z * 19349663);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  runEdit(ses.player, { label: "Leuchtturm-Insel", symmetry: true }, function* (es) {
    // Wasserspiegel suchen (höchstes Wasser in der Spalte am Ziel), sonst Boden am Ziel
    let wl = p.y - 1;
    for (let y = p.y + 2; y >= p.y - 6; y--)
      if (es.id(p.x, y, p.z) === "minecraft:water") {
        wl = y;
        break;
      }
    const cx = p.x;
    const cz = p.z;
    let topC = wl;
    for (let dx = -Ri - 1; dx <= Ri + 1; dx++)
      for (let dz = -Ri - 1; dz <= Ri + 1; dz++) {
        const dd = Math.hypot(dx, dz) / (Ri * (0.85 + 0.3 * h(cx + dx, cz + dz)));
        if (dd > 1) continue;
        const x = cx + dx;
        const z = cz + dz;
        const top = wl + Math.round(3.5 * (1 - dd * dd)) - (dd > 0.8 ? 1 : 0);
        if (dx === 0 && dz === 0) topC = top;
        let y = top;
        while (y > wl - 30 && !isSolidId(es.id(x, y, z) ?? "minecraft:air") || y === top) {
          es.set(x, y, z, P(y < top ? (h(x + y, z) < 0.3 ? "minecraft:andesite" : "minecraft:stone") : top <= wl + 1 ? (h(z, x) < 0.6 ? "minecraft:sand" : "minecraft:gravel") : dd < 0.6 ? "minecraft:grass_block" : h(x, z) < 0.5 ? "minecraft:stone" : "minecraft:mossy_cobblestone"));
          y--;
        }
        for (let yy = top + 1; yy <= top + 3; yy++) if (es.id(x, yy, z) !== "minecraft:air") es.set(x, yy, z, air());
      }
    yield;
    // Leuchtturm in der Mitte
    yield* lighthouseGen(es, { x: cx, y: topC + 1, z: cz }, 2, H, p1, p2, 3, d);
    // Steg zu dir hin auf Pfählen
    const planks = P("minecraft:oak_planks");
    const fence = P("minecraft:oak_fence");
    for (let k = Ri - 2; k <= Ri + 7; k++) {
      const x = cx - d.x * k;
      const z = cz - d.z * k;
      if (isSolidId(es.id(x, wl + 1, z) ?? "minecraft:air") && k < Ri) continue;
      es.set(x, wl + 1, z, planks);
      if (k % 3 === 0)
        for (const s of [-1, 1]) {
          const px = x - d.z * s;
          const pz = z + d.x * s;
          es.set(px, wl + 2, pz, fence);
          let y = wl + 1;
          while (y > wl - 20 && !isSolidId(es.id(px, y, pz) ?? "minecraft:air")) es.set(px, y--, pz, fence);
        }
    }
  });
}

/**
 * Riesenrad: auf den Boden zielen. Ein großes Rad quer vor dir (zu dir gedreht): zwei Kränze aus Muster 1 mit
 * Speichen, eine Achse aus Muster 2 und zwei A-förmige Stützen bis zum Boden. Unten an jeder Speiche hängt eine
 * kleine bunte Gondel. Radius X = Radradius, Ecken-Regler = Anzahl Gondeln.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildFerrisWheel(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const R = Math.max(6, Math.min(24, c.rx));
  const N = Math.max(6, Math.min(16, c.sides ?? 8));
  const rim = picker(ses.s.pattern);
  const axle = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const fence = P("minecraft:iron_bars");
  const COLORS = ["red", "yellow", "lime", "light_blue", "orange", "magenta", "blue", "white"].map((col) => P(`minecraft:${col}_concrete`));
  const sx = -d.z;
  const sz = d.x;
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const hub = base.y + R + 3;
  runEdit(ses.player, { label: "Riesenrad", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    /** Linie in der Radebene (l, y) für die Tiefe f */
    const line = (/** @type {number} */ l0, /** @type {number} */ y0, /** @type {number} */ l1, /** @type {number} */ y1, /** @type {number} */ f, /** @type {() => BlockPermutation} */ pick) => {
      const n = Math.max(Math.abs(l1 - l0), Math.abs(y1 - y0)) * 2;
      for (let k = 0; k <= n; k++) put(Math.round(l0 + ((l1 - l0) * k) / (n || 1)), f, Math.round(y0 + ((y1 - y0) * k) / (n || 1)), pick());
    };
    // Zwei Kränze
    for (const f of [-1, 1]) {
      for (let l = -R - 1; l <= R + 1; l++)
        for (let y = hub - R - 1; y <= hub + R + 1; y++) if (Math.abs(Math.hypot(l, y - hub) - R) < 0.5) put(l, f, y, rim());
      yield;
    }
    // Speichen
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const el = Math.round(Math.cos(a) * R);
      const ey = hub + Math.round(Math.sin(a) * R);
      for (const f of [-1, 1]) line(0, hub, el, ey, f, rim);
    }
    yield;
    // Stützen: A-Form auf beiden Seiten, oben an der Achse
    const foot = Math.round(R * 0.6);
    for (const f of [-2, 2]) {
      line(0, hub, -foot, base.y, f, axle);
      line(0, hub, foot, base.y, f, axle);
      line(-Math.round(foot / 2), base.y + Math.round((hub - base.y) / 2), Math.round(foot / 2), base.y + Math.round((hub - base.y) / 2), f, axle);
    }
    // Achse
    for (let f = -2; f <= 2; f++) put(0, f, hub, axle());
    yield;
    // Gondeln: unter jedem Speichenende, mittig zwischen den Kränzen
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const el = Math.round(Math.cos(a) * R);
      const ey = hub + Math.round(Math.sin(a) * R);
      const col = COLORS[k % COLORS.length];
      put(el, 0, ey, rim());
      put(el, 0, ey - 1, fence);
      for (let l = -1; l <= 1; l++) put(el + l, 0, ey - 2, col);
    }
  });
}

/**
 * Labyrinth in die Box-Auswahl: ein zufälliges Heckenlabyrinth (Irrgarten mit genau einem Weg zwischen je zwei
 * Stellen). Hecken aus Muster 1 (Laub wird dauerhaft gemacht), Wege aus Muster 2 auf dem Boden der Auswahl, der
 * Eingang liegt an der Vorderseite (kleines z bzw. x), der Ausgang gegenüber. Hecken bis zu 3 Blöcke hoch.
 * @param {import("../core/state.js").Session} ses
 * @param {() => number} [rand]
 */
function buildMaze(ses, rand = Math.random) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für das Labyrinth erst eine Box-Auswahl machen (Fläche und 3 Blöcke Höhe).");
  const { min, max } = sel;
  const W = max.x - min.x + 1;
  const D = max.z - min.z + 1;
  const H = max.y - min.y + 1;
  if (Math.min(W, D) < 7) return err(ses.player, "Die Auswahl ist zu klein – mindestens 7×7 Blöcke.");
  if (H < 3) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 3 Blöcke hoch (Boden und Hecke).");
  const hh = Math.min(3, H - 1);
  const pick = picker(ses.s.pattern);
  const hedge = () => {
    const p = pick();
    if (!p.type.id.endsWith("_leaves")) return p;
    try {
      return p.withState("persistent_bit", true);
    } catch {
      return p;
    }
  };
  const path = picker(ses.s.pattern2);
  const A = air();
  const cw = Math.floor((W - 1) / 2);
  const ch = Math.floor((D - 1) / 2);
  // Raster: true = Weg. Zellen liegen auf ungeraden Koordinaten.
  const open = new Set();
  const key = (/** @type {number} */ gx, /** @type {number} */ gz) => gx + "," + gz;
  const seen = new Set([key(0, 0)]);
  const stack = [[0, 0]];
  open.add(key(1, 1));
  while (stack.length) {
    const [cx, cz] = stack[stack.length - 1];
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [cx + a, cz + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < cw && b < ch && !seen.has(key(a, b)));
    if (!nb.length) {
      stack.pop();
      continue;
    }
    const [nx, nz] = nb[Math.floor(rand() * nb.length)];
    seen.add(key(nx, nz));
    open.add(key(2 * nx + 1, 2 * nz + 1));
    open.add(key(cx + nx + 1, cz + nz + 1)); // Wand dazwischen öffnen
    stack.push([nx, nz]);
  }
  // Eingang vorn (gz = 0) und Ausgang hinten
  open.add(key(1, 0));
  open.add(key(2 * cw - 1, 2 * ch));
  for (let gz = 2 * ch + 1; gz < D; gz++) open.add(key(2 * cw - 1, gz)); // gerade Breite: Ausgang bis zum Rand
  runEdit(ses.player, { label: "Labyrinth", symmetry: true, region: { min, max } }, function* (es) {
    for (let gx = 0; gx < W; gx++) {
      for (let gz = 0; gz < D; gz++) {
        const x = min.x + gx;
        const z = min.z + gz;
        const isOpen = open.has(key(gx, gz));
        es.set(x, min.y, z, path());
        for (let y = 1; y <= hh; y++) es.set(x, min.y + y, z, isOpen ? A : hedge());
      }
      yield;
    }
  });
}

/**
 * Heißluftballon: auf den Boden zielen. Über der Stelle schwebt ein Korb aus Muster 2 (Boden, Rand, Laterne als
 * Brenner), an vier Seilen (Zäune) hängt darüber die Hülle: unten schmal mit Öffnung, oben rund, aus bunten
 * senkrechten Wollstreifen. Radius X = Ballonradius, Radius Y = Schwebehöhe über dem Boden.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildBalloon(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(4, Math.min(12, c.rx));
  const lift = Math.max(1, Math.min(30, c.ry));
  const basket = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const COLORS = ["red", "orange", "yellow", "white", "light_blue", "blue", "yellow", "orange"].map((col) => P(`minecraft:${col}_wool`));
  const fence = P("minecraft:oak_fence");
  const y0 = base.y + lift; // Korbboden
  const yb = y0 + 6; // untere Öffnung der Hülle
  const neck = Math.max(3, Math.round(R * 0.9)); // Höhe des schmalen Teils
  const cy = yb + neck + Math.round(R * 0.6);
  /** Außenradius der Hülle in Höhe y (0 = außerhalb) @param {number} y */
  const rOut = (y) => {
    if (y < yb || y > cy + R) return 0;
    const yj = cy - R * 0.6;
    if (y >= yj) return Math.sqrt(Math.max(0, R * R - (y - cy) ** 2));
    return 1.5 + (R * 0.8 - 1.5) * ((y - yb) / Math.max(1, yj - yb));
  };
  const inside = (/** @type {number} */ dx, /** @type {number} */ y, /** @type {number} */ dz) => Math.hypot(dx, dz) <= rOut(y);
  runEdit(ses.player, { label: "Heißluftballon", symmetry: true }, function* (es) {
    // Korb: Boden 3×3, Rand ringsum, Brenner (Laterne) in der Mitte
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        es.set(base.x + dx, y0, base.z + dz, basket());
        es.set(base.x + dx, y0 + 1, base.z + dz, dx === 0 && dz === 0 ? P("minecraft:lantern", { hanging: false }) : basket());
      }
    // Seile an den Ecken
    for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) for (let y = y0 + 2; y < yb; y++) es.set(base.x + dx, y, base.z + dz, fence);
    yield;
    // Hülle: nur die Haut, unten offen
    for (let y = yb; y <= cy + R; y++) {
      const r = Math.ceil(rOut(y)) + 1;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          if (!inside(dx, y, dz)) continue;
          const skin = !inside(dx + 1, y, dz) || !inside(dx - 1, y, dz) || !inside(dx, y, dz + 1) || !inside(dx, y, dz - 1) || !inside(dx, y + 1, dz) || (!inside(dx, y - 1, dz) && Math.hypot(dx, dz) > 1.5);
          if (!skin) continue;
          if (y === yb && Math.hypot(dx, dz) < 1.5) continue; // Öffnung über dem Brenner
          const k = Math.floor(((Math.atan2(dz, dx) + Math.PI) / (2 * Math.PI)) * COLORS.length) % COLORS.length;
          es.set(base.x + dx, y, base.z + dz, COLORS[k]);
        }
      yield;
    }
  });
}

/**
 * Sonnenuhr-Platz: auf den Boden zielen. Runder Platz aus Muster 1 mit Rand aus Muster 2, zwölf Stundensteine im
 * Kreis (der Mittagsstein im Norden doppelt hoch und aus Gold) und in der Mitte ein dreieckiger Zeiger (Gnomon) aus
 * Muster 2, dessen schräge Kante nach Norden ansteigt – wie bei einer echten Sonnenuhr. Über dem Platz wird frei
 * geräumt. Radius X = Radius des Platzes.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildSundial(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const g = t.hit ? t.pos.y : t.pos.y - 1;
  const cx = t.pos.x;
  const cz = t.pos.z;
  const R = Math.max(5, Math.min(20, c.rx));
  const pave = picker(ses.s.pattern);
  const accent = picker(ses.s.pattern2);
  const A = air();
  const gold = BlockPermutation.resolve("minecraft:gold_block");
  const H = Math.max(3, Math.round(R * 0.6)); // Höhe des Zeigers
  runEdit(ses.player, { label: "Sonnenuhr", symmetry: true }, function* (es) {
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > R + 0.5) continue;
        es.set(cx + dx, g, cz + dz, d > R - 0.5 ? accent() : pave());
        for (let y = 1; y <= H + 1; y++) es.set(cx + dx, g + y, cz + dz, A);
      }
    yield;
    // Stundensteine: 12 Stück, der Mittagsstein im Norden (−z)
    for (let hr = 0; hr < 12; hr++) {
      const a = (hr / 12) * Math.PI * 2;
      const rs = (/** @type {number} */ v) => Math.sign(v) * Math.round(Math.abs(v)); // symmetrisch runden
      const x = cx + rs(Math.sin(a) * (R - 1.5));
      const z = cz - rs(Math.cos(a) * (R - 1.5));
      if (hr === 0) {
        es.set(x, g + 1, z, gold);
        es.set(x, g + 2, z, gold);
      } else es.set(x, g + 1, z, accent());
    }
    // Gnomon: dreieckige Platte, steigt nach Norden an
    for (let k = 1; k <= H; k++) for (let y = 1; y <= k; y++) es.set(cx, g + y, cz - k + 1, accent());
  });
}

/**
 * Modernes Windrad: auf den Boden zielen. Fundament aus Glattstein, schlanker Turm aus Muster 1 (unten breiter),
 * oben eine Gondel mit roter Warnleuchte, vorn zu dir die Nabe aus Muster 2 und drei lange Rotorblätter (eins nach
 * oben) aus Muster 1. Radius Y = Turmhöhe (× 4), Radius X = Blattlänge (× 2).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWindTurbine(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const H = Math.max(12, Math.min(60, 4 * c.ry));
  const Lb = Math.max(5, Math.min(30, 2 * c.rx));
  const white = picker(ses.s.pattern);
  const hub = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const top = base.y + H;
  runEdit(ses.player, { label: "Windrad", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Fundament 5×5 im Boden
    for (let l = -2; l <= 2; l++) for (let f = -2; f <= 2; f++) put(l, f, base.y - 1, P("minecraft:smooth_stone"));
    // Turm: unteres Viertel als Kreuz (breiter), darüber eine Säule
    for (let y = base.y; y < top; y++) {
      put(0, 0, y, white());
      if (y - base.y < H / 4) for (const [l, f] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(l, f, y, white());
    }
    yield;
    // Gondel: 4 lang (nach hinten), 2 hoch, Warnleuchte oben
    for (let f = -2; f <= 1; f++) for (let y = top; y <= top + 1; y++) put(0, f, y, white());
    put(0, -1, top + 2, P("minecraft:red_concrete"));
    // Rotorblätter in der Ebene vor der Gondel: 90°, 210°, 330°
    for (const deg of [90, 210, 330]) {
      const a = (deg * Math.PI) / 180;
      const cl = Math.cos(a);
      const cy = Math.sin(a);
      for (let k = 1; k <= Lb * 2; k++) {
        const r = k / 2;
        const l = Math.round(r * cl);
        const y = top + Math.round(r * cy);
        put(l, 2, y, white());
        // breite Blattwurzel
        if (r <= Lb / 3) put(Math.round(r * cl - cy), 2, top + Math.round(r * cy + cl), white());
      }
      yield;
    }
    // Nabe vorn (zuletzt, damit die Blattwurzeln sie nicht überdecken)
    put(0, 2, top, hub());
  });
}

/**
 * Schiffswrack: auf den Boden (z.B. Strand) zielen. Ein Holzrumpf aus Muster 1 liegt quer vor dir, zur Seite gekippt
 * und halb im Boden versunken. Bug spitz, Heck gerade, im Rumpf Löcher und Reste eines Decks, eine Truhe, ein
 * abgebrochener Mast aus Muster 2 und daneben das umgestürzte Mast-Oberteil.
 * Radius X = halbe Länge (× 2), Radius Z = halbe Breite, Radius Y = Rumpfhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildShipwreck(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const L = Math.max(6, Math.min(24, 2 * c.rx));
  const W = Math.max(2, Math.min(6, c.rz));
  const Hh = Math.max(3, Math.min(8, c.ry));
  const hull = picker(ses.s.pattern);
  const mast = picker(ses.s.pattern2);
  const A = air();
  const sx = -d.z;
  const sz = d.x;
  // l = Längsachse des Rumpfs (quer vor dir), f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const g = base.y - 1;
  const sink = Math.max(1, Math.round(Hh * 0.4));
  const yb = g - sink + 1; // Kiel
  const phi = (25 * Math.PI) / 180; // Schlagseite
  const cs = Math.cos(phi);
  const sn = Math.sin(phi);
  const taper = (/** @type {number} */ l) => (l > 0 ? Math.sqrt(Math.max(0, 1 - (l / (L + 0.5)) ** 2)) : 1);
  const wOut = (/** @type {number} */ hy, /** @type {number} */ l) => taper(l) * W * (0.45 + 0.55 * Math.sqrt(Math.max(0, hy) / Hh));
  const h = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    let v = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const span = W + Hh + 2;
  runEdit(ses.player, { label: "Schiffswrack", symmetry: true }, function* (es) {
    for (let l = -L; l <= L; l++) {
      for (let f = -span; f <= span; f++)
        for (let y = yb - 1; y <= yb + span; y++) {
          // in das gekippte Rumpf-System umrechnen
          const dy = y - yb;
          const hf = f * cs + dy * sn;
          const hy = -f * sn + dy * cs;
          if (hy < -0.5 || hy > Hh + 0.5) continue;
          const wo = wOut(hy, l);
          if (wo < 0.5 || Math.abs(hf) > wo) continue;
          const inner = Math.abs(hf) <= wo - 1 && hy >= 0.5 && l > -L && wo >= 1.5;
          const [x, z] = at(l, f);
          if (inner) {
            // Deckreste ganz oben, sonst innen frei (unter dem Boden bleibt Sand/Erde)
            if (hy > Hh - 0.5 && h(x, y, z) < 0.45) es.set(x, y, z, hull());
            else if (y > g) es.set(x, y, z, A);
            continue;
          }
          // Hülle mit Löchern (oben mehr)
          if (y > g && h(x, y, z) < 0.08 + 0.25 * (hy / Hh)) continue;
          es.set(x, y, z, hull());
        }
      yield;
    }
    // Truhe am Boden im Inneren
    const [cx, cz] = at(-2, 0);
    let cy = g + 1;
    while (cy < yb + span && es.id(cx, cy, cz) !== "minecraft:air") cy++;
    es.set(cx, cy, cz, BlockPermutation.resolve("minecraft:chest"));
    // Abgebrochener Mast (im gekippten System senkrecht)
    for (let hy = 0; hy <= Hh + 4; hy++) {
      const y = yb + Math.round(hy * cs);
      const f = -Math.round(hy * sn);
      const [x, z] = at(1, f);
      es.set(x, y, z, mast());
    }
    // Umgestürztes Mast-Oberteil daneben am Boden, quer zum Rumpf
    const axis = sx !== 0 ? "z" : "x";
    for (let k = 0; k < Hh + 3; k++) {
      const [x, z] = at(1 + 2, W + 3 + k);
      const gg = groundY(es, x, z, g + 8, 16) ?? g;
      let p;
      try {
        p = BlockPermutation.resolve(ses.s.pattern2[0]?.id ?? "minecraft:spruce_log", { pillar_axis: axis });
      } catch {
        p = mast();
      }
      es.set(x, gg + 1, z, p);
    }
  });
}

/**
 * Punkte einer geraden Linie A → B (auch schräg) mit seitlicher Normalen. Für Wege, die dem Boden folgen.
 * @param {{x:number, z:number}} A @param {{x:number, z:number}} B
 */
function linePoints(A, B) {
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  const n = Math.max(Math.abs(dx), Math.abs(dz));
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  /** @type {{x:number, z:number, i:number}[]} */
  const out = [];
  for (let i = 0; i <= n; i++) out.push({ x: Math.round(A.x + (dx * i) / (n || 1)), z: Math.round(A.z + (dz * i) / (n || 1)), i });
  return { pts: out, nx, nz, n };
}

/**
 * Zwei-Punkt-Form vorbereiten: beim ersten Benutzen Punkt A merken, beim zweiten A und B zurückgeben.
 * @param {import("../core/state.js").Session} ses @param {string} name
 * @returns {{A:{x:number,y:number,z:number}, B:{x:number,y:number,z:number}} | undefined}
 */
function twoPoints(ses, name) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  if (!ses.shapeA) {
    ses.shapeA = p;
    msg(ses.player, `${name}: Anfang (Punkt A) gesetzt – jetzt auf das Ende (Punkt B) zielen und benutzen.`);
    return undefined;
  }
  const A = ses.shapeA;
  ses.shapeA = undefined;
  if (Math.hypot(p.x - A.x, p.z - A.z) < 6) {
    err(ses.player, "Anfang und Ende liegen zu nah beieinander – mindestens 6 Blöcke.");
    return undefined;
  }
  return { A, B: p };
}

/**
 * Kirschblüten-Allee: Punkt A → B. Ein drei Blöcke breiter Weg aus Muster 1, der dem Boden folgt, links und rechts
 * alle 5 Blöcke ein Kirschbaum mit breiter, leicht hängender Krone. Rosablüten liegen auf dem Boden unter den
 * Bäumen und vereinzelt auf dem Weg (herabgefallen).
 * @param {import("../core/state.js").Session} ses
 */
function buildCherryAlley(ses) {
  const ab = twoPoints(ses, "Kirschblüten-Allee");
  if (!ab) return;
  const { A, B } = ab;
  const { pts, nx, nz } = linePoints(A, B);
  const path = picker(ses.s.pattern);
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
  const DIRS = ["north", "east", "south", "west"];
  const petals = (/** @type {number} */ r) => {
    try {
      return BlockPermutation.resolve("minecraft:pink_petals", { growth: Math.floor(r * 4), "minecraft:cardinal_direction": DIRS[Math.floor(r * 37) % 4] });
    } catch {
      return P("minecraft:pink_petals", { growth: Math.floor(r * 4) });
    }
  };
  const h = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ s) => {
    let v = (x * 73856093) ^ (z * 19349663) ^ (s * 83492791);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const top = Math.max(A.y, B.y);
  runEdit(ses.player, { label: "Kirschblüten-Allee", symmetry: true }, function* (es) {
    const ground = (/** @type {number} */ x, /** @type {number} */ z) => groundY(es, x, z, top + 10, 30);
    const free = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => es.id(x, y, z) === "minecraft:air";
    // Weg
    for (const p of pts) {
      for (let w = -1; w <= 1; w++) {
        const x = Math.round(p.x + nx * w);
        const z = Math.round(p.z + nz * w);
        const g = ground(x, z);
        if (g === null) continue;
        es.set(x, g, z, path());
        const above = es.id(x, g + 1, z);
        if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, g + 1, z, air());
        if (h(x, z, 1) < 0.12 && free(x, g + 1, z)) es.set(x, g + 1, z, petals(h(x, z, 2)));
      }
    }
    yield;
    // Bäume beidseits
    const log = P("minecraft:cherry_log");
    const leaves = P("minecraft:cherry_leaves", { persistent_bit: true });
    for (const p of pts) {
      if (p.i % 5 !== 2) continue;
      for (const side of [-1, 1]) {
        const x = Math.round(p.x + nx * side * 3);
        const z = Math.round(p.z + nz * side * 3);
        const g = ground(x, z);
        if (g === null) continue;
        const th = 4 + Math.floor(h(x, z, 3) * 2);
        for (let k = 1; k <= th; k++) es.set(x, g + k, z, log);
        const cy = g + th;
        // breite Krone: oben flach, am Rand hängende Zweige
        for (let dx = -3; dx <= 3; dx++)
          for (let dz = -3; dz <= 3; dz++)
            for (let dy = -2; dy <= 2; dy++) {
              const r = Math.hypot(dx, dz);
              if (r > 3.2) continue;
              const inCrown = (dy >= 0 && dy <= 1 && r <= 3.2 - dy * 0.8) || (dy === 2 && r <= 1.5) || (dy === -1 && r >= 1.5 && r <= 3.2) || (dy === -2 && r >= 2.5 && r <= 3.2 && h(x + dx, z + dz, 4) < 0.5);
              if (!inCrown) continue;
              if (free(x + dx, cy + dy, z + dz)) es.set(x + dx, cy + dy, z + dz, leaves);
            }
        // Blüten am Boden unter der Krone
        for (let dx = -3; dx <= 3; dx++)
          for (let dz = -3; dz <= 3; dz++) {
            if (Math.hypot(dx, dz) > 3.2 || h(x + dx, z + dz, 5) > 0.4) continue;
            const gg = ground(x + dx, z + dz);
            if (gg === null || !free(x + dx, gg + 1, z + dz) || !/grass_block|dirt|podzol|moss/.test(es.id(x + dx, gg, z + dz) ?? "")) continue;
            es.set(x + dx, gg + 1, z + dz, petals(h(x + dx, z + dz, 6)));
          }
        yield;
      }
    }
  });
}

/**
 * Steinlaternen-Weg: Punkt A → B. Trittsteine aus Muster 2 alle zwei Blöcke bündig im Boden, der dem Gelände folgt,
 * und Gartenlaternen aus Muster 1 im Wechsel links und rechts (alle 6 Blöcke). Radius Y = Schafthöhe der Laternen.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildLanternPath(ses, c) {
  const ab = twoPoints(ses, "Steinlaternen-Weg");
  if (!ab) return;
  const { A, B } = ab;
  const { pts, nx, nz } = linePoints(A, B);
  const stone = picker(ses.s.pattern);
  const step = picker(ses.s.pattern2);
  const Air = air();
  /** @type {BlockPermutation} */
  let light;
  try {
    light = BlockPermutation.resolve("minecraft:lantern", { hanging: false });
  } catch {
    light = BlockPermutation.resolve("minecraft:lantern");
  }
  const shaft = Math.max(1, Math.min(6, c.ry - 1));
  const top = Math.max(A.y, B.y);
  runEdit(ses.player, { label: "Steinlaternen-Weg", symmetry: true }, function* (es) {
    const ground = (/** @type {number} */ x, /** @type {number} */ z) => groundY(es, x, z, top + 10, 30);
    // Trittsteine: je zwei Blöcke breit, mit Lücke dazwischen
    for (const p of pts) {
      if (p.i % 2) continue;
      for (const w of [0, p.i % 4 ? 1 : -1]) {
        const x = Math.round(p.x + nx * w);
        const z = Math.round(p.z + nz * w);
        const g = ground(x, z);
        if (g === null) continue;
        es.set(x, g, z, step());
        const above = es.id(x, g + 1, z);
        if (above && above !== "minecraft:air" && !isSolidId(above)) es.set(x, g + 1, z, Air);
      }
    }
    yield;
    // Laternen im Wechsel links/rechts
    let side = 1;
    for (const p of pts) {
      if (p.i % 6 !== 3) continue;
      const x = Math.round(p.x + nx * side * 3);
      const z = Math.round(p.z + nz * side * 3);
      side = -side;
      const g = ground(x, z);
      if (g === null) continue;
      lanternAt(es, x, g + 1, z, shaft, stone, light, Air);
      yield;
    }
  });
}

/**
 * Teehaus: kleines japanisches Haus auf Stelzen. Boden aus Muster 1 mit umlaufender Veranda, Pfosten, Balken und
 * Stelzen aus Muster 2, Wände aus Birkenholz (unten) und weißen Papierwänden (Glasscheiben), eine breite Schiebetür
 * zu dir mit Stufen hinauf und ein Walmdach aus Schieferziegeln mit hochgezogenen Ecken.
 * Radius X = halbe Länge, Radius Z = halbe Tiefe, Radius Y = Wandhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTeahouse(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  const L = Math.max(3, Math.min(8, c.rx));
  const Dp = Math.max(2, Math.min(6, c.rz));
  const Hw = Math.max(3, Math.min(5, c.ry));
  const floor = picker(ses.s.pattern);
  const frame = picker(ses.s.pattern2);
  const A = air();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const birch = P("minecraft:birch_planks");
  const paper = P("minecraft:white_stained_glass_pane");
  const tile = P("minecraft:deepslate_tiles");
  const lantern = P("minecraft:lantern", { hanging: true });
  const mat = ses.s.pattern[0]?.id ?? "minecraft:oak_planks";
  let stairId = mat.endsWith("_planks") ? mat.replace(/_planks$/, "_stairs") : stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:oak_stairs";
  }
  const stairDir = STAIR_DIRS.find(([a, b]) => a === d.x && b === d.z)?.[2] ?? 0;
  const step = P(stairId, { weirdo_direction: stairDir, upside_down_bit: false });
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const fy = base.y + 2; // Boden auf zwei Blöcke hohen Stelzen
  const doorW = L >= 4 ? 1 : 0;
  runEdit(ses.player, { label: "Teehaus", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Stelzen (bis zum Boden verlängert)
    for (const l of [-(L + 1), 0, L + 1])
      for (const f of [-(Dp + 1), 0, Dp + 1]) {
        if (l === 0 && f === 0) continue;
        const [x, z] = at(l, f);
        let y = fy - 1;
        while (y > fy - 14 && !isSolidId(es.id(x, y, z) ?? "minecraft:air")) es.set(x, y--, z, frame());
      }
    // Boden mit Veranda
    for (let l = -(L + 1); l <= L + 1; l++) for (let f = -(Dp + 1); f <= Dp + 1; f++) put(l, f, fy, floor());
    yield;
    // Wände: Pfosten an den Ecken und alle 2 Blöcke, dazwischen Birkenholz unten, Papier darüber, oben ein Balken
    for (let l = -L; l <= L; l++)
      for (let f = -Dp; f <= Dp; f++) {
        const edge = Math.abs(l) === L || Math.abs(f) === Dp;
        const post = edge && (Math.abs(l) === L ? (f + Dp) % 2 === 0 : (l + L) % 2 === 0);
        for (let y = fy + 1; y <= fy + Hw; y++) {
          let b = A;
          if (edge) {
            if (post || y === fy + Hw) b = frame();
            else if (f === Dp && Math.abs(l) <= doorW && y <= fy + 2) b = A; // Schiebetür offen
            else b = y === fy + 1 ? birch : paper;
          }
          if (f === Dp && Math.abs(l) <= doorW && y <= fy + 2) b = A;
          put(l, f, y, b);
        }
      }
    put(0, 0, fy + Hw, lantern);
    yield;
    // Stufen hinauf zur Veranda
    for (let l = -doorW; l <= doorW; l++)
      for (let k = 0; k < 3; k++) {
        put(l, Dp + 2 + k, fy - k, step);
        put(l, Dp + 2 + k, fy - k + 1, A);
      }
    // Walmdach mit Überstand, Ecken der untersten Lage hochgezogen
    const y0 = fy + Hw + 1;
    for (let k = 0; Dp + 2 - k >= 0; k++) {
      const el = L + 2 - k;
      const ef = Dp + 2 - k;
      for (let l = -el; l <= el; l++)
        for (let f = -ef; f <= ef; f++) {
          const corner = k === 0 && Math.abs(l) === el && Math.abs(f) === ef;
          put(l, f, corner ? y0 + 1 : y0 + k, tile);
        }
      if (ef === 0) {
        // Firstenden betonen
        put(-el, 0, y0 + k + 1, frame());
        put(el, 0, y0 + k + 1, frame());
      }
      yield;
    }
  });
}

/**
 * Zen-Steingarten in die Box-Auswahl: der Boden (unterste Lage) wird zu geharktem Kies – Ringe um die Felsen,
 * sonst gerade Streifen entlang der längeren Seite (Kies und hellgrauer Trockenbeton). Einige Felsgruppen aus Stein,
 * Andesit und bemoostem Bruchstein mit Moosinseln, ringsum eine Einfassung aus Muster 1. Darüber wird frei geräumt.
 * @param {import("../core/state.js").Session} ses
 */
function buildZenGarden(ses) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für den Zen-Garten erst eine Box-Auswahl machen (Fläche und etwas Höhe für die Felsen).");
  const { min, max } = sel;
  const W = max.x - min.x + 1;
  const D = max.z - min.z + 1;
  if (Math.min(W, D) < 7) return err(ses.player, "Die Auswahl ist zu schmal – mindestens 7×7 Blöcke.");
  if (max.y - min.y < 2) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 3 Blöcke hoch (für die Felsen).");
  const rim = picker(ses.s.pattern);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const G1 = P("minecraft:gravel");
  const G2 = P("minecraft:light_gray_concrete_powder");
  const A = air();
  const ROCK = ["minecraft:stone", "minecraft:andesite", "minecraft:mossy_cobblestone", "minecraft:stone"];
  const alongX = W >= D;
  // Felsgruppen gleichmäßig verteilt (etwa eine je 60 Blöcke Fläche, 1–5 Stück)
  const nRocks = Math.max(1, Math.min(5, Math.round((W * D) / 60)));
  /** @type {{x:number, z:number, r:number}[]} */
  const rocks = [];
  for (let i = 0; i < nRocks; i++) {
    const t = (i + 0.5) / nRocks;
    const u = alongX ? min.x + 2 + t * (W - 5) : min.x + W / 2 + (i % 2 ? 1 : -1) * (W / 5);
    const v2 = alongX ? min.z + D / 2 + (i % 2 ? 1 : -1) * (D / 5) : min.z + 2 + t * (D - 5);
    rocks.push({ x: Math.round(u), z: Math.round(v2), r: 1 + (i % 2) });
  }
  const h = (/** @type {number} */ x, /** @type {number} */ z) => {
    let v = (x * 73856093) ^ (z * 19349663);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  runEdit(ses.player, { label: "Zen-Garten", symmetry: true, region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const edge = x === min.x || x === max.x || z === min.z || z === max.z;
        let near = Infinity;
        /** @type {{x:number, z:number, r:number} | undefined} */
        let rock;
        for (const r of rocks) {
          const dd = Math.hypot(x - r.x, z - r.z);
          if (dd < near) {
            near = dd;
            rock = r;
          }
        }
        for (let y = min.y + 1; y <= max.y; y++) es.set(x, y, z, A);
        if (edge) {
          es.set(x, min.y, z, rim());
          continue;
        }
        const rr = rock ? rock.r : 0;
        let b;
        if (near <= rr + 0.5) b = P(ROCK[Math.floor(h(x, z) * ROCK.length)]);
        else if (near <= rr + 1.5 && h(z, x) < 0.45) b = P("minecraft:moss_block");
        else if (near <= rr + 4.5) b = Math.floor(near - rr) % 2 ? G2 : G1; // Ringe
        else b = ((alongX ? z - min.z : x - min.x) % 2) ? G2 : G1; // gerade Streifen
        es.set(x, min.y, z, b);
        // Felsen aufbauen: in der Mitte höher
        if (near <= rr + 0.5 && rock) {
          const top = Math.min(max.y, min.y + 1 + rr - Math.round(near) + (near < 0.5 ? 1 : 0));
          for (let y = min.y + 1; y <= top; y++) es.set(x, y, z, P(ROCK[Math.floor(h(x + y, z) * ROCK.length)]));
        } else if (b.type.id === "minecraft:moss_block" && h(x + 7, z) < 0.4) es.set(x, min.y + 1, z, P(h(x, z + 3) < 0.5 ? "minecraft:fern" : "minecraft:moss_carpet"));
      }
      yield;
    }
  });
}

/**
 * Japanische Brücke (Taikobashi): 1. Benutzen = Punkt A (ein Ufer), 2. Benutzen = Punkt B (anderes Ufer). Eine hoch
 * gewölbte Holzbrücke aus Muster 1 entlang der Hauptrichtung; der Belag steigt wie ein Bogen an und fällt wieder ab
 * (höchstens 1 Block pro Schritt, Treppenstufen machen ihn begehbar). Darunter bleibt der Bogen frei. Rotes Geländer
 * (Karmesin-Zaun) an beiden Seiten mit höheren Pfosten an den Enden. Breite = 2 × Radius X + 1, Radius Y = Bogenhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildJapaneseBridge(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  if (!ses.shapeA) {
    ses.shapeA = p;
    return msg(ses.player, "Japanische Brücke: erstes Ufer (Punkt A) gesetzt – jetzt auf das andere Ufer (Punkt B) zielen und benutzen.");
  }
  const A = ses.shapeA;
  ses.shapeA = undefined;
  const ddx = p.x - A.x;
  const ddz = p.z - A.z;
  const [sx, sz] = Math.abs(ddx) >= Math.abs(ddz) ? [Math.sign(ddx) || 1, 0] : [0, Math.sign(ddz) || 1];
  const L = Math.abs(sx ? ddx : ddz);
  if (L < 6) return err(ses.player, "Die Ufer liegen zu nah beieinander – mindestens 7 Blöcke.");
  const W = Math.max(1, Math.min(3, c.rx));
  // Steigung höchstens 1 pro Block: Hm · π / L ≤ 1
  const Hm = Math.max(2, Math.min(c.ry, Math.floor(L / Math.PI)));
  const base = Math.max(A.y, p.y) - 1;
  const top = (/** @type {number} */ u) => base + Math.round(Hm * Math.sin((Math.PI * u) / L));
  const deck = picker(ses.s.pattern);
  const mat = ses.s.pattern[0]?.id ?? "minecraft:oak_planks";
  let stairId = mat.endsWith("_planks") ? mat.replace(/_planks$/, "_stairs") : stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:oak_stairs";
  }
  const stair = (/** @type {number} */ dx, /** @type {number} */ dz) => {
    const dir = STAIR_DIRS.find(([a, b]) => a === dx && b === dz)?.[2] ?? 0;
    try {
      return BlockPermutation.resolve(stairId, { weirdo_direction: dir, upside_down_bit: false });
    } catch {
      return BlockPermutation.resolve(stairId);
    }
  };
  /** @type {BlockPermutation} */
  let fence;
  try {
    fence = BlockPermutation.resolve("minecraft:crimson_fence");
  } catch {
    fence = BlockPermutation.resolve("minecraft:oak_fence");
  }
  const Air = air();
  runEdit(ses.player, { label: "Japanische Brücke", symmetry: true }, function* (es) {
    for (let u = 0; u <= L; u++) {
      const y = top(u);
      const up = u < L && top(u + 1) > y; // nächster Block höher → Stufe Richtung B
      const down = u > 0 && top(u - 1) > y; // vorheriger Block höher → Stufe Richtung A
      for (let w = -W; w <= W; w++) {
        const x = A.x + sx * u - sz * w;
        const z = A.z + sz * u + sx * w;
        // Belag zwei Blöcke dick, an den Enden bis zum Boden
        es.set(x, y, z, deck());
        if (y - 1 > base || u === 0 || u === L) es.set(x, y - 1, z, deck());
        if (u === 0 || u === L) {
          let g = y - 2;
          while (g > y - 12 && !isSolidId(es.id(x, g, z) ?? "minecraft:air")) es.set(x, g--, z, deck());
        }
        if (Math.abs(w) === W) {
          // Geländer; an den Enden höhere Pfosten
          es.set(x, y + 1, z, fence);
          if (u === 0 || u === L) es.set(x, y + 2, z, fence);
        } else {
          let b = Air;
          if (up) b = stair(sx, sz);
          else if (down) b = stair(-sx, -sz);
          es.set(x, y + 1, z, b);
          es.set(x, y + 2, z, Air);
        }
      }
      yield;
    }
  });
}

/**
 * Tsukubai (japanisches Steinbecken): auf den Boden zielen. Ein flaches Steinbecken aus Muster 1 mit Wasser in der
 * Mitte, zwei bemooste Seitensteine, dahinter ein Bambuspfosten mit Rohr, das über das Becken ragt, ringsum Kies,
 * Moos mit Farnen und eine Reihe Trittsteine zu dir hin.
 * @param {import("../core/state.js").Session} ses
 */
function buildTsukubai(ses) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const g = base.y - 1;
  const d = cardinal(ses.player.getViewDirection(), true);
  const stone = picker(ses.s.pattern);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich, f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const axis = d.x !== 0 ? "x" : "z";
  runEdit(ses.player, { label: "Tsukubai", symmetry: true }, function* (es) {
    const put = (/** @type {number} */ l, /** @type {number} */ f, /** @type {number} */ y, /** @type {BlockPermutation} */ b) => {
      const [x, z] = at(l, f);
      es.set(x, y, z, b);
    };
    // Kiesbett ringsum
    for (let l = -3; l <= 3; l++) for (let f = -4; f <= 3; f++) if (Math.hypot(l, f + 0.5) <= 3.6) put(l, f, g, P("minecraft:gravel"));
    // Becken 3×3 mit Wasser in der Mitte
    for (let l = -1; l <= 1; l++)
      for (let f = -1; f <= 1; f++) {
        put(l, f, g, stone());
        put(l, f, base.y, l === 0 && f === 0 ? P("minecraft:water") : stone());
      }
    // bemooste Seitensteine
    put(-2, 0, base.y, P("minecraft:mossy_cobblestone"));
    put(2, 0, base.y, P("minecraft:mossy_cobblestone"));
    // Moos mit Farnen hinten seitlich
    for (const l of [-2, 2]) {
      put(l, -2, g, P("minecraft:moss_block"));
      put(l, -2, base.y, P("minecraft:fern"));
    }
    yield;
    // Bambuspfosten hinter dem Becken, Rohr ragt über den Beckenrand
    for (let y = 0; y < 3; y++) put(0, -3, base.y + y, P("minecraft:bamboo_block", { pillar_axis: "y" }));
    put(0, -2, base.y + 2, P("minecraft:bamboo_block", { pillar_axis: axis }));
    put(0, -1, base.y + 2, P("minecraft:bamboo_block", { pillar_axis: axis }));
    // Trittsteine zu dir hin (bündig im Boden)
    for (const [l, f] of [[0, 3], [1, 5], [0, 7]]) put(l, f, g, stone());
  });
}

/**
 * Gartenlaterne: kleine japanische Steinlaterne – Sockel, Schaft, Lichtkammer mit Laterne,
 * breites Dach mit hochgezogenen Ecken und Knauf. Höhe des Schafts aus „Höhe“.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildGardenLantern(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const P = Math.max(1, Math.min(6, c.ry - 1)); // Schafthöhe
  const stone = picker(ses.s.pattern);
  const A = air();
  /** @type {BlockPermutation} */
  let light;
  try {
    light = BlockPermutation.resolve("minecraft:lantern", { hanging: false });
  } catch {
    light = BlockPermutation.resolve("minecraft:lantern");
  }
  runEdit(ses.player, { label: "Gartenlaterne", symmetry: true }, function* (es) {
    lanternAt(es, base.x, base.y, base.z, P, stone, light, A);
  });
}

/**
 * Steinlaterne an eine Stelle setzen (Sockel auf Höhe y0).
 * @param {import("../core/edit.js").EditSession} es
 * @param {number} x @param {number} y0 @param {number} z
 * @param {number} P Schafthöhe
 * @param {() => BlockPermutation} stone
 * @param {BlockPermutation} light
 * @param {BlockPermutation} A
 */
function lanternAt(es, x, y0, z, P, stone, light, A) {
  // Sockel 3×3
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) es.set(x + dx, y0, z + dz, stone());
  // Schaft
  for (let y = 1; y <= P; y++) es.set(x, y0 + y, z, stone());
  // Auflageplatte 3×3
  const yp = y0 + P + 1;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) es.set(x + dx, yp, z + dz, stone());
  // Lichtkammer: Eckpfosten, offene Seiten, Laterne in der Mitte
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const corner = dx !== 0 && dz !== 0;
      es.set(x + dx, yp + 1, z + dz, dx === 0 && dz === 0 ? light : corner ? stone() : A);
    }
  // Dach 5×5 ohne Ecken, Ecken eine Lage höher (geschwungen)
  const yr = yp + 2;
  for (let dx = -2; dx <= 2; dx++)
    for (let dz = -2; dz <= 2; dz++) {
      const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
      es.set(x + dx, corner ? yr + 1 : yr, z + dz, stone());
    }
  // obere Dachlage 3×3 und Knauf
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) es.set(x + dx, yr + 1, z + dz, stone());
  es.set(x, yr + 2, z, stone());
}

/**
 * Torii-Tor: zwei Säulen, unterer Querbalken (ragt über die Säulen hinaus), Mittelstütze und
 * oberer Balken mit hochgezogenen Enden. Säulen/Balken aus Muster 1, oberer Balken aus Muster 2.
 * Das Tor steht quer zur Blickrichtung, sodass du hindurchgehst.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTorii(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const W = Math.max(2, c.rx); // Säulen bei ±W
  const H = Math.max(4, 2 * c.ry); // Säulenhöhe
  const post = picker(ses.s.pattern);
  const top = picker(ses.s.pattern2);
  const d = cardinal(ses.player.getViewDirection(), true);
  const sx = -d.z;
  const sz = d.x;
  runEdit(ses.player, { label: "Torii-Tor", symmetry: true }, function* (es) {
    const set = (/** @type {number} */ l, /** @type {number} */ y, /** @type {() => BlockPermutation} */ p) => es.set(base.x + sx * l, base.y + y, base.z + sz * l, p());
    // Säulen
    for (const l of [-W, W]) for (let y = 0; y < H; y++) set(l, y, post);
    yield;
    // unterer Querbalken (Nuki) ragt je 1 Block über die Säulen hinaus
    for (let l = -W - 1; l <= W + 1; l++) set(l, H - 2, post);
    // Mittelstütze zwischen den Balken
    set(0, H - 1, post);
    // oberer Balken (Kasagi): gerade Mitte, Enden geschwungen nach oben
    for (let l = -W - 1; l <= W + 1; l++) set(l, H, top);
    for (const s of [-1, 1]) {
      set(s * (W + 1), H + 1, top);
      set(s * (W + 2), H + 1, top);
    }
  });
}

/**
 * Marktstände: eine Reihe kleiner Stände quer vor dir. Jeder Stand hat vier Zaunpfosten, eine Theke aus Muster 1 auf
 * deiner Seite und ein gestreiftes Stoffdach aus Wolle (jeder Stand in einer anderen Farbe mit Weiß), das nach vorn
 * übersteht. Radius X = Anzahl Stände.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildMarket(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const n = Math.max(1, Math.min(8, c.rx));
  const counter = picker(ses.s.pattern);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const fence = P("minecraft:oak_fence");
  const white = P("minecraft:white_wool");
  const COLORS = ["red", "blue", "yellow", "green", "orange", "purple", "light_blue", "lime"];
  const A = air();
  const d = cardinal(ses.player.getViewDirection(), true);
  const sx = -d.z;
  const sz = d.x;
  // f > 0 = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const total = n * 4 - 1;
  const l0 = -Math.floor(total / 2);
  runEdit(ses.player, { label: "Marktstände", symmetry: true }, function* (es) {
    for (let k = 0; k < n; k++) {
      const a = l0 + k * 4;
      const color = P(`minecraft:${COLORS[k % COLORS.length]}_wool`);
      for (let l = a; l <= a + 2; l++) {
        for (let f = -1; f <= 1; f++) {
          const [x, z] = at(l, f);
          const post = (l === a || l === a + 2) && (f === -1 || f === 1);
          for (let y = 1; y <= 2; y++) es.set(x, base.y + y, z, post ? fence : A);
          if (!post && f === 1) es.set(x, base.y + 1, z, counter()); // Theke vorn
        }
        // gestreiftes Dach mit Überstand nach vorn
        for (let f = -1; f <= 2; f++) {
          const [x, z] = at(l, f);
          es.set(x, base.y + 3, z, (l - a) % 2 === 0 ? color : white);
        }
      }
      yield;
    }
  });
}

/**
 * Burggraben in der Box-Auswahl: am Rand ein Uferstreifen, dahinter ringsum ein Wassergraben (3 tief), auf der
 * Innenseite eine Mauer aus Muster 1 bis unter die Oberkante mit Zinnen. Auf deiner Seite führt eine Brücke aus
 * Muster 2 über den Graben zu einem Tor in der Mauer. Das Innere bleibt unverändert. Radius X = Breite des Grabens.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildMoat(ses, c) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für den Burggraben erst eine Box-Auswahl um die Burg machen (vom Grund bis zur Mauerhöhe).");
  const { min, max } = sel;
  const W = Math.max(1, Math.min(5, c.rx));
  const sx = max.x - min.x + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 2 * (W + 2) + 3 || max.y - min.y < 7) return err(ses.player, "Die Auswahl ist zu klein für Graben und Mauer.");
  const ground = min.y + 3;
  const wall = picker(ses.s.pattern);
  const bridge = picker(ses.s.pattern2);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const Wt = P("minecraft:water");
  const A = air();
  const d = cardinal(ses.player.getViewDirection(), true);
  // Torseite: die Seite der Auswahl, die dem Spieler zugewandt ist
  const gateEdge = d.x > 0 ? "x0" : d.x < 0 ? "x1" : d.z > 0 ? "z0" : "z1";
  const cxm = Math.round((min.x + max.x) / 2);
  const czm = Math.round((min.z + max.z) / 2);
  runEdit(ses.player, { label: "Burggraben", symmetry: true, region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const dist = Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
        if (dist > W + 1) continue;
        const edgeDist = { x0: x - min.x, x1: max.x - x, z0: z - min.z, z1: max.z - z }[gateEdge];
        const lateral = gateEdge[0] === "x" ? Math.abs(z - czm) : Math.abs(x - cxm);
        const gate = lateral <= 1 && edgeDist === dist;
        for (let y = min.y; y <= max.y; y++) {
          let b = null;
          if (dist === 0) b = y < ground ? P("minecraft:dirt") : y === ground ? P("minecraft:grass_block") : A; // Ufer
          else if (dist <= W) {
            if (y === min.y) b = wall();
            else if (y <= ground) b = gate && y === ground ? bridge() : Wt;
            else b = A;
          } else {
            // Mauer mit Zinnen
            if (y <= ground) b = wall();
            else if (y < max.y) b = gate && y <= ground + 3 ? A : wall();
            else b = (x + z) % 2 === 0 ? wall() : A;
          }
          if (b) es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Steinerne Bogenbrücke: 1. Benutzen = Punkt A (ein Ufer), 2. Benutzen = Punkt B (anderes Ufer). Entlang der
 * Hauptrichtung ein massiver Brückenkörper aus Muster 1 vom Grund (auch unter Wasser) bis zur Fahrbahn, mit mehreren
 * runden Bögen (etwa alle 8 Blöcke einer) und einer Brüstung an beiden Seiten. Breite = 2 × Radius X + 1.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildStoneBridge(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  if (!ses.shapeA) {
    ses.shapeA = p;
    return msg(ses.player, "Steinbrücke: erstes Ufer (Punkt A) gesetzt – jetzt auf das andere Ufer (Punkt B) zielen und benutzen.");
  }
  const A = ses.shapeA;
  ses.shapeA = undefined;
  const ddx = p.x - A.x;
  const ddz = p.z - A.z;
  const [sx, sz] = Math.abs(ddx) >= Math.abs(ddz) ? [Math.sign(ddx) || 1, 0] : [0, Math.sign(ddz) || 1];
  const L = Math.abs(sx ? ddx : ddz);
  if (L < 6) return err(ses.player, "Die Ufer liegen zu nah beieinander – mindestens 7 Blöcke.");
  const W = Math.max(1, Math.min(4, c.rx));
  const n = Math.max(1, Math.round(L / 8));
  const span = L / n;
  const r = Math.max(1, (span - 2) / 2);
  const y0 = Math.max(A.y, p.y);
  const yBase = y0 - 2 - r;
  const stone = picker(ses.s.pattern);
  runEdit(ses.player, { label: "Steinbrücke", symmetry: true }, function* (es) {
    for (let u = 0; u <= L; u++) {
      const k = Math.min(n - 1, Math.floor(u / span));
      const uc = k * span + span / 2;
      const inArch = (/** @type {number} */ y) => (u - uc) ** 2 / (r * r) + (y - yBase) ** 2 / (r * r) < 1 || (Math.abs(u - uc) < r && y < yBase);
      for (let w = -W; w <= W; w++) {
        const x = A.x + sx * u - sz * w;
        const z = A.z + sz * u + sx * w;
        let g = y0 - 1;
        while (g > y0 - 40 && !isSolidId(es.id(x, g, z) ?? "minecraft:air")) g--;
        for (let y = g + 1; y <= y0; y++) if (!inArch(y)) es.set(x, y, z, stone());
        if (Math.abs(w) === W) es.set(x, y0 + 1, z, stone()); // Brüstung
      }
      yield;
    }
  });
}

/**
 * Dorfplatz: auf den Boden zielen. Ein runder, gepflasterter Platz (Muster 1 mit Ringen aus Muster 2), in der Mitte
 * ein kleiner Brunnen mit Wasser, am Rand Bänke aus Treppenblöcken, die zur Mitte schauen, und vier Laternen.
 * Über dem Platz wird Platz geschaffen. Radius X = Radius des Platzes.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildPlaza(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const g = t.hit ? t.pos.y : t.pos.y - 1;
  const cx = t.pos.x;
  const cz = t.pos.z;
  const R = Math.max(5, c.rx);
  const pave = picker(ses.s.pattern);
  const accent = picker(ses.s.pattern2);
  const A = air();
  const W = BlockPermutation.resolve("minecraft:water");
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const fence = P("minecraft:dark_oak_fence");
  const lantern = P("minecraft:lantern");
  const mat = ses.s.pattern2[0]?.id ?? "minecraft:oak_planks";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:oak_stairs";
  }
  /** Bank-Stufe, deren Lehne außen ist (steigt nach außen an). @param {number} dx @param {number} dz */
  const bench = (dx, dz) => P(stairId, { weirdo_direction: STAIR_DIRS.find(([a, b]) => a === dx && b === dz)?.[2] ?? 0, upside_down_bit: false });
  runEdit(ses.player, { label: "Dorfplatz", symmetry: true }, function* (es) {
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > R + 0.5) continue;
        const x = cx + dx;
        const z = cz + dz;
        for (let y = g + 1; y <= g + 4; y++) es.set(x, y, z, A);
        es.set(x, g - 1, z, pave());
        const ringAccent = Math.round(d) % 3 === 0 && d > 3;
        if (d <= 1.5) {
          es.set(x, g, z, W); // Brunnenbecken
          es.set(x, g - 1, z, pave());
        } else if (d <= 2.5) {
          es.set(x, g, z, accent());
          es.set(x, g + 1, z, accent()); // Brunnenrand
        } else es.set(x, g, z, ringAccent ? accent() : pave());
      }
    yield;
    // Bänke an den vier Seiten (3 lang), Lehne außen
    const rb = R - 1;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      for (let k = -1; k <= 1; k++) {
        const x = cx + ox * rb + (oz ? k : 0);
        const z = cz + oz * rb + (ox ? k : 0);
        es.set(x, g + 1, z, bench(ox, oz));
      }
    // Laternen an den Diagonalen
    const rl = Math.round((R - 1) / Math.SQRT2);
    for (const [ox, oz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = cx + ox * rl;
      const z = cz + oz * rl;
      es.set(x, g + 1, z, fence);
      es.set(x, g + 2, z, fence);
      es.set(x, g + 3, z, lantern);
    }
  });
}

/**
 * Hängende Gärten: ein gestufter Bau aus Muster 1 – jede Stufe zwei Blöcke schmaler –, auf jeder Terrasse ein Beet
 * aus Gras mit Blumen, Farn und Azaleen, an den Kanten hängen Ranken aus Azaleenblättern herab, oben ein kleiner
 * Baum. Radius X = halbe Breite unten, Radius Y = Anzahl Stufen.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildGardens(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(6, c.rx);
  const n = Math.max(2, Math.min(c.ry, Math.floor((R - 2) / 2)));
  const th = 3;
  const wall = picker(ses.s.pattern);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => BlockPermutation.resolve(id, st);
  const grass = P("minecraft:grass_block");
  const leaves = P("minecraft:azalea_leaves", { persistent_bit: true });
  const PLANTS = ["minecraft:poppy", "minecraft:dandelion", "minecraft:azure_bluet", "minecraft:fern", "minecraft:azalea", "minecraft:flowering_azalea", "minecraft:short_grass"];
  runEdit(ses.player, { label: "Hängende Gärten", symmetry: true }, function* (es) {
    for (let k = 0; k < n; k++) {
      const r = R - 2 * k;
      const yTop = base.y + (k + 1) * th - 1;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          const m = Math.max(Math.abs(dx), Math.abs(dz));
          const x = base.x + dx;
          const z = base.z + dz;
          for (let y = base.y + k * th; y < yTop; y++) es.set(x, y, z, wall());
          // Beet auf der Terrasse (Ring, den die nächste Stufe frei lässt), sonst Mauer
          const ring = k === n - 1 || m > r - 2;
          es.set(x, yTop, z, ring ? grass : wall());
          if (ring && hashAt(dx, k, dz) < 0.4) es.set(x, yTop + 1, z, P(PLANTS[Math.floor(hashAt(dz, k, dx) * PLANTS.length)]));
          // Ranken außen an der Kante
          if (m === r && (dx + dz) % 2 === 0) {
            const ox = Math.abs(dx) === r ? Math.sign(dx) : 0;
            const oz = Math.abs(dz) === r && !ox ? Math.sign(dz) : 0;
            const len = 1 + Math.floor(hashAt(dx, dz, k + 7) * 2);
            for (let i = 0; i < len; i++) es.set(x + ox, yTop - i, z + oz, leaves);
          }
        }
      yield;
    }
    // kleiner Baum auf der obersten Terrasse
    const yT = base.y + n * th;
    for (let y = 0; y < 3; y++) es.set(base.x, yT + y, base.z, P("minecraft:oak_log"));
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let y = 2; y <= 3; y++) if (dx || dz || y === 3) es.set(base.x + dx, yT + y, base.z + dz, leaves);
  });
}

/**
 * Bootshaus: vom Ufer aus aufs Wasser schauen und auf die Uferkante zielen. Das Haus ragt in Blickrichtung übers
 * Wasser: Boden aus Muster 1 mit offener Bootsrinne in der Mitte (dort ist das Wasser frei), Laufstege an den Seiten,
 * Pfähle aus Muster 2 bis zum Grund, Wände aus Muster 1 mit Tür zum Ufer, ein offenes Tor zur Wasserseite und ein
 * Satteldach aus Muster 2. Radius X = halbe Breite, Radius Z = Länge, Radius Y = Wandhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildBoathouse(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const L = Math.max(3, c.rx);
  const Dp = Math.max(4, 2 * c.rz + 1) - 1;
  const Hw = Math.max(3, c.ry);
  const wall = picker(ses.s.pattern);
  const wood = picker(ses.s.pattern2);
  const A = air();
  const d = cardinal(ses.player.getViewDirection(), true);
  const sx = -d.z;
  const sz = d.x;
  // f = in Blickrichtung (aufs Wasser hinaus)
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l + d.x * f, base.z + sz * l + d.z * f];
  const y0 = base.y;
  runEdit(ses.player, { label: "Bootshaus", symmetry: true }, function* (es) {
    for (let l = -L; l <= L; l++)
      for (let f = 0; f <= Dp; f++) {
        const [x, z] = at(l, f);
        const slip = f >= 1 && Math.abs(l) <= L - 2;
        const sideWall = Math.abs(l) === L;
        const backWall = f === 0;
        const front = f === Dp;
        // Boden mit Bootsrinne
        es.set(x, y0, z, slip ? A : wall());
        for (let y = 1; y <= Hw; y++) {
          let b = A;
          if (sideWall || backWall) b = wall();
          if (backWall && l === -(L - 1) && y <= 2) b = A; // Tür zum Ufer
          if (front && Math.abs(l) <= L - 2 && y <= Hw - 1) b = A; // Tor zur Wasserseite
          else if (front && !sideWall) b = wall();
          if ((sideWall && (f % 3 === 0 || f === Dp)) || (backWall && sideWall)) b = wood(); // Fachwerk-Pfosten
          es.set(x, y0 + y, z, b);
        }
        // Pfähle unter den Seitenwänden bis zum Grund
        if (sideWall && (f % 3 === 0 || f === Dp)) {
          let g = y0 - 1;
          while (g > y0 - 32 && !isSolidId(es.id(x, g, z) ?? "minecraft:air")) g--;
          for (let y = g + 1; y < y0; y++) es.set(x, y, z, wood());
        }
      }
    yield;
    // Satteldach entlang der Blickrichtung
    for (let k = 0; k <= L + 1; k++) {
      const y = y0 + Hw + 1 + k;
      for (let f = -1; f <= Dp + 1; f++)
        for (let l = -L - 1; l <= L + 1; l++) {
          const [x, z] = at(l, f);
          if (Math.abs(l) === L + 1 - k) es.set(x, y, z, wood());
          else if (Math.abs(l) < L + 1 - k && (f === 0 || f === Dp) && Math.abs(l) <= L) es.set(x, y, z, wall()); // Giebel
          else if (Math.abs(l) < L + 1 - k) es.set(x, y, z, A);
        }
      yield;
    }
  });
}

/**
 * Steinkreis (Henge): ein Ring aus großen, stehenden Steinen (Muster 1), oben mit Decksteinen verbunden, und ein
 * Mittelstein. Radius X = Radius des Rings, Höhe der Steine = 2 × Radius Y + 1, Anzahl Steine = 2 × Ecken-Regler.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildHenge(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(4, c.rx);
  const H = Math.max(3, 2 * c.ry + 1);
  const n = Math.max(6, Math.min(24, (c.sides ?? 6) * 2));
  const stone = picker(ses.s.pattern);
  runEdit(ses.player, { label: "Steinkreis", symmetry: true }, function* (es) {
    for (let k = 0; k < n; k++) {
      const a = (k * 2 * Math.PI) / n;
      const cx = Math.round(Math.cos(a) * R);
      const cz = Math.round(Math.sin(a) * R);
      const tx = Math.round(Math.cos(a) * R - Math.sin(a));
      const tz = Math.round(Math.sin(a) * R + Math.cos(a));
      for (let y = 0; y < H; y++) {
        es.set(base.x + cx, base.y + y, base.z + cz, stone());
        es.set(base.x + tx, base.y + y, base.z + tz, stone());
      }
      // Deckstein zum nächsten Stein
      const b = ((k + 1) * 2 * Math.PI) / n;
      for (let s = 0; s <= 1.0001; s += 0.05) {
        const ang = a + (b - a) * s;
        es.set(base.x + Math.round(Math.cos(ang) * R), base.y + H, base.z + Math.round(Math.sin(ang) * R), stone());
      }
      yield;
    }
    // Mittelstein
    for (let y = 0; y < Math.max(2, Math.round(H * 0.6)); y++) es.set(base.x, base.y + y, base.z, stone());
  });
}

/**
 * Brunnenhaus: kleines Fachwerkhaus – Wände aus Muster 1, Eckpfosten und umlaufender Balken aus Muster 2, Tür zu dir,
 * Fenster an den Seiten, Satteldach aus Muster 2 mit Überstand und auf dem First ein Dachreiter (Türmchen mit Glocke
 * und Spitze). Radius X / Z = halbe Breite / Tiefe, Radius Y = Wandhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWellhouse(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const d = cardinal(ses.player.getViewDirection(), true);
  // Länge quer zur Blickrichtung, Tiefe in Blickrichtung
  const L = Math.max(3, c.rx);
  const Dp = Math.max(2, c.rz);
  const Hw = Math.max(3, c.ry);
  const wall = picker(ses.s.pattern);
  const timber = picker(ses.s.pattern2);
  const A = air();
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const pane = P("minecraft:glass_pane");
  const bell = P("minecraft:bell");
  const rod = P("minecraft:lightning_rod");
  const sx = -d.z;
  const sz = d.x;
  // l = seitlich (Länge), f = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  runEdit(ses.player, { label: "Brunnenhaus", symmetry: true }, function* (es) {
    for (let l = -L; l <= L; l++)
      for (let f = -Dp; f <= Dp; f++) {
        const [x, z] = at(l, f);
        const edge = Math.abs(l) === L || Math.abs(f) === Dp;
        const corner = Math.abs(l) === L && Math.abs(f) === Dp;
        for (let y = 0; y <= Hw; y++) {
          let b = A;
          if (y === 0) b = wall();
          else if (edge) {
            if (corner || y === Hw) b = timber();
            else if (f === Dp && l === 0 && y <= 2) b = A; // Tür
            else if (Math.abs(l) === L && f === 0 && y === 2) b = pane; // Fenster an den Giebelseiten
            else if (Math.abs(f) === Dp && Math.abs(l) === Math.ceil(L / 2) && y === 2) b = pane; // Fenster vorn/hinten
            else b = wall();
          }
          es.set(x, base.y + y, z, b);
        }
      }
    yield;
    // Satteldach (First quer zur Blickrichtung) mit Giebelwänden
    const half = Dp + 1;
    for (let k = 0; k <= half; k++) {
      const y = base.y + Hw + 1 + k;
      for (let l = -L - 1; l <= L + 1; l++)
        for (let f = -half; f <= half; f++) {
          const [x, z] = at(l, f);
          if (Math.abs(f) === half - k) es.set(x, y, z, timber());
          else if (Math.abs(f) < half - k && Math.abs(l) === L) es.set(x, y, z, wall());
          else if (Math.abs(f) < half - k && Math.abs(l) < L) es.set(x, y, z, A);
        }
      yield;
    }
    // Dachreiter auf dem First: vier Pfosten, Glocke, Haube und Spitze
    const ridge = base.y + Hw + 1 + half;
    for (const [l, f] of [[-1, -1], [-1, 1], [1, -1], [1, 1]])
      for (let y = 1; y <= 2; y++) {
        const [x, z] = at(l, f);
        es.set(x, ridge + y, z, timber());
      }
    es.set(base.x, ridge + 1, base.z, bell);
    for (let l = -1; l <= 1; l++)
      for (let f = -1; f <= 1; f++) {
        const [x, z] = at(l, f);
        es.set(x, ridge + 3, z, timber());
      }
    es.set(base.x, ridge + 4, base.z, rod);
  });
}

/**
 * Turmruine: runder Turm aus Muster 1, dessen Mauerkrone unregelmäßig abgebrochen ist, mit Löchern in der Wand,
 * Moos zwischen den Steinen und Schutt (Bruchstein, bemooster Bruchstein) innen und rund um den Fuß.
 * Radius X = Radius, Radius Y = ursprüngliche Höhe (2 × Radius Y + 1).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildRuin(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const H = Math.max(6, 2 * c.ry + 1);
  const wall = picker(ses.s.pattern);
  const A = air();
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const moss = P("minecraft:mossy_cobblestone");
  const cobble = P("minecraft:cobblestone");
  const seed = (base.x * 7 + base.z * 13) | 0;
  runEdit(ses.player, { label: "Turmruine", symmetry: true }, function* (es) {
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const dd = Math.hypot(dx, dz);
        if (dd > R + 0.5) continue;
        const x = base.x + dx;
        const z = base.z + dz;
        es.set(x, base.y, z, wall());
        if (dd <= R - 0.5) continue;
        // abgebrochene Krone: Höhe je nach Winkel, eine große Bresche auf einer Seite
        const a = Math.atan2(dz, dx);
        const wave = 0.5 + 0.5 * Math.sin(a * 3 + seed) * Math.cos(a * 2 - seed * 0.5);
        const top = Math.max(1, Math.round(H * (0.35 + 0.65 * wave)) - Math.floor(hashAt(dx, dz, seed) * 3));
        for (let y = 1; y < top; y++) {
          const hole = y > 2 && hashAt(dx, y, dz + seed) < 0.1;
          es.set(x, base.y + y, z, hole ? A : hashAt(dz, y, dx + seed) < 0.25 ? moss : wall());
        }
      }
    yield;
    // Schutt innen und rund um den Fuß
    for (let dx = -R - 3; dx <= R + 3; dx++)
      for (let dz = -R - 3; dz <= R + 3; dz++) {
        const dd = Math.hypot(dx, dz);
        if (Math.abs(dd - R) < 0.6 || dd > R + 3.5) continue;
        const r = hashAt(dx, 77, dz + seed);
        if (r > (dd < R ? 0.35 : 0.25)) continue;
        const x = base.x + dx;
        const z = base.z + dz;
        const y = dd < R ? base.y + 1 : base.y;
        es.set(x, y, z, r < 0.1 ? moss : cobble);
      }
  });
}

/**
 * Zugbrücke: ein Mauerstück (Muster 1) mit Zinnen und rundem Tor, davor (zu dir hin) ein Graben mit Wasser und eine
 * hochgeklappte Brücke aus Muster 2, die an zwei Ketten von der Mauerkrone hängt. Auf das Blickziel am Boden zielen.
 * Radius X = halbe Breite der Mauer, Radius Y = Höhe (2 × Radius Y + 1).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildDrawbridge(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const H = Math.max(6, 2 * c.ry + 1);
  const a = Math.max(1, Math.round(R / 3));
  const h = a + 2;
  const Mw = 2 * a + 2; // Breite des Grabens = Länge der Brücke
  const wall = picker(ses.s.pattern);
  const plank = picker(ses.s.pattern2);
  const A = air();
  const W = BlockPermutation.resolve("minecraft:water");
  let chain;
  try {
    chain = BlockPermutation.resolve("minecraft:chain");
  } catch {
    chain = BlockPermutation.resolve("minecraft:iron_bars");
  }
  const d = cardinal(ses.player.getViewDirection(), true);
  const sx = -d.z;
  const sz = d.x;
  // f > 0 = zum Spieler hin
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l - d.x * f, base.z + sz * l - d.z * f];
  const open = (/** @type {number} */ l, /** @type {number} */ y) => Math.abs(l) <= a && y >= 0 && (y <= h - 1 || (y - (h - 1)) ** 2 + l * l <= (a + 0.5) ** 2);
  runEdit(ses.player, { label: "Zugbrücke", symmetry: true }, function* (es) {
    // Mauer mit Tor und Zinnen
    for (let l = -R; l <= R; l++)
      for (const f of [0, -1]) {
        const [x, z] = at(l, f);
        for (let y = 0; y < H; y++) es.set(x, base.y + y, z, open(l, y) ? A : wall());
        if ((l + R) % 2 === 0) es.set(x, base.y + H, z, wall());
      }
    yield;
    // Graben mit Wasser vor der Mauer
    for (let l = -R; l <= R; l++)
      for (let f = 1; f <= Mw; f++) {
        const [x, z] = at(l, f);
        for (let y = base.y + 2; y >= base.y; y--) es.set(x, y, z, A);
        es.set(x, base.y - 1, z, W);
        es.set(x, base.y - 2, z, W);
        es.set(x, base.y - 3, z, W);
        es.set(x, base.y - 4, z, wall());
      }
    yield;
    // hochgeklappte Brücke direkt vor dem Tor, Ketten von der Mauerkrone
    for (let l = -a; l <= a; l++)
      for (let y = 0; y < Mw; y++) {
        const [x, z] = at(l, 1);
        es.set(x, base.y + y, z, plank());
      }
    for (const l of [-a, a])
      for (let y = Mw; y < H; y++) {
        const [x, z] = at(l, 1);
        es.set(x, base.y + y, z, chain);
      }
  });
}

/**
 * Gewächshaus in der Box-Auswahl: Wände und Satteldach aus Glas, Eckpfosten, Pfosten alle 3 Blöcke und Firstbalken
 * aus Muster 1, eine Tür in der Mitte einer Giebelseite. Innen ein Kiesweg entlang der Mitte und Beete mit Blumen,
 * Farn und Azaleen. Der First läuft entlang der längeren Seite.
 * @param {import("../core/state.js").Session} ses
 */
function buildGreenhouse(ses) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für das Gewächshaus erst eine Box-Auswahl machen (Grundfläche und Höhe).");
  const { min, max } = sel;
  const W = max.x - min.x + 1;
  const D = max.z - min.z + 1;
  const H = max.y - min.y + 1;
  if (Math.min(W, D) < 5) return err(ses.player, "Die Auswahl ist zu schmal – mindestens 5×5 Blöcke.");
  const alongX = W >= D;
  const short = alongX ? D : W;
  const half = Math.floor(short / 2);
  const roofH = half;
  const wallH = H - roofH - 1;
  if (wallH < 3) return err(ses.player, `Die Auswahl ist zu niedrig – für diese Breite mindestens §e${roofH + 4}§r Blöcke hoch.`);
  const frame = picker(ses.s.pattern);
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const glass = P("minecraft:glass");
  const A = air();
  const PLANTS = ["minecraft:poppy", "minecraft:dandelion", "minecraft:azure_bluet", "minecraft:fern", "minecraft:azalea", "minecraft:flowering_azalea", "minecraft:cornflower"];
  const [w0, w1] = alongX ? [min.z, max.z] : [min.x, max.x];
  const [u0, u1] = alongX ? [min.x, max.x] : [min.z, max.z];
  const mid = (w0 + w1) / 2;
  runEdit(ses.player, { label: "Gewächshaus", symmetry: true, region: { min, max } }, function* (es) {
    for (let a = u0; a <= u1; a++) {
      for (let b = w0; b <= w1; b++) {
        const x = alongX ? a : b;
        const z = alongX ? b : a;
        const dw = Math.abs(b - mid);
        const roofTop = min.y + wallH + Math.floor(half - dw);
        const side = b === w0 || b === w1;
        const end = a === u0 || a === u1;
        const post = side && ((a - u0) % 3 === 0 || a === u1); // Pfosten an den Längswänden (inkl. Ecken)
        const path = dw < 1;
        const door = end && path && a === u0;
        for (let y = min.y; y <= max.y; y++) {
          const dy = y - min.y;
          let blk = A;
          if (dy === 0) blk = path ? P("minecraft:gravel") : side || end ? frame() : P("minecraft:grass_block");
          else if (y > roofTop) blk = A;
          else if (y === roofTop) blk = dw < 1 ? frame() : glass; // Dachfläche, First aus Muster 1
          else if (side && dy <= wallH) blk = post ? frame() : glass;
          else if (end) blk = door && dy <= 2 ? A : glass; // Giebelwand
          else if (dy === 1 && !path && (a - u0) % 2 === 1) blk = P(PLANTS[Math.abs((a * 7 + b * 13) % PLANTS.length)]);
          es.set(x, y, z, blk);
        }
      }
      yield;
    }
  });
}

/**
 * Litfaßsäule: runde Säule mit Sockel und Kappe aus Muster 1, dazwischen bunte waagerechte Streifen aus Beton wie
 * Plakate. Radius X = Radius, Höhe = 2 × Radius Y + 1. Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildAdColumn(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(1, c.rx);
  const H = Math.max(4, 2 * c.ry + 1);
  const frame = picker(ses.s.pattern);
  const COLORS = ["red", "yellow", "blue", "white", "green", "orange", "light_blue", "magenta"];
  const off = Math.floor(Math.random() * COLORS.length);
  const disk = (/** @type {any} */ es, /** @type {number} */ y, /** @type {number} */ r, /** @type {() => BlockPermutation} */ b) => {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.hypot(dx, dz) <= r + 0.5) es.set(base.x + dx, y, base.z + dz, b());
  };
  runEdit(ses.player, { label: "Litfaßsäule", symmetry: true }, function* (es) {
    disk(es, base.y, R + 1, frame);
    for (let y = 1; y < H; y++) {
      const col = BlockPermutation.resolve(`minecraft:${COLORS[(Math.floor((y - 1) / 2) + off) % COLORS.length]}_concrete`);
      disk(es, base.y + y, R, () => col);
    }
    yield;
    disk(es, base.y + H, R + 1, frame);
    disk(es, base.y + H + 1, R, frame);
    es.set(base.x, base.y + H + 2, base.z, frame());
  });
}

/**
 * Sternwarte: runder, hohler Turm (Muster 1) mit Tür zu dir und Plattform oben, darauf eine Kuppel (Muster 2) mit
 * einem Spalt von unten bis zum Scheitel auf deiner Seite und einem schrägen Fernrohr aus Eisenblöcken, das durch den
 * Spalt zeigt. Innen führt eine Wendeltreppe um einen Holzpfosten hinauf zur Plattform, der Boden unten ist eine
 * Sternkarte (dunkler Grund mit hellen Sternen). Radius X = Radius, Höhe des Turms = 2 × Radius Y + 1.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildObservatory(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const H = Math.max(6, 2 * c.ry + 1);
  const wall = picker(ses.s.pattern);
  const dome = picker(ses.s.pattern2);
  const A = air();
  const iron = BlockPermutation.resolve("minecraft:iron_block");
  const d = cardinal(ses.player.getViewDirection(), true);
  const fx = -d.x; // zum Spieler
  const fz = -d.z;
  runEdit(ses.player, { label: "Sternwarte", symmetry: true }, function* (es) {
    for (let y = 0; y <= H; y++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const dd = Math.hypot(dx, dz);
          if (dd > R + 0.5) continue;
          es.set(base.x + dx, base.y + y, base.z + dz, y === 0 || y === H || dd > R - 0.5 ? wall() : A);
        }
      yield;
    }
    for (let y = 1; y <= 2; y++) es.set(base.x + fx * R, base.y + y, base.z + fz * R, A);
    // Sternkarte am Boden
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        if (Math.hypot(dx, dz) > R - 0.5) continue;
        const hh = hashAt(dx, dz, 41);
        es.set(base.x + dx, base.y, base.z + dz, BlockPermutation.resolve(hh < 0.08 ? "minecraft:yellow_concrete" : hh < 0.16 ? "minecraft:white_concrete" : Math.abs(Math.hypot(dx, dz) - (R - 1.5)) < 0.5 ? "minecraft:blue_concrete" : "minecraft:black_concrete"));
      }
    // Wendeltreppe um einen Pfosten in der Mitte bis zur Plattform
    const RING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    for (let y = 1; y < H; y++) es.set(base.x, base.y + y, base.z, BlockPermutation.resolve("minecraft:spruce_log"));
    for (let i = 0; i < H - 1; i++) {
      const [cx, cz] = RING[i % 8];
      const [nx, nz] = RING[(i + 1) % 8];
      const up = STAIR_DIRS.find(([a, b]) => a === nx - cx && b === nz - cz)?.[2] ?? 0;
      es.set(base.x + cx, base.y + 1 + i, base.z + cz, BlockPermutation.resolve("minecraft:spruce_stairs", { weirdo_direction: up, upside_down_bit: false }));
      if (i >= H - 4) es.set(base.x + cx, base.y + H, base.z + cz, A); // Öffnung in der Plattform
    }
    yield;
    // Kuppel mit Spalt auf der Spielerseite
    for (let dy = 1; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const dd = Math.hypot(Math.hypot(dx, dz), dy);
          if (dd > R + 0.5) continue;
          const lat = fx ? dz : dx; // seitlich zur Spielerrichtung
          const toward = dx * fx + dz * fz >= 0;
          const slit = lat === 0 && toward;
          es.set(base.x + dx, base.y + H + dy, base.z + dz, dd > R - 0.5 && !slit ? dome() : A);
        }
      yield;
    }
    // Fernrohr: schräg vom Boden der Kuppel zum Spalt
    for (let k = 1; k < R; k++) es.set(base.x + fx * k, base.y + H + k, base.z + fz * k, iron);
  });
}

/**
 * Stufenbrunnen: auf den Boden zielen. Ein eckiger Schacht wird in den Boden gegraben: rundherum Terrassen, die
 * Stufe um Stufe nach innen tiefer werden (Muster 1), in der Mitte jeder Seite eine Treppe aus echten
 * Treppenblöcken, und ganz unten ein Wasserbecken. Radius X = halbe Breite, Radius Y = Anzahl Stufen (Tiefe).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildStepwell(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const g = t.hit ? t.pos.y : t.pos.y - 1;
  const cx = t.pos.x;
  const cz = t.pos.z;
  const D = Math.max(2, c.ry);
  const R = Math.max(D + 1, c.rx);
  const stone = picker(ses.s.pattern);
  const A = air();
  const W = BlockPermutation.resolve("minecraft:water");
  const mat = ses.s.pattern[0]?.id ?? "minecraft:stone";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:stone_stairs";
  }
  /** Stufe, die nach außen ansteigt. @param {number} dx @param {number} dz */
  const stair = (dx, dz) => {
    const [ax, az] = Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
    return BlockPermutation.resolve(stairId, { weirdo_direction: STAIR_DIRS.find(([a, b]) => a === ax && b === az)?.[2] ?? 0, upside_down_bit: false });
  };
  runEdit(ses.player, { label: "Stufenbrunnen", symmetry: true }, function* (es) {
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        const m = Math.max(Math.abs(dx), Math.abs(dz));
        const L = Math.min(D, R - m); // wie tief diese Terrasse liegt
        const x = cx + dx;
        const z = cz + dz;
        for (let y = g + 3; y > g - L; y--) es.set(x, y, z, A);
        if (L === D) {
          // Wasserbecken: zwei tief, darunter Grund
          es.set(x, g - D, z, W);
          es.set(x, g - D - 1, z, W);
          es.set(x, g - D - 2, z, stone());
          continue;
        }
        const middle = Math.min(Math.abs(dx), Math.abs(dz)) <= 1 && m > 0;
        es.set(x, g - L, z, middle ? stair(dx, dz) : stone());
        es.set(x, g - L - 1, z, stone());
      }
      yield;
    }
  });
}

/**
 * Amphitheater in der Box-Auswahl: ovale Arena mit Sandboden in der Mitte, ringsum Sitzreihen aus echten
 * Treppenblöcken (passend zu Muster 1), die nach außen ansteigen, außen eine Mauer und an beiden Enden der langen
 * Achse ein Eingang zur Arena.
 * @param {import("../core/state.js").Session} ses
 */
function buildAmphitheater(ses) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für das Amphitheater erst eine Box-Auswahl machen (Grundfläche und Höhe).");
  const { min, max } = sel;
  const sx = max.x - min.x + 1;
  const sy = max.y - min.y + 1;
  const sz = max.z - min.z + 1;
  if (Math.min(sx, sz) < 11 || sy < 5) return err(ses.player, "Die Auswahl ist zu klein – mindestens 11×5×11 Blöcke.");
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const hx = sx / 2;
  const hz = sz / 2;
  const qa = 0.45;
  const rows = Math.max(2, Math.min(sy - 3, Math.round((1 - qa) * Math.min(hx, hz))));
  const alongX = hx >= hz;
  const wall = picker(ses.s.pattern);
  const A = air();
  const sand = BlockPermutation.resolve("minecraft:sand");
  const mat = ses.s.pattern[0]?.id ?? "minecraft:stone";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:stone_stairs";
  }
  /** Sitzstufe, die nach außen ansteigt. @param {number} dx @param {number} dz */
  const seat = (dx, dz) => {
    const [ax, az] = Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dz) || 1];
    return BlockPermutation.resolve(stairId, { weirdo_direction: STAIR_DIRS.find(([a, b]) => a === ax && b === az)?.[2] ?? 0, upside_down_bit: false });
  };
  runEdit(ses.player, { label: "Amphitheater", symmetry: true, region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const q = Math.hypot((x - cx) / hx, (z - cz) / hz);
        if (q > 1.02) continue;
        const gate = Math.abs(alongX ? z - cz : x - cx) <= 1.01;
        const outer = q > 0.92;
        const k = Math.min(rows - 1, Math.floor(((q - qa) / (1 - qa - 0.08)) * rows));
        for (let y = min.y; y <= max.y; y++) {
          const dy = y - min.y;
          let b = A;
          if (q < qa) b = dy === 0 ? sand : A; // Arena
          else if (outer) b = gate && dy >= 1 && dy <= 3 ? A : dy <= rows + 1 ? wall() : A; // Außenmauer mit Tor
          else if (gate) b = dy === 0 ? sand : A; // Eingang zur Arena
          else if (dy <= k) b = wall();
          else if (dy === k + 1) b = seat(x - cx, z - cz);
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Säulenreihe mit Gebälk: 1. Benutzen = Punkt A, 2. Benutzen = Punkt B. Entlang der Hauptrichtung alle 3 Blöcke eine
 * Säule aus Muster 1 (bis zum Boden verlängert), oben ein durchgehender Balken aus Muster 2.
 * Höhe der Säulen = 2 × Radius Y + 1, Breite des Balkens = 2 × Radius X + 1 (Säulen stehen in der Mitte).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildColonnade(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  if (!ses.shapeA) {
    ses.shapeA = p;
    return msg(ses.player, "Säulenreihe: Anfang (Punkt A) gesetzt – jetzt auf das Ende (Punkt B) zielen und benutzen.");
  }
  const A = ses.shapeA;
  ses.shapeA = undefined;
  const ddx = p.x - A.x;
  const ddz = p.z - A.z;
  const [sx, sz] = Math.abs(ddx) >= Math.abs(ddz) ? [Math.sign(ddx) || 1, 0] : [0, Math.sign(ddz) || 1];
  const L = Math.abs(sx ? ddx : ddz);
  if (L < 3) return err(ses.player, "Punkt B ist zu nah – mindestens 4 Blöcke Länge.");
  const H = Math.max(3, 2 * c.ry + 1);
  const Wb = Math.max(0, Math.min(3, c.rx));
  const col = picker(ses.s.pattern);
  const beam = picker(ses.s.pattern2);
  const y0 = Math.min(A.y, p.y);
  runEdit(ses.player, { label: "Säulenreihe", symmetry: true }, function* (es) {
    for (let u = 0; u <= L; u++) {
      const x = A.x + sx * u;
      const z = A.z + sz * u;
      if (u % 3 === 0 || u === L) {
        // Säule bis zum Boden verlängern
        let g = y0 - 1;
        while (g > y0 - 24 && !isSolidId(es.id(x, g, z) ?? "minecraft:air")) g--;
        for (let y = g + 1; y < y0 + H; y++) es.set(x, y, z, col());
      }
      for (let w = -Wb; w <= Wb; w++) es.set(x - sz * w, y0 + H, z + sx * w, beam());
      yield;
    }
  });
}

/**
 * Glockenturm (Campanile): schlanker, eckiger, hohler Turm (Muster 1) mit Tür zu dir. Oben eine Glockenstube mit
 * offenen Bögen nach allen Seiten und einer hängenden Glocke, darüber ein Pyramidendach (Muster 2) mit Überstand.
 * Radius X = halbe Breite, Höhe = 2 × Radius Y + 1 (mindestens 10).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildCampanile(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(2, c.rx);
  const H = Math.max(10, 2 * c.ry + 1);
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const A = air();
  let bell;
  try {
    bell = BlockPermutation.resolve("minecraft:bell", { attachment: "hanging" });
  } catch {
    bell = BlockPermutation.resolve("minecraft:bell");
  }
  const d = cardinal(ses.player.getViewDirection(), true);
  const floorY = H - 5; // Boden der Glockenstube
  runEdit(ses.player, { label: "Glockenturm", symmetry: true }, function* (es) {
    for (let y = 0; y < H; y++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const edge = Math.abs(dx) === R || Math.abs(dz) === R;
          const corner = Math.abs(dx) === R && Math.abs(dz) === R;
          // offene Bögen der Glockenstube: zwei Reihen, Ecken bleiben als Pfeiler stehen
          const arch = edge && !corner && (y === floorY + 1 || y === floorY + 2);
          let b = A;
          if (y === 0 || y === floorY) b = wall();
          else if (edge && !arch) b = wall();
          es.set(base.x + dx, base.y + y, base.z + dz, b);
        }
      yield;
    }
    for (let y = 1; y <= 2; y++) es.set(base.x - d.x * R, base.y + y, base.z - d.z * R, A);
    // Pyramidendach mit Überstand
    for (let k = 0; k <= R + 1; k++) {
      const r = R + 1 - k;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) es.set(base.x + dx, base.y + H + k, base.z + dz, roof());
    }
    es.set(base.x, base.y + H - 1, base.z, bell);
  });
}

/**
 * Triumphbogen: breiter Bau (Muster 1), der vor dir steht, mit großem Rundbogen in der Mitte, zwei kleineren
 * Seitenbögen und einem Aufsatz (Attika, Muster 2) obendrauf. Radius X = halbe Breite des großen Bogens,
 * Radius Y = Höhe des geraden Teils (× 2), Radius Z = halbe Tiefe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTriumph(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const a = Math.max(2, c.rx);
  const h = Math.max(2 * a, 2 * c.ry);
  const sa = Math.max(1, Math.round(a / 2));
  const cs = a + 3 + sa; // Mitte der Seitenbögen
  const W = cs + sa + 2; // halbe Gesamtbreite
  const hs = Math.max(2, Math.round(h * 0.6));
  const T = h + a + 2;
  const D = Math.max(1, c.rz);
  const body = picker(ses.s.pattern);
  const attic = picker(ses.s.pattern2);
  const A = air();
  const d = cardinal(ses.player.getViewDirection(), true);
  const sx = -d.z;
  const sz = d.x;
  /** Öffnung mit Rundbogen. @param {number} l @param {number} y @param {number} cx @param {number} hw @param {number} hh */
  const open = (l, y, cx, hw, hh) => Math.abs(l - cx) <= hw && y >= 0 && (y <= hh - 1 || (y - (hh - 1)) ** 2 + (l - cx) ** 2 <= (hw + 0.5) ** 2);
  runEdit(ses.player, { label: "Triumphbogen", symmetry: true }, function* (es) {
    for (let y = 0; y <= T + 2; y++) {
      for (let l = -W; l <= W; l++)
        for (let f = -D; f <= D; f++) {
          const x = base.x + sx * l + d.x * f;
          const z = base.z + sz * l + d.z * f;
          if (y > T) {
            if (Math.abs(l) <= W - 1) es.set(x, base.y + y, z, attic());
            continue;
          }
          const hole = open(l, y, 0, a, h) || open(l, y, cs, sa, hs) || open(l, y, -cs, sa, hs);
          es.set(x, base.y + y, z, hole ? A : body());
        }
      yield;
    }
  });
}

/**
 * Burgfried: eckiger, hohler Turm (Muster 1) mit Tür zu dir und Schießscharten. Innen läuft eine Treppe aus echten
 * Treppenblöcken an den Wänden entlang im Viereck nach oben bis unter das Dach; dort führt eine Luke auf die
 * Dachfläche mit Zinnen. Radius X = halbe Breite, Höhe = 2 × Radius Y + 1.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildKeep(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const H = Math.max(8, 2 * c.ry + 1);
  const ri = R - 1;
  const wall = picker(ses.s.pattern);
  const A = air();
  const mat = ses.s.pattern[0]?.id ?? "minecraft:stone";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:stone_stairs";
  }
  // Innenring im Uhrzeigersinn
  /** @type {{x:number, z:number}[]} */
  const ring = [];
  for (let x = -ri; x < ri; x++) ring.push({ x, z: -ri });
  for (let z = -ri; z < ri; z++) ring.push({ x: ri, z });
  for (let x = ri; x > -ri; x--) ring.push({ x, z: ri });
  for (let z = ri; z > -ri; z--) ring.push({ x: -ri, z });
  const N = ring.length;
  const d = cardinal(ses.player.getViewDirection(), true);
  // Treppe beginnt direkt hinter der Tür und steigt von ihr weg (sonst stößt man sich beim Hereinkommen den Kopf)
  const start = Math.max(0, ring.findIndex((p) => p.x === -d.x * ri && p.z === -d.z * ri));
  ring.push(...ring.splice(0, start));
  const stairTo = (/** @type {number} */ dx, /** @type {number} */ dz) =>
    BlockPermutation.resolve(stairId, { weirdo_direction: STAIR_DIRS.find(([a, b]) => a === Math.sign(dx) && b === Math.sign(dz))?.[2] ?? 0, upside_down_bit: false });
  runEdit(ses.player, { label: "Burgfried", symmetry: true }, function* (es) {
    for (let y = 0; y < H; y++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const edge = Math.abs(dx) === R || Math.abs(dz) === R;
          const corner = Math.abs(dx) === R && Math.abs(dz) === R;
          const slit = !corner && y % 4 === 2 && y > 2 && (dx === 0 || dz === 0);
          es.set(base.x + dx, base.y + y, base.z + dz, y === 0 || (edge && !slit) ? wall() : A);
        }
      yield;
    }
    for (let y = 1; y <= 2; y++) es.set(base.x - d.x * R, base.y + y, base.z - d.z * R, A);
    // Dach und Zinnen
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        es.set(base.x + dx, base.y + H, base.z + dz, wall());
        if ((Math.abs(dx) === R || Math.abs(dz) === R) && (dx + dz) % 2 === 0) es.set(base.x + dx, base.y + H + 1, base.z + dz, wall());
      }
    // Treppe innen, eine Stufe je Höhe
    for (let k = 0; k < H; k++) {
      const p = ring[k % N];
      const q = ring[(k + 1) % N];
      es.set(base.x + p.x, base.y + k, base.z + p.z, stairTo(q.x - p.x, q.z - p.z));
    }
    // Luke über der obersten Stufe
    const last = ring[(H - 1) % N];
    es.set(base.x + last.x, base.y + H, base.z + last.z, A);
  });
}

/**
 * Wasserrad: großes Rad, das vor dir steht (Achse zeigt zu dir): zwei Radkränze mit Speichen aus Muster 1, Schaufeln
 * rundherum (Anzahl = Ecken-Regler × 2) und eine Achse aus Muster 2. Radius X = Radius des Rads.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWaterwheel(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const n = Math.max(6, Math.min(24, (c.sides ?? 6) * 2));
  const wood = picker(ses.s.pattern);
  const axle = picker(ses.s.pattern2);
  const d = cardinal(ses.player.getViewDirection(), true);
  const sx = -d.z;
  const sz = d.x;
  const cy = base.y + R;
  const at = (/** @type {number} */ l, /** @type {number} */ a) => [base.x + sx * l + d.x * a, base.z + sz * l + d.z * a];
  runEdit(ses.player, { label: "Wasserrad", symmetry: true }, function* (es) {
    for (const a of [-1, 1]) {
      for (let l = -R; l <= R; l++)
        for (let y = -R; y <= R; y++) {
          const dd = Math.hypot(l, y);
          const rim = Math.abs(dd - R) < 0.5;
          // Speichen: waagerecht, senkrecht und diagonal
          const spoke = dd <= R && (l === 0 || y === 0 || Math.abs(l) === Math.abs(y));
          if (rim || spoke) {
            const [x, z] = at(l, a);
            es.set(x, cy + y, z, wood());
          }
        }
      yield;
    }
    // Schaufeln quer über beide Kränze, ragen einen Block über den Rand
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n;
      for (const r of [R, R + 1]) {
        const l = Math.round(Math.cos(ang) * r);
        const y = Math.round(Math.sin(ang) * r);
        for (let a = -1; a <= 1; a++) {
          const [x, z] = at(l, a);
          es.set(x, cy + y, z, wood());
        }
      }
    }
    for (let a = -2; a <= 2; a++) {
      const [x, z] = at(0, a);
      es.set(x, cy, z, axle());
    }
  });
}

/**
 * Gewölbe-Tunnel: 1. Benutzen = Punkt A, 2. Benutzen = Punkt B. Entlang der Hauptrichtung entsteht ein gemauerter
 * Tunnel (Muster 1) mit Rundbogen-Querschnitt, der gleichmäßig von der Höhe von A auf die Höhe von B steigt oder fällt.
 * Innen frei, alle 6 Blöcke hängt eine Laterne im Scheitel. Breite innen = 2 × Radius X + 1, Wandhöhe = Radius Y.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTunnel(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  if (!ses.shapeA) {
    ses.shapeA = p;
    return msg(ses.player, "Tunnel: Anfang (Punkt A) gesetzt – jetzt auf das Ende (Punkt B) zielen und benutzen.");
  }
  const A = ses.shapeA;
  ses.shapeA = undefined;
  const ddx = p.x - A.x;
  const ddz = p.z - A.z;
  const [sx, sz] = Math.abs(ddx) >= Math.abs(ddz) ? [Math.sign(ddx) || 1, 0] : [0, Math.sign(ddz) || 1];
  const L = Math.abs(sx ? ddx : ddz);
  if (L < 2) return err(ses.player, "Punkt B ist zu nah – mindestens 3 Blöcke Länge.");
  const a = Math.max(1, c.rx);
  const h = Math.max(2, c.ry);
  const R = a + 0.5;
  const wall = picker(ses.s.pattern);
  const Air = air();
  let lantern;
  try {
    lantern = BlockPermutation.resolve("minecraft:lantern", { hanging: true });
  } catch {
    lantern = BlockPermutation.resolve("minecraft:lantern");
  }
  const open = (/** @type {number} */ l, /** @type {number} */ y) => y >= 0 && Math.abs(l) <= a && (y <= h - 1 || (y - (h - 1)) ** 2 + l * l <= R * R);
  let crown = h - 1;
  while (open(0, crown + 1)) crown++;
  const top = crown + 1;
  runEdit(ses.player, { label: "Gewölbe-Tunnel", symmetry: true }, function* (es) {
    for (let u = 0; u <= L; u++) {
      const y0 = Math.round(A.y + ((p.y - A.y) * u) / L);
      for (let l = -a - 1; l <= a + 1; l++) {
        const x = A.x + sx * u - sz * l;
        const z = A.z + sz * u + sx * l;
        for (let y = -1; y <= top; y++) {
          if (open(l, y)) es.set(x, y0 + y, z, u % 6 === 3 && l === 0 && y === crown ? lantern : Air);
          else if ([-1, 0, 1].some((dl) => [-1, 0, 1].some((dy) => open(l + dl, y + dy)))) es.set(x, y0 + y, z, wall());
        }
      }
      yield;
    }
  });
}

/**
 * Kuppelhalle (wie das Pantheon in Rom): runde Mauer (Muster 1) mit Boden und großer Tür zu dir, darauf eine hohle
 * Halbkugel-Kuppel (Muster 2) mit rundem Oberlicht, davor eine Säulenvorhalle mit Gebälk und flachem Giebeldach.
 * Radius X = Radius der Halle (Wandhöhe = Radius). Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildPantheon(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(5, c.rx);
  const hw = R; // Wandhöhe
  const wall = picker(ses.s.pattern);
  const dome = picker(ses.s.pattern2);
  const A = air();
  const d = cardinal(ses.player.getViewDirection(), true);
  // f = Richtung zum Spieler, s = seitlich
  const fx = -d.x;
  const fz = -d.z;
  const sx = -fz;
  const sz = fx;
  const at = (/** @type {number} */ l, /** @type {number} */ f) => [base.x + sx * l + fx * f, base.z + sz * l + fz * f];
  const oc = Math.max(1, Math.round(R * 0.2)); // Oberlicht
  const pw = Math.max(2, Math.round(R * 0.6)); // halbe Breite der Vorhalle
  const pd = 4; // Tiefe der Vorhalle
  const doorW = Math.max(1, Math.round(R * 0.2));
  const doorH = Math.max(3, Math.round(hw * 0.6));
  runEdit(ses.player, { label: "Kuppelhalle", symmetry: true }, function* (es) {
    // Rundbau
    for (let y = 0; y <= hw; y++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const dd = Math.hypot(dx, dz);
          if (dd > R + 0.5) continue;
          es.set(base.x + dx, base.y + y, base.z + dz, y === 0 || dd > R - 0.5 ? wall() : A);
        }
      yield;
    }
    // Kuppel mit Oberlicht
    for (let dy = 1; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const hd = Math.hypot(dx, dz);
          const dd = Math.hypot(hd, dy);
          if (dd > R + 0.5) continue;
          es.set(base.x + dx, base.y + hw + dy, base.z + dz, dd > R - 0.5 && hd > oc + 0.3 ? dome() : A);
        }
      yield;
    }
    // Tür zur Vorhalle
    for (let l = -doorW; l <= doorW; l++)
      for (let y = 1; y <= doorH; y++) {
        const [x, z] = at(l, R);
        es.set(x, base.y + y, z, A);
        const [x2, z2] = at(l, R - 1);
        es.set(x2, base.y + y, z2, A);
      }
    // Vorhalle: Boden, Säulen vorn (jede zweite Stelle), Gebälk, flacher Giebel
    for (let l = -pw; l <= pw; l++)
      for (let f = R; f <= R + pd; f++) {
        const [x, z] = at(l, f);
        es.set(x, base.y, z, wall());
        if (f > R) for (let y = 1; y < hw; y++) es.set(x, base.y + y, z, f === R + pd && (l + pw) % 2 === 0 ? wall() : A);
        es.set(x, base.y + hw, z, wall());
      }
    for (let k = 1; k <= Math.ceil(pw / 2); k++)
      for (let l = -pw + 2 * k; l <= pw - 2 * k; l++)
        for (let f = R; f <= R + pd; f++) {
          const [x, z] = at(l, f);
          es.set(x, base.y + hw + k, z, f === R + pd ? wall() : dome());
        }
  });
}

/**
 * Turm mit Außentreppe: runder, hohler Turm (Muster 1) mit Tür zu dir; außen läuft eine Treppe aus echten
 * Treppenblöcken (passend zu Muster 1) im Kreis nach oben bis zur Plattform mit Zinnen.
 * Radius X = Turmradius, Höhe = 2 × Radius Y + 1. Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildOutstairTower(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const H = Math.max(8, 2 * c.ry + 1);
  const wall = picker(ses.s.pattern);
  const A = air();
  const mat = ses.s.pattern[0]?.id ?? "minecraft:stone";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:stone_stairs";
  }
  // Ringzellen für die Treppe, nach Winkel sortiert
  /** @type {{x:number, z:number, a:number}[]} */
  const ring = [];
  const Rs = R + 1;
  for (let dx = -Rs - 1; dx <= Rs + 1; dx++)
    for (let dz = -Rs - 1; dz <= Rs + 1; dz++) if (Math.abs(Math.hypot(dx, dz) - Rs) < 0.5) ring.push({ x: dx, z: dz, a: Math.atan2(dz, dx) });
  ring.sort((p, q) => p.a - q.a);
  /** Treppe, die zur nächsten Zelle hin ansteigt. @param {number} dx @param {number} dz */
  const stairTo = (dx, dz) => {
    const [sx, sz] = Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
    return BlockPermutation.resolve(stairId, { weirdo_direction: STAIR_DIRS.find(([a, b]) => a === sx && b === sz)?.[2] ?? 0, upside_down_bit: false });
  };
  const d = cardinal(ses.player.getViewDirection(), true);
  runEdit(ses.player, { label: "Turm mit Außentreppe", symmetry: true }, function* (es) {
    for (let y = 0; y < H; y++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const dd = Math.hypot(dx, dz);
          if (dd > R + 0.5) continue;
          es.set(base.x + dx, base.y + y, base.z + dz, y === 0 || dd > R - 0.5 ? wall() : A);
        }
      yield;
    }
    for (let y = 1; y <= 2; y++) es.set(base.x - d.x * R, base.y + y, base.z - d.z * R, A);
    // Plattform oben (über die Treppe hinaus) und Zinnen
    for (let dx = -Rs; dx <= Rs; dx++) for (let dz = -Rs; dz <= Rs; dz++) if (Math.hypot(dx, dz) <= Rs + 0.5) es.set(base.x + dx, base.y + H, base.z + dz, wall());
    // Treppe: eine Stufe pro Ringzelle und Höhe, von unten bis knapp unter die Plattform
    const N = ring.length;
    for (let k = 0; k < H; k++) {
      const p = ring[k % N];
      const q = ring[(k + 1) % N];
      es.set(base.x + p.x, base.y + k, base.z + p.z, stairTo(q.x - p.x, q.z - p.z));
      for (let h = 1; h <= 2 && k + h < H; h++) es.set(base.x + p.x, base.y + k + h, base.z + p.z, A);
    }
    const arrive = ring[H % N];
    for (const p of ring) if ((p.x + p.z) % 2 === 0 && (p.x !== arrive.x || p.z !== arrive.z)) es.set(base.x + p.x, base.y + H + 1, base.z + p.z, wall());
  });
}

/**
 * Zierbrunnen: rundes Becken mit Wasser (Muster 1), in der Mitte eine Säule mit einer oder zwei kleineren Schalen
 * übereinander, jede mit Wasser gefüllt, ganz oben sprudelt eine Quelle. Radius X = Größe des Beckens (ab 6 zwei Schalen).
 * Steht auf dem Blickziel.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildFountain(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(3, c.rx);
  const stone = picker(ses.s.pattern);
  const W = BlockPermutation.resolve("minecraft:water");
  const rimH = R >= 5 ? 2 : 1;
  const tiers = R >= 6 ? [Math.round(R * 0.5), Math.max(2, Math.round(R * 0.28))] : [Math.max(2, Math.round(R * 0.55))];
  /** Schale: Boden, Rand und Wasser. @param {any} es @param {number} y @param {number} r @param {number} h Randhöhe */
  const bowl = (es, y, r, h) => {
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > r + 0.3) continue;
        es.set(base.x + dx, y, base.z + dz, stone());
        for (let k = 1; k <= h; k++) es.set(base.x + dx, y + k, base.z + dz, d > r - 0.7 ? stone() : dx || dz ? W : stone());
      }
  };
  runEdit(ses.player, { label: "Zierbrunnen", symmetry: true }, function* (es) {
    bowl(es, base.y, R, rimH);
    yield;
    let y = base.y + rimH;
    for (const r of tiers) {
      const yb = y + 3;
      for (let k = y + 1; k < yb; k++) es.set(base.x, k, base.z, stone()); // Säule
      bowl(es, yb, r, 1);
      y = yb + 1;
      yield;
    }
    es.set(base.x, y + 1, base.z, stone());
    es.set(base.x, y + 2, base.z, W); // Quelle obendrauf
  });
}

/**
 * Kronleuchter: an die Decke zielen. Eine Kette hängt herab (Länge = Radius Y), unten ein Ring mit Kreuzstreben aus
 * Muster 1 (Radius X) und darunter hängende Laternen – eine in der Mitte und eine je Ecke (Anzahl = Ecken-Regler).
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildChandelier(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const top = t.hit ? v(t.pos.x, t.pos.y - 1, t.pos.z) : t.pos;
  const R = Math.max(2, c.rx);
  const L = Math.max(1, c.ry);
  const n = Math.max(3, Math.min(12, c.sides ?? 6));
  const ring = picker(ses.s.pattern);
  const P = (/** @type {string} */ id, /** @type {Record<string, any>} */ st = {}) => {
    try {
      return BlockPermutation.resolve(id, st);
    } catch {
      return BlockPermutation.resolve(id);
    }
  };
  const chain = P("minecraft:chain");
  const lantern = P("minecraft:lantern", { hanging: true });
  const yr = top.y - L; // Höhe des Rings
  runEdit(ses.player, { label: "Kronleuchter", symmetry: true }, function* (es) {
    for (let y = top.y; y > yr; y--) es.set(top.x, y, top.z, chain);
    // Ring und Kreuzstreben
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = Math.hypot(dx, dz);
        if ((d > R - 0.5 && d <= R + 0.5) || (dx === 0 && Math.abs(dz) <= R) || (dz === 0 && Math.abs(dx) <= R)) es.set(top.x + dx, yr, top.z + dz, ring());
      }
    // Laternen darunter
    es.set(top.x, yr - 1, top.z, lantern);
    for (let k = 0; k < n; k++) {
      const a = (k * 2 * Math.PI) / n;
      const x = top.x + Math.round(Math.cos(a) * R);
      const z = top.z + Math.round(Math.sin(a) * R);
      es.set(x, yr, z, ring());
      es.set(x, yr - 1, z, lantern);
    }
  });
}

/**
 * Portal-Rahmen: ein Torbogen, der vor dir steht (quer zur Blickrichtung). Öffnung mit Rundbogen, innen mit Muster 2
 * gefüllt (z.B. lila Glas), ringsum ein Rahmen aus Muster 1 mit leuchtendem Schlussstein, links und rechts Säulen mit
 * Lampen obendrauf. Radius X = halbe Breite der Öffnung, Höhe des geraden Teils = 2 × Radius Y + 1.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildPortal(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const a = Math.max(1, c.rx);
  const h = Math.max(3, 2 * c.ry + 1);
  const frame = picker(ses.s.pattern);
  const fill = picker(ses.s.pattern2);
  const lamp = BlockPermutation.resolve("minecraft:sea_lantern");
  const d = cardinal(ses.player.getViewDirection(), true);
  const sx = -d.z;
  const sz = d.x;
  const R = a + 0.5;
  const open = (/** @type {number} */ l, /** @type {number} */ y) => Math.abs(l) <= a && y >= 1 && (y <= h || (y - h) ** 2 + l * l <= R * R);
  const top = h + Math.ceil(R) + 1;
  runEdit(ses.player, { label: "Portal-Rahmen", symmetry: true }, function* (es) {
    let key = -1;
    for (let y = 0; y <= top; y++) {
      for (let l = -a - 1; l <= a + 1; l++) {
        const x = base.x + sx * l;
        const z = base.z + sz * l;
        if (open(l, y)) es.set(x, base.y + y, z, fill());
        else if ([-1, 0, 1].some((dl) => [-1, 0, 1].some((dy) => open(l + dl, y + dy)))) {
          es.set(x, base.y + y, z, frame());
          if (l === 0) key = y;
        }
      }
      yield;
    }
    // leuchtender Schlussstein ganz oben im Bogen
    if (key >= 0) es.set(base.x, base.y + key, base.z, lamp);
    // Säulen mit Lampen
    for (const side of [-1, 1]) {
      const l = side * (a + 2);
      for (let y = 0; y <= h; y++) es.set(base.x + sx * l, base.y + y, base.z + sz * l, frame());
      es.set(base.x + sx * l, base.y + h + 1, base.z + sz * l, lamp);
    }
  });
}

/**
 * Kreuzgang in der Box-Auswahl: Außenmauer (Muster 1) mit Türen in der Mitte jeder Seite, innen ein überdachter Umgang
 * und zum Innenhof eine Bogenreihe aus Säulen. Pultdach aus Muster 2 (außen höher), im Hof Gras mit Wegkreuz aus Kies.
 * @param {import("../core/state.js").Session} ses
 */
function buildCloister(ses) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für den Kreuzgang erst eine Box-Auswahl machen (Grundfläche und Höhe).");
  const { min, max } = sel;
  const W = max.x - min.x + 1;
  const D = max.z - min.z + 1;
  const H = max.y - min.y + 1;
  const ww = Math.min(W, D) >= 13 ? 3 : 2; // Abstand Außenmauer → Bogenreihe
  if (Math.min(W, D) < 2 * ww + 3) return err(ses.player, "Die Auswahl ist zu klein – mindestens 7×7 Blöcke.");
  if (H < 6) return err(ses.player, "Die Auswahl ist zu niedrig – mindestens 6 Blöcke hoch.");
  const colH = H - 3; // Höhe von Mauer und Bögen über dem Boden
  const wall = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const A = air();
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const grass = P("minecraft:grass_block");
  const gravel = P("minecraft:gravel");
  const cx = Math.floor((min.x + max.x) / 2);
  const cz = Math.floor((min.z + max.z) / 2);
  /** Ring-Abstand vom Rand der Auswahl. @param {number} x @param {number} z */
  const ring = (x, z) => Math.min(x - min.x, max.x - x, z - min.z, max.z - z);
  runEdit(ses.player, { label: "Kreuzgang", symmetry: true, region: { min, max } }, function* (es) {
    for (let x = min.x; x <= max.x; x++) {
      for (let z = min.z; z <= max.z; z++) {
        const r = ring(x, z);
        // Position entlang der Bogenreihe (von der Ecke der jeweiligen Seite)
        const onX = z - min.z === ww || max.z - z === ww;
        const pos = onX ? x - (min.x + ww) : z - (min.z + ww);
        const len = onX ? W - 2 * ww - 1 : D - 2 * ww - 1;
        for (let dy = 0; dy < H; dy++) {
          const y = min.y + dy;
          let b = A;
          if (r > ww) {
            // Innenhof
            if (dy === 0) b = x === cx || z === cz ? gravel : grass;
          } else if (dy === 0) b = wall();
          else if (dy <= colH) {
            if (r === 0) {
              const door = dy <= 2 && (((z === min.z || z === max.z) && x === cx) || ((x === min.x || x === max.x) && z === cz));
              b = door ? A : wall();
            } else if (r === ww) {
              // Bogenreihe: Säule alle 4 Blöcke (und an den Ecken), oben Bogenansatz an den Säulen
              const q = ((pos % 4) + 4) % 4;
              const col = q === 0 || pos === len;
              const top = dy === colH && (q === 1 || q === 3 || pos === len - 1);
              b = col || top ? wall() : A;
            }
          } else if (dy === colH + 1) b = roof(); // Decke über dem Umgang
          else if (dy === colH + 2 && r <= ww / 2) b = roof(); // Pultdach: außen eine Lage höher
          es.set(x, y, z, b);
        }
      }
      yield;
    }
  });
}

/**
 * Säulenhalle (Tempel) in der Box-Auswahl: Stufen-Sockel, Säulenreihe rundherum, Gebälk und Giebeldach.
 * Sockel, Säulen und Gebälk aus Muster 1, Dach aus Muster 2 („Dach“ aus = Flachdach). Der First läuft entlang
 * der längeren Seite. Innen wird Platz frei gemacht.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildTemple(ses, c) {
  const sel = ses.sel;
  if (!sel) return err(ses.player, "Für die Säulenhalle erst eine Box-Auswahl machen (Grundfläche und Höhe).");
  const { min, max } = sel;
  const W = max.x - min.x + 1;
  const D = max.z - min.z + 1;
  const H = max.y - min.y + 1;
  if (Math.min(W, D) < 5) return err(ses.player, "Die Auswahl ist zu schmal – mindestens 5×5 Blöcke.");
  const alongX = W >= D; // First entlang der längeren Seite
  const short = alongX ? D : W;
  const steps = Math.max(1, Math.min(3, Math.floor(short / 6)));
  const roofH = c.roof === false ? 0 : Math.ceil((short - 1) / 4);
  const colH = H - steps - 1 - roofH;
  if (colH < 2) return err(ses.player, `Die Auswahl ist zu niedrig – für diese Breite mindestens §e${H - colH + 2}§r Blöcke hoch.`);
  const stone = picker(ses.s.pattern);
  const roof = picker(ses.s.pattern2);
  const A = air();
  // Säulen stehen einen Block innerhalb der obersten Stufe
  const x0 = min.x + steps;
  const x1 = max.x - steps;
  const z0 = min.z + steps;
  const z1 = max.z - steps;
  /** Gleichmäßig verteilte Säulen-Positionen (ca. alle 3 Blöcke, Ecken immer). @param {number} a @param {number} b */
  const spots = (a, b) => {
    const n = Math.max(1, Math.round((b - a) / 3));
    const out = new Set();
    for (let i = 0; i <= n; i++) out.add(a + Math.round(((b - a) * i) / n));
    return out;
  };
  const xs = spots(x0, x1);
  const zs = spots(z0, z1);
  const isCol = (/** @type {number} */ x, /** @type {number} */ z) => ((x === x0 || x === x1) && zs.has(z)) || ((z === z0 || z === z1) && xs.has(x));
  const yCol = min.y + steps;
  const yBeam = yCol + colH;
  runEdit(ses.player, { label: "Säulenhalle", symmetry: true, region: { min, max } }, function* (es) {
    // Stufen-Sockel: jede Stufe einen Block schmaler
    for (let i = 0; i < steps; i++) {
      for (let x = min.x + i; x <= max.x - i; x++) for (let z = min.z + i; z <= max.z - i; z++) es.set(x, min.y + i, z, stone());
      yield;
    }
    // Säulen, dazwischen frei
    for (let y = yCol; y < yBeam; y++) {
      for (let x = min.x + steps - 1; x <= max.x - steps + 1; x++)
        for (let z = min.z + steps - 1; z <= max.z - steps + 1; z++) es.set(x, y, z, isCol(x, z) ? stone() : A);
      yield;
    }
    // Gebälk: Decke über der ganzen Halle mit einem Block Überstand
    for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) es.set(x, yBeam, z, stone());
    yield;
    // Giebeldach: steigt quer zum First alle 2 Blöcke um 1, Giebel vorn und hinten aus Muster 1
    const mid = alongX ? (min.z + max.z) / 2 : (min.x + max.x) / 2;
    for (let k = 1; k <= roofH; k++) {
      const half = short / 2 - 2 * (k - 1);
      for (let x = min.x; x <= max.x; x++)
        for (let z = min.z; z <= max.z; z++) {
          const u = alongX ? z : x;
          const w = alongX ? x : z;
          if (Math.abs(u - mid) > half - 0.5) continue;
          const w0 = alongX ? x0 : z0;
          const w1 = alongX ? x1 : z1;
          const edge = Math.abs(u - mid) > half - 2.5 || k === roofH;
          if (edge) es.set(x, yBeam + k, z, roof());
          else if (w === w0 || w === w1) es.set(x, yBeam + k, z, stone()); // Giebelwand
          else if (w > w0 && w < w1) es.set(x, yBeam + k, z, A);
        }
      yield;
    }
  });
}

/**
 * Pavillon: erhöhter Boden (Muster 1), Säulen (Muster 2) an den Ecken eines Vielecks (Anzahl = Ecken-Regler),
 * Geländer zwischen den Säulen mit Eingang zur Blickrichtung, Zeltdach (Muster 2) mit Überstand.
 * Radius X = Größe, Höhe der Säulen = 2 × Radius Y + 1.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildPavilion(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R = Math.max(2, c.rx);
  const H = Math.max(3, 2 * c.ry + 1);
  const n = Math.max(4, Math.min(12, c.sides ?? 8));
  const floor = picker(ses.s.pattern);
  const col = picker(ses.s.pattern2);
  const wood = /^minecraft:(\w+)_planks$/.exec(ses.s.pattern2[0]?.id ?? "")?.[1];
  let fence;
  try {
    fence = BlockPermutation.resolve(wood ? `minecraft:${wood}_fence` : "minecraft:oak_fence");
  } catch {
    fence = BlockPermutation.resolve("minecraft:oak_fence");
  }
  const d = cardinal(ses.player.getViewDirection(), true);
  const entrance = Math.atan2(-d.z, -d.x); // Richtung zum Spieler
  runEdit(ses.player, { label: "Pavillon", symmetry: true }, function* (es) {
    // Boden: Vieleck mit Radius R
    const ap = Math.cos(Math.PI / n);
    const insidePoly = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
      for (let k = 0; k < n; k++) {
        const a = (k * 2 * Math.PI) / n + Math.PI / n;
        if (x * Math.cos(a) + z * Math.sin(a) > r * ap + 0.3) return false;
      }
      return true;
    };
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) if (insidePoly(dx, dz, R)) es.set(base.x + dx, base.y, base.z + dz, floor());
    yield;
    // Säulen an den Ecken
    /** @type {{x:number,z:number,a:number}[]} */
    const corners = [];
    for (let k = 0; k < n; k++) {
      const a = (k * 2 * Math.PI) / n;
      const x = Math.round(Math.cos(a) * (R - 0.3));
      const z = Math.round(Math.sin(a) * (R - 0.3));
      corners.push({ x, z, a });
      for (let y = 1; y <= H; y++) es.set(base.x + x, base.y + y, base.z + z, col());
    }
    // Geländer zwischen benachbarten Säulen, außer am Eingang
    for (let k = 0; k < n; k++) {
      const p = corners[k];
      const q = corners[(k + 1) % n];
      const mid = Math.atan2((p.z + q.z) / 2, (p.x + q.x) / 2);
      let diff = Math.abs(mid - entrance) % (2 * Math.PI);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff < Math.PI / n) continue;
      const L = Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z));
      for (let i = 1; i < L; i++) {
        const x = Math.round(p.x + ((q.x - p.x) * i) / L);
        const z = Math.round(p.z + ((q.z - p.z) * i) / L);
        es.set(base.x + x, base.y + 1, base.z + z, fence);
      }
    }
    yield;
    // Zeltdach mit Überstand
    const rr = R + 1;
    const rh = Math.max(2, Math.round(rr * 0.8));
    for (let k = 0; k <= rh; k++) {
      const r = rr * (1 - k / (rh + 1));
      for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) if (insidePoly(dx, dz, r) || (!dx && !dz)) es.set(base.x + dx, base.y + H + 1 + k, base.z + dz, col());
      yield;
    }
  });
}

/**
 * Gerade Treppe: 1. Benutzen = Punkt A (unten), 2. Benutzen = Punkt B (oben). Die Treppe läuft in der Hauptrichtung
 * von A nach B und steigt bis zur Höhe von B. Alle 8 Stufen ein Podest (2 Blöcke flach). Stufen aus echten
 * Treppenblöcken passend zu Muster 1, darunter eine massive Wange aus Muster 1. Breite = 2 × Radius X + 1.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildStraightStairs(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const p = t.hit ? t.adjacent : t.pos;
  if (!ses.shapeA) {
    ses.shapeA = p;
    return msg(ses.player, `Treppe: unten (Punkt A) gesetzt – jetzt auf die obere Stelle (Punkt B) zielen und benutzen.`);
  }
  let A = ses.shapeA;
  let B = p;
  ses.shapeA = undefined;
  if (B.y < A.y) [A, B] = [B, A];
  const rise = B.y - A.y;
  if (rise < 1) return err(ses.player, "Punkt B muss höher liegen als Punkt A.");
  const ddx = B.x - A.x;
  const ddz = B.z - A.z;
  const [sx, sz] = Math.abs(ddx) >= Math.abs(ddz) ? [Math.sign(ddx) || 1, 0] : [0, Math.sign(ddz) || 1];
  const dir = STAIR_DIRS.find(([a, b]) => a === sx && b === sz)?.[2] ?? 0;
  const mat = ses.s.pattern[0]?.id ?? "minecraft:stone";
  let stairId = stairFor(mat);
  try {
    BlockPermutation.resolve(stairId);
  } catch {
    stairId = "minecraft:stone_stairs";
  }
  const step = BlockPermutation.resolve(stairId, { weirdo_direction: dir, upside_down_bit: false });
  const solid = picker(ses.s.pattern);
  const W = Math.max(0, c.rx);
  // seitliche Richtung
  const qx = -sz;
  const qz = sx;
  runEdit(ses.player, { label: "Gerade Treppe", symmetry: true }, function* (es) {
    let along = 0;
    for (let k = 0; k < rise; k++) {
      // Podest nach je 8 Stufen (nicht am Anfang)
      if (k > 0 && k % 8 === 0) {
        for (let pl = 0; pl < 2; pl++) {
          for (let w = -W; w <= W; w++) {
            const x = A.x + sx * along + qx * w;
            const z = A.z + sz * along + qz * w;
            for (let y = A.y; y < A.y + k; y++) es.set(x, y, z, solid());
          }
          along++;
        }
      }
      const y = A.y + k;
      for (let w = -W; w <= W; w++) {
        const x = A.x + sx * along + qx * w;
        const z = A.z + sz * along + qz * w;
        for (let yy = A.y; yy < y; yy++) es.set(x, yy, z, solid());
        es.set(x, y, z, step);
      }
      along++;
      yield;
    }
    // Austritt oben: ein flacher Block auf Höhe B
    for (let w = -W; w <= W; w++) {
      const x = A.x + sx * along + qx * w;
      const z = A.z + sz * along + qz * w;
      for (let yy = A.y; yy < B.y; yy++) es.set(x, yy, z, solid());
    }
  });
}

/**
 * Windmühle: nach oben schmaler Rundturm (Muster 1) mit Tür, Kegeldach (Muster 2) und vier Flügeln auf der Seite,
 * die zu dir zeigt – Holme aus Muster 2, Segel aus weißer Wolle. Radius X = Turmradius, Radius Y = Turmhöhe.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWindmill(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R0 = Math.max(2, c.rx);
  const H = Math.max(8, 2 * c.ry + 1);
  const wall = picker(ses.s.pattern);
  const wood = picker(ses.s.pattern2);
  const sail = BlockPermutation.resolve("minecraft:white_wool");
  const A = air();
  const d = cardinal(ses.player.getViewDirection(), true);
  // Seitliche Richtung (quer zur Blickrichtung)
  const sx = -d.z;
  const sz = d.x;
  const rTop = Math.max(1.5, R0 * 0.7);
  runEdit(ses.player, { label: "Windmühle", symmetry: true }, function* (es) {
    for (let y = 0; y < H; y++) {
      const r = R0 + (rTop - R0) * (y / (H - 1));
      for (let dx = -R0; dx <= R0; dx++)
        for (let dz = -R0; dz <= R0; dz++) {
          const dd = Math.hypot(dx, dz);
          if (dd > r + 0.5) continue;
          es.set(base.x + dx, base.y + y, base.z + dz, y === 0 || dd > r - 0.5 ? wall() : A);
        }
      yield;
    }
    for (let y = 1; y <= 2; y++) es.set(base.x - d.x * R0, base.y + y, base.z - d.z * R0, A);
    // Kegeldach
    const rr = Math.ceil(rTop) + 1;
    for (let k = 0; k <= rr + 1; k++) {
      const r = rr - k * (rr / (rr + 1));
      for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) if (Math.hypot(dx, dz) <= r + 0.3) es.set(base.x + dx, base.y + H + k, base.z + dz, wood());
    }
    yield;
    // Flügel: Nabe vor dem Turm (zum Spieler hin), vier Arme im Kreuz, Segel jeweils auf einer Seite
    const off = Math.ceil(rTop) + 1;
    const hub = { x: base.x - d.x * off, y: base.y + H - 2, z: base.z - d.z * off };
    es.set(hub.x + d.x, hub.y, hub.z + d.z, wood()); // Achse zum Turm
    es.set(hub.x, hub.y, hub.z, wood());
    const L = Math.max(4, Math.round(H * 0.55));
    /** @type {[number, number, number, number][]} Arm-Richtung (seitlich, hoch) und Segelseite */
    const arms = [
      [0, 1, 1, 0],
      [0, -1, -1, 0],
      [1, 0, 0, -1],
      [-1, 0, 0, 1],
    ];
    for (const [ax, ay, ox, oy] of arms)
      for (let i = 1; i <= L; i++) {
        const lx = ax * i;
        const ly = ay * i;
        es.set(hub.x + sx * lx, hub.y + ly, hub.z + sz * lx, wood());
        if (i >= 2)
          for (let w = 1; w <= 2; w++) {
            const qx = lx + ox * w;
            const qy = ly + oy * w;
            es.set(hub.x + sx * qx, hub.y + qy, hub.z + sz * qx, sail);
          }
      }
  });
}

/**
 * Brunnen-Baukasten: in den Boden gegrabener Schacht mit Wasser, gemauerte Wand und Rand (Muster 1), zwei Pfosten,
 * Querbalken und kleines Satteldach (Muster 2). Rund oder – mit „Anzahl Ecken“ = 4 – eckig.
 * Radius X = Größe (innen Wasser), Radius Y = Tiefe des Schachts. Auf den Boden zielen.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildWell(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const g = t.hit ? t.pos : v(t.pos.x, t.pos.y - 1, t.pos.z);
  const R = Math.max(2, c.rx);
  const depth = Math.max(2, c.ry);
  const square = (c.sides ?? 6) === 4;
  const wall = picker(ses.s.pattern);
  const wood = picker(ses.s.pattern2);
  const W = BlockPermutation.resolve("minecraft:water");
  const dist = (/** @type {number} */ dx, /** @type {number} */ dz) => (square ? Math.max(Math.abs(dx), Math.abs(dz)) : Math.hypot(dx, dz));
  const dir = cardinal(ses.player.getViewDirection(), true);
  // Pfosten quer zur Blickrichtung
  const px = dir.x === 0 ? 1 : 0;
  const pz = dir.x === 0 ? 0 : 1;
  runEdit(ses.player, { label: "Brunnen", symmetry: true }, function* (es) {
    for (let dy = -depth - 1; dy <= 1; dy++) {
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const d = dist(dx, dz);
          if (d > R + (square ? 0 : 0.5)) continue;
          const x = g.x + dx;
          const z = g.z + dz;
          const y = g.y + dy;
          const rim = d > R - (square ? 1 : 0.5);
          if (dy === -depth - 1) es.set(x, y, z, wall());
          else if (rim) es.set(x, y, z, wall());
          else if (dy <= -1) es.set(x, y, z, W);
          else es.set(x, y, z, air());
        }
      yield;
    }
    // Pfosten, Querbalken und Dach
    const top = g.y + 4;
    for (const s of [-R, R]) for (let y = g.y + 2; y <= top; y++) es.set(g.x + px * s, y, g.z + pz * s, wood());
    for (let k = -R - 1; k <= R + 1; k++) {
      es.set(g.x + px * k, top + 1, g.z + pz * k, wood());
      for (const side of [-1, 1]) es.set(g.x + px * k + pz * side, top, g.z + pz * k + px * side, wood());
    }
  });
}

/**
 * Leuchtturm-Baukasten: nach oben schmaler werdender Rundturm mit Streifen (Muster 1 / Muster 2, Breite = „Breite“),
 * Tür, Galerie mit Eisengeländer, Laterne aus Glas mit Seelaterne als Licht und kleinem Dach (Muster 2).
 * Radius X = Radius unten, Höhe des Turms = 2 × Radius Y + 1.
 * @param {import("../core/state.js").Session} ses
 * @param {import("../core/state.js").Settings["shape"]} c
 */
function buildLighthouse(ses, c) {
  const t = targetOrAir(ses.player, ses.s);
  const base = t.hit ? t.adjacent : t.pos;
  const R0 = Math.max(2, c.rx);
  const H = Math.max(8, 2 * c.ry + 1);
  const p1 = picker(ses.s.pattern);
  const p2 = picker(ses.s.pattern2);
  const band = Math.max(1, c.band ?? 2) + 1;
  const dir = cardinal(ses.player.getViewDirection(), true);
  runEdit(ses.player, { label: "Leuchtturm", symmetry: true }, function* (es) {
    yield* lighthouseGen(es, base, R0, H, p1, p2, band, dir);
  });
}

/**
 * Leuchtturm aufbauen (Generator, auch für die Leuchtturm-Insel).
 * @param {import("../core/edit.js").EditSession} es
 * @param {{x:number, y:number, z:number}} base
 * @param {number} R0 @param {number} H
 * @param {() => BlockPermutation} p1 @param {() => BlockPermutation} p2
 * @param {number} band
 * @param {{x:number, z:number}} dir Blickrichtung (Tür zeigt zum Spieler)
 */
function* lighthouseGen(es, base, R0, H, p1, p2, band, dir) {
  const A = air();
  const P = (/** @type {string} */ id) => BlockPermutation.resolve(id);
  const glass = P("minecraft:glass");
  const bars = P("minecraft:iron_bars");
  const light = P("minecraft:sea_lantern");
  const deck = P("minecraft:smooth_stone");
  const rTop = Math.max(1.5, R0 * 0.65);
  for (let y = 0; y < H; y++) {
    const r = R0 + (rTop - R0) * (y / (H - 1));
    for (let dx = -R0; dx <= R0; dx++)
      for (let dz = -R0; dz <= R0; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > r + 0.5) continue;
        const x = base.x + dx;
        const z = base.z + dz;
        if (y === 0) es.set(x, base.y, z, p1());
        else if (d > r - 0.5) es.set(x, base.y + y, z, Math.floor((y - 1) / band) % 2 ? p2() : p1());
        else es.set(x, base.y + y, z, A);
      }
    yield;
  }
  // Tür zur Blickrichtung
  for (let y = 1; y <= 2; y++) es.set(base.x - dir.x * R0, base.y + y, base.z - dir.z * R0, A);
  // Galerie: Plattform 1 Block breiter als die Turmspitze, Eisengeländer am Rand
  const gy = base.y + H;
  const gr = Math.ceil(rTop) + 1;
  for (let dx = -gr; dx <= gr; dx++)
    for (let dz = -gr; dz <= gr; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > gr + 0.5) continue;
      es.set(base.x + dx, gy, base.z + dz, deck);
      if (d > gr - 0.5) es.set(base.x + dx, gy + 1, base.z + dz, bars);
    }
  yield;
  // Laterne: Glasring (3 hoch) um eine Seelaterne, darüber ein spitzes Dach aus Muster 2
  const lr = Math.max(1, Math.floor(rTop) - 0);
  for (let y = 1; y <= 3; y++)
    for (let dx = -lr; dx <= lr; dx++)
      for (let dz = -lr; dz <= lr; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > lr + 0.5) continue;
        es.set(base.x + dx, gy + y, base.z + dz, d > lr - 0.5 ? glass : !dx && !dz && y === 2 ? light : A);
      }
  for (let k = 0; k <= lr + 1; k++) {
    const r = lr + 1 - k;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.hypot(dx, dz) <= r + 0.3) es.set(base.x + dx, gy + 4 + k, base.z + dz, p2());
  }
}

/** @type {import("./registry.js").Tool} */
export const shapeTool = {
  id: "axiom:shape",
  name: "Formen",
  help: "Benutzen: Form am Blickziel platzieren. Schleichen+Benutzen: Form, Größe, hohl, Block wählen.",
  onUse(ses) {
    const c = { ...ses.s.shape };
    if (c.type === "pillar") return pillar(ses, c);
    if (c.type === "winding") return windingStairs(ses, c);
    if (c.type === "tower") return buildTower(ses, c);
    if (c.type === "lighthouse") return buildLighthouse(ses, c);
    if (c.type === "well") return buildWell(ses, c);
    if (c.type === "windmill") return buildWindmill(ses, c);
    if (c.type === "straight") return buildStraightStairs(ses, c);
    if (c.type === "pavilion") return buildPavilion(ses, c);
    if (c.type === "temple") return buildTemple(ses, c);
    if (c.type === "cloister") return buildCloister(ses);
    if (c.type === "portal") return buildPortal(ses, c);
    if (c.type === "chandelier") return buildChandelier(ses, c);
    if (c.type === "fountain") return buildFountain(ses, c);
    if (c.type === "outstair") return buildOutstairTower(ses, c);
    if (c.type === "pantheon") return buildPantheon(ses, c);
    if (c.type === "tunnel") return buildTunnel(ses, c);
    if (c.type === "keep") return buildKeep(ses, c);
    if (c.type === "waterwheel") return buildWaterwheel(ses, c);
    if (c.type === "campanile") return buildCampanile(ses, c);
    if (c.type === "triumph") return buildTriumph(ses, c);
    if (c.type === "amphitheater") return buildAmphitheater(ses);
    if (c.type === "colonnade") return buildColonnade(ses, c);
    if (c.type === "observatory") return buildObservatory(ses, c);
    if (c.type === "stepwell") return buildStepwell(ses, c);
    if (c.type === "greenhouse") return buildGreenhouse(ses);
    if (c.type === "adcolumn") return buildAdColumn(ses, c);
    if (c.type === "drawbridge") return buildDrawbridge(ses, c);
    if (c.type === "wellhouse") return buildWellhouse(ses, c);
    if (c.type === "ruin") return buildRuin(ses, c);
    if (c.type === "boathouse") return buildBoathouse(ses, c);
    if (c.type === "henge") return buildHenge(ses, c);
    if (c.type === "gardens") return buildGardens(ses, c);
    if (c.type === "stonebridge") return buildStoneBridge(ses, c);
    if (c.type === "plaza") return buildPlaza(ses, c);
    if (c.type === "market") return buildMarket(ses, c);
    if (c.type === "moat") return buildMoat(ses, c);
    if (c.type === "gardenlantern") return buildGardenLantern(ses, c);
    if (c.type === "torii") return buildTorii(ses, c);
    if (c.type === "jpbridge") return buildJapaneseBridge(ses, c);
    if (c.type === "tsukubai") return buildTsukubai(ses);
    if (c.type === "teahouse") return buildTeahouse(ses, c);
    if (c.type === "zengarden") return buildZenGarden(ses);
    if (c.type === "cherryalley") return buildCherryAlley(ses);
    if (c.type === "lanternpath") return buildLanternPath(ses, c);
    if (c.type === "windturbine") return buildWindTurbine(ses, c);
    if (c.type === "shipwreck") return buildShipwreck(ses, c);
    if (c.type === "balloon") return buildBalloon(ses, c);
    if (c.type === "sundial") return buildSundial(ses, c);
    if (c.type === "ferris") return buildFerrisWheel(ses, c);
    if (c.type === "maze") return buildMaze(ses);
    if (c.type === "carousel") return buildCarousel(ses, c);
    if (c.type === "lhisland") return buildLighthouseIsland(ses, c);
    if (c.type === "castleruin") return buildCastleRuin(ses, c);
    if (c.type === "watermill") return buildWatermill(ses, c);
    if (c.type === "statuefountain") return buildStatueFountain(ses, c);
    if (c.type === "cabin") return buildLoggerCabin(ses, c);
    if (c.type === "treehouse") return buildTreehouse(ses, c);
    if (c.type === "chapel") return buildChapel(ses, c);
    if (c.type === "station") return buildStation(ses, c);
    if (c.type === "farm") return buildFarm(ses, c);
    if (c.type === "crane") return buildHarborCrane(ses, c);
    if (c.type === "clockgate") return buildClockGate(ses, c);
    if (c.type === "arcadecourt") return buildArcadeCourt(ses);
    if (c.type === "bigobservatory") return buildBigObservatory(ses, c);
    if (c.type === "watergate") return buildWaterGate(ses, c);
    if (c.type === "winecellar") return buildWineCellar(ses, c);
    if (c.type === "dutchmill") return buildDutchMill(ses, c);
    if (c.type === "floatisland") return buildFloatingIsland(ses, c);
    if (c.type === "ramptemple") return buildRampTemple(ses, c);
    if (c.type === "uwdome") return buildUnderwaterDome(ses, c);
    if (c.type === "rocket") return buildRocketPad(ses, c);
    if (c.type === "rockcastle") return buildRockCastle(ses, c);
    if (c.type === "dam") return buildDam(ses, c);
    if (c.type === "cliffgardens") return buildCliffGardens(ses, c);
    if (c.type === "monastery") return buildMonastery(ses, c);
    if (c.type === "harbor") return buildHarbor(ses, c);
    if (c.type === "stilts") return buildStiltVillage(ses, c);
    if (c.type === "cablecar") return buildCableCar(ses, c);
    if (c.type === "millhill") return buildMillHill(ses, c);
    if (c.type === "rocktemple") return buildRockTemple(ses, c);
    if (c.type === "watercastle") return buildWaterCastle(ses, c);
    if (c.type === "summitobs") return buildSummitObservatory(ses, c);
    if (c.type === "clifflight") return buildCliffLighthouse(ses, c);
    if (c.type === "treevillage") return buildTreeVillage(ses, c);
    if (c.type === "romanfort") return buildRomanFort(ses, c);
    if (c.type === "tenshu") return buildJapaneseCastle(ses, c);
    if (c.type === "timbersquare") return buildTimberSquare(ses, c);
    if (c.type === "ballcourt") return buildBallCourt(ses, c);
    if (c.type === "longhouse") return buildLonghouse(ses, c);
    if (c.type === "greektheater") return buildGreekTheater(ses, c);
    if (c.type === "chasmbridge") return buildChasmBridge(ses, c);
    if (c.type === "circus") return buildCircusTent(ses, c);
    if (c.type === "viaduct") return buildViaduct(ses, c);
    if (c.type === "joust") return buildJoust(ses, c);
    if (c.type === "sunkentemple") return buildSunkenTemple(ses, c);
    if (c.type === "chalet") return buildChalet(ses, c);
    if (c.type === "egypt") return buildEgyptTemple(ses, c);
    if (c.type === "baroque") return buildBaroquePalace(ses, c);
    if (c.type === "hillhomes") return buildHillHomes(ses, c);
    if (c.type === "icebreaker") return buildIcebreaker(ses, c);
    if (c.type === "mushcave") return buildMushroomCave(ses, c);
    if (c.type === "starfort") return buildStarFort(ses, c);
    if (c.type === "clocktower") return buildClockTower(ses, c);
    if (c.type === "pyramidcity") return buildPyramidCity(ses, c);
    if (c.type === "quaycrane") return buildQuayCrane(ses, c);
    if (c.type === "longship") return buildLongship(ses, c);
    if (c.type === "lanterndome") return buildLanternDome(ses, c);
    if (c.type === "maya") return buildMaya(ses, c);
    if (c.type === "gate") return buildGate(ses, c);
    if (c.type === "pagoda") return buildPagoda(ses, c);
    if (c.type === "aqueduct") return buildAqueduct(ses, c);
    if (c.anchor === "sel") return buildInSelection(ses, c);
    if (c.anchor === "ab") return buildBetween(ses, c);
    const f = orientedShape(ses, c);
    let ctr = center(ses);
    if (c.confirm) {
      // Vorschau-Modus: 1. Klick merkt die Stelle, 2. Klick setzt die Form dort
      const lock = ses.shapeLock;
      if (!lock || system.currentTick > lock.until) {
        ses.shapeLock = { ctr, until: system.currentTick + 20 * 30 };
        msg(ses.player, "Vorschau: Form wird hier gesetzt – nochmal §ebenutzen§r zum Bauen, §eschlagen§r zum Abbrechen.");
        return;
      }
      ctr = lock.ctr;
      ses.shapeLock = undefined;
    }
    const keep = keepFn(f.inside, c);
    const e = f.ext;
    const paint = paintFn(ses, c, f.inside, -e.y, e.y);
    runEdit(
      ses.player,
      {
        label: "Form: " + (SHAPES.find((s) => s[0] === c.type)?.[1] ?? c.type),
        symmetry: true,
        region: { min: v(ctr.x - e.x, ctr.y - e.y, ctr.z - e.z), max: v(ctr.x + e.x, ctr.y + e.y, ctr.z + e.z) },
      },
      function* (es) {
        let n = 0;
        for (let x = -e.x; x <= e.x; x++)
          for (let z = -e.z; z <= e.z; z++)
            for (let y = -e.y; y <= e.y; y++) {
              if (!f.inside(x, y, z) || !keep(x, y, z)) continue;
              es.set(ctr.x + x, ctr.y + y, ctr.z + z, paint(x, y, z));
              if (++n % 256 === 0) yield;
            }
      }
    );
  },
  onHit(ses) {
    if (ses.shapeA) {
      ses.shapeA = undefined;
      msg(ses.player, "Punkt A verworfen.");
      return true;
    }
    if (!ses.shapeLock) return false;
    ses.shapeLock = undefined;
    msg(ses.player, "Vorschau abgebrochen.");
    return true;
  },
  preview(ses) {
    const c = ses.s.shape;
    if (["straight", "aqueduct", "tunnel", "colonnade", "stonebridge", "jpbridge", "cherryalley", "lanternpath"].includes(c.type) && ses.shapeA) markBlock(ses.player, "axiom:pos1", ses.shapeA);
    if (["temple", "cloister", "amphitheater", "greenhouse", "moat", "zengarden", "maze", "arcadecourt"].includes(c.type)) return; // die Auswahl ist schon sichtbar
    if (["pillar", "winding", "tower", "lighthouse", "well", "windmill", "straight", "pavilion", "lanterndome", "maya", "gate", "pagoda", "aqueduct", "portal", "chandelier", "fountain", "outstair", "pantheon", "tunnel", "keep", "waterwheel", "campanile", "triumph", "colonnade", "observatory", "stepwell", "adcolumn", "drawbridge", "wellhouse", "ruin", "boathouse", "henge", "gardens", "stonebridge", "plaza", "market", "gardenlantern", "torii", "jpbridge", "tsukubai", "teahouse", "cherryalley", "lanternpath", "windturbine", "shipwreck", "balloon", "sundial", "ferris", "carousel", "lhisland", "castleruin", "watermill", "statuefountain", "cabin", "treehouse", "chapel", "station", "farm", "crane", "clockgate", "bigobservatory", "watergate", "winecellar", "dutchmill", "floatisland", "ramptemple", "uwdome", "rocket", "rockcastle", "dam", "cliffgardens", "monastery", "harbor", "stilts", "cablecar", "millhill", "rocktemple", "watercastle", "summitobs", "clifflight", "treevillage", "romanfort", "tenshu", "timbersquare", "ballcourt", "longhouse", "greektheater", "chasmbridge", "circus", "viaduct", "joust", "sunkentemple", "chalet", "egypt", "baroque", "hillhomes", "icebreaker", "mushcave", "starfort", "clocktower", "pyramidcity", "quaycrane", "longship"].includes(c.type)) return markBlock(ses.player, "axiom:marker", center(ses));
    if (c.anchor === "sel") return; // die Auswahl ist schon sichtbar
    if (c.anchor === "ab") {
      // Punkt A und Linie zum Blickziel
      const t = targetOrAir(ses.player, ses.s);
      const B = t.hit ? t.pos : t.adjacent;
      markBlock(ses.player, "axiom:marker", B);
      const A = ses.shapeA;
      if (!A) return;
      markBlock(ses.player, "axiom:pos1", A);
      const L = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z);
      const n = Math.min(60, Math.ceil(L * 2));
      for (let i = 0; i <= n; i++) {
        const k = i / Math.max(1, n);
        spawn(ses.player, "axiom:pos2", v(A.x + 0.5 + (B.x - A.x) * k, A.y + 0.5 + (B.y - A.y) * k, A.z + 0.5 + (B.z - A.z) * k));
      }
      return;
    }
    const lock = ses.shapeLock && system.currentTick <= ses.shapeLock.until ? ses.shapeLock : undefined;
    const ctr = lock ? lock.ctr : center(ses);
    const particle = lock ? "axiom:pos2" : "axiom:marker";
    markBlock(ses.player, particle, ctr);
    const pts = shapeOutline(ses);
    if (!pts) {
      const e = orientedShape(ses, c).ext;
      drawFrame(ses.player, v(ctr.x - e.x, ctr.y - e.y, ctr.z - e.z), v(2 * e.x + 1, 2 * e.y + 1, 2 * e.z + 1), particle);
      return;
    }
    for (const [x, y, z] of pts) spawn(ses.player, particle, v(ctr.x + x + 0.5, ctr.y + y + 0.5, ctr.z + z + 0.5));
  },
  hud(ses) {
    const c = ses.s.shape;
    return `${SHAPES.find((s) => s[0] === c.type)?.[1]} ${c.rx * 2 + 1}×${c.ry * 2 + 1}×${c.rz * 2 + 1}${c.hollow ? " hohl" : ""}${c.yaw || c.tilt || c.roll ? ` · ↻${c.yaw ?? 0}/${c.tilt ?? 0}/${c.roll ?? 0}°` : ""}${c.anchor === "sel" ? " · in Auswahl" : ""} · §e${formatPattern(ses.s.pattern)}`;
  },
  async menu(ses) {
    const favs = ses.s.shapeFavs ?? [];
    if (!favs.length) return shapeSettings(ses);
    await menu(ses.player, "Formen", "Lieblingsform antippen = sofort benutzen.", [
      { text: "§lEinstellungen ändern", run: () => shapeSettings(ses) },
      ...favs.map((fv) => ({
        text: "★ " + fv.name + "\n§8" + (SHAPES.find((s) => s[0] === fv.cfg.type)?.[1] ?? fv.cfg.type),
        run: () => {
          Object.assign(ses.s.shape, fv.cfg);
          ses.shapeLock = undefined;
          ses.shapeA = undefined;
          markDirty(ses);
          msg(ses.player, `Lieblingsform §e${fv.name}§r gewählt.`);
        },
      })),
      {
        text: "§cLieblingsform löschen …",
        run: () =>
          menu(
            ses.player,
            "Lieblingsform löschen",
            "",
            favs.map((fv, i) => ({
              text: fv.name,
              run: () => {
                favs.splice(i, 1);
                ses.s.shapeFavs = favs;
                markDirty(ses);
                msg(ses.player, `„${fv.name}“ gelöscht.`);
              },
            }))
          ),
      },
    ]);
  },
};

/** Einstellungen des Formen-Werkzeugs. @param {import("../core/state.js").Session} ses */
async function shapeSettings(ses) {
  {
    const c = ses.s.shape;
    const r = await new Modal("Formen")
      .dropdown("type", "Form", SHAPES, c.type)
      .slider("rx", "Radius X (Torus: Ringradius)", 0, 64, 1, c.rx)
      .slider("ry", "Radius Y / Höhe (Torus: Rohrradius)", 0, 64, 1, c.ry)
      .slider("rz", "Radius Z", 0, 64, 1, c.rz)
      .toggle("same", "Alle Radien = Radius X (gleichmäßig)", c.rx === c.ry && c.ry === c.rz)
      .toggle("hollow", "Hohl", c.hollow)
      .slider("thick", "Wandstärke (wenn hohl)", 1, 8, 1, c.thick)
      .dropdown(
        "open",
        "Hohl: offen lassen",
        [
          ["none", "Nichts (rundum zu)"],
          ["bottom", "Boden offen"],
          ["top", "Deckel offen"],
          ["both", "Boden & Deckel offen (Röhre)"],
        ],
        c.open ?? "none"
      )
      .toggle("wire", "Nur Kanten (Drahtgitter) – gut für Quader, Pyramide, Prisma", c.wire ?? false)
      .dropdown(
        "anchor",
        "Platzierung",
        [
          ["center", "Mittelpunkt am Blickziel"],
          ["base", "Auf dem Boden stehend"],
          ["sel", "In die Auswahl einpassen (Größe = Auswahl)"],
          ["ab", "Von Punkt A nach Punkt B ziehen (2× benutzen)"],
        ],
        c.anchor
      )
      .toggle("look", "Nach Blickrichtung drehen (Bogen/Prisma stehen quer zu dir)", c.look)
      .slider("yaw", "Drehen (Grad, um die senkrechte Achse)", 0, 345, 15, c.yaw ?? 0)
      .slider("tilt", "Nach vorne kippen (Grad)", 0, 345, 15, c.tilt ?? 0)
      .slider("roll", "Zur Seite neigen (Grad)", 0, 345, 15, c.roll ?? 0)
      .slider("pitch", "Spirale: Höhe pro Umdrehung", 3, 40, 1, c.pitch)
      .slider("sides", "Vieleck-Turm: Anzahl Ecken", 3, 12, 1, c.sides)
      .slider("step", "Stufenpyramide: Stufenhöhe", 1, 8, 1, c.step)
      .toggle("roof", "Turm: mit Spitzdach (Muster 2)", c.roof !== false)
      .toggle("rail", "Wendeltreppe: mit Geländer", c.rail !== false)
      .toggle("confirm", "Vorschau-Modus: 1. Benutzen zeigt die Form, 2. Benutzen baut sie", c.confirm)
      .dropdown(
        "material",
        "Material",
        [
          ["single", "Ein Muster"],
          ["gradient", "Verlauf: unten Muster 1 → oben Muster 2"],
          ["rim", "Rand aus Muster 2, innen Muster 1"],
          ["stripesH", "Streifen waagerecht (Muster 1 / 2)"],
          ["stripesV", "Streifen senkrecht (Muster 1 / 2)"],
          ["checker", "Schachbrett (Muster 1 / 2)"],
          ["ribs", "Rippen rundherum (Muster 2, Anzahl = Ecken-Regler)"],
          ["timber", "Fachwerk: Balken & Kreuze aus Muster 2, Felder aus Muster 1"],
          ["carve", "Ausschneiden: Form wird zu Luft (Loch, Tunnel)"],
        ],
        c.material ?? "single"
      )
      .slider("band", "Streifen/Schachbrett/Fachwerk: Breite", 1, 8, 1, c.band ?? 1)
      .toggle("pat", "Danach Block/Muster wählen", false)
      .toggle("fav", "Diese Einstellungen als Lieblingsform speichern", false)
      .text("favName", "Name der Lieblingsform", "z.B. Turmdach", "")
      .show(ses.player);
    if (!r) return;
    Object.assign(c, { look: r.look, pitch: r.pitch, sides: r.sides, step: r.step, type: r.type, rx: r.rx, ry: r.same ? r.rx : r.ry, rz: r.same ? r.rx : r.rz, hollow: r.hollow, thick: r.thick, anchor: r.anchor, open: r.open, wire: r.wire, confirm: r.confirm, yaw: r.yaw, tilt: r.tilt, roll: r.roll, material: r.material, band: r.band, roof: r.roof, rail: r.rail });
    ses.shapeLock = undefined;
    markDirty(ses);
    if (r.fav) saveFavorite(ses, String(r.favName ?? ""));
    if (r.pat) await patternMenu(ses);
    if (r.pat && c.material && c.material !== "single") await patternMenu(ses, "pattern2");
  }
}

/** Aktuelle Form als Lieblingsform merken (max. 12, gleicher Name wird ersetzt). @param {import("../core/state.js").Session} ses @param {string} name */
export function saveFavorite(ses, name) {
  const c = ses.s.shape;
  const label = name.trim() || (SHAPES.find((s) => s[0] === c.type)?.[1] ?? c.type) + ` ${c.rx * 2 + 1}×${c.ry * 2 + 1}×${c.rz * 2 + 1}`;
  const favs = (ses.s.shapeFavs ?? []).filter((f) => f.name !== label);
  favs.unshift({ name: label, cfg: { ...c } });
  ses.s.shapeFavs = favs.slice(0, 12);
  markDirty(ses);
  msg(ses.player, `Lieblingsform §e${label}§r gespeichert – Schleichen + Benutzen zeigt deine Lieblingsformen.`);
}
