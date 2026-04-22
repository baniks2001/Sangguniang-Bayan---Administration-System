const express = require('express');
const { body, validationResult } = require('express-validator');
const { getDB, getBucket } = require('../config/database');
const { ObjectId } = require('mongodb');
const { authenticate, authorize } = require('../middleware/auth');
const { Readable } = require('stream');
const multer = require('multer');
const { upload, deleteFileById } = require('../middleware/upload');

const router = express.Router();

// Use GridFS upload for images
const imageUpload = upload.single('image');

router.use(authenticate);

// Helper function to extract and store base64 images in GridFS
async function processTemplateImages(elements) {
  const bucket = getBucket('templateImages');
  const processedElements = [];

  for (const element of elements || []) {
    // Skip if already stored in GridFS (has gridfsId)
    // Strip any base64 data and restore GridFS reference
    if (element.type === 'image' && element.gridfsId) {
      // Extract the gridfsId from the imageUrl or use the existing one
      let gridfsRef = element.gridfsId;
      
      // If imageUrl is a full API URL, extract the ID from the end
      if (element.imageUrl && element.imageUrl.includes('/')) {
        const urlParts = element.imageUrl.split('/');
        const lastPart = urlParts[urlParts.length - 1];
        if (lastPart && lastPart !== 'image') {
          gridfsRef = lastPart;
        }
      }
      
      processedElements.push({
        ...element,
        imageUrl: `gridfs://${gridfsRef}`
      });
      continue;
    }
    
    if (element.type === 'image' && element.imageUrl && element.imageUrl.startsWith('data:image')) {
      // Extract base64 data
      const matches = element.imageUrl.match(/^data:image\/([a-zA-Z]+);base64,(.+)$/);
      if (matches) {
        const extension = matches[1];
        const base64Data = matches[2];
        const buffer = Buffer.from(base64Data, 'base64');

        // Generate unique filename
        const filename = `template_img_${Date.now()}_${Math.random().toString(36).substring(7)}.${extension}`;

        try {
          // Upload to GridFS
          const uploadStream = bucket.openUploadStream(filename, {
            contentType: `image/${extension}`,
            metadata: { uploadedAt: new Date() }
          });

          const readableStream = Readable.from(buffer);
          await new Promise((resolve, reject) => {
            readableStream.pipe(uploadStream)
              .on('error', reject)
              .on('finish', resolve);
          });

          // Replace imageUrl with GridFS reference
          processedElements.push({
            ...element,
            imageUrl: `gridfs://${filename}`,
            gridfsId: uploadStream.id.toString()
          });
        } catch (uploadError) {
          console.error('Failed to upload image to GridFS:', uploadError);
          // Keep original element if upload fails
          processedElements.push(element);
        }
        continue;
      }
    }
    processedElements.push(element);
  }

  return processedElements;
}

// Helper function to reconstruct images from GridFS
async function reconstructTemplateImages(elements) {
  const bucket = getBucket('templateImages');
  const reconstructedElements = [];

  for (const element of elements || []) {
    if (element.type === 'image' && element.gridfsId) {
      try {
        const chunks = [];
        const downloadStream = bucket.openDownloadStream(new ObjectId(element.gridfsId));
        
        await new Promise((resolve, reject) => {
          downloadStream
            .on('data', chunk => chunks.push(chunk))
            .on('error', reject)
            .on('end', resolve);
        });

        const buffer = Buffer.concat(chunks);
        const base64 = buffer.toString('base64');
        const extension = element.imageUrl.split('.').pop() || 'png';
        
        reconstructedElements.push({
          ...element,
          imageUrl: `data:image/${extension};base64,${base64}`
        });
        continue;
      } catch (err) {
        console.error('Error reconstructing image:', err);
        // Keep the element as-is if reconstruction fails
      }
    }
    reconstructedElements.push(element);
  }

  return reconstructedElements;
}

// Get all templates
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const { category, search } = req.query;

    let query = {};
    if (category) query.category = category;
    if (search) {
      query.$or = [
        { templateName: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }

    const templates = await db.collection('templates')
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    const transformedTemplates = templates.map(template => ({
      ...template,
      id: template._id.toString(),
      _id: undefined
    }));

    res.json({ templates: transformedTemplates });
  } catch (error) {
    console.error('Error fetching templates:', error);
    res.status(500).json({ error: 'Failed to fetch templates' });
  }
});

// Get template by ID
router.get('/:id', async (req, res) => {
  try {
    const db = getDB();
    const template = await db.collection('templates').findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!template) {
      return res.status(404).json({ error: 'Template not found' });
    }

    // Reconstruct images from GridFS
    if (template.elements) {
      template.elements = await reconstructTemplateImages(template.elements);
    }

    res.json({
      template: {
        ...template,
        id: template._id.toString(),
        _id: undefined
      }
    });
  } catch (error) {
    console.error('Error fetching template:', error);
    res.status(500).json({ error: 'Failed to fetch template' });
  }
});

