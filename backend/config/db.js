const mongoose = require('mongoose');
const logger = require('../utils/logger');

// Enable Mongoose debug mode in development
if (process.env.NODE_ENV === 'development') {
  mongoose.set('debug', true);
}

// Cache the connection to prevent multiple connections in development
let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

const connectDB = async () => {
  if (!process.env.MONGO_URI) {
    const error = new Error('MONGO_URI is not defined in environment variables');
    logger.error(error.message);
    throw error;
  }

  // If we have a cached connection in development, use it
  if (cached.conn) {
    logger.info('Using existing database connection');
    return cached.conn;
  }

  logger.info(`Attempting to connect to MongoDB at: ${process.env.MONGO_URI.split('@')[1] || process.env.MONGO_URI}`);

  // Configure connection options
  const options = {
    serverSelectionTimeoutMS: 10000, // Increased from 5000 to 10000
    socketTimeoutMS: 45000,
    family: 4, // Use IPv4, skip trying IPv6
    maxPoolSize: 10, // Maximum number of connections in the connection pool
    retryWrites: true,
    w: 'majority'
  };

  try {
    if (!cached.promise) {
      cached.promise = mongoose.connect(process.env.MONGO_URI, options)
        .then((mongoose) => {
          logger.info(`MongoDB Connected: ${mongoose.connection.host}`);
          return mongoose;
        });
    }

    cached.conn = await cached.promise;
    return cached.conn;
  } catch (error) {
    logger.error(`MongoDB connection error: ${error.message}`);
    
    // In case of error, clear the cached connection
    cached = global.mongoose = { conn: null, promise: null };
    
    // Don't crash the app, let it try to reconnect on next request
    throw error;
  }
};

// Handle connection events
mongoose.connection.on('connected', () => {
  logger.info('MongoDB connected successfully');});

mongoose.connection.on('error', (err) => {
  logger.error(`MongoDB connection error: ${err.message}`);
});

mongoose.connection.on('disconnected', () => {
  logger.warn('MongoDB disconnected');
});

// Handle process termination
process.on('SIGINT', async () => {
  try {
    await mongoose.connection.close();
    logger.info('MongoDB connection closed through app termination');
    process.exit(0);
  } catch (err) {
    logger.error('Error closing MongoDB connection:', err);
    process.exit(1);
  }
});

module.exports = connectDB;
