import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import './index.css';

// Components
import ProtectedRoute from './components/ProtectedRoute';

// Layouts
import AdminLayout from './layouts/AdminLayout';

// Pages
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import UsersPage from './pages/UsersPage';
import ResolutionsPage from './pages/ResolutionsPage';
import OrdinancesPage from './pages/OrdinancesPage';
import VacanciesPage from './pages/VacanciesPage';
import ApplicationsPage from './pages/ApplicationsPage';
import ContentManagementPage from './pages/ContentManagementPage';
import TemplatesPage from './pages/TemplatesPage';
import ProcurementsPage from './pages/ProcurementsPage';
import DocumentsPage from './pages/DocumentsPage';
import ContactMessagesPage from './pages/ContactMessagesPage';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

root.render(
  <React.StrictMode>
    <Router>
      <Routes>
        {/* Login Route */}
        <Route path="/login" element={<LoginPage />} />
        
        {/* Admin Routes */}
        <Route
          path="/admin/*"
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route 
            path="users" 
            element={
              <ProtectedRoute allowedRoles={['System Administrator', 'Administrator']}>
                <UsersPage />
              </ProtectedRoute>
            } 
          />
          <Route path="resolutions" element={<ResolutionsPage />} />
          <Route path="ordinances" element={<OrdinancesPage />} />
          <Route path="vacancies" element={<VacanciesPage />} />
          <Route path="procurements" element={<ProcurementsPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="applications" element={<ApplicationsPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="contact-messages" element={<ContactMessagesPage />} />
          <Route path="content" element={<ContentManagementPage />} />
        </Route>

        {/* Default redirect */}
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Router>
  </React.StrictMode>
);
