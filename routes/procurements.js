const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { deleteFileById } = require('../middleware/upload');
const { clearCache } = require('../middleware/cache');

const router = express.Router();

// Helper function to check if user has access to a document (owner, co-author, supervisor, or staff of owner)
async function checkDocumentAccess(db, document, userId) {
  const isAdmin = ['System Administrator', 'Administrator'].includes(userId.role);
  if (isAdmin) return { isAdmin: true, hasAccess: true };

  const isOwner = document.createdBy === userId.id;
  if (isOwner) return { isOwner: true, hasAccess: true };

  // Check if user is a co-author
  const isCoAuthor = document.coAuthors && document.coAuthors.includes(userId.id);
  if (isCoAuthor) return { isCoAuthor: true, hasAccess: true };

  // Check if user is staff of the creator (supervisor access)
  const creator = await db.collection('users').findOne(
    { _id: new ObjectId(document.createdBy) },
    { projection: { assignedStaffId: 1 } }
  );
  const isStaffOfCreator = creator?.assignedStaffId === userId.id;

  // Check if creator is supervisor of user (staff access to supervisor's docs)
  const currentUser = await db.collection('users').findOne(
    { _id: new ObjectId(userId.id) },
    { projection: { assignedStaffId: 1 } }
  );
  const isSupervisorOfUser = currentUser?.assignedStaffId === document.createdBy;

  const hasAccess = isOwner || isCoAuthor || isStaffOfCreator || isSupervisorOfUser;
  return { isOwner, isCoAuthor, isStaffOfCreator, isSupervisorOfUser, hasAccess };
}

// Use GridFS upload middleware for documents (up to 5 files)
const documentsUpload = upload.array('documents', 5);

