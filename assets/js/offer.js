/* ============================================================
   DUA — the December offer ends on 31 December at 23:59, Tirana time.
   After that the homepage bar disappears and /janar shows "ended".
   The page's links to WhatsApp carry a ready message in the page's
   language.
   ============================================================ */
(function () {
  var END = Date.parse('2027-01-01T00:00:00+01:00');
  var ended = Date.now() >= END;
  var root = document.documentElement;
  if (ended) root.classList.add('offer-ended');
  document.querySelectorAll('[data-offer-bar]').forEach(function (el) { el.hidden = ended; });

  var sq = (root.lang || 'sq').slice(0, 2) !== 'en';
  var msg = sq
    ? 'Përshëndetje! Dua të parapaguaj janarin me çmimet e dhjetorit.'
    : 'Hello! I would like to prepay January at the December prices.';
  document.querySelectorAll('[data-offer-wa]').forEach(function (a) {
    a.href = 'https://wa.me/355697104072?text=' + encodeURIComponent(msg);
  });

  /* "Ends in 3 days" — whole days, then hours on the last day. */
  var left = document.querySelector('[data-offer-left]');
  if (left && !ended) {
    var ms = END - Date.now();
    var d = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000);
    /* i18n.js would put its own Albanian line back over this one. */
    left.removeAttribute('data-sq');
    left.textContent = sq
      ? (d >= 1 ? 'Mbaron pas ' + d + (d === 1 ? ' dite' : ' ditësh') + ' · 31 dhjetor, 23:59' : 'Mbaron sot, pas ' + Math.max(1, h) + ' orësh')
      : (d >= 1 ? 'Ends in ' + d + (d === 1 ? ' day' : ' days') + ' · 31 December, 23:59' : 'Ends today, in ' + Math.max(1, h) + (h === 1 ? ' hour' : ' hours'));
  }
})();
