/* ============================================================
   Mouad TV / app.js
   Cinematic TV interface Â· HLS player Â· D-pad navigation
   Movies & series catalogue (TMDB via Vivarium) + live TV.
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
  heroSlides: [],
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
  matchSel: '',
  filters: { discover: 'all', movies: 'all', tv: 'all', anime: 'all' },
  discoverType: 'all',
  mediaFav: [],
  continue: [],
  mediaIndex: {},
  mediaResults: [],
  searchTimer: null,
  mediaSel: null,
  streamHls: null,
  streamDash: null,
  streamItem: null,
  streamReturnFocus: null
};

const VIEW_TITLES = {
  home: ['Home', 'Featured films, series and live TV'],
  discover: ['Discover', 'A curated mix of everything'],
  movies: ['Movies', 'Blockbusters, classics and new releases'],
  tv: ['TV Shows', 'Binge-worthy stories, one episode at a time'],
  anime: ['Anime', 'Japanese animation and cinematic worlds'],
  matches: ['Matches', 'Live scores and todayâ€™s fixtures'],
  channels: ['Live TV', 'beIN Sports and international channels'],
  favorites: ['Favourites', 'Your saved channels'],
  recent: ['Recently watched', 'Channels you watched recently'],
  mylist: ['My List', 'Films, series and favourite channels'],
  player: ['Live player', 'Enjoy the live stream'],
  search: ['Search', 'Find films, series, anime or channels'],
  xtream: ['Provider', 'Connect your Xtream account'],
  settings: ['Settings', 'Playback, provider and app preferences'],
  about: ['About', 'Mouad TV Â· Premium streaming']
};

const UI_CATS = {
  bein:    { label: 'beIN Sports Â· HD Â· SD Â· 4K', icon: 'â—‰' },
  all:     { label: 'All channels',               icon: 'â–¦' },
  morocco: { label: 'Moroccan channels',          icon: 'âœ¦' },
  sports:  { label: 'Sports',                     icon: 'âš½' },
  movies:  { label: 'Cinema',                     icon: 'ðŸŽ¬' },
  foreign: { label: 'International',              icon: 'ðŸŒ' },
  kids:    { label: 'Kids',                       icon: 'ðŸ§¸' },
  news:    { label: 'News',                       icon: 'ðŸ“°' }
};

const HERO_FALLBACK = [
  { channel: true, ch: 'dw-en', title: 'The world, live', desc: 'International news and stories, around the clock.', kicker: 'LIVE TV' },
  { channel: true, ch: 'eur-en', title: 'Tonight on Mouad TV', desc: 'Cinema, series, anime and live TV â€” curated for your screen.', kicker: 'MOUAD TV' },
  { channel: true, ch: 'afr-fr', title: 'Stories without borders', desc: 'A calm, cinematic way to watch the world.', kicker: 'MOUAD TV' }
];

const FAV_KEY = 'touili.favorites';
const RECENT_KEY = 'touili.recent';
const SET_KEY = 'touili.settings';
const MEDIA_FAV_KEY = 'mouad.mylist';
const MEDIA_CONTINUE_KEY = 'mouad.continue';
const MEDIA_STORE_KEY = 'mouad.media';

/* ---------- helpers ---------- */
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
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
function loadArray(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}
function saveArray(key, arr) {
  try { localStorage.setItem(key, JSON.stringify(arr)); } catch (e) { /* storage unavailable */ }
}
function loadStore(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  catch (e) { return {}; }
}
function saveStore(key, obj) {
  try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) { /* storage unavailable */ }
}
function loadSettings() {
  try { return JSON.parse(localStorage.getItem(SET_KEY) || '{}') || {}; }
  catch (e) { return {}; }
}
function saveSettings(patch) {
  const s = Object.assign(loadSettings(), patch);
  try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch (e) { /* ignored */ }
  return s;
}
function unique(items) {
  const seen = new Set();
  return (items || []).filter((item) => {
    if (!item) return false;
    const key = mediaKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function hlsOptions() {
  const q = loadSettings().quality || 'auto';
  const film = !!state.streamItem;
  const filmQ = filmQuality();
  const light = film ? filmQ === 'data' : q === 'low';
  const medium = !film && q === 'medium';
  const xtream = /^(xt-|bein-)/.test(String(state.current || ''));
  const app = !!window.TOUILI_APP;
  return {
    enableWorker: true,
    lowLatencyMode: !xtream,
    liveDurationInfinity: !xtream,
    liveSyncDurationCount: xtream ? 3 : 2,
    liveMaxLatencyDurationCount: xtream ? 8 : 5,
    maxLiveSyncPlaybackRate: xtream ? 1 : 1.5,
    maxBufferLength: xtream ? (light ? 12 : medium ? 18 : (app ? 20 : 30)) : (light ? 6 : medium ? 9 : 12),
    maxMaxBufferLength: xtream ? (light ? 30 : medium ? 35 : (app ? 40 : 60)) : (light ? 15 : medium ? 24 : 30),
    backBufferLength: xtream ? (app ? 20 : 60) : (app ? 12 : 20),
    /* Films should always render at the best level the device can decode â€”
       capping to the display size would drop a 1080p master to 480p inside a
       small player window. */
    capLevelToPlayerSize: !film,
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

/* ---------- film quality ---------- */
function hevcPlayable() {
  try {
    const MS = window.MediaSource || window.ManagedMediaSource;
    const types = [
      'video/mp4; codecs="hvc1.1.6.L120.90"',
      'video/mp4; codecs="hev1.1.6.L120.90"',
      'video/mp4; codecs="hvc1.2.4.L153.B0"',
      'video/mp4; codecs="hev1.2.4.L153.B0"'
    ];
    const probe = document.createElement('video');
    return types.some((t) =>
      (MS && typeof MS.isTypeSupported === 'function' && MS.isTypeSupported(t)) ||
      probe.canPlayType(t) === 'probably'
    );
  } catch (e) { return false; }
}
function filmQuality() {
  const q = loadSettings().filmQuality;
  return q === '4k' || q === '1080' || q === 'data' ? q : 'auto';
}
function filmWantsHevc() {
  /* 4K is opt-in: the only 2160p master is HEVC and many WebViews cannot
     decode it, so Auto keeps the reliable 1080p H.264 source. */
  return filmQuality() === '4k';
}

/* ---------- beIN library ---------- */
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
  return dedupeChannels(CHANNELS.concat(XT.channels, beinIsWorkingLine() ? [] : beinLibrary()));
}
function chById(id) { return allChannels().find((c) => c.id === id); }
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
  toast(reason || 'Switched to a working stream');
  return true;
}
function currentProgram(id) {
  const t = state.now.getTime();
  return ((state.guide && state.guide.schedule[id]) || []).find((p) => p.start <= t && t < p.end);
}
/* ÙƒÙˆÙ„Ø´ÙŠ ÙƒØ§Ù† Ù…Ø±Ø³ÙˆÙ… Ù…Ø±Ø§Øª (Xtream ÙƒÙŠØ±Ø¬Ø¹ Ù†ÙØ³ Ø§Ù„Ù‚Ù†Ø§Ø© Ø¨Ø²Ø§Ù Ø¯ÙŠØ§Ù„ Ø§Ù„Ù…Ø±Ø§Øª) */
function dedupeChannels(list) {
  const seen = new Set();
  return list.filter((ch) => {
    const key = `${ch.cat || ''}:${String(ch.uid || ch.id || '').replace(/^xt-/, '')}:${String(ch.name || '').toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function uiCat(ch) {
  if (isBein(ch)) return 'bein';
  if (ch.cat === 'xtream') {
    const n = `${ch.name || ''} ${ch.group || ''}`.toLowerCase();
    if (/sport|foot|bein|racing|arena/i.test(n)) return 'sports';
    if (/movie|film|cinema|action|drama/i.test(n)) return 'movies';
    if (/kid|cartoon|toon|baby|famil|disney|nick/i.test(n)) return 'kids';
    if (/news|info|dw|euronews|africanews/i.test(n)) return 'news';
    if (/arab|maghreb|maroc|morocco|mena|tunis|alge|casa|north africa/i.test(n)) return 'morocco';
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
  toast._timer = setTimeout(() => t.classList.remove('show'), 2400);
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
  b.textContent = v.muted ? 'ðŸ”‡' : 'ðŸ”Š';
  b.classList.toggle('on', !v.muted);
}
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
    if (!enabled) { try { tracks[0].enabled = true; } catch (e) { /* ignored */ } }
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
    if (video.paused) video.play().catch(() => { if ($('#ctrl-play')) $('#ctrl-play').textContent = 'â–¶'; });
  };
  state.startHandler = { video, fn: start };
  video.addEventListener('canplay', start, { once: true });
  if (video.readyState >= 2) start();
  else {
    ensureAudio();
    video.play().catch(() => { if ($('#ctrl-play')) $('#ctrl-play').textContent = 'â–¶'; });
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
  if ($('#side-count')) $('#side-count').textContent = `${n} channels`;
  if ($('#about-channels')) $('#about-channels').textContent = n;
}

/* ---------- favourites / history ---------- */
function isFav(id) { return state.favorites.includes(id); }
function toggleFav(id) {
  const i = state.favorites.indexOf(id);
  if (i >= 0) state.favorites.splice(i, 1);
  else state.favorites.unshift(id);
  saveArray(FAV_KEY, state.favorites);
  toast(i >= 0 ? 'Removed from favourites' : 'Added to favourites');
  renderCurrent();
}
function addRecent(id) {
  state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 20);
  saveArray(RECENT_KEY, state.recent);
  if (state.view === 'recent') renderRecent();
}

/* ---------- channel cards ---------- */
function channelCard(ch, compact = false) {
  const card = make('div', `channel-card${compact ? ' compact' : ''}`, { dataset: { ch: ch.id }, nav: true });
  const p = currentProgram(ch.id) || ((state.guide && state.guide.schedule[ch.id]) || [])[0];
  card.appendChild(logoNode(ch));
  card.appendChild(make('b', 'ch-name', { text: ch.name }));
  card.appendChild(make('span', 'ch-prog', { text: p ? p.title : 'Live stream' }));
  const heart = make('button', `heart${isFav(ch.id) ? ' on' : ''}`, {
    text: 'â™¥', nav: true, dataset: { fav: ch.id }
  });
  heart.type = 'button';
  heart.title = 'Add / remove from favourites';
  card.appendChild(heart);
  card.classList.toggle('active', state.current === ch.id);
  return card;
}
function emptyState(msg) {
  return make('div', 'empty-state', { text: msg });
}

/* ---------- media helpers ---------- */
function mediaKey(item) {
  return item ? `${item.type || 'movie'}:${item.id}` : '';
}
function persistMediaIndex() {
  saveStore(MEDIA_STORE_KEY, state.mediaIndex);
}
function rememberItem(item) {
  if (!item || !item.id) return item;
  state.mediaIndex[mediaKey(item)] = item;
  return item;
}
function rememberAll(items) {
  (items || []).forEach(rememberItem);
  persistMediaIndex();
  return items || [];
}
function itemByKey(key) {
  if (!key) return null;
  if (state.mediaIndex[key]) return state.mediaIndex[key];
  const found = (window.MouadMovies ? MouadMovies.all() : []).find((x) => mediaKey(x) === key)
    || state.continue.map((c) => c.item).find((x) => mediaKey(x) === key);
  if (found) state.mediaIndex[key] = found;
  return found || null;
}
function posterUrl(item, size = 'w500') {
  return window.MouadMovies ? MouadMovies.image(item && item.poster, size) : '';
}
function backdropUrl(item, size = 'w1280') {
  return window.MouadMovies ? MouadMovies.image(item && (item.backdrop || item.poster), size) : '';
}
function fallbackPoster(item, size = 'w500') {
  return window.MouadMovies ? MouadMovies.fallbackImage(item && item.poster, size) : '';
}
function genreLabel(id) {
  return window.MouadMovies ? MouadMovies.genreName(id) : '';
}
function genreText(item, limit = 3) {
  return ((item && item.genres) || []).slice(0, limit).map(genreLabel).filter(Boolean).join(' Â· ');
}
function mediaMetaLine(item) {
  const bits = [];
  if (item.year) bits.push(item.year);
  if (item.type === 'tv') bits.push(item.seasons ? `${item.seasons} season${item.seasons > 1 ? 's' : ''}` : 'Series');
  else if (item.runtime) bits.push(`${item.runtime} min`);
  if (item.rating) bits.push(`â˜… ${item.rating}`);
  return bits.join(' Â· ');
}
function isMediaFav(item) {
  return state.mediaFav.includes(mediaKey(item));
}
function loadMediaFav() {
  state.mediaFav = loadArray(MEDIA_FAV_KEY).filter((x) => typeof x === 'string');
}
function toggleMediaFav(item) {
  if (!item) return;
  const key = mediaKey(item);
  const i = state.mediaFav.indexOf(key);
  if (i >= 0) state.mediaFav.splice(i, 1);
  else state.mediaFav.unshift(key);
  rememberItem(item);
  persistMediaIndex();
  saveArray(MEDIA_FAV_KEY, state.mediaFav);
  toast(i >= 0 ? 'Removed from My List' : 'Added to My List');
  syncMediaFavButtons();
  if (state.view === 'mylist') renderMyList();
}
function syncMediaFavButtons() {
  const on = state.mediaSel && isMediaFav(state.mediaSel);
  const btn = $('#mv-list');
  if (!btn) return;
  btn.classList.toggle('on', !!on);
  const label = btn.querySelector('span');
  if (label) label.textContent = on ? 'In My List' : 'My List';
}
function loadContinue() {
  const saved = loadArray(MEDIA_CONTINUE_KEY);
  state.continue = saved.filter((c) => c && c.item && c.key).slice(0, 20);
  state.continue.forEach((c) => rememberItem(c.item));
}
function addContinue(item) {
  if (!item) return;
  const key = mediaKey(item);
  rememberItem(item);
  persistMediaIndex();
  state.continue = [{ key, at: Date.now(), item }, ...state.continue.filter((c) => c.key !== key)].slice(0, 20);
  try { localStorage.setItem(MEDIA_CONTINUE_KEY, JSON.stringify(state.continue)); } catch (e) { /* ignored */ }
  renderContinueRow();
}
function removeContinue() {
  state.continue = [];
  try { localStorage.removeItem(MEDIA_CONTINUE_KEY); } catch (e) { /* ignored */ }
  renderContinueRow();
  toast('Continue Watching cleared');
}
function renderContinueRow() {
  const row = $('#home-continue');
  const section = $('#continue-section');
  if (!row) return;
  row.replaceChildren();
  const items = state.continue.map((c) => c.item).filter(Boolean);
  if (section) section.hidden = !items.length;
  items.forEach((item) => row.appendChild(mediaCard(item, { continue: true })));
}

/* ---------- media cards ---------- */
function mediaCard(item, opts = {}) {
  const key = mediaKey(item);
  const card = make('button', `media-card${opts.continue ? ' continue' : ''}`, { dataset: { media: key }, nav: true });
  card.type = 'button';
  card.title = item.title || '';

  const art = make('span', 'media-art');
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = item.title || '';
  img.src = posterUrl(item);
  img.addEventListener('error', () => {
    const fb = fallbackPoster(item);
    if (fb && img.src !== fb) img.src = fb;
    else img.style.visibility = 'hidden';
  }, { once: true });
  art.appendChild(img);

  if (item.rating) art.appendChild(make('span', 'media-rating', { text: `â˜… ${item.rating}` }));
  if (item.type) art.appendChild(make('span', 'media-type', { text: item.type === 'tv' ? 'SERIES' : 'FILM' }));
  if (isMediaFav(item)) art.appendChild(make('span', 'media-saved', { text: 'âœ“' }));

  const body = make('span', 'media-body');
  body.appendChild(make('b', 'media-title', { text: item.title || 'Untitled' }));
  const meta = make('span', 'media-meta', { text: mediaMetaLine(item) });
  body.appendChild(meta);
  card.append(art, body);
  return card;
}
function renderMediaRow(target, items) {
  if (!target) return;
  target.replaceChildren();
  unique(items).forEach((item) => target.appendChild(mediaCard(item)));
}
function renderMediaGrid(target, items, emptyMsg) {
  if (!target) return;
  target.replaceChildren();
  const list = unique(items);
  if (!list.length) {
    target.appendChild(emptyState(emptyMsg || 'Nothing here yet.'));
    return;
  }
  list.forEach((item) => target.appendChild(mediaCard(item)));
}

/* ---------- hero ---------- */
function buildHeroSlides() {
  if (!window.MouadMovies) return;
  const pool = unique(MouadMovies.list('trendingMovies')
    .concat(MouadMovies.list('popularMovies'), MouadMovies.list('topMovies')));
  let slides = pool.filter((x) => x.backdrop || x.poster).slice(0, 7);
  if (!slides.length) slides = unique(MouadMovies.all()).slice(0, 7);
  state.heroSlides = slides.length ? slides : HERO_FALLBACK.slice();
  if (state.heroSlide >= state.heroSlides.length) state.heroSlide = 0;
}
function heroSlide() {
  return state.heroSlides[state.heroSlide] || HERO_FALLBACK[0];
}
function renderHero() {
  const hero = $('#hero');
  if (!hero) return;
  const s = heroSlide();
  const art = s.channel ? '' : backdropUrl(s, 'w1280');
  hero.style.backgroundImage = art ? `url("${art}")` : '';
  hero.classList.toggle('no-art', !art);

  if ($('#hero-kicker')) {
    $('#hero-kicker').textContent = s.channel ? 'LIVE TV' : (s.type === 'tv' ? 'MOUAD TV Â· SERIES' : 'MOUAD TV Â· FILM');
  }
  if ($('#hero-title')) $('#hero-title').textContent = s.title || 'Mouad TV';
  if ($('#hero-meta')) {
    const bits = [];
    if (s.year) bits.push(s.year);
    if (s.rating) bits.push(`â˜… ${s.rating}`);
    if (s.type === 'tv' && s.seasons) bits.push(`${s.seasons} season${s.seasons > 1 ? 's' : ''}`);
    if (!bits.length) bits.push('Premium streaming');
    if (s.channel) bits[0] = 'Always on';
    $('#hero-meta').textContent = bits.join('  Â·  ');
  }
  if ($('#hero-desc')) {
    $('#hero-desc').textContent = s.overview || s.desc || 'Cinema, series, anime and live TV â€” curated for your screen.';
  }
  const dots = $('#hero-dots');
  if (dots) {
    dots.replaceChildren();
    if (state.heroSlides.length > 1) {
      state.heroSlides.forEach((_, i) => {
        const d = make('i', i === state.heroSlide ? 'on' : '', { dataset: { heroDot: String(i) } });
        dots.appendChild(d);
      });
    }
  }
}
function rotateHero() {
  if (state.heroSlides.length < 2) return;
  if ($('#movie-detail') && !$('#movie-detail').hidden) return;
  state.heroSlide = (state.heroSlide + 1) % state.heroSlides.length;
  renderHero();
}
function heroPlay() {
  const s = heroSlide();
  if (s.channel && s.ch) { tune(s.ch); return; }
  playMedia(s);
}
function heroInfo() {
  const s = heroSlide();
  if (s.channel && s.ch) { tune(s.ch); return; }
  openMedia(s);
}

/* ---------- home ---------- */
function renderHome() {
  renderHero();
  renderContinueRow();

  if (window.MouadMovies) {
    renderMediaRow($('#home-trending'), unique(
      MouadMovies.list('trendingMovies').concat(MouadMovies.list('popularMovies'))
    ).slice(0, 18));
    renderMediaRow($('#home-popular-tv'), MouadMovies.list('popularTV').concat(MouadMovies.list('topTV')).slice(0, 18));
    renderMediaRow($('#home-anime'), unique(
      MouadMovies.list('animeTV').concat(MouadMovies.list('animeMovies'))
    ).slice(0, 18));
  }

  const live = $('#home-live');
  if (live) {
    live.replaceChildren();
    beinChannels().slice(0, 16).forEach((ch) => live.appendChild(channelCard(ch, true)));
    if (!live.children.length) live.appendChild(emptyState('No live channels available yet.'));
  }

  renderHomeMatches();
}
function renderHomeMatches() {
  const row = $('#home-matches');
  if (!row) return;
  row.replaceChildren();
  const data = matchesFor('today');
  const list = (data && data.matches) || [];
  if (!list.length) {
    row.appendChild(emptyState(state.matchesBusy ? 'Loading fixturesâ€¦' : 'No fixtures loaded yet.'));
    return;
  }
  list.slice(0, 10).forEach((m) => row.appendChild(matchCard(m)));
}

/* ---------- catalog screens ---------- */
const CATALOG_UI = {
  discover: { grid: '#discover-grid', count: '#discover-count', chips: '#discover-genres', unit: 'titles' },
  movies: { grid: '#movies-grid', count: '#movies-count', chips: '#movies-genres', unit: 'films' },
  tv: { grid: '#tv-grid', count: '#tv-count', chips: '#tv-genres', unit: 'series' },
  anime: { grid: '#anime-grid', count: '#anime-count', chips: '#anime-genres', unit: 'titles' }
};
function catalogPool(kind) {
  if (!window.MouadMovies) return [];
  if (kind === 'discover') {
    if (state.discoverType === 'movie') return unique(MouadMovies.pool('movie')).sort((a, b) => (b.votes || 0) - (a.votes || 0));
    if (state.discoverType === 'tv') return unique(MouadMovies.pool('tv')).sort((a, b) => (b.votes || 0) - (a.votes || 0));
    if (state.discoverType === 'anime') return unique(MouadMovies.pool('anime')).sort((a, b) => (b.votes || 0) - (a.votes || 0));
    return unique(MouadMovies.all()).sort((a, b) => (b.votes || 0) - (a.votes || 0));
  }
  if (kind === 'movies') return unique(MouadMovies.pool('movie')).sort((a, b) => (b.votes || 0) - (a.votes || 0));
  if (kind === 'tv') return unique(MouadMovies.pool('tv')).sort((a, b) => (b.votes || 0) - (a.votes || 0));
  return unique(MouadMovies.pool('anime')).sort((a, b) => (b.votes || 0) - (a.votes || 0));
}

const DISCOVER_TYPES = [
  ['all', 'Everything'],
  ['movie', 'Movies'],
  ['tv', 'Series'],
  ['anime', 'Anime']
];
function renderDiscoverTypes() {
  const target = $('#discover-filters');
  if (!target) return;
  target.replaceChildren();
  DISCOVER_TYPES.forEach(([key, label]) => {
    const b = make('button', `chip${state.discoverType === key ? ' active' : ''}`, {
      text: label, nav: true, dataset: { dtype: key }
    });
    b.type = 'button';
    target.appendChild(b);
  });
}

function renderGenreChips(kind, items, target) {
  if (!target) return;
  target.replaceChildren();
  const counts = new Map();
  items.forEach((item) => (item.genres || []).forEach((g) => counts.set(g, (counts.get(g) || 0) + 1)));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id]) => id);
  if (!top.length) return;
  const active = state.filters[kind] || 'all';
  const all = make('button', `chip${active === 'all' ? ' active' : ''}`, {
    text: 'All', nav: true, dataset: { genre: 'all', kind }
  });
  all.type = 'button';
  target.appendChild(all);
  top.forEach((id) => {
    const label = genreLabel(id);
    if (!label) return;
    const b = make('button', `chip${String(active) === String(id) ? ' active' : ''}`, {
      text: label, nav: true, dataset: { genre: String(id), kind }
    });
    b.type = 'button';
    target.appendChild(b);
  });
}
function renderCatalog(kind) {
  const ui = CATALOG_UI[kind];
  if (!ui) return;
  if (kind === 'discover') renderDiscoverTypes();
  const pool = catalogPool(kind);
  renderGenreChips(kind, pool, $(ui.chips));
  const genre = state.filters[kind] || 'all';
  const items = genre === 'all' ? pool : pool.filter((item) => (item.genres || []).indexOf(Number(genre)) >= 0);
  if ($(ui.count)) $(ui.count).textContent = `${items.length} ${ui.unit}`;
  renderMediaGrid($(ui.grid), items, 'No titles in this category yet.');
}
function renderDiscover() { renderCatalog('discover'); }
function renderMovies() { renderCatalog('movies'); }
function renderTV() { renderCatalog('tv'); }
function renderAnime() { renderCatalog('anime'); }

/* ---------- my list ---------- */
function renderMyList() {
  const media = state.mediaFav.map(itemByKey).filter(Boolean);
  if ($('#mylist-media-count')) $('#mylist-media-count').textContent = `${media.length} titles`;
  renderMediaGrid($('#mylist-media'), media, 'Your list is empty. Add films and series with the + button.');

  const grid = $('#mylist-channels');
  if (!grid) return;
  grid.replaceChildren();
  const list = state.favorites.map(chById).filter(Boolean);
  if ($('#mylist-channel-count')) $('#mylist-channel-count').textContent = `${list.length} channels`;
  if (!list.length) { grid.appendChild(emptyState('No favourite channels yet. Press â™¥ on any channel.')); return; }
  list.forEach((ch) => grid.appendChild(channelCard(ch)));
}

/* ---------- live channels ---------- */
function renderCatRail() {
  const rail = $('#channel-cats');
  if (!rail) return;
  rail.replaceChildren();
  Object.entries(UI_CATS).forEach(([key, cat]) => {
    const count = key === 'all' ? allChannels().length : allChannels().filter((c) => uiCat(c) === key).length;
    const b = make('button', `rail-item${state.activeCat === key ? ' active' : ''}`, {
      text: `${cat.icon}  ${cat.label}  Â· ${count}`,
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
  if (!grid) return;
  grid.replaceChildren();
  const list = filteredChannels();
  if ($('#channels-title')) {
    $('#channels-title').textContent = state.activeCat === 'bein'
      ? 'beIN Sports Â· HD Â· SD Â· 4K'
      : UI_CATS[state.activeCat].label;
  }
  if ($('#channels-count')) $('#channels-count').textContent = `${list.length} channels`;
  if (!list.length) {
    const box = emptyState(state.activeCat === 'bein'
      ? 'No beIN channels available. Use code 078030 or 062888 to load the provider.'
      : 'No channels in this category yet. Add your own from Xtream.');
    const link = make('button', 'btn-primary', { text: 'Open provider', nav: true, dataset: { view: 'xtream' } });
    link.type = 'button';
    box.appendChild(link);
    grid.appendChild(box);
    return;
  }
  const shown = list.slice(0, state.channelLimit);
  shown.forEach((ch) => grid.appendChild(channelCard(ch)));
  if (list.length > shown.length) {
    const more = make('button', 'more-channels', {
      text: `Show more Â· ${list.length - shown.length} channels`,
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

/* ---------- legacy favourites / recent ---------- */
function renderFavorites() {
  const grid = $('#favorites-grid');
  if (!grid) return;
  grid.replaceChildren();
  const list = state.favorites.map(chById).filter(Boolean);
  if ($('#fav-count')) $('#fav-count').textContent = `${list.length} channels`;
  if (!list.length) { grid.appendChild(emptyState('No saved channels yet. Press â™¥ on a channel.')); return; }
  list.forEach((ch) => grid.appendChild(channelCard(ch)));
}
function renderRecent() {
  const grid = $('#recent-grid');
  if (!grid) return;
  grid.replaceChildren();
  const list = state.recent.map(chById).filter(Boolean);
  if (!list.length) { grid.appendChild(emptyState('You have not watched any channel yet.')); return; }
  list.forEach((ch) => grid.appendChild(channelCard(ch)));
}

/* ---------- search ---------- */
function channelSearch(q) {
  return allChannels().filter((ch) => {
    const p = currentProgram(ch.id) || ((state.guide && state.guide.schedule[ch.id]) || [])[0];
    return `${ch.name} ${ch.lang} ${ch.country} ${UI_CATS[uiCat(ch)].label} ${p ? p.title : ''}`.toLowerCase().includes(q);
  });
}
function paintSearchResults(q) {
  const media = state.mediaResults || [];
  const channels = q ? channelSearch(q) : [];
  if ($('#results-count')) {
    $('#results-count').textContent = q
      ? `${media.length} titles Â· ${channels.length} channels`
      : 'Start typing to search films, series, anime or channels.';
  }
  if (q) renderMediaGrid($('#media-results'), media, 'No matching films or series.');
  else {
    const mg = $('#media-results');
    if (mg) mg.replaceChildren();
  }
  const grid = $('#results');
  if (grid) {
    grid.replaceChildren();
    if (!q) return;
    if (!channels.length) grid.appendChild(emptyState('No matching channels.'));
    else channels.forEach((ch) => grid.appendChild(channelCard(ch)));
  }
}
function renderSearch() {
  const q = state.query.trim();
  if (!q) {
    state.mediaResults = [];
    paintSearchResults('');
    return;
  }
  state.mediaResults = rememberAll(window.MouadMovies ? MouadMovies.searchLocal(q) : []);
  paintSearchResults(q);

  clearTimeout(state.searchTimer);
  state.searchTimer = setTimeout(async () => {
    if (!window.MouadMovies || state.query.trim() !== q) return;
    const items = await MouadMovies.search(q);
    if (state.query.trim() !== q) return;
    state.mediaResults = rememberAll(unique(items));
    paintSearchResults(q);
  }, 380);
}

/* ---------- matches ---------- */
const MATCH_DAYS = [['yesterday', 'Yesterday'], ['today', 'Today'], ['tomorrow', 'Tomorrow']];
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
  } catch (e) { /* storage unavailable */ }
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
      if (state.view === 'home') renderHomeMatches();
      const box = $('#match-detail');
      if (state.matchSel && box && !box.hidden) {
        const m = (json.matches || []).find((x) => x.id === state.matchSel);
        if (m) renderMatchDetail(m);
        else closeMatchDetail();
      }
    })
    .catch(() => {
      state.matchesError = 'Could not load fixtures â€” check your connection.';
      if (state.matchesBusy === key) state.matchesBusy = '';
      if (state.view === 'matches' && state.matchesDay === key) renderMatches();
      if (state.view === 'home') renderHomeMatches();
    })
    .finally(() => { if (state.matchesBusy === key) state.matchesBusy = ''; });
}
function matchStatusLabel(m) {
  if (!m) return '';
  if (m.status === 'live') return 'LIVE';
  if (m.status === 'finished') return 'FULL TIME';
  if (m.status === 'soon') return 'SOON';
  if (m.status === 'not-started') return 'NOT STARTED';
  return m.statusText || 'â€”';
}
function teamName(m, i) {
  return (m && m.teams && m.teams[i] && m.teams[i].name) || 'â€”';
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
    const score = m.score ? `${m.score[0]} - ${m.score[1]}` : 'â€”';
    mid.appendChild(make('b', 'match-score', { text: score }));
    mid.appendChild(make('span', 'match-time', { text: m.time || '' }));
  } else {
    mid.appendChild(make('b', 'match-time big', { text: m.time || '--:--' }));
    mid.appendChild(make('span', 'match-time', { text: m.status === 'soon' ? 'SOON' : 'UPCOMING' }));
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
  if (!list.length) target.appendChild(emptyState('No beIN channels available right now.'));
}
function updateMatchesNote(data) {
  const el = $('#matches-updated');
  if (!el) return;
  el.classList.toggle('error', !!state.matchesError);
  el.textContent = state.matchesError
    ? state.matchesError
    : data
      ? `Updated ${fmt(data.updated || Date.now())} Â· Fabor TV`
      : state.matchesBusy ? 'Loading fixturesâ€¦' : 'â€”';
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
  const bein = $('#matches-bein');
  if (bein && !bein.children.length) beinChips(bein, 10);

  const listEl = $('#matches-list');
  if (!listEl) return;
  listEl.replaceChildren();
  const data = matchesFor(state.matchesDay);
  const matches = (data && data.matches) || [];
  if ($('#matches-count')) $('#matches-count').textContent = `${matches.length} matches`;
  updateMatchesNote(data);
  if (!matches.length) {
    listEl.appendChild(emptyState(state.matchesBusy
      ? 'Loading fixturesâ€¦'
      : 'No matches scheduled for this day yet.'));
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
  if ($('#md-title')) $('#md-title').textContent = `${teamName(m, 0)} Ã— ${teamName(m, 1)}`;
  if ($('#md-score')) {
    $('#md-score').textContent = (m.status === 'finished' || m.status === 'live')
      ? (m.score ? `${m.score[0]} - ${m.score[1]}` : 'â€”')
      : (m.time || '--:--');
  }
  if ($('#md-meta')) {
    const parts = [MATCH_DAY_LABEL[state.matchesDay] || '', m.time || '', matchStatusLabel(m)];
    if (m.tour) parts.push(m.tour);
    $('#md-meta').textContent = parts.filter(Boolean).join(' Â· ');
  }
  const watch = $('#md-watch');
  if (watch) {
    watch.hidden = !m.link;
    watch.textContent = m.status === 'live' ? 'Watch live' : (m.status === 'finished' ? 'Replay' : 'Watch stream');
  }
  const hint = $('#md-hint');
  if (hint) {
    hint.textContent = m.link
      ? 'Watch the match or choose a verified beIN channel:'
      : 'No stream linked yet â€” choose a verified beIN channel:';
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

/* ---------- media detail ---------- */
function openMedia(item, skipDetail = false) {
  if (!item) return;
  rememberItem(item);
  state.mediaSel = item;
  const box = $('#movie-detail');
  if (!box) return;
  if (box.hidden) {
    const from = document.activeElement;
    state.mediaReturnFocus = from && from !== document.body ? from : null;
  }
  box.hidden = false;

  if ($('#mv-backdrop')) {
    const art = backdropUrl(item, 'w1280');
    $('#mv-backdrop').style.backgroundImage = art ? `url("${art}")` : '';
  }
  const poster = $('#mv-poster');
  if (poster) {
    poster.src = posterUrl(item, 'w500');
    poster.alt = item.title || '';
    poster.onerror = () => {
      const fb = fallbackPoster(item);
      if (fb && poster.src !== fb) poster.src = fb;
    };
  }
  if ($('#mv-kicker')) $('#mv-kicker').textContent = item.type === 'tv' ? 'SERIES' : 'FILM';
  if ($('#mv-title')) $('#mv-title').textContent = item.title || 'Untitled';
  if ($('#mv-meta')) {
    const bits = [];
    if (item.year) bits.push(item.year);
    if (item.seasons) bits.push(`${item.seasons} season${item.seasons > 1 ? 's' : ''}`);
    if (item.runtime) bits.push(`${item.runtime} min`);
    if (item.rating) bits.push(`â˜… ${item.rating}`);
    if (item.votes) bits.push(`${Intl.NumberFormat('en', { notation: 'compact' }).format(item.votes)} votes`);
    $('#mv-meta').textContent = bits.join('  Â·  ');
  }
  const genres = $('#mv-genres');
  if (genres) {
    genres.replaceChildren();
    ((item.genres || []).slice(0, 5)).forEach((id) => {
      const name = genreLabel(id);
      if (name) genres.appendChild(make('span', 'mv-genre', { text: name }));
    });
  }
  if ($('#mv-overview')) $('#mv-overview').textContent = item.overview || 'No synopsis available yet.';
  syncMediaFavButtons();
  renderSimilar(item);
  requestAnimationFrame(() => $('#mv-close')?.focus({ preventScroll: true }));

  if (!skipDetail && window.MouadMovies) {
    MouadMovies.detail(item).then((full) => {
      if (!full || state.mediaSel !== item) return;
      state.mediaSel = Object.assign({}, item, full);
      rememberItem(state.mediaSel);
      persistMediaIndex();
      openMedia(state.mediaSel, true);
    }).catch(() => {});
  }
}
function closeMedia() {
  const box = $('#movie-detail');
  if (box) box.hidden = true;
  state.mediaSel = null;
  const back = state.mediaReturnFocus;
  state.mediaReturnFocus = null;
  if (back && back.isConnected && !back.closest('[hidden]') && back.getBoundingClientRect().width > 0) {
    back.focus({ preventScroll: true });
    back.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }
}
function renderSimilar(item) {
  const row = $('#mv-similar');
  if (!row || !window.MouadMovies) return;
  renderMediaRow(row, MouadMovies.similar(item, 12));
}
/* ---------- in-site stream overlay (films, series, matches) ---------- */
const REMOTE_ORIGIN = 'https://touili-tv-909018.touili-tv-2026.workers.dev';
let streamTimer = 0;
let streamSubTracks = [];
let streamSubActive = -1;
let streamSubCues = null;
let streamSubRequest = 0;
let streamNativeTrack = null;

function remoteBase() {
  return /(^|\.)workers\.dev$/.test(location.hostname) ? location.origin : REMOTE_ORIGIN;
}

function streamEndpoint(link) {
  return `${remoteBase()}/match?u=${encodeURIComponent(link)}`;
}

/* The Worker resolves an ad-free HLS master and proxies its playlists and
   segments, so the player runs in our own <video>+hls.js overlay without any
   third-party player or ad iframe. */
function filmEndpoint(item, season, episode, refresh, source) {
  const q = new URLSearchParams({ tmdb: String(item.id), type: item.type === 'tv' ? 'tv' : 'movie' });
  if (item.type === 'tv') {
    q.set('s', String(Math.max(1, parseInt(season, 10) || 1)));
    q.set('e', String(Math.max(1, parseInt(episode, 10) || 1)));
  }
  if (refresh) q.set('refresh', '1');
  if (source) q.set('source', source);
  else if (filmWantsHevc()) q.set('q', '4k');
  return `${remoteBase()}/film?${q.toString()}`;
}

function filmEmbedEndpoint(item, season, episode) {
  const q = new URLSearchParams({ tmdb: String(item.id), type: item.type === 'tv' ? 'tv' : 'movie' });
  if (item.type === 'tv') {
    q.set('s', String(Math.max(1, parseInt(season, 10) || 1)));
    q.set('e', String(Math.max(1, parseInt(episode, 10) || 1)));
  }
  return `${remoteBase()}/vix/embed?${q.toString()}`;
}

function setStreamLoading(on, text) {
  const box = $('#stream-loading');
  if (!box) return;
  box.hidden = !on;
  const label = box.querySelector('span');
  if (label && text) label.textContent = text;
}

function setStreamFailed(on) {
  const box = $('#stream-loading');
  const btn = $('#stream-retry');
  if (box) box.classList.toggle('is-error', !!on);
  if (btn) btn.hidden = !on;
}

function setStreamQuality(label, codec) {
  const badge = $('#stream-quality');
  if (!badge) return;
  const text = String(label || '').trim();
  badge.hidden = !text;
  badge.textContent = text;
  badge.title = text ? `${text}${codec ? ` Â· ${codec}` : ''} stream` : '';
  badge.classList.toggle('is-4k', /4k|2160/i.test(text));
}

function streamVideo() {
  return $('#stream-video');
}

function streamSubsBox() {
  return $('#stream-subs');
}

function hideStreamSubs() {
  const box = streamSubsBox();
  if (!box) return;
  box.hidden = true;
  box.textContent = '';
}

function clearStreamSubs() {
  streamSubTracks = [];
  streamSubActive = -1;
  streamSubCues = null;
  streamSubRequest += 1;
  hideStreamSubs();
  if (streamNativeTrack) {
    try {
      while (streamNativeTrack.cues && streamNativeTrack.cues.length) {
        streamNativeTrack.removeCue(streamNativeTrack.cues[0]);
      }
      streamNativeTrack.mode = 'disabled';
    } catch (e) { /* ignored */ }
    streamNativeTrack = null;
  }
  const video = streamVideo();
  if (video) {
    try {
      const tracks = video.textTracks || [];
      for (let i = 0; i < tracks.length; i++) tracks[i].mode = 'disabled';
    } catch (e) { /* ignored */ }
    for (const el of Array.from(video.querySelectorAll('track[data-stream-sub]'))) el.remove();
  }
  const btn = $('#stream-cc');
  if (btn) {
    btn.hidden = true;
    btn.classList.remove('on');
    delete btn.dataset.track;
    btn.textContent = 'CC';
    btn.title = 'Subtitles';
  }
}

function vttTime(text) {
  const m = String(text || '').trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (!m) return NaN;
  const h = m[1] ? parseInt(m[1], 10) : 0;
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const ms = m[4] ? parseInt((m[4] + '00').slice(0, 3), 10) : 0;
  return h * 3600 + min * 60 + sec + ms / 1000;
}

/* Android WebView does not reliably render native <track> captions, so the
   overlay draws the cues itself. The same renderer also keeps subtitles
   visible in normal mobile browsers. */
/* Subtitles from OpenSubtitles are served CORS-open but often encoded in
   Windows-1256 (Arabic). The Worker cannot fetch them (Cloudflare bot wall),
   so the device downloads the file and decodes it here before parsing. */
const CP1256_TABLE = [
  8364,1662,8218,402,8222,8230,8224,8225,710,8240,1657,8249,338,1670,1688,1672,
  1711,8216,8217,8220,8221,8226,8211,8212,1705,8482,1681,8250,339,8204,8205,1722,
  160,1548,162,163,164,165,166,167,168,169,1726,171,172,173,174,175,
  176,177,178,179,180,181,182,183,184,185,1563,187,188,189,190,1567,
  1729,1569,1570,1571,1572,1573,1574,1575,1576,1577,1578,1579,1580,1581,1582,1583,
  1584,1585,1586,1587,1588,1589,1590,215,1591,1592,1593,1594,1600,1601,1602,1603,
  224,1604,226,1605,1606,1607,1608,231,232,233,234,235,1609,1610,238,239,1611,
  1612,1613,1614,244,1615,1616,247,1617,249,1618,251,252,8206,8207,1746
];

function decodeSubtitleBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    try { return new TextDecoder('utf-16le').decode(bytes.subarray(2)); } catch (e) { /* fall through */ }
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    try { return new TextDecoder('utf-16be').decode(bytes.subarray(2)); } catch (e) { /* fall through */ }
  }
  const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch (e) { /* not UTF-8: decode Windows-1256 below */ }
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const b = body[i];
    out += b < 128 ? String.fromCharCode(b) : String.fromCodePoint(CP1256_TABLE[b - 128]);
  }
  return out;
}

function parseVtt(text) {
  const cues = [];
  const src = String(text || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const blocks = src.split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const timing = lines[at].split('-->');
    const start = vttTime(timing[0]);
    const end = vttTime(String(timing[1] || '').trim().split(/\s+/)[0]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const body = lines.slice(at + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/\{\\[^}]*\}/g, '')
      .trim();
    if (body) cues.push({ start, end, text: body });
  }
  cues.sort((a, b) => a.start - b.start);
  return cues;
}

function renderStreamSubs() {
  const box = streamSubsBox();
  const video = streamVideo();
  if (!box || !video) return;
  if (streamSubActive < 0 || !streamSubCues || !streamSubCues.length || video.hidden) {
    hideStreamSubs();
    return;
  }
  const t = video.currentTime;
  let cue = null;
  for (let i = 0; i < streamSubCues.length; i++) {
    const c = streamSubCues[i];
    if (t >= c.start && t <= c.end) { cue = c; break; }
    if (c.start > t) break;
  }
  if (!cue) { hideStreamSubs(); return; }
  let span = box.firstElementChild;
  if (!span || span.tagName !== 'SPAN') {
    box.textContent = '';
    span = document.createElement('span');
    box.appendChild(span);
  }
  span.textContent = cue.text;
  box.hidden = false;
}

function attachStreamSubsRenderer() {
  const video = streamVideo();
  if (!video || video.__subsBound) return;
  video.__subsBound = true;
  video.addEventListener('timeupdate', renderStreamSubs);
  video.addEventListener('seeked', renderStreamSubs);
  video.addEventListener('play', renderStreamSubs);
  video.addEventListener('pause', renderStreamSubs);
  installStreamFullscreenSubs();
}

/* When the browser's own fullscreen button puts the <video> alone in the top
   layer, the DOM overlay above it is not painted. Mirror the cues into a real
   TextTrack and switch it on only while the video itself is fullscreen, so
   native captions take over there while the overlay keeps handling windowed
   playback (which is what Android WebView needs). */
function streamNativeSubTrack() {
  const video = streamVideo();
  if (!video || typeof video.addTextTrack !== 'function') return null;
  if (streamNativeTrack && streamNativeTrack.__video === video) return streamNativeTrack;
  try {
    const track = video.addTextTrack('subtitles', 'Mouad TV', 'ar');
    try { track.__video = video; } catch (e) { /* ignored */ }
    track.mode = 'disabled';
    streamNativeTrack = track;
  } catch (e) { streamNativeTrack = null; }
  return streamNativeTrack;
}

function videoIsFullscreen() {
  const video = streamVideo();
  if (!video) return false;
  if (video.webkitDisplayingFullscreen) return true;
  const fs = document.fullscreenElement || document.webkitFullscreenElement;
  return !!fs && fs === video;
}

function mirrorStreamSubCues() {
  const track = streamNativeSubTrack();
  if (!track) return;
  try {
    while (track.cues && track.cues.length) track.removeCue(track.cues[0]);
  } catch (e) { /* ignored */ }
  const active = streamSubActive >= 0 && Array.isArray(streamSubCues) && streamSubCues.length > 0;
  if (!active || typeof window.VTTCue !== 'function') {
    track.mode = 'disabled';
    return;
  }
  const limit = Math.min(streamSubCues.length, 4000);
  for (let i = 0; i < limit; i++) {
    const c = streamSubCues[i];
    try { track.addCue(new VTTCue(c.start, c.end, c.text)); } catch (e) { break; }
  }
  track.mode = videoIsFullscreen() ? 'showing' : 'disabled';
}

function installStreamFullscreenSubs() {
  if (window.__streamFsBound) return;
  window.__streamFsBound = true;
  const sync = () => {
    const track = streamNativeTrack || streamNativeSubTrack();
    const active = streamSubActive >= 0 && Array.isArray(streamSubCues) && streamSubCues.length > 0;
    if (track) track.mode = (active && videoIsFullscreen()) ? 'showing' : 'disabled';
    renderStreamSubs();
  };
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  const video = streamVideo();
  if (video) {
    video.addEventListener('webkitbeginfullscreen', sync);
    video.addEventListener('webkitendfullscreen', sync);
  }
}

/* Fullscreen the whole player shell (bar + video + subtitle overlay) instead of
   the bare video, so the custom overlay stays inside the fullscreen element and
   keeps painting in every browser and in the Android WebView. */
function toggleStreamFullscreen() {
  const shell = document.querySelector('.stream-shell');
  const fs = document.fullscreenElement || document.webkitFullscreenElement;
  if (fs) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) {
      try {
        const p = exit.call(document);
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* ignored */ }
    }
    return;
  }
  if (!shell) return;
  const req = shell.requestFullscreen || shell.webkitRequestFullscreen;
  if (!req) { toast('Full screen is not available here.'); return; }
  try {
    const p = req.call(shell);
    if (p && p.catch) p.catch(() => { toast('Press the video fullscreen button.'); });
  } catch (e) { toast('Press the video fullscreen button.'); }
}

function loadStreamSubCues(index) {
  const track = streamSubTracks[index];
  if (!track) return Promise.resolve(null);
  if (track.cues) return Promise.resolve(track.cues);
  if (track.pending) return track.pending;
  track.pending = fetch(track.url, { cache: 'no-store', mode: 'cors' })
    .then((res) => { if (!res.ok) throw new Error('sub ' + res.status); return res.arrayBuffer(); })
    .then((buffer) => {
      const cues = parseVtt(decodeSubtitleBuffer(buffer));
      if (!cues.length) throw new Error('empty subtitle');
      track.cues = cues;
      track.pending = null;
      return cues;
    })
    .catch((err) => {
      track.pending = null;
      if (!track.failed) toast('Subtitle could not load â€” try another language.');
      track.failed = true;
      throw err;
    });
  return track.pending;
}

function applyStreamSubtitle() {
  const track = streamSubTracks[streamSubActive];
  if (!track) { streamSubCues = null; hideStreamSubs(); mirrorStreamSubCues(); syncStreamCcButton(); return; }
  syncStreamCcButton();
  loadStreamSubCues(streamSubActive).then((cues) => {
    if (streamSubActive < 0 || streamSubTracks[streamSubActive] !== track) return;
    streamSubCues = cues;
    mirrorStreamSubCues();
    renderStreamSubs();
    syncStreamCcButton();
  }).catch(() => {
    if (streamSubTracks[streamSubActive] === track) {
      streamSubActive = -1;
      streamSubCues = null;
      hideStreamSubs();
      mirrorStreamSubCues();
      syncStreamCcButton();
    }
  });
}

/* External subtitle tracks returned by the Worker (the HLS source itself has
   no subtitle renditions). They are fetched once and drawn by the overlay. */
function installStreamSubs(subs) {
  attachStreamSubsRenderer();
  const list = Array.isArray(subs) ? subs.filter((s) => s && s.url) : [];
  if (list.length && streamSubTracks.length === list.length
      && streamSubTracks.every((t, i) => t.url === list[i].url)) {
    syncStreamCcButton();
    renderStreamSubs();
    return;
  }
  clearStreamSubs();
  if (state.streamHls && state.streamHls.subtitleTracks && state.streamHls.subtitleTracks.length) {
    /* The stream carries its own subtitle renditions: keep those. */
    syncStreamCcButton();
    return;
  }
  if (!list.length) { syncStreamCcButton(); return; }
  streamSubTracks = list.map((sub, i) => ({
    label: sub.label || ('Subtitle ' + (i + 1)),
    lang: sub.lang || '',
    url: sub.url,
    cues: null,
    pending: null,
    failed: false
  }));
  const btn = $('#stream-cc');
  if (btn) btn.hidden = false;
  const ar = streamSubTracks.findIndex((t) => /^(ar|ara|arabic)/i.test(t.lang)
    || /(arabic|arabe|Ø¹Ø±Ø¨ÙŠ|Ø§Ù„Ø¹Ø±Ø¨ÙŠØ©)/i.test(t.label));
  if (ar >= 0) {
    streamSubActive = ar;
    applyStreamSubtitle();
  } else {
    syncStreamCcButton();
  }
}

function streamSubCount() {
  const hls = state.streamHls;
  if (hls && hls.subtitleTracks && hls.subtitleTracks.length) return hls.subtitleTracks.length;
  return streamSubTracks.length;
}

function syncStreamCcButton() {
  const btn = $('#stream-cc');
  const hls = state.streamHls;
  if (!btn) return;
  const native = !!(hls && hls.subtitleTracks && hls.subtitleTracks.length);
  const count = native ? hls.subtitleTracks.length : streamSubTracks.length;
  if (!count) {
    btn.hidden = true;
    btn.classList.remove('on');
    delete btn.dataset.track;
    btn.textContent = 'CC';
    btn.title = 'Subtitles';
    return;
  }
  btn.hidden = false;
  const active = native ? (hls.subtitleTrack == null ? -1 : hls.subtitleTrack) : streamSubActive;
  const on = active >= 0;
  let name = '';
  if (on) {
    if (native) {
      const t = hls.subtitleTracks[active];
      name = (t && (t.name || t.lang)) || '';
    } else if (streamSubTracks[active]) {
      name = streamSubTracks[active].label || '';
    }
  }
  btn.classList.toggle('on', on);
  btn.textContent = on ? 'CC On' : 'CC';
  btn.title = on ? ('Subtitles: ' + (name || 'On') + ' (tap to change)') : 'Subtitles';
  if (on) btn.dataset.track = String(active);
  else delete btn.dataset.track;
}

function setStreamSubtitle(index) {
  const hls = state.streamHls;
  const native = !!(hls && hls.subtitleTracks && hls.subtitleTracks.length);
  if (native) {
    hls.subtitleTrack = index;
    hls.subtitleDisplay = index >= 0;
  } else {
    streamSubActive = index;
    if (index < 0) {
      streamSubCues = null;
      hideStreamSubs();
      mirrorStreamSubCues();
    } else {
      applyStreamSubtitle();
    }
  }
  syncStreamCcButton();
}

function cycleStreamSubtitle() {
  const count = streamSubCount();
  if (!count) { toast('No subtitles available for this stream.'); return; }
  const hls = state.streamHls;
  const native = !!(hls && hls.subtitleTracks && hls.subtitleTracks.length);
  const cur = native ? (hls.subtitleTrack == null ? -1 : hls.subtitleTrack) : streamSubActive;
  const next = cur < 0 ? 0 : (cur + 1 >= count ? -1 : cur + 1);
  setStreamSubtitle(next);
  if (next < 0) { toast('Subtitles off'); return; }
  let name = 'Subtitle ' + (next + 1);
  if (native) {
    const t = hls.subtitleTracks[next];
    if (t) name = t.name || t.lang || name;
  } else if (streamSubTracks[next]) {
    name = streamSubTracks[next].label || name;
  }
  toast('Subtitles: ' + name);
}

function setupStreamSubs(item, season, episode) {
  clearStreamSubs();
  const btn = $('#stream-cc');
  // Only show CC button for films/series; match streams rarely have subs.
  if (btn) btn.hidden = !(item && item.id);
}

function stopStreamHls() {
  if (state.streamDash) {
    try { state.streamDash.reset(); } catch (e) { /* ignored */ }
    try { state.streamDash.destroy(); } catch (e) { /* ignored */ }
    state.streamDash = null;
  }
  if (state.streamHls) {
    try { state.streamHls.destroy(); } catch (e) { /* ignored */ }
    state.streamHls = null;
  }
  const video = streamVideo();
  if (!video) return;
  try { video.pause(); } catch (e) { /* ignored */ }
  video.hidden = true;
  video.removeAttribute('src');
  try { video.load(); } catch (e) { /* ignored */ }
}

function setStreamFrame(url, note) {
  const overlay = $('#stream-overlay');
  const frame = $('#stream-iframe');
  if (!overlay || !frame) return;
  overlay.dataset.url = url || '';
  if (note && $('#stream-note')) $('#stream-note').textContent = note;
  if (!url) return;
  stopStreamHls();
  clearTimeout(streamTimer);
  frame.hidden = true;
  setStreamLoading(true, 'Loading playerâ€¦');
  frame.onload = () => {
    if (overlay.hidden) return;
    clearTimeout(streamTimer);
    frame.hidden = false;
    setStreamLoading(false);
  };
  frame.src = url;
  /* Some players never fire load in a WebView; reveal the frame anyway. */
  streamTimer = setTimeout(() => {
    if (overlay.hidden) return;
    frame.hidden = false;
    setStreamLoading(false);
  }, 8000);
}

/* DASH playback for CDN assets that only ship an MPD (mostly HEVC). The
   manifest, signed cookie and segments are replayed by the Worker, so the
   browser never talks to the CDN directly and no ad script is involved. */
function playStreamDash(url, note, subs, onFail) {
  const overlay = $('#stream-overlay');
  const video = streamVideo();
  if (!overlay || !video || !url) return;
  clearTimeout(streamTimer);
  stopStreamHls();
  const frame = $('#stream-iframe');
  if (frame) {
    frame.onload = null;
    frame.hidden = true;
    frame.src = 'about:blank';
  }
  overlay.dataset.url = url;
  if (note && $('#stream-note')) $('#stream-note').textContent = note;
  video.hidden = false;
  video.crossOrigin = 'anonymous';
  setStreamLoading(true, 'Connecting to the streamâ€¦');

  let finished = false;
  const fail = (msg) => setStreamLoading(true, msg || 'Stream unavailable.');
  const fatal = (info, msg) => {
    if (finished) return;
    finished = true;
    fail(msg || 'Stream unavailable.');
    if (onFail) { try { onFail(info || {}); } catch (e) { /* ignored */ } }
  };
  const ready = () => {
    setStreamLoading(false);
    try { video.play().catch(() => { /* user can press play */ }); } catch (e) { /* ignored */ }
  };

  if (!window.dashjs || !dashjs.MediaPlayer) {
    fatal(null, 'Player not supported in this browser.');
    return;
  }
  const player = dashjs.MediaPlayer().create();
  state.streamDash = player;
  const onError = (event) => {
    const detail = String((event && event.error && (event.error.message || event.error.code)) || '')
      + ' ' + String((event && event.event && event.event.id) || '');
    if (/codec|incompatible|hev1|hvc1|not supported|MEDIA_ERR_SRC_NOT_SUPPORTED/i.test(detail)) {
      fatal(event, 'Switching to a compatible streamâ€¦');
      return;
    }
    fatal(event, 'Stream unavailable â€” trying another sourceâ€¦');
  };
  try { player.on(dashjs.MediaPlayer.events.ERROR, onError); } catch (e) { /* ignored */ }
  try { player.on(dashjs.MediaPlayer.events.PLAYBACK_ERROR, onError); } catch (e) { /* ignored */ }
  video.addEventListener('loadedmetadata', () => {
    ready();
    installStreamSubs(subs);
    syncStreamCcButton();
  }, { once: true });
  player.initialize(video, url, true);
  setTimeout(() => {
    if (finished || !overlay || overlay.hidden) return;
    if (video.readyState === 0) fatal(null, 'Stream unavailable â€” trying another sourceâ€¦');
    else { ready(); installStreamSubs(subs); syncStreamCcButton(); }
  }, 25000);
}

/* Native playback through hls.js, so films and matches never load a third
   party player page (and therefore never load its ad scripts). */
function playStreamHls(url, note, subs, onFail) {
  const overlay = $('#stream-overlay');
  const video = streamVideo();
  if (!overlay || !video || !url) return;
  clearTimeout(streamTimer);
  stopStreamHls();
  const frame = $('#stream-iframe');
  if (frame) {
    frame.onload = null;
    frame.hidden = true;
    frame.src = 'about:blank';
  }
  overlay.dataset.url = url;
  if (note && $('#stream-note')) $('#stream-note').textContent = note;
  video.hidden = false;
  video.crossOrigin = 'anonymous';
  setStreamLoading(true, 'Connecting to the streamâ€¦');

  let finished = false;
  const fail = (msg) => {
    setStreamLoading(true, msg || 'Stream unavailable.');
  };
  const fatal = (info, msg) => {
    if (finished) return;
    finished = true;
    fail(msg || 'Stream unavailable.');
    if (onFail) { try { onFail(info || {}); } catch (e) { /* ignored */ } }
  };
  const ready = () => {
    setStreamLoading(false);
    try { video.play().catch(() => { /* user can press play */ }); } catch (e) { /* ignored */ }
  };

  if (window.Hls && Hls.isSupported()) {
    const hls = new Hls(hlsOptions());
    state.streamHls = hls;
    let retries = 0;
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (state.streamItem) {
        if (filmQuality() === 'data' && hls.levels && hls.levels.length) hls.autoLevelCapping = 0;
      } else {
        const q = loadSettings().quality;
        if (q === 'low') hls.autoLevelCapping = 0;
        else if (q === 'medium' && hls.levels && hls.levels.length > 1) hls.autoLevelCapping = 1;
      }
      ready();
      installStreamSubs(subs);
      syncStreamCcButton();
    });
    if (Hls.Events.SUBTITLE_TRACKS_UPDATED) {
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => syncStreamCcButton());
    }
    hls.on(Hls.Events.ERROR, (_e, d) => {
      if (!d.fatal) return;
      const detail = String(d.details || '') + ' ' + String((d.error && d.error.message) || '');
      /* A codec mismatch can never be recovered in-place: the whole level is
         unplayable. Hand it to the caller so it can pick another source. */
      if (/codec|incompatible|hev1|hvc1/i.test(detail)) {
        fatal(d, 'Switching to a compatible streamâ€¦');
        return;
      }
      if (d.type === Hls.ErrorTypes.NETWORK_ERROR && retries < (state.streamItem && /manifest/i.test(detail) ? 0 : 3)) {
        retries += 1;
        setStreamLoading(true, 'Reconnectingâ€¦');
        hls.startLoad();
        return;
      }
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && retries < 2) {
        retries += 1;
        setStreamLoading(true, 'Recovering streamâ€¦');
        hls.recoverMediaError();
        return;
      }
      fatal(d, 'Stream unavailable â€” trying another sourceâ€¦');
    });
    video.addEventListener('loadedmetadata', () => { setStreamLoading(false); installStreamSubs(subs); syncStreamCcButton(); }, { once: true });
    return;
  }

  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = url;
    video.addEventListener('loadedmetadata', () => { ready(); installStreamSubs(subs); syncStreamCcButton(); }, { once: true });
    video.addEventListener('error', () => fatal(null, 'Could not play this stream.'), { once: true });
    return;
  }
  fatal(null, 'Player not supported in this browser.');
}

function openStream(opts) {
  const overlay = $('#stream-overlay');
  const frame = $('#stream-iframe');
  if (!overlay || !frame) return;
  const wasOpen = !overlay.hidden;
  if (!wasOpen) {
    state.streamReturnFocus = document.activeElement && document.activeElement !== document.body
      ? document.activeElement : null;
  }
  state.streamItem = opts.item || null;
  overlay.hidden = false;
  document.body.classList.add('stream-open');
  if ($('#stream-kicker')) $('#stream-kicker').textContent = opts.kicker || 'NOW PLAYING';
  if ($('#stream-title')) $('#stream-title').textContent = opts.title || 'Now playing';
  if ($('#stream-note')) $('#stream-note').textContent = opts.note || 'Press play in the player below.';
  setStreamQuality('', '');
  setStreamFailed(false);
  const epBox = $('#stream-ep');
  const isSeries = !!(opts.item && opts.item.type === 'tv');
  if (epBox) {
    epBox.hidden = !isSeries;
    if (isSeries) {
      const season = Math.max(1, parseInt(opts.season, 10) || 1);
      const episode = Math.max(1, parseInt(opts.episode, 10) || 1);
      if ($('#stream-season')) $('#stream-season').value = season;
      if ($('#stream-episode')) $('#stream-episode').value = episode;
    }
  }
  if ($('#stream-loading')?.querySelector('span') && opts.loadingText) {
    $('#stream-loading').querySelector('span').textContent = opts.loadingText;
  }
  setupStreamSubs(opts.item || null, opts.season, opts.episode);
  if (opts.hls) {
    playStreamHls(opts.hls, opts.note);
  } else if (opts.url) {
    setStreamFrame(opts.url, opts.note);
  } else {
    stopStreamHls();
    clearTimeout(streamTimer);
    frame.hidden = true;
    frame.onload = null;
    frame.src = 'about:blank';
    setStreamLoading(true, opts.loadingText || 'Connectingâ€¦');
  }
  requestAnimationFrame(() => $('#stream-close')?.focus({ preventScroll: true }));
}

function closeStream() {
  const overlay = $('#stream-overlay');
  const frame = $('#stream-iframe');
  if (!overlay || overlay.hidden) return;
  clearTimeout(streamTimer);
  stopStreamHls();
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) { try { exit.call(document); } catch (e) { /* ignored */ } }
  }
  overlay.hidden = true;
  document.body.classList.remove('stream-open');
  if (frame) {
    frame.onload = null;
    frame.hidden = true;
    frame.src = 'about:blank';
  }
  setStreamLoading(true, 'Loading playerâ€¦');
  setStreamQuality('', '');
  state.streamItem = null;
  const back = state.streamReturnFocus;
  state.streamReturnFocus = null;
  if (back && back.isConnected && !back.closest('[hidden]')) {
    try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
}

const FILM_SOURCE_ORDER = ['w7dn', 'h5kq', 'x9pv'];

function nextFilmSource(tried) {
  for (let i = 0; i < FILM_SOURCE_ORDER.length; i++) {
    if (tried.indexOf(FILM_SOURCE_ORDER[i]) < 0) return FILM_SOURCE_ORDER[i];
  }
  return null;
}

/* Abort a film request instead of leaving the player on "Connectingâ€¦" forever
   when the resolver stalls. */
function filmAbort(ms) {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

function filmRelayBase() {
  try {
    const params = new URLSearchParams(location.search);
    const fromQuery = String(params.get('relay') || params.get('film_relay') || '').trim();
    if (/^https?:\/\/[^\s]+$/i.test(fromQuery)) {
      const clean = fromQuery.replace(/\/+$/, '');
      localStorage.setItem('touili_film_relay', clean);
      return clean;
    }
    const raw = localStorage.getItem('touili_film_relay') || '';
    return /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : '';
  } catch (e) { return ''; }
}

/* The Vidprime API throttles Cloudflare's shared Worker egress (HTTP 429) but
   not a normal host. Inside the APK the local server calls the API and injects
   the key; the Worker then only probes the CDN and returns the already-proxied
   HLS URL, exactly like /film does on the website. A browser can point
   `localStorage.touili_film_relay` at an external relay for the same flow. */
function localFilmResolve(item, season, episode, source, apiBase) {
  const path = item.type === 'tv'
    ? `tv/${item.id}/${Math.max(1, parseInt(season, 10) || 1)}/${Math.max(1, parseInt(episode, 10) || 1)}`
    : `movie/${item.id}`;
  const wanted = source || (filmWantsHevc() ? 'h5kq' : 'w7dn');
  const prefix = apiBase ? String(apiBase).replace(/\/+$/, '') : '';
  return fetch(`${prefix}/vp?path=${encodeURIComponent(path)}&source=${encodeURIComponent(wanted)}`, { cache: 'no-store', signal: filmAbort(20000) })
    .then((res) => res.json())
    .then((json) => {
      if (!json || json.result === false) {
        const message = String((json && json.message) || 'no source');
        const err = new Error(message);
        err.source = wanted;
        if (/too many|rate|429/i.test(message)) err.status = 429;
        throw err;
      }
      const stream = Array.isArray(json.sources) ? json.sources[0] : null;
      if (!stream || !stream.url) {
        const err = new Error('no source');
        err.source = wanted;
        throw err;
      }
      const q = new URLSearchParams({
        tmdb: String(item.id),
        type: item.type === 'tv' ? 'tv' : 'movie',
        source: wanted,
        u: stream.url,
        title: String(json.title || item.title || '')
      });
      if (item.type === 'tv') {
        q.set('s', String(Math.max(1, parseInt(season, 10) || 1)));
        q.set('e', String(Math.max(1, parseInt(episode, 10) || 1)));
      }
      if (json.imdb_id) q.set('imdb', String(json.imdb_id));
      if (Array.isArray(stream.tracks) && stream.tracks.length) {
        try { q.set('tracks', btoa(unescape(encodeURIComponent(JSON.stringify(stream.tracks))))); }
        catch (e) { /* optional */ }
      }
      return fetch(`${remoteBase()}/film/resolve?${q.toString()}`, { cache: 'no-store', signal: filmAbort(22000) })
        .then((res) => res.json());
    });
}

function filmResolveJson(item, season, episode, attempt, source) {
  if (window.TOUILI_APP) return localFilmResolve(item, season, episode, source);
  const worker = () => fetch(filmEndpoint(item, season, episode, attempt > 0, source), { cache: 'no-store', signal: filmAbort(18000) })
    .then(async (res) => {
      let json = null;
      try { json = await res.json(); } catch (e) { json = null; }
      const limited = res.status === 429 || (json && (json.rateLimited || /too many|rate/i.test(String(json.error || ''))));
      if (limited) {
        const err = new Error('too many requests');
        err.status = 429;
        err.source = source;
        throw err;
      }
      if (!res.ok) {
        const err = new Error((json && json.error) ? String(json.error) : ('server ' + res.status));
        err.status = res.status;
        err.source = source;
        throw err;
      }
      return json;
    });
  const localHost = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(location.hostname) || location.protocol === 'file:';
  const sameOrigin = (location.protocol === 'http:' || location.protocol === 'https:') ? location.origin : '';
  const relays = [];
  const configured = filmRelayBase();
  if (configured) relays.push(configured);
  // Local relay (film-relay/app.js) — fixes site playback when Cloudflare egress is rate-limited.
  if (localHost) ['http://127.0.0.1:8787', 'http://localhost:8787'].forEach((u) => { if (relays.indexOf(u) < 0) relays.push(u); });
  // Same-origin relay (public tunnel / self-hosted server that exposes /vp).
  // Workers/Pages hosts only serve static assets, so skip the pointless 404.
  const staticHost = /\.(workers\.dev|pages\.dev|github\.io)$/i.test(location.hostname);
  if (sameOrigin && !staticHost && relays.indexOf(sameOrigin) < 0) relays.push(sameOrigin);
  // Public relay fallback can be passed via ?relay=https://... (stored in localStorage).
  const tryRelays = (i) => {
    if (i >= relays.length) return worker();
    return localFilmResolve(item, season, episode, source, relays[i]).catch((err) => {
      if (err && err.status === 429) return tryRelays(i + 1).catch(() => { throw err; });
      return tryRelays(i + 1).catch(() => worker());
    });
  };
  // Prefer relay first on normal site loads. Vidprime frequently rate-limits Cloudflare Worker egress.
  if (configured || localHost || sameOrigin) return tryRelays(0).catch(() => worker());
  return worker().catch((err) => {
    if (err && (err.status === 429 || /too many|rate|blocked/i.test(String(err.message || '')))) return tryRelays(0);
    throw err;
  });
}

function loadFilmStream(item, season, episode, attempt, source, tried) {
  if (!item || !item.id) {
    toast('This title is missing its player id.');
    return;
  }
  attempt = Math.max(0, parseInt(attempt, 10) || 0);
  tried = Array.isArray(tried) ? tried.slice() : [];
  if (source && tried.indexOf(source) < 0) tried.push(source);

  const unavailable = (err) => {
    const limited = /too many|429|rate[-\s]?limit|busy/i.test(String((err && err.message) || ''));
    setStreamLoading(true, limited
      ? 'The stream provider is busy. Please try again in a minute.'
      : 'Stream unavailable right now. Please try again.');
    if ($('#stream-note')) $('#stream-note').textContent = limited
      ? 'The stream provider is rate-limiting requests right now. Try again shortly.'
      : 'This title could not be resolved. Try again in a moment.';
    setStreamFailed(true);
  };
  const retry = (err, codecFail) => {
    const overlay = $('#stream-overlay');
    if (!overlay || overlay.hidden || state.streamItem !== item) return;
    if (err && err.status === 429) { unavailable(err); return; }
    const next = nextFilmSource(tried);
    if (!next || attempt >= FILM_SOURCE_ORDER.length) { unavailable(err); return; }
    tried.push(next);
    setStreamLoading(true, codecFail ? 'Loading a compatible streamâ€¦' : 'Trying another sourceâ€¦');
    setTimeout(() => loadFilmStream(item, season, episode, attempt + 1, next, tried), codecFail ? 250 : 700);
  };

  if (!attempt) setStreamLoading(true, 'Finding a streamâ€¦');
  setStreamFailed(false);
  filmResolveJson(item, season, episode, attempt, source)
    .then((json) => {
      const overlay = $('#stream-overlay');
      if (!overlay || overlay.hidden || state.streamItem !== item) return;
      if (!json || !json.ok || (!json.hls && !json.dash)) {
        const err = new Error(String((json && json.error) || 'No stream'));
        if (/429|too many/i.test(err.message)) err.status = 429;
        throw err;
      }
      const used = String(json.source || source || '').trim();
      if (used && tried.indexOf(used) < 0) tried.push(used);
      const hasSubs = Array.isArray(json.subs) && json.subs.length > 0;
      const qLabel = String(json.quality || '').trim();
      setStreamQuality(qLabel, String(json.codec || '').trim());
      const qNote = qLabel ? ` in ${qLabel}${json.codec ? ` ${json.codec}` : ''}` : '';
      const note = item.type === 'tv'
        ? `Season ${season} Â· Episode ${episode} â€” streaming ad-free${qNote}${hasSubs ? ' Â· subtitles available' : ''}.`
        : `Streaming ad-free${qNote}${hasSubs ? ' Â· subtitles available' : ''}.`;
      const onFail = (info) => {
        const detail = String((info && (info.details || (info.error && info.error.message))) || '');
        retry(null, /codec|incompatible|hev1|hvc1/i.test(detail));
      };
      if (json.dash) playStreamDash(json.dash, note, json.subs, onFail);
      else playStreamHls(json.hls, note, json.subs, onFail);
    })
    .catch((err) => {
      if (err && err.source && tried.indexOf(err.source) < 0) tried.push(err.source);
      retry(err, false);
    });
}

function playMedia(item) {
  if (!item) return;
  addContinue(item);
  openStream({
    item,
    season: 1,
    episode: 1,
    title: item.title || 'Now playing',
    kicker: item.type === 'tv' ? 'SERIES' : 'FILM',
    note: item.type === 'tv'
      ? 'Season 1 Â· Episode 1 â€” loading the playerâ€¦'
      : 'Starting the filmâ€¦',
    loadingText: 'Connecting to the playerâ€¦'
  });
  loadFilmStream(item, 1, 1);
}

function goStreamEpisode() {
  const item = state.streamItem;
  if (!item || item.type !== 'tv') return;
  const season = Math.max(1, parseInt($('#stream-season') && $('#stream-season').value, 10) || 1);
  const episode = Math.max(1, parseInt($('#stream-episode') && $('#stream-episode').value, 10) || 1);
  if ($('#stream-season')) $('#stream-season').value = season;
  if ($('#stream-episode')) $('#stream-episode').value = episode;
  stopStreamHls();
  clearTimeout(streamTimer);
  const frame = $('#stream-iframe');
  if (frame) {
    frame.onload = null;
    frame.hidden = true;
    frame.src = 'about:blank';
  }
  if ($('#stream-note')) $('#stream-note').textContent = `Season ${season} Â· Episode ${episode} â€” loadingâ€¦`;
  setStreamLoading(true, `Loading S${season}E${episode}â€¦`);
  loadFilmStream(item, season, episode);
}

function retryFilmStream() {
  const item = state.streamItem;
  if (!item) return;
  const season = Math.max(1, parseInt(($('#stream-season') || {}).value, 10) || 1);
  const episode = Math.max(1, parseInt(($('#stream-episode') || {}).value, 10) || 1);
  setStreamFailed(false);
  setStreamLoading(true, 'Finding a streamâ€¦');
  loadFilmStream(item, season, episode, 0, null, []);
}

function playMatch(m) {
  if (!m) return;
  const title = `${teamName(m, 0)} Ã— ${teamName(m, 1)}`;
  const link = m.link || '';
  if (!link) {
    toast('No stream is linked to this match yet â€” choose a beIN channel.');
    openBeinChannels();
    return;
  }
  openStream({
    title,
    kicker: m.status === 'live' ? 'LIVE MATCH' : 'MATCH',
    note: 'Connecting to the live streamâ€¦',
    loadingText: 'Connecting to live streamâ€¦'
  });
  fetch(streamEndpoint(link), { cache: 'no-store' })
    .then((res) => res.json())
    .then((json) => {
      if (!json || (!json.hls && !json.play)) throw new Error('No player');
      const overlay = $('#stream-overlay');
      if (!overlay || overlay.hidden) return;
      if (json.hls) {
        playStreamHls(json.hls, 'Live match â€” ad-free stream.');
      } else {
        setStreamFrame(json.play, 'Live match player â€” press play if needed.');
      }
    })
    .catch(() => {
      const overlay = $('#stream-overlay');
      if (!overlay || overlay.hidden) return;
      setStreamLoading(true, 'This stream is unavailable right now. Try a beIN channel.');
      if ($('#stream-note')) $('#stream-note').textContent = 'Stream unavailable â€” use a beIN channel instead.';
      toast('Live player unavailable â€” choose a beIN channel.');
    });
}

/* ---------- settings ---------- */
function renderSettings() {
  const s = loadSettings();
  if ($('#set-quality')) $('#set-quality').value = s.quality || 'auto';
  if ($('#set-film-quality')) $('#set-film-quality').value = filmQuality();
  if ($('#set-lang')) $('#set-lang').value = s.lang || 'en';
  if ($('#set-theme')) $('#set-theme').value = s.theme || 'violet';
  const c = navigator.connection || {};
  if ($('#net-type')) $('#net-type').textContent = c.effectiveType || 'unknown';
  if ($('#net-online')) $('#net-online').textContent = navigator.onLine ? 'Online' : 'Offline';
}
function bindSettings() {
  $('#set-quality')?.addEventListener('change', (e) => {
    saveSettings({ quality: e.target.value });
    if (state.current && $('#player-video')) tune(state.current, true);
    toast('Streaming quality saved');
  });
  $('#set-film-quality')?.addEventListener('change', (e) => {
    const val = e.target.value;
    saveSettings({ filmQuality: val });
    toast(val === '4k'
      ? (hevcPlayable() ? '4K enabled â€” HEVC 2160p' : '4K enabled â€” falls back to 1080p if unsupported')
      : 'Film quality saved');
    if (state.streamItem) {
      const item = state.streamItem;
      const season = Math.max(1, parseInt($('#stream-season')?.value, 10) || 1);
      const episode = Math.max(1, parseInt($('#stream-episode')?.value, 10) || 1);
      stopStreamHls();
      loadFilmStream(item, season, episode);
    }
  });
  $('#set-lang')?.addEventListener('change', (e) => {
    saveSettings({ lang: e.target.value });
    document.documentElement.lang = e.target.value;
    toast('Language saved');
  });
  $('#set-theme')?.addEventListener('change', (e) => {
    saveSettings({ theme: e.target.value });
    document.body.classList.toggle('calm', e.target.value === 'dark');
    toast('Appearance updated');
  });
  $('#reset-settings')?.addEventListener('click', () => {
    [FAV_KEY, RECENT_KEY, SET_KEY, MEDIA_FAV_KEY, MEDIA_CONTINUE_KEY, MEDIA_STORE_KEY, 'mouad.catalog.v2'].forEach((k) => {
      try { localStorage.removeItem(k); } catch (e) { /* ignored */ }
    });
    state.favorites = [];
    state.recent = [];
    state.mediaFav = [];
    state.continue = [];
    document.body.classList.remove('calm');
    document.documentElement.lang = 'en';
    renderSettings();
    renderCurrent();
    toast('App reset');
  });
}

/* ---------- player ---------- */
function showStageError(msg) {
  const box = $('#stage-error');
  if (!box) return;
  const span = box.querySelector('span');
  if (span) span.textContent = msg;
  else box.textContent = msg;
  box.hidden = false;
}
function attachHls(video, url, errorBox) {
  const fail = (msg) => {
    if (fallbackToWorking(msg)) return;
    setLoading(false);
    if (errorBox) { showStageError(msg); }
  };
  if (!url) { fail('No stream is linked to this channel.'); return null; }
  if (/\.ts(?:\?|$)/i.test(url)) {
    setLoading(true);
    video.src = url;
    video.addEventListener('loadedmetadata', () => ensureAudio(), { once: true });
    video.addEventListener('error', () => fail('Could not play this stream'), { once: true });
    return null;
  }
  if (window.Hls && Hls.isSupported()) {
    const hls = new Hls(hlsOptions());
    let retries = 0;
    setLoading(true, 'Loading streamâ€¦');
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
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        if (hls.audioTracks && hls.audioTracks.length && hls.audioTrack < 0) hls.audioTrack = 0;
        ensureAudio();
      });
    }
    const app = !!window.TOUILI_APP;
    hls.on(Hls.Events.ERROR, (_e, d) => {
      if (!d.fatal) return;
      const status = d.response && d.response.status;
      if (status && [403, 404, 451, 456, 458].indexOf(status) >= 0) {
        fail(`Channel unavailable (${status}) â€” the provider line is offline`);
        return;
      }
      if (status && [502, 520].indexOf(status) >= 0) {
        if (retries < (app ? 2 : 0)) {
          retries += 1;
          setLoading(true, 'Reconnectingâ€¦');
          hls.startLoad();
          playWhenReady(video);
        } else fail(`Channel unavailable (${status}) â€” switching to a working stream`);
        return;
      }
      if (d.details === 'bufferAppendError') {
        if (retries < (app ? 6 : 4)) {
          retries += 1;
          setLoading(true, 'Recovering streamâ€¦');
          if (typeof hls.flushBuffer === 'function') hls.flushBuffer();
          hls.startLoad();
          playWhenReady(video);
        } else fail('Could not play this stream: channel data error');
        return;
      }
      if (d.type === Hls.ErrorTypes.NETWORK_ERROR && retries < (app ? 5 : 3)) {
        retries += 1;
        setLoading(true, 'Reconnectingâ€¦');
        hls.startLoad();
        playWhenReady(video);
      } else if (d.type === Hls.ErrorTypes.MEDIA_ERROR && retries < (app ? 4 : 3)) {
        retries += 1;
        setLoading(true, 'Recovering streamâ€¦');
        hls.recoverMediaError();
        playWhenReady(video);
      } else fail(`Could not play this stream: ${d.details || 'network error'}`);
    });
    return hls;
  }
  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    setLoading(true);
    video.src = url;
    video.addEventListener('loadedmetadata', () => ensureAudio(), { once: true });
    return null;
  }
  fail('Player not supported in this browser.');
  return null;
}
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
  try { v.load(); } catch (e) { /* ignored */ }
}
function tune(id, silent = false, isFallback = false) {
  const ch = chById(id);
  if (!ch) return;
  stopPlayback();
  if (!isFallback) state.fallbackCount = 0;
  state.current = id;
  const p = currentProgram(id) || ((state.guide && state.guide.schedule[id]) || [])[0];

  if ($('#player-logo')) $('#player-logo').textContent = ch.logo;
  if ($('#player-channel')) $('#player-channel').textContent = ch.name;
  if ($('#player-program')) $('#player-program').textContent = p ? `${p.title} Â· ${fmt(p.start)}â€“${fmt(p.end)}` : 'Live stream';
  if ($('#stage-error')) $('#stage-error').hidden = true;

  const video = $('#player-video');
  if (video) {
    state.userMuted = false;
    ensureAudio(true);
    if ($('#ctrl-play')) $('#ctrl-play').textContent = 'â¸';
    const src = streamFor(id);
    const url = appSafeUrl(ch, workingUrlFor(ch) || (src && src.url));
    if (url && url !== (src && src.url) && !isFallback) toast('Switched to a working backup stream');
    const probe = ch.embedded ? Promise.resolve(false) : prepareStream(url || '');
    probe.then((raw) => {
      if (state.current !== id) return;
      setLoading(true, raw ? 'Starting streamâ€¦' : 'Loading streamâ€¦');
      if (raw && url) {
        video.src = url;
        video.addEventListener('loadedmetadata', () => ensureAudio(), { once: true });
        video.addEventListener('error', () => {
          if (state.current === id && (state.fallbackCount || 0) < 3) {
            fallbackToWorking('This channel is offline â€” switching to a working stream');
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
  if (!state.current || !streamFor(state.current)) { toast('Choose a channel first'); return; }
  if (v.paused) {
    setLoading(true, 'Loading streamâ€¦');
    ensureAudio();
    v.play().catch(() => { setLoading(false); toast('Could not start playback'); });
  } else v.pause();
  if ($('#ctrl-play')) $('#ctrl-play').textContent = v.paused ? 'â–¶' : 'â¸';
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
  toast($('#player-video').muted ? 'Sound muted' : 'Sound on');
}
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
  if (!b) return;
  b.classList.toggle('on');
  toast(b.classList.contains('on') ? 'Subtitles on' : 'Subtitles off');
}
function setStageMode(mode) {
  state.stageMode = mode === 'full' ? 'full' : 'split';
  const full = state.stageMode === 'full';
  document.body.classList.toggle('stage-full', full);
  document.body.classList.toggle('stage-split', !full);
  const btn = $('#ctrl-full');
  if (btn) {
    btn.textContent = full ? 'â¤¡' : 'â›¶';
    btn.title = full ? 'Exit full screen (OK)' : 'Full screen';
  }
  const hint = $('#stage-hint');
  if (hint) hint.hidden = !full;
  const v = $('#player-video');
  if (v) v.tabIndex = full ? 0 : -1;
  if (full) {
    const stage = $('.player-stage');
    if (stage && stage.requestFullscreen && !document.fullscreenElement) {
      stage.requestFullscreen().catch(() => { /* CSS fallback */ });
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

/* ---------- player queue ---------- */
function renderQueue() {
  const list = $('#player-queue');
  if (!list) return;
  list.replaceChildren();
  let items = beinChannels();
  if (state.quickQuality !== 'all') items = items.filter((c) => beinQuality(c) === state.quickQuality);
  const shown = items.slice(0, 48);
  if ($('#quick-count')) $('#quick-count').textContent = `${items.length} channels`;
  if (!shown.length) {
    list.appendChild(emptyState('No beIN channels. Load provider code 078030 or 062888.'));
    return;
  }
  shown.forEach((ch) => {
    const b = make('button', 'quick-item', { dataset: { ch: ch.id }, nav: true });
    b.type = 'button';
    b.appendChild(logoNode(ch));
    const body = make('div');
    body.appendChild(make('b', null, { text: ch.name }));
    body.appendChild(make('small', null, { text: `${beinQuality(ch)} Â· Live stream` }));
    b.appendChild(body);
    b.appendChild(make('span', 'q-badge', { text: beinQuality(ch) }));
    b.classList.toggle('active', state.current === ch.id);
    list.appendChild(b);
  });
  $$('.quick-filter').forEach((el) => el.classList.toggle('active', el.dataset.q === state.quickQuality));
}
function buildChips() { if (state.view === 'channels') renderCatRail(); }
function renderGuide() { /* no separate EPG screen */ }

/* ---------- navigation ---------- */
function navItems() {
  const modal = $('#movie-detail');
  const detail = $('#match-detail');
  const intro = $('#intro');
  const scope = (modal && !modal.hidden) ? modal
    : (detail && !detail.hidden) ? detail
      : (intro && !intro.hidden) ? intro
        : $('#app-shell');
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
  if (view === 'guide') return 'channels';
  if (view === 'sources') return 'about';
  return VIEW_TITLES[view] ? view : 'home';
}
function showView(view) {
  const v = canonical(view);
  state.view = v;
  $$('.screen').forEach((s) => { s.hidden = s.id !== `screen-${v}`; });
  $$('.side-item').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  if ($('#crumb') && VIEW_TITLES[v]) {
    $('#crumb').textContent = VIEW_TITLES[v][0];
    $('#crumb-sub').textContent = VIEW_TITLES[v][1];
  }
  renderCurrent();
  requestAnimationFrame(() => {
    if (v === 'search') {
      $('#search-input')?.focus({ preventScroll: true });
      return;
    }
    const side = $(`.side-item[data-view="${v}"]`);
    if (side) side.focus({ preventScroll: true });
    else navItems()[0]?.focus({ preventScroll: true });
  });
}
function renderCurrent() {
  if (state.view === 'home') renderHome();
  else if (state.view === 'discover') renderDiscover();
  else if (state.view === 'movies') renderMovies();
  else if (state.view === 'tv') renderTV();
  else if (state.view === 'anime') renderAnime();
  else if (state.view === 'mylist') renderMyList();
  else if (state.view === 'channels') renderChannels();
  else if (state.view === 'favorites') renderFavorites();
  else if (state.view === 'recent') renderRecent();
  else if (state.view === 'matches') { renderMatches(); loadMatches(); }
  else if (state.view === 'search') renderSearch();
  else if (state.view === 'xtream') xtRender();
  else if (state.view === 'player' && !state.current && $('#stage-error')) {
    showStageError('Choose a channel from Live TV to start watching.');
  }
  else if (state.view === 'settings') renderSettings();
  else if (state.view === 'about' && $('#about-channels')) $('#about-channels').textContent = allChannels().length;
}

function onKeyDown(e) {
  const intro = $('#intro');
  const introOpen = !!intro && !intro.hidden;
  const stream = $('#stream-overlay');
  const streamOpen = !!stream && !stream.hidden;
  const modal = $('#movie-detail');
  const modalOpen = !!modal && !modal.hidden;
  const native = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
  const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

  if (e.key === 'Escape') {
    e.preventDefault();
    if (streamOpen) { closeStream(); return; }
    if (modalOpen) { closeMedia(); return; }
    const detail = $('#match-detail');
    if (detail && !detail.hidden) { closeMatchDetail(); showView('matches'); return; }
    if (introOpen) { xtHideIntro(); return; }
    if (state.view === 'player' && state.stageMode === 'full') { setStageMode('split'); return; }
    if (native) e.target.blur();
    showView('home');
    return;
  }
  if (streamOpen && e.key === 'Enter' && e.target.closest && e.target.closest('.stream-ep')) {
    e.preventDefault();
    goStreamEpisode();
    return;
  }
  if ((introOpen || modalOpen) && arrows.includes(e.key)) {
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
    const el = e.target;
    if (el.dataset.fav) toggleFav(el.dataset.fav);
    else if (el.dataset.ch) tune(el.dataset.ch);
    else if (el.dataset.match) openMatchDetail(el.dataset.match);
    else if (el.dataset.mday) { state.matchesDay = el.dataset.mday; renderMatches(); loadMatches(state.matchesDay); }
    else if (el.dataset.media) { const item = itemByKey(el.dataset.media); if (item) openMedia(item); }
    else if (el.dataset.view) showView(el.dataset.view);
    else if (el.dataset.cat) { state.activeCat = el.dataset.cat; showView('channels'); }
    else if (el.dataset.heroPlay != null) heroPlay();
    else if (el.dataset.heroInfo != null) heroInfo();
    return;
  }
  if (introOpen || modalOpen) return;
  if (e.key === 'r' || e.key === 'R') {
    e.preventDefault();
    if (state.current) { tune(state.current, true); toast('Reloading stream'); }
    return;
  }
  const keys = {
    h: 'home', d: 'discover', b: 'movies', t: 'tv', a: 'anime', l: 'player',
    c: 'channels', g: 'matches', y: 'mylist', s: 'search', x: 'xtream'
  };
  const k = String(e.key || '').toLowerCase();
  if (keys[k]) showView(keys[k]);
}
function onDocumentClick(e) {
  if (e.target.closest('#stream-retry')) { retryFilmStream(); return; }
  if (e.target.closest('[data-stream-cc]')) { cycleStreamSubtitle(); return; }
  if (e.target.closest('[data-stream-full]')) { toggleStreamFullscreen(); return; }
  if (e.target.closest('[data-stream-close]')) { closeStream(); return; }
  if (e.target.closest('[data-stream-go]')) { goStreamEpisode(); return; }
  if (e.target.closest('[data-md-watch]')) {
    const data = matchesFor(state.matchesDay);
    const selected = data && (data.matches || []).find((x) => x.id === state.matchSel);
    if (selected) playMatch(selected);
    return;
  }
  if (e.target.id === 'match-detail') { closeMatchDetail(); return; }
  if (e.target.id === 'movie-detail') { closeMedia(); return; }
  if (e.target.closest('[data-mv-close]')) { closeMedia(); return; }
  if (e.target.closest('[data-mv-play]')) { playMedia(state.mediaSel); return; }
  if (e.target.closest('[data-mv-list]')) { toggleMediaFav(state.mediaSel); return; }
  if (e.target.closest('[data-match-close]')) { closeMatchDetail(); return; }
  if (e.target.closest('[data-md-bein]')) { openBeinChannels(); return; }
  if (e.target.closest('[data-clear-continue]')) { removeContinue(); return; }
  if (e.target.closest('[data-hero-play]')) { heroPlay(); return; }
  if (e.target.closest('[data-hero-info]')) { heroInfo(); return; }
  const dot = e.target.closest('[data-hero-dot]');
  if (dot) { state.heroSlide = Number(dot.dataset.heroDot) || 0; renderHero(); return; }
  if (e.target.closest('[data-fav]')) { toggleFav(e.target.closest('[data-fav]').dataset.fav); return; }
  const mday = e.target.closest('[data-mday]');
  if (mday) { state.matchesDay = mday.dataset.mday; renderMatches(); loadMatches(state.matchesDay); return; }
  const match = e.target.closest('[data-match]');
  if (match) { openMatchDetail(match.dataset.match); return; }
  const mediaEl = e.target.closest('[data-media]');
  if (mediaEl) { const item = itemByKey(mediaEl.dataset.media); if (item) openMedia(item); return; }
  const dtype = e.target.closest('[data-dtype]');
  if (dtype) {
    state.discoverType = dtype.dataset.dtype || 'all';
    state.filters.discover = 'all';
    renderCatalog('discover');
    return;
  }
  const genre = e.target.closest('[data-genre]');
  if (genre) {
    state.filters[genre.dataset.kind] = genre.dataset.genre;
    renderCatalog(genre.dataset.kind);
    return;
  }
  const cat = e.target.closest('[data-cat]');
  if (cat) { state.activeCat = cat.dataset.cat; showView('channels'); return; }
  const view = e.target.closest('[data-view]');
  if (view) { showView(view.dataset.view); return; }
  const ch = e.target.closest('[data-ch]');
  if (ch) { closeMatchDetail(); tune(ch.dataset.ch); return; }
}

/* ---------- clock ---------- */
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
    if (['home', 'channels', 'favorites', 'recent', 'search'].includes(state.view)) renderCurrent();
  }
  if (!document.hidden && (state.view === 'matches' || matchesFor(state.matchesDay))) loadMatches(state.matchesDay);
}

/* ---------- boot ---------- */
function init() {
  state.guide = buildGuideData(state.now);
  state.favorites = loadArray(FAV_KEY);
  state.recent = loadArray(RECENT_KEY);
  state.mediaIndex = loadStore(MEDIA_STORE_KEY);
  loadMediaFav();
  loadContinue();
  const s = loadSettings();
  document.documentElement.lang = s.lang || 'en';
  document.body.classList.toggle('calm', s.theme === 'dark');

  xtInit();
  updateLiveCount();
  buildHeroSlides();
  renderQueue();
  renderHome();
  renderChannels();
  renderFavorites();
  renderRecent();
  renderMyList();
  renderSettings();
  updateClock();
  bindSettings();

  $('#btn-search')?.addEventListener('click', () => showView('search'));
  $('#btn-refresh')?.addEventListener('click', () => {
    if (state.view === 'matches') { loadMatches(state.matchesDay, true); toast('Refreshing fixtures'); }
    else if (XT.base && XT.user) xtConnect(true);
    else { renderCurrent(); toast('Channels refreshed'); }
  });
  $('#btn-settings')?.addEventListener('click', () => showView('settings'));
  $('#clear-recent')?.addEventListener('click', () => {
    state.recent = []; saveArray(RECENT_KEY, []); renderRecent(); toast('History cleared');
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
    if (state.current) { tune(state.current, true); toast('Reloading stream'); }
  });
  $('#ctrl-full')?.addEventListener('click', toggleFullscreen);
  $$('.quick-filter').forEach((b) => b.addEventListener('click', () => {
    state.quickQuality = b.dataset.q || 'all';
    renderQueue();
  }));
  $('#player-video')?.addEventListener('click', () => { if (state.stageMode === 'full') setStageMode('split'); });
  $('#stage-hint')?.addEventListener('click', () => setStageMode('split'));
  $('#player-video')?.addEventListener('play', () => { ensureAudio(); if ($('#ctrl-play')) $('#ctrl-play').textContent = 'â¸'; });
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
  $('#player-video')?.addEventListener('waiting', () => setLoading(true, 'Loading streamâ€¦'));
  $('#player-video')?.addEventListener('pause', () => { if ($('#ctrl-play')) $('#ctrl-play').textContent = 'â–¶'; });
  $('#player-video')?.addEventListener('error', () => {
    const v = $('#player-video');
    if (!v || (!v.getAttribute('src') && !v.currentSrc)) return;
    setLoading(false);
    showStageError('Could not play this stream Â· try another channel.');
  });

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('pointerdown', unlockAudio, true);
  document.addEventListener('keydown', unlockAudio, true);
  window.addEventListener('resize', () => { if (state.view === 'channels') renderChannels(); });

  /* No autoplay on launch: the user chooses content themselves. */
  stopPlayback();
  state.userMuted = false;
  ensureAudio(true);
  if ($('#ctrl-play')) $('#ctrl-play').textContent = 'â–¶';
  if ($('#stage-error')) $('#stage-error').hidden = true;
  showView('home');
  setTimeout(() => loadMatches('today'), 2200);
  setTimeout(() => loadMatches('tomorrow'), 5000);
  setInterval(rotateHero, 8000);
  setInterval(onTick, 30000);
  setTimeout(() => $('#loading-screen')?.classList.add('done'), 900);
  requestAnimationFrame(() => $('.side-item')?.focus({ preventScroll: true }));

  if (window.MouadMovies) {
    MouadMovies.load().then(() => {
      buildHeroSlides();
      if (['home', 'discover', 'movies', 'tv', 'anime', 'mylist', 'search'].includes(state.view)) renderCurrent();
    }).catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', init);

