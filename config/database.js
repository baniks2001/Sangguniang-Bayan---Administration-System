const { MongoClient, GridFSBucket } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME || 'sangguniang_bayan';

let client = null;
let db = null;
let bucketCache = {}; // Cache for GridFS bucket instances

let connectionMetrics = {
  totalConnections: 0,
  activeConnections: 0,
  poolExhaustedCount: 0,
  lastPoolCheck: null
};

// Reliable MongoDB Atlas connection options
const getMongoOptions = () => ({
  // Connection Pool Settings - balanced for reliability
  maxPoolSize: parseInt(process.env.MONGODB_MAX_POOL_SIZE) || 100,    // Increased pool size for polling
  minPoolSize: parseInt(process.env.MONGODB_MIN_POOL_SIZE) || 5,      // Minimal warm connections
  maxIdleTimeMS: 120000,    // 2 minutes - close idle connections
  waitQueueTimeoutMS: 10000, // 10s wait for available connection
  
  // Server Selection & Timeouts - reliable for Atlas
  serverSelectionTimeoutMS: 60000,  // 60s for Atlas to elect primary
  connectTimeoutMS: 30000,        // 30s initial connection
  socketTimeoutMS: 180000,        // 3 min for operations
  
  // Reliability settings
  retryWrites: true,
  retryReads: true,
  w: 'majority',
  wtimeoutMS: 10000,              // 10s write timeout
  journal: true,
  
  // Connection Monitoring
  heartbeatFrequencyMS: 10000,      // Check every 10s
  minHeartbeatFrequencyMS: 500,
  
  // Auto-encryption (if needed)
  autoEncryption: process.env.MONGODB_AUTO_ENCRYPTION === 'true' ? {} : undefined
});

async function connectDB() {
  if (client && db) {
    return { client, db };
  }

  try {
    if (!MONGODB_URI) {
      throw new Error('MONGODB_URI environment variable is not defined');
    }

    const options = getMongoOptions();
    client = new MongoClient(MONGODB_URI, options);
    
    // Add connection pool monitoring
    client.on('connectionPoolCreated', (event) => {
      console.log(`MongoDB Connection Pool created: maxSize=${event.options.maxPoolSize}`);
      connectionMetrics.totalConnections = 0;
    });
    
    client.on('connectionCreated', () => {
      connectionMetrics.totalConnections++;
      connectionMetrics.activeConnections++;
    });
    
    client.on('connectionClosed', () => {
      connectionMetrics.activeConnections--;
    });
    
    client.on('connectionPoolCleared', () => {
      console.warn('MongoDB Connection Pool cleared - network issue or server restart');
    });
    
    client.on('connectionCheckOutFailed', (event) => {
      connectionMetrics.poolExhaustedCount++;
      if (connectionMetrics.poolExhaustedCount % 10 === 1) {
        console.warn(`MongoDB connection pool exhausted (${connectionMetrics.poolExhaustedCount} times). Reason: ${event.reason}`);
      }
    });
    
    client.on('serverHeartbeatFailed', (event) => {
      console.error(`MongoDB server heartbeat failed: ${event.failure.message}`);
    });

    await client.connect();
    db = client.db(MONGODB_DB_NAME);

    console.log('Connected to MongoDB Atlas');

    // Create indexes for better performance
    await createIndexes(db);

    return { client, db };
  } catch (error) {
    console.error('MongoDB connection error:', error);
    throw error;
  }
}

async function createIndexes(db) {
  try {
    // Users collection indexes
    await db.collection('users').createIndex({ username: 1 }, { unique: true });
    await db.collection('users').createIndex({ email: 1 }, { unique: true });

    // Resolutions collection indexes
    await db.collection('resolutions').createIndex({ resolutionNumber: 1, series: 1 }, { unique: true });
    await db.collection('resolutions').createIndex({ status: 1 });
    await db.collection('resolutions').createIndex({ isPublic: 1 });
    await db.collection('resolutions').createIndex({ createdAt: -1 });

    // Ordinances collection indexes
    await db.collection('ordinances').createIndex({ ordinanceNumber: 1, series: 1 }, { unique: true });
    await db.collection('ordinances').createIndex({ status: 1 });
    await db.collection('ordinances').createIndex({ isPublic: 1 });
    await db.collection('ordinances').createIndex({ createdAt: -1 });

    // Vacancies collection indexes
    await db.collection('vacancies').createIndex({ status: 1 });
    await db.collection('vacancies').createIndex({ createdAt: -1 });

    // Announcements collection indexes
    await db.collection('announcements').createIndex({ isActive: 1 });
    await db.collection('announcements').createIndex({ priority: -1 });
    await db.collection('announcements').createIndex({ createdAt: -1 });

    // News collection indexes
    await db.collection('news').createIndex({ isPublished: 1 });
    await db.collection('news').createIndex({ category: 1 });
    await db.collection('news').createIndex({ publishedAt: -1 });

    // Applications collection indexes
    await db.collection('applications').createIndex({ vacancyId: 1 });
    await db.collection('applications').createIndex({ status: 1 });
    await db.collection('applications').createIndex({ submittedAt: -1 });

    // Settings collection indexes
    await db.collection('settings').createIndex({ key: 1 }, { unique: true });

    console.log('Database indexes created successfully');
  } catch (error) {
    console.error('Error creating indexes:', error);
  }
}

function getDB() {
  if (!db) {
    throw new Error('Database not connected. Call connectDB() first.');
  }
  return db;
}

function getClient() {
  if (!client) {
    throw new Error('MongoDB client not connected. Call connectDB() first.');
  }
  return client;
}

async function closeConnection() {
  if (client) {
    await client.close();
    client = null;
    db = null;
    bucketCache = {}; // Clear bucket cache on disconnect
    console.log('MongoDB connection closed');
  }
}

function getBucket(bucketName = 'uploads') {
  if (!db) {
    throw new Error('Database not connected. Call connectDB() first.');
  }
  // Return cached bucket if exists to prevent connection pool exhaustion
  if (!bucketCache[bucketName]) {
    bucketCache[bucketName] = new GridFSBucket(db, { bucketName });
  }
  return bucketCache[bucketName];
}

function getConnectionMetrics() {
  return {
    ...connectionMetrics,
    lastPoolCheck: new Date().toISOString(),
    poolOptions: client?.options || null
  };
}

module.exports = {
  connectDB,
  getDB,
  getClient,
  getBucket,
  closeConnection,
  getConnectionMetrics
};
