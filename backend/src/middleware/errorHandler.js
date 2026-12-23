import { ZodError } from 'zod';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route ${req.method} ${req.originalUrl} not found`,
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return res.status(409).json({
      error: `An account with that ${field} already exists`,
    });
  }

  const statusCode = err.statusCode || 500;
  const payload = {
    error: err.isOperational ? err.message : 'Internal server error',
  };

  if (err.details) {
    payload.details = err.details;
  }
  if (env.nodeEnv === 'development' && !err.isOperational) {
    payload.stack = err.stack;
  }

  return res.status(statusCode).json(payload);
}
