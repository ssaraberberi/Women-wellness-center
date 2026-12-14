/* ============================================================
   DUA — motion
   ------------------------------------------------------------
   · The hero window: scrolling opens a circle onto the studio
     until the room fills the screen; the wordmark parts around it.
     The numbers live on window.DUAmotion so the 3D layer
     (scene.js) frames the circle in the very same frame.
   · The next free places, live from the booking system.
   · Headings rising out of a mask, cards that tilt to the pointer.
   · Smooth wheel scrolling (Lenis) on computers.
   Nothing here is needed to read or use the page.
   ============================================================ */
(function () {
  'use strict';

  var API = 'https://api-prod-production-19a0.up.railway.app';
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hero = document.getElementById('hero');
  var stick = hero && hero.querySelector('.x-hero__stick');
  var M = window.DUAmotion = { p: 0, r: 0, cx: 0, cy: 0, vw: 0, vh: 0, heroEnd: 0, update: function () { return M; } };

  nextClasses();
  if (reduce || !hero || !stick) return;
  root.classList.add('x-motion');

  /* ---------- smooth wheel (computers only; phones keep their own scroll) ---------- */
  if (window.Lenis && window.matchMedia('(pointer: fine)').matches) {
    var lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 0.95 });
    M.lenis = lenis;
    var loop = function (t) { lenis.raf(t); window.requestAnimationFrame(loop); };
    window.requestAnimationFrame(loop);
  }

  /* ---------- the hero window ---------- */
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var ease = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var last = '';

  M.update = function () {
    var vw = window.innerWidth, vh = window.innerHeight;
    var top = hero.getBoundingClientRect().top;
    var track = Math.max(1, hero.offsetHeight - vh);
    var p = clamp(-top / track, 0, 1);
    var e = ease(clamp(p / 0.8, 0, 1));
    var small = vw < 760;
    var r0 = small ? vw * 0.31 : Math.min(vw, vh) * 0.27;
    var rMax = Math.sqrt(vw * vw + vh * vh) * 0.56;
    var cy0 = small ? 0.41 : 0.46;
    var r = r0 + (rMax - r0) * e;
    var cx = vw / 2, cy = vh * (cy0 + (0.5 - cy0) * e);

    M.p = p; M.e = e; M.r = r; M.r0 = r0; M.rMax = rMax; M.cx = cx; M.cy = cy; M.vw = vw; M.vh = vh;
    M.heroTop = top; M.track = track;

    var key = p.toFixed(4) + vw + 'x' + vh;
    if (key !== last) {
      last = key;
      var s = stick.style;
      s.setProperty('--p', p.toFixed(4));
      s.setProperty('--r', r.toFixed(1) + 'px');
      s.setProperty('--cx', cx.toFixed(1) + 'px');
      s.setProperty('--cy', cy.toFixed(1) + 'px');
      s.setProperty('--zoom', (1.22 - 0.22 * e).toFixed(4));
      s.setProperty('--sp', (e * vw * 0.42).toFixed(1) + 'px');
      s.setProperty('--sy', (e * -60).toFixed(1) + 'px');
      s.setProperty('--fade', (1 - clamp((p - 0.42) / 0.3, 0, 1)).toFixed(3));
      var pf = clamp((p - 0.28) / 0.34, 0, 1);
      s.setProperty('--pf', pf.toFixed(3));
      // The words dip out while the room opens behind them, and come back light.
      s.setProperty('--fo', (1 - Math.sin(pf * Math.PI) * 0.9).toFixed(3));
    }
    return M;
  };

  var queued = false;
  var tick = function () { queued = false; M.update(); };
  var ask = function () { if (!queued) { queued = true; window.requestAnimationFrame(tick); } };
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
  M.update();

  /* ---------- headings rise out of a mask ---------- */
  var titles = document.querySelectorAll('.ed-title');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -10% 0px' });
    Array.prototype.forEach.call(titles, function (t) {
      if (t.getBoundingClientRect().top < window.innerHeight * 0.9) return;   // already in view: leave it be
      t.classList.add('x-rise'); io.observe(t);
    });
  }

  /* ---------- cards tilt toward the pointer ---------- */
  if (window.matchMedia('(pointer: fine)').matches) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-tilt] figure'), function (fig) {
      fig.addEventListener('pointermove', function (ev) {
        var b = fig.getBoundingClientRect();
        var x = (ev.clientX - b.left) / b.width, y = (ev.clientY - b.top) / b.height;
        fig.style.setProperty('--ry', ((x - 0.5) * 10).toFixed(2) + 'deg');
        fig.style.setProperty('--rx', ((0.5 - y) * 8).toFixed(2) + 'deg');
        fig.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
        fig.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
        fig.style.setProperty('--glare', '1');
      });
      fig.addEventListener('pointerleave', function () {
        ['--rx', '--ry', '--glare'].forEach(function (k) { fig.style.removeProperty(k); });
      });
    });
  }

  /* ---------- the next free places, live ---------- */
  function nextClasses() {
    var list = document.querySelector('[data-next-list]');
    if (!list || !window.fetch) return;
    var all = list.querySelector('.x-next__all');
    var sessions = null;

    var tz = function (iso, opts) { return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'Europe/Tirane' }, opts)).format(new Date(iso)); };
    var dateOf = function (d) {
      var p = {};
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tirane', year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day;
    };
    var today = dateOf(new Date());
    var tomorrow = dateOf(new Date(Date.now() + 864e5));
    var until = dateOf(new Date(Date.now() + 8 * 864e5));
    var DAYS = { sq: ['Die', 'Hën', 'Mar', 'Mër', 'Enj', 'Pre', 'Sht'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };

    function draw() {
      if (!sessions) return;
      var sq = root.lang !== 'en';
      var now = Date.now();
      var bookable = sessions.filter(function (s) {
        return s.status === 'SCHEDULED' && s.available > 0 && new Date(s.startsAt) > now && (!s.closesAt || new Date(s.closesAt) > now);
      }).sort(function (a, b) { return new Date(a.startsAt) - new Date(b.startsAt); });
      // Classes someone has already booked (fewer places than the class holds) come
      // first; only when every class is still empty are the empty ones shown.
      var started = bookable.filter(function (s) { return s.available < (s.capacity || 5); });
      var open = (started.length ? started : bookable).slice(0, 3);
      Array.prototype.forEach.call(list.querySelectorAll('.x-next__item'), function (n) { n.remove(); });
      if (!open.length) return;
      open.forEach(function (s) {
        var d = dateOf(new Date(s.startsAt));
        var day = d === today ? (sq ? 'Sot' : 'Today') : d === tomorrow ? (sq ? 'Nesër' : 'Tomorrow')
          : DAYS[sq ? 'sq' : 'en'][new Date(d + 'T12:00:00Z').getUTCDay()] + ' ' + (+d.slice(8));
        var n = s.available;
        var left = sq ? n + (n === 1 ? ' vend' : ' vende') : n + (n === 1 ? ' place' : ' places');
        var a = document.createElement('a');
        a.className = 'x-next__item';
        a.href = '/book?class=' + encodeURIComponent(s.id);
        a.innerHTML = '<span class="x-next__day"></span><span class="x-next__time"></span><span class="x-next__left"></span><i aria-hidden="true">→</i>';
        a.children[0].textContent = day;
        a.children[1].textContent = tz(s.startsAt, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        a.children[2].textContent = left;
        if (n <= 2) a.children[2].classList.add('is-few');
        a.setAttribute('aria-label', day + ' ' + a.children[1].textContent + ', ' + left);
        list.insertBefore(a, all);
      });
    }

    fetch(API + '/public/sessions?from=' + today + '&to=' + until, { headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.sessions) { sessions = j.sessions; draw(); } })
      .catch(function () {});

    // The language switch rewrites <html lang>: redraw in the other language.
    if (window.MutationObserver) new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['lang'] });
  }
})();