// Create template
router.post('/', [
  authorize('System Administrator', 'Administrator', 'Legislative Staff'),
  body('templateName').trim().notEmpty().withMessage('Template name is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    
    // Process images and store in GridFS
    let elements = req.body.elements || [];
    elements = await processTemplateImages(elements);

    const templateData = {
      templateName: req.body.templateName,
      type: req.body.type,
      content: req.body.content || '',
      elements,
      pageSize: req.body.pageSize || 'letter',
      pageOrientation: req.body.pageOrientation || 'portrait',
      pageMargins: req.body.pageMargins || { top: 72, bottom: 72, left: 72, right: 72 },
      createdBy: req.user.id,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('templates').insertOne(templateData);

    res.status(201).json({
      message: 'Template created successfully',
      templateId: result.insertedId.toString()
    });
  } catch (error) {
    console.error('Error creating template:', error);
    res.status(500).json({ error: 'Failed to create template' });
  }
});

// Update template
router.put('/:id', [
  authorize('System Administrator', 'Administrator', 'Legislative Staff'),
  body('templateName').trim().notEmpty().withMessage('Template name is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const db = getDB();
    
    console.log('Updating template:', req.params.id, 'with data:', JSON.stringify(req.body, null, 2));
    
    // Process images and store in GridFS
    let elements = req.body.elements || [];
    try {
      elements = await processTemplateImages(elements);
    } catch (imgError) {
      console.error('Error processing template images:', imgError);
      // Continue with update even if image processing fails
    }

    const updateData = {
      templateName: req.body.templateName,
      type: req.body.type,
      content: req.body.content || '',
      elements,
      pageSize: req.body.pageSize || 'letter',
      pageOrientation: req.body.pageOrientation || 'portrait',
      pageMargins: req.body.pageMargins || { top: 72, bottom: 72, left: 72, right: 72 },
      updatedAt: new Date()
    };

    const result = await db.collection('templates').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updateData }
    );

    console.log('Update result:', result);

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Template not found' });
    }

    res.json({ 
      message: 'Template updated successfully',
      modifiedCount: result.modifiedCount
    });
  } catch (error) {
    console.error('Error updating template:', error);
    res.status(500).json({ error: 'Failed to update template', details: error.message });
  }
});

// Delete template
router.delete('/:id', authorize('System Administrator', 'Administrator'), async (req, res) => {
  try {
    const db = getDB();
    const bucket = getBucket('templateImages');
    
    // Get template to find associated images
    const template = await db.collection('templates').findOne({
      _id: new ObjectId(req.params.id)
    });

    // Delete associated GridFS images
    if (template && template.elements) {
      for (const element of template.elements) {
        if (element.gridfsId) {
          try {
            await bucket.delete(new ObjectId(element.gridfsId));
          } catch (err) {
            console.error('Error deleting GridFS image:', err);
          }
        }
      }
    }

    const result = await db.collection('templates').deleteOne({
      _id: new ObjectId(req.params.id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Template not found' });
    }

    res.json({ message: 'Template deleted successfully' });
  } catch (error) {
    console.error('Error deleting template:', error);
    res.status(500).json({ error: 'Failed to delete template' });
  }
});

// Upload image for template (stores in templateImages bucket)
router.post('/upload-image', authenticate, async (req, res) => {
  try {
    console.log('Upload image request received:', req.headers['content-type']);
    const bucket = getBucket('templateImages');
    const { Readable } = require('stream');
    
    // Use multer memory storage - no file size limit
    const storage = multer.memoryStorage();
    const multerUpload = multer({ 
      storage
      // No file size limit
    }).single('image');
    
    multerUpload(req, res, async (err) => {
      if (err) {
        console.error('Multer upload error:', err);
        return res.status(400).json({ error: 'Upload failed', details: err.message });
      }
      
      if (!req.file) {
        return res.status(400).json({ error: 'No image file uploaded' });
      }
      
      console.log('File received:', req.file.originalname, 'Size:', req.file.size);
      
      try {
        // Generate unique filename
        const filename = `template_img_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        
        // Upload to GridFS
        const uploadStream = bucket.openUploadStream(filename, {
          contentType: req.file.mimetype,
          metadata: {
            originalName: req.file.originalname,
            uploadedBy: req.user?.id,
            uploadedAt: new Date()
          }
        });
        
        const readableStream = Readable.from(req.file.buffer);
        await new Promise((resolve, reject) => {
          readableStream.pipe(uploadStream)
            .on('error', reject)
            .on('finish', resolve);
        });
        
        res.json({
          message: 'Image uploaded successfully',
          imageUrl: `gridfs://${filename}`,
          gridfsId: uploadStream.id.toString(),
          filename: filename
        });
      } catch (uploadErr) {
        console.error('Error uploading to GridFS:', uploadErr);
        res.status(500).json({ error: 'Failed to upload image', details: uploadErr.message });
      }
    });
  } catch (error) {
    console.error('Error uploading template image:', error);
    res.status(500).json({ error: 'Failed to upload image', details: error.message });
  }
});

module.exports = router;
