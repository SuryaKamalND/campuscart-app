import multer from 'multer';
import { AppError } from '../utils/AppError.js';

function toResponse(err) {
  if (err instanceof AppError) return [err.status, err.message, err.fields];
  if (err instanceof multer.MulterError) {
    return err.code === 'LIMIT_FILE_SIZE' ? [413, 'The photo is larger than 1 MB'] : [400, 'Send exactly one photo'];
  }
  if (err.type === 'entity.parse.failed') return [400, 'The request is not valid JSON'];
  if (err.type === 'entity.too.large') return [413, 'The request is too large'];
  if (err.code === 11000) return [409, 'This already exists']; // Mongo: unique index
  return [500, 'Something went wrong'];
}

// Express recognizes an error handler by its four parameters.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const [status, message, fields] = toResponse(err);
  if (status >= 500) console.error(`[error] ${req.method} ${req.path}:`, err.message);
  return res.status(status).json({ error: { message, ...(fields && { fields }) } });
}
