// Runs before the first paint, so colours and dark mode do not flash.
try {
  var d = document.documentElement, c = JSON.parse(localStorage.getItem('ds-colors') || '[]'), m = localStorage.getItem('ds-admin-mode');
  c.forEach(function (x) { if (/^--(accent|on-accent|g1|g2|d1|d2)$/.test(x[0]) && /^#[0-9a-f]{3,6}$/i.test(x[1])) d.style.setProperty(x[0], x[1]); });
  if (location.pathname.indexOf('/admin/') === 0) d.dataset.mode = m || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch (e) { /* private mode */ }
