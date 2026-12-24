# Content Format

Every smartbook is a **folder** (or the inner tree of a `.ptsb` package).

## Folder layout

```text
<id>/
├── smartbook.json
├── chapters/
│   └── 01-capitolo.md
├── esercizi.md      # optional
├── esami.md         # optional
├── ide.json         # optional — lab snippets
├── grafici.json     # optional — Plotly / function plots
└── assets/          # optional — local images only
```

Reference implementation: `src/content/esempio/`.

## smartbook.json

```json
{
  "id": "esempio",
  "title": "Guida di esempio",
  "subject": "Esempio",
  "access": "public",
  "sections": {
    "smartbook":  { "enabled": true, "label": "Capitoli" },
    "formulario": { "enabled": true, "label": "Formulario" },
    "esercizi":   { "enabled": true, "label": "Esercizi" },
    "esami":      { "enabled": false, "label": "Prove d'esame" },
    "ide":        { "enabled": true, "label": "Laboratorio" },
    "grafici":    { "enabled": true, "label": "Grafici" },
    "risposte":   { "enabled": false, "label": "Soluzioni" }
  },
  "chapters": [
    {
      "id": "benvenuto",
      "number": 1,
      "title": "Benvenuto",
      "file": "01-benvenuto.md",
      "printable": true
    }
  ]
}
```

- `id` → URL `/libro/<id>`
- `access`: `public` (default) or `licensed` (encrypted `.ptsb` + platform DRM when integrated)

## Chapter markdown

### Paragraphs (required)

```markdown
## p1 | Title

Body text with **bold** and inline math $E=mc^2$.
```

Inside a paragraph the text is CommonMark (rendered by markdown-it in `@politost/content-core`):

| Works | Syntax |
|-------|--------|
| Bold, italic | `**bold**`, `*italic*` |
| Sub-headings | `### Title`, `#### Title` |
| Bullet and numbered lists, nested | `- item`, `1. item` (numbering may continue after a formula: `2. item`) |
| Quotes | `> text` |
| Code | `` `inline` ``, fenced blocks with ```` ``` ```` |
| Rule | `---` on its own line, with a blank line before it |
| Math | `$…$`, `$$…$$`, `\(…\)`, `\[…\]`, protected from markdown, so `_` and `*` inside math are safe |

Not supported on purpose: tables, raw HTML (escaped), markdown images (use `:::image`), indented code blocks (indentation is ignored), and setext headings (`Title` followed by `---` is text plus a rule).

### Numbered formulas

```markdown
:::formula{id="2.1" label="Velocità media"}
$$v = \frac{s}{t}$$
:::
```

Reference in text: `{{formula:2.1}}` (keep spaces around markers).

### Internal links

```markdown
[formulario](ref:formula/2.1)
[capitolo 2](ref:chapter/2#p1)
```

### Images (assets only)

```markdown
:::image{src="assets/schema.svg" alt="Description" caption="Fig. 2.1 — Caption"}
:::
```

The caption, and the label of a numbered formula, can hold formulas in dollars since format 1.6: `caption="Fig. 2.1 — From $\bar{x}$ to $x_0$"`. A label has no `}`, so write `$\mathbb R^3$` there. The alt text is plain text.

### Definitions, theorems and other boxes (format 1.3)

```markdown
:::theorem{id="1.2" title="di Weierstrass"}
Sia $K$ compatto e $f$ continua su $K$. Allora …
:::

:::proof
…
:::
```

The six blocks are `definition`, `theorem` (with `kind="proposition"`, `"corollary"` or `"lemma"`), `proof`, `example`, `mistake` and `remark`. `id` and `title` are optional, and the reader writes the label from them: "Teorema 1.2 · di Weierstrass". A `:::proof` right after a theorem belongs to it. A box may hold paragraphs, lists, display math, `:::formula` and `:::image`, but no other box, and boxes are allowed only in chapters. A book that uses them declares `"specVersion": "1.3"`. The full rules are in the content repository's `spec/content-format.md`.

How the reader draws them:

| Block | Look | Element id |
|-------|------|------------|
| `definition` | Terracotta tinted box | `definizione-<id>` |
| `theorem`, any `kind` | Slate tinted box | `teorema-<id>` |
| `proof` | Folded under its theorem, or on its own with a line on the left; its row opens it | none |
| `example` | Line on the left; a `:::solution` block at its end is folded under it as "Svolgimento" | `esempio-<id>` |
| `mistake` | Red line on the left | `errore-<id>` |
| `remark` | Line on the left | `osservazione-<id>` |

### Worked solutions of examples (format 1.5)

```markdown
:::example{id="1.3" title="blocco sul piano scabro"}
Statement…

