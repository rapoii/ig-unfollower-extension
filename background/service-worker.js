// background/service-worker.js — ES module service worker
// State machine: idle → scanning → ready → unfollowing → done

const MSG = {
  SCAN_REQUEST: 'SCAN_REQUEST',
  UNFOLLOW_START: 'UNFOLLOW_START',
  UNFOLLOW_PAUSE: 'UNFOLLOW_PAUSE',
  UNFOLLOW_STOP: 'UNFOLLOW_STOP',
  EXPORT_REQUEST: 'EXPORT_REQUEST',
  GET_STATE: 'GET_STATE',
  CLEAR_DATA: 'CLEAR_DATA',
  UPDATE_SETTINGS: 'UPDATE_SETTINGS',
  SCAN_START: 'SCAN_START',
  UNFOLLOW_USER: 'UNFOLLOW_USER',
  PING: 'PING',
  SCAN_PROGRESS: 'SCAN_PROGRESS',
  SCAN_COMPLETE: 'SCAN_COMPLETE',
  SCAN_ERROR: 'SCAN_ERROR',
  UNFOLLOW_RESULT: 'UNFOLLOW_RESULT',
  PONG: 'PONG',
  STATE_UPDATE: 'STATE_UPDATE',
  EXPORT_DATA: 'EXPORT_DATA'
};

const STORAGE_PREFIX = 'iguf_';
const DEFAULT_DAILY_CAP = 0; // 0 = no cap by default
const LOG_TYPE = 'IGUF_LOG';

// --- Log helper: console + send to popup ---
function log(level, ...args) {
  const message = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
  if (level === 'error') console.error('[SW]', message);
  else if (level === 'warn') console.warn('[SW]', message);
  else console.log('[SW]', message);
  chrome.runtime.sendMessage({ type: LOG_TYPE, source: 'SW', message, level }).catch(() => {});
}

// --- Storage helpers ---
async function storageGet(keys) {
  const prefixed = keys.map(k => STORAGE_PREFIX + k);
  const result = await chrome.storage.local.get(prefixed);
  const out = {};
  for (const k of keys) {
    out[k] = result[STORAGE_PREFIX + k] !== undefined ? result[STORAGE_PREFIX + k] : null;
  }
  return out;
}

async function storageSet(obj) {
  const prefixed = {};
  for (const [k, v] of Object.entries(obj)) {
    prefixed[STORAGE_PREFIX + k] = v;
  }
  await chrome.storage.local.set(prefixed);
}

async function getState() {
  const { state } = await storageGet(['state']);
  return state || { status: 'idle', scanProgress: null, unfollowProgress: null, error: null };
}

async function setState(partial) {
  const current = await getState();
  const next = { ...current, ...partial };
  log("info", `State: ${current.status} → ${next.status}`);
  await storageSet({ state: next });
  broadcastState(next);
  return next;
}

async function getSettings() {
  const { settings } = await storageGet(['settings']);
  const raw = settings || {};
  return {
    delayMinSec: Math.max(1, parseInt(raw.delayMinSec) || 45),
    delayMaxSec: Math.max(1, parseInt(raw.delayMaxSec) || 90),
    cooldownEveryN: Math.max(1, parseInt(raw.cooldownEveryN) || 10),
    cooldownSec: Math.max(1, parseInt(raw.cooldownSec) || 300),
    dailyCap: parseInt(raw.dailyCap) || 0,  // 0 = no cap
    tgToken: raw.tgToken || '',
    tgChat: raw.tgChat || ''
  };
}

// --- Message broadcasting ---
function broadcastState(state) {
  chrome.runtime.sendMessage({ type: MSG.STATE_UPDATE, data: state }).catch(() => {});
}

// --- Get active Instagram tab ---
async function getIGTab() {
  const tabs = await chrome.tabs.query({ url: 'https://www.instagram.com/*', active: true });
  if (tabs.length > 0) return tabs[0];
  const allIG = await chrome.tabs.query({ url: 'https://www.instagram.com/*' });
  return allIG.length > 0 ? allIG[0] : null;
}

function sendToTab(tab, message) {
  return chrome.tabs.sendMessage(tab.id, message);
}

// --- Daily unfollow count persistence (FIX: persist to storage) ---
async function getTodayUnfollowCount() {
  const { dailyCount } = await storageGet(['dailyCount']);
  const today = new Date().toISOString().slice(0, 10);
  if (!dailyCount || dailyCount.date !== today) return 0;
  return dailyCount.count || 0;
}

