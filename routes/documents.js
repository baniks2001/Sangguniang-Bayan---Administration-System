const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');
const { upload, deleteFileById } = require('../middleware/upload');
const { clearCache } = require('../middleware/cache');
const path = require('path');
const fs = require('fs');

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

// Use GridFS upload middleware for documents
const fileUpload = upload.single('file');

// Format file size
const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// Get all documents (with filtering) - PUBLIC endpoint
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { category, search, page = 1, limit = 10 } = req.query;

    // Build query
    let query = { isPublic: true };
    
    if (category) query.category = category;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }

    // Pagination
    const skip = (Number(page) - 1) * Number(limit);

    // Fetch data
    const [documents, total] = await Promise.all([
      db.collection('documents')
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('documents').countDocuments(query)
    ]);

    // Transform
    const transformedDocs = documents.map(doc => ({
      ...doc,
      id: doc._id.toString(),
      _id: undefined
    }));

    res.json({
      documents: transformedDocs,
      pagination: {
        total: Math.ceil(total / Number(limit)),
        page: Number(page),
        limit: Number(limit),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching documents:', error);
    res.status(500).json({ error: 'Failed to fetch documents' });
  }
});

// Apply authentication to all routes below
router.use(authenticate);

// Helper function to build ownership query
const buildOwnershipQuery = async (req, db, baseQuery = {}) => {
  const user = req.user;

  // System Administrator sees everything
  if (user.role === 'System Administrator') {
    return baseQuery;
  }

  // Administrator sees:
  // 1. Documents that have pending approval requests sent to them
  // 2. Their own documents
  if (user.role === 'Administrator') {
    const pendingRequests = await db.collection('approvalRequests')
      .find({ requestedTo: user.id, status: 'Pending' })
      .project({ documentId: 1 })
      .toArray();
    const documentIds = pendingRequests.map(r => r.documentId);

    const ownershipQuery = {
      $or: [
        { _id: { $in: documentIds.map(id => new ObjectId(id)) } },
        { createdBy: user.id }
      ]
    };
    
    // Combine baseQuery with ownership query using $and
    if (Object.keys(baseQuery).length > 0) {
      return { $and: [baseQuery, ownershipQuery] };
    }
    return ownershipQuery;
  }

  // Legislative Staff sees:
  // 1. Documents assigned to them
  // 2. Their own documents
  // 3. Documents where they are co-author
  // 4. Documents created by their supervisor (assignedStaffId)
  // 5. Published/Public documents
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
      { status: { $in: ['Draft', 'Pending', 'Published', null] }, isPublic: { $ne: false } }
    ];

    // If user has a supervisor, also show documents created by supervisor
    if (supervisorId) {
      orConditions.push({ createdBy: supervisorId });
    }

    const ownershipQuery = { $or: orConditions };
    
    // Combine baseQuery with ownership query using $and
    if (Object.keys(baseQuery).length > 0) {
      return { $and: [baseQuery, ownershipQuery] };
    }
    return ownershipQuery;
  }

  // Vice Mayor and SB Member see:
  // 1. Their own documents
  // 2. Documents assigned to them
  // 3. Documents where they are co-author
  // 4. Draft/Pending/Published/Public documents (including legacy docs)
  if (user.role === 'Vice Mayor' || user.role === 'SB Member') {
    const ownershipQuery = {
      $or: [
        { createdBy: user.id },
        { assignedTo: user.id },
        { coAuthors: { $in: [user.id] } },
        { status: { $in: ['Draft', 'Pending', 'Published', null] }, isPublic: { $ne: false } }
      ]
    };
    
    // Combine baseQuery with ownership query using $and
    if (Object.keys(baseQuery).length > 0) {
      return { $and: [baseQuery, ownershipQuery] };
    }
    return ownershipQuery;
  }

  return baseQuery;
};

