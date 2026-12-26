import { z } from 'zod';
import { objectId } from '../schemas/index.js';
import { AppError } from '../utils/AppError.js';

// Puts the checked values in req.valid. (req.query can't be replaced in Express 5.)
const validate = (source) => (schema) => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) throw new AppError(400, 'Please check your input', z.flattenError(result.error).fieldErrors);
  req.valid = { ...req.valid, [source]: result.data };
  next();
};

export const validateBody = validate('body');
export const validateQuery = validate('query');

// For router.param: an id that can't exist is "not found"
export function validateId(req, res, next, value) {
  if (!objectId.safeParse(value).success) throw new AppError(404, 'Not found');
  next();
}
