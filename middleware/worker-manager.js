/**
 * Worker Manager - Advanced Worker Process Management
 * Features: Request limiting, memory monitoring, IPC communication, graceful degradation
 */

const os = require('os');

class WorkerManager {
  constructor(options = {}) {
    this.config = {
      maxRequestsPerWorker: options.maxRequestsPerWorker || 10000,
      maxMemoryMB: options.maxMemoryMB || 512,
      maxConcurrentRequests: options.maxConcurrentRequests || 100,
      heartbeatInterval: options.heartbeatInterval || 30000,
      warningThresholds: {
        memory: 0.8, // 80% of max memory
        requests: 0.9, // 90% of max requests
        concurrent: 0.8 // 80% of max concurrent
      },
      ...options
    };

    this.state = {
      requestCount: 0,
      concurrentRequests: 0,
      peakConcurrentRequests: 0,
      startTime: Date.now(),
      lastHeartbeat: Date.now(),
      isHealthy: true,
      isShuttingDown: false,
      warnings: [],
      errors: []
    };

    this.intervals = [];
    this.setupMonitoring();
  }

  /**
   * Setup health monitoring and heartbeat
   */
  setupMonitoring() {
    // Heartbeat to master process
    if (process.send) {
      const heartbeatInterval = setInterval(() => {
        if (this.state.isShuttingDown) return;

        const memUsage = process.memoryUsage();
        const memoryMB = Math.round(memUsage.rss / 1024 / 1024);

        this.state.lastHeartbeat = Date.now();

        process.send({
          type: 'heartbeat',
          memoryUsage: memoryMB,
          heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
          requestCount: this.state.requestCount,
          concurrentRequests: this.state.concurrentRequests,
          uptime: Date.now() - this.state.startTime,
          isHealthy: this.state.isHealthy
        });

        // Check thresholds
        this.checkThresholds(memoryMB);
      }, this.config.heartbeatInterval);

      this.intervals.push(heartbeatInterval);
    }

    // Self-monitoring for memory leaks
    const monitorInterval = setInterval(() => {
      this.detectMemoryLeak();
    }, 60000); // Check every minute

    this.intervals.push(monitorInterval);

    // Handle shutdown signals
    this.setupShutdownHandlers();
  }

  /**
   * Check if any thresholds are exceeded
   */
  checkThresholds(memoryMB) {
    const warnings = [];

    // Memory check
    if (memoryMB > this.config.maxMemoryMB * this.config.warningThresholds.memory) {
      warnings.push({
        type: 'memory',
        message: `Memory usage high: ${memoryMB}MB / ${this.config.maxMemoryMB}MB`,
        value: memoryMB,
        threshold: this.config.maxMemoryMB
      });

      if (process.send) {
        process.send({ type: 'memoryWarning', memoryMB });
      }
    }

    // Request count check
    if (this.state.requestCount > this.config.maxRequestsPerWorker * this.config.warningThresholds.requests) {
      warnings.push({
        type: 'requests',
        message: `Request count approaching limit: ${this.state.requestCount} / ${this.config.maxRequestsPerWorker}`,
        value: this.state.requestCount,
        threshold: this.config.maxRequestsPerWorker
      });
    }

    // Concurrent requests check
    if (this.state.concurrentRequests > this.config.maxConcurrentRequests * this.config.warningThresholds.concurrent) {
      warnings.push({
        type: 'concurrent',
        message: `High concurrent requests: ${this.state.concurrentRequests} / ${this.config.maxConcurrentRequests}`,
        value: this.state.concurrentRequests,
        threshold: this.config.maxConcurrentRequests
      });
    }

    this.state.warnings = warnings;
    this.state.isHealthy = warnings.length === 0;

    // Log warnings
    if (warnings.length > 0 && this.state.requestCount % 100 === 0) {
      console.warn('[WorkerManager] Health warnings:', warnings.map(w => w.message).join(', '));
    }
  }

  /**
   * Detect potential memory leaks
   */
  detectMemoryLeak() {
    const memUsage = process.memoryUsage();
    const heapUsedMB = memUsage.heapUsed / 1024 / 1024;
    const uptime = (Date.now() - this.state.startTime) / 1000 / 60; // minutes

    // If heap is growing consistently over time, flag as potential leak
    if (this._lastHeapUsage && uptime > 5) {
      const heapGrowth = heapUsedMB - this._lastHeapUsage;
      const growthRate = heapGrowth / (this.config.heartbeatInterval / 60000); // MB per minute

      if (growthRate > 10) { // More than 10MB per minute growth
        console.warn(`[WorkerManager] Potential memory leak detected: ${growthRate.toFixed(2)}MB/min growth`);
        this.state.errors.push({
          type: 'memoryLeak',
          message: `Heap growing at ${growthRate.toFixed(2)}MB/min`,
          timestamp: new Date().toISOString()
        });

        if (process.send) {
          process.send({
            type: 'error',
            error: `Potential memory leak: ${growthRate.toFixed(2)}MB/min growth`
          });
        }
      }
    }

    this._lastHeapUsage = heapUsedMB;
  }

