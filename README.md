<p align="center">
  <img src="assets/banner.svg" alt="IG Non-Follower Remover" width="100%">
</p>

<p align="center">
  <strong>Chrome Extension to find and unfollow Instagram users who don't follow you back</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome-Extension-orange?logo=googlechrome" alt="Chrome Extension">
  <img src="https://img.shields.io/badge/Manifest-V3-blue" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Version-1.0.0-green" alt="Version">
  <img src="https://img.shields.io/badge/License-MIT-yellow" alt="License">
  <img src="https://img.shields.io/badge/Instagram-API-pink?logo=instagram" alt="Instagram API">
</p>

---

## ✨ Features

<table>
<tr>
<td align="center" width="25%">
<img src="assets/icon-scan.svg" width="64"><br>
<strong>Smart Scan</strong><br>
<sub>Auto-detect your account and scan all followers & following via IG REST API with pagination support</sub>
</td>
<td align="center" width="25%">
<img src="assets/icon-unfollow.svg" width="64"><br>
<strong>Auto Unfollow</strong><br>
<sub>Selectively unfollow non-followers with randomized delays and anti-detection measures</sub>
</td>
<td align="center" width="25%">
<img src="assets/icon-safe.svg" width="64"><br>
<strong>Safe & Secure</strong><br>
<sub>Rate limiting, cooldown periods, daily caps, and auto-pause on action blocks</sub>
</td>
<td align="center" width="25%">
<img src="assets/icon-telegram.svg" width="64"><br>
<strong>Telegram Logs</strong><br>
<sub>Forward activity logs to Telegram for monitoring. Built-in bot integration</sub>
</td>
</tr>
</table>

## 🚀 How It Works

```
┌─────────────┐     ┌──────────────┐     ┌─────────────────┐
│  Popup UI   │────▶│  Service     │────▶│  Content Script  │
│  (Control)  │◀────│  Worker      │◀────│  (IG API calls)  │
└─────────────┘     │  (State mgmt)│     └─────────────────┘
                    └──────────────┘
```

1. **Scan** — Content script fetches your followers and following lists from Instagram's internal REST API (`/api/v1/friendships/`)
2. **Diff** — Computes non-followers (following ∖ followers) using O(n) Set lookup
3. **Select** — Browse the list with checkboxes, select all/none
4. **Unfollow** — Serial unfollow requests with random 45-90s delays, Fisher-Yates shuffle, and auto-cooldown every N unfollows

## 📦 Installation

### From Source (Developer Mode)

```bash
# Clone the repository
git clone https://github.com/rafiq-xyz/ig-unfollower-extension.git
cd ig-unfollower-extension
```

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer Mode** (toggle in top-right)
3. Click **Load Unpacked**
4. Select the `ig-unfollower-extension` folder
5. The extension icon appears in your toolbar

<p align="center">
  <img src="https://img.shields.io/badge/⚠️_Important-red" alt="Important">
</p>

> **You must refresh any open Instagram tabs after installing.** The content script needs to inject into the page.

## 🎯 Usage

### Basic Scan & Unfollow

