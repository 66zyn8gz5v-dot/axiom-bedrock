# Roadmap

Plan für die nächsten Ausbaustufen. Jede Nacht (23 Uhr und 0 Uhr) nimmt sich die obersten offenen Punkte vor,
setzt sie um, testet (`npm run check`, `npm test`), baut (`npm run build`) und hakt sie hier ab.
Neue Ideen unten anhängen.

## Erledigt (v0.1.0)
- [x] Werkzeug-Items mit eigenen Icons, Aktionsleisten-Anzeige, Pipette
- [x] Box-, Magische und Pinsel-Auswahl mit Ersetzen/Hinzufügen/Entfernen
- [x] Auswahl-Operationen: Füllen, Ersetzen, Leeren, Wände, Umriss, Aushöhlen, Überziehen, Natürlich, Glätten,
      Stapeln, Verschieben, Drehen, Spiegeln, Analysieren, Anpassen, Koordinaten
- [x] Zwischenablage (dauerhaft), Baumeister mit Vorschau, Drehen/Spiegeln/ohne Luft/Kreaturen/Versatz
- [x] Blaupausen speichern/laden/löschen
- [x] Formen: Kugel, Halbkugel, Quader, Zylinder, Kegel, Pyramide, Torus, Bogen (massiv/hohl)
- [x] Modellieren: Aufbauen, Abtragen, Glätten, Schmelzen, Auffüllen, Felsen, Aufrauen
- [x] Maler: Oberfläche, Oberseite, Ersetzen, Rauschen, Höhenverlauf, Säubern
- [x] Terrain: Anheben, Absenken, Einebnen, Glätten, Hügel, Terrassen
- [x] Extrudieren, Pfad (Linie/Kurve/Röhre), Text, Lineal, Blockzustand-Editor, Bulldozer
- [x] Verlauf: Rückgängig/Wiederherstellen (Blöcke + Struktur-Schnappschüsse), mehrere Schritte
- [x] Fähigkeiten: Reichweite, Weit platzieren, Engel-Platzierung, Ersetzen-Modus, Nachtsicht, Noclip, Nur-OPs
- [x] Symmetrie (X/Z) für Werkzeuge und normales Bauen/Abbauen
- [x] Welt-Menü, Hotbar-Sätze, Hilfe, Chat-Befehle
- [x] Automatischer Test aller Werkzeuge gegen eine API-Attrappe
- [x] Ansichten (Standpunkte speichern & hinspringen), Maler „Streuen“, Array-Stapeln, Hohlräume füllen
- [x] v0.3: Pfad flach als Straße/Rampe mit Unterbau, Modellieren „Verzerren“ & „Zerbrechen“, Wasser ablassen/füllen,
      Muster-Paletten, Auswahl aufblasen/schrumpfen/auf Oberfläche, Verlauf: zu Schritt springen,
      Formen Prisma & Spirale, Maler „Nach Neigung“
- [x] v0.4: Zwischenablage/Blaupausen verstreuen, Flutfüllung ab Blickziel, Formen nach Blickrichtung drehen,
      Spiral-Steigung, Fortschrittsanzeige bei großen Operationen
- [x] v0.5: Kreaturen-Werkzeug (auswählen, verschieben, drehen, holen, benennen, kopieren, löschen), Fortschritt in %
- [x] v0.6: Lasso-Auswahl (Umriss aus Pfadpunkten), Anmerkungen (schwebende Bau-Notizen)
- [x] v0.7: Terrain-Stempel Berg & Krater, Anmerkungs-Linien aus Lineal-Messung, Tests für Masken,
      Symmetrie mit großen Formen und Blaupausen aus Weltdaten
