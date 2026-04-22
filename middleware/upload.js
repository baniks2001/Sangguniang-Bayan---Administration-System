const multer = require('multer');
const { MongoClient, GridFSBucket, ObjectId } = require('mongodb');
const { getDB } = require('../config/database');

const BUCKET_NAME = 'uploads';
let bucket = null;

// Lazy initialization of GridFS bucket
const getGFSBucket = () => {
  if (!bucket) {
    const db = getDB();
    bucket = new GridFSBucket(db, { bucketName: BUCKET_NAME });
  }
  return bucket;
};

// Custom storage engine that uses existing DB connection
const gridfsStorage = {
  _handleFile: (req, file, cb) => {
    try {
      const gfsBucket = getGFSBucket();
      
      // Generate unique filename
      const filename = `${Date.now()}-${file.originalname}`;
      
      // Create upload stream
      const uploadStream = gfsBucket.openUploadStream(filename, {
        metadata: {
          uploadedBy: req.user?.id || 'anonymous',
          uploadedByName: req.user?.fullName || 'Anonymous',
          originalName: file.originalname,
          uploadDate: new Date(),
          contentType: file.mimetype,
        }
      });
      
      // Pipe file to GridFS
      file.stream.pipe(uploadStream)
        .on('error', (err) => {
          cb(err);
        })
        .on('finish', () => {
          // Return file info with the _id as id
          cb(null, {
            id: uploadStream.id,
            filename: filename,
            originalname: file.originalname,
            size: uploadStream.length,
            mimetype: file.mimetype,
          });
        });
    } catch (err) {
      cb(err);
    }
  },
  _removeFile: (req, file, cb) => {
    // No-op for now - files are deleted via deleteFileById
    cb(null);
  }
};

// Create multer instance with storage and file filter
const upload = multer({
  storage: gridfsStorage,
  limits: { 
    fileSize: 100 * 1024 * 1024, // 100MB limit for larger images
    files: 5, // Max 5 files per upload
    fieldSize: 50 * 1024 * 1024, // 50MB limit for form field values (for imageElements JSON)
    fields: 50 // Max 50 form fields
  },
  fileFilter: (req, file, cb) => {
    // Accept only specific file types
    const allowedMimes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/svg+xml',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/csv',
    ];
    
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file type: ${file.mimetype}. Only images, PDFs, Office documents, and text files are allowed.`));
    }
  },
});

// Find file by ID
const findFileById = async (fileId) => {
  try {
    const bucket = getGFSBucket();
    const files = await bucket.find({ _id: new ObjectId(fileId) }).toArray();
    return files.length > 0 ? files[0] : null;
  } catch (error) {
    console.error('Error finding file:', error);
    throw error;
  }
};

// Delete file by ID
const deleteFileById = async (fileId) => {
  try {
    const bucket = getGFSBucket();
    await bucket.delete(new ObjectId(fileId));
    return true;
  } catch (error) {
    console.error('Error deleting file:', error);
    throw error;
  }
};

// Stream file to response
const streamFileToResponse = (fileId, res) => {
  const bucket = getGFSBucket();
  const downloadStream = bucket.openDownloadStream(new ObjectId(fileId));
  return downloadStream;
};

// Get file metadata
const getFileMetadata = async (fileId) => {
  try {
    const bucket = getGFSBucket();
    const files = await bucket.find({ _id: new ObjectId(fileId) }).toArray();
    return files[0] || null;
  } catch (error) {
    console.error('Error getting file metadata:', error);
    throw error;
  }
};

module.exports = {
  upload,
  getGFSBucket,
  findFileById,
  deleteFileById,
  streamFileToResponse,
  getFileMetadata,
  BUCKET_NAME,
};