// Get all procurements (with filtering) - PUBLIC endpoint
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { status, category, department, search, page = 1, limit = 10 } = req.query;

    let query = {};
    if (status) query.status = status;
    if (category) query.category = category;
    if (department) query.department = department;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { department: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [procurements, total] = await Promise.all([
      db.collection('procurements')
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('procurements').countDocuments(query)
    ]);

    const transformedProcurements = procurements.map(proc => ({
      ...proc,
      id: proc._id.toString(),
      _id: undefined
    }));

    res.json({
      procurements: transformedProcurements,
      pagination: {
        total: Math.ceil(total / Number(limit)),
        page: Number(page),
        limit: Number(limit),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching procurements:', error);
    res.status(500).json({ error: 'Failed to fetch procurements' });
  }
});

// Submit a bid application for a procurement (PUBLIC endpoint - no authentication required)
// MUST be placed BEFORE router.use(authenticate)
router.post('/:id/bids', upload.single('bidDocument'), async (req, res) => {
  try {
    const db = getDB();
    const procurementId = req.params.id;

    // Check if procurement exists and is open for bids
    const procurement = await db.collection('procurements').findOne({
      _id: new ObjectId(procurementId)
    });

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    // Only allow bids on Open or Published procurements
    if (!['Open', 'Published'].includes(procurement.status)) {
      return res.status(400).json({ error: 'This procurement is not open for bids' });
    }

    // Validate required fields
    const { companyName, contactPerson, email, phone, address, bidAmount, description } = req.body;
    if (!companyName || !contactPerson || !email || !phone || !bidAmount) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Create bid application object
    const bidApplication = {
      id: new ObjectId().toString(),
      companyName,
      contactPerson,
      email,
      phone,
      address: address || '',
      bidAmount: parseFloat(bidAmount),
      description: description || '',
      status: 'Pending',
      submittedAt: new Date(),
      document: req.file ? {
        fileId: req.file.id.toString(),
        filename: req.file.filename,
        originalname: req.file.originalname,
        url: `/api/file?id=${req.file.id}`
      } : null
    };

    // Add bid to procurement
    await db.collection('procurements').updateOne(
      { _id: new ObjectId(procurementId) },
      {
        $push: { bids: bidApplication },
        $set: { updatedAt: new Date() }
      }
    );

    res.status(201).json({
      message: 'Bid submitted successfully',
      bidId: bidApplication.id
    });
  } catch (error) {
    console.error('Error submitting bid:', error);
    res.status(500).json({ error: 'Failed to submit bid' });
  }
});

router.use(authenticate);

// Helper function to build ownership query
const buildOwnershipQuery = async (req, db, baseQuery = {}) => {
  const user = req.user;

  // System Administrator and Administrator see everything
  if (user.role === 'System Administrator' || user.role === 'Administrator') {
    return baseQuery;
  }

  // Legislative Staff sees:
  // 1. Documents assigned to them
  // 2. Their own documents
  // 3. Documents created by their supervisor (assignedStaffId)
  // 4. Approved/Public documents
  if (user.role === 'Legislative Staff') {
    // Get the user's supervisor ID
    const currentUser = await db.collection('users').findOne(
      { _id: new ObjectId(user.id) },
      { projection: { assignedStaffId: 1 } }
    );
    const supervisorId = currentUser?.assignedStaffId;

    const orConditions = [
      { assignedTo: user.id },
      { createdBy: user.id },
      { coAuthors: { $in: [user.id] } },
      { status: { $in: ['Open', 'Published', 'Awarded'] }, isPublic: true }
    ];

    // If user has a supervisor, also show documents created by supervisor
    if (supervisorId) {
      orConditions.push({ createdBy: supervisorId });
    }

    return {
      ...baseQuery,
      $or: orConditions
    };
  }

  // Vice Mayor and SB Member see:
  // 1. Their own documents
  // 2. Documents assigned to them
  // 3. Documents where they are co-author
  // 4. Open/Published/Awarded/Public documents
  if (user.role === 'Vice Mayor' || user.role === 'SB Member') {
    return {
      ...baseQuery,
      $or: [
        { createdBy: user.id },
        { assignedTo: user.id },
        { coAuthors: { $in: [user.id] } },
        { status: { $in: ['Open', 'Published', 'Awarded'] }, isPublic: true }
      ]
    };
  }

  return baseQuery;
};

// Get all procurements for authenticated users (with ownership filter)
router.get('/admin/all', async (req, res) => {
  try {
    const db = getDB();
    const { status, category, department, search, page = 1, limit = 10, includeContent } = req.query;

    let baseQuery = {};
    if (status) baseQuery.status = status;
    if (category) baseQuery.category = category;
    if (department) baseQuery.department = department;
    if (search) {
      baseQuery.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { department: { $regex: search, $options: 'i' } }
      ];
    }

    console.log('User:', req.user?.role, req.user?.id);
    const query = await buildOwnershipQuery(req, db, baseQuery);
    console.log('Final query:', JSON.stringify(query));
    
    const skip = (Number(page) - 1) * Number(limit);
    
    const projection = includeContent === 'true' ? {} : { content: 0 };
    
    const [procurements, total] = await Promise.all([
      db.collection('procurements')
        .find(query, { projection })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('procurements').countDocuments(query)
    ]);

    console.log(`Found ${procurements.length} procurements (total: ${total})`);

    const transformedProcurements = procurements.map(proc => ({
      ...proc,
      id: proc._id.toString(),
      _id: undefined
    }));

    res.json({
      procurements: transformedProcurements,
      pagination: {
        total: Math.ceil(total / Number(limit)),
        page: Number(page),
        limit: Number(limit),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching procurements:', error);
    res.status(500).json({ error: 'Failed to fetch procurements' });
  }
});

// Get procurement by ID
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const procurement = await db.collection('procurements').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    res.json({
      procurement: {
        ...procurement,
        id: procurement._id.toString(),
        _id: undefined
      }
    });
  } catch (error) {
    console.error('Error fetching procurement:', error);
    res.status(500).json({ error: 'Failed to fetch procurement' });
  }
});