- [x] v0.8: Verlauf in der Auswahl (Muster 1 → 2), Ausdünnen (Ruinen), Pixel-Art im Text-Werkzeug
- [x] v0.9: Terrain „Treppen an Stufenkanten“, Stempel Vulkan & Hochplateau, Pixel-Art-Vorlagen
- [x] v0.10: Stufen (Platten) statt Treppen, korrekte Bedrock-Treppen-IDs, Stempel Insel & Schlucht
- [x] v0.11: Fluss entlang Pfadpunkten, Blaupausen-Verwaltung (Größe, Autor, Datum, umbenennen)
- [x] v0.12: Blaupausen-Vorschau am Blickziel, Auswahl direkt als Blaupause speichern
- [x] v0.13: Stempel Wasserfall (Rinne in Felswand, Quelle oben, Becken unten)
- [x] v0.14: Gespiegelte Kopie neben der Auswahl, Brücke entlang Pfadpunkten (Bogen, Belag, Geländer)
- [x] v0.15: Säule mit Sockel & Kapitell (Formen), Stützpfeiler für Brücken
- [x] v0.16: Dach aufsetzen (Sattel-/Walmdach mit Treppen, Überstand, Giebel), Fenster-Raster für Wände
- [x] v0.17: 3D-Handbuch (klappt vor dem Spieler auf, 22 Seiten mit Bildern, umblättern), Textfassung im Hilfe-Menü
- [x] v0.18: Handbuch-Design (Leder, Pergament, Banner, Slots, 3D-Blockbilder mit Original-Texturen)
- [x] v0.19: Biom-Malen beim Terraformen (Gras, Sand am Wasser, Stein an Hängen, Schnee), Modus „Nur Oberfläche“, Erosion (Regen, Wind/Schmelzen)
- [x] v0.20: Formen-Vorschau (Partikel-Umriss, Vorschau-Modus), 11 neue Formen (Keil, Tetraeder, Oktaeder, Vieleck, Stufenpyramide, Rohr, Scheibe, Kegelstumpf, Stern, Herz, Kreuz)
- [x] v0.59: Felsnadeln
- [x] v0.58: Pavillon
- [x] v0.57: Blumenwiese-Pinsel
- [x] v0.56: Stadtmauer mit Türmen
- [x] v0.55: Schlucht mit Fluss
- [x] v0.54: Gerade Treppe mit Podest
- [x] v0.53: Wasserfall-Kaskade
- [x] v0.52: Hängebrücke
- [x] v0.51: Lava-Vulkan
- [x] v0.50: Windmühle
- [x] v0.49: Sumpf
- [x] v0.48: Brunnen-Baukasten
- [x] v0.47: Badlands-Schichten
- [x] v0.46: Leuchtturm-Baukasten
- [x] v0.45: Gletscher und Eisberg
- [x] v0.44: Tonnen- und Kreuzgewölbe
- [x] v0.43: Inselgruppe im Meer
- [x] v0.42: Spitzbogen, Rosettenfenster
- [x] v0.41: Trampelpfad, der dem Boden folgt
- [x] v0.40: Fachwerk-Muster
- [x] v0.39: Terrassenfelder mit Stützmauern
- [x] v0.38: Turm-Baukasten, Geländer für die Wendeltreppe
- [x] v0.37: Bogengang (Arkaden) entlang Pfad-Punkten
- [x] v0.36: Höhlen-Netz in einer Auswahl
- [x] v0.35: Zwiebelturm, Material „Rippen“
- [x] v0.34: Küste mit Strand oder Klippe entlang Pfad-Punkten
- [x] v0.33: Streifen & Schachbrett auf Formen, Wendeltreppe
- [x] v0.32: Bepflanzen (Bäume, Büsche, Gras & Blumen)
- [x] v0.31: Formen ausschneiden (Loch, Tunnel)
- [x] v0.30: Terrain-Pinselformen (Weich, Spitz, Rund, Plateau, Hart)
- [x] v0.29: See bis zum Überlauf füllen, Flüsse mit Sandufer
- [x] v0.28: Formen-Material (Verlauf, Rand), Lieblingsformen
- [x] v0.27: Landschaft in einer Auswahl erzeugen (Hügel, Täler, Seen, Schnee)
- [x] v0.26: Form von Punkt A nach B, Hohl mit offenem Boden/Deckel, Drahtgitter
- [x] v0.25: Felsbogen, Höhleneingang, Hügelkette entlang Pfad-Punkten
- [x] v0.24: Formen drehen/kippen/neigen, Form in Auswahl einpassen
- [x] v0.23: Stempel Düne, Schneegipfel, Klippe
- [x] v0.22: Terrain-Stempel einstellbar (Zackigkeit, Drehung, Streckung) mit Vorschau-Umriss
- [x] v0.21: Editor-Modus (Hotbar als Werkzeugleiste 1–9), Übersicht mit allen Werkzeugen, Vogelperspektive

## Im Spiel prüfen (Rückmeldung vom Nutzer nötig)
- [ ] Editor-Modus: Werkzeuge auf 1–9, Übersicht zeigt Überschriften & Icons, Hotbar kommt beim Ausschalten zurück
- [ ] Vogelperspektive: Kamera von oben folgt flüssig, Ausschalten stellt normale Sicht her
- [ ] 3D-Handbuch: Seiten sind lesbar (nicht gespiegelt), Umblättern per Schlagen/Benutzen klappt, Buch ist hell genug
- [ ] Treppen-Werkzeug: Treppen steigen zur höheren Stufe hin an (sonst Richtungstabelle STAIR_DIRS anpassen)
- [ ] Anmerkungen: Text schwebt sichtbar, die Entität selbst ist unsichtbar und lässt sich nicht verletzen
- [ ] Spiegeln „Ost-West“ spiegelt wirklich Ost↔West (sonst `mirEnum` in core/clipboard.js tauschen)
- [ ] Schlagen mit Werkzeug im Kreativmodus löst Pipette/Zusatzaktion aus (sonst Alternative über Menü nötig –
      die Pipette gibt es zusätzlich im Muster-Menü)
- [ ] Pinsel-Werkzeuge malen beim Gedrückthalten auch auf große Entfernung durchgehend