// Get all documents - ADMIN endpoint (with authentication)
// MUST come before /:id route to avoid being caught by parameter route
router.get('/admin/all', authenticate, async (req, res) => {
  try {
    const db = getDB();
    const { category, search, page = 1, limit = 10, includeContent } = req.query;

    // Build base query
    let baseQuery = {};
    
    if (category) baseQuery.category = category;
    if (search) {
      baseQuery.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }
    
    // Apply ownership filtering
    const query = await buildOwnershipQuery(req, db, baseQuery);
    
    console.log('Documents query:', JSON.stringify(query, null, 2));
    console.log('User:', req.user?.role, req.user?.id);

    // Pagination
    const skip = (Number(page) - 1) * Number(limit);
    
    // Projection
    const projection = includeContent === 'true' ? {} : { content: 0 };

    // Fetch data
    const [documents, total] = await Promise.all([
      db.collection('documents')
        .find(query, { projection })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('documents').countDocuments(query)
    ]);
    
    console.log(`Found ${documents.length} documents (total: ${total})`);

    // Transform
    const transformedDocs = documents.map(doc => ({
      ...doc,
      id: doc._id.toString(),
      _id: undefined
    }));

    res.json({
      documents: transformedDocs,
      pagination: {
        total: Math.ceil(total / Number(limit)),
        page: Number(page),
        limit: Number(limit),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching documents:', error);
    res.status(500).json({ error: 'Failed to fetch documents' });
  }
});

// Get single document - PUBLIC endpoint
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid document ID' });
    }

    const doc = await db.collection('documents').findOne({ 
      _id: new ObjectId(id),
      isPublic: true 
    });

    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Increment download count
    await db.collection('documents').updateOne(
      { _id: new ObjectId(id) },
      { $inc: { downloadCount: 1 } }
    );

    res.json({
      ...doc,
      id: doc._id.toString(),
      _id: undefined
    });
  } catch (error) {
    console.error('Error fetching document:', error);
    res.status(500).json({ error: 'Failed to fetch document' });
  }
});

// Create new document - All authenticated users can create
router.post('/', [
  (req, res, next) => {
    fileUpload(req, res, (err) => {
      if (err) {
        console.error('Multer error:', err.message, err.code);
        return res.status(400).json({ error: err.message, code: err.code });
      }
      next();
    });
  },
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('category').trim().notEmpty().withMessage('Category is required'),
  body('description').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('Validation errors:', errors.array());
      console.log('Request body fields:', Object.keys(req.body));
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const { title, description, category, isPublic = 'true' } = req.body;

    // Handle file upload (GridFS)
    let fileInfo = null;
    if (req.file) {
      fileInfo = {
        fileId: req.file.id.toString(),
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: formatFileSize(req.file.size),
        mimeType: req.file.mimetype
      };
    }

    const documentData = {
      title,
      description,
      category,
      fileId: fileInfo ? fileInfo.fileId : null,
      fileUrl: fileInfo ? `/api/file?id=${fileInfo.fileId}` : null,
      fileName: fileInfo ? fileInfo.originalName : null,
      fileSize: fileInfo ? fileInfo.size : null,
      downloadCount: 0,
      isPublic: isPublic === 'true',
      status: req.body.status || 'Draft',
      content: req.body.content || null,
      imageElements: req.body.imageElements ? JSON.parse(req.body.imageElements) : [],
      createdBy: req.user.id,
      assignedTo: req.body.assignedTo || null,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('documents').insertOne(documentData);

    // Clear documents cache after creation
    clearCache('documents');

    res.status(201).json({
      ...documentData,
      id: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating document:', error);
    res.status(500).json({ error: 'Failed to create document' });
  }
});

// Update document - All authenticated users can update their own documents
// Only Administrators can approve/publish
router.put('/:id', [
  (req, res, next) => {
    fileUpload(req, res, (err) => {
      if (err) {
        console.error('Multer error:', err.message, err.code);
        return res.status(400).json({ error: err.message, code: err.code });
      }
      next();
    });
  },
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('category').trim().notEmpty().withMessage('Category is required'),
  body('description').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('Validation errors:', errors.array());
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid document ID' });
    }

    const { title, description, category, isPublic = 'true' } = req.body;

    // Get existing document
    const existingDoc = await db.collection('documents').findOne({ _id: new ObjectId(id) });
    if (!existingDoc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Check document access (admin, owner, supervisor, or staff of owner)
    const { isAdmin, hasAccess } = await checkDocumentAccess(db, existingDoc, req.user);
    
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied. You can only update your own documents or documents of your supervisor/staff.' });
    }

    // Only Administrators can change status TO Published
    // Allow non-admins to edit already-published documents (just not change status)
    const isChangingToPublished = req.body.status === 'Published' && existingDoc.status !== 'Published';
    if (isChangingToPublished && !isAdmin) {
      return res.status(403).json({ error: 'Access denied. Only Administrators can publish documents.' });
    }

    const updateData = {
      title,
      description,
      category,
      isPublic: isPublic === 'true',
      updatedAt: new Date()
    };

    // Add status, content, and imageElements if provided
    if (req.body.status) {
      updateData.status = req.body.status;
    }
    if (req.body.content) {
      updateData.content = req.body.content;
    }
    if (req.body.imageElements) {
      updateData.imageElements = JSON.parse(req.body.imageElements);
    }

    // Handle file upload if new file provided (GridFS)
    if (req.file) {
      // Delete old file from GridFS
      if (existingDoc.fileId) {
        try {
          await deleteFileById(existingDoc.fileId);
        } catch (err) {
          console.warn('Could not delete old file from GridFS:', err);
        }
      }

      updateData.fileId = req.file.id.toString();
      updateData.fileUrl = `/api/file?id=${req.file.id}`;
      updateData.fileName = req.file.originalname;
      updateData.fileSize = formatFileSize(req.file.size);
    }

    await db.collection('documents').updateOne(
      { _id: new ObjectId(id) },
      { $set: updateData }
    );

    // Clear documents cache after update
    clearCache('documents');

    const updatedDoc = await db.collection('documents').findOne({ _id: new ObjectId(id) });

    res.json({
      ...updatedDoc,
      id: updatedDoc._id.toString(),
      _id: undefined
    });
  } catch (error) {
    console.error('Error updating document:', error);
    res.status(500).json({ error: 'Failed to update document' });
  }
});

