/**
 * Cluster Manager - Advanced Cluster-wide Management
 * Features: Adaptive scaling, cluster metrics, zero-downtime restarts, load balancing hints
 */

const cluster = require('cluster');
const os = require('os');

class ClusterManager {
  constructor(options = {}) {
    if (!cluster.isPrimary) {
      throw new Error('ClusterManager can only be instantiated in the master process');
    }

    this.config = {
      minWorkers: options.minWorkers || 2,
      maxWorkers: options.maxWorkers || Math.min(os.cpus().length, 8),
      targetCpuLoad: options.targetCpuLoad || 0.7, // Scale up if CPU > 70%
      scaleUpThreshold: options.scaleUpThreshold || 0.8,
      scaleDownThreshold: options.scaleDownThreshold || 0.3,
      scaleCheckInterval: options.scaleCheckInterval || 60000, // Check every minute
      metricsRetention: options.metricsRetention || 30, // Keep 30 data points
      enableAdaptiveScaling: options.enableAdaptiveScaling !== false,
      zeroDowntimeRestart: options.zeroDowntimeRestart !== false,
      ...options
    };

    // Worker tracking
    this.workers = new Map();
    this.workerQueue = []; // For zero-downtime restarts

    // Metrics history for trend analysis
    this.metrics = {
      cpu: [],
      memory: [],
      requests: [],
      timestamps: []
    };

    this.state = {
      isShuttingDown: false,
      isScaling: false,
      lastScaleTime: 0,
      currentWorkers: 0,
      targetWorkers: this.config.minWorkers
    };

    this.intervals = [];
    this.setupClusterHandlers();
  }

  /**
   * Setup cluster event handlers
   */
  setupClusterHandlers() {
    // Handle worker messages
    cluster.on('message', (worker, message) => {
      this.handleWorkerMessage(worker, message);
    });

    // Handle worker exits
    cluster.on('exit', (worker, code, signal) => {
      this.handleWorkerExit(worker, code, signal);
    });

    // Setup monitoring
    this.setupMonitoring();
  }

  /**
   * Fork a new worker with enhanced tracking
   */
  forkWorker(workerId = null) {
    if (this.state.isShuttingDown) return null;

    const id = workerId || this.getNextWorkerId();
    const worker = cluster.fork({
      WORKER_ID: id,
      WORKER_STARTED: Date.now(),
      CLUSTER_MANAGER: 'enabled'
    });

    const workerData = {
      id: worker.id,
      workerId: id,
      pid: worker.process.pid,
      startTime: Date.now(),
      state: 'starting',
      requestCount: 0,
      memoryUsage: 0,
      cpuUsage: 0,
      lastHeartbeat: Date.now(),
      restarts: 0,
      errors: [],
      healthScore: 100
    };

    this.workers.set(worker.id, workerData);
    this.state.currentWorkers = this.workers.size;

    console.log(`[ClusterManager] Worker ${id} forked (PID: ${worker.process.pid})`);

    return worker;
  }

  /**
   * Get next available worker ID
   */
  getNextWorkerId() {
    const usedIds = new Set(Array.from(this.workers.values()).map(w => w.workerId));
    let id = 1;
    while (usedIds.has(id)) id++;
    return id;
  }

  /**
   * Handle messages from workers
   */
  handleWorkerMessage(worker, message) {
    if (!message || typeof message !== 'object') return;

    const workerData = this.workers.get(worker.id);
    if (!workerData) return;

    switch (message.type) {
      case 'heartbeat':
        workerData.lastHeartbeat = Date.now();
        workerData.memoryUsage = message.memoryUsage || 0;
        workerData.heapUsed = message.heapUsed || 0;
        workerData.requestCount = message.requestCount || workerData.requestCount;
        workerData.concurrentRequests = message.concurrentRequests || 0;
        workerData.state = 'healthy';

        // Update health score
        this.updateHealthScore(workerData);
        break;

      case 'requestComplete':
        workerData.requestCount++;
        break;

      case 'memoryWarning':
        console.warn(`[ClusterManager] Worker ${workerData.workerId} memory warning: ${message.memoryMB}MB`);
        workerData.errors.push({ type: 'memory', message: `${message.memoryMB}MB`, timestamp: Date.now() });
        this.maybeRecycleWorker(worker, 'memory');
        break;

      case 'error':
        console.error(`[ClusterManager] Worker ${workerData.workerId} error:`, message.error);
        workerData.errors.push({ type: 'error', message: message.error, timestamp: Date.now() });
        workerData.healthScore = Math.max(0, workerData.healthScore - 10);
        break;

      case 'shutdown':
        workerData.state = 'shutting_down';
        break;
    }
  }

  /**
   * Update worker health score based on metrics
   */
  updateHealthScore(workerData) {
    let score = 100;

    // Penalize high memory usage
    if (workerData.memoryUsage > 400) score -= 20;
    else if (workerData.memoryUsage > 300) score -= 10;

    // Penalize stale heartbeat
    const heartbeatAge = Date.now() - workerData.lastHeartbeat;
    if (heartbeatAge > 60000) score -= 30;

    // Penalize errors
    score -= workerData.errors.length * 5;

    workerData.healthScore = Math.max(0, score);
  }