:::solution
Worked solution…
:::
:::
```

The `:::solution` block comes last in the example, after a statement, at most once, with both its fence lines bare. The reader shows the statement and folds the solution under a row labelled "Svolgimento". An example without the block is shown whole, as before. A book that uses it declares `"specVersion": "1.5"`.

A reader with content-core 0.8.0 or older (format 1.4) treats such a book in two ways. Chapter text it reads directly, as in a book built into the reader, shows the example whole, with the lines `:::solution` and `:::` as text and no text lost. A `.ptsb` package is refused whole, with `Riga N: :::solution non ammesso dentro :::example`. So a book that uses the block is published only after this reader (content-core 0.9.0) is out.

### Folded proofs and solutions

When a chapter opens, proofs and worked solutions are folded, and definitions, theorems, examples, mistakes and remarks stay open. The reader's setting "Dimostrazioni e svolgimenti" (the button next to the theme toggle or, below 1024px, a choice at the bottom of the index drawer, stored as `politost-folds`) makes them open instead; changing it applies to the open chapter at once. Each section with something to fold has an "Apri tutto" / "Chiudi tutto" button under its heading, which acts on that section only and leaves the setting alone. A link or a landing on something inside a folded part opens it. In Chrome and Edge, find in page also opens one at a match.

A formula inside a box whose label repeats the box title shows no label there. In print, proofs and solutions are always open and the tints are light, with a rule on the left and the label word telling the kinds apart in black and white. Text inside an exercise, hint or solution draws any box with the line only.

## Exercises (`esercizi.md` / `esami.md`)

```markdown
:::exercise{id="E1.1" chapter="1" difficulty="facile"}
## Domanda
…

:::hint
…
:::

:::solution
…
:::
:::
```

## Lab (`ide.json`)

```json
[
  {
    "id": "hello",
    "title": "Primo programma",
    "language": "python",
    "description": "…",
    "code": "print('Ciao')"
  }
]
```

Languages: `python` (Pyodide), `matlab` / `octave` / `m` ([numbl](https://github.com/flatironinstitute/numbl), a MATLAB-compatible interpreter).

Python scripts can import the standard library, `numpy` and `matplotlib`. The first script that imports one of them downloads it, which can take a few seconds. The lab shows every open matplotlib figure under the text output as an image, up to 10 per run, so `plt.show()` is optional.

MATLAB scripts can use loops, conditions, local functions at the end of the script, anonymous functions, matrices and numbl's built-in functions, plus `fzero`, `integral`, `hilb` and `vander`, which the reader adds. A script without a semicolon echoes its result, with 5 significant digits (`format long` is not available, so print more digits with `fprintf`). 2-D plots (`plot`, `semilogy`, `loglog`, `bar`, `subplot`, `hold on`) appear under the output as images; 3-D plots (`surf`, `mesh`, `plot3`) are not drawn.

## Graphs (`grafici.json`)

Type `function` (expression in `x`) or native `plotly` config.

A `function` expression can use `+ - * / ^`, parentheses, `pi`, `e`, and these functions, bare or as `Math.sin`: `sin cos tan asin acos atan atan2 sinh cosh tanh sqrt abs log log2 log10 exp ceil floor round max min sign pow`. For example `exp(-x/2) * cos(2*pi*x)`. Anything else draws nothing.

Axis titles in a `plotly` layout can be a string (`"title": "Ore"`) or `{ "text": "Ore" }`.

## Validation

```bash
npm run validate:chapter -- --file path/to/chapter.md --chapter-number N
```

## Limitations

| Area | Limit |
|------|-------|
| Markdown | No tables; images only from `assets/` |
| Python lab | No preinstalled numpy/matplotlib |
| MATLAB lab | No `format long`, no 3-D plots or toolboxes; display differs slightly from MATLAB |

Syntax changes require parser + validator updates — treat this page as the author contract.
