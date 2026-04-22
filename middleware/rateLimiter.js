/**
 * Rate Limiting Middleware
 * Production-ready API throttling to prevent abuse
 */

const rateLimit = require('express-rate-limit');
const slowDown = require('express-slow-down');

// General API rate limiter - 100 requests per 15 minutes per IP
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.',
    retryAfter: '15 minutes'
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  // Skip successful requests for certain endpoints
  skip: (req) => {
    // Skip rate limiting for authenticated users (they have their own limits)
    if (req.user && req.user.id) return true;
    return false;
  }
});

// Strict limiter for authentication endpoints (prevent brute force)
const authLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 10, // 10 attempts per minute
  message: {
    error: 'Too many authentication attempts. Please try again after 1 minute.',
    retryAfter: '1 minute'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Speed limiter - slows down responses after 50 requests (prevents rapid-fire attacks)
const speedLimiter = slowDown({
  windowMs: 15 * 60 * 1000, // 15 minutes
  delayAfter: 50, // allow 50 requests at full speed
  delayMs: (used, req) => {
    const delayAfter = req.slowDown.limit;
    return (used - delayAfter) * 500; // 500ms delay per request after limit
  },
  maxDelayMs: 2000, // maximum delay is 2 seconds
});

// File upload limiter - stricter limits for uploads
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // 20 uploads per hour per IP
  message: {
    error: 'Upload limit exceeded. Please try again later.',
    retryAfter: '1 hour'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Admin endpoint limiter - stricter for admin routes
const adminLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 50, // 50 admin requests per 10 minutes
  message: {
    error: 'Too many admin requests. Please slow down.',
    retryAfter: '10 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = {
  apiLimiter,
  authLimiter,
  speedLimiter,
  uploadLimiter,
  adminLimiter
};
