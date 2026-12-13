(() => {
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const queryParams = new URLSearchParams(window.location.search);

  const isRecovery =
    hashParams.get('type') === 'recovery' ||
    hashParams.has('access_token') ||
    hashParams.has('error') ||
    queryParams.has('code') ||
    queryParams.has('error');

  if (isRecovery) {
    window.location.replace(
      './reset.html' + window.location.search + window.location.hash
    );
  }
})();