## Als Nächstes (Schwerpunkt laut Nutzer: Terraform & Formen wie Zylinder, Dreieck, Pyramide)
Zwei Ausbau-Runden pro Nacht: 23 Uhr Terraform, 0 Uhr Formen. Die Punkte werden von oben nach unten abgearbeitet.

### Terraform vertiefen
- [x] **Biom-Malen beim Terraformen** (v0.19): Oberfläche automatisch passend (Gras oben, Erde darunter, Stein in der Tiefe,
      Sand am Wasser, Schnee ab einstellbarer Höhe, Geröll an steilen Hängen)
- [x] **Erosion** (v0.19): Regen-Erosion (Rinnen an Hängen) und Wind-/Schmelz-Erosion als Pinsel-Modi
- [x] **Stempel-Formen frei einstellbar** (v0.22): Größe, Höhe, Zackigkeit, Drehung + Vorschau-Rahmen vor dem Setzen
- [x] **Neue Stempel** Düne, Schneegipfel, Klippe (v0.23)
- [x] **Weitere Stempel**: Hügelkette entlang Pfadpunkten, Felsbogen, Höhleneingang (v0.25)
- [x] **Gelände aus Auswahl** (v0.27): ganze Box-Auswahl als Landschaft füllen (Rauschen mit Oktaven, Meereshöhe, Seen)
- [x] **Flüsse & Seen verbessern** (v0.29): Flussbett mit Ufer-Sand, Seen auffüllen bis zum Überlauf
- [x] **Höhenkarten-Pinsel** (v0.30): Pinselform Weich, Spitz, Rund, Plateau, Hart
      (Umkehren per Schleichen geht nicht – Schleichen öffnet die Einstellungen; dafür gibt es Anheben/Absenken)
