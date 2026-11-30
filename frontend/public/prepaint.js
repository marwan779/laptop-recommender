// Pre-paint theme/lang restore: prevents any light/dark or RTL flash.
(function () {
  try {
    var params = new URLSearchParams(window.location.search);
    var lang = params.get('lang') || localStorage.getItem('lang') || 'ar';
    if (lang !== 'en' && lang !== 'ar') lang = 'ar';
    var theme = localStorage.getItem('theme') || 'light';
    if (theme !== 'light' && theme !== 'dark') theme = 'light';
    var root = document.documentElement;
    root.setAttribute('lang', lang);
    root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    root.setAttribute('data-theme', theme);
  } catch {
    /* keep the static defaults */
  }
})();
