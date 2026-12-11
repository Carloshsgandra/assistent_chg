// Aplica o tema antes da renderização para evitar flash de cor errada.
// Fica num arquivo separado (e não inline no index.html) para a Content-Security-Policy não precisar liberar scripts inline.
(function () {
  try {
    var pref = localStorage.getItem('cg-theme') || 'system';
    var dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
  } catch (e) {}
})();
