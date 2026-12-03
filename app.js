/* ============================================================
   Touili.TV / app.js
   واجهة عربية فاخرة · مشغّل HLS · تنقّل بالريموت · مفضلة وسجل
   ============================================================ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  now: new Date(),
  guide: null,
  view: 'home',
  activeCat: 'bein',
  query: '',
  current: '',
  hls: null,
  lastSlot: -1,
  heroSlide: 0,
  recent: [],
  favorites: [],
  channelLimit: 80,
  userMuted: false,
  startHandler: null,
  stageMode: 'split',
  quickQuality: 'all',
  rawCache: {},
  matchesDay: 'today',
  matches: {},
  matchesMeta: {},
  matchesSig: {},
  matchesBusy: '',
  matchesError: '',
  matchSel: ''
};

const VIEW_TITLES = {
  home: ['الرئيسية', 'كل القنوات في مكان واحد'],
  matches: ['جدول المباريات', 'مباريات اليوم مباشرة على beIN'],
  channels: ['جميع القنوات', 'تصفّح كل القنوات المتاحة'],
  favorites: ['المفضلة', 'قنواتك المحفوظة'],
  recent: ['آخر المشاهدة', 'آخر القنوات التي شاهدتها'],
  player: ['المشغل المباشر', 'استمتع بالبث الحي'],
  search: ['البحث', 'ابحث عن قناة أو برنامج'],
  xtream: ['قنواتي Xtream', 'اربط حسابك الخاص'],
  settings: ['الإعدادات', 'خصّص تجربتك'],
  about: ['حول التطبيق', 'Touili.TV · IPTV Premium']
};

const UI_CATS = {
  bein:    { label: 'beIN Sports HD · SD · 4K', icon: '◉', color: '#38bdf8' },
  all:     { label: 'الكل',              icon: '▦', color: '#c084fc' },
  morocco: { label: 'القنوات المغربية',   icon: '✦', color: '#a855f7' },
  sports:  { label: 'القنوات الرياضية',   icon: '⚽', color: '#34d399' },
  movies:  { label: 'القنوات السينمائية', icon: '🎬', color: '#f472b6' },
  foreign: { label: 'القنوات الأجنبية',   icon: '🌍', color: '#60a5fa' },
  kids:    { label: 'قنوات الأطفال',      icon: '🧸', color: '#fbbf24' },
  news:    { label: 'القنوات الإخبارية',  icon: '📰', color: '#e879f9' }
};

const HERO_SLIDES = [
  { title: 'ملعب الليلة', desc: 'كل القنوات في مكان واحد', ch: 'dw-en', btn: 'شاهد الآن' },
  { title: 'سينما بلا حدود', desc: 'أفلام ومسلسلات على مدار الساعة', ch: 'eur-en', btn: 'ابدأ المشاهدة' },
  { title: 'عالم الترفيه', desc: 'قنوات من كل أنحاء العالم', ch: 'afr-fr', btn: 'اكتشف القنوات' }
];

const FAV_KEY = 'touili.favorites';
const RECENT_KEY = 'touili.recent';
const SET_KEY = 'touili.settings';

/* ---------- أدوات ---------- */
function make(tag, cls, opts = {}) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (opts.text != null) n.textContent = opts.text;
  if (opts.html != null) n.innerHTML = opts.html;
  if (opts.dataset) Object.entries(opts.dataset).forEach(([k, v]) => { n.dataset[k] = v; });
  if (opts.nav) { n.tabIndex = 0; n.setAttribute('role', 'button'); n.dataset.nav = '1'; }
  return n;
}
function fmt(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function fmtDate(d) {
  return d.toLocaleDateString('ar-MA', { weekday: 'short', day: 'numeric', month: 'short' });
}
function loadArray(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}
function saveArray(key, arr) {
  try { localStorage.setItem(key, JSON.stringify(arr)); } catch (e) { /* ignoré */ }
}
function loadSettings() {
  try { return JSON.parse(localStorage.getItem(SET_KEY) || '{}') || {}; }
  catch (e) { return {}; }
}
function saveSettings(patch) {
  const s = Object.assign(loadSettings(), patch);
  try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch (e) { /* ignoré */ }
  return s;
}
function hlsOptions() {
  const q = loadSettings().quality || 'auto';
  const light = q === 'low';
  const medium = q === 'medium';
  /* Les chaînes beIN embarquées (bein-…) sont aussi des flux Xtream lourds. */
  const xtream = /^(xt-|bein-)/.test(String(state.current || ''));
  const app = !!window.TOUILI_APP;
  return {
    enableWorker: true,
    /* public: faible latence. Xtream: stabilité avant tout (gros segments TS). */
    lowLatencyMode: !xtream,
    liveDurationInfinity: !xtream,
    liveSyncDurationCount: xtream ? 3 : 2,
    liveMaxLatencyDurationCount: xtream ? 8 : 5,
    maxLiveSyncPlaybackRate: xtream ? 1 : 1.5,
    maxBufferLength: xtream ? (light ? 12 : medium ? 18 : (app ? 20 : 30)) : (light ? 6 : medium ? 9 : 12),
    maxMaxBufferLength: xtream ? (light ? 30 : medium ? 35 : (app ? 40 : 60)) : (light ? 15 : medium ? 24 : 30),
    backBufferLength: xtream ? (app ? 20 : 60) : (app ? 12 : 20),
    capLevelToPlayerSize: true,
    appendErrorMaxRetry: 5,
    fragLoadingMaxRetry: 5,
    fragLoadingRetryDelay: 500,
    fragLoadingMaxRetryTimeout: 3000,
    manifestLoadingMaxRetry: 3,
    manifestLoadingRetryDelay: 500,
    manifestLoadingMaxRetryTimeout: 3000,
    levelLoadingMaxRetry: 3,
    levelLoadingRetryDelay: 500,
    levelLoadingMaxRetryTimeout: 3000
  };
}
/* ---------- مكتبة beIN المضمّنة: قنوات مُجرّبة على 078030، تشتغل حتى لو مات الخط الحالي ---------- */
function beinStreamUrl(id) {
  const L = window.TOUILI_BEIN && window.TOUILI_BEIN.line;
  if (!L) return '';
  return xtFetchUrl(`${xtBase(L.base)}/live/${encodeURIComponent(L.username)}/${encodeURIComponent(L.password)}/${encodeURIComponent(id)}.${L.format === 'ts' ? 'ts' : 'm3u8'}`);
}
function beinChannel(c) {
  const name = xtCleanName(c.name || '');
  return {
    id: `bein-${c.id}`,
    name,
    logo: xtLogo(name),
    cat: 'xtream',
    group: String(c.group || ''),
    lang: 'XT',
    country: '',
    hue: hashString(name) % 360,
    url: beinStreamUrl(c.id),
    embedded: true
  };
}
function beinLibrary() {
  const lib = window.TOUILI_BEIN;
  return (lib && Array.isArray(lib.channels) && lib.line) ? lib.channels.map(beinChannel) : [];
}
function beinIsWorkingLine() {
  const L = window.TOUILI_BEIN && window.TOUILI_BEIN.line;
  return !!(L && xtBase(XT.base || '') === xtBase(L.base || ''));
}
function allChannels() {
  return CHANNELS.concat(XT.channels, beinIsWorkingLine() ? [] : beinLibrary());
}
function chById(id) { return allChannels().find((c) => c.id === id); }
/* قنوات beIN فقط: HD / SD / 4K — هي القائمة الافتراضية الجديدة. */
function isBein(ch) {
  const n = `${ch.name || ''} ${ch.group || ''}`;
  return /be.?in/i.test(n) && !/test|xxx|gta/i.test(n);
}
function beinQuality(ch) {
  const n = `${ch.name || ''} ${ch.group || ''}`;
  if (/4k|uhd|2160/i.test(n)) return '4K';
  if (/fhd|hd|1080/i.test(n)) return 'HD';
  return 'SD';
}
function beinChannels() {
  const rank = { '4K': 0, 'HD': 1, 'SD': 2 };
  const lib = beinLibrary();
  /* المكتبة المضمّنة هي المصدر الموثوق: كل قناة فيها مُجرّبة playlist + segment. */
  const source = lib.length ? lib : allChannels();
  return source.filter((c) => isBein(c)).sort((a, b) =>
    rank[beinQuality(a)] - rank[beinQuality(b)] ||
    String(a.name).localeCompare(String(b.name), 'ar')
  );
}
function streamFor(id) {
  return BUILTIN_STREAMS.find((s) => s.ch === id)
    || XT.channels.find((c) => c.id === id)
    || beinLibrary().find((c) => c.id === id);
}
/* أي قناة beIN من خط ميت تُوجَّه تلقائياً إلى نسختها على الخط الموثوق 078030. */
function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff ]/g, '').replace(/\s+/g, ' ').trim();
}
function workingUrlFor(ch) {
  if (!ch) return '';
  if (ch.embedded || beinIsWorkingLine() || !isBein(ch)) return ch.url || '';
  const key = beinBaseName(ch.name);
  const rank = { HD: 0, SD: 1, '4K': 2 };
  const hits = key ? beinLibrary().filter((b) => beinBaseName(b.name) === key) : [];
  hits.sort((a, b) => rank[beinQuality(a)] - rank[beinQuality(b)]);
  const hit = hits[0] || (key.length > 8 && beinLibrary().find((b) => beinBaseName(b.name).includes(key)))
    || beinLibrary().find((b) => b.id === 'bein-558210');
  return (hit || {}).url || ch.url || '';
}
/* Android TV : les flux 4K/HEVC saccadent sur beaucoup de box. En mode auto,
   on lit la version HD de la même chaîne (le nom 4K reste affiché dans la liste). */
