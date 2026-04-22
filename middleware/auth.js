const jwt = require('jsonwebtoken');
const { getDB } = require('../config/database');
const { ObjectId } = require('mongodb');

const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_jwt_key';

// Generate JWT token
const generateToken = (user) => {
  return jwt.sign(
    { 
      userId: user._id.toString(),
      username: user.username,
      role: user.role,
      permissions: user.permissions || []
    },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
};

// Verify JWT token
const verifyToken = (token) => {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
};

// Authentication middleware
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Access denied. No token provided.' });
    }

    const token = authHeader.substring(7);
    const decoded = verifyToken(token);

    if (!decoded) {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }

    // Verify user still exists in database
    const db = getDB();
    const user = await db.collection('users').findOne({ 
      _id: new ObjectId(decoded.userId),
      isActive: true
    });

    if (!user) {
      return res.status(401).json({ error: 'User not found or deactivated.' });
    }

    req.user = {
      id: user._id.toString(),
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      permissions: user.permissions || [],
      profileImage: user.profileImage
    };

    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({ error: 'Authentication failed.' });
  }
};

// Authorization middleware - check if user has required role
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    console.log('Authorize middleware - allowedRoles:', allowedRoles);
    console.log('Authorize middleware - req.user.role:', req.user?.role);
    console.log('Authorize middleware - includes check:', allowedRoles.includes(req.user?.role));
    
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: 'Access denied. Insufficient permissions.',
        required: allowedRoles,
        current: req.user.role
      });
    }

    next();
  };
};

// Check specific permission
const checkPermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const hasPermission = req.user.permissions.includes(permission) || 
                         req.user.permissions.includes('all');
    
    if (!hasPermission && !['System Administrator', 'Administrator'].includes(req.user.role)) {
      return res.status(403).json({ 
        error: 'Access denied. Missing required permission.',
        permission
      });
    }

    next();
  };
};

// Optional authentication - doesn't fail if no token
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      req.user = null;
      return next();
    }

    const token = authHeader.substring(7);
    const decoded = verifyToken(token);

    if (!decoded) {
      req.user = null;
      return next();
    }

    const db = getDB();
    const user = await db.collection('users').findOne({ 
      _id: new ObjectId(decoded.userId),
      isActive: true
    });

    if (user) {
      req.user = {
        id: user._id.toString(),
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        permissions: user.permissions || []
      };
    } else {
      req.user = null;
    }

    next();
  } catch (error) {
    req.user = null;
    next();
  }
};

module.exports = {
  generateToken,
  verifyToken,
  authenticate,
  authorize,
  checkPermission,
  optionalAuth,
  JWT_SECRET
};
