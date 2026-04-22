const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB, getBucket } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');
const path = require('path');
const fs = require('fs');

const router = express.Router();

// Valid status values for job applications
const VALID_STATUSES = ['New Applicant', 'Pending', 'In Process', 'Rejected', 'Accepted'];

// Helper function to get all file attachments from an application
function getApplicationFiles(application) {
  const files = [];
  
  if (application.resumeUrl) {
    files.push({ name: 'Resume/CV', url: application.resumeUrl, type: 'resume' });
  }
  
  if (application.governmentIdUrl) {
    files.push({ name: 'Government ID', url: application.governmentIdUrl, type: 'governmentId' });
  }
  
  if (application.diplomaUrl) {
    files.push({ name: 'Diploma', url: application.diplomaUrl, type: 'diploma' });
  }
  
  if (application.transcriptUrl) {
    files.push({ name: 'Transcript of Records', url: application.transcriptUrl, type: 'transcript' });
  }
  
  if (application.nbiClearanceUrl) {
    files.push({ name: 'NBI Clearance', url: application.nbiClearanceUrl, type: 'nbiClearance' });
  }
  
  if (application.policeClearanceUrl) {
    files.push({ name: 'Police Clearance', url: application.policeClearanceUrl, type: 'policeClearance' });
  }
  
  if (application.barangayClearanceUrl) {
    files.push({ name: 'Barangay Clearance', url: application.barangayClearanceUrl, type: 'barangayClearance' });
  }
  
  if (application.medicalCertificateUrl) {
    files.push({ name: 'Medical Certificate', url: application.medicalCertificateUrl, type: 'medicalCertificate' });
  }
  
  // Certificates
  if (application.certificateUrls && application.certificateUrls.length > 0) {
    application.certificateUrls.forEach((url, index) => {
      files.push({ name: `Certificate ${index + 1}`, url, type: 'certificate', index });
    });
  }
  
  // Other documents
  if (application.otherDocumentUrls && application.otherDocumentUrls.length > 0) {
    application.otherDocumentUrls.forEach((url, index) => {
      files.push({ name: `Other Document ${index + 1}`, url, type: 'other', index });
    });
  }
  
  return files;
}

router.use(authenticate);

// Get all applications
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { status, vacancyId, search, page = 1, limit = 10 } = req.query;

    let query = {};
    if (status) query.status = status;
    if (vacancyId) query.vacancyId = vacancyId;
    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [applications, total] = await Promise.all([
      db.collection('applications')
        .find(query)
        .sort({ submittedAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .toArray(),
      db.collection('applications').countDocuments(query)
    ]);

    const transformedApplications = applications.map(app => ({
      ...app,
      id: app._id.toString(),
      _id: undefined
    }));

    res.json({
      applications: transformedApplications,
      pagination: {
        current: Number(page),
        total: Math.ceil(total / Number(limit)),
        totalItems: total
      }
    });
  } catch (error) {
    console.error('Error fetching applications:', error);
    res.status(500).json({ error: 'Failed to fetch applications' });
  }
});

// Get application by ID
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const application = await db.collection('applications').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    res.json({
      application: {
        ...application,
        id: application._id.toString(),
        _id: undefined
      }
    });
  } catch (error) {
    console.error('Error fetching application:', error);
    res.status(500).json({ error: 'Failed to fetch application' });
  }
});

// Update application status with new workflow
router.put('/:id/status', [
  body('status').isIn(VALID_STATUSES).withMessage('Invalid status. Must be one of: ' + VALID_STATUSES.join(', ')),
  body('notes').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { status, notes } = req.body;
    const db = getDB();
    
    // Get current application to check status history
    const currentApp = await db.collection('applications').findOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (!currentApp) {
      return res.status(404).json({ error: 'Application not found' });
    }

    // Build status history entry
    const statusEntry = {
      status,
      date: new Date(),
      notes: notes || '',
      updatedBy: req.user.id,
      updatedByName: req.user.fullName || req.user.username
    };

    const result = await db.collection('applications').updateOne(
      { _id: new ObjectId(req.params.id) },
      { 
        $set: { 
          status, 
          notes: notes || currentApp.notes || '',
          updatedAt: new Date()
        },
        $push: {
          statusHistory: statusEntry
        }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Application not found' });
    }

    res.json({ 
      message: 'Application status updated successfully',
      newStatus: status,
      statusHistory: [...(currentApp.statusHistory || []), statusEntry]
    });
  } catch (error) {
    console.error('Error updating application:', error);
    res.status(500).json({ error: 'Failed to update application' });
  }
});

