import { env } from '../config/env.js';

// Handle requests that do not match any defined API route
export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route ${req.method} ${req.originalUrl} not found`,
  });
}

// Central Express error handler that formats duplicate-key and server errors into JSON
export function errorHandler(err, _req, res, _next) {
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return res.status(409).json({
      error: `An account with that ${field} already exists`,
    });
  }

  const statusCode = err.statusCode || 500;
  const response = {
    error: err.message || 'Internal server error',
  };

  if (env.nodeEnv === 'development') {
    response.stack = err.stack;
  }

  return res.status(statusCode).json(response);
}
