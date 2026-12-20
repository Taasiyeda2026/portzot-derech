/* Adapted from spin-off/challenge/challenges-lang.js: pretranslated pages,
   synchronous preference bootstrap. Login and untranslated routes are excluded. */
(function () {
  'use strict';
  var KEY = 'portzot-derech-course-language';
  var root = new URL('../', document.currentScript.src);
  var pages = ['strongermenu-2026.html', 'management.html', 'start/quiz.html', 'domains/alldomains.html',
    'domains/d1.html', 'domains/d2.html', 'domains/d3.html', 'domains/d4.html',
    'domains/d5.html', 'domains/d6.html', 'domains/d7.html', 'domains/d8.html',
    'domains/d9.html', 'domains/d10.html', 'idea/idea-to-product.html', 'steps/prd.html', 'steps/prd-card.html', 'steps/persona.html', 'pairing/pairing.html',
    'pairing/questionnaire.html', 'pairing/waiting.html', 'pairing/admin.html', 'pairing/matching.html'];
  var relative = location.pathname.slice(root.pathname.length);
  var isArabic = relative.indexOf('ar/') === 0;
  var page = isArabic ? relative.slice(3) : relative;
  var language = isArabic ? 'ar' : 'he';
  function valid(lang) { return lang === 'ar' || lang === 'he'; }
  function savedLanguage() {
    try { return localStorage.getItem(KEY); } catch (_) { return null; }
  }
  function saveLanguage(lang) {
    try { localStorage.setItem(KEY, lang); } catch (_) {}
  }
  function requestedLanguage(fallback) {
    var explicit = new URLSearchParams(location.search).get('lang');
    if (valid(explicit)) {
      saveLanguage(explicit);
      return explicit;
    }
    var saved = savedLanguage();
    return valid(saved) ? saved : fallback;
  }

  // Activities with live state share the course preference and switch styling.
  // Their language callback updates the current DOM without navigating.
  globalThis.CourseLanguage = {
    mount: function (control, onChange) {
      var current = requestedLanguage('he');
      var links = control.querySelectorAll('[data-course-language]');
      function updateLinks() {
        links.forEach(function (link) {
          var lang = link.dataset.courseLanguage;
          var url = new URL(location.href);
          url.searchParams.set('lang', lang);
          link.href = url.href;
          if (lang === current) link.setAttribute('aria-current', 'true');
          else link.removeAttribute('aria-current');
        });
      }
      function apply(lang, updateAddress) {
        current = lang;
        document.documentElement.lang = lang;
        document.documentElement.dir = 'rtl';
        var url = new URL(location.href);
        if (updateAddress) {
          url.searchParams.set('lang', lang);
          history.replaceState(history.state, '', url);
        }
        updateLinks();
        onChange(lang);
      }
      links.forEach(function (link) {
        link.addEventListener('click', function (event) {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          var lang = link.dataset.courseLanguage;
          saveLanguage(lang);
          apply(lang, true);
        });
      });
      globalThis.addEventListener('pageshow', function (event) {
        var saved = savedLanguage();
        if (event.persisted && valid(saved) && saved !== current) apply(saved, true);
      });
      // Keep link targets current after the activity adds or removes room parameters.
      control.addEventListener('focusin', updateLinks);
      apply(current, false);
    }
  };

  if (pages.indexOf(page) === -1) return;
  var requested = requestedLanguage(language);
  function destination(path, lang, from) {
    var url = new URL((lang === 'ar' ? 'ar/' : '') + path, root);
    url.search = from.search;
    url.searchParams.set('lang', lang);
    url.hash = from.hash;
    return url;
  }
  if (requested !== language) {
    location.replace(destination(page, requested, new URL(location.href)).href);
    return;
  }
  document.addEventListener('DOMContentLoaded', function () {
    // Branding is Hebrew in every course language; never alter image geometry.
    document.querySelectorAll('.brand,.brand-title,.site-name,img[src$="/logo.png"]').forEach(function (element) {
      element.setAttribute('translate', 'no');
      element.setAttribute('lang', 'he');
    });
    document.querySelectorAll('[data-course-language]').forEach(function (link) {
      link.href = destination(page, link.dataset.courseLanguage, new URL(location.href)).href;
      if (link.dataset.courseLanguage === language) link.setAttribute('aria-current', 'true');
      link.addEventListener('click', function (event) {
        // Avoid interrupting the response write/increment pair when changing language.
        if (window.courseLanguageBusy) { event.preventDefault(); return; }
        saveLanguage(link.dataset.courseLanguage);
        // A domain chapter hash may have changed after the page was loaded.
        link.href = destination(page, link.dataset.courseLanguage, new URL(location.href)).href;
      });
    });
    // Rewrite only the explicit allowlist. Other course sections keep their original URLs.
    document.querySelectorAll('a[href]:not([data-course-language]):not([data-reader-language])').forEach(function (link) {
      var url = new URL(link.href, location.href);
      if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
      var path = url.pathname.slice(root.pathname.length).replace(/^ar\//, '');
      if (pages.indexOf(path) === -1 || url.pathname === location.pathname) return;
      var target = destination(path, language, url);
      // Carry meeting/activity parameters without overriding the link's own parameters.
      new URL(location.href).searchParams.forEach(function (value, key) {
        if (key !== 'lang' && !target.searchParams.has(key)) target.searchParams.append(key, value);
      });
      link.href = target.href;
    });
  });
})();
