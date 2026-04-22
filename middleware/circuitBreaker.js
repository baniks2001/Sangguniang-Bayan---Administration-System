/**
 * Circuit Breaker Pattern for Database Operations
 * Prevents cascade failures when DB is under heavy load
 * States: CLOSED (normal) -> OPEN (failing) -> HALF_OPEN (testing)
 */

class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = options.failureThreshold || 5;
    this.resetTimeout = options.resetTimeout || 30000; // 30 seconds
    this.halfOpenMaxCalls = options.halfOpenMaxCalls || 3;
    
    this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.halfOpenCalls = 0;
    
    this.stats = {
      totalCalls: 0,
      successfulCalls: 0,
      failedCalls: 0,
      rejectedCalls: 0
    };
  }

  async execute(operation, ...args) {
    this.stats.totalCalls++;

    if (this.state === 'OPEN') {
      if (Date.now() - this.lastFailureTime >= this.resetTimeout) {
        this.state = 'HALF_OPEN';
        this.halfOpenCalls = 0;
        console.log('Circuit Breaker: Entering HALF_OPEN state');
      } else {
        this.stats.rejectedCalls++;
        throw new Error('Circuit breaker is OPEN - too many failures, request rejected');
      }
    }

    if (this.state === 'HALF_OPEN' && this.halfOpenCalls >= this.halfOpenMaxCalls) {
      this.stats.rejectedCalls++;
      throw new Error('Circuit breaker is HALF_OPEN - max test calls reached');
    }

    if (this.state === 'HALF_OPEN') {
      this.halfOpenCalls++;
    }

    try {
      const result = await operation(...args);
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  onSuccess() {
    this.failureCount = 0;
    
    if (this.state === 'HALF_OPEN') {
      this.successCount++;
      if (this.successCount >= this.halfOpenMaxCalls) {
        console.log('Circuit Breaker: Closing circuit - recovery confirmed');
        this.state = 'CLOSED';
        this.successCount = 0;
        this.halfOpenCalls = 0;
      }
    }
    
    this.stats.successfulCalls++;
  }

  onFailure() {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    
    if (this.failureCount >= this.failureThreshold) {
      if (this.state !== 'OPEN') {
        console.warn(`Circuit Breaker: Opening circuit after ${this.failureCount} failures`);
        this.state = 'OPEN';
      }
    }
    
    this.stats.failedCalls++;
  }

  getState() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      stats: { ...this.stats }
    };
  }
}

// Create circuit breakers for different operations
const dbCircuitBreaker = new CircuitBreaker({
  failureThreshold: 5,
  resetTimeout: 30000,
  halfOpenMaxCalls: 3
});

const externalApiCircuitBreaker = new CircuitBreaker({
  failureThreshold: 3,
  resetTimeout: 60000,
  halfOpenMaxCalls: 2
});

/**
 * Middleware to wrap database operations with circuit breaker
 */
function withCircuitBreaker(operationName = 'db') {
  const breaker = operationName === 'external' ? externalApiCircuitBreaker : dbCircuitBreaker;
  
  return async (req, res, next) => {
    req.circuitBreaker = breaker;
    next();
  };
}

/**
 * Helper to execute DB operations with circuit breaker
 */
async function executeWithBreaker(operation, ...args) {
  return dbCircuitBreaker.execute(operation, ...args);
}

/**
 * Get circuit breaker status
 */
function getCircuitBreakerStatus() {
  return {
    database: dbCircuitBreaker.getState(),
    externalAPI: externalApiCircuitBreaker.getState()
  };
}

module.exports = {
  CircuitBreaker,
  withCircuitBreaker,
  executeWithBreaker,
  getCircuitBreakerStatus,
  dbCircuitBreaker,
  externalApiCircuitBreaker
};
