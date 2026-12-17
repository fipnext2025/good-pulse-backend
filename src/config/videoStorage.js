// Multer storage that sends videos to Bunny Stream. It fills in `file.location`
// and `file.key` like multer-s3 does, so controllers work with either one.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const bunny = require('../services/bunnyStream');
const { deleteS3Object } = require('./s3');

const MB = 1024 * 1024;

// S3 keys look like "videos/123.mp4"; Bunny keys are bare video IDs
const removeVideo = async (key) => {
  if (key.includes('/')) return deleteS3Object(key);
  try {
    await bunny.deleteVideo(key);
  } catch (error) {
    console.error('Bunny delete error:', error.message);
  }
};

const bunnyStorage = {
  async _handleFile(req, file, cb) {
    // Buffer on disk so Bunny gets a Content-Length and memory stays flat
    const tempPath = path.join(os.tmpdir(), `upload-${crypto.randomUUID()}`);
    let videoId;
    try {
      await pipeline(file.stream, fs.createWriteStream(tempPath));
      // Over the size limit: multer rejects the request, so upload nothing
      if (file.stream.truncated) return cb(null, {});

      const { size } = await fs.promises.stat(tempPath);
      videoId = (await bunny.createVideo(req.body.title || file.originalname)).guid;
      await bunny.uploadVideo(videoId, tempPath);

      // Don't keep a video whose request fails later (e.g. validation)
      req.res.once('finish', () => {
        if (req.res.statusCode >= 400) removeVideo(videoId);
      });

      cb(null, {
        size,
        key: videoId,
        location: bunny.playlistUrl(videoId),
        thumbnailUrl: bunny.thumbnailUrl(videoId),
      });
    } catch (error) {
      if (videoId) await removeVideo(videoId);
      cb(error);
    } finally {
      await fs.promises.rm(tempPath, { force: true });
    }
  },

  _removeFile(req, file, cb) {
    if (!file.key) return cb(null);
    removeVideo(file.key).then(() => cb(null), cb);
  },
};

// Wraps an S3 storage: the "video" field goes to Bunny once it is configured
const withBunnyVideo = (s3Storage) => {
  const pick = (file) => (file.fieldname === 'video' && bunny.isEnabled() ? bunnyStorage : s3Storage);
  return {
    _handleFile: (req, file, cb) => pick(file)._handleFile(req, file, cb),
    _removeFile: (req, file, cb) => pick(file)._removeFile(req, file, cb),
  };
};

// Hard ceiling only; the real limit is the maxVideoMB setting. Evaluated when routes load.
const maxVideoSize = () => (bunny.isEnabled() ? 300 * MB : 100 * MB);

module.exports = { withBunnyVideo, maxVideoSize, removeVideo };