- [x] **Vegetation aufs Gelände** (v0.32): Bäume (Eiche, Fichte, Birke), Büsche, Gras & Blumen passend zur Höhe streuen
- [x] **Küste & Strand** (v0.34): Uferlinie entlang Pfad-Punkten mit Strand, flachem Wasser und Klippen
- [x] **Höhlen-Netz** in einer Auswahl (verzweigte Gänge mit Kammern) (v0.36)
- [x] **Terrassenfelder** (v0.39): Hang in begehbare Stufen mit Stützmauern umbauen
- [x] **Trampelpfad aufs Gelände** (v0.41): Weg entlang Pfad-Punkten, der dem Boden folgt (Erdpfad/Kies, Ränder ausgefranst)
- [x] **Inselgruppe** (v0.43): in einer Auswahl mehrere Inseln mit Stränden im Meer erzeugen
- [x] **Eis & Gletscher** (v0.45): Eisberge im Wasser, Gletscherzunge mit Packeis und Schnee
- [x] **Badlands/Mesa-Schichten** (v0.47): Hänge in farbige Terrakotta-Bänder einfärben (rot, orange, weiß, braun)
- [x] **Sumpf** (v0.49): flaches Wasser mit Schlamm, Seerosen, Schilf und Mangroven-Wurzeln in einer Fläche
- [x] **Lava-Vulkan** (v0.51): Vulkan-Stempel wahlweise mit Lavasee im Krater, Basalt & Schwarzstein an den Flanken
- [x] **Wasserfall-Kaskade** (v0.53): mehrere Stufen mit Becken entlang Pfad-Punkten einen Hang hinunter
- [x] **Schlucht mit Fluss** (v0.55): Schlucht-Stempel wahlweise mit Fluss am Grund und Kies-Ufern
- [x] **Blumenwiese malen** (v0.57): Pinsel, der passende Blumen nach Höhe/Biom verteilt (Tulpen, Mohn, Kornblumen …)
- [x] **Felsnadeln (Hoodoos)** (v0.59): Stempel für mehrere schlanke Steinsäulen mit Deckstein, z.B. in der Wüste
- [x] **Oase** (v0.61): kleiner See mit Palmen, Gras und Schilf mitten im Sand
- [x] **Mondlandschaft** (v0.63): viele Krater unterschiedlicher Größe in einer Auswahl (grauer Stein, Staub)
- [x] **Dünenfeld** (v0.65): viele Wanderdünen in einer Auswahl, alle in Windrichtung ausgerichtet
- [x] **Flussdelta** (v0.67): Fluss, der sich zum Meer hin in mehrere Arme mit Sandbänken aufteilt
- [x] **Fjord** (v0.69): schmale, tiefe Meeresbucht zwischen steilen Felswänden entlang der Pfad-Punkte
- [x] **Vulkaninsel mit Lavaströmen** (v0.71): Lava fließt in Rinnen den Hang hinab und erstarrt am Meer zu Basalt
- [x] **Reisterrassen** (v0.73): Terrassenfelder am Hang, jede Stufe flach mit etwas Wasser und Gras-Rand
- [x] **Canyonlandschaft** (v0.75): gewundene Schlucht mit Seitenarmen und geschichteten Wänden in einer Auswahl
- [x] **Tropfsteinhöhle** (v0.77): Höhle in einer Auswahl mit Tropfsteinen (Pointed Dripstone) oben und unten und kleinem See
- [x] **Blumenhügel / Kirschblütenhain** (v0.79): sanfte Hügel mit Kirschbäumen und rosa Blütenteppich
- [x] **Moorlandschaft** (v0.81): flache Senken mit Wasser, Moos, Torf (Erde) und abgestorbenen Bäumen in einer Auswahl
- [x] **Steinbogen-Brücke aus Fels** (v0.83): natürlicher Felsbogen über einen Fluss zwischen zwei Punkten
- [x] **Gletscherspalten** (v0.85): Eisfläche in einer Auswahl mit tiefen, schmalen Spalten und Schneewehen
- [x] **Savanne mit Tafelbergen** (v0.87): flaches, trockenes Grasland mit einzelnen Akazien und flachen Felsplateaus
- [x] **Bergsee mit Wasserfall-Zulauf** (v0.89): Mulde zwischen Bergen, gefüllt mit Wasser, ein Bach fällt von oben hinein
- [x] **Pilzwald** (v0.91): Riesenpilze (rot und braun) auf Myzel in einer Auswahl
- [x] **Bambuswald** (v0.93): dichte Bambushaine mit Podsol und kleinen Lichtungen in einer Auswahl
- [x] **Steilküste mit Höhlen** (v0.95): Felsküste mit Brandungshöhlen und Felsnadeln im Wasser entlang der Pfad-Punkte
- [x] **Wüstenoase-Stadt-Platz / Dünenmeer mit Kamelpfad** (v0.97, Dünenfeld + Trampelpfad-Art „Kamelpfad“): weite Dünen mit einem festgetretenen Pfad entlang der Punkte
- [x] **Unterwasser-Riff** (v0.97): Korallenriff mit Korallenblöcken, Seegras und Seegurken in einer Auswahl unter Wasser
- [x] **Tundra mit Frostmustern** (v0.99): flache, karge Ebene mit Schnee- und Kiesflecken, kleinen Tümpeln aus Eis und Steinkreisen
- [x] **Vulkanische Spalte** (v0.99): lange Erdspalte mit Lava am Grund entlang der Pfad-Punkte, Ränder aus Basalt und Magma
- [x] **Heidelandschaft** (v0.101): sanfte Hügel mit Heidekraut-Farben (lila Blumen, Farn), Findlingen und Wacholderbüschen
- [x] **Wasserfall-Treppe (Sinterterrassen)** (v0.101): weiße Kalkterrassen am Hang mit Wasserbecken, die übereinander überlaufen
- [x] **Sanddünen-Insel (Sandbank)** (v0.103): flache Sandinsel mit Strandgras und Treibholz in einer Auswahl im Meer
- [x] **Schluchtwald (Klamm)** (v0.103): enge Schlucht mit Moos, Farn und Wasserfall-Bach am Grund entlang der Pfad-Punkte
- [x] **Hochmoor-Plateau mit Felsen (Tepui)** (v0.105): Tafelberg mit steilen Wänden, oben Wald und Wasserfälle über die Kante
- [x] **Salzsee (Salzwüste)** (v0.105): weiße, flache Ebene aus Calcit/Diorit mit Wabenmuster und flachem Wasser am Rand
- [x] **Flusslandschaft mit Mäandern** (v0.107): breiter Fluss, der in Schleifen durch eine Wiesenaue fließt, mit Altarmen
- [x] **Basaltsäulen-Küste** (v0.107): sechseckige Säulen in verschiedenen Höhen wie am Giant’s Causeway
- [x] **Vulkankrater-See** (v0.109): erloschener Vulkan mit kreisrundem Kratersee und bewaldeten Hängen
- [x] **Karstlandschaft** (v0.109): Kegelkarst – viele steile, bewaldete Kalkhügel aus einer flachen, grünen Ebene
- [x] **Eiszapfen-Höhle (Eishöhle)** (v0.111): Höhle aus Packeis und Blaueis mit Eiszapfen und gefrorenem See
- [x] **Blumenfeld-Streifen** (v0.111): lange, bunte Blumenreihen wie Tulpenfelder in einer Auswahl
- [x] **Weinberg** (v0.113): Hang mit Rebenreihen (Zäune mit Blättern) quer zum Hang und Trockenmauern
- [x] **Lavafeld** (v0.113): erkaltetes Lavafeld aus Basalt und Schwarzstein mit glühenden Rissen (Magma) in einer Auswahl
- [x] **Dünenküste mit Strandhafer** (v0.115): neuer Küsten-Stil – Strand mit Dünengürtel und Strandhafer
- [x] **Waldlichtung** (v0.115): dichter Wald in einer Auswahl mit runder Lichtung, Pilzen und Teich in der Mitte
- [x] **Bachtal mit Trittsteinen** (v0.117): flacher Bach entlang der Pfad-Punkte mit Kieselufer, Trittsteinen und Schilf
- [x] **Herbstwald** (v0.117): Wald mit bunten Kronen, Laubteppich, umgefallenen Stämmen und Kürbissen
- [x] **Biberdamm** (v0.119): Damm aus Stämmen, Schlamm und Ästen, aufgestauter Teich mit Biberburg
- [x] **Steinbruch** (v0.119): gestufte Abbaugrube mit Rampe, Erzadern und Wasser am Grund
- [x] **Felsenmeer** (v0.121): große, runde, bemooste Felsblöcke dicht an dicht in einer Auswahl
- [x] **Quelltopf** (v0.121): tiefer, klarer Quellsee mit türkisem Grund und abfließendem Bach
- [x] **Sandsteinbögen (Arches)** (v0.123): rote Wüste mit Felsbögen und Felstürmen in einer Auswahl
- [x] **Sumpf-Bayou** (v0.123): flaches Wasser, Schlamminseln, Wurzelbäume mit Ranken, Seerosen
- [x] **Geysirfeld** (v0.125): Sinterboden, heiße Quellen mit farbigen Rändern, Geysirkegel und Dampflöcher
- [x] **Flussinsel mit Kiesbank** (v0.125): Fluss entlang der Pfad-Punkte, der sich um eine bewaldete Insel teilt
- [x] **Gletscherzunge** (v0.127): Eisstrom entlang der Pfad-Punkte mit Spalten, Moränen und Schmelzwassersee
- [x] **Oasen-Palmenhain** (v0.127): gebogene Palmen mit Fächerkronen rund um ein Wasserloch
- [x] **Vulkaninsel-Kette** (v0.129): an jedem Pfad-Punkt eine Vulkaninsel mit Krater, Lavastrom und Strand
- [x] **Felsnadeln im Meer** (v0.129): Halong-Bucht – Kalksteinfelsen mit grünen Kuppen und Ranken
- [x] **Höhlensee mit Lichtschacht** (v0.131): Höhle mit See, Tropfsteinen und Lichtschacht auf eine Moosinsel
- [x] **Terrassen-Wasserfälle (Plitvice)** (v0.131): türkise Seen auf Stufen mit Sinterdämmen und Wasserfall-Rinnen
- [x] **Mangrovenküste** (v0.133): neuer Küsten-Stil mit Schlammwasser und Mangroven auf Stelzwurzeln
- [x] **Tafelberg mit Wasserfall** (v0.133): Hochebene mit See, Rinne zur Kante, Wasserfall ins Becken
- [x] **Erdpyramiden** (v0.135): Lehmsäulen mit Steinhut auf ausgewaschenem Boden
- [x] **Wattenmeer** (v0.135): flaches Watt mit Haupt- und Seitenprielen, Pfützen und Salzwiese am Rand
- [x] **Sicheldünen (Barchane)** (v0.137): halbmondförmige Dünen auf Sandebene, Hörner in Windrichtung
- [x] **Schlucht mit Felsbogen** (v0.137): gebänderte Schlucht mit Fluss und natürlichem Felsbogen in der Mitte
- [x] **Moränensee mit Findlingen** (v0.139): türkiser See mit Geröllwall und bemoosten Findlingen
- [x] **Flussdelta mit Schilfinseln** (v0.139): Fluss, der sich in mehrere Arme mit Schilfinseln auffächert
- [x] **Basaltküste mit Säulen-Treppe** (v0.141): neuer Küsten-Stil aus sechseckigen Basaltsäulen
- [x] **Bergwiese mit Almhütte** (v0.141): Blumenwiese, Findlinge, Bach und Almhütte in einer Auswahl
- [x] **Kalksteinhöhle mit Sinterbecken** (v0.143): Höhle mit Becken-Terrassen, Tropfsteinen und Säulen
- [x] **Wanderdüne am Waldrand** (v0.143): Düne wandert in einen Wald, halb begrabene Bäume
- [x] **Steppensee mit Salzkruste** (v0.145): flacher See, Salzrand, rissiges Schlammufer, Steppe
- [x] **Bergsturz** (v0.145): Abbruchnische mit frischem Fels, Schuttkegel mit großen Blöcken
- [ ] **Flussschleife mit Altarm**: Fluss entlang der Pfad-Punkte mit einem abgeschnittenen, verlandenden Altwasser (Seerosen, Schilf)
- [ ] **Kraterfeld (Meteoriten)**: mehrere Einschlagkrater verschiedener Größe mit Auswurfwall und dunklem Gestein in einer Auswahl

