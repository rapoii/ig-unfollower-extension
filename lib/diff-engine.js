// lib/diff-engine.js — compute non-followers from followers and following lists (non-module)

var IGUF_DiffEngine = {
  compute(followers, following) {
    const followerPks = new Set(followers.map(u => String(u.pk)));
    return following.filter(u => !followerPks.has(String(u.pk)));
  },

  shuffle(array) {
    const a = [...array];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
};
