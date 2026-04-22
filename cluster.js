/**
 * Advanced Clustered Server Entry Point
 * Scales across all CPU cores for handling 100+ concurrent users
 * Features: Worker health monitoring, graceful shutdown, auto-recycling, IPC messaging
 * No Redis required - uses in-memory caching per worker
 */

const cluster = require('cluster');
const os = require('os');

const numCPUs = os.cpus().length;
const MAX_WORKERS = Math.min(numCPUs, 8); // Cap at 8 workers to prevent DB overload
const MIN_WORKERS = Math.max(2, Math.floor(MAX_WORKERS / 2)); // Minimum workers

// Worker configuration
const WORKER_CONFIG = {
  maxRequestsPerWorker: parseInt(process.env.WORKER_MAX_REQUESTS) || 10000, // Recycle after N requests
  maxMemoryMB: parseInt(process.env.WORKER_MAX_MEMORY_MB) || 512, // Max memory per worker
  heartbeatInterval: 30000, // 30s health check interval
  shutdownTimeout: 30000, // 30s graceful shutdown timeout
  restartDelay: 1000, // 1s delay before restarting crashed workers
};

// Track worker states
const workers = new Map();
let isShuttingDown = false;

/**
 * Master Process - Manages worker pool
 */
function startMaster() {
  console.log(`========================================`);
  console.log(`  SB Admin Server - Cluster Mode`);
  console.log(`  Master PID: ${process.pid}`);
  console.log(`  Workers: ${MAX_WORKERS} (using ${numCPUs} available CPUs)`);
  console.log(`  Config: ${JSON.stringify(WORKER_CONFIG, null, 2)}`);
  console.log(`========================================`);

  // Fork initial workers
  for (let i = 0; i < MAX_WORKERS; i++) {
    forkWorker(i + 1);
  }

  // Setup IPC message handler from workers
  cluster.on('message', (worker, message) => {
    handleWorkerMessage(worker, message);
  });

  // Monitor worker health
  setInterval(() => checkWorkerHealth(), WORKER_CONFIG.heartbeatInterval);

  // Handle worker crashes
  cluster.on('exit', (worker, code, signal) => {
    handleWorkerExit(worker, code, signal);
  });

  // Setup graceful shutdown handlers
  setupGracefulShutdown();
}

/**
 * Fork a new worker with metadata tracking
 */
function forkWorker(workerId) {
  if (isShuttingDown) return;

  const worker = cluster.fork({
    WORKER_ID: workerId,
    WORKER_STARTED: Date.now()
  });

  workers.set(worker.id, {
    id: worker.id,
    workerId: workerId,
    pid: worker.process.pid,
    startTime: Date.now(),
    requestCount: 0,
    lastHeartbeat: Date.now(),
    memoryUsage: 0,
    isHealthy: true,
    restarts: workers.get(worker.id)?.restarts || 0
  });

  console.log(`[Master] Worker ${workerId} forked (PID: ${worker.process.pid})`);
}

/**
 * Handle messages from workers
 */
function handleWorkerMessage(worker, message) {
  if (!message || typeof message !== 'object') return;

  const workerState = workers.get(worker.id);
  if (!workerState) return;

  switch (message.type) {
    case 'heartbeat':
      workerState.lastHeartbeat = Date.now();
      workerState.memoryUsage = message.memoryUsage || 0;
      workerState.requestCount = message.requestCount || workerState.requestCount;
      break;

    case 'requestComplete':
      workerState.requestCount++;
      // Check if worker should be recycled
      if (workerState.requestCount >= WORKER_CONFIG.maxRequestsPerWorker) {
        console.log(`[Master] Worker ${workerState.workerId} reached max requests (${workerState.requestCount}), scheduling recycle...`);
        recycleWorker(worker);
      }
      break;

    case 'memoryWarning':
      console.warn(`[Master] Worker ${workerState.workerId} memory warning: ${message.memoryMB}MB`);
      if (message.memoryMB > WORKER_CONFIG.maxMemoryMB * 0.9) {
        recycleWorker(worker);
      }
      break;

    case 'error':
      console.error(`[Master] Worker ${workerState.workerId} reported error:`, message.error);
      break;
  }
}

