// Approval Requests API
import { apiClient } from './api';

export const approvalRequestsApi = {
  getAll: () => apiClient('/approval-requests'),
  create: (data: { documentId: string; documentType: string; requestedTo: string; notes?: string }) => 
    apiClient('/approval-requests', { method: 'POST', body: JSON.stringify(data) }),
  updateStatus: (id: string, status: string, adminNotes?: string) => 
    apiClient(`/approval-requests/${id}/status`, { method: 'PUT', body: JSON.stringify({ status, adminNotes }) }),
  delete: (id: string) => apiClient(`/approval-requests/${id}`, { method: 'DELETE' })
};
