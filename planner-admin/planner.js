/* DUA · Instagram feed planner (private).
   Everything lives on the studio's server behind the owner's sign-in:
   posts, images (originals untouched), captions, dates and the grid order.
   Nothing here is public; images reach the page as private blob: URLs. */
(function () {
  'use strict';

  var API = document.querySelector('meta[name="dua-api"]').content.replace(/\/$/, '');
  var RT_KEY = 'dua.planner.rt';
  var TYPES = [['PHOTO', 'Photo'], ['CAROUSEL', 'Carousel'], ['REEL', 'Reel']];
  var STATUSES = [['DRAFT', 'Draft'], ['READY', 'Ready'], ['SCHEDULED', 'Scheduled'], ['PUBLISHED', 'Published']];
  var CATS = [['PILATES', 'Pilates'], ['SPA', 'SPA'], ['EDUCATIONAL', 'Educational'], ['PROMOTIONS', 'Promotions'], ['LIFESTYLE', 'Lifestyle']];
  var OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  var app = document.getElementById('app');
  var S = {
    access: null,
    view: localStorage.getItem('dua.planner.view') || 'grid',
    mode: 'plan',
    planned: [],
    published: [],
    media: [],
    ig: { connected: false, username: null },
    month: startOfMonth(new Date()),
    open: null,
    libQ: '',
    libF: 'all',
    drawer: false,
    saving: 0,
    saveErr: false,
  };

  /* ================= helpers ================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function localInput(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return dayKey(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtDate(iso, withTime) {
    if (!iso) return '';
    var d = new Date(iso);
    var s = DOW[(d.getDay() + 6) % 7] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
    return withTime ? s + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : s;
  }
  function fmtSize(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function label(list, v) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1]; return v || ''; }
  function allPosts() { return S.planned.concat(S.published); }
  function findPost(id) { return allPosts().filter(function (p) { return p.id === id; })[0] || null; }
  function findMedia(id) { return S.media.filter(function (m) { return m.id === id; })[0] || null; }
  function coverItem(p) {
    return p.items.filter(function (i) { return i.mediaId === p.coverMediaId; })[0] || p.items[0] || null;
  }
  function imgStyle(crop) {
    var c = crop || { x: 50, y: 50, zoom: 1 };
    return 'object-position:' + c.x + '% ' + c.y + '%;transform:scale(' + c.zoom + ');transform-origin:' + c.x + '% ' + c.y + '%';
  }

  var toastT;
  function toast(msg, err) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'on' + (err ? ' err' : '');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.className = err ? 'err' : ''; }, err ? 5200 : 2600);
  }

  var ICON = {
    carousel: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 3h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M4 7v12a2 2 0 0 0 2 2h12" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    reel: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V4m0 0-5 5m5-5 5 5M4 20h16"/></svg>',
    ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    lib: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="9"/><rect x="3" y="15" width="18" height="6"/></svg>',
  };

  /* ================= API ================= */
  function api(method, path, body, opts) {
    opts = opts || {};
    var go = function () {
      var h = {};
      if (S.access) h.Authorization = 'Bearer ' + S.access;
      var payload;
      if (opts.raw) { h['Content-Type'] = 'application/octet-stream'; payload = body; }
      else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
      return fetch(API + path, { method: method, headers: h, body: payload, cache: 'no-store' });
    };
    return go().then(function (res) {
      if (res.status === 401 && !opts.noRefresh && localStorage.getItem(RT_KEY)) {
        return refresh().then(function (ok) { if (!ok) throw signedOut(); return go(); });
      }
      return res;
    }).then(function (res) {
      if (res.status === 401) throw signedOut();
      if (opts.blob) { if (!res.ok) throw new Error('Image ' + res.status); return res.blob(); }
      return res.text().then(function (t) {
        var j = t ? JSON.parse(t) : {};
        if (!res.ok) { var e = new Error((j.error && j.error.message) || 'Request failed (' + res.status + ')'); e.status = res.status; e.code = j.error && j.error.code; throw e; }
        return j;
      });
    });
  }
  function signedOut() { var e = new Error('Signed out'); e.status = 401; return e; }
  var refreshing = null;
  function refresh() {
    if (refreshing) return refreshing;
    var rt = localStorage.getItem(RT_KEY);
    if (!rt) return Promise.resolve(false);
    refreshing = fetch(API + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        refreshing = null;
        if (!j || !j.accessToken) { localStorage.removeItem(RT_KEY); S.access = null; return false; }
        S.access = j.accessToken;
        if (j.refreshToken) localStorage.setItem(RT_KEY, j.refreshToken);
        return true;
      })
      .catch(function () { refreshing = null; return false; });
    return refreshing;
  }
  function fail(e) {
    if (e && e.status === 401) { renderLogin('Your sign-in has ended. Please sign in again.'); return; }
    toast((e && e.message) || 'Something went wrong', true);
  }

  /* private images: fetched with the sign-in, shown as blob: URLs */
  var blobs = {}, queue = [], active = 0;
  function imageUrl(id, variant) {
    var k = id + ':' + (variant || 'preview');
    if (!blobs[k]) {
      blobs[k] = new Promise(function (resolve, reject) {
        queue.push(function () {
          return api('GET', '/planner/media/' + id + '/' + (variant || 'preview'), undefined, { blob: true })
            .then(function (b) { resolve(URL.createObjectURL(b)); }, function (e) { delete blobs[k]; reject(e); });
        });
        pump();
      });
    }
    return blobs[k];
  }
  function pump() {
    while (active < 6 && queue.length) {
      active++;
      queue.shift()().then(done, done);
    }
    function done() { active--; pump(); }
  }
  function hydrate(root) {
    $all('img[data-media]', root || app).forEach(function (img) {
      if (img.dataset.loaded === img.dataset.media) return;
      var id = img.dataset.media;
      img.dataset.loaded = id;
      imageUrl(id).then(function (u) { if (img.dataset.media === id) img.src = u; }).catch(function () {});
    });
  }
  function imgTag(id, style) {
    return id ? '<img alt="" draggable="false" data-media="' + id + '"' + (style ? ' style="' + style + '"' : '') + '>' : '';
  }

  /* ================= sign in ================= */
  function renderLogin(msg) {
    S.access = null;
    closePanel(true);
    app.className = '';
    app.innerHTML =
      '<div class="login"><form class="login-card" id="lf" autocomplete="on">' +
      '<div class="wordmark">DUA</div><h1>Feed planner</h1><p>Private. Sign in with your studio account.</p>' +
      '<div id="lstep1"><label class="field"><span>Email</span><input class="input" id="lemail" type="email" autocomplete="username" required></label></div>' +
      '<div id="lstep2" hidden><label class="field"><span>Code from your email</span><input class="input" id="lcode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}"></label>' +
      '<p class="small muted" style="margin:-6px 0 18px">We sent a 6-digit code. <button type="button" class="btn quiet sm" id="lback">Use another email</button></p></div>' +
      '<div class="err" id="lerr">' + esc(msg || '') + '</div>' +
      '<button class="btn primary" id="lgo">Send code</button></form></div>';
    var step = 1, email = '';
    var err = $('#lerr'), go = $('#lgo');
    $('#lemail').focus();
    $('#lback').onclick = function () { step = 1; $('#lstep1').hidden = false; $('#lstep2').hidden = true; go.textContent = 'Send code'; err.textContent = ''; };
    $('#lf').onsubmit = function (e) {
      e.preventDefault();
      err.textContent = '';
      go.disabled = true;
      if (step === 1) {
        email = $('#lemail').value.trim();
        fetch(API + '/auth/otp/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, lang: 'en' }) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || 'Could not send the code'); }); })
          .then(function () { step = 2; $('#lstep1').hidden = true; $('#lstep2').hidden = false; go.textContent = 'Sign in'; $('#lcode').focus(); })
          .catch(function (x) { err.textContent = x.message; })
          .then(function () { go.disabled = false; });
      } else {
        fetch(API + '/auth/otp/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, code: $('#lcode').value.trim() }) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || 'That code did not work'); return j; }); })
          .then(function (j) {
            if (j.status !== 'signed_in') throw new Error('This email has no studio account.');
            S.access = j.accessToken;
            localStorage.setItem(RT_KEY, j.refreshToken);
            return start();
          })
          .catch(function (x) { err.textContent = x.message; })
          .then(function () { go.disabled = false; });
      }
    };
  }
  function signOut() {
    var rt = localStorage.getItem(RT_KEY);
    localStorage.removeItem(RT_KEY);
    if (rt) fetch(API + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) }).catch(function () {});
    Object.keys(blobs).forEach(function (k) { blobs[k].then(URL.revokeObjectURL, function () {}); });
    blobs = {};
    S.planned = []; S.published = []; S.media = [];
    renderLogin();
  }
  function denied() {
    app.className = '';
    app.innerHTML = '<div class="login"><div class="login-card"><div class="wordmark">DUA</div><h1>Private page</h1><p>This account does not have access to the feed planner.</p><button class="btn primary" id="so">Sign out</button></div></div>';
    $('#so').onclick = signOut;
  }

  /* ================= data ================= */
  function load() {
    return Promise.all([api('GET', '/planner/posts'), api('GET', '/planner/media')]).then(function (r) {
      S.planned = r[0].planned;
      S.published = r[0].published;
      S.media = r[1];
    });
  }
  function reload() { return load().then(render).catch(fail); }
  function start() {
    return api('GET', '/planner/session').then(function (s) {
      S.ig = s.instagram;
      return load().then(function () { renderShell(); render(); });
    }).catch(function (e) {
      if (e.status === 403) return denied();
      if (e.status === 401) return renderLogin();
      app.className = 'boot';
      app.innerHTML = '<div style="text-align:center"><p class="boot-note">Could not reach the studio server.</p><button class="btn" id="rt">Try again</button></div>';
      $('#rt').onclick = start;
    });
  }

  /* saves: one at a time per post, the state line says where things are */
  function saving(n) {
    S.saving += n;
    var el = $('#save');
    if (!el) return;
    el.className = 'save-state' + (S.saveErr ? ' err' : '');
    el.textContent = S.saving > 0 ? 'Saving…' : S.saveErr ? 'Not saved — check connection' : 'All changes saved';
  }
  function track(p) {
    saving(1);
    return p.then(function (v) { S.saveErr = false; saving(-1); return v; }, function (e) { S.saveErr = e.status !== 401; saving(-1); fail(e); throw e; });
  }
  var patchTimers = {}, patchBodies = {}, chains = {}, inflight = {};
  function patchPost(id, body, now) {
    var p = findPost(id);
    if (p) Object.keys(body).forEach(function (k) { p[k] = body[k]; });
    patchBodies[id] = Object.assign(patchBodies[id] || {}, body);
    clearTimeout(patchTimers[id]);
    // One save at a time per post, in order: a late answer never undoes a newer edit.
    var send = function () {
      delete patchTimers[id];
      inflight[id] = (inflight[id] || 0) + 1;
      chains[id] = (chains[id] || Promise.resolve()).catch(function () {}).then(function () {
        var b = patchBodies[id];
        delete patchBodies[id];
        if (!b) return null;
        return track(api('PATCH', '/planner/posts/' + id, b));
      }).then(function (fresh) {
        inflight[id]--;
        if (fresh && !inflight[id] && !patchBodies[id]) replacePost(fresh);
        return fresh;
      }, function (e) { inflight[id]--; throw e; });
      return chains[id];
    };
    if (now) return send();
    S.saveErr = false;
    var el = $('#save'); if (el && !S.saving) el.textContent = 'Editing…';
    patchTimers[id] = setTimeout(send, 600);
    return Promise.resolve();
  }
  function flushPatches() { Object.keys(patchTimers).forEach(function (id) { clearTimeout(patchTimers[id]); if (patchBodies[id]) patchPost(id, {}, true); }); }
  window.addEventListener('beforeunload', function (e) { if (Object.keys(patchBodies).length || S.saving > 0) { flushPatches(); e.preventDefault(); e.returnValue = ''; } });
  function replacePost(fresh) {
    var moved = false;
    ['planned', 'published'].forEach(function (k) {
      S[k] = S[k].map(function (p) {
        if (p.id !== fresh.id) return p;
        if ((k === 'published') !== (fresh.status === 'PUBLISHED')) moved = true;
        // Keep what is being typed and not yet sent.
        var pending = patchBodies[fresh.id] || {};
        return Object.assign(fresh, pending);
      });
    });
    if (moved) reload();
  }

  /* ================= uploads ================= */
  function pickFiles(multiple) {
    return new Promise(function (resolve) {
      var i = document.createElement('input');
      i.type = 'file';
      i.accept = 'image/jpeg,image/png,image/webp';
      i.multiple = !!multiple;
      i.onchange = function () { resolve(Array.prototype.slice.call(i.files || [])); };
      i.click();
    });
  }
  function makePreview(file) {
    // A light copy for the grid (long side 1200 px); the original is stored as it is.
    return createImageBitmap(file).then(function (bmp) {
      var k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      var g = c.getContext('2d');
      g.fillStyle = '#F3F0E9';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (r) { c.toBlob(function (b) { r({ blob: b, w: bmp.width, h: bmp.height }); }, 'image/jpeg', 0.86); });
    });
  }
  function uploadFiles(files) {
    var ok = files.filter(function (f) { return OK_TYPES.indexOf(f.type) >= 0; });
    if (ok.length < files.length) toast((files.length - ok.length) + ' file(s) skipped: only JPG, PNG and WebP', true);
    if (!ok.length) return Promise.resolve([]);
    var ids = [], n = 0;
    saving(1);
    var chain = ok.reduce(function (p, f) {
      return p.then(function () {
        n++;
        var el = $('#save'); if (el) el.textContent = 'Uploading ' + n + ' of ' + ok.length + '…';
        return makePreview(f).catch(function () { return null; }).then(function (pv) {
          var q = '?filename=' + encodeURIComponent(f.name.slice(0, 200)) + (pv ? '&width=' + pv.w + '&height=' + pv.h : '');
          return api('POST', '/planner/media' + q, f, { raw: true }).then(function (m) {
            ids.push(m.id);
            S.media.unshift(m);
            if (pv && pv.blob) return api('PUT', '/planner/media/' + m.id + '/preview', pv.blob, { raw: true }).catch(function () {});
          });
        });
      });
    }, Promise.resolve());
    return chain.then(function () { S.saveErr = false; saving(-1); return ids; }, function (e) { saving(-1); fail(e); return ids; });
  }
  function createPosts(mediaIds, opts) {
    opts = opts || {};
    if (!mediaIds.length) return Promise.resolve([]);
    var body = { mediaIds: mediaIds, carousel: !!opts.carousel };
    if (opts.published) { body.status = 'PUBLISHED'; if (opts.publishedAt) body.publishedAt = opts.publishedAt; }
    return track(api('POST', '/planner/posts', body)).then(function (r) { return r.posts; });
  }
  /** New posts land where they were dropped in the grid (index among planned posts). */
  function placeNew(posts, index) {
    if (index == null) return reload();
    return load().then(function () {
      var newIds = posts.map(function (p) { return p.id; });
      var rest = S.planned.filter(function (p) { return newIds.indexOf(p.id) < 0; }).map(function (p) { return p.id; });
      rest.splice.apply(rest, [Math.min(index, rest.length), 0].concat(newIds));
      return saveOrder(rest);
    }).then(render).catch(fail);
  }
  function saveOrder(ids) {
    var by = {};
    S.planned.forEach(function (p) { by[p.id] = p; });
    S.planned = ids.map(function (id) { return by[id]; }).filter(Boolean);
    S.planned.forEach(function (p, i) { p.position = i; });
    return track(api('POST', '/planner/posts/reorder', { ids: ids }));
  }

  /* ================= shell ================= */
  function renderShell() {
    app.className = '';
    app.innerHTML =
      '<header class="top"><div class="top-in">' +
      '<div class="brand"><b>DUA</b><span>Feed planner</span></div>' +
      '<nav class="tabs" aria-label="Views">' +
      '<button data-view="grid">Grid</button><button data-view="calendar">Calendar</button><button data-view="library">Library</button></nav>' +
      '<span class="save-state" id="save">All changes saved</span>' +
      '<button class="btn sm" id="igbtn" title="Instagram">' + ICON.ig + '<span>Instagram</span></button>' +
      '<button class="btn quiet sm" id="out">Sign out</button>' +
      '</div></header>' +
      '<div class="main"><section class="stage" id="stage"></section><aside class="drawer" id="drawer"></aside></div>' +
      '<div class="scrim" id="scrim"></div><aside class="panel" id="panel" aria-label="Post"></aside>';
    $all('.tabs button').forEach(function (b) {
      b.onclick = function () { flushPatches(); S.view = b.dataset.view; localStorage.setItem('dua.planner.view', S.view); render(); };
    });
    $('#out').onclick = signOut;
    $('#igbtn').onclick = openInstagram;
    $('#scrim').onclick = function () { closePanel(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if ($('.modal')) $('.modal').remove(); else closePanel(); } });
  }

  function render() {
    if (!$('#stage')) return;
    $all('.tabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === S.view)); });
    var drawer = $('#drawer');
    drawer.hidden = !(S.view === 'grid' && S.mode === 'plan');
    if (S.view === 'grid') renderGrid();
    else if (S.view === 'calendar') renderCalendar();
    else renderLibrary();
    if (!drawer.hidden) renderDrawer();
    hydrate();
    if (S.open) {
      if (!findPost(S.open)) closePanel(true);
      else $all('.tile').forEach(function (t) { t.classList.toggle('sel', t.dataset.id === S.open); });
    }
  }

  /* ================= grid ================= */
  function tileHtml(p, i, kind) {
    var c = coverItem(p);
    var kindIcon = p.type === 'CAROUSEL' || p.items.length > 1 ? ICON.carousel : p.type === 'REEL' ? ICON.reel : '';
    var meta = kind === 'planned'
      ? '<div class="meta"><span class="dot ' + p.status + '"></span><span class="mtx">' + (p.plannedAt ? esc(fmtDate(p.plannedAt, true)) : esc(label(STATUSES, p.status))) + '</span></div>'
      : '<div class="meta"><span class="dot PUBLISHED"></span><span class="mtx">' + esc(fmtDate(p.publishedAt)) + '</span></div>';
    return '<div class="tile ' + kind + '" tabindex="0" role="button" aria-label="Open post" data-id="' + p.id + '"' +
      ' data-drag="post" data-list="' + kind + '" data-drop="tile" data-index="' + i + '">' +
      '<div class="frame">' + (c ? imgTag(c.mediaId, imgStyle(p.crop)) : '<div class="empty-img">No image</div>') + '</div>' +
      (kindIcon ? '<span class="kind">' + kindIcon + '</span>' : '') + meta + '</div>';
  }
  function renderGrid() {
    var st = $('#stage');
    var preview = S.mode === 'preview';
    var total = S.planned.length + S.published.length;
    st.innerHTML =
      '<div class="toolbar">' +
      '<div class="seg" role="group" aria-label="Mode"><button data-mode="plan" aria-pressed="' + !preview + '">Plan</button><button data-mode="preview" aria-pressed="' + preview + '">Feed preview</button></div>' +
      '<span class="grow"></span>' +
      (preview ? '' : '<span class="small muted">' + S.planned.length + ' planned · ' + S.published.length + ' published</span>' +
        '<button class="btn sm only-narrow" id="drawerBtn">' + ICON.lib + 'Library</button>' +
        '<button class="btn primary sm" id="upBtn">' + ICON.up + 'Upload</button>') +
      '</div>' +
      '<div class="feed ' + (preview ? 'preview' : 'plan') + '" id="feed">' +
      (preview ? '<div class="ig-head"><div class="av">DUA</div><div><strong>dua_pilates_spa</strong><span>' + total + ' posts · DUA Pilates &amp; SPA · Tirana</span></div></div>' : '') +
      '<div class="grid" id="grid" data-drop="grid">' +
      (S.planned.length ? S.planned.map(function (p, i) { return tileHtml(p, i, 'planned'); }).join('') :
        preview ? '' : '<div class="drop-empty" data-drop="grid"><strong>Plan the next posts</strong>Drop images here, drag them in from the library, or use Upload.</div>') +
      (S.published.length ? '<div class="divider">Published on Instagram</div>' + S.published.map(function (p, i) { return tileHtml(p, i, 'published'); }).join('') : '') +
      '</div></div>';
    $all('[data-mode]', st).forEach(function (b) { b.onclick = function () { S.mode = b.dataset.mode; render(); }; });
    if ($('#upBtn')) $('#upBtn').onclick = function (e) { uploadMenu(e.currentTarget); };
    if ($('#drawerBtn')) $('#drawerBtn').onclick = function () { S.drawer = !S.drawer; $('#drawer').classList.toggle('open', S.drawer); };
    $all('.tile', st).forEach(function (t) {
      t.addEventListener('click', function () { if (!justDragged) openPanel(t.dataset.id); });
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(t.dataset.id); } });
    });
  }
  function uploadMenu(anchor) {
    popMenu(anchor, [
      ['Upload as separate posts', function () { pickFiles(true).then(uploadFiles).then(function (ids) { return createPosts(ids); }).then(function (p) { if (p.length) { toast(p.length + ' post(s) added to the plan'); reload(); } }); }],
      ['Upload as one carousel', function () { pickFiles(true).then(uploadFiles).then(function (ids) { return createPosts(ids, { carousel: true }); }).then(function (p) { if (p.length) { toast('Carousel added to the plan'); reload(); } }); }],
      ['Upload to library only', function () { pickFiles(true).then(uploadFiles).then(function (ids) { if (ids.length) { toast(ids.length + ' image(s) in the library'); render(); } }); }],
    ]);
  }
  function popMenu(anchor, items) {
    $all('.pop').forEach(function (p) { p.remove(); });
    var r = anchor.getBoundingClientRect();
    var m = document.createElement('div');
    m.className = 'pop';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.textContent = it[0];
      b.onclick = function () { m.remove(); it[1](); };
      m.appendChild(b);
    });
    document.body.appendChild(m);
    var left = Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 10);
    m.style.left = Math.max(10, left + window.scrollX) + 'px';
    m.style.top = (r.bottom + 6 + window.scrollY) + 'px';
    setTimeout(function () {
      document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off); } });
    });
  }

  /* library drawer beside the grid: drag from here into the plan */
  function libraryList(filter, q) {
    q = (q || '').toLowerCase();
    return S.media.filter(function (m) {
      if (filter === 'unused' && m.usedIn) return false;
      if (filter === 'used' && !m.usedIn) return false;
      if (filter === 'upload' && m.source !== 'UPLOAD') return false;
      if (filter === 'instagram' && m.source !== 'INSTAGRAM') return false;
      return !q || m.filename.toLowerCase().indexOf(q) >= 0;
    });
  }
  function renderDrawer() {
    var d = $('#drawer');
    d.classList.toggle('open', S.drawer);
    var unused = libraryList('unused');
    d.innerHTML = '<div class="drawer-h"><h3>Library</h3><span>' +
      '<button class="btn sm" id="dUp">' + ICON.up + 'Add</button>' +
      '<button class="btn quiet sm only-narrow" id="dX" aria-label="Close">' + ICON.x + '</button></span></div>' +
      '<div class="drawer-tip">Unused images. Drag one into the grid.</div>' +
      '<div class="drawer-list">' + (unused.length ? unused.map(function (m) {
        return '<div class="mthumb" data-drag="media" data-id="' + m.id + '" title="' + esc(m.filename) + '">' + imgTag(m.id) + '</div>';
      }).join('') : '<p class="small muted" style="grid-column:1/-1">No unused images. Upload to the library to keep ideas here.</p>') + '</div>';
    $('#dUp').onclick = function () { pickFiles(true).then(uploadFiles).then(function (ids) { if (ids.length) render(); }); };
    if ($('#dX')) $('#dX').onclick = function () { S.drawer = false; d.classList.remove('open'); };
  }

  /* ================= calendar ================= */
  function renderCalendar() {
    var st = $('#stage');
    var m0 = S.month;
    var first = new Date(m0.getFullYear(), m0.getMonth(), 1);
    var startD = new Date(first);
    startD.setDate(1 - ((first.getDay() + 6) % 7));
    var byDay = {};
    S.planned.forEach(function (p) { if (p.plannedAt) (byDay[dayKey(new Date(p.plannedAt))] = byDay[dayKey(new Date(p.plannedAt))] || []).push(p); });
    S.published.forEach(function (p) { if (p.publishedAt) (byDay[dayKey(new Date(p.publishedAt))] = byDay[dayKey(new Date(p.publishedAt))] || []).push(p); });
    var today = dayKey(new Date());
    var cells = '';
    for (var i = 0; i < 42; i++) {
      var d = new Date(startD);
      d.setDate(startD.getDate() + i);
      if (i === 35 && d.getMonth() !== m0.getMonth()) break;
      var k = dayKey(d);
      var list = (byDay[k] || []).sort(function (a, b) { return new Date(a.plannedAt || a.publishedAt) - new Date(b.plannedAt || b.publishedAt); });
      cells += '<div class="day' + (d.getMonth() !== m0.getMonth() ? ' out' : '') + (k === today ? ' today' : '') + '" data-drop="day" data-date="' + k + '"><span class="dnum">' + d.getDate() + '</span>' +
        list.map(chipHtml).join('') + '</div>';
    }
    var unscheduled = S.planned.filter(function (p) { return !p.plannedAt; });
    st.innerHTML =
      '<div class="cal-wrap"><div class="cal">' +
      '<div class="cal-h"><h2>' + MONTHS[m0.getMonth()] + ' ' + m0.getFullYear() + '</h2>' +
      '<button class="btn sm" id="cPrev" aria-label="Previous month">‹</button><button class="btn sm" id="cToday">Today</button><button class="btn sm" id="cNext" aria-label="Next month">›</button></div>' +
      '<div class="cal-grid">' + DOW.map(function (d) { return '<div class="cal-dow">' + d + '</div>'; }).join('') + cells + '</div>' +
      '<p class="small muted" style="margin-top:12px">Drag a post to another day to move it; the time stays. Published posts are shown faded.</p></div>' +
      '<div class="tray" data-drop="tray"><h3>No date yet</h3><p>Drag onto a day to plan it. Drag a post here to clear its date.</p><div class="list">' +
      (unscheduled.length ? unscheduled.map(chipHtml).join('') : '<span class="small muted">Every planned post has a date.</span>') + '</div></div></div>';
    $('#cPrev').onclick = function () { S.month = new Date(m0.getFullYear(), m0.getMonth() - 1, 1); render(); };
    $('#cNext').onclick = function () { S.month = new Date(m0.getFullYear(), m0.getMonth() + 1, 1); render(); };
    $('#cToday').onclick = function () { S.month = startOfMonth(new Date()); render(); };
    $all('.chip', st).forEach(function (c) { c.addEventListener('click', function () { if (!justDragged) openPanel(c.dataset.id); }); });
  }
  function chipHtml(p) {
    var c = coverItem(p);
    var pub = p.status === 'PUBLISHED';
    var when = pub ? p.publishedAt : p.plannedAt;
    return '<div class="chip' + (pub ? ' published' : '') + '" data-id="' + p.id + '"' + (pub ? '' : ' data-drag="post"') + ' title="' + esc((p.caption || '').slice(0, 120)) + '">' +
      '<div class="th">' + (c ? imgTag(c.mediaId, imgStyle(p.crop)) : '') + '</div>' +
      '<div class="tx"><b>' + (when ? pad(new Date(when).getHours()) + ':' + pad(new Date(when).getMinutes()) : label(TYPES, p.type)) + ' · ' + esc(label(STATUSES, p.status)) + '</b>' +
      '<i>' + esc([p.category ? label(CATS, p.category) : '', (p.caption || '').slice(0, 40)].filter(Boolean).join(' · ') || 'No caption yet') + '</i></div></div>';
  }
  function moveToDay(id, key) {
    var p = findPost(id);
    if (!p) return;
    var d = key.split('-').map(Number);
    var old = p.plannedAt ? new Date(p.plannedAt) : null;
    var at = new Date(d[0], d[1] - 1, d[2], old ? old.getHours() : 10, old ? old.getMinutes() : 0);
    patchPost(id, { plannedAt: at.toISOString() }, true).then(function () { render(); refreshPanel(); });
    render();
  }

  /* ================= library ================= */
  function renderLibrary() {
    var st = $('#stage');
    var list = libraryList(S.libF, S.libQ);
    var F = [['all', 'All'], ['unused', 'Unused'], ['used', 'In posts'], ['upload', 'Uploaded'], ['instagram', 'From Instagram']];
    st.innerHTML =
      '<div class="lib"><div class="toolbar" style="max-width:none">' +
      '<input class="input search" id="lq" type="search" placeholder="Search by file name" value="' + esc(S.libQ) + '">' +
      '<div class="seg">' + F.map(function (f) { return '<button data-f="' + f[0] + '" aria-pressed="' + (S.libF === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' +
      '<span class="grow"></span><span class="small muted">' + list.length + ' of ' + S.media.length + '</span>' +
      '<button class="btn primary sm" id="lUp">' + ICON.up + 'Upload</button></div>' +
      '<div class="lib-grid" id="lgrid">' + (list.length ? list.map(function (m) {
        return '<div class="lcard"><div class="mthumb" data-drag="media" data-id="' + m.id + '">' + imgTag(m.id) +
          (m.usedIn ? '<span class="used">In ' + m.usedIn + ' post' + (m.usedIn > 1 ? 's' : '') + '</span>' : '') + '</div>' +
          '<div class="info"><b title="' + esc(m.filename) + '">' + esc(m.filename) + '</b><span class="muted">' + m.width + '×' + m.height + ' · ' + fmtSize(m.size) + (m.source === 'INSTAGRAM' ? ' · Instagram' : '') + '</span>' +
          '<div class="acts"><button class="btn sm" data-act="plan" data-id="' + m.id + '">Add to plan</button>' +
          '<button class="btn sm quiet" data-act="dl" data-id="' + m.id + '" title="Download the original">Original</button>' +
          '<button class="btn sm quiet danger" data-act="del" data-id="' + m.id + '"' + (m.usedIn ? ' disabled title="Used in a post"' : '') + '>Delete</button></div></div></div>';
      }).join('') : '<p class="muted">' + (S.media.length ? 'Nothing matches.' : 'The library is empty. Upload images, or drop them here.') + '</p>') + '</div></div>';
    var q = $('#lq');
    q.oninput = function () { S.libQ = q.value; var pos = q.selectionStart; renderLibrary(); hydrate(); var n = $('#lq'); n.focus(); n.setSelectionRange(pos, pos); };
    $all('[data-f]', st).forEach(function (b) { b.onclick = function () { S.libF = b.dataset.f; render(); }; });
    $('#lUp').onclick = function () { pickFiles(true).then(uploadFiles).then(function (ids) { if (ids.length) { toast(ids.length + ' image(s) uploaded'); render(); } }); };
    $all('[data-act]', st).forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.id;
        if (b.dataset.act === 'plan') createPosts([id]).then(function () { toast('Added to the top of the plan'); reload(); });
        if (b.dataset.act === 'dl') downloadOriginal(id);
        if (b.dataset.act === 'del' && confirm('Delete this image from the library? This cannot be undone.')) {
          track(api('DELETE', '/planner/media/' + id)).then(function () { S.media = S.media.filter(function (m) { return m.id !== id; }); render(); toast('Image deleted'); });
        }
      };
    });
  }
  function downloadOriginal(id) {
    var m = findMedia(id);
    imageUrl(id, 'original').then(function (u) {
      var a = document.createElement('a');
      a.href = u;
      a.download = (m && m.filename) || 'image';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }).catch(fail);
  }
  function pickFromLibrary(title) {
    return new Promise(function (resolve) {
      var box = modal('<h2>' + esc(title) + '</h2><p class="muted small">Choose an image from the library, or upload a new one.</p>' +
        '<button class="btn primary sm" id="pkUp">' + ICON.up + 'Upload from computer</button>' +
        '<div class="pick-grid">' + S.media.map(function (m) { return '<div class="mthumb" data-pick="' + m.id + '" title="' + esc(m.filename) + '">' + imgTag(m.id) + '</div>'; }).join('') + '</div>', function () { resolve(null); });
      hydrate(box);
      $('#pkUp', box).onclick = function () {
        pickFiles(false).then(uploadFiles).then(function (ids) { if (ids.length) { box.closest('.modal').remove(); resolve(ids[0]); } });
      };
      $all('[data-pick]', box).forEach(function (t) { t.onclick = function () { box.closest('.modal').remove(); resolve(t.dataset.pick); }; });
    });
  }
  function modal(html, onClose) {
    var m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = '<div class="modal-card"><button class="btn quiet sm modal-x" aria-label="Close">' + ICON.x + '</button>' + html + '</div>';
    document.body.appendChild(m);
    var close = function () { m.remove(); if (onClose) onClose(); };
    $('.modal-x', m).onclick = close;
    m.addEventListener('pointerdown', function (e) { if (e.target === m) close(); });
    return $('.modal-card', m);
  }

  /* ================= side panel ================= */
  function openPanel(id) {
    flushPatches();
    S.open = id;
    $('#scrim').classList.add('on');
    $('#panel').classList.add('on');
    refreshPanel();
    $all('.tile').forEach(function (t) { t.classList.toggle('sel', t.dataset.id === id); });
  }
  function closePanel(silent) {
    flushPatches();
    S.open = null;
    var sc = $('#scrim'), pn = $('#panel');
    if (sc) sc.classList.remove('on');
    if (pn) pn.classList.remove('on');
    if (!silent) $all('.tile.sel').forEach(function (t) { t.classList.remove('sel'); });
  }
  function refreshPanel() {
    var p = S.open && findPost(S.open);
    var el = $('#panel');
    if (!p || !el) return;
    var c = coverItem(p);
    var pub = p.status === 'PUBLISHED';
    var seg = function (name, list, val) {
      return '<div class="seg" data-seg="' + name + '">' + list.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (val === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
    };
    el.innerHTML =
      '<div class="panel-h"><h2>' + (pub ? 'Published post' : 'Planned post') + '</h2><button class="btn quiet sm" id="pX" aria-label="Close">' + ICON.x + '</button></div>' +
      '<div class="panel-b">' +
      '<div class="crop" id="crop">' + (c ? '<div class="frame">' + imgTag(c.mediaId, imgStyle(p.crop)) + '</div><div class="grid3"></div>' : '') + '</div>' +
      '<div class="crop-tools"><span>Zoom</span><input type="range" id="zoom" min="1" max="3" step="0.01" value="' + p.crop.zoom + '"><button class="btn quiet sm" id="cropReset">Reset</button></div>' +
      '<p class="small muted" style="text-align:center;margin:-14px 0 22px">Drag the image to reposition it in the 3:4 tile. The original file is not changed.</p>' +
      '<div class="field"><span>' + (p.type === 'REEL' ? 'Reel cover' : p.items.length > 1 || p.type === 'CAROUSEL' ? 'Images · the dark frame is the cover' : 'Image') + '</span><div class="strip">' +
      p.items.map(function (it, i) {
        return '<div class="it' + (c && it.mediaId === c.mediaId ? ' cover' : '') + '"><div class="th">' + imgTag(it.mediaId) + '</div>' +
          (p.items.length > 1 ? '<div class="row"><button data-it="left" data-i="' + i + '" aria-label="Move left">‹</button><button data-it="cover" data-i="' + i + '" title="Use as cover">◉</button><button data-it="remove" data-i="' + i + '" aria-label="Remove">×</button><button data-it="right" data-i="' + i + '" aria-label="Move right">›</button></div>' : '') + '</div>';
      }).join('') +
      (p.type === 'CAROUSEL' ? '<button class="add" id="addImg">+ Add</button>' : '') + '</div></div>' +
      (p.instagram && p.instagram.permalink ? '<a class="ig-link" href="' + esc(p.instagram.permalink) + '" target="_blank" rel="noopener noreferrer">View on Instagram ↗</a>' : '') +
      '<div class="field"><span>Post type</span>' + seg('type', TYPES, p.type) + '</div>' +
      '<div class="field"><span>Status</span>' + seg('status', STATUSES, p.status) + '</div>' +
      '<div class="field"><span>Category</span>' + seg('category', CATS, p.category) + '</div>' +
      (pub
        ? '<label class="field"><span>Published on</span><input class="input" type="datetime-local" id="pubAt" value="' + localInput(p.publishedAt) + '"></label>'
        : '<label class="field"><span>Planned date and time</span><div style="display:flex;gap:8px"><input class="input" type="datetime-local" id="planAt" value="' + localInput(p.plannedAt) + '"><button class="btn sm quiet" id="planClear" type="button">Clear</button></div></label>') +
      '<label class="field"><span>Caption</span><textarea class="textarea" id="cap" maxlength="2200" rows="7" placeholder="Write the caption…">' + esc(p.caption) + '</textarea>' +
      '<div class="cap-row"><span id="capN">' + p.caption.length + ' / 2200</span><button class="btn sm" id="capCopy" type="button">Copy caption</button></div></label>' +
      '<label class="field"><span>Internal notes</span><textarea class="textarea" id="notes" rows="3" style="min-height:80px" placeholder="Only you see these">' + esc(p.notes) + '</textarea></label>' +
      '<div class="acts-grid">' +
      '<button class="btn" id="aReplace">Replace image</button>' +
      '<button class="btn" id="aDup">Duplicate</button>' +
      (pub ? '<button class="btn" id="aUnpub">Back to plan</button>' : '<button class="btn olive" id="aPub">Mark as published</button>') +
      (c ? '<button class="btn" id="aDl">Download original</button>' : '') +
      '<button class="btn danger" id="aDel">Delete post</button></div></div>';
    hydrate(el);
    wirePanel(p);
  }
  function wirePanel(p) {
    var id = p.id;
    $('#pX').onclick = function () { closePanel(); };
    $all('[data-seg]').forEach(function (g) {
      $all('button', g).forEach(function (b) {
        b.onclick = function () {
          var k = g.dataset.seg, v = b.dataset.v;
          if (k === 'category' && p.category === v) v = null; // tap again to clear
          var body = {};
          body[k] = v;
          $all('button', g).forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.v === v)); });
          patchPost(id, body, true).then(function () { render(); refreshPanel(); });
        };
      });
    });
    var cap = $('#cap');
    cap.oninput = function () { $('#capN').textContent = cap.value.length + ' / 2200'; patchPost(id, { caption: cap.value }); };
    $('#notes').oninput = function () { patchPost(id, { notes: $('#notes').value }); };
    $('#capCopy').onclick = function () {
      var done = function () { toast('Caption copied'); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(cap.value).then(done, fallback);
      else fallback();
      function fallback() { cap.select(); document.execCommand('copy'); done(); }
    };
    if ($('#planAt')) {
      $('#planAt').onchange = function () { var v = $('#planAt').value; patchPost(id, { plannedAt: v ? new Date(v).toISOString() : null }, true).then(render); };
      $('#planClear').onclick = function () { $('#planAt').value = ''; patchPost(id, { plannedAt: null }, true).then(render); };
    }
    if ($('#pubAt')) $('#pubAt').onchange = function () { var v = $('#pubAt').value; if (v) patchPost(id, { publishedAt: new Date(v).toISOString() }, true).then(reload); };
    $('#aDup').onclick = function () { track(api('POST', '/planner/posts/' + id + '/duplicate')).then(function (np) { toast('Duplicated as a draft'); return load().then(function () { render(); openPanel(np.id); }); }).catch(function () {}); };
    $('#aDel').onclick = function () {
      if (!confirm('Delete this post? Its images stay in the library.')) return;
      track(api('DELETE', '/planner/posts/' + id)).then(function () { closePanel(); toast('Post deleted'); reload(); }).catch(function () {});
    };
    if ($('#aPub')) $('#aPub').onclick = function () { patchPost(id, { status: 'PUBLISHED' }, true).then(function () { toast('Marked as published'); return reload(); }).then(refreshPanel); };
    if ($('#aUnpub')) $('#aUnpub').onclick = function () { patchPost(id, { status: 'READY' }, true).then(reload).then(refreshPanel); };
    if ($('#aDl')) $('#aDl').onclick = function () { downloadOriginal(coverItem(p).mediaId); };
    $('#aReplace').onclick = function () {
      pickFromLibrary('Replace image').then(function (mid) {
        if (!mid) return;
        var c = coverItem(p);
        var ids = p.items.map(function (i) { return i.mediaId; });
        var at = c ? ids.indexOf(c.mediaId) : 0;
        if (ids.length) ids[at] = mid; else ids = [mid];
        setItems(p, ids, { coverMediaId: mid, crop: { x: 50, y: 50, zoom: 1 } });
      });
    };
    if ($('#addImg')) $('#addImg').onclick = function () {
      pickFromLibrary('Add to carousel').then(function (mid) { if (mid) setItems(p, p.items.map(function (i) { return i.mediaId; }).concat(mid)); });
    };
    $all('[data-it]').forEach(function (b) {
      b.onclick = function () {
        var i = +b.dataset.i, ids = p.items.map(function (x) { return x.mediaId; });
        if (b.dataset.it === 'cover') return patchPost(id, { coverMediaId: ids[i], crop: { x: 50, y: 50, zoom: 1 } }, true).then(function () { render(); refreshPanel(); });
        if (b.dataset.it === 'remove') ids.splice(i, 1);
        if (b.dataset.it === 'left' && i > 0) ids.splice(i - 1, 0, ids.splice(i, 1)[0]);
        if (b.dataset.it === 'right' && i < ids.length - 1) ids.splice(i + 1, 0, ids.splice(i, 1)[0]);
        setItems(p, ids);
      };
    });
    wireCrop(p);
  }
  function setItems(p, ids, after) {
    track(api('PUT', '/planner/posts/' + p.id + '/items', { mediaIds: ids }))
      .then(function (fresh) { replacePost(fresh); return after ? patchPost(p.id, after, true) : null; })
      .then(function () { return api('GET', '/planner/media'); })
      .then(function (m) { S.media = m; render(); refreshPanel(); })
      .catch(function () {});
  }
  function wireCrop(p0) {
    var box = $('#crop'), zoom = $('#zoom');
    var c = coverItem(p0);
    var p = {};
    Object.defineProperty(p, 'crop', { get: function () { return (findPost(p0.id) || p0).crop; }, set: function (v) { (findPost(p0.id) || p0).crop = v; } });
    p.id = p0.id;
    if (!box || !c) return;
    var apply = function () {
      var img = $('img', box);
      if (img) img.setAttribute('style', imgStyle(p.crop));
      var tile = $('.tile[data-id="' + p.id + '"] img');
      if (tile) tile.setAttribute('style', imgStyle(p.crop));
    };
    var save = function () { patchPost(p.id, { crop: { x: round(p.crop.x), y: round(p.crop.y), zoom: round(p.crop.zoom) } }); };
    function round(n) { return Math.round(n * 100) / 100; }
    zoom.oninput = function () { p.crop = Object.assign({}, p.crop, { zoom: +zoom.value }); apply(); save(); };
    $('#cropReset').onclick = function () { p.crop = { x: 50, y: 50, zoom: 1 }; zoom.value = 1; apply(); save(); };
    var startX, startY, sx, sy, moving = false;
    box.addEventListener('pointerdown', function (e) {
      moving = true; startX = e.clientX; startY = e.clientY; sx = p.crop.x; sy = p.crop.y;
      box.setPointerCapture(e.pointerId); box.classList.add('moving');
    });
    box.addEventListener('pointermove', function (e) {
      if (!moving) return;
      var W = box.clientWidth, H = box.clientHeight;
      var a = (c.width || 3) / (c.height || 4);
      // How far the image reaches past the frame, at this zoom: that much movement spans 0–100%.
      var rw = (a > W / H ? H * a : W) * p.crop.zoom, rh = (a > W / H ? H : W / a) * p.crop.zoom;
      var ox = Math.max(rw - W, 1), oy = Math.max(rh - H, 1);
      p.crop = Object.assign({}, p.crop, {
        x: Math.min(100, Math.max(0, sx - (e.clientX - startX) / ox * 100)),
        y: Math.min(100, Math.max(0, sy - (e.clientY - startY) / oy * 100)),
      });
      apply();
    });
    var end = function () { if (!moving) return; moving = false; box.classList.remove('moving'); save(); };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  }

  /* ================= Instagram ================= */
  function openInstagram() {
    var box = modal(
      '<h2>Instagram</h2><p class="muted">@dua_pilates_spa · bring in the posts already on the feed. Nothing is ever published from here.</p>' +
      '<div class="status-line' + (S.ig.connected ? ' ok' : '') + '" id="igState">' +
      (S.ig.connected ? 'Connected' + (S.ig.username ? ' as <b>@' + esc(S.ig.username) + '</b>' : '') + '.' : 'Not connected. Follow the steps below once, or add published posts by hand.') + '</div>' +
      (S.ig.connected
        ? '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="igImp">Import published posts</button><button class="btn quiet danger" id="igOff">Disconnect</button></div>'
        : '') +
      '<h3>' + (S.ig.connected ? 'Replace the access token' : 'Connect with the official Instagram API') + '</h3>' +
      '<details' + (S.ig.connected ? '' : ' open') + '><summary class="small">Setup steps (free, about 10 minutes)</summary><ol class="small">' +
      '<li>In the Instagram app: <b>Settings → Account type and tools</b> — @dua_pilates_spa must be a <b>Professional</b> account (Business or Creator).</li>' +
      '<li>Go to <b>developers.facebook.com</b>, sign in, <b>My Apps → Create app</b>. Choose the use case <b>“Manage messaging &amp; content on Instagram”</b> (Instagram API). No payment or card is needed.</li>' +
      '<li>In the app: <b>Instagram → API setup with Instagram login</b>. Under <b>Generate access tokens</b>, click <b>Add account</b> and sign in as @dua_pilates_spa. If asked, accept the tester invite in Instagram (<b>Settings → Website permissions → Apps and websites</b>).</li>' +
      '<li>Click <b>Generate token</b> next to the account and copy it. It needs only the <code>instagram_business_basic</code> permission. The app can stay in development mode.</li>' +
      '<li>Paste the token below. It is checked with Instagram, stored encrypted on the studio server, renewed automatically when you import, and never shown again.</li></ol></details>' +
      '<div style="display:flex;gap:8px;margin-top:14px"><input class="input" id="igTok" type="password" autocomplete="off" placeholder="Paste the access token"><button class="btn" id="igSave">Save</button></div>' +
      '<h3>Add published posts by hand</h3><p class="small muted">If the API is not set up: save the images of the posts already on Instagram and add them here with their date. Afterwards drag them into the same order as on Instagram.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="field" style="margin:0"><span>Published on</span><input class="input" type="date" id="manDate" value="' + dayKey(new Date()) + '"></label>' +
      '<button class="btn" id="manUp">' + ICON.up + 'Choose images</button><button class="btn quiet" id="manCar">As one carousel</button></div>');
    var setState = function (html, ok) { var s = $('#igState', box); s.innerHTML = html; s.className = 'status-line' + (ok ? ' ok' : ''); };
    $('#igSave', box).onclick = function () {
      var t = $('#igTok', box).value.trim();
      if (t.length < 20) return setState('That does not look like an access token.');
      setState('Checking with Instagram…');
      api('POST', '/planner/instagram/token', { token: t }).then(function (r) {
        S.ig = { connected: true, username: r.username };
        box.closest('.modal').remove();
        toast('Instagram connected' + (r.username ? ' as @' + r.username : ''));
        openInstagram();
      }).catch(function (e) { if (e.status === 401) return fail(e); setState('Instagram did not accept the token: ' + esc(e.message)); });
    };
    if ($('#igImp', box)) $('#igImp', box).onclick = function () {
      var b = $('#igImp', box);
      b.disabled = true;
      setState('Importing from Instagram… this can take a minute.', true);
      track(api('POST', '/planner/instagram/import', { limit: 60 })).then(function (r) {
        setState('Found ' + r.found + ' posts: ' + r.added + ' added, ' + r.skipped + ' already here' + (r.failed ? ', ' + r.failed + ' could not be downloaded' : '') + '.', true);
        reload();
      }).catch(function (e) { setState('Import failed: ' + esc(e.message)); }).then(function () { b.disabled = false; });
    };
    if ($('#igOff', box)) $('#igOff', box).onclick = function () {
      if (!confirm('Forget the Instagram token? Imported posts stay.')) return;
      api('DELETE', '/planner/instagram/token').then(function () { S.ig = { connected: false, username: null }; box.closest('.modal').remove(); openInstagram(); }).catch(fail);
    };
    var manual = function (carousel) {
      var v = $('#manDate', box).value;
      pickFiles(true).then(uploadFiles).then(function (ids) {
        return createPosts(ids, { carousel: carousel, published: true, publishedAt: v ? new Date(v + 'T12:00:00').toISOString() : undefined });
      }).then(function (p) { if (p.length) { toast(p.length + ' published post(s) added'); reload(); } });
    };
    $('#manUp', box).onclick = function () { manual(false); };
    $('#manCar', box).onclick = function () { manual(true); };
  }

  /* ================= drag and drop (mouse, pen and touch) ================= */
  var pending = null, drag = null, justDragged = false;
  document.addEventListener('pointerdown', function (e) {
    var src = e.target.closest && e.target.closest('[data-drag]');
    if (!src || e.button !== 0 || e.target.closest('button,input,textarea,select,a')) return;
    pending = { x: e.clientX, y: e.clientY, src: src, touch: e.pointerType !== 'mouse' };
    if (pending.touch) {
      var me = pending;
      // On touch a short hold picks the post up; moving at once scrolls the page.
      me.timer = setTimeout(function () { if (pending === me) begin(me, me.x, me.y); }, 260);
    }
  });
  document.addEventListener('pointermove', function (e) {
    if (pending && !drag) {
      var dist = Math.abs(e.clientX - pending.x) + Math.abs(e.clientY - pending.y);
      if (pending.touch) { if (dist > 10) { clearTimeout(pending.timer); pending = null; } }
      else if (dist > 6) begin(pending, e.clientX, e.clientY);
    }
    if (drag) { e.preventDefault(); moveDrag(e.clientX, e.clientY); }
  });
  document.addEventListener('touchmove', function (e) { if (drag) e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerup', function (e) {
    if (pending) { clearTimeout(pending.timer); pending = null; }
    if (drag) { moveDrag(e.clientX, e.clientY); dropDrag(); }
  });
  document.addEventListener('pointercancel', function () { if (pending) { clearTimeout(pending.timer); pending = null; } if (drag) endDrag(); });
  document.addEventListener('contextmenu', function (e) { if (drag || (pending && pending.touch)) e.preventDefault(); });

  function begin(p, x, y) {
    var src = p.src;
    pending = null;
    if (navigator.vibrate && p.touch) try { navigator.vibrate(8); } catch (_) {}
    var img = $('img', src);
    var g = document.createElement('div');
    g.className = 'ghost';
    if (img && img.src) g.innerHTML = '<img src="' + img.src + '" alt="">';
    document.body.appendChild(g);
    src.classList.add('dragging-src');
    document.body.classList.add('is-dragging');
    drag = { kind: src.dataset.drag, list: src.dataset.list || 'planned', id: src.dataset.id, src: src, ghost: g, target: null };
    moveDrag(x, y);
  }
  function clearMarks() { $all('.ins-before,.ins-after,.over').forEach(function (n) { n.classList.remove('ins-before', 'ins-after', 'over'); }); }
  function moveDrag(x, y) {
    drag.ghost.style.left = x + 'px';
    drag.ghost.style.top = y + 'px';
    var el = document.elementFromPoint(x, y);
    var t = el && el.closest('[data-drop]');
    clearMarks();
    drag.target = null;
    if (!t) return;
    var kind = t.dataset.drop;
    if (kind === 'tile') {
      var tList = t.dataset.list;
      // Published posts move among published ones; planned and library images among the plan.
      if (drag.list === 'published' ? tList !== 'published' : tList !== 'planned') return;
      var r = t.getBoundingClientRect();
      var after = x > r.left + r.width / 2;
      t.classList.add(after ? 'ins-after' : 'ins-before');
      drag.target = { kind: tList === 'published' ? 'feed' : 'grid', index: +t.dataset.index + (after ? 1 : 0) };
    } else if (kind === 'grid') {
      if (drag.list === 'published') return;
      // Over the published part or empty space: the end of the plan.
      var onPub = el.closest('.tile.published, .divider');
      drag.target = { kind: 'grid', index: onPub ? S.planned.length : (S.planned.length ? S.planned.length : 0) };
      if (S.planned.length) { var last = $('.tile.planned[data-index="' + (S.planned.length - 1) + '"]'); if (last) last.classList.add('ins-after'); }
    } else if (kind === 'day' || kind === 'tray') {
      if (drag.kind !== 'post' || drag.list === 'published') return;
      t.classList.add('over');
      drag.target = { kind: kind, date: t.dataset.date };
    }
    // Keep the page moving when the pointer reaches the edge.
    if (y < 70) window.scrollBy(0, -14);
    else if (y > window.innerHeight - 40) window.scrollBy(0, 14);
  }
  function endDrag() {
    clearMarks();
    if (drag) { drag.ghost.remove(); drag.src.classList.remove('dragging-src'); }
    document.body.classList.remove('is-dragging');
    drag = null;
    justDragged = true;
    setTimeout(function () { justDragged = false; }, 50);
  }
  function dropDrag() {
    var d = drag;
    endDrag();
    var t = d.target;
    if (!t) return;
    if (t.kind === 'grid' && d.kind === 'post') {
      var ids = S.planned.map(function (p) { return p.id; });
      var from = ids.indexOf(d.id);
      if (from < 0) return;
      var to = t.index > from ? t.index - 1 : t.index;
      if (to === from) return;
      ids.splice(from, 1);
      ids.splice(to, 0, d.id);
      saveOrder(ids).catch(function () { reload(); });
      render();
    } else if (t.kind === 'feed') {
      var pids = S.published.map(function (p) { return p.id; });
      var pf = pids.indexOf(d.id);
      if (pf < 0) return;
      var pt = t.index > pf ? t.index - 1 : t.index;
      if (pt === pf) return;
      pids.splice(pf, 1);
      pids.splice(pt, 0, d.id);
      var byId = {};
      S.published.forEach(function (p) { byId[p.id] = p; });
      S.published = pids.map(function (id) { return byId[id]; });
      track(api('POST', '/planner/posts/reorder', { list: 'published', ids: pids })).catch(function () { reload(); });
      render();
    } else if (t.kind === 'grid' && d.kind === 'media') {
      createPosts([d.id]).then(function (posts) { return placeNew(posts, t.index); });
    } else if (t.kind === 'day') {
      moveToDay(d.id, t.date);
    } else if (t.kind === 'tray') {
      patchPost(d.id, { plannedAt: null }, true).then(function () { render(); refreshPanel(); });
      render();
    }
  }

  /* files dragged in from the computer */
  var fileDepth = 0;
  function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
  document.addEventListener('dragenter', function (e) { if (!hasFiles(e) || !$('#stage')) return; fileDepth++; $('#stage').classList.add('file-over'); });
  document.addEventListener('dragleave', function (e) { if (!hasFiles(e)) return; fileDepth = Math.max(0, fileDepth - 1); if (!fileDepth && $('#stage')) $('#stage').classList.remove('file-over'); });
  document.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    clearMarks();
    var t = e.target.closest && e.target.closest('.tile.planned');
    if (t && S.view === 'grid') { var r = t.getBoundingClientRect(); t.classList.add(e.clientX > r.left + r.width / 2 ? 'ins-after' : 'ins-before'); }
  });
  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    fileDepth = 0;
    if ($('#stage')) $('#stage').classList.remove('file-over');
    clearMarks();
    if (!S.access || !$('#stage')) return;
    var files = Array.prototype.slice.call(e.dataTransfer.files || []);
    var t = e.target.closest && e.target.closest('.tile.planned');
    var index = null;
    if (t) { var r = t.getBoundingClientRect(); index = +t.dataset.index + (e.clientX > r.left + r.width / 2 ? 1 : 0); }
    if (S.view === 'grid' && S.mode === 'plan' && !(e.target.closest && e.target.closest('#drawer'))) {
      uploadFiles(files).then(function (ids) { return createPosts(ids); }).then(function (posts) {
        if (posts.length) { toast(posts.length + ' post(s) added to the plan'); placeNew(posts, index); }
      });
    } else {
      uploadFiles(files).then(function (ids) { if (ids.length) { toast(ids.length + ' image(s) in the library'); render(); } });
    }
  });

  /* ================= go ================= */
  if (localStorage.getItem(RT_KEY)) refresh().then(function (ok) { if (ok) start(); else renderLogin(); });
  else renderLogin();
})();
