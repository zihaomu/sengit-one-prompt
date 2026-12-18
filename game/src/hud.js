// DOM HUD, overlays, minimap, speedometer, config studio and results presentation.
import { htmlText, clamp, formatTime, hexToInt } from './utils.js';
import { ROAD } from './track.js';

const $ = (id) => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';

export class HUD {
  constructor(track, config) {
    this.track = track;
    this.config = config;
    this.el = {
      hud: $('hud'),
      lap: $('lap'), lapTotal: $('lapTotal'), cpDots: $('checkpoint-dots'),
      score: $('score'), rank: $('rank'), rankTotal: $('rankTotal'), rankDriver: $('rank-driver'),
      timer: $('timer'), lapTime: $('lap-time'), tickerText: $('ticker-text'),
      speed: $('speed'), gear: $('gear'), needle: $('needle'), progress: $('speedo-progress'), ticks: $('speedo-ticks'),
      nitroA: $('nitroA'), nitroB: $('nitroB'), nitroState: $('nitro-state'),
      durFill: $('durability-fill'), durLabel: $('durability-label'), durNum: $('durability-num'), damageNote: $('damage-note'),
      minimap: $('minimap'), messages: $('messages'), combo: $('combo-tag'),
      boostOverlay: $('boost-overlay'), vignette: $('vignette'),
      countdown: $('countdown'), cdNum: $('countdown-num'), cdSub: $('countdown-sub'),
      menu: $('menu'), menuInfo: $('menu-info'), btnAudio: $('btn-audio'),
      config: $('config-panel'), sponsorFields: $('sponsor-fields'), lvDriver: $('lv-driver'), lvNumber: $('lv-number'),
      lvDecal: $('lv-decal'), lvSponsor: $('lv-sponsor'), lvPrimary: $('lv-primary'), lvSecondary: $('lv-secondary'), lvAccent: $('lv-accent'),
      liveryPreview: $('livery-preview'),
      results: $('results'), resTitle: $('results-title'), resRank: $('result-rank'), resRankWord: $('result-rank-word'),
      resTime: $('result-time'), resBestLap: $('result-best-lap'), resScore: $('result-score'), resTopSpeed: $('result-top-speed'),
      resBreakdown: $('result-breakdown'), resOrder: $('result-order'), resFoot: $('result-foot'),
      pause: $('pause'), loading: $('loading'), loadingFill: $('loading-fill'), loadingText: $('loading-text'),
      fatal: $('fatal'),
    };
    this.minimapCtx = this.el.minimap.getContext('2d');
    this.mapBounds = this.computeMapBounds();
    this.toastTimers = [];
    this._buildTicks();
    this._bindFormPreview();
    this._tickerText = '';
    this.el.lapTotal.textContent = config.game.laps;
    this.el.rankTotal.textContent = '6';
  }

