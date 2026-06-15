// content/ig-interactor.js — content script injected on instagram.com
// Handles all IG API calls and shows floating progress overlay.

(function() {
  'use strict';

  // Guard against double-injection
  if (window.__igufInjected) return;
  window.__igufInjected = true;

  const LOG_TYPE = 'IGUF_LOG';

  // Log helper: console + send to popup
  function log(level, ...args) {
    const message = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
    if (level === 'error') console.error('[CS]', message);
    else if (level === 'warn') console.warn('[CS]', message);
    else console.log('[CS]', message);
    chrome.runtime.sendMessage({ type: LOG_TYPE, source: 'CS', message, level }).catch(() => {});
  }

  // --- Floating Overlay ---
  let overlay = null;

  function createOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'iguf-overlay';
    overlay.style.cssText = `
      position: fixed; bottom: 20px; right: 20px; z-index: 999999;
      background: linear-gradient(135deg, #833ab4, #fd1d1d, #fcb045);
      color: #fff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      border-radius: 12px; padding: 16px 20px; min-width: 260px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.4); font-size: 14px;
      transition: opacity 0.3s;
    `;
    overlay.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>IG Unfollower Tool</strong>
        <span id="iguf-overlay-close" style="cursor:pointer;font-size:18px;">&times;</span>
      </div>
      <div id="iguf-overlay-status">Ready</div>
      <div id="iguf-overlay-detail" style="margin-top:6px;font-size:12px;opacity:0.9;"></div>
      <div style="margin-top:8px;background:rgba(0,0,0,0.3);border-radius:4px;height:6px;overflow:hidden;">
        <div id="iguf-overlay-bar" style="height:100%;width:0%;background:#fff;transition:width 0.3s;"></div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#iguf-overlay-close').addEventListener('click', () => {
      overlay.style.display = 'none';
    });
    return overlay;
  }

  function showOverlay() {
    if (overlay) overlay.style.display = '';
    else createOverlay();
  }

  function hideOverlay() {
    if (overlay) overlay.style.display = 'none';
  }

  function updateOverlay(status, detail, pct) {
    showOverlay();
    if (overlay) {
      overlay.querySelector('#iguf-overlay-status').textContent = status;
      overlay.querySelector('#iguf-overlay-detail').textContent = detail || '';
      overlay.querySelector('#iguf-overlay-bar').style.width = (pct || 0) + '%';
    }
  }

  // --- Message handling (single listener to avoid race conditions) ---
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    // Safety: if constants not loaded, handle gracefully
    if (typeof IGUF_CONSTANTS === 'undefined') {
      // Fallback string constants for critical messages
      if (msg.type === 'PING') { sendResponse({ type: 'PONG' }); return true; }
      if (msg.type === 'HIDE_OVERLAY') { if (overlay) overlay.style.display = 'none'; return false; }
      console.error('[IGUF] IGUF_CONSTANTS not loaded — constants.js may have failed.');
      return false;
    }

    log("info", "← " + msg.type);
    if (msg.type === IGUF_CONSTANTS.MSG.PING) {
      sendResponse({ type: IGUF_CONSTANTS.MSG.PONG });
      return true;
    }

    if (msg.type === IGUF_CONSTANTS.MSG.SCAN_START) {
      log("info", "SCAN_START, username: " + (msg.username || "auto-detect"));
      handleScan(msg.username);
      sendResponse({ ok: true });
      return true;
    }

    if (msg.type === IGUF_CONSTANTS.MSG.UNFOLLOW_USER) {
      log("info", `UNFOLLOW_USER: ${msg.userId} (${msg.index+1}/${msg.total})`);
      handleUnfollow(msg.userId, msg.index, msg.total);
      sendResponse({ ok: true });
      return true;
    }

    if (msg.type === 'HIDE_OVERLAY') { hideOverlay(); return false; }
    if (msg.type === 'SHOW_OVERLAY') { showOverlay(); return false; }
    if (msg.type === 'UPDATE_OVERLAY') { updateOverlay(msg.status, msg.detail, msg.pct); return false; }

    return false;
  });

  // --- Scan ---
  async function handleScan(username) {
    log("info", "handleScan() — username: " + username);
    try {
      // Check login
      const loggedIn = IGUF_API.detectLoggedIn();
      log(loggedIn ? "ok" : "error", "Login check: " + loggedIn);
      if (!loggedIn) {
        log("error", "Not logged in → aborting scan");
        chrome.runtime.sendMessage({ type: IGUF_CONSTANTS.MSG.SCAN_ERROR, error: 'Not logged into Instagram.' });
        return;
      }

      // Resolve username
      if (!username) {
        username = IGUF_API.detectUsername();
        log("info", "Auto-detected username: " + username);
      }
      if (!username) {
        log("error", "Username detection failed");
        chrome.runtime.sendMessage({ type: IGUF_CONSTANTS.MSG.SCAN_ERROR, error: 'Could not detect your username. Navigate to your IG profile first.' });
        return;
      }

      log("info", "Resolving user ID for: " + username);
      updateOverlay('Scanning...', 'Resolving user ID...', 0);
      const userId = await IGUF_API.getOwnUserId(username);
      log("ok", "User ID: " + userId);

      log("info", "Fetching followers...");
      updateOverlay('Scanning...', 'Fetching followers...', 5);
      const followers = await IGUF_API.getAll(userId, 'followers', (progress) => {
        log("info", `Followers: ${progress.count}`);
        updateOverlay('Scanning...', `Followers: ${progress.count}`, 5 + (progress.count / 500) * 40);
        chrome.runtime.sendMessage({
          type: IGUF_CONSTANTS.MSG.SCAN_PROGRESS,
          data: { phase: 'followers', count: progress.count }
        });
      });

      log("info", "Fetching following...");
      updateOverlay('Scanning...', 'Fetching following...', 50);
      const following = await IGUF_API.getAll(userId, 'following', (progress) => {
        log("info", `Following: ${progress.count}`);
        updateOverlay('Scanning...', `Following: ${progress.count}`, 50 + (progress.count / 500) * 40);
        chrome.runtime.sendMessage({
          type: IGUF_CONSTANTS.MSG.SCAN_PROGRESS,
          data: { phase: 'following', count: progress.count }
        });
      });

      const followersData = { users: followers, scannedAt: Date.now(), count: followers.length };
      const followingData = { users: following, scannedAt: Date.now(), count: following.length };

      // Compute diff
      log("info", `Diff: ${followers.length} followers, ${following.length} following`);
      const nonFollowers = IGUF_DiffEngine.compute(followers, following);
      log("ok", `${nonFollowers.length} non-followers found`);
      const nonFollowersData = { users: nonFollowers, computedAt: Date.now(), count: nonFollowers.length };

      updateOverlay('Scan complete!', `${nonFollowers.length} non-followers found`, 100);
      setTimeout(hideOverlay, 4000);

      chrome.runtime.sendMessage({
        type: IGUF_CONSTANTS.MSG.SCAN_COMPLETE,
        data: { followers: followersData, following: followingData, nonFollowers: nonFollowersData }
      });

    } catch (err) {
      log("error", "SCAN ERROR: " + (err.message || err));
      updateOverlay('Scan failed', err.message || String(err), 0);
      setTimeout(hideOverlay, 5000);
      chrome.runtime.sendMessage({
        type: IGUF_CONSTANTS.MSG.SCAN_ERROR,
        error: err.message || String(err),
        errorType: err.type || 'UNKNOWN'
      });
    }
  }

  // --- Unfollow ---
  async function handleUnfollow(userId, index, total) {
    try {
      if (!IGUF_API.detectLoggedIn()) {
        chrome.runtime.sendMessage({
          type: IGUF_CONSTANTS.MSG.UNFOLLOW_RESULT,
          data: { success: false, userId, error: 'Not logged in', index, errorType: 'NOT_LOGGED_IN' }
        });
        return;
      }

      log("info", `Unfollowing ${userId} (${index+1}/${total})`);
      updateOverlay('Unfollowing...', `${index + 1} / ${total}`, ((index + 1) / total) * 100);
      const result = await IGUF_API.unfollow(userId);
      log("ok", `Unfollowed ✓ ${userId}`);

      chrome.runtime.sendMessage({
        type: IGUF_CONSTANTS.MSG.UNFOLLOW_RESULT,
        data: { success: true, userId, index, result }
      });

    } catch (err) {
      log("error", `Unfollow failed ${userId}: ${err.message || err}`);
      chrome.runtime.sendMessage({
        type: IGUF_CONSTANTS.MSG.UNFOLLOW_RESULT,
        data: {
          success: false, userId, index,
          error: err.message || String(err),
          errorType: err.type || 'UNKNOWN'
        }
      });
    }
  }

  console.log('[IGUF] Content script loaded');
})();