### Formen (Figuren) vertiefen
- [x] **Vorschau vor dem Setzen** (v0.20): Partikel-Umriss der Form am Blickziel, erst der nächste Klick setzt sie
- [x] **Neue Grundformen** (v0.20): Dreieck/Keil (Rampe), Tetraeder (dreiseitige Pyramide), Oktaeder (Doppelpyramide),
      Vieleck-Prisma (3–12 Ecken, z.B. Sechseck-Turm), Stufenpyramide (Zikkurat), Rohr/Röhre (liegend & stehend),
      Scheibe/Kreisfläche, Kegelstumpf, Stern, Herz, Kreuz
- [x] **Freie Drehung & Neigung** (v0.24): Formen in 15°-Schritten um alle Achsen drehen/kippen (z.B. schräger Zylinder)
- [x] **Form zwischen zwei Punkten** (v0.26): Zylinder/Kegel/Pyramide von Punkt A nach Punkt B ziehen (wie Box-Auswahl)
- [x] **Form in die Auswahl einpassen** (v0.24): Kugel, Zylinder, Pyramide usw. genau in die aktuelle Box-Auswahl setzen
- [x] **Hohl-Optionen** (v0.26): Wandstärke je Form, offener Boden/Deckel, nur Umriss (Drahtgitter-Kanten)
- [x] **Material-Varianten** (v0.28): Verlauf von unten nach oben (Muster 1 → 2), Rand anderer Block als Füllung
- [x] **Lieblingsformen speichern** (v0.28): Form + Größe + Einstellungen als Vorlage merken und schnell wieder wählen