function appSafeUrl(ch, url) {
  if (!window.TOUILI_APP || loadSettings().quality === 'high') return url;
  if (!ch || !isBein(ch) || beinQuality(ch) !== '4K') return url;
  const key = beinBaseName(ch.name);
  if (!key) return url;
  const hit = beinLibrary().find((b) => beinBaseName(b.name) === key && beinQuality(b) === 'HD')
    || beinLibrary().find((b) => beinBaseName(b.name) === key && beinQuality(b) === 'SD');
  return (hit && hit.url) || url;
}
function beinBaseName(name) {
  return normName(name)
    .replace(/beinsports/g, 'bein sports')
    .replace(/\b(4k|uhd|2160|fhd|hd|sd|1080)\b/g, ' ')
    .replace(/\b(ar|en|fr)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
/* الملاذ الأخير: نفس القناة بجودة HD/SD إن وُجدت، وإلا قناة beIN مؤكدة (3 محاولات). */
function fallbackToWorking(reason) {
  if (!state.current || (state.fallbackCount || 0) >= 3) return false;
  const lib = beinLibrary();
  if (!lib.length) return false;
  const failed = chById(state.current);
  const base = failed && beinBaseName(failed.name);
  const safeRank = { HD: 0, SD: 1, '4K': 2 };
  const pool = base ? lib.filter((b) => beinBaseName(b.name) === base) : [];
  pool.sort((a, b) => safeRank[beinQuality(a)] - safeRank[beinQuality(b)]);
  const safe = ['bein-558210', 'bein-558212', 'bein-558208', 'bein-558206']
    .map((id) => lib.find((b) => b.id === id)).filter(Boolean);
  const list = pool.concat(safe.filter((b) => !pool.includes(b)));
  const target = list[(state.fallbackCount || 0) % list.length];
  state.fallbackCount = (state.fallbackCount || 0) + 1;
  tune(target.id, true, true);
  toast(reason || 'تم التحويل إلى جودة بديلة تعمل');
  return true;
}
function currentProgram(id) {
  const t = state.now.getTime();
  return (state.guide.schedule[id] || []).find((p) => p.start <= t && t < p.end);
}
function uiCat(ch) {
  if (isBein(ch)) return 'bein';
  if (ch.cat === 'xtream') {
    const n = `${ch.name || ''} ${ch.group || ''}`.toLowerCase();
    if (/sport|foot|bein|racing|arena/i.test(n)) return 'sports';
    if (/movie|film|cinema|action|drama/i.test(n)) return 'movies';
    if (/kid|cartoon|toon|baby/i.test(n)) return 'kids';
    if (/news|info|dw|euronews|africanews/i.test(n)) return 'news';
    if (/arabic|maghreb|maroc|morocco|ar\b/i.test(n)) return 'morocco';
    return 'foreign';
  }
  if (ch.id === 'dw-ar') return 'morocco';
  if (/dw|eur|afr|news/i.test(ch.id)) return 'news';
  return 'foreign';
}
function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => t.classList.remove('show'), 2200);
}
function setLoading(on, msg) {
  const el = $('#player-loading');
  if (!el) return;
  el.hidden = !on;
  if (msg) {
    const label = el.querySelector('span');
    if (label) label.textContent = msg;
  }
}
function syncMuteButton(v) {
  const b = $('#ctrl-mute');
  if (!b) return;
  b.textContent = v.muted ? '🔇' : '🔊';
  b.classList.toggle('on', !v.muted);
}
/* الصوت يبقى مفعّلا في كل قناة إلا إذا المستخدم كتمه هو بيده. */
function ensureAudio(force = false) {
  const v = $('#player-video');
  if (!v) return;
  if (force) state.userMuted = false;
  if (!state.userMuted && (v.muted || v.volume === 0)) {
    v.muted = false;
    v.volume = 1;
  }
  const hls = state.hls;
  if (hls && window.Hls && Hls.Events && Hls.Events.AUDIO_TRACKS_UPDATED) {
    if (hls.audioTracks && hls.audioTracks.length && hls.audioTrack < 0) hls.audioTrack = 0;
  }
  const tracks = v.audioTracks;
  if (tracks && tracks.length) {
    let enabled = false;
    for (let i = 0; i < tracks.length; i++) if (tracks[i].enabled) enabled = true;
    if (!enabled) { try { tracks[0].enabled = true; } catch (e) { /* ignoré */ } }
  }
  syncMuteButton(v);
}
function playWhenReady(video) {
  if (state.startHandler && state.startHandler.video === video) {
    video.removeEventListener('canplay', state.startHandler.fn);
    state.startHandler = null;
  }
  const start = () => {
    setLoading(false);
    if ($('#stage-error') && video.readyState >= 2) $('#stage-error').hidden = true;
    ensureAudio();
    if (video.paused) video.play().catch(() => { if ($('#ctrl-play')) $('#ctrl-play').textContent = '▶'; });
  };
  state.startHandler = { video, fn: start };
  video.addEventListener('canplay', start, { once: true });
  if (video.readyState >= 2) start();
  else {
    ensureAudio();
    video.play().catch(() => { if ($('#ctrl-play')) $('#ctrl-play').textContent = '▶'; });
  }
}
function logoNode(ch, cls = 'ch-logo') {
  const el = make('span', cls, { text: ch.logo });
  el.style.setProperty('--hue', ch.hue);
  return el;
}
function updateLiveCount() {
  const n = allChannels().length;
  if ($('#live-count')) $('#live-count').textContent = n;
  if ($('#side-count')) $('#side-count').textContent = `${n} قنوات متاحة`;
  if ($('#about-channels')) $('#about-channels').textContent = n;
}

