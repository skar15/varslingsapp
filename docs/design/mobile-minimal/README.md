# Varslingsapp – minimalistisk iOS-utkast

Mer minimalistisk versjon av utkast 1 (Apple-stil). iPhone 15 Pro, 393×852 pt, PNG i 2x. Font: Inter (lokalt, `/usr/share/fonts/opentype/inter`, ikke kopiert hit).

Bygg på nytt: `NODE_PATH=/opt/node-tools/node_modules node build.js` (lager HTML, PNG og `overview.html`, som ikke sjekkes inn).

## Skjermer
- `00-oversikt-alle.png`: alle skjermene side om side
- `01-oversikt-lys.png`, `02-oversikt-moerk.png`: Oversikt
  - Objekt uten plassering viser «Varsling er ikke mulig» (aldri «Ingen varsler»).
- `03-objekt.png`: Objekt (Båten)
- `04-varsel.png`: Varsel
- `05-laaseskjerm.png`: Låseskjerm
- `06-legg-til-objekt.png`: Legg til objekt, steg 2 av 3

## Fjernet eller slått sammen mot utkast 1
- **Oversikt:** pillen med nivå er borte, nivået står én gang (ikon + ord + farge) i linjen «Rødt · Stormflo i kveld 18–23». Kort er erstattet av én innrykket liste, uten chevron (hele raden kan trykkes). «Dra ned for å oppdatere» er fjernet, «Oppdatert 14:32» beholdt. Oppsummeringslinjen er liten og stille, og vises bare når noe krever handling. Type og sted vises nå på objektsiden. Fire faner er blitt tre: Brukere og Konto ligger i Innstillinger.
- **Objekt:** knappene «Endre følsomhet» og «Slett objekt» er flyttet bak «Rediger» i navigasjonsfeltet (følsomhet, plassering, sletting). Følsomhetslisten med fire rader er erstattet av raden «Overvåker 4 situasjoner». Kartet er mindre, og «Rediger plassering» er flyttet bak «Rediger». Den røde headeren er en lys rød flate uten ekstra pille.
- **Varsel:** tre tiltak i stedet for en lang liste, én kort beskrivelse, lenkene på én stille linje. Beholdt: nivå (ikon + ord), periode, «MET: oransje», råd for objektet, nødnummerlinjen (obligatorisk på rødt), datakreditering «Data fra Meteorologisk institutt (CC BY 4.0) · hentet 14:32» (obligatorisk), «Mottatt» fast nederst.
- **Låseskjerm:** bare varselet, «Tidssensitivt» og en meny med Mottatt (uthevet), Åpne varsel og Demp i 1 time.
- **Legg til objekt:** Søk/Koordinater/Kart-valget er erstattet av ett felt som kjenner igjen koordinater og viser tolkningen direkte. Kartet ligger rett under med liten Punkt/Område-bryter (Område: polygon eller sirkel), areal mot maks, og «Fortsett».

## Farger og kontrast
Rødt og gult bare der det er varsel, blått bare for handlinger. Nivå vises alltid med ikon, ord og farge. Tekstfarger er valgt for minst 4,5:1 (WCAG AA): sekundærtekst #6C6C70 på hvit/#F2F2F7, blå #0063D1 på hvit (5,9:1), rød #CC0016 (5,9:1), gul tekst #8A5600 (5,6:1). I mørk modus: #A1A1A8, #4DA3FF, #FF6B63 og #FFD60A på #000/#1C1C1E.
