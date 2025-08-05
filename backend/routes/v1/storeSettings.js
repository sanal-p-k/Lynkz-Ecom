const express = require('express');
const router = express.Router();
const {
  getStoreSettings,
  updateStoreSettings,
  getStoreStatistics,
  updateStoreTheme,
  updateStoreSeo,
  updateStoreSocialMedia,
  updateStorePaymentMethods,
  updateStoreShippingOptions,
  updateStoreTaxSettings,
  updateStoreNotifications,
  backupStoreData,
  restoreStoreData
} = require('../../controllers/v1/storeSettings');
const { protect, authorize } = require('../../middleware/authMiddleware');
const { cacheMiddleware } = require('../../middleware/cache');

// Cache middleware for store settings
const storeSettingsCache = cacheMiddleware({
  key: 'store-settings',
  ttl: 3600, // 1 hour
  invalidateOnMethods: ['PUT', 'PATCH', 'POST', 'DELETE']
});

// Public routes
router.get('/', storeSettingsCache, getStoreSettings);

// Protected routes (require authentication and admin role)
router.use(protect);
router.use(authorize('admin'));

// Store settings management
router.route('/')
  .put(updateStoreSettings);

// Store statistics
router.get('/statistics', getStoreStatistics);

// Theme settings
router.put('/theme', updateStoreTheme);

// SEO settings
router.put('/seo', updateStoreSeo);

// Social media settings
router.put('/social-media', updateStoreSocialMedia);

// Payment methods
router.put('/payment-methods', updateStorePaymentMethods);

// Shipping options
router.put('/shipping-options', updateStoreShippingOptions);

// Tax settings
router.put('/tax-settings', updateStoreTaxSettings);

// Notification settings
router.put('/notifications', updateStoreNotifications);

// Backup and restore
router.post('/backup', backupStoreData);
router.post('/restore', restoreStoreData);

module.exports = router;
