// Callbacks from outside services. Mounted before the rate limiter and JSON
// parser: signatures are checked against the raw body.
const express = require('express');
const bunnyWebhook = require('../controllers/bunnyWebhookController');

const router = express.Router();

router.post('/bunny', express.raw({ type: '*/*' }), bunnyWebhook.handle);

module.exports = router;
