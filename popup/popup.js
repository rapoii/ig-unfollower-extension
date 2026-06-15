// popup.js — popup UI logic

(function() {
  'use strict';

  const MSG = {
    SCAN_REQUEST: 'SCAN_REQUEST',
    UNFOLLOW_START: 'UNFOLLOW_START',
    UNFOLLOW_PAUSE: 'UNFOLLOW_PAUSE',
    UNFOLLOW_STOP: 'UNFOLLOW_STOP',
    EXPORT_REQUEST: 'EXPORT_REQUEST',
    GET_STATE: 'GET_STATE',
    CLEAR_DATA: 'CLEAR_DATA',
    UPDATE_SETTINGS: 'UPDATE_SETTINGS',
    STATE_UPDATE: 'STATE_UPDATE'
  };

  const STORAGE_PREFIX = 'iguf_';
  const LOG_TYPE = 'IGUF_LOG';

  // --- Activity Log ---
  let logCount = 0;
  const logEntries = document.getElementById('log-entries');
  const logCountEl = document.getElementById('log-count');
  const btnClearLog = document.getElementById('btn-clear-log');

  function addLog(source, message, level = 'info') {
    logCount++;
    logCountEl.textContent = logCount;
    const entry = document.createElement('div');
    entry.className = 'log-entry' + (level === 'error' ? ' log-error' : level === 'warn' ? ' log-warn' : level === 'ok' ? ' log-ok' : '');
    const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
    const srcClass = source === 'SW' ? 'log-src-sw' : source === 'CS' ? 'log-src-cs' : source === 'API' ? 'log-src-api' : 'log-src-popup';
    entry.innerHTML = `<span class="log-time">${time}</span><span class="log-src ${srcClass}">[${source}]</span> ${escapeHtml(message)}`;
    logEntries.appendChild(entry);
    logEntries.scrollTop = logEntries.scrollHeight;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  btnClearLog.addEventListener('click', () => {
    logEntries.innerHTML = '';
    logCount = 0;
    logCountEl.textContent = '0';
  });

  document.getElementById('btn-copy-log').addEventListener('click', () => {
    const text = formatLogs();
    navigator.clipboard.writeText(text).then(() => {
      document.getElementById('btn-copy-log').textContent = '✓ Copied!';
      setTimeout(() => { document.getElementById('btn-copy-log').textContent = '📋 Copy'; }, 2000);
    });
  });

  document.getElementById('btn-send-log').addEventListener('click', async () => {
    const btn = document.getElementById('btn-send-log');
    btn.textContent = '⏳ Sending...';
    try {
      const { settings } = await storageGet(['settings']);
      const token = settings?.tgToken;
      const chatId = settings?.tgChat;
      if (!token || !chatId) {
        btn.textContent = '❌ Set Token & Chat ID first';
        setTimeout(() => { btn.textContent = '📤 Send to Telegram'; }, 3000);
        return;
      }
      const text = formatLogs();
      const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: '📋 *IG Unfollower Extension — Activity Log*\n\n```\n' + text + '\n```',
          parse_mode: 'Markdown'
        })
      });
      const data = await resp.json();
      if (data.ok) {
        btn.textContent = '✓ Sent!';
        addLog('Popup', 'Log sent to Telegram ✓');
      } else {
        btn.textContent = '❌ ' + (data.description || 'Failed');
        addLog('Popup', 'Telegram error: ' + (data.description || 'unknown'), 'error');
      }
    } catch (e) {
      btn.textContent = '❌ Network error';
      addLog('Popup', 'Send failed: ' + e.message, 'error');
    }
    setTimeout(() => { btn.textContent = '📤 Send to Telegram'; }, 3000);
  });

  function formatLogs() {
    const entries = logEntries.querySelectorAll('.log-entry');
    const lines = [];
    entries.forEach(e => {
      const time = e.querySelector('.log-time')?.textContent || '';
      const src = e.querySelector('.log-src')?.textContent || '';
      const msg = e.textContent.replace(time, '').replace(src, '').trim();
      lines.push(`${time} ${src} ${msg}`);
    });
    return lines.join('\n');
  }

  addLog('Popup', 'Extension popup opened');

  // --- DOM refs ---
  const sections = {
    idle: document.getElementById('section-idle'),
    scanning: document.getElementById('section-scanning'),
    ready: document.getElementById('section-ready'),
    unfollowing: document.getElementById('section-unfollowing'),
    done: document.getElementById('section-done')
  };

  const els = {
    btnScan: document.getElementById('btn-scan'),
    errorBanner: document.getElementById('error-banner'),
    lastScanInfo: document.getElementById('last-scan-info'),
    scanDetail: document.getElementById('scan-detail'),
    statFollowers: document.getElementById('stat-followers'),
    statFollowing: document.getElementById('stat-following'),
    statNonfollowers: document.getElementById('stat-nonfollowers'),
    chkSelectAll: document.getElementById('chk-select-all'),
    btnUnfollow: document.getElementById('btn-unfollow'),
    selectedCount: document.getElementById('selected-count'),
    nonfollowersList: document.getElementById('nonfollowers-list'),
    btnExport: document.getElementById('btn-export'),
    btnRescan: document.getElementById('btn-rescan'),
    btnClear: document.getElementById('btn-clear'),
    progressBar: document.getElementById('progress-bar'),
    unfollowDetail: document.getElementById('unfollow-detail'),
    unfollowEta: document.getElementById('unfollow-eta'),
    unfollowError: document.getElementById('unfollow-error'),
    btnPause: document.getElementById('btn-pause'),
    btnStop: document.getElementById('btn-stop'),
    doneDetail: document.getElementById('done-detail'),
    btnFreshScan: document.getElementById('btn-fresh-scan'),
    setDelayMin: document.getElementById('set-delay-min'),
    setDelayMax: document.getElementById('set-delay-max'),
    setCooldownN: document.getElementById('set-cooldown-n'),
    setCooldownSec: document.getElementById('set-cooldown-sec'),
    setDailyCap: document.getElementById('set-daily-cap'),
    setTgToken: document.getElementById('set-tg-token'),
    setTgChat: document.getElementById('set-tg-chat'),
    btnSaveSettings: document.getElementById('btn-save-settings')
  };

  let nonFollowersUsers = [];
  let selectedPks = new Set();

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

  // --- Show/hide sections ---
  function showSection(name) {
    for (const [k, el] of Object.entries(sections)) {
      el.style.display = k === name ? '' : 'none';
    }
  }

  // --- Rendering ---
  function renderUserList() {
    els.nonfollowersList.innerHTML = '';
    for (const user of nonFollowersUsers) {
      const div = document.createElement('div');
      div.className = 'user-item';
      const pk = String(user.pk);
      const checked = selectedPks.has(pk) ? 'checked' : '';
      // Build DOM safely (no innerHTML with user data to prevent XSS)
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.dataset.pk = pk;
      if (checked) chk.checked = true;

      const img = document.createElement('img');
      img.src = user.profile_pic_url || '';
      img.alt = '';
      img.onerror = function() {
        this.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect fill="#333" width="32" height="32" rx="16"/></svg>');
      };

      const userInfo = document.createElement('div');
      userInfo.className = 'user-info';

      const usernameEl = document.createElement('div');
      usernameEl.className = 'username';
      usernameEl.textContent = '@' + user.username;

      const fullnameEl = document.createElement('div');
      fullnameEl.className = 'fullname';
      fullnameEl.textContent = user.full_name || '';

      userInfo.appendChild(usernameEl);
      userInfo.appendChild(fullnameEl);
      div.appendChild(chk);
      div.appendChild(img);
      div.appendChild(userInfo);
      chk.addEventListener('change', (e) => {
        if (e.target.checked) selectedPks.add(pk);
        else selectedPks.delete(pk);
        updateSelectedCount();
      });
      els.nonfollowersList.appendChild(div);
    }
    updateSelectedCount();
  }

  function updateSelectedCount() {
    els.selectedCount.textContent = selectedPks.size;
  }

  // --- State handler ---
  async function applyState(state) {
    console.log('[Popup] State update:', state?.status, state);
    if (!state) { showSection('idle'); return; }

    switch (state.status) {
      case 'idle':
        showSection('idle');
        if (state.error) {
          els.errorBanner.style.display = '';
          els.errorBanner.textContent = state.error;
        } else {
          els.errorBanner.style.display = 'none';
        }
        // Show last scan info if available
        const { followers, following, non_followers } = await storageGet(['followers', 'following', 'non_followers']);
        if (followers && followers.scannedAt) {
          els.lastScanInfo.style.display = '';
          const date = new Date(followers.scannedAt).toLocaleString();
          els.lastScanInfo.textContent = `Last scan: ${date}`;
        } else {
          els.lastScanInfo.style.display = 'none';
        }
        break;

      case 'scanning':
        showSection('scanning');
        if (state.scanProgress) {
          els.scanDetail.textContent = `${state.scanProgress.phase}: ${state.scanProgress.count} found`;
        }
        break;

      case 'ready':
        showSection('ready');
        els.errorBanner.style.display = 'none';
        if (state.followersCount !== undefined) {
          els.statFollowers.textContent = state.followersCount;
          els.statFollowing.textContent = state.followingCount;
          els.statNonfollowers.textContent = state.nonFollowersCount;
        }
        // Load non-followers for list
        const nfData = await storageGet(['non_followers']);
        if (nfData.non_followers && nfData.non_followers.users) {
          nonFollowersUsers = nfData.non_followers.users;
          selectedPks = new Set(nonFollowersUsers.map(u => String(u.pk)));
          els.chkSelectAll.checked = true;
          renderUserList();
        }
        break;

      case 'unfollowing':
        showSection('unfollowing');
        if (state.unfollowProgress) {
          const p = state.unfollowProgress;
          const pct = p.total > 0 ? Math.round((p.current / p.total) * 100) : 0;
          els.progressBar.style.width = pct + '%';
          els.unfollowDetail.textContent = `${p.current} / ${p.total} — ✅ ${p.success}  ❌ ${p.failed}`;
          // ETA
          const remaining = p.total - p.current;
          const avgDelay = 67; // avg of 45-90
          const etaSec = remaining * avgDelay;
          const mins = Math.floor(etaSec / 60);
          els.unfollowEta.textContent = `~${mins} min remaining`;
        }
        els.unfollowError.style.display = 'none';
        els.btnPause.textContent = '⏸️ Pause';
        break;

      case 'paused':
        showSection('unfollowing');
        els.btnPause.textContent = '▶️ Resume';
        if (state.error) {
          els.unfollowError.style.display = '';
          els.unfollowError.textContent = state.error;
        }
        if (state.unfollowProgress) {
          const p = state.unfollowProgress;
          const pct = p.total > 0 ? Math.round((p.current / p.total) * 100) : 0;
          els.progressBar.style.width = pct + '%';
          els.unfollowDetail.textContent = `PAUSED — ${p.current} / ${p.total} — ✅ ${p.success}  ❌ ${p.failed}`;
        }
        break;

      case 'done':
        showSection('done');
        if (state.unfollowProgress) {
          const p = state.unfollowProgress;
          els.doneDetail.textContent = `Unfollowed: ${p.success} succeeded, ${p.failed} failed out of ${p.total} total.`;
        }
        break;
    }
  }

  // --- Initialize ---
  async function init() {
    // Load settings
    const { settings } = await storageGet(['settings']);
    console.log('[Popup] Loaded settings:', settings);
    if (settings) {
      els.setDelayMin.value = settings.delayMinSec !== undefined ? settings.delayMinSec : 45;
      els.setDelayMax.value = settings.delayMaxSec !== undefined ? settings.delayMaxSec : 90;
      els.setCooldownN.value = settings.cooldownEveryN !== undefined ? settings.cooldownEveryN : 10;
      els.setCooldownSec.value = settings.cooldownSec !== undefined ? settings.cooldownSec : 300;
      els.setDailyCap.value = settings.dailyCap !== undefined ? settings.dailyCap : 0;
      els.setTgToken.value = settings.tgToken || '';
      els.setTgChat.value = settings.tgChat || '';
    }

    // Get current state
    chrome.runtime.sendMessage({ type: MSG.GET_STATE }, (resp) => {
      if (resp && resp.data) applyState(resp.data);
      else showSection('idle');
    });

    // Listen for state updates + log messages
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === MSG.STATE_UPDATE) {
        applyState(msg.data);
      }
      if (msg.type === LOG_TYPE) {
        addLog(msg.source || '?', msg.message || '', msg.level || 'info');
      }
    });

    // --- Event handlers ---
    els.btnScan.addEventListener('click', () => {
      console.log('[Popup] Scan button clicked');
      els.errorBanner.style.display = 'none';
      chrome.runtime.sendMessage({ type: MSG.SCAN_REQUEST }, (resp) => {
        console.log('[Popup] SCAN_REQUEST response:', resp);
      });
      showSection('scanning');
    });

    els.chkSelectAll.addEventListener('change', () => {
      if (els.chkSelectAll.checked) {
        selectedPks = new Set(nonFollowersUsers.map(u => String(u.pk)));
      } else {
        selectedPks.clear();
      }
      renderUserList();
    });

    els.btnUnfollow.addEventListener('click', () => {
      if (selectedPks.size === 0) return;
      chrome.runtime.sendMessage({
        type: MSG.UNFOLLOW_START,
        selected: Array.from(selectedPks)
      });
    });

    els.btnPause.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.UNFOLLOW_PAUSE });
    });

    els.btnStop.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.UNFOLLOW_STOP });
    });

    els.btnRescan.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.CLEAR_DATA }, () => {
        chrome.runtime.sendMessage({ type: MSG.SCAN_REQUEST });
        showSection('scanning');
      });
    });

    els.btnClear.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.CLEAR_DATA });
    });

    els.btnFreshScan.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.CLEAR_DATA }, () => {
        chrome.runtime.sendMessage({ type: MSG.SCAN_REQUEST });
        showSection('scanning');
      });
    });

    els.btnExport.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.EXPORT_REQUEST }, (resp) => {
        if (resp && resp.ok && resp.data) {
          exportCSV(resp.data.users);
        }
      });
    });

    els.btnSaveSettings.addEventListener('click', () => {
      const settings = {
        delayMinSec: parseInt(els.setDelayMin.value) || 45,
        delayMaxSec: parseInt(els.setDelayMax.value) || 90,
        cooldownEveryN: parseInt(els.setCooldownN.value) || 10,
        cooldownSec: parseInt(els.setCooldownSec.value) || 300,
        dailyCap: parseInt(els.setDailyCap.value) || 0,
        tgToken: els.setTgToken.value.trim(),
        tgChat: els.setTgChat.value.trim()
      };
      console.log('[Popup] Saving settings:', settings);
      addLog('Popup', 'Saving settings: ' + JSON.stringify(settings));
      chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings }, (resp) => {
        console.log('[Popup] Settings save response:', resp);
        addLog('Popup', 'Settings saved ✓');
      });
      els.btnSaveSettings.textContent = '✓ Saved!';
      setTimeout(() => { els.btnSaveSettings.textContent = 'Save Settings'; }, 2000);
    });
  }

  function exportCSV(users) {
    const header = 'username,full_name,profile_url\n';
    const rows = users.map(u =>
      `"${u.username}","${(u.full_name || '').replace(/"/g, '""')}","https://instagram.com/${u.username}"`
    ).join('\n');
    const csv = header + rows;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ig_non_followers_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  init();
})();
