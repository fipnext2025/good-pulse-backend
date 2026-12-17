// Where a Bunny Stream video is in its processing, in terms the app can show
const bunny = require('./bunnyStream');

// Bunny's video status values: 0 created, 1 uploaded, 2 processing, 3 transcoding,
// 4 finished, 5 error, 6 upload failed, 7 JIT segmenting, 8 JIT playlists created
const FINISHED = [4, 8];
const FAILED = [5, 6];

const toState = (video) => {
  if (FAILED.includes(video.status)) return { state: 'failed', progress: 0 };
  // playable as soon as the first resolution is done, even while others are still encoding
  if (FINISHED.includes(video.status) || video.availableResolutions) {
    return { state: 'ready', progress: 100 };
  }
  const progress = Math.min(99, Math.max(0, Math.round(Number(video.encodeProgress) || 0)));
  return { state: 'processing', progress };
};

// Many people can open the same post, so don't ask Bunny every time
const PROCESSING_CACHE_MS = 10 * 1000;
const SETTLED_CACHE_MS = 5 * 60 * 1000;
const MAX_CACHED = 1000;
const cache = new Map();

const get = async (videoId) => {
  const hit = cache.get(videoId);
  if (hit && hit.expires > Date.now()) return hit.value;

  let value;
  try {
    value = toState(await bunny.getVideo(videoId));
  } catch (error) {
    if (error.bunnyStatus !== 404) throw error;
    value = { state: 'removed', progress: 0 };
  }

  if (cache.size >= MAX_CACHED) cache.clear();
  const ttl = value.state === 'processing' ? PROCESSING_CACHE_MS : SETTLED_CACHE_MS;
  cache.set(videoId, { value, expires: Date.now() + ttl });
  return value;
};

module.exports = { get, toState };
