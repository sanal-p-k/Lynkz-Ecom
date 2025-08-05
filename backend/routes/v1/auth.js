const express = require('express');
const router = express.Router();
const { 
  authLimiter, 
  protect, 
  validateLogin, 
  validateRegister,
  require2FA
} = require('../../middleware/authMiddleware');
const authController = require('../../controllers/v1/authController');

// Public routes
router.post('/register', validateRegister, authController.register);
router.post('/login', [authLimiter, ...validateLogin], authController.login);
router.post('/forgot-password', authController.forgotPassword);
router.put('/reset-password/:token', authController.resetPassword);
router.get('/verify-email/:token', authController.verifyEmail);
router.post('/resend-verification', authController.resendVerification);

// Protected routes (require authentication)
router.use(protect);

router.get('/me', authController.getMe);
router.put('/update-details', authController.updateDetails);
router.put('/update-password', authController.updatePassword);
router.post('/logout', authController.logout);
router.put('/deactivate', authController.deactivateAccount);

// 2FA routes
router.post('/2fa/enable', authController.enable2FA);
router.post('/2fa/disable', authController.disable2FA);
router.post('/2fa/verify', authController.verify2FACode);
router.post('/2fa/backup-codes', authController.generateBackupCodes);

// Admin routes
router.use(require2FA); // Require 2FA for sensitive operations
router.get('/sessions', authController.getActiveSessions);
router.delete('/sessions/:sessionId', authController.revokeSession);

module.exports = router;
