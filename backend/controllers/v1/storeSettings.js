const StoreSettings = require('../../models/StoreSettings');
const ErrorResponse = require('../../utils/errorResponse');
const asyncHandler = require('../../middleware/async');
const redisClient = require('../../utils/redis');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

/**
 * @desc    Get store settings
 * @route   GET /api/v1/settings
 * @access  Public
 */
exports.getStoreSettings = asyncHandler(async (req, res, next) => {
  const settings = await StoreSettings.findOne();
  
  // If no settings exist, create default settings
  if (!settings) {
    const defaultSettings = await StoreSettings.create({});
    return res.status(200).json({
      success: true,
      data: defaultSettings
    });
  }

  res.status(200).json({
    success: true,
    data: settings
  });
});

/**
 * @desc    Update store settings
 * @route   PUT /api/v1/settings
 * @access  Private/Admin
 */
exports.updateStoreSettings = asyncHandler(async (req, res, next) => {
  let settings = await StoreSettings.findOne();

  if (!settings) {
    settings = await StoreSettings.create(req.body);
  } else {
    settings = await StoreSettings.findByIdAndUpdate(settings._id, req.body, {
      new: true,
      runValidators: true
    });
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings
  });
});

/**
 * @desc    Get store statistics
 * @route   GET /api/v1/settings/statistics
 * @access  Private/Admin
 */
exports.getStoreStatistics = asyncHandler(async (req, res, next) => {
  const Order = require('../../models/Order');
  const User = require('../../models/User');
  const Product = require('../../models/Product');
  const Review = require('../../models/Review');

  // Get counts using parallel processing
  const [
    totalOrders,
    totalSales,
    totalCustomers,
    totalProducts,
    totalReviews,
    recentOrders,
    topSellingProducts
  ] = await Promise.all([
    Order.countDocuments(),
    Order.aggregate([
      { $match: { isPaid: true } },
      { $group: { _id: null, total: { $sum: '$totalPrice' } } }
    ]),
    User.countDocuments({ role: 'user' }),
    Product.countDocuments(),
    Review.countDocuments(),
    Order.find().sort({ createdAt: -1 }).limit(5).populate('user', 'name email'),
    Product.find().sort({ sold: -1 }).limit(5).select('name price image sold')
  ]);

  // Calculate monthly sales
  const monthlySales = await Order.aggregate([
    {
      $match: {
        isPaid: true,
        paidAt: {
          $gte: new Date(new Date().setMonth(new Date().getMonth() - 6)),
          $lte: new Date()
        }
      }
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } },
        totalSales: { $sum: '$totalPrice' },
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalOrders,
      totalSales: totalSales[0]?.total || 0,
      totalCustomers,
      totalProducts,
      totalReviews,
      monthlySales,
      recentOrders,
      topSellingProducts
    }
  });
});

/**
 * @desc    Update store theme
 * @route   PUT /api/v1/settings/theme
 * @access  Private/Admin
 */
exports.updateStoreTheme = asyncHandler(async (req, res, next) => {
  const { theme } = req.body;
  
  if (!theme) {
    return next(new ErrorResponse('Please provide theme data', 400));
  }

  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({ theme });
  } else {
    settings.theme = { ...settings.theme, ...theme };
    await settings.save();
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings.theme
  });
});

/**
 * @desc    Update store SEO settings
 * @route   PUT /api/v1/settings/seo
 * @access  Private/Admin
 */
exports.updateStoreSeo = asyncHandler(async (req, res, next) => {
  const { seo } = req.body;
  
  if (!seo) {
    return next(new ErrorResponse('Please provide SEO data', 400));
  }

  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({ seo });
  } else {
    settings.seo = { ...settings.seo, ...seo };
    await settings.save();
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings.seo
  });
});

/**
 * @desc    Update store social media settings
 * @route   PUT /api/v1/settings/social-media
 * @access  Private/Admin
 */
exports.updateStoreSocialMedia = asyncHandler(async (req, res, next) => {
  const { socialMedia } = req.body;
  
  if (!socialMedia) {
    return next(new ErrorResponse('Please provide social media data', 400));
  }

  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({ socialMedia });
  } else {
    settings.socialMedia = { ...settings.socialMedia, ...socialMedia };
    await settings.save();
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings.socialMedia
  });
});

/**
 * @desc    Update store payment methods
 * @route   PUT /api/v1/settings/payment-methods
 * @access  Private/Admin
 */
exports.updateStorePaymentMethods = asyncHandler(async (req, res, next) => {
  const { paymentMethods } = req.body;
  
  if (!paymentMethods) {
    return next(new ErrorResponse('Please provide payment methods data', 400));
  }

  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({ paymentMethods });
  } else {
    settings.paymentMethods = paymentMethods;
    await settings.save();
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings.paymentMethods
  });
});

