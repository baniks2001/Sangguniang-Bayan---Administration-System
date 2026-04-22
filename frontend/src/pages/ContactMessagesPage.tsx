import React, { useState, useEffect } from 'react';
import { Mail, Trash2, Search, X, Eye, CheckCircle, Download, FileImage, Loader2 } from 'lucide-react';
import { contactsApi, API_BASE_URL } from '../services/api';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subjectType: 'Inquire' | 'Appointment' | 'Complain';
  message: string;
  images?: string[];
  status: 'New' | 'Processing' | 'Completed';
  createdAt: string;
}

const ContactMessagesPage: React.FC = () => {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeStatusTab, setActiveStatusTab] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewMessage, setPreviewMessage] = useState<ContactMessage | null>(null);
  const { showToast } = useToast();
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  useEffect(() => {
    loadMessages();

    // Poll for real-time updates every 60 seconds, but only when tab is visible
    let interval: NodeJS.Timeout;
    const startPolling = () => {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          loadMessages();
        }
      }, 60000);
    };

    startPolling();

    // Pause/resume polling based on tab visibility
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadMessages();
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

  const loadMessages = async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (activeStatusTab && activeStatusTab !== 'all') params.status = activeStatusTab;
      if (subjectFilter) params.subjectType = subjectFilter;
      
      const data = await contactsApi.getAll(params);
      setMessages(data.messages || []);
    } catch (error) {
      console.error('Error loading messages:', error);
      showToast('Failed to load messages', 'error');
    } finally {
      setLoading(false);
    }
  };


  const handleStatusChange = async (id: string, newStatus: 'New' | 'Processing' | 'Completed') => {
    try {
      await contactsApi.updateStatus(id, newStatus);
      showToast(`Message marked as ${newStatus.toLowerCase()}`, 'success');
      loadMessages();
    } catch (error) {
      showToast('Failed to update status', 'error');
    }
  };

  const handleDownloadImage = (imageUrl: string, filename: string) => {
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async (id: string) => {
    try {
      await contactsApi.delete(id);
      showToast('Message deleted successfully', 'success');
      setDeleteConfirm(null);
      loadMessages();
    } catch (error) {
      showToast('Failed to delete message', 'error');
    }
  };

  const handlePreview = (message: ContactMessage) => {
    setPreviewMessage(message);
    setIsPreviewOpen(true);
    if (message.status === 'New') {
      handleStatusChange(message.id, 'Processing');
    }
  };

  const filteredMessages = messages.filter(msg => 
    msg.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    msg.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    msg.message.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getSubjectColor = (subject: string) => {
    switch (subject) {
      case 'Complain': return 'bg-red-100 text-red-800';
      case 'Appointment': return 'bg-blue-100 text-blue-800';
      case 'Inquire': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'New': return 'bg-red-100 text-red-800';
      case 'Processing': return 'bg-yellow-100 text-yellow-800';
      case 'Completed': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric'
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gov-sidebar-100 rounded-xl">
            <Mail className="h-6 w-6 text-gov-sidebar-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gov-gray-900">Contact Messages</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">Manage incoming contact form messages</p>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <button
          onClick={() => setActiveStatusTab('all')}
          className={`p-4 rounded-lg border-2 transition-all ${
            activeStatusTab === 'all' 
              ? 'border-blue-500 bg-blue-50' 
              : 'border-gray-200 bg-white hover:border-gray-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-gray-600">All</span>
            <span className="text-xs text-gray-400">{messages.length}</span>
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{messages.length}</div>
        </button>

        {['New', 'Processing', 'Completed'].map(status => (
          <button
            key={status}
            onClick={() => setActiveStatusTab(status)}
            className={`p-4 rounded-lg border-2 transition-all ${
              activeStatusTab === status 
                ? 'border-blue-500 bg-blue-50' 
                : 'border-gray-200 bg-white hover:border-gray-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-medium px-2 py-1 rounded-full ${getStatusColor(status)}`}>
                {status}
              </span>
              <span className="text-xs text-gray-400">
                {messages.filter(m => m.status === status).length}
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold text-gray-900">
              {messages.filter(m => m.status === status).length}
            </div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg shadow p-4 mb-6">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                placeholder="Search messages..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Subjects</option>
            <option value="Inquire">Inquire</option>
            <option value="Appointment">Appointment</option>
            <option value="Complain">Complain</option>
          </select>
          <button
            onClick={loadMessages}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Messages Tables by Status */}
      <div className="space-y-6">
        {(activeStatusTab === 'all' ? ['New', 'Processing', 'Completed'] : [activeStatusTab]).map(status => {
          const statusMessages = filteredMessages.filter(msg => msg.status === status);
          if (statusMessages.length === 0 && activeStatusTab !== 'all') return null;
          
          return (
            <div key={status} className="bg-white rounded-lg shadow overflow-hidden">
              <div className="px-6 py-4 border-b bg-gray-50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(status)}`}>
                      {status}
                    </span>
                    <span className="ml-2 text-sm text-gray-500">({statusMessages.length} messages)</span>
                  </div>
                </div>
              </div>
              
              {loading ? (
                <div className="p-8 text-center text-gray-500">Loading messages...</div>
              ) : statusMessages.length === 0 ? (
                <div className="p-8 text-center text-gray-500">No {status.toLowerCase()} messages</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Name</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Email</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Subject</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Images</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {statusMessages.map((msg) => (
                        <tr key={msg.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3">
                            <div className="font-medium text-gray-900">{msg.name}</div>
                            {msg.phone && <div className="text-sm text-gray-500">{msg.phone}</div>}
                          </td>
                          <td className="px-4 py-3 text-gray-600">{msg.email}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${getSubjectColor(msg.subjectType)}`}>
                              {msg.subjectType}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-600">
                            {formatDate(msg.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            {msg.images && msg.images.length > 0 ? (
                              <span className="inline-flex items-center px-2 py-1 rounded text-xs bg-blue-100 text-blue-700">
                                <FileImage className="w-3 h-3 mr-1" />
                                {msg.images.length} image{msg.images.length > 1 ? 's' : ''}
                              </span>
                            ) : (
                              <span className="text-sm text-gray-400">-</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-2">
                              <button
                                onClick={() => handlePreview(msg)}
                                className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition flex items-center gap-1"
                                title="View Details"
                              >
                                <Eye className="w-4 h-4" />
                                <span className="text-sm">View</span>
                              </button>
                              {status === 'New' && (
                                <button
                                  onClick={() => handleStatusChange(msg.id, 'Processing')}
                                  className="px-3 py-2 text-yellow-600 hover:bg-yellow-50 rounded-lg transition flex items-center gap-1"
                                  title="Mark as Processing"
                                >
                                  <CheckCircle className="w-4 h-4" />
                                  <span className="text-sm">Process</span>
                                </button>
                              )}
                              {status === 'Processing' && (
                                <button
                                  onClick={() => handleStatusChange(msg.id, 'Completed')}
                                  className="px-3 py-2 text-green-600 hover:bg-green-50 rounded-lg transition flex items-center gap-1"
                                  title="Mark as Completed"
                                >
                                  <CheckCircle className="w-4 h-4" />
                                  <span className="text-sm">Complete</span>
                                </button>
                              )}
                              <button
                                onClick={() => setDeleteConfirm(msg.id)}
                                className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition flex items-center gap-1"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span className="text-sm">Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Preview Modal */}
      {isPreviewOpen && previewMessage && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Message Details</h2>
              <button
                onClick={() => setIsPreviewOpen(false)}
                className="p-2 hover:bg-gray-100 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-gray-600">From</label>
                  <p className="text-gray-900">{previewMessage.name}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-600">Email</label>
                  <p className="text-gray-900">{previewMessage.email}</p>
                </div>
                {previewMessage.phone && (
                  <div>
                    <label className="text-sm font-medium text-gray-600">Phone</label>
                    <p className="text-gray-900">{previewMessage.phone}</p>
                  </div>
                )}
                <div>
                  <label className="text-sm font-medium text-gray-600">Subject</label>
                  <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium ${getSubjectColor(previewMessage.subjectType)}`}>
                    {previewMessage.subjectType}
                  </span>
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Message</label>
                <p className="mt-1 p-3 bg-gray-50 rounded-lg text-gray-900 whitespace-pre-wrap">
                  {previewMessage.message}
                </p>
              </div>
              {previewMessage.images && previewMessage.images.length > 0 && (
                <div>
                  <label className="text-sm font-medium text-gray-600">Attached Images</label>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {previewMessage.images.map((img, idx) => (
                      <div key={idx} className="relative group">
                        <a
                          href={img}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block aspect-square bg-gray-100 rounded-lg overflow-hidden hover:opacity-80 transition"
                        >
                          <img
                            src={img}
                            alt={`Attachment ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </a>
                        <button
                          onClick={() => handleDownloadImage(img, `complaint-image-${previewMessage.id}-${idx + 1}.jpg`)}
                          className="absolute bottom-2 right-2 p-1.5 bg-blue-600 text-white rounded-lg opacity-0 group-hover:opacity-100 transition shadow-lg"
                          title="Download Image"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex justify-end">
                    <button
                      onClick={() => {
                        previewMessage.images?.forEach((img, idx) => {
                          setTimeout(() => {
                            handleDownloadImage(img, `complaint-image-${previewMessage.id}-${idx + 1}.jpg`);
                          }, idx * 500);
                        });
                      }}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      Download All Images
                    </button>
                  </div>
                </div>
              )}
              <div className="text-sm text-gray-500">
                Received on {new Date(previewMessage.createdAt).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full">
            <h3 className="text-lg font-semibold mb-2">Confirm Delete</h3>
            <p className="text-gray-600 mb-4">Are you sure you want to delete this message?</p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ContactMessagesPage;
