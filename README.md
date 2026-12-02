# Axiom Bedrock

Ein Add-on für **Minecraft Bedrock Edition** (Konsole, Handy, PC), das die wichtigsten Bauwerkzeuge der Java-Mod
[Axiom](https://axiom.moulberry.com/) nachbildet: Auswahl-Werkzeuge, Formen, Modellieren, Malen, Terrain,
Zwischenablage mit Drehen/Spiegeln, Blaupausen, Rückgängig/Wiederherstellen, Symmetrie und vieles mehr.

Alles wird mit **Werkzeug-Items** und **Menüs** bedient, damit es auch mit dem **Controller** gut funktioniert.

> **Download:** [`dist/AxiomBedrock.mcaddon`](dist/AxiomBedrock.mcaddon) (enthält Verhaltens- und Ressourcenpaket)

---

## Installation

### Auf Handy oder PC (Windows)
1. `AxiomBedrock.mcaddon` herunterladen und öffnen → Minecraft importiert beide Pakete automatisch.
2. Neue Welt erstellen (oder bestehende bearbeiten):
   - **Kreativmodus** empfohlen
   - Unter **Verhaltenspakete** → „Axiom Bedrock (Verhalten)“ aktivieren (das Ressourcenpaket wird automatisch mit aktiviert)
   - **Experimente müssen NICHT eingeschaltet werden** – das Add-on nutzt nur stabile Schnittstellen.
3. Welt starten. Du bekommst automatisch das **Axiom-Menü**-Item.

### Auf Konsole (Xbox, PlayStation, Switch)
Konsolen erlauben keinen direkten Import von Add-on-Dateien. Der offizielle Weg ist ein **Realm**:

1. Auf einem **Handy/Tablet oder PC** mit Minecraft (gleiches Microsoft-Konto) das Add-on wie oben importieren
   und eine Welt mit aktiviertem Verhaltenspaket erstellen. Einmal kurz betreten.
2. In Minecraft: **Spielen → Realms → dein Realm bearbeiten (Stift) → Welt ersetzen** → die eben erstellte Welt wählen.
3. Auf der Konsole dem Realm beitreten – die Werkzeuge sind da.

Alternativen: Die Welt auf dem Handy/PC hosten und von der Konsole als Freund beitreten (benötigt ein zweites Konto),
oder einen eigenen Bedrock-Server mit dem Add-on betreiben.

---

## Schnellstart

> **Neu: Editor-Modus (wie bei Axiom).** Axiom-Menü → „Editor-Modus an“ (oder `/axiom:editor`): Deine Hotbar wird zur
> Werkzeugleiste – Tasten **1–8** = Werkzeuge, **9** = **Übersicht** mit allen Werkzeugen (mit Bildern, nach Gruppen)
> und den wichtigsten Aktionen. In der Übersicht ein Werkzeug antippen = es auf die gewählte Taste legen. Dort gibt es
> auch die **Vogelperspektive** (Kamera schaut von oben auf deinen Bau). Ausschalten gibt dir deine Hotbar zurück.
> Ideal mit Tastatur & Maus: Rechtsklick = Benutzen, Linksklick = Schlagen, Shift = Schleichen.

> **Neu: das Axiom-Handbuch.** Beim Betreten bekommst du ein Buch. Benutze es – dann klappt ein großes 3D-Buch vor
> dir auf, das alle Werkzeuge mit Bildern erklärt. **Schlagen** oder **Benutzen** auf das Buch = umblättern,
> **Schleichen + Schlagen** = zurück, das Buch-Item nochmal benutzen = schließen. Ideal, um es Freunden zu zeigen.

![Handbuch-Seiten](docs/handbuch.png)

1. **Axiom-Menü** benutzen → **Werkzeuge holen → Alle Werkzeuge**.
2. Mit der **Box-Auswahl** zweimal auf Blöcke zielen und benutzen → Bereich ist markiert (Partikel-Rahmen).
3. Mit einem Axiom-Werkzeug einen Block **schlagen** → dieser Block wird dein aktiver Block (Pipette).
4. **Axiom-Menü → Auswahl bearbeiten → Füllen**.
5. Fehler gemacht? **Rückgängig**-Werkzeug benutzen (Schleichen + Benutzen = Wiederherstellen).

### Steuerung (für alle Werkzeuge gleich)

| Aktion | Controller | Wirkung |
|---|---|---|
| **Benutzen** | linker Trigger (LT / L2 / ZL) | Hauptaktion des Werkzeugs – Pinsel-Werkzeuge: **gedrückt halten** |
| **Schleichen + Benutzen** | Stick drücken + LT | Einstellungen des Werkzeugs |
| **Schlagen** | rechter Trigger (RT / R2 / ZR) | Pipette (Block übernehmen) oder Zusatzaktion |

Werkzeuge haben eine **sehr große Reichweite** (Standard 160 Blöcke, einstellbar bis 512).
In der Aktionsleiste siehst du immer das aktuelle Werkzeug und seine Einstellungen.

---

## Werkzeuge

| Werkzeug | Was es macht |
|---|---|
| **Axiom-Menü** | Hauptmenü: Werkzeuge, Block/Muster, Maske, Auswahl, Zwischenablage, Verlauf, Fähigkeiten, Symmetrie, Ansichten, Welt, Hotbar-Sätze, Hilfe |
| **Box-Auswahl** | Ecke 1 und Ecke 2 setzen (Benutzen). Schlagen setzt Ecke 1 auf kurze Distanz. |
| **Magische Auswahl** | Wählt verbundene Blöcke automatisch: gleicher Blocktyp, sichtbare Oberfläche, oder alle festen Blöcke. |
| **Pinsel-Auswahl** | Freihand-Auswahl: mit dem Pinsel über Blöcke „malen“. |
| **Baumeister** | Fügt die Zwischenablage am Blickziel ein (mit Vorschau-Rahmen). Schlagen = 90° drehen. Einstellungen: Spiegeln, Luft mit einfügen, Kreaturen, Höhenversatz. |
| **Formen** | Kugel/Ellipsoid, Halbkugel, Quader, Zylinder, Kegel, Pyramide, **Heißluftballon** (über dem Ziel schwebender Korb aus Muster 2 mit Laterne als Brenner, an vier Seilen eine hohle Hülle aus bunten Wollstreifen mit Öffnung unten; Radius X = Ballonradius, Radius Y = Schwebehöhe), **Sonnenuhr-Platz** (runder Platz aus Muster 1 mit Rand aus Muster 2, zwölf Stundensteine – Mittag im Norden aus Gold – und ein dreieckiger Zeiger, der nach Norden ansteigt; Radius X = Radius), **Windrad** (modern: Fundament, schlanker Turm aus Muster 1, Gondel mit roter Warnleuchte, Nabe aus Muster 2 und drei lange Rotorblätter zu dir; Radius Y × 4 = Turmhöhe, Radius X × 2 = Blattlänge), **Schiffswrack** (gekippter Holzrumpf aus Muster 1 quer vor dir, halb im Boden versunken, mit Löchern, Deckresten, Truhe, abgebrochenem Mast aus Muster 2 und umgestürztem Mast-Oberteil daneben), **Kirschblüten-Allee** (Punkt A, dann Punkt B: drei Blöcke breiter Weg aus Muster 1, der dem Boden folgt, beidseits alle 5 Blöcke ein Kirschbaum mit breiter, hängender Krone, Rosablüten am Boden und auf dem Weg), **Steinlaternen-Weg** (Punkt A, dann Punkt B: Trittsteine aus Muster 2 bündig im Boden und Gartenlaternen aus Muster 1 im Wechsel links und rechts; Radius Y = Schafthöhe), **Teehaus** (japanisches Haus auf Stelzen aus Muster 2 mit Boden und umlaufender Veranda aus Muster 1, Wänden aus Birkenholz und weißen Papierwänden, offener Schiebetür mit Stufen zu dir, Laterne innen und Walmdach aus Schieferziegeln mit hochgezogenen Ecken; Radius X/Z = Größe, Radius Y = Wandhöhe), **Zen-Steingarten** (in eine Box-Auswahl: geharkter Kies in Streifen und Ringen um Felsgruppen, Moosinseln mit Farnen, Einfassung aus Muster 1), **Japanische Brücke** (Punkt A, dann Punkt B: hoch gewölbte Holzbrücke aus Muster 1, begehbar mit Treppenstufen, darunter frei, rotes Geländer aus Karmesin-Zaun mit hohen Endpfosten; Radius X = halbe Breite, Radius Y = Bogenhöhe), **Tsukubai** (japanisches Steinbecken aus Muster 1 mit Wasser, bemoosten Seitensteinen, Bambuspfosten mit Rohr über dem Becken, Kiesbett, Moos mit Farnen und Trittsteinen zu dir hin), **Gartenlaterne** (kleine japanische Steinlaterne: Sockel, Schaft aus Muster 1, Lichtkammer mit Laterne und offenen Seiten, breites Dach mit hochgezogenen Ecken und Knauf; Radius Y = Schafthöhe), **Torii-Tor** (japanisches Tor quer vor dir: zwei Säulen und unterer Querbalken aus Muster 1, oberer Balken mit geschwungenen Enden aus Muster 2; Radius X = halbe Breite, Radius Y = halbe Höhe), **Marktstände** (Reihe kleiner Stände mit Theke und gestreiften Stoffdächern; Radius X = Anzahl), **Burggraben** (in eine Box-Auswahl: Wassergraben ringsum, Mauer mit Zinnen innen, Brücke und Tor auf deiner Seite; Radius X = Grabenbreite), **Steinerne Bogenbrücke** (Punkt A, dann Punkt B: massive Brücke aus Muster 1 vom Grund bis zur Fahrbahn mit mehreren Rundbögen und Brüstung), **Dorfplatz** (runder Pflasterplatz mit Brunnen, Bänken und Laternen), **Hängende Gärten** (gestufter Bau aus Muster 1 mit Beeten auf jeder Terrasse, herabhängenden Ranken und Baum oben), **Kristall** (Büschel spitzer Zacken in alle Richtungen, z.B. aus Amethyst – Radius Y = Größe, Radius X = Dicke der Zacken), **Bootshaus** (vom Ufer aus aufs Wasser zielen: Haus auf Pfählen mit offener Bootsrinne, Laufstegen, Tor zur Wasserseite, Tür zum Ufer und Satteldach), **Steinkreis** (Ring aus großen Steinen mit Decksteinen und Mittelstein; Ecken-Regler × 2 = Anzahl Steine), **Brunnenhaus** (Fachwerkhäuschen mit Tür, Fenstern, Satteldach und Dachreiter mit Glocke; Radius X/Z = Größe, Radius Y = Wandhöhe), **Turmruine** (halb eingestürzter Rundturm mit unregelmäßiger Mauerkrone, Löchern, Moos und Schutt), **Zugbrücke** (Mauerstück mit rundem Tor und Zinnen, davor ein Graben mit Wasser und eine hochgeklappte Brücke aus Muster 2 an Ketten), **Gewächshaus** (in eine Box-Auswahl: Glaswände und Glas-Satteldach mit Pfosten und First aus Muster 1, Tür, Kiesweg und Beete mit Pflanzen), **Litfaßsäule** (runde Säule mit Sockel und Kappe aus Muster 1 und bunten Beton-Streifen), **Sternwarte** (Rundturm mit Tür und Plattform, Kuppel aus Muster 2 mit Spalt zu dir und einem Fernrohr aus Eisen), **Stufenbrunnen** (in den Boden versenkter, eckiger Brunnen mit Terrassen, Treppen an allen Seiten und Wasserbecken unten; Radius X = Breite, Radius Y = Tiefe), **Amphitheater** (in eine Box-Auswahl: ovale Arena mit Sand, ringsum nach außen ansteigende Sitzreihen aus Treppenblöcken, Außenmauer und zwei Eingänge), **Säulenreihe mit Gebälk** (Punkt A, dann Punkt B: alle 3 Blöcke eine Säule aus Muster 1, oben ein durchgehender Balken aus Muster 2), **Glockenturm** (schlanker, eckiger Turm mit Tür, offener Glockenstube mit hängender Glocke und Pyramidendach aus Muster 2), **Triumphbogen** (breiter Bau mit großem Rundbogen, zwei Seitenbögen und Aufsatz aus Muster 2, steht vor dir), **Burgfried** (eckiger, hohler Turm mit Tür und Schießscharten, innen eine Treppe an den Wänden entlang bis zur Dachluke, oben Zinnen; Radius X = halbe Breite, Radius Y = Höhe), **Wasserrad** (Rad mit zwei Kränzen, Speichen und Schaufeln aus Muster 1 und einer Achse aus Muster 2, steht vor dir; Radius X = Größe), **Kuppelhalle** (Rundbau wie das Pantheon: runde Mauer mit Tür, Kuppel aus Muster 2 mit Oberlicht und Säulenvorhalle mit Giebel zu dir; Radius X = Größe), **Gewölbe-Tunnel** (Punkt A, dann Punkt B: gemauerter Tunnel mit Rundbogen-Querschnitt, der von A nach B gleichmäßig steigt oder fällt, mit Laternen im Scheitel; Radius X = halbe Innenbreite, Radius Y = Wandhöhe), **Turm mit Außentreppe** (runder, hohler Turm mit Tür, außen läuft eine Treppe aus echten Treppenblöcken im Kreis bis zur Plattform mit Zinnen; Radius X = Turmradius, Radius Y = Höhe), **Säule mit Rillen** (runde Säule mit senkrechten Rillen, eckigem Sockel und Kapitell – mit Material „Rippen“ zweifarbig), **Zierbrunnen** (rundes Becken mit Wasser, darüber eine oder zwei Schalen mit Wasser an einer Säule und eine Quelle oben; Radius X = Größe), **Verdrehter Turm** (Vieleck-Turm, der sich nach oben um 90° dreht – Ecken über den Ecken-Regler), **Kronleuchter** (an die Decke zielen: Kette, Ring mit Kreuzstreben aus Muster 1 und hängende Laternen; Radius X = Ring, Radius Y = Kettenlänge, Ecken = Anzahl Laternen), **Zahnrad** (flaches Rad mit Zähnen – Anzahl über den Ecken-Regler – und Loch in der Mitte), **Armillarsphäre** (drei gekreuzte Ringe, ein schräger Ring und eine kleine Kugel in der Mitte – Deko-Form, Radius X = Größe, lässt sich drehen und mit Materialien bemalen), **Obelisk** (vierkantiger Schaft, nach oben schmaler, mit kleiner Pyramiden-Spitze – geht auch gedreht, hohl, „von A nach B“ und mit Verlauf/Rand-Material), Torus, Bogen, Prisma (Dach), Spirale (Wendelrampe, Steigung einstellbar), Säule mit Sockel & Kapitell (bis zum Boden), **Wendeltreppe** aus echten Treppenblöcken um eine Mittelsäule, **Zwiebelturm** (bauchige Kuppel mit Spitze), **Spitzbogen** (gotisches Fenster/Tor – mit Material „Ausschneiden“ direkt in eine Wand schneiden), **Rosettenfenster** (Maßwerk-Rad mit Ring, Nabe und Speichen, Anzahl über den Ecken-Regler), **Tonnengewölbe** und **Kreuzgewölbe** (gewölbte Decke – am besten mit „In die Auswahl einpassen“ in den Deckenbereich einer Halle), **Turm** (Rundturm mit Boden, Tür, Schießscharten, Zinnen und Spitzdach aus Muster 2), **Aquädukt** (Punkt A, dann Punkt B: zwei Reihen Rundbögen übereinander – unten große, oben kleine – mit Gesims und einer Wasserrinne obendrauf; Breite = 2 × Radius X + 1, Höhe = 2 × Radius Y + 1), **Pagode** (mehrere Etagen aus Muster 1, jede schmaler als die darunter, mit Tür zu dir und Fenstern, über jeder Etage ein überstehendes Dach aus Muster 2 mit hochgezogenen Ecken, oben Spitzdach mit goldener Spitze; Radius X = halbe Breite, Radius Y = Anzahl Etagen), **Burgtor** (Torhaus aus Muster 1 mit Rundbogen-Durchgang in Blickrichtung, halb heruntergelassenem Fallgitter, Zinnen und zwei runden Flankentürmen; Radius X = halbe Breite, Radius Y = Höhe, Radius Z = halbe Tiefe), **Maya-Pyramide** (Stufenpyramide aus Muster 1 mit breiten Treppen aus echten Treppenblöcken an allen vier Seiten und einem Tempel aus Muster 2 mit vier Türen und Dachkamm; Radius X = halbe Breite, „Stufenhöhe“ = Höhe jeder Stufe), **Kuppel mit Laterne** (wie bei Kirchen: Tambour aus Muster 1 mit Fensterkranz – Anzahl über den Ecken-Regler –, hohle Kuppel aus Muster 2 mit Öffnung oben und ein Laternen-Türmchen aus Pfosten, Glas und Licht mit Spitzdach und Blitzableiter; Radius X = Kuppel, Radius Y = Tambour-Höhe), **Portal-Rahmen** (Torbogen quer vor dir: Öffnung mit Rundbogen aus Muster 2, z.B. lila Glas, Rahmen aus Muster 1 mit leuchtendem Schlussstein und Säulen mit Lampen), **Kreuzgang** (in eine Box-Auswahl: Außenmauer mit Türen, überdachter Umgang mit Pultdach aus Muster 2 und Bogenreihe zum Innenhof, im Hof Gras mit Wegkreuz aus Kies), **Säulenhalle / Tempel** (in eine Box-Auswahl: Stufen-Sockel, Säulenreihe rundherum, Gebälk und Giebeldach aus Muster 2 – First entlang der längeren Seite, „Dach“ aus = Flachdach), **Pavillon** (erhöhter Boden, Säulen an den Ecken eines Vielecks – Anzahl über den Ecken-Regler –, Zaun-Geländer mit Eingang zu dir und Zeltdach), **Gerade Treppe** (Punkt A unten, Punkt B oben – echte Treppenblöcke passend zum Muster, Podest alle 8 Stufen, massive Wange darunter, Breite = 2 × Radius X + 1), **Windmühle** (Turm mit Kegeldach und vier Flügeln mit Segeln, zu dir gedreht), **Brunnen** (Schacht mit Wasser, gemauerter Rand, Pfosten und Dach – rund oder mit „4 Ecken“ eckig), **Leuchtturm** (nach oben schmaler, gestreift aus Muster 1/2, Galerie mit Geländer, Glas-Laterne mit Seelaterne, Dach) – die Wendeltreppe bekommt auf Wunsch ein **Geländer** (Holz → passender Zaun, sonst Eisengitter), Keil/Rampe, Dreieck-Pyramide (Tetraeder), Doppelpyramide (Oktaeder), Vieleck-Turm (3–12 Ecken), Stufenpyramide, Rohr/Walze (liegend), Scheibe, Kegelstumpf, Stern, Herz und Kreuz. Jede Form lässt sich in 15°-Schritten **drehen, nach vorne kippen und zur Seite neigen** (z.B. schräger Zylinder oder liegender Kegel); mit Platzierung **„In die Auswahl einpassen“** füllt die Form genau die aktuelle Auswahl aus (Kuppel, Bogen, Keil stehen dabei auf dem Boden der Auswahl). Mit **„Von Punkt A nach Punkt B ziehen“** legst du Zylinder, Kegel, Pyramide, Quader usw. zwischen zwei Punkte (auch schräg – z.B. Stützbalken oder ein Kegel als Turmspitze, Schlagen verwirft Punkt A). **Hohl** lässt sich mit offenem Boden, offenem Deckel oder beidem (Röhre) bauen, **Nur Kanten** baut ein Drahtgitter (ideal für Quader, Pyramide, Prisma). **Material:** ein Muster, **Verlauf** von unten (Muster 1) nach oben (Muster 2) oder **Rand** aus Muster 2 mit Füllung aus Muster 1, **Streifen** (waagerecht/senkrecht) oder **Schachbrett** mit einstellbarer Breite, **Fachwerk** (Balken, Ständer und Andreaskreuze aus Muster 2, Felder aus Muster 1 – z.B. mit „In die Auswahl einpassen“ auf eine Wand), **Rippen** (senkrechte Bänder rundherum, Anzahl über den Ecken-Regler – z.B. Kuppel mit goldenen Rippen) – oder **Ausschneiden**: die Form wird zu Luft (Fensteröffnung in einer Kuppel, Tunnel durch einen Berg, z.B. mit „Von A nach B“). **Lieblingsformen:** Einstellungen unter einem Namen speichern (bis 12) und per Schleichen + Benutzen mit einem Tipp wieder wählen. Ein **Partikel-Umriss** zeigt die Form vor dem Bauen am Blickziel; im **Vorschau-Modus** merkt sich der 1. Klick die Stelle und der 2. Klick baut (Schlagen bricht ab) – massiv oder hohl, mittig oder auf dem Boden, auf Wunsch quer zur Blickrichtung gedreht. |
| **Modellieren** | Aufbauen, Abtragen, Glätten, Schmelzen/Erodieren, Auffüllen, Felsen, Aufrauen, Verzerren, Zerbrechen – optional mit unregelmäßigem Rand. |
| **Maler** | Oberfläche bemalen, nur Oberseite, alles ersetzen, Rauschen-Maler (2 Muster), Höhenverlauf, nach Neigung (flach Gras, steil Stein), Streuen (z.B. Gras & Blumen verteilen), Flutfüllung (See/Becken ab Blickziel füllen), Säubern (Pflanzen/Wasser weg). |
| **Terrain** | Gelände anheben, absenken, einebnen, glätten, Hügel, Terrassen, **Terrassenfelder** (ganz ebene Stufen mit Stützmauern, Mauerblock wählbar) – mit **Pinselform** Weich, Spitz (Gipfel), Rund (Kuppel), Plateau (flach oben) oder Hart. Dazu Stempel für **Berg**, **Krater**, **Vulkan** (wahlweise als **Lava-Vulkan** mit Lavasee im Krater, Magma am Rand, Basalt & Schwarzstein an den Flanken), **Hochplateau**, **Insel** (mit Sandstrand), **Schlucht** (in Blickrichtung, wahlweise mit Fluss am Grund und Kies-Ufern), **Düne** (Sand, flach vorne & steil hinten), **Schneegipfel** (Gras, Fels, Schnee), **Klippe** (Felswand quer vor dir), **Felsbogen** (natürlicher Steinbogen, Füße bis zum Boden), **Höhleneingang** (Stollen in Blickrichtung in den Hang), **Felsnadeln** (mehrere schlanke Steinsäulen mit Deckstein, auf Sand aus geschichtetem Sandstein), **Gletscher** (Eiszunge in Blickrichtung, oben Schnee, vorne blankes Eis), **Eisberg** (auf Wasser zielen – Eisgipfel über und großer Eiskörper unter Wasser) und **Wasserfall** (auf eine Felswand zielen) – je ein Klick – sowie **Treppen an Stufenkanten** (setzt passende Treppen oder wahlweise Stufen-Platten vor 1-Block-Stufen). **Biom-Malen** (Schalter im Menü) färbt beim Terraformen automatisch passend: Gras mit Erde darunter, Sand am Wasser, Stein/Andesit an steilen Hängen, Kies an mittleren Hängen und Schnee über der einstellbaren Schneegrenze; Modus „Nur Oberfläche anpassen“ färbt ohne die Höhe zu ändern. Bauwerke bleiben unberührt. **Stempel einstellbar:** Zackigkeit (0 = glatt), Drehung (in 15°-Schritten, 0 = Blickrichtung) und Streckung (bis dreimal so lang, z.B. Bergkamm oder lange Insel); ein Partikel-Umriss zeigt Grundriss und Längsachse vor dem Setzen. **Blumenwiese:** Pinsel, der Blumen in natürlichen Gruppen auf freie Grasblöcke setzt – im Tal Mohn, Löwenzahn und Tulpen, auf der Wiese Margeriten und Zierlauch, oben Kornblumen und Maiglöckchen; Dichte = Stärke. **Sumpf:** auf den Boden zielen – flache Wasserläufe zwischen Schlamm- und Grasinseln auf Zielhöhe, mit Seerosen, Seegras, Mangrovenwurzeln und Schilf (Zuckerrohr) am Ufer. **Oase:** auf Sand zielen – in der Mitte ein runder See (bis 3 tief, Sandgrund, Seerosen, Seegras) auf Zielhöhe, rundherum ein grünes Ufer mit Gras, Farn, Schilf am Wasser und Palmen, außen sanfter Übergang in den Sand; Radius = Größe. **Badlands-Pinsel:** färbt freiliegende Hänge in waagerechte, leicht gewellte Terrakotta-Schichten (orange, rot, weiß, braun, gelb, hellgrau), flache Oberseiten werden roter Sand. **Bepflanzen:** Bäume (Eiche, Birke, Fichte – hoch oben nur Fichten), Büsche, Gras und Blumen auf Gras/Erde im Radius; Art wählbar (Gemischt, Laubwald, Nadelwald, Wiese), Stärke = Dichte, Blätter zerfallen nicht. **See:** in eine Mulde zielen – sie wird bis genau zum niedrigsten Rand mit Wasser gefüllt (Grund wird Sand, tiefe Stellen Kies; nichts läuft über). **Erosion:** „Regen“ lässt Tropfen den Hang hinunterlaufen, die Rinnen auswaschen und den Boden in Senken ablagern; „Wind/Schmelzen“ rundet Spitzen und Grate ab und füllt kleine Löcher. |
| **Extrudieren** | Zieht eine ganze Fläche verbundener Blöcke um eine Schicht heraus bzw. drückt sie hinein. |
| **Pfad** | Punkte setzen und als gerade Linie oder weiche Kurve bauen. Im Menü außerdem **Lasso** (Fläche innerhalb der Punkte auswählen), **Brücke** (Belag mit Bogen, Geländer und Stützpfeilern) und **Fluss** (Flussbett mit Wasser entlang der Punkte, Breite/Tiefe/Bett-Block einstellbar). – rund (auch hohl als Röhre) oder flach als Straße/Rampe mit Unterbau bis zum Boden.  Flüsse bekommen auf Wunsch ein **Sandufer**. **Wasserfall-Kaskade** entlang der Punkte (oben anfangen): an jedem Punkt ein Becken mit bemoostem Rand, dazwischen Rinnen, durch die das Wasser über die Geländestufen hinunterfällt. **Trampelpfad** entlang der Punkte: folgt dem Boden (Höhe der Punkte egal), als Erdweg, Kiesweg oder bemoostes Pflaster mit ausgefransten Rändern, Gras auf dem Weg verschwindet – auch als **Kamelpfad** aus festgetretenem Sand durch Dünen. **Stadtmauer** entlang der Punkte: Mauer vom Boden bis zum Wehrgang (Höhe & Dicke einstellbar), Zinnen auf beiden Seiten, runde hohle Türme an jedem Punkt. **Hängebrücke** vom ersten zum letzten Punkt: Belag (Muster 1), Pfeilertürme an beiden Enden bis zum Boden (Muster 2), Tragketten im Bogen und Hängeketten. **Bogengang (Arkaden)** entlang der Punkte: Säulen (Muster 2) im einstellbaren Abstand, dazwischen Rundbögen und ein Balken (Muster 1), Höhe und Wandtiefe einstellbar. **Fluss mit Insel und Kiesbank** entlang der Punkte (oben anfangen): Fluss, der dem Boden folgt und sich im mittleren Abschnitt um eine bewaldete Insel mit Kiesbänken an Rand und Spitzen teilt (Breite der Arme und der Insel einstellbar). **Quelltopf** am ersten Punkt: kreisrunder, trichterförmig tiefer, klarer Quellsee mit türkisem Grund aus Prismarin und Ton, bemoosten Steinen am Rand; bei weiteren Punkten fließt ein Bach ab (Radius, Tiefe und Bachbreite einstellbar). **Bach mit Trittsteinen** entlang der Punkte (oben anfangen): flacher Bach, der dem Boden folgt und Hügel durchschneidet, mit Kiesbett, Ufer aus Kies und Bruchstein, Schilf und Reihen von Trittsteinen quer durchs Wasser; Breite, Abstand der Trittsteine und Schilf einstellbar. **Küste** entlang der Punkte: die Punkte sind die Uferlinie, auf der Meerseite wird das Wasser nach außen tiefer (Sand, draußen Kies), an Land entsteht ein **Sandstrand**, eine **Felsklippe** (Höhe einstellbar) oder eine **Dünenküste** (hinter dem Strand ein Gürtel aus Sandhügeln mit Strandhafer und toten Büschen, der in die Wiese übergeht; Dünenhöhe = halbe Klippenhöhe). **Steilküste mit Höhlen** entlang der Punkte: hohe Felswand mit Gras oben und Brandungshöhlen auf Wasserhöhe, davor tieferes Wasser mit Felsnadeln (Wandhöhe und Meeresbreite einstellbar). **Klamm** entlang der Punkte: enge, tiefe Schlucht mit Bach über Kiesgrund, bemoosten Felswänden und Farn oben (Breite und Tiefe einstellbar). **Vulkanische Spalte** entlang der Punkte: schmale, tiefe Erdspalte mit Lava am Grund und Rändern aus Basalt, Schwarzstein und Magma (Breite und Tiefe einstellbar). **Fjord** entlang der Punkte (vom Land zum Meer): schmale, tiefe Meeresbucht mit U-förmigem Grund, die zum Meer hin breiter und tiefer wird, zwischen steilen Felswänden mit Gras oben (Breite und Wandhöhe einstellbar). **Holzsteg** entlang der Punkte: Bohlenweg aus Muster 1 auf Pfählen aus Muster 2 bis zum Grund, mit Zaungeländer. **Hafenmole** entlang der Punkte: Damm aus Muster 1 vom Meeresgrund bis über das Wasser, mit niedriger Brüstung und einem Leuchtfeuer (Säule mit Seelaterne) am letzten Punkt. **Natürliche Felsbrücke** vom ersten zum letzten Punkt: unregelmäßiger Felsbogen mit Füßen im Boden und etwas Gras oben, auf Wunsch mit Flussbett quer darunter (Höhe und Breite einstellbar). **Hügelkette** entlang der Punkte (Pfad-Menü oder Terrain-Modus): Kamm folgt der Kurve, Enden laufen flach aus. |
| **Text** | Schreibt Text aus Blöcken – an eine Wand oder flach auf den Boden, in bis zu 8-facher Größe. Modus **Pixel-Art**: Zeilen aus Zeichen (z.B. `rr.rr/rrrrr`) plus Legende (`r=red_wool`) werden zu einem Block-Bild – mit fertigen Vorlagen (Herz, Creeper, Schwert, Smiley, Stern, Pfeil, Haus). |
| **Lineal** | Misst Abstände und Größen zwischen zwei Punkten. |
| **Blockzustand-Editor** | Ändert Zustände eines Blocks (Richtung, Achse, offen/zu, Stufe …). Schlagen = drehen. |
| **Bulldozer** | Baut Blöcke auf große Entfernung sofort ab (einzeln oder im Radius). |
| **Kreaturen** | Kreaturen, Rüstungsständer & Co. im Blick an-/abwählen (oder alle rund ums Blickziel bzw. in der Block-Auswahl) und dann verschieben, zum Blickziel setzen, zu dir holen, drehen, benennen, kopieren oder löschen. Schlagen = Auswahl leeren. |
| **Axiom-Handbuch** | 3D-Buch mit allen Erklärungen und Bildern, das vor dir aufklappt (auch als Text im Hilfe-Menü). |
| **Rückgängig** | Benutzen = Rückgängig, Schleichen + Benutzen = Wiederherstellen (40 Schritte pro Spieler). Im Menü „Verlauf“ kann man gezielt zu einem Schritt zurückspringen. |

### Auswahl bearbeiten (im Axiom-Menü)
Füllen · Ersetzen · Leeren · Hohlräume füllen · Dach aufsetzen (Sattel-/Walmdach) · Fenster-Raster (eckig, mit **Rundbogen** oder **Spitzbogen**; Block „air“ schneidet Öffnungen) · Verlauf (Muster 1 → 2) · **Landschaft erzeugen** (Box mit Hügeln, Tälern, Seen bis zur Meereshöhe füllen – Größe, Bergeshöhe, Meereshöhe, Feinheit einstellbar) · **Inselgruppe im Meer erzeugen** (Meer mit mehreren Inseln, Stränden, Wiesen und Gipfeln) · **Canyonlandschaft** (Hochplateau mit gewundener Schlucht in Blickrichtung und Seitenarmen, gestufte Wände in bunten Terrakotta-Schichten, oben roter Sand, unten auf Wunsch ein Fluss; Bodenbreite und Anzahl Arme einstellbar) · **Reisterrassen** (der Hang in der Auswahl wird zu flachen Stufen mit Wasser über Schlamm und Reispflanzen, eingefasst von Gras-Dämmen; Stufenhöhe und Pflanzen einstellbar) · **Vulkaninsel mit Lavaströmen** (großer Vulkankegel im Meer mit Lavasee im Krater; Lavaströme laufen in Rinnen den Hang hinab und erstarren an der Küste zu Basalt; unten Gras, oben Tuff, Schwarzstein und Basalt; Größe und Anzahl Ströme einstellbar) · **Flussdelta** (ein Fluss teilt sich in mehrere geschwungene Arme und mündet in Blickrichtung ins Meer – Schwemmland mit Gras, Sandbänke an der Küste; Anzahl Arme und Breite einstellbar) · **Dünenfeld** (viele Wanderdünen in einer Auswahl, quer zum Wind in deiner Blickrichtung – flach auf der Wind-Seite, steil dahinter; Höhe und Abstand der Kämme einstellbar) · **Mondlandschaft** (viele Krater unterschiedlicher Größe in einer Auswahl – grauer Staub, dunkle Kraterböden, Ränder aus Andesit und Tuff, Felsbrocken; Anzahl und Größe einstellbar) · **Weinberg** (Hang wird zu Terrassen mit Trockenmauern und Rebenreihen quer zum Hang) · **Lavafeld** (buckliges, erkaltetes Lavafeld aus Basalt mit glühenden Magma-Rissen und Lavatümpeln) · **Geysirfeld** (weißer Sinterboden aus Kalzit, heiße Quellen in Kalzit-Becken mit gelben und orangen Rändern und sprudelndem Seelensand-Grund, ein Geysirkegel und Dampflöcher mit Rauchsäulen aus Lagerfeuern auf Heu; Anzahl Quellen und Dampflöcher einstellbar) · **Sandsteinbögen** (rote Wüste mit natürlichen Felsbögen aus gebändertem rotem Sandstein und Terrakotta und schlanken Felstürmen; Anzahl Bögen und Türme einstellbar) · **Sumpf-Bayou** (flaches Wasser über Schlamm mit kleinen Inseln, hohen Mangrovenbäumen mit Wurzelgeflecht, breiter Krone und herabhängenden Ranken, Seerosen; der Rand bleibt Ufer) · **Felsenmeer** (auf dem vorhandenen Boden viele große, runde, halb eingesunkene Felsblöcke aus Stein, Andesit, Bruchstein und Tuff mit Moos obendrauf, dazwischen Farne, Kies und grobe Erde; Dichte, Größe und Moos einstellbar) · **Biberdamm** (in Fließrichtung schauen: Damm aus Stämmen, Schlamm und Wurzelgeflecht quer über die Auswahl, dahinter ein aufgestauter Teich mit Biberburg; Teichtiefe einstellbar) · **Steinbruch** (gestufte Abbaugrube mit Felswänden aus Stein, Andesit und Tuff, Erzadern, einer Rampe mit Treppenstufen bis zum Grund und einem Wassertümpel unten; Stufenhöhe und Erzanteil einstellbar) · **Herbstwald** (auf dem vorhandenen Boden: Bäume mit bunten Kronen aus Netherwarzen- und Honigwabenblöcken, Birken- und Eichenlaub, Laubteppich, Podsol, umgefallene bemooste Stämme, Pilze und Kürbisse; Dichte, Stämme und Laub einstellbar) · **Waldlichtung** (auf dem vorhandenen Boden: dichter Wald aus Eichen, Birken und Fichten mit Farnen, Pilzen und Podsol, in der Mitte eine runde Lichtung mit Gras und Blumen und ein Teich mit Seerosen; Größe der Lichtung, Teich-Radius und Walddichte einstellbar) · **Eishöhle graben** (Höhle mit Wänden aus Packeis und Blaueis, Eiszapfen, Schnee und gefrorenem See) · **Blumenfelder** (lange, bunte Tulpen- und Blumenreihen in Blickrichtung, auf Wunsch mit Graswegen) · **Vulkan mit Kratersee** (erloschener Vulkan mit rundem See im Krater, Felsrand und bewaldeten Hängen) · **Karstlandschaft** (viele steile, oben bewaldete Kalkhügel aus einer flachen Ebene mit Teichen) · **Mäander-Fluss** (breiter Fluss in Schleifen durch eine Wiesenaue, mit abgeschnittenen Altarmen und Sandufern) · **Basaltsäulen-Küste** (sechseckige Basaltsäulen in verschiedenen Höhen, die zum Meer hin abfallen) · **Tafelberg (Tepui)** (riesiges Plateau mit senkrechten Felswänden über grünem Tiefland, oben Wald und Bäche, die als Wasserfälle über die Kante stürzen) · **Salzsee** (weiße Salzebene aus Calcit mit Wabenmuster und flachem Wasserrand) · **Sandbank** (flache Sandinsel im Meer mit Seegras, Zuckerrohr, toten Büschen und Treibholz) · **Heidelandschaft** (sanfte Hügel mit lila Heidekraut, Farn, Findlingen und Wacholderbüschen) · **Sinterterrassen** (weißer Kalkhang aus Calcit, der in Blickrichtung Stufe um Stufe abfällt, jede Stufe ein Wasserbecken mit geschwungenem Rand) · **Tundra** (karge Ebene mit Frostmustern aus Steinkreisen, Schneeflecken, Eistümpeln und grober Erde; Schnee und Tümpel einstellbar) · **Korallenriff** (Meer in der Auswahl mit bunten Korallenhügeln, Korallen, Fächern, Seegurken, Seegras und Seetang; Korallenanteil einstellbar) · **Bambuswald** (dichte Bambushaine auf Podsol mit Lichtungen voller Gras, Farn und Blumen; Bambusanteil und Halmhöhe einstellbar) · **Pilzwald** (sanfte Hügel mit Myzel, rote und braune Riesenpilze und kleine Pilze am Boden; Dichte und Anteil roter Pilze einstellbar) · **Bergsee mit Wasserfall** (ringsum Berge mit Fels und Schnee, in der Mitte ein See, von der Seite in Blickrichtung stürzt ein Bach in einer Rinne hinein; Seegröße und Berghöhe einstellbar) · **Savanne mit Tafelbergen** (flaches, trockenes Grasland mit Akazien und flachen Felsplateaus mit geschichteten Wänden; Anzahl Tafelberge und Bäume einstellbar) · **Gletscher mit Spalten** (dicker Eispanzer mit Schneedecke, quer zur Blickrichtung tiefe, schmale Spalten mit Blaueis-Wänden, Schneewehen; Abstand und Tiefe der Spalten einstellbar) · **Moorlandschaft** (flaches Land mit Tümpeln und Wasserlöchern, Moos, Torferde, kleinen Bulten und kahlen toten Bäumen; Wasseranteil und Bäume einstellbar) · **Kirschblütenhain** (sanfte Hügel mit Kirschbäumen und einem Teppich aus rosa Blütenblättern; Baumdichte und Blüten einstellbar) · **Tropfsteinhöhle graben** (große unregelmäßige Höhle in der Auswahl mit Tropfsteinen an Decke und Boden, Tropfsteinblöcken und kleinem See in der tiefsten Mulde; Anzahl Tropfsteine und Seetiefe einstellbar) · **Höhlen-Netz graben** (verzweigte Gänge mit Kammern in einer Auswahl – Anzahl, Breite, Kammern einstellbar) · Ausdünnen (Ruinen) · Wasser ablassen · Mit Wasser füllen · Wände · Umriss · Aushöhlen · Überziehen · Natürlich machen · Glätten ·
Kopieren · Ausschneiden · Stapeln · Array (Versatz + Drehung pro Kopie, z.B. Wendeltreppen) · Verschieben ·
Drehen (90/180/270°) · Spiegeln · Gespiegelte Kopie daneben (symmetrische Gebäudeflügel) · Zwischenablage verstreuen (z.B. Baum-Blaupause als Wald) · Analysieren (Blöcke zählen) ·
Auswahl erweitern/verkleinern/verschieben · in 3D aufblasen/schrumpfen · auf Oberfläche begrenzen · per Koordinaten · Auswahl aufheben.

Auswahl-Modus (in den Auswahl-Werkzeugen): **Ersetzen**, **Hinzufügen (+)** oder **Entfernen (−)** – so lassen
sich Auswahlen wie bei Axiom kombinieren.

### Muster (aktiver Block)
- **Pipette:** mit einem Axiom-Werkzeug auf einen Block schlagen (übernimmt auch Zustände wie Holzachse).
- Aus dem Inventar wählen, **Hotbar-Blöcke als Mischung**, oder als Text: `3*stone, andesite, oak_log[pillar_axis=x]`.
- **Paletten:** Muster unter einem Namen speichern und später mit einem Klick wieder laden.

### Maske
Legt fest, welche Blöcke Werkzeuge verändern dürfen: alles, nur Luft/Pflanzen, nur feste Blöcke,
nur bestimmte Blöcke oder alles außer bestimmten Blöcken.

### Fähigkeiten
- **Reichweite** der Werkzeuge (8–512 Blöcke)
- **Weit platzieren:** normale Blöcke auf große Entfernung setzen
- **Engel-Platzierung:** Blöcke frei in die Luft setzen
- **Ersetzen-Modus:** angeklickten Block ersetzen statt daneben bauen
- **Nachtsicht**, **Durch Wände fliegen** (Zuschauer-Modus)
- **Nur Operatoren** dürfen Axiom benutzen (für Realms mit Freunden)

Auch mit Fähigkeiten gesetzte Blöcke lassen sich rückgängig machen.

### Symmetrie
Spiegelt alles, was Werkzeuge bauen – und auch normales Bauen und Abbauen – an einer X- und/oder Z-Achse.

### Zwischenablage & Blaupausen
Kopien bleiben auch nach einem Neustart der Welt erhalten. Blaupausen werden in der Welt gespeichert und können
von allen Spielern geladen werden. Die Blaupausen-Liste zeigt Größe, Ersteller und Datum; Blaupausen lassen sich
laden, umbenennen und löschen – und vorher als **Vorschau-Rahmen** am Blickziel anzeigen. Eine Auswahl kann auch
direkt als Blaupause gespeichert werden (ohne Umweg über Kopieren).

### Ansichten
Standpunkte mit Blickrichtung speichern und später per Menü wieder hinspringen (wie Axioms „Views“).

### Anmerkungen
Schwebende Bau-Notizen (farbiger Text), die alle Spieler sehen – z.B. „Hier kommt das Tor hin“. Im Axiom-Menü
setzen, bearbeiten, hinfliegen, versetzen oder löschen. Außerdem lassen sich farbige **Linien** speichern: mit dem
Lineal zwei Punkte messen, dann im Anmerkungen-Menü „Linie aus der letzten Lineal-Messung“ (sichtbar, solange man
ein Axiom-Werkzeug hält).

### Welt
Tageszeit, Wetter, Tageszyklus/Wetterwechsel, Mob-Spawning, Feuer, Mob-Griefing, Zufalls-Tick, Koordinaten.

### Hotbar-Sätze
Wie bei Axiom: bis zu 9 Hotbars speichern und mit einem Klick wechseln.

### Chat-Befehle (Handy/PC)
`/axiom:menu` · `/axiom:editor` · `/axiom:overview` · `/axiom:undo` · `/axiom:redo` · `/axiom:tools` · `/axiom:guide`

---

## Unterschiede zu Axiom (Java)

Bedrock erlaubt Add-ons keine eigenen 3D-Editor-Oberflächen, Tastenkürzel oder Kamera-Steuerung. Deshalb:
- Statt Editor-Fenster gibt es **Menüs** (Formulare) und **Werkzeug-Items**.
- Statt Vorschau-Hologrammen gibt es **Partikel-Rahmen** (Auswahl, Einfüge-Vorschau, Pfadpunkte, Symmetrieachse).
- Biome malen ist mit den stabilen Schnittstellen (noch) nicht möglich.
- Beim Einfügen mit Drehen **und** Spiegeln gleichzeitig kann es bei sehr großen Kopien (> 64 Blöcke) zu
  Versatz zwischen den Teilstücken kommen – bitte melden, falls das auftritt.

Die weitere Planung steht in [ROADMAP.md](ROADMAP.md).

---

## Für Entwickler

```bash
npm install          # Typdefinitionen + TypeScript
npm run check        # Typprüfung (JavaScript mit JSDoc, strict)
npm test             # Rundum-Test aller Werkzeuge gegen eine API-Attrappe (inkl. Rückgängig/Wiederherstellen)
pip install pillow
npm run build        # erzeugt Items, Texturen, Sprachdateien und dist/AxiomBedrock.mcaddon
```

Aufbau:
- `packs/AxiomBP/scripts/` – Skript-Code (`@minecraft/server` 2.4.0, `@minecraft/server-ui` 2.0.0, Minecraft ≥ 1.21.120)
  - `core/` – Auswahl, Muster/Maske, Bearbeitungs-Engine, Verlauf, Zwischenablage, Auswahl-Operationen
  - `tools/` – ein Modul pro Werkzeug
  - `ui/` – Menüs
- `packs/AxiomRP/` – Texturen, Partikel, Sprachdateien
- `tools/build.py`, `tools/icons.py` – Generator (Icons als Pixel-Art im Code)
- `tests/` – Test-Attrappe von `@minecraft/server` und Testlauf
