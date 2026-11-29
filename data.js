/* ============================================================
   TOUILI TV / data.js
   Uniquement des chaînes publiques dont le flux a été vérifié.
   Aucun flux payant ou non licencié n'est inclus.
   ============================================================ */

const CATEGORIES = {
  all:        { label: 'Tout',       color: '#34e5c5' },
  dw:         { label: 'DW',         color: '#38bdf8' },
  euronews:   { label: 'Euronews',   color: '#60a5fa' },
  africanews: { label: 'Africanews', color: '#fbbf24' }
};

const CHANNELS = [
  { id: 'dw-en',  name: 'DW English',   logo: 'DW',  cat: 'dw',         lang: 'EN', country: 'DE', hue: 197 },
  { id: 'dw-ar',  name: 'DW Arabic',    logo: 'DW',  cat: 'dw',         lang: 'AR', country: 'DE', hue: 165 },
  { id: 'dw-es',  name: 'DW Español',   logo: 'DW',  cat: 'dw',         lang: 'ES', country: 'DE', hue: 32 },

  { id: 'eur-en', name: 'Euronews EN',  logo: 'EN',  cat: 'euronews',   lang: 'EN', country: 'EU', hue: 207 },
  { id: 'eur-fr', name: 'Euronews FR',  logo: 'EN',  cat: 'euronews',   lang: 'FR', country: 'EU', hue: 217 },
  { id: 'eur-de', name: 'Euronews DE',  logo: 'EN',  cat: 'euronews',   lang: 'DE', country: 'EU', hue: 230 },
  { id: 'eur-it', name: 'Euronews IT',  logo: 'EN',  cat: 'euronews',   lang: 'IT', country: 'EU', hue: 12 },
  { id: 'eur-pt', name: 'Euronews PT',  logo: 'EN',  cat: 'euronews',   lang: 'PT', country: 'EU', hue: 145 },

  { id: 'afr-en', name: 'Africanews EN',logo: 'AF',  cat: 'africanews', lang: 'EN', country: 'AF', hue: 38 },
  { id: 'afr-fr', name: 'Africanews FR',logo: 'AF',  cat: 'africanews', lang: 'FR', country: 'AF', hue: 25 }
];

/* Flux officiels publics, testés en HLS. Peuvent changer ou être géo-bloqués. */
const BUILTIN_STREAMS = [
  { ch: 'dw-en',  name: 'DW English',   url: 'https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/master.m3u8' },
  { ch: 'dw-ar',  name: 'DW Arabic',    url: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/master.m3u8' },
  { ch: 'dw-es',  name: 'DW Español',   url: 'https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/master.m3u8' },
  { ch: 'eur-en', name: 'Euronews EN',  url: 'https://cdn-euronews.akamaized.net/live/eds/euronews-en/25002/index.m3u8' },
  { ch: 'eur-fr', name: 'Euronews FR',  url: 'https://cdn-euronews.akamaized.net/live/eds/euronews-fr/25026/index.m3u8' },
  { ch: 'eur-de', name: 'Euronews DE',  url: 'https://cdn-euronews.akamaized.net/live/eds/euronews-de/25027/index.m3u8' },
  { ch: 'eur-it', name: 'Euronews IT',  url: 'https://cdn-euronews.akamaized.net/live/eds/euronews-it/25085/index.m3u8' },
  { ch: 'eur-pt', name: 'Euronews PT',  url: 'https://cdn-euronews.akamaized.net/live/eds/euronews-pt/25077/index.m3u8' },
  { ch: 'afr-en', name: 'Africanews EN',url: 'https://cdn-euronews.akamaized.net/live/eds/africanews-en/25049/index.m3u8' },
  { ch: 'afr-fr', name: 'Africanews FR',url: 'https://cdn-euronews.akamaized.net/live/eds/africanews-fr/25050/index.m3u8' }
];

const PROGRAM_TEMPLATES = {
  dw: [
    { title: 'DW News', desc: 'L’actualité internationale en direct et en continu.' },
    { title: 'The Day', desc: 'Le décryptage des grands événements du jour.' },
    { title: 'Business Beyond', desc: 'Économie, marchés et innovations en Europe.' },
    { title: 'Global Ideas', desc: 'Solutions et initiatives autour du climat.' },
    { title: 'Conflict Zone', desc: 'Débat géopolitique avec des invités internationaux.' },
    { title: 'Euromaxx', desc: 'Culture, société et tendances en Europe.' },
    { title: 'Shababtalk', desc: 'La jeunesse arabe s’exprime sur les sujets du moment.' },
    { title: 'Newsroom', desc: 'Plateau d’information en direct de Berlin.' }
  ],
  euronews: [
    { title: 'Euronews Now', desc: 'Le direct de l’actualité européenne et mondiale.' },
    { title: 'The Global Conversation', desc: 'Entretiens avec des décideurs du monde entier.' },
    { title: 'Eye on Europe', desc: 'Reportages au cœur des capitales européennes.' },
    { title: 'Market Today', desc: 'Les marchés financiers et l’économie du jour.' },
    { title: 'Raw Politics', desc: 'Les coulisses du pouvoir à Bruxelles et ailleurs.' },
    { title: 'The Bridge', desc: 'Dialogue entre l’Europe et ses voisins.' },
    { title: 'Europe Tonight', desc: 'Le rendez-vous du soir pour comprendre l’Europe.' },
    { title: 'Euronews Live', desc: 'Information en continu, mis à jour en temps réel.' }
  ],
  africanews: [
    { title: 'Africa News Live', desc: 'L’actualité du continent africain en direct.' },
    { title: 'The Africa Report', desc: 'Enquêtes et analyses sur les grands dossiers africains.' },
    { title: 'Business Africa', desc: 'Entreprises, investissements et marchés africains.' },
    { title: 'Focus on Africa', desc: 'Reportages terrain et interviews exclusives.' },
    { title: 'African Streams', desc: 'La voix des créateurs et des citoyens africains.' },
    { title: 'Africa Today', desc: 'Le résumé complet des nouvelles du continent.' }
  ]
};

const SLOT_MINUTES = 30;
const CANVAS_HOURS = 8;

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function buildGuideData(now) {
  const start = new Date(now);
  start.setMinutes(Math.floor(now.getMinutes() / SLOT_MINUTES) * SLOT_MINUTES - 60, 0, 0);
  const end = new Date(start.getTime() + CANVAS_HOURS * 60 * 60 * 1000);
  const slotMs = SLOT_MINUTES * 60 * 1000;
  const schedule = {};

  CHANNELS.forEach((channel) => {
    const pool = PROGRAM_TEMPLATES[channel.cat];
    const seed = hashString(channel.id);
    let t = start.getTime() - ((seed % 4) + 1) * slotMs;
    const list = [];
    let i = 0;

    while (t < end.getTime()) {
      const template = pool[(seed + i * 3) % pool.length];
      const durationSlots = [1, 2, 2, 4][(seed + i) % 4];
      const itemStart = t;
      const itemEnd = t + durationSlots * slotMs;
      list.push({
        id: `${channel.id}-${i}`,
        channelId: channel.id,
        title: template.title,
        desc: template.desc,
        category: channel.cat,
        start: itemStart,
        end: itemEnd,
        live: itemStart <= now.getTime() && now.getTime() < itemEnd
      });
      t = itemEnd;
      i += 1;
    }
    schedule[channel.id] = list;
  });

  return { start, end, schedule, slotMs };
}
