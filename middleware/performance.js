/**
 * Performance Optimization Middleware
 * Production-ready caching and performance enhancements
 */

const NodeCache = require('node-cache');

// Initialize response cache (TTL: 5 minutes, check period: 10 minutes)
const responseCache = new NodeCache({ 
  stdTTL: 300, 
  checkperiod: 600,
  useClones: false // Faster but mutable - careful with data
});

// Cache key generator
const generateCacheKey = (req) => {
  const userId = req.user?.id || 'anonymous';
  const query = JSON.stringify(req.query);
  return `${req.originalUrl}:${userId}:${query}`;
};

/**
 * Smart response caching middleware
 * Caches GET requests with automatic invalidation
 */
const cacheMiddleware = (duration = 300) => {
  return (req, res, next) => {
    // Only cache GET requests
    if (req.method !== 'GET') {
      return next();
    }

    const key = generateCacheKey(req);
    const cachedResponse = responseCache.get(key);

    if (cachedResponse) {
      // Return cached response
      res.set('X-Cache', 'HIT');
      return res.json(cachedResponse);
    }

    // Store original json method
    const originalJson = res.json.bind(res);

    // Override json method to cache successful responses
    res.json = (body) => {
      // Only cache successful responses (2xx)
      if (res.statusCode >= 200 && res.statusCode < 300) {
        responseCache.set(key, body, duration);
      }
      res.set('X-Cache', 'MISS');
      return originalJson(body);
    };

    next();
  };
};

/**
 * Clear cache by pattern (for data updates)
 */
const clearCachePattern = (pattern) => {
  const keys = responseCache.keys();
  const matchingKeys = keys.filter(key => key.includes(pattern));
  responseCache.del(matchingKeys);
};

/**
 * Clear all cache
 */
const clearAllCache = () => {
  responseCache.flushAll();
};

/**
 * Get cache statistics
 */
const getCacheStats = () => ({
  keys: responseCache.keys().length,
  stats: responseCache.getStats()
});

/**
 * Query result caching wrapper for database operations
 */
const cacheQuery = async (key, queryFn, ttl = 300) => {
  const cached = responseCache.get(key);
  if (cached) {
    return cached;
  }
  
  const result = await queryFn();
  responseCache.set(key, result, ttl);
  return result;
};

/**
 * Invalidate cache on data modification
 */
const invalidateCache = (patterns) => {
  if (!Array.isArray(patterns)) {
    patterns = [patterns];
  }
  patterns.forEach(pattern => clearCachePattern(pattern));
};

module.exports = {
  cacheMiddleware,
  clearCachePattern,
  clearAllCache,
  getCacheStats,
  cacheQuery,
  invalidateCache,
  responseCache
};