  /**
   * Express middleware to track requests
   */
  middleware() {
    return (req, res, next) => {
      // Check if worker is shutting down
      if (this.state.isShuttingDown) {
        res.status(503).json({
          error: 'Service temporarily unavailable',
          message: 'Worker is shutting down, please retry'
        });
        return;
      }

      // Check concurrent request limit
      if (this.state.concurrentRequests >= this.config.maxConcurrentRequests) {
        res.status(503).json({
          error: 'Server busy',
          message: 'Too many concurrent requests, please try again later'
        });
        return;
      }

      // Track request
      this.state.concurrentRequests++;
      this.state.peakConcurrentRequests = Math.max(
        this.state.peakConcurrentRequests,
        this.state.concurrentRequests
      );

      // Track completion
      const cleanup = () => {
        this.state.concurrentRequests--;

        // Notify master every 100 requests
        if (process.send && this.state.requestCount % 100 === 0) {
          process.send({ type: 'requestComplete' });
        }
      };

      res.on('finish', cleanup);
      res.on('close', cleanup);

      // Increment total request count
      this.state.requestCount++;

      // Check if worker should recycle
      if (this.state.requestCount >= this.config.maxRequestsPerWorker) {
        this.initiateGracefulShutdown();
      }

      next();
    };
  }

  /**
   * Initiate graceful shutdown
   */
  initiateGracefulShutdown() {
    if (this.state.isShuttingDown) return;

    console.log(`[WorkerManager] Initiating graceful shutdown after ${this.state.requestCount} requests`);
    this.state.isShuttingDown = true;

    if (process.send) {
      process.send({ type: 'shutdown' });
    }

    // Wait for concurrent requests to complete
    const checkInterval = setInterval(() => {
      if (this.state.concurrentRequests === 0) {
        clearInterval(checkInterval);
        this.shutdown();
      }
    }, 1000);

    // Force shutdown after timeout
    setTimeout(() => {
      clearInterval(checkInterval);
      console.warn('[WorkerManager] Force shutdown after timeout');
      this.shutdown();
    }, 30000);
  }

  /**
   * Shutdown worker
   */
  shutdown(code = 0) {
    // Clear all intervals
    this.intervals.forEach(clearInterval);
    this.intervals = [];

    // Close server if exposed globally
    if (global.server) {
      global.server.close(() => {
        process.exit(code);
      });

      // Force exit after timeout
      setTimeout(() => process.exit(code), 10000);
    } else {
      process.exit(code);
    }
  }

  /**
   * Setup shutdown handlers
   */
  setupShutdownHandlers() {
    const gracefulShutdown = (signal) => {
      console.log(`[WorkerManager] ${signal} received, shutting down gracefully...`);
      this.initiateGracefulShutdown();
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Handle messages from master
    process.on('message', (message) => {
      if (message && message.type === 'shutdown') {
        this.initiateGracefulShutdown();
      }
    });

    // Error handlers
    process.on('uncaughtException', (err) => {
      console.error('[WorkerManager] Uncaught exception:', err);
      this.state.errors.push({ type: 'uncaughtException', message: err.message, stack: err.stack });
      if (process.send) {
        process.send({ type: 'error', error: err.message });
      }
      this.shutdown(1);
    });

    process.on('unhandledRejection', (reason, promise) => {
      console.error('[WorkerManager] Unhandled rejection:', reason);
      this.state.errors.push({ type: 'unhandledRejection', message: String(reason) });
      if (process.send) {
        process.send({ type: 'error', error: String(reason) });
      }
    });
  }

  /**
   * Get worker status
   */
  getStatus() {
    const memUsage = process.memoryUsage();
    return {
      ...this.state,
      memory: {
        rss: Math.round(memUsage.rss / 1024 / 1024),
        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        external: Math.round(memUsage.external / 1024 / 1024)
      },
      config: this.config,
      uptime: Date.now() - this.state.startTime
    };
  }

  /**
   * Get performance metrics
   */
  getMetrics() {
    const uptime = (Date.now() - this.state.startTime) / 1000;
    return {
      requestsPerSecond: (this.state.requestCount / uptime).toFixed(2),
      averageResponseTime: null, // Would need to track response times
      concurrentRequests: this.state.concurrentRequests,
      peakConcurrentRequests: this.state.peakConcurrentRequests,
      totalRequests: this.state.requestCount,
      healthScore: this.state.isHealthy ? 100 : Math.max(0, 100 - this.state.warnings.length * 20)
    };
  }
}

// Singleton instance for the worker process
let instance = null;

function createWorkerManager(options = {}) {
  if (!instance) {
    instance = new WorkerManager(options);
  }
  return instance;
}

function getWorkerManager() {
  return instance;
}

module.exports = {
  WorkerManager,
  createWorkerManager,
  getWorkerManager
};