  /**
   * Maybe recycle a worker based on conditions
   */
  maybeRecycleWorker(worker, reason) {
    const workerData = this.workers.get(worker.id);
    if (!workerData || workerData.state === 'recycling') return;

    if (workerData.healthScore < 50 || reason === 'memory') {
      console.log(`[ClusterManager] Recycling worker ${workerData.workerId} (reason: ${reason})`);
      workerData.state = 'recycling';
      this.recycleWorker(worker);
    }
  }

  /**
   * Recycle a worker gracefully
   */
  recycleWorker(worker) {
    const workerData = this.workers.get(worker.id);
    if (!workerData) return;

    // Send shutdown signal
    worker.send({ type: 'shutdown' });

    // Force kill after timeout
    setTimeout(() => {
      if (!worker.isDead()) {
        console.warn(`[ClusterManager] Force killing worker ${workerData.workerId}`);
        worker.kill('SIGTERM');
      }
    }, 30000);
  }

  /**
   * Handle worker exit
   */
  handleWorkerExit(worker, code, signal) {
    const workerData = this.workers.get(worker.id);
    this.workers.delete(worker.id);
    this.state.currentWorkers = this.workers.size;

    if (workerData) {
      const exitReason = signal ? `signal ${signal}` : `code ${code}`;
      console.log(`[ClusterManager] Worker ${workerData.workerId} exited (${exitReason})`);

      // Restart if not shutting down and not intentional
      if (!this.state.isShuttingDown && code !== 0 && workerData.state !== 'recycling') {
        workerData.restarts++;
        if (workerData.restarts < 5) { // Max 5 restarts
          console.log(`[ClusterManager] Restarting worker ${workerData.workerId} (attempt ${workerData.restarts})`);
          setTimeout(() => this.forkWorker(workerData.workerId), 1000 * workerData.restarts);
        } else {
          console.error(`[ClusterManager] Worker ${workerData.workerId} exceeded max restarts`);
        }
      }
    }

    // Ensure minimum workers
    if (!this.state.isShuttingDown && this.workers.size < this.config.minWorkers) {
      console.log(`[ClusterManager] Below minimum workers, forking new worker...`);
      this.forkWorker();
    }
  }

  /**
   * Setup monitoring and scaling
   */
  setupMonitoring() {
    if (!this.config.enableAdaptiveScaling) return;

    const monitorInterval = setInterval(() => {
      this.collectMetrics();
      this.analyzeAndScale();
    }, this.config.scaleCheckInterval);

    this.intervals.push(monitorInterval);
  }

  /**
   * Collect system and cluster metrics
   */
  collectMetrics() {
    // System CPU load (1, 5, 15 min averages)
    const loadAvg = os.loadavg();
    const cpuCount = os.cpus().length;
    const cpuLoad = loadAvg[0] / cpuCount; // 1-minute average per CPU

    // Aggregate worker metrics
    let totalMemory = 0;
    let totalRequests = 0;
    let healthyWorkers = 0;

    for (const worker of this.workers.values()) {
      totalMemory += worker.memoryUsage;
      totalRequests += worker.requestCount;
      if (worker.healthScore > 50) healthyWorkers++;
    }

    // Store metrics
    this.metrics.cpu.push(cpuLoad);
    this.metrics.memory.push(totalMemory);
    this.metrics.requests.push(totalRequests);
    this.metrics.timestamps.push(Date.now());

    // Retention policy
    if (this.metrics.cpu.length > this.config.metricsRetention) {
      this.metrics.cpu.shift();
      this.metrics.memory.shift();
      this.metrics.requests.shift();
      this.metrics.timestamps.shift();
    }

    return {
      cpuLoad,
      totalMemory,
      totalRequests,
      healthyWorkers,
      totalWorkers: this.workers.size
    };
  }

  /**
   * Analyze metrics and scale if needed
   */
  analyzeAndScale() {
    if (this.state.isScaling) return;

    const avgCpu = this.metrics.cpu.reduce((a, b) => a + b, 0) / this.metrics.cpu.length;
    const currentWorkers = this.workers.size;

    // Scale up if CPU load is high
    if (avgCpu > this.config.scaleUpThreshold && currentWorkers < this.config.maxWorkers) {
      const scaleUpBy = Math.min(
        Math.ceil((avgCpu - this.config.targetCpuLoad) * currentWorkers),
        this.config.maxWorkers - currentWorkers
      );

      if (scaleUpBy > 0) {
        console.log(`[ClusterManager] Scaling up by ${scaleUpBy} workers (CPU: ${(avgCpu * 100).toFixed(1)}%)`);
        this.scale(scaleUpBy);
      }
    }

    // Scale down if CPU load is low and above minimum
    if (avgCpu < this.config.scaleDownThreshold && currentWorkers > this.config.minWorkers) {
      const scaleDownBy = Math.min(
        Math.floor((this.config.targetCpuLoad - avgCpu) * currentWorkers),
        currentWorkers - this.config.minWorkers
      );

      if (scaleDownBy > 0) {
        console.log(`[ClusterManager] Scaling down by ${scaleDownBy} workers (CPU: ${(avgCpu * 100).toFixed(1)}%)`);
        this.scale(-scaleDownBy);
      }
    }
  }

