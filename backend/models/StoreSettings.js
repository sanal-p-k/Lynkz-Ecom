const mongoose = require('mongoose');

const StoreSettingsSchema = new mongoose.Schema(
  {
    storeName: {
      type: String,
      required: [true, 'Store name is required'],
      trim: true,
      maxlength: [100, 'Store name cannot be more than 100 characters']
    },
    storeEmail: {
      type: String,
      required: [true, 'Store email is required'],
      match: [
        /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/,
        'Please add a valid email'
      ]
    },
    storePhone: {
      type: String,
      required: [true, 'Store phone number is required'],
      maxlength: [20, 'Phone number cannot be longer than 20 characters']
    },
    address: {
      street: {
        type: String,
        required: [true, 'Street address is required'],
        trim: true
      },
      city: {
        type: String,
        required: [true, 'City is required'],
        trim: true
      },
      state: {
        type: String,
        required: [true, 'State/Province is required'],
        trim: true
      },
      postalCode: {
        type: String,
        required: [true, 'Postal/ZIP code is required'],
        trim: true
      },
      country: {
        type: String,
        required: [true, 'Country is required'],
        trim: true
      }
    },
    currency: {
      code: {
        type: String,
        default: 'USD',
        uppercase: true,
        enum: [
          'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'CNY', 'SEK', 'NZD',
          'MXN', 'SGD', 'HKD', 'NOK', 'KRW', 'TRY', 'INR', 'RUB', 'BRL', 'ZAR'
        ]
      },
      symbol: {
        type: String,
        default: '$'
      },
      position: {
        type: String,
        enum: ['left', 'right'],
        default: 'left'
      },
      decimalPlaces: {
        type: Number,
        min: 0,
        max: 4,
        default: 2
      },
      thousandSeparator: {
        type: String,
        default: ','
      },
      decimalSeparator: {
        type: String,
        default: '.'
      }
    },
    timezone: {
      type: String,
      default: 'UTC'
    },
    dateFormat: {
      type: String,
      default: 'MM/DD/YYYY',
      enum: ['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY', 'MMM DD, YYYY']
    },
    timeFormat: {
      type: String,
      default: '12h',
      enum: ['12h', '24h']
    },
    logo: {
      type: String,
      default: ''
    },
    favicon: {
      type: String,
      default: ''
    },
    socialMedia: {
      facebook: { type: String, default: '' },
      twitter: { type: String, default: '' },
      instagram: { type: String, default: '' },
      pinterest: { type: String, default: '' },
      youtube: { type: String, default: '' },
      linkedin: { type: String, default: '' },
      tiktok: { type: String, default: '' }
    },
    seo: {
      metaTitle: { type: String, default: '' },
      metaDescription: { type: String, default: '' },
      metaKeywords: { type: String, default: '' },
      googleAnalyticsId: { type: String, default: '' },
      googleTagManagerId: { type: String, default: '' },
      facebookPixelId: { type: String, default: '' }
    },
    maintenanceMode: {
      enabled: {
        type: Boolean,
        default: false
      },
      message: {
        type: String,
        default: 'We\'ll be back soon!'
      }
    },
    orderSettings: {
      allowGuestCheckout: {
        type: Boolean,
        default: true
      },
      minimumOrderAmount: {
        type: Number,
        default: 0
      },
      orderPrefix: {
        type: String,
        default: 'ORD-',
        maxlength: 10
      },
      autoApproveReviews: {
        type: Boolean,
        default: true
      },
      returnPolicy: {
        days: {
          type: Number,
          default: 30,
          min: 0
        },
        details: {
          type: String,
          default: ''
        }
      }
    },
    shippingSettings: {
      defaultWeightUnit: {
        type: String,
        enum: ['g', 'kg', 'lb', 'oz'],
        default: 'kg'
      },
      defaultDimensionsUnit: {
        type: String,
        enum: ['cm', 'in'],
        default: 'cm'
      },
      freeShippingThreshold: {
        type: Number,
        default: 0
      },
      displayPricesWithTax: {
        type: Boolean,
        default: false
      }
    },
    taxSettings: {
      taxIncludedInPrices: {
        type: Boolean,
        default: false
      },
      taxRate: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
      },
      taxNumber: {
        type: String,
        default: ''
      }
    },
    paymentSettings: {
      paymentMethods: [
        {
          name: {
            type: String,
            required: true,
            enum: ['credit_card', 'paypal', 'bank_transfer', 'cash_on_delivery', 'stripe', 'other']
          },
          displayName: {
            type: String,
            required: true
          },
          isActive: {
            type: Boolean,
            default: true
          },
          instructions: {
            type: String,
            default: ''
          },
          additionalInfo: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
          }
        }
      ],
      defaultPaymentMethod: {
        type: String,
        default: 'credit_card'
      },
      testMode: {
        type: Boolean,
        default: process.env.NODE_ENV !== 'production'
      }
    },
    emailSettings: {
      fromEmail: {
        type: String,
        default: 'noreply@example.com'
      },
      fromName: {
        type: String,
        default: 'Store Name'
      },
      adminEmail: {
        type: String,
        default: 'admin@example.com'
      },
      orderConfirmation: {
        enabled: {
          type: Boolean,
          default: true
        },
        subject: {
          type: String,
          default: 'Order Confirmation - #{orderNumber}'
        }
      },
      shippingConfirmation: {
        enabled: {
          type: Boolean,
          default: true
        },
        subject: {
          type: String,
          default: 'Your Order Has Shipped - #{orderNumber}'
        }
      }
    },
    customFields: {
      type: Map,
      of: mongoose.Schema.Types.Mixed,
      default: {}
    },
    lastUpdatedBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
      required: true
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Ensure only one settings document exists
StoreSettingsSchema.statics.getSettings = async function() {
  let settings = await this.findOne();
  
  if (!settings) {
    // Create default settings if none exist
    settings = await this.create({
      storeName: 'My Store',
      storeEmail: 'store@example.com',
      storePhone: '+1234567890',
      address: {
        street: '123 Main St',
        city: 'New York',
        state: 'NY',
        postalCode: '10001',
        country: 'United States'
      },
      lastUpdatedBy: '000000000000000000000000' // Default admin user ID
    });
  }
  
  return settings;
};

module.exports = mongoose.model('StoreSettings', StoreSettingsSchema);
