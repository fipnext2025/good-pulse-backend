const AppSetting = require('../models/AppSetting');

// For settings saved before maxVideoSeconds existed
const DEFAULT_MAX_VIDEO_SECONDS = 180;

const EDITABLE = ['youtubeLinksEnabled', 'maxVideoMB', 'maxImageMB', 'maxVideoSeconds'];

// Read on every upload, so keep a short in-memory copy
const CACHE_MS = 30 * 1000;
let cached = null;
let cachedAt = 0;

const get = async () => {
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
  const doc = await AppSetting.findOneAndUpdate(
    { key: 'app' },
    { $setOnInsert: { key: 'app' } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  cached = doc;
  cachedAt = Date.now();
  return doc;
};

const update = async (changes) => {
  const patch = {};
  for (const field of EDITABLE) {
    if (changes[field] !== undefined) patch[field] = changes[field];
  }
  const doc = await AppSetting.findOneAndUpdate(
    { key: 'app' },
    { $set: patch },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  cached = doc;
  cachedAt = Date.now();
  return doc;
};

// Longer videos are also removed after upload (see bunnyWebhookController)
const maxVideoSeconds = (s) => s.maxVideoSeconds ?? DEFAULT_MAX_VIDEO_SECONDS;

// What the app needs to know before it uploads
const toPublic = (s) => ({
  youtubeLinksEnabled: s.youtubeLinksEnabled,
  maxVideoMB: s.maxVideoMB,
  maxImageMB: s.maxImageMB,
  maxVideoSeconds: maxVideoSeconds(s),
});

module.exports = { get, update, toPublic, maxVideoSeconds };