  /**
   * Scale workers up or down
   */
  scale(delta) {
    this.state.isScaling = true;
    this.state.lastScaleTime = Date.now();

    if (delta > 0) {
      // Scale up - fork new workers
      for (let i = 0; i < delta; i++) {
        this.forkWorker();
      }
    } else {
      // Scale down - gracefully recycle workers
      const workersToRemove = Array.from(this.workers.values())
        .sort((a, b) => a.requestCount - b.requestCount) // Remove least busy first
        .slice(0, Math.abs(delta));

      for (const workerData of workersToRemove) {
        const worker = cluster.workers[workerData.id];
        if (worker) {
          this.recycleWorker(worker);
        }
      }
    }

    // Reset scaling flag after delay
    setTimeout(() => {
      this.state.isScaling = false;
    }, 10000);
  }

  /**
   * Zero-downtime restart - restart all workers one by one
   */
  async zeroDowntimeRestart() {
    if (!this.config.zeroDowntimeRestart) {
      console.log('[ClusterManager] Zero-downtime restart disabled');
      return;
    }

    console.log('[ClusterManager] Starting zero-downtime restart...');

    const workerList = Array.from(this.workers.values());
    const originalCount = workerList.length;

    for (const workerData of workerList) {
      const worker = cluster.workers[workerData.id];
      if (!worker) continue;

      console.log(`[ClusterManager] Restarting worker ${workerData.workerId}...`);

      // Fork replacement first
      const replacement = this.forkWorker();

      // Wait for replacement to be ready (simple timeout for now)
      await this.delay(2000);

      // Then recycle old worker
      this.recycleWorker(worker);

      // Wait for graceful shutdown
      await this.delay(5000);
    }

    console.log('[ClusterManager] Zero-downtime restart complete');
  }

  /**
   * Delay helper
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Graceful shutdown of entire cluster
   */
  shutdown() {
    if (this.state.isShuttingDown) return;

    console.log('[ClusterManager] Starting cluster shutdown...');
    this.state.isShuttingDown = true;

    // Stop monitoring
    this.intervals.forEach(clearInterval);

    // Shutdown all workers
    for (const workerData of this.workers.values()) {
      const worker = cluster.workers[workerData.id];
      if (worker && !worker.isDead()) {
        worker.send({ type: 'shutdown' });
      }
    }

    // Force exit after timeout
    setTimeout(() => {
      console.log('[ClusterManager] Force exit');
      process.exit(0);
    }, 35000);

    // Check if all workers are done
    const checkInterval = setInterval(() => {
      const alive = Array.from(this.workers.values()).filter(
        w => cluster.workers[w.id] && !cluster.workers[w.id].isDead()
      ).length;

      if (alive === 0) {
        clearInterval(checkInterval);
        console.log('[ClusterManager] All workers shutdown');
        process.exit(0);
      }
    }, 1000);
  }

  /**
   * Get comprehensive cluster status
   */
  getStatus() {
    const workerList = Array.from(this.workers.values()).map(w => ({
      id: w.workerId,
      pid: w.pid,
      state: w.state,
      uptime: Date.now() - w.startTime,
      requestCount: w.requestCount,
      memoryUsage: w.memoryUsage,
      healthScore: w.healthScore,
      restarts: w.restarts
    }));

    const latestMetrics = {
      cpu: this.metrics.cpu[this.metrics.cpu.length - 1],
      memory: this.metrics.memory[this.metrics.memory.length - 1],
      requests: this.metrics.requests[this.metrics.requests.length - 1]
    };

    return {
      master: {
        pid: process.pid,
        uptime: process.uptime(),
        platform: os.platform(),
        arch: os.arch()
      },
      config: this.config,
      state: this.state,
      workers: {
        total: workerList.length,
        healthy: workerList.filter(w => w.healthScore > 50).length,
        list: workerList
      },
      metrics: latestMetrics,
      system: {
        loadAvg: os.loadavg(),
        freeMemory: Math.round(os.freemem() / 1024 / 1024),
        totalMemory: Math.round(os.totalmem() / 1024 / 1024)
      }
    };
  }

  /**
   * Get load balancing hint (best worker for next request)
   * This can be used with sticky session algorithms
   */
  getLoadBalancingHint() {
    const workers = Array.from(this.workers.values())
      .filter(w => w.state === 'healthy')
      .sort((a, b) => {
        // Prefer workers with lower concurrent requests and higher health score
        const aLoad = a.concurrentRequests / (a.healthScore / 100);
        const bLoad = b.concurrentRequests / (b.healthScore / 100);
        return aLoad - bLoad;
      });

    return workers.length > 0 ? workers[0].workerId : null;
  }
}

// Singleton instance
let instance = null;

function createClusterManager(options = {}) {
  if (!instance) {
    instance = new ClusterManager(options);
  }
  return instance;
}

function getClusterManager() {
  return instance;
}

module.exports = {
  ClusterManager,
  createClusterManager,
  getClusterManager
};
