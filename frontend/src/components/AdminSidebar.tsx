import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { authApi } from '../services/api';
import {
  LayoutDashboard,
  Users,
  Scale,
  FileText,
  Briefcase,
  ClipboardList,
  Layout,
  LogOut,
  Menu,
  X,
  FileStack,
  ShoppingCart,
  FileArchive,
  Mail,
  ChevronLeft,
  ChevronRight,
  Building2
} from 'lucide-react';

interface AdminSidebarProps {
  isCollapsed: boolean;
  setIsCollapsed: (value: boolean) => void;
}

const AdminSidebar: React.FC<AdminSidebarProps> = ({ isCollapsed, setIsCollapsed }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = authApi.getUser();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } finally {
      navigate('/login');
    }
  };

  // Role-based access control
  const menuItems = [
    { path: '/admin', icon: LayoutDashboard, label: 'Dashboard', exact: true },
    { path: '/admin/users', icon: Users, label: 'Users', roles: ['System Administrator'] },
    { path: '/admin/resolutions', icon: Scale, label: 'Resolutions', roles: ['System Administrator', 'Administrator', 'Vice Mayor', 'SB Member', 'Legislative Staff'] },
    { path: '/admin/ordinances', icon: FileText, label: 'Ordinances', roles: ['System Administrator', 'Administrator', 'Vice Mayor', 'SB Member', 'Legislative Staff'] },
    { path: '/admin/vacancies', icon: Briefcase, label: 'Vacancies', roles: ['System Administrator', 'Administrator'] },
    { path: '/admin/procurements', icon: ShoppingCart, label: 'Procurements', roles: ['System Administrator', 'Administrator', 'Vice Mayor', 'SB Member', 'Legislative Staff'] },
    { path: '/admin/documents', icon: FileArchive, label: 'Documents', roles: ['System Administrator', 'Administrator', 'Vice Mayor', 'SB Member', 'Legislative Staff'] },
    { path: '/admin/applications', icon: ClipboardList, label: 'Applications', roles: ['System Administrator', 'Administrator'] },
    { path: '/admin/contact-messages', icon: Mail, label: 'Contact Messages', roles: ['System Administrator', 'Administrator'] },
    { path: '/admin/content', icon: Layout, label: 'Content', roles: ['System Administrator', 'Administrator'] },
    { path: '/admin/templates', icon: FileStack, label: 'Templates', roles: ['System Administrator', 'Administrator', 'Vice Mayor', 'SB Member', 'Legislative Staff'] },
  ];

  const filteredMenuItems = menuItems.filter(item => {
    if (!item.roles) return true;
    return user && item.roles.includes(user.role);
  });

  const isActiveRoute = (path: string, exact?: boolean) => {
    if (exact) return location.pathname === path;
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  return (
    <>
      {/* Mobile menu button */}
      <button
        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2.5 bg-white rounded-lg shadow-gov border border-gray-200 hover:bg-gray-50 transition-colors"
        aria-label="Toggle menu"
      >
        {isMobileMenuOpen ? <X className="h-5 w-5 text-gov-gray-700" /> : <Menu className="h-5 w-5 text-gov-gray-700" />}
      </button>

      {/* Mobile overlay */}
      {isMobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-40 transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 bg-gov-sidebar-900 text-white transition-all duration-300 ease-in-out flex flex-col ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${isCollapsed ? 'w-20' : 'w-72'}`}
      >
        {/* Logo Section */}
        <div className="h-20 flex items-center justify-center border-b border-gov-sidebar-700/50 bg-gov-sidebar-900">
          <div className={`flex items-center ${isCollapsed ? 'px-2' : 'px-6'} w-full`}>
            <div className={`flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-lg bg-gradient-to-br from-gov-sidebar-600 to-gov-sidebar-800 shadow-lg ${isCollapsed ? 'mx-auto' : ''}`}>
              <Building2 className="h-5 w-5 text-white" />
            </div>
            {!isCollapsed && (
              <div className="ml-3 flex-1 min-w-0">
                <p className="text-sm font-bold text-white truncate tracking-tight">Sangguniang Bayan</p>
                <p className="text-xs text-gov-sidebar-300 truncate">Admin Portal</p>
              </div>
            )}
          </div>
        </div>

        {/* User Info Card */}
        {!isCollapsed && (
          <div className="px-4 py-4 border-b border-gov-sidebar-700/50">
            <div className="bg-gov-sidebar-800/60 rounded-lg px-4 py-3 border border-gov-sidebar-700/30">
              <p className="text-sm font-semibold text-white truncate">{user?.fullName || 'Admin User'}</p>
              <p className="text-xs text-gov-sidebar-300 mt-0.5 flex items-center">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 mr-2"></span>
                {user?.role || 'Administrator'}
              </p>
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3">
          <ul className="space-y-1">
            {filteredMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive = isActiveRoute(item.path, item.exact);
              return (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.exact}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={`group flex items-center rounded-lg text-sm font-medium transition-all duration-200 ${
                      isCollapsed ? 'justify-center px-3 py-3' : 'px-4 py-3'
                    } ${
                      isActive
                        ? 'bg-white/10 text-white shadow-inner border-l-2 border-white'
                        : 'text-gov-sidebar-200 hover:bg-white/5 hover:text-white border-l-2 border-transparent'
                    }`}
                  >
                    <Icon className={`h-5 w-5 flex-shrink-0 transition-colors ${isActive ? 'text-white' : 'text-gov-sidebar-300 group-hover:text-white'}`} />
                    {!isCollapsed && <span className="ml-3">{item.label}</span>}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Logout Button */}
        <div className="border-t border-gov-sidebar-700/50 p-4">
          <button
            onClick={handleLogout}
            className={`group flex items-center w-full rounded-lg text-sm font-medium text-gov-sidebar-300 hover:text-white hover:bg-gov-accent-red/20 transition-all duration-200 ${
              isCollapsed ? 'justify-center p-3' : 'px-4 py-3'
            }`}
          >
            <LogOut className="h-5 w-5 text-gov-sidebar-300 group-hover:text-gov-accent-red transition-colors" />
            {!isCollapsed && <span className="ml-3">Logout</span>}
          </button>
        </div>

        {/* Collapse Button (Desktop Only) */}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="hidden lg:flex absolute -right-3 top-24 w-6 h-6 bg-white text-gov-sidebar-800 rounded-full shadow-gov border border-gray-200 items-center justify-center hover:bg-gray-50 transition-colors"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>
      </aside>
    </>
  );
};

export default AdminSidebar;
