const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const validator = require('validator');
const { isStrongPassword } = require('validator');

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please add a name'],
      trim: true,
      maxlength: [50, 'Name cannot be more than 50 characters']
    },
    email: {
      type: String,
      required: [true, 'Please add an email'],
      unique: true,
      lowercase: true,
      trim: true,
      validate: [validator.isEmail, 'Please provide a valid email'],
      index: true
    },
    password: {
      type: String,
      required: [true, 'Please add a password'],
      minlength: [8, 'Password must be at least 8 characters long'],
      select: false,
      validate: {
        validator: function(value) {
          return isStrongPassword(value, {
            minLength: 8,
            minLowercase: 1,
            minUppercase: 1,
            minNumbers: 1,
            minSymbols: 1,
            returnScore: false
          });
        },
        message: 'Password must contain at least 1 uppercase, 1 lowercase, 1 number, and 1 special character'
      }
    },
    role: {
      type: String,
      enum: {
        values: ['user', 'admin', 'moderator'],
        message: 'Role is either: user, admin, or moderator'
      },
      default: 'user'
    },
    permissions: {
      type: [String],
      default: [],
      enum: [
        'read:users', 'write:users', 'delete:users',
        'read:products', 'write:products', 'delete:products',
        'read:orders', 'write:orders', 'delete:orders',
        'read:reviews', 'write:reviews', 'delete:reviews'
      ]
    },
    resetPasswordToken: String,
    resetPasswordExpire: Date,
    isEmailVerified: {
      type: Boolean,
      default: false
    },
    emailVerificationToken: String,
    emailVerificationExpire: Date,
    addresses: [
      {
        address: { type: String, required: true },
        city: { type: String, required: true },
        postalCode: { type: String, required: true },
        country: { type: String, required: true },
        isDefault: { type: Boolean, default: false }
      }
    ],
    phone: {
      type: String,
      trim: true,
      validate: {
        validator: function(v) {
          return /^[+]?[(]?[0-9]{1,4}[)]?[-\s\./0-9]*$/.test(v);
        },
        message: props => `${props.value} is not a valid phone number!`
      },
      maxlength: [20, 'Phone number cannot be longer than 20 characters']
    },
    lastLogin: {
      type: Date,
      select: false
    },
    loginAttempts: {
      type: Number,
      default: 0,
      select: false
    },
    accountLockedUntil: {
      type: Date,
      select: false
    },
    avatar: {
      type: String,
      default: 'no-photo.jpg'
    },
    wishlist: [
      {
        type: mongoose.Schema.ObjectId,
        ref: 'Product',
        index: true
      }
    ],
    recentlyViewed: [
      {
        product: {
          type: mongoose.Schema.ObjectId,
          ref: 'Product'
        },
        viewedAt: {
          type: Date,
          default: Date.now
        }
      }
    ],
    preferences: {
      emailNotifications: {
        type: Boolean,
        default: true
      },
      newsletter: {
        type: Boolean,
        default: false
      },
      theme: {
        type: String,
        enum: ['light', 'dark', 'system'],
        default: 'system'
      },
      language: {
        type: String,
        default: 'en',
        enum: ['en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'zh', 'ja', 'ar']
      },
      currency: {
        type: String,
        default: 'USD',
        enum: ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'CNY', 'INR']
      }
    },
    socialProfiles: {
      google: String,
      facebook: String,
      twitter: String,
      github: String,
      linkedin: String
    },
    twoFactorAuth: {
      enabled: {
        type: Boolean,
        default: false
      },
      secret: {
        type: String,
        select: false
      },
      backupCodes: [{
        code: String,
        used: {
          type: Boolean,
          default: false
        }
      }]
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Encrypt password using bcrypt
UserSchema.pre('save', async function (next) {
  if (!this.isModified('password')) {
    return next();
  }

  try {
    // Only hash the password if it's modified or new
    if (this.isModified('password') || this.isNew) {
      const salt = await bcrypt.genSalt(12);
      this.password = await bcrypt.hash(this.password, salt);
      
      // Reset login attempts and lock if password was reset
      if (this.isModified('password')) {
        this.loginAttempts = 0;
        this.accountLockedUntil = undefined;
      }
    }
    next();
  } catch (error) {
    next(error);
  }
});

// Update timestamps on certain operations
UserSchema.pre('findOneAndUpdate', function(next) {
  this.set({ updatedAt: new Date() });
  next();
});

// Add text index for search
UserSchema.index(
  { 
    name: 'text',
    email: 'text',
    'addresses.address': 'text',
    'addresses.city': 'text',
    'addresses.country': 'text'
  },
  {
    weights: {
      name: 5,
      email: 10,
      'addresses.address': 3,
      'addresses.city': 2,
      'addresses.country': 1
    },
    name: 'user_search_index'
  }
);

// Sign JWT and return
UserSchema.methods.getSignedJwtToken = function() {
  const payload = {
    id: this._id,
    email: this.email,
    role: this.role,
    permissions: this.permissions
  };
  
  return jwt.sign(
    payload,
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE }
  );
};

