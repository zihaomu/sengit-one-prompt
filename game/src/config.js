// Runtime configuration: sponsor billboards + player car livery.
// Loaded from ./game-config.json, overridable by the in-game Studio, persisted to localStorage.

export const DEFAULT_CONFIG = {
  game: { title: 'SENGIT', subtitle: 'JAKARTA RUSH', laps: 2, trafficDensity: 1.0 },
  sponsors: [
    { name: 'NUSANTARA ENERGI', tagline: 'POWER UNTUK JAKARTA', color: '#ff5a1f', accent: '#ffd23f', logo: 'NS' },
    { name: 'KOPI SENOPATI', tagline: 'KOPI MURNI, SEMANGAT PAGI', color: '#16382a', accent: '#f3c56b', logo: 'KS' },
    { name: 'MOTOR JAYA', tagline: 'PARTNER SETIAP JALANAN', color: '#0c4fd1', accent: '#f7f2e8', logo: 'MJ' },
    { name: 'SENGIT EXPRESS', tagline: 'KIRIM CEPAT, BAYAR CETAR', color: '#107a3c', accent: '#ffd23f', logo: 'SE' },
  ],
  livery: {
    driver: 'ARIF',
    number: '07',
    primary: '#ff5a1f',
    secondary: '#f7f2e8',
    accent: '#25f4ee',
    decal: 'SENGIT RACING',
    sponsor: 'NUSANTARA ENERGI',
  },
  audio: { music: true, sfx: true },
};

const STORAGE_KEY = 'sengit.config.v1';

function clampConfigShape(raw) {
  const cfg = structuredClone(DEFAULT_CONFIG);
  if (!raw || typeof raw !== 'object') return cfg;
  if (raw.game && typeof raw.game === 'object') {
    cfg.game = { ...cfg.game, ...raw.game };
    cfg.game.laps = Math.max(1, Math.min(5, Number(cfg.game.laps) || 2));
    cfg.game.trafficDensity = Math.max(0.5, Math.min(1.5, Number(cfg.game.trafficDensity) || 1));
  }
  if (Array.isArray(raw.sponsors)) {
    cfg.sponsors = raw.sponsors.slice(0, 6).map((s, i) => ({
      name: String(s?.name ?? cfg.sponsors[i]?.name ?? `SPONSOR ${i + 1}`).slice(0, 28).toUpperCase(),
      tagline: String(s?.tagline ?? '').slice(0, 44).toUpperCase(),
      color: /^#[0-9a-f]{6}$/i.test(s?.color) ? s.color : '#ff5a1f',
      accent: /^#[0-9a-f]{6}$/i.test(s?.accent) ? s.accent : '#ffd23f',
      logo: String(s?.logo ?? 'SP').slice(0, 3).toUpperCase(),
    }));
    if (cfg.sponsors.length === 0) cfg.sponsors = structuredClone(DEFAULT_CONFIG.sponsors);
  }
  if (raw.livery && typeof raw.livery === 'object') {
    const l = raw.livery;
    cfg.livery = {
      driver: String(l.driver ?? cfg.livery.driver).slice(0, 12).toUpperCase() || 'ARIF',
      number: String(l.number ?? cfg.livery.number).slice(0, 3).toUpperCase() || '07',
      primary: /^#[0-9a-f]{6}$/i.test(l.primary) ? l.primary : cfg.livery.primary,
      secondary: /^#[0-9a-f]{6}$/i.test(l.secondary) ? l.secondary : cfg.livery.secondary,
      accent: /^#[0-9a-f]{6}$/i.test(l.accent) ? l.accent : cfg.livery.accent,
      decal: String(l.decal ?? cfg.livery.decal).slice(0, 24).toUpperCase(),
      sponsor: String(l.sponsor ?? cfg.livery.sponsor).slice(0, 28).toUpperCase(),
    };
  }
  if (raw.audio && typeof raw.audio === 'object') {
    cfg.audio = {
      music: raw.audio.music !== false,
      sfx: raw.audio.sfx !== false,
    };
  }
  return cfg;
}

export function normalizeConfig(cfg) {
  return clampConfigShape(cfg);
}

export async function loadConfig() {
  let fromFile = null;
  try {
    const res = await fetch('./game-config.json', { cache: 'no-store' });
    if (res.ok) fromFile = await res.json();
  } catch (e) {
    console.warn('[config] default file unavailable', e);
  }
  const base = clampConfigShape(fromFile);
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (stored) {
      const merged = clampConfigShape({
        ...base,
        ...stored,
        game: { ...base.game, ...(stored.game || {}) },
        audio: { ...base.audio, ...(stored.audio || {}) },
      });
      return merged;
    }
  } catch (e) {
    console.warn('[config] localStorage unavailable/ignored', e);
  }
  return base;
}

export function saveConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch (e) {
    /* storage can be unavailable in private contexts */
  }
}

export function clearStoredConfig() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) { /* ignore */ }
}
