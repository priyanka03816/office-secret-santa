// Put <script src="recovery-redirect.js"></script> in index.html BEFORE app.js.
(function () {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (params.get('type') === 'recovery' && (params.has('access_token') || params.has('error'))) {
    window.location.replace('./reset.html' + window.location.hash);
  }
})();
