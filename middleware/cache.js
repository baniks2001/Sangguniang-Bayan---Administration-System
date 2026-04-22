/**
 * In-Memory Response Cache Middleware
 * For scalability without Redis - caches per worker process
 * LRU eviction when memory limit reached
 */

class MemoryCache {
  constructor(options = {}) {
    this.maxSize = options.maxSize || 100; // Max cached entries
    this.defaultTTL = options.defaultTTL || 5 * 60 * 1000; // 5 minutes default
    this.maxMemoryMB = options.maxMemoryMB || 50; // Max 50MB cache per worker
    
    this.cache = new Map();
    this.accessOrder = []; // For LRU eviction
    this.currentMemoryEstimate = 0;
  }

  generateKey(req) {
    // Create unique key from method, URL, and query params
    // Exclude _t (timestamp) parameter to prevent cache busting from creating new entries
    const queryString = Object.keys(req.query)
      .filter(k => k !== '_t') // Exclude timestamp parameter
      .sort()
      .map(k => `${k}=${req.query[k]}`)
      .join('&');
    return `${req.method}:${req.originalUrl}?${queryString}`;
  }

  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;

    // Check if expired
    if (Date.now() > entry.expiresAt) {
      this.delete(key);
      return null;
    }

    // Update access order for LRU
    this.updateAccessOrder(key);
    return entry.data;
  }

  set(key, data, ttl) {
    const expiresAt = Date.now() + (ttl || this.defaultTTL);
    
    // Estimate memory usage (rough approximation)
    const dataSize = JSON.stringify(data).length * 2; // Approximate bytes
    
    // Evict entries if memory limit exceeded
    while (this.currentMemoryEstimate + dataSize > this.maxMemoryMB * 1024 * 1024 && this.cache.size > 0) {
      this.evictLRU();
    }

    // Remove old entry if updating
    if (this.cache.has(key)) {
      const oldEntry = this.cache.get(key);
      this.currentMemoryEstimate -= oldEntry.size || 0;
      this.accessOrder = this.accessOrder.filter(k => k !== key);
    }

    this.cache.set(key, {
      data,
      expiresAt,
      size: dataSize,
      createdAt: Date.now()
    });

    this.accessOrder.push(key);
    this.currentMemoryEstimate += dataSize;

    // Evict oldest if size limit exceeded
    while (this.cache.size > this.maxSize) {
      this.evictLRU();
    }
  }

  delete(key) {
    const entry = this.cache.get(key);
    if (entry) {
      this.currentMemoryEstimate -= entry.size || 0;
    }
    this.cache.delete(key);
    this.accessOrder = this.accessOrder.filter(k => k !== key);
  }

  clear() {
    this.cache.clear();
    this.accessOrder = [];
    this.currentMemoryEstimate = 0;
  }

  updateAccessOrder(key) {
    this.accessOrder = this.accessOrder.filter(k => k !== key);
    this.accessOrder.push(key);
  }

  evictLRU() {
    if (this.accessOrder.length === 0) return;
    const oldestKey = this.accessOrder.shift();
    this.delete(oldestKey);
  }

  getStats() {
    return {
      entries: this.cache.size,
      maxSize: this.maxSize,
      memoryEstimateMB: Math.round(this.currentMemoryEstimate / 1024 / 1024 * 100) / 100,
      maxMemoryMB: this.maxMemoryMB,
      hitRate: this.calculateHitRate()
    };
  }

  calculateHitRate() {
    // Simplified - would track actual hits vs misses in production
    return 'N/A';
  }
}

// Create cache instance
const responseCache = new MemoryCache({
  maxSize: 200,
  defaultTTL: 3 * 60 * 1000, // 3 minutes
  maxMemoryMB: 100
});

/**
 * Cache middleware factory
 * @param {Object} options - Cache options
 * @param {number} options.ttl - Time to live in milliseconds
 * @param {function} options.keyGenerator - Custom key generator function
 * @param {function} options.condition - Function to determine if request should be cached
 */
function cacheMiddleware(options = {}) {
  const ttl = options.ttl || 3 * 60 * 1000;
  const keyGenerator = options.keyGenerator || ((req) => responseCache.generateKey(req));
  const condition = options.condition || (() => true);

  return (req, res, next) => {
    // Skip caching for non-GET methods by default
    if (req.method !== 'GET' && !options.allowNonGet) {
      return next();
    }

    // Check condition
    if (!condition(req)) {
      return next();
    }

    const cacheKey = keyGenerator(req);
    
    // Try to get from cache
    const cached = responseCache.get(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json(cached);
    }

    // Override res.json to cache the response
    const originalJson = res.json.bind(res);
    res.json = function(data) {
      // Only cache successful responses
      if (res.statusCode >= 200 && res.statusCode < 300) {
        responseCache.set(cacheKey, data, ttl);
      }
      res.set('X-Cache', 'MISS');
      return originalJson(data);
    };

    next();
  };
}

/**
 * Clear cache for specific patterns
 */
function clearCache(pattern) {
  if (!pattern) {
    responseCache.clear();
    return;
  }
  
  for (const key of responseCache.cache.keys()) {
    if (key.includes(pattern)) {
      responseCache.delete(key);
    }
  }
}

/**
 * Get cache statistics
 */
function getCacheStats() {
  return responseCache.getStats();
}

module.exports = {
  cacheMiddleware,
  clearCache,
  getCacheStats,
  responseCache
};
