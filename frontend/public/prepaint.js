// comment for test
// Pre-paint theme/lang restore: prevents any light/dark, title, or RTL flash.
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
    document.title =
      lang === 'ar'
        ? 'laPick — مقارنة الأسعار والمراجعات في مصر'
        : 'laPick — Live Prices & Real Reviews in Egypt';
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0a0e13' : '#f7f6f2');
    }
  } catch {
    /* keep the static defaults */
  }
})();
