/* ============================================================
   Touili.TV / xtream.js
   رموز IPTV جاهزة + اتصال Xtream عبر الوكيل same-origin.
   الرموز متاحة على الموقع (codes.js) وفي APK (codes.json).
   ============================================================ */

CATEGORIES.xtream = { label: 'Xtream', color: '#a78bfa' };

const XT = {
  base: '',
  user: '',
  pass: '',
  format: 'm3u8',
  streams: [],
  channels: [],
  codes: {},
  restored: false,
  signature: '',
  fallbackTried: false,
  forceLocal: false
};

const XT_KEY = 'tvguide.xtream';

function xtStatus(msg, error = false) {
  const el = $('#xt-status');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('error', error);
}

function xtBase(raw) {
  let b = String(raw || '').trim().replace(/\/+$/, '');
  if (b.endsWith('/player_api.php')) b = b.slice(0, -'/player_api.php'.length).replace(/\/+$/, '');
  return b;
}
function xtSignature() { return [XT.base, XT.user, XT.pass, XT.format].join('|'); }
/* كل خط IPTV له قنواته: ما نخلطوش قنوات خط قديم مع base dyal خط جديد. */
function xtResetForLine() {
  XT.channels.forEach((c) => { if (state.guide) delete state.guide.schedule[c.id]; });
  XT.channels = [];
  XT.streams = [];
}

/* ---------- الرموز السريعة (من codes.js على الموقع أو codes.json في APK) ---------- */
function xtCodeMap() {
  const injected = window.TOUILI_CODES;
  return (injected && typeof injected === 'object' && Object.keys(injected).length)
    ? injected
    : XT.codes;
}

function xtNormalizeCode(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 6);
}

function xtFillForm() {
  if ($('#xt-url')) $('#xt-url').value = XT.base;
  if ($('#xt-user')) $('#xt-user').value = XT.user;
  if ($('#xt-pass')) $('#xt-pass').value = XT.pass;
  if ($('#xt-format')) $('#xt-format').value = XT.format;
}

function xtRenderCodes() {
  const map = xtCodeMap();
  ['intro-codes', 'xt-codes'].forEach((id) => {
    const wrap = document.getElementById(id);
    if (!wrap) return;
    wrap.replaceChildren();
    const keys = Object.keys(map).sort();
    if (!keys.length) {
      wrap.appendChild(make('span', 'code-empty', { text: 'لا توجد رموز سريعة.' }));
      return;
    }
    keys.forEach((code) => {
      const entry = map[code] || {};
      const btn = make('button', 'code-btn', {
        dataset: { action: 'xt-code', code },
        nav: true
      });
      btn.type = 'button';
      btn.title = `${code} · ${entry.url || ''}`;
      btn.appendChild(make('b', null, { text: code }));
      btn.appendChild(make('small', null, { text: entry.label || 'خط IPTV' }));
      btn.addEventListener('click', () => xtUseCode(code));
      wrap.appendChild(btn);
    });
  });
}

function xtUseCode(raw, auto = false) {
  const code = xtNormalizeCode(raw);
  const note = $('#intro-note');
  if (code.length !== 6) {
    if (!auto && note) note.textContent = 'أدخل 6 أرقام بالضبط.';
    return false;
  }
  const entry = xtCodeMap()[code];
  if (!entry) {
    if (note) note.textContent = 'هذا الرمز غير صالح. اختر أحد الاختصارات أو أدخل حسابك.';
    xtStatus('رمز IPTV غير صالح.', true);
    return false;
  }
  XT.base = xtBase(entry.url || entry.base);
  XT.user = String(entry.username || entry.user || '');
  XT.pass = String(entry.password || entry.pass || '');
  XT.format = entry.format === 'ts' ? 'ts' : 'm3u8';
  XT.fallbackTried = false;
  XT.forceLocal = false;
  xtFillForm();
  if ($('#intro-code')) $('#intro-code').value = '';
  if (note) note.textContent = '';
  xtHideIntro();
  showView('xtream');
  xtStatus(`تم التعرف على الرمز ${code} · جاري تحميل القنوات…`);
  xtConnect(false, false);
  return true;
}

