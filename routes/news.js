const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');
const { upload, deleteFileById } = require('../middleware/upload');

const router = express.Router();

// Use GridFS upload middleware for images
const imageUpload = upload.single('image');

router.use(authenticate);

// Get all news
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { isPublished, category, search, page = 1, limit = 10 } = req.query;

    let query = {};
    if (isPublished !== undefined) query.isPublished = isPublished === 'true';
    if (category) query.category = category;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [news, total] = await Promise.all([
      db.collection('news')
        .find(query)
        .sort({ publishedAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('news').countDocuments(query)
    ]);

    const transformedNews = news.map(item => ({
      ...item,
      id: item._id.toString(),
      _id: undefined
    }));

    res.json({
      news: transformedNews,
      pagination: {
        current: Number(page),
        total: Math.ceil(total / Number(limit)),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching news:', error);
    res.status(500).json({ error: 'Failed to fetch news' });
  }
});

// Get news by ID
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const newsItem = await db.collection('news').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!newsItem) {
      return res.status(404).json({ error: 'News not found' });
    }

    res.json({
      news: {
        ...newsItem,
        id: newsItem._id.toString(),
        _id: undefined
      }
    });
  } catch (error) {
    console.error('Error fetching news:', error);
    res.status(500).json({ error: 'Failed to fetch news' });
  }
});

// Create news with image upload
router.post('/', imageUpload, [
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('content').trim().notEmpty().withMessage('Content is required'),
  body('category').optional().isIn(['General', 'Legislative', 'Community', 'Development']).withMessage('Invalid category')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const newsData = {
      title: req.body.title,
      content: req.body.content,
      category: req.body.category || 'General',
      isPublished: req.body.isPublished === 'true',
      updatedAt: new Date()
    };

    // Handle image upload (GridFS)
    if (req.file) {
      newsData.imageId = req.file.id.toString();
      newsData.imageUrl = `/file?id=${req.file.id}`;
    }

    // If publishing for the first time, set publishedAt
    if (req.body.isPublished === 'true') {
      newsData.publishedAt = new Date();
    }

    newsData.createdBy = req.user.id;
    newsData.createdAt = new Date();

    const result = await db.collection('news').insertOne(newsData);

    res.status(201).json({
      message: 'News created successfully',
      newsId: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating news:', error);
    res.status(500).json({ error: 'Failed to create news' });
  }
});

// Update news with optional image upload
router.put('/:id', imageUpload, async (req, res) => {
  try {
    const db = getDB();
    const updateData = {
      title: req.body.title,
      content: req.body.content,
      category: req.body.category,
      isPublished: req.body.isPublished === 'true',
      updatedAt: new Date()
    };

    // Get existing news first
    const existingNews = await db.collection('news').findOne({ _id: new ObjectId(req.params.id) });
    
    // Handle image upload - prioritize GridFS file (req.file) over body imageUrl
    if (req.file) {
      // File uploaded via multer-gridfs-storage - use GridFS file ID
      if (existingNews?.imageId) {
        try {
          await deleteFileById(existingNews.imageId);
        } catch (err) {
          console.warn('Could not delete old image from GridFS:', err);
        }
      }
      updateData.imageId = req.file.id.toString();
      updateData.imageUrl = `/file?id=${req.file.id}`;
    } else if (req.body.imageUrl) {
      // No file uploaded, keep existing URL if provided (should be GridFS format)
      updateData.imageUrl = req.body.imageUrl;
    }

    // If publishing for the first time, set publishedAt
    if (req.body.isPublished === 'true') {
      if (existingNews && !existingNews.isPublished) {
        updateData.publishedAt = new Date();
      }
    }

    const result = await db.collection('news').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'News not found' });
    }

    res.json({ message: 'News updated successfully' });
  } catch (error) {
    console.error('Error updating news:', error);
    res.status(500).json({ error: 'Failed to update news' });
  }
});

// Delete news (with GridFS image cleanup)
router.delete('/:id', authorize('System Administrator', 'Administrator'), async (req, res) => {
  try {
    const db = getDB();
    
    // Find news first to get imageId
    const news = await db.collection('news').findOne({ _id: new ObjectId(req.params.id) });
    
    // Delete news from database
    const result = await db.collection('news').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'News not found' });
    }

    // Delete image from GridFS if exists
    if (news?.imageId) {
      try {
        await deleteFileById(news.imageId);
      } catch (err) {
        console.warn('Could not delete image from GridFS:', err);
      }
    }

    res.json({ message: 'News deleted successfully' });
  } catch (error) {
    console.error('Error deleting news:', error);
    res.status(500).json({ error: 'Failed to delete news' });
  }
});

module.exports = router;
