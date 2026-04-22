const express = require('express');
const { body, param, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Get all approval requests for the current user
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const user = req.user;
    
    let query = {};
    
    // Legislative Staff sees requests they created
    if (user.role === 'Legislative Staff') {
      query.createdBy = user.id;
    }
    // Administrator sees requests sent to them or their assigned staff
    else if (user.role === 'Administrator' || user.role === 'System Administrator') {
      // Get the admin's assigned staff IDs
      const assignedStaff = await db.collection('users')
        .find({ assignedStaffId: user.id })
        .project({ _id: 1 })
        .toArray();
      const staffIds = assignedStaff.map(s => s._id.toString());
      
      query.$or = [
        { requestedTo: user.id },
        { createdBy: { $in: staffIds } }
      ];
    }
    // Vice Mayor and SB Member see requests sent to them
    else if (user.role === 'Vice Mayor' || user.role === 'SB Member') {
      query.requestedTo = user.id;
    }
    
    const requests = await db.collection('approvalRequests')
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();
    
    // Enrich with document and user details
    const enrichedRequests = await Promise.all(requests.map(async (request) => {
      const document = await db.collection(request.documentType).findOne(
        { _id: new ObjectId(request.documentId) },
        { projection: { title: 1, resolutionNumber: 1, ordinanceNumber: 1 } }
      );
      
      const requester = await db.collection('users').findOne(
        { _id: new ObjectId(request.createdBy) },
        { projection: { fullName: 1, role: 1 } }
      );
      
      const approver = request.requestedTo ? await db.collection('users').findOne(
        { _id: new ObjectId(request.requestedTo) },
        { projection: { fullName: 1, role: 1 } }
      ) : null;
      
      return {
        ...request,
        id: request._id.toString(),
        _id: undefined,
        documentTitle: document?.title || document?.resolutionNumber || document?.ordinanceNumber || 'Untitled',
        requesterName: requester?.fullName || 'Unknown',
        requesterRole: requester?.role || 'Unknown',
        approverName: approver?.fullName || 'Pending Assignment'
      };
    }));
    
    res.json({ requests: enrichedRequests });
  } catch (error) {
    console.error('Error fetching approval requests:', error);
    res.status(500).json({ error: 'Failed to fetch approval requests' });
  }
});

// Create approval request (Legislative Staff, Vice Mayor, and SB Member can request approvals)
router.post('/', [
  authorize('Legislative Staff', 'Vice Mayor', 'SB Member'),
  body('documentId').notEmpty().withMessage('Document ID is required'),
  body('documentType').isIn(['resolutions', 'ordinances', 'procurements', 'documents']).withMessage('Invalid document type'),
  body('requestedTo').notEmpty().withMessage('Approver ID is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    
    const db = getDB();
    const { documentId, documentType, requestedTo, notes } = req.body;
    
    // Verify the document exists and belongs to the user
    const document = await db.collection(documentType).findOne({
      _id: new ObjectId(documentId),
      createdBy: req.user.id
    });
    
    if (!document) {
      return res.status(404).json({ error: 'Document not found or not owned by you' });
    }
    
    // Check if request already exists
    const existingRequest = await db.collection('approvalRequests').findOne({
      documentId,
      documentType,
      status: { $in: ['Pending', 'Under Review'] }
    });
    
    if (existingRequest) {
      return res.status(409).json({ error: 'An approval request already exists for this document' });
    }
    
    const result = await db.collection('approvalRequests').insertOne({
      documentId,
      documentType,
      requestedTo,
      createdBy: req.user.id,
      status: 'Pending',
      notes: notes || '',
      createdAt: new Date(),
      updatedAt: new Date()
    });
    
    res.status(201).json({
      message: 'Approval request created successfully',
      requestId: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating approval request:', error);
    res.status(500).json({ error: 'Failed to create approval request' });
  }
});

// Update approval request status (Admin, Vice Mayor, SB Member)
router.put('/:id/status', [
  authorize('System Administrator', 'Administrator', 'Vice Mayor', 'SB Member'),
  param('id').isMongoId().withMessage('Invalid request ID'),
  body('status').isIn(['Pending', 'Under Review', 'Approved', 'Rejected']).withMessage('Invalid status'),
  body('adminNotes').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    
    const db = getDB();
    const { status, adminNotes } = req.body;
    
    const request = await db.collection('approvalRequests').findOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (!request) {
      return res.status(404).json({ error: 'Approval request not found' });
    }
    
    // Check if user is authorized to update this request
    const user = req.user;
    if (user.role === 'Legislative Staff') {
      return res.status(403).json({ error: 'Not authorized to update approval requests' });
    }
    
    // For non-admin users, verify they are the requested approver
    if (user.role !== 'System Administrator' && user.role !== 'Administrator') {
      if (request.requestedTo !== user.id) {
        return res.status(403).json({ error: 'Not authorized to update this request' });
      }
    }
    
    // If approving, update the document status as well
    if (status === 'Approved') {
      await db.collection(request.documentType).updateOne(
        { _id: new ObjectId(request.documentId) },
        { 
          $set: { 
            status: 'Approved',
            isPublic: true,
            approvedBy: user.id,
            approvedAt: new Date(),
            updatedAt: new Date()
          }
        }
      );
    }
    
    await db.collection('approvalRequests').updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $set: {
          status,
          adminNotes: adminNotes || '',
          updatedAt: new Date(),
          updatedBy: user.id
        }
      }
    );
    
    res.json({ message: 'Approval request updated successfully' });
  } catch (error) {
    console.error('Error updating approval request:', error);
    res.status(500).json({ error: 'Failed to update approval request' });
  }
});

// Delete approval request
router.delete('/:id', [
  param('id').isMongoId().withMessage('Invalid request ID')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    
    const db = getDB();
    const user = req.user;
    
    const request = await db.collection('approvalRequests').findOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (!request) {
      return res.status(404).json({ error: 'Approval request not found' });
    }
    
    // Only creator or admin can delete
    if (request.createdBy !== user.id && 
        user.role !== 'System Administrator' && 
        user.role !== 'Administrator') {
      return res.status(403).json({ error: 'Not authorized to delete this request' });
    }
    
    await db.collection('approvalRequests').deleteOne({
      _id: new ObjectId(req.params.id)
    });
    
    res.json({ message: 'Approval request deleted successfully' });
  } catch (error) {
    console.error('Error deleting approval request:', error);
    res.status(500).json({ error: 'Failed to delete approval request' });
  }
});

module.exports = router;
