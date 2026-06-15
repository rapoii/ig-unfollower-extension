// lib/storage.js — chrome.storage.local wrapper (non-module, works in content script)

var IGUF_Storage = {
  _prefix: 'iguf_',

  async get(keys) {
    const prefixedKeys = keys.map(k => this._prefix + k);
    const result = await chrome.storage.local.get(prefixedKeys);
    const out = {};
    for (const k of keys) {
      out[k] = result[this._prefix + k] !== undefined ? result[this._prefix + k] : null;
    }
    return out;
  },

  async set(obj) {
    const prefixed = {};
    for (const [k, v] of Object.entries(obj)) {
      prefixed[this._prefix + k] = v;
    }
    await chrome.storage.local.set(prefixed);
  },

  async remove(keys) {
    await chrome.storage.local.remove(keys.map(k => this._prefix + k));
  },

  async getState() {
    const { state } = await this.get(['state']);
    return state || { status: 'idle', scanProgress: null, unfollowProgress: null, error: null };
  },

  async setState(partial) {
    const current = await this.getState();
    await this.set({ state: { ...current, ...partial } });
  },

  async getSettings() {
    const { settings } = await this.get(['settings']);
    return settings || { delayMinSec: 45, delayMaxSec: 90, cooldownEveryN: 10, cooldownSec: 300 };
  },

  async setSettings(s) {
    await this.set({ settings: s });
  },

  async getFollowers() {
    const { followers } = await this.get(['followers']);
    return followers;
  },

  async setFollowers(data) {
    await this.set({ followers: data });
  },

  async getFollowing() {
    const { following } = await this.get(['following']);
    return following;
  },

  async setFollowing(data) {
    await this.set({ following: data });
  },

  async getNonFollowers() {
    const { non_followers } = await this.get(['non_followers']);
    return non_followers;
  },

  async setNonFollowers(data) {
    await this.set({ non_followers: data });
  },

  async clearAll() {
    await this.remove(['followers', 'following', 'non_followers', 'state']);
  }
};
