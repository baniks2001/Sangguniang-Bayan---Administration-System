/**
 * Initialize GridFS bucket in MongoDB Atlas
 * Run: node scripts/init-gridfs.js
 */
const { MongoClient } = require('mongodb');
require('dotenv').config();

const MONGODB_URI = process.env.MONGODB_URI;
const BUCKET_NAME = 'uploads';

async function initGridFS() {
  const client = new MongoClient(MONGODB_URI);
  
  try {
    await client.connect();
    const db = client.db();
    
    console.log('Connected to MongoDB Atlas');
    
    // Create GridFS bucket (this creates the collections automatically)
    const bucket = new (require('mongodb')).GridFSBucket(db, {
      bucketName: BUCKET_NAME
    });
    
    // Check if collections exist
    const collections = await db.listCollections().toArray();
    const collectionNames = collections.map(c => c.name);
    
    console.log('\nExisting collections:');
    collectionNames.forEach(name => console.log(`  - ${name}`));
    
    // Create indexes for better performance
    console.log('\nCreating indexes...');
    
    // Index for files collection
    await db.collection(`${BUCKET_NAME}.files`).createIndex({ filename: 1 });
    await db.collection(`${BUCKET_NAME}.files`).createIndex({ 'metadata.uploadedBy': 1 });
    await db.collection(`${BUCKET_NAME}.files`).createIndex({ uploadDate: 1 });
    
    // Index for chunks collection
    await db.collection(`${BUCKET_NAME}.chunks`).createIndex({ files_id: 1, n: 1 });
    
    console.log('\nGridFS bucket initialized successfully!');
    console.log(`Bucket name: ${BUCKET_NAME}`);
    console.log('\nCollections created:');
    console.log(`  - ${BUCKET_NAME}.files`);
    console.log(`  - ${BUCKET_NAME}.chunks`);
    
    // Test by creating a dummy file entry (optional, remove if not needed)
    console.log('\nSetup complete. You can now upload files to GridFS.');
    
  } catch (error) {
    console.error('Error initializing GridFS:', error);
    process.exit(1);
  } finally {
    await client.close();
  }
}

initGridFS();
