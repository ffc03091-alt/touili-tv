/* ============================================================
   Mouad TV / movies.js
   Catalogue, search and detail helpers for the film/series space.
   The catalogue is based on the same TMDB data used by vivarium.st.
   Metadata is proxied by the Cloudflare Worker (/mv) so it works
   on the public site, GitHub Pages and inside the Android TV APK.
   ============================================================ */

(function () {
  const REMOTE_API = 'https://touili-tv-909018.touili-tv-2026.workers.dev/mv';
  const IMAGE_BASE = 'https://jqy7jp5dms.itsmeowenthankyouforyourservice.online/img';
  const FALLBACK_IMAGE_BASE = 'https://image.tmdb.org/t/p';
  const CACHE_KEY = 'mouad.catalog.v2';
  const CACHE_TTL = 6 * 60 * 60 * 1000;

  const SECTIONS = {
    trendingMovies: 'trending/movie/week',
    popularMovies: 'movie/popular',
    topMovies: 'movie/top_rated',
    nowPlaying: 'movie/now_playing',
    popularTV: 'tv/popular',
    topTV: 'tv/top_rated',
    trendingTV: 'trending/tv/week',
    animeTV: 'discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc',
    animeMovies: 'discover/movie?with_genres=16&sort_by=popularity.desc'
  };

  let catalog = (window.MOUAD_CATALOG && typeof window.MOUAD_CATALOG === 'object')
    ? window.MOUAD_CATALOG
    : { genres: {}, lists: {} };
  let loading = null;
  let loaded = false;
  let searchCache = {};

  function apiBase() {
    return /(^|\.)workers\.dev$/i.test(location.hostname) ? '/mv' : REMOTE_API;
  }

  function image(path, size = 'w500') {
    if (!path) return '';
    if (/^https?:/i.test(path)) return path;
    return `${IMAGE_BASE}/${size}${path}`;
  }

  function fallbackImage(path, size = 'w500') {
    if (!path || /^https?:/i.test(path)) return '';
    return `${FALLBACK_IMAGE_BASE}/${size}${path}`;
  }

  function yearOf(item) {
    const d = item.release_date || item.first_air_date || '';
    return d ? String(d).slice(0, 4) : '';
  }

  function normalize(item, forcedType) {
    if (!item || item.adult) return null;
    const type = forcedType || item.media_type || (item.first_air_date || item.name ? 'tv' : 'movie');
    if (type !== 'movie' && type !== 'tv') return null;
    const title = item.title || item.name || item.original_title || item.original_name || '';
    if (!title) return null;
    return {
      id: item.id,
      type,
      title,
      originalTitle: item.original_title || item.original_name || '',
      year: yearOf(item),
      rating: Math.round((item.vote_average || 0) * 10) / 10,
      votes: item.vote_count || 0,
      poster: item.poster_path || '',
      backdrop: item.backdrop_path || '',
      overview: item.overview || '',
      genres: item.genre_ids || (item.genres || []).map((g) => g.id),
      language: item.original_language || '',
      runtime: item.runtime || (item.episode_run_time && item.episode_run_time[0]) || 0,
      seasons: item.number_of_seasons || 0
    };
  }

  function normalizeList(results, forcedType) {
    const out = [];
    (results || []).forEach((item) => {
      const n = normalize(item, forcedType);
      if (n && n.poster) out.push(n);
    });
    return out;
  }

  function cacheRead() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const hit = JSON.parse(raw);
      if (!hit || !hit.at || !hit.data || !hit.data.lists) return null;
      if (Date.now() - hit.at > CACHE_TTL) return null;
      return hit;
    } catch (e) { return null; }
  }

  function cacheWrite(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data }));
    } catch (e) { /* storage full or unavailable */ }
  }

  async function fetchPath(path) {
    const url = `${apiBase()}?p=${encodeURIComponent(path)}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function mergeGenres(movieGenres, tvGenres) {
    const out = Object.assign({}, (catalog && catalog.genres) || {});
    (movieGenres || []).forEach((g) => { out[g.id] = g.name; });
    (tvGenres || []).forEach((g) => { out[g.id] = g.name; });
    return out;
  }

  async function load(force = false) {
    if (loading && !force) return loading;
    const cached = cacheRead();
    if (!force && cached) {
      catalog = cached.data;
      loaded = true;
      // Refresh silently after the first paint.
      setTimeout(() => load(true).catch(() => {}), 1200);
      return catalog;
    }

    loading = (async () => {
      const keys = Object.keys(SECTIONS);
      const settled = await Promise.allSettled(keys.map((key) => fetchPath(SECTIONS[key])));
      const lists = Object.assign({}, (catalog && catalog.lists) || {});
      let ok = 0;
      settled.forEach((res, i) => {
        if (res.status === 'fulfilled') {
          const key = keys[i];
          const type = key.toLowerCase().includes('tv') || key === 'animeTV' ? 'tv' : 'movie';
          const list = normalizeList(res.value && res.value.results, type);
          if (list.length) {
            lists[key] = list;
            ok += 1;
          }
        }
      });

      let genres = (catalog && catalog.genres) || {};
      try {
        const [m, t] = await Promise.all([
          fetchPath('genre/movie/list').catch(() => null),
          fetchPath('genre/tv/list').catch(() => null)
        ]);
        genres = mergeGenres(m && m.genres, t && t.genres);
      } catch (e) { /* keep static genres */ }

      if (ok) {
        catalog = { updated: new Date().toISOString(), genres, lists };
        cacheWrite(catalog);
      }
      loaded = true;
      return catalog;
    })().finally(() => { loading = null; });

    return loading;
  }

  function list(key) {
    return (catalog && catalog.lists && catalog.lists[key]) || [];
  }

  function all() {
    const seen = new Set();
    const out = [];
    Object.values((catalog && catalog.lists) || {}).forEach((items) => {
      (items || []).forEach((item) => {
        if (!item) return;
        const key = `${item.type}:${item.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(item);
      });
    });
    return out;
  }

  function pool(kind) {
    if (kind === 'movie' || kind === 'movies') {
      return ['trendingMovies', 'popularMovies', 'topMovies', 'nowPlaying'].flatMap(list);
    }
    if (kind === 'tv') {
      return ['trendingTV', 'popularTV', 'topTV'].flatMap(list);
    }
    if (kind === 'anime') {
      return ['animeTV', 'animeMovies'].flatMap(list);
    }
    return all();
  }

  function unique(items) {
    const seen = new Set();
    return (items || []).filter((item) => {
      if (!item) return false;
      const key = `${item.type}:${item.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function byGenre(kind, genre) {
    const items = unique(pool(kind));
    if (!genre || genre === 'all') return items;
    return items.filter((item) => (item.genres || []).indexOf(Number(genre)) >= 0);
  }

  function genreName(id) {
    return (catalog && catalog.genres && catalog.genres[id]) || '';
  }

  function similar(item, limit = 12) {
    if (!item) return [];
    const items = unique(all()).filter((x) => x.type === item.type && String(x.id) !== String(item.id));
    const genres = item.genres || [];
    const ranked = items.map((x) => {
      const shared = (x.genres || []).filter((g) => genres.includes(g)).length;
      return { x, score: shared * 10 + (x.votes || 0) / 100000 + (x.rating || 0) / 10 };
    }).sort((a, b) => b.score - a.score).map((r) => r.x);
    return ranked.slice(0, limit);
  }

  function searchLocal(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    return unique(all()).filter((item) => `${item.title} ${item.originalTitle} ${item.overview}`.toLowerCase().includes(q)).slice(0, 40);
  }

  async function search(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return [];
    const key = q.toLowerCase();
    if (searchCache[key] && Date.now() - searchCache[key].at < 5 * 60 * 1000) {
      return searchCache[key].items;
    }
    try {
      const data = await fetchPath(`search/multi?query=${encodeURIComponent(q)}&include_adult=false&language=en-US`);
      const items = normalizeList((data && data.results) || []);
      searchCache[key] = { at: Date.now(), items };
      return items;
    } catch (e) {
      return searchLocal(q);
    }
  }

  async function detail(item) {
    if (!item || !item.id) return null;
    try {
      const data = await fetchPath(`${item.type}/${item.id}?append_to_response=credits,videos&language=en-US`);
      const n = normalize(data, item.type);
      if (!n) return null;
      n.cast = ((data.credits && data.credits.cast) || []).slice(0, 6).map((p) => p.name);
      n.tagline = data.tagline || '';
      n.status = data.status || '';
      return n;
    } catch (e) {
      return null;
    }
  }

  function watchUrl(item) {
    if (!item || !item.id) return 'https://vivarium.st/';
    return item.type === 'tv'
      ? `https://vivarium.st/s/x-${item.id}?w=1`
      : `https://vivarium.st/m/x-${item.id}?w=1`;
  }

  /* In-site player. vidfast.pro accepts the TMDB id directly and has no
     X-Frame-Options / CSP, so films and series play inside the site and the
     Android WebView instead of opening an external browser tab. The .pro
     mirror redirects to the current working player domain automatically. */
  function embedUrl(item, season = 1, episode = 1) {
    if (!item || !item.id) return '';
    const id = encodeURIComponent(item.id);
    if (item.type === 'tv') {
      const s = Math.max(1, parseInt(season, 10) || 1);
      const e = Math.max(1, parseInt(episode, 10) || 1);
      return `https://vidfast.pro/tv/${id}/${s}/${e}`;
    }
    return `https://vidfast.pro/movie/${id}`;
  }

  window.MouadMovies = {
    load,
    list,
    all,
    pool: (kind) => unique(pool(kind)),
    byGenre,
    genreName,
    similar,
    search,
    searchLocal,
    detail,
    image,
    fallbackImage,
    watchUrl,
    embedUrl,
    normalize,
    get catalog() { return catalog; },
    get loaded() { return loaded; }
  };
})();
