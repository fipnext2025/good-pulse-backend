const mongoose = require('mongoose');

// App-wide settings the admin can change without a deploy. A single document (key 'app').
const appSettingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'app', unique: true },
    // Lets users attach a YouTube link to a deed / issue
    youtubeLinksEnabled: { type: Boolean, default: true },
    // Longest video, in seconds
    maxVideoSeconds: { type: Number, default: 180, min: 10, max: 600 },
    // Upload size limits, in MB. The app compresses videos to fit maxVideoMB.
    // nginx's client_max_body_size must allow a video plus 5 photos.
    maxVideoMB: { type: Number, default: 40, min: 1, max: 300 },
    maxImageMB: { type: Number, default: 1.5, min: 0.1, max: 20 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AppSetting', appSettingSchema);
