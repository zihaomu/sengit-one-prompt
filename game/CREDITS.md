# Kredit & Lisensi Aset

Proyek **SENGIT — Jakarta Rush** dibuat orisinal: kode, desain sirkuit, kota prosedural, fasad/billboard/rambu/tanda, model mobil utama/rival, bus kota/angkot/ojek, sistem fisika, AI, HUD, musik city-pop, dan efek merupakan karya proyek ini. Aset pihak ketiga yang diunduh dan dipakai berlisensi terbuka, dengan atribusi di bawah.

## Poly Haven — CC0 1.0

Semua aset Poly Haven berlisensi **CC0 1.0 Universal** (public domain). Sumber: <https://polyhaven.com>.

| Aset | Jenis | URL | Pemakaian |
| --- | --- | --- | --- |
| `sunset_jhbcentral` (1k HDR) | HDRI environment | <https://polyhaven.com/a/sunset_jhbcentral> | `public/assets/hdri/sunset_jhbcentral_1k.hdr` — environment PBR / refleksi |
| `asphalt_02` (1k diffuse, normal GL, roughness) | Tekstur PBR | <https://polyhaven.com/a/asphalt_02> | `public/assets/textures/asphalt_*.jpg` — aspal jalan |
| `concrete_pavement` (1k diffuse, normal GL, roughness) | Tekstur PBR | <https://polyhaven.com/a/concrete_pavement> | `public/assets/textures/sidewalk_*.jpg` — trotoar |
| `brick_wall_001` (1k diffuse, normal GL, roughness) | Tekstur PBR | <https://polyhaven.com/a/brick_wall_001> | `public/assets/textures/brick_*.jpg` (disertakan untuk kustomisasi material batu bata) |
| `street_lamp_01` (glTF 1k) | Model 3D + tekstur | <https://polyhaven.com/a/street_lamp_01> | `public/assets/models/street_lamp_01/` — 30 lampu jalan (instanced) |
| `potted_plant_02` (glTF 1k) | Model 3D + tekstur | <https://polyhaven.com/a/potted_plant_02> | `public/assets/models/potted_plant_02/` — 26 tanaman pot (instanced) |
| `covered_car` (glTF 1k) | Model 3D + tekstur | <https://polyhaven.com/a/covered_car> | `public/assets/models/covered_car/` — 7 mobil tertutup: 4 hazard di bahu jalan + 3 parkir |

## Kenney — CC0 1.0

Semua aset Kenney berlisensi **CC0 1.0 Universal**. Sumber: <https://kenney.nl>. Teks lisensi asli disertakan di `public/assets/models/traffic/Kenney-Car-Kit-License.txt` dan `public/assets/audio/impacts/Kenney-Impact-License.txt`.

- **Car Kit 3.1** — <https://kenney.nl/assets/car-kit> — model GLB kendaraan lalu lintas: `taxi`, `suv`, `suv-luxury`, `sedan`, `van`, `truck`, `delivery`, `garbage-truck`, `ambulance`, `police` (di `public/assets/models/traffic/`). Model dinormalisasi proporsi lalu digabung per material menjadi satu mesh untuk efisiensi draw call.
- **Impact Sounds** — <https://kenney.nl/assets/impact-sounds> — sampel benturan `.ogg` di `public/assets/audio/impacts/` (metal, glass, plate, wood, generic) untuk tabrakan dan scrape.

## OpenGameArt — CC0 / CC-BY 3.0

| Paket / berkas | Pembuat | Lisensi | URL | Pemakaian |
| --- | --- | --- | --- | --- |
| Racing Car Engine Sound Loops (`loop_0.wav` … `loop_3.wav`) | domasx2 | CC0 1.0 | <https://opengameart.org/content/racing-car-engine-sound-loops> | `public/assets/audio/engine/loop_*.wav` — lapisan mesin sampel |
| Car Sound Effects Pack [Low Quality] (`car_engine_loop_1.ogg`, `car_engine_loop_2_0.ogg`, `car_acceleration.ogg`, `car_engine_start_up_0.ogg`, `car_horn_0.ogg`, `car_parking_brake_0.ogg`) | GGBotNet | CC0 1.0 | <https://opengameart.org/content/car-sound-effects-pack-low-quality> | `public/assets/audio/engine/` — mesin utama, akselerasi/nitro, starter, klakson, handbrake |
| Car Tire Squeal Skid Loop (`tires_squal_loop.wav`) | audible-edge (Tom Haigh), loop disusun dan diunggah oleh qubodup | **CC-BY 3.0** | <https://opengameart.org/content/car-tire-squeal-skid-loop> | `public/assets/audio/engine/tires_squal_loop.wav` — ban melengking saat drift; diputar berubah pitch/bandpass sesuai slip. **Atribusi wajib:** “Car Tire Squeal Skid Loop” oleh audible-edge (Tom Haigh), loop oleh qubodup, [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/), dari OpenGameArt.org; berkas dimodifikasi saat runtime (loop, pitch mengikuti slip). |

## Font Google Fonts — SIL Open Font License 1.1

Di `public/assets/fonts/` (woff2 latin subset, lisensi di `OFL-bebasneue.txt` dan `OFL-rajdhani.txt`):

- **Bebas Neue** — © Dharma Type, SIL OFL 1.1.
- **Rajdhani** — © Indian Type Foundry, SIL OFL 1.1 (weight 500/600/700).

## Perangkat Lunak

- **Three.js** 0.180.0 — MIT License — <https://threejs.org>.
- **Vite** 5.4.11 — MIT License — build/dev server.
- **Puppeteer Core** 23.11.1 — Apache-2.0 — hanya alat tes pengembangan (tidak ikut ke bundle game).

## Catatan Orisinalitas

Nama warung, toko, sponsor, pembalap, dan desain papan iklan di game ini fiktif/orisinal. Tidak ada logo, merek, karakter, atau livery dari Burnout atau properti pihak ketiga yang dipakai. Gaya pengendalian “PS2-era arcade” diinterpretasikan ulang sepenuhnya melalui fisika dan desain orisinal.
