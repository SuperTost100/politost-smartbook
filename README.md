<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design-system/logo/ptsb-lockup-dark.svg">
    <img alt="PoliTost Smartbook" src="design-system/logo/ptsb-lockup-light.svg" height="56">
  </picture>
</p>

<p align="center">
  A web reader for interactive textbooks.<br>
  Open a smartbook and get its chapters, formula sheet, worked exercises, exam practice, Python lab and graphs in one place.
</p>

<p align="center">
  <a href="https://github.com/SuperTost100/politost-smartbook/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/SuperTost100/politost-smartbook/ci.yml?branch=main&label=checks"></a>
  <a href="LICENSE"><img alt="AGPL-3.0 license" src="https://img.shields.io/badge/license-AGPL--3.0-0f6e66"></a>
</p>

<p align="center">
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="docs/guida.md">Reader guide</a> ·
  <a href="docs/Self-Hosting.md">Self-hosting</a> ·
  <a href="docs/reader.md">Architecture</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/chapter-dark.png">
  <img alt="Chapter 2 of the example book, 'Cosa trovi nel libro': the chapter index on the left, numbered formula 2.1 for average velocity, and the chapter's paragraphs with a reading meter on the right." src="docs/screenshots/chapter-light.png">
</picture>

## Inside the reader

A smartbook is a course book written in Markdown with numbered formulas, exercises, exam questions, Python snippets and graphs, packed into a `.ptsb` file. Smart Builder writes them, and this reader shows them in the browser.

**Read chapters.** Formulas render with KaTeX and carry numbers like a printed book. Hovering a reference such as (2.1) shows the formula without leaving the page.

**Review the formulas.** The formula sheet collects every numbered formula from the chapters and shows one chapter at a time, or all of them, through an index by chapter. It opens on the chapter you were reading, and the end of each chapter links to its formulas and exercises.

**Practise.** Exercises and past exam questions come with hints and step-by-step solutions. Exercises open on the chapter you were reading and use the same index, with a difficulty filter that stays on when you change chapter.

**Run code and plot.** The lab runs Python in the browser through Pyodide, with numpy and matplotlib, and MATLAB scripts through numbl, a MATLAB-compatible interpreter. Graphs are computed on the device. Neither sends code to a server.

**Print.** Chapters, the formula sheet, exercises and exams have a print preview, and the whole book prints with a cover, an index and, optionally, exercises after each chapter, the formula sheet and the exams. Solutions print at the end, so you can try the exercises first. [Print preview](docs/Print.md) has the options.

**Import a book.** Drop a `.ptsb` file on the home page. It stays in that browser and isn't uploaded anywhere.

