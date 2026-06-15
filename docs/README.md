# 📖 Documentation

## Table of Contents

- [Installation Guide](#installation-guide)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [Troubleshooting](#troubleshooting)
- [Development](#development)

---

## Installation Guide

### Prerequisites

- Google Chrome 88+ (or Chromium-based browser)
- Instagram account (logged in)

### Step-by-step

1. **Download** — Clone or download this repository
   ```bash
   git clone https://github.com/rafiq-xyz/ig-unfollower-extension.git
   ```

2. **Open Chrome Extensions** — Navigate to `chrome://extensions/`

3. **Enable Developer Mode** — Toggle the switch in the top-right corner

4. **Load Unpacked** — Click the button and select the `ig-unfollower-extension` folder

5. **Pin Extension** (recommended) — Click the puzzle icon in Chrome toolbar → pin "IG Non-Follower Remover"

6. **Refresh Instagram** — Refresh any open `instagram.com` tabs to inject the content script

---

## Configuration

### Settings (via Popup UI)

Access by clicking the extension icon → ⚙️ Settings.

| Setting | Type | Default | Min | Description |
|---------|------|---------|-----|-------------|
| `delayMinSec` | number | 45 | 1 | Minimum delay between unfollows (seconds) |
| `delayMaxSec` | number | 90 | 1 | Maximum delay between unfollows (seconds) |
| `cooldownEveryN` | number | 10 | 1 | Trigger cooldown after N successful unfollows |
| `cooldownSec` | number | 300 | 1 | Cooldown duration (seconds) |
| `dailyCap` | number | 0 | 0 | Daily unfollow limit (0 = disabled) |
| `tgToken` | string | — | — | Telegram Bot API token |
| `tgChat` | string | — | — | Telegram chat ID for log forwarding |

### Storage Schema

All data stored in `chrome.storage.local` with `iguf_` prefix:

```
iguf_followers     → { users: [{pk, username, full_name, profile_pic_url}], scannedAt, count }
iguf_following     → same structure
iguf_non_followers → computed diff (following - followers)
iguf_state         → { status, scanProgress, unfollowProgress, error }
iguf_settings      → all settings above
iguf_dailyCount    → { date: "YYYY-MM-DD", count: N }
```

---

## API Reference

### Instagram Endpoints

#### Get User ID
```
GET /api/v1/users/web_profile_info/?username={username}
Headers: X-IG-App-ID: 936619743392459, X-Requested-With: XMLHttpRequest
Response: { data: { user: { id, pk, username, ... } } }
```

#### Get Followers
```
GET /api/v1/friendships/{user_id}/followers/?count=100&max_id={cursor}
Response: { users: [...], next_max_id: "..." }
```

#### Get Following
```
GET /api/v1/friendships/{user_id}/following/?count=100&max_id={cursor}
Response: { users: [...], next_max_id: "..." }
```

#### Unfollow
```
POST /api/v1/friendships/destroy/{user_id}/
Content-Type: application/x-www-form-urlencoded
Body: container_module=profile&user_id={user_id}
Required: X-CSRFToken header (from csrftoken cookie)
```

### Message Passing

#### Popup → Service Worker

| Type | Data | Response |
|------|------|----------|
| `SCAN_REQUEST` | — | `{ ok: bool }` |
| `UNFOLLOW_START` | `{ selected: string[] }` | `{ ok: bool }` |
| `UNFOLLOW_PAUSE` | — | `{ ok, paused }` |
| `UNFOLLOW_STOP` | — | `{ ok }` |
| `EXPORT_REQUEST` | — | `{ ok, data }` |
| `GET_STATE` | — | `{ data: StateObject }` |
| `CLEAR_DATA` | — | `{ ok }` |
| `UPDATE_SETTINGS` | `{ settings }` | `{ ok }` |

#### Service Worker → Content Script

| Type | Data | Response |
|------|------|----------|
| `PING` | — | `{ type: "PONG" }` |
| `SCAN_START` | `{ username? }` | `{ ok }` |
| `UNFOLLOW_USER` | `{ userId, index, total }` | `{ ok }` |

#### Content Script → Service Worker

| Type | Data |
|------|------|
| `SCAN_PROGRESS` | `{ phase, count }` |
| `SCAN_COMPLETE` | `{ followers, following, nonFollowers }` |
| `SCAN_ERROR` | `{ error, errorType }` |
| `UNFOLLOW_RESULT` | `{ success, userId, error?, errorType? }` |

---

## Troubleshooting

### "Not logged into Instagram"
- **Cause**: Content script can't detect `csrftoken` cookie or IG nav elements
- **Fix**: Refresh the Instagram page. Make sure you're actually logged in.

### "Could not resolve user ID"
- **Cause**: API response format changed, or username detection failed
- **Fix**: Navigate to your profile page first, then scan. Check Activity Log for API response details.

### "No Instagram tab found"
- **Cause**: No `instagram.com` tab is open
- **Fix**: Open `instagram.com` in a tab, then try again.

### "Cannot connect to Instagram page"
- **Cause**: Content script failed to inject
- **Fix**: Refresh the IG tab. If persistent, remove and re-add the extension.

### Extension stuck at "Scanning..."
- **Cause**: Content script not responding (tab opened before extension installed)
- **Fix**: Refresh the IG tab. The extension now auto-injects if content script is missing.

### Settings not saving
- **Cause**: Popup closed before save completed
- **Fix**: Click "Save Settings" and wait for "✓ Saved!" confirmation before closing.

### Action blocked by Instagram
- **Cause**: Too many unfollows too quickly
- **Fix**: Extension auto-pauses. Increase delays in settings. Wait 24+ hours before retrying.

---

## Development

### Project Structure

```
├── manifest.json              # MV3 manifest
├── background/
│   └── service-worker.js      # ES module (state machine)
├── content/
│   └── ig-interactor.js       # Non-module (content script)
├── lib/
│   ├── api-client.js          # Non-module (shared with content script)
│   ├── constants.js           # Non-module (shared constants)
│   └── diff-engine.js         # Non-module (diff algorithm)
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
└── icons/
```

### Key Constraints

- Content scripts must be **non-module** (MV3 requirement)
- Service worker can be ES module (`type: "module"`)
- Content scripts share cookies with page origin (same-origin `fetch()`)
- Service worker has no DOM access, no IG cookies
- MV3 service workers die after ~5 minutes — use `chrome.alarms` for long delays

### Debugging

1. **Service Worker logs**: `chrome://extensions` → "service worker" link
2. **Content Script logs**: IG tab → F12 → Console → filter `[CS]` or `[API]`
3. **Popup logs**: Right-click extension icon → "Inspect popup" → Console
4. **In-extension logs**: Expand 📋 Activity Log in popup

### Adding Features

1. Fork & clone
2. Make changes
3. Reload extension at `chrome://extensions`
4. Refresh IG tab
5. Test
6. Submit PR