/* ---------- المفضلة والسجل ---------- */
function isFav(id) { return state.favorites.includes(id); }
function toggleFav(id) {
  const i = state.favorites.indexOf(id);
  if (i >= 0) state.favorites.splice(i, 1);
  else state.favorites.unshift(id);
  saveArray(FAV_KEY, state.favorites);
  toast(i >= 0 ? 'أُزيلت من المفضلة' : 'أُضيفت إلى المفضلة');
  renderCurrent();
}
function addRecent(id) {
  state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 20);
  saveArray(RECENT_KEY, state.recent);
  if (state.view === 'recent') renderRecent();
}

/* ---------- بطاقة قناة ---------- */
function channelCard(ch) {
  const card = make('div', 'channel-card', { dataset: { ch: ch.id }, nav: true });
  const p = currentProgram(ch.id) || (state.guide.schedule[ch.id] || [])[0];
  card.appendChild(logoNode(ch));
  card.appendChild(make('b', 'ch-name', { text: ch.name }));
  card.appendChild(make('span', 'ch-prog', { text: p ? p.title : 'بث مباشر' }));
  const heart = make('button', `heart${isFav(ch.id) ? ' on' : ''}`, {
    text: '♥', nav: true, dataset: { fav: ch.id }
  });
  heart.type = 'button';
  heart.title = 'إضافة / إزالة من المفضلة';
  card.appendChild(heart);
  card.classList.toggle('active', state.current === ch.id);
  return card;
}
function emptyState(msg) {
  return make('div', 'empty-state', { text: msg });
}

/* ---------- الرئيسية ---------- */
function renderHome() {
  const cats = $('#home-cats');
  cats.replaceChildren();
  Object.entries(UI_CATS).filter(([k]) => k !== 'all').forEach(([key, cat]) => {
    const count = allChannels().filter((c) => uiCat(c) === key).length;
    const b = make('button', 'cat-card', { dataset: { cat: key }, nav: true });
    b.type = 'button';
    b.style.setProperty('--cat-color', cat.color);
    b.appendChild(make('span', 'cat-icon', { text: cat.icon }));
    b.appendChild(make('b', null, { text: cat.label }));
    b.appendChild(make('small', null, { text: count ? `${count} قنوات متاحة` : 'قريباً' }));
    cats.appendChild(b);
  });

  const pop = $('#popular-row');
  pop.replaceChildren();
  allChannels().slice(0, 12).forEach((ch) => {
    const c = channelCard(ch);
    c.style.minWidth = '188px';
    pop.appendChild(c);
  });
}
function rotateHero() {
  const hero = $('#hero');
  if (!hero) return;
  state.heroSlide = (state.heroSlide + 1) % HERO_SLIDES.length;
  const s = HERO_SLIDES[state.heroSlide];
  hero.classList.remove('slide-0', 'slide-1', 'slide-2');
  hero.classList.add(`slide-${state.heroSlide}`);
  $('#hero-title').textContent = s.title;
  $('#hero-desc').textContent = s.desc;
  $('#hero-play').textContent = `▶ ${s.btn}`;
  $$('#hero-dots i').forEach((d, i) => d.classList.toggle('on', i === state.heroSlide));
}

/* ---------- جميع القنوات ---------- */
function renderCatRail() {
  const rail = $('#channel-cats');
  if (!rail) return;
  rail.replaceChildren();
  Object.entries(UI_CATS).forEach(([key, cat]) => {
    const count = key === 'all' ? allChannels().length : allChannels().filter((c) => uiCat(c) === key).length;
    const b = make('button', `rail-item${state.activeCat === key ? ' active' : ''}`, {
      text: `${cat.icon}  ${cat.label}  · ${count}`,
      nav: true,
      dataset: { cat: key }
    });
    b.type = 'button';
    rail.appendChild(b);
  });
}
function filteredChannels() {
  return state.activeCat === 'all' ? allChannels() : allChannels().filter((c) => uiCat(c) === state.activeCat);
}
function renderChannels() {
  renderCatRail();
  const grid = $('#channel-grid');
  grid.replaceChildren();
  const list = filteredChannels();
  $('#channels-title').textContent = state.activeCat === 'bein'
    ? 'beIN Sports · HD · SD · 4K'
    : UI_CATS[state.activeCat].label;
  $('#channels-count').textContent = `${list.length} قناة`;
  if (!list.length) {
    const box = emptyState(state.activeCat === 'bein'
      ? 'ما كايناش قنوات beIN حالياً. استعمل رمز 078030 ولا 062888 باش تتحملو.'
      : 'لا توجد قنوات في هذه الفئة حالياً. أضف قنواتك من Xtream.');
    const link = make('button', 'btn-primary', { text: '▤ قنواتي Xtream', nav: true, dataset: { view: 'xtream' } });
    link.type = 'button';
    box.appendChild(link);
    grid.appendChild(box);
    return;
  }
  const shown = list.slice(0, state.channelLimit);
  shown.forEach((ch) => grid.appendChild(channelCard(ch)));
  if (list.length > shown.length) {
    const more = make('button', 'more-channels', {
      text: `عرض المزيد · ${list.length - shown.length} قناة إضافية`,
      nav: true
    });
    more.type = 'button';
    more.addEventListener('click', () => {
      state.channelLimit += 80;
      renderChannels();
      requestAnimationFrame(() => $('#channel-grid .more-channels')?.focus({ preventScroll: true }));
    });
    grid.appendChild(more);
  }
}

/* ---------- المفضلة / السجل ---------- */
function renderFavorites() {
  const grid = $('#favorites-grid');
  grid.replaceChildren();
  const list = state.favorites.map(chById).filter(Boolean);
  $('#fav-count').textContent = `${list.length} قناة`;
  if (!list.length) { grid.appendChild(emptyState('لم تحفظ أي قناة بعد. اضغط على ♥ لإضافة قناة للمفضلة.')); return; }
  list.forEach((ch) => grid.appendChild(channelCard(ch)));
}
function renderRecent() {
  const grid = $('#recent-grid');
  grid.replaceChildren();
  const list = state.recent.map(chById).filter(Boolean);
  if (!list.length) { grid.appendChild(emptyState('لم تشاهد أي قناة بعد.')); return; }
  list.forEach((ch) => grid.appendChild(channelCard(ch)));
}

/* ---------- البحث ---------- */
function renderSearch() {
  const grid = $('#results');
  if (!grid) return;
  grid.replaceChildren();
  const q = state.query.trim().toLowerCase();
  if (!q) {
    $('#results-count').textContent = 'اكتب للبحث…';
    return;
  }
  const found = allChannels().filter((ch) => {
    const p = currentProgram(ch.id) || (state.guide.schedule[ch.id] || [])[0];
    return `${ch.name} ${ch.lang} ${ch.country} ${UI_CATS[uiCat(ch)].label} ${p ? p.title : ''}`.toLowerCase().includes(q);
  });
  $('#results-count').textContent = `${found.length} نتيجة`;
  if (!found.length) { grid.appendChild(emptyState('لا توجد نتائج مطابقة.')); return; }
  found.forEach((ch) => grid.appendChild(channelCard(ch)));
}

