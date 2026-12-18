# SENGIT — Jakarta Rush

**SENGIT** adalah game balap jalanan 3D orisinal berbasis **Three.js**, berlatar Senopati–Kemang–Sudirman, Jakarta Selatan saat jam pulang kerja. Gaya pengendaliannya mengacu pada rasa arcade racing era PS2 (Burnout): akselerasi cepat, grip yang “tanam”, mudah melakukan powerslide, rem tangan untuk drift, nitro ganda dengan api knalpot, kamera chase dengan FOV dinamis, jalanan padat kendaraan lokal, dan benturan yang merusakkan mobil.

Semua dunia, sirkuit, bangunan, warung, bus kota, angkot, ojek, papan iklan, tekstur dan musik dibuat secara prosedural di dalam proyek ini. Model kendaraan lalu lintas, beberapa properti jalan, tekstur PBR aspal/trotoar, HDRI senja, serta sampel suara mesin/ban/benturan memakai aset berlisensi terbuka (CC0 / CC-BY 3.0 / SIL OFL) — lihat [CREDITS.md](CREDITS.md).

## Menjalankan

Butuh Node.js 18+ (diuji dengan Node 26) dan browser berbasis Chromium dengan WebGL.

```bash
npm install
npm run dev          # http://127.0.0.1:5173
# produksi
npm run build
npm run preview      # http://127.0.0.1:4180 (port 4173 dipakai proses lain di mesin pengembangan)
```

Halaman pertama akan memuat font, PBR, HDRI, model, dan suara; setelah itu menu utama tampil.

## Kontrol

| Aksi | Keyboard |
| --- | --- |
| Gas | `W` / `↑` |
| Rem / mundur | `S` / `↓` |
| Setir | `A` / `D` atau `←` / `→` |
| Drift (rem tangan) | `SPASI` |
| Nitro | `SHIFT` |
| Pause / jeda | `ESC` atau `P` |
| Balap ulang | `R` |
| Bisukan suara | `M` |
| Mulai dari menu | `Enter` / klik **MULAI BALAP** |

Ponsel/tablet dengan layar sentuh mendapat tombol pad Gas/Rem/Setir/Drift/Nitro di atas HUD. Tombol overlay menu/results/pause juga bisa diklik.

## Alur Permainan

1. **Menu utama**: info sirkuit, kontrol, studio kustomisasi. Latar 3D memperlihatkan gerbang FINISH, jalan, dan lalu lintas senja.
2. **Countdown**: `3 → 2 → 1 → GO!` dengan beep; sambil menunggu, peserta menahan mobil di grid. Mulai baris depan: 5 rival AI, kamu paling belakang.
3. **Balapan (default 2 putaran, sirkuit 1,98 km)**:
   - 3 checkpoint per putaran (SENOPATI, KEMANG RAYA, SUDIRMAN) memberi +500 poin, mengisi +35 ke tiap tabung nitro, dan menyalakan gerbang neon.
   - Overtake memberi +250 per posisi; drift mengisi nitro dan mencetak poin dengan combo; nyaris menabrak kendaraan memberi +50; finish memberi bonus posisi, kondisi mobil, dan bonus bersih tanpa benturan.
   - Tabung nitro ganda (DUAL-TUBE) mengisi perlahan, lebih cepat saat drift, dan terisi saat checkpoint. Tabung menyusut saat `BOOST!` dan api keluar dari **dua pipa knalpot**.
   - Benturan kendaraan, pembatas jalan, dan hazard menghasilkan kerusakan durability; mobil yang rusak kehilangan tenaga dan memunculkan asap dari kap mesin. Durability 0 = mesin sekarat.
4. **Finish & hasil**: setelah pemain melewati garis FINISH, hasil menampilkan posisi akhir, waktu total, putaran tercepat, top speed, rincian poin, ke-6 pembalap, lalu tombol **BALAP LAGI** dan **MENU UTAMA**.
5. **Jeda**: `ESC` membekukan simulasi; tombol LANJUT / BALAP LAGI / MENU UTAMA tersedia.

### Lawan AI

5 pembalap AI (RAKA, DIMAS, SARI, BIMA, NADIA) punya skill, agresi, warna, dan preferensi lajur berbeda. Pengendalinya memakai *inverse pure-pursuit* yang mengoreksi respons setir mobil di tiap kecepatan, ditambah:

- pemilihan lajur berbasis *time-to-collision* terhadap lalu lintas, pembalap lain, hazard pinggir jalan;
- pengereman/following di belakang lalu lintas ketika lajur aman belum tersedia, dan menyalip saat celah terbuka;
- *hazard dodge* lateral pada mobil tertutup di bahu lajur cepat;
- nitro otomatis di lintasan lurus saat mengejar pemain;
- *rubber-banding* halus agar rombongan tetap kompetitif;
- pemulihan saat terjepit/diam (stuck recovery), serta pemosisian grid dengan “launch grace” agar start tidak saling menyeruduk.

## Fitur Utama

