const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');
const multer = require('multer');
const http = require('http');
require('dotenv').config();

const { connectDB, getDB, getConnectionMetrics } = require('./config/database');
const { cacheMiddleware, getCacheStats, clearCache } = require('./middleware/cache');
const { withCircuitBreaker, getCircuitBreakerStatus } = require('./middleware/circuitBreaker');
const { createWorkerManager } = require('./middleware/worker-manager');
const cluster = require('cluster');

// Initialize worker manager for cluster monitoring (only in worker mode)
let workerManager = null;
if (cluster.isWorker) {
  workerManager = createWorkerManager({
    maxRequestsPerWorker: parseInt(process.env.WORKER_MAX_REQUESTS) || 10000,
    maxMemoryMB: parseInt(process.env.WORKER_MAX_MEMORY_MB) || 512,
    maxConcurrentRequests: parseInt(process.env.WORKER_MAX_CONCURRENT) || 100
  });
}

const app = express();
const PORT = process.env.PORT || 5000;

// Detect if running in cluster mode
const isClusterMode = cluster.isWorker || process.env.CLUSTER_MODE === 'true';

// HTTP Server with keep-alive for handling many concurrent connections
const server = http.createServer({
  keepAlive: true,
  keepAliveMsecs: 30000, // Keep connections alive for 30s
  maxConnections: 1000, // Max concurrent connections per worker
  headersTimeout: 60000, // Max time for headers
  requestTimeout: 300000, // 5 minute request timeout
}, app);

// API Routes setup function (defined before use)
const setupRoutes = () => {
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/users', require('./routes/users'));
  app.use('/api/resolutions', require('./routes/resolutions'));
  app.use('/api/ordinances', require('./routes/ordinances'));
  app.use('/api/vacancies', require('./routes/vacancies'));
  app.use('/api/applications', require('./routes/applications'));
  app.use('/api/announcements', require('./routes/announcements'));
  app.use('/api/news', require('./routes/news'));
  app.use('/api/templates', require('./routes/templates'));
  app.use('/api/contact', require('./routes/contact'));
  app.use('/api/dashboard', require('./routes/dashboard'));
  app.use('/api/calendar', require('./routes/calendar'));
  app.use('/api/procurements', require('./routes/procurements'));
  app.use('/api/documents', require('./routes/documents'));
  app.use('/api/uploads', require('./routes/upload'));
  app.use('/api/approval-requests', require('./routes/approvalRequests'));
  // Add CORS headers specifically for file serving route
  app.use('/api/file', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  }, require('./routes/file'));
  // Fallback: Also support /file (without /api) for legacy stored URLs
  app.use('/file', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  }, require('./routes/file'));
  // Also support /api/files for backward compatibility
  app.use('/api/files', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  }, require('./routes/file'));
};

// Start server after DB connection
async function startServer() {
  try {
    // Connect to MongoDB Atlas first
    await connectDB();
    console.log('✓ MongoDB Atlas connected');
    
    // Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}));

// CORS configuration
const allowedOrigins = process.env.NODE_ENV === 'production' 
  ? [
      process.env.ADMIN_SITE_URL || 'https://admin-sbbf.vercel.app',
      process.env.PUBLIC_SITE_URL || 'https://sbbf.vercel.app'
    ].filter(Boolean)
  : ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5173'];

app.use(cors({
  origin: allowedOrigins,
  credentials: true
}));

// Request timeout middleware for long operations
app.use((req, res, next) => {
  // Set 30s timeout for most requests
  req.setTimeout(30000, () => {
    res.status(408).json({ error: 'Request timeout' });
  });
  next();
});

// Body parsing middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Enhanced compression middleware (only for text responses)
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  },
  level: 6, // Balanced compression level
  threshold: 1024 // Only compress responses > 1KB
}));

// Performance optimization middleware - apply global cache
app.use(cacheMiddleware({ ttl: 5 * 60 * 1000 })); // Cache GET responses for 5 minutes

// Rate limiting middleware
const { apiLimiter, authLimiter, speedLimiter } = require('./middleware/rateLimiter');
app.use('/api/auth', authLimiter); // Stricter limits for auth endpoints
app.use('/api', apiLimiter); // General API limits
app.use(speedLimiter); // Speed limiting after threshold

// Logging middleware
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Worker manager middleware for request tracking (cluster mode only)
if (workerManager) {
  app.use(workerManager.middleware());
}

    // Setup routes AFTER middleware is configured
    setupRoutes();

// Static files for uploads with CORS headers and caching
app.use('/uploads', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  // Cache static files for 1 hour
  res.setHeader('Cache-Control', 'public, max-age=3600');
  next();
}, express.static(path.join(__dirname, 'uploads'), {
  maxAge: '1h',
  etag: true,
  lastModified: true
}));

