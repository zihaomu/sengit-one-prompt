// Game orchestrator: race state machine, input, scoring, collisions, FX emission, HUD/audio bridge,
// configuration studio, pause, results and restart.
import * as THREE from 'three';
import { clamp, damp, wrapAngle, formatTime } from './utils.js';
import { CAR_CONST, resolveCollision } from './physics.js';
import { buildRaceGrid, RACE_LANES, Racer } from './rivals.js';
import { DEFAULT_CONFIG, normalizeConfig, saveConfig, clearStoredConfig } from './config.js';
import { ROAD } from './track.js';

const FIXED_DT = 1 / 60;
const CP_FRACTIONS = [0.25, 0.52, 0.78];
const FINISH_BONUSES = [5000, 3600, 2600, 1800, 1200, 800];

export class Game {
  constructor(ctx) {
    Object.assign(this, ctx); // scene, camera, renderer, track, world, traffic, effects, audio, hud, config, racers, player, rivals, cameraRig, assets
    this.state = 'menu';
    this.prePauseState = null;
    this.time = 0;
    this.raceTime = 0;
    this.lap = 1;
    this.laps = this.config.game.laps;
    this.lapStartTime = 0;
    this.lastLapTime = null;
    this.bestLap = null;
    this.score = 0;
    this.stats = this.freshStats();
    this.acc = 0;
    this.cdElapsed = 0;
    this.cdStage = -1;
    this.finishDelay = 0;
    this.finalResult = null;
    this.keys = new Set();
    this.hitCooldowns = new Map();
    this.wallCooldowns = new Map();
    this.nearMissMap = new Map();
    this.lastNearMissToast = -10;
    this.thresholds = [];
    this.nextCpIdx = new Map();
    this.prevRanks = new Map();
    this.driftAccum = 0;
    this.driftCombo = 1;
    this.driftChunk = 0;
    this.accExhaust = new Map();
    this.accDamage = new Map();
    this.playerRumble = 0;
    this.fpsEma = 60;
    this.debugAutopilot = false;
    this.debugAutoNitro = false;
    this.menuExtras = {
      trackKm: `${(this.track.L / 1000).toFixed(2).replace('.', ',')} km`,
      vehicles: this.traffic.vehicles.length,
    };
    this._tmp = {};
    this.eventLog = [];
    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
    this.isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
    if (this.isTouch) document.body.classList.add('touch-enabled');
    this._bindUI();
    this._bindInput();
    this._initMenu();
  }

  freshStats() {
    return {
      checkpoints: 0, checkpointPoints: 0,
      overtakes: 0, overtakePoints: 0,
      driftPoints: 0, driftBest: 0,
      nearMisses: 0, nearMissPoints: 0,
      collisions: 0,
      finishBonus: 0, durabilityBonus: 0, cleanBonus: 0,
      topSpeed: 0,
    };
  }

  // ───────────────────────── UI binding ─────────────────────────
  _bindUI() {
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', (e) => { e.preventDefault(); fn(); });
    };
    window.addEventListener('pointerdown', () => { this.audio.initOnGesture().catch(() => {}); }, { once: true });

