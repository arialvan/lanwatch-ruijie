# LanWatch 🛰️ — Pemantau Jaringan Kantor untuk Router Ruijie Reyee

Dashboard web untuk **melihat siapa memakai internet kantor, aplikasi apa, berapa banyak data yang diunggah & diunduh,
dan memutus akses perangkat mencurigakan dengan satu klik** — langsung dari router **Ruijie Reyee** (ReyeeOS / eWeb).

> Cocok untuk admin IT kantor kecil–menengah yang ingin mencegah data rahasia perusahaan dikirim keluar,
> tanpa memasang agen di setiap komputer.

---

## Daftar isi

1. [Fitur](#-fitur)
2. [Perangkat yang didukung](#-perangkat-yang-didukung)
3. [Cara kerja singkat](#-cara-kerja-singkat)
4. [Yang perlu disiapkan](#-yang-perlu-disiapkan)
5. [Instalasi (5 langkah)](#-instalasi-5-langkah)
6. [Menghubungkan router](#-menghubungkan-router)
7. [Panduan pemakaian](#-panduan-pemakaian)
8. [Konfigurasi (.env)](#%EF%B8%8F-konfigurasi-env)
9. [Perawatan: update, backup, hapus](#-perawatan-update-backup-hapus)
10. [Pemecahan masalah](#-pemecahan-masalah)
11. [Batasan yang perlu diketahui](#%EF%B8%8F-batasan-yang-perlu-diketahui)
12. [Privasi & etika](#-privasi--etika)
13. [Untuk pengembang](#-untuk-pengembang)
14. [Lisensi](#-lisensi)

---

## ✨ Fitur

| Menu | Isinya |
|---|---|
| **Ringkasan** | Total unggah/unduh hari ini · 7 hari · 30 hari, grafik trafik 24 jam, aplikasi aktif sekarang, perangkat & aplikasi teratas |
| **Peringkat Aplikasi** | Semua aplikasi (YouTube, WhatsApp, Google Drive, TikTok, …) diurutkan berdasarkan data, beserta siapa pemakainya |
| **Peringkat IP & Device** | Setiap IP/perangkat: nama, MAC, vendor, jenis (Router/AP, CCTV, PC, HP, Printer…), unggah, unduh, laju saat ini |
| **Detail perangkat** | Router & port yang dilewati, AP + SSID + kekuatan sinyal Wi-Fi, data **dikirim keluar** & **diunduh** per aplikasi, situs yang diakses, riwayat 30 hari, tombol **🔴 Matikan akses** |
| **Keamanan & Blokir** | Peringatan otomatis (perangkat baru/asing, unggah besar, unggah ke cloud, koneksi berlebihan, akses ke domain/IP berbahaya), **blokir IP luar**, daftar semua aturan blokir di router |
| **Router** | Wizard: cari router Ruijie di jaringan → isi password → kemampuan terdeteksi otomatis → data langsung muncul. Mendukung banyak router sekaligus |
| **Log Tindakan** | Jejak audit: siapa memblokir/memulihkan apa, kapan, dan alasannya |

Lainnya: mode gelap, tampilan HP, password router disimpan **terenkripsi**, blokir tersimpan di router (tetap berlaku walau LanWatch mati).

---

## 📡 Perangkat yang didukung

| Jenis Ruijie | Contoh model | Yang didapat LanWatch |
|---|---|---|
| **Gateway Reyee** (seri EG) | EG105G, EG210G, EG310GH-E, EG305GH | ✅ Semua fitur: daftar perangkat, trafik per IP, statistik aplikasi, blokir, Log URL |
| **Router/AP Reyee** | EW1200G-PRO, EW1800GX, RAP, EAP | ✅ Daftar klien Wi-Fi: AP, SSID, band, sinyal (statistik trafik & blokir tetap dari gateway) |
| Ruijie enterprise (RGOS), switch RG-S | RG-EG2000, RG-S2910 | ❌ Belum didukung (antarmuka berbeda) |
| Merek lain | MikroTik, TP-Link, … | ❌ Tidak didukung |

**Teruji langsung:** EG310GH-E (ReyeeOS 2.430) dan EW1200G-PRO (ReyeeOS 1.380, terdeteksi). Model Reyee lain memakai eWeb
yang sama; LanWatch memeriksa kemampuan setiap router saat dihubungkan dan hanya memakai fitur yang tersedia.

---

## 🔍 Cara kerja singkat

```
 ┌──────────────┐   membaca data tiap 60 dtk   ┌───────────────────────┐
 │  Router      │ ◄─────────────────────────── │  LanWatch (Docker)    │
 │  Ruijie      │   API eWeb (login admin)     │  • API + penyimpanan  │──► Browser Anda
 │  Reyee       │ ───────────────────────────► │  • deteksi & blokir   │   http://localhost:3580
 └──────────────┘   aturan blokir (bila diminta)└───────────────────────┘
```

LanWatch **tidak memasang apa pun** di komputer karyawan dan **tidak mengubah setelan router**, kecuali saat Anda menekan
tombol blokir/pulihkan atau menyalakan Log URL.

---

## 🧰 Yang perlu disiapkan

1. **Komputer/laptop/mini-PC di jaringan kantor** (Windows 10/11, macOS, atau Linux), RAM ≥ 4 GB.
   Data hanya terkumpul selama komputer ini menyala & tersambung ke LAN kantor — idealnya komputer yang selalu hidup.
2. **[Docker Desktop](https://www.docker.com/products/docker-desktop/)** (Windows/macOS) atau Docker Engine (Linux).
3. **Password admin eWeb** router Ruijie (password yang dipakai login di halaman web router).
4. Opsional: [Git](https://git-scm.com/downloads) untuk mengunduh & memperbarui kode. Tanpa Git bisa unduh ZIP.

---

## 🚀 Instalasi (5 langkah)

### Langkah 1 — Pasang Docker

Unduh & pasang **Docker Desktop**, buka aplikasinya, tunggu sampai statusnya *Engine running*.
Di Windows, bila diminta, setujui pemasangan WSL 2 lalu restart.

### Langkah 2 — Unduh LanWatch

Dengan Git:

```bash
git clone https://github.com/arialvan/lanwatch-ruijie.git
cd lanwatch-ruijie
```

Tanpa Git: klik tombol hijau **Code → Download ZIP** di halaman GitHub, ekstrak, lalu buka terminal
(PowerShell / Terminal) di dalam folder hasil ekstrak.

### Langkah 3 — Buat file konfigurasi `.env`

Perintah ini membuat `.env` berisi password login & kunci acak, lalu **menampilkan password login dashboard** — catat!

```bash
docker run --rm -v "${PWD}:/w" -w /w node:22-alpine node scripts/setup.mjs
```

> Sudah punya Node.js 22? Cukup `node scripts/setup.mjs`.
> Di Command Prompt (cmd.exe) ganti `${PWD}` dengan `%cd%`.

### Langkah 4 — Jalankan

```bash
docker compose --profile app up -d --build
```

Pertama kali butuh ± 3–5 menit (mengunduh & membangun). Setelah itu LanWatch **berjalan otomatis setiap Docker menyala**.
Cek statusnya:

```bash
docker compose --profile app ps
```

Keduanya (`db` dan `app`) harus berstatus *running / healthy*.

### Langkah 5 — Buka dashboard

Buka **http://localhost:3580** di browser, login dengan email & password dari Langkah 3.
Anda akan langsung diarahkan ke menu **Router** untuk menghubungkan router pertama. 🎉

---

## 🔌 Menghubungkan router

1. Menu **Router → Tambah router → Cari otomatis**.
   LanWatch mencari perangkat Ruijie di jaringan (± 10 detik) dan menampilkan model, versi ReyeeOS, dan jenisnya.
2. Klik router yang ingin dihubungkan (mulai dari **Gateway**).
3. Isi **nama** (mis. "Gateway Kantor"), username eWeb (biasanya `admin`), dan **password eWeb**, lalu **Hubungkan**.
4. LanWatch menampilkan **kemampuan yang terdeteksi** (✓/✗). Klik **Selesai** — data mulai muncul dalam beberapa detik.
5. Ulangi untuk AP/router Ruijie lain agar info Wi-Fi (AP, SSID, sinyal) ikut tampil.

**Router tidak ketemu?** Buka *"Tidak ketemu? Pindai subnet / masukkan IP"*:
- isi subnet kantor, mis. `192.168.1.0/24`, lalu **Pindai**; atau
- isi langsung IP router, mis. `192.168.110.1`, lalu **Lanjut**.

Supaya *Cari otomatis* langsung menemukan router (terutama saat berjalan di Docker), isi `LAN_SUBNETS` di `.env`.

> 💡 **Router lain yang melakukan NAT** (mis. router Wi-Fi rumahan di belakang gateway) membuat semua perangkat
> di belakangnya terlihat sebagai **satu IP**. Ubah router tersebut ke **mode Access Point/Bridge** agar setiap perangkat terlihat.

> 🔐 Router mengunci login 1 menit setelah 5× password salah. Password router disimpan terenkripsi (AES-256-GCM) di
> database LanWatch dan hanya dipakai untuk membaca data & menjalankan blokir yang Anda minta.

---

## 📖 Panduan pemakaian

**Pilih periode** di kanan atas: *Hari ini / 7 hari / 30 hari*. Halaman menyegarkan diri tiap 30 detik; tombol **Perbarui** menarik data saat itu juga.

**Mengetahui siapa mengunggah data besar**
Menu **Peringkat IP & Device** → urutkan *Unggah terbesar* → klik perangkat → pada *Data per aplikasi* pilih **Dikirim keluar**.

**Memberi nama & jenis perangkat** (mis. "CCTV Pintu Depan", "Laptop Keuangan – Budi")
Klik perangkat → ✏️ pada *Identitas perangkat* → isi nama & pilih **Jenis** → Simpan.
Klik **"tandai dikenal"** untuk perangkat resmi kantor agar tidak masuk daftar perangkat asing.
Router/AP dan CCTV umumnya dikenali otomatis dari vendornya (Ruijie, Tenda, TP-Link, Hikvision, Dahua, …).

**Mematikan akses internet perangkat**
Klik perangkat → **Matikan akses** → isi alasan → *Ya, matikan*. Router langsung menolak semua koneksi perangkat itu ke internet
(akses jaringan lokal tetap). Pulihkan lewat tombol **Pulihkan akses** di tempat yang sama atau di menu *Keamanan & Blokir*.

**Memblokir IP luar** (server mencurigakan)
Menu **Keamanan & Blokir → Blokir IP luar** → isi IP & alasan. Berlaku untuk semua perangkat kantor.

**Melihat situs yang dikunjungi & mendeteksi domain berbahaya**
Menu **Keamanan & Blokir → Nyalakan log URL** (mengubah setelan router *Content Audit*). Setelah aktif, daftar situs muncul
di detail perangkat dan LanWatch mencocokkannya dengan daftar ancaman publik (URLhaus, Feodo Tracker, IPsum, Tor exit node).

**Arti peringatan**

| Peringatan | Kapan muncul (bawaan) |
|---|---|
| Perangkat baru | MAC yang belum pernah terlihat tersambung (MAC acak = HP dengan fitur privasi Wi-Fi) |
| Unggah besar | Satu perangkat mengunggah ≥ 500 MB/hari (kritis ≥ 2 GB) |
| Unggah ke cloud | ≥ 100 MB/hari ke Drive, Dropbox, OneDrive, WeTransfer, Telegram, WhatsApp, GitHub, AnyDesk, … |
| Kirim > terima | Unggah ≥ 200 MB dan lebih dari 2× unduhan (pola pengiriman data keluar) |
| Koneksi berlebihan | ≥ 800 koneksi serentak (indikasi pemindaian jaringan / malware / torrent) |
| IP/domain berbahaya | Situs yang diakses ada di daftar ancaman (butuh Log URL aktif) |

Semua ambang bisa diubah di `.env`.

**Membuka dashboard dari PC lain di kantor**
Ubah baris port di `docker-compose.yml` dari `'127.0.0.1:3580:3580'` menjadi `'3580:3580'`, jalankan ulang Langkah 4,
lalu buka `http://IP-komputer-LanWatch:3580`. Izinkan port 3580 di firewall komputer tersebut.

---

## ⚙️ Konfigurasi (`.env`)

File `.env` dibuat oleh `scripts/setup.mjs`. Setelah mengubahnya, jalankan ulang: `docker compose --profile app up -d`.

| Variabel | Wajib | Bawaan | Keterangan |
|---|---|---|---|
| `ADMIN_EMAIL` | ✅ | `admin@lanwatch.local` | Email login dashboard |
| `ADMIN_PASSWORD` | ✅ | (acak) | Password login dashboard, ≥ 10 karakter |
| `SESSION_SECRET` | ✅ | (acak) | Kunci sesi & enkripsi password router. **Jangan diganti** setelah router terhubung (password router harus diisi ulang) |
| `POSTGRES_PASSWORD` | ✅ | (acak) | Password database. Hanya berlaku saat database pertama kali dibuat |
| `LAN_SUBNETS` |  | – | Subnet kantor untuk *Cari otomatis*, mis. `192.168.1.0/24,192.168.20.0/24` |
| `POLL_SEC` |  | `60` | Interval membaca router (detik, min. 20) |
| `TH_UPLOAD_WARN_MB` / `TH_UPLOAD_CRIT_MB` |  | `500` / `2000` | Ambang peringatan unggah per hari |
| `TH_CLOUD_UPLOAD_MB` |  | `100` | Ambang unggah ke layanan cloud/transfer file per hari |
| `TH_SESSIONS_WARN` |  | `800` | Ambang koneksi serentak per perangkat |
| `TH_RATIO`, `TH_RATIO_MIN_MB` |  | `2`, `200` | Aturan "kirim > terima" |
| `PROTECTED_MACS` |  | – | MAC yang tidak boleh diblokir (mis. komputer LanWatch), pisahkan koma |
| `COOKIE_SECURE` |  | `false` | `true` bila dashboard diakses lewat HTTPS |
| `ROUTER_KEY` |  | – | Kunci khusus enkripsi password router (bila tidak ingin memakai `SESSION_SECRET`) |

---

## 🧹 Perawatan: update, backup, hapus

**Update ke versi terbaru**

```bash
git pull
docker compose --profile app up -d --build
```

Perubahan database diterapkan otomatis saat aplikasi start.

**Backup database**

```bash
docker compose exec -T db pg_dump -U lanwatch -Fc lanwatch > lanwatch-backup.dump
```

**Restore**

```bash
docker compose exec -T db pg_restore -U lanwatch -d lanwatch --clean --if-exists < lanwatch-backup.dump
```

Simpan juga file `.env` (berisi kunci untuk membuka password router).

**Melihat log**

```bash
docker compose --profile app logs -f app
```

**Menghentikan / menghapus**

```bash
docker compose --profile app down        # berhenti, data tetap
docker compose --profile app down -v     # berhenti & HAPUS semua data
```

Aturan blokir yang dibuat LanWatch tetap ada di router (namanya berawalan `LW-`) — hapus dari LanWatch sebelum
uninstall, atau dari eWeb router: *Behavior → Access Control*.

---

## 🩺 Pemecahan masalah

| Gejala | Solusi |
|---|---|
| `docker: command not found` / tidak bisa konek ke Docker | Pastikan Docker Desktop sudah dibuka dan berstatus *running* |
| Port 3580 atau 5582 sudah dipakai | Ubah angka port kiri di `docker-compose.yml` (mis. `'127.0.0.1:3680:3580'`) |
| Halaman tidak terbuka | `docker compose --profile app ps` → bila `app` restart terus, lihat `docker compose --profile app logs app` |
| Log: `SESSION_SECRET wajib diisi` | File `.env` belum dibuat — jalankan Langkah 3 |
| Cari otomatis tidak menemukan router | Pakai *Pindai subnet* atau isi IP manual; isi `LAN_SUBNETS`; pastikan komputer berada di jaringan yang sama dengan router |
| "Login router gagal: password salah?" | Cek password eWeb; tunggu 5 menit (LanWatch menahan percobaan agar akun admin router tidak terkunci) |
| Kemampuan router banyak yang ✗ | Normal untuk AP/router non-gateway. Untuk gateway, klik ↻ *Periksa ulang kemampuan* di menu Router |
| Statistik aplikasi kosong | Pastikan fitur identifikasi aplikasi/*Flow Statistics* aktif di eWeb gateway |
| Lupa password dashboard | Lihat/ubah `ADMIN_PASSWORD` di `.env`, lalu `docker compose --profile app up -d` |
| Data berhenti di malam hari | Komputer LanWatch mati/tidur — matikan mode tidur atau pindahkan ke mini-PC yang selalu menyala |

---

## ⚠️ Batasan yang perlu diketahui

- **Isi file tidak bisa dilihat.** Hampir semua trafik memakai HTTPS (terenkripsi). Yang terlihat: aplikasi/layanan tujuan,
  domain (bila Log URL aktif), dan **jumlah data**. Ini sudah cukup untuk mendeteksi pola pengiriman data keluar.
- **Riwayat dimulai sejak LanWatch berjalan.** Router hanya menyimpan penghitung hari & minggu berjalan.
- **Router NAT di belakang gateway** menyembunyikan perangkat di baliknya (lihat tips di bagian *Menghubungkan router*).
- **Satuan:** total harian dalam **byte**, laju realtime dalam **bit/detik** (sama seperti eWeb).
- Blokir memakai *Access Control* router (maks. ± 50 aturan per gateway). Blokir per MAC dapat dihindari pengguna yang
  mengganti MAC — kombinasikan dengan kebijakan kantor.

---

## 🔏 Privasi & etika

LanWatch memantau **jaringan milik perusahaan**. Sebelum dipakai:

- Buat & sosialisasikan **kebijakan penggunaan jaringan** kepada karyawan (bahwa jaringan kantor dipantau).
- Batasi akses dashboard hanya untuk petugas yang berwenang, simpan `.env` dengan aman.
- Patuhi peraturan yang berlaku, termasuk **UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi**.
- Gunakan Log URL seperlunya; data riwayat dihapus otomatis (Log URL 90 hari, trafik menit 35 hari).

---

## 👩‍💻 Untuk pengembang

**Teknologi:** Node.js 22 · Fastify · TypeScript · PostgreSQL 16 · React 19 · Vite · Tailwind CSS 4 · Motion.

**Menjalankan mode pengembangan**

```bash
node scripts/setup.mjs                 # bila .env belum ada
docker compose up -d db                # database saja
npm install
npm run dev:api                        # API  → http://127.0.0.1:3580
npm run dev:web                        # Web  → http://localhost:5580 (hot reload)
npm test                               # tes otomatis
npm run typecheck
```

**Struktur folder**

```
apps/
  api/                      Backend Fastify
    migrations/             Skema database (diterapkan otomatis saat start)
    src/lib/ruijie.ts       Klien API eWeb (login AES, devSta/devConfig)
    src/lib/routers.ts      Pencarian router, deteksi kemampuan, kredensial terenkripsi
    src/lib/collector.ts    Polling semua router → database
    src/lib/blocks.ts       Blokir/pulihkan lewat Access Control
    src/lib/detect.ts       Aturan peringatan
    src/lib/threat.ts       Daftar ancaman publik
    src/lib/devtype.ts      Jenis perangkat (Router/AP, CCTV, …)
  web/                      Dashboard React
scripts/
  setup.mjs                 Pembuat .env
  ruijie-explore.mjs        Alat bantu menjelajah API eWeb router baru (hanya baca)
```

**Catatan API eWeb Ruijie Reyee** (hasil rekayasa balik, bukan dokumentasi resmi):

- Login: `POST /cgi-bin/luci/api/auth` `{method:"login", params:{username, pwd, encry:true, time}}`;
  `pwd` = GibberishAES (OpenSSL *Salted__*, AES-256-CBC) dengan kunci yang tertanam di halaman login (berubah-ubah).
- Perintah: `POST /cgi-bin/luci/api/cmd?auth=<sid>` `{method:"devSta.get"|"devConfig.get|add|del|set", params:{module, data}}`.
- Modul yang dipakai: `sysinfo`, `net_tml_list`, `user_list`, `arp`, `dhcp_lease`,
  `flow` (`dayIpInfo`, `dayAppInfo`, `dayAppDetail`, `ipInfo`, `appInfo`), `access_ctrl`, `ca_url_log`, `content_audit`.

Kontribusi untuk model Ruijie lain sangat diterima: jalankan `node scripts/ruijie-explore.mjs` (isi `RUIJIE_HOST`,
`RUIJIE_PASSWORD` di `.env`), lalu kirim *issue/pull request* berisi nama modul yang berbeda. **Jangan sertakan password,
MAC, atau data jaringan Anda.**

---

## 📄 Lisensi

[MIT](LICENSE) © 2026 arialvan

LanWatch adalah proyek independen dan **tidak berafiliasi** dengan Ruijie Networks. "Ruijie" dan "Reyee" adalah merek
dagang pemiliknya masing-masing. Gunakan dengan tanggung jawab Anda sendiri.
