# Reader — politost-smartbook

Il **reader** è l’applicazione web con cui studenti e docenti aprono gli smartbook: libreria, lettura capitoli, formulario, esercizi, laboratorio, grafici e stampa PDF.

Codice: cartella [standalone reader](../).

Formato dei contenuti: [content-format](https://github.com/SuperTost100/politost-content/blob/main/spec/content-format.md).
Pacchetti distribuiti: [ptsb.md](ptsb.md).

---

## Indice

1. [Esperienza utente](#1-esperienza-utente)
2. [Avvio e comandi](#2-avvio-e-comandi)
3. [Caricamento libri](#3-caricamento-libri)
4. [Architettura](#4-architettura)
5. [Parsing e rendering](#5-parsing-e-rendering)
6. [Sezioni interattive](#6-sezioni-interattive)
7. [Stampa](#7-stampa)
8. [Autenticazione e licenze](#8-autenticazione-e-licenze)
9. [Sviluppo e test](#9-sviluppo-e-test)

---

## 1. Esperienza utente

### Home

- Elenco smartbook **integrati** (`src/content/`) e **importati** (`.ptsb` da IndexedDB)
- Upload drag-and-drop di file `.ptsb`
- Il libro dimostrativo **Guida di esempio** (`/libro/esempio`) è il primo della libreria
- «Riprendi» sulla scheda di un libro già aperto riporta all'ultimo capitolo e paragrafo letto (`src/lib/readingPosition.ts`, chiave `politost-last-read` in localStorage)

### Navigazione libro

| Sezione | URL |
|---------|-----|
| Capitoli | `/libro/<id>/capitolo/<chapter-id>` |
| Formulario | `/libro/<id>/formulario?capitolo=<n>` |
| Esercizi | `/libro/<id>/esercizi?capitolo=<n>&difficolta=<livello>` |
| Prove d'esame | `/libro/<id>/esami?difficolta=<livello>` |
| Laboratorio | `/libro/<id>/laboratorio` |
| Grafici | `/libro/<id>/grafici` |

Barra paragrafi sticky nei capitoli; formulario generato dalle formule numerate nei `.md`.

### Esercizi e prove d'esame

Gli esercizi si leggono un capitolo alla volta. Il pannello a sinistra (un drawer sotto i 1024px, aperto dal menu o dal pulsante «Capitolo 3 di 17» sopra il titolo) diventa l'indice degli esercizi: «Tutti» con il totale, poi ogni capitolo con il numero di esercizi. Il campo `chapter` di un esercizio è il numero del capitolo. Gli esercizi senza capitolo, o con un numero che il libro non ha, hanno l'ultima voce, «Senza capitolo». Un libro in cui nessun esercizio ha un capitolo non ha indice e mostra un solo elenco. Logica in `src/lib/exerciseNav.ts`.

| Parametro | Valori |
|-----------|--------|
| `capitolo` | numero del capitolo, `tutti`, `altri` |
| `difficolta` | `facile`, `medio`, `difficile`; assente per tutte |

- `/libro/<id>/esercizi` senza `capitolo` porta al capitolo dell'ultima lettura (`readingPosition.ts`), o al primo capitolo con esercizi se non c'è o non ne ha.
- `#ex-<id>` apre il capitolo di quell'esercizio senza filtro di difficoltà e scorre fino alla scheda.
- La difficoltà resta quando si cambia capitolo dall'indice o dal pager in fondo, che salta i capitoli senza esercizi. Un capitolo senza esercizi di quel livello mostra «Mostra tutte le difficoltà».
- Le prove d'esame sono un solo elenco con il filtro di difficoltà, senza indice.
- In fondo a ogni capitolo, prima del pager, «Ripassa ed esercitati» porta alle formule e agli esercizi del capitolo; dopo l'ultimo capitolo anche alle prove d'esame.

### Formulario

Il formulario usa lo stesso indice per capitolo degli esercizi (`src/lib/exerciseNav.ts`, `IndexToc`, `ChapterPicker`): «Tutte» con il totale, poi ogni capitolo con il numero di formule; un capitolo senza formule è una voce disabilitata. Una formula appartiene al capitolo in cui è scritta (`bookFormulas`). Un libro con le formule in un solo capitolo non ha indice e resta una pagina sola.

| Parametro | Valori |
|-----------|--------|
| `capitolo` | numero del capitolo, `tutte` |

- `/libro/<id>/formulario` senza `capitolo` (anche dalla scheda della sezione) porta al capitolo dell'ultima lettura, o al primo capitolo con formule.
- `#formula-<id>` apre il capitolo di quella formula e la porta sotto l'intestazione con lo stesso aggancio dei paragrafi (`scrollPin.ts`). Lo producono «Apri nel formulario» nei riferimenti e i link `ref:formula/<id>` (`formulaSheetPath` in `sectionRoutes.ts`).
- I link interni del testo (`ref:chapter/…`, `ref:formula/…`) sono `<Link>` con l'indirizzo vero (`refPath` in `chapterNav.ts`), quindi vanno a capo come le altre parole e si aprono anche in un'altra scheda. Un link a un capitolo che il libro non ha resta testo semplice.
- Il pager in fondo salta i capitoli senza formule. «Tutte» mostra un riquadro per capitolo, con il titolo che porta al capitolo.
- Una riga apre la formula nel suo capitolo. Una formula più larga della riga scorre di lato e diventa una tappa del Tab con un nome (vedi sotto).

### Mobile (≤768px)

Breakpoint contract in `global.css` (`dvh`, `safe-area-inset`). Landscape phones (`max-height: 520px`) use the same layout.

| Feature | Mobile behavior |
|---------|-----------------|
| Capitoli | Inline chapter picker under section tabs; section nav hides on scroll |
| Formulario / Esercizi | Chapter index in a drawer, opened from the menu or the "Capitolo 3 di 14" control; no horizontal page scroll |
| Esami | Full-width; no horizontal page scroll |
| Laboratorio | Hidden from section nav (desktop-only) |
| Grafici | In the section nav; the graph list becomes a select |
| Upload `.ptsb` | Large tap target; no drag-and-drop |
| PWA | `manifest.webmanifest` + minimal service worker; install banner on phone |

**Manual device checklist** (before release):

1. iOS Safari — open `/libro/esempio`, scroll chapter, open formulario, upload `.ptsb` from Files
2. Android Chrome — same flow; verify install banner → Add to Home Screen
3. Landscape phone — chrome compacts; chapter picker stays under header

```bash
npx playwright test e2e/mobile.spec.ts --project=mobile   # local only; reader-ci does not run this spec
```

---

## 2. Avvio e comandi

### Solo viewer

```bash
cd politost-smartbook
npm install
npm run dev
```

→ <http://localhost:5173>

First `npm install` copies Pyodide — wait for `Copied pyodide assets`, then start the dev server.

### Viewer + API (auth, DRM)

```bash
# Terminale 1
cd politost-smartbook/server
python3 -m venv .venv && source .venv/bin/activate
pip install -e . -e ../packages/ptsb-pack
cp .env.example .env
uvicorn main:app --reload --port 8001

# Terminale 2
cd politost-smartbook
npm run dev
```

Il proxy Vite inoltra `/api` e `/auth` verso `:8001`.

### Comandi utili

```bash
npm run build
npm run validate:chapter -- --file src/content/esempio/chapters/02-nel-libro.md --chapter-number 2
npm run pack:ptsb -- --dir src/content/esempio --out esempio.ptsb
npm run test:print
npm run test:e2e
```

---

## 3. Caricamento libri

Due sorgenti unite in `src/lib/loader.ts`:

| Sorgente | Quando | Persistenza |
|----------|--------|-------------|
| **Builtin** | Cartelle `src/content/*/smartbook.json` | Build-time (`import.meta.glob`) |
| **Upload** | File `.ptsb` dalla home | IndexedDB (`ptsbStore.ts`) |

Flusso upload:

1. Parse ZIP / container PTSB (`src/lib/ptsb.ts`, plain packages through `readPtsb` helpers in `@politost/content-core`)
2. Validazione capitoli
3. Salvataggio in IndexedDB
4. Registro runtime `registerUploadedBook()`

Regole:

- Stesso `id` di un builtin → upload rifiutato
- `.ptsb` cifrato senza login → messaggio di accesso richiesto
- Ricaricando la pagina i libri importati restano (solo quel browser)

Dettaglio formato: [ptsb.md](ptsb.md).

---

## 4. Architettura

```text
politost-smartbook/
├── src/
│   ├── content/           # Smartbook integrati
│   ├── lib/
│   │   ├── loader.ts      # Catalogo builtin + upload
│   │   ├── parser.ts      # Markdown → AST
│   │   ├── ptsb.ts        # Import pacchetti
│   │   └── validateChapter.ts
│   ├── components/        # UI lettura (ContentFlow, esercizi, …)
│   ├── print/             # Anteprima stampa (foglio A4, routes, bodies)
│   ├── pages/             # Home, SmartbookPage, Auth, Legal
│   └── context/AuthContext.tsx
├── server/                # FastAPI — auth, licenze, content-key
└── scripts/               # validate-chapter, pack-ptsb
```

### Stack

| Area | Tecnologia |
|------|------------|
| UI | React 19, TypeScript, Vite 8 |
| Routing | React Router 7 |
| Formule | KaTeX |
| Editor lab | Monaco, incluso nel bundle (`src/lib/monacoSetup.ts`) |
| Grafici | Plotly.js |
| Python | Pyodide in `public/pyodide/`, in un worker (`src/workers/pythonWorker.ts`) |
| MATLAB | numbl in un worker (`src/workers/matlabWorker.ts`, `src/lib/matlabRunner.ts`) |
| Unzip `.ptsb` | fflate |

---

## 5. Parsing e rendering

```text
chapters/*.md
  → parseChapterMarkdown()
  → paragrafi, formule, immagini
  → preprocessContent() (hover, link ref:)
  → ContentFlow (schermo o stampa)
```

```text
esercizi.md / esami.md
  → parseExercises()
  → blocchi exercise + hint + solution
```

Il **formulario** non ha file dedicato: aggrega `chapter.formulas` da tutti i capitoli.

Definizioni, teoremi, dimostrazioni, esempi, errori tipici e osservazioni (formato 1.3) arrivano da `parseContentBlocks` come blocchi `box`, e `ContentFlow` li disegna come riquadri (`BoxView`; parole, id e stile in `src/lib/boxes.ts`). Nel testo dei capitoli (`boxStyle="tinted"`, in `SmartbookView` e `PrintChapter`) definizioni e teoremi hanno lo sfondo colorato e gli altri tipi una linea a sinistra; altrove, cioè in esercizi, suggerimenti e soluzioni, ogni riquadro ha solo la linea. Ogni riquadro è un `role="group"` che prende il nome dalla sua etichetta, e la dimostrazione sotto un teorema, come lo svolgimento in fondo a un esempio (formato 1.5), è un `<details>` (`BoxFold`), chiuso o aperto secondo l'impostazione "Dimostrazioni e svolgimenti" (`FoldContext.tsx`). L'impostazione è un pulsante nella barra in alto; sotto i 1024px, dove l'indice è un drawer, è la scelta "Chiusi" / "Aperti" in fondo al drawer (`FoldToggle.tsx`), e in entrambi i casi il testo in cima allo schermo resta dov'è (`keepPlaceWhile`). Le altre schede aperte seguono la modifica allo stesso modo (evento `storage`), come fanno con il tema. Ogni sezione con qualcosa da chiudere ha il pulsante "Apri tutto" (`SectionFolds` in `SmartbookView.tsx`), e `pinIntoView` apre le parti chiuse attorno all'elemento a cui porta un link (`openFoldsAround` in `src/lib/folds.ts`). Gli id degli elementi portano il tipo davanti al numero (`definizione-1.1`, `teorema-1.2`), perché i numeri si ripetono fra tipi diversi e fra riquadri e formule.

Una formula che scorre di lato (nel testo, numerata o nel formulario) riceve `data-wide`, `tabindex="0"`, `role="group"` e un nome («Formula 2.1: Velocità media») finché scorre, così la tastiera può farla scorrere anche dove il browser non rende focalizzabile un riquadro che scorre (Safari). Le formule che stanno nella colonna restano fuori dal Tab. Il codice è `markScrolling` in `src/lib/scrollableMath.ts`, usato dal reader (`useScrollableMath`) e dall'anteprima di stampa (`fitWideFormulas`).

### Spaziatura inline

Il parser (`renderContent.ts`) spezza il testo attorno a grassetto (`**…**`), link `[[link:…]]` e riferimenti formula `[[hover:…]]`. Gli spazi **prima e dopo** questi elementi vanno mantenuti nel sorgente `.md` e nel rendering (`renderInlineFragment` conserva gli spazi ai bordi di ogni frammento).

---

## 6. Sezioni interattive

### Laboratorio

- Python via Web Worker + Pyodide (`src/workers/pythonWorker.ts`)
- numpy e matplotlib si caricano alla prima `import` (wheel copiate in `public/pyodide/` da `scripts/copy-pyodide.mjs`); le figure diventano PNG sotto l'output
- MATLAB/Octave via Web Worker + numbl, senza JIT (la CSP non permette `eval`); `fzero`, `integral`, `hilb` e `vander` vengono da `src/lib/matlabShims.ts`. I grafici 2D passano da Plotly e diventano PNG sotto l'output
- Configurazione snippet: `ide.json`, vedi [Content-Format.md](Content-Format.md#lab-idejson)

### Grafici

- Tab da `grafici.json`
- Tipo `function`: campionamento espressioni → Plotly
- Tipo `plotly`: config nativa

---

## 7. Stampa

L'icona della stampante nella barra in alto (**Versione stampabile**) apre l'anteprima della pagina; le intestazioni delle pagine non hanno un pulsante di stampa. Serve `printable: true` sul capitolo o sul file degli esercizi. Formulario, esercizi e prove stampano quello che mostra la pagina: il capitolo (`?capitolo=3`) e, per gli esercizi, la difficoltà (`&difficolta=medio`, vedi [Print.md](Print.md)).

| Contenuto | URL anteprima |
|-----------|---------------|
| Capitolo | `/libro/<id>/stampa/capitolo/<chapter-id>` |
| Formulario | `/libro/<id>/stampa/formulario?capitolo=<n>` (o `tutte`) |
| Esercizi | `/libro/<id>/stampa/esercizi` |
| Esami | `/libro/<id>/stampa/esami` |

Implementazione in `src/print/`:

- `PrintPage.tsx` — shell e toolbar
- `PrintDocument.tsx` — il foglio A4: intestazioni e numeri di pagina in `@page`, filigrana per le copie con licenza; la stampa è quella del browser (`window.print()`)
- `bodies/` — capitolo, formulario, esercizi
- Rendering testuale condiviso: `ContentFlow variant="print"`

In stampa: hint/soluzioni sempre visibili; laboratorio e grafici non stampabili.

```bash
npm run test:print   # Playwright: capitolo, formulario ed esercizi del libro esempio, PDF A4
npm run test:e2e     # full suite (includes print)
```

---

## 8. Autenticazione e licenze

| `access` in smartbook.json | Login | Licenza server |
|----------------------------|-------|----------------|
| `public` | Opzionale | No |
| `licensed` | Obbligatorio per `.ptsb` cifrati | Sì |

- Login email/password o Google OAuth
- API: [`server/README.md`](https://github.com/SuperTost100/politost-platform/blob/main/server/README.md)
- Endpoint DRM: `POST /api/books/{id}/content-key`
- Watermark utente su contenuti licenziati

Libri in `src/content/` sono pubblici nel bundle (non usare per materiale riservato — distribuire come `.ptsb` cifrato).

Deploy: [DEPLOY.md](../DEPLOY.md).

---

## 9. Sviluppo e test

| Test | Comando |
|------|---------|
| Stampa | `npm run test:print` |
| E2E Playwright | `npm run test:e2e` |
| Mobile E2E (iPhone 13) | `npx playwright test e2e/mobile.spec.ts --project=mobile` |
| Validazione capitolo | `npm run validate:chapter` |

Aggiungere un builtin: nuova cartella sotto `src/content/` — nessuna modifica a `loader.ts` se `smartbook.json` è valido.

Testi legali pubblicati nel reader: `politost-smartbook/src/legal/`. La versione accettata in account è `src/legal/versions.json`. Il recapito del titolare è `contactEmail` in quel file. Prima di un lancio pubblico il titolare deve far rileggere i testi a un legale e inserire il proprio indirizzo.
