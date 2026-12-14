# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Configuratore Offerte Biglia

Web app interna a F. Scassellati srl per generare offerte commerciali per torni CNC Biglia:
si sceglie cliente + modello, si spuntano gli optional dal listino, l'app calcola il totale e
genera un PDF in stile "conferma d'ordine" (prosa, non tabella prezzi). Sostituisce un processo
manuale (template Word compilato a mano da una segretaria). Progetto gemello di **Scassellati
Radar** (`APP MAPPATURA MACCHINE`, cartella sorella), di cui replica lo stack e alcuni pattern
(`useCurrentUser`, design system), ma con repository e database Supabase indipendenti.

## Comandi di sviluppo

```
npm install       # installa le dipendenze
npm run dev       # dev server Vite (esposto in rete locale, vedi vite.config.js)
npm run build     # build di produzione
npm run preview   # serve la build di produzione in locale
npm run lint      # oxlint (config in .oxlintrc.json)
```

Non esiste una suite di test automatici in questo progetto.

Il database (Postgres su Supabase) non ha migrazioni gestite da un tool: lo schema vive in
`schema.sql` (idempotente, `create table if not exists`). Modifiche successive allo schema live
(es. nuove colonne) sono state applicate a mano nell'SQL Editor di Supabase e poi riportate in
`schema.sql` per tenerlo aggiornato come riferimento — non esiste un log separato di migrazioni.
Le chiavi (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) vanno in `.env` (vedi `.env.example`);
`SUPABASE_SERVICE_ROLE_KEY` serve solo agli script one-shot in `scripts/` (mai usata dal client).

## Architettura del codice

