'use strict';

const { BadRequestError } = require('../utils/errors');

/**
 * Generic validation middleware factory.
 * Accepts a Joi schema and validates req.body (or req.query / req.params).
 *
 * Usage:
 *   router.post('/payment', validate(paymentSchema), paymentController.create);
 */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const messages = error.details.map((d) => d.message).join('; ');
      return next(new BadRequestError(`Validation error: ${messages}`));
    }

    // Replace with sanitized/coerced values
    req[source] = value;
    next();
  };
}

module.exports = { validate };