  computeMapBounds() {
    const xs = this.track.px, zs = this.track.pz;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < xs.length; i++) {
      minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
      minZ = Math.min(minZ, zs[i]); maxZ = Math.max(maxZ, zs[i]);
    }
    const W = 240, H = 160, padX = 16, padY = 12;
    const sx = (W - padX * 2) / (maxX - minX);
    const sz = (H - padY * 2) / (maxZ - minZ);
    const s = Math.min(sx, sz);
    const ox = (W - (maxX - minX) * s) / 2;
    const oz = (H - (maxZ - minZ) * s) / 2;
    return { minX, minZ, s, ox, oz };
  }

  toMap(x, z) {
    const b = this.mapBounds;
    return [b.ox + (x - b.minX) * b.s, b.oz + (z - b.minZ) * b.s];
  }

  _buildTicks() {
    const g = this.el.ticks;
    while (g.firstChild) g.removeChild(g.firstChild);
    const majorLabels = new Set([0, 40, 80, 120, 160, 200, 240, 280]);
    for (let i = 0; i <= 14; i++) {
      const f = i / 14;
      const speed = f * 280;
      const ang = (-130 + f * 260) * Math.PI / 180;
      const major = i % 2 === 0;
      const r0 = major ? 70 : 76, r1 = 85;
      const x0 = 110 + Math.sin(ang) * r0, y0 = 110 - Math.cos(ang) * r0;
      const x1 = 110 + Math.sin(ang) * r1, y1 = 110 - Math.cos(ang) * r1;
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', x0.toFixed(1)); line.setAttribute('y1', y0.toFixed(1));
      line.setAttribute('x2', x1.toFixed(1)); line.setAttribute('y2', y1.toFixed(1));
      if (major) line.setAttribute('class', 'major');
      g.appendChild(line);
      if (major && majorLabels.has(speed)) {
        const tx = document.createElementNS(SVG_NS, 'text');
        tx.setAttribute('x', (110 + Math.sin(ang) * 57).toFixed(1));
        tx.setAttribute('y', (110 - Math.cos(ang) * 57 + 4).toFixed(1));
        tx.textContent = String(speed);
        g.appendChild(tx);
      }
    }
  }

  _bindFormPreview() {
    const update = () => {
      const p = this.el.liveryPreview.style;
      p.setProperty('--lp-primary', this.el.lvPrimary.value || '#ff5a1f');
      p.setProperty('--lp-secondary', this.el.lvSecondary.value || '#f7f2e8');
      p.setProperty('--lp-accent', this.el.lvAccent.value || '#25f4ee');
      const q = this.el.liveryPreview.querySelector.bind(this.el.liveryPreview);
      q('.lp-number').textContent = this.el.lvNumber.value || '07';
      q('.lp-name').textContent = this.el.lvDriver.value || 'ARIF';
      q('.lp-decal').textContent = this.el.lvDecal.value || 'SENGIT RACING';
    };
    ['lvDriver', 'lvNumber', 'lvDecal', 'lvPrimary', 'lvSecondary', 'lvAccent'].forEach((id) => {
      this.el[id].addEventListener('input', update);
      this.el[id].addEventListener('change', update);
    });
    this._formPreviewUpdate = update;
  }

  fillConfigForm(cfg) {
    // sponsor rows
    const sf = this.el.sponsorFields;
    sf.innerHTML = '';
    const header = document.createElement('div');
    header.className = 'sponsor-header';
    header.innerHTML = '<span>NO</span><span>NAMA SPONSOR</span><span>TAGLINE BILLBOARD</span><span>WARNA</span><span>AKSEN</span>';
    header.style.cssText = 'display:grid;grid-template-columns:30px 1.1fr 1.5fr 70px 58px;gap:7px;font-size:9px;letter-spacing:1.3px;color:#8a9cb0;font-weight:600;margin:0 9px 5px;';
    sf.appendChild(header);
    cfg.sponsors.forEach((s, i) => {
      const row = document.createElement('div');
      row.className = 'sponsor-row';
      row.dataset.index = i;
      const idx = document.createElement('span'); idx.className = 's-idx'; idx.textContent = String(i + 1).padStart(2, '0');
      const name = document.createElement('input'); name.type = 'text'; name.className = 's-name'; name.value = s.name; name.maxLength = 28; name.placeholder = 'Nama sponsor';
      const tag = document.createElement('input'); tag.type = 'text'; tag.className = 's-tag'; tag.value = s.tagline; tag.maxLength = 44; tag.placeholder = 'Tagline billboard';
      const color = document.createElement('input'); color.type = 'color'; color.className = 's-color'; color.value = s.color;
      const accent = document.createElement('input'); accent.type = 'color'; accent.className = 's-accent'; accent.value = s.accent;
      row.append(idx, name, tag, color, accent);
      sf.appendChild(row);
    });
    // livery
    this.el.lvDriver.value = cfg.livery.driver;
    this.el.lvNumber.value = cfg.livery.number;
    this.el.lvDecal.value = cfg.livery.decal;
    this.el.lvPrimary.value = cfg.livery.primary;
    this.el.lvSecondary.value = cfg.livery.secondary;
    this.el.lvAccent.value = cfg.livery.accent;
    const sel = this.el.lvSponsor;
    sel.innerHTML = '';
    cfg.sponsors.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.name; opt.textContent = s.name;
      if (s.name === cfg.livery.sponsor) opt.selected = true;
      sel.appendChild(opt);
    });
    if (!sel.value && cfg.sponsors.length) sel.value = cfg.sponsors[0].name;
    this._formPreviewUpdate();
  }

  readConfigForm(baseCfg) {
    const sponsors = [];
    this.el.sponsorFields.querySelectorAll('.sponsor-row').forEach((row, i) => {
      const prev = baseCfg.sponsors[i] || {};
      const name = (row.querySelector('.s-name').value || prev.name || `SPONSOR ${i + 1}`).toUpperCase().slice(0, 28);
      const initials = name.replace(/[^A-Za-z]/g, '').slice(0, 2) || 'SP';
      sponsors.push({
        name,
        tagline: (row.querySelector('.s-tag').value || prev.tagline || '').toUpperCase().slice(0, 44),
        color: row.querySelector('.s-color').value,
        accent: row.querySelector('.s-accent').value,
        logo: (prev.name === name && prev.logo) ? prev.logo : initials.toUpperCase(),
      });
    });
    let sponsorPick = this.el.lvSponsor.value || sponsors[0]?.name || 'SENGIT';
    if (!sponsors.some((s) => s.name === sponsorPick)) sponsorPick = sponsors[0]?.name || 'SENGIT';
    return {
      ...baseCfg,
      sponsors,
      livery: {
        driver: (this.el.lvDriver.value || 'ARIF').toUpperCase().slice(0, 12),
        number: (this.el.lvNumber.value || '07').toUpperCase().slice(0, 3),
        decal: (this.el.lvDecal.value || 'SENGIT RACING').toUpperCase().slice(0, 24),
        primary: this.el.lvPrimary.value,
        secondary: this.el.lvSecondary.value,
        accent: this.el.lvAccent.value,
        sponsor: sponsorPick,
      },
    };
  }

  setupPlayerInfo(livery) {
    this.el.rankDriver.textContent = livery.driver || 'ARIF';
    this.el.lapTotal.textContent = this.config.game.laps;
    this.setTicker(this.config);
  }

  setTicker(cfg) {
    const names = cfg.sponsors.map((s) => s.name).filter(Boolean);
    if (!names.length) return;
    const repeated = [];
    for (let i = 0; i < 3; i++) repeated.push(...names);
    const html = `<b>DISPONSORI OLEH</b> &nbsp; ${repeated.map(htmlText).join(' &nbsp;•&nbsp; ')} &nbsp;•&nbsp; ${htmlText(cfg.game.title || 'SENGIT')} JAKARTA RUSH`;
    this.el.tickerText.innerHTML = html;
    this._tickerText = names.join(' ');
  }

  setMenuInfo(cfg, extras = {}) {
    const cells = [
      ['PANJANG SIRKUIT', extras.trackKm ?? '1,98 km'],
      ['PUTARAN', String(cfg.game.laps)],
      ['PEMBALAP', '6 (1 + 5 AI)'],
      ['LALU LINTAS', extras.vehicles ? `${extras.vehicles}+ kendaraan` : 'jam pulang kerja'],
    ];
    this.el.menuInfo.innerHTML = cells.map(([a, b]) => `<div class="info-cell"><span>${a}</span><b>${b}</b></div>`).join('');
  }

  setAudioLabel(muted) {
    this.el.btnAudio.textContent = muted ? 'SUARA: BISU' : 'SUARA: SIAP';
  }

  showHud(show) {
    this.el.hud.classList.toggle('hidden', !show);
    const tc = document.getElementById('touch-controls');
    if (tc) tc.classList.toggle('hidden', !show);
  }

  hideCountdown() { this.el.countdown.classList.add('hidden'); }

  showCountdown(text, sub = '', go = false) {
    const cd = this.el.countdown;
    cd.classList.remove('hidden');
    const num = this.el.cdNum;
    num.textContent = text;
    num.classList.toggle('go', go);
    // restart pop animation
    num.style.animation = 'none';
    void num.offsetWidth;
    num.style.animation = '';
    this.el.cdSub.textContent = sub;
    const s = this.el.cdSub;
    s.style.animation = 'none';
    void s.offsetWidth;
    s.style.animation = '';
  }

  setCombo(text) {
    const c = this.el.combo;
    if (text) { c.textContent = text; c.classList.add('on'); }
    else c.classList.remove('on');
  }

  toast(text, kind = 'info', duration = 2200) {
    const div = document.createElement('div');
    div.className = `toast ${kind}`;
    div.textContent = text;
    div.style.animationDuration = '0.22s';
    this.el.messages.appendChild(div);
    // cap the number of visible toasts
    while (this.el.messages.children.length > 4) this.el.messages.removeChild(this.el.messages.firstChild);
    const timer = setTimeout(() => {
      div.classList.add('out');
      setTimeout(() => { if (div.parentNode) div.parentNode.removeChild(div); }, 330);
    }, duration);
    this.toastTimers.push(timer);
  }

  clearToasts() {
    this.el.messages.innerHTML = '';
    for (const t of this.toastTimers) clearTimeout(t);
    this.toastTimers = [];
  }

  updateRace(s) {
    // s: {speedKmh, gear, rpm, nitro:[a,b], nitroBurn, durability, rank, lap, laps, progress, score, raceTime, lapTime, cpStates, collisions, drifting, driftCombo}
    const speed = clamp(s.speedKmh, 0, 280);
    this.el.speed.textContent = String(Math.round(s.speedKmh));
    this.el.gear.textContent = String(s.gear);
    this._setNeedle(speed);
    this.el.lap.textContent = String(Math.min(s.laps, Math.max(1, s.lap)));
    this.el.score.textContent = Math.round(s.score).toLocaleString('id-ID');
    this.el.rank.textContent = String(s.rank);
    this.el.timer.textContent = formatTime(s.raceTime);
    this.el.lapTime.textContent = s.lapTime != null ? formatTime(s.lapTime) : '--:--.--';

    // checkpoint dots for current lap
    if (s.cpStates) {
      const dots = this.el.cpDots.children;
      if (dots.length !== s.cpStates.length) {
        this.el.cpDots.innerHTML = '';
        for (const st of s.cpStates) {
          const d = document.createElement('span');
          d.className = 'cp-dot' + (st === 'done' ? ' done' : st === 'next' ? ' next' : '');
          this.el.cpDots.appendChild(d);
        }
      } else {
        s.cpStates.forEach((st, i) => { dots[i].className = 'cp-dot' + (st === 'done' ? ' done' : st === 'next' ? ' next' : ''); });
      }
    }

    // nitro tubes
    this.el.nitroA.style.height = `${clamp(s.nitro[0], 0, 100)}%`;
    this.el.nitroB.style.height = `${clamp(s.nitro[1], 0, 100)}%`;
    const totalN = s.nitro[0] + s.nitro[1];
    const ns = this.el.nitroState;
    if (s.nitroBurn && totalN > 1) { ns.textContent = 'BOOST!'; ns.className = 'nitro-state burn'; }
    else if (totalN < 1) { ns.textContent = 'HABIS'; ns.className = 'nitro-state low'; }
    else { ns.textContent = s.nitroBurn ? 'BOOST!' : 'SIAP'; ns.className = 'nitro-state' + (s.nitroBurn ? ' burn' : ''); }

    // durability
    const dur = clamp(s.durability, 0, 100);
    this.el.durFill.style.width = `${dur}%`;
    this.el.durNum.textContent = `${Math.round(dur)}%`;
    let label = 'PRIMA', cls = 'cond-label';
    if (dur <= 25) { label = 'KRITIS'; cls += ' critical'; }
    else if (dur <= 50) { label = 'RUSAK'; cls += ' bad'; }
    else if (dur <= 75) { label = 'BARET'; cls += ' warn'; }
    this.el.durLabel.textContent = label;
    this.el.durLabel.className = cls;
    this.el.damageNote.textContent = s.collisions > 0 ? `${s.collisions} BENTURAN` : 'BEBAS BENTURAN';

    this.el.boostOverlay.classList.toggle('on', !!s.nitroBurn);
    this.el.vignette.classList.toggle('boost', !!s.nitroBurn || speed > 190);
  }

  _setNeedle(speed) {
    const f = clamp(speed / 280, 0, 1);
    const angle = -130 + f * 260;
    this.el.needle.setAttribute('transform', `rotate(${angle.toFixed(1)} 110 110)`);
    const len = 400;
    this.el.progress.setAttribute('stroke-dasharray', String(len));
    this.el.progress.setAttribute('stroke-dashoffset', String(len * (1 - f)));
  }

  drawMinimap(ctxData) {
    // ctxData: {racers, traffic, hazards, cpFractions, state}
    const c = this.minimapCtx;
    const W = 240, H = 160;
    c.clearRect(0, 0, W, H);
    // subtle grid backdrop
    c.fillStyle = 'rgba(8,14,22,0.5)';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(80,110,130,0.08)';
    c.lineWidth = 1;
    for (let x = 0; x <= W; x += 24) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 0; y <= H; y += 24) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }

    const track = this.track;
    const step = Math.max(2, Math.floor(track.count / 180));
    const path = new Path2D();
    for (let i = 0; i <= track.count; i += step) {
      const idx = i % track.count;
      const [x, y] = this.toMap(track.px[idx], track.pz[idx]);
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    }
    path.closePath();
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(24,40,58,0.98)'; c.lineWidth = 7.4; c.stroke(path);
    c.strokeStyle = 'rgba(92,116,138,0.95)'; c.lineWidth = 2.2; c.stroke(path);
    c.setLineDash([3, 4]);
    c.strokeStyle = 'rgba(255,205,120,0.8)'; c.lineWidth = 0.9; c.stroke(path);
    c.setLineDash([]);

    // finish & checkpoints markers
    const mark = (s, color, size = 3) => {
      const [x, y] = this.toMap(track.px[track.idxAt(s)], track.pz[track.idxAt(s)]);
      c.fillStyle = color;
      c.beginPath(); c.arc(x, y, size, 0, Math.PI * 2); c.fill();
    };
    mark(0, '#ffc14a', 3.2);
    for (const f of ctxData.cpFractions) mark(f * track.L, '#3af3e4', 2.6);

    // hazards
    if (ctxData.hazards) {
      for (const h of ctxData.hazards) {
        const [x, y] = this.toMap(h.pos.x, h.pos.y);
        c.fillStyle = 'rgba(255,110,40,0.85)';
        c.fillRect(x - 1.7, y - 1.7, 3.4, 3.4);
      }
    }
    // traffic speckles
    if (ctxData.traffic) {
      for (const v of ctxData.traffic.vehicles) {
        const [x, y] = this.toMap(v.pos.x, v.pos.y);
        c.fillStyle = v.dir === 1 ? 'rgba(190,205,220,0.42)' : 'rgba(255,130,95,0.36)';
        c.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    }

    // racers
    if (ctxData.racers) {
      for (const r of ctxData.racers) {
        const p = r.physics.pos;
        const [x, y] = this.toMap(p.x, p.y);
        if (r.isPlayer) {
          c.fillStyle = '#ff6b1a';
          c.strokeStyle = '#fff3dc'; c.lineWidth = 1.6;
          c.beginPath(); c.arc(x, y, 4.6, 0, Math.PI * 2); c.fill(); c.stroke();
          // heading tick
          const fx = Math.sin(r.physics.yaw), fz = Math.cos(r.physics.yaw);
          c.strokeStyle = '#fff3dc'; c.lineWidth = 2;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + fx * 9, y + fz * 9); c.stroke();
        } else {
          c.fillStyle = r.livery?.primary || '#38d7ff';
          c.strokeStyle = 'rgba(4,8,13,0.9)'; c.lineWidth = 1.3;
          c.beginPath(); c.arc(x, y, 3.1, 0, Math.PI * 2); c.fill(); c.stroke();
          c.fillStyle = '#fff4d6';
          c.beginPath(); c.arc(x, y, 0.9, 0, Math.PI * 2); c.fill();
        }
      }
    }
    // compass / label
    c.fillStyle = 'rgba(255,190,120,0.82)';
    c.font = '600 9px "Rajdhani", Arial';
    c.textAlign = 'right';
    c.fillText('SENOPATI ▸', W - 10, H - 8);
  }

  showMenu(cfg, extras) {
    this.el.results.classList.add('hidden');
    this.el.pause.classList.add('hidden');
    this.el.config.classList.add('hidden');
    this.el.menu.classList.remove('hidden');
    this.setMenuInfo(cfg, extras);
    this.setTicker(cfg);
    this.setAudioLabel(false);
  }

  hideMenu() { this.el.menu.classList.add('hidden'); }
  showConfig(cfg) {
    this.fillConfigForm(cfg);
    this.el.config.classList.remove('hidden');
  }
  hideConfig() { this.el.config.classList.add('hidden'); }
  showPause(show) { this.el.pause.classList.toggle('hidden', !show); }

  showResults(data, cfg) {
    const el = this.el;
    el.menu.classList.add('hidden');
    el.config.classList.add('hidden');
    el.pause.classList.add('hidden');
    el.results.classList.remove('hidden');
    el.resTitle.textContent = data.rank === 1 ? 'JUARA!' : 'FINISH!';
    el.resRank.textContent = String(data.rank);
    el.resRank.querySelector('small')?.remove?.();
    // ensure "/6" exists
    const rankBox = el.resRank.parentElement;
    rankBox.innerHTML = `<span id="result-rank">${data.rank}</span><small>/6</small>`;
    el.resRank = $('result-rank');
    const words = { 1: 'JUARA', 2: 'RUNNER-UP', 3: 'PODIUM', 4: 'PENANTANG', 5: 'PEJUANG GIGIH', 6: 'PEMULA PEMBERANI' };
    el.resRankWord.textContent = words[data.rank] || 'FINISH';
    el.resTime.textContent = formatTime(data.time);
    el.resBestLap.textContent = data.bestLap ? formatTime(data.bestLap) : '--:--.--';
    el.resScore.textContent = Math.round(data.score).toLocaleString('id-ID');
    el.resTopSpeed.textContent = String(Math.round(data.topSpeed));
    // breakdown
    let bhtml = '<thead><tr><th>RINCIAN SKOR</th><th>POIN</th></tr></thead><tbody>';
    for (const row of data.breakdown) {
      if (row.total) bhtml += `<tr class="total"><td>${row.label}</td><td>${Math.round(row.value).toLocaleString('id-ID')}</td></tr>`;
      else bhtml += `<tr><td>${row.label}</td><td>${Math.round(row.value).toLocaleString('id-ID')}</td></tr>`;
    }
    bhtml += '</tbody>';
    el.resBreakdown.innerHTML = bhtml;
    // finish order
    let ohtml = '<thead><tr><th>POS</th><th>PEMBALAP</th><th>WAKTU</th></tr></thead><tbody>';
    for (const o of data.order) {
      ohtml += `<tr class="${o.isPlayer ? 'me' : ''}"><td>${o.rank}</td><td>${htmlText(o.name)}</td><td>${o.time != null ? formatTime(o.time) : '—'}</td></tr>`;
    }
    ohtml += '</tbody>';
    el.resOrder.innerHTML = ohtml;
    el.resFoot.textContent = data.foot || 'Terima kasih sudah balapan di jalanan Jakarta.';
  }

  hideResults() { this.el.results.classList.add('hidden'); }

  showLoading(text, progress) {
    this.el.loading.classList.remove('hidden');
    if (text) this.el.loadingText.textContent = text;
    if (progress != null) this.el.loadingFill.style.width = `${clamp(progress, 0, 100)}%`;
  }
  hideLoading() {
    this.el.loading.classList.add('hidden');
  }
  showFatal(message) {
    this.el.fatal.classList.remove('hidden');
    this.el.fatal.innerHTML = `<div class="fatal-inner"><h2>⚠ ERROR</h2><p>${htmlText(message)}</p></div>`;
  }
}
