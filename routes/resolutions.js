const express = require('express');
const { body, param, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize, checkPermission } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { clearCache } = require('../middleware/cache');
const { invalidateCache } = require('../middleware/performance');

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

// Use GridFS upload middleware for PDF files
const pdfUpload = upload.single('pdf');

// Use GridFS upload middleware for images
const imageUpload = upload.single('image');

// Get all resolutions (with filtering) - PUBLIC endpoint
// Optimized with projection for list view - excludes heavy content field
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { status, isPublic, series, search, page = 1, limit = 10, includeContent } = req.query;

    let query = {};
    if (status) query.status = status;
    if (isPublic !== undefined) query.isPublic = isPublic === 'true';
    if (series) query.series = series;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } },
        { resolutionNumber: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);
    const limitNum = Math.min(Number(limit), 50); // Cap at 50 items per page
    
    // Projection: exclude heavy content field for list view unless requested
    const projection = includeContent === 'true' ? {} : { content: 0, pdfContent: 0 };

    const [resolutions, total] = await Promise.all([
      db.collection('resolutions')
        .find(query, { projection })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray(),
      db.collection('resolutions').countDocuments(query, { limit: 10000 }) // Cap count for performance
    ]);

    const transformedResolutions = resolutions.map(res => ({
      ...res,
      id: res._id.toString(),
      _id: undefined
    }));

    res.json({
      resolutions: transformedResolutions,
      pagination: {
        total: Math.ceil(total / limitNum),
        page: Number(page),
        limit: limitNum,
        totalItems: total,
        hasMore: skip + resolutions.length < total
      }
    });
  } catch (error) {
    console.error('Error fetching resolutions:', error);
    res.status(500).json({ error: 'Failed to fetch resolutions' });
  }
});

router.use(authenticate);

// Helper function to build ownership query
const buildOwnershipQuery = async (req, db, baseQuery = {}) => {
  const user = req.user;

  // System Administrator sees everything
  if (user.role === 'System Administrator') {
    return baseQuery;
  }

  // Administrator sees only documents that have pending approval requests sent to them
  if (user.role === 'Administrator') {
    const pendingRequests = await db.collection('approvalRequests')
      .find({ requestedTo: user.id, status: 'Pending' })
      .project({ documentId: 1 })
      .toArray();
    const documentIds = pendingRequests.map(r => r.documentId);

    return {
      ...baseQuery,
      id: { $in: documentIds }
    };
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
      { status: 'Approved', isPublic: true }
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
  // 3. Approved/Public documents
  if (user.role === 'Vice Mayor' || user.role === 'SB Member') {
    return {
      ...baseQuery,
      $or: [
        { createdBy: user.id },
        { assignedTo: user.id },
        { status: 'Approved', isPublic: true }
      ]
    };
  }

  return baseQuery;
};

// Get all resolutions for authenticated users (with ownership filter)
router.get('/admin/all', async (req, res) => {
  try {
    const db = getDB();
    const { status, series, search, page = 1, limit = 10, includeContent } = req.query;
    
    let baseQuery = {};
    if (status) baseQuery.status = status;
    if (series) baseQuery.series = series;
    if (search) {
      baseQuery.$or = [
        { title: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } },
        { resolutionNumber: { $regex: search, $options: 'i' } }
      ];
    }
    
    // Apply ownership filtering
    const query = await buildOwnershipQuery(req, db, baseQuery);
    
    const skip = (Number(page) - 1) * Number(limit);
    const limitNum = Math.min(Number(limit), 50);
    
    // Projection: exclude heavy content field for list view unless requested
    const projection = includeContent === 'true' ? {} : { content: 0, pdfContent: 0 };
    
    const [resolutions, total] = await Promise.all([
      db.collection('resolutions')
        .find(query, { projection })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray(),
      db.collection('resolutions').countDocuments(query, { limit: 10000 })
    ]);
    
    const transformedResolutions = resolutions.map(res => ({
      ...res,
      id: res._id.toString(),
      _id: undefined
    }));
    
    res.json({
      resolutions: transformedResolutions,
      pagination: {
        total: Math.ceil(total / limitNum),
        page: Number(page),
        limit: limitNum,
        totalItems: total,
        hasMore: skip + resolutions.length < total
      }
    });
  } catch (error) {
    console.error('Error fetching resolutions:', error);
    res.status(500).json({ error: 'Failed to fetch resolutions' });
  }
});

// Get resolution by ID
// Uses projection for single item - optionally exclude binary content
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const { excludeContent } = req.query;
    
    // Projection for single resolution
    const projection = excludeContent === 'true' ? { pdfContent: 0 } : {};
    
    const resolution = await db.collection('resolutions').findOne(
      { _id: new ObjectId(req.params.id) },
      { projection }
    );

    if (!resolution) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

    res.json({
      resolution: {
        ...resolution,
        id: resolution._id.toString(),
        _id: undefined
      }
    });
  } catch (error) {
    console.error('Error fetching resolution:', error);
    res.status(500).json({ error: 'Failed to fetch resolution' });
  }
});