// Delete document - All authenticated users can delete their own documents
router.delete('/:id', async (req, res) => {
  try {
    const db = getDB();
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid document ID' });
    }

    // Get document to delete file and check ownership
    const doc = await db.collection('documents').findOne({ _id: new ObjectId(id) });
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Check document access (admin, owner, supervisor, or staff of owner)
    const { hasAccess } = await checkDocumentAccess(db, doc, req.user);
    
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied. You can only delete your own documents or documents of your supervisor/staff.' });
    }

    // Delete file from filesystem
    if (doc.fileUrl) {
      const filePath = path.join(__dirname, '..', doc.fileUrl);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    // Delete from database
    await db.collection('documents').deleteOne({ _id: new ObjectId(id) });

    // Clear documents cache after deletion
    clearCache('documents');

    res.json({ message: 'Document deleted successfully' });
  } catch (error) {
    console.error('Error deleting document:', error);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

// Delete file only - All authenticated users can delete file from their own documents
router.delete('/:id/file', async (req, res) => {
  try {
    const db = getDB();
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid document ID' });
    }

    const doc = await db.collection('documents').findOne({ _id: new ObjectId(id) });
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Check document access (admin, owner, supervisor, or staff of owner)
    const { hasAccess } = await checkDocumentAccess(db, doc, req.user);
    
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied. You can only modify your own documents or documents of your supervisor/staff.' });
    }

    // Delete file from GridFS
    if (doc.fileId) {
      try {
        await deleteFileById(doc.fileId);
      } catch (err) {
        console.warn('Could not delete file from GridFS:', err);
      }
    }

    // Update document to remove file reference
    await db.collection('documents').updateOne(
      { _id: new ObjectId(id) },
      { $set: { fileId: null, fileUrl: null, fileName: null, fileSize: null, updatedAt: new Date() } }
    );

    res.json({ message: 'File deleted successfully' });
  } catch (error) {
    console.error('Error deleting file:', error);
    res.status(500).json({ error: 'Failed to delete file' });
  }
});

// Add co-author to document
router.post('/:id/co-authors', async (req, res) => {
  try {
    const db = getDB();
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    const document = await db.collection('documents').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const { isOwner, isAdmin } = await checkDocumentAccess(db, document, req.user);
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

    const result = await db.collection('documents').updateOne(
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

// Remove co-author from document
router.delete('/:id/co-authors/:userId', async (req, res) => {
  try {
    const db = getDB();

    const document = await db.collection('documents').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const { isOwner, isAdmin } = await checkDocumentAccess(db, document, req.user);
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Only the owner or admin can remove co-authors' });
    }

    const result = await db.collection('documents').updateOne(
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

// Get co-authors for a document
router.get('/:id/co-authors', async (req, res) => {
  try {
    const db = getDB();

    const document = await db.collection('documents').findOne(
      { _id: new ObjectId(req.params.id) },
      { projection: { coAuthors: 1, createdBy: 1 } }
    );

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const { hasAccess } = await checkDocumentAccess(db, document, req.user);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const coAuthorIds = document.coAuthors || [];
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
