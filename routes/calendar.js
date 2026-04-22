const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// Get all calendar events
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { year, month, upcoming } = req.query;

    let query = {};
    
    if (year && month) {
      const startDate = new Date(parseInt(year), parseInt(month) - 1, 1);
      const endDate = new Date(parseInt(year), parseInt(month), 0, 23, 59, 59);
      query.eventDate = { $gte: startDate, $lte: endDate };
    } else if (upcoming === 'true') {
      query.eventDate = { $gte: new Date() };
    }

    const events = await db.collection('calendar_events')
      .find(query)
      .sort({ eventDate: 1 })
      .toArray();

    const transformed = events.map(e => ({
      ...e,
      id: e._id.toString(),
      _id: undefined
    }));

    res.json({ events: transformed });
  } catch (error) {
    console.error('Error fetching calendar events:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// Get single event
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const event = await db.collection('calendar_events').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    res.json({ ...event, id: event._id.toString(), _id: undefined });
  } catch (error) {
    console.error('Error fetching event:', error);
    res.status(500).json({ error: 'Failed to fetch event' });
  }
});

// Create event
router.post('/', [
  body('title').notEmpty().withMessage('Title is required'),
  body('eventDate').notEmpty().withMessage('Event date is required'),
  body('eventType').notEmpty().withMessage('Event type is required')
], (req, res, next) => {
  console.log('Calendar POST - User role:', req.user?.role);
  console.log('Calendar POST - User:', req.user);
  next();
}, authorize('System Administrator', 'Administrator', 'Legislative Staff'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const { title, description, eventDate, eventType, location, isPublic } = req.body;

    const event = {
      title,
      description: description || '',
      eventDate: new Date(eventDate),
      eventType: eventType || 'session', // session, hearing, special, holiday, other
      location: location || '',
      isPublic: isPublic !== false,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('calendar_events').insertOne(event);

    res.status(201).json({
      message: 'Event created successfully',
      event: { ...event, id: result.insertedId.toString() }
    });
  } catch (error) {
    console.error('Error creating event:', error);
    res.status(500).json({ error: 'Failed to create event' });
  }
});

// Update event
router.put('/:id', authorize('System Administrator', 'Administrator', 'Legislative Staff'), async (req, res) => {
  try {
    const db = getDB();
    const { title, description, eventDate, eventType, location, isPublic } = req.body;

    const updateData = {
      title,
      description: description || '',
      eventDate: eventDate ? new Date(eventDate) : undefined,
      eventType,
      location: location || '',
      isPublic: isPublic !== false,
      updatedAt: new Date()
    };

    await db.collection('calendar_events').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updateData }
    );

    res.json({ message: 'Event updated successfully' });
  } catch (error) {
    console.error('Error updating event:', error);
    res.status(500).json({ error: 'Failed to update event' });
  }
});

// Delete event
router.delete('/:id', authorize('System Administrator', 'Administrator', 'Legislative Staff'), async (req, res) => {
  try {
    const db = getDB();
    await db.collection('calendar_events').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    res.json({ message: 'Event deleted successfully' });
  } catch (error) {
    console.error('Error deleting event:', error);
    res.status(500).json({ error: 'Failed to delete event' });
  }
});

// Public endpoint - no auth required
router.get('/public/all', async (req, res) => {
  try {
    const db = getDB();
    const { upcoming, limit } = req.query;

    let query = { isPublic: true };
    
    if (upcoming === 'true') {
      query.eventDate = { $gte: new Date() };
    }

    let cursor = db.collection('calendar_events')
      .find(query)
      .sort({ eventDate: 1 });

    if (limit) {
      cursor = cursor.limit(parseInt(limit));
    }

    const events = await cursor.toArray();

    const transformed = events.map(e => ({
      id: e._id.toString(),
      title: e.title,
      description: e.description,
      eventDate: e.eventDate,
      eventType: e.eventType,
      location: e.location
    }));

    res.json({ events: transformed });
  } catch (error) {
    console.error('Error fetching public events:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

module.exports = router;
