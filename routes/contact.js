const express = require('express');
const { getDB } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// Get all contact submissions
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { status, search, page = 1, limit = 10 } = req.query;

    let query = {};
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { subject: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [contacts, total] = await Promise.all([
      db.collection('contacts')
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('contacts').countDocuments(query)
    ]);

    const transformedContacts = contacts.map(contact => ({
      ...contact,
      id: contact._id.toString(),
      _id: undefined
    }));

    res.json({
      messages: transformedContacts,
      pagination: {
        current: Number(page),
        total: Math.ceil(total / Number(limit)),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching contacts:', error);
    res.status(500).json({ error: 'Failed to fetch contact submissions' });
  }
});

// Update contact status
router.put('/:id/status', async (req, res) => {
  try {
    const db = getDB();
    const { ObjectId } = require('mongodb');
    const { status } = req.body;

    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid contact ID' });
    }

    const updateData = {
      status: status,
      updatedAt: new Date()
    };

    if (status === 'read') {
      updateData.readAt = new Date();
      updateData.readBy = req.user.id;
    }

    const result = await db.collection('contacts').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    res.json({ message: 'Contact status updated successfully' });
  } catch (error) {
    console.error('Error updating contact status:', error);
    res.status(500).json({ error: 'Failed to update contact status' });
  }
});

// Mark contact as read (legacy endpoint)
router.put('/:id/read', async (req, res) => {
  try {
    const db = getDB();
    const { ObjectId } = require('mongodb');

    const result = await db.collection('contacts').updateOne(
      { _id: new ObjectId(req.params.id) },
      { 
        $set: { 
          status: 'read',
          readAt: new Date(),
          readBy: req.user.id
        } 
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    res.json({ message: 'Contact marked as read' });
  } catch (error) {
    console.error('Error marking contact as read:', error);
    res.status(500).json({ error: 'Failed to update contact' });
  }
});

// Delete contact
router.delete('/:id', authorize('System Administrator', 'Administrator'), async (req, res) => {
  try {
    const db = getDB();
    const { ObjectId } = require('mongodb');

    const result = await db.collection('contacts').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    res.json({ message: 'Contact deleted successfully' });
  } catch (error) {
    console.error('Error deleting contact:', error);
    res.status(500).json({ error: 'Failed to delete contact' });
  }
});

module.exports = router;