function xtShowIntro(force = false) {
  const el = $('#intro');
  if (!el) return;
  if (!force && (!window.TOUILI_APP || XT.restored || !el.hidden)) return;
  xtRenderCodes();
  const note = $('#intro-note');
  if (note) note.textContent = '';
  const input = $('#intro-code');
  if (input) input.value = '';
  el.hidden = false;
  requestAnimationFrame(() => {
    const first = input || document.querySelector('#intro [data-nav]');
    if (first) first.focus({ preventScroll: true });
  });
}

function xtHideIntro() {
  const el = $('#intro');
  if (el) el.hidden = true;
}

/* الوكيل يحل CORS و HTTPS→HTTP. GitHub Pages ثابت (بلا /xt/p) → نستعمل
   وكيل الـ Worker الدائم، الذي يسمح بـ CORS. المواقع الأخرى تستعمل نفس-origin. */
const XT_REMOTE_PROXY = 'https://touili-tv-909018.touili-tv-2026.workers.dev/xt/p';
function xtUseProxy() {
  return location.protocol === 'http:' || location.protocol === 'https:';
}
function xtProxyBase() {
  if (location.hostname === 'ffc03091-alt.github.io') return XT_REMOTE_PROXY;
  /* Dans l'APK, on utilise le même proxy Cloudflare que le site (plus fluide que
     le petit serveur local) ; retour automatique au proxy local si le réseau échoue. */
  if (window.TOUILI_APP && !XT.forceLocal) return XT_REMOTE_PROXY;
  return '/xt/p';
}
function xtUseLocalProxy() {
  XT.forceLocal = true;
  XT.channels.forEach((c) => { c.url = xtStreamUrl(c.id.replace(/^xt-/, '')); });
}
function xtFetchUrl(raw) {
  return xtUseProxy() ? `${xtProxyBase()}?u=${encodeURIComponent(raw)}` : raw;
}

function xtStreamUrl(id) {
  const raw = `${XT.base}/live/${encodeURIComponent(XT.user)}/${encodeURIComponent(XT.pass)}/${id}.${XT.format}`;
  return xtFetchUrl(raw);
}

function xtApiUrl() {
  const q = `username=${encodeURIComponent(XT.user)}&password=${encodeURIComponent(XT.pass)}`;
  return xtFetchUrl(`${XT.base}/player_api.php?${q}&action=get_live_streams`);
}

function xtSave() {
  try {
    localStorage.setItem(XT_KEY, JSON.stringify({
      base: XT.base,
      user: XT.user,
      pass: XT.pass,
      format: XT.format,
      selected: XT.channels.map((c) => ({
        id: c.id.replace(/^xt-/, ''),
        name: c.name,
        group: c.group || ''
      }))
    }));
  } catch (e) { /* التخزين غير متاح */ }
}

function xtRestore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(XT_KEY) || 'null'); } catch (e) { /* ignoré */ }
  if (!saved || !saved.base || !saved.user || !saved.pass) return false;
  XT.base = xtBase(saved.base);
  XT.user = saved.user;
  XT.pass = saved.pass;
  XT.format = saved.format === 'ts' ? 'ts' : 'm3u8';
  XT.channels = (saved.selected || []).map((s) => xtMakeChannel(s.id, s.name, s.group));
  XT.signature = xtSignature();
  return true;
}