// Create procurement - All authenticated users can create
router.post('/', [
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('category').optional().trim(),
  body('description').optional().trim(),
  body('budget').optional().isNumeric().withMessage('Budget must be a number')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const procurementData = {
      ...req.body,
      status: req.body.status || 'Open',
      isPublic: req.body.isPublic !== undefined ? req.body.isPublic : true,
      documents: req.body.documents || [],
      createdBy: req.user.id,
      assignedTo: req.body.assignedTo || null,
      createdByName: req.user.fullName,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('procurements').insertOne(procurementData);

    // Clear procurements cache after creation
    clearCache('procurements');

    res.status(201).json({
      message: 'Procurement created successfully',
      procurementId: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating procurement:', error);
    res.status(500).json({ error: 'Failed to create procurement' });
  }
});

// Update procurement (GridFS for documents)
// All authenticated users can update their own documents
// Only Administrators can approve/publish
router.put('/:id', authenticate, documentsUpload, async (req, res) => {
  try {
    const db = getDB();
    
    // Check ownership - users can only update their own documents unless admin
    const existingProcurement = await db.collection('procurements').findOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (!existingProcurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }
    
    // Check document access (admin, owner, supervisor, or staff of owner)
    const { isAdmin, hasAccess } = await checkDocumentAccess(db, existingProcurement, req.user);
    
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied. You can only update your own documents or documents of your supervisor/staff.' });
    }
    
    // Check if trying to approve/publish without admin rights
    if (req.body.status === 'Approved' || req.body.isPublic === 'true') {
      if (!isAdmin) {
        return res.status(403).json({ error: 'Access denied. Only Administrators can approve or publish documents.' });
      }
    }
    
    const updateData = {
      ...req.body,
      updatedAt: new Date()
    };

    // Handle uploaded files (GridFS)
    if (req.files && req.files.length > 0) {
      const newDocuments = req.files.map(file => ({
        name: file.originalname,
        fileId: file.id.toString(),
        url: `/api/file?id=${file.id}`,
        filename: file.filename
      }));
      
      // Merge with existing documents or create new array
      updateData.$push = { documents: { $each: newDocuments } };
      delete updateData.documents;
    }

    // Remove fields that shouldn't be updated
    delete updateData._id;
    delete updateData.id;
    delete updateData.createdBy;
    delete updateData.createdAt;

    let result;
    if (updateData.$push) {
      const pushData = updateData.$push;
      delete updateData.$push;
      result = await db.collection('procurements').updateOne(
        { _id: new ObjectId(req.params.id) },
        { 
          $set: updateData,
          $push: pushData
        }
      );
    } else {
      result = await db.collection('procurements').updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: updateData }
      );
    }

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    // Clear procurements cache after update
    clearCache('procurements');

    res.json({ message: 'Procurement updated successfully' });
  } catch (error) {
    console.error('Error updating procurement:', error);
    res.status(500).json({ error: 'Failed to update procurement' });
  }
});

// Delete procurement - All authenticated users can delete their own documents
router.delete('/:id', async (req, res) => {
  try {
    const db = getDB();
    
    // Check ownership
    const existingProcurement = await db.collection('procurements').findOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (!existingProcurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }
    
    // Check document access (admin, owner, supervisor, or staff of owner)
    const { hasAccess } = await checkDocumentAccess(db, existingProcurement, req.user);
    
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied. You can only delete your own documents or documents of your supervisor/staff.' });
    }
    
    const result = await db.collection('procurements').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    // Clear procurements cache after deletion
    clearCache('procurements');

    res.json({ message: 'Procurement deleted successfully' });
  } catch (error) {
    console.error('Error deleting procurement:', error);
    res.status(500).json({ error: 'Failed to delete procurement' });
  }
});

