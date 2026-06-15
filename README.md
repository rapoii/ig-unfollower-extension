<div align="center">

<img src="https://img.shields.io/badge/Chrome%20Extension-Manifest%20V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome Extension MV3">
<img src="https://img.shields.io/badge/Instagram-API-E4405F?style=for-the-badge&logo=instagram&logoColor=white" alt="Instagram API">
<img src="https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
<img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="License">

<br><br>

# 🚫 IG Non-Follower Remover

**Chrome Extension untuk unfollow Instagram users yang ga followback kamu.**

Scan followers & following → diff otomatis → unfollow yang ga follback dengan rate limiting yang aman.

<br>

<img src="preview.png" alt="IG Non-Follower Remover Preview" width="400">

</div>

---

## ✨ Features

| Feature | Deskripsi |
|---------|-----------|
| 🔍 **Auto Scan** | Scan semua followers & following via IG internal API |
| 🎯 **Smart Diff** | Otomatis deteksi siapa yang ga followback |
| 🚫 **Batch Unfollow** | Unfollow banyak sekaligus dengan progress tracking |
| ⏱️ **Rate Limiting** | Random delay, cooldown, daily cap — hindari action block |
| 🔀 **Anti-Detection** | Shuffle order, random interval, serialized requests |
| 📊 **Activity Log** | Real-time log panel di popup + kirim ke Telegram |
| 📤 **Export CSV** | Export list non-followers ke file CSV |
| 💾 **Session Persistent** | Resume scan/unfollow yang terputus |
| 🎨 **Dark Theme** | UI gelap dengan aksen gradient IG |
| 🌐 **Universal** | Bisa dipake di akun IG manapun |

---

## 📦 Installation

### Manual (Developer Mode)

```bash
# 1. Clone repo
git clone https://github.com/rapoii/ig-unfollower-extension.git

# 2. Buka Chrome → Extensions
chrome://extensions

# 3. Enable Developer Mode (toggle di kanan atas)

# 4. Load Unpacked → pilih folder yang di-clone
```

### Download ZIP

1. Klik **Code** → **Download ZIP** di GitHub
2. Extract ZIP
3. Ikuti step 2-4 di atas

---

## 🚀 Cara Pakai

### 1. Scan

```
Buka instagram.com → Login → Klik extension icon → Scan Followers
```

Extension otomatis:
- Deteksi username dari URL
- Fetch semua followers (paginated, 100/request)
- Fetch semua following
- Hitung diff → yang ga followback

### 2. Review & Select

- List non-followers muncul dengan avatar + nama
- Centang/centang individu atau **Select All**
- Klik **Unfollow Selected**

### 3. Unfollow

Extension jalan otomatis dengan:
- Random delay antar unfollow (default 45-90 detik)
- Cooldown tiap N unfollow (default 10 unfollow → pause 5 menit)
- Progress bar + ETA real-time
- Pause/Stop kapan aja

### 4. Export

Klik **Export CSV** untuk download list non-followers sebagai file CSV.

---

## ⚙️ Settings

| Setting | Default | Deskripsi |
|---------|---------|-----------|
| Min delay (sec) | 45 | Delay minimum antar unfollow |
| Max delay (sec) | 90 | Delay maximum antar unfollow |
| Cooldown every N | 10 | Pause tiap N unfollow |
| Cooldown duration (sec) | 300 | Lama pause cooldown |
| Daily cap | 0 | Batas unfollow/hari (0 = tanpa batas) |
| Bot Token | — | Telegram bot token untuk forwarding log |
| Chat ID | — | Telegram chat ID untuk terima log |

### Tips Anti Block

```
✅ Delay > 30 detik
✅ Cooldown tiap 10 unfollow
✅ Jangan unfollow > 100/jam
✅ Gunakan akun yang sudah aktif > 3 bulan
✅ Scan dulu, unfollow nanti (jangan langsung mass unfollow)

❌ Delay < 10 detik
❌ Unfollow > 200 dalam 1 sesi
❌ Gunakan di akun baru
```

---

## 📋 Activity Log & Telegram

Extension punya built-in activity log yang nampilin semua proses secara real-time:

```
19:09:46 [SW] ← SCAN_REQUEST from popup
19:09:46 [CS] Login check: true
19:09:46 [API] GET /api/v1/friendships/123456/followers/
19:09:46 [CS] Followers: 641
19:09:46 [CS] 120 non-followers found
```

### Telegram Forwarding

Masukin Bot Token + Chat ID di Settings → klik **📤 Send to Telegram** → log terkirim ke DM kamu.

---

## 🏗️ Tech Stack

```
Chrome Extension Manifest V3
├── Content Script    → IG API calls (same-origin cookies)
├── Service Worker    → State machine, timing, persistence
├── Popup             → UI, settings, log panel
└── Lib
    ├── api-client    → REST API wrapper
    ├── diff-engine   → Followers ∩ Following diff
    └── constants     → Shared config
```

### IG API Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/v1/users/web_profile_info/` | GET | Resolve user ID |
| `/api/v1/friendships/{id}/followers/` | GET | Get followers list |
| `/api/v1/friendships/{id}/following/` | GET | Get following list |
| `/api/v1/friendships/destroy/{id}/` | POST | Unfollow user |

---

## ⚠️ Disclaimer

> **Gunakan dengan resiko sendiri.**
>
> Automasi akun Instagram melanggar Terms of Service Instagram.
> Extension ini dibuat untuk tujuan edukasi.
> Kami tidak bertanggung jawab atas action block, suspend, atau banned yang mungkin terjadi.

---

## 📁 Project Structure

```
ig-unfollower-extension/
├── manifest.json              # MV3 manifest
├── icons/                     # Extension icons
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── background/
│   └── service-worker.js      # State machine + orchestration
├── content/
│   └── ig-interactor.js       # IG API + floating overlay
├── lib/
│   ├── api-client.js          # REST API wrapper
│   ├── constants.js           # Shared constants
│   └── diff-engine.js         # Diff algorithm
├── popup/
│   ├── popup.html             # Extension popup UI
│   ├── popup.css              # Dark theme styling
│   └── popup.js               # Popup logic + log panel
└── README.md
```

---

## 🤝 Contributing

1. Fork repo ini
2. Buat branch (`git checkout -b feature/awesome`)
3. Commit (`git commit -m 'Add awesome feature'`)
4. Push (`git push origin feature/awesome`)
5. Buat Pull Request

---

## 📄 License

MIT License — bebas dipake, modifikasi, distribusi.

---

<div align="center">

**Made with ❤️ by [Rafi Permana](https://github.com/rapoii)**

⭐ Star this repo kalau useful!

</div>
