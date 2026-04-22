const express = require('express');
const bcrypt = require('bcrypt');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');
const { generateToken, authenticate } = require('../middleware/auth');

const router = express.Router();

// Login route
router.post('/login', [
  body('username').trim().notEmpty().withMessage('Username is required'),
  body('password').notEmpty().withMessage('Password is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { username, password } = req.body;
    const db = getDB();
    let user = null;
    let isEnvLogin = false;

    // Check .env credentials first (for sysadmin)
    const envUsername = process.env.DEFAULT_ADMIN_USERNAME;
    const envPassword = process.env.DEFAULT_ADMIN_PASSWORD;
    
    if (username.toLowerCase() === envUsername?.toLowerCase() && password === envPassword) {
      // Create or get sysadmin user in database
      user = await db.collection('users').findOne({ 
        username: username.toLowerCase()
      });
      
      if (!user) {
        // Create sysadmin in database if not exists
        const hashedPassword = await bcrypt.hash(password, 10);
        const result = await db.collection('users').insertOne({
          username: envUsername.toLowerCase(),
          password: hashedPassword,
          fullName: 'System Administrator',
          email: process.env.DEFAULT_ADMIN_EMAIL || 'admin@sbbf.gov.ph',
          role: 'System Administrator',
          permissions: ['all'],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        user = await db.collection('users').findOne({ _id: result.insertedId });
      }
      isEnvLogin = true;
    } else {
      // Find user by username in database
      user = await db.collection('users').findOne({ 
        username: username.toLowerCase(),
        isActive: true
      });

      if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Verify password
      const isValidPassword = await bcrypt.compare(password, user.password);
      if (!isValidPassword) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    }

    // Generate token
    const token = generateToken(user);

    // Update last login
    await db.collection('users').updateOne(
      { _id: user._id },
      { $set: { lastLogin: new Date() } }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user._id.toString(),
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        permissions: user.permissions || [],
        profileImage: user.profileImage
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Get current user
router.get('/me', authenticate, async (req, res) => {
  try {
    res.json({ user: req.user });
  } catch (error) {
    console.error('Get current user error:', error);
    res.status(500).json({ error: 'Failed to get user information' });
  }
});

// Initialize default admin (should be called once during setup)
router.post('/init', async (req, res) => {
  try {
    const db = getDB();
    
    // Check if any admin exists
    const adminExists = await db.collection('users').findOne({ 
      role: 'System Administrator' 
    });

    if (adminExists) {
      return res.status(400).json({ 
        error: 'System Administrator already exists',
        message: 'Initialization can only be performed once'
      });
    }

    // Create default admin from environment variables
    const defaultUsername = process.env.DEFAULT_ADMIN_USERNAME || 'sysadmin';
    const defaultPassword = process.env.DEFAULT_ADMIN_PASSWORD || 'sys@dmin2026';
    const defaultEmail = process.env.DEFAULT_ADMIN_EMAIL || 'admin@sbbf.gov.ph';
    
    const hashedPassword = await bcrypt.hash(defaultPassword, 10);
    
    const result = await db.collection('users').insertOne({
      username: defaultUsername,
      password: hashedPassword,
      fullName: 'System Administrator',
      email: defaultEmail,
      role: 'System Administrator',
      permissions: ['all'],
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    res.status(201).json({
      message: 'Default System Administrator created successfully',
      credentials: {
        username: defaultUsername,
        password: defaultPassword
      },
      note: 'Please change the default password after first login'
    });
  } catch (error) {
    console.error('Initialization error:', error);
    res.status(500).json({ error: 'Failed to initialize admin user' });
  }
});

// Logout (client-side token removal)
router.post('/logout', authenticate, async (req, res) => {
  res.json({ message: 'Logout successful' });
});

module.exports = router;
