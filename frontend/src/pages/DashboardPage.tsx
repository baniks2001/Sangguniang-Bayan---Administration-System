import React, { useState, useEffect } from 'react';
import { dashboardApi } from '../services/api';
import {
  LayoutDashboard,
  Users,
  Scale,
  FileText,
  Briefcase,
  ClipboardList,
  Bell,
  Newspaper,
  TrendingUp,
  Activity,
  ArrowUpRight,
  Building2,
  Calendar
} from 'lucide-react';

interface DashboardStats {
  overview: {
    users: { total: number; active: number };
    resolutions: { total: number; public: number; approved: number };
    ordinances: { total: number; public: number; approved: number };
    vacancies: { total: number; active: number };
    applications: { pending: number };
    announcements: { total: number; active: number };
    news: { total: number; published: number };
  };
}

const DashboardPage: React.FC = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboardStats();

    // Poll for real-time updates every 60 seconds, but only when tab is visible
    let interval: NodeJS.Timeout;
    const startPolling = () => {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          loadDashboardStats();
        }
      }, 60000);
    };

    startPolling();

    // Pause/resume polling based on tab visibility
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadDashboardStats(); // Refresh immediately when tab becomes visible
        clearInterval(interval);
        startPolling();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const loadDashboardStats = async () => {
    try {
      const response = await dashboardApi.getStats();
      setStats(response);
    } catch (error) {
      console.error('Error loading dashboard stats:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="flex items-center gap-3 text-gov-gray-500">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-gov-sidebar-600 border-t-transparent"></div>
          <span className="text-sm font-medium">Loading dashboard...</span>
        </div>
      </div>
    );
  }

  const statCards = [
    {
      title: 'Total Users',
      value: stats?.overview?.users?.total || 0,
      subtitle: `${stats?.overview?.users?.active || 0} active`,
      icon: Users,
      color: 'from-gov-sidebar-600 to-gov-sidebar-800',
      lightColor: 'bg-gov-sidebar-50',
      textColor: 'text-gov-sidebar-700',
      link: '/admin/users'
    },
    {
      title: 'Resolutions',
      value: stats?.overview?.resolutions?.total || 0,
      subtitle: `${stats?.overview?.resolutions?.public || 0} public`,
      icon: Scale,
      color: 'from-blue-600 to-blue-800',
      lightColor: 'bg-blue-50',
      textColor: 'text-blue-700',
      link: '/admin/resolutions'
    },
    {
      title: 'Ordinances',
      value: stats?.overview?.ordinances?.total || 0,
      subtitle: `${stats?.overview?.ordinances?.public || 0} public`,
      icon: FileText,
      color: 'from-green-600 to-green-800',
      lightColor: 'bg-green-50',
      textColor: 'text-green-700',
      link: '/admin/ordinances'
    },
    {
      title: 'Job Vacancies',
      value: stats?.overview?.vacancies?.total || 0,
      subtitle: `${stats?.overview?.vacancies?.active || 0} active`,
      icon: Briefcase,
      color: 'from-amber-600 to-amber-800',
      lightColor: 'bg-amber-50',
      textColor: 'text-amber-700',
      link: '/admin/vacancies'
    },
    {
      title: 'Applications',
      value: stats?.overview?.applications?.pending || 0,
      subtitle: 'pending review',
      icon: ClipboardList,
      color: 'from-purple-600 to-purple-800',
      lightColor: 'bg-purple-50',
      textColor: 'text-purple-700',
      link: '/admin/applications'
    },
    {
      title: 'Announcements',
      value: stats?.overview?.announcements?.total || 0,
      subtitle: `${stats?.overview?.announcements?.active || 0} active`,
      icon: Bell,
      color: 'from-cyan-600 to-cyan-800',
      lightColor: 'bg-cyan-50',
      textColor: 'text-cyan-700',
      link: '/admin/announcements'
    },
    {
      title: 'News Articles',
      value: stats?.overview?.news?.total || 0,
      subtitle: `${stats?.overview?.news?.published || 0} published`,
      icon: Newspaper,
      color: 'from-rose-600 to-rose-800',
      lightColor: 'bg-rose-50',
      textColor: 'text-rose-700',
      link: '/admin/news'
    }
  ];

  const quickActions = [
    { label: 'New Resolution', icon: Scale, href: '/admin/resolutions', color: 'hover:bg-blue-50 hover:border-blue-200' },
    { label: 'New Ordinance', icon: FileText, href: '/admin/ordinances', color: 'hover:bg-green-50 hover:border-green-200' },
    { label: 'New Announcement', icon: Bell, href: '/admin/announcements', color: 'hover:bg-amber-50 hover:border-amber-200' },
    { label: 'New Article', icon: Newspaper, href: '/admin/news', color: 'hover:bg-rose-50 hover:border-rose-200' },
  ];

  const today = new Date().toLocaleDateString('en-US', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });

  return (
    <div className="space-y-8">
      {/* Header Section */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2 bg-gov-sidebar-100 rounded-lg">
              <Building2 className="h-6 w-6 text-gov-sidebar-700" />
            </div>
            <h1 className="text-2xl font-bold text-gov-gray-900">Dashboard</h1>
          </div>
          <p className="text-gov-gray-600 text-sm flex items-center gap-2">
            <Calendar className="h-4 w-4" />
            {today}
          </p>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <a
              key={card.title}
              href={card.link}
              className="group bg-white rounded-xl border border-gray-200 p-5 shadow-gov hover:shadow-gov-md transition-all duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-lg bg-gradient-to-br ${card.color} shadow-sm`}>
                    <Icon className="h-5 w-5 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gov-gray-600">{card.title}</p>
                    <p className="text-2xl font-bold text-gov-gray-900 mt-0.5">{card.value.toLocaleString()}</p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-gov-gray-400 group-hover:text-gov-sidebar-600 transition-colors" />
              </div>
              <div className="mt-3 pt-3 border-t border-gray-100">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${card.lightColor} ${card.textColor}`}>
                  {card.subtitle}
                </span>
              </div>
            </a>
          );
        })}
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gov-gray-900">Quick Actions</h2>
          <p className="text-sm text-gov-gray-500 mt-1">Common tasks to get started quickly</p>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <a
                  key={action.label}
                  href={action.href}
                  className={`flex flex-col items-center justify-center gap-3 p-6 rounded-xl border border-gray-200 bg-white transition-all duration-200 ${action.color} hover:shadow-gov-md hover:-translate-y-0.5`}
                >
                  <div className="p-3 rounded-lg bg-gov-gray-50">
                    <Icon className="h-6 w-6 text-gov-sidebar-600" />
                  </div>
                  <span className="text-sm font-medium text-gov-gray-700">{action.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      </div>

      {/* System Status */}
      <div className="bg-gradient-to-r from-gov-sidebar-800 to-gov-sidebar-900 rounded-xl shadow-gov-lg p-6 text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/10 rounded-xl">
              <Activity className="h-6 w-6 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-white">System Status</h3>
              <p className="text-gov-sidebar-200 text-sm">All systems are operational and running smoothly</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-4 py-2 bg-white/10 rounded-full">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500"></span>
              </span>
              <span className="text-sm font-medium text-white">Operational</span>
            </div>
            <div className="hidden sm:flex items-center gap-2 px-4 py-2 bg-white/10 rounded-full">
              <TrendingUp className="h-4 w-4 text-green-400" />
              <span className="text-sm font-medium text-white">99.9% Uptime</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