/**
 * Check health of all workers
 */
function checkWorkerHealth() {
  const now = Date.now();

  for (const [id, state] of workers) {
    const worker = cluster.workers[id];
    if (!worker || worker.isDead()) continue;

    // Check heartbeat timeout (2 intervals missed = unhealthy)
    const heartbeatAge = now - state.lastHeartbeat;
    if (heartbeatAge > WORKER_CONFIG.heartbeatInterval * 2) {
      console.warn(`[Master] Worker ${state.workerId} heartbeat timeout (${heartbeatAge}ms), recycling...`);
      recycleWorker(worker);
      continue;
    }

    // Check memory limit
    if (state.memoryUsage > WORKER_CONFIG.maxMemoryMB) {
      console.warn(`[Master] Worker ${state.workerId} exceeded memory limit (${state.memoryUsage}MB), recycling...`);
      recycleWorker(worker);
    }
  }

  // Ensure minimum workers are running
  const activeWorkers = Object.keys(cluster.workers).length;
  if (activeWorkers < MIN_WORKERS && !isShuttingDown) {
    console.log(`[Master] Below minimum workers (${activeWorkers}/${MIN_WORKERS}), forking new worker...`);
    forkWorker(activeWorkers + 1);
  }
}

/**
 * Gracefully recycle a worker (finish requests then terminate)
 */
function recycleWorker(worker) {
  const state = workers.get(worker.id);
  if (!state || state.isRecycling) return;

  state.isRecycling = true;
  console.log(`[Master] Recycling worker ${state.workerId} (PID: ${state.pid})...`);

  // Notify worker to stop accepting new connections
  worker.send({ type: 'shutdown' });

  // Force kill after timeout
  const killTimeout = setTimeout(() => {
    if (!worker.isDead()) {
      console.warn(`[Master] Worker ${state.workerId} did not shutdown gracefully, forcing exit...`);
      worker.kill('SIGTERM');
    }
  }, WORKER_CONFIG.shutdownTimeout);

  // Cleanup tracking on exit
  worker.on('exit', () => {
    clearTimeout(killTimeout);
    workers.delete(worker.id);
  });
}

/**
 * Handle worker exit (crash or graceful shutdown)
 */
function handleWorkerExit(worker, code, signal) {
  const state = workers.get(worker.id);
  workers.delete(worker.id);

  if (state) {
    const exitType = signal || code !== 0 ? 'died' : 'exited';
    console.log(`[Master] Worker ${state.workerId} ${exitType} (code: ${code}, signal: ${signal})`);

    // Restart worker if not shutting down and not a deliberate exit
    if (!isShuttingDown && code !== 0 && !state.isRecycling) {
      state.restarts++;
      console.log(`[Master] Restarting worker ${state.workerId} (restart #${state.restarts})...`);
      setTimeout(() => forkWorker(state.workerId), WORKER_CONFIG.restartDelay);
    }
  }
}

/**
 * Setup graceful shutdown handlers
 */
function setupGracefulShutdown() {
  const shutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`\n[Master] ${signal} received, starting graceful shutdown...`);

    // Stop forking new workers
    const workerIds = Object.keys(cluster.workers);
    let shutdownCount = workerIds.length;

    if (shutdownCount === 0) {
      console.log('[Master] No workers to shutdown, exiting...');
      process.exit(0);
    }

    // Notify all workers to shutdown
    for (const id of workerIds) {
      const worker = cluster.workers[id];
      if (worker && !worker.isDead()) {
        worker.send({ type: 'shutdown' });

        // Force kill after timeout
        setTimeout(() => {
          if (!worker.isDead()) {
            worker.kill('SIGTERM');
          }
        }, WORKER_CONFIG.shutdownTimeout);
      } else {
        shutdownCount--;
      }
    }

    // Exit when all workers are dead
    const checkInterval = setInterval(() => {
      const remaining = Object.keys(cluster.workers).filter(
        id => !cluster.workers[id].isDead()
      ).length;

      if (remaining === 0) {
        clearInterval(checkInterval);
        console.log('[Master] All workers shutdown, exiting...');
        process.exit(0);
      }
    }, 1000);

    // Force exit after max timeout
    setTimeout(() => {
      console.error('[Master] Force exit after timeout');
      process.exit(1);
    }, WORKER_CONFIG.shutdownTimeout + 5000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGUSR2', () => shutdown('SIGUSR2')); // For nodemon restarts
}

