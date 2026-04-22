import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import AdminSidebar from '../components/AdminSidebar';
import { ToastProvider } from '../components/Toast';

const AdminLayout: React.FC = () => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <ToastProvider>
      <div className="flex h-screen bg-gov-gray-50">
        <AdminSidebar isCollapsed={isCollapsed} setIsCollapsed={setIsCollapsed} />
        <main className={`flex-1 overflow-y-auto transition-all duration-300 ${isCollapsed ? 'lg:ml-0' : 'lg:ml-0'}`}>
          <div className="p-6 lg:p-8 min-h-screen">
            <Outlet />
          </div>
        </main>
      </div>
    </ToastProvider>
  );
};

export default AdminLayout;