/* ---------- جدول المباريات (Fabor TV) ---------- */
const MATCH_DAYS = [['yesterday', 'الأمس'], ['today', 'اليوم'], ['tomorrow', 'الغد']];
const MATCH_DAY_LABEL = Object.fromEntries(MATCH_DAYS);
const MATCH_STORE = 'touili.matches';
const MATCH_REMOTE = 'https://touili-tv-909018.touili-tv-2026.workers.dev/matches';

function matchApi(day) {
  const local = /(^|\.)workers\.dev$/.test(location.hostname);
  return `${local ? '/matches' : MATCH_REMOTE}?day=${encodeURIComponent(day)}`;
}
function matchCacheAll() {
  try {
    const v = JSON.parse(localStorage.getItem(MATCH_STORE) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}
function matchCacheSet(day, data) {
  try {
    const all = matchCacheAll();
    all[day] = { at: Date.now(), data };
    const trimmed = {};
    ['yesterday', 'today', 'tomorrow'].forEach((k) => { if (all[k]) trimmed[k] = all[k]; });
    localStorage.setItem(MATCH_STORE, JSON.stringify(trimmed));
  } catch (e) { /* stockage indisponible */ }
}
function matchesFor(day) {
  if (state.matches[day]) return state.matches[day];
  const hit = matchCacheAll()[day];
  if (hit && hit.data) {
    state.matches[day] = hit.data;
    state.matchesMeta[day] = hit.at || 0;
    return hit.data;
  }
  return null;
}
function loadMatches(day = state.matchesDay, force = false) {
  const key = MATCH_DAY_LABEL[day] ? day : 'today';
  const data = matchesFor(key);
  const at = state.matchesMeta[key] || 0;
  const live = !!(data && (data.matches || []).some((m) => m.status === 'live'));
  if (!force && data && Date.now() - at < (live ? 15000 : 25000)) return;
  if (state.matchesBusy === key) return;
  state.matchesBusy = key;
  if (state.view === 'matches' && state.matchesDay === key && !data) renderMatches();
  fetch(matchApi(key), { cache: 'no-store' })
    .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
    .then((json) => {
      if (!json || !Array.isArray(json.matches)) throw new Error('bad payload');
      const sig = JSON.stringify((json.matches || []).map((m) => [m.id, m.status, m.time, m.statusText, m.score]));
      const changed = state.matchesSig[key] !== sig;
      state.matches[key] = json;
      state.matchesMeta[key] = Date.now();
      state.matchesSig[key] = sig;
      state.matchesError = '';
      matchCacheSet(key, json);
      if (state.matchesBusy === key) state.matchesBusy = '';
      if (state.view === 'matches' && state.matchesDay === key) {
        if (changed) renderMatches();
        else updateMatchesNote(json);
      }
      const box = $('#match-detail');
      if (state.matchSel && box && !box.hidden) {
        const m = (json.matches || []).find((x) => x.id === state.matchSel);
        if (m) renderMatchDetail(m);
        else closeMatchDetail();
      }
    })
    .catch(() => {
      state.matchesError = 'تعذّر تحميل جدول المباريات — تحقّق من الاتصال أو أعد المحاولة.';
      if (state.matchesBusy === key) state.matchesBusy = '';
      if (state.view === 'matches' && state.matchesDay === key) renderMatches();
    })
    .finally(() => { if (state.matchesBusy === key) state.matchesBusy = ''; });
}
function matchStatusLabel(m) {
  if (!m) return '';
  if (m.status === 'live') return 'مباشر';
  if (m.status === 'finished') return 'انتهت';
  if (m.status === 'soon') return 'بعد قليل';
  if (m.status === 'not-started') return 'لم تبدأ';
  return m.statusText || '—';
}
function teamName(m, i) {
  return (m && m.teams && m.teams[i] && m.teams[i].name) || '—';
}
function teamArt(m, i) {
  const box = make('span', 'match-art');
  const t = m && m.teams && m.teams[i];
  if (t && t.logo) {
    const img = document.createElement('img');
    img.src = t.logo;
    img.alt = t.name || '';
    img.loading = 'lazy';
    img.addEventListener('error', () => { img.remove(); }, { once: true });
    box.appendChild(img);
  }
  return box;
}
function matchCard(m) {
  const card = make('button', `match-card ${m.status}`, { nav: true, dataset: { match: m.id } });
  card.type = 'button';
  const head = make('span', 'match-head');
  head.appendChild(make('span', 'match-status', { text: matchStatusLabel(m) }));
  if (m.tour) head.appendChild(make('span', 'match-tour', { text: m.tour }));
  card.appendChild(head);

  const row = make('div', 'match-row');
  const home = make('div', 'match-team');
  home.appendChild(teamArt(m, 0));
  home.appendChild(make('b', null, { text: teamName(m, 0) }));
  const away = make('div', 'match-team');
  away.appendChild(teamArt(m, 1));
  away.appendChild(make('b', null, { text: teamName(m, 1) }));

  const mid = make('div', 'match-mid');
  if (m.status === 'finished' || m.status === 'live') {
    const score = m.score ? `${m.score[0]} - ${m.score[1]}` : '—';
    mid.appendChild(make('b', 'match-score', { text: score }));
    mid.appendChild(make('span', 'match-time', { text: m.time || '' }));
  } else {
    mid.appendChild(make('b', 'match-time big', { text: m.time || '--:--' }));
    mid.appendChild(make('span', 'match-time', { text: m.status === 'soon' ? 'بعد قليل' : 'لم تبدأ' }));
  }
  row.append(home, mid, away);
  card.appendChild(row);
  return card;
}
const PREFERRED_BEIN = [
  'bein-558210', 'bein-558212', 'bein-558214', 'bein-558216', 'bein-558218',
  'bein-558220', 'bein-558222', 'bein-558224', 'bein-558226', 'bein-558206', 'bein-558208'
];
function beinChips(target, limit = 10, compact = false) {
  if (!target) return;
  target.replaceChildren();
  const lib = beinChannels();
  const byId = new Map(lib.map((c) => [c.id, c]));
  let list = PREFERRED_BEIN.map((id) => byId.get(id)).filter(Boolean).slice(0, limit);
  if (list.length < limit) {
    const extra = lib.filter((c) => !list.includes(c) && beinQuality(c) === 'HD');
    list = list.concat(extra.slice(0, limit - list.length));
  }
  list.forEach((ch) => {
    const b = make('button', 'bein-chip', { nav: true, dataset: { ch: ch.id } });
    b.type = 'button';
    if (compact) b.classList.add('compact');
    b.appendChild(logoNode(ch, 'chip-logo'));
    const label = ch.name.replace(/^\|?AR\|\s*/i, '').replace(/\s+/g, ' ').trim();
    b.appendChild(make('span', null, { text: label }));
    target.appendChild(b);
  });
  if (!list.length) target.appendChild(emptyState('لا توجد قنوات beIN متاحة حالياً.'));
}
function updateMatchesNote(data) {
  const el = $('#matches-updated');
  if (!el) return;
  el.classList.toggle('error', !!state.matchesError);
  el.textContent = state.matchesError
    ? state.matchesError
    : data
      ? `آخر تحديث ${fmt(data.updated || Date.now())} · المصدر Fabor TV`
      : state.matchesBusy ? 'جاري تحميل المباريات…' : '—';
}
function renderMatches() {
  const previous = document.activeElement;
  const keepTab = previous && previous.dataset ? previous.dataset.mday : '';
  const keepMatch = previous && previous.dataset ? previous.dataset.match : '';

  const tabs = $('#matches-tabs');
  if (tabs) {
    tabs.replaceChildren();
    MATCH_DAYS.forEach(([key, label]) => {
      const b = make('button', `match-tab${state.matchesDay === key ? ' active' : ''}`, {
        text: label, nav: true, dataset: { mday: key }
      });
      b.type = 'button';
      tabs.appendChild(b);
    });
    if (keepTab) tabs.querySelector(`[data-mday="${state.matchesDay}"]`)?.focus({ preventScroll: true });
  }
  /* Les puces beIN ne changent pas : on ne les reconstruit pas (focus TV stable). */
  const bein = $('#matches-bein');
  if (bein && !bein.children.length) beinChips(bein, 10);

  const listEl = $('#matches-list');
  if (!listEl) return;
  listEl.replaceChildren();
  const data = matchesFor(state.matchesDay);
  const matches = (data && data.matches) || [];
  if ($('#matches-count')) $('#matches-count').textContent = `${matches.length} مباراة`;
  updateMatchesNote(data);
  if (!matches.length) {
    listEl.appendChild(emptyState(state.matchesBusy
      ? 'جاري تحميل جدول المباريات…'
      : 'لا توجد مباريات في هذا اليوم حالياً.'));
    return;
  }
  matches.forEach((m) => listEl.appendChild(matchCard(m)));
  if (keepMatch) listEl.querySelector(`[data-match="${keepMatch}"]`)?.focus({ preventScroll: true });
}
function renderMatchDetail(m) {
  if (!m) return;
  if ($('#md-status')) {
    $('#md-status').textContent = matchStatusLabel(m);
    $('#md-status').className = `match-status ${m.status}`;
  }
  if ($('#md-title')) $('#md-title').textContent = `${teamName(m, 0)} × ${teamName(m, 1)}`;
  if ($('#md-score')) {
    $('#md-score').textContent = (m.status === 'finished' || m.status === 'live')
      ? (m.score ? `${m.score[0]} - ${m.score[1]}` : '—')
      : (m.time || '--:--');
  }
  if ($('#md-meta')) {
    const parts = [MATCH_DAY_LABEL[state.matchesDay] || '', m.time || '', matchStatusLabel(m)];
    if (m.tour) parts.push(m.tour);
    $('#md-meta').textContent = parts.filter(Boolean).join(' · ');
  }
  const chips = $('#md-channels');
  if (chips && !chips.children.length) beinChips(chips, 8, true);
}
function openMatchDetail(id) {
  const data = matchesFor(state.matchesDay);
  const m = data && (data.matches || []).find((x) => x.id === id);
  if (!m) return;
  state.matchSel = id;
  renderMatchDetail(m);
  const box = $('#match-detail');
  if (box) {
    box.hidden = false;
    requestAnimationFrame(() => $('#match-detail-close')?.focus({ preventScroll: true }));
  }
}
function closeMatchDetail() {
  const box = $('#match-detail');
  if (box) box.hidden = true;
  state.matchSel = '';
}
function openBeinChannels() {
  closeMatchDetail();
  state.activeCat = 'bein';
  showView('channels');
}

/* ---------- الإعدادات ---------- */
function renderSettings() {
  const s = loadSettings();
  if ($('#set-quality')) $('#set-quality').value = s.quality || 'auto';
  if ($('#set-lang')) $('#set-lang').value = s.lang || 'ar';
  if ($('#set-theme')) $('#set-theme').value = s.theme || 'violet';
  const c = navigator.connection || {};
  if ($('#net-type')) $('#net-type').textContent = c.effectiveType || 'غير معروف';
  if ($('#net-online')) $('#net-online').textContent = navigator.onLine ? 'متصل' : 'غير متصل';
}
function bindSettings() {
  $('#set-quality')?.addEventListener('change', (e) => {
    saveSettings({ quality: e.target.value });
    if (state.current && $('#player-video')) tune(state.current, true);
    toast('تم حفظ جودة البث');
  });
  $('#set-lang')?.addEventListener('change', (e) => {
    saveSettings({ lang: e.target.value });
    document.documentElement.lang = e.target.value;
    toast('تم حفظ اللغة');
  });
  $('#set-theme')?.addEventListener('change', (e) => {
    saveSettings({ theme: e.target.value });
    document.body.classList.toggle('calm', e.target.value === 'dark');
    toast('تم تحديث المظهر');
  });
  $('#reset-settings')?.addEventListener('click', () => {
    [FAV_KEY, RECENT_KEY, SET_KEY].forEach((k) => localStorage.removeItem(k));
    state.favorites = [];
    state.recent = [];
    document.body.classList.remove('calm');
    document.documentElement.lang = 'ar';
    renderSettings();
    renderCurrent();
    toast('تمت إعادة الضبط');
  });
}

/* ---------- المشغّل ---------- */
function showStageError(msg) {
  const box = $('#stage-error');
  if (!box) return;
  box.textContent = msg;
  box.hidden = false;
}
function attachHls(video, url, errorBox) {
  const fail = (msg) => {
    if (fallbackToWorking(msg)) return;
    setLoading(false);
    if (errorBox) { errorBox.textContent = msg; errorBox.hidden = false; }
  };
  if (!url) { fail('لا يوجد بث مرتبط بهذه القناة.'); return null; }
  if (/\.ts(?:\?|$)/i.test(url)) {
    setLoading(true);
    video.src = url;
    video.addEventListener('loadedmetadata', () => ensureAudio(), { once: true });
    video.addEventListener('error', () => fail('تعذّر تشغيل البث'), { once: true });
    return null;
  }
  if (window.Hls && Hls.isSupported()) {
    const hls = new Hls(hlsOptions());
    let retries = 0;
    setLoading(true, 'جاري تحميل البث…');
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
      const q = loadSettings().quality;
      const levels = data && data.levels ? data.levels.length : 0;
      if (q === 'low') hls.autoLevelCapping = 0;
      else if (q === 'medium' && levels > 1) hls.autoLevelCapping = 1;
      if (hls.audioTracks && hls.audioTracks.length && hls.audioTrack < 0) hls.audioTrack = 0;
      ensureAudio();
    });
    if (Hls.Events.AUDIO_TRACKS_UPDATED) {
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_e, data) => {
        if (data && data.audioTracks && data.audioTracks.length && hls.audioTrack < 0) hls.audioTrack = 0;
        ensureAudio();
      });
    }
    const app = !!window.TOUILI_APP;
    hls.on(Hls.Events.ERROR, (_e, d) => {
      if (!d.fatal) return;
      const status = d.response && d.response.status;
      /* رفض نهائي (403 / 404 / 458) : نحوّل مباشرة لقناة تعمل. */
      if (status && [403, 404, 458].indexOf(status) >= 0) {
        fail(`القناة غير متاحة (${status}) — تم التحويل لقناة تعمل`);
        return;
      }
      /* 502 / 520 = hoquet du proxy : on réessaie avant de changer de chaîne
         (un changement de chaîne à chaque hoquet faisait « couper » l'image). */
      if (status && [502, 520].indexOf(status) >= 0) {
        if (retries < (app ? 2 : 0)) {
          retries += 1;
          setLoading(true, 'جاري إعادة الاتصال…');
          hls.startLoad();
          playWhenReady(video);
        } else fail(`القناة غير متاحة (${status}) — تم التحويل لقناة تعمل`);
        return;
      }
      if (d.details === 'bufferAppendError') {
        if (retries < (app ? 6 : 4)) {
          retries += 1;
          setLoading(true, 'جاري استعادة البث…');
          if (typeof hls.flushBuffer === 'function') hls.flushBuffer();
          hls.startLoad();
          playWhenReady(video);
        } else fail('تعذّر تشغيل البث: خطأ في بيانات القناة');
        return;
      }
      if (d.type === Hls.ErrorTypes.NETWORK_ERROR && retries < (app ? 5 : 3)) {
        retries += 1;
        setLoading(true, 'جاري إعادة الاتصال…');
        hls.startLoad();
        playWhenReady(video);
      } else if (d.type === Hls.ErrorTypes.MEDIA_ERROR && retries < (app ? 4 : 3)) {
        retries += 1;
        setLoading(true, 'جاري استعادة البث…');
        hls.recoverMediaError();
        playWhenReady(video);
      } else fail(`تعذّر تشغيل البث: ${d.details || 'خطأ في الشبكة'}`);
    });
    return hls;
  }
  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    setLoading(true);
    video.src = url;
    video.addEventListener('loadedmetadata', () => ensureAudio(), { once: true });
    return null;
  }
  fail('المشغّل غير مدعوم في هذا المتصفح.');
  return null;
}

