/* Picks the language before the first paint.
   Language order: ?lang= -> remembered choice -> browser language -> English.
   When the visitor needs another language, the page is hidden until the
   translation is applied (assets/js/i18n.js), so nobody sees a flash of English.
   Two safety nets make that safe: the timer armed here, and the CSS animation in
   base.css, which reveals the page after 3 s even if no module ever runs. */
(function () {
  "use strict";

  var STORAGE_KEY = "briefkit.lang";
  var PENDING_ATTRIBUTE = "data-i18n-pending";
  var REVEAL_DELAY_MS = 2500;
  var BASE_LANGUAGE = "en";
  var SUPPORTED_LANGUAGES = ["en", "fr", "es", "de", "it", "pt"];

  var root = document.documentElement;

  function requestedLanguage() {
    try {
      var fromUrl = new URLSearchParams(window.location.search).get("lang");
      if (fromUrl) {
        var code = fromUrl.toLowerCase().slice(0, 2);
        if (SUPPORTED_LANGUAGES.indexOf(code) !== -1) {
          return code;
        }
      }
    } catch (error) {
      // Malformed query string: ignore it.
    }
    return null;
  }

  function storedLanguage() {
    try {
      var value = window.localStorage.getItem(STORAGE_KEY);
      if (value && SUPPORTED_LANGUAGES.indexOf(value) !== -1) {
        return value;
      }
    } catch (error) {
      // Storage blocked: fall through to the browser language.
    }
    return null;
  }

  function browserLanguage() {
    var list = navigator.languages && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ""];
    for (var index = 0; index < list.length; index += 1) {
      var code = String(list[index]).toLowerCase().slice(0, 2);
      if (SUPPORTED_LANGUAGES.indexOf(code) !== -1) {
        return code;
      }
    }
    return null;
  }

  var target = requestedLanguage() || storedLanguage() || browserLanguage() || BASE_LANGUAGE;

  if (target !== BASE_LANGUAGE) {
    root.setAttribute("lang", target);
    root.setAttribute(PENDING_ATTRIBUTE, "");
    window.setTimeout(function () {
      root.removeAttribute(PENDING_ATTRIBUTE);
    }, REVEAL_DELAY_MS);
  }
})();