/**
 * @desc    Update store shipping options
 * @route   PUT /api/v1/settings/shipping-options
 * @access  Private/Admin
 */
exports.updateStoreShippingOptions = asyncHandler(async (req, res, next) => {
  const { shippingOptions } = req.body;
  
  if (!shippingOptions) {
    return next(new ErrorResponse('Please provide shipping options data', 400));
  }

  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({ shippingOptions });
  } else {
    settings.shippingOptions = shippingOptions;
    await settings.save();
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings.shippingOptions
  });
});

/**
 * @desc    Update store tax settings
 * @route   PUT /api/v1/settings/tax-settings
 * @access  Private/Admin
 */
exports.updateStoreTaxSettings = asyncHandler(async (req, res, next) => {
  const { taxSettings } = req.body;
  
  if (!taxSettings) {
    return next(new ErrorResponse('Please provide tax settings data', 400));
  }

  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({ taxSettings });
  } else {
    settings.taxSettings = { ...settings.taxSettings, ...taxSettings };
    await settings.save();
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings.taxSettings
  });
});

/**
 * @desc    Update store notification settings
 * @route   PUT /api/v1/settings/notifications
 * @access  Private/Admin
 */
exports.updateStoreNotifications = asyncHandler(async (req, res, next) => {
  const { notifications } = req.body;
  
  if (!notifications) {
    return next(new ErrorResponse('Please provide notifications data', 400));
  }

  let settings = await StoreSettings.findOne();
  
  if (!settings) {
    settings = await StoreSettings.create({ notifications });
  } else {
    settings.notifications = { ...settings.notifications, ...notifications };
    await settings.save();
  }

  // Clear cache
  await redisClient.del('store-settings');

  res.status(200).json({
    success: true,
    data: settings.notifications
  });
});

/**
 * @desc    Backup store data
 * @route   POST /api/v1/settings/backup
 * @access  Private/Admin
 */
exports.backupStoreData = asyncHandler(async (req, res, next) => {
  const backupDir = path.join(process.cwd(), 'backups');
  
  // Create backups directory if it doesn't exist
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const backupId = uuidv4();
  const backupPath = path.join(backupDir, `backup-${backupId}.json`);
  
  // Get all data to backup
  const [
    users,
    products,
    orders,
    reviews,
    settings
  ] = await Promise.all([
    User.find().lean(),
    Product.find().lean(),
    Order.find().lean(),
    Review.find().lean(),
    StoreSettings.findOne().lean()
  ]);

  const backupData = {
    metadata: {
      backupId,
      date: new Date().toISOString(),
      version: '1.0.0'
    },
    data: {
      users,
      products,
      orders,
      reviews,
      settings
    }
  };

  // Write backup to file
  fs.writeFileSync(backupPath, JSON.stringify(backupData, null, 2));

  res.status(200).json({
    success: true,
    data: {
      backupId,
      path: backupPath,
      date: new Date().toISOString(),
      size: fs.statSync(backupPath).size
    }
  });
});

/**
 * @desc    Restore store data from backup
 * @route   POST /api/v1/settings/restore
 * @access  Private/Admin
 */
exports.restoreStoreData = asyncHandler(async (req, res, next) => {
  const { backupId } = req.body;
  
  if (!backupId) {
    return next(new ErrorResponse('Please provide a backup ID', 400));
  }

  const backupPath = path.join(process.cwd(), 'backups', `backup-${backupId}.json`);
  
  if (!fs.existsSync(backupPath)) {
    return next(new ErrorResponse('Backup not found', 404));
  }

  // Read backup file
  const backupData = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  
  // Get models
  const User = require('../../models/User');
  const Product = require('../../models/Product');
  const Order = require('../../models/Order');
  const Review = require('../../models/Review');
  const StoreSettings = require('../../models/StoreSettings');

  try {
    // Start a transaction
    await Promise.all([
      User.deleteMany({}),
      Product.deleteMany({}),
      Order.deleteMany({}),
      Review.deleteMany({}),
      StoreSettings.deleteMany({})
    ]);

    // Insert backup data
    await Promise.all([
      User.insertMany(backupData.data.users),
      Product.insertMany(backupData.data.products),
      Order.insertMany(backupData.data.orders),
      Review.insertMany(backupData.data.reviews),
      StoreSettings.create(backupData.data.settings || {})
    ]);

    // Clear all caches
    await redisClient.flushAll();

    res.status(200).json({
      success: true,
      message: 'Data restored successfully',
      data: {
        backupId: backupData.metadata.backupId,
        date: backupData.metadata.date,
        restoredAt: new Date().toISOString()
      }
    });
  } catch (error) {
    return next(new ErrorResponse('Error restoring backup', 500));
  }
});
