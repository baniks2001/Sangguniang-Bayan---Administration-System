const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// Get all vacancies
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { status, department, search, page = 1, limit = 10 } = req.query;

    let query = {};
    if (status) query.status = status;
    if (department) query.department = department;
    if (search) {
      query.$or = [
        { jobTitle: { $regex: search, $options: 'i' } },
        { position: { $regex: search, $options: 'i' } },
        { department: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [vacancies, total] = await Promise.all([
      db.collection('vacancies')
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('vacancies').countDocuments(query)
    ]);

    const transformedVacancies = vacancies.map(vac => ({
      ...vac,
      id: vac._id.toString(),
      _id: undefined
    }));

    res.json({
      vacancies: transformedVacancies,
      pagination: {
        current: Number(page),
        total: Math.ceil(total / Number(limit)),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching vacancies:', error);
    res.status(500).json({ error: 'Failed to fetch vacancies' });
  }
});

// Get vacancy by ID
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const vacancy = await db.collection('vacancies').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!vacancy) {
      return res.status(404).json({ error: 'Vacancy not found' });
    }

    res.json({
      vacancy: {
        ...vacancy,
        id: vacancy._id.toString(),
        _id: undefined
      }
    });
  } catch (error) {
    console.error('Error fetching vacancy:', error);
    res.status(500).json({ error: 'Failed to fetch vacancy' });
  }
});

// Create vacancy
router.post('/', [
  authorize('System Administrator', 'Administrator'),
  body('jobTitle').trim().notEmpty().withMessage('Job title is required'),
  body('position').trim().notEmpty().withMessage('Position is required'),
  body('employmentType').isIn(['Full-time', 'Part-time', 'Contract', 'Temporary']).withMessage('Invalid employment type'),
  body('department').trim().notEmpty().withMessage('Department is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const vacancyData = {
      ...req.body,
      status: req.body.status || 'Active',
      createdBy: req.user.id,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('vacancies').insertOne(vacancyData);

    res.status(201).json({
      message: 'Vacancy created successfully',
      vacancyId: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating vacancy:', error);
    res.status(500).json({ error: 'Failed to create vacancy' });
  }
});

// Update vacancy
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

    const result = await db.collection('vacancies').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Vacancy not found' });
    }

    res.json({ message: 'Vacancy updated successfully' });
  } catch (error) {
    console.error('Error updating vacancy:', error);
    res.status(500).json({ error: 'Failed to update vacancy' });
  }
});

// Toggle vacancy status
router.put('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['Active', 'Closed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be Active or Closed' });
    }

    const db = getDB();
    const result = await db.collection('vacancies').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { status, updatedAt: new Date() } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Vacancy not found' });
    }

    res.json({ message: 'Vacancy status updated successfully' });
  } catch (error) {
    console.error('Error updating vacancy status:', error);
    res.status(500).json({ error: 'Failed to update vacancy status' });
  }
});

// Delete vacancy
router.delete('/:id', authorize('System Administrator', 'Administrator'), async (req, res) => {
  try {
    const db = getDB();
    const result = await db.collection('vacancies').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Vacancy not found' });
    }

    res.json({ message: 'Vacancy deleted successfully' });
  } catch (error) {
    console.error('Error deleting vacancy:', error);
    res.status(500).json({ error: 'Failed to delete vacancy' });
  }
});

// Get vacancy statistics
router.get('/stats/overview', async (req, res) => {
  try {
    const db = getDB();
    
    const [total, active, closed] = await Promise.all([
      db.collection('vacancies').countDocuments(),
      db.collection('vacancies').countDocuments({ status: 'Active' }),
      db.collection('vacancies').countDocuments({ status: 'Closed' })
    ]);

    res.json({
      total,
      active,
      closed
    });
  } catch (error) {
    console.error('Error fetching vacancy stats:', error);
    res.status(500).json({ error: 'Failed to fetch vacancy statistics' });
  }
});

module.exports = router;
