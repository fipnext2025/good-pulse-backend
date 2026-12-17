// Upload rules for deeds / issues, driven by the admin settings (see services/appSettings):
//   - images up to maxImageMB each, a video up to maxVideoMB
//   - a video OR a YouTube link, never both
//   - YouTube links only while youtubeLinksEnabled
//   - no file is stored for a post without a title and description
// Files are checked while they stream in, so a file that breaks a rule is never stored.
const { Transform } = require('stream');
const appSettings = require('../services/appSettings');
const { deleteS3Object } = require('../config/s3');
const { removeVideo } = require('../config/videoStorage');

const MB = 1024 * 1024;
const IMAGE_FIELDS = ['images', 'image'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/3gpp', 'video/webm', 'video/x-matroska'];

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const formatMB = (mb) => `${Number(mb.toFixed(1))}MB`;

const hasYoutubeUrl = (req) => Boolean(req.body?.youtubeUrl && String(req.body.youtubeUrl).trim());

const youtubeError = (req, hasVideo) => {
  if (!hasYoutubeUrl(req)) return null;
  if (!req.uploadSettings.youtubeLinksEnabled) return httpError(400, 'YouTube links are not accepted right now');
  if (hasVideo) return httpError(400, 'Add either a video or a YouTube link, not both');
  return null;
};

// Runs before multer: loads the current settings for this request
const loadUploadSettings = async (req, res, next) => {
  try {
    req.uploadSettings = await appSettings.get();
    next();
  } catch (error) {
    next(error);
  }
};

// Passes the file through, failing once it grows past `maxBytes`
const capSize = (source, maxBytes, message) => {
  let received = 0;
  const counter = new Transform({
    transform(chunk, encoding, cb) {
      received += chunk.length;
      if (received > maxBytes) return cb(httpError(413, message));
      cb(null, chunk);
    },
  });
  source.on('error', (error) => counter.destroy(error));
  return source.pipe(counter);
};

// Wraps a multer storage engine with the rules above
const withUploadRules = (storage) => ({
  _handleFile(req, file, cb) {
    const settings = req.uploadSettings;
    const isVideo = file.fieldname === 'video';
    const isImage = IMAGE_FIELDS.includes(file.fieldname);

    // The app sends the text fields before the files
    for (const field of ['title', 'description']) {
      if (!String(req.body?.[field] || '').trim()) {
        return cb(httpError(400, `Please add a ${field} before uploading photos or a video`));
      }
    }

    if (isVideo && !VIDEO_TYPES.includes(file.mimetype)) {
      return cb(httpError(400, 'Unsupported video format. Please use MP4 or MOV.'));
    }
    if (isImage && !IMAGE_TYPES.includes(file.mimetype)) {
      return cb(httpError(400, 'Unsupported image format. Please use JPG, PNG or WebP.'));
    }
    // The app sends youtubeUrl before the files, so this usually stops the video early
    if (isVideo) {
      const error = youtubeError(req, true);
      if (error) return cb(error);
    }

    const limitMB = isVideo ? settings.maxVideoMB : settings.maxImageMB;
    const what = isVideo ? 'Video' : 'Each photo';
    // multer makes `file.stream` read-only, so redefine it rather than assign
    Object.defineProperty(file, 'stream', {
      configurable: true,
      enumerable: false,
      value: capSize(file.stream, limitMB * MB, `${what} must be ${formatMB(limitMB)} or smaller`),
    });
    storage._handleFile(req, file, cb);
  },

  _removeFile(req, file, cb) {
    storage._removeFile(req, file, cb);
  },
});

const removeUploadedFiles = async (req) => {
  const files = Object.values(req.files || {}).flat();
  await Promise.all(files.map((file) => {
    if (!file.key) return null;
    if (file.fieldname !== 'video') return deleteS3Object(file.key);
    // A Bunny video (bare id) is removed by its storage when the request fails
    return file.key.includes('/') ? removeVideo(file.key) : null;
  }));
};

// Runs after multer: catches a youtubeUrl that arrived after the video
const checkMediaRules = async (req, res, next) => {
  const error = youtubeError(req, Boolean(req.files?.video?.length));
  if (!error) return next();
  await removeUploadedFiles(req);
  next(error);
};

// multer passes an error on before the request is fully read. Replying then makes Node
// close the connection while the phone is still sending, and the app sees a network
// error instead of the message. Read and discard the rest of the body first.
const drainOnError = (upload) => (req, res, next) => {
  upload(req, res, (error) => {
    if (!error || req.complete) return next(error);
    let called = false;
    const finish = () => {
      if (called) return;
      called = true;
      next(error);
    };
    req.once('end', finish);
    req.once('close', finish);
    req.resume();
  });
};

module.exports = { loadUploadSettings, withUploadRules, checkMediaRules, drainOnError };
