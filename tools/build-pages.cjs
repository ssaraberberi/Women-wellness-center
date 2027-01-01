/* ============================================================
   DUA — the served pages, in Albanian and in English
   ------------------------------------------------------------
   The pages are written once, in English, under src/ (with data-sq and
   i18n.js for the Albanian). Google reads the HTML as served, so each
   page is written out twice, fully translated:

     src/index.html      ->  index.html        (sq, the main address)
                         ->  en/index.html     (en)
     src/spa/index.html  ->  spa/index.html    (sq)
                         ->  en/spa/index.html (en)

   Each copy names the other (hreflang), and the language switch is a link
   between them. The packages and the spa menu are drawn by the browser
   from the live catalogue; the copies carry them as they are on the day
   of the build, and the browser redraws them from the live list on load,
   so a price change shows at once and reaches Google on the next build.

   Run after editing anything in src/ or i18n.js:
     node tools/build-pages.cjs
   (Playwright with its Chromium; nothing here is deployed.)
   ============================================================ */
const { chromium } = require('playwright');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://dua-pilates.com';
const LIVE_API = process.env.CATALOGUE_FROM || SITE;
const PAGES = [
  { src: 'src/index.html', sq: { file: 'index.html', url: '/' }, en: { file: 'en/index.html', url: '/en' } },
  { src: 'src/spa/index.html', sq: { file: 'spa/index.html', url: '/spa' }, en: { file: 'en/spa/index.html', url: '/en/spa' } },
  { src: 'src/blog/index.html', sq: { file: 'blog/index.html', url: '/blog' }, en: { file: 'en/blog/index.html', url: '/en/blog' } },
  { src: 'src/blog/reformer/index.html', sq: { file: 'blog/reformer/index.html', url: '/blog/reformer' }, en: { file: 'en/blog/reformer/index.html', url: '/en/blog/reformer' } },
];
/* Internal links that have an English twin. */
const TWINS = { '/': '/en', '/spa': '/en/spa', '/blog': '/en/blog', '/blog/reformer': '/en/blog/reformer' };
/* Scripts that draw content Google should see; everything else waits for the visitor. */
const RUN = ['i18n.js', 'catalog.js', 'spa.js'];

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      if (u.startsWith('/api/')) {
        https.get(LIVE_API + req.url, { headers: { accept: 'application/json' } }, (up) => { res.writeHead(up.statusCode, { 'content-type': 'application/json' }); up.pipe(res); })
          .on('error', () => { res.statusCode = 502; res.end(); });
        return;
      }
      let p = path.join(ROOT, u);
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
      if (!fs.existsSync(p)) { res.statusCode = 404; return res.end(); }
      res.setHeader('content-type', TYPES[path.extname(p)] || 'application/octet-stream');
      res.end(fs.readFileSync(p));
    }).listen(0, () => resolve(srv));
  });
}

/* Photos with a WebP twin (python3 tools/build-webp.py makes them). */
const WEBP = ['img', 'tour'].flatMap((dir) => fs.readdirSync(path.join(ROOT, 'assets', dir)).filter((f) => f.endsWith('.jpg') && fs.existsSync(path.join(ROOT, 'assets', dir, f.replace(/\.jpg$/, '.webp')))).map((f) => `/assets/${dir}/${f}`));

