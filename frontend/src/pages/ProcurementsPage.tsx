import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plus,
  Search,
  Edit,
  Trash2,
  DollarSign,
  ShoppingCart,
  Calendar,
  FileText,
  Upload,
  X,
  Loader2,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize,
  Bold,
  Italic,
  Palette,
  LayoutTemplate,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Table,
  Printer,
  UserPlus,
  Users
} from 'lucide-react';
import { procurementsAdminApi, templatesAdminApi, authApi, usersApi, API_BASE_URL, STATIC_BASE_URL, getFileUrl } from '../services/api';
import { approvalRequestsApi } from '../services/approvalApi';

const FONT_FAMILIES = [
  { label: 'Arial', value: 'Arial' },
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Courier New', value: 'Courier New' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Verdana', value: 'Verdana' },
  { label: 'Helvetica', value: 'Helvetica' }
];

// Bullet Library - Different bullet styles for bulleted lists
const BULLET_LIBRARY = [
  { label: 'Disc', value: 'disc', symbol: '•' },
  { label: 'Circle', value: 'circle', symbol: '○' },
  { label: 'Square', value: 'square', symbol: '■' },
  { label: 'Arrow', value: 'none', symbol: '→', custom: 'arrow' },
  { label: 'Diamond', value: 'none', symbol: '◆', custom: 'diamond' },
  { label: 'Check', value: 'none', symbol: '✓', custom: 'check' }
];

// Numbering Library - Different numbering styles for numbered lists
const NUMBERING_LIBRARY = [
  { label: '1, 2, 3...', value: 'decimal', symbol: '1.' },
  { label: 'a, b, c...', value: 'lower-alpha', symbol: 'a.' },
  { label: 'A, B, C...', value: 'upper-alpha', symbol: 'A.' },
  { label: 'i, ii, iii...', value: 'lower-roman', symbol: 'i.' },
  { label: 'I, II, III...', value: 'upper-roman', symbol: 'I.' },
  { label: '01, 02, 03...', value: 'decimal-leading-zero', symbol: '01.' }
];

// Types
interface ProcurementDocument {
  name: string;
  url: string;
  filename: string;
}

interface ProcurementItem {
  id: string;
  title: string;
  category: string;
  department?: string;
  budget?: number;
  status: 'Draft' | 'Pending' | 'Published' | 'Open' | 'Closed' | 'Awarded' | 'Cancelled';
  datePosted?: string;
  deadline?: string;
  description?: string;
  content?: string;
  documents: ProcurementDocument[];
  winningBidder?: string;
  winningAmount?: number;
  isPublic: boolean;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  assignedTo?: string;
  createdBy?: string;
  imageElements?: Array<{
    id: string;
    src: string;
    alt: string;
    x: number;
    y: number;
    width: number;
    height: number;
    locked?: boolean;
    gridfsId?: string;
  }>;
  coAuthors?: string[];
}

const PROCUREMENT_CATEGORIES = ['Goods', 'Services', 'Infrastructure, Office Supply, Office Equipment'];
const PROCUREMENT_STATUS = ['Draft', 'Pending', 'Published', 'Open', 'Closed', 'Awarded', 'Cancelled'];

// Bid Interface
interface Bid {
  id: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  bidAmount: number;
  description: string;
  status: 'Pending' | 'Accepted' | 'Rejected';
  submittedAt: string;
  reviewedAt?: string;
  reviewNotes?: string;
  document?: {
    fileId: string;
    filename: string;
    originalname: string;
    url: string;
  };
}

