const express = require('express');
const router = express.Router();
const {
  getUsers,
  getUser,
  createUser,
  updateUser,
  deleteUser,
  getUserProfile,
  updateUserProfile,
  getUserOrders,
  updateUserToAdmin,
  addUserAddress,
  updateUserAddress,
  deleteUserAddress,
  setDefaultAddress,
  addToWishlist,
  getWishlist,
  removeFromWishlist
} = require('../controllers/users');

const { protect, authorize } = require('../middleware/authMiddleware');

// Public routes (no authentication required)
router.post('/register', createUser);

// Protected routes (authentication required)
router.use(protect);

// User profile routes
router.get('/profile', getUserProfile);
router.put('/profile', updateUserProfile);
router.get('/my-orders', getUserOrders);

// User address routes
router.post('/addresses', addUserAddress);
router.put('/addresses/:addressId', updateUserAddress);
router.delete('/addresses/:addressId', deleteUserAddress);
router.put('/addresses/set-default/:addressId', setDefaultAddress);

// Wishlist routes
router.get('/wishlist', getWishlist);
router.post('/wishlist/:productId', addToWishlist);
router.delete('/wishlist/:productId', removeFromWishlist);

// Admin routes
router.use(authorize('admin'));

router
  .route('/')
  .get(getUsers)
  .post(createUser);

router
  .route('/:id')
  .get(getUser)
  .put(updateUser)
  .delete(deleteUser);

router.route('/:id/make-admin').put(updateUserToAdmin);

module.exports = router;
