// Reporting, blocking and account deletion (all required by Google Play and the App Store)
const mongoose = require('mongoose');
const User = require('../models/User');
const Submission = require('../models/Submission');
const LiveStream = require('../models/LiveStream');
const Notification = require('../models/Notification');
const Report = require('../models/Report');
const Video = require('../models/Video');
const { deleteS3Object } = require('../config/s3');
const { removeVideo } = require('../config/videoStorage');

const isId = (id) => mongoose.isValidObjectId(id);

// POST /api/reports { targetType: 'post' | 'user', targetId, reason }
exports.createReport = async (req, res, next) => {
  try {
    const { targetType, targetId, reason } = req.body;
    if (!['post', 'user'].includes(targetType) || !isId(targetId) || !Report.REASONS.includes(reason)) {
      return res.status(400).json({ message: 'Please choose what to report and a reason' });
    }

    let submissionId = null;
    let reportedUserId = targetId;
    if (targetType === 'post') {
      const post = await Submission.findById(targetId).select('userId').lean();
      if (!post) return res.status(404).json({ message: 'This post no longer exists' });
      submissionId = post._id;
      reportedUserId = post.userId;
    } else if (!(await User.exists({ _id: targetId }))) {
      return res.status(404).json({ message: 'This user no longer exists' });
    }
    if (String(reportedUserId) === String(req.userId)) {
      return res.status(400).json({ message: 'You cannot report yourself' });
    }

    // Reporting the same thing again updates the reason and reopens it
    await Report.findOneAndUpdate(
      { reporterId: req.userId, targetType, submissionId, reportedUserId },
      { reason, status: 'open' },
      { upsert: true, runValidators: true }
    );
    res.status(201).json({ message: 'Thank you. Our team will review this.' });
  } catch (error) {
    next(error);
  }
};

// GET /api/profile/blocked
exports.getBlocked = async (req, res, next) => {
  try {
    const users = await User.find({ _id: { $in: req.user.blockedUsers || [] } }).select('name avatar').lean();
    res.json({ data: users });
  } catch (error) {
    next(error);
  }
};

// PUT /api/profile/blocked/:userId
exports.blockUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!isId(userId) || !(await User.exists({ _id: userId }))) {
      return res.status(404).json({ message: 'User not found' });
    }
    if (userId === String(req.userId)) return res.status(400).json({ message: 'You cannot block yourself' });
    await User.updateOne({ _id: req.userId }, { $addToSet: { blockedUsers: userId } });
    res.json({ message: 'User blocked' });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/profile/blocked/:userId
exports.unblockUser = async (req, res, next) => {
  try {
    if (!isId(req.params.userId)) return res.status(404).json({ message: 'User not found' });
    await User.updateOne({ _id: req.userId }, { $pull: { blockedUsers: req.params.userId } });
    res.json({ message: 'User unblocked' });
  } catch (error) {
    next(error);
  }
};

// Photos and videos, one after another; a file that fails is logged and skipped
const deleteFiles = async (images, videos) => {
  for (const key of images) await deleteS3Object(key);
  for (const key of videos) await removeVideo(key);
};

// DELETE /api/profile/me - the account, everything posted with it, and the files
exports.deleteAccount = async (req, res, next) => {
  try {
    const userId = req.userId;
    const [posts, oldVideos] = await Promise.all([
      Submission.find({ userId }).select('images imageKey videoKey').lean(),
      Video.find({ userId }).select('videoKey').lean(),
    ]);

    const images = new Set();
    const videos = new Set();
    posts.forEach((p) => {
      (p.images || []).forEach((i) => i.key && images.add(i.key));
      if (p.imageKey) images.add(p.imageKey);
      if (p.videoKey) videos.add(p.videoKey);
    });
    oldVideos.forEach((v) => v.videoKey && videos.add(v.videoKey));
    // The avatar is stored only as a URL: its key is the path
    if (req.user.avatar && req.user.avatar.includes('.amazonaws.com/')) {
      images.add(decodeURIComponent(new URL(req.user.avatar).pathname.slice(1)));
    }

    const postIds = posts.map((p) => p._id);
    // Other people's deeds for this user's issues stay, but stand on their own
    await Submission.updateMany({ linkedIssueId: { $in: postIds } }, { $set: { linkedIssueId: null } });
    await Promise.all([
      Submission.deleteMany({ userId }),
      Video.deleteMany({ userId }),
      LiveStream.deleteMany({ userId }),
      Notification.deleteMany({ userId }),
      Report.deleteMany({ $or: [{ reporterId: userId }, { reportedUserId: userId }] }),
      User.updateMany({ blockedUsers: userId }, { $pull: { blockedUsers: userId } }),
    ]);
    // Last: if a step above fails, the user can still sign in and try again
    await User.deleteOne({ _id: userId });

    res.json({ message: 'Your account has been deleted' });
    deleteFiles(images, videos).catch((e) => console.error('Account file cleanup error:', e.message));
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/reports?status=open
exports.getReports = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 20;
    const filter = { status: req.query.status === 'closed' ? 'closed' : 'open' };
    const [reports, total] = await Promise.all([
      Report.find(filter)
        .populate('reporterId', 'name')
        .populate('reportedUserId', 'name phone')
        .populate('submissionId', 'title status submissionType')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Report.countDocuments(filter),
    ]);
    res.json({ data: reports, page, totalPages: Math.ceil(total / limit), total });
  } catch (error) {
    next(error);
  }
};

// PUT /api/admin/reports/:id/close
exports.closeReport = async (req, res, next) => {
  try {
    const report = await Report.findByIdAndUpdate(req.params.id, { status: 'closed' });
    if (!report) return res.status(404).json({ message: 'Report not found' });
    res.json({ message: 'Report closed' });
  } catch (error) {
    next(error);
  }
};