async function render(browser, port, page, lang) {
  const out = page[lang];
  const other = page[lang === 'sq' ? 'en' : 'sq'];
  const tab = await browser.newPage();
  await tab.addInitScript((l) => { try { localStorage.setItem('dua-lang', l); } catch (e) {} }, lang);
  await tab.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'localhost') return r.abort();
    if (u.pathname.startsWith('/assets/js/') && !RUN.some((s) => u.pathname.endsWith('/' + s))) return r.abort();
    return r.continue();
  });
  const errors = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  const srcUrl = `http://localhost:${port}/${page.src}`;
  await tab.goto(srcUrl, { waitUntil: 'networkidle' });
  await tab.waitForTimeout(800);
  const sourceClass = (fs.readFileSync(path.join(ROOT, page.src), 'utf8').match(/<html[^>]*class="([^"]*)"/) || [])[1] || 'no-js';

  const html = await tab.evaluate(({ lang, out, other, SITE, TWINS, sourceClass, WEBP }) => {
    const d = document;
    const root = d.documentElement;
    root.lang = lang;
    root.className = sourceClass;
    // What i18n.js keeps to switch back is not needed in a page that is already in its language.
    d.querySelectorAll('*').forEach((el) => {
      [...el.attributes].forEach((a) => { if (a.name.startsWith('data-en-')) el.removeAttribute(a.name); });
    });
    // Assets by absolute path, so the copy under /en/ finds them too.
    const abs = (v) => (v && !/^([a-z]+:|\/|#|data:)/i.test(v) ? '/' + v.replace(/^\.\//, '') : v);
    d.querySelectorAll('[src]').forEach((el) => el.setAttribute('src', abs(el.getAttribute('src'))));
    d.querySelectorAll('[srcset]').forEach((el) => el.setAttribute('srcset', el.getAttribute('srcset').split(',').map((s) => { const [u, w] = s.trim().split(/\s+/); return abs(u) + (w ? ' ' + w : ''); }).join(', ')));
    d.querySelectorAll('link[href], a[href]').forEach((el) => {
      const h = el.getAttribute('href');
      if (h.startsWith('assets/')) el.setAttribute('href', '/' + h);
      if (lang === 'en' && el.tagName === 'A' && TWINS[h]) el.setAttribute('href', TWINS[h]);
      // A section of the home page from another page: the English home page's section.
      if (lang === 'en' && el.tagName === 'A' && /^\/#/.test(h)) el.setAttribute('href', '/en' + h.slice(1));
      if (lang === 'en' && el.tagName === 'A' && h === '#top') el.setAttribute('href', '#top');
    });
    // Lighter photos: a WebP source ahead of each JPEG, for browsers that take it.
    const toWebp = (set) => set.split(',').map((x) => x.trim()).map((x) => { const [u, w] = x.split(/\s+/); return WEBP.includes(u) ? u.replace(/\.jpg$/, '.webp') + (w ? ' ' + w : '') : null; });
    const webpOf = (set) => { const all = toWebp(set); return all.every(Boolean) ? all.join(', ') : null; };
    const webpSource = (set, media, sizes) => { const w = set && webpOf(set); if (!w) return null; const s = d.createElement('source'); s.type = 'image/webp'; s.srcset = w; if (media) s.media = media; if (sizes) s.sizes = sizes; return s; };
    d.querySelectorAll('img[src$=".jpg"]').forEach((img) => {
      const set = img.getAttribute('srcset') || img.getAttribute('src');
      let pic = img.parentElement && img.parentElement.tagName === 'PICTURE' ? img.parentElement : null;
      if (!pic) {
        const w = webpSource(set, null, img.getAttribute('sizes'));
        if (!w) return;
        pic = d.createElement('picture');
        img.replaceWith(pic);
        pic.appendChild(w);
        pic.appendChild(img);
        return;
      }
      pic.querySelectorAll('source:not([type])').forEach((src) => { const w = webpSource(src.getAttribute('srcset'), src.getAttribute('media'), src.getAttribute('sizes')); if (w) { ['width', 'height'].forEach((a) => src.hasAttribute(a) && w.setAttribute(a, src.getAttribute(a))); src.before(w); } });
      const w = webpSource(set, null, img.getAttribute('sizes'));
      if (w) img.before(w);
    });
    // Head: this page's address, and its twin.
    d.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang]').forEach((l) => l.remove());
    const link = (rel, href, hreflang) => { const l = d.createElement('link'); l.rel = rel; l.href = href; if (hreflang) l.hreflang = hreflang; d.head.appendChild(l); };
    const self = SITE + out.url;
    link('canonical', self);
    const sq = lang === 'sq' ? out.url : other.url;
    const en = lang === 'en' ? out.url : other.url;
    link('alternate', SITE + sq, 'sq');
    link('alternate', SITE + en, 'en');
    link('alternate', SITE + sq, 'x-default');
    const og = d.head.querySelector('meta[property="og:url"]');
    if (og) og.setAttribute('content', self);
    // The language switch: a link to the twin page.
    d.querySelectorAll('button[data-lang]').forEach((b) => {
      const to = b.getAttribute('data-lang');
      const a = d.createElement('a');
      a.className = b.className;
      a.textContent = b.textContent;
      a.href = to === lang ? out.url : other.url;
      a.hreflang = to;
      a.lang = to;
      if (to === lang) { a.classList.add('is-active'); a.setAttribute('aria-current', 'true'); } else a.classList.remove('is-active');
      b.replaceWith(a);
    });
    return '<!doctype html>\n' + root.outerHTML;
  }, { lang, out, other, SITE, TWINS, sourceClass, WEBP });

  await tab.close();
  const note = `<!-- Generated by tools/build-pages.cjs from ${page.src} (${lang}). Edit the source, then run: node tools/build-pages.cjs -->\n`;
  const file = path.join(ROOT, out.file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html.replace('<!doctype html>\n', '<!doctype html>\n' + note) + '\n');
  return { file: out.file, errors };
}

(async () => {
  const srv = await serve();
  const port = srv.address().port;
  const browser = await chromium.launch();
  for (const page of PAGES) for (const lang of ['sq', 'en']) {
    const r = await render(browser, port, page, lang);
    console.log('wrote', r.file, r.errors.length ? 'ERRORS: ' + r.errors.join(' | ') : '');
  }
  await browser.close();
  srv.close();
})();
