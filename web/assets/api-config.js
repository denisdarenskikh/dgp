// GitHub Pages serves the interface; local Docker installations proxy /api on the same origin.
window.DGP_ARCHIVE_ORIGIN = location.hostname === 'denisdarenskikh.github.io'
  ? 'https://dgp1-icm-api.denis-darenskikh.chatgpt.site'
  : location.origin;