- [x] **Formen abziehen** (v0.31): Material „Ausschneiden“ – Form wird zu Luft (Fenster in Kuppel, Tunnel durch Berg)
- [x] **Muster auf Formen** (v0.33): Streifen (waagerecht/senkrecht) und Schachbrett aus Muster 1 und 2
- [x] **Wendeltreppe** mit echten Treppenblöcken (v0.33; Geländer folgt)
- [x] **Bogengang (Arkaden)** (v0.37): Reihe von Bögen mit Säulen entlang Pfad-Punkten
- [x] **Kuppel mit Rippen** und **Zwiebelturm** (v0.35; Fenster per „Ausschneiden“)
- [x] **Geländer für Wendeltreppe** (v0.38)
- [x] **Turm-Baukasten** (v0.38): Rundturm mit Zinnen, Fensterschlitzen und Spitzdach in einem Schritt
- [x] **Fachwerk-Muster** auf Wänden (v0.40)
- [x] **Spitzbogen-Fenster** (gotisch) und **Rosettenfenster** als Formen (v0.42)
- [x] **Tonnengewölbe / Kreuzgewölbe** in einer Auswahl (v0.44)
- [x] **Leuchtturm-Baukasten** (v0.46)
- [x] **Brunnen-Baukasten** (v0.48): runder oder eckiger Brunnen mit Wasser, Rand und Dach
- [x] **Windmühle** (v0.50)
- [x] **Brücken-Baukasten mit Türmen** (v0.52): Hängebrücke mit Seilen (Ketten) und Pfeilertürmen entlang Pfad-Punkten
- [x] **Treppenhaus** (v0.54): gerade Treppe zwischen zwei Punkten aus echten Treppenblöcken mit Podest
- [x] **Stadtmauer entlang Pfad-Punkten** (v0.56): Mauer mit Zinnen, Wehrgang und Türmen an den Ecken
- [x] **Pavillon** (v0.58): runder oder achteckiger Pavillon mit Säulen, Geländer und Kuppel-/Zeltdach
- [x] **Säulenhalle (Tempel)** (v0.60): Rechteck aus Säulen mit Giebeldach und Stufen-Sockel in einer Box-Auswahl
- [x] **Kuppel mit Laterne** (v0.62): Kuppel mit Fensterkranz und kleinem Türmchen oben (wie bei Kirchen)
- [x] **Obelisk** (v0.64): schlanke, nach oben schmaler werdende Säule mit Pyramiden-Spitze
- [x] **Treppenpyramide mit Tempel** (Maya, v0.66): Stufenpyramide mit Treppen an allen vier Seiten und Häuschen oben
- [x] **Burgtor** (v0.68): Torhaus mit Rundbogen-Durchgang, zwei Flankentürmen, Zinnen und Fallgitter (Eisengitter)
- [x] **Pagode** (v0.70): mehrstöckiger Turm mit geschwungenen, überstehenden Dächern auf jeder Etage
- [x] **Säulen-Bogenbrücke (Aquädukt)** (v0.72): zwei Reihen Bögen übereinander zwischen zwei Punkten, oben eine Wasserrinne
- [x] **Bogenfenster-Reihe** (v0.74): Fensterreihe mit Rundbögen in eine Wand der Auswahl schneiden
- [x] **Säulengang mit Dach (Kreuzgang)** (v0.76): rechteckiger Innenhof-Umgang aus Säulen und Bögen in einer Box-Auswahl
- [x] **Kugel aus Ringen (Armillarsphäre)** (v0.78): drei gekreuzte Ringe als Deko-Form
- [x] **Leuchtender Torbogen (Portal-Rahmen)** (v0.80): Rahmen mit Säulen und Bogen, innen Glas oder Portal-Optik, steht vor dir
- [x] **Zahnrad** (v0.80): flaches Rad mit Zähnen (Anzahl über den Ecken-Regler) und Loch in der Mitte
- [x] **Hängende Laterne / Kronleuchter** (v0.82): Ring aus Laternen an Ketten, der von der Decke hängt
- [x] **Spiralturm (verdreht)** (v0.82): Vieleck-Turm, der sich nach oben um die eigene Achse dreht
- [x] **Brunnen mit Fontäne** (v0.84): runder Zierbrunnen mit mehreren Schalen übereinander und Wasser
- [x] **Säule mit Kannelierung** (v0.84): Säule mit senkrechten Rillen (abwechselnd Muster 1 und 2) und Kapitell
- [x] **Leuchtturm-Insel / Hafenmole** (v0.88): gebogene Mole aus Steinen mit kleinem Leuchtfeuer am Ende
- [x] **Kuppelhalle mit Säulenkranz (Pantheon)** (v0.90): runder Bau mit Säulenvorhalle und großer Kuppel mit Oberlicht
- [x] **Bogen-Tunnel (Gewölbegang)** (v0.90): gemauerter Tunnel mit Rundbogen-Querschnitt zwischen zwei Punkten
- [x] **Burgfried mit Wendeltreppe innen** (v0.92): viereckiger Turm, innen eine Treppe bis zum Dach mit Zinnen
- [x] **Wasserrad** (v0.92): großes Rad mit Schaufeln an einer Achse, steht vor dir (z.B. an einem Bach)
- [x] **Glockenturm (Campanile)** (v0.94): schlanker, eckiger Turm mit offener Glockenstube und Glocke oben, Pyramidendach
- [x] **Triumphbogen** (v0.94): breiter Bogen mit zwei kleinen Seitenbögen und Attika, steht vor dir
- [x] **Amphitheater** (v0.96): ovale Arena mit ansteigenden Sitzreihen aus Stufen in einer Box-Auswahl
- [x] **Säulenreihe mit Gebälk (Kolonnade)** (v0.96): gerade Säulenreihe zwischen zwei Punkten mit Balken obendrauf
- [x] **Sternwarte** (v0.98): runder Turm mit drehbarer Kuppel (Spalt) und Fernrohr-Andeutung
- [x] **Treppenbrunnen (Stufenbrunnen)** (v0.98): eckiger, in den Boden versenkter Brunnen mit Treppen an allen Seiten bis zum Wasser
- [x] **Gewächshaus** (v0.100): Glashaus mit Satteldach aus Glas, Beeten und Weg in einer Box-Auswahl
- [x] **Leuchtschrift-Säule (Litfaßsäule)** (v0.100): runde Säule mit Kappe und farbigen Streifen
- [x] **Zugbrücke mit Torhaus** (v0.102): hochgeklappte Brücke aus Holz an Ketten vor einem Tor über einen Graben
- [x] **Holzsteg mit Pfählen** (v0.102): Steg auf Pfählen übers Wasser entlang der Pfad-Punkte, mit Geländer
- [x] **Brunnenhaus mit Dachreiter** (v0.104): kleines Fachwerkhaus mit Glockentürmchen auf dem First
- [x] **Wehrturm-Ruine** (v0.104): halb eingestürzter Rundturm mit zerbrochener Mauerkrone und Schutt
- [x] **Bootshaus am Wasser** (v0.106): Holzhaus auf Pfählen mit offenem Tor zur Wasserseite
- [x] **Steinkreis (Henge)** (v0.106): Ring aus großen Steinblöcken mit Decksteinen, Mittelstein
- [x] **Hängende Gärten (Terrassenbau)** (v0.108): gestufter Bau mit bepflanzten Terrassen und herabhängenden Ranken
- [x] **Leuchtender Kristall** (v0.108): große Kristallform aus Amethyst mit spitzen Zacken in alle Richtungen
- [x] **Rundbogenbrücke aus Stein** (v0.110): steinerne Bogenbrücke mit mehreren Bögen über einen Fluss zwischen zwei Punkten
- [x] **Dorfbrunnen-Platz** (v0.110): gepflasterter runder Platz mit Brunnen in der Mitte und Bänken
- [x] **Marktstände** (v0.112): Reihe kleiner Stände mit bunten Stoffdächern (Wolle) und Theken
- [x] **Burggraben-Ring** (v0.112): Wassergraben rund um eine Auswahl mit Mauer auf der Innenseite
- [x] **Gartenlaterne** (v0.114): kleine japanische Steinlaterne mit Lichtkammer, Dach mit hochgezogenen Ecken und Knauf
- [x] **Torii-Tor** (v0.114): zwei Säulen, unterer Querbalken, Mittelstütze, oberer Balken mit geschwungenen Enden
- [x] **Japanische Brücke** (v0.116): hoch gewölbte, begehbare Holzbrücke mit rotem Geländer, Punkt A → B
- [x] **Tsukubai** (v0.116): Steinbecken mit Wasser, Bambusrohr, Kies, Moos und Trittsteinen
- [x] **Teehaus** (v0.118): japanisches Haus auf Stelzen mit Veranda, Papierwänden, Schiebetür und Walmdach
- [x] **Zen-Steingarten** (v0.118): geharkter Kies in Streifen und Ringen mit Felsgruppen und Moosinseln
- [x] **Kirschblüten-Allee** (v0.120): Weg A → B mit Kirschbäumen beidseits und Rosablüten am Boden
- [x] **Steinlaternen-Weg** (v0.120): Trittsteine A → B mit Gartenlaternen im Wechsel links und rechts
- [x] **Windrad (modern)** (v0.122): schlanker Turm, Gondel mit Warnleuchte, drei Rotorblätter zu dir
- [x] **Schiffswrack** (v0.122): gekippter Holzrumpf halb im Boden, Löcher, Truhe, gebrochener Mast
- [x] **Heißluftballon** (v0.124): bunte Hülle aus Wollstreifen, Korb an Seilen, schwebend über dem Ziel
- [x] **Sonnenuhr-Platz** (v0.124): runder Platz mit zwölf Stundensteinen und Zeiger nach Norden
- [x] **Riesenrad** (v0.126): Rad mit Kränzen, Speichen, A-Stützen und bunten Gondeln, zu dir gedreht
- [x] **Labyrinth** (v0.126): zufälliges Heckenlabyrinth in einer Box-Auswahl mit Ein- und Ausgang
- [x] **Karussell** (v0.128): Plattform, gestreiftes Kegeldach, Laternen, Pferde auf Stangen
- [x] **Leuchtturm-Insel** (v0.128): Felsinsel vom Meeresgrund mit Leuchtturm und Steg auf Pfählen
- [x] **Burgruine mit Bergfried** (v0.130): Hügel, verfallene Ringmauer, abgebrochener Bergfried, Efeu
- [x] **Wassermühle am Bach** (v0.130): Mühlenhaus, Mühlrad im gegrabenen Bach, Wasserrinne auf Pfosten
- [x] **Marktbrunnen mit Statue** (v0.132): achteckiges Becken, Sockel mit Wasserspeiern, Figur aus Muster 2
- [x] **Holzfällerhütte** (v0.132): Blockhaus aus liegenden Stämmen, Schornstein mit Rauch, Holzstapel, Hackklotz
- [x] **Baumhaus** (v0.134): Hütte in einer großen Eiche, Leiter durch eine Luke, Hängebrücke zum zweiten Baum
- [x] **Kapelle** (v0.134): Schiff mit Spitzbogenfenstern, Glockentürmchen, Bänken, Altar und Friedhofsmauer
- [x] **Bahnhof mit Gleis** (v0.136): Gleis auf Kiesbett, Bahnsteig mit Dach und Bänken, Wartehalle
- [x] **Bauernhof** (v0.136): Scheune mit Rundbogentor, Weizenfeld mit Wassergräben, Zaun mit Gatter
- [x] **Hafenkran** (v0.138): Kranhaus mit Tretrad, Ausleger, Kette und Fass
- [x] **Stadttor mit Uhrturm** (v0.138): Torhaus mit Rundbogen und Zinnen, Uhrturm mit zwei Ziffernblättern
- [x] **Arkadenhof mit Brunnen** (v0.140): zweistöckige Bogengänge mit Galerie, Brunnen im Hof (Box-Auswahl)
- [x] **Großes Observatorium** (v0.140): Kuppel mit offenem Spalt und schrägem Teleskop
- [x] **Wehrturm mit Wassertor** (v0.142): Torhaus über einem Fluss, Fallgitter im Wasser, Ecktürme
- [x] **Weinkeller** (v0.142): Gewölbekeller mit Treppe, Fässern, Amphoren und Laternen
- [x] **Holländische Windmühle** (v0.144): achteckiger Sockel, Galerie, Holzturm, Kappe, Gitterflügel mit Segeln
- [x] **Schwebende Insel** (v0.144): Wiese mit Baum und Bach über der Kante, Felskegel mit Erzen und Wurzeln
- [ ] **Pyramidenstumpf-Tempel (Zikkurat) mit Rampe**: gestufter Tempel mit einer langen Rampe zur Spitze und Altar
- [ ] **Unterwasser-Kuppel**: Glaskuppel auf dem Meeresgrund mit Luft innen, Schleusengang und Seelaternen
- [x] **Treppenturm mit Außentreppe** (v0.86): runder Turm, um den außen eine Treppe nach oben läuft

### Sonstiges
- [ ] **Kreaturen beim Kopieren/Einfügen mitnehmen** testen
- [ ] **Haus-Rohbau**: aus einer Box-Auswahl Wände, Boden, Tür-Öffnung, Fenster und Dach in einem Schritt
- [ ] **Dach**: Pultdach und Zeltdach, Dachrinne/Traufe mit umgedrehten Treppen
- [ ] **Englische Menütexte** (Sprache umschaltbar)

## Ideen / später
- Blaupausen zwischen Welten übertragen (über Strukturblöcke / .mcstructure)
