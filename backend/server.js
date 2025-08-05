require('dotenv').config({ path: './config/config.env' });
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const xss = require('xss-clean');
const hpp = require('hpp');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { publicApi: publicLimiterConfig } = require('./config/rateLimit');
const YAML = require('yamljs');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = YAML.load(path.join(__dirname, 'docs', 'swagger.yaml'));
const productsRoutes = require('./routes/products');
const usersRoutes = require('./routes/users');
const ordersRoutes = require('./routes/orders');
const paymentsRoutes = require('./routes/payments');
const settingsRoutes = require('./routes/storeSettings');
const authRoutes = require('./routes/v1/auth');
// Create rate limiter instance
const publicLimiter = rateLimit({
  windowMs: publicLimiterConfig.windowMs,
  max: publicLimiterConfig.maxAttempts,
  message: publicLimiterConfig.message,
  keyGenerator: publicLimiterConfig.keyGenerator
});

// Import config and connect to DB
const connectDB = require('./config/db');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const logger = require('./utils/logger');
const securityHeaders = require('./middleware/security/securityHeaders');
const { sanitizeRequest } = require('./middleware/security/requestValidation');

// Initialize Express
const app = express();

// CORS Configuration
const corsOptions = {
  origin: ['http://localhost:5173', 'http://localhost:3000'],
  credentials: true,
  optionsSuccessStatus: 200 // For legacy browser support
};

// Basic Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors(corsOptions));
app.use(helmet());
app.use(xss());
app.use(hpp());
// Additional security headers can be added here

// Routes
app.get('/', (req, res) => {
  res.send('Server is running');
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// Test MongoDB connection
app.get('/api/v1/test-db', async (req, res) => {
  try {
    // Try to get the count of products as a simple test
    const count = await require('./models/Product').countDocuments();
    res.status(200).json({
      success: true,
      message: 'Database connection successful',
      productCount: count
    });
  } catch (error) {
    console.error('Database test error:', error);
    res.status(500).json({
      success: false,
      message: 'Database connection failed',
      error: error.message
    });
  }
});

// API Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// API Routes
app.use('/api/v1/products', require('./routes/v1/products'));

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../frontend/build')));
  
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(__dirname, '../frontend/build', 'index.html'));
  });
}

// =======================
// Error Handling Middleware
// =======================

// Global error handler (catches all routes not matched above)
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Not Found - ${req.originalUrl}`
  });
});

// Handle other errors
app.use(errorHandler);

// =======================
// Server Setup
// =======================

// Connect to MongoDB with detailed logging
console.log('Starting server initialization...');
console.log(`NODE_ENV: ${process.env.NODE_ENV || 'development'}`);
console.log(`MONGO_URI: ${process.env.MONGO_URI ? 'Set (hidden for security)' : 'Not set!'}`);
console.log(`PORT: ${process.env.PORT || '7000 (default)'}`);

connectDB().then(async () => {
  console.log('MongoDB connected successfully');
  const port = process.env.PORT || 7001;
  
  // Function to check if port is available
  const isPortAvailable = (port) => {
    return new Promise((resolve) => {
      const tester = require('net').createServer()
        .once('error', () => resolve(false))
        .once('listening', () => {
          tester.once('close', () => resolve(true)).close();
        })
        .listen(port);
    });
  };

  // Try to find an available port
  let availablePort = port;
  let attempts = 0;
  const maxAttempts = 5;
  
  while (attempts < maxAttempts) {
    const portAvailable = await isPortAvailable(availablePort);
    if (portAvailable) {
      break;
    }
    logger.warn(`Port ${availablePort} is in use, trying next port...`);
    availablePort++;
    attempts++;
  }

  if (attempts >= maxAttempts) {
    throw new Error(`Could not find an available port after ${maxAttempts} attempts`);
  }

  // Start the server
  const server = app.listen(availablePort, () => {
    logger.info(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${availablePort}`);
    logger.info(`API Documentation available at http://localhost:${availablePort}/api-docs`);
  });

  // Handle port errors
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${availablePort} is already in use. Please check for other running instances.`);
    } else {
      logger.error('Server error:', error);
    }
    process.exit(1);
  });

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (err) => {
    logger.error('UNHANDLED REJECTION! 💥 Shutting down...');
    logger.error(err.name, err.message);
    
    // Gracefully close server
    server.close(() => {
      process.exit(1);
    });
  });

  // Handle SIGTERM for graceful shutdown
  process.on('SIGTERM', () => {
    logger.info('👋 SIGTERM RECEIVED. Shutting down gracefully');
    server.close(() => {
      logger.info('💥 Process terminated!');
    });
  });
}).catch(err => {
  logger.error('Failed to connect to MongoDB', err);
  process.exit(1);
});

module.exports = app;
app.use(securityHeaders);

// Enable CORS
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));

// Compress responses
app.use(compression());

// Request sanitization
app.use(sanitizeRequest);

// Body parser
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Rate limiting for public routes
app.use(publicLimiter);

// Static folder
app.use(express.static(path.join(__dirname, 'public')));

// API Documentation
if (process.env.NODE_ENV !== 'production') {
  const swaggerDocument = YAML.load(path.join(__dirname, 'docs', 'swagger.yaml'));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

// Mount routers with API versioning
const apiPrefix = process.env.API_PREFIX || '/api/v1';
app.use(`${apiPrefix}/products`, productsRoutes);
app.use(`${apiPrefix}/users`, usersRoutes);
app.use(`${apiPrefix}/orders`, ordersRoutes);
app.use(`${apiPrefix}/settings`, settingsRoutes);
app.use(`${apiPrefix}/payments`, paymentsRoutes);
app.use(`${apiPrefix}/auth`, authRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// 404 handler
app.use(notFound);

// Error handler
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 7000;
const server = app.listen(PORT, () => {
  logger.info(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
  logger.info(`API Documentation available at http://localhost:${PORT}/api-docs`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  logger.error(`Unhandled Rejection: ${err.message}`);
  server.close(() => process.exit(1));
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.message}`);
  process.exit(1);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received. Shutting down gracefully');
  server.close(() => {
    logger.info('Process terminated');
  });
});