// Download application file
router.get('/:id/download/:fileType', async (req, res) => {
  try {
    const db = getDB();
    const { id, fileType } = req.params;
    const { index } = req.query; // For certificates/other docs array

    const application = await db.collection('applications').findOne({
      _id: new ObjectId(id)
    });

    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    let fileUrl = '';
    let fileName = '';

    // Determine file URL based on type
    switch (fileType) {
      case 'resume':
        fileUrl = application.resumeUrl;
        fileName = `${application.fullName}_Resume.pdf`;
        break;
      case 'governmentId':
        fileUrl = application.governmentIdUrl;
        fileName = `${application.fullName}_GovernmentID.pdf`;
        break;
      case 'diploma':
        fileUrl = application.diplomaUrl;
        fileName = `${application.fullName}_Diploma.pdf`;
        break;
      case 'transcript':
        fileUrl = application.transcriptUrl;
        fileName = `${application.fullName}_Transcript.pdf`;
        break;
      case 'nbiClearance':
        fileUrl = application.nbiClearanceUrl;
        fileName = `${application.fullName}_NBIClearance.pdf`;
        break;
      case 'policeClearance':
        fileUrl = application.policeClearanceUrl;
        fileName = `${application.fullName}_PoliceClearance.pdf`;
        break;
      case 'barangayClearance':
        fileUrl = application.barangayClearanceUrl;
        fileName = `${application.fullName}_BarangayClearance.pdf`;
        break;
      case 'medicalCertificate':
        fileUrl = application.medicalCertificateUrl;
        fileName = `${application.fullName}_MedicalCertificate.pdf`;
        break;
      case 'certificate':
        if (application.certificateUrls && application.certificateUrls[index]) {
          fileUrl = application.certificateUrls[index];
          fileName = `${application.fullName}_Certificate_${parseInt(index) + 1}.pdf`;
        }
        break;
      case 'other':
        if (application.otherDocumentUrls && application.otherDocumentUrls[index]) {
          fileUrl = application.otherDocumentUrls[index];
          fileName = `${application.fullName}_Other_${parseInt(index) + 1}.pdf`;
        }
        break;
    }

    if (!fileUrl) {
      return res.status(404).json({ error: 'File not found for this application' });
    }

    // Check if file is in GridFS or local filesystem
    if (fileUrl.startsWith('/api/file?id=')) {
      // GridFS file - redirect to file endpoint
      const fileId = fileUrl.split('id=')[1];
      return res.redirect(`/api/file?id=${fileId}&download=true&filename=${encodeURIComponent(fileName)}`);
    } else if (fileUrl.startsWith('/uploads/')) {
      // Local file
      const filePath = path.join(__dirname, '..', fileUrl);
      
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'File not found on server' });
      }

      // Set download headers
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Content-Type', 'application/pdf');
      
      const fileStream = fs.createReadStream(filePath);
      fileStream.pipe(res);
    } else {
      // External URL - redirect
      return res.redirect(fileUrl);
    }
  } catch (error) {
    console.error('Error downloading file:', error);
    res.status(500).json({ error: 'Failed to download file' });
  }
});

// Get all files for an application
router.get('/:id/files', async (req, res) => {
  try {
    const db = getDB();
    const application = await db.collection('applications').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const files = getApplicationFiles(application);

    res.json({
      applicationId: req.params.id,
      applicantName: application.fullName,
      files: files
    });
  } catch (error) {
    console.error('Error fetching files:', error);
    res.status(500).json({ error: 'Failed to fetch files' });
  }
});

// Delete application
router.delete('/:id', authorize('System Administrator', 'Administrator'), async (req, res) => {
  try {
    const db = getDB();
    const result = await db.collection('applications').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Application not found' });
    }

    res.json({ message: 'Application deleted successfully' });
  } catch (error) {
    console.error('Error deleting application:', error);
    res.status(500).json({ error: 'Failed to delete application' });
  }
});

// Get application statistics with new status workflow
router.get('/stats/overview', async (req, res) => {
  try {
    const db = getDB();
    
    // Initialize all statuses with 0
    const statusCounts = {
      'New Applicant': 0,
      'Pending': 0,
      'In Process': 0,
      'Rejected': 0,
      'Accepted': 0
    };
    
    const stats = await db.collection('applications').aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]).toArray();

    // Merge with defaults
    stats.forEach(stat => {
      if (stat._id && statusCounts.hasOwnProperty(stat._id)) {
        statusCounts[stat._id] = stat.count;
      }
    });

    const total = await db.collection('applications').countDocuments();
    
    // Get recent applications count (last 7 days)
    const lastWeek = new Date();
    lastWeek.setDate(lastWeek.getDate() - 7);
    
    const recentCount = await db.collection('applications').countDocuments({
      submittedAt: { $gte: lastWeek }
    });

    res.json({
      total,
      recent: recentCount,
      byStatus: statusCounts
    });
  } catch (error) {
    console.error('Error fetching application stats:', error);
    res.status(500).json({ error: 'Failed to fetch application statistics' });
  }
});

// Bulk update status (for processing multiple applications)
router.post('/bulk/status', [
  body('ids').isArray().withMessage('ids must be an array'),
  body('status').isIn(VALID_STATUSES).withMessage('Invalid status'),
  body('notes').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { ids, status, notes } = req.body;
    const db = getDB();
    
    const objectIds = ids.map(id => new ObjectId(id));
    const statusEntry = {
      status,
      date: new Date(),
      notes: notes || 'Bulk status update',
      updatedBy: req.user.id,
      updatedByName: req.user.fullName || req.user.username
    };

    const result = await db.collection('applications').updateMany(
      { _id: { $in: objectIds } },
      {
        $set: {
          status,
          updatedAt: new Date()
        },
        $push: {
          statusHistory: statusEntry
        }
      }
    );

    res.json({
      message: 'Bulk status update completed',
      modifiedCount: result.modifiedCount,
      status
    });
  } catch (error) {
    console.error('Error in bulk update:', error);
    res.status(500).json({ error: 'Failed to update applications' });
  }
});

module.exports = router;
