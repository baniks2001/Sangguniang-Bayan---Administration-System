const express = require('express');
const { getDB } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// Get dashboard statistics
router.get('/stats', async (req, res) => {
  try {
    const db = getDB();
    
    // Get counts for all main entities
    const [
      totalUsers,
      activeUsers,
      totalResolutions,
      publicResolutions,
      approvedResolutions,
      totalOrdinances,
      publicOrdinances,
      approvedOrdinances,
      totalVacancies,
      activeVacancies,
      pendingApplications,
      totalAnnouncements,
      activeAnnouncements,
      totalNews,
      publishedNews
    ] = await Promise.all([
      db.collection('users').countDocuments(),
      db.collection('users').countDocuments({ isActive: true }),
      db.collection('resolutions').countDocuments(),
      db.collection('resolutions').countDocuments({ isPublic: true }),
      db.collection('resolutions').countDocuments({ status: 'Approved' }),
      db.collection('ordinances').countDocuments(),
      db.collection('ordinances').countDocuments({ isPublic: true }),
      db.collection('ordinances').countDocuments({ status: 'Approved' }),
      db.collection('vacancies').countDocuments(),
      db.collection('vacancies').countDocuments({ status: 'Active' }),
      db.collection('applications').countDocuments({ status: 'Pending' }),
      db.collection('announcements').countDocuments(),
      db.collection('announcements').countDocuments({ isActive: true }),
      db.collection('news').countDocuments(),
      db.collection('news').countDocuments({ isPublished: true })
    ]);

    // Get recent activities (last 5 items from each collection)
    const recentResolutions = await db.collection('resolutions')
      .find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .project({ title: 1, status: 1, createdAt: 1 })
      .toArray();

    const recentApplications = await db.collection('applications')
      .find({})
      .sort({ submittedAt: -1 })
      .limit(5)
      .project({ fullName: 1, vacancyTitle: 1, status: 1, submittedAt: 1 })
      .toArray();

    const recentContactSubmissions = await db.collection('contacts')
      .find({ status: 'unread' })
      .sort({ createdAt: -1 })
      .limit(5)
      .project({ name: 1, subject: 1, createdAt: 1 })
      .toArray();

    res.json({
      overview: {
        users: { total: totalUsers, active: activeUsers },
        resolutions: { total: totalResolutions, public: publicResolutions, approved: approvedResolutions },
        ordinances: { total: totalOrdinances, public: publicOrdinances, approved: approvedOrdinances },
        vacancies: { total: totalVacancies, active: activeVacancies },
        applications: { pending: pendingApplications },
        announcements: { total: totalAnnouncements, active: activeAnnouncements },
        news: { total: totalNews, published: publishedNews }
      },
      recent: {
        resolutions: recentResolutions.map(r => ({ ...r, id: r._id.toString() })),
        applications: recentApplications.map(a => ({ ...a, id: a._id.toString() })),
        unreadContacts: recentContactSubmissions.length
      }
    });
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard statistics' });
  }
});

// Get chart data for dashboard
router.get('/chart-data', async (req, res) => {
  try {
    const db = getDB();
    
    // Get monthly resolution/ordinance counts for the last 6 months
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyData = await Promise.all([
      db.collection('resolutions').aggregate([
        { $match: { createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            count: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ]).toArray(),
      db.collection('ordinances').aggregate([
        { $match: { createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            count: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ]).toArray()
    ]);

    // Get application status distribution
    const applicationStatus = await db.collection('applications').aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]).toArray();

    res.json({
      monthlyResolutions: monthlyData[0],
      monthlyOrdinances: monthlyData[1],
      applicationStatus: applicationStatus.reduce((acc, curr) => {
        acc[curr._id] = curr.count;
        return acc;
      }, {})
    });
  } catch (error) {
    console.error('Error fetching chart data:', error);
    res.status(500).json({ error: 'Failed to fetch chart data' });
  }
});

module.exports = router;