// Generate refresh token
UserSchema.methods.getRefreshToken = function() {
  return jwt.sign(
    { id: this._id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRE }
  );
};

// Check if user has a specific permission
UserSchema.methods.hasPermission = function(permission) {
  return this.role === 'admin' || this.permissions.includes(permission);
};

// Check if user has any of the given permissions
UserSchema.methods.hasAnyPermission = function(permissions) {
  if (this.role === 'admin') return true;
  return permissions.some(permission => this.permissions.includes(permission));
};

// Check if user has all of the given permissions
UserSchema.methods.hasAllPermissions = function(permissions) {
  if (this.role === 'admin') return true;
  return permissions.every(permission => this.permissions.includes(permission));
};

// Check if account is locked
UserSchema.methods.isAccountLocked = function() {
  return this.accountLockedUntil && this.accountLockedUntil > Date.now();
};

// Increment login attempts
UserSchema.methods.incrementLoginAttempts = async function() {
  const MAX_LOGIN_ATTEMPTS = 5;
  const LOCK_TIME = 15 * 60 * 1000; // 15 minutes
  
  if (this.loginAttempts + 1 >= MAX_LOGIN_ATTEMPTS) {
    this.accountLockedUntil = Date.now() + LOCK_TIME;
    this.loginAttempts = 0;
    await this.save();
    return { locked: true, remaining: 0 };
  }
  
  this.loginAttempts += 1;
  await this.save();
  return { 
    locked: false, 
    remaining: MAX_LOGIN_ATTEMPTS - this.loginAttempts 
  };
};

// Reset login attempts on successful login
UserSchema.methods.resetLoginAttempts = async function() {
  if (this.loginAttempts > 0 || this.accountLockedUntil) {
    this.loginAttempts = 0;
    this.accountLockedUntil = undefined;
    await this.save();
  }
};

// Match user entered password to hashed password in database
UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Generate and hash password token
UserSchema.methods.getResetPasswordToken = function () {
  // Generate token
  const resetToken = crypto.randomBytes(20).toString('hex');

  // Hash token and set to resetPasswordToken field
  this.resetPasswordToken = crypto
    .createHash('sha256')
    .update(resetToken)
    .digest('hex');

  // Set expire
  this.resetPasswordExpire = Date.now() + 10 * 60 * 1000; // 10 minutes

  return resetToken;
};

// Generate email verification token
UserSchema.methods.getEmailVerificationToken = function () {
  // Generate token
  const verificationToken = crypto.randomBytes(20).toString('hex');

  // Hash token and set to emailVerificationToken field
  this.emailVerificationToken = crypto
    .createHash('sha256')
    .update(verificationToken)
    .digest('hex');

  // Set expire (24 hours)
  this.emailVerificationExpire = Date.now() + 24 * 60 * 60 * 1000;

  return verificationToken;
};

// Reverse populate with virtuals
UserSchema.virtual('orders', {
  ref: 'Order',
  localField: '_id',
  foreignField: 'user',
  justOne: false
});

module.exports = mongoose.model('User', UserSchema);
