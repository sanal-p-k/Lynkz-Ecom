const NodeCache = require('node-cache');
const logger = require('./logger');

// Create a new cache instance with default TTL of 1 hour
const cache = new NodeCache({
  stdTTL: 3600, // 1 hour in seconds
  checkperiod: 600, // Check for expired keys every 10 minutes
  useClones: false, // Better performance
  deleteOnExpire: true, // Automatically remove expired keys
  maxKeys: 1000 // Limit the number of keys to prevent memory issues
});

// Log cache statistics periodically
setInterval(() => {
  const stats = cache.getStats();
  logger.info('Cache statistics:', stats);
}, 15 * 60 * 1000); // Log every 15 minutes

/**
 * Get data from cache or execute the provided function to get fresh data
 * @param {string} key - Cache key
 * @param {Function} fetchData - Function that returns a promise with fresh data
 * @param {number} ttl - Time to live in seconds (optional)
 * @returns {Promise<*>} Cached or fresh data
 */
const getOrSet = async (key, fetchData, ttl = null) => {
  try {
    // Try to get data from cache
    const cachedData = cache.get(key);
    
    if (cachedData !== undefined) {
      logger.debug(`Cache hit for key: ${key}`);
      return cachedData;
    }
    
    // If not in cache, fetch fresh data
    logger.debug(`Cache miss for key: ${key}`);
    const freshData = await fetchData();
    
    // Store in cache with TTL if provided, otherwise use default
    if (freshData !== undefined && freshData !== null) {
      const success = ttl 
        ? cache.set(key, freshData, ttl)
        : cache.set(key, freshData);
        
      if (!success) {
        logger.error(`Failed to set cache for key: ${key}`);
      }
    }
    
    return freshData;
  } catch (error) {
    logger.error(`Cache error for key ${key}:`, error);
    // If there's an error with the cache, still try to return fresh data
    return await fetchData();
  }
};

/**
 * Invalidate cache entries matching a pattern
 * @param {string} pattern - Pattern to match cache keys
 */
const invalidatePattern = (pattern) => {
  const keys = cache.keys();
  const matchingKeys = keys.filter(key => key.includes(pattern));
  
  if (matchingKeys.length > 0) {
    const deleted = cache.del(matchingKeys);
    logger.info(`Invalidated ${deleted} cache entries matching pattern: ${pattern}`);
  }
};

// Cache statistics
cache.on('set', (key) => {
  logger.debug(`Cache set: ${key}`);
});

cache.on('del', (key) => {
  logger.debug(`Cache deleted: ${key}`);
});

cache.on('expired', (key, value) => {
  logger.debug(`Cache expired: ${key}`);
});

cache.on('flush', () => {
  logger.info('Cache flushed');
});

module.exports = {
  cache,
  getOrSet,
  invalidatePattern
};