// Visual Table Selector Component
const VisualTableSelector: React.FC<{ onSelect: (rows: number, cols: number) => void }> = ({ onSelect }) => {
  const [hovered, setHovered] = useState({ rows: 0, cols: 0 });
  const [selected, setSelected] = useState({ rows: 0, cols: 0 });
  const maxRows = 8;
  const maxCols = 8;

  const handleMouseEnter = (row: number, col: number) => {
    setHovered({ rows: row, cols: col });
  };

  const handleClick = (row: number, col: number) => {
    setSelected({ rows: row, cols: col });
    onSelect(row, col);
  };

  return (
    <div className="mt-2">
      <div className="inline-block border border-gray-300 bg-white p-1 rounded">
        <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${maxCols}, 1fr)` }}>
          {Array.from({ length: maxRows }, (_, rowIndex) =>
            Array.from({ length: maxCols }, (_, colIndex) => {
              const row = rowIndex + 1;
              const col = colIndex + 1;
              const isHighlighted = row <= hovered.rows && col <= hovered.cols;
              const isSelected = row <= selected.rows && col <= selected.cols;
              return (
                <button
                  key={`${row}-${col}`}
                  className={`w-5 h-5 border transition-all ${
                    isSelected
                      ? 'bg-blue-500 border-blue-600'
                      : isHighlighted
                      ? 'bg-blue-200 border-blue-300'
                      : 'bg-white border-gray-300 hover:bg-blue-100'
                  }`}
                  onMouseEnter={() => handleMouseEnter(row, col)}
                  onClick={() => handleClick(row, col)}
                  title={`${row}×${col} table`}
                />
              );
            })
          )}
        </div>
      </div>
      <p className="text-xs text-gray-500 mt-1">
        {hovered.rows > 0 ? `${hovered.rows}×${hovered.cols} table` : 'Hover to select size, click to insert'}
      </p>
    </div>
  );
};

const ProcurementsPage: React.FC = () => {
  const [procurements, setProcurements] = useState<ProcurementItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [showModal, setShowModal] = useState(false);
  const [editingProcurement, setEditingProcurement] = useState<ProcurementItem | null>(null);
  const [saving, setSaving] = useState(false);
  
  // Notification state
  const [notification, setNotification] = useState<{message: string, type: 'success' | 'error'} | null>(null);
  
  const showNotification = (message: string, type: 'success' | 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3000);
  };

  // Form state
  const [formData, setFormData] = useState<Partial<ProcurementItem>>({
    title: '',
    category: 'Goods',
    department: '',
    budget: 0,
    status: 'Open',
    datePosted: new Date().toISOString().split('T')[0],
    deadline: '',
    description: '',
    content: '',
    winningBidder: '',
    winningAmount: 0,
    isPublic: true
  });
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  // Bids management state
  const [bidsModalOpen, setBidsModalOpen] = useState(false);
  const [selectedProcurementForBids, setSelectedProcurementForBids] = useState<ProcurementItem | null>(null);
  const [bids, setBids] = useState<Bid[]>([]);
  const [loadingBids, setLoadingBids] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [processingBidId, setProcessingBidId] = useState<string | null>(null);

  // Award procurement state
  const [awardModalOpen, setAwardModalOpen] = useState(false);
  const [procurementToAward, setProcurementToAward] = useState<ProcurementItem | null>(null);
  const [awardFormData, setAwardFormData] = useState({
    winningBidder: '',
    winningAmount: 0,
    awardDate: new Date().toISOString().split('T')[0],
    awardNotes: ''
  });
  const [awardFile, setAwardFile] = useState<File | null>(null);
  const [awarding, setAwarding] = useState(false);
  
  // State for all users (for assignment and co-author dropdowns)
  const [allUsers, setAllUsers] = useState<Array<{id: string, fullName: string, role: string, assignedStaffId?: string}>>([]);
  
  // Fetch all users for assignment and co-author selection
  useEffect(() => {
    const fetchAllUsers = async () => {
      try {
        const data = await usersApi.getAll();
        const users = data.users?.map((u: any) => ({
          id: u.id || u._id,
          fullName: u.fullName,
          role: u.role,
          assignedStaffId: u.assignedStaffId
        })) || [];
        setAllUsers(users);
      } catch (err) {
        console.error('Failed to fetch users:', err);
      }
    };
    fetchAllUsers();
  }, []);

  // Get eligible co-authors (supervisors, admins, and peer staff)
  const getEligibleCoAuthors = (document: any) => {
    if (!currentUser || !allUsers.length) return [];
    
    const currentUserData = allUsers.find(u => u.id === currentUser.id);
    const supervisorId = currentUserData?.assignedStaffId;
    
    return allUsers.filter(u => {
      if (u.id === document?.createdBy) return false;
      if (u.id === currentUser.id) return false;
      
      const isLegislativeStaff = u.role === 'Legislative Staff';
      const isSupervisor = u.id === supervisorId;
      const hasSameSupervisor = u.assignedStaffId === supervisorId && u.assignedStaffId;
      
      // Include all supervisor and admin roles
      const isSupervisorOrAdmin = ['Vice Mayor', 'SB Member', 'Administrator', 'System Administrator'].includes(u.role);
      
      return isLegislativeStaff || isSupervisor || hasSameSupervisor || isSupervisorOrAdmin;
    });
  };

  // Document builder state
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isTemplateSelectOpen, setIsTemplateSelectOpen] = useState(false);
  const [templates, setTemplates] = useState<Array<{id: string; templateName: string; type: string}>>([]);
  const editorRef = useRef<HTMLDivElement>(null);

  // Set editor content when builder opens
  useEffect(() => {
    if (isBuilderOpen && editorRef.current) {
      editorRef.current.innerHTML = formData.content || '<p><br></p>';
    }
  }, [isBuilderOpen]);
  
  // Page layout state
  const [pageSize, setPageSize] = useState<'letter' | 'legal' | 'a4'>('letter');
  const [pageOrientation, setPageOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pageMargins, setPageMargins] = useState({ top: 72, bottom: 72, left: 72, right: 72 });

  // Zoom state
  const [zoomLevel, setZoomLevel] = useState(100);
  const zoomIn = () => setZoomLevel(prev => Math.min(prev + 10, 200));
  const zoomOut = () => setZoomLevel(prev => Math.max(prev - 10, 50));
  const zoomFit = () => setZoomLevel(100);

  // Text formatting state
  const [textFormatting, setTextFormatting] = useState({
    fontFamily: 'Times New Roman',
    fontSize: 12,
    fontWeight: 'normal',
    color: '#000000',
    lineHeight: 1.5
  });
  
  // Image elements state
  const [imageElements, setImageElements] = useState<Array<{
    id: string;
    src: string;
    alt: string;
    x: number;
    y: number;
    width: number;
    height: number;
    locked?: boolean;
    gridfsId?: string;
  }>>([]);

  // Get current user for role checking
  const currentUser = authApi.getUser();
  const isAdmin = authApi.isAdmin(); // Check if user is System Administrator or Administrator
  const isSystemAdmin = currentUser?.role === 'System Administrator';
  const isLegislativeStaff = currentUser?.role === 'Legislative Staff';
  const isViceMayor = currentUser?.role === 'Vice Mayor';
  const isSBMember = currentUser?.role === 'SB Member';
  const canRequestApproval = isLegislativeStaff || isViceMayor || isSBMember;

  // Helper function to check if user can edit a procurement
  // Allows: creator, co-author, assigned user, or staff of creator
  const canEditDocument = (document: ProcurementItem) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    const isCreator = currentUser.id === document.createdBy;
    const isCoAuthor = document.coAuthors?.includes(currentUser.id);
    const isAssigned = currentUser.id === document.assignedTo;
    const isStaffOfCreator = currentUser.assignedStaffId === document.createdBy;

    return isCreator || isCoAuthor || isAssigned || isStaffOfCreator;
  };

  // Helper function to check if user can delete a procurement
  // Only creator, co-author, or System Admin can delete
  const canDeleteDocument = (document: ProcurementItem) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    const isCreator = currentUser.id === document.createdBy;
    const isCoAuthor = document.coAuthors?.includes(currentUser.id);

    return isCreator || isCoAuthor;
  };

  // Helper function to check if user can manage co-authors
  // Only creator or System Admin can add/remove co-authors
  const canManageCoAuthors = (document: ProcurementItem) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    return currentUser.id === document.createdBy;
  };

  // Approval request state for Legislative Staff
  const [approvalRequestModalOpen, setApprovalRequestModalOpen] = useState(false);
  const [procurementToRequest, setProcurementToRequest] = useState<ProcurementItem | null>(null);
  const [supervisors, setSupervisors] = useState<Array<{id: string; fullName: string; role: string}>>([]);
  const [selectedSupervisor, setSelectedSupervisor] = useState('');
  const [requestNotes, setRequestNotes] = useState('');

  // Co-author management state
  const [coAuthorModalOpen, setCoAuthorModalOpen] = useState(false);
  const [procurementForCoAuthors, setProcurementForCoAuthors] = useState<ProcurementItem | null>(null);
  const [coAuthors, setCoAuthors] = useState<Array<{id: string, fullName: string, role: string, email?: string}>>([]);
  const [selectedCoAuthorId, setSelectedCoAuthorId] = useState('');
  const [isManagingCoAuthors, setIsManagingCoAuthors] = useState(false);

  // Fetch procurements
  const loadProcurements = useCallback(async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (filterStatus !== 'All') params.status = filterStatus;
      if (filterCategory !== 'All') params.category = filterCategory;
      if (searchTerm) params.search = searchTerm;

      console.log('Fetching procurements with params:', params);
      const response = await procurementsAdminApi.getAll(params);
      console.log('Procurements API response:', response);
      setProcurements(response.procurements || []);
    } catch (error) {
      console.error('Error loading procurements:', error);
      showNotification('Failed to load procurements', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterCategory, searchTerm]);

  // Initial data fetch on component mount
  useEffect(() => {
    loadProcurements();
  }, []);

  // Fetch when filters change
  useEffect(() => {
    loadProcurements();
  }, [filterStatus, filterCategory, searchTerm]);

  // Refresh data when page becomes visible (user returns to tab)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        console.log('Page became visible, refreshing procurements...');
        loadProcurements();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // Auto-refresh data every 30 seconds to ensure consistency
  useEffect(() => {
    const interval = setInterval(() => {
      loadProcurements();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  // Filter procurements locally for search
  const filteredProcurements = procurements.filter(item => {
    const matchesSearch = !searchTerm || 
      item.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.department?.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Open': return 'bg-green-100 text-green-800';
      case 'Closed': return 'bg-gray-100 text-gray-800';
      case 'Awarded': return 'bg-blue-100 text-blue-800';
      case 'Cancelled': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-PH', {
      style: 'currency',
      currency: 'PHP',
      minimumFractionDigits: 0
    }).format(amount);
  };

  const resetForm = () => {
    setFormData({
      title: '',
      category: 'Goods',
      department: '',
      budget: 0,
      status: 'Open',
      datePosted: new Date().toISOString().split('T')[0],
      deadline: '',
      description: '',
      content: '',
      winningBidder: '',
      winningAmount: 0,
      isPublic: true,
      assignedTo: ''
    });
    setSelectedFiles([]);
  };

  const handleAdd = async () => {
    if (!formData.title) {
      showNotification('Title is required', 'error');
      return;
    }

    try {
      setSaving(true);
      const procurementData = {
        ...formData,
        documents: []
      };

      await procurementsAdminApi.create(procurementData);
      showNotification('Procurement created successfully', 'success');
      setShowModal(false);
      setIsBuilderOpen(false);
      resetForm();
      loadProcurements();
    } catch (error) {
      console.error('Error creating procurement:', error);
      showNotification('Failed to create procurement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async () => {
    if (!editingProcurement || !formData.title) return;

    try {
      setSaving(true);
      
      // If there are files to upload, use FormData
      if (selectedFiles.length > 0) {
        const formDataToSend = new FormData();
        Object.keys(formData).forEach(key => {
          if (formData[key as keyof typeof formData] !== undefined) {
            formDataToSend.append(key, String(formData[key as keyof typeof formData]));
          }
        });
        selectedFiles.forEach(file => {
          formDataToSend.append('documents', file);
        });
        await procurementsAdminApi.updateWithDocuments(editingProcurement.id, formDataToSend);
      } else {
        await procurementsAdminApi.update(editingProcurement.id, formData);
      }
      
      showNotification('Procurement updated successfully', 'success');
      setShowModal(false);
      setIsBuilderOpen(false);
      setEditingProcurement(null);
      resetForm();
      loadProcurements();
    } catch (error) {
      console.error('Error updating procurement:', error);
      showNotification('Failed to update procurement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this procurement?')) return;

    try {
      await procurementsAdminApi.delete(id);
      showNotification('Procurement deleted successfully', 'success');
      loadProcurements();
    } catch (error) {
      console.error('Error deleting procurement:', error);
      showNotification('Failed to delete procurement', 'error');
    }
  };

  // Co-author management functions
  const openCoAuthorModal = async (procurement: ProcurementItem) => {
    setProcurementForCoAuthors(procurement);
    setCoAuthorModalOpen(true);
    setSelectedCoAuthorId('');
    await loadCoAuthors(procurement.id);
  };

  const loadCoAuthors = async (procurementId: string) => {
    try {
      setIsManagingCoAuthors(true);
      const response = await procurementsAdminApi.getCoAuthors(procurementId);
      setCoAuthors(response.coAuthors || []);
    } catch (error: any) {
      showNotification(error.message || 'Failed to load co-authors', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  const handleAddCoAuthor = async () => {
    if (!procurementForCoAuthors || !selectedCoAuthorId) return;

    try {
      setIsManagingCoAuthors(true);
      await procurementsAdminApi.addCoAuthor(procurementForCoAuthors.id, selectedCoAuthorId);
      showNotification('Co-author added successfully', 'success');
      setSelectedCoAuthorId('');
      await loadCoAuthors(procurementForCoAuthors.id);
      loadProcurements(); // Refresh to update coAuthors in list
    } catch (error: any) {
      showNotification(error.message || 'Failed to add co-author', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  const handleRemoveCoAuthor = async (userId: string) => {
    if (!procurementForCoAuthors) return;

    try {
      setIsManagingCoAuthors(true);
      await procurementsAdminApi.removeCoAuthor(procurementForCoAuthors.id, userId);
      showNotification('Co-author removed successfully', 'success');
      await loadCoAuthors(procurementForCoAuthors.id);
      loadProcurements(); // Refresh to update coAuthors in list
    } catch (error: any) {
      showNotification(error.message || 'Failed to remove co-author', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  // Fetch bids for a procurement
  const fetchBids = async (procurementId: string) => {
    try {
      setLoadingBids(true);
      const response = await fetch(`${API_BASE_URL}/procurements/${procurementId}/bids`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('admin_token')}`
        }
      });
      if (!response.ok) throw new Error('Failed to fetch bids');
      const data = await response.json();
      setBids(data.bids || []);
    } catch (error) {
      console.error('Error fetching bids:', error);
      showNotification('Failed to load bids', 'error');
    } finally {
      setLoadingBids(false);
    }
  };

  // Open bids modal
  const openBidsModal = (procurement: ProcurementItem) => {
    setSelectedProcurementForBids(procurement);
    setBidsModalOpen(true);
    setReviewNotes('');
    fetchBids(procurement.id);
  };

  // Review bid (accept or reject)
  const handleReviewBid = async (bidId: string, status: 'Accepted' | 'Rejected') => {
    if (!selectedProcurementForBids) return;

    try {
      setProcessingBidId(bidId);
      const response = await fetch(`${API_BASE_URL}/procurements/${selectedProcurementForBids.id}/bids/${bidId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('admin_token')}`
        },
        body: JSON.stringify({ status, notes: reviewNotes })
      });

      if (!response.ok) throw new Error('Failed to update bid');

      showNotification(`Bid ${status.toLowerCase()} successfully`, 'success');
      setReviewNotes('');
      fetchBids(selectedProcurementForBids.id);
      loadProcurements(); // Refresh to update procurement status if bid was accepted
    } catch (error) {
      console.error('Error reviewing bid:', error);
      showNotification('Failed to review bid', 'error');
    } finally {
      setProcessingBidId(null);
    }
  };

  // Open award modal
  const openAwardModal = (procurement: ProcurementItem) => {
    setProcurementToAward(procurement);
    // Pre-fill with accepted bid data if available
    const acceptedBid = bids.find(b => b.status === 'Accepted');
    if (acceptedBid) {
      setAwardFormData({
        winningBidder: acceptedBid.companyName,
        winningAmount: acceptedBid.bidAmount,
        awardDate: new Date().toISOString().split('T')[0],
        awardNotes: ''
      });
    } else {
      setAwardFormData({
        winningBidder: procurement.winningBidder || '',
        winningAmount: procurement.winningAmount || 0,
        awardDate: new Date().toISOString().split('T')[0],
        awardNotes: ''
      });
    }
    setAwardFile(null);
    setAwardModalOpen(true);
  };

  // Handle award procurement
  const handleAwardProcurement = async () => {
    if (!procurementToAward || !awardFormData.winningBidder) {
      showNotification('Winning bidder name is required', 'error');
      return;
    }

    try {
      setAwarding(true);
      const formData = new FormData();
      formData.append('status', 'Awarded');
      formData.append('winningBidder', awardFormData.winningBidder);
      formData.append('winningAmount', String(awardFormData.winningAmount));
      formData.append('awardDate', awardFormData.awardDate);
      formData.append('awardNotes', awardFormData.awardNotes);
      if (awardFile) {
        formData.append('documents', awardFile);
      }

      await procurementsAdminApi.updateWithDocuments(procurementToAward.id, formData);
      showNotification('Procurement awarded successfully', 'success');
      setAwardModalOpen(false);
      setProcurementToAward(null);
      setAwardFile(null);
      loadProcurements();
    } catch (error) {
      console.error('Error awarding procurement:', error);
      showNotification('Failed to award procurement', 'error');
    } finally {
      setAwarding(false);
    }
  };

  // Print document function - shows full builder content with images
  const handlePrintDocument = (procurement: ProcurementItem) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    // Build image elements HTML if they exist
    let imagesHtml = '';
    if (procurement.imageElements && procurement.imageElements.length > 0) {
      imagesHtml = procurement.imageElements.map(img => `
        <div style="position:absolute;left:${img.x}px;top:${img.y}px;width:${img.width}px;height:auto;z-index:10;">
          <img src="${img.src}" alt="${img.alt}" style="width:100%;height:auto;display:block;" />
        </div>
      `).join('');
    }

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${procurement.title}</title>
        <style>
          @page { size: letter; margin: 0; }
          * { box-sizing: border-box; }
          body { 
            font-family: 'Times New Roman', Times, serif; 
            font-size: 12pt; 
            line-height: 1.6; 
            max-width: 8.5in; 
            margin: 0 auto; 
            padding: 0;
            color: #000;
          }
          
          /* Builder content styles - matches document builder */
          .builder-content {
            width: 816px;
            min-height: 1056px;
            padding: 72px;
            position: relative;
            margin: 0 auto;
          }
          
          .builder-content img {
            max-width: 100%;
            height: auto;
          }
          
          .builder-content table {
            width: 100%;
            border-collapse: collapse;
            margin: 1em 0;
          }
          
          .builder-content table td,
          .builder-content table th {
            border: 1px solid #000;
            padding: 8px;
          }
          
          .builder-content p {
            margin: 0.5em 0;
          }
          
          @media print {
            body { padding: 0; margin: 0; }
            .no-print { display: none !important; }
          }
        </style>
      </head>
      <body>
        <!-- Full Builder Content with Images -->
        <div class="builder-content">
          ${imagesHtml}
          ${procurement.content || procurement.description || '<p>No content available</p>'}
        </div>

        <div class="no-print" style="margin-top: 2em; text-align: center; padding: 2em; background: #f5f5f5; border-radius: 8px;">
          <p style="margin-bottom: 1em; color: #666;">This is a preview. Click below to print the official document.</p>
          <button onclick="window.print()" style="padding: 12px 30px; font-size: 14px; cursor: pointer; background: #2563eb; color: white; border: none; border-radius: 6px; font-weight: bold;">
            Print Document
          </button>
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(printContent);
    printWindow.document.close();
  };

  const handleDeleteDocument = async (procurementId: string, filename: string) => {
    if (!window.confirm('Remove this document?')) return;

    try {
      await procurementsAdminApi.deleteDocument(procurementId, filename);
      loadProcurements();
    } catch (error) {
      console.error('Error removing document:', error);
      alert('Failed to remove document');
    }
  };

  // Handle opening approval request modal for Legislative Staff
  const handleOpenApprovalRequest = async (procurement: ProcurementItem) => {
    setProcurementToRequest(procurement);
    setApprovalRequestModalOpen(true);
    setSelectedSupervisor('');
    setRequestNotes('');
    
    // Load Administrators only
    try {
      const response = await fetch('/api/users');
      const data = await response.json();
      const admins = (data.users || []).filter((u: any) => u.role === 'Administrator' || u.role === 'System Administrator');
      setSupervisors(admins);
    } catch (error) {
      console.error('Error loading administrators:', error);
      setSupervisors([]);
    }
  };

  // Handle submitting approval request
  const handleSubmitApprovalRequest = async () => {
    if (!procurementToRequest || !selectedSupervisor) {
      alert('Please select a supervisor');
      return;
    }
    
    try {
      await approvalRequestsApi.create({
        documentId: procurementToRequest.id,
        documentType: 'procurements',
        requestedTo: selectedSupervisor,
        notes: requestNotes
      });
      alert('Approval request sent successfully');
      setApprovalRequestModalOpen(false);
      setProcurementToRequest(null);
      setSelectedSupervisor('');
      setRequestNotes('');
    } catch (error: any) {
      alert(error.message || 'Failed to send approval request');
    }
  };

  const openEditModal = (procurement: ProcurementItem) => {
    setEditingProcurement(procurement);
    setFormData({
      title: procurement.title,
      category: procurement.category,
      department: procurement.department,
      budget: procurement.budget,
      status: procurement.status,
      datePosted: procurement.datePosted,
      deadline: procurement.deadline,
      description: procurement.description,
      content: procurement.content || '',
      winningBidder: procurement.winningBidder,
      winningAmount: procurement.winningAmount,
      isPublic: procurement.isPublic !== undefined ? procurement.isPublic : true,
      assignedTo: procurement.assignedTo || ''
    });
    setSelectedFiles([]);
    setShowModal(true);
  };

  const openAddModal = () => {
    setEditingProcurement(null);
    resetForm();
    setShowModal(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setSelectedFiles(Array.from(e.target.files));
    }
  };

  // Apply formatting to selected text
  const applyFormatting = (command: string, value: string = '') => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand(command, false, value);
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
    }
  };

  // Apply bullet style from Bullet Library
  const applyBulletStyle = (style: string, custom?: string) => {
    if (editorRef.current) {
      editorRef.current.focus();
      
      setTimeout(() => {
        try {
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return;
          
          const range = selection.getRangeAt(0);
          let container = range.commonAncestorContainer as HTMLElement;
          
          if (container.nodeType === Node.TEXT_NODE) {
            container = container.parentElement as HTMLElement;
          }
          
          const listElement = container.closest('ul');
          
          if (listElement) {
            if (custom) {
              listElement.style.listStyleType = 'none';
              Array.from(listElement.children).forEach((li) => {
                (li as HTMLElement).style.position = 'relative';
                (li as HTMLElement).style.paddingLeft = '1.5em';
                let bulletChar = custom === 'arrow' ? '→' : custom === 'diamond' ? '◆' : '✓';
                (li as HTMLElement).style.setProperty('--bullet-content', `"${bulletChar}"`);
                (li as HTMLElement).classList.add('custom-bullet');
              });
            } else {
              listElement.style.listStyleType = style;
              Array.from(listElement.children).forEach((li) => {
                (li as HTMLElement).style.listStyleType = '';
                (li as HTMLElement).style.position = '';
                (li as HTMLElement).style.paddingLeft = '';
                (li as HTMLElement).style.removeProperty('--bullet-content');
                (li as HTMLElement).classList.remove('custom-bullet');
              });
            }
          } else {
            document.execCommand('insertUnorderedList', false, '');
            if (!editorRef.current) return;
            const newList = editorRef.current.querySelector('ul');
            if (newList) {
              if (custom) {
                newList.style.listStyleType = 'none';
                Array.from(newList.children).forEach((li) => {
                  (li as HTMLElement).style.position = 'relative';
                  (li as HTMLElement).style.paddingLeft = '1.5em';
                  let bulletChar = custom === 'arrow' ? '→' : custom === 'diamond' ? '◆' : '✓';
                  (li as HTMLElement).style.setProperty('--bullet-content', `"${bulletChar}"`);
                  (li as HTMLElement).classList.add('custom-bullet');
                });
              } else {
                newList.style.listStyleType = style;
              }
            }
          }
          
          if (!editorRef.current) return;
          setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
        } catch (e) {
          console.error('Bullet style error:', e);
        }
      }, 10);
    }
  };

  // Apply numbering style from Numbering Library
  const applyNumberingStyle = (style: string) => {
    if (editorRef.current) {
      editorRef.current.focus();
      
      setTimeout(() => {
        try {
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return;
          
          const range = selection.getRangeAt(0);
          let container = range.commonAncestorContainer as HTMLElement;
          
          if (container.nodeType === Node.TEXT_NODE) {
            container = container.parentElement as HTMLElement;
          }
          
          const listElement = container.closest('ol');
          
          if (listElement) {
            listElement.style.listStyleType = style;
          } else {
            document.execCommand('insertOrderedList', false, '');
            const newList = editorRef.current?.querySelector('ol:last-child') as HTMLElement | null;
            if (newList) {
              newList.style.listStyleType = style;
            }
          }
          
          if (!editorRef.current) return;
          setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
        } catch (e) {
          console.error('Numbering style error:', e);
        }
      }, 10);
    }
  };

  // Apply font size to selected text
  const applyFontSize = (size: number) => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('fontSize', false, '7');
      const fontElements = editorRef.current.querySelectorAll('font[size="7"]');
      fontElements.forEach((el: Element) => {
        el.removeAttribute('size');
        (el as HTMLElement).style.fontSize = size + 'pt';
      });
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
    }
  };

  // Insert table function
  const insertTable = (rows: number, cols: number) => {
    if (editorRef.current) {
      editorRef.current.focus();
      let tableHtml = '<table style="width:100%;border-collapse:collapse;margin:10px 0;table-layout:fixed;">';
      tableHtml += '<colgroup>';
      for (let j = 0; j < cols; j++) {
        tableHtml += '<col style="width:' + (100/cols) + '%;">';
      }
      tableHtml += '</colgroup>';
      for (let i = 0; i < rows; i++) {
        tableHtml += '<tr>';
        for (let j = 0; j < cols; j++) {
          tableHtml += '<td style="border:1px solid #000;padding:8px;position:relative;user-select:text;-webkit-user-select:text;cursor:text;" class="table-cell">&nbsp;</td>';
        }
        tableHtml += '</tr>';
      }
      tableHtml += '</table><p><br></p>';
      document.execCommand('insertHTML', false, tableHtml);
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
      setTimeout(() => {
        makeTablesResizable();
      }, 50);
    }
  };

  // Enhanced table functions
  const makeTablesResizable = () => {
    if (!editorRef.current) return;
    
    const tables = editorRef.current.querySelectorAll('table');
    tables.forEach((table) => {
      const tableEl = table as HTMLElement;
      
      // Make table draggable
      makeTableDraggable(tableEl);
      
      const cells = table.querySelectorAll('td, th');
      const rows = table.querySelectorAll('tr');
      const cols = table.querySelectorAll('col');
      
      cells.forEach((cell) => {
        const cellEl = cell as HTMLElement;
        cellEl.style.position = 'relative';
        
        const existingHandles = cellEl.querySelectorAll('.resize-handle');
        existingHandles.forEach(h => h.remove());
        
        const sides = ['top', 'right', 'bottom', 'left'] as const;
        
        sides.forEach((side) => {
          const handle = document.createElement('div');
          handle.className = 'resize-handle';
          
          if (side === 'top' || side === 'bottom') {
            handle.style.cssText = `position:absolute;${side}:0;left:0;width:100%;height:5px;cursor:row-resize;z-index:20;background:transparent;`;
          } else {
            handle.style.cssText = `position:absolute;${side}:0;top:0;width:5px;height:100%;cursor:col-resize;z-index:20;background:transparent;`;
          }
          
          let startX = 0, startY = 0, startWidth = 0, startHeight = 0;
          
          handle.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            startX = e.clientX;
            startY = e.clientY;
            startWidth = cellEl.offsetWidth;
            startHeight = cellEl.offsetHeight;
            
            const cellIndex = Array.from(cellEl.parentElement?.children || []).indexOf(cellEl);
            
            const handleMouseMove = (moveEvent: MouseEvent) => {
              if (side === 'left' || side === 'right') {
                const dx = moveEvent.clientX - startX;
                const newWidth = Math.max(30, startWidth + (side === 'right' ? dx : -dx));
                
                rows.forEach((row) => {
                  const rowCells = row.querySelectorAll('td, th');
                  if (rowCells[cellIndex]) {
                    (rowCells[cellIndex] as HTMLElement).style.width = newWidth + 'px';
                    (rowCells[cellIndex] as HTMLElement).style.minWidth = newWidth + 'px';
                  }
                });
                
                if (cols[cellIndex]) {
                  cols[cellIndex].style.width = newWidth + 'px';
                }
              } else {
                const dy = moveEvent.clientY - startY;
                const newHeight = Math.max(20, startHeight + (side === 'bottom' ? dy : -dy));
                
                const currentRow = cellEl.parentElement as HTMLElement;
                if (currentRow) {
                  currentRow.style.height = newHeight + 'px';
                }
              }
            };
            
            const handleMouseUp = () => {
              document.removeEventListener('mousemove', handleMouseMove);
              document.removeEventListener('mouseup', handleMouseUp);
              if (editorRef.current) {
                setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
              }
            };
            
            document.addEventListener('mousemove', handleMouseMove);
            document.addEventListener('mouseup', handleMouseUp);
          });
          
          cellEl.appendChild(handle);
        });
      });
    });
  };

  const makeTableDraggable = (tableEl: HTMLElement) => {
    let isDragging = false;
    let startX = 0, startY = 0;
    let initialLeft = 0, initialTop = 0;
    
    const existingHandle = tableEl.querySelector('.table-drag-handle');
    if (existingHandle) existingHandle.remove();
    
    const dragHandle = document.createElement('div');
    dragHandle.className = 'table-drag-handle';
    dragHandle.innerHTML = '⋮⋮';
    dragHandle.style.cssText = 'position:absolute;top:-20px;left:0;background:#4b5563;color:white;padding:2px 6px;border-radius:3px;cursor:move;font-size:12px;z-index:30;user-select:none;';
    dragHandle.title = 'Drag to move table';
    
    dragHandle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      
      // Get the editor container for boundary constraints
      const editorContainer = editorRef.current;
      const containerRect = editorContainer?.getBoundingClientRect();
      const tableRect = tableEl.getBoundingClientRect();
      
      // Store initial position relative to the table's current offset
      const computedStyle = window.getComputedStyle(tableEl);
      initialLeft = parseInt(computedStyle.left) || 0;
      initialTop = parseInt(computedStyle.top) || 0;
      
      tableEl.style.position = 'relative';
      tableEl.style.cursor = 'move';
      
      const handleMouseMove = (moveEvent: MouseEvent) => {
        if (!isDragging) return;
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        
        // Calculate new position with boundaries
        let newLeft = initialLeft + dx;
        let newTop = initialTop + dy;
        
        // Constrain to editor boundaries (prevent going too far)
        if (containerRect) {
          const maxLeft = containerRect.width - tableRect.width;
          const maxTop = containerRect.height - tableRect.height;
          
          // Allow some negative values but not too much
          newLeft = Math.max(-50, Math.min(newLeft, Math.max(0, maxLeft)));
          newTop = Math.max(-20, Math.min(newTop, Math.max(0, maxTop)));
        }
        
        tableEl.style.left = `${newLeft}px`;
        tableEl.style.top = `${newTop}px`;
      };
      
      const handleMouseUp = () => {
        isDragging = false;
        tableEl.style.cursor = 'default';
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
        if (editorRef.current) {
          setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
        }
      };
      
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    });
    
    tableEl.style.position = 'relative';
    tableEl.appendChild(dragHandle);
    
    tableEl.addEventListener('mouseenter', () => {
      dragHandle.style.display = 'block';
    });
    tableEl.addEventListener('mouseleave', () => {
      if (!isDragging) dragHandle.style.display = 'none';
    });
  };

  const insertTableRow = (position: 'above' | 'below') => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    let cell = range.commonAncestorContainer as HTMLElement;
    if (cell.nodeType === Node.TEXT_NODE) {
      cell = cell.parentElement as HTMLElement;
    }
    
    const row = cell.closest('tr');
    const table = cell.closest('table');
    if (!row || !table) return;
    
    const cellCount = row.children.length;
    const newRow = document.createElement('tr');
    for (let i = 0; i < cellCount; i++) {
      const newCell = document.createElement('td');
      newCell.style.cssText = 'border:1px solid #000;padding:8px;position:relative;';
      newCell.className = 'table-cell';
      newCell.innerHTML = '&nbsp;';
      newRow.appendChild(newCell);
    }
    
    if (position === 'above') {
      row.parentNode?.insertBefore(newRow, row);
    } else {
      row.parentNode?.insertBefore(newRow, row.nextSibling);
    }
    
    if (editorRef.current) {
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
      setTimeout(() => makeTablesResizable(), 50);
    }
  };

  const insertTableColumn = (position: 'left' | 'right') => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    let cell = range.commonAncestorContainer as HTMLElement;
    if (cell.nodeType === Node.TEXT_NODE) {
      cell = cell.parentElement as HTMLElement;
    }
    
    const row = cell.closest('tr');
    const table = cell.closest('table');
    if (!row || !table) return;
    
    const cellIndex = Array.from(row.children).indexOf(cell as Element);
    const rows = table.querySelectorAll('tr');
    
    rows.forEach((tr) => {
      const newCell = document.createElement('td');
      newCell.style.cssText = 'border:1px solid #000;padding:8px;position:relative;';
      newCell.className = 'table-cell';
      newCell.innerHTML = '&nbsp;';
      
      const targetCell = tr.children[cellIndex];
      if (targetCell) {
        if (position === 'left') {
          tr.insertBefore(newCell, targetCell);
        } else {
          tr.insertBefore(newCell, targetCell.nextSibling);
        }
      } else {
        tr.appendChild(newCell);
      }
    });
    
    if (editorRef.current) {
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
      setTimeout(() => makeTablesResizable(), 50);
    }
  };

  const deleteTableCell = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    let cell = range.commonAncestorContainer as HTMLElement;
    if (cell.nodeType === Node.TEXT_NODE) {
      cell = cell.parentElement as HTMLElement;
    }
    
    const td = cell.closest('td, th');
    if (td && td.parentNode) {
      const row = td.parentNode as HTMLTableRowElement;
      if (row.children.length <= 1) {
        if (row.parentNode) {
          row.parentNode.removeChild(row);
        }
      } else {
        row.removeChild(td);
      }
      
      if (editorRef.current) {
        setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
      }
    }
  };

  // Merge selected cells
  const mergeCells = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    let startCell = range.startContainer as HTMLElement;
    let endCell = range.endContainer as HTMLElement;
    
    if (startCell.nodeType === Node.TEXT_NODE) {
      startCell = startCell.parentElement as HTMLElement;
    }
    if (endCell.nodeType === Node.TEXT_NODE) {
      endCell = endCell.parentElement as HTMLElement;
    }
    
    const startTd = startCell.closest('td, th');
    const endTd = endCell.closest('td, th');
    
    if (!startTd || !endTd || startTd === endTd) return;
    
    const startRow = startTd.parentElement as HTMLTableRowElement;
    const endRow = endTd.parentElement as HTMLTableRowElement;
    const table = startTd.closest('table');
    
    if (!table || !startRow || !endRow) return;
    
    const rows = Array.from(table.querySelectorAll('tr'));
    const startRowIndex = rows.indexOf(startRow);
    const endRowIndex = rows.indexOf(endRow);
    const startCellIndex = Array.from(startRow.children).indexOf(startTd as HTMLTableCellElement);
    const endCellIndex = Array.from(endRow.children).indexOf(endTd as HTMLTableCellElement);
    
    const minRow = Math.min(startRowIndex, endRowIndex);
    const maxRow = Math.max(startRowIndex, endRowIndex);
    const minCol = Math.min(startCellIndex, endCellIndex);
    const maxCol = Math.max(startCellIndex, endCellIndex);
    
    const rowspan = maxRow - minRow + 1;
    const colspan = maxCol - minCol + 1;
    
    // Collect content from all cells
    let mergedContent = '';
    for (let r = minRow; r <= maxRow; r++) {
      const row = rows[r];
      for (let c = minCol; c <= maxCol; c++) {
        const cell = row.children[c] as HTMLTableCellElement;
        if (cell) {
          const content = cell.textContent || '';
          if (content.trim()) {
            mergedContent += (mergedContent ? ' ' : '') + content.trim();
          }
        }
      }
    }
    
    // Set rowspan and colspan on the start cell
    (startTd as HTMLTableCellElement).rowSpan = rowspan;
    (startTd as HTMLTableCellElement).colSpan = colspan;
    startTd.textContent = mergedContent || '\u00A0';
    
    // Remove other cells
    for (let r = minRow; r <= maxRow; r++) {
      const row = rows[r];
      for (let c = maxCol; c >= minCol; c--) {
        if (r === minRow && c === minCol) continue;
        const cell = row.children[c] as HTMLTableCellElement;
        if (cell) {
          row.removeChild(cell);
        }
      }
    }
    
    // Clear selection and update
    selection.removeAllRanges();
    if (editorRef.current) {
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
      setTimeout(() => makeTablesResizable(), 50);
    }
  };

  // Undo/Redo functions
  const handleUndo = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('undo', false, '');
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
    }
  };

  const handleRedo = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('redo', false, '');
      setFormData(prev => ({...prev, content: editorRef.current!.innerHTML}));
    }
  };

  // Template functions
  const loadTemplates = async () => {
    try {
      const response = await templatesAdminApi.getAll();
      // Filter only Procurement and Budget templates and include pageSize
      const procurementTemplates = (response.templates || [])
        .filter((t: any) => t.type === 'Procurement and Budget')
        .map((t: any) => ({
          id: t._id || t.id,
          templateName: t.templateName,
          type: t.type,
          pageSize: t.pageSize,
          pageOrientation: t.pageOrientation,
          pageMargins: t.pageMargins
        }));
      setTemplates(procurementTemplates);
    } catch (error) {
      console.error('Error loading templates:', error);
      setTemplates([]);
    }
  };

  const handleSelectTemplate = async (template?: any) => {
    setIsTemplateSelectOpen(false);
    
    if (template) {
      try {
        const response = await templatesAdminApi.getById(template.id);
        const fullTemplate = response.template;
        
        if (fullTemplate.pageSize) setPageSize(fullTemplate.pageSize);
        if (fullTemplate.pageOrientation) setPageOrientation(fullTemplate.pageOrientation);
        if (fullTemplate.pageMargins) setPageMargins(fullTemplate.pageMargins);
        
        let templateContent = fullTemplate.content || '<p><br></p>';
        
        if (fullTemplate.elements && fullTemplate.elements.length > 0) {
          // Get text elements
          const textElements = fullTemplate.elements
            .filter((el: any) => el.type === 'text' || el.type === 'placeholder')
            .map((el: any) => el.content ? `<p style="margin:0.5em 0;">${el.content}</p>` : '')
            .join('');
          
          if (textElements) templateContent = textElements;
          
          // Extract images into imageElements state
          const templateImages = fullTemplate.elements.filter((el: any) => el.type === 'image');
          if (templateImages.length > 0) {
            const loadedImages = templateImages.map((el: any) => {
              // Use gridfsId if available to construct proper API URL
              let imageSrc = el.imageUrl || '';
              if (el.gridfsId && !el.imageUrl?.startsWith('data:')) {
                // Use the gridfsId to fetch the image from the API
                imageSrc = `${API_BASE_URL}/files/gridfs/${el.gridfsId}`;
              } else if (imageSrc && !imageSrc.startsWith('data:') && !imageSrc.startsWith('http')) {
                imageSrc = getFileUrl(imageSrc);
              }
              return {
                id: el.id,
                src: imageSrc,
                alt: el.content || 'Image',
                x: el.x || 50,
                y: el.y || 50,
                width: el.width || 150,
                height: el.height || 100,
                locked: el.locked || false,
                gridfsId: el.gridfsId
              };
            });
            setImageElements(loadedImages);
          } else {
            setImageElements([]);
          }
        }
        
        setFormData(prev => ({...prev, content: templateContent}));
      } catch (error) {
        console.error('Error loading template:', error);
      }
    }
    setIsBuilderOpen(true);
  };

  const handleOpenBuilder = (procurement?: ProcurementItem) => {
    if (procurement) {
      setEditingProcurement(procurement);
      setFormData({
        title: procurement.title,
        category: procurement.category,
        department: procurement.department,
        budget: procurement.budget,
        status: procurement.status,
        datePosted: procurement.datePosted,
        deadline: procurement.deadline,
        description: procurement.description,
        content: procurement.content || '',
        winningBidder: procurement.winningBidder,
        winningAmount: procurement.winningAmount,
        isPublic: procurement.isPublic
      });
      if (procurement.imageElements && procurement.imageElements.length > 0) {
        setImageElements(procurement.imageElements);
      } else {
        setImageElements([]);
      }
    } else {
      setEditingProcurement(null);
      resetForm();
      setImageElements([]);
    }
    setIsBuilderOpen(true);
  };

  const handleCloseBuilder = () => {
    setIsBuilderOpen(false);
    setIsTemplateSelectOpen(false);
    setEditingProcurement(null);
    resetForm();
    setImageElements([]);
  };

  // Calculate budget summary
  const budgetSummary = {
    totalBudget: procurements.reduce((sum, p) => sum + (p.budget || 0), 0),
    totalAwarded: procurements
      .filter(p => p.status === 'Awarded')
      .reduce((sum, p) => sum + (p.winningAmount || p.budget || 0), 0),
    openCount: procurements.filter(p => p.status === 'Open').length,
    awardedCount: procurements.filter(p => p.status === 'Awarded').length
  };

  return (
    <div className="p-6">
      {/* Notification */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 px-6 py-3 rounded-lg shadow-lg transform transition-all duration-300 ${
          notification.type === 'success' ? 'bg-green-500 text-white' : 'bg-red-500 text-white'
        }`}>
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            )}
            <span className="font-medium">{notification.message}</span>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Procurements</h1>
          <p className="text-gray-600 mt-1">Manage procurement documents and processes</p>
        </div>
        <button
          onClick={() => { loadTemplates(); setIsTemplateSelectOpen(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Plus className="h-5 w-5" />
          Add Procurement
        </button>
      </div>

        {/* Status Tables */}
      <div className="space-y-8">
        {/* Pending/Draft Procurement Table */}
        {filteredProcurements.filter(p => p.status === 'Pending' || p.status === 'Draft' || !p.status).length > 0 && (
          <div className="bg-white rounded-xl shadow overflow-hidden">
            <div className="bg-yellow-50 px-6 py-3 border-b border-yellow-200">
              <h3 className="text-lg font-semibold text-yellow-800 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-yellow-500"></span>
                Pending/Draft ({filteredProcurements.filter(p => p.status === 'Pending' || p.status === 'Draft' || !p.status).length})
              </h3>
            </div>
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Title</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Category</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Visibility</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredProcurements.filter(p => p.status === 'Pending' || p.status === 'Draft' || !p.status).map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div>
                        <p className="font-medium text-gray-900">{item.title}</p>
                        <p className="text-sm text-gray-500">{item.department}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{item.category}</td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        item.status === 'Draft' || !item.status ? 'bg-gray-100 text-gray-800' :
                        item.status === 'Pending' ? 'bg-yellow-100 text-yellow-800' :
                        'bg-blue-100 text-blue-800'
                      }`}>
                        {item.status || 'Draft'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${item.isPublic ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                        {item.isPublic ? 'Public' : 'Private'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {canEditDocument(item) && (
                          <button onClick={() => handleOpenBuilder(item)} className="px-3 py-2 text-blue-600 hover:bg-blue-100 rounded flex items-center gap-1">
                            <Edit className="h-4 w-4" /><span className="text-sm">Edit</span>
                          </button>
                        )}
                        <button onClick={() => handlePrintDocument(item)} className="px-3 py-2 text-purple-600 hover:bg-purple-100 rounded flex items-center gap-1">
                          <Printer className="h-4 w-4" /><span className="text-sm">Print</span>
                        </button>
                        <button onClick={() => openBidsModal(item)} className="px-3 py-2 text-orange-600 hover:bg-orange-100 rounded flex items-center gap-1">
                          <FileText className="h-4 w-4" /><span className="text-sm">View Bids</span>
                        </button>
                        {canEditDocument(item) && (
                          <button onClick={() => openAwardModal(item)} className="px-3 py-2 text-yellow-600 hover:bg-yellow-100 rounded flex items-center gap-1">
                            <DollarSign className="h-4 w-4" /><span className="text-sm">Award</span>
                          </button>
                        )}
                        {item.documents && item.documents.length > 0 && (
                          <button onClick={() => { item.documents.forEach((doc, index) => { setTimeout(() => { const link = document.createElement('a'); link.href = `${STATIC_BASE_URL}${doc.url}`; link.download = doc.filename; document.body.appendChild(link); link.click(); document.body.removeChild(link); }, index * 500); }); showNotification(`Downloading ${item.documents.length} document(s)`, 'success'); }} className="px-3 py-2 text-indigo-600 hover:bg-indigo-100 rounded flex items-center gap-1">
                            <Download className="h-4 w-4" /><span className="text-sm">Download</span>
                          </button>
                        )}
                        {canDeleteDocument(item) && (
                          <button onClick={() => handleDelete(item.id)} className="px-3 py-2 text-red-600 hover:bg-red-100 rounded flex items-center gap-1">
                            <Trash2 className="h-4 w-4" /><span className="text-sm">Delete</span>
                          </button>
                        )}
                        {canManageCoAuthors(item) && (
                          <button onClick={() => openCoAuthorModal(item)} className="px-3 py-2 text-indigo-600 hover:bg-indigo-100 rounded flex items-center gap-1">
                            <UserPlus className="h-4 w-4" /><span className="text-sm">Add Author</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Published Procurement Table (includes Open) */}
        {filteredProcurements.filter(p => p.status === 'Published' || p.status === 'Open').length > 0 && (
          <div className="bg-white rounded-xl shadow overflow-hidden">
            <div className="bg-green-50 px-6 py-3 border-b border-green-200">
              <h3 className="text-lg font-semibold text-green-800 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-green-500"></span>
                Published ({filteredProcurements.filter(p => p.status === 'Published' || p.status === 'Open').length})
              </h3>
            </div>
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Title</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Category</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Visibility</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredProcurements.filter(p => p.status === 'Published' || p.status === 'Open').map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div>
                        <p className="font-medium text-gray-900">{item.title}</p>
                        <p className="text-sm text-gray-500">{item.department}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{item.category}</td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        item.status === 'Open' ? 'bg-emerald-100 text-emerald-800' :
                        item.status === 'Published' ? 'bg-green-100 text-green-800' :
                        'bg-blue-100 text-blue-800'
                      }`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${item.isPublic ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                        {item.isPublic ? 'Public' : 'Private'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {canEditDocument(item) && (
                          <button onClick={() => handleOpenBuilder(item)} className="px-3 py-2 text-blue-600 hover:bg-blue-100 rounded flex items-center gap-1">
                            <Edit className="h-4 w-4" /><span className="text-sm">Edit</span>
                          </button>
                        )}
                        <button onClick={() => handlePrintDocument(item)} className="px-3 py-2 text-purple-600 hover:bg-purple-100 rounded flex items-center gap-1">
                          <Printer className="h-4 w-4" /><span className="text-sm">Print</span>
                        </button>
                        <button onClick={() => openBidsModal(item)} className="px-3 py-2 text-orange-600 hover:bg-orange-100 rounded flex items-center gap-1">
                          <FileText className="h-4 w-4" /><span className="text-sm">View Bids</span>
                        </button>
                        {canEditDocument(item) && (
                          <button onClick={() => openAwardModal(item)} className="px-3 py-2 text-yellow-600 hover:bg-yellow-100 rounded flex items-center gap-1">
                            <DollarSign className="h-4 w-4" /><span className="text-sm">Award</span>
                          </button>
                        )}
                        {item.documents && item.documents.length > 0 && (
                          <button onClick={() => { item.documents.forEach((doc, index) => { setTimeout(() => { const link = document.createElement('a'); link.href = `${STATIC_BASE_URL}${doc.url}`; link.download = doc.filename; document.body.appendChild(link); link.click(); document.body.removeChild(link); }, index * 500); }); showNotification(`Downloading ${item.documents.length} document(s)`, 'success'); }} className="px-3 py-2 text-indigo-600 hover:bg-indigo-100 rounded flex items-center gap-1">
                            <Download className="h-4 w-4" /><span className="text-sm">Download</span>
                          </button>
                        )}
                        {canDeleteDocument(item) && (
                          <button onClick={() => handleDelete(item.id)} className="px-3 py-2 text-red-600 hover:bg-red-100 rounded flex items-center gap-1">
                            <Trash2 className="h-4 w-4" /><span className="text-sm">Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Awarded Procurement Table */}
        {filteredProcurements.filter(p => p.status === 'Awarded').length > 0 && (
          <div className="bg-white rounded-xl shadow overflow-hidden">
            <div className="bg-blue-50 px-6 py-3 border-b border-blue-200">
              <h3 className="text-lg font-semibold text-blue-800 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-blue-500"></span>
                Awarded ({filteredProcurements.filter(p => p.status === 'Awarded').length})
              </h3>
            </div>
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Title</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Category</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Winning Bidder</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredProcurements.filter(p => p.status === 'Awarded').map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div>
                        <p className="font-medium text-gray-900">{item.title}</p>
                        <p className="text-sm text-gray-500">{item.department}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{item.category}</td>
                    <td className="px-6 py-4">
                      <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                        Awarded
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div>
                        <p className="font-medium text-gray-900">{item.winningBidder}</p>
                        <p className="text-sm text-blue-600">{formatCurrency(item.winningAmount || 0)}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {canEditDocument(item) && (
                          <button onClick={() => handleOpenBuilder(item)} className="px-3 py-2 text-blue-600 hover:bg-blue-100 rounded flex items-center gap-1">
                            <Edit className="h-4 w-4" /><span className="text-sm">Edit</span>
                          </button>
                        )}
                        <button onClick={() => handlePrintDocument(item)} className="px-3 py-2 text-purple-600 hover:bg-purple-100 rounded flex items-center gap-1">
                          <Printer className="h-4 w-4" /><span className="text-sm">Print</span>
                        </button>
                        <button onClick={() => openBidsModal(item)} className="px-3 py-2 text-orange-600 hover:bg-orange-100 rounded flex items-center gap-1">
                          <FileText className="h-4 w-4" /><span className="text-sm">View Bids</span>
                        </button>
                        {item.documents && item.documents.length > 0 && (
                          <button onClick={() => { item.documents.forEach((doc, index) => { setTimeout(() => { const link = document.createElement('a'); link.href = `${STATIC_BASE_URL}${doc.url}`; link.download = doc.filename; document.body.appendChild(link); link.click(); document.body.removeChild(link); }, index * 500); }); showNotification(`Downloading ${item.documents.length} document(s)`, 'success'); }} className="px-3 py-2 text-indigo-600 hover:bg-indigo-100 rounded flex items-center gap-1">
                            <Download className="h-4 w-4" /><span className="text-sm">Download</span>
                          </button>
                        )}
                        {canDeleteDocument(item) && (
                          <button onClick={() => handleDelete(item.id)} className="px-3 py-2 text-red-600 hover:bg-red-100 rounded flex items-center gap-1">
                            <Trash2 className="h-4 w-4" /><span className="text-sm">Delete</span>
                          </button>
                        )}
                        {canManageCoAuthors(item) && (
                          <button onClick={() => openCoAuthorModal(item)} className="px-3 py-2 text-indigo-600 hover:bg-indigo-100 rounded flex items-center gap-1">
                            <UserPlus className="h-4 w-4" /><span className="text-sm">Add Author</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Cancelled Procurement Table */}
        {filteredProcurements.filter(p => p.status === 'Cancelled').length > 0 && (
          <div className="bg-white rounded-xl shadow overflow-hidden">
            <div className="bg-red-50 px-6 py-3 border-b border-red-200">
              <h3 className="text-lg font-semibold text-red-800 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-red-500"></span>
                Cancelled ({filteredProcurements.filter(p => p.status === 'Cancelled').length})
              </h3>
            </div>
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
                {filteredProcurements.filter(p => p.status === 'Cancelled').map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div>
                        <p className="font-medium text-gray-900">{item.title}</p>
                        <p className="text-sm text-gray-500">{item.department}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{item.category}</td>
                    <td className="px-6 py-4">
                      <span className="px-3 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-800">
                        Cancelled
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {canEditDocument(item) && (
                          <button onClick={() => handleOpenBuilder(item)} className="px-3 py-2 text-blue-600 hover:bg-blue-100 rounded flex items-center gap-1">
                            <Edit className="h-4 w-4" /><span className="text-sm">Edit</span>
                          </button>
                        )}
                        <button onClick={() => handlePrintDocument(item)} className="px-3 py-2 text-purple-600 hover:bg-purple-100 rounded flex items-center gap-1">
                          <Printer className="h-4 w-4" /><span className="text-sm">Print</span>
                        </button>
                        <button onClick={() => openBidsModal(item)} className="px-3 py-2 text-orange-600 hover:bg-orange-100 rounded flex items-center gap-1">
                          <FileText className="h-4 w-4" /><span className="text-sm">View Bids</span>
                        </button>
                        {item.documents && item.documents.length > 0 && (
                          <button onClick={() => { item.documents.forEach((doc, index) => { setTimeout(() => { const link = document.createElement('a'); link.href = `${STATIC_BASE_URL}${doc.url}`; link.download = doc.filename; document.body.appendChild(link); link.click(); document.body.removeChild(link); }, index * 500); }); showNotification(`Downloading ${item.documents.length} document(s)`, 'success'); }} className="px-3 py-2 text-indigo-600 hover:bg-indigo-100 rounded flex items-center gap-1">
                            <Download className="h-4 w-4" /><span className="text-sm">Download</span>
                          </button>
                        )}
                        {canDeleteDocument(item) && (
                          <button onClick={() => handleDelete(item.id)} className="px-3 py-2 text-red-600 hover:bg-red-100 rounded flex items-center gap-1">
                            <Trash2 className="h-4 w-4" /><span className="text-sm">Delete</span>
                          </button>
                        )}
                        {canManageCoAuthors(item) && (
                          <button onClick={() => openCoAuthorModal(item)} className="px-3 py-2 text-indigo-600 hover:bg-indigo-100 rounded flex items-center gap-1">
                            <UserPlus className="h-4 w-4" /><span className="text-sm">Add Author</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* No Results */}
        {!loading && filteredProcurements.length === 0 && (
          <div className="bg-white rounded-xl shadow p-8 text-center text-gray-500">
            <ShoppingCart className="h-12 w-12 mx-auto mb-3 text-gray-300" />
            <p>No procurements found</p>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-4 mb-6">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search procurements..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
        >
          <option value="All">All Status</option>
          {PROCUREMENT_STATUS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
        >
          <option value="All">All Categories</option>
          {PROCUREMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="p-6 border-b flex justify-between items-center">
              <h2 className="text-xl font-bold">
                {editingProcurement ? 'Edit Procurement' : 'Add New Procurement'}
              </h2>
              <button 
                onClick={() => setShowModal(false)}
                className="p-1 hover:bg-gray-100 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-hidden flex">
              {/* Left Side - Document Info */}
              <div className="w-1/3 border-r border-gray-200 overflow-y-auto p-6 bg-gray-50">
                <h3 className="text-lg font-semibold mb-4 text-gray-800">Document Info</h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
                    <input
                      type="text"
                      value={formData.title || ''}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                      placeholder="Enter procurement title"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                    <select
                      value={formData.category || 'Goods'}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                    >
                      {PROCUREMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                    <input
                      type="text"
                      value={formData.department || ''}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                      placeholder="Enter department"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Budget (PHP)</label>
                    <input
                      type="number"
                      value={formData.budget || ''}
                      onChange={(e) => setFormData({ ...formData, budget: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                      placeholder="0"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                      <select
                        value={formData.status || 'Open'}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                        className="w-full px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-sm"
                      >
                        {PROCUREMENT_STATUS.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    {isAdmin && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Visibility</label>
                        <select
                          value={formData.isPublic ? 'true' : 'false'}
                          onChange={(e) => setFormData({ ...formData, isPublic: e.target.value === 'true' })}
                          className="w-full px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-sm"
                        >
                          <option value="true">Public</option>
                          <option value="false">Private</option>
                        </select>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Date Posted</label>
                    <input
                      type="date"
                      value={formData.datePosted || ''}
                      onChange={(e) => setFormData({ ...formData, datePosted: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Deadline</label>
                    <input
                      type="date"
                      value={formData.deadline || ''}
                      onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                    <textarea
                      value={formData.description || ''}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                      placeholder="Enter procurement description"
                    />
                  </div>

                  {/* Awarded fields */}
                  {formData.status === 'Awarded' && (
                    <div className="p-3 bg-blue-100 rounded-lg space-y-3">
                      <p className="text-sm font-medium text-blue-800">Awarded Information</p>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Winning Bidder</label>
                        <input
                          type="text"
                          value={formData.winningBidder || ''}
                          onChange={(e) => setFormData({ ...formData, winningBidder: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-sm"
                          placeholder="Company name"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Winning Amount</label>
                        <input
                          type="number"
                          value={formData.winningAmount || ''}
                          onChange={(e) => setFormData({ ...formData, winningAmount: Number(e.target.value) })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-sm"
                          placeholder="0"
                        />
                      </div>
                    </div>
                  )}

                  {/* Documents */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Documents</label>
                    
                    {/* Existing documents */}
                    {editingProcurement?.documents && editingProcurement.documents.length > 0 && (
                      <div className="mb-3 space-y-2">
                        {editingProcurement.documents.map((doc, index) => (
                          <div key={index} className="flex items-center justify-between p-2 bg-white rounded border">
                            <div className="flex items-center gap-2">
                              <FileText className="h-4 w-4 text-gray-500" />
                              <span className="text-sm truncate max-w-[100px]">{doc.name}</span>
                            </div>
                            <div className="flex gap-1">
                              <a
                                href={`${STATIC_BASE_URL}${doc.url}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 text-blue-600 hover:bg-blue-100 rounded"
                              >
                                <Download className="h-3 w-3" />
                              </a>
                              <button
                                onClick={() => handleDeleteDocument(editingProcurement.id, doc.filename)}
                                className="p-1 text-red-600 hover:bg-red-100 rounded"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* File upload */}
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-3 text-center hover:border-blue-500 transition-colors bg-white">
                      <input
                        type="file"
                        multiple
                        onChange={handleFileChange}
                        className="hidden"
                        id="procurement-files"
                        accept=".pdf,.doc,.docx"
                      />
                      <label 
                        htmlFor="procurement-files"
                        className="cursor-pointer flex flex-col items-center"
                      >
                        <Upload className="h-6 w-6 text-gray-400 mb-1" />
                        <span className="text-xs text-gray-600">Upload documents</span>
                        <span className="text-xs text-gray-400">PDF, DOC, DOCX</span>
                      </label>
                    </div>
                    {selectedFiles.length > 0 && (
                      <div className="mt-2">
                        <p className="text-xs text-gray-600">Selected:</p>
                        {selectedFiles.map((file, index) => (
                          <p key={index} className="text-xs text-blue-600 truncate">{file.name}</p>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Side - Document Content */}
              <div className="w-2/3 overflow-y-auto p-6 bg-white">
                <h3 className="text-lg font-semibold mb-4 text-gray-800">Document Content</h3>
                <div className="space-y-4">
                  {/* Document Builder Preview */}
                  <div className="border border-gray-200 rounded-lg p-4 min-h-[400px] bg-white">
                    {editorRef.current?.innerHTML ? (
                      <div 
                        className="prose max-w-none"
                        dangerouslySetInnerHTML={{ __html: editorRef.current.innerHTML }}
                      />
                    ) : (
                      <div className="text-center text-gray-400 py-20">
                        <FileText className="h-16 w-16 mx-auto mb-4 text-gray-300" />
                        <p className="text-lg mb-2">No document content yet</p>
                        <p className="text-sm">Click &quot;Open Document Builder&quot; to create content</p>
                      </div>
                    )}
                  </div>
                  
                  {/* Open Builder Button */}
                  <button
                    onClick={() => setIsBuilderOpen(true)}
                    className="w-full py-3 border-2 border-dashed border-blue-300 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors flex items-center justify-center gap-2"
                  >
                    <FileText className="h-5 w-5" />
                    Open Document Builder
                  </button>
                </div>
              </div>
            </div>

            <div className="p-6 border-t flex justify-end gap-3">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
                disabled={saving}
              >
                Cancel
              </button>
              <button
                onClick={editingProcurement ? handleEdit : handleAdd}
                disabled={saving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingProcurement ? 'Save Changes' : 'Add Procurement'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Template Selection Modal */}
      {isTemplateSelectOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full p-6">
            <h2 className="text-xl font-semibold mb-4">Select Procurement Template</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Blank Page Option */}
              <button
                onClick={() => handleSelectTemplate(undefined)}
                className="p-6 border-2 border-dashed border-gray-300 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-all text-center"
              >
                <FileText className="h-10 w-10 mx-auto mb-3 text-gray-400" />
                <h3 className="font-medium text-gray-900">Blank Page</h3>
                <p className="text-sm text-gray-500 mt-1">Start from scratch</p>
              </button>
              {/* Template Options */}
              {templates.length > 0 ? (
                templates.map((template) => (
                  <button
                    key={template.id}
                    onClick={() => handleSelectTemplate(template)}
                    className="p-6 border-2 border-gray-200 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-all text-left"
                  >
                    <FileText className="h-8 w-8 mb-3 text-blue-500" />
                    <h3 className="font-medium text-gray-900">{template.templateName}</h3>
                    <p className="text-sm text-gray-500 mt-1">{template.type} Template</p>
                  </button>
                ))
              ) : (
                <div className="col-span-2 p-6 text-center text-gray-500">
                  No templates available. Create a Procurement template in the Templates section.
                </div>
              )}
            </div>
            <button
              onClick={() => setIsTemplateSelectOpen(false)}
              className="mt-4 px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Document Builder */}
      {isBuilderOpen && (
        <div className="fixed inset-0 bg-gray-900 z-50 flex flex-col">
          {/* Builder Header */}
          <div className="bg-white border-b px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button 
                onClick={handleCloseBuilder}
                className="text-gray-600 hover:text-gray-900 flex items-center gap-2"
              >
                <span className="text-lg">←</span> Back
              </button>
              <h2 className="font-semibold">
                {editingProcurement ? 'Edit Procurement' : 'New Procurement'}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {/* Zoom Controls */}
              <div className="flex items-center space-x-1 bg-gray-100 rounded-lg px-2 py-1">
                <button
                  onClick={zoomOut}
                  className="p-1.5 hover:bg-gray-200 rounded"
                  title="Zoom Out"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="text-sm font-medium min-w-[50px] text-center">{zoomLevel}%</span>
                <button
                  onClick={zoomIn}
                  className="p-1.5 hover:bg-gray-200 rounded"
                  title="Zoom In"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  onClick={zoomFit}
                  className="p-1.5 hover:bg-gray-200 rounded ml-1"
                  title="Fit to Screen"
                >
                  <Maximize className="h-4 w-4" />
                </button>
              </div>
              <button
                onClick={editingProcurement ? handleEdit : handleAdd}
                disabled={saving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save
              </button>
            </div>
          </div>

          {/* Main Builder Area */}
          <div className="flex-1 flex overflow-hidden">
            {/* LEFT Sidebar - Document Info */}
            <div className="w-72 bg-white border-r overflow-y-auto">
              {/* Document Info Section */}
              <div className="p-4 border-b bg-gray-50">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <FileText className="h-4 w-4 mr-2" />
                  Document Info
                </h3>
                
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Procurement Title</label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData(prev => ({...prev, title: e.target.value}))}
                      placeholder="Enter procurement title"
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Category</label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData(prev => ({...prev, category: e.target.value}))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      {PROCUREMENT_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData(prev => ({...prev, status: e.target.value as any}))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      {PROCUREMENT_STATUS.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Department</label>
                    <input
                      type="text"
                      value={formData.department || ''}
                      onChange={(e) => setFormData(prev => ({...prev, department: e.target.value}))}
                      placeholder="Enter department"
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Budget (PHP)</label>
                    <input
                      type="number"
                      value={formData.budget || ''}
                      onChange={(e) => setFormData(prev => ({...prev, budget: Number(e.target.value)}))}
                      placeholder="0"
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Deadline</label>
                    <input
                      type="date"
                      value={formData.deadline || ''}
                      onChange={(e) => setFormData(prev => ({...prev, deadline: e.target.value}))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Date Posted</label>
                    <input
                      type="date"
                      value={formData.datePosted || ''}
                      onChange={(e) => setFormData(prev => ({...prev, datePosted: e.target.value}))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Page Layout Section */}
              <div className="p-4 border-b bg-gray-50">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <LayoutTemplate className="h-4 w-4 mr-2" />
                  Page Layout
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Page Size</label>
                    <select
                      value={pageSize}
                      onChange={(e) => setPageSize(e.target.value as any)}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="letter">Letter (8.5&quot; x 11&quot;)</option>
                      <option value="legal">Legal (8.5&quot; x 14&quot;)</option>
                      <option value="a4">A4 (210mm x 297mm)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Orientation</label>
                    <select
                      value={pageOrientation}
                      onChange={(e) => setPageOrientation(e.target.value as 'portrait' | 'landscape')}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Margins</label>
                    <div className="grid grid-cols-2 gap-2 mt-1">
                      <button
                        onClick={() => setPageMargins({ top: 36, bottom: 36, left: 36, right: 36 })}
                        className={`p-2 text-xs rounded border ${pageMargins.top === 36 ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      >
                        <div className="font-medium">Narrow</div>
                        <div className="text-gray-500">0.5&quot; all</div>
                      </button>
                      <button
                        onClick={() => setPageMargins({ top: 72, bottom: 72, left: 72, right: 72 })}
                        className={`p-2 text-xs rounded border ${pageMargins.top === 72 ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      >
                        <div className="font-medium">Normal</div>
                        <div className="text-gray-500">1&quot; all</div>
                      </button>
                      <button
                        onClick={() => setPageMargins({ top: 72, bottom: 72, left: 54, right: 54 })}
                        className={`p-2 text-xs rounded border ${pageMargins.top === 72 && pageMargins.left === 54 ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      >
                        <div className="font-medium">Moderate</div>
                        <div className="text-gray-500">1&quot; T/B, 0.75&quot; L/R</div>
                      </button>
                      <button
                        onClick={() => setPageMargins({ top: 144, bottom: 144, left: 144, right: 144 })}
                        className={`p-2 text-xs rounded border ${pageMargins.top === 144 ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      >
                        <div className="font-medium">Wide</div>
                        <div className="text-gray-500">2&quot; all</div>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Center - Document Canvas with Multiple Pages */}
            <div className="flex-1 bg-gray-300 overflow-auto p-8">
              {/* Page Container - Multiple Pages Stack */}
              <div 
                className="flex flex-col gap-8 pb-8 origin-top"
                style={{
                  transform: `scale(${zoomLevel / 100})`,
                  transformOrigin: 'top center'
                }}
              >
                {/* Page 1 */}
                <div
                  className="relative bg-white shadow-2xl mx-auto border border-gray-400 page-container"
                  style={{
                    width: pageOrientation === 'portrait'
                      ? (pageSize === 'letter' ? '816px' : pageSize === 'legal' ? '816px' : '794px')
                      : (pageSize === 'letter' ? '1056px' : pageSize === 'legal' ? '1344px' : '1123px'),
                    minHeight: pageOrientation === 'portrait'
                      ? (pageSize === 'letter' ? '1056px' : pageSize === 'legal' ? '1344px' : '1123px')
                      : (pageSize === 'letter' ? '816px' : pageSize === 'legal' ? '816px' : '794px'),
                    paddingTop: `${pageMargins.top}px`,
                    paddingBottom: `${pageMargins.bottom}px`,
                    paddingLeft: `${pageMargins.left}px`,
                    paddingRight: `${pageMargins.right}px`,
                    boxShadow: '0 0 0 1px #d1d5db, 0 10px 25px -5px rgba(0, 0, 0, 0.3)'
                  }}
                >
                  {/* Page 1 Content Editor */}
                  <div
                    ref={editorRef}
                    className="w-full min-h-full focus:outline-none resolution-editor relative"
                    contentEditable
                    suppressContentEditableWarning
                    style={{
                      fontFamily: textFormatting.fontFamily,
                      lineHeight: textFormatting.lineHeight,
                      color: textFormatting.color,
                      direction: 'ltr',
                      unicodeBidi: 'normal',
                      textAlign: 'left',
                      minHeight: '100%',
                      cursor: 'text',
                      zIndex: 1
                    }}
                    onInput={(e) => {
                      const content = e.currentTarget.innerHTML;
                      setFormData(prev => ({...prev, content}));
                    }}
                  />

                  {/* Image Fields - Absolutely positioned on top of editor */}
                  {imageElements.map((img) => (
                    <div
                      key={img.id}
                      className="absolute"
                      style={{
                        left: `${img.x}px`,
                        top: `${img.y}px`,
                        width: `${img.width}px`,
                        height: 'auto',
                        zIndex: 10,
                        cursor: img.locked ? 'default' : 'move'
                      }}
                      data-image-id={img.id}
                      data-locked={img.locked}
                    >
                      <img
                        src={img.src}
                        alt={img.alt}
                        style={{
                          width: '100%',
                          height: 'auto',
                          display: 'block',
                          pointerEvents: 'none'
                        }}
                        draggable={false}
                      />
                      {img.locked && (
                        <div className="absolute top-0 right-0 bg-blue-500 text-white text-xs px-1 rounded-bl">
                          Locked
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Page 2 - show only when content exists */}
                {formData.content && formData.content.length > 100 && (
                  <div
                    className="relative bg-white shadow-2xl mx-auto border border-gray-400 page-container"
                    style={{
                      width: pageOrientation === 'portrait'
                        ? (pageSize === 'letter' ? '816px' : pageSize === 'legal' ? '816px' : '794px')
                        : (pageSize === 'letter' ? '1056px' : pageSize === 'legal' ? '1344px' : '1123px'),
                      minHeight: pageOrientation === 'portrait'
                        ? (pageSize === 'letter' ? '1056px' : pageSize === 'legal' ? '1344px' : '1123px')
                        : (pageSize === 'letter' ? '816px' : pageSize === 'legal' ? '816px' : '794px'),
                      paddingTop: `${pageMargins.top}px`,
                      paddingBottom: `${pageMargins.bottom}px`,
                      paddingLeft: `${pageMargins.left}px`,
                      paddingRight: `${pageMargins.right}px`,
                      boxShadow: '0 0 0 1px #d1d5db, 0 10px 25px -5px rgba(0, 0, 0, 0.3)'
                    }}
                  >
                    <div className="w-full h-full text-gray-400 flex items-center justify-center">
                      <p>Additional content continues here...</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Sidebar - Properties */}
            <div className="w-72 bg-white border-l overflow-y-auto">
              {/* File Upload Section */}
              <div className="p-4 border-b bg-gray-50">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <Upload className="h-4 w-4 mr-2" />
                  File Upload
                </h3>
                <div className="space-y-3">
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:border-blue-400 transition-colors">
                    <input
                      type="file"
                      onChange={handleFileChange}
                      className="hidden"
                      id="procurement-file-upload"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*"
                    />
                    <label
                      htmlFor="procurement-file-upload"
                      className="cursor-pointer flex flex-col items-center gap-2"
                    >
                      <Upload className="h-8 w-8 text-gray-400" />
                      <span className="text-sm text-gray-600">Click to upload file</span>
                      <span className="text-xs text-gray-400">PDF, Word, Excel, Images up to 50MB</span>
                    </label>
                    {selectedFiles.length > 0 && (
                      <div className="mt-3 space-y-1">
                        {selectedFiles.map((file, idx) => (
                          <div key={idx} className="p-2 bg-blue-50 rounded text-left flex items-center justify-between">
                            <div>
                              <p className="text-sm text-blue-800 font-medium truncate">{file.name}</p>
                              <p className="text-xs text-blue-600">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                            </div>
                            <button 
                              onClick={() => setSelectedFiles(prev => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-red-500 hover:bg-red-100 rounded"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Text Properties Section */}
              <div className="p-4 border-b">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <Palette className="h-4 w-4 mr-2" />
                  Text Properties
                </h3>
                
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Font Family</label>
                    <select
                      value={textFormatting.fontFamily}
                      onChange={(e) => setTextFormatting({...textFormatting, fontFamily: e.target.value})}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      {FONT_FAMILIES.map(font => (
                        <option key={font.value} value={font.value}>{font.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-medium text-gray-500 uppercase">Font Size</label>
                      <select
                        value={textFormatting.fontSize}
                        onChange={(e) => {
                          const newSize = parseInt(e.target.value);
                          setTextFormatting({...textFormatting, fontSize: newSize});
                          applyFontSize(newSize);
                        }}
                        className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                      >
                        {[8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 44, 48, 54, 60, 72].map(size => (
                          <option key={size} value={size}>{size} pt</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 uppercase">Text Color</label>
                      <input
                        type="color"
                        value={textFormatting.color}
                        onChange={(e) => {
                          setTextFormatting({...textFormatting, color: e.target.value});
                          applyFormatting('foreColor', e.target.value);
                        }}
                        className="w-full mt-1 h-10 px-2 border border-gray-300 rounded"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Highlight Color</label>
                    <div className="flex gap-1 mt-1">
                      {['#ffff00', '#00ff00', '#00ffff', '#ff00ff', '#ff0000', 'transparent'].map((color) => (
                        <button
                          key={color}
                          onClick={() => applyFormatting('hiliteColor', color === 'transparent' ? 'rgba(0,0,0,0)' : color)}
                          className="w-8 h-8 rounded border border-gray-300"
                          style={{ 
                            backgroundColor: color === 'transparent' ? 'white' : color,
                            backgroundImage: color === 'transparent' ? 'linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%, #ccc), linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%, #ccc)' : undefined,
                            backgroundSize: color === 'transparent' ? '10px 10px' : undefined,
                            backgroundPosition: color === 'transparent' ? '0 0, 5px 5px' : undefined
                          }}
                          title={color === 'transparent' ? 'No highlight' : color}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Text Style</label>
                    <div className="flex flex-wrap gap-2 mt-1">
                      <button
                        onClick={() => applyFormatting('bold')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Bold"
                      >
                        <Bold className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => applyFormatting('italic')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Italic"
                      >
                        <Italic className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => applyFormatting('underline')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Underline"
                      >
                        <span className="underline font-bold text-sm">U</span>
                      </button>
                      <button
                        onClick={() => applyFormatting('strikeThrough')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Strikethrough"
                      >
                        <span className="line-through font-bold text-sm">S</span>
                      </button>
                      <button
                        onClick={() => applyFormatting('superscript')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 text-xs"
                        title="Superscript"
                      >
                        x²
                      </button>
                      <button
                        onClick={() => applyFormatting('subscript')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 text-xs"
                        title="Subscript"
                      >
                        x₂
                      </button>
                      <button
                        onClick={() => applyFormatting('removeFormat')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Clear Formatting"
                      >
                        <span className="text-xs">Clear</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Alignment</label>
                    <div className="flex gap-2 mt-1">
                      <button
                        onClick={() => applyFormatting('justifyLeft')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Left"
                      >
                        <AlignLeft className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => applyFormatting('justifyCenter')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Center"
                      >
                        <AlignCenter className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => applyFormatting('justifyRight')}
                        className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        title="Right"
                      >
                        <AlignRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Indent</label>
                    <div className="flex gap-2 mt-1">
                      <button
                        onClick={() => applyFormatting('outdent')}
                        className="flex-1 p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 text-sm font-bold"
                        title="Decrease Indent"
                      >
                        ←
                      </button>
                      <button
                        onClick={() => applyFormatting('indent')}
                        className="flex-1 p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 text-sm font-bold"
                        title="Increase Indent"
                      >
                        →
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Undo / Redo</label>
                    <div className="flex gap-2 mt-1">
                      <button
                        onClick={handleUndo}
                        className="flex-1 p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 text-sm font-bold"
                        title="Undo (Ctrl+Z)"
                      >
                        ↶ Undo
                      </button>
                      <button
                        onClick={handleRedo}
                        className="flex-1 p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 text-sm font-bold"
                        title="Redo (Ctrl+Y)"
                      >
                        ↷ Redo
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bullet Library Section */}
              <div className="p-4 border-b bg-gray-50">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <List className="h-4 w-4 mr-2" />
                  Bullet Library
                </h3>
                <div className="space-y-3">
                  <label className="text-xs font-medium text-gray-500 uppercase">Select Bullet Style</label>
                  <div className="grid grid-cols-3 gap-1 mt-1">
                    {BULLET_LIBRARY.map((bullet) => (
                      <button
                        key={bullet.label}
                        onClick={() => applyBulletStyle(bullet.value, bullet.custom)}
                        className="p-2 text-xs bg-gray-100 hover:bg-blue-100 rounded flex flex-col items-center"
                        title={bullet.label}
                      >
                        <span className="text-lg leading-none">{bullet.symbol}</span>
                        <span className="text-[10px] text-gray-600 mt-1">{bullet.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Numbering Library Section */}
              <div className="p-4 border-b">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <ListOrdered className="h-4 w-4 mr-2" />
                  Numbering Library
                </h3>
                <div className="space-y-3">
                  <label className="text-xs font-medium text-gray-500 uppercase">Select Numbering Style</label>
                  <div className="grid grid-cols-2 gap-1 mt-1">
                    {NUMBERING_LIBRARY.map((numbering) => (
                      <button
                        key={numbering.value}
                        onClick={() => applyNumberingStyle(numbering.value)}
                        className="p-2 text-xs bg-gray-100 hover:bg-blue-100 rounded flex items-center gap-2"
                        title={numbering.label}
                      >
                        <span className="font-bold text-gray-700">{numbering.symbol}</span>
                        <span className="text-[10px] text-gray-600">{numbering.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Insert Table Section */}
              <div className="p-4 border-b">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <span className="mr-2">⊞</span>
                  Insert Table
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase flex items-center gap-1">
                      <Table className="h-3 w-3" />
                      Insert Table
                    </label>
                    <VisualTableSelector onSelect={insertTable} />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Table Options</label>
                    <div className="space-y-2 mt-1">
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          onClick={() => insertTableRow('above')}
                          className="p-1 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                          title="Insert Row Above"
                        >
                          ↑ Row Above
                        </button>
                        <button
                          onClick={() => insertTableRow('below')}
                          className="p-1 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                          title="Insert Row Below"
                        >
                          ↓ Row Below
                        </button>
                        <button
                          onClick={() => insertTableColumn('left')}
                          className="p-1 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                          title="Insert Column Left"
                        >
                          ← Col Left
                        </button>
                        <button
                          onClick={() => insertTableColumn('right')}
                          className="p-1 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                          title="Insert Column Right"
                        >
                          → Col Right
                        </button>
                      </div>
                      <button
                        onClick={mergeCells}
                        className="w-full p-1 text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 rounded"
                        title="Merge Selected Cells (select 2+ cells)"
                      >
                        ⊞ Merge Cells
                      </button>
                      <button
                        onClick={deleteTableCell}
                        className="w-full p-1 text-xs bg-red-50 hover:bg-red-100 text-red-600 rounded"
                        title="Delete Selected Cell/Row"
                      >
                        ✕ Delete Cell/Row
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Approval Request Modal - For Legislative Staff */}
      {approvalRequestModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setApprovalRequestModalOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Request Approval</h3>
              <p className="text-gray-600 mb-4">
                Send procurement "{procurementToRequest?.title}" for approval to an Administrator.
              </p>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">Select Administrator</label>
                <select
                  value={selectedSupervisor}
                  onChange={(e) => setSelectedSupervisor(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select Supervisor --</option>
                  {supervisors.map((supervisor) => (
                    <option key={supervisor.id} value={supervisor.id}>
                      {supervisor.fullName} ({supervisor.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">Notes (Optional)</label>
                <textarea
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  rows={3}
                  placeholder="Add any notes for the supervisor..."
                />
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => {
                    setApprovalRequestModalOpen(false);
                    setProcurementToRequest(null);
                    setSelectedSupervisor('');
                    setRequestNotes('');
                  }}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmitApprovalRequest}
                  disabled={!selectedSupervisor}
                  className={`px-4 py-2 text-white rounded-lg transition-colors ${
                    selectedSupervisor
                      ? 'bg-orange-600 hover:bg-orange-700'
                      : 'bg-gray-400 cursor-not-allowed'
                  }`}
                >
                  Send Request
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bids Management Modal */}
      {bidsModalOpen && selectedProcurementForBids && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-5xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="p-6 border-b flex justify-between items-center bg-blue-50">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Bid Applications</h2>
                <p className="text-sm text-gray-600 mt-1">{selectedProcurementForBids.title}</p>
              </div>
              <button onClick={() => setBidsModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="h-6 w-6" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-6">
              {loadingBids ? (
                <div className="text-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-500" />
                  <p className="text-gray-500 mt-2">Loading bids...</p>
                </div>
              ) : bids.length === 0 ? (
                <div className="text-center py-12 bg-gray-50 rounded-lg">
                  <FileText className="h-12 w-12 mx-auto text-gray-300 mb-3" />
                  <p className="text-gray-500">No bids have been submitted for this procurement yet.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-blue-50 px-4 py-2 rounded-lg text-sm text-blue-800">
                    Total Bids: {bids.length} | Pending: {bids.filter(b => b.status === 'Pending').length} | Accepted: {bids.filter(b => b.status === 'Accepted').length} | Rejected: {bids.filter(b => b.status === 'Rejected').length}
                  </div>
                  {bids.map((bid) => (
                    <div key={bid.id} className={`border rounded-lg p-4 ${bid.status === 'Accepted' ? 'border-green-300 bg-green-50' : bid.status === 'Rejected' ? 'border-red-300 bg-red-50' : 'border-gray-200'}`}>
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <h3 className="font-bold text-lg text-gray-900">{bid.companyName}</h3>
                          <p className="text-sm text-gray-600">Contact: {bid.contactPerson} | {bid.email} | {bid.phone}</p>
                          <p className="text-sm text-gray-500">Submitted: {new Date(bid.submittedAt).toLocaleDateString()}</p>
                        </div>
                        <div className="text-right">
                          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                            bid.status === 'Accepted' ? 'bg-green-100 text-green-800' :
                            bid.status === 'Rejected' ? 'bg-red-100 text-red-800' :
                            'bg-yellow-100 text-yellow-800'
                          }`}>
                            {bid.status}
                          </span>
                          <p className="text-xl font-bold text-blue-600 mt-2">{formatCurrency(bid.bidAmount)}</p>
                        </div>
                      </div>
                      <div className="mb-3">
                        <p className="text-sm text-gray-700"><span className="font-medium">Address:</span> {bid.address}</p>
                        <p className="text-sm text-gray-700 mt-1"><span className="font-medium">Proposal:</span> {bid.description}</p>
                      </div>
                      {bid.document && (
                        <div className="mb-3">
                          <a href={getFileUrl(bid.document.url) || '#'} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-3 py-1 bg-blue-100 text-blue-700 rounded text-sm hover:bg-blue-200">
                            <Download className="h-4 w-4" />
                            Download Bid Document
                          </a>
                        </div>
                      )}
                      {bid.status === 'Pending' && (
                        <div className="border-t pt-3 mt-3">
                          <label className="block text-sm font-medium text-gray-700 mb-2">Review Notes</label>
                          <textarea
                            value={reviewNotes}
                            onChange={(e) => setReviewNotes(e.target.value)}
                            placeholder="Add notes about this bid (optional)..."
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm mb-3"
                            rows={2}
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleReviewBid(bid.id, 'Accepted')}
                              disabled={processingBidId === bid.id}
                              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 text-sm"
                            >
                              {processingBidId === bid.id ? 'Processing...' : 'Accept Bid'}
                            </button>
                            <button
                              onClick={() => handleReviewBid(bid.id, 'Rejected')}
                              disabled={processingBidId === bid.id}
                              className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 text-sm"
                            >
                              {processingBidId === bid.id ? 'Processing...' : 'Reject Bid'}
                            </button>
                          </div>
                        </div>
                      )}
                      {bid.reviewNotes && (
                        <div className="mt-3 p-2 bg-gray-100 rounded text-sm">
                          <span className="font-medium">Review Notes:</span> {bid.reviewNotes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Award Procurement Modal */}
      {awardModalOpen && procurementToAward && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b bg-yellow-50">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Award Procurement</h2>
                  <p className="text-sm text-gray-600 mt-1">{procurementToAward.title}</p>
                </div>
                <button onClick={() => setAwardModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                  <X className="h-6 w-6" />
                </button>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Winning Bidder / Company Name *</label>
                <input
                  type="text"
                  value={awardFormData.winningBidder}
                  onChange={(e) => setAwardFormData(prev => ({ ...prev, winningBidder: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-yellow-500"
                  placeholder="Enter company name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Winning Amount (PHP) *</label>
                <input
                  type="number"
                  value={awardFormData.winningAmount}
                  onChange={(e) => setAwardFormData(prev => ({ ...prev, winningAmount: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-yellow-500"
                  placeholder="0.00"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Award Date</label>
                <input
                  type="date"
                  value={awardFormData.awardDate}
                  onChange={(e) => setAwardFormData(prev => ({ ...prev, awardDate: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-yellow-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Award Notes</label>
                <textarea
                  value={awardFormData.awardNotes}
                  onChange={(e) => setAwardFormData(prev => ({ ...prev, awardNotes: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-yellow-500"
                  rows={3}
                  placeholder="Additional notes about the award..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Award Document *</label>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => setAwardFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-yellow-500"
                  required
                />
                <p className="text-xs text-gray-500 mt-1">Upload award notice, contract, or related document (Required)</p>
              </div>
            </div>
            <div className="p-6 border-t bg-gray-50 flex justify-end gap-3">
              <button
                onClick={() => setAwardModalOpen(false)}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleAwardProcurement}
                disabled={awarding || !awardFormData.winningBidder}
                className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 disabled:opacity-50 flex items-center gap-2"
              >
                {awarding ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Awarding...
                  </>
                ) : (
                  <>
                    <DollarSign className="h-4 w-4" />
                    Award Procurement
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Co-Author Management Modal */}
      {coAuthorModalOpen && procurementForCoAuthors && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setCoAuthorModalOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                  <Users className="h-5 w-5 text-indigo-600" />
                  Manage Co-Authors
                </h3>
                <button
                  onClick={() => setCoAuthorModalOpen(false)}
                  className="p-1 hover:bg-gray-100 rounded"
                >
                  <X className="h-5 w-5 text-gray-500" />
                </button>
              </div>

              <p className="text-gray-600 mb-4">
                {procurementForCoAuthors.title}
              </p>

              {/* Add Co-Author Section */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">Add Co-Author</label>
                <div className="flex gap-2">
                  <select
                    value={selectedCoAuthorId}
                    onChange={(e) => setSelectedCoAuthorId(e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  >
                    <option value="">Select a user...</option>
                    {getEligibleCoAuthors(procurementForCoAuthors)
                      .filter(user =>
                        user.id !== procurementForCoAuthors.createdBy &&
                        !coAuthors.some(ca => ca.id === user.id)
                      )
                      .map(user => (
                        <option key={user.id} value={user.id}>{user.fullName} ({user.role})</option>
                      ))}
                  </select>
                  <button
                    onClick={handleAddCoAuthor}
                    disabled={!selectedCoAuthorId || isManagingCoAuthors}
                    className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
                  >
                    Add
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Only Legislative Staff can be added as co-authors
                </p>
              </div>

              {/* Current Co-Authors List */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Current Co-Authors ({coAuthors.length})
                </label>
                {isManagingCoAuthors ? (
                  <div className="flex justify-center py-4">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600"></div>
                  </div>
                ) : coAuthors.length === 0 ? (
                  <p className="text-gray-500 text-sm py-2">No co-authors added yet</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {coAuthors.map((coAuthor) => (
                      <div
                        key={coAuthor.id}
                        className="flex items-center justify-between p-2 bg-gray-50 rounded-lg"
                      >
                        <div>
                          <p className="font-medium text-gray-900">{coAuthor.fullName}</p>
                          <p className="text-xs text-gray-500">{coAuthor.role}</p>
                        </div>
                        <button
                          onClick={() => handleRemoveCoAuthor(coAuthor.id)}
                          disabled={isManagingCoAuthors}
                          className="p-1 text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Remove co-author"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end mt-6">
                <button
                  onClick={() => setCoAuthorModalOpen(false)}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProcurementsPage;
