/*
 * Studio: show new uploads before the site has published them.
 * Previews load images from the live site (/uploads/…), which only has a file once
 * GitHub Pages has rebuilt (a few minutes, sometimes longer). Until then the image is a
 * 404 and shows broken. When an /uploads/ image fails, load the same file straight from
 * the GitHub repo instead (it's committed there the moment you save).
 */
(function () {
  var REPO = 'nichachin/Nov2026_Portfolio-website';
  var BRANCH = 'main';
  var RAW = 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/public';

  document.addEventListener(
    'error',
    function (e) {
      var el = e.target;
      if (!el || el.tagName !== 'IMG' || el.dataset.rawTried) return;
      var u;
      try {
        u = new URL(el.currentSrc || el.src, location.href);
      } catch (err) {
        return;
      }
      if (u.origin !== location.origin || u.pathname.indexOf('/uploads/') !== 0) return;
      el.dataset.rawTried = '1';
      el.src = RAW + u.pathname;
    },
    true, // image errors don't bubble: listen in the capture phase
  );
})();
