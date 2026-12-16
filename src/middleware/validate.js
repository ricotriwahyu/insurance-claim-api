const AppError = require('../utils/AppError');

/**
 * Validates req[source] against a Zod schema and replaces it with the parsed
 * (coerced, stripped) value. Express 5 makes req.query read-only, so the
 * parsed query is stored on req.validatedQuery instead.
 */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      return next(AppError.badRequest('Validation failed', details));
    }
    if (source === 'query') req.validatedQuery = result.data;
    else req[source] = result.data;
    return next();
  };
}

module.exports = validate;
