// API service for Admin Site
export const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
// Static files base URL (without /api suffix)
export const STATIC_BASE_URL = API_BASE_URL.replace('/api', '');

// Upload image response interface
interface UploadImageResponse {
  imageUrl: string;
  gridfsId?: string;
  id?: string;
  filename?: string;
  originalname?: string;
  size?: number;
  mimetype?: string;
}

// Helper to construct full file URL from stored path
export const getFileUrl = (imageUrl: string | undefined): string => {
  if (!imageUrl) return '';
  if (imageUrl.startsWith('http')) return imageUrl;
  if (imageUrl.startsWith('data:')) return imageUrl;
  
  // Handle gridfs:// URLs - convert to API endpoint using gridfsId if available
  if (imageUrl.startsWith('gridfs://')) {
    // The gridfsId should be stored separately, but if we only have the URL,
    // we need to extract it. The URL format is gridfs://filename or gridfs://gridfsId
    const gridfsPath = imageUrl.replace('gridfs://', '');
    // Return the gridfs endpoint - the gridfsId will be used when available
    return `${API_BASE_URL}/files/gridfs/${gridfsPath}`;
  }

  // Handle /file?id= paths (GridFS file endpoints)
  if (imageUrl.startsWith('/file?id=')) {
    return `${API_BASE_URL}${imageUrl}`;
  }

  // Handle raw GridFS IDs (MongoDB ObjectIDs are 24 hex characters)
  // Check if it looks like a MongoDB ObjectID (24 hex chars)
  if (/^[0-9a-fA-F]{24}$/.test(imageUrl)) {
    return `${API_BASE_URL}/file?id=${imageUrl}`;
  }
  
  // Handle relative paths - prepend static base URL
  if (imageUrl.startsWith('/')) {
    return `${STATIC_BASE_URL}${imageUrl}`;
  }
  
  return `${STATIC_BASE_URL}/${imageUrl}`;
};

// Get auth token from localStorage
const getToken = () => localStorage.getItem('admin_token');

// API client with authentication
export const apiClient = async (endpoint: string, options: RequestInit = {}) => {
  const url = `${API_BASE_URL}${endpoint}`;
  const token = getToken();
  
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {})
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  // Disable caching for GET requests to ensure fresh data after updates
  if (!options.method || options.method === 'GET') {
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    headers['Pragma'] = 'no-cache';
  }
  
  const response = await fetch(url, {
    ...options,
    headers
  });
  
  if (response.status === 401) {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    window.location.href = '/login';
    throw new Error('Session expired. Please log in again.');
  }
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }
  
  return response.json();
}