- **Rendering**: WebGLRenderer dengan ACES tone mapping, HDRI Poly Haven sebagai environment PBR, tekstur aspal/trotoar PBR (diffuse/normal/roughness), sky dome shader senja berawan + glow matahari rendah, lamps, neon, fog eksponensial, dan bayangan dinamis yang mengikuti pemain.
- **Dunia**: 197 bangunan bergaya ruko, shophouse, warung, kolonial, dan menara kaca; masjid agung berkubah; pos polisi; 30 lampu jalan; 58 pejalan kaki instanced; 26 tanaman pot; 10 warung kaki lima dengan uap; 8 papan iklan sponsor; 4 gerbang (FINISH + 3 checkpoint); 3 gapura arah; rambu jalan & rambu lalu lintas Indonesia; tanda jalan kuning, lajur putus-putus, garis start/finish kotak-kotak, panah lajur.
- **Lalu lintas**: 72 kendaraan bergerak: sedan, SUV, taksi, van, pikap/box truck, truk sampah, ambulans, polisi (Kenney CC0), plus bus kota oranye/merah/biru, angkot, dan ojek bermotor dengan pengemudi. Lajur dalam arah balap (-1.9 m) berisi antrean macet dengan car-following dan kecepatan stop-and-go; lajur tengah (-5.5 m) punya beberapa kendaraan lambat sebagai tantangan menyalip; lajur luar (-9.1 m) bebas arus tetapi berisi 4 hazard mobil tertutup di bahu. Tiga lajur berlawanan (+1.9/+5.5/+9.1 m) berisi lalu lintas datang. Trafik arah berlawanan dan lajur macet tetap terlihat padat di seluruh sirkuit.
- **Fisika**: model arcade dengan grip lateral eksponensial, drift-assist saat belok tajam di kecepatan tinggi, rem tangan, rem/mundur, drag linear+kuadrat, batas kecepatan normal/nitro, penalti durability, tabrakan OBB SAT dengan impuls, massa kendaraan berbeda, perpindahan posisi, kerusakan, dan koefisien penalti wall/hazard.
- **Kamera**: chase kamera pihak ketiga dengan lag posisi, look-ahead, roll, dynamic FOV (≈56°→85°), shake akibat nitro/benturan/rumble tepi jalan, mode orbit sinematik saat hasil, shot pendirian saat menu.
- **Efek**: partikel GPU (asap drift, asap knalpot, percikan nitro/benturan, debu, uap warung), skidmark instanced, api nitro shader dua pipa, glow sprite, lampu nitro, speed-line overlay 2D canvas, boost overlay/vignette, toast HUD.
- **Suara (WebAudio)**: sampel loop mesin (CC0), sampel ban (CC-BY 3.0), sampel akselerasi/handbrake/horn/engine start, lapisan osilator mesin sintetis, wind, nitro hiss/turbo whine/rumble, impact sample + thump + scrape, countdown beep, chime checkpoint/overtake, fanfare finish, klakson lalu lintas sesekali, dan loop musik city-pop orisinal yang disintesis offline.
- **HUD**: panel lap/skor/waktu/putaran terakhir, badge POSISI, ticker sponsor, speedometer SVG 0–280 km/j (needle, arc, ticks, gigi), dua tabung nitro, bar durability bersegmen + label PRIMA/BARET/RUSAK/KRITIS, minimap live (sirkuit, checkpoint, hazard, lalu lintas, pembalap), toast, combo drift/nitro, countdown layar penuh, overlay menu/config/results/pause, dan HUD responsif untuk layar sempit + kontrol sentuh.
- **Kustomisasi**: studio sponsor (nama, tagline, warna, aksen; logo diambil dari inisial bila nama berubah) dan livery mobil (pembalap, nomor, warna utama/aksen/neon, decal, sponsor utama). Semua 8 billboard, spanduk FINISH, ticker HUD, warna cat, stiker bodi, nomor, dan plat nomor diperbarui langsung. Konfigurasi disimpan di `localStorage` dan bisa di-reset ke `/game-config.json` default.
- **Stabilitas**: simulasi langkah tetap 1/60 dengan akumulator (maks. 4 sub-langkah per frame), dt di-clamp; target 60 FPS dengan penjaga pixel-ratio adaptif.

## Kustomisasi Sponsor & Livery

Konfigurasi default ada di [`public/game-config.json`](public/game-config.json):

```json
{
  "game": { "title": "SENGIT", "subtitle": "JAKARTA RUSH", "laps": 2, "trafficDensity": 1.0 },
  "sponsors": [
    { "name": "NUSANTARA ENERGI", "tagline": "POWER UNTUK JAKARTA", "color": "#ff5a1f", "accent": "#ffd23f", "logo": "NS" }
  ],
  "livery": {
    "driver": "ARIF", "number": "07", "primary": "#ff5a1f", "secondary": "#f7f2e8",
    "accent": "#25f4ee", "decal": "SENGIT RACING", "sponsor": "NUSANTARA ENERGI"
  },
  "audio": { "music": true, "sfx": true }
}
```

