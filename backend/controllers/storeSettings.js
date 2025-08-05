const ErrorResponse = require('../utils/errorResponse');
const asyncHandler = require('../middleware/async');
const StoreSettings = require('../models/StoreSettings');

// @desc    Get store settings
// @route   GET /api/settings
// @access  Public
exports.getStoreSettings = asyncHandler(async (req, res, next) => {
  const settings = await StoreSettings.getSettings();
  
  // Don't expose sensitive information in public endpoints
  if (!req.user?.role || req.user.role !== 'admin') {
    const publicSettings = settings.toObject();
    
    // Remove sensitive information
    delete publicSettings.paymentSettings;
    delete publicSettings.emailSettings;
    delete publicSettings.seo.googleAnalyticsId;
    delete publicSettings.seo.googleTagManagerId;
    delete publicSettings.seo.facebookPixelId;
    delete publicSettings.lastUpdatedBy;
    
    return res.status(200).json({
      success: true,
      data: publicSettings
    });
  }
  
  res.status(200).json({
    success: true,
    data: settings
  });
});

// @desc    Update store settings
// @route   PUT /api/settings
// @access  Private/Admin
exports.updateStoreSettings = asyncHandler(async (req, res, next) => {
  // Get current settings or create default if not exists
  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({
      ...req.body,
      lastUpdatedBy: req.user.id
    });
    
    return res.status(201).json({
      success: true,
      data: settings
    });
  }
  
  // Update settings
  const updateData = {
    ...req.body,
    lastUpdatedBy: req.user.id
  };
  
  // Handle nested objects to prevent overwriting entire objects
  const fieldsToUpdate = [
    'storeName', 'storeEmail', 'storePhone', 'logo', 'favicon', 
    'timezone', 'dateFormat', 'timeFormat', 'socialMedia', 'seo',
    'maintenanceMode', 'orderSettings', 'shippingSettings', 
    'taxSettings', 'paymentSettings', 'emailSettings', 'customFields'
  ];
  
  // Update only the fields that are provided in the request
  fieldsToUpdate.forEach(field => {
    if (req.body[field] !== undefined) {
      if (typeof req.body[field] === 'object' && !Array.isArray(req.body[field])) {
        settings[field] = { ...settings[field], ...req.body[field] };
      } else {
        settings[field] = req.body[field];
      }
    }
  });
  
  // Special handling for address to prevent overwriting
  if (req.body.address) {
    settings.address = { ...settings.address, ...req.body.address };
  }
  
  // Special handling for currency to prevent overwriting
  if (req.body.currency) {
    settings.currency = { ...settings.currency, ...req.body.currency };
  }
  
  await settings.save();
  
  res.status(200).json({
    success: true,
    data: settings
  });
});

// @desc    Update store logo
// @route   PUT /api/settings/logo
// @access  Private/Admin
exports.uploadLogo = asyncHandler(async (req, res, next) => {
  if (!req.file) {
    return next(new ErrorResponse('Please upload a file', 400));
  }
  
  const settings = await StoreSettings.getSettings();
  settings.logo = `/uploads/${req.file.filename}`;
  settings.lastUpdatedBy = req.user.id;
  
  await settings.save();
  
  res.status(200).json({
    success: true,
    data: settings.logo
  });
});

// @desc    Update store favicon
// @route   PUT /api/settings/favicon
// @access  Private/Admin
exports.uploadFavicon = asyncHandler(async (req, res, next) => {
  if (!req.file) {
    return next(new ErrorResponse('Please upload a file', 400));
  }
  
  const settings = await StoreSettings.getSettings();
  settings.favicon = `/uploads/${req.file.filename}`;
  settings.lastUpdatedBy = req.user.id;
  
  await settings.save();
  
  res.status(200).json({
    success: true,
    data: settings.favicon
  });
});

// @desc    Toggle maintenance mode
// @route   PUT /api/settings/maintenance
// @access  Private/Admin
exports.toggleMaintenanceMode = asyncHandler(async (req, res, next) => {
  const { enabled, message } = req.body;
  
  const settings = await StoreSettings.getSettings();
  settings.maintenanceMode.enabled = enabled !== undefined ? enabled : !settings.maintenanceMode.enabled;
  
  if (message !== undefined) {
    settings.maintenanceMode.message = message;
  }
  
  settings.lastUpdatedBy = req.user.id;
  await settings.save();
  
  res.status(200).json({
    success: true,
    data: settings.maintenanceMode
  });
});

// @desc    Get store currencies
// @route   GET /api/settings/currencies
// @access  Public
exports.getCurrencies = asyncHandler(async (req, res, next) => {
  const currencies = [
    { code: 'USD', name: 'US Dollar', symbol: '$', symbolPosition: 'left' },
    { code: 'EUR', name: 'Euro', symbol: '€', symbolPosition: 'right' },
    { code: 'GBP', name: 'British Pound', symbol: '£', symbolPosition: 'left' },
    { code: 'JPY', name: 'Japanese Yen', symbol: '¥', symbolPosition: 'left' },
    { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', symbolPosition: 'left' },
    { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', symbolPosition: 'left' },
    { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', symbolPosition: 'right' },
    { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', symbolPosition: 'left' },
    { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', symbolPosition: 'right' },
    { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', symbolPosition: 'left' },
    { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', symbolPosition: 'left' },
    { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', symbolPosition: 'left' },
    { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', symbolPosition: 'left' },
    { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', symbolPosition: 'right' },
    { code: 'KRW', name: 'South Korean Won', symbol: '₩', symbolPosition: 'left' },
    { code: 'TRY', name: 'Turkish Lira', symbol: '₺', symbolPosition: 'right' },
    { code: 'INR', name: 'Indian Rupee', symbol: '₹', symbolPosition: 'left' },
    { code: 'RUB', name: 'Russian Ruble', symbol: '₽', symbolPosition: 'right' },
    { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', symbolPosition: 'left' },
    { code: 'ZAR', name: 'South African Rand', symbol: 'R', symbolPosition: 'left' }
  ];
  
  res.status(200).json({
    success: true,
    count: currencies.length,
    data: currencies
  });
});

// @desc    Get timezones
// @route   GET /api/settings/timezones
// @access  Public
exports.getTimezones = asyncHandler(async (req, res, next) => {
  // In a real app, you might want to use a library like moment-timezone
  // This is a simplified version with common timezones
  const timezones = [
    'UTC',
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'America/Toronto',
    'Europe/London',
    'Europe/Paris',
    'Europe/Berlin',
    'Asia/Tokyo',
    'Asia/Shanghai',
    'Asia/Dubai',
    'Australia/Sydney',
    'Australia/Melbourne',
    'Pacific/Auckland'
  ];
  
  res.status(200).json({
    success: true,
    count: timezones.length,
    data: timezones
  });
});
