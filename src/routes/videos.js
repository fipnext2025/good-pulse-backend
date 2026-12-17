const express = require('express');
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const auth = require('../middleware/auth');
const multer = require('multer');
const { videoUpload } = require('../config/s3');
const { withBunnyVideo, maxVideoSize } = require('../config/videoStorage');
const videoController = require('../controllers/videoController');

const router = express.Router();

const upload = multer({
  storage: withBunnyVideo(videoUpload.storage),
  limits: { fileSize: maxVideoSize() },
  fileFilter: videoUpload.fileFilter,
});

router.post(
  '/',
  auth,
  upload.single('video'),
  [body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 100 })],
  validate,
  videoController.upload
);

router.post(
  '/youtube-link',
  auth,
  [
    body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 100 }),
    body('youtubeUrl').trim().notEmpty().withMessage('YouTube URL is required'),
  ],
  validate,
  videoController.addYoutubeLink
);

router.get('/', auth, videoController.getAll);
router.get(
  '/:videoId/status',
  auth,
  [param('videoId').matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i).withMessage('Invalid video ID')],
  validate,
  videoController.getStatus
);
router.get('/:id', auth, videoController.getById);
router.delete('/:id', auth, videoController.delete);

module.exports = router;
