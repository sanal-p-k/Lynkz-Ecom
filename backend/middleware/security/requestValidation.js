const { validationResult } = require('express-validator');
const ErrorResponse = require('../../utils/errorResponse');

/**
 * Middleware to validate request using express-validator
 * @param {Array} validations - Array of validation chains
 * @returns {Function} Express middleware function
 */
const validate = (validations) => {
  return async (req, res, next) => {
    await Promise.all(validations.map(validation => validation.run(req)));

    const errors = validationResult(req);
    if (errors.isEmpty()) {
      return next();
    }

    const formattedErrors = errors.array().map(err => ({
      field: err.param,
      message: err.msg,
      value: err.value
    }));

    return next(new ErrorResponse('Validation failed', 400, {
      errors: formattedErrors
    }));
  };
};

/**
 * Sanitize request body to prevent NoSQL injection
 */
const sanitizeRequest = (req, res, next) => {
  // Remove any keys starting with $ (MongoDB operators)
  const clean = (obj) => {
    if (obj !== null && typeof obj === 'object') {
      Object.keys(obj).forEach(key => {
        if (key.startsWith('$')) {
          delete obj[key];
        } else if (typeof obj[key] === 'object') {
          clean(obj[key]);
        }
      });
    }
    return obj;
  };

  if (req.body) req.body = clean(req.body);
  if (req.query) req.query = clean(req.query);
  if (req.params) req.params = clean(req.params);

  next();
};

module.exports = {
  validate,
  sanitizeRequest
};