Di menu, tombol **KUSTOMISASI SPONSOR & LIVERY** membuka studio dalam-game (4 baris sponsor + 7 field livery + preview); klik **TERAPKAN** menyimpan ke `localStorage` dan memperbarui dunia secara live. **RESET DEFAULT** menghapus simpanan dan memuat ulang default.

## Struktur Proyek

```
index.html, vite.config.js, package.json
public/
  game-config.json
  assets/
    textures/ (Poly Haven PBR aspal, trotoar, batu bata)
    hdri/     (Poly Haven sunset_jhbcentral_1k.hdr)
    models/   (Poly Haven lampu, tanaman pot, mobil tertutup; Kenney Car Kit GLB)
    audio/    (engine, impacts)
    fonts/    (Bebas Neue, Rajdhani woff2 + lisensi)
src/
  main.js      — boot, loading, renderer, loop FPS guard
  game.js      — state machine, input, race logika, skor, collision, FX emission, UI bridge
  track.js     — spline sirkuit, sampling, curvature, locate & progress
  world.js     — langit, lampu, jalan, bangunan, tanda, billboard, gerbang, warung, properti, pejalan kaki
  textures.js  — semua tekstur canvas prosedural (fasad, toko, rambu, billboard, livery, glow)
  models.js    — model mobil livery kustom, template Kenney, bus/angkot/ojek prosedural, api nitro
  physics.js   — CarPhysics, OBB SAT, resolveCollision
  rivals.js    — Racer + AI lane/TTC/hazard/pure-pursuit, grid
  traffic.js   — sistem lalu lintas, car-following, hazard
  camera.js    — ChaseCamera
  fx.js        — partikel, skidmark, speed lines
  audio.js     — GameAudio
  hud.js       — HUD, minimap, overlay, form config, results
  config.js    — default/normalize/load/save
  assets.js    — loader GLTF/HDR/Texture
  utils.js     — math, rng, formatTime, canvas helper
  style.css    — UI/HUD/overlay/responsive/touch
tests/
  smoke.mjs, playthrough.mjs, interaction.mjs, domcheck.mjs, mobilecheck.mjs,
  finishflow.mjs, hudstats.mjs, physics_sim.mjs, helpers.mjs
  ocr.swift, classify.swift (analisis screenshot Apple Vision)
  screens/     — hasil screenshot & log
```

## Pengujian

```bash
npm run dev                 # di terminal lain, server harus aktif di 127.0.0.1:5173
npm run test                # smoke: boot, menu, config, countdown, gas, screenshot
npm run playtest            # E2E: autopilot 2 putaran → checkpoint, lap, finish, results
npm run test:ui             # kustomisasi+persistensi, nitro, drift, pause, restart
npm run test:layout         # layout/overlap HUD & overlay per state (1600x900)
npm run test:mobile         # layout layar sempit 390x844 (menu/config/race)
npm run test:flow           # finish -> BALAP LAGI -> pause -> MENU UTAMA -> start lagi
npm run test:hud            # needle/minimap/nitro/audio gain/FOV/flame checks
npm run sim                 # tuning fisika (top speed, akselerasi, drift recovery)
```

Tes browser memakai Puppeteer Core dengan Google Chrome lokal (headless). Screenshot tersimpan di `tests/screens/`. Analisis visual dilakukan dengan Apple Vision OCR/classifier dan statistik piksel karena model teks saja tidak memiliki input gambar.

Hasil yang diverifikasi saat pengembangan: boot < 1 dtk di Vite dev; **~60 FPS** stabil di Chrome headless 1600×900 (fps EMA 59.8–60.6) dengan ~350–550 draw call; balapan 1 & 2 putaran selesai sampai results; 0 error console selama alur utama.

## Catatan Teknis & Batasan

- Sirkuit tertutup ±1,98 km, tanpa perubahan elevasi. Fisika bersifat arcade (bukan simulasi suspension/tire termal detail), memang ditujukan untuk rasa PS2 Burnout.
- Lalu lintas arah balap memakai lajur dalam (-1.9 m) yang macet dan lajur tengah (-5.5 m) yang relatif lengang; lajur luar (-9.1 m) bebas arus tetapi punya 4 hazard mobil tertutup di bahu. Lajur berlawanan (+1.9/+5.5/+9.1 m) berisi lalu lintas datang — menyeberang garis tengah berbahaya.
- Kustomisasi sponsor/livery berubah live untuk billboard, banner finish, HUD, cat, stiker, nomor, plat. Logo sponsor memakai 1–2 huruf; kalau nama sponsor diganti, logo otomatis jadi inisial baru. Field logo kustom belum ada di form.
- Jalur asset lokal: semua aset yang dipakai ada di `public/assets`; aplikasi tidak memuat resource dari internet saat runtime (font lokal woff2).
- Untuk server/port lain, atur `SENGIT_URL` untuk tes atau ubah `vite.config.js`.
