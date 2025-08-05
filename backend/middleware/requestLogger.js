const logger = require('../utils/logger');

/**
 * Request logger middleware
 * Logs all incoming requests with method, URL, status code, and response time
 */
const requestLogger = (req, res, next) => {
  // Skip logging for health checks and static files in production
  if (
    process.env.NODE_ENV === 'production' && 
    (req.path === '/health' || req.path.startsWith('/public'))
  ) {
    return next();
  }

  const start = Date.now();
  const { method, originalUrl, ip, headers } = req;
  
  // Log request start
  logger.http('Request started', {
    method,
    url: originalUrl,
    ip,
    userAgent: headers['user-agent'],
    referrer: headers.referer || headers.referrer,
    timestamp: new Date().toISOString()
  });

  // Capture response finish event
  res.on('finish', () => {
    const duration = Date.now() - start;
    const { statusCode } = res;
    
    // Determine log level based on status code
    let logLevel = 'http';
    if (statusCode >= 500) {
      logLevel = 'error';
    } else if (statusCode >= 400) {
      logLevel = 'warn';
    }
    
    // Log request completion
    logger.log(logLevel, 'Request completed', {
      method,
      url: originalUrl,
      status: statusCode,
      duration: `${duration}ms`,
      ip,
      timestamp: new Date().toISOString(),
      ...(req.user && { userId: req.user.id }),
      ...(req.query && Object.keys(req.query).length > 0 && { query: req.query }),
      ...(req.params && Object.keys(req.params).length > 0 && { params: req.params })
    });
    
    // Log response body for errors
    if (statusCode >= 400 && res.body) {
      logger.error('Error response', {
        status: statusCode,
        url: originalUrl,
        response: res.body,
        timestamp: new Date().toISOString()
      });
    }
  });

  // Capture response close event (client closed connection)
  res.on('close', () => {
    if (!res.finished) {
      logger.warn('Request aborted', {
        method,
        url: originalUrl,
        ip,
        duration: `${Date.now() - start}ms`,
        timestamp: new Date().toISOString()
      });
    }
  });

  next();
};

module.exports = requestLogger;