    on('btn-start', () => this.startRace());
    on('btn-config', () => { this.audio.initOnGesture().catch(() => {}); this.openConfig(); });
    on('cfg-apply', () => this.applyConfigFromForm());
    on('cfg-reset', () => this.resetConfig());
    on('cfg-back', () => this.closeConfig());
    on('btn-audio', () => this.toggleMute());
    on('btn-race-again', () => this.startRace());
    on('btn-menu', () => this.returnToMenu());
    on('btn-resume', () => this.togglePause());
    on('btn-pause-restart', () => this.startRace());
    on('btn-pause-menu', () => this.returnToMenu());
    // avoid Space/Enter activating a focused button again unexpectedly
    document.querySelectorAll('button').forEach((b) => {
      b.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') e.preventDefault(); });
    });
    // touch pedals / steering pads
    document.querySelectorAll('.tc-btn').forEach((btn) => {
      const key = btn.dataset.tc;
      const press = (e) => { e.preventDefault(); this.touch[key] = true; btn.classList.add('pressed'); this.audio.initOnGesture().catch(() => {}); };
      const release = (e) => { e.preventDefault(); this.touch[key] = false; btn.classList.remove('pressed'); };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }

  _bindInput() {
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
    window.addEventListener('blur', () => this.keys.clear());
    // touch controls for mobile: quick steer left/right pads + throttle/brake/nitro/drift buttons
    this.touch = { throttle: false, brake: false, steerL: false, steerR: false, nitro: false, handbrake: false };
  }

  configOpen() {
    return !document.getElementById('config-panel').classList.contains('hidden');
  }

  onKeyDown(e) {
    const code = e.code;
    if (this.configOpen()) {
      if (code === 'Escape') { e.preventDefault(); this.closeConfig(); }
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
    this.keys.add(code);
    if (!this.audio.started) this.audio.initOnGesture().catch(() => {});
    if (e.repeat) return;
    if (code === 'Enter') {
      if (this.state === 'menu' || this.state === 'results') this.startRace();
    } else if (code === 'Escape' || code === 'KeyP') {
      if (this.state === 'race' || this.state === 'countdown') this.togglePause();
      else if (this.state === 'paused') this.togglePause();
      else if (this.state === 'results') this.returnToMenu();
    } else if (code === 'KeyR') {
      if (this.state !== 'menu') this.startRace();
    } else if (code === 'KeyM') {
      this.toggleMute();
    }
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  _onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ───────────────────────── configuration ─────────────────────────
  openConfig() {
    this.hud.fillConfigForm(this.config);
    this.hud.showConfig(this.config);
  }
  closeConfig() {
    this.hud.hideConfig();
    if (this.state === 'menu') this.hud.showMenu(this.config, this.menuExtras);
  }
  applyConfigFromForm() {
    const raw = this.hud.readConfigForm(this.config);
    const cfg = normalizeConfig(raw);
    this.config = cfg;
    this.laps = cfg.game.laps;
    saveConfig(cfg);
    this.applyConfigLive(cfg);
    this.hud.fillConfigForm(cfg);
    this.hud.hideConfig();
    if (this.state === 'menu') this.hud.showMenu(cfg, this.menuExtras);
  }
  resetConfig() {
    const cfg = normalizeConfig(structuredClone(DEFAULT_CONFIG));
    this.config = cfg;
    this.laps = cfg.game.laps;
    clearStoredConfig();
    this.applyConfigLive(cfg);
    this.hud.fillConfigForm(cfg);
    if (this.state === 'menu') this.hud.showMenu(cfg, this.menuExtras);
  }
  applyConfigLive(cfg) {
    this.world.updateBillboards(cfg);
    this.player.visual.setLivery(cfg.livery);
    this.player.name = cfg.livery.driver;
    this.hud.config = cfg;
    this.hud.setupPlayerInfo(cfg.livery);
    this.hud.setTicker(cfg);
    this.hud.el.lapTotal.textContent = cfg.game.laps;
    this.laps = cfg.game.laps;
  }
  toggleMute() {
    this.audio.initOnGesture().catch(() => {});
    this.audio.setMuted(!this.audio.muted);
    this.hud.setAudioLabel(this.audio.muted);
  }

  // ───────────────────────── menu / race setup ─────────────────────────
  _initMenu() {
    this.state = 'menu';
    for (const r of this.racers) {
      r.visual.group.visible = false;
    }
    this.hud.showHud(false);
    this.hud.hideCountdown();
    this.hud.hideResults();
    this.hud.hideConfig();
    this.hud.showPause(false);
    this.hud.setupPlayerInfo(this.config.livery);
    this.hud.showMenu(this.config, this.menuExtras);
    this.resetRacersHidden();
    this.effects.setSteamPoints(this.world.steamPoints);
  }

  resetRacersHidden() {
    const grid = buildRaceGrid();
    for (const g of grid) {
      const r = g.rival === 'player' ? this.player : this.rivals[g.rival];
      r.resetToGrid(g.progress, g.offset, this.track);
      r.visual.group.visible = false;
    }
  }

  startRace() {
    this.audio.initOnGesture().catch(() => {});
    this.state = 'countdown';
    this.cdElapsed = 0;
    this.cdStage = -1;
    this.raceTime = 0;
    this.lap = 1;
    this.laps = this.config.game.laps;
    this.lapStartTime = 0;
    this.lastLapTime = null;
    this.bestLap = null;
    this.score = 0;
    this.stats = this.freshStats();
    this.finishDelay = 0;
    this.finalResult = null;
    this.driftAccum = 0; this.driftCombo = 1; this.driftChunk = 0;
    this.accExhaust.clear(); this.accDamage.clear();
    this.hitCooldowns.clear(); this.wallCooldowns.clear(); this.nearMissMap.clear();
    this.prevRanks.clear();
    this.playerRumble = 0;
    this.keys.clear();
    this.prePauseState = null;

    // thresholds: checkpoints for each lap
    this.thresholds = [];
    for (let lapIdx = 0; lapIdx < this.laps; lapIdx++) {
      CP_FRACTIONS.forEach((f, k) => {
        this.thresholds.push({ progress: lapIdx * this.track.L + f * this.track.L, cpIndex: k, lap: lapIdx });
      });
    }
    this.thresholds.sort((a, b) => a.progress - b.progress);
    this.nextCpIdx = new Map();
    for (const r of this.racers) {
      this.nextCpIdx.set(r.id, 0);
      r.lapCount = 1;
      r.lapStartTime = 0;
      r.lapTimes = [];
      r.finished = false;
      r.finishTime = null;
      r.physics.locked = false;
    }

    // grid
    const grid = buildRaceGrid();
    for (const g of grid) {
      const r = g.rival === 'player' ? this.player : this.rivals[g.rival];
      r.resetToGrid(g.progress, g.offset, this.track);
      r.visual.group.visible = true;
      r.nitroVis = 0;
    }
    // grid ranks (player starts at the back)
    this.updateRanking(true);
    this.player.prevRank = this.player.rank;
    if (this._autoAI) {
      this._autoAI.ai.homeLane = -9.1;
      this._autoAI.ai.lane = -5.5;
      this._autoAI.ai.targetOffset = -5.5;
      this._autoAI.ai.noiseLane = 0;
      this._autoAI.ai.hazardDodge = null;
      this._autoAI.ai.nitroTimer = 0;
      this._autoAI.ai.nitroCooldown = 0.5;
      this._autoAI.ai.stuck = 0;
      this._autoAI.progress = this.player.progress;
      this._autoAI.loc = this.player.loc;
    }

    this.traffic.clearStartZone(-18.5);
    this.effects.clearSkids();
    if (this.effects.smoke) this.effects.smoke.clear();
    if (this.effects.sparks) this.effects.sparks.clear();
    this.effects.steam.clear();

    this.cameraRig.snapBehind(this.player);
    this.cameraRig.mode = 'chase';
    this.hud.clearToasts();
    this.hud.hideResults();
    this.hud.hideMenu();
    this.hud.hideConfig();
    this.hud.showPause(false);
    this.hud.showHud(true);
    this.hud.setupPlayerInfo(this.config.livery);
    this.hud.el.lapTime.textContent = '--:--.--';
    this.hud.setCombo(null);
    this.effects.renderSpeedLines({ intensity: 0, boost: 0, drift: 0, time: this.time });
    this.updateHUD();
    this.debugAutoInput = null;
  }

  beginRace() {
    this.state = 'race';
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.player.prevRank = this.player.rank;
    for (const r of this.racers) r.physics.locked = false;
    this.player.physics.nitroTanks = [100, 100];
    // keep grid-given nitro amounts for rivals; ensure tanks full at GO
    for (const r of this.rivals) r.physics.nitroTanks = [100, 100];
  }

  returnToMenu() {
    this.state = 'menu';
    this.prePauseState = null;
    this.cdStage = -1;
    this.finishDelay = 0;
    for (const r of this.racers) r.visual.group.visible = false;
    this.hud.showHud(false);
    this.hud.hideCountdown();
    this.hud.clearToasts();
    this.hud.hideResults();
    this.hud.hideConfig();
    this.hud.showPause(false);
    this.hud.setCombo(null);
    this.hud.showMenu(this.config, this.menuExtras);
    this.effects.clearSkids();
    if (this.effects.smoke) this.effects.smoke.clear();
    if (this.effects.sparks) this.effects.sparks.clear();
    this.effects.renderSpeedLines({ intensity: 0, boost: 0, drift: 0, time: this.time });
    this.audio.update(0.016, { racing: false, menu: true });
  }

  togglePause() {
    if (this.state === 'paused') {
      this.state = this.prePauseState || 'race';
      this.prePauseState = null;
      this.hud.showPause(false);
      this.acc = 0;
    } else if (this.state === 'race' || this.state === 'countdown') {
      this.prePauseState = this.state;
      this.state = 'paused';
      this.hud.showPause(true);
      this.audio.update(0.016, { racing: false, menu: true, locked: true });
    }
  }

  // ───────────────────────── inputs ─────────────────────────
  getPlayerInput() {
    const k = this.keys;
    const steer = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0)
      + (this.touch.steerL ? 1 : 0) - (this.touch.steerR ? 1 : 0);
    const throttle = (k.has('KeyW') || k.has('ArrowUp') || this.touch.throttle) ? 1 : 0;
    const brake = (k.has('KeyS') || k.has('ArrowDown') || this.touch.brake) ? 1 : 0;
    const handbrake = k.has('Space') || this.touch.handbrake;
    const nitro = k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.nitro;
    return { throttle, brake, steer: clamp(steer, -1, 1), handbrake, nitro, locked: false };
  }

  // Test autopilot: reuses the Racer AI controller with a lightweight shadow driver state.
  debugPlayerAIInput(dt, ctx) {
    if (!this._autoAI) {
      const a = Object.create(Racer.prototype);
      a.id = 'auto';
      a.physics = this.player.physics;
      a.loc = this.player.loc;
      a.progress = this.player.progress;
      a.skill = 1.0;
      a.aggression = 1.0;
      a.lanePref = 'fast';
      a.isPlayer = false;
      a._tgt = {};
      a.ai = {
        lane: -5.5, homeLane: -9.1, targetOffset: -5.5, noiseLane: 0, noiseSteer: 0.01,
        phase: 1.7, nitroTimer: 0, nitroCooldown: 0, stuck: 0, evadeFlip: 0,
      };
      this._autoAI = a;
    }
    const a = this._autoAI;
    a.loc = this.player.loc;
    a.progress = this.player.progress;
    if (this.debugAutoNitro) {
      a.ai.nitroCooldown = Math.min(a.ai.nitroCooldown, 0);
      a.aggression = 1.0;
    }
    return a.computeInput(dt, ctx);
  }

  // ───────────────────────── fixed-step simulation ─────────────────────────
  update(dt) {
    dt = clamp(dt, 0.0001, 0.06);
    this.fpsEma = this.fpsEma * 0.94 + (1 / dt) * 0.06;

    if (this.state === 'paused') {
      return;
    }

    // fixed-step accumulator keeps physics stable at any frame rate
    this.acc += dt;
    let steps = 0;
    while (this.acc >= FIXED_DT && steps < 4) {
      this.fixedUpdate(FIXED_DT);
      this.acc -= FIXED_DT;
      steps++;
      if (this.state === 'menu' && this.acc > FIXED_DT * 2) break;
    }
    if (steps === 4) this.acc = 0;

    // render-time simulation helpers
    this.world.update(dt, this.time);
    this.effects.update(dt);
    this._emitFX(dt);
    this.updateCamera(dt);
    this.updateAudio(dt);
    this.updateHUD();
    this.updateSpeedLines();
  }

  fixedUpdate(dt) {
    this.time += dt;
    this.traffic.update(dt);

    if (this.state === 'menu' || this.state === 'results') {
      if (this.state === 'results') {
        // let the cars coast to a stop behind the results screen
        for (const r of this.racers) {
          r.physics.step(dt, { throttle: 0, brake: r.isPlayer ? 0.85 : 0.35, steer: 0, handbrake: false, nitro: false });
          r.physics.enforceCorridor(this.track);
          r.syncVisual(dt, this.time);
        }
      }
      return;
    }

    if (this.state === 'countdown') {
      this.cdElapsed += dt;
      const stage = Math.min(3, Math.floor(this.cdElapsed));
      if (stage !== this.cdStage) {
        this.cdStage = stage;
        if (stage < 3) {
          this.hud.showCountdown(String(3 - stage), 'SIAPKAN MESIN', false);
          this.audio.countdownBeep('num');
        } else {
          this.hud.showCountdown('GO!', 'GAS POL!', true);
          this.audio.countdownBeep('go');
          this.audio.startEngine();
          this.beginRace();
        }
      }
      // racers held at the lights
      for (const r of this.racers) {
        r.refreshLoc(this.track);
        r.physics.step(dt, { locked: true, throttle: 0, brake: 0, steer: 0 });
        r.physics.enforceCorridor(this.track);
        r.updateProgress(this.track);
        r.syncVisual(dt, this.time);
      }
      // GO! stays up for a beat while the race has already begun
      if (this.state === 'race') {
        this.fixedUpdateRace(dt);
      }
      return;
    }

    if (this.state === 'race') {
      this.fixedUpdateRace(dt);
      return;
    }

    if (this.state === 'finished') {
      // cars brake to a stop while the finish banner pulses
      for (const r of this.racers) {
        r.physics.step(dt, { throttle: 0, brake: r.isPlayer ? 1 : 0.5, steer: 0, handbrake: r.isPlayer, nitro: false });
        r.physics.enforceCorridor(this.track);
        r.syncVisual(dt, this.time);
      }
      this.finishDelay -= dt;
      if (this.cdElapsed < 8) this.cdElapsed += dt;
      if (this.cdElapsed >= 4.1) this.hud.hideCountdown();
      if (this.finishDelay <= 0) this.showResultsOverlay();
    }
  }

  fixedUpdateRace(dt) {
    this.raceTime += dt;
    if (this.cdElapsed < 8) {
      this.cdElapsed += dt;
      if (this.cdElapsed >= 4.1) this.hud.hideCountdown();
    }

    // refresh all locations (AI looks at rivals' & player's loc from here)
    for (const r of this.racers) r.refreshLoc(this.track);

    const ctx = {
      track: this.track,
      racers: this.racers,
      traffic: this.traffic,
      hazards: this.traffic.hazards,
      player: this.player,
      time: this.time,
      raceTime: this.raceTime,
    };

    // AI decisions
    for (const r of this.rivals) r._aiInput = r.computeInput(dt, ctx);
    const pInput = this.debugAutopilot ? this.debugPlayerAIInput(dt, ctx) : this.getPlayerInput();

    // step physics
    this.player.physics.step(dt, pInput);
    for (const r of this.rivals) r.physics.step(dt, r._aiInput);

    // nitro tanks drain/refill
    this.updateNitro(dt);

    // drift scoring & combo
    this.updateDriftScore(dt);

    // barriers (with damage cooldown)
    this._applyBarriers();

    // collisions
    this._resolveCollisions();

    // barriers again in case a collision shoved a car outside
    this._applyBarriers();

    // progress & race flow
    for (const r of this.racers) r.updateProgress(this.track);
    this.updateRaceProgress();

    if (this.state !== 'race') return; // player may have just finished

    // ranking & overtake points
    this.updateRanking();

    // near misses
    this.updateNearMiss(dt);

    // visuals
    for (const r of this.racers) r.syncVisual(dt, this.time);

    this.stats.topSpeed = Math.max(this.stats.topSpeed, this.player.physics.speedKmh());

    // camera rumble near the edges of the corridor
    const latAbs = Math.abs(this.player.loc.lat);
    this.playerRumble = clamp((latAbs - 10.05) / 0.9, 0, 1);
  }

  updateNitro(dt) {
    for (const r of this.racers) {
      const p = r.physics;
      if (p.nitroOn) {
        const rate = (r.isPlayer ? 17.0 : 13.5) * dt;
        p.nitroTanks[0] = Math.max(0, p.nitroTanks[0] - rate);
        p.nitroTanks[1] = Math.max(0, p.nitroTanks[1] - rate);
      } else if (this.state === 'race') {
        let regen = 0.75 * dt;
        if (r.isPlayer && p.drifting) regen += 6.2 * dt;
        p.nitroTanks[0] = Math.min(100, p.nitroTanks[0] + regen);
        p.nitroTanks[1] = Math.min(100, p.nitroTanks[1] + regen);
      }
    }
  }

  updateDriftScore(dt) {
    const p = this.player.physics;
    if (p.drifting && p.speed() > 12 && this.state === 'race') {
      const slip = Math.abs(p.slipAngle);
      this.driftAccum += dt;
      this.driftCombo = 1 + Math.min(2.5, Math.floor(this.driftAccum / 0.75) * 0.5);
      const chunk = slip * p.speed() * dt * 2.4 * this.driftCombo;
      this.stats.driftPoints += chunk;
      this.driftChunk += chunk;
      this.stats.driftBest = Math.max(this.stats.driftBest, slip * 180 / Math.PI);
      this.hud.setCombo(`DRIFT ${(slip * 180 / Math.PI).toFixed(0)}° ×${this.driftCombo.toFixed(1)}`);
    } else {
      if (this.driftAccum > 0.22 && this.driftChunk >= 12) {
        this.hud.toast(`DRIFT +${Math.round(this.driftChunk)}`, 'drift', 1800);
        this.audio.chime('overtake');
      }
      this.driftAccum = 0;
      this.driftCombo = 1;
      this.driftChunk = 0;
      if (this.state === 'race' && p.nitroOn) this.hud.setCombo('NITRO BOOST');
      else this.hud.setCombo(null);
    }
  }

  _applyBarriers() {
    for (const r of this.racers) {
      const b = r.physics.enforceCorridor(this.track);
      if (!b || !b.hit) continue;
      const key = `wall|${r.id}`;
      const last = this.wallCooldowns.get(key);
      if (last !== undefined && this.time - last < 0.28) continue;
      this.wallCooldowns.set(key, this.time);
      const impact = b.impact;
      const dmg = r.isPlayer ? clamp(impact * 2.2, 3, 16) : clamp(impact * 1.4, 2, 8);
      r.physics.applyDamage(dmg, 1);
      r.physics.collisions += 1;
      this._logEvent({ t: this.time, who: r.id, other: 'wall', closing: impact, dmg });
      this.effects.collisionBurst(r.physics.pos.x, r.physics.pos.y, clamp(impact * 0.6, 2, 12), [1.0, 0.78, 0.4]);
      if (r.isPlayer) {
        this.stats.collisions += 1;
        this.cameraRig.addShake(clamp(0.15 + impact * 0.05, 0.15, 0.85));
        this.audio.scrape(clamp(0.22 + impact * 0.05, 0.2, 0.8));
        if (impact > 3.5) this.hud.toast(`BENTURAN PEMBATAS! −${Math.round(dmg)}`, 'warn', 1500);
        if (r.physics.durability === 0 && dmg > 0) this.hud.toast('MOBIL RUSAK BERAT!', 'warn', 2400);
      } else if (impact > 2.0) {
        this.effects.dustBurst(r.physics.pos.x, 0.4, r.physics.pos.y, 1);
      }
    }
  }

  _resolveCollisions() {
    const racers = this.racers;
    const vehicles = this.traffic.vehicles;
    const hazards = this.traffic.hazards;
    const now = this.time;
    const cooldowns = this.hitCooldowns;

    for (const r of racers) {
      const a = r.physics;
      // vs traffic
      for (const ob of vehicles) {
        const dx = a.pos.x - ob.pos.x, dz = a.pos.y - ob.pos.y;
        const reach = a.halfL + ob.halfL + 1.3;
        if (dx * dx + dz * dz > reach * reach) continue;
        const ev = resolveCollision(a, ob, { restitution: 0.2 });
        if (ev && ev.closing > 0.85) {
          const key = `${r.id}|${ob.id}`;
          const last = cooldowns.get(key);
          if (last === undefined || now - last > 0.32) {
            cooldowns.set(key, now);
            this._handleTrafficImpact(r, ob, ev);
          }
        }
      }
      // vs hazards (static covered cars)
      for (const ob of hazards) {
        const dx = a.pos.x - ob.pos.x, dz = a.pos.y - ob.pos.y;
        const reach = a.halfL + ob.halfL + 1.3;
        if (dx * dx + dz * dz > reach * reach) continue;
        const ev = resolveCollision(a, ob, { restitution: 0.18 });
        if (ev && ev.closing > 0.85) {
          const key = `${r.id}|${ob.id}`;
          const last = cooldowns.get(key);
          if (last === undefined || now - last > 0.32) {
            cooldowns.set(key, now);
            this._handleTrafficImpact(r, ob, ev);
          }
        }
      }
    }

    // racer vs racer pairs
    for (let i = 0; i < racers.length; i++) {
      for (let j = i + 1; j < racers.length; j++) {
        const a = racers[i].physics, b = racers[j].physics;
        const dx = a.pos.x - b.pos.x, dz = a.pos.y - b.pos.y;
        const reach = a.halfL + b.halfL + 1.2;
        if (dx * dx + dz * dz > reach * reach) continue;
        const ev = resolveCollision(a, b, { restitution: 0.16 });
        if (!ev || ev.closing <= 1.0) continue;
        const key = `rr|${racers[i].id}|${racers[j].id}`;
        const last = cooldowns.get(key);
        if (last !== undefined && now - last < 0.3) continue;
        cooldowns.set(key, now);
        const dmgA = clamp(ev.closing * 0.48 * (0.92 + Math.min(2, b.mass || 1) * 0.14), 2, 24);
        const dmgB = clamp(ev.closing * 0.48 * (0.92 + Math.min(2, a.mass || 1) * 0.14), 2, 24);
        a.applyDamage(dmgA, 1); a.collisions += 1;
        b.applyDamage(dmgB, 1); b.collisions += 1;
        this._logEvent({ t: this.time, who: racers[i].id, other: 'racer:' + racers[j].id, closing: ev.closing, dmg: dmgA });
        this._logEvent({ t: this.time, who: racers[j].id, other: 'racer:' + racers[i].id, closing: ev.closing, dmg: dmgB });
        this.effects.collisionBurst(ev.px, ev.pz, clamp(ev.closing * 0.7, 2, 26), [1.0, 0.8, 0.5]);
        const playerRacer = racers[i].isPlayer ? racers[i] : (racers[j].isPlayer ? racers[j] : null);
        if (playerRacer) {
          this.stats.collisions += 1;
          this.cameraRig.addShake(clamp(0.3 + ev.closing * 0.03, 0.3, 1.15));
          this.audio.impact(clamp(ev.closing / 20, 0.25, 1.1), true);
          const dmgP = playerRacer === racers[i] ? dmgA : dmgB;
          if (dmgP > 7) this.hud.toast(`BENTURAN PEMBALAP! −${Math.round(dmgP)}`, 'warn', 1600);
        }
      }
    }
  }

  _handleTrafficImpact(r, ob, ev) {
    const otherMass = ob.mass || 2.6;
    const heavy = clamp(0.8 + Math.min(3.0, otherMass) * 0.18, 0.9, 1.95);
    const raw = ev.closing * 0.62 * heavy;
    const dmg = clamp(raw, 2, 48);
    const prevDur = r.physics.durability;
    r.physics.applyDamage(dmg, 1);
    r.physics.collisions += 1;
    this._logEvent({ t: this.time, who: r.id, other: ob.kind === 'covered-car' ? 'hazard' : (ob.kind || 'traffic'), closing: ev.closing, dmg, otherId: ob.id });

    const color = ob.kind === 'covered-car' ? [1.0, 0.72, 0.32] : [1.0, 0.62, 0.25];
    this.effects.collisionBurst(ev.px, ev.pz, clamp(ev.closing * 0.85, 2, 40), color);
    if (r.isPlayer) {
      this.stats.collisions += 1;
      this.cameraRig.addShake(clamp(0.32 + ev.closing * 0.032, 0.32, 1.25));
      this.audio.impact(clamp(ev.closing / 17, 0.25, 1.3), heavy > 1.35);
      if (dmg > 8) this.hud.toast(`BENTURAN! −${Math.round(dmg)}`, 'warn', 1700);
      if (r.physics.durability === 0 && prevDur > 0) this.hud.toast('MOBIL RUSAK BERAT! −64% TENAGA', 'warn', 2600);
      else if (prevDur > 50 && r.physics.durability <= 50) this.hud.toast('KONDISI MOBIL RUSAK!', 'warn', 2000);
      else if (prevDur > 25 && r.physics.durability <= 25) this.hud.toast('KONDISI KRITIS!', 'warn', 2200);
    }
  }

  updateRaceProgress() {
    const L = this.track.L;
    let playerFinished = false;
    for (const r of this.racers) {
      // checkpoints
      let idx = this.nextCpIdx.get(r.id) || 0;
      while (idx < this.thresholds.length && r.progress >= this.thresholds[idx].progress) {
        const th = this.thresholds[idx];
        if (r.isPlayer) {
          const pts = 500;
          this.stats.checkpointPoints += pts;
          this.stats.checkpoints += 1;
          r.physics.nitroTanks[0] = Math.min(100, r.physics.nitroTanks[0] + 35);
          r.physics.nitroTanks[1] = Math.min(100, r.physics.nitroTanks[1] + 35);
          this.world.pulseGate(th.cpIndex);
          this.hud.toast(`CHECKPOINT ${th.cpIndex + 1} +${pts}`, 'checkpoint', 1900);
          this.audio.chime('checkpoint');
          this.cameraRig.addShake(0.12);
        } else {
          r.physics.nitroTanks[0] = Math.min(100, r.physics.nitroTanks[0] + 40);
          r.physics.nitroTanks[1] = Math.min(100, r.physics.nitroTanks[1] + 40);
        }
        idx++;
      }
      this.nextCpIdx.set(r.id, idx);

      // finish line
      if (!r.finished && r.progress >= this.laps * L) {
        r.finished = true;
        r.finishTime = this.raceTime;
        const finalLap = this.raceTime - r.lapStartTime;
        if (finalLap > 0.2) {
          r.lapTimes.push(finalLap);
          if (r.isPlayer) {
            this.bestLap = this.bestLap == null ? finalLap : Math.min(this.bestLap, finalLap);
            this.lastLapTime = finalLap;
          }
        }
        if (r.isPlayer) playerFinished = true;
        continue;
      }

      // lap crossing
      const lapNow = Math.floor(Math.max(0, r.progress) / L) + 1;
      if (lapNow > r.lapCount && lapNow <= this.laps) {
        const lapTime = this.raceTime - r.lapStartTime;
        if (lapTime > 0.5) {
          r.lapTimes.push(lapTime);
          if (r.isPlayer) {
            this.lastLapTime = lapTime;
            this.bestLap = this.bestLap == null ? lapTime : Math.min(this.bestLap, lapTime);
          }
        }
        r.lapStartTime = this.raceTime;
        r.lapCount = lapNow;
        if (r.isPlayer) {
          this.lap = lapNow;
          this.hud.toast(`PUTARAN ${lapNow}/${this.laps} · ${formatTime(lapTime)}`, 'checkpoint', 2000);
          this.audio.chime('checkpoint');
          r.physics.nitroTanks[0] = Math.min(100, r.physics.nitroTanks[0] + 20);
          r.physics.nitroTanks[1] = Math.min(100, r.physics.nitroTanks[1] + 20);
        }
      }
    }
    // HUD lap display
    this.lap = Math.min(this.laps, Math.max(1, Math.floor(Math.max(0, this.player.progress) / L) + 1));
    if (playerFinished) this.finalizeRace();
  }

  updateRanking(initial = false) {
    const order = this.racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    order.forEach((r, i) => { r.rank = i + 1; });
    const player = this.player;
    if (this.state === 'race' && !player.finished) {
      const newRank = player.rank;
      const prev = this.prevRanks.get(player.id) ?? player.prevRank;
      if (newRank < prev) {
        const gain = prev - newRank;
        const pts = 250 * gain;
        this.stats.overtakes += gain;
        this.stats.overtakePoints += pts;
        let names = [];
        for (const r of this.racers) {
          if (r === player || r.finished) continue;
          const wasAhead = (this.prevRanks.get(r.id) ?? 99) < prev;
          const isBehind = r.rank > newRank;
          if (wasAhead && isBehind) names.push(r.name);
        }
        const label = names.length ? `OVERTAKI ${names[0]}! +${pts}` : `OVERTAKI! +${pts}`;
        this.hud.toast(label, 'overtake', 1800);
        this.audio.chime('overtake');
        this.cameraRig.addShake(0.08);
      }
      player.prevRank = newRank;
    }
    this.prevRanks.clear();
    for (const r of this.racers) this.prevRanks.set(r.id, r.rank);
  }

  updateNearMiss(dt) {
    if (this.state !== 'race' || !this.player.loc) return;
    const p = this.player.physics;
    const speed = p.speed();
    if (speed < 18) return;
    const now = this.time;
    for (const ob of this.traffic.vehicles) {
      if (ob.dir !== 1) continue;
      const dx = p.pos.x - ob.pos.x, dz = p.pos.y - ob.pos.y;
      const near = (p.halfL + ob.halfL + p.halfW + ob.halfW) * 0.9;
      const dist = Math.hypot(dx, dz);
      if (dist > near) continue;
      // skip if already colliding / resolved this frame: check proximity too tight
      if (dist < p.halfW + ob.halfW + 0.35) continue;
      const relSpeed = Math.abs(p.speed() - ob.speed * ob.dir);
      if (relSpeed < 5) continue;
      const last = this.nearMissMap.get(ob.id);
      if (last !== undefined && now - last < 1.8) continue;
      this.nearMissMap.set(ob.id, now);
      this.stats.nearMisses += 1;
      this.stats.nearMissPoints += 50;
      if (now - this.lastNearMissToast > 1.6) {
        this.lastNearMissToast = now;
        this.hud.toast('NYARIS! +50', 'nearmiss', 1400);
      }
      break; // at most one near-miss scoring per step
    }
  }

  computeCpStates() {
    const frac = CP_FRACTIONS;
    const p = this.player.progress;
    const lapIdx = Math.floor(Math.max(0, p) / this.track.L);
    const states = [];
    for (let k = 0; k < frac.length; k++) {
      const thr = lapIdx * this.track.L + frac[k] * this.track.L;
      if (p >= thr) states.push('done');
      else if (k === 0 || p >= lapIdx * this.track.L + frac[k - 1] * this.track.L) states.push('next');
      else states.push('');
    }
    return states;
  }

  currentScore() {
    const s = this.stats;
    return s.checkpointPoints + s.overtakePoints + s.driftPoints + s.nearMissPoints + s.finishBonus;
  }

  buildBreakdown() {
    const s = this.stats;
    const rows = [
      { label: `CHECKPOINT (${s.checkpoints}×)`, value: s.checkpointPoints },
      { label: `OVERTAKE (${s.overtakes}×)`, value: s.overtakePoints },
      { label: 'DRIFT & SLIP', value: s.driftPoints },
      { label: `NEAR MISS (${s.nearMisses}×)`, value: s.nearMissPoints },
      { label: 'BONUS FINISH', value: s.finishBonus },
      { label: 'BONUS KONDISI', value: s.durabilityBonus },
      { label: 'BERSIH TANPA BENTURAN', value: s.cleanBonus },
    ];
    const total = rows.reduce((a, b) => a + b.value, 0);
    rows.push({ label: 'TOTAL SKOR', value: total, total: true });
    return { rows, total };
  }

  finalizeRace() {
    if (this.state !== 'race') return;
    const player = this.player;
    // final order: finished racers by time, then unfinished by progress
    const order = this.racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a === player && b.finished) return 1;
      if (b === player && a.finished) return -1;
      return b.progress - a.progress;
    });
    const finalRank = order.indexOf(player) + 1;
    player.rank = finalRank;
    player.finished = true;
    if (player.finishTime == null) player.finishTime = this.raceTime;