The interface is in Italian, with light and dark themes. This repository ships only the example book ("Guida di esempio"). The public copy at [politost.it/reader](https://politost.it/reader) also lists the free books from [politost-books](https://github.com/SuperTost100/politost-books).

## Run it locally

You need Node.js 22.22.2 or newer on the 22 line, or 24.15 or newer. CI uses 24.

```bash
git clone https://github.com/SuperTost100/politost-smartbook.git
cd politost-smartbook
npm ci          # also copies the Pyodide runtime into public/pyodide/
npm run dev     # opens on http://localhost:5173
```

Choose "Guida di esempio" to open the example book.

The default build needs no backend, account or database. `npm run build` writes a static site to `dist/`, which you can host anywhere with an SPA fallback. [Self-hosting](docs/Self-Hosting.md) has the details.

## Your data

Everything the reader keeps lives in your browser, under the site's origin:

- **Imported books.** Uploaded `.ptsb` files and the copies of catalog books you opened are in the IndexedDB database `politost-smartbook`.
- **Preferences.** The theme, whether proofs and worked solutions start open, the last chapter and paragraph read in each book, the 14-day snooze of the phone install banner, and the print page's formula mode with the measured layout speed of the device, and whether this browser opened no print dialog, so its print button makes a PDF, are in localStorage (`politost-theme`, `politost-folds`, `politost-last-read`, `pwa-install-snooze-until`, `politost-print-formulas`, `politost-print-pdf`).
- **This tab only.** The paragraph at the top of the screen for each history entry, so Back and reload return to the same place, and the print options last chosen in each book are in sessionStorage (`politost-scroll-anchors`, `ptsb-print-options`). They last for the tab's session: closing the tab usually clears them, but reopening a closed tab can bring them back. The platform build also keeps the page to return to after "Accedi con Google" there (`politost-oauth-next`) until it has been read.
- **App shell.** Production builds cache the app's own files in a Cache Storage entry named after the build, such as `smartbook-6f1f58593aaf`. The service worker caches index.html, the entry and the book page when it installs, keeps the other files as they load, and after a deploy keeps the previous build's entry for tabs still open on it, deleting older ones.

There is no export. To back up an imported book, keep its `.ptsb` file and import it again when you need it. "Rimuovi da questo dispositivo" on an imported book's card deletes the book and its reading position. To clear everything, including catalog copies, delete the site's data in your browser settings.

Importing a book, running code in the lab and plotting graphs send nothing anywhere. The Pyodide runtime is served from the app's own origin. These are the actions that do talk to a server:

- **Opening the library on a build with `VITE_BOOKS_URL`.** The reader fetches `catalog.json` from that site. politost.it points it at `books.politost.it`, and a build without it makes no such request.
- **Opening a catalog book.** The reader downloads its `.ptsb` from the same site once, checks its size and sha256, and keeps a copy in IndexedDB. Later visits open it from that copy, offline.
- **Using the platform (`VITE_PLATFORM_ENABLED=true`).** Sign-in, registration, terms consent, license keys, book access checks and the opening of a licensed chapter go to the API at `VITE_API_URL`. It is off by default and the public reader doesn't use it.

The public reader has no analytics or telemetry.

## Configuration

All settings are optional. Set them in the environment or copy `.env.example` to `.env.local`:

| Variable                | Default | What it does                                                               |
| ----------------------- | ------- | -------------------------------------------------------------------------- |
| `VITE_BASE_PATH`        | `/`     | Serves the app from a subfolder, such as `/reader`                         |
| `VITE_BOOKS_URL`        | empty   | Books site with a `catalog.json`. The home page lists its books            |
| `VITE_PLATFORM_ENABLED` | `false` | Turns on sign-in, licenses and cloud books                                 |
| `VITE_API_URL`          | empty   | Platform API address, required when the platform is on                     |

All four are read at build time. The platform API and its course books live in a separate private repository. To build offline, without numpy and matplotlib in the lab, set `SMARTBOOK_LAB_PACKAGES=0`.

## Checks

```bash
npm run lint
npm run test:content    # content-core parser tests plus the reader's content tests
npm run test:unit
npm run build
npm run test:e2e        # installs Playwright's Chromium on first run
```

CI runs all five on every pull request and on `main`. Auth tests run only with `VITE_PLATFORM_ENABLED=true`.

## Documentation

| Read this                                                                                           | To learn                                                  |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [Reader guide](docs/guida.md)                                                                       | How to use the reader, in Italian. Also served at `/docs` |
| [Reader architecture](docs/reader.md)                                                               | Routes, components and how a book loads                   |
| [Print preview](docs/Print.md)                                                                      | Print routes, options and how the preview is built        |
| [Design system](design-system/README.md)                                                            | Tokens, type, icons and the logo                          |
| [PTSB format](docs/ptsb.md)                                                                         | What a `.ptsb` file contains                              |
| [Content format](https://github.com/SuperTost100/politost-content/blob/main/spec/content-format.md) | The Markdown syntax books are written in                  |
| [Self-hosting](docs/Self-Hosting.md)                                                                | Building and serving the static site                      |
| [Search engines](docs/Search-Engines.md)                                                            | How politost.it serves crawlers a rendered page           |
| [Repository sync](docs/Repository-Sync.md)                                                          | Which repository owns what since the monorepo split       |

## Related repositories

- [politost-content](https://github.com/SuperTost100/politost-content): the content format spec, content-core (the parser, validator and PTSB reader bundled in `packages/content-core/`, MIT) and ptsb-pack (Python CLI that packs books into `.ptsb` files).
- [Smart Builder](https://github.com/SuperTost100/politost-smartbook-builder): turns lecture notes, textbooks and past exams into a smartbook. AGPL-3.0.
- [Pyxis](https://github.com/SuperTost100/politost-pyxis): a desktop study tutor that also opens `.ptsb` files.

The archived `politost-builder` is withdrawn. Don't copy code from it.

## License

[AGPL-3.0](LICENSE). The bundled content-core package has its own [MIT license](packages/content-core/LICENSE). Books you open with the reader are not covered by this license.
