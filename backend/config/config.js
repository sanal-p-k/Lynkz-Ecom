const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const env = process.env.NODE_ENV || 'development';

// Validate required environment variables
const requiredEnvVars = [
  'NODE_ENV',
  'MONGO_URI',
  'JWT_SECRET',
  'JWT_EXPIRE',
  'JWT_COOKIE_EXPIRE',
  'FRONTEND_URL'
];

// Check for missing required environment variables
const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
if (missingVars.length > 0 && process.env.NODE_ENV !== 'test') {
  console.error(`Missing required environment variables: ${missingVars.join(', ')}`);
  process.exit(1);
}

const config = {
  env,
  isProduction: env === 'production',
  isDevelopment: env === 'development',
  port: parseInt(process.env.PORT, 10) || 7000,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  
  // API Configuration
  api: {
    prefix: process.env.API_PREFIX || '/api/v1',
    version: process.env.API_VERSION || '1.0.0',
    docsPath: process.env.API_DOCS_PATH || '/api-docs',
    requestTimeout: parseInt(process.env.REQUEST_TIMEOUT, 10) || 30000,
    maxRequestBodySize: process.env.MAX_REQUEST_BODY_SIZE || '10mb',
    rateLimit: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000, // 15 minutes
      max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100, // Limit each IP to 100 requests per windowMs
      authWindowMs: parseInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS, 10) || 60 * 60 * 1000, // 1 hour
      authMax: parseInt(process.env.RATE_LIMIT_AUTH_MAX, 10) || 10, // 10 auth requests per window
      trustProxy: process.env.TRUST_PROXY === 'true' || false
    }
  },
  
  // Database Configuration
  database: {
    uri: process.env.MONGO_URI,
    options: {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      autoIndex: process.env.NODE_ENV !== 'production', // Disable in production
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: parseInt(process.env.MONGO_MAX_POOL_SIZE, 10) || 10,
      minPoolSize: parseInt(process.env.MONGO_MIN_POOL_SIZE, 10) || 1,
      serverSelectionTimeoutMS: 5000,
      family: 4, // Use IPv4, skip trying IPv6
      keepAlive: true,
      keepAliveInitialDelay: 300000
    }
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'your_jwt_secret',
    expiresIn: process.env.JWT_EXPIRE || '30d',
    cookieExpire: parseInt(process.env.JWT_COOKIE_EXPIRE) || 30,
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'your_refresh_secret',
    refreshExpire: process.env.JWT_REFRESH_EXPIRE || '90d'
  },
  email: {
    host: process.env.EMAIL_HOST || 'smtp.ethereal.email',
    port: process.env.EMAIL_PORT || 587,
    secure: process.env.EMAIL_SECURE === 'true',
    auth: {
      user: process.env.EMAIL_USERNAME || 'user@example.com',
      pass: process.env.EMAIL_PASSWORD || 'password'
    },
    from: process.env.EMAIL_FROM || 'noreply@fashionstore.com'
  },
  storage: {
    uploadPath: process.env.FILE_UPLOAD_PATH || path.join(__dirname, '../../public/uploads'),
    maxFileSize: parseInt(process.env.MAX_FILE_UPLOAD) || 5 * 1024 * 1024,
    allowedFileTypes: ['image/jpeg', 'image/png', 'image/webp']
  },
  cache: {
    enabled: process.env.CACHE_ENABLED !== 'false',
    ttl: parseInt(process.env.CACHE_TTL) || 300, // 5 minutes default
    redis: {
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      password: process.env.REDIS_PASSWORD || undefined,
      // Add connection timeout
      connectTimeout: 5000, // 5 seconds
      // Add retry strategy
      retryStrategy: (times) => {
        if (times > 10) {
          console.error('Max Redis reconnection attempts reached');
          return null; // Stop retrying
        }
        return Math.min(times * 200, 2000); // Increase delay between retries
      }
    }
  },
  cors: {
    origin: process.env.CORS_ORIGIN?.split(',') || '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials: true
  }
};

// Export config
module.exports = config;
