import React, { useState, useEffect, useRef } from 'react';
import { announcementsAdminApi, newsAdminApi, calendarApi, API_BASE_URL, getFileUrl } from '../services/api';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';
import { 
  Bell, 
  Newspaper, 
  Calendar, 
  Plus, 
  Pencil, 
  Trash2, 
  X, 
  Save,
  Upload,
  Image as ImageIcon,
  Loader2
} from 'lucide-react';

interface Announcement {
  id: string;
  title: string;
  content: string;
  priority: 'Low' | 'Normal' | 'High' | 'Urgent';
  isActive: boolean;
  createdAt: string;
}

interface NewsItem {
  id: string;
  title: string;
  content: string;
  category: string;
  isPublished: boolean;
  publishedAt?: string;
  imageUrl?: string;
}

interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  eventDate: string;
  eventType: 'session' | 'hearing' | 'special' | 'holiday' | 'other';
  location?: string;
  isPublic: boolean;
}

const EVENT_TYPES = [
  { value: 'session', label: 'Regular Session', color: 'bg-blue-100 text-blue-800' },
  { value: 'hearing', label: 'Public Hearing', color: 'bg-green-100 text-green-800' },
  { value: 'special', label: 'Special Session', color: 'bg-purple-100 text-purple-800' },
  { value: 'holiday', label: 'Holiday', color: 'bg-red-100 text-red-800' },
  { value: 'other', label: 'Other', color: 'bg-gray-100 text-gray-800' }
];

const ContentManagementPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'announcements' | 'news' | 'calendar'>('announcements');
  
  // Data states
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'announcement' | 'news' | 'event'>('announcement');
  const [editingItem, setEditingItem] = useState<any>(null);
  
  // Form states
  const [announcementForm, setAnnouncementForm] = useState({
    title: '',
    content: '',
    priority: 'Normal' as 'Low' | 'Normal' | 'High' | 'Urgent',
    isActive: true
  });
  
  const [newsForm, setNewsForm] = useState({
    title: '',
    content: '',
    category: 'General',
    isPublished: false,
    image: null as File | null,
    imageUrl: ''
  });
  
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [eventForm, setEventForm] = useState({
    title: '',
    description: '',
    eventDate: '',
    eventType: 'session' as 'session' | 'hearing' | 'special' | 'holiday' | 'other',
    location: '',
    isPublic: true
  });
  
  const { showToast } = useToast();

  useEffect(() => {
    loadAllData();

    // Poll for real-time updates every 60 seconds, but only when tab is visible
    let interval: NodeJS.Timeout;
    const startPolling = () => {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          loadAllData();
        }
      }, 60000);
    };

    startPolling();

    // Pause/resume polling based on tab visibility
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadAllData();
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

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [annRes, newsRes, calRes] = await Promise.all([
        announcementsAdminApi.getAll().catch(() => ({ announcements: [] })),
        newsAdminApi.getAll().catch(() => ({ news: [] })),
        calendarApi.getAll().catch(() => ({ events: [] }))
      ]);
      
      setAnnouncements(annRes.announcements || []);
      setNews(newsRes.news || []);
      setEvents(calRes.events || []);
    } catch (error) {
      console.error('Error loading data:', error);
      showToast('Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  };


  const openModal = (type: 'announcement' | 'news' | 'event', item?: any) => {
    setModalType(type);
    setEditingItem(item || null);
    
    if (item) {
      if (type === 'announcement') {
        setAnnouncementForm({
          title: item.title,
          content: item.content,
          priority: item.priority,
          isActive: item.isActive
        });
      } else if (type === 'news') {
        setNewsForm({
          title: item.title,
          content: item.content,
          category: item.category,
          isPublished: item.isPublished,
          image: null,
          imageUrl: item.imageUrl || ''
        });
        setPreviewImage(item.imageUrl || null);
      } else {
        setEventForm({
          title: item.title,
          description: item.description || '',
          eventDate: item.eventDate.split('T')[0],
          eventType: item.eventType,
          location: item.location || '',
          isPublic: item.isPublic
        });
      }
    } else {
      // Reset forms
      setAnnouncementForm({ title: '', content: '', priority: 'Normal', isActive: true });
      setNewsForm({ title: '', content: '', category: 'General', isPublished: false, image: null, imageUrl: '' });
      setPreviewImage(null);
      setEventForm({ title: '', description: '', eventDate: '', eventType: 'session', location: '', isPublic: true });
    }
    
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      if (modalType === 'announcement') {
        if (editingItem) {
          await announcementsAdminApi.update(editingItem.id, announcementForm);
        } else {
          await announcementsAdminApi.create(announcementForm);
        }
      } else if (modalType === 'news') {
        const formData = new FormData();
        formData.append('title', newsForm.title);
        formData.append('content', newsForm.content);
        formData.append('category', newsForm.category);
        formData.append('isPublished', String(newsForm.isPublished));
        if (newsForm.image) {
          formData.append('image', newsForm.image);
        }
        
        if (editingItem) {
          await newsAdminApi.updateWithImage(editingItem.id, formData);
        } else {
          await newsAdminApi.createWithImage(formData);
        }
      } else {
        if (editingItem) {
          await calendarApi.update(editingItem.id, eventForm);
        } else {
          await calendarApi.create(eventForm);
        }
      }
      
      showToast(`${modalType} saved successfully`, 'success');
      setIsModalOpen(false);
      loadAllData();
    } catch (error: any) {
      showToast(error.message || 'Failed to save', 'error');
    }
  };

  const handleDelete = async (type: 'announcement' | 'news' | 'event', id: string) => {
    if (!confirm('Are you sure you want to delete this item?')) return;
    
    try {
      if (type === 'announcement') {
        await announcementsAdminApi.delete(id);
      } else if (type === 'news') {
        await newsAdminApi.delete(id);
      } else {
        await calendarApi.delete(id);
      }
      
      showToast(`${type} deleted successfully`, 'success');
      loadAllData();
    } catch (error: any) {
      showToast(error.message || 'Failed to delete', 'error');
    }
  };

  const toggleStatus = async (type: 'announcement' | 'news', item: any) => {
    try {
      if (type === 'announcement') {
        await announcementsAdminApi.updateStatus(item.id, !item.isActive);
      } else {
        await newsAdminApi.update(item.id, { ...item, isPublished: !item.isPublished });
      }
      showToast('Status updated', 'success');
      loadAllData();
    } catch (error: any) {
      showToast('Failed to update status', 'error');
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setNewsForm({ ...newsForm, image: file });
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="flex items-center gap-3 text-gov-gray-500">
          <Loader2 className="animate-spin h-8 w-8 text-gov-sidebar-600" />
          <span className="text-sm font-medium">Loading content...</span>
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
            <Newspaper className="h-6 w-6 text-gov-sidebar-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gov-gray-900">Content Management</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">Manage announcements, news, and events</p>
          </div>
        </div>
        <button 
          onClick={loadAllData}
          className="gov-btn-secondary"
        >
          Refresh
        </button>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-lg shadow p-1 flex space-x-1">
        <button
          onClick={() => setActiveTab('announcements')}
          className={`flex-1 flex items-center justify-center px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === 'announcements' ? 'bg-blue-100 text-blue-700' : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Bell className="h-4 w-4 mr-2" />
          Announcements ({announcements.length})
        </button>
        <button
          onClick={() => setActiveTab('news')}
          className={`flex-1 flex items-center justify-center px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === 'news' ? 'bg-blue-100 text-blue-700' : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Newspaper className="h-4 w-4 mr-2" />
          News ({news.length})
        </button>
        <button
          onClick={() => setActiveTab('calendar')}
          className={`flex-1 flex items-center justify-center px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === 'calendar' ? 'bg-blue-100 text-blue-700' : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Calendar className="h-4 w-4 mr-2" />
          Calendar of Activities ({events.length})
        </button>
      </div>

      {/* Announcements Tab */}
      {activeTab === 'announcements' && (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="p-6 flex justify-between items-center border-b">
            <div>
              <h2 className="text-lg font-medium text-gray-900">Announcements</h2>
              <p className="text-sm text-gray-500">Manage public announcements and notices</p>
            </div>
            <button
              onClick={() => openModal('announcement')}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Announcement
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Title</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Priority</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {announcements.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                      No announcements found
                    </td>
                  </tr>
                ) : (
                  announcements.map((item) => (
                    <tr key={item.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4">
                        <p className="text-sm font-medium text-gray-900">{item.title}</p>
                        <p className="text-xs text-gray-500 line-clamp-1">{item.content}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          item.priority === 'Urgent' ? 'bg-red-100 text-red-800' :
                          item.priority === 'High' ? 'bg-orange-100 text-orange-800' :
                          item.priority === 'Normal' ? 'bg-blue-100 text-blue-800' :
                          'bg-gray-100 text-gray-800'
                        }`}>
                          {item.priority}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => toggleStatus('announcement', item)}
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            item.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {item.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex space-x-2">
                          <button onClick={() => openModal('announcement', item)} className="p-2 text-green-600 hover:bg-green-50 rounded">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button onClick={() => handleDelete('announcement', item.id)} className="p-2 text-red-600 hover:bg-red-50 rounded">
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
      )}

      {/* News Tab */}
      {activeTab === 'news' && (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="p-6 flex justify-between items-center border-b">
            <div>
              <h2 className="text-lg font-medium text-gray-900">News & Articles</h2>
              <p className="text-sm text-gray-500">Manage news articles and publications</p>
            </div>
            <button
              onClick={() => openModal('news')}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add News
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Title</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Category</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {news.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                      No news articles found
                    </td>
                  </tr>
                ) : (
                  news.map((item) => (
                    <tr key={item.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4">
                        <div className="flex items-center">
                          {item.imageUrl && item.imageUrl.trim() !== '' && (
                            <img 
                              src={getFileUrl(item.imageUrl)} 
                              alt="" 
                              className="h-10 w-10 rounded object-cover mr-3 bg-gray-100"
                              onError={(e) => { 
                                console.error('Image failed to load:', item.imageUrl, 'Resolved URL:', getFileUrl(item.imageUrl));
                                (e.target as HTMLImageElement).style.display = 'none'; 
                              }}
                            />
                          )}
                          <div>
                            <p className="text-sm font-medium text-gray-900">{item.title}</p>
                            <p className="text-xs text-gray-500 line-clamp-1">{item.content}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                          {item.category}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => toggleStatus('news', item)}
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            item.isPublished ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {item.isPublished ? 'Published' : 'Draft'}
                        </button>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex space-x-2">
                          <button onClick={() => openModal('news', item)} className="p-2 text-green-600 hover:bg-green-50 rounded">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button onClick={() => handleDelete('news', item.id)} className="p-2 text-red-600 hover:bg-red-50 rounded">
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
      )}

      {/* Calendar Tab */}
      {activeTab === 'calendar' && (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="p-6 flex justify-between items-center border-b">
            <div>
              <h2 className="text-lg font-medium text-gray-900">Calendar of Activities</h2>
              <p className="text-sm text-gray-500">Manage legislative sessions and events</p>
            </div>
            <button
              onClick={() => openModal('event')}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Event
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Event</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Visibility</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                      No events found
                    </td>
                  </tr>
                ) : (
                  events.map((event) => (
                    <tr key={event.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4">
                        <div>
                          <p className="text-sm font-medium text-gray-900">{event.title}</p>
                          {event.location && <p className="text-xs text-gray-500">📍 {event.location}</p>}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm text-gray-900">
                          {new Date(event.eventDate).toLocaleDateString('en-US', {
                            weekday: 'short',
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric'
                          })}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          EVENT_TYPES.find(t => t.value === event.eventType)?.color || 'bg-gray-100 text-gray-800'
                        }`}>
                          {EVENT_TYPES.find(t => t.value === event.eventType)?.label || event.eventType}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          event.isPublic ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                        }`}>
                          {event.isPublic ? 'Public' : 'Private'}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex space-x-2">
                          <button onClick={() => openModal('event', event)} className="p-2 text-green-600 hover:bg-green-50 rounded">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button onClick={() => handleDelete('event', event.id)} className="p-2 text-red-600 hover:bg-red-50 rounded">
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
      )}

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsModalOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between p-6 border-b">
                <h2 className="text-xl font-semibold text-gray-900">
                  {editingItem ? 'Edit' : 'Add'} {modalType === 'announcement' ? 'Announcement' : modalType === 'news' ? 'News Article' : 'Event'}
                </h2>
                <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-gray-100 rounded">
                  <X className="h-5 w-5 text-gray-500" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {modalType === 'announcement' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                      <input
                        type="text"
                        required
                        value={announcementForm.title}
                        onChange={(e) => setAnnouncementForm({...announcementForm, title: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
                      <select
                        value={announcementForm.priority}
                        onChange={(e) => setAnnouncementForm({...announcementForm, priority: e.target.value as any})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="Low">Low</option>
                        <option value="Normal">Normal</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Content</label>
                      <textarea
                        rows={4}
                        required
                        value={announcementForm.content}
                        onChange={(e) => setAnnouncementForm({...announcementForm, content: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        id="isActive"
                        checked={announcementForm.isActive}
                        onChange={(e) => setAnnouncementForm({...announcementForm, isActive: e.target.checked})}
                        className="h-4 w-4 text-blue-600"
                      />
                      <label htmlFor="isActive" className="ml-2 text-sm font-medium text-gray-700">
                        Active
                      </label>
                    </div>
                  </>
                )}
                
                {modalType === 'news' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                      <input
                        type="text"
                        required
                        value={newsForm.title}
                        onChange={(e) => setNewsForm({...newsForm, title: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                      <select
                        value={newsForm.category}
                        onChange={(e) => setNewsForm({...newsForm, category: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="General">General</option>
                        <option value="Legislative">Legislative</option>
                        <option value="Community">Community</option>
                        <option value="Development">Development</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Featured Image</label>
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleImageChange}
                        accept="image/*"
                        className="hidden"
                      />
                      <div className="flex items-center space-x-4">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
                        >
                          <Upload className="h-4 w-4 mr-2" />
                          {previewImage || newsForm.imageUrl ? 'Change Image' : 'Upload Image'}
                        </button>
                        {(previewImage || newsForm.imageUrl) && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewImage(null);
                              setNewsForm({ ...newsForm, image: null, imageUrl: '' });
                            }}
                            className="text-red-600 hover:text-red-700 text-sm"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {((previewImage && previewImage.trim() !== '') || (newsForm.imageUrl && newsForm.imageUrl.trim() !== '')) && (
                        <div className="mt-4 aspect-video w-48 bg-gray-100 rounded-lg overflow-hidden">
                          <img
                            src={previewImage?.startsWith('data:') ? previewImage : getFileUrl(previewImage || newsForm.imageUrl)}
                            alt="Preview"
                            className="w-full h-full object-cover"
                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                          />
                        </div>
                      )}
                      <p className="text-xs text-gray-500 mt-2">Recommended: 800x450px, JPG or PNG</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Content</label>
                      <textarea
                        rows={4}
                        required
                        value={newsForm.content}
                        onChange={(e) => setNewsForm({...newsForm, content: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        id="isPublished"
                        checked={newsForm.isPublished}
                        onChange={(e) => setNewsForm({...newsForm, isPublished: e.target.checked})}
                        className="h-4 w-4 text-blue-600"
                      />
                      <label htmlFor="isPublished" className="ml-2 text-sm font-medium text-gray-700">
                        Publish immediately
                      </label>
                    </div>
                  </>
                )}
                
                {modalType === 'event' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Event Title</label>
                      <input
                        type="text"
                        required
                        value={eventForm.title}
                        onChange={(e) => setEventForm({...eventForm, title: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                        <input
                          type="date"
                          required
                          value={eventForm.eventDate}
                          onChange={(e) => setEventForm({...eventForm, eventDate: e.target.value})}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                        <select
                          value={eventForm.eventType}
                          onChange={(e) => setEventForm({...eventForm, eventType: e.target.value as any})}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        >
                          {EVENT_TYPES.map(t => (
                            <option key={t.value} value={t.value}>{t.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
                      <input
                        type="text"
                        value={eventForm.location}
                        onChange={(e) => setEventForm({...eventForm, location: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        placeholder="e.g., Session Hall"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                      <textarea
                        rows={3}
                        value={eventForm.description}
                        onChange={(e) => setEventForm({...eventForm, description: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        id="isPublic"
                        checked={eventForm.isPublic}
                        onChange={(e) => setEventForm({...eventForm, isPublic: e.target.checked})}
                        className="h-4 w-4 text-blue-600"
                      />
                      <label htmlFor="isPublic" className="ml-2 text-sm font-medium text-gray-700">
                        Make this event public
                      </label>
                    </div>
                  </>
                )}
                
                <div className="flex justify-end space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                  >
                    <Save className="h-4 w-4 inline mr-2" />
                    {editingItem ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ContentManagementPage;
