// lib/constants.js — shared constants (non-module, works in content script)

var IGUF_CONSTANTS = {
  APP_ID: '936619743392459',
  BASE_URL: 'https://www.instagram.com',
  API_BASE: 'https://www.instagram.com/api/v1',
  ENDPOINTS: {
    PROFILE_INFO: '/api/v1/users/web_profile_info/',
    FOLLOWERS: '/api/v1/friendships/{user_id}/followers/',
    FOLLOWING: '/api/v1/friendships/{user_id}/following/',
    UNFOLLOW: '/api/v1/friendships/destroy/{user_id}/'
  },
  DEFAULT_SETTINGS: {
    delayMinSec: 45,
    delayMaxSec: 90,
    cooldownEveryN: 10,
    cooldownSec: 300
  },
  DAILY_CAP: 100,
  STORAGE_PREFIX: 'iguf_',
  MSG: {
    // Popup → SW
    SCAN_REQUEST: 'SCAN_REQUEST',
    UNFOLLOW_START: 'UNFOLLOW_START',
    UNFOLLOW_PAUSE: 'UNFOLLOW_PAUSE',
    UNFOLLOW_STOP: 'UNFOLLOW_STOP',
    EXPORT_REQUEST: 'EXPORT_REQUEST',
    GET_STATE: 'GET_STATE',
    CLEAR_DATA: 'CLEAR_DATA',
    UPDATE_SETTINGS: 'UPDATE_SETTINGS',
    // SW → Content
    SCAN_START: 'SCAN_START',
    UNFOLLOW_USER: 'UNFOLLOW_USER',
    PING: 'PING',
    // Content → SW
    SCAN_PROGRESS: 'SCAN_PROGRESS',
    SCAN_COMPLETE: 'SCAN_COMPLETE',
    SCAN_ERROR: 'SCAN_ERROR',
    UNFOLLOW_RESULT: 'UNFOLLOW_RESULT',
    PONG: 'PONG',
    // SW → Popup
    STATE_UPDATE: 'STATE_UPDATE',
    EXPORT_DATA: 'EXPORT_DATA'
  }
};
