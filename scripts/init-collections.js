/**
 * MongoDB Collections Initialization Script
 * Checks and creates all required collections with indexes
 */

require('dotenv').config();
const { connectDB, getDB } = require('../config/database');

const REQUIRED_COLLECTIONS = [
  {
    name: 'users',
    indexes: [
      { key: { email: 1 }, unique: true },
      { key: { role: 1 } },
      { key: { status: 1 } }
    ]
  },
  {
    name: 'resolutions',
    indexes: [
      { key: { resolutionNumber: 1 }, unique: true },
      { key: { status: 1 } },
      { key: { createdAt: -1 } },
      { key: { isActive: 1 } }
    ]
  },
  {
    name: 'ordinances',
    indexes: [
      { key: { ordinanceNumber: 1 }, unique: true },
      { key: { status: 1 } },
      { key: { createdAt: -1 } },
      { key: { isActive: 1 } }
    ]
  },
  {
    name: 'vacancies',
    indexes: [
      { key: { status: 1 } },
      { key: { isActive: 1 } },
      { key: { deadline: 1 } },
      { key: { createdAt: -1 } }
    ]
  },
  {
    name: 'applications',
    indexes: [
      { key: { status: 1 } },
      { key: { createdAt: -1 } },
      { key: { email: 1 } }
    ]
  },
  {
    name: 'announcements',
    indexes: [
      { key: { isActive: 1 } },
      { key: { createdAt: -1 } },
      { key: { validUntil: 1 } }
    ]
  },
  {
    name: 'news',
    indexes: [
      { key: { isActive: 1 } },
      { key: { createdAt: -1 } },
      { key: { category: 1 } }
    ]
  },
  {
    name: 'templates',
    indexes: [
      { key: { name: 1 }, unique: true },
      { key: { type: 1 } },
      { key: { isActive: 1 } }
    ]
  },
  {
    name: 'procurements',
    indexes: [
      { key: { status: 1 } },
      { key: { createdAt: -1 } },
      { key: { deadline: 1 } }
    ]
  },
  {
    name: 'documents',
    indexes: [
      { key: { category: 1 } },
      { key: { createdAt: -1 } },
      { key: { status: 1 } }
    ]
  },
  {
    name: 'calendar',
    indexes: [
      { key: { date: 1 } },
      { key: { type: 1 } },
      { key: { isActive: 1 } }
    ]
  },
  {
    name: 'organization',
    indexes: [
      { key: { name: 1 } },
      { key: { position: 1 } },
      { key: { isActive: 1 } }
    ]
  },
  {
    name: 'contacts',
    indexes: [
      { key: { status: 1 } },
      { key: { subjectType: 1 } },
      { key: { createdAt: -1 } },
      { key: { email: 1 } }
    ]
  }
];

async function checkAndCreateCollections() {
  try {
    await connectDB();
    const db = getDB();
    
    console.log('Checking MongoDB collections...\n');
    
    // Get existing collections
    const collections = await db.listCollections().toArray();
    const existingNames = collections.map(c => c.name);
    
    console.log('Existing collections:', existingNames.join(', ') || 'None');
    console.log();
    
    // Check and create each required collection
    for (const collectionConfig of REQUIRED_COLLECTIONS) {
      const { name, indexes } = collectionConfig;
      
      if (!existingNames.includes(name)) {
        console.log(`Creating collection: ${name}`);
        await db.createCollection(name);
        
        // Create indexes
        if (indexes && indexes.length > 0) {
          for (const indexConfig of indexes) {
            try {
              await db.collection(name).createIndex(indexConfig.key, {
                unique: indexConfig.unique || false,
                background: true
              });
              console.log(`  - Created index: ${JSON.stringify(indexConfig.key)}`);
            } catch (indexError) {
              console.log(`  - Index already exists or error: ${indexError.message}`);
            }
          }
        }
        console.log(`✓ Collection ${name} created successfully\n`);
      } else {
        console.log(`✓ Collection ${name} already exists`);
        
        // Check and create missing indexes
        const existingIndexes = await db.collection(name).indexes();
        const existingIndexKeys = existingIndexes.map(idx => JSON.stringify(idx.key));
        
        if (indexes && indexes.length > 0) {
          for (const indexConfig of indexes) {
            const keyStr = JSON.stringify(indexConfig.key);
            if (!existingIndexKeys.includes(keyStr)) {
              try {
                await db.collection(name).createIndex(indexConfig.key, {
                  unique: indexConfig.unique || false,
                  background: true
                });
                console.log(`  - Created missing index: ${keyStr}`);
              } catch (indexError) {
                console.log(`  - Index error: ${indexError.message}`);
              }
            }
          }
        }
        console.log();
      }
    }
    
    // Check GridFS collections
    console.log('Checking GridFS collections...');
    const gridFsFilesExists = existingNames.includes('uploads.files');
    const gridFsChunksExists = existingNames.includes('uploads.chunks');
    
    if (!gridFsFilesExists || !gridFsChunksExists) {
      console.log('Creating GridFS collections...');
      
      // Create a dummy file to initialize GridFS
      const bucket = new require('mongodb').GridFSBucket(db, { bucketName: 'uploads' });
      const uploadStream = bucket.openUploadStream('init.txt', {
        metadata: { init: true }
      });
      
      uploadStream.end('init', async (err) => {
        if (err) {
          console.error('Error creating GridFS:', err);
        } else {
          console.log('✓ GridFS collections created');
          // Delete the dummy file
          await bucket.delete(uploadStream.id);
        }
      });
    } else {
      console.log('✓ GridFS collections already exist');
    }
    
    console.log('\n========================================');
    console.log('Collection initialization complete!');
    console.log('========================================');
    
    process.exit(0);
  } catch (error) {
    console.error('Error initializing collections:', error);
    process.exit(1);
  }
}

// Run the initialization
checkAndCreateCollections();
