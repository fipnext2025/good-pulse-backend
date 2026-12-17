const Video = require('../models/Video');
const Submission = require('../models/Submission');
const bunny = require('../services/bunnyStream');
const appSettings = require('../services/appSettings');

// Webhook status values: 3 = finished, 4 = a resolution finished (playable)
const READY_STATUSES = [3, 4];

// Backstop for the app's length check: remove videos that are too long
exports.handle = async (req, res, next) => {
  try {
    if (!bunny.isValidWebhookSignature(req.body, req.headers)) {
      return res.status(401).json({ message: 'Invalid signature' });
    }

    const { VideoGuid, Status } = JSON.parse(req.body.toString('utf8'));
    if (!READY_STATUSES.includes(Status)) return res.sendStatus(200);

    let video;
    try {
      video = await bunny.getVideo(VideoGuid);
    } catch (error) {
      if (error.bunnyStatus === 404) return res.sendStatus(200); // already removed
      throw error;
    }

    const maxSeconds = appSettings.maxVideoSeconds(await appSettings.get());
    // length is whole seconds; allow for rounding
    if (video.length > maxSeconds + 1) {
      console.log(`Removing video ${VideoGuid}: ${video.length}s is over the ${maxSeconds}s limit`);
      await Submission.updateMany({ videoKey: VideoGuid }, { videoUrl: '', videoKey: '' });
      await Video.deleteMany({ videoKey: VideoGuid });
      await bunny.deleteVideo(VideoGuid);
    }

    res.sendStatus(200);
  } catch (error) {
    next(error); // a 5xx makes Bunny retry
  }
};