// Remove a specific document from procurement (GridFS)
router.delete('/:id/documents/:fileId', async (req, res) => {
  try {
    const db = getDB();
    const { id, fileId } = req.params;

    // First find the procurement to check ownership
    const procurement = await db.collection('procurements').findOne(
      { _id: new ObjectId(id) },
      { projection: { documents: 1, createdBy: 1 } }
    );

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }
    
    // Find the document with matching fileId
    const document = procurement.documents?.find(doc => doc.fileId === fileId);

    const result = await db.collection('procurements').updateOne(
      { _id: new ObjectId(id) },
      { 
        $pull: { documents: { fileId: fileId } },
        $set: { updatedAt: new Date() }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    // Try to delete the file from GridFS
    try {
      if (fileId && ObjectId.isValid(fileId)) {
        await deleteFileById(fileId);
      }
    } catch (fileError) {
      console.warn('Could not delete file from GridFS:', fileError);
    }

    res.json({ message: 'Document removed successfully' });
  } catch (error) {
    console.error('Error removing document:', error);
    res.status(500).json({ error: 'Failed to remove document' });
  }
});
// Get all bids for a procurement (authenticated users only)
router.get('/:id/bids', async (req, res) => {
  try {
    const db = getDB();
    const procurement = await db.collection('procurements').findOne(
      { _id: new ObjectId(req.params.id) },
      { projection: { bids: 1, title: 1, status: 1 } }
    );

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    // Check document access (admin, owner, supervisor, or staff of owner)
    const { hasAccess } = await checkDocumentAccess(db, procurement, req.user);

    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({ bids: procurement.bids || [] });
  } catch (error) {
    console.error('Error fetching bids:', error);
    res.status(500).json({ error: 'Failed to fetch bids' });
  }
});

// Update bid status (award or reject)
router.put('/:id/bids/:bidId', async (req, res) => {
  try {
    const db = getDB();
    const { id, bidId } = req.params;
    const { status, notes } = req.body;

    // Validate status
    if (!['Accepted', 'Rejected', 'Pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    // Check user permissions
    const procurement = await db.collection('procurements').findOne(
      { _id: new ObjectId(id) },
      { projection: { createdBy: 1, status: 1 } }
    );

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    // Check document access (admin, owner, supervisor, or staff of owner)
    const { hasAccess } = await checkDocumentAccess(db, procurement, req.user);

    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Update bid status
    const result = await db.collection('procurements').updateOne(
      {
        _id: new ObjectId(id),
        'bids.id': bidId
      },
      {
        $set: {
          'bids.$.status': status,
          'bids.$.reviewedAt': new Date(),
          'bids.$.reviewNotes': notes || '',
          updatedAt: new Date()
        }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Bid not found' });
    }

    // If accepting a bid, update procurement status to Awarded
    if (status === 'Accepted') {
      const bid = await db.collection('procurements').findOne(
        { _id: new ObjectId(id), 'bids.id': bidId },
        { projection: { bids: { $elemMatch: { id: bidId } } } }
      );

      if (bid && bid.bids && bid.bids[0]) {
        await db.collection('procurements').updateOne(
          { _id: new ObjectId(id) },
          {
            $set: {
              status: 'Awarded',
              winningBidder: bid.bids[0].companyName,
              winningAmount: bid.bids[0].bidAmount,
              winningBidId: bidId,
              awardedAt: new Date(),
              updatedAt: new Date()
            }
          }
        );
      }
    }

    res.json({ message: 'Bid status updated successfully' });
  } catch (error) {
    console.error('Error updating bid:', error);
    res.status(500).json({ error: 'Failed to update bid' });
  }
});

// Add co-author to procurement
router.post('/:id/co-authors', async (req, res) => {
  try {
    const db = getDB();
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    const procurement = await db.collection('procurements').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    const { isOwner, isAdmin } = await checkDocumentAccess(db, procurement, req.user);
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Only the owner or admin can add co-authors' });
    }

    const userToAdd = await db.collection('users').findOne(
      { _id: new ObjectId(userId) },
      { projection: { fullName: 1, role: 1 } }
    );

    if (!userToAdd) {
      return res.status(404).json({ error: 'User not found' });
    }

    const result = await db.collection('procurements').updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $addToSet: { coAuthors: userId },
        $set: { updatedAt: new Date() }
      }
    );

    res.json({
      message: 'Co-author added successfully',
      coAuthor: {
        id: userId,
        fullName: userToAdd.fullName,
        role: userToAdd.role
      }
    });
  } catch (error) {
    console.error('Error adding co-author:', error);
    res.status(500).json({ error: 'Failed to add co-author' });
  }
});

// Remove co-author from procurement
router.delete('/:id/co-authors/:userId', async (req, res) => {
  try {
    const db = getDB();

    const procurement = await db.collection('procurements').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    const { isOwner, isAdmin } = await checkDocumentAccess(db, procurement, req.user);
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Only the owner or admin can remove co-authors' });
    }

    const result = await db.collection('procurements').updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $pull: { coAuthors: req.params.userId },
        $set: { updatedAt: new Date() }
      }
    );

    res.json({ message: 'Co-author removed successfully' });
  } catch (error) {
    console.error('Error removing co-author:', error);
    res.status(500).json({ error: 'Failed to remove co-author' });
  }
});

// Get co-authors for a procurement
router.get('/:id/co-authors', async (req, res) => {
  try {
    const db = getDB();

    const procurement = await db.collection('procurements').findOne(
      { _id: new ObjectId(req.params.id) },
      { projection: { coAuthors: 1, createdBy: 1 } }
    );

    if (!procurement) {
      return res.status(404).json({ error: 'Procurement not found' });
    }

    const { hasAccess } = await checkDocumentAccess(db, procurement, req.user);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const coAuthorIds = procurement.coAuthors || [];
    if (coAuthorIds.length === 0) {
      return res.json({ coAuthors: [] });
    }

    const coAuthors = await db.collection('users')
      .find({ _id: { $in: coAuthorIds.map(id => new ObjectId(id)) } })
      .project({ fullName: 1, role: 1, email: 1 })
      .toArray();

    const transformedCoAuthors = coAuthors.map(user => ({
      id: user._id.toString(),
      fullName: user.fullName,
      role: user.role,
      email: user.email
    }));

    res.json({ coAuthors: transformedCoAuthors });
  } catch (error) {
    console.error('Error fetching co-authors:', error);
    res.status(500).json({ error: 'Failed to fetch co-authors' });
  }
});

module.exports = router;
