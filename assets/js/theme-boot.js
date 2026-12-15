/* Applies the stored theme before the first paint.
   A classic, render-blocking script: no module, no inline code, so the strict
   Content-Security-Policy stays intact and the page never flashes the wrong
   colours. */
(function () {
  "use strict";

  var STORAGE_KEY = "briefkit.theme";

  function stored() {
    try {
      var value = window.localStorage.getItem(STORAGE_KEY);
      return value === "dark" || value === "light" ? value : null;
    } catch (error) {
      return null;
    }
  }

  var theme = stored();
  if (theme) {
    document.documentElement.setAttribute("data-theme", theme);
  }
})();