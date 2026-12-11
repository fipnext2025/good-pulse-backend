// Bunny Stream API client: https://docs.bunny.net/reference/video_createvideo
const fs = require('fs');
const crypto = require('crypto');

const API = 'https://video.bunnycdn.com/library';

// Read at call time so dotenv has already loaded
const config = () => ({
  libraryId: process.env.BUNNY_STREAM_LIBRARY_ID,
  apiKey: process.env.BUNNY_STREAM_API_KEY,
  cdnHost: process.env.BUNNY_STREAM_CDN_HOST, // e.g. vz-xxxx.b-cdn.net
  readOnlyKey: process.env.BUNNY_STREAM_READ_ONLY_API_KEY, // signs webhooks
});

// Until these are set, videos keep going to S3
const isEnabled = () => {
  const { libraryId, apiKey, cdnHost } = config();
  return Boolean(libraryId && apiKey && cdnHost);
};

const request = async (path, { headers, timeout = 30000, ...options } = {}) => {
  const { libraryId, apiKey } = config();
  const res = await fetch(`${API}/${libraryId}/videos${path}`, {
    ...options,
    headers: { AccessKey: apiKey, ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) {
    const error = new Error(`Video service request failed (${res.status})`);
    error.statusCode = 502;
    error.bunnyStatus = res.status;
    throw error;
  }
  return res.json();
};

const createVideo = (title) =>
  request('', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });

const uploadVideo = async (videoId, filePath) => {
  const { size } = await fs.promises.stat(filePath);
  const body = fs.createReadStream(filePath);
  try {
    await request(`/${videoId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) },
      body,
      duplex: 'half', // required by fetch for stream bodies
      timeout: 10 * 60 * 1000,
    });
  } finally {
    body.destroy();
  }
};

const getVideo = (videoId) => request(`/${videoId}`);

const deleteVideo = async (videoId) => {
  try {
    await request(`/${videoId}`, { method: 'DELETE' });
  } catch (error) {
    if (error.bunnyStatus !== 404) throw error; // already gone is fine
  }
};

const playlistUrl = (videoId) => `https://${config().cdnHost}/${videoId}/playlist.m3u8`;
const thumbnailUrl = (videoId) => `https://${config().cdnHost}/${videoId}/thumbnail.jpg`;

const isValidWebhookSignature = (rawBody, headers) => {
  const { readOnlyKey } = config();
  const signature = headers['x-bunnystream-signature'];
  if (!readOnlyKey || !signature || !Buffer.isBuffer(rawBody)) return false;
  if (headers['x-bunnystream-signature-version'] !== 'v1') return false;
  if (headers['x-bunnystream-signature-algorithm'] !== 'hmac-sha256') return false;

  const expected = Buffer.from(crypto.createHmac('sha256', readOnlyKey).update(rawBody).digest('hex'));
  const received = Buffer.from(signature);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
};

module.exports = {
  isEnabled,
  createVideo,
  uploadVideo,
  getVideo,
  deleteVideo,
  playlistUrl,
  thumbnailUrl,
  isValidWebhookSignature,
};
