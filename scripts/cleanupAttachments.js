// Scheduled job to clean up expired message attachments
// Run this with: node scripts/cleanupAttachments.js
// Or set up as a cron job to run every hour

const { connectDB, getDB, closeDB } = require('../config/database');
const fs = require('fs');
const path = require('path');

const uploadsDir = path.join(__dirname, '..', 'uploads', 'message-attachments');

async function cleanupExpiredAttachments() {
  try {
    // Connect to database
    await connectDB();
    console.log('Connected to database');

    const db = getDB();
    const now = new Date();

    // Find all expired attachments
    const expiredAttachments = await db.collection('attachments')
      .find({ expiresAt: { $lt: now } })
      .toArray();

    console.log(`Found ${expiredAttachments.length} expired attachments`);

    let deletedFiles = 0;
    let deletedRecords = 0;
    let errors = 0;

    for (const attachment of expiredAttachments) {
      try {
        // Delete file from disk
        if (fs.existsSync(attachment.path)) {
          fs.unlinkSync(attachment.path);
          deletedFiles++;
          console.log(`Deleted file: ${attachment.filename}`);
        }
      } catch (err) {
        console.error(`Error deleting file ${attachment.filename}:`, err);
        errors++;
      }
    }

    // Delete from database
    const deleteResult = await db.collection('attachments').deleteMany({
      expiresAt: { $lt: now }
    });
    deletedRecords = deleteResult.deletedCount;

    console.log('\nCleanup Summary:');
    console.log(`- Expired attachments found: ${expiredAttachments.length}`);
    console.log(`- Files deleted: ${deletedFiles}`);
    console.log(`- Database records deleted: ${deletedRecords}`);
    console.log(`- Errors: ${errors}`);

    // Also clean up orphaned files (files on disk not in database)
    if (fs.existsSync(uploadsDir)) {
      const files = fs.readdirSync(uploadsDir);
      const dbFiles = await db.collection('attachments').find().toArray();
      const dbFilenames = new Set(dbFiles.map(a => a.filename));

      let orphanedDeleted = 0;
      for (const file of files) {
        if (!dbFilenames.has(file)) {
          try {
            fs.unlinkSync(path.join(uploadsDir, file));
            orphanedDeleted++;
            console.log(`Deleted orphaned file: ${file}`);
          } catch (err) {
            console.error(`Error deleting orphaned file ${file}:`, err);
          }
        }
      }
      console.log(`- Orphaned files deleted: ${orphanedDeleted}`);
    }

    console.log('\nCleanup completed successfully');
  } catch (error) {
    console.error('Error during cleanup:', error);
  } finally {
    await closeDB();
    process.exit(0);
  }
}

// Run if called directly
if (require.main === module) {
  cleanupExpiredAttachments();
}

module.exports = { cleanupExpiredAttachments };