1. Open [instagram.com](https://www.instagram.com) and make sure you're logged in
2. Navigate to your profile page (e.g., `instagram.com/your.username/`)
3. Click the extension icon in the toolbar
4. Click **🔍 Scan Followers**
5. Wait for the scan to complete (progress shown in overlay)
6. Review the non-followers list, select who to unfollow
7. Click **🚫 Unfollow Selected**

### Activity Logs

- Click **📋 Activity Log** at the bottom of the popup to expand
- All operations are logged with timestamps: `[SW]`, `[CS]`, `[API]`
- **📤 Send to Telegram** — Forward logs to your Telegram bot
- **📋 Copy** — Copy logs to clipboard

### Settings

| Setting | Default | Description |
|---------|---------|-------------|
| Min delay (sec) | 45 | Minimum random delay between unfollows |
| Max delay (sec) | 90 | Maximum random delay between unfollows |
| Cooldown every N | 10 | Pause for cooldown after this many unfollows |
| Cooldown duration (sec) | 300 | How long to pause during cooldown |
| Daily cap | 0 | Max unfollows per day (0 = no limit) |
| Bot Token | — | Telegram bot token for log forwarding |
| Chat ID | — | Telegram chat ID to receive logs |

## 🏗️ Architecture

```
ig-unfollower-extension/
├── manifest.json                 # Chrome Extension Manifest V3
├── background/
│   └── service-worker.js         # State machine, timing, persistence
├── content/
│   └── ig-interactor.js          # IG API calls, floating overlay
├── lib/
│   ├── api-client.js             # REST API wrapper
│   ├── constants.js              # Shared constants
│   └── diff-engine.js            # Followers diff algorithm
├── popup/
│   ├── popup.html                # Popup UI structure
│   ├── popup.css                 # Dark theme styling
│   └── popup.js                  # Popup logic
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── assets/
│   ├── banner.svg
│   └── icon-*.svg
└── README.md
```

### Component Responsibilities

| Component | Role |
|-----------|------|
| **Content Script** | Runs on `instagram.com`. Makes all IG API calls (shares same-origin cookies). Shows floating progress overlay. |
| **Service Worker** | Orchestrator. State machine (`idle → scanning → ready → unfollowing → done`). Manages delays, cooldowns, daily caps. Persists state in `chrome.storage.local`. |
| **Popup** | UI-only. Sends commands to service worker, receives state updates. Dark theme with IG gradient accent. |

### IG API Endpoints Used

| Purpose | Endpoint | Method |
|---------|----------|--------|
| Get user ID | `/api/v1/users/web_profile_info/?username=` | GET |
| Get followers | `/api/v1/friendships/{id}/followers/?count=100` | GET |
| Get following | `/api/v1/friendships/{id}/following/?count=100` | GET |
| Unfollow | `/api/v1/friendships/destroy/{id}/` | POST |

### State Machine

```
IDLE ──▶ SCANNING_FOLLOWERS ──▶ SCANNING_FOLLOWING ──▶ READY
                                                         │
                                              ┌──────────┘
                                              ▼
                                         UNFOLLOWING ──▶ DONE
                                              │
                                              ▼
                                           PAUSED
                                     (rate limit / user)
```

## 🛡️ Anti-Detection & Safety

- **Random delays** — 45-90s between unfollows (configurable)
- **Fisher-Yates shuffle** — Randomized unfollow order
- **Cooldown periods** — Auto-pause every N unfollows
- **Daily caps** — Optional daily limit (configurable)
- **Serialized requests** — One unfollow at a time, never parallel
- **Standard headers** — Matches real IG web app requests exactly
- **Auto-pause on blocks** — Stops immediately on 429/403 responses
- **Exponential backoff** — Increases delays after rate limit hits

## 🔐 Security

- No `eval()` or remote code execution
- Content scripts run in Chrome's isolated world
- No hardcoded credentials or API keys
- XSS-safe: uses `textContent` and `createElement` (no `innerHTML` with user data)
- CSV injection prevention in export
- Sender validation on message passing
- No data sent to external servers (except optional Telegram log forwarding)

## ⚠️ Disclaimer

This extension interacts with Instagram's unofficial/internal API. Instagram does not provide a public API for unfollowing users. Using automation tools may violate Instagram's Terms of Service.

**Use at your own risk.** The authors are not responsible for any consequences including but not limited to:
- Temporary action blocks
- Account restrictions
- Permanent account suspension

The extension includes safety features (delays, cooldowns, daily caps) to minimize risk, but cannot guarantee immunity from Instagram's detection systems.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📝 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- Instagram for the platform (even if they don't want us automating)
- Chrome Extensions documentation
- The open-source community

---

<p align="center">
  Made with ❤️ by <a href="https://github.com/rafiq-xyz">Rafi Permana</a>
  <br>
  <sub>Industrial Engineering Student — Universitas Sultan Ageng Tirtayasa</sub>
</p>