async function incrementDailyCount() {
  const { dailyCount } = await storageGet(['dailyCount']);
  const today = new Date().toISOString().slice(0, 10);
  const current = (dailyCount && dailyCount.date === today) ? (dailyCount.count || 0) : 0;
  await storageSet({ dailyCount: { date: today, count: current + 1 } });
}

// --- Unfollow queue management ---
let unfollowQueue = [];
let unfollowIndex = 0;
let unfollowPaused = false;
let unfollowStopped = false;
let rateLimitHits = 0; // FIX: exponential backoff tracking

async function startUnfollow(selectedUsers) {
  const settings = await getSettings();
  unfollowQueue = [...selectedUsers];
  unfollowIndex = 0;
  unfollowPaused = false;
  unfollowStopped = false;
  rateLimitHits = 0;

  await setState({
    status: 'unfollowing',
    unfollowProgress: { current: 0, total: unfollowQueue.length, success: 0, failed: 0 }
  });

  processUnfollowQueue();
}

async function processUnfollowQueue() {
  if (unfollowStopped) {
    await setState({ status: 'idle', unfollowProgress: null, error: null });
    unfollowQueue = [];
    return;
  }

  if (unfollowPaused) return;

  if (unfollowIndex >= unfollowQueue.length) {
    const state = await getState();
    await setState({
      status: 'done',
      unfollowProgress: { ...state.unfollowProgress, current: unfollowIndex }
    });
    const tab = await getIGTab();
    if (tab) sendToTab(tab, { type: 'HIDE_OVERLAY' }).catch(() => {});
    unfollowQueue = [];
    return;
  }

  // Daily cap check (configurable, 0 = disabled)
  const settings2 = await getSettings();
  const dailyCap = settings2.dailyCap || 0;
  if (dailyCap > 0) {
    const dailyCount = await getTodayUnfollowCount();
    if (dailyCount >= dailyCap) {
      const state = await getState();
      await setState({
        status: 'paused',
        error: `Daily cap of ${dailyCap} unfollows reached. Try again tomorrow or increase in Settings.`,
        unfollowProgress: { ...state.unfollowProgress }
      });
      return;
    }
  }

  const user = unfollowQueue[unfollowIndex];
  const total = unfollowQueue.length;

  const tab = await getIGTab();
  if (!tab) {
    await setState({ status: 'idle', error: 'Instagram tab not found. Open instagram.com.' });
    unfollowQueue = [];
    return;
  }

  try {
    await sendToTab(tab, { type: MSG.UNFOLLOW_USER, userId: user.pk, index: unfollowIndex, total });
  } catch (err) {
    // FIX: handle tab closed mid-unfollow
    await setState({ status: 'idle', error: 'Lost connection to Instagram tab. Please reopen it.' });
    unfollowQueue = [];
  }
}

// --- Chrome alarms for long delays (FIX: SW killed during cooldown) ---
// MV3 service workers die after ~5 min. Use alarms for delays > 60s.

function scheduleNextUnfollow(delayMs) {
  const delaySec = Math.round(delayMs / 1000);
  log("info", `Next unfollow in ${delaySec}s (${delayMs > 60000 ? 'alarm' : 'setTimeout'})`);
  if (delayMs > 60000) {
    // Use chrome.alarms for long delays
    chrome.alarms.create('iguf_next_unfollow', { when: Date.now() + delayMs });
  } else {
    setTimeout(() => processUnfollowQueue(), delayMs);
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  log("info", `Alarm fired: ${alarm.name}`);
  if (alarm.name === 'iguf_next_unfollow') {
    processUnfollowQueue();
  }
});

// FIX: Orphaned state cleanup on SW restart
async function cleanupOrphanedState() {
  const state = await getState();
  if (state.status === 'unfollowing' || state.status === 'paused') {
    await setState({
      status: 'idle',
      unfollowProgress: null,
      error: 'Previous session was interrupted. Please start a new scan or unfollow.'
    });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  log("ok", "Extension installed/updated");
  const { settings } = await storageGet(['settings']);
  if (!settings) {
    await storageSet({ settings: { delayMinSec: 45, delayMaxSec: 90, cooldownEveryN: 10, cooldownSec: 300, dailyCap: 0, tgToken: '', tgChat: '' } });
  }
  await cleanupOrphanedState();
});

chrome.runtime.onStartup.addListener(async () => {
  log("info", "Browser started — checking state");
  await cleanupOrphanedState();
});

