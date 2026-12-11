const mongoose = require('mongoose');

// App-wide settings the admin can change without a deploy. A single document (key 'app').
const appSettingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'app', unique: true },
    // Lets users attach a YouTube link to a deed / issue
    youtubeLinksEnabled: { type: Boolean, default: true },
    // Upload size limits, in MB
    maxVideoMB: { type: Number, default: 10, min: 1, max: 300 },
    maxImageMB: { type: Number, default: 1.5, min: 0.1, max: 20 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AppSetting', appSettingSchema);