/* بعض مزوّدي Xtream يرجّعون MP2T خام بدل playlist رغم أن الرابط ينتهي بـ m3u8.
   نكتشف ذلك مرة واحدة لكل رابط ونشغّله كـ <video src> بدل hls.js. */
function prepareStream(url) {
  if (state.rawCache[url] !== undefined) return Promise.resolve(state.rawCache[url]);
  if (!/xt\/p\?u=|\/live\//.test(url)) return Promise.resolve(false);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  return fetch(url, { headers: { Range: 'bytes=0-64' }, signal: controller.signal })
    .then(async (res) => {
      const ct = res.headers.get('content-type') || '';
      if (/video\/|mp2t|octet-stream/i.test(ct)) { await res.body?.cancel(); return true; }
      const reader = res.body && res.body.getReader ? res.body.getReader() : null;
      if (!reader) return false;
      const { value } = await reader.read();
      await reader.cancel();
      if (!value || !value.length) return false;
      return value[0] === 0x47 || (value[1] === 0x46 && value[2] === 0x54 && value[3] === 0x59);
    })
    .catch(() => false)
    .then((raw) => { state.rawCache[url] = raw; return raw; })
    .finally(() => clearTimeout(timer));
}
function stopPlayback() {
  if (state.hls) { state.hls.destroy(); state.hls = null; }
  setLoading(false);
  const v = $('#player-video');
  if (!v) return;
  v.pause();
  v.removeAttribute('src');
  try { v.load(); } catch (e) { /* ignoré */ }
}
function tune(id, silent = false, isFallback = false) {
  const ch = chById(id);
  if (!ch) return;
  stopPlayback();
  if (!isFallback) state.fallbackCount = 0;
  state.current = id;
  const p = currentProgram(id) || (state.guide.schedule[id] || [])[0];

  if ($('#player-logo')) $('#player-logo').textContent = ch.logo;
  if ($('#player-channel')) $('#player-channel').textContent = ch.name;
  if ($('#player-program')) $('#player-program').textContent = p ? `${p.title} · ${fmt(p.start)}–${fmt(p.end)}` : 'بث مباشر';
  if ($('#stage-error')) $('#stage-error').hidden = true;

  const video = $('#player-video');
  if (video) {
    state.userMuted = false;
    ensureAudio(true);
    $('#ctrl-play').textContent = '⏸';
    const src = streamFor(id);
    const url = appSafeUrl(ch, workingUrlFor(ch) || (src && src.url));
    if (url && url !== (src && src.url) && !isFallback) toast('تم التحويل إلى بث بديل يعمل');
    /* Les chaînes de la bibliothèque embarquée sont des playlists vérifiées :
       inutile de refaire une sonde réseau (≈1 s perdue à chaque zapping). */
    const probe = ch.embedded ? Promise.resolve(false) : prepareStream(url || '');
    probe.then((raw) => {
      if (state.current !== id) return;
      setLoading(true, raw ? 'جاري البث…' : 'جاري تحميل البث…');
      if (raw && url) {
        video.src = url;
        video.addEventListener('loadedmetadata', () => ensureAudio(), { once: true });
        video.addEventListener('error', () => {
          if (state.current === id && (state.fallbackCount || 0) < 3) {
            fallbackToWorking('هذه القناة لا تبث حالياً — تم التحويل لقناة تعمل');
          }
        }, { once: true });
      } else {
        state.hls = attachHls(video, url, $('#stage-error'));
      }
      playWhenReady(video);
    });
  }
  addRecent(id);
  refreshProgress();
  $$('.channel-card').forEach((el) => el.classList.toggle('active', el.dataset.ch === id));
  $$('.quick-item').forEach((el) => el.classList.toggle('active', el.dataset.ch === id));
  if (!silent) { showView('player'); setStageMode('full'); toast(ch.name); }
  else if (state.view === 'player' && !isFallback) setStageMode('split');
}
function togglePlay() {
  const v = $('#player-video');
  if (!v) return;
  if (!state.current || !streamFor(state.current)) { toast('اختر قناة أولاً'); return; }
  if (v.paused) {
    setLoading(true, 'جاري تحميل البث…');
    ensureAudio();
    v.play().catch(() => { setLoading(false); toast('تعذّر بدء التشغيل'); });
  } else v.pause();
  $('#ctrl-play').textContent = v.paused ? '▶' : '⏸';
}
function toggleMute() {
  const v = $('#player-video');
  if (!v) return;
  v.muted = !v.muted;
  state.userMuted = v.muted;
  syncMuteButton(v);
}
function toggleAudio() {
  toggleMute();
  toast($('#player-video').muted ? 'الصوت مكتوم' : 'الصوت مفعّل');
}
/* أول تفاعل بالريموت أو باللمس يسمح بالصوت حتى لو منع المتصفح التشغيل التلقائي. */
function unlockAudio() {
  const v = $('#player-video');
  if (!v || unlockAudio._done) return;
  unlockAudio._done = true;
  ensureAudio(true);
  if (v.paused && state.current) v.play().catch(() => { });
  document.removeEventListener('pointerdown', unlockAudio, true);
  document.removeEventListener('keydown', unlockAudio, true);
}
function toggleSubtitles() {
  const b = $('#ctrl-sub');
  b.classList.toggle('on');
  toast(b.classList.contains('on') ? 'الترجمة مفعّلة' : 'الترجمة متوقفة');
}
/* ضغطة واحدة على القناة → ملء الشاشة. ضغطة OK / ⛶ → تصغير + القنوات على الجنب. */
function setStageMode(mode) {
  state.stageMode = mode === 'full' ? 'full' : 'split';
  const full = state.stageMode === 'full';
  document.body.classList.toggle('stage-full', full);
  document.body.classList.toggle('stage-split', !full);
  const btn = $('#ctrl-full');
  if (btn) {
    btn.textContent = full ? '⤡' : '⛶';
    btn.title = full ? 'تصغير وعرض القنوات (OK)' : 'ملء الشاشة';
  }
  const hint = $('#stage-hint');
  if (hint) hint.hidden = !full;
  const v = $('#player-video');
  if (v) v.tabIndex = full ? 0 : -1;
  if (full) {
    const stage = $('.player-stage');
    if (stage && stage.requestFullscreen && !document.fullscreenElement) {
      stage.requestFullscreen().catch(() => { /* الحل الاحتياطي عبر CSS */ });
    }
    requestAnimationFrame(() => {
      if (v && full) v.focus({ preventScroll: true });
      else if (full) $('#ctrl-full')?.focus({ preventScroll: true });
    });
    setTimeout(() => { if (state.stageMode === 'full' && v) v.focus({ preventScroll: true }); }, 60);
  } else if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
}
function toggleStage() { setStageMode(state.stageMode === 'full' ? 'split' : 'full'); }
function toggleFullscreen() { toggleStage(); }
window.stageFull = () => setStageMode('full');
window.stageSplit = () => setStageMode('split');
window.toggleStage = toggleStage;
function refreshProgress() {
  const p = currentProgram(state.current);
  if (!p || !$('#stage-progress-bar')) return;
  const t = state.now.getTime();
  const pct = Math.max(0, Math.min(100, ((t - p.start) / (p.end - p.start)) * 100));
  $('#stage-progress-bar').style.width = `${pct}%`;
}

/* توافق مع منطق Xtream */
function renderQueue() {
  const list = $('#player-queue');
  if (!list) return;
  list.replaceChildren();
  let items = beinChannels();
  if (state.quickQuality !== 'all') items = items.filter((c) => beinQuality(c) === state.quickQuality);
  const shown = items.slice(0, 48);
  if ($('#quick-count')) $('#quick-count').textContent = `${items.length} قناة`;
  if (!shown.length) {
    list.appendChild(emptyState('ما كايناش قنوات beIN. اربط رمز 078030 ولا 062888.'));
    return;
  }
  shown.forEach((ch) => {
    const b = make('button', 'quick-item', { dataset: { ch: ch.id }, nav: true });
    b.type = 'button';
    b.appendChild(logoNode(ch));
    const body = make('div');
    body.appendChild(make('b', null, { text: ch.name }));
    body.appendChild(make('small', null, { text: `${beinQuality(ch)} · بث مباشر` }));
    b.appendChild(body);
    b.appendChild(make('span', 'q-badge', { text: beinQuality(ch) }));
    b.classList.toggle('active', state.current === ch.id);
    list.appendChild(b);
  });
  $$('.quick-filter').forEach((el) => el.classList.toggle('active', el.dataset.q === state.quickQuality));
}
function buildChips() { if (state.view === 'channels') renderCatRail(); }
function renderGuide() { /* الواجهة الجديدة لا تعرض جدول EPG منفصل */ }

/* ---------- التنقّل ---------- */
function navItems() {
  const detail = $('#match-detail');
  const intro = $('#intro');
  const scope = (detail && !detail.hidden) ? detail : (intro && !intro.hidden) ? intro : $('#app-shell');
  if (!scope) return [];
  return $$('[data-nav]', scope).filter((el) => {
    if (el.disabled || el.hidden) return false;
    if (el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}
function moveFocus(dir) {
  const items = navItems();
  if (!items.length) return;
  const active = document.activeElement;
  if (!items.includes(active)) { items[0].focus({ preventScroll: true }); return; }
  const a = active.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best = null, bestScore = Infinity;
  items.forEach((el) => {
    if (el === active) return;
    const r = el.getBoundingClientRect();
    const dx = r.left + r.width / 2 - ax;
    const dy = r.top + r.height / 2 - ay;
    let primary, cross;
    if (dir === 'right' || dir === 'left') {
      if (dir === 'right' ? dx <= 8 : dx >= -8) return;
      primary = Math.abs(dx); cross = Math.abs(dy);
    } else {
      if (dir === 'down' ? dy <= 8 : dy >= -8) return;
      primary = Math.abs(dy); cross = Math.abs(dx);
    }
    const score = primary + cross * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  });
  if (best) {
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }
}
function canonical(view) {
  if (view === 'live') return 'player';
  if (view === 'guide' || view === 'sources') return view === 'guide' ? 'channels' : 'about';
  return VIEW_TITLES[view] ? view : 'home';
}
function showView(view) {
  const v = canonical(view);
  state.view = v;
  $$('.screen').forEach((s) => { s.hidden = s.id !== `screen-${v}`; });
  $$('.side-item').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  if ($('#crumb')) {
    $('#crumb').textContent = VIEW_TITLES[v][0];
    $('#crumb-sub').textContent = VIEW_TITLES[v][1];
  }
  renderCurrent();
  requestAnimationFrame(() => {
    const first = v === 'search' ? $('#search-input') : navItems()[0];
    if (first) first.focus({ preventScroll: true });
  });
}
function renderCurrent() {
  if (state.view === 'home') renderHome();
  else if (state.view === 'channels') renderChannels();
  else if (state.view === 'favorites') renderFavorites();
  else if (state.view === 'recent') renderRecent();
  else if (state.view === 'matches') { renderMatches(); loadMatches(); }
  else if (state.view === 'search') renderSearch();
  else if (state.view === 'xtream') xtRender();
  else if (state.view === 'player' && !state.current && $('#stage-error')) {
    $('#stage-error').textContent = 'اختر قناة من «جميع القنوات» لبدء البث.';
    $('#stage-error').hidden = false;
  }
  else if (state.view === 'settings') renderSettings();
  else if (state.view === 'about' && $('#about-channels')) $('#about-channels').textContent = allChannels().length;
}

function onKeyDown(e) {
  const intro = $('#intro');
  const introOpen = !!intro && !intro.hidden;
  const native = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
  const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

  if (e.key === 'Escape') {
    e.preventDefault();
    const detail = $('#match-detail');
    if (detail && !detail.hidden) { closeMatchDetail(); showView('matches'); return; }
    if (introOpen) { xtHideIntro(); return; }
    if (state.view === 'player' && state.stageMode === 'full') { setStageMode('split'); return; }
    if (native) e.target.blur();
    showView('home');
    return;
  }
  if (introOpen && arrows.includes(e.key)) {
    e.preventDefault(); moveFocus(e.key.replace('Arrow', '').toLowerCase()); return;
  }
  if (native) return;
  if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); togglePlay(); return; }
  if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFullscreen(); return; }
  if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleMute(); return; }
  if (arrows.includes(e.key)) { e.preventDefault(); moveFocus(e.key.replace('Arrow', '').toLowerCase()); return; }
  if (e.key === 'Enter' && state.view === 'player' && state.stageMode === 'full'
      && ['player-video', 'ctrl-full', 'stage-hint'].includes(e.target.id)) {
    e.preventDefault(); setStageMode('split'); return;
  }
  if (e.key === 'Enter' && state.view === 'player' && e.target.id === 'player-video') {
    e.preventDefault(); toggleStage(); return;
  }
  if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    if (e.target.dataset.fav) toggleFav(e.target.dataset.fav);
    else if (e.target.dataset.ch) tune(e.target.dataset.ch);
    else if (e.target.dataset.match) openMatchDetail(e.target.dataset.match);
    else if (e.target.dataset.mday) { state.matchesDay = e.target.dataset.mday; renderMatches(); loadMatches(state.matchesDay); }
    else if (e.target.dataset.view) showView(e.target.dataset.view);
    else if (e.target.dataset.cat) { state.activeCat = e.target.dataset.cat; showView('channels'); }
    return;
  }
  if (introOpen) return;
  if (e.key === 'r' || e.key === 'R') {
    e.preventDefault();
    if (state.current) { tune(state.current, true); toast('جاري إعادة تحميل البث'); }
    return;
  }
  if (e.key === 'h' || e.key === 'H') showView('home');
  else if (e.key === 'l' || e.key === 'L') showView('player');
  else if (e.key === 'c' || e.key === 'C') showView('channels');
  else if (e.key === 'g' || e.key === 'G') showView('matches');
  else if (e.key === 's' || e.key === 'S') showView('search');
  else if (e.key === 'x' || e.key === 'X') showView('xtream');
}
function onDocumentClick(e) {
  if (e.target.id === 'match-detail') { closeMatchDetail(); return; }
  if (e.target.closest('[data-fav]')) { toggleFav(e.target.closest('[data-fav]').dataset.fav); return; }
  if (e.target.closest('[data-match-close]')) { closeMatchDetail(); return; }
  if (e.target.closest('[data-md-bein]')) { openBeinChannels(); return; }
  const mday = e.target.closest('[data-mday]');
  if (mday) { state.matchesDay = mday.dataset.mday; renderMatches(); loadMatches(state.matchesDay); return; }
  const match = e.target.closest('[data-match]');
  if (match) { openMatchDetail(match.dataset.match); return; }
  const cat = e.target.closest('[data-cat]');
  if (cat) { state.activeCat = cat.dataset.cat; showView('channels'); return; }
  const view = e.target.closest('[data-view]');
  if (view) { showView(view.dataset.view); return; }
  const ch = e.target.closest('[data-ch]');
  if (ch) { closeMatchDetail(); tune(ch.dataset.ch); return; }
}

