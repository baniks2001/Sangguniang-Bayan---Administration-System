const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// Get all announcements
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { isActive, priority, search, page = 1, limit = 10 } = req.query;

    let query = {};
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (priority) query.priority = priority;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [announcements, total] = await Promise.all([
      db.collection('announcements')
        .find(query)
        .sort({ priority: -1, createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('announcements').countDocuments(query)
    ]);

    const transformedAnnouncements = announcements.map(ann => ({
      ...ann,
      id: ann._id.toString(),
      _id: undefined
    }));

    res.json({
      announcements: transformedAnnouncements,
      pagination: {
        current: Number(page),
        total: Math.ceil(total / Number(limit)),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching announcements:', error);
    res.status(500).json({ error: 'Failed to fetch announcements' });
  }
});

// Get announcement by ID
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const announcement = await db.collection('announcements').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!announcement) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    res.json({
      announcement: {
        ...announcement,
        id: announcement._id.toString(),
        _id: undefined
      }
    });
  } catch (error) {
    console.error('Error fetching announcement:', error);
    res.status(500).json({ error: 'Failed to fetch announcement' });
  }
});

// Create announcement
router.post('/', [
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('content').trim().notEmpty().withMessage('Content is required'),
  body('priority').optional().isIn(['Normal', 'High', 'Urgent']).withMessage('Invalid priority')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const announcementData = {
      ...req.body,
      isActive: req.body.isActive !== undefined ? req.body.isActive : true,
      priority: req.body.priority || 'Normal',
      createdBy: req.user.id,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('announcements').insertOne(announcementData);

    res.status(201).json({
      message: 'Announcement created successfully',
      announcementId: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating announcement:', error);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

// Update announcement
router.put('/:id', async (req, res) => {
  try {
    const db = getDB();
    const updateData = {
      ...req.body,
      updatedAt: new Date()
    };

    delete updateData._id;
    delete updateData.id;
    delete updateData.createdBy;
    delete updateData.createdAt;

    const result = await db.collection('announcements').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    res.json({ message: 'Announcement updated successfully' });
  } catch (error) {
    console.error('Error updating announcement:', error);
    res.status(500).json({ error: 'Failed to update announcement' });
  }
});

// Toggle announcement status
router.put('/:id/status', async (req, res) => {
  try {
    const { isActive } = req.body;
    const db = getDB();

    const result = await db.collection('announcements').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { isActive, updatedAt: new Date() } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    res.json({ message: 'Announcement status updated successfully' });
  } catch (error) {
    console.error('Error updating announcement status:', error);
    res.status(500).json({ error: 'Failed to update announcement status' });
  }
});

// Delete announcement
router.delete('/:id', authorize('System Administrator', 'Administrator'), async (req, res) => {
  try {
    const db = getDB();
    const result = await db.collection('announcements').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    res.json({ message: 'Announcement deleted successfully' });
  } catch (error) {
    console.error('Error deleting announcement:', error);
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

module.exports = router;