// Auth API
export const authApi = {
  login: async (username: string, password: string) => {
    const response = await apiClient('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    
    if (response.token) {
      localStorage.setItem('admin_token', response.token);
      localStorage.setItem('admin_user', JSON.stringify(response.user));
    }
    
    return response;
  },
  
  logout: async () => {
    try {
      await apiClient('/auth/logout', { method: 'POST' });
    } finally {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_user');
    }
  },
  
  getCurrentUser: async () => {
    return apiClient('/auth/me');
  },
  
  isAuthenticated: () => {
    return !!getToken();
  },
  
  getUser: () => {
    const user = localStorage.getItem('admin_user');
    return user ? JSON.parse(user) : null;
  },

  isAdmin: () => {
    const userStr = localStorage.getItem('admin_user');
    if (!userStr) return false;
    const user = JSON.parse(userStr);
    return user.role === 'System Administrator' || user.role === 'Administrator';
  }
};

// Users API
export const usersApi = {
  getAll: () => apiClient(`/users?_t=${Date.now()}`),
  getById: (id: string) => apiClient(`/users/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/users', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient(`/users/${id}`, { method: 'DELETE' }),
  updatePassword: (id: string, password: string) => 
    apiClient(`/users/${id}/password`, { method: 'PUT', body: JSON.stringify({ password }) })
};

// Resolutions API
export const resolutionsAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, includeContent: 'true', _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/resolutions/admin/all?${query}`);
  },
  getById: (id: string) => apiClient(`/resolutions/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/resolutions', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/resolutions/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateWithPdf: (id: string, formData: FormData) => {
    return fetch(`${API_BASE_URL}/resolutions/${id}`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: formData
    }).then(r => r.json());
  },
  delete: (id: string) => apiClient(`/resolutions/${id}`, { method: 'DELETE' }),
  uploadImage: (formData: FormData, onProgress?: (progress: number) => void): Promise<UploadImageResponse> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      // Track upload progress
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          const progress = (event.loaded / event.total) * 100;
          onProgress(progress);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const response: UploadImageResponse = JSON.parse(xhr.responseText);
            resolve(response);
          } catch (e) {
            reject(new Error('Invalid response from server'));
          }
        } else {
          reject(new Error(`Upload failed with status ${xhr.status}: ${xhr.statusText}`));
        }
      });

      xhr.addEventListener('error', () => {
        reject(new Error('Network error during upload'));
      });

      xhr.addEventListener('timeout', () => {
        reject(new Error('Upload timed out. File may be too large or network is slow.'));
      });

      xhr.open('POST', `${API_BASE_URL}/resolutions/upload-image`);
      xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`);
      xhr.timeout = 300000; // 5 minutes timeout for large files
      xhr.send(formData);
    });
  },
  // Co-author management
  addCoAuthor: (id: string, userId: string) =>
    apiClient(`/resolutions/${id}/co-authors`, { method: 'POST', body: JSON.stringify({ userId }) }),
  removeCoAuthor: (id: string, userId: string) =>
    apiClient(`/resolutions/${id}/co-authors/${userId}`, { method: 'DELETE' }),
  getCoAuthors: (id: string) =>
    apiClient(`/resolutions/${id}/co-authors`)
};

// Ordinances API
export const ordinancesAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, includeContent: 'true', _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/ordinances/admin/all?${query}`);
  },
  getById: (id: string) => apiClient(`/ordinances/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/ordinances', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/ordinances/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateWithPdf: (id: string, formData: FormData) => {
    return fetch(`${API_BASE_URL}/ordinances/${id}`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: formData
    }).then(r => r.json());
  },
  delete: (id: string) => apiClient(`/ordinances/${id}`, { method: 'DELETE' }),
  uploadImage: (formData: FormData, onProgress?: (progress: number) => void): Promise<UploadImageResponse> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      // Track upload progress
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          const progress = (event.loaded / event.total) * 100;
          onProgress(progress);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const response: UploadImageResponse = JSON.parse(xhr.responseText);
            resolve(response);
          } catch (e) {
            reject(new Error('Invalid response from server'));
          }
        } else {
          reject(new Error(`Upload failed with status ${xhr.status}: ${xhr.statusText}`));
        }
      });

      xhr.addEventListener('error', () => {
        reject(new Error('Network error during upload'));
      });

      xhr.addEventListener('timeout', () => {
        reject(new Error('Upload timed out. File may be too large or network is slow.'));
      });

      xhr.open('POST', `${API_BASE_URL}/ordinances/upload-image`);
      xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`);
      xhr.timeout = 300000; // 5 minutes timeout for large files
      xhr.send(formData);
    });
  },
  // Co-author management
  addCoAuthor: (id: string, userId: string) =>
    apiClient(`/ordinances/${id}/co-authors`, { method: 'POST', body: JSON.stringify({ userId }) }),
  removeCoAuthor: (id: string, userId: string) =>
    apiClient(`/ordinances/${id}/co-authors/${userId}`, { method: 'DELETE' }),
  getCoAuthors: (id: string) =>
    apiClient(`/ordinances/${id}/co-authors`)
};

// Vacancies API
export const vacanciesAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, includeContent: 'true', _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/vacancies?${query}`);
  },
  getById: (id: string) => apiClient(`/vacancies/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/vacancies', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/vacancies/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient(`/vacancies/${id}`, { method: 'DELETE' }),
  updateStatus: (id: string, status: string) => 
    apiClient(`/vacancies/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) })
};

