# Search engines

The app renders in the browser, so a crawler that doesn't run JavaScript would see an empty page. On politost.it the Worker in `deploy/politost/worker.js` fixes that. For the library, each chapter, the formulario, the exercises and the exams, it sends the app's `index.html` with the page already in it: title, description, canonical, JSON-LD and the text. politost-books renders that text at build time and publishes it under `books.politost.it/pages/`, so a merged book change shows up without a reader deploy. In the browser the app replaces it with its own view.

| Path under `/reader`                                                | What the Worker sends                                                                                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`                                                                 | The library, with every published book and its chapters                                                                                          |
| `/libro/<id>`                                                       | A 301 to the first chapter                                                                                                                       |
| `/libro/<id>/capitolo/<chapter>`, `formulario`, `esercizi`, `esami` | The page, ready to index. A chapter also answers `Accept: text/markdown` with its Markdown, or with the page when the Markdown file doesn't load |
| `/libro/<id>/laboratorio`, `grafici`, `stampa/...`                  | The app with `noindex`                                                                                                                           |
| `/libro/<id>` for a book that isn't published, such as an upload    | The app with `noindex`                                                                                                                           |
| `/sitemap.xml`                                                      | Every indexable page, built from the catalog                                                                                                     |
| Any other unknown path                                              | The app with `noindex` and status 404, or a plain-text 404 for a missing file such as `old.js`                                                   |

When `books.politost.it` doesn't answer, the Worker sends the plain app without `noindex`, also for a book that isn't published, and the app loads its books the usual way. `/sitemap.xml` answers 503 until the books site is back.

Deploying the Worker is described under [The public PoliTost site](Self-Hosting.md#the-public-politost-site).
