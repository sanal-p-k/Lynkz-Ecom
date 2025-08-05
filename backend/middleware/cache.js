const { getOrSet, invalidatePattern, cache } = require('../utils/cache');
const logger = require('../utils/logger');

/**
 * Cache middleware for GET requests
 * @param {Object} options - Cache options
 * @param {string} options.key - Cache key (can include :params or :query)
 * @param {number} options.ttl - Time to live in seconds
 * @param {Array} options.invalidateOnMethods - Array of methods that invalidate this cache
 * @returns {Function} Express middleware
 */
const cacheMiddleware = (options = {}) => {
  const { 
    key, 
    ttl = 3600, // Default 1 hour
    invalidateOnMethods = ['POST', 'PUT', 'PATCH', 'DELETE']
  } = options;

  return async (req, res, next) => {
    // Only cache GET requests by default
    if (req.method !== 'GET') {
      // If this is a write operation, invalidate related caches
      if (invalidateOnMethods.includes(req.method) && key) {
        try {
          // Invalidate cache for this specific key and any related keys
          const cacheKey = generateCacheKey(key, req);
          invalidatePattern(cacheKey.split(':')[0]); // Invalidate all keys starting with the base key
          logger.debug(`Invalidated cache for pattern: ${cacheKey.split(':')[0]}`);
        } catch (error) {
          logger.error('Cache invalidation error:', error);
        }
      }
      return next();
    }

    // Skip cache if explicitly disabled
    if (req.query.cache === 'false') {
      req.skipCache = true;
      return next();
    }

    try {
      const cacheKey = generateCacheKey(key || req.originalUrl, req);
      
      // Add cache control headers
      res.set('Cache-Control', `public, max-age=${ttl}`);
      
      // Store the original send method
      const originalSend = res.send;
      
      // Override the response send method
      res.send = function (body) {
        // Only cache successful responses
        if (res.statusCode >= 200 && res.statusCode < 300) {
          // Store the response in cache
          cache.set(cacheKey, {
            body,
            headers: {
              'Content-Type': res.get('Content-Type'),
              'Cache-Control': `public, max-age=${ttl}`
            }
          }, ttl);
          logger.debug(`Cached response for key: ${cacheKey}`);
        }
        
        // Call the original send method
        originalSend.call(this, body);
      };
      
      // Try to get cached response
      if (!req.skipCache) {
        const cachedResponse = await getOrSet(
          cacheKey,
          () => Promise.resolve(null), // Return null to trigger cache miss
          ttl
        );
        
        if (cachedResponse) {
          logger.debug(`Serving from cache: ${cacheKey}`);
          // Set headers from cache
          Object.entries(cachedResponse.headers || {}).forEach(([key, value]) => {
            res.set(key, value);
          });
          
          return res.send(cachedResponse.body);
        }
      }
      
      next();
    } catch (error) {
      logger.error('Cache middleware error:', error);
      next();
    }
  };
};

/**
 * Generate a cache key based on the request
 * @param {string} key - Base key (can include :params or :query)
 * @param {Object} req - Express request object
 * @returns {string} Generated cache key
 */
const generateCacheKey = (key, req) => {
  let cacheKey = key || req.originalUrl;
  
  // Replace route parameters
  if (req.params) {
    Object.entries(req.params).forEach(([param, value]) => {
      cacheKey = cacheKey.replace(`:${param}`, value);
    });
  }
  
  // Include query parameters in the key
  if (Object.keys(req.query).length > 0) {
    const queryString = Object.entries(req.query)
      .sort() // Sort to ensure consistent order
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    
    cacheKey += `?${queryString}`;
  }
  
  // Include user ID in the key for user-specific caches
  if (req.user) {
    cacheKey = `user:${req.user.id}:${cacheKey}`;
  }
  
  return cacheKey;
};

/**
 * Clear cache for a specific key or pattern
 * @param {string} key - Cache key or pattern
 * @returns {Promise<void>}
 */
const clearCache = async (key) => {
  try {
    invalidatePattern(key);
    logger.info(`Cache cleared for pattern: ${key}`);
  } catch (error) {
    logger.error('Error clearing cache:', error);
    throw error;
  }
};

module.exports = {
  cacheMiddleware,
  clearCache,
  generateCacheKey
};
