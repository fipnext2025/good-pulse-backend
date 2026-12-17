require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const path = require('path');
const auth = require('./src/middleware/auth');
const safetyController = require('./src/controllers/safetyController');
const connectDB = require('./src/config/db');
const errorHandler = require('./src/middleware/errorHandler');

// Route imports
const authRoutes = require('./src/routes/auth');
const submissionRoutes = require('./src/routes/submissions');
const mapRoutes = require('./src/routes/map');
const leaderboardRoutes = require('./src/routes/leaderboard');
const profileRoutes = require('./src/routes/profile');
const videoRoutes = require('./src/routes/videos');
const livestreamRoutes = require('./src/routes/livestreams');
const adminRoutes = require('./src/routes/admin');
const notificationRoutes = require('./src/routes/notifications');
const webhookRoutes = require('./src/routes/webhooks');
const configRoutes = require('./src/routes/config');

const app = express();

// Nginx is the one proxy in front: take the visitor's IP from X-Forwarded-For,
// so the rate limit applies per visitor rather than to everyone together
app.set('trust proxy', 1);

// Connect to MongoDB
connectDB();

// Security middleware
app.use(helmet());
app.use(cors());

// Webhooks must stay above the rate limiter and body parsers
app.use('/api/webhooks', webhookRoutes);

// Rate limiting: per signed-in user, so people sharing one connection don't use up each
// other's requests. Without a valid token, and for login, it is per IP address.
const rateLimitKey = (req) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (token && !req.path.startsWith('/auth')) {
    try {
      return `user:${jwt.verify(token, process.env.JWT_SECRET).id}`;
    } catch (e) { /* invalid or expired: fall through */ }
  }
  return req.ip;
};
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: (req) => (rateLimitKey(req).startsWith('user:') ? 300 : 100),
  keyGenerator: rateLimitKey,
  message: { message: 'Too many requests, please try again later' },
});
app.use('/api/', limiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Logging
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/api/config', configRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/map', mapRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/livestreams', livestreamRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.post('/api/reports', auth, safetyController.createReport);

// Public page Google Play asks for: how to delete an account without the app
app.get('/delete-account', (req, res) => res.sendFile(path.join(__dirname, 'src/pages/deleteAccount.html')));

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// Error handler
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`GoodPulse API Server running on port ${PORT}`);
});

module.exports = app;
