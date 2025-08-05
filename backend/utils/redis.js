const logger = require('./logger');
const config = require('../config/config');

class RedisClient {
  constructor() {
    this.cache = new Map();
    this.isRedisAvailable = false;
    this.client = null;
    
    this.initializeRedis();
  }
  
  initializeRedis() {
    try {
      const Redis = require('ioredis');
      this.client = new Redis({
        host: config.cache.redis.host || '127.0.0.1',
        port: config.cache.redis.port || 6379,
        password: config.cache.redis.password,
        connectTimeout: 5000,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => {
          if (times > 3) {
            logger.warn('Max Redis reconnection attempts reached. Using in-memory fallback.');
            return null;
          }
          return Math.min(times * 100, 2000);
        }
      });

      this.client.on('connect', () => {
        this.isRedisAvailable = true;
        logger.info('Connected to Redis successfully');
      });

      this.client.on('error', (err) => {
        this.isRedisAvailable = false;
        logger.error(`Redis error: ${err.message}`);
      });
    } catch (error) {
      logger.warn('Redis initialization failed. Using in-memory fallback.');
      this.isRedisAvailable = false;
    }
  }



  /**
   * Get value by key
   * @param {string} key
   * @returns {Promise<*>}
   */
  async get(key) {
    if (!this.isRedisAvailable || !this.client) {
      const value = this.cache.get(key);
      return value ? JSON.parse(value) : null;
    }
    
    try {
      const value = await this.client.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error(`Redis get error for key ${key}: ${error.message}`);
      const value = this.cache.get(key);
      return value ? JSON.parse(value) : null;
    }
  }

  /**
   * Set key-value pair with optional TTL
   * @param {string} key
   * @param {*} value
   * @param {number} ttl - Time to live in seconds
   * @returns {Promise<boolean>}
   */
  async set(key, value, ttl = config.cache.ttl) {
    const stringValue = JSON.stringify(value);
    
    // Always update in-memory cache
    this.cache.set(key, stringValue);
    
    if (!this.isRedisAvailable || !this.client) {
      return true;
    }
    
    try {
      if (ttl) {
        await this.client.set(key, stringValue, 'EX', ttl);
      } else {
        await this.client.set(key, stringValue);
      }
      return true;
    } catch (error) {
      logger.error(`Redis set error: ${error.message}`);
      return false;
    }
  }

  /**
   * Delete key from Redis
   * @param {string} key
   * @returns {Promise<boolean>}
   */
  async del(key) {
    // Always delete from in-memory cache
    const existedInMemory = this.cache.has(key);
    this.cache.delete(key);
    
    if (!this.isRedisAvailable || !this.client) {
      return existedInMemory;
    }
    
    try {
      await this.client.del(key);
      return true;
    } catch (error) {
      logger.error(`Redis delete error: ${error.message}`);
      return existedInMemory;
    }
  }

  /**
   * Delete multiple keys by pattern
   * @param {string} pattern
   * @returns {Promise<boolean>}
   */
  async delByPattern(pattern) {
    try {
      const keys = await this.keysAsync(pattern);
      if (keys.length > 0) {
        await Promise.all(keys.map(key => this.delAsync(key)));
        logger.info(`Deleted ${keys.length} keys matching pattern: ${pattern}`);
      }
      return true;
    } catch (error) {
      logger.error(`Redis delete by pattern error: ${error.message}`);
      return false;
    }
  }

  /**
   * Clear all keys (use with caution in production)
   * @returns {Promise<boolean>}
   */
  async flushAll() {
    try {
      await this.flushallAsync();
      return true;
    } catch (error) {
      logger.error(`Redis flush all error: ${error.message}`);
      return false;
    }
  }

  /**
   * Close Redis connection
   * @returns {Promise<void>}
   */
  async close() {
    try {
      await this.quitAsync();
      logger.info('Redis connection closed');
    } catch (error) {
      logger.error(`Error closing Redis connection: ${error.message}`);
    }
  }

  /**
   * Check if Redis is connected
   * @returns {boolean}
   */
  isConnected() {
    return this.client.connected;
  }
}

// Create and export a single instance
const redisClient = new RedisClient();

// Handle process termination
process.on('SIGINT', async () => {
  if (redisClient && redisClient.client && redisClient.isRedisAvailable) {
    try {
      await redisClient.client.quit();
    } catch (error) {
      logger.error('Error while closing Redis connection:', error);
    }
  }
  process.exit(0);
});

module.exports = redisClient;