- **Stack**: React 19 + Vite 8 + Tailwind v4 (plugin `@tailwindcss/vite`, nessun
  `tailwind.config.js` — token colore/font in `src/index.css` via `@theme`: `--color-bronze`,
  `--color-dgray`, ecc.). Routing con `react-router-dom`, composto in `src/App.jsx`. Accesso: `src/components/LoginGate.jsx` blocca l'intera app dietro la
  password condivisa (la stessa del Radar) letta dalla variabile `VITE_ACCESS_PASSWORD` (.env in locale, Environment Variables su Vercel: non sta nel repo, ma finisce nel bundle; se manca l'accesso resta bloccato), sblocco una volta per dispositivo in localStorage: non è
  vera autenticazione e il DB resta ad accesso aperto. Nessun account utente: `useCurrentUser` (`src/hooks/useCurrentUser.jsx`) tiene solo il nome del
  venditore per-dispositivo in localStorage, per popolare "creato da"/"inserito da" — non è
  autenticazione.
- **Nessun backend proprio**: ogni pagina in `src/pages` chiama direttamente le funzioni in
  `src/lib/*.js` (un file per dominio: `clienti.js`, `modelli.js`, `offerte.js`, `suggerimenti.js`,
  `csvPrezzi.js`) che parlano con Supabase via `src/lib/supabaseClient.js`. RLS aperta
  (`using (true)`) su tutte le tabelle.
- **Versionamento invece di update in place**: sia `modelli` (cambio prezzi/listino) sia le
  offerte già generate non vengono mai sovrascritte nei dati storici. Un aggiornamento prezzi
  (`src/lib/csvPrezzi.js`, pagina `/aggiorna-prezzi`) crea una **nuova riga `modelli`** (nuova
  `data_listino`, `attivo=false` finché non è pronta) con le `voci_opzionali` ricopiate e i
  prezzi aggiornati, poi disattiva la vecchia versione e attiva la nuova — mai un `update` diretto
  sui prezzi esistenti. Ogni `offerte` salva il proprio `prezzo_base_snapshot`/`totale`/condizioni
  al momento della generazione (`offerte_voci` idem con `descrizione_snapshot`/`prezzo_snapshot`),
  così un cambio di listino successivo non altera offerte già create.
- **Bozze e ripresa configurazione**: ogni offerta creata parte con `stato='bozza'` (nessun
  meccanismo di transizione a "inviata"/"confermata" è ancora implementato). `NuovaOffertaPage.jsx`
  è usata sia per creare sia per modificare: la route `/offerte/:id/modifica` precarica
  cliente/modello/voci selezionate/quantità/condizioni dalla bozza esistente e il salvataggio
  chiama `aggiornaOfferta()` invece di `creaOfferta()` (in `src/lib/offerte.js`), sostituendo
  interamente le `offerte_voci` invece di fare un diff. `cliente_id` su `offerte` è nullable: si
  può salvare una bozza senza cliente indicato.
- **Import dei listini (one-shot, non a runtime)**: i Master Biglia (26 modelli/varianti,
  originariamente `.doc`) vengono convertiti in `.docx` fuori dal repo (Word COM automation via
  PowerShell — Vercel non ha Word/LibreOffice), poi `scripts/parse-master.mjs` li parsa in JSON
  intermedi in `scripts/import-output/` (non committati), infine `scripts/seed-modelli.mjs` /
  `scripts/reseed-voci.mjs` li caricano su Supabase con la service-role key. Il parser distingue
  `optional_macchina` (prosa) da `accessori_catalogo` (codice+descrizione+prezzo) e in
  `guessGruppo()` dà **priorità al prefisso del codice catalogo sul testo della descrizione**
  (es. un mandrinetto T134 la cui descrizione contiene "pinza ER" va comunque in "Mandrinetti
  motorizzati", non in "Extra dotazione" solo perché nomina una pinza).
- **Note di contesto** (`src/data/noteVoci.json`, generato da `scripts/genera-note-voci.mjs`):
  frasi del Master che non sono una voce acquistabile ma un'introduzione a un gruppo di voci
  (es. "Kit di riduzione sui portapinza...", "Versione RADIALE:") o un'avvertenza legata a una
  voce specifica. Convenzione chiave: `primaVoceCodice` presente → nota mostrata *sopra* quella
  voce; `primaVoceCodice: null` → nota di chiusura sezione, mostrata *in fondo* al gruppo
  (`NuovaOffertaPage.jsx` distingue i due casi costruendo due mappe separate).
- **Archivio storico**: `scripts/estrai-offerte-storiche.mjs` + `analizza-offerte-storiche.mjs`
  processano ~150 offerte Word reali pre-esistenti (non generate dall'app) in
  `src/data/offerteStoriche.json` (metadati leggeri, sempre in bundle) e
  `offerteStoricheTesti.json` (testi completi, ~3.7MB, importato dinamicamente solo quando si apre
  il dettaglio di un'offerta storica) più `suggerimentiStorici.json` (frequenza voci per modello).
  Storico e Suggerimenti in-app fondono questi dati statici con le query live su Supabase.
- **Word, non più PDF**: il documento finale generato per il cliente è un `.docx` costruito
  lato client con la libreria `docx` (`src/pdf/offertaWord.js`, funzione `generaWordOfferta`,
  usata dal pulsante "Scarica Word" in `OffertaDettaglioPage.jsx`), pensato per essere
  ritoccabile a mano prima dell'invio (coerente col vecchio processo manuale che sostituisce).
  Impaginazione ricalcata sulle offerte Biglia recenti della cartella OFFERTE 2026 (modello
  I.M.A.R. B620 YS, 6 pagine): A4 compatto (margini top 1500/right 900/bottom 1200/left 900 twip),
  Calibri 9pt, logo Scassellati + bollino ISO 9001 (`src/assets/iso9001.png`) in intestazione,
  dati societari + "Pagina X di Y   OFF.N°…" a piè di pagina, data/destinatario in tabella senza
  bordi, titoli di sezione in grassetto, caratteristiche tecniche in tabelle a due colonne con
  bordi grigi. Per titolo macchina, versioni alternative a supplemento (mandrino ASA) e gruppi di
  accessori si prende invece la grafica dei Master (cartella `TESTI OFF.2026`): riquadro giallo
  per gruppo, righe "CODICE - descrizione ..... € prezzo", kit T012 come elenco puntato, note di
  gruppo da `noteVoci.json` in corsivo, miniatura sotto la riga. Per raggruppare servono
  `categoria/gruppo/tipo_prezzo` di `voci_opzionali`: `fetchOfferta` li include via embed su
  `offerte_voci`. Riepilogo prezzi in tabella "OFFERTA ECONOMICA" (intestazione blu 1F3864: riga base + una riga
  per voce con prezzo × quantità + totale), condizioni in righe brevi, chiusura "Restando a
  disposizione…". Le offerte più vecchie (COLLIDRILL, EUROPA TRADING) hanno uno stile diverso
  (Times, riquadri gialli, ~11 pagine): si è scelto di seguire lo stile IMAR. Usa le stesse
  funzioni di prosa/raggruppamento di `src/lib/testoVoce.js` della UI del configuratore.
  Mostra il prezzo per ogni voce
  optional/accessorio selezionata (non solo il totale finale) — scelta esplicita dell'utente,
  diversa dal formato "conferma d'ordine" senza prezzi riga con cui è partito il progetto
  (vedi piano iniziale). Al posto di un'anteprima del documento, `OffertaDettaglioPage.jsx`
  mostra un riepilogo testuale semplice (versione scelta + accessori aggiunti + totale)
  direttamente nella pagina.
  **Storia**: in precedenza il documento era generato con `@react-pdf/renderer`
  (`src/pdf/OffertaDocument.jsx`, ora rimosso) mostrato in anteprima prima del download. Due
  bug di quella libreria/approccio (compressione che a volte corrompeva il flate stream di una
  pagina; un `<iframe src={blobUrl}>` che restava nero in Chromium indipendentemente dalla
  validità del file) hanno portato a scartare del tutto anteprima e PDF in favore del Word
  diretto + riepilogo in pagina.
- **Foto nel Word** (per allinearsi alle offerte reali, dove il venditore le incollava a mano):
  - *Foto macchina*: una per **serie** (`src/assets/modelli/{b620,b750,b1250,bmx}.png`, scaricate
    da bigliaspa.it/prodotti), non per singola variante — le varianti di una serie condividono lo
    stesso telaio esterno, e anche Biglia pubblica una sola foto per serie. Selezionata via
    `modello.serie` in `offertaWord.js`.
  - *Foto accessori*: disegni tecnici per singolo codice a catalogo, estratti una tantum dai 26
    Master (`scripts/estrai-foto-accessori.mjs`, richiede Word installato per la conversione
    .doc→.docx via COM automation) e salvati in `src/assets/accessori/<codice modello>/<codice
    voce>.png`, caricati a runtime con `import.meta.glob` e cercati per `modello.codice` +
    `offerte_voci.codice_snapshot`. I Master usano immagini VML legacy non ancorate in modo
    esplicito a un paragrafo: lo script deduce la corrispondenza per prossimità nel testo XML
    (l'immagine compare nel flusso subito prima del codice a cui si riferisce) e la verifica
    contro i codici realmente presenti a DB per quel modello, scartando l'immagine se il codice
    più vicino non esiste — nessuna foto è meglio di una foto sbagliata. Copertura reale: **11
    dei 26 modelli** hanno voci con `codice` valorizzato a DB (gli altri 15 hanno solo
    `optional_macchina`, non `accessori_catalogo` — probabile buco del parsing originale dei
    Master, non ancora indagato), e tra quei modelli ~65% delle voci con codice ha trovato una
    foto corrispondente nella finestra di ricerca.
- **Dev server**: `vite.config.js` forza `watch.usePolling` (cartella sincronizzata OneDrive,
  `fs.watch` nativo perde eventi) e `host: true` per testare da mobile sulla stessa Wi-Fi.
- **Deploy**: Vercel, repo su GitHub (`cristianiandrea89-cmyk/configuratore-biglia`), push su
  `main` = deploy automatico. `vercel.json` fa da rewrite SPA (ogni route serve `index.html`),
  altrimenti il reload/link diretto su una route diversa da `/` darebbe 404. Variabili
  d'ambiente (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) da impostare nelle Settings del
  progetto Vercel, non nel repo.
- **Listino Biglia ed. 09/2026** (prezzi applicati l'08/11/2026; **testi dei Master ed. 09/2026 importati il 09/12/2026**,
  `data_listino` 2026-09-21; le versioni precedenti sono disattivate, non cancellate): prezzi base dei 26 modelli
  dai Master 09/2026 (coincidono col file `01_Listino Fornitori/BIGLIA/09-2026 LISTINO ITALIA _CORRENTE.xls`: +3%
  B620/BMX, +4-4,6% B750/B1250 per la riga ottica asse X ora di serie). Import Master: .doc -> .docx con Word,
  `scripts/parse-master.mjs`, nuova riga `modelli` + voci per ogni modello (mai update in place), JSON in
  `scripts/import-output` (gitignorata, ora ed. 09/2026) e `genera-note-voci.mjs`. Novità 09/2026: pompa 40 bar a 4.000 €
  su B750/B1250, tappo dia.50 D236-00022 (30 €), dispositivo controllo rottura punte su un modello; moltiplicatori MT
  +~5%. Master e condizioni in OneDrive: 02_Configuratori/Configuratori Biglia/TESTI OFF.2026 (ed. 01/2026 in
  "Archivio ed. 01-2026"); backup stato 01/2026 nella cartella Configuratori Biglia. Le offerte già fatte mantengono i
  prezzi originali (snapshot). **Non ancora importati**: i 20 codici HAINBUCH e il poligonatore T134-00238 (non sono nei Master).
- **Trasporto e installazione** (`src/lib/servizi.js`, `migration_servizi.sql`): due importi facoltativi per offerta
  (`costo_trasporto`, `costo_installazione`; proposti 2.500 e 3.000 €, i valori usuali delle offerte 2026). Si sommano dopo
  l'eventuale sconto (non scontati) e non entrano in `offerte.totale`; nel Word compaiono come righe a parte prima del
  "PREZZO TOTALE DELLA FORNITURA".
  Anti doppia quotazione (`TESTI_SERVIZIO` in `NuovaOffertaPage`): scrivendo un importo "Resa"/"Messa in funzione" (frase intera delle condizioni Biglia, con la cifra di Installazione) si adeguano
  da soli; se restano in conflitto il pulsante "Genera offerta" è disabilitato.
- **Ripartenza da un'offerta** (`src/lib/ripartenza.js`): `/?da=<id offerta app>` o `/?storica=<id archivio>` precompilano una
  NUOVA offerta sulla versione attiva del modello (prezzi attuali). Dall'archivio le voci sono riconosciute dal testo (da
  verificare); se il documento riporta l'intero listino accessori non se ne preseleziona nessuna.
- **Modalità presentazione** (`src/lib/modalitaDemo.js`): aprendo il sito con `?demo=1` si nasconde ciò che non va
  mostrato a terzi (es. Biglia): Bozze, Storico, Aggiorna prezzi, elenco clienti e Suggerimenti da storico (il campo
  Sconto resta visibile); le rotte nascoste rimandano a `/`. Vale solo per la sessione del browser (sessionStorage): chiudendo/riaprendo il sito o aprendolo senza `?demo=1` si torna alla versione completa. Barra bronzo + etichetta DEMO in demo, barra scura + etichetta INTERNO nella versione completa; il pulsante "Esci" (src/lib/accesso.js) azzera lo sblocco e riporta alla password.
  Non è una protezione dei dati (il DB resta raggiungibile): le offerte/clienti creati durante la demo vanno poi
  eliminati a mano.
  Password separata per la demo: in modalità presentazione `LoginGate` accetta solo `VITE_DEMO_PASSWORD` (chiave di
  sblocco diversa, la password interna non la sblocca e viceversa). Con `VITE_SOLO_DEMO=true` (secondo progetto
  Vercel dedicato, senza `VITE_ACCESS_PASSWORD`) la modalità demo è sempre attiva e la password interna non entra nel bundle.
