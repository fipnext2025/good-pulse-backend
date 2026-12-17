const mongoose = require('mongoose');

const REASONS = ['spam', 'abuse', 'nudity', 'violence', 'false', 'privacy', 'other'];

const reportSchema = new mongoose.Schema(
  {
    reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: ['post', 'user'], required: true },
    submissionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Submission', default: null },
    reportedUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REASONS, required: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
  },
  { timestamps: true }
);

// One report per person for each post or user
reportSchema.index(
  { reporterId: 1, targetType: 1, submissionId: 1, reportedUserId: 1 },
  { unique: true }
);
reportSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Report', reportSchema);
module.exports.REASONS = REASONS;