function xtCleanName(name) {
  return String(name || 'قناة Xtream')
    .replace(/^[|\s]+|[|\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function xtLogo(name) {
  const letters = name.replace(/[^a-z0-9 ]/gi, '').split(' ').filter(Boolean)
    .map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  return letters || 'XT';
}

function xtMakeChannel(id, name, group = '') {
  const clean = xtCleanName(name);
  return {
    id: `xt-${id}`,
    name: clean,
    logo: xtLogo(clean),
    cat: 'xtream',
    group: String(group || ''),
    lang: 'XT',
    country: '',
    hue: hashString(clean) % 360,
    url: xtStreamUrl(id)
  };
}

/* كل قنوات المزوّد تدخل قائمة «جميع القنوات» مباشرة بعد الاتصال. */
function xtSyncChannels(streams) {
  const known = new Set(XT.channels.map((c) => c.id));
  streams.forEach((s) => {
    if (!s || s.stream_id == null) return;
    const id = String(s.stream_id);
    const key = `xt-${id}`;
    const existing = XT.channels.find((c) => c.id === key);
    if (existing) {
      existing.name = xtCleanName(s.name);
      existing.group = String(s.category_name || '');
      existing.url = xtStreamUrl(id);
    } else if (!known.has(key)) {
      XT.channels.push(xtMakeChannel(id, s.name, s.category_name));
      known.add(key);
    }
  });
}

function xtEnsureSchedule(ch) {
  if (state.guide.schedule[ch.id]) return;
  const start = state.guide.start.getTime();
  const end = state.guide.end.getTime();
  const every = state.guide.slotMs * 2;
  const list = [];
  let t = start;
  let i = 0;
  while (t < end) {
    const stop = Math.min(t + every, end);
    list.push({
      id: `${ch.id}-${i}`,
      channelId: ch.id,
      title: ch.name,
      desc: 'بث Xtream مباشر',
      category: 'xtream',
      start: t,
      end: stop,
      live: t <= state.now.getTime() && state.now.getTime() < stop
    });
    t = stop;
    i += 1;
  }
  state.guide.schedule[ch.id] = list;
}

function xtRender() {
  const list = $('#xt-channels');
  if (!list) return;
  list.replaceChildren();

  const q = ($('#xt-filter')?.value || '').trim().toLowerCase();
  let items = XT.streams;
  if (q) items = items.filter((s) => xtCleanName(s.name).toLowerCase().includes(q) ||
    String(s.category_name || '').toLowerCase().includes(q));

  const shown = items.slice(0, 300);
  if ($('#xt-count')) $('#xt-count').textContent = `${XT.streams.length} قناة · ${shown.length} معروضة`;

  if (!XT.streams.length) {
    list.appendChild(make('div', 'xt-empty', { text: 'اختر رمزاً سريعاً أو اتصل بحسابك لتحميل القنوات.' }));
    return;
  }
  if (!shown.length) {
    list.appendChild(make('div', 'xt-empty', { text: 'لا توجد قنوات مطابقة للبحث.' }));
    return;
  }

  shown.forEach((s) => {
    const id = String(s.stream_id);
    const name = xtCleanName(s.name);
    const btn = make('button', 'x-item', {
      dataset: { action: 'xt-play', streamId: id },
      nav: true
    });
    btn.type = 'button';
    btn.appendChild(make('span', 'x-logo', { text: xtLogo(name) }));
    const body = make('div', 'x-body');
    body.appendChild(make('b', null, { text: name }));
    body.appendChild(make('small', null, { text: s.category_name || 'قناة Xtream' }));
    btn.appendChild(body);
    btn.appendChild(make('span', 'x-play', { text: '▶' }));
    list.appendChild(btn);
  });
}

function xtAddStream(id) {
  const stream = XT.streams.find((s) => String(s.stream_id) === String(id));
  if (!stream) return;
  let ch = allChannels().find((c) => c.id === `xt-${id}`);
  if (!ch) {
    ch = xtMakeChannel(id, stream.name, stream.category_name);
    XT.channels.push(ch);
  }
  ch.url = xtStreamUrl(id);
  xtEnsureSchedule(ch);
  xtSave();
  buildChips();
  updateLiveCount();
  renderQueue();
  if (state.view === 'guide') renderGuide(true);
  if (state.view === 'search') renderSearch();
  tune(ch.id);
  showView('player');
  toast(ch.name);
}

/* يختار قناة تعمل فعلاً قبل التشغيل التلقائي بدل أخذ أول قناة في القائمة. */
function xtPickCandidates(streams) {
  const bad = /gta|test|xxx|live stream|###|ar-4k|4k uhd/i;
  const bein = streams.filter((s) => /be.?in/i.test(String(s.name || '')) && !bad.test(String(s.name || '')));
  const clean = streams.filter((s) => !bad.test(String(s.name || '')) && !bein.includes(s));
  const skipped = streams.filter((s) => bad.test(String(s.name || '')));
  const rank = (s) => /4k|uhd/i.test(s.name) ? 0 : /hd|fhd/i.test(s.name) ? 1 : 2;
  bein.sort((a, b) => rank(a) - rank(b));
  return bein.slice(0, 8).concat(clean.slice(0, 6), skipped.slice(0, 2));
}

async function xtStreamAvailable(id) {
  if (XT.format === 'ts') return true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(xtStreamUrl(id), { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (/video\/|mp2t|octet-stream/i.test(ct)) { await res.body?.cancel(); return true; }
    const text = await res.text();
    return text.trim().startsWith('#EXTM3U');
  } catch (e) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function xtAutoPlay(streams) {
  const candidates = xtPickCandidates(streams);
  const checks = await Promise.all(candidates.map(async (s) => ({
    stream: s,
    ok: await xtStreamAvailable(s.stream_id)
  })));
  const winner = checks.find((x) => x.ok);
  if (winner) {
    xtAddStream(winner.stream.stream_id);
    return;
  }
  xtStatus('تم تحميل القنوات، لكن المزوّد يرفض البث حالياً. اختر قناة من القائمة أو جرّب لاحقاً.', true);
  showView('xtream');
  toast('البث غير متاح حالياً من المزوّد');
}

async function xtConnect(silent = false, autoPlay = false) {
  if (!xtUseProxy()) {
    xtStatus('افتح الموقع عبر http(s) — الرابط العام أو الخادم المحلي.', true);
    return;
  }

  const urlEl = $('#xt-url');
  const userEl = $('#xt-user');
  const passEl = $('#xt-pass');
  const fmtEl = $('#xt-format');
  if (urlEl && urlEl.value.trim()) XT.base = xtBase(urlEl.value);
  if (userEl && userEl.value.trim()) XT.user = userEl.value.trim();
  const typedPass = passEl ? passEl.value : '';
  if (typedPass || !XT.pass) XT.pass = typedPass;
  if (fmtEl) XT.format = fmtEl.value === 'ts' ? 'ts' : 'm3u8';

  if (!XT.base || !XT.user || !XT.pass) {
    xtStatus('أدخل URL واسم المستخدم وكلمة المرور.', true);
    return;
  }

  const signature = xtSignature();
  if (XT.signature && XT.signature !== signature) xtResetForLine();
  XT.signature = signature;

  xtStatus('جاري الاتصال بخادم Xtream…');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(xtApiUrl(), { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const streams = Array.isArray(data) ? data : (data && data.live_streams);
    if (!Array.isArray(streams)) {
      const msg = data && data.user_info && data.user_info.message;
      throw new Error(msg || 'استجابة Xtream غير صالحة');
    }
    XT.streams = streams;
    xtSyncChannels(streams);
    XT.channels.forEach((c) => { c.url = xtStreamUrl(c.id.replace(/^xt-/, '')); });
    xtSave();
    xtRender();
    buildChips();
    updateLiveCount();
    renderQueue();
    if (state.view === 'guide') renderGuide(true);
    if (state.view === 'search') renderSearch();
    xtStatus(XT.fallbackTried
      ? `الخط الأصلي متوقف — تعمل الآن على الخط الموثوق 078030 (${streams.length} قناة).`
      : `تم تحميل ${streams.length} قناة وأضفناها إلى «جميع القنوات». اختر أي قناة للتشغيل.`);
    if (!silent) toast(`${streams.length} قناة Xtream في القائمة`);
    if (autoPlay && streams.length) await xtAutoPlay(streams);
  } catch (err) {
    /* APK : le proxy Cloudflare est injoignable → on repasse au serveur local. */
    const netErr = err && (err.name === 'TypeError' || err.name === 'AbortError'
      || /fetch|network|abort/i.test(String(err.message || '')));
    if (window.TOUILI_APP && !XT.forceLocal && netErr) {
      xtUseLocalProxy();
      xtStatus('تعذّر الوصول للخادم السريع — جاري استخدام الوكيل المحلي…');
      await xtConnect(silent, false);
      return;
    }
    const L = window.TOUILI_BEIN && window.TOUILI_BEIN.line;
    /* خط مات (520/502/انتهاء صلاحية)؟ نستبدله تلقائياً بالخط الموثوق 078030. */
    if (L && !XT.fallbackTried && xtBase(XT.base) !== xtBase(L.base)) {
      XT.fallbackTried = true;
      XT.base = xtBase(L.base);
      XT.user = L.username;
      XT.pass = L.password;
      XT.format = L.format === 'ts' ? 'ts' : 'm3u8';
      xtFillForm();
      xtStatus('الخط المختار غير متاح حالياً — جاري التحويل إلى خط بديل يعمل…');
      await xtConnect(silent, false);
      return;
    }
    const msg = String(err && err.message || err);
    xtStatus(`فشل الاتصال: ${msg}. تحقّق من الرمز/الحساب والخادم.`, true);
  } finally {
    clearTimeout(timer);
  }
}

function xtClear() {
  const wasXt = String(state.current).startsWith('xt-');
  XT.channels.forEach((c) => { delete state.guide.schedule[c.id]; });
  XT.streams = [];
  XT.channels = [];
  XT.base = '';
  XT.user = '';
  XT.pass = '';
  XT.format = 'm3u8';
  XT.signature = '';
  try { localStorage.removeItem(XT_KEY); } catch (e) { /* ignoré */ }
  ['#xt-url', '#xt-user', '#xt-pass', '#xt-filter'].forEach((sel) => { const el = $(sel); if (el) el.value = ''; });
  if ($('#xt-format')) $('#xt-format').value = 'm3u8';
  if (wasXt) { state.current = 'dw-en'; tune('dw-en', true); }
  buildChips();
  updateLiveCount();
  renderQueue();
  if (state.view === 'guide') renderGuide(true);
  if (state.view === 'search') renderSearch();
  xtRender();
  xtStatus('تم مسح حساب Xtream من هذا المتصفح. الرموز السريعة تبقى متاحة.');
  toast('تم مسح Xtream');
}

function xtInit() {
  const warning = $('#xt-warning');
  if (warning) {
    warning.hidden = xtUseProxy();
    warning.textContent = 'يعمل Xtream عبر http(s) فقط — استخدم الرابط العام أو الخادم المحلي.';
  }
  if ($('#xt-connect')) $('#xt-connect').addEventListener('click', () => xtConnect(false));
  if ($('#xt-clear')) $('#xt-clear').addEventListener('click', xtClear);
  if ($('#xt-filter')) $('#xt-filter').addEventListener('input', xtRender);
  if ($('#btn-code')) $('#btn-code').addEventListener('click', () => xtShowIntro(true));
  if ($('#xt-open-code')) $('#xt-open-code').addEventListener('click', () => xtShowIntro(true));
  if ($('#xt-channels')) $('#xt-channels').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="xt-play"]');
    if (btn) xtAddStream(btn.dataset.streamId);
  });

  const codeInput = $('#intro-code');
  if (codeInput) {
    codeInput.addEventListener('input', () => {
      const digits = xtNormalizeCode(codeInput.value);
      if (codeInput.value !== digits) codeInput.value = digits;
      const note = $('#intro-note');
      if (note) note.textContent = '';
      if (digits.length === 6) xtUseCode(digits, true);
    });
  }
  if ($('#intro-form')) $('#intro-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const value = xtNormalizeCode($('#intro-code')?.value || '');
    if (!value) return;
    xtUseCode(value);
  });
  if ($('#intro-skip')) $('#intro-skip').addEventListener('click', () => {
    xtHideIntro();
    showView('home');
  });
  xtRenderCodes();

  const restored = xtRestore();
  XT.restored = restored;
  if (restored) {
    if ($('#xt-url')) $('#xt-url').value = XT.base;
    if ($('#xt-user')) $('#xt-user').value = XT.user;
    if ($('#xt-format')) $('#xt-format').value = XT.format;
    XT.channels.forEach((c) => xtEnsureSchedule(c));
    xtConnect(true);
  } else {
    xtRender();
  }
}

/* API utilisée par le wrapper Android après injection des codes. */
window.xtShowIntro = xtShowIntro;
window.xtUseCode = xtUseCode;