/**
 * Worker Process - Runs the actual server with enhanced monitoring
 */
function startWorker() {
  const workerId = process.env.WORKER_ID;
  const startTime = parseInt(process.env.WORKER_STARTED);

  console.log(`[Worker ${workerId}] Starting (PID: ${process.pid})...`);

  // Worker state tracking
  const workerState = {
    requestCount: 0,
    startTime: startTime,
    isShuttingDown: false
  };

  // Send heartbeat to master
  const heartbeatInterval = setInterval(() => {
    if (workerState.isShuttingDown) return;

    const memUsage = process.memoryUsage();
    process.send({
      type: 'heartbeat',
      memoryUsage: Math.round(memUsage.rss / 1024 / 1024),
      requestCount: workerState.requestCount,
      heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024)
    });

    // Self-check memory and notify master if high
    const memMB = Math.round(memUsage.rss / 1024 / 1024);
    if (memMB > WORKER_CONFIG.maxMemoryMB * 0.8) {
      process.send({ type: 'memoryWarning', memoryMB: memMB });
    }
  }, WORKER_CONFIG.heartbeatInterval);

  // Handle messages from master
  process.on('message', (message) => {
    if (message.type === 'shutdown') {
      workerState.isShuttingDown = true;
      console.log(`[Worker ${workerId}] Shutdown signal received, finishing requests...`);
      clearInterval(heartbeatInterval);

      // Close server gracefully
      if (global.server) {
        global.server.close(() => {
          console.log(`[Worker ${workerId}] Server closed gracefully`);
          process.exit(0);
        });

        // Force exit after timeout
        setTimeout(() => {
          console.warn(`[Worker ${workerId}] Forced exit after timeout`);
          process.exit(0);
        }, WORKER_CONFIG.shutdownTimeout);
      } else {
        process.exit(0);
      }
    }
  });

  // Track requests (patch server methods after server starts)
  process.nextTick(() => {
    // Request tracking middleware will be added by server.js
    global.workerState = workerState;
  });

  // Handle uncaught errors
  process.on('uncaughtException', (err) => {
    console.error(`[Worker ${workerId}] Uncaught exception:`, err);
    process.send({ type: 'error', error: err.message });
    process.exit(1);
  });

  process.on('unhandledRejection', (reason, promise) => {
    console.error(`[Worker ${workerId}] Unhandled rejection:`, reason);
    process.send({ type: 'error', error: String(reason) });
  });

  // Start the server
  require('./server');
}

/**
 * Get cluster status (for external monitoring)
 */
function getClusterStatus() {
  const activeWorkers = [];
  for (const [id, state] of workers) {
    const worker = cluster.workers[id];
    if (worker && !worker.isDead()) {
      activeWorkers.push({
        id: state.workerId,
        pid: state.pid,
        uptime: Date.now() - state.startTime,
        requestCount: state.requestCount,
        memoryUsage: state.memoryUsage,
        isHealthy: state.isHealthy
      });
    }
  }

  return {
    isMaster: cluster.isPrimary,
    masterPid: process.pid,
    totalWorkers: MAX_WORKERS,
    activeWorkers: activeWorkers.length,
    workers: activeWorkers,
    config: WORKER_CONFIG
  };
}

// Entry point
if (cluster.isPrimary) {
  startMaster();
} else {
  startWorker();
}

module.exports = { getClusterStatus, MAX_WORKERS, MIN_WORKERS };
