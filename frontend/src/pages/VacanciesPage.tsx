import React, { useState, useEffect } from 'react';
import { vacanciesAdminApi } from '../services/api';
import { Briefcase, Plus, Pencil, Trash2, Search, X, Eye, Loader2 } from 'lucide-react';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';

interface Requirement {
  id: string;
  name: string;
  description: string;
}

interface Vacancy {
  id: string;
  jobTitle: string;
  position: string;
  department: string;
  estimatedSalary: string;
  jobDescription: string;
  qualifications: string;
  status: 'Active' | 'Closed';
  closingDate?: string;
  createdAt: string;
  requirements?: Requirement[];
}

interface VacancyFormData {
  jobTitle: string;
  position: string;
  department: string;
  estimatedSalary: string;
  jobDescription: string;
  qualifications: string;
  status: 'Active' | 'Closed';
  closingDate?: string;
  employmentType: 'Full-time' | 'Part-time' | 'Contract' | 'Temporary';
  requirements: Requirement[];
}

const DEPARTMENTS = ['Administration', 'Treasury', 'Planning', 'Engineering', 'Health', 'Social Welfare', 'Agriculture', 'Environment', 'Disaster Management'];
const STATUSES = ['Active', 'Closed'];

const VacanciesPage: React.FC = () => {
  const { showToast } = useToast();
  const [vacancies, setVacancies] = useState<Vacancy[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [editingVacancy, setEditingVacancy] = useState<Vacancy | null>(null);
  const [previewVacancy, setPreviewVacancy] = useState<Vacancy | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<VacancyFormData>({
    jobTitle: '',
    position: '',
    department: '',
    estimatedSalary: '',
    jobDescription: '',
    qualifications: '',
    status: 'Active',
    employmentType: 'Full-time',
    requirements: []
  });
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  useEffect(() => {
    loadVacancies();

    // Poll for real-time updates every 60 seconds, but only when tab is visible
    let interval: NodeJS.Timeout;
    const startPolling = () => {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          loadVacancies();
        }
      }, 60000);
    };

    startPolling();

    // Pause/resume polling based on tab visibility
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadVacancies();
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

  const loadVacancies = async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (statusFilter) params.status = statusFilter;
      if (searchTerm) params.search = searchTerm;
      const response = await vacanciesAdminApi.getAll(params);
      setVacancies(response.vacancies || []);
    } catch (error) {
      console.error('Error loading vacancies:', error);
      showToast('Failed to load vacancies', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (vacancy?: Vacancy) => {
    if (vacancy) {
      setEditingVacancy(vacancy);
      setFormData({
        jobTitle: vacancy.jobTitle,
        position: vacancy.position,
        department: vacancy.department,
        estimatedSalary: vacancy.estimatedSalary,
        jobDescription: vacancy.jobDescription,
        qualifications: vacancy.qualifications,
        status: vacancy.status,
        employmentType: (vacancy as any).employmentType || 'Full-time',
        closingDate: vacancy.closingDate?.split('T')[0],
        requirements: vacancy.requirements || []
      });
    } else {
      setEditingVacancy(null);
      setFormData({
        jobTitle: '',
        position: '',
        department: '',
        estimatedSalary: '',
        jobDescription: '',
        qualifications: '',
        status: 'Active',
        employmentType: 'Full-time',
        requirements: []
      });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingVacancy(null);
  };

  // Requirement management functions
  const addRequirement = () => {
    const newRequirement: Requirement = {
      id: Date.now().toString(),
      name: '',
      description: ''
    };
    setFormData({
      ...formData,
      requirements: [...formData.requirements, newRequirement]
    });
  };

  const updateRequirement = (id: string, field: 'name' | 'description', value: string) => {
    setFormData({
      ...formData,
      requirements: formData.requirements.map(req =>
        req.id === id ? { ...req, [field]: value } : req
      )
    });
  };

  const removeRequirement = (id: string) => {
    setFormData({
      ...formData,
      requirements: formData.requirements.filter(req => req.id !== id)
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (editingVacancy) {
        await vacanciesAdminApi.update(editingVacancy.id, formData);
        showToast('Vacancy updated successfully', 'success');
      } else {
        await vacanciesAdminApi.create(formData);
        showToast('Vacancy created successfully', 'success');
      }
      handleCloseModal();
      loadVacancies();
    } catch (error: any) {
      showToast(error.message || 'Failed to save vacancy', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await vacanciesAdminApi.delete(id);
      showToast('Vacancy deleted successfully', 'success');
      setDeleteConfirm(null);
      loadVacancies();
    } catch (error: any) {
      showToast(error.message || 'Failed to delete vacancy', 'error');
    }
  };

  const handleToggleStatus = async (vacancy: Vacancy) => {
    const newStatus = vacancy.status === 'Active' ? 'Closed' : 'Active';
    try {
      await vacanciesAdminApi.updateStatus(vacancy.id, newStatus);
      showToast(`Status updated to ${newStatus}`, 'success');
      loadVacancies();
    } catch (error: any) {
      showToast(error.message || 'Failed to update status', 'error');
    }
  };

  const handlePreview = (vacancy: Vacancy) => {
    setPreviewVacancy(vacancy);
    setIsPreviewOpen(true);
  };

  const getStatusColor = (status: string) => {
    return status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="flex items-center gap-3 text-gov-gray-500">
          <Loader2 className="animate-spin h-8 w-8 text-gov-sidebar-600" />
          <span className="text-sm font-medium">Loading vacancies...</span>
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
            <h1 className="text-2xl font-bold text-gov-gray-900">Job Vacancies</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">Manage job postings and requirements</p>
          </div>
        </div>
        <button 
          onClick={() => handleOpenModal()}
          className="gov-btn-primary self-start sm:self-auto"
        >
          <Plus className="h-4 w-4 mr-2" />
          New Vacancy
        </button>
      </div>

      {/* Search and Filter */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gov-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search vacancies..."
              className="gov-input pl-10"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="gov-select max-w-[180px]"
          >
            <option value="">All Statuses</option>
            {STATUSES.map(status => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
          <button 
            onClick={loadVacancies}
            className="gov-btn-secondary"
          >
            <Search className="h-4 w-4 mr-2" />
            Search
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-gov overflow-hidden">
        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>Position</th>
                <th>Department</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {vacancies.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center text-gov-gray-500">
                      <Briefcase className="h-12 w-12 mb-3 text-gov-gray-300" />
                      <p className="text-sm font-medium">No vacancies found</p>
                      <p className="text-xs mt-1">Try adjusting your search terms</p>
                    </div>
                  </td>
                </tr>
              ) : (
                vacancies.map((vacancy) => (
                  <tr key={vacancy.id}>
                    <td className="px-6 py-4">
                      <div>
                        <p className="text-sm font-semibold text-gov-gray-900">{vacancy.jobTitle}</p>
                        <p className="text-sm text-gov-gray-500">{vacancy.position}</p>
                        <p className="text-xs text-gov-gray-400">Salary: {vacancy.estimatedSalary}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="gov-badge-info">
                        {vacancy.department}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => handleToggleStatus(vacancy)}
                        className={`gov-badge cursor-pointer transition-colors ${
                          vacancy.status === 'Active' ? 'gov-badge-success' : 'gov-badge-error'
                        }`}
                      >
                        {vacancy.status}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={() => handlePreview(vacancy)}
                          className="p-2 text-gov-sidebar-600 hover:bg-gov-sidebar-50 rounded-lg transition-colors"
                          title="Preview"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button 
                          onClick={() => handleOpenModal(vacancy)}
                          className="p-2 text-gov-sidebar-600 hover:bg-gov-sidebar-50 rounded-lg transition-colors"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button 
                          onClick={() => setDeleteConfirm(vacancy.id)}
                          className="p-2 text-gov-accent-red hover:bg-red-50 rounded-lg transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={handleCloseModal}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between p-6 border-b">
                <h2 className="text-xl font-semibold text-gray-900">
                  {editingVacancy ? 'Edit Vacancy' : 'New Vacancy'}
                </h2>
                <button onClick={handleCloseModal} className="p-2 hover:bg-gray-100 rounded">
                  <X className="h-5 w-5 text-gray-500" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Job Title</label>
                    <input
                      type="text"
                      required
                      value={formData.jobTitle}
                      onChange={(e) => setFormData({...formData, jobTitle: e.target.value})}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Position</label>
                    <input
                      type="text"
                      required
                      value={formData.position}
                      onChange={(e) => setFormData({...formData, position: e.target.value})}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                    <select
                      required
                      value={formData.department}
                      onChange={(e) => setFormData({...formData, department: e.target.value})}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Select Department</option>
                      {DEPARTMENTS.map(dept => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Estimated Salary</label>
                    <input
                      type="text"
                      required
                      value={formData.estimatedSalary}
                      onChange={(e) => setFormData({...formData, estimatedSalary: e.target.value})}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="e.g., PHP 25,000 - 30,000"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Job Description</label>
                  <textarea
                    required
                    rows={4}
                    value={formData.jobDescription}
                    onChange={(e) => setFormData({...formData, jobDescription: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Qualifications</label>
                  <textarea
                    required
                    rows={3}
                    value={formData.qualifications}
                    onChange={(e) => setFormData({...formData, qualifications: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                {/* Requirements Section */}
                <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                  <div className="flex items-center justify-between mb-3">
                    <label className="block text-sm font-medium text-gray-700">Required Documents</label>
                    <button
                      type="button"
                      onClick={addRequirement}
                      className="flex items-center px-3 py-1 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Add Requirement
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 mb-3">
                    Define the documents applicants must upload (e.g., Resume, Transcript, Government ID)
                  </p>

                  {formData.requirements.length === 0 ? (
                    <p className="text-sm text-gray-400 italic">No requirements added yet</p>
                  ) : (
                    <div className="space-y-3">
                      {formData.requirements.map((req, index) => (
                        <div key={req.id} className="bg-white p-3 rounded-lg border border-gray-200">
                          <div className="flex items-start gap-2">
                            <div className="flex-1 space-y-2">
                              <input
                                type="text"
                                placeholder="Requirement name (e.g., Resume)"
                                value={req.name}
                                onChange={(e) => updateRequirement(req.id, 'name', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              />
                              <input
                                type="text"
                                placeholder="Description (e.g., Updated resume/CV in PDF format)"
                                value={req.description}
                                onChange={(e) => updateRequirement(req.id, 'description', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => removeRequirement(req.id)}
                              className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Remove requirement"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({...formData, status: e.target.value as any})}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      {STATUSES.map(status => (
                        <option key={status} value={status}>{status}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Employment Type</label>
                    <select
                      required
                      value={formData.employmentType}
                      onChange={(e) => setFormData({...formData, employmentType: e.target.value as any})}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="Full-time">Full-time</option>
                      <option value="Part-time">Part-time</option>
                      <option value="Contract">Contract</option>
                      <option value="Temporary">Temporary</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Closing Date</label>
                    <input
                      type="date"
                      value={formData.closingDate || ''}
                      onChange={(e) => setFormData({...formData, closingDate: e.target.value})}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                </div>
                <div className="flex justify-end space-x-3 pt-4">
                  <button type="button" onClick={handleCloseModal} className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                    {editingVacancy ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {isPreviewOpen && previewVacancy && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen p-4">
            <div className="fixed inset-0 bg-gray-900/40 backdrop-blur-sm transition-opacity" onClick={() => setIsPreviewOpen(false)}></div>
            <div className="relative bg-white rounded-xl shadow-gov-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-gov-sidebar-100 rounded-lg">
                    <Eye className="h-5 w-5 text-gov-sidebar-700" />
                  </div>
                  <h2 className="text-lg font-semibold text-gov-gray-900">Vacancy Preview</h2>
                </div>
                <button 
                  onClick={() => setIsPreviewOpen(false)} 
                  className="p-2 text-gov-gray-400 hover:text-gov-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <h3 className="text-xl font-bold text-gray-900">{previewVacancy.jobTitle}</h3>
                  <p className="text-gray-600">{previewVacancy.position}</p>
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div><span className="font-medium">Department:</span> {previewVacancy.department}</div>
                  <div><span className="font-medium">Salary:</span> {previewVacancy.estimatedSalary}</div>
                  <div><span className="font-medium">Status:</span> <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${getStatusColor(previewVacancy.status)}`}>{previewVacancy.status}</span></div>
                  {previewVacancy.closingDate && <div><span className="font-medium">Closing Date:</span> {new Date(previewVacancy.closingDate).toLocaleDateString()}</div>}
                </div>
                <div>
                  <h4 className="font-medium text-gray-900 mb-2">Job Description</h4>
                  <p className="text-sm text-gray-600 whitespace-pre-wrap">{previewVacancy.jobDescription}</p>
                </div>
                <div>
                  <h4 className="font-medium text-gray-900 mb-2">Qualifications</h4>
                  <p className="text-sm text-gray-600 whitespace-pre-wrap">{previewVacancy.qualifications}</p>
                </div>
                {previewVacancy.requirements && previewVacancy.requirements.length > 0 && (
                  <div>
                    <h4 className="font-medium text-gray-900 mb-2">Required Documents</h4>
                    <div className="space-y-2">
                      {previewVacancy.requirements.map((req, index) => (
                        <div key={req.id} className="flex items-start gap-2 text-sm">
                          <span className="font-medium text-gray-700">{index + 1}.</span>
                          <div>
                            <span className="font-medium text-gray-700">{req.name}</span>
                            {req.description && (
                              <span className="text-gray-500 ml-1">- {req.description}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmationDialog
        isOpen={!!deleteConfirm}
        title="Delete Vacancy"
        message="Are you sure you want to delete this job vacancy? This action cannot be undone and all associated applications will be affected."
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
        onConfirm={() => deleteConfirm && handleDelete(deleteConfirm)}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
};

export default VacanciesPage;
