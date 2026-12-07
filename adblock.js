/* Mouad TV - lightweight site-side ad/popup blocker.
   The Android app also blocks ad hosts at WebView network level.
   This protects the website in normal browsers. */
(function () {
  'use strict';
  var BAD_HOSTS = [
    'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'googletagservices.com',
    'google-analytics.com', 'googletagmanager.com', 'adservice.google.com', 'pagead2.googlesyndication.com',
    'popads.net', 'popcash.net', 'propellerads.com', 'onclicka.com', 'onclickads.net', 'adsterra.com',
    'exoclick.com', 'juicyads.com', 'trafficjunky.com', 'taboola.com', 'outbrain.com', 'mgid.com',
    'adnxs.com', 'revcontent.com', 'zedo.com', 'clickadu.com', 'hilltopads.net', 'a-ads.com',
    'ad-maven.com', 'adblade.com', 'adcash.com', 'buysellads.com', 'monetag.com', 'profitableratecpm.com',
    'mc.yandex.ru', 'yandex.ru/metrika', 'histats.com', 'statcounter.com',
    'bet365.com', '1xbet.com', 'melbet.com'
  ];
  function isBad(url) {
    try {
      var s = String(url || '');
      if (!s || s.charAt(0) === '#' || s.indexOf('about:') === 0 || s.indexOf('blob:') === 0 || s.indexOf('data:') === 0 || s.indexOf('javascript:') === 0) return false;
      var u = new URL(s, location.href);
      var h = (u.hostname || '').toLowerCase();
      if (!h || h === location.hostname) return false;
      for (var i = 0; i < BAD_HOSTS.length; i++) {
        var d = BAD_HOSTS[i];
        if (h === d || h.slice(-d.length - 1) === '.' + d) return true;
      }
      return false;
    } catch (e) { return false; }
  }
  var realOpen = window.open ? window.open.bind(window) : null;
  window.open = function (url) {
    if (isBad(url)) return null;
    /* Block unexpected popups; legitimate navigation stays in-page. */
    return null;
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (a && isBad(a.getAttribute('href'))) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  var _fetch = window.fetch && window.fetch.bind(window);
  if (_fetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && (input.url || input.href)) || '';
      if (isBad(url)) return Promise.resolve(new Response('', { status: 204, headers: { 'content-type': 'text/plain' } }));
      return _fetch(input, init);
    };
  }
  var X = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
  if (X && X.open) {
    var _open = X.open, _send = X.send;
    X.open = function (method, url) { this.__adblocked = isBad(url); return _open.apply(this, arguments); };
    X.send = function () { if (this.__adblocked) { try { this.abort(); } catch (e) {} return; } return _send.apply(this, arguments); };
  }
  var NativeCreate = Document.prototype.createElement;
  Document.prototype.createElement = function (tag) {
    var el = NativeCreate.call(this, tag);
    if (String(tag || '').toLowerCase() === 'iframe') {
      var _set = el.setAttribute.bind(el);
      el.setAttribute = function (name, value) {
        if (String(name || '').toLowerCase() === 'src' && isBad(value)) return;
        return _set(name, value);
      };
      try {
        var desc = Object.getOwnPropertyDescriptor(window.HTMLIFrameElement.prototype, 'src');
        if (desc && desc.set) {
          Object.defineProperty(el, 'src', {
            configurable: true,
            get: function () { return desc.get.call(el); },
            set: function (v) { if (isBad(v)) return; return desc.set.call(el, v); }
          });
        }
      } catch (e) { /* ignore */ }
    }
    return el;
  };
  function clean(root) {
    if (!root || !root.querySelectorAll) return;
    var nodes = root.querySelectorAll('iframe,script,img,embed,object,a');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var src = el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('data') || '';
      if (src && isBad(src)) { try { el.remove(); } catch (e) { } }
    }
  }
  function start() {
    clean(document.documentElement || document);
    try {
      new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes || [];
          for (var j = 0; j < added.length; j++) {
            var n = added[j];
            if (!n || n.nodeType !== 1) continue;
            var src = n.getAttribute && (n.getAttribute('src') || n.getAttribute('href') || n.getAttribute('data') || '');
            if (src && isBad(src)) { try { n.remove(); } catch (e) {} continue; }
            clean(n);
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { /* ignore */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();