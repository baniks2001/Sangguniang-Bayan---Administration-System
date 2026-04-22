import React, { useState, useEffect } from 'react';
import { applicationsAdminApi, vacanciesAdminApi } from '../services/api';
import { 
  ClipboardList, Trash2, Search, X, Eye, Download, FileText, FileCheck, FileX, 
  FileClock, FilePlus, ChevronDown, ChevronUp, Briefcase, Loader2, Filter 
} from 'lucide-react';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';

interface StatusHistoryEntry {
  status: string;
  date: string;
  notes: string;
  updatedByName: string;
}

interface Requirement {
  id: string;
  name: string;
  description: string;
}

interface Application {
  id: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  vacancyId: string;
  status: 'New Applicant' | 'Pending' | 'In Process' | 'Rejected' | 'Accepted';
  vacancyTitle?: string;
  resumeUrl?: string;
  coverLetter?: string;
  age?: number;
  address?: string;
  education?: string;
  experience?: string;
  certifications?: string;
  governmentIdUrl?: string;
  diplomaUrl?: string;
  transcriptUrl?: string;
  nbiClearanceUrl?: string;
  policeClearanceUrl?: string;
  barangayClearanceUrl?: string;
  medicalCertificateUrl?: string;
  certificateUrls?: string[];
  otherDocumentUrls?: string[];
  requirementFiles?: Record<string, string>;
  requirements?: Requirement[];
  statusHistory?: StatusHistoryEntry[];
  notes?: string;
  submittedAt: string;
  createdAt: string;
}

interface Vacancy {
  id: string;
  jobTitle: string;
}

interface ApplicationFiles {
  applicationId: string;
  applicantName: string;
  files: { name: string; url: string; type: string; index?: number }[];
}

interface Stats {
  total: number;
  recent: number;
  byStatus: {
    'New Applicant': number;
    'Pending': number;
    'In Process': number;
    'Rejected': number;
    'Accepted': number;
  };
}

const STATUSES = ['New Applicant', 'Pending', 'In Process', 'Rejected', 'Accepted'];

const STATUS_COLORS: Record<string, string> = {
  'New Applicant': 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Pending': 'bg-yellow-100 text-yellow-800 border-yellow-200',
  'In Process': 'bg-blue-100 text-blue-800 border-blue-200',
  'Accepted': 'bg-green-100 text-green-800 border-green-200',
  'Rejected': 'bg-red-100 text-red-800 border-red-200'
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  'New Applicant': <FilePlus className="h-4 w-4" />,
  'Pending': <FileClock className="h-4 w-4" />,
  'In Process': <FileText className="h-4 w-4" />,
  'Accepted': <FileCheck className="h-4 w-4" />,
  'Rejected': <FileX className="h-4 w-4" />
};