    const s = this.stats;
    s.finishBonus = FINISH_BONUSES[Math.min(FINISH_BONUSES.length - 1, finalRank - 1)] || 800;
    s.durabilityBonus = Math.round(player.physics.durability * 4);
    s.cleanBonus = s.collisions === 0 ? 700 : 0;
    const { rows, total } = this.buildBreakdown();
    this.score = total;

    const orderData = order.map((r, i) => ({
      rank: i + 1,
      name: r.isPlayer ? (this.config.livery.driver || 'ARIF') : r.name,
      time: r.finished ? r.finishTime : null,
      isPlayer: r.isPlayer,
    }));

    this.finalResult = {
      rank: finalRank,
      time: player.finishTime,
      bestLap: this.bestLap,
      score: total,
      topSpeed: Math.max(s.topSpeed, player.physics.speedKmh()),
      durability: player.physics.durability,
      breakdown: rows,
      order: orderData,
      foot: finalRank === 1
        ? 'Juara jalanan Jakarta! Warung-warung Senopati ikut bersorak.'
        : 'Jalanan masih panjang. Gas lagi dan balas dendam di Senopati.',
    };

    this.state = 'finished';
    this.finishDelay = 1.35;
    this.hud.toast('FINISH!', 'finish', 1400);
    this.audio.chime('finish');
    this.world.flashFinish();
    this.cameraRig.addShake(0.25);
    this.effects.sparks.clear();
  }

  showResultsOverlay() {
    this.state = 'results';
    this.hud.showHud(false);
    this.hud.hideCountdown();
    this.hud.showResults(this.finalResult, this.config);
    this.effects.renderSpeedLines({ intensity: 0, boost: 0, drift: 0, time: this.time });
    this.audio.update(0.016, { racing: false, menu: true });
    // orbit camera starts from wherever the chase camera was
    const p = this.player.physics;
    this.cameraRig.orbitAngle = Math.atan2(this.cameraRig.pos.z - p.pos.y, this.cameraRig.pos.x - p.pos.x);
  }

  _logEvent(ev) {
    this.eventLog.push(ev);
    if (this.eventLog.length > 80) this.eventLog.shift();
  }

  // ───────────────────────── FX emission ─────────────────────────
  _emitFX(dt) {
    if (this.state === 'menu' || this.state === 'paused') return;
    const showSkids = this.state === 'race' || this.state === 'countdown';
    for (const r of this.racers) {
      if (!r.visual.group.visible) continue;
      const p = r.physics;
      const speed = p.speed();
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const tires = r.visual.getTireWorldPositions(r._tiresW || (r._tiresW = [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }]));

      // drift tire smoke + skids
      const slipAbs = Math.abs(p.slipAngle);
      const driftInt = clamp((slipAbs - 0.14) / 0.38, 0, 1);
      const hbInt = p.handbrake && speed > 6 ? clamp(speed / 30, 0.25, 1) * 0.65 : 0;
      const smokeInt = Math.max(p.drifting ? driftInt : 0, hbInt);
      if (smokeInt > 0.12 && speed > 5) {
        const rate = (r.isPlayer ? 27 : 15) * smokeInt;
        if (Math.random() < clamp(rate * dt, 0, 1)) {
          for (let k = 0; k < 2; k++) {
            if (Math.random() < 0.78) {
              const t = tires[2 + k];
              this.effects.driftSmoke(t.x + (Math.random() - 0.5) * 0.3, 0.27, t.z + (Math.random() - 0.5) * 0.3, smokeInt, [0.78, 0.74, 0.7]);
            }
          }
        }
        if (showSkids) this.effects.emitSkids(dt, tires, p.yaw, smokeInt, this.track);
      }

      // exhaust puffs / nitro sparks
      let ea = (this.accExhaust.get(r.id) || 0) + dt;
      const interval = p.nitroOn ? 0.027 : (p.throttle > 0.25 ? 0.05 : 0.11);
      if (ea >= interval) {
        ea = 0;
        const pipeCount = p.nitroOn ? 2 : 1;
        for (let k = 0; k < pipeCount; k++) {
          const side = pipeCount === 2 ? (k === 0 ? 0.4 : -0.4) : (Math.random() < 0.5 ? 0.4 : -0.4);
          const exx = p.pos.x - fx * 2.38 + Math.cos(p.yaw) * side;
          const exz = p.pos.y - fz * 2.38 - Math.sin(p.yaw) * side;
          this.effects.exhaustPuff(exx, 0.45, exz, fx, fz, p.nitroOn, p.durability);
        }
      }
      this.accExhaust.set(r.id, ea);

      // damage smoke from the bonnet
      if (p.durability < 48) {
        let da = (this.accDamage.get(r.id) || 0) + dt;
        const sev = clamp((48 - p.durability) / 48, 0.2, 1);
        if (da >= 0.12) {
          da = 0;
          const hx = p.pos.x + fx * 1.35, hz = p.pos.y + fz * 1.35;
          this.effects.damageSmoke(hx, 1.05, hz, sev, fx, fz);
        }
        this.accDamage.set(r.id, da);
      }
    }
  }

  // ───────────────────────── camera / audio / HUD each frame ─────────────────────────
  updateCamera(dt) {
    const state = this.state === 'finished' ? 'results' : this.state;
    const p = this.player.physics;
    this.world.setShadowTarget({ x: p.pos.x, z: p.pos.y });
    const opts = {
      state,
      time: this.time,
      nitro01: this.player.nitroVis,
      drift01: clamp(Math.abs(p.slipAngle) / 0.55, 0, 1),
      steer: clamp(p.steerAngle / CAR_CONST.steerMax, -1, 1),
      rumble: this.playerRumble,
    };
    this.cameraRig.update(dt, this.player, opts);
  }

  updateAudio(dt) {
    const p = this.player.physics;
    const gi = p.gearInfo();
    const state = this.state;
    const racing = state === 'race';
    const menuIdle = state === 'menu' || state === 'results' || state === 'finished' || state === 'paused';
    this.audio.update(dt, {
      racing,
      locked: state === 'countdown',
      speedKmh: p.speedKmh(),
      throttle: racing ? p.throttle : 0,
      rpm: gi.rpm,
      gear: gi.gear,
      nitro01: racing && p.nitroOn ? 1 : 0,
      slipDeg: racing ? Math.abs(p.slipAngle) * 180 / Math.PI : 0,
      handbrake: racing ? p.handbrake : false,
      durability: p.durability,
      menu: menuIdle,
    });
  }

  updateHUD() {
    if (this.state === 'menu' || this.state === 'paused' || this.state === 'results') return;
    const p = this.player.physics;
    const gi = p.gearInfo();
    this.hud.updateRace({
      speedKmh: p.speedKmh(),
      gear: gi.gear,
      rpm: gi.rpm,
      nitro: p.nitroTanks,
      nitroBurn: p.nitroOn,
      durability: p.durability,
      rank: this.player.rank,
      lap: this.lap,
      laps: this.laps,
      progress: this.player.progress,
      score: this.currentScore(),
      raceTime: this.raceTime,
      lapTime: this.lastLapTime,
      cpStates: this.computeCpStates(),
      collisions: this.stats.collisions,
    });
    this.hud.drawMinimap({
      racers: this.racers,
      traffic: this.traffic,
      hazards: this.traffic.hazards,
      cpFractions: CP_FRACTIONS,
      state: this.state,
    });
  }

  updateSpeedLines() {
    const p = this.player.physics;
    let intensity = 0, boost = 0, drift = 0;
    if (this.state === 'race' || this.state === 'finished') {
      const kmh = p.speedKmh();
      intensity = clamp((kmh - 70) / 155, 0, 1) * 0.82 + (p.nitroOn ? 0.22 : 0);
      boost = this.player.nitroVis;
      drift = p.drifting ? 1 : 0;
    }
    this.effects.renderSpeedLines({ intensity, boost, drift, time: this.time });
    this.effects.speedLines.wrap.style.opacity = String(clamp(0.28 + intensity * 0.64, 0, 0.95));
  }

  // ───────────────────────── debug / test helpers ─────────────────────────
  debugState() {
    const p = this.player.physics;
    const t = this.track;
    return {
      state: this.state,
      raceTime: this.raceTime,
      cdElapsed: this.cdElapsed,
      cdStage: this.cdStage,
      lap: this.lap,
      laps: this.laps,
      raceLaps: this.laps,
      score: this.currentScore(),
      stats: { ...this.stats },
      player: {
        progress: this.player.progress,
        s: this.player.loc.s,
        lat: this.player.loc.lat,
        speedKmh: p.speedKmh(),
        yaw: p.yaw,
        durability: p.durability,
        nitro: [...p.nitroTanks],
        drifting: p.drifting,
        slipDeg: p.slipAngle * 180 / Math.PI,
        nitroOn: p.nitroOn,
        collisions: p.collisions,
        rank: this.player.rank,
        finished: this.player.finished,
        finishTime: this.player.finishTime,
        x: p.pos.x, z: p.pos.y,
      },
      rivals: this.rivals.map((r) => ({
        name: r.name, progress: r.progress, s: r.loc.s, lat: r.loc.lat,
        speedKmh: r.physics.speedKmh(), durability: r.physics.durability,
        nitro: [...r.physics.nitroTanks], finished: r.finished, finishTime: r.finishTime, rank: r.rank,
        lane: r.ai.lane, targetOffset: r.ai.targetOffset, hazardDodge: r.ai.hazardDodge,
        throttle: r.physics.throttle, brake: r.physics.brake, steer: r._aiInput?.steer ?? 0, nitroOn: r.physics.nitroOn,
        collisions: r.physics.collisions, x: r.physics.pos.x, z: r.physics.pos.y,
        stuck: r.ai.stuck,
      })),
      traffic: {
        ...this.traffic.stats(),
        avgForward: this.traffic.vehicles.filter((v) => v.dir === 1).reduce((a, v) => a + v.speed, 0) / Math.max(1, this.traffic.vehicles.filter((v) => v.dir === 1).length),
      },
      world: {
        buildings: this.world.buildingCount,
        lamps: this.world.lampCount,
        pedestrians: this.world.pedestrianCount,
        billboards: this.world.billboards.length,
        gates: this.world.gates.length,
      },
      fps: this.fpsEma,
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      finishDelay: this.finishDelay,
      eventLog: this.eventLog.slice(-28),
      resultsVisible: !this.hud.el.results.classList.contains('hidden'),
      menuVisible: !this.hud.el.menu.classList.contains('hidden'),
      hudVisible: !this.hud.el.hud.classList.contains('hidden'),
      finalResult: this.finalResult,
    };
  }
}