// Listen for content script results
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const senderInfo = sender.tab ? `content-script(tab:${sender.tab.id})` : 'popup';
  log("info", `← ${msg.type} from ${senderInfo}`);

  // FIX: sender validation — only accept from IG content script or our popup
  if (sender.tab && sender.tab.url && !sender.tab.url.startsWith('https://www.instagram.com/')) {
    log("warn", `Rejected msg from non-IG tab: ${sender.tab.url}`);
    return false;
  }

  (async () => {

    // --- Popup → SW messages ---
    if (msg.type === MSG.GET_STATE) {
      const state = await getState();
      sendResponse({ data: state });
      return;
    }

    if (msg.type === MSG.SCAN_REQUEST) {
      await setState({ status: 'scanning', scanProgress: null, unfollowProgress: null, error: null });
      const tab = await getIGTab();
      if (!tab) {
        await setState({ status: 'idle', error: 'No Instagram tab found. Open instagram.com first.' });
        sendResponse({ ok: false, error: 'No IG tab' });
        return;
      }
      // Try to ping content script first; if it doesn't respond, try injecting it
      let contentReady = false;
      log("info", `IG tab found: id=${tab.id}`);
      try {
        log("info", "Pinging content script...");
        const pong = await chrome.tabs.sendMessage(tab.id, { type: MSG.PING });
        log("info", "Pong received ✓");
        if (pong && pong.type === MSG.PONG) contentReady = true;
      } catch (e) {
        // Content script not loaded — try injecting it
        log("warn", "Content script NOT responding: " + e.message);
        log("info", "Auto-injecting content script...");
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['lib/constants.js', 'lib/api-client.js', 'lib/diff-engine.js', 'content/ig-interactor.js']
          });
          contentReady = true;
          log("ok", "Content script injected ✓");
        } catch (injectErr) {
          log("error", "Injection FAILED: " + injectErr.message);
        }
      }
      if (!contentReady) {
        await setState({ status: 'idle', error: 'Cannot connect to Instagram page. Please refresh instagram.com and try again.' });
        sendResponse({ ok: false, error: 'Content script not available' });
        return;
      }
      try {
        log("info", "→ Sending SCAN_START...");
        await sendToTab(tab, { type: MSG.SCAN_START, username: msg.username });
        log("ok", "SCAN_START delivered ✓");
        sendResponse({ ok: true });
      } catch (err) {
        await setState({ status: 'idle', error: 'Lost connection to Instagram tab. Refresh the page.' });
        sendResponse({ ok: false, error: err.message });
      }
      return;
    }

    if (msg.type === MSG.UNFOLLOW_START) {
      const { non_followers } = await storageGet(['non_followers']);
      if (!non_followers || !non_followers.users || non_followers.users.length === 0) {
        sendResponse({ ok: false, error: 'No non-followers data. Scan first.' });
        return;
      }
      let selected;
      if (msg.selected && msg.selected.length > 0) {
        const selSet = new Set(msg.selected.map(String));
        selected = non_followers.users.filter(u => selSet.has(String(u.pk)));
      } else {
        selected = [...non_followers.users];
      }
      // Fisher-Yates shuffle for anti-detection
      for (let i = selected.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [selected[i], selected[j]] = [selected[j], selected[i]];
      }
      await startUnfollow(selected);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === MSG.UNFOLLOW_PAUSE) {
      unfollowPaused = !unfollowPaused;
      if (!unfollowPaused) {
        await setState({ status: 'unfollowing' });
        processUnfollowQueue();
      } else {
        await setState({ status: 'paused' });
      }
      sendResponse({ ok: true, paused: unfollowPaused });
      return;
    }

    if (msg.type === MSG.UNFOLLOW_STOP) {
      unfollowStopped = true;
      unfollowPaused = false;
      chrome.alarms.clear('iguf_next_unfollow'); // clear any pending alarm
      await setState({ status: 'idle', unfollowProgress: null });
      const tab = await getIGTab();
      if (tab) sendToTab(tab, { type: 'HIDE_OVERLAY' }).catch(() => {});
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === MSG.EXPORT_REQUEST) {
      const { non_followers } = await storageGet(['non_followers']);
      if (!non_followers) { sendResponse({ ok: false, error: 'No data' }); return; }
      sendResponse({ ok: true, data: non_followers });
      return;
    }

    if (msg.type === MSG.CLEAR_DATA) {
      await storageSet({ followers: null, following: null, non_followers: null });
      await setState({ status: 'idle', scanProgress: null, unfollowProgress: null, error: null });
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === MSG.UPDATE_SETTINGS) {
      // Save settings — trust user values, just ensure minimum of 1
      const raw = msg.settings || {};
      const validated = {
        delayMinSec: Math.max(1, parseInt(raw.delayMinSec) || 45),
        delayMaxSec: Math.max(parseInt(raw.delayMinSec) || 1, parseInt(raw.delayMaxSec) || 90),
        cooldownEveryN: Math.max(1, parseInt(raw.cooldownEveryN) || 10),
        cooldownSec: Math.max(1, parseInt(raw.cooldownSec) || 300),
        dailyCap: Math.max(0, parseInt(raw.dailyCap) || 0)  // 0 = no cap
      };
      console.log('[SW] Settings saved:', validated);
      await storageSet({ settings: validated });
      sendResponse({ ok: true });
      return;
    }

    // --- Content → SW messages ---
    if (msg.type === MSG.SCAN_PROGRESS) {
      await setState({ scanProgress: msg.data });
      return;
    }

    if (msg.type === MSG.SCAN_COMPLETE) {
      log("ok", `Scan done! Followers: ${msg.data.followers?.count}, Following: ${msg.data.following?.count}, Non-followers: ${msg.data.nonFollowers?.count}`);
      const { followers, following, nonFollowers } = msg.data;
      await storageSet({ followers, following, non_followers: nonFollowers });
      await setState({
        status: 'ready',
        scanProgress: null,
        followersCount: followers.count,
        followingCount: following.count,
        nonFollowersCount: nonFollowers.count
      });
      return;
    }

    if (msg.type === MSG.SCAN_ERROR) {
      log("error", `Scan error: ${msg.error} (${msg.errorType})`);
      await setState({ status: 'idle', error: msg.error, errorType: msg.errorType });
      return;
    }

    if (msg.type === MSG.UNFOLLOW_RESULT) {
      log(msg.data.success ? "ok" : "error", `Unfollow ${msg.data.success ? "✓" : "✗"} userId:${msg.data.userId} ${msg.data.error || ""}`);
      // FIX: handle NOT_LOGGED_IN auto-stop
      if (msg.data && msg.data.errorType === 'NOT_LOGGED_IN') {
        unfollowStopped = true;
        unfollowPaused = false;
        chrome.alarms.clear('iguf_next_unfollow');
        await setState({ status: 'idle', error: 'Logged out of Instagram. Please log back in.' });
        return;
      }

      const state = await getState();
      const progress = state.unfollowProgress || { current: 0, total: 0, success: 0, failed: 0 };

      if (msg.data.success) {
        progress.success++;
        await incrementDailyCount(); // FIX: persistent daily counter
        // Remove from non_followers in storage
        const { non_followers } = await storageGet(['non_followers']);
        if (non_followers && non_followers.users) {
          non_followers.users = non_followers.users.filter(u => String(u.pk) !== String(msg.data.userId));
          non_followers.count = non_followers.users.length;
          await storageSet({ non_followers });
        }
      } else {
        progress.failed++;
        // Check for rate limit / action block
        if (msg.data.errorType === 'RATE_LIMIT' || msg.data.errorType === 'ACTION_BLOCK') {
          rateLimitHits++;
          unfollowPaused = true;
          await setState({
            status: 'paused',
            error: `Error: ${msg.data.error}. Auto-paused for safety. Rate limit hit ${rateLimitHits} time(s). Delay will be increased on resume.`,
            unfollowProgress: { ...progress, current: unfollowIndex + 1 }
          });
          return;
        }
      }

      unfollowIndex++;
      progress.current = unfollowIndex;

      await setState({ unfollowProgress: progress });

      // Schedule next
      if (!unfollowPaused && !unfollowStopped && unfollowIndex < unfollowQueue.length) {
        const settings = await getSettings();
        const isCooldown = progress.success % settings.cooldownEveryN === 0 && progress.success > 0;
        let delay;
        if (isCooldown) {
          delay = settings.cooldownSec * 1000;
        } else {
          delay = (settings.delayMinSec + Math.random() * (settings.delayMaxSec - settings.delayMinSec)) * 1000;
        }
        // FIX: exponential backoff after rate limit hits
        if (rateLimitHits > 0) {
          delay *= Math.pow(2, rateLimitHits);
        }

        scheduleNextUnfollow(delay); // FIX: use chrome.alarms for long delays
      } else {
        processUnfollowQueue(); // will hit end condition
      }
      return;
    }

    // FIX: default sendResponse for unknown messages
    sendResponse({ error: 'Unknown message type' });

  })();
  return true; // async response
});
