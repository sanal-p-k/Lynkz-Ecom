const express = require('express');
const router = express.Router();
const {
  register,
  login,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
  updateDetails,
  updatePassword,
  verifyEmail,
  refreshToken,
  getUsers,
  getUser,
  createUser,
  updateUser,
  deleteUser
} = require('../../controllers/v1/users');
const { protect, authorize } = require('../../middleware/authMiddleware');
const { cacheMiddleware } = require('../../middleware/cache');
const advancedResults = require('../../middleware/advancedResults');
const User = require('../../models/User');

// Public routes
router.post('/register', register);
router.post('/login', login);
router.get('/verify-email/:token', verifyEmail);
router.post('/forgotpassword', forgotPassword);
router.put('/resetpassword/:resettoken', resetPassword);

// Protected routes (require authentication)
router.use(protect);

router.get('/me', getMe);
router.put('/updatedetails', updateDetails);
router.put('/updatepassword', updatePassword);
router.get('/refresh-token', refreshToken);
router.get('/logout', logout);

// Admin routes
router.use(authorize('admin'));

router
  .route('/')
  .get(
    advancedResults(User, [
      { path: 'orders', select: 'totalAmount status' },
      { path: 'reviews', select: 'rating comment' }
    ]),
    cacheMiddleware({ 
      key: 'users',
      ttl: 300, // 5 minutes
      invalidateOnMethods: ['POST', 'PUT', 'PATCH', 'DELETE']
    }),
    getUsers
  )
  .post(createUser);

router
  .route('/:id')
  .get(
    cacheMiddleware({ key: 'user::id' }),
    getUser
  )
  .put(updateUser)
  .delete(deleteUser);

module.exports = router;