// Create resolution - All authenticated users can create
router.post('/', [
  body('series').trim().notEmpty().withMessage('Series is required'),
  body('content').trim().notEmpty().withMessage('Content is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const resolutionData = {
      ...req.body,
      status: req.body.status || 'Draft',
      isPublic: req.body.isPublic || false,
      author: req.user.fullName,
      createdBy: req.user.id,
      assignedTo: req.body.assignedTo || null,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('resolutions').insertOne(resolutionData);
    
    // Clear resolutions cache after mutation
    clearCache('resolutions');
    invalidateCache(['/api/resolutions', '/api/documents']);

    res.status(201).json({
      message: 'Resolution created successfully',
      resolutionId: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating resolution:', error);
    res.status(500).json({ error: 'Failed to create resolution' });
  }
});

// Update resolution - with file upload support for approval (GridFS)
// All authenticated users can update their own documents
// Only Administrators can approve/publish
router.put('/:id', pdfUpload, async (req, res) => {
  try {
    const db = getDB();
    
    // Check ownership - users can only update their own documents unless admin
    const existingResolution = await db.collection('resolutions').findOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (!existingResolution) {
      return res.status(404).json({ error: 'Resolution not found' });
    }
    
    // Check document access (admin, owner, supervisor, or staff of owner)
    const { isAdmin, hasAccess } = await checkDocumentAccess(db, existingResolution, req.user);
    
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied. You can only update your own documents or documents of your supervisor/staff.' });
    }
    
    // Build update data from body and file
    const updateData = {
      ...req.body,
      updatedAt: new Date()
    };

    // Only Administrators can approve/publish
    if (updateData.status === 'Approved' || updateData.isPublic === true) {
      if (!isAdmin) {
        return res.status(403).json({ error: 'Access denied. Only Administrators can approve or publish documents.' });
      }
      // If status is Approved, automatically set isPublic to true
      if (updateData.status === 'Approved') {
        updateData.isPublic = true;
      }
    }

    // If PDF file was uploaded, add fileId to the update
    if (req.file) {
      updateData.fileId = req.file.id.toString();
      // Keep pdfUrl for backward compatibility (optional)
      updateData.pdfUrl = `/api/file?id=${req.file.id}`;
    }

    // Remove fields that shouldn't be updated
    delete updateData._id;
    delete updateData.id;
    delete updateData.createdBy;
    delete updateData.createdAt;

    const result = await db.collection('resolutions').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

    // Clear resolutions cache after mutation
    clearCache('resolutions');
    invalidateCache(['/api/resolutions', '/api/documents']);

    res.json({ 
      message: 'Resolution updated successfully',
      pdfUrl: updateData.pdfUrl 
    });
  } catch (error) {
    console.error('Error updating resolution:', error);
    res.status(500).json({ error: 'Failed to update resolution' });
  }
});

// Upload image for resolution content (saved to GridFS)
router.post('/upload-image', authenticate, imageUpload, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }
    
    res.json({
      message: 'Image uploaded successfully',
      fileId: req.file.id.toString(),
      imageUrl: `/api/file?id=${req.file.id}`,
      filename: req.file.filename,
      originalName: req.file.originalname
    });
  } catch (error) {
    console.error('Error uploading image:', error);
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

// Delete resolution - All authenticated users can delete their own documents
router.delete('/:id', async (req, res) => {
  try {
    const db = getDB();
    
    // Check ownership
    const existingResolution = await db.collection('resolutions').findOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (!existingResolution) {
      return res.status(404).json({ error: 'Resolution not found' });
    }
    
    // Check document access (admin, owner, supervisor, or staff of owner)
    const { hasAccess } = await checkDocumentAccess(db, existingResolution, req.user);
    
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied. You can only delete your own documents or documents of your supervisor/staff.' });
    }
    
    const result = await db.collection('resolutions').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

    // Clear resolutions cache after mutation
    clearCache('resolutions');
    invalidateCache(['/api/resolutions', '/api/documents']);

    res.json({ message: 'Resolution deleted successfully' });
  } catch (error) {
    console.error('Error deleting resolution:', error);
    res.status(500).json({ error: 'Failed to delete resolution' });
  }
});

// Add co-author to resolution
router.post('/:id/co-authors', async (req, res) => {
  try {
    const db = getDB();
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    // Check if resolution exists
    const resolution = await db.collection('resolutions').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!resolution) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

    // Check if user has permission to add co-authors (only owner or admin)
    const { isOwner, isAdmin } = await checkDocumentAccess(db, resolution, req.user);
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Only the owner or admin can add co-authors' });
    }

    // Check if user exists
    const userToAdd = await db.collection('users').findOne(
      { _id: new ObjectId(userId) },
      { projection: { fullName: 1, role: 1 } }
    );

    if (!userToAdd) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Add co-author if not already added
    const result = await db.collection('resolutions').updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $addToSet: { coAuthors: userId },
        $set: { updatedAt: new Date() }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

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

// Remove co-author from resolution
router.delete('/:id/co-authors/:userId', async (req, res) => {
  try {
    const db = getDB();

    // Check if resolution exists
    const resolution = await db.collection('resolutions').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!resolution) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

    // Check if user has permission to remove co-authors (only owner or admin)
    const { isOwner, isAdmin } = await checkDocumentAccess(db, resolution, req.user);
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Only the owner or admin can remove co-authors' });
    }

    const result = await db.collection('resolutions').updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $pull: { coAuthors: req.params.userId },
        $set: { updatedAt: new Date() }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

    res.json({ message: 'Co-author removed successfully' });
  } catch (error) {
    console.error('Error removing co-author:', error);
    res.status(500).json({ error: 'Failed to remove co-author' });
  }
});

// Get co-authors for a resolution
router.get('/:id/co-authors', async (req, res) => {
  try {
    const db = getDB();

    const resolution = await db.collection('resolutions').findOne(
      { _id: new ObjectId(req.params.id) },
      { projection: { coAuthors: 1, createdBy: 1 } }
    );

    if (!resolution) {
      return res.status(404).json({ error: 'Resolution not found' });
    }

    // Check access
    const { hasAccess } = await checkDocumentAccess(db, resolution, req.user);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get co-author details
    const coAuthorIds = resolution.coAuthors || [];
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
