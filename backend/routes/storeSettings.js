const express = require('express');
const router = express.Router();
const {
  getStoreSettings,
  updateStoreSettings,
  uploadLogo,
  uploadFavicon,
  toggleMaintenanceMode,
  getCurrencies,
  getTimezones
} = require('../controllers/storeSettings');

const { protect, authorize } = require('../middleware/authMiddleware');

// Public routes
router.get('/', getStoreSettings);
router.get('/currencies', getCurrencies);
router.get('/timezones', getTimezones);

// Protected routes (admin only)
router.use(protect);
router.use(authorize('admin'));

// Store settings management
router.route('/')
  .put(updateStoreSettings);

// File uploads
router.post('/logo', uploadLogo);
router.post('/favicon', uploadFavicon);

// Maintenance mode
router.put('/maintenance', toggleMaintenanceMode);

module.exports = router;
