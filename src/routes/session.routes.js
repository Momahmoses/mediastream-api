'use strict';
const router = require('express').Router();
const { authenticate } = require('../middleware/auth.middleware');
const { startSession, updateProgress, getContinueWatching, getHistory } = require('../controllers/session.controller');
router.post('/', authenticate, startSession);
router.patch('/progress', authenticate, updateProgress);
router.get('/continue', authenticate, getContinueWatching);
router.get('/history', authenticate, getHistory);
module.exports = router;
