import { htmlText } from './utils.js';
import * as THREE from 'three';
import { loadConfig } from './config.js';
import { Track } from './track.js';
import {
  loadWorldTextures, loadEnvMap, loadCityModels, loadTrafficModels,
} from './assets.js';
import { prepareKenneyTemplates, KENNEY_DIMS } from './models.js';
import { World } from './world.js';
import { TrafficSystem } from './traffic.js';
import { Racer, RIVAL_DEFS } from './rivals.js';
import { Effects } from './fx.js';
import { GameAudio } from './audio.js';
import { HUD } from './hud.js';
import { ChaseCamera } from './camera.js';
import { Game } from './game.js';

const TRAFFIC_MODEL_NAMES = Object.keys(KENNEY_DIMS).filter((n) => n !== 'race');

const setLoading = (hud, text, pct) => {
  hud.showLoading(text, pct);
  const el = document.getElementById('loading-text');
  if (el) el.textContent = text;
};

async function boot() {
  const hudEl = document.getElementById('loading');
  const fatal = (err) => {
    console.error('[SENGIT] fatal', err?.stack || err);
    const box = document.getElementById('fatal');
    box.classList.remove('hidden');
    box.innerHTML = `<div class="fatal-inner"><h2>⚠ GAME GAGAL DIMUAT</h2><p>${htmlText(err?.message || err)}</p><p style="opacity:.7;font-size:12px">Coba refresh halaman atau gunakan browser Chrome terbaru dengan WebGL aktif.</p></div>`;
    const ld = document.getElementById('loading');
    if (ld) ld.classList.add('hidden');
  };
  window.addEventListener('error', (e) => { console.error('[window error]', e.message); });
  window.addEventListener('unhandledrejection', (e) => { console.error('[unhandled rejection]', e.reason); });

  try {
    // fonts must be ready before canvas textures are authored with Bebas/Rajdhani
    await document.fonts.ready.catch(() => {});
    await Promise.all([
      document.fonts.load('400 40px "Bebas Neue"').catch(() => {}),
      document.fonts.load('700 40px "Rajdhani"').catch(() => {}),
    ]);

    const canvas = document.getElementById('game');
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      throw new Error('WebGL tidak tersedia di browser ini: ' + (e?.message || e));
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.autoClear = true;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.12, 2300);
    camera.position.set(80, 8, -280);

    const config = await loadConfig();
    const track = new Track();
    const hud = new HUD(track, config);

    setLoading(hud, 'MENGHIDUPKAN JAKARTA…', 6);

    const tex = await loadWorldTextures();
    setLoading(hud, 'MEMASANG ASPAL & TROTOAR PBR…', 22);
    const envMap = await loadEnvMap(renderer);
    setLoading(hud, 'MENYALAKAN LANGIT SENJA…', 36);
    const models = await loadCityModels();
    setLoading(hud, 'MENATA LAMPU, TANAMAN & MOBIL TERTUTUP…', 48);
    const trafficRaw = await loadTrafficModels(TRAFFIC_MODEL_NAMES);
    setLoading(hud, 'MENGANTREKAN LALU LINTAS JAM PULANG KERJA…', 60);

    const kenneyTemplates = prepareKenneyTemplates(trafficRaw, KENNEY_DIMS);
    const assets = { tex, envMap, models, trafficRaw };
    const world = new World(scene, track, config, assets);
    await world.build();
    setLoading(hud, 'MEMBANGUN WARUNG, RUKO & BILLBOARD…', 74);

    const traffic = new TrafficSystem(scene, track, kenneyTemplates, {
      density: config.game.trafficDensity,
      hazardDefs: world.hazardDefs,
    });
    setLoading(hud, 'MENYIAPKAN BUS KOTA, ANGKOT & OJEK…', 84);

    // ── racers ──
    const player = new Racer({
      id: 'player', name: config.livery.driver, number: config.livery.number,
      isPlayer: true, livery: config.livery, skill: 1.0, aggression: 0.8, lanePref: 'mid',
    });
    const rivals = RIVAL_DEFS.map((def) => new Racer({
      id: def.id, name: def.name, number: def.number, isPlayer: false,
      skill: def.skill, aggression: def.aggression, lanePref: def.lanePref,
      livery: {
        driver: def.name, number: def.number, primary: def.primary, secondary: def.secondary,
        accent: def.accent, decal: def.decal, sponsor: def.sponsor,
      },
    }));
    const racers = [player, ...rivals];
    for (const r of racers) {
      scene.add(r.visual.group);
      r.visual.group.visible = false;
    }
    setLoading(hud, 'MELATIH 5 PEMBALAP AI…', 91);

    const effects = new Effects(scene, camera, renderer);
    effects.setSteamPoints(world.steamPoints);
    const audio = new GameAudio();
    const cameraRig = new ChaseCamera(camera, track);

    const game = new Game({
      scene, camera, renderer, track, world, traffic, effects, audio, hud, config,
      racers, player, rivals, cameraRig, assets,
    });

    setLoading(hud, 'SIAP! SELAMAT BALAPAN…', 100);

    // public debug/test handle (read-only intent; used by automated tests)
    window.__SENGIT__ = {
      game,
      THREE,
      debug: () => game.debugState(),
      start: () => game.startRace(),
      menu: () => game.returnToMenu(),
    };

    // initial menu frame before revealing
    renderer.render(scene, camera);
    hud.hideLoading();

    // adaptive resolution guard to defend 60 FPS
    let lowTime = 0;
    let last = performance.now();
    const basePixelRatio = renderer.getPixelRatio();
    let qualitySteps = 0;

    function frame(now) {
      const rawDt = (now - last) / 1000;
      last = now;
      const dt = Math.min(0.06, Math.max(0.0001, rawDt));

      try {
        game.update(dt);
        renderer.render(scene, camera);
      } catch (e) {
        console.error('[frame error]', e);
        fatal(e);
        return;
      }

      // FPS guard
      if (game.fpsEma < 48) lowTime += dt;
      else lowTime = Math.max(0, lowTime - dt * 0.6);
      if (lowTime > 2.2 && renderer.getPixelRatio() > 0.72) {
        const newPR = Math.max(0.7, renderer.getPixelRatio() * 0.87);
        renderer.setPixelRatio(newPR);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        lowTime = 0;
        qualitySteps++;
        console.info(`[SENGIT] adaptive resolution → pixelRatio ${newPR.toFixed(2)}`);
      }

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    window.__SENGIT__.ready = true;
  } catch (e) {
    fatal(e);
  }
}

boot();
