// The reader at politost.it/reader. Static files are served before this code runs, except the
// paths in run_worker_first (wrangler.jsonc): the library, the book pages and the sitemap.
//
// Search engines and AI crawlers don't run the app's JavaScript. For a book page the Worker
// therefore sends the app's HTML with the page already in it: title, description, canonical,
// JSON-LD and the text, all rendered by the books repo at build time (books.politost.it/pages/).
// In the browser the app replaces that text with its own view. When the books site can't be
// reached, the Worker sends the plain app, which loads books by itself as before.
//
// It also prints catalog books to PDF at /reader/pdf/, for the browsers on iOS that ignore
// window.print() (see "Server PDF" below).
import puppeteer from '@cloudflare/puppeteer';

const ORIGIN = 'https://politost.it';
const READER = '/reader';
const APP_TITLE = 'PoliTost Smartbook';
const OG_IMAGE = `${ORIGIN}/assets/img/og-it.png`;
const SIGNAL = 'search=yes, ai-input=yes, ai-train=no';
const ORGANIZATION = { '@type': 'Organization', '@id': `${ORIGIN}/#organization`, name: 'PoliTost', url: `${ORIGIN}/` };
const LIBRARY_DESCRIPTION =
  "I libri di testo interattivi di PoliTost: capitoli, formulario, esercizi con soluzione e prove d'esame. Gratis, nel browser, senza account.";
// The app's own routes outside /libro (src/App.tsx). Anything else under /reader is a 404.
const APP_ROUTES = new Set(['/termini', '/privacy', '/cookie', '/docs', '/auth', '/auth/callback', '/auth/accept-terms', '/redeem']);
// Book routes the app has but that are not worth indexing: interactive, little text.
const UNINDEXED = /^(laboratorio|grafici|stampa(\/.*)?)$/;

const escape = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

// True when the Accept header names text/markdown and ranks it at least as high as HTML.
function wantsMarkdown(accept) {
  const q = {};
  for (const part of (accept ?? '').toLowerCase().split(',')) {
    const [type, ...params] = part.trim().split(';');
    const weight = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    q[type.trim()] = weight ? Number(weight.slice(2)) || 0 : 1;
  }
  const html = q['text/html'] ?? q['text/*'] ?? q['*/*'] ?? 0;
  return (q['text/markdown'] ?? 0) > 0 && q['text/markdown'] >= html;
}

async function books(env, path, ttl, as = 'json') {
  const response = await fetch(`${env.BOOKS_URL}/${path}`, { cf: { cacheTtl: ttl, cacheEverything: true } });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return as === 'json' ? response.json() : response.text();
}

/**
 * Every published book with its pages, from the one file the books build writes, so a request
 * costs one subrequest however many books there are. Throws when the books site is down.
 */
async function library(env) {
  const data = await books(env, 'library.json', 300);
  return (data.books ?? []).filter((meta) => typeof meta.folder === 'string' && Array.isArray(meta.chapters));
}

const bookUrl = (meta, route) => `${ORIGIN}${READER}/libro/${meta.id}/${route}`;
const firstChapter = (meta) => bookUrl(meta, `capitolo/${meta.chapters[0].id}`);

function bookLd(meta) {
  const authors = meta.authors.map((name) => (name === 'PoliTost' ? ORGANIZATION : { '@type': 'Person', name }));
  return {
    '@type': 'Book',
    '@id': `${ORIGIN}${READER}/libro/${meta.id}#book`,
    name: meta.title,
    about: meta.subject,
    url: firstChapter(meta),
    inLanguage: 'it',
    bookFormat: 'https://schema.org/EBook',
    isAccessibleForFree: true,
    dateModified: meta.updated,
    ...(authors.length ? { author: authors } : {}),
    ...(meta.license ? { license: meta.license } : {}),
    publisher: ORGANIZATION,
  };
}