const ApplicationsPage: React.FC = () => {
  const { showToast } = useToast();
  const [applications, setApplications] = useState<Application[]>([]);
  const [vacancies, setVacancies] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeStatusTab, setActiveStatusTab] = useState<string>('all');
  const [stats, setStats] = useState<Stats | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewApplication, setPreviewApplication] = useState<Application | null>(null);
  const [previewFiles, setPreviewFiles] = useState<ApplicationFiles | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadApplications();
    loadVacancies();
    loadStats();

    // Poll for real-time updates every 60 seconds, but only when tab is visible
    let interval: NodeJS.Timeout;
    const startPolling = () => {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          loadApplications();
          loadStats();
        }
      }, 60000);
    };

    startPolling();

    // Pause/resume polling based on tab visibility
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadApplications();
        loadStats();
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

  const loadApplications = async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (activeStatusTab && activeStatusTab !== 'all') params.status = activeStatusTab;
      const response = await applicationsAdminApi.getAll(params);
      setApplications(response.applications || []);
    } catch (error) {
      console.error('Error loading applications:', error);
      showToast('Failed to load applications', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const response = await applicationsAdminApi.getStats();
      setStats(response);
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  };

  const loadVacancies = async () => {
    try {
      const response = await vacanciesAdminApi.getAll();
      const vacMap: Record<string, string> = {};
      (response.vacancies || []).forEach((v: Vacancy) => {
        vacMap[v.id] = v.jobTitle;
      });
      setVacancies(vacMap);
    } catch (error) {
      console.error('Error loading vacancies:', error);
    }
  };

  const loadApplicationFiles = async (applicationId: string) => {
    try {
      const files = await applicationsAdminApi.getFiles(applicationId);
      setPreviewFiles(files);
    } catch (error) {
      console.error('Error loading files:', error);
    }
  };

  const handleStatusChange = async (id: string, newStatus: string, notes?: string) => {
    try {
      await applicationsAdminApi.updateStatus(id, newStatus, notes);
      showToast('Status updated successfully', 'success');
      loadApplications();
      loadStats();
    } catch (error: any) {
      showToast(error.message || 'Failed to update status', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await applicationsAdminApi.delete(id);
      showToast('Application deleted successfully', 'success');
      setDeleteConfirm(null);
      loadApplications();
      loadStats();
    } catch (error: any) {
      showToast(error.message || 'Failed to delete application', 'error');
    }
  };

  const handlePreview = async (app: Application) => {
    setPreviewApplication(app);
    setIsPreviewOpen(true);
    await loadApplicationFiles(app.id);
  };

  const toggleRowExpand = (id: string) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedRows(newExpanded);
  };

  const handleDownloadFile = (applicationId: string, fileType: string, index?: number) => {
    const url = applicationsAdminApi.getDownloadUrl(applicationId, fileType, index);
    window.open(url, '_blank');
  };

  const filteredApplications = applications.filter(app =>
    app.fullName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    app.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    app.vacancyTitle?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getStatusColor = (status: string) => STATUS_COLORS[status] || 'bg-gray-100 text-gray-800';

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric'
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="flex items-center gap-3 text-gov-gray-500">
          <Loader2 className="animate-spin h-8 w-8 text-gov-sidebar-600" />
          <span className="text-sm font-medium">Loading applications...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gov-sidebar-100 rounded-xl">
            <Briefcase className="h-6 w-6 text-gov-sidebar-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gov-gray-900">Job Applications</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">
              Total: <span className="font-semibold text-gov-gray-700">{stats?.total || 0}</span>
              <span className="mx-2 text-gov-gray-300">|</span>
              New this week: <span className="font-semibold text-green-600">{stats?.recent || 0}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <button
          onClick={() => setActiveStatusTab('all')}
          className={`p-4 rounded-xl border transition-all text-left ${
            activeStatusTab === 'all' 
              ? 'border-gov-sidebar-500 bg-gov-sidebar-50 shadow-gov' 
              : 'border-gray-200 bg-white hover:border-gov-sidebar-300 hover:shadow-gov'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-gov-gray-500">All Applications</span>
            <Filter className="h-3.5 w-3.5 text-gov-gray-400" />
          </div>
          <div className="text-2xl font-bold text-gov-gray-900">{stats?.total || 0}</div>
        </button>

        {STATUSES.map(status => (
          <button
            key={status}
            onClick={() => setActiveStatusTab(status)}
            className={`p-4 rounded-xl border transition-all text-left ${
              activeStatusTab === status 
                ? 'border-gov-sidebar-500 bg-gov-sidebar-50 shadow-gov' 
                : 'border-gray-200 bg-white hover:border-gov-sidebar-300 hover:shadow-gov'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[status]}`}>
                {status}
              </span>
            </div>
            <div className="text-2xl font-bold text-gov-gray-900">
              {stats?.byStatus[status as keyof Stats['byStatus']] || 0}
            </div>
          </button>
        ))}
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gov-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by name, email, or position..."
              className="gov-input pl-10"
            />
          </div>
          <button 
            onClick={loadApplications} 
            className="gov-btn-primary"
          >
            <ClipboardList className="h-4 w-4 mr-2" />
            Refresh
          </button>
        </div>
      </div>

      {/* Applications Table by Status */}
      <div className="space-y-6">
        {(activeStatusTab === 'all' ? STATUSES : [activeStatusTab]).map(status => {
          const statusApps = filteredApplications.filter(app => app.status === status);
          if (statusApps.length === 0 && activeStatusTab !== 'all') return null;
          if (statusApps.length === 0) return (
            <div key={status} className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center mb-4">
                <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${STATUS_COLORS[status]}`}>
                  {STATUS_ICONS[status]} {status}
                </span>
                <span className="ml-2 text-sm text-gray-500">(0 applications)</span>
              </div>
              <p className="text-gray-500 text-center py-4">No applications in this status</p>
            </div>
          );

          return (
            <div key={status} className="bg-white rounded-lg shadow overflow-hidden">
              <div className="px-6 py-4 border-b bg-gray-50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${STATUS_COLORS[status]}`}>
                      {STATUS_ICONS[status]} {status}
                    </span>
                    <span className="ml-2 text-sm text-gray-500">({statusApps.length} applications)</span>
                  </div>
                </div>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Applicant</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Position</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Contact</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Submitted</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Documents</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {statusApps.map((app) => (
                      <React.Fragment key={app.id}>
                        <tr className="hover:bg-gray-50">
                          <td className="px-4 py-3">
                            <div>
                              <p className="text-sm font-medium text-gray-900">{app.fullName}</p>
                              <p className="text-xs text-gray-500">{app.age} years old</p>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800">
                              {app.vacancyTitle || vacancies[app.vacancyId] || 'Unknown Position'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div>
                              <p className="text-sm text-gray-600">{app.email}</p>
                              <p className="text-xs text-gray-500">{app.mobileNumber}</p>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-sm text-gray-600">{formatDate(app.submittedAt)}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              {(app.resumeUrl || app.governmentIdUrl || app.diplomaUrl) && (
                                <span className="inline-flex items-center px-2 py-1 rounded text-xs bg-green-100 text-green-700">
                                  <FileText className="h-3 w-3 mr-1" />
                                  Files Ready
                                </span>
                              )}
                              <button
                                onClick={() => toggleRowExpand(app.id)}
                                className="text-blue-600 hover:text-blue-800 text-xs"
                              >
                                {expandedRows.has(app.id) ? 'Hide' : 'View'}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex space-x-2">
                              <button 
                                onClick={() => handlePreview(app)} 
                                className="p-2 text-blue-600 hover:bg-blue-50 rounded"
                                title="View Details"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                              <button 
                                onClick={() => setDeleteConfirm(app.id)} 
                                className="p-2 text-red-600 hover:bg-red-50 rounded"
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        
                        {/* Expanded Row - File Downloads */}
                        {expandedRows.has(app.id) && (
                          <tr className="bg-gray-50">
                            <td colSpan={6} className="px-4 py-4">
                              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                {app.resumeUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'resume')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-green-600 mr-2" />
                                    <span className="text-sm text-gray-700">Resume/CV</span>
                                  </button>
                                )}
                                {app.governmentIdUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'governmentId')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-blue-600 mr-2" />
                                    <span className="text-sm text-gray-700">Government ID</span>
                                  </button>
                                )}
                                {app.diplomaUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'diploma')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-purple-600 mr-2" />
                                    <span className="text-sm text-gray-700">Diploma</span>
                                  </button>
                                )}
                                {app.transcriptUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'transcript')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-orange-600 mr-2" />
                                    <span className="text-sm text-gray-700">Transcript</span>
                                  </button>
                                )}
                                {app.nbiClearanceUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'nbiClearance')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-red-600 mr-2" />
                                    <span className="text-sm text-gray-700">NBI Clearance</span>
                                  </button>
                                )}
                                {app.policeClearanceUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'policeClearance')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-indigo-600 mr-2" />
                                    <span className="text-sm text-gray-700">Police Clearance</span>
                                  </button>
                                )}
                                {app.barangayClearanceUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'barangayClearance')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-teal-600 mr-2" />
                                    <span className="text-sm text-gray-700">Barangay Clearance</span>
                                  </button>
                                )}
                                {app.medicalCertificateUrl && (
                                  <button
                                    onClick={() => handleDownloadFile(app.id, 'medicalCertificate')}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-pink-600 mr-2" />
                                    <span className="text-sm text-gray-700">Medical Certificate</span>
                                  </button>
                                )}
                                {app.certificateUrls?.map((_, idx) => (
                                  <button
                                    key={`cert-${idx}`}
                                    onClick={() => handleDownloadFile(app.id, 'certificate', idx)}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-cyan-600 mr-2" />
                                    <span className="text-sm text-gray-700">Certificate {idx + 1}</span>
                                  </button>
                                ))}
                                {app.otherDocumentUrls?.map((_, idx) => (
                                  <button
                                    key={`other-${idx}`}
                                    onClick={() => handleDownloadFile(app.id, 'other', idx)}
                                    className="flex items-center p-3 bg-white rounded-lg border hover:shadow-md transition-shadow"
                                  >
                                    <Download className="h-4 w-4 text-gray-600 mr-2" />
                                    <span className="text-sm text-gray-700">Other Doc {idx + 1}</span>
                                  </button>
                                ))}
                              </div>
                              
                              {/* Status Update */}
                              <div className="mt-4 p-3 bg-white rounded-lg border">
                                <label className="block text-sm font-medium text-gray-700 mb-2">Update Status</label>
                                <div className="flex gap-2 flex-wrap">
                                  {STATUSES.filter(s => s !== app.status).map(newStatus => (
                                    <button
                                      key={newStatus}
                                      onClick={() => handleStatusChange(app.id, newStatus)}
                                      className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${STATUS_COLORS[newStatus]} hover:opacity-80`}
                                    >
                                      Move to {newStatus}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Preview Modal */}
      {isPreviewOpen && previewApplication && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 py-8">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsPreviewOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between p-6 border-b sticky top-0 bg-white">
                <h2 className="text-xl font-semibold text-gray-900">Application Details</h2>
                <button onClick={() => setIsPreviewOpen(false)} className="p-2 hover:bg-gray-100 rounded">
                  <X className="h-5 w-5 text-gray-500" />
                </button>
              </div>
              
              <div className="p-6 space-y-6">
                {/* Applicant Info */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Full Name</label>
                    <p className="text-gray-900 font-medium">{previewApplication.fullName}</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Age</label>
                    <p className="text-gray-900">{previewApplication.age} years old</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Email</label>
                    <p className="text-gray-900">{previewApplication.email}</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Phone</label>
                    <p className="text-gray-900">{previewApplication.mobileNumber}</p>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-gray-700">Address</label>
                    <p className="text-gray-900">{previewApplication.address}</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Position Applied</label>
                    <p className="text-gray-900 font-medium text-blue-600">
                      {previewApplication.vacancyTitle || vacancies[previewApplication.vacancyId] || 'Unknown'}
                    </p>
                  </div>
                </div>

                {/* Status */}
                <div className="p-4 bg-gray-50 rounded-lg">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Current Status</label>
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium ${STATUS_COLORS[previewApplication.status]}`}>
                      {STATUS_ICONS[previewApplication.status]} {previewApplication.status}
                    </span>
                    <span className="text-sm text-gray-500">Submitted: {formatDate(previewApplication.submittedAt)}</span>
                  </div>
                  
                  {/* Status Update */}
                  <div className="mt-4">
                    <label className="block text-sm font-medium text-gray-700 mb-2">Change Status</label>
                    <div className="flex gap-2 flex-wrap">
                      {STATUSES.filter(s => s !== previewApplication.status).map(status => (
                        <button
                          key={status}
                          onClick={() => handleStatusChange(previewApplication.id, status)}
                          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${STATUS_COLORS[status]} hover:opacity-80`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Education & Experience */}
                {(previewApplication.education || previewApplication.experience) && (
                  <div className="grid grid-cols-2 gap-4">
                    {previewApplication.education && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Education</label>
                        <div className="p-3 bg-gray-50 rounded text-sm whitespace-pre-wrap">{previewApplication.education}</div>
                      </div>
                    )}
                    {previewApplication.experience && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Experience</label>
                        <div className="p-3 bg-gray-50 rounded text-sm whitespace-pre-wrap">{previewApplication.experience}</div>
                      </div>
                    )}
                  </div>
                )}

                {/* Cover Letter */}
                {previewApplication.coverLetter && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Cover Letter</label>
                    <div className="p-3 bg-gray-50 rounded text-sm whitespace-pre-wrap">{previewApplication.coverLetter}</div>
                  </div>
                )}

                {/* Documents */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-3">Uploaded Documents</label>
                  {previewFiles && previewFiles.files.length > 0 ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {previewFiles.files.map((file, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleDownloadFile(previewApplication.id, file.type, file.index)}
                          className="flex items-center p-3 bg-white border rounded-lg hover:shadow-md transition-shadow"
                        >
                          <Download className="h-4 w-4 text-blue-600 mr-2" />
                          <span className="text-sm text-gray-700 truncate">{file.name}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-gray-500 text-sm">No documents available</p>
                  )}
                </div>

                {/* Required Documents from Vacancy */}
                {previewApplication.requirements && previewApplication.requirements.length > 0 && (
                  <div className="border-t border-gray-200 pt-4">
                    <label className="block text-sm font-medium text-gray-700 mb-3">
                      Required Documents ({previewApplication.requirements.length})
                    </label>
                    <div className="space-y-2">
                      {previewApplication.requirements.map((req) => {
                        const fileUrl = previewApplication.requirementFiles?.[req.id];
                        return (
                          <div key={req.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                            <div className="flex-1">
                              <p className="text-sm font-medium text-gray-800">{req.name}</p>
                              {req.description && (
                                <p className="text-xs text-gray-500">{req.description}</p>
                              )}
                            </div>
                            {fileUrl ? (
                              <button
                                onClick={() => {
                                  const link = document.createElement('a');
                                  link.href = fileUrl;
                                  link.download = `${previewApplication.fullName}_${req.name}.pdf`;
                                  link.click();
                                }}
                                className="flex items-center px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              >
                                <Download className="h-4 w-4 mr-1" />
                                Download
                              </button>
                            ) : (
                              <span className="text-xs text-red-500 font-medium">Not uploaded</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Status History */}
                {previewApplication.statusHistory && previewApplication.statusHistory.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Status History</label>
                    <div className="space-y-2">
                      {previewApplication.statusHistory.map((entry, idx) => (
                        <div key={idx} className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[entry.status]}`}>
                            {entry.status}
                          </span>
                          <div className="flex-1">
                            <p className="text-sm text-gray-600">{entry.notes || 'Status updated'}</p>
                            <p className="text-xs text-gray-400">
                              by {entry.updatedByName} on {formatDate(entry.date)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 p-6 border-t border-gray-100 sticky bottom-0 bg-white">
                <button 
                  onClick={() => setIsPreviewOpen(false)} 
                  className="gov-btn-secondary"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmationDialog
        isOpen={!!deleteConfirm}
        title="Delete Application"
        message="Are you sure you want to delete this application? This action cannot be undone and all associated data will be permanently removed."
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
        onConfirm={() => deleteConfirm && handleDelete(deleteConfirm)}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
};

export default ApplicationsPage;
