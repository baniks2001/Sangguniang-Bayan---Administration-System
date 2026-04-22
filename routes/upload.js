const express = require('express');
const router = express.Router();
const { ObjectId } = require('mongodb');
const { 
  upload, 
  findFileById, 
  deleteFileById, 
  streamFileToResponse, 
  getFileMetadata 
} = require('../middleware/upload');
const { authenticate, checkPermission } = require('../middleware/auth');

// Single file upload endpoint (protected)
router.post('/upload', authenticate, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }

    // req.file contains file information stored in GridFS
    res.status(200).json({
      message: 'File uploaded successfully',
      file: {
        id: req.file.id,
        filename: req.file.filename,
        originalName: req.file.originalname,
        contentType: req.file.contentType,
        size: req.file.size,
        uploadDate: req.file.uploadDate,
        metadata: req.file.metadata,
      },
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Multiple files upload endpoint (protected)
router.post('/upload-multiple', authenticate, upload.array('files', 10), (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files provided' });
    }

    const files = req.files.map(file => ({
      id: file.id,
      filename: file.filename,
      originalName: file.originalname,
      contentType: file.contentType,
      size: file.size,
      uploadDate: file.uploadDate,
      metadata: file.metadata,
    }));

    res.status(200).json({ 
      message: 'Files uploaded successfully', 
      count: files.length,
      files 
    });
  } catch (error) {
    console.error('Multiple upload error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get file by ID using query parameter (public - no auth required)
// Supports /api/file?id=xxx format (used by news, resolutions, etc.)
router.get('/file', async (req, res) => {
  try {
    const { id } = req.query;
    
    if (!id || !ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid or missing file ID' });
    }

    const file = await findFileById(id);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    // Set proper content type
    res.set('Content-Type', file.contentType || 'application/octet-stream');
    res.set('Content-Length', file.length);
    
    // Set cache headers for better performance
    res.set('Cache-Control', 'public, max-age=31536000'); // 1 year cache

    // Stream the file to client
    const downloadStream = streamFileToResponse(id, res);
    
    downloadStream.on('error', (error) => {
      console.error('Stream error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Error streaming file' });
      }
    });

    downloadStream.pipe(res);
  } catch (error) {
    console.error('File retrieval error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get file by ID using path parameter (public - no auth required)
// Supports /api/uploads/file/xxx format
router.get('/file/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await findFileById(id);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    // Set proper content type
    res.set('Content-Type', file.contentType || 'application/octet-stream');
    res.set('Content-Length', file.length);
    
    // Set cache headers for better performance
    res.set('Cache-Control', 'public, max-age=31536000'); // 1 year cache

    // Stream the file to client
    const downloadStream = streamFileToResponse(id, res);
    
    downloadStream.on('error', (error) => {
      console.error('Stream error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Error streaming file' });
      }
    });

    downloadStream.pipe(res);
  } catch (error) {
    console.error('File retrieval error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Download file by ID with original filename (public)
router.get('/download/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await findFileById(id);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const originalName = file.metadata?.originalName || file.filename;

    // Set headers for download
    res.set('Content-Type', file.contentType || 'application/octet-stream');
    res.set('Content-Disposition', `attachment; filename="${originalName}"`);
    res.set('Content-Length', file.length);

    // Stream the file to client
    const downloadStream = streamFileToResponse(id, res);
    
    downloadStream.on('error', (error) => {
      console.error('Download stream error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Error downloading file' });
      }
    });

    downloadStream.pipe(res);
  } catch (error) {
    console.error('File download error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get file metadata by ID (protected)
router.get('/file/:id/metadata', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await getFileMetadata(id);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    res.status(200).json({
      id: file._id,
      filename: file.filename,
      length: file.length,
      chunkSize: file.chunkSize,
      uploadDate: file.uploadDate,
      contentType: file.contentType,
      metadata: file.metadata,
    });
  } catch (error) {
    console.error('Metadata retrieval error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Delete file by ID (protected - requires delete permission or admin)
router.delete('/file/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Check if user has permission to delete or is admin
    const hasDeletePermission = req.user.permissions?.includes('files_delete') || 
                                req.user.permissions?.includes('all') ||
                                ['System Administrator', 'Administrator'].includes(req.user.role);
    
    if (!hasDeletePermission) {
      // Allow users to delete their own files
      const file = await getFileMetadata(id);
      if (!file) {
        return res.status(404).json({ error: 'File not found' });
      }
      
      const uploadedBy = file.metadata?.uploadedBy;
      if (uploadedBy !== req.user.id && uploadedBy !== 'anonymous') {
        return res.status(403).json({ error: 'Access denied. You can only delete your own files.' });
      }
    }

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await findFileById(id);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    await deleteFileById(id);
    
    res.status(200).json({
      message: 'File deleted successfully',
      file: {
        id: file._id,
        filename: file.filename,
      }
    });
  } catch (error) {
    console.error('File deletion error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Error handling middleware for multer errors
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    // Multer-specific errors
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large. Maximum size is 50MB.' });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: 'Too many files. Maximum is 10 files.' });
    }
    return res.status(400).json({ error: err.message });
  }
  
  if (err) {
    // Other errors
    return res.status(400).json({ error: err.message });
  }
  
  next();
});

module.exports = router;