function pageLd(meta, route, page) {
  const url = bookUrl(meta, route);
  const chapter = route.startsWith('capitolo/') ? meta.chapters.find((c) => route === `capitolo/${c.id}`) : null;
  const main = chapter
    ? { '@type': 'Chapter', name: chapter.title, position: chapter.number, url, isPartOf: { '@id': `${ORIGIN}${READER}/libro/${meta.id}#book` } }
    : { '@type': 'WebPage', name: `${page.title} · ${meta.title}`, url, isPartOf: { '@id': `${ORIGIN}${READER}/libro/${meta.id}#book` } };
  const crumbs = [
    { name: 'Libreria', item: `${ORIGIN}${READER}/` },
    { name: meta.title, item: firstChapter(meta) },
    ...(route === `capitolo/${meta.chapters[0].id}` ? [] : [{ name: page.title, item: url }]),
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { ...main, inLanguage: 'it', dateModified: meta.updated, ...(meta.license ? { license: meta.license } : {}) },
      bookLd(meta),
      { '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })) },
    ],
  };
}

/** The app's index.html with this page's head and text in it. */
async function shell(request, env, page = {}) {
  const asset = await env.ASSETS.fetch(new Request(new URL(`${READER}/`, request.url)));
  const head = [];
  if (page.canonical) head.push(`<link rel="canonical" href="${escape(page.canonical)}">`);
  if (page.noindex) head.push('<meta name="robots" content="noindex">');
  if (page.markdown) head.push(`<link rel="alternate" type="text/markdown" href="${escape(page.markdown)}">`);
  if (page.canonical) {
    head.push(
      `<meta property="og:type" content="${page.article ? 'article' : 'website'}">`,
      '<meta property="og:site_name" content="PoliTost">',
      `<meta property="og:title" content="${escape(page.title)}">`,
      `<meta property="og:description" content="${escape(page.description)}">`,
      `<meta property="og:url" content="${escape(page.canonical)}">`,
      `<meta property="og:image" content="${OG_IMAGE}">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:locale" content="it_IT">',
      '<meta name="twitter:card" content="summary_large_image">',
    );
  }
  if (page.ld) head.push(jsonLd(page.ld));

  let rewriter = new HTMLRewriter().on('head', { element: (e) => e.append(head.join('\n'), { html: true }) });
  if (page.title) rewriter = rewriter.on('title', { element: (e) => e.setInnerContent(page.title) });
  if (page.description) {
    rewriter = rewriter.on('meta[name="description"]', { element: (e) => e.setAttribute('content', page.description) });
  }
  if (page.body) rewriter = rewriter.on('div#root', { element: (e) => e.after(`<div id="crawler-content">${page.body}</div>`, { html: true }) });

  const headers = new Headers(asset.headers);
  headers.delete('ETag');
  headers.delete('Content-Length');
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  headers.append('Vary', 'Accept');
  const body = request.method === 'HEAD' ? null : rewriter.transform(asset).body;
  return new Response(body, { status: page.status ?? 200, headers });
}

async function libraryPage(request, env) {
  let list;
  try {
    list = await library(env);
  } catch {
    return shell(request, env);
  }
  const items = list
    .map((meta) => {
      const chapters = meta.chapters.map((c) => `<li><a href="${escape(bookUrl(meta, `capitolo/${c.id}`))}">${c.number}. ${escape(c.title)}</a></li>`).join('');
      return `<li><h2><a href="${escape(firstChapter(meta))}">${escape(meta.title)}</a></h2><p>${escape(meta.subject)} · ${meta.chapters.length} capitoli</p><ol>${chapters}</ol></li>`;
    })
    .join('\n');
  const canonical = `${ORIGIN}${READER}/`;
  return shell(request, env, {
    title: `Libreria · ${APP_TITLE}`,
    description: LIBRARY_DESCRIPTION,
    canonical,
    body: `<main class="ssr-page sb-page"><h1>Libreria</h1><p>${escape(LIBRARY_DESCRIPTION)}</p><ul class="ssr-library">${items}</ul></main>`,
    ld: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Libreria PoliTost',
      url: canonical,
      inLanguage: 'it',
      description: LIBRARY_DESCRIPTION,
      isPartOf: { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, name: 'PoliTost', url: `${ORIGIN}/` },
      mainEntity: { '@type': 'ItemList', itemListElement: list.map((meta, i) => ({ '@type': 'ListItem', position: i + 1, url: firstChapter(meta), name: meta.title })) },
    },
  });
}

async function bookPage(request, env, id, route) {
  let meta;
  try {
    meta = (await library(env)).find((book) => book.id === id);
  } catch {
    return shell(request, env);
  }
  // A book that isn't published, such as one a student uploaded: the app opens it, nobody indexes it.
  if (!meta) return shell(request, env, { noindex: true });
  // The app sends /libro/<id> to the first chapter; do it here, so a crawler sees one URL per page.
  if (route === '' && meta.chapters.length) {
    return Response.redirect(new URL(`${READER}/libro/${meta.id}/capitolo/${meta.chapters[0].id}`, request.url).toString(), 301);
  }

  const page = meta.pages[route];
  if (!page) return shell(request, env, { noindex: true, status: UNINDEXED.test(route) ? 200 : 404 });

  const canonical = bookUrl(meta, route);
  const isChapter = route.startsWith('capitolo/');
  if (isChapter && wantsMarkdown(request.headers.get('Accept'))) {
    const text = await books(env, `${meta.folder}${route}.md`, 86400, 'text').catch(() => null);
    if (text !== null) {
      return new Response(request.method === 'HEAD' ? null : text, {
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Signal': SIGNAL,
          Vary: 'Accept',
          Link: `<${canonical}>; rel="canonical"`,
        },
      });
    }
  }

  let body;
  try {
    // Cloudflare Pages serves <route>.html at <route> and answers the .html URL with a 308.
    body = await books(env, `${meta.folder}${route}`, 86400, 'text');
  } catch {
    return shell(request, env);
  }
  return shell(request, env, {
    title: `${page.title} · ${meta.title} · ${APP_TITLE}`,
    description: page.description,
    canonical,
    article: isChapter,
    markdown: isChapter ? `${env.BOOKS_URL}/${meta.folder}${route}.md` : undefined,
    body,
    ld: pageLd(meta, route, page),
  });
}

async function sitemap(env) {
  let list;
  try {
    list = await library(env);
  } catch {
    return new Response('The books site is unreachable', { status: 503, headers: { 'Retry-After': '300' } });
  }
  const url = (loc, lastmod) => `  <url><loc>${escape(loc)}</loc>${lastmod ? `<lastmod>${lastmod.slice(0, 10)}</lastmod>` : ''}</url>`;
  const urls = [url(`${ORIGIN}${READER}/`)];
  for (const meta of list) for (const route of Object.keys(meta.pages)) urls.push(url(bookUrl(meta, route), meta.updated));
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}

// Server PDF. Some iOS browsers (Arc Search and other in-app WebKit browsers) ignore
// window.print(), but they open the share sheet for a PDF, and the sheet has Print. For them the
// reader asks for /reader/pdf/libro/<id>/stampa/<route>?<options>&v=<version>. The Worker opens
// the same print page in Browser Run's headless Chrome and saves it with page.pdf(), which prints
// like desktop Chrome: running heads, vector text, links. Any status but 200 tells the reader to
// make a simpler PDF on the phone, so every failure here must end in a quick error response.

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ID = 100;
// Books bundled in the app (src/content/<id>/smartbook.json). The app may open its bundled copy,
// whose version the catalog doesn't list, so any version is accepted; it still keys the cache.
const BUILTIN_BOOKS = new Set(['esempio']);
// The options that change what each route prints (docs/Print.md, src/lib/printOptions.ts,
// src/print/PrintPage.tsx, src/print/printMath.ts). Everything else is dropped, so it neither
// reaches the page nor splits the cache: `da` only labels a button in the options panel, and
// `return` only leads back to the book.
const PDF_PARAMS = {
  capitolo: ['esercizi', 'math', 'soluzioni'],
  libro: ['capitoli', 'esami', 'esercizi', 'formulario', 'math', 'soluzioni'],
  formulario: ['capitolo', 'math'],
  esercizi: ['capitolo', 'difficolta', 'math', 'soluzioni'],
  esami: ['capitolo', 'difficolta', 'math', 'soluzioni'],
};
// Each option in the one spelling the page reads, or null for a value the page treats as the
// default. A value the page ignores is dropped, so made-up values can't each start a render of the
// same document.
// Any run of digits, as the page reads it (src/lib/printOptions.ts, src/lib/exerciseNav.ts), so
// `0001` keeps chapter 1.
const chapterNumber = (value) => (/^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? String(Number(value)) : null);
const OPTION_VALUES = {
  capitoli: (value) => {
    if (value === '') return '';
    const numbers = [...new Set(value.split(',').map((part) => chapterNumber(part.trim())).filter(Boolean))];
    return numbers.length > 0 && numbers.length <= 200 ? numbers.map(Number).sort((a, b) => a - b).join(',') : null;
  },
  capitolo: (value) => (['tutti', 'tutte', 'altri'].includes(value) ? value : chapterNumber(value)),
  difficolta: (value) => (['facile', 'medio', 'difficile'].includes(value) ? value : null),
  esercizi: (value) => (['tutti', '3', '5', '10'].includes(value) ? value : null),
  formulario: (value) => (value === '0' || value === '1' ? value : null),
  esami: (value) => (value === '0' || value === '1' ? value : null),
  soluzioni: (value) => (value === '0' || value === '1' ? value : null),
  math: (value) => (value === 'katex' ? value : null),
};
const VERSION = /^[0-9A-Za-z.+-]{1,64}$/;

/**
 * The print page a PDF request names, or `{ error }` when its path or query is malformed.
 * `pathname` is the part after /reader/pdf. The query keeps only the options the route prints
 * with, sorted, so requests for the same document share one cache entry.
 */
export function parsePdfRequest(pathname, searchParams) {
  const match = /^\/libro\/([^/]+)\/stampa\/(capitolo\/([^/]+)|libro|formulario|esercizi|esami)$/.exec(pathname);
  if (!match) return { error: 'Unknown print route' };
  const [, bookId, route, chapterId] = match;
  const ids = chapterId === undefined ? [bookId] : [bookId, chapterId];
  if (ids.some((id) => id.length > MAX_ID || !ID.test(id))) return { error: 'Malformed book or chapter id' };
  const version = searchParams.get('v');
  if (version === null || !VERSION.test(version)) return { error: 'Missing or malformed v' };

  const section = chapterId === undefined ? route : 'capitolo';
  const query = new URLSearchParams();
  for (const key of PDF_PARAMS[section]) {
    const raw = searchParams.get(key);
    const value = raw === null || raw.length > 600 ? null : OPTION_VALUES[key](raw);
    if (value !== null) query.set(key, value);
  }
  query.sort();
  const search = query.toString();
  return { bookId, chapterId, version, printPath: `${READER}/libro/${bookId}/stampa/${route}${search ? `?${search}` : ''}` };
}

/**
 * The Cache API key of a PDF. It names the deployed version, so a deploy, which may print
 * differently, starts with an empty cache. The path is one no request reaches.
 */
export function pdfCacheKey(origin, deployId, parsed) {
  const [path, search = ''] = parsed.printPath.split('?');
  const query = new URLSearchParams(search);
  query.set('v', parsed.version);
  return `${origin}${READER}/pdf-cache/${encodeURIComponent(deployId)}${path.slice(READER.length)}?${query}`;
}

/** The header that names the PDF after the page's title, as the browser names a saved print. */
export function contentDisposition(title) {
  const name = String(title).replace(/[\p{Cc}/\\]/gu, ' ').trim().slice(0, 150) || APP_TITLE;
  // RFC 8187 leaves ' ( ) * out of the characters a filename* may hold as they are.
  const encoded = encodeURIComponent(`${name}.pdf`).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename*=UTF-8''${encoded}`;
}

/**
 * 503 when Browser Run refused a browser: the account is out of new browsers, concurrent browsers
 * or browser time for the day. The SDK reports its 429 only in the message ("Unable to create new
 * browser: code: 429: message: Browser time limit exceeded for today"). 502 for anything else.
 */
export function renderFailureStatus(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /\bcode: 429\b|rate limit|too many requests|time limit exceeded/i.test(message) ? 503 : 502;
}

// The Workers Free plan has 10 browser minutes a day, and an idle session spends them too, so a
// new browser stays open only a minute after its last command (the shortest Browser Run allows
// is 10 s). That still covers a student printing a few chapters in a row.
const KEEP_ALIVE_MS = 60_000;
// The whole render, browser included, stays under Browser Run's 60 s browser timeout.
const RENDER_MS = 50_000;
const READY_MS = 40_000;
const READY = 'html[data-print-ready="true"]';
// The print page reads the formula mode from here (src/lib/printFormulaMode.ts). A fresh browser
// context has none, and a slow or small headless machine could get Veloce; `best` prints KaTeX.
const FORMULA_PREFS = ['politost-print-formulas', JSON.stringify({ chosen: 'best', version: 1 })];
// Wide enough for the desktop layout, where the sheet shows at print size.
const VIEWPORT = { width: 1280, height: 1024 };
const PDF_MAX_AGE = 30 * 86400;
const CLIENT_MAX_AGE = 3600;

const plain = (text, status, headers = {}) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

function pdfResponse(body, disposition, maxAge) {
  return new Response(body, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': disposition,
      'Cache-Control': `public, max-age=${maxAge}`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function withTimeout(promise, ms, what) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out ${what}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** A session already running (Browser Run lets several clients share one), else a new one. */
async function openBrowser(env) {
  let sessions = [];
  try {
    sessions = await puppeteer.sessions(env.BROWSER);
  } catch (err) {
    console.error('pdf: listing browser sessions failed', err);
  }
  // Sessions with no client connected first.
  sessions.sort((a, b) => Number(Boolean(a.connectionId)) - Number(Boolean(b.connectionId)));
  for (const { sessionId } of sessions.slice(0, 3)) {
    try {
      return await puppeteer.connect(env.BROWSER, sessionId);
    } catch (err) {
      // The session may have closed after it was listed.
      console.error(`pdf: connecting to browser session ${sessionId} failed`, err);
    }
  }
  return puppeteer.launch(env.BROWSER, { keep_alive: KEEP_ALIVE_MS });
}

/** The page printed another edition than the one asked for: the catalog changed during the render. */
class EditionMismatch extends Error {}
/** The visitor asked for more renders in a minute than PDF_RENDERS allows. */
class RateLimited extends Error {}

/** Prints `pageUrl`; `edition`, when given, is the book version the page must have loaded. */
async function renderPdf(env, pageUrl, edition) {
  const deadline = Date.now() + RENDER_MS;
  const left = () => Math.max(1, deadline - Date.now());
  const browser = await openBrowser(env);
  try {
    // A context of its own, so the page starts with no storage from another render.
    const context = await browser.createBrowserContext();
    try {
      const page = await context.newPage();
      await page.setViewport(VIEWPORT);
      await page.evaluateOnNewDocument(([key, value]) => {
        if (location.protocol.startsWith('http')) localStorage.setItem(key, value);
      }, FORMULA_PREFS);
      await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: left() });
      await page.waitForSelector(READY, { timeout: Math.min(READY_MS, left()) });
      // The state just before the app would call window.print(): images, fonts and flat formulas done.
      await withTimeout(
        page.evaluate(async () => {
          if (typeof window.__politostPreparePrint === 'function') await window.__politostPreparePrint();
        }),
        left(),
        'preparing the print',
      );
      if (edition !== null) {
        const loaded = await page.evaluate(() => document.documentElement.dataset.printVersion ?? null);
        if (loaded !== edition) throw new EditionMismatch(`Printed version ${loaded}, asked for ${edition}`);
      }
      const title = await page.title();
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: true, timeout: left() });
      return { pdf, disposition: contentDisposition(title) };
    } finally {
      await context.close().catch((err) => console.error('pdf: closing the browser context failed', err));
    }
  } finally {
    // Disconnect, not close: the session stays for the next render until KEEP_ALIVE_MS passes.
    await browser.disconnect().catch((err) => console.error('pdf: disconnecting from the browser failed', err));
  }
}

