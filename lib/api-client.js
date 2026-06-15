// lib/api-client.js — IG API calls (non-module, runs in content script context with cookies)

// Log helper: console + send to popup
function _apiLog(level, msg) {
  if (level === 'error') console.error('[API]', msg);
  else console.log('[API]', msg);
  try { chrome.runtime.sendMessage({ type: 'IGUF_LOG', source: 'API', message: msg, level }).catch(() => {}); } catch(e) {}
}

var IGUF_API = {
  _appId: '936619743392459',
  _base: 'https://www.instagram.com',

  _getCSRFToken() {
    const match = document.cookie.match(/csrftoken=([^;]+)/);
    return match ? match[1] : '';
  },

  _headers(extra = {}) {
    return {
      'X-IG-App-ID': this._appId,
      'X-Requested-With': 'XMLHttpRequest',
      ...extra
    };
  },

  async _fetchJSON(url, options = {}) {
    const method = options.method || 'GET';
    _apiLog("info", `${method} ${url}`);
    const resp = await fetch(url, { credentials: 'include', ...options });
    _apiLog(resp.ok ? "ok" : "warn", `Response: ${resp.status}`);
    if (resp.status === 429) {
      throw { type: 'RATE_LIMIT', status: 429, message: 'Rate limited (429)' };
    }
    if (resp.status === 403) {
      throw { type: 'ACTION_BLOCK', status: 403, message: 'Action blocked (403)' };
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw { type: 'HTTP_ERROR', status: resp.status, message: `HTTP ${resp.status}: ${text.slice(0, 200)}` };
    }
    return resp.json();
  },
  async getOwnUserId(username) {
    _apiLog("info", "getOwnUserId: " + username);
    const url = `${this._base}/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`;
    const raw = await this._fetchJSON(url, { headers: this._headers() });

    // Log raw response shape for debugging
    const topKeys = raw ? Object.keys(raw).join(',') : 'null';
    _apiLog("info", `Response top keys: [${topKeys}]`);

    // IG wraps response in {data: {user: {...}}, status: "ok"}
    // Try multiple nesting paths
    const user = raw?.data?.user || raw?.user || null;
    const userId = user?.id || user?.pk || user?.pk_id || null;

    if (userId) {
      _apiLog("ok", `User ID: ${userId} (from @${username})`);
      return String(userId);
    }

    // Log what we found
    if (user) {
      const userKeys = Object.keys(user).slice(0, 15).join(',');
      _apiLog("warn", `User object found but no id/pk. Keys: [${userKeys}]`);
    } else {
      _apiLog("warn", `No user object at all. Raw: ${JSON.stringify(raw).substring(0, 300)}`);
    }

    // Fallback: try GraphQL endpoint
    _apiLog("info", "Trying GraphQL fallback...");
    try {
      const gqlUrl = `${this._base}/graphql/query/?query_hash=c9100bf9110dd6361671f113dd02e7d6&variables=${encodeURIComponent(JSON.stringify({ username }))}`;
      const gqlRaw = await this._fetchJSON(gqlUrl, { headers: this._headers() });
      const gqlUser = gqlRaw?.data?.user;
      const gqlId = gqlUser?.id || gqlUser?.pk || null;
      if (gqlId) {
        _apiLog("ok", `User ID from GraphQL: ${gqlId}`);
        return String(gqlId);
      }
      _apiLog("warn", `GraphQL: no user ID. Keys: [${gqlRaw ? Object.keys(gqlRaw).join(',') : 'null'}]`);
    } catch (e) {
      _apiLog("warn", `GraphQL error: ${e.message}`);
    }

    throw new Error('Could not resolve user ID for @' + username);
  },

  async getList(userId, type, maxId = null) {
    // type: 'followers' or 'following'
    let url = `${this._base}/api/v1/friendships/${userId}/${type}/?count=100`;
    if (maxId) url += `&max_id=${encodeURIComponent(maxId)}`;
    const data = await this._fetchJSON(url, { headers: this._headers() });
    return {
      users: (data.users || []).map(u => ({
        pk: u.pk || u.pk_id,
        username: u.username,
        full_name: u.full_name || '',
        profile_pic_url: u.profile_pic_url || ''
      })),
      next_max_id: data.next_max_id || null
    };
  },

  async getAll(userId, type, onProgress) {
    const all = [];
    let maxId = null;
    let page = 0;
    while (true) {
      const result = await this.getList(userId, type, maxId);
      all.push(...result.users);
      page++;
      if (onProgress) onProgress({ type, count: all.length, page });
      if (!result.next_max_id || result.users.length === 0) break;
      maxId = result.next_max_id;
      // small delay between pagination
      await new Promise(r => setTimeout(r, 1000 + Math.random() * 1500));
    }
    return all;
  },

  async unfollow(userId) {
    const csrf = this._getCSRFToken();
    if (!csrf) throw new Error('CSRF token not found — are you logged in?');
    const url = `${this._base}/api/v1/friendships/destroy/${userId}/`;
    const body = `container_module=profile&user_id=${userId}`;
    const data = await this._fetchJSON(url, {
      method: 'POST',
      headers: this._headers({
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-CSRFToken': csrf
      }),
      body
    });
    return data;
  },

  detectLoggedIn() {
    _apiLog("info", "detectLoggedIn — checking cookies + DOM");
    // sessionid is often HttpOnly (invisible to content scripts).
    // Check csrftoken (always JS-accessible, IG needs it for AJAX)
    // and ds_user_id (typically not HttpOnly) instead.
    if (document.cookie.match(/csrftoken=[^;]+/)) return true;
    if (document.cookie.match(/ds_user_id=[^;]+/)) return true;
    // Fallback: check if page has logged-in indicators (nav bar, not login page)
    const onLoginPage = window.location.pathname === '/accounts/login/';
    _apiLog("info", "On login page: " + onLoginPage);
    if (onLoginPage) return false;
    const hasHomeIcon = !!document.querySelector('svg[aria-label="Home"]');
    const hasNewPost = !!document.querySelector('svg[aria-label="New post"]');
    _apiLog("info", "DOM: Home=" + hasHomeIcon + " NewPost=" + hasNewPost);
    if (hasHomeIcon) return true;
    if (hasNewPost) return true;
    // Last resort: check for profile link in nav
    const navLinks = document.querySelectorAll('nav a[href*="/"]');
    for (const a of navLinks) {
      if (a.querySelector('img[alt*="profile"], img[alt*="Profil"]')) return true;
    }
    _apiLog("error", "All login checks FAILED");
    return false;
  },

  detectUsername() {
    // 1. Try URL path (most reliable): instagram.com/username/
    const path = window.location.pathname;
    const urlMatch = path.match(/^\/([a-zA-Z0-9._]+)\/?$/);
    if (urlMatch) {
      const candidate = urlMatch[1];
      const reserved = ['explore', 'reels', 'stories', 'direct', 'accounts', 'p', 'reel', 'tv', 'tags', 'locations', 'about', 'legal', 'privacy', 'terms', 'settings', 'sessions', 'nametag'];
      if (!reserved.includes(candidate.toLowerCase())) {
        console.log('[API] Username from URL:', candidate);
        return candidate;
      }
    }

    // 2. Try meta tag
    const meta = document.querySelector('meta[property="og:description"]');
    if (meta) {
      const m = meta.content.match(/@([\w.]+)/);
      if (m) return m[1];
    }

    // 3. Try LD+JSON
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const s of scripts) {
      try {
        const d = JSON.parse(s.textContent);
        if (d && d.sameAs) {
          const m = d.sameAs.match(/instagram\.com\/([\w.]+)/);
          if (m) return m[1];
        }
      } catch {}
    }

    // 4. Try _sharedData
    try {
      const sd = window._sharedData;
      if (sd && sd.config && sd.config.viewer && sd.config.viewer.username) {
        return sd.config.viewer.username;
      }
    } catch {}

    return null;
  }
};