// Applications API
export const applicationsAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/applications?${query}`);
  },
  getById: (id: string) => apiClient(`/applications/${id}?_t=${Date.now()}`),
  updateStatus: (id: string, status: string, notes?: string) => 
    apiClient(`/applications/${id}/status`, { method: 'PUT', body: JSON.stringify({ status, notes }) }),
  delete: (id: string) => apiClient(`/applications/${id}`, { method: 'DELETE' }),
  getStats: () => apiClient('/applications/stats/overview'),
  getFiles: (id: string) => apiClient(`/applications/${id}/files`),
  getDownloadUrl: (id: string, fileType: string, index?: number) => {
    const query = index !== undefined ? `?index=${index}` : '';
    return `${API_BASE_URL}/applications/${id}/download/${fileType}${query}`;
  },
  bulkUpdateStatus: (ids: string[], status: string, notes?: string) => 
    apiClient('/applications/bulk/status', { method: 'POST', body: JSON.stringify({ ids, status, notes }) })
};

// Announcements API
export const announcementsAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/announcements?${query}`);
  },
  getById: (id: string) => apiClient(`/announcements/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/announcements', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/announcements/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient(`/announcements/${id}`, { method: 'DELETE' }),
  updateStatus: (id: string, isActive: boolean) => 
    apiClient(`/announcements/${id}/status`, { method: 'PUT', body: JSON.stringify({ isActive }) })
};

// News API
export const newsAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/news?${query}`);
  },
  getById: (id: string) => apiClient(`/news/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/news', { method: 'POST', body: JSON.stringify(data) }),
  createWithImage: (formData: FormData): Promise<any> => {
    return fetch(`${API_BASE_URL}/news`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: formData
    }).then(r => r.json());
  },
  update: (id: string, data: any) => apiClient(`/news/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateWithImage: (id: string, formData: FormData): Promise<any> => {
    return fetch(`${API_BASE_URL}/news/${id}`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: formData
    }).then(r => r.json());
  },
  delete: (id: string) => apiClient(`/news/${id}`, { method: 'DELETE' })
};

// Templates API
export const templatesAdminApi = {
  getAll: () => apiClient(`/templates?_t=${Date.now()}`),
  getById: (id: string) => apiClient(`/templates/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/templates', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient(`/templates/${id}`, { method: 'DELETE' }),
  uploadImage: (formData: FormData, onProgress?: (progress: number) => void): Promise<UploadImageResponse> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      
      // Track upload progress
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          const progress = (event.loaded / event.total) * 100;
          onProgress(progress);
        }
      });
      
      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const response: UploadImageResponse = JSON.parse(xhr.responseText);
            resolve(response);
          } catch (e) {
            reject(new Error('Invalid response from server'));
          }
        } else {
          reject(new Error(`Upload failed with status ${xhr.status}: ${xhr.statusText}`));
        }
      });
      
      xhr.addEventListener('error', () => {
        reject(new Error('Network error during upload'));
      });
      
      xhr.addEventListener('timeout', () => {
        reject(new Error('Upload timed out. File may be too large or network is slow.'));
      });
      
      xhr.open('POST', `${API_BASE_URL}/templates/upload-image`);
      xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`);
      xhr.timeout = 300000; // 5 minutes timeout for large files
      xhr.send(formData);
    });
  }
};

// Dashboard API
export const dashboardApi = {
  getStats: () => apiClient(`/dashboard/stats?_t=${Date.now()}`),
  getChartData: () => apiClient(`/dashboard/chart-data?_t=${Date.now()}`)
};

// Contact API
export const contactAdminApi = {
  getAll: () => apiClient(`/contact?_t=${Date.now()}`),
  markAsRead: (id: string) => apiClient(`/contact/${id}/read`, { method: 'PUT' }),
  delete: (id: string) => apiClient(`/contact/${id}`, { method: 'DELETE' })
};