// Ensure upload directories exist
const fs = require('fs');
const uploadDirs = ['uploads/members', 'uploads/logo', 'uploads/news', 'uploads/resolutions', 'uploads/procurements'];
uploadDirs.forEach(dir => {
  const fullPath = path.join(__dirname, dir);
  if (!fs.existsSync(fullPath)) {
    fs.mkdirSync(fullPath, { recursive: true });
  }
});

// Health check endpoint with DB connectivity check
app.get('/api/health', async (req, res) => {
  try {
    let dbStatus = 'unknown';
    try {
      const db = getDB();
      // Try a simple ping to verify connection
      await db.admin().ping();
      dbStatus = 'connected';
    } catch (dbError) {
      dbStatus = 'disconnected';
    }
    
    res.json({ 
      status: dbStatus === 'connected' ? 'OK' : 'DEGRADED', 
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      database: dbStatus,
      uptime: process.uptime(),
      worker: isClusterMode ? cluster.worker?.id : 'master'
    });
  } catch (error) {
    res.status(503).json({
      status: 'DEGRADED',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      database: 'error',
      error: error.message
    });
  }
});

// Performance metrics endpoint (admin only - add auth in production)
app.get('/api/metrics', (req, res) => {
  const metrics = getConnectionMetrics();
  const memoryUsage = process.memoryUsage();
  const cacheStats = getCacheStats();
  const circuitStatus = getCircuitBreakerStatus();
  
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    version: process.version,
    platform: process.platform,
    clusterMode: isClusterMode,
    workerManager: workerManager ? workerManager.getStatus() : null,
    connections: getConnectionMetrics()
  });
});

// Cache clear endpoint (admin only)
app.post('/api/cache/clear', (req, res) => {
  const { pattern } = req.body;
  clearCache(pattern);
  res.json({ message: 'Cache cleared', pattern: pattern || 'all' });
});

// Worker status endpoint (cluster mode only)
app.get('/api/worker/status', (req, res) => {
  if (!workerManager) {
    return res.status(503).json({ error: 'Worker manager not available (not in cluster mode)' });
  }
  
  res.json({
    worker: {
      id: cluster.worker?.id,
      pid: process.pid
    },
    status: workerManager.getStatus(),
    metrics: workerManager.getMetrics()
  });
});

// Apply cache middleware to read-heavy public endpoints
// Cache resolutions list for 2 minutes
app.use('/api/resolutions', cacheMiddleware({ 
  ttl: 2 * 60 * 1000, // 2 minutes
  condition: (req) => req.method === 'GET' && !req.query.noCache
}));

// Cache ordinances list for 2 minutes
app.use('/api/ordinances', cacheMiddleware({ 
  ttl: 2 * 60 * 1000,
  condition: (req) => req.method === 'GET' && !req.query.noCache
}));

// Cache announcements for 1 minute (more dynamic)
app.use('/api/announcements', cacheMiddleware({ 
  ttl: 60 * 1000,
  condition: (req) => req.method === 'GET'
}));

// Cache news for 2 minutes
app.use('/api/news', cacheMiddleware({ 
  ttl: 2 * 60 * 1000,
  condition: (req) => req.method === 'GET'
}));

// Cache vacancies for 1 minute
app.use('/api/vacancies', cacheMiddleware({ 
  ttl: 60 * 1000,
  condition: (req) => req.method === 'GET'
}));

// Serve static files from React build in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'build')));
  
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'build', 'index.html'));
  });
}

    // Error handling middleware
    app.use((err, req, res, next) => {
      console.error('Error:', err);
      res.status(err.status || 500).json({
        error: err.message || 'Internal Server Error',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
      });
    });

    // 404 handler
    app.use((req, res) => {
      res.status(404).json({ error: 'Route not found' });
    });

    // Request tracking for worker monitoring
    app.use((req, res, next) => {
      if (global.workerState && !global.workerState.isShuttingDown) {
        global.workerState.requestCount++;
        // Notify master of request completion for recycling tracking
        res.on('finish', () => {
          if (process.send && global.workerState.requestCount % 100 === 0) {
            process.send({ type: 'requestComplete' });
          }
        });
      }
      next();
    });

    // Start listening only after DB is connected
    server.listen(PORT, () => {
      // Expose server globally for cluster graceful shutdown
      global.server = server;
      
      console.log('========================================');
      console.log(`  SB Admin Server Running`);
      console.log(`  Port: ${PORT}`);
      console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`  Database: MongoDB Atlas`);
      console.log(`  Cluster Mode: ${isClusterMode ? 'YES (Worker ' + cluster.worker?.id + ')' : 'NO'}`);
      console.log(`  Process PID: ${process.pid}`);
      console.log('========================================');
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Start the server
startServer();

module.exports = app;