// Renders running in this isolate, by cache key, so a double tap renders once.
const rendering = new Map();

async function pdfPage(request, env, ctx) {
  const url = new URL(request.url);
  const parsed = parsePdfRequest(url.pathname.slice(`${READER}/pdf`.length), url.searchParams);
  if (parsed.error) return plain(parsed.error, 400);

  const builtin = BUILTIN_BOOKS.has(parsed.bookId);
  if (!builtin) {
    let meta;
    try {
      meta = (await library(env)).find((book) => book.id === parsed.bookId);
    } catch (err) {
      console.error('pdf: the books site is unreachable', err);
      return plain('The books site is unreachable', 503, { 'Retry-After': '300' });
    }
    if (!meta) return plain('Unknown book', 404);
    if (parsed.chapterId && !meta.chapters.some((c) => c.id === parsed.chapterId)) return plain('Unknown chapter', 404);
    if (meta.version !== parsed.version) return plain(`The catalog has version ${meta.version} of this book`, 409);
  }

  // A builtin book ships in this deploy's bundle, which the key already names: its `v` would only
  // split the cache.
  const key = pdfCacheKey(url.origin, env.CF_VERSION_METADATA?.id ?? 'dev', builtin ? { ...parsed, version: 'builtin' } : parsed);
  const cache = caches.default;
  const cached = await cache.match(key);
  if (cached) return pdfResponse(cached.body, cached.headers.get('Content-Disposition'), CLIENT_MAX_AGE);

  let job = rendering.get(key);
  if (!job) {
    // The job is in the map before its first await, so a request for the same PDF meanwhile joins
    // it instead of asking the rate limit and Browser Run for a second render.
    job = (async () => {
      // Each visitor starts only a few renders a minute, so one can't spend the account's browser
      // time; the reader then makes the PDF on the device. Hosts without the binding skip it.
      if (env.PDF_RENDERS) {
        const { success } = await env.PDF_RENDERS.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
        if (!success) throw new RateLimited();
      }
      // The print page on this request's own origin, so local development renders the local build.
      return withTimeout(renderPdf(env, url.origin + parsed.printPath, builtin ? null : parsed.version), RENDER_MS + 5_000, 'rendering the PDF');
    })().then(
      (result) => {
        // The entry stays until the PDF is in the cache, so a request meanwhile finds one or the other.
        const stored = cache
          .put(key, pdfResponse(result.pdf, result.disposition, PDF_MAX_AGE))
          .catch((err) => console.error('pdf: caching failed', err))
          .finally(() => rendering.delete(key));
        ctx.waitUntil(stored);
        return result;
      },
      (err) => {
        rendering.delete(key);
        throw err;
      },
    );
    rendering.set(key, job);
  }
  try {
    const { pdf, disposition } = await job;
    return pdfResponse(pdf, disposition, CLIENT_MAX_AGE);
  } catch (err) {
    if (err instanceof RateLimited) return plain('Too many PDFs in a minute, try again later', 429, { 'Retry-After': '60' });
    if (err instanceof EditionMismatch) return plain('The catalog changed while printing, try again', 409);
    console.error(`pdf: rendering ${parsed.printPath} failed`, err);
    const status = renderFailureStatus(err);
    return status === 503
      ? plain('Browser Run is busy, try again later', 503, { 'Retry-After': '60' })
      : plain('The PDF could not be made', 502);
  }
}

const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return notFound();
    const path = new URL(request.url).pathname.slice(READER.length);

    if (path.startsWith('/pdf/')) return pdfPage(request, env, ctx);
    if (path === '/sitemap.xml') return sitemap(env);
    if (path === '/') return libraryPage(request, env);
    const book = /^\/libro\/([^/]+)\/?(.*?)\/?$/.exec(path);
    if (book) {
      let id;
      try {
        id = decodeURIComponent(book[1]);
      } catch {
        return notFound();
      }
      return bookPage(request, env, id, book[2]);
    }
    // A missing file, such as a stale script chunk: a 404, not the app.
    if (/\.[a-z0-9]+$/i.test(path)) return notFound();
    return APP_ROUTES.has(path.replace(/\/$/, '')) ? shell(request, env) : shell(request, env, { noindex: true, status: 404 });
  },
};