/* ---------- الساعة ---------- */
function updateClock() {
  if ($('#clock-time')) $('#clock-time').textContent = fmt(state.now.getTime());
  if ($('#clock-date')) $('#clock-date').textContent = fmtDate(state.now);
}
function onTick() {
  state.now = new Date();
  updateClock();
  ensureAudio();
  refreshProgress();
  const slot = Math.floor((state.now.getTime() - state.guide.start.getTime()) / state.guide.slotMs);
  if (slot !== state.lastSlot) {
    state.lastSlot = slot;
    renderCurrent();
  }
  if (!document.hidden && (state.view === 'matches' || matchesFor(state.matchesDay))) loadMatches(state.matchesDay);
}

/* ---------- البدء ---------- */
function init() {
  state.guide = buildGuideData(state.now);
  state.favorites = loadArray(FAV_KEY);
  state.recent = loadArray(RECENT_KEY);
  const s = loadSettings();
  document.documentElement.lang = s.lang || 'ar';
  document.body.classList.toggle('calm', s.theme === 'dark');

  xtInit();
  updateLiveCount();
  renderQueue();
  renderHome();
  renderChannels();
  renderFavorites();
  renderRecent();
  renderSettings();
  updateClock();
  bindSettings();

  $('#btn-search')?.addEventListener('click', () => showView('search'));
  $('#btn-refresh')?.addEventListener('click', () => {
    if (state.view === 'matches') { loadMatches(state.matchesDay, true); toast('جاري تحديث المباريات'); }
    else if (XT.base && XT.user) xtConnect(true);
    else { renderCurrent(); toast('تم تحديث القنوات'); }
  });
  $('#btn-settings')?.addEventListener('click', () => showView('settings'));
  $('#hero-play')?.addEventListener('click', () => tune(HERO_SLIDES[state.heroSlide].ch));
  $('#hero-more')?.addEventListener('click', () => showView('channels'));
  $('#clear-recent')?.addEventListener('click', () => {
    state.recent = []; saveArray(RECENT_KEY, []); renderRecent(); toast('تم مسح السجل');
  });
  $('#search-input')?.addEventListener('input', (e) => {
    state.query = e.target.value;
    renderSearch();
  });
  $('#ctrl-play')?.addEventListener('click', togglePlay);
  $('#ctrl-mute')?.addEventListener('click', toggleMute);
  $('#ctrl-audio')?.addEventListener('click', toggleAudio);
  $('#ctrl-sub')?.addEventListener('click', toggleSubtitles);
  $('#ctrl-reload')?.addEventListener('click', () => {
    if (state.current) { tune(state.current, true); toast('جاري إعادة تحميل البث'); }
  });
  $('#ctrl-full')?.addEventListener('click', toggleFullscreen);
  $$('.quick-filter').forEach((b) => b.addEventListener('click', () => {
    state.quickQuality = b.dataset.q || 'all';
    renderQueue();
  }));
  $('#player-video')?.addEventListener('click', () => { if (state.stageMode === 'full') setStageMode('split'); });
  $('#stage-hint')?.addEventListener('click', () => setStageMode('split'));
  $('#player-video')?.addEventListener('play', () => { ensureAudio(); if ($('#ctrl-play')) $('#ctrl-play').textContent = '⏸'; });
  $('#player-video')?.addEventListener('playing', () => {
    ensureAudio();
    setLoading(false);
    if ($('#stage-error')) $('#stage-error').hidden = true;
  });
  $('#player-video')?.addEventListener('canplay', () => {
    ensureAudio();
    setLoading(false);
    if ($('#stage-error')) $('#stage-error').hidden = true;
  });
  $('#player-video')?.addEventListener('loadedmetadata', () => ensureAudio());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ensureAudio(); });
  $('#player-video')?.addEventListener('waiting', () => setLoading(true, 'جاري تحميل البث…'));
  $('#player-video')?.addEventListener('pause', () => { if ($('#ctrl-play')) $('#ctrl-play').textContent = '▶'; });
  $('#player-video')?.addEventListener('error', () => {
    const v = $('#player-video');
    if (!v || (!v.getAttribute('src') && !v.currentSrc)) return;
    setLoading(false);
    showStageError('تعذّر تشغيل البث حالياً · جرّب قناة أخرى.');
  });

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('pointerdown', unlockAudio, true);
  document.addEventListener('keydown', unlockAudio, true);
  window.addEventListener('resize', () => { if (state.view === 'channels') renderChannels(); });

  /* لا تشغيل تلقائي عند فتح الموقع أو التطبيق : المستخدم يختار القناة بنفسه. */
  stopPlayback();
  state.userMuted = false;
  ensureAudio(true);
  if ($('#ctrl-play')) $('#ctrl-play').textContent = '▶';
  if ($('#stage-error')) $('#stage-error').hidden = true;
  showView('home');
  setTimeout(() => loadMatches('today'), 2200);
  setInterval(rotateHero, 7000);
  setInterval(onTick, 30000);
  setTimeout(() => $('#loading-screen')?.classList.add('done'), 850);
  requestAnimationFrame(() => $('.side-item')?.focus({ preventScroll: true }));
}

document.addEventListener('DOMContentLoaded', init);
