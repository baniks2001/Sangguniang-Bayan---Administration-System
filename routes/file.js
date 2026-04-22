const express = require('express');
const { ObjectId } = require('mongodb');
const { findFileById, streamFileToResponse } = require('../middleware/upload');

const router = express.Router();

// Get file by ID using query parameter (public - no auth required)
// Supports /api/file?id=xxx format (used by news, resolutions, etc.)
router.get('/', async (req, res) => {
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
    
    // Set Content-Disposition to force download with original filename
    const filename = file.metadata?.originalname || file.filename || 'download';
    res.set('Content-Disposition', `attachment; filename="${filename}"`);
    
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

// Also support /api/file/:id format
router.get('/:id', async (req, res) => {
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

// Get GridFS file by ID (for template images with gridfs:// URLs)
// Supports /api/files/gridfs/:id format
router.get('/gridfs/:id', async (req, res) => {
  try {
    const { getBucket } = require('../config/database');
    const { ObjectId } = require('mongodb');
    const crypto = require('crypto');
    const { id } = req.params;
    
    if (!id || !ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid or missing file ID' });
    }

    const bucket = getBucket('templateImages');
    const objectId = new ObjectId(id);
    
    // Find file metadata using cached bucket
    const files = await bucket.find({ _id: objectId }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const file = files[0];
    
    // Generate ETag based on upload date and file size for caching
    const etag = `"${file._id.toString()}-${file.length}-${file.uploadDate.getTime()}"`;
    
    // Check If-None-Match for conditional request (304 Not Modified)
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    // Set proper content type
    res.set('Content-Type', file.contentType || 'image/png');
    res.set('Content-Length', file.length);
    res.set('ETag', etag);
    res.set('Last-Modified', file.uploadDate.toUTCString());
    
    // Aggressive caching for static images
    res.set('Cache-Control', 'public, max-age=31536000, immutable'); // 1 year, immutable
    res.set('Vary', 'Accept-Encoding');

    // Stream the file to client with optimized chunk size
    const downloadStream = bucket.openDownloadStream(objectId, {
      highWaterMark: 64 * 1024 // 64KB chunks for optimal streaming
    });
    
    downloadStream.on('error', (error) => {
      console.error('GridFS Stream error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Error streaming file' });
      }
    });

    downloadStream.pipe(res);
  } catch (error) {
    console.error('GridFS file retrieval error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
