const ErrorResponse = require('../utils/errorResponse');
const User = require('../models/User');
const Order = require('../models/Order');
const asyncHandler = require('../middleware/async');

// @desc    Get all users
// @route   GET /api/v1/users
// @access  Private/Admin
exports.getUsers = asyncHandler(async (req, res, next) => {
  res.status(200).json(res.advancedResults);
});

// @desc    Get single user
// @route   GET /api/v1/users/:id
// @access  Private/Admin
exports.getUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Create user
// @route   POST /api/v1/users
// @access  Private/Admin
exports.createUser = asyncHandler(async (req, res, next) => {
  const user = await User.create(req.body);

  res.status(201).json({
    success: true,
    data: user
  });
});

// @desc    Update user
// @route   PUT /api/v1/users/:id
// @access  Private/Admin
exports.updateUser = asyncHandler(async (req, res, next) => {
  const user = await User.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true
  });

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Delete user
// @route   DELETE /api/v1/users/:id
// @access  Private/Admin
exports.deleteUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  await user.remove();

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc    Get user profile
// @route   GET /api/v1/users/profile
// @access  Private
exports.getUserProfile = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id).select('-password');

  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Update user profile
// @route   PUT /api/v1/users/profile
// @access  Private
exports.updateUserProfile = asyncHandler(async (req, res, next) => {
  const fieldsToUpdate = {
    name: req.body.name || req.user.name,
    email: req.body.email || req.user.email,
    phone: req.body.phone || req.user.phone,
    avatar: req.body.avatar || req.user.avatar
  };

  const user = await User.findByIdAndUpdate(req.user.id, fieldsToUpdate, {
    new: true,
    runValidators: true
  });

  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Get user orders
// @route   GET /api/v1/users/my-orders
// @access  Private
exports.getUserOrders = asyncHandler(async (req, res, next) => {
  const orders = await Order.find({ user: req.user.id });

  res.status(200).json({
    success: true,
    count: orders.length,
    data: orders
  });
});

// @desc    Update user to admin
// @route   PUT /api/v1/users/:id/make-admin
// @access  Private/Admin
exports.updateUserToAdmin = asyncHandler(async (req, res, next) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { role: 'admin' },
    {
      new: true,
      runValidators: true
    }
  );

  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Add user address
// @route   POST /api/v1/users/addresses
// @access  Private
exports.addUserAddress = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  // If this is the first address, set it as default
  const isFirstAddress = user.addresses.length === 0;
  
  user.addresses.push({
    ...req.body,
    isDefault: isFirstAddress
  });
  
  await user.save();

  res.status(201).json({
    success: true,
    data: user.addresses
  });
});

// @desc    Update user address
// @route   PUT /api/v1/users/addresses/:addressId
// @access  Private
exports.updateUserAddress = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  const addressIndex = user.addresses.findIndex(
    addr => addr._id.toString() === req.params.addressId
  );
  
  if (addressIndex === -1) {
    return next(new ErrorResponse('Address not found', 404));
  }
  
  user.addresses[addressIndex] = {
    ...user.addresses[addressIndex].toObject(),
    ...req.body,
    _id: req.params.addressId
  };
  
  await user.save();

  res.status(200).json({
    success: true,
    data: user.addresses[addressIndex]
  });
});

// @desc    Delete user address
// @route   DELETE /api/v1/users/addresses/:addressId
// @access  Private
exports.deleteUserAddress = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  const addressIndex = user.addresses.findIndex(
    addr => addr._id.toString() === req.params.addressId
  );
  
  if (addressIndex === -1) {
    return next(new ErrorResponse('Address not found', 404));
  }
  
  user.addresses.splice(addressIndex, 1);
  await user.save();

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc    Set default address
// @route   PUT /api/v1/users/addresses/set-default/:addressId
// @access  Private
exports.setDefaultAddress = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  // Reset all addresses to non-default
  user.addresses.forEach(addr => {
    addr.isDefault = false;
  });
  
  // Find and set the specified address as default
  const address = user.addresses.find(
    addr => addr._id.toString() === req.params.addressId
  );
  
  if (!address) {
    return next(new ErrorResponse('Address not found', 404));
  }
  
  address.isDefault = true;
  await user.save();

  res.status(200).json({
    success: true,
    data: address
  });
});

// @desc    Add product to wishlist
// @route   POST /api/v1/users/wishlist/:productId
// @access  Private
exports.addToWishlist = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  // Check if product is already in wishlist
  if (user.wishlist.includes(req.params.productId)) {
    return next(new ErrorResponse('Product already in wishlist', 400));
  }
  
  user.wishlist.push(req.params.productId);
  await user.save();

  res.status(200).json({
    success: true,
    data: user.wishlist
  });
});

// @desc    Get user wishlist
// @route   GET /api/v1/users/wishlist
// @access  Private
exports.getWishlist = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id).populate('wishlist');
  
  res.status(200).json({
    success: true,
    count: user.wishlist.length,
    data: user.wishlist
  });
});

// @desc    Remove product from wishlist
// @route   DELETE /api/v1/users/wishlist/:productId
// @access  Private
exports.removeFromWishlist = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  const productIndex = user.wishlist.indexOf(req.params.productId);
  
  if (productIndex === -1) {
    return next(new ErrorResponse('Product not found in wishlist', 404));
  }
  
  user.wishlist.splice(productIndex, 1);
  await user.save();

  res.status(200).json({
    success: true,
    data: {}
  });
});
