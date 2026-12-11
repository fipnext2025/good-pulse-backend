const express = require('express');
const appSettings = require('../services/appSettings');

const router = express.Router();

// Public: upload rules the app shows and checks before uploading
router.get('/', async (req, res, next) => {
  try {
    res.json({ data: appSettings.toPublic(await appSettings.get()) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
