import { ZodError } from 'zod';
import multer from 'multer';
import { AppError } from '../utils/errors.js';
import { config } from '../config.js';

export function errorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      error: err.code === 'LIMIT_FILE_SIZE' ? 'File too large (max 5 MB)' : err.message,
    });
  }

  if (err instanceof ZodError) {
    return res.status(422).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // Prisma unique constraint violation
  if (err?.code === 'P2002') {
    return res.status(409).json({
      error: 'A record with that value already exists',
    });
  }

  if (config.NODE_ENV !== 'test') {
    console.error('Unhandled error:', err);
  }

  return res.status(500).json({
    error: 'Internal server error',
  });
}