// Organization Members API
export const organizationApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/organization?${query}`);
  },
  getById: (id: string) => apiClient(`/organization/${id}?_t=${Date.now()}`),
  create: (data: FormData) => {
    return fetch(`${API_BASE_URL}/organization`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: data
    }).then(r => r.json());
  },
  update: (id: string, data: FormData) => {
    return fetch(`${API_BASE_URL}/organization/${id}`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: data
    }).then(r => r.json());
  },
  delete: (id: string) => apiClient(`/organization/${id}`, { method: 'DELETE' }),
  getPublic: (params?: any) => {
    const query = new URLSearchParams(params).toString();
    return fetch(`${API_BASE_URL}/organization/public/all?${query}`).then(r => r.json());
  }
};

// Calendar API
export const calendarApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/calendar?${query}`);
  },
  getById: (id: string) => apiClient(`/calendar/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/calendar', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/calendar/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient(`/calendar/${id}`, { method: 'DELETE' }),
  getPublic: (params?: any) => {
    const query = new URLSearchParams(params).toString();
    return fetch(`${API_BASE_URL}/calendar/public/all?${query}`).then(r => r.json());
  }
};

// Procurements API
export const procurementsAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, includeContent: 'true', _t: Date.now() };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/procurements/admin/all?${query}`);
  },
  getById: (id: string) => apiClient(`/procurements/${id}?_t=${Date.now()}`),
  create: (data: any) => apiClient('/procurements', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient(`/procurements/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateWithDocuments: (id: string, formData: FormData) => {
    return fetch(`${API_BASE_URL}/procurements/${id}`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: formData
    }).then(r => r.json());
  },
  delete: (id: string) => apiClient(`/procurements/${id}`, { method: 'DELETE' }),
  deleteDocument: (id: string, filename: string) => apiClient(`/procurements/${id}/documents/${filename}`, { method: 'DELETE' }),
  // Co-author management
  addCoAuthor: (id: string, userId: string) =>
    apiClient(`/procurements/${id}/co-authors`, { method: 'POST', body: JSON.stringify({ userId }) }),
  removeCoAuthor: (id: string, userId: string) =>
    apiClient(`/procurements/${id}/co-authors/${userId}`, { method: 'DELETE' }),
  getCoAuthors: (id: string) =>
    apiClient(`/procurements/${id}/co-authors`)
};

// Documents API
export const documentsAdminApi = {
  getAll: (params?: any) => {
    const queryParams = { ...params, includeContent: 'true' };
    const query = new URLSearchParams(queryParams).toString();
    return apiClient(`/documents/admin/all?${query}`);
  },
  getById: (id: string) => apiClient(`/documents/${id}`),
  create: (formData: FormData) => {
    return fetch(`${API_BASE_URL}/documents`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: formData
    }).then(async r => {
      const data = await r.json();
      if (!r.ok) {
        throw new Error(data.error || data.message || `Failed to create document: ${r.status}`);
      }
      return data;
    });
  },
  update: (id: string, formData: FormData) => {
    return fetch(`${API_BASE_URL}/documents/${id}`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${getToken()}` },
      body: formData
    }).then(async r => {
      const data = await r.json();
      if (!r.ok) {
        throw new Error(data.error || data.message || `Failed to update document: ${r.status}`);
      }
      return data;
    });
  },
  delete: (id: string) => apiClient(`/documents/${id}`, { method: 'DELETE' }),
  deleteFile: (id: string) => apiClient(`/documents/${id}/file`, { method: 'DELETE' }),
  // Co-author management
  addCoAuthor: (id: string, userId: string) =>
    apiClient(`/documents/${id}/co-authors`, { method: 'POST', body: JSON.stringify({ userId }) }),
  removeCoAuthor: (id: string, userId: string) =>
    apiClient(`/documents/${id}/co-authors/${userId}`, { method: 'DELETE' }),
  getCoAuthors: (id: string) =>
    apiClient(`/documents/${id}/co-authors`)
};

// Contact messages API
export const contactsApi = {
  getAll: (params?: { status?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.page) query.append('page', params.page.toString());
    if (params?.limit) query.append('limit', params.limit.toString());
    return apiClient(`/contact?${query.toString()}`);
  },
  getById: (id: string) => apiClient(`/contact/${id}`),
  updateStatus: (id: string, status: string) => apiClient(`/contact/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status })
  }),
  delete: (id: string) => apiClient(`/contact/${id}`, { method: 'DELETE' })
};

