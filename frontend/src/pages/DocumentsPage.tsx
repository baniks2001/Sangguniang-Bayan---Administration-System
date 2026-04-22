import React, { useState, useEffect, useCallback, useRef } from 'react';
import { documentsAdminApi, templatesAdminApi, authApi, usersApi, API_BASE_URL, STATIC_BASE_URL, getFileUrl } from '../services/api';
import { approvalRequestsApi } from '../services/approvalApi';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';
import {
  Plus, Search, Edit, Trash2, FileArchive, Upload, X, Loader2, Download, Eye, FileText,
  Bold, Italic, Palette, AlignLeft, AlignCenter, AlignRight, List, ListOrdered, Table,
  Printer, ChevronLeft, Save, LayoutTemplate, ZoomIn, ZoomOut, Maximize, UserPlus, Users
} from 'lucide-react';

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
interface Document {
  id: string;
  title: string;
  description: string;
  category: string;
  documentType?: string;
  referenceNumber?: string;
  status?: string;
  fileUrl: string;
  fileName: string;
  fileSize: string;
  downloadCount: number;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  assignedTo?: string;
  content?: string;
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

const CATEGORIES = ['Forms', 'Reports', 'Guidelines', 'Memorandum', 'Others'];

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

const DocumentsPage: React.FC = () => {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  
  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<Document | null>(null);
  const [submitting, setSubmitting] = useState(false);
  
  const { showToast } = useToast();
  
  // Form states
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'Forms',
    isPublic: true,
    content: '',
    assignedTo: '',
    status: 'Draft'
  });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  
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

  // Get current user for role checking
  const currentUser = authApi.getUser();
  const isAdmin = authApi.isAdmin();
  const isSystemAdmin = currentUser?.role === 'System Administrator';

  // Helper function to check if user can edit a document
  // Allows: creator, co-author, assigned user, or staff of creator
  const canEditDocument = (document: Document) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    const isCreator = currentUser.id === document.createdBy;
    const isCoAuthor = document.coAuthors?.includes(currentUser.id);
    const isAssigned = currentUser.id === document.assignedTo;
    const isStaffOfCreator = currentUser.assignedStaffId === document.createdBy;

    return isCreator || isCoAuthor || isAssigned || isStaffOfCreator;
  };

  // Helper function to check if user can delete a document
  // Only creator, co-author, or System Admin can delete
  const canDeleteDocument = (document: Document) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    const isCreator = currentUser.id === document.createdBy;
    const isCoAuthor = document.coAuthors?.includes(currentUser.id);

    return isCreator || isCoAuthor;
  };

  // Helper function to check if user can manage co-authors
  // Only creator or System Admin can add/remove co-authors
  const canManageCoAuthors = (document: Document) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    return currentUser.id === document.createdBy;
  };

  // Co-author management state
  const [coAuthorModalOpen, setCoAuthorModalOpen] = useState(false);
  const [documentForCoAuthors, setDocumentForCoAuthors] = useState<Document | null>(null);
  const [coAuthors, setCoAuthors] = useState<Array<{id: string, fullName: string, role: string, email?: string}>>([]);
  const [selectedCoAuthorId, setSelectedCoAuthorId] = useState('');
  const [isManagingCoAuthors, setIsManagingCoAuthors] = useState(false);

  // Document builder state
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isTemplateSelectOpen, setIsTemplateSelectOpen] = useState(false);
  const [templates, setTemplates] = useState<Array<{id: string; templateName: string; type: string}>>([]);
  const editorRef = useRef<HTMLDivElement>(null);
  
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

  const loadDocuments = useCallback(async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (filterCategory !== 'All') params.category = filterCategory;
      if (searchTerm) params.search = searchTerm;
      params.page = currentPage;
      params.limit = 10;
      
      const response = await documentsAdminApi.getAll(params);
      setDocuments(response.documents || []);
      setTotalPages(response.pagination?.total || 1);
    } catch (error) {
      console.error('Error loading documents:', error);
      showToast('Failed to load documents', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterCategory, searchTerm, currentPage]);

  useEffect(() => {
    loadDocuments();

    // Poll for real-time updates every 30 seconds
    const interval = setInterval(() => {
      loadDocuments();
    }, 30000);

    return () => clearInterval(interval);
  }, [loadDocuments]);

  const resetForm = () => {
    setFormData({
      title: '',
      description: '',
      category: 'Forms',
      isPublic: true,
      content: '',
      assignedTo: '',
      status: 'Draft'
    });
    setSelectedFile(null);
    setEditingDoc(null);
  };

// ... (rest of the code remains the same)
  const handleOpenModal = (doc?: Document) => {
    if (doc) {
      setEditingDoc(doc);
      setFormData({
        title: doc.title,
        description: doc.description,
        category: doc.category,
        isPublic: doc.isPublic,
        content: doc.content || '',
        assignedTo: doc.assignedTo || '',
        status: doc.status || 'Draft'
      });
    } else {
      resetForm();
    }
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    resetForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Require either a file (for file upload) or content (for document builder)
    const hasContent = formData.content && formData.content.trim().length > 0;
    if (!editingDoc && !selectedFile && !hasContent) {
      showToast('Please add content or select a file to upload', 'error');
      return;
    }

    try {
      setSubmitting(true);
      const data = new FormData();
      data.append('title', formData.title);
      data.append('description', formData.description);
      data.append('category', formData.category);
      data.append('isPublic', formData.isPublic.toString());
      data.append('status', formData.status);

      // Add content from document builder
      if (formData.content) {
        data.append('content', formData.content);
      }

      // Add image elements from document builder
      if (imageElements.length > 0) {
        data.append('imageElements', JSON.stringify(imageElements));
      }

      if (selectedFile) {
        data.append('file', selectedFile);
      }

      if (editingDoc) {
        await documentsAdminApi.update(editingDoc.id, data);
        showToast('Document updated successfully', 'success');
      } else {
        await documentsAdminApi.create(data);
        showToast('Document saved successfully', 'success');
      }

      handleCloseModal();
      handleCloseBuilder();
      loadDocuments();
    } catch (error) {
      console.error('Error saving document:', error);
      showToast('Failed to save document', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (doc: Document) => {
    if (!window.confirm(`Are you sure you want to delete "${doc.title}"?`)) {
      return;
    }

    try {
      await documentsAdminApi.delete(doc.id);
      showToast('Document deleted successfully', 'success');
      loadDocuments();
    } catch (error) {
      console.error('Error deleting document:', error);
      showToast('Failed to delete document', 'error');
    }
  };

  // Co-author management functions
  const openCoAuthorModal = async (doc: Document) => {
    setDocumentForCoAuthors(doc);
    setCoAuthorModalOpen(true);
    setSelectedCoAuthorId('');
    await loadCoAuthors(doc.id);
  };

  const loadCoAuthors = async (documentId: string) => {
    try {
      setIsManagingCoAuthors(true);
      const response = await documentsAdminApi.getCoAuthors(documentId);
      setCoAuthors(response.coAuthors || []);
    } catch (error: any) {
      showToast(error.message || 'Failed to load co-authors', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  const handleAddCoAuthor = async () => {
    if (!documentForCoAuthors || !selectedCoAuthorId) return;

    try {
      setIsManagingCoAuthors(true);
      await documentsAdminApi.addCoAuthor(documentForCoAuthors.id, selectedCoAuthorId);
      showToast('Co-author added successfully', 'success');
      setSelectedCoAuthorId('');
      await loadCoAuthors(documentForCoAuthors.id);
      loadDocuments(); // Refresh to update coAuthors in list
    } catch (error: any) {
      showToast(error.message || 'Failed to add co-author', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  const handleRemoveCoAuthor = async (userId: string) => {
    if (!documentForCoAuthors) return;

    try {
      setIsManagingCoAuthors(true);
      await documentsAdminApi.removeCoAuthor(documentForCoAuthors.id, userId);
      showToast('Co-author removed successfully', 'success');
      await loadCoAuthors(documentForCoAuthors.id);
      loadDocuments(); // Refresh to update coAuthors in list
    } catch (error: any) {
      showToast(error.message || 'Failed to remove co-author', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  // Print document function - shows full builder content with images
  const handlePrintDocument = (doc: Document) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    // Build image elements HTML if they exist
    let imagesHtml = '';
    if (doc.imageElements && doc.imageElements.length > 0) {
      imagesHtml = doc.imageElements.map(img => `
        <div style="position:absolute;left:${img.x}px;top:${img.y}px;width:${img.width}px;height:auto;z-index:10;">
          <img src="${img.src}" alt="${img.alt}" style="width:100%;height:auto;display:block;" />
        </div>
      `).join('');
    }

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${doc.title}</title>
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
          ${doc.content || '<p>No content available</p>'}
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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  // Apply formatting to selected text
  const applyFormatting = (command: string, value: string = '') => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand(command, false, value);
      const html = editorRef.current.innerHTML;
      setFormData(prev => ({...prev, content: html}));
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
          
          const html = editorRef.current?.innerHTML;
          if (html) setFormData(prev => ({...prev, content: html}));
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

          const html = editorRef.current?.innerHTML;
          if (html) setFormData(prev => ({...prev, content: html}));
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
      const html = editorRef.current.innerHTML;
      setFormData(prev => ({...prev, content: html}));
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
      const html = editorRef.current?.innerHTML;
      if (html) setFormData(prev => ({...prev, content: html}));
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
              const html = editorRef.current?.innerHTML;
              if (html) setFormData(prev => ({...prev, content: html}));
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
        const html = editorRef.current?.innerHTML;
        if (html) setFormData(prev => ({...prev, content: html}));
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

    const html = editorRef.current?.innerHTML;
    if (html) {
      setFormData(prev => ({...prev, content: html}));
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

    const html = editorRef.current?.innerHTML;
    if (html) {
      setFormData(prev => ({...prev, content: html}));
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

      const html = editorRef.current?.innerHTML;
      if (html) setFormData(prev => ({...prev, content: html}));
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
    const html = editorRef.current?.innerHTML;
    if (html) {
      setFormData(prev => ({...prev, content: html}));
      setTimeout(() => makeTablesResizable(), 50);
    }
  };

  // Undo/Redo functions
  const handleUndo = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('undo', false, '');
      const html = editorRef.current.innerHTML;
      setFormData(prev => ({...prev, content: html}));
    }
  };

  const handleRedo = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('redo', false, '');
      const html = editorRef.current.innerHTML;
      setFormData(prev => ({...prev, content: html}));
    }
  };

  // Template functions
  const loadTemplates = async () => {
    try {
      const response = await templatesAdminApi.getAll();
      // Filter only Document templates
      const documentTemplates = (response.templates || []).filter(
        (t: any) => t.type === 'Document'
      );
      setTemplates(documentTemplates);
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

  const handleOpenBuilder = (doc?: Document) => {
    if (doc) {
      setEditingDoc(doc);
      setFormData({
        title: doc.title,
        description: doc.description,
        category: doc.category,
        isPublic: doc.isPublic,
        content: doc.content || '',
        assignedTo: doc.assignedTo || '',
        status: doc.status || 'Draft'
      });
      if (doc.imageElements && doc.imageElements.length > 0) {
        setImageElements(doc.imageElements);
      } else {
        setImageElements([]);
      }
    } else {
      setEditingDoc(null);
      resetForm();
      setImageElements([]);
    }
    setIsBuilderOpen(true);
  };

  const handleCloseBuilder = () => {
    setIsBuilderOpen(false);
    setIsTemplateSelectOpen(false);
    setEditingDoc(null);
    resetForm();
    setImageElements([]);
  };

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      'Forms': 'bg-blue-100 text-blue-800',
      'Reports': 'bg-green-100 text-green-800',
      'Guidelines': 'bg-purple-100 text-purple-800',
      'Memorandum': 'bg-orange-100 text-orange-800',
      'Others': 'bg-gray-100 text-gray-800'
    };
    return colors[category] || 'bg-gray-100 text-gray-800';
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gov-sidebar-100 rounded-xl">
            <FileArchive className="h-6 w-6 text-gov-sidebar-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gov-gray-900">Documents</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">Manage published documents available for download</p>
          </div>
        </div>
        <button
          onClick={() => { loadTemplates(); setIsTemplateSelectOpen(true); }}
          className="gov-btn-primary self-start sm:self-auto"
        >
          <Plus className="h-4 w-4 mr-2" />
          New Document
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gov-gray-400" />
            <input
              type="text"
              placeholder="Search documents..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="gov-input pl-10"
            />
          </div>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
          >
            <option value="All">All Categories</option>
            {CATEGORIES.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Draft Documents Table */}
      {documents.filter(d => d.status === 'Draft' || !d.status).length > 0 && (
      <div className="bg-white rounded-lg shadow overflow-hidden mb-8">
        <div className="bg-gray-50 px-6 py-3 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-gray-500"></span>
            Draft Documents ({documents.filter(d => d.status === 'Draft' || !d.status).length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Document</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading ? (
                <tr><td colSpan={4} className="px-6 py-8 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" /></td></tr>
              ) : documents.filter(d => d.status === 'Draft' || !d.status).length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-500">No draft documents</td></tr>
              ) : (
                documents.filter(d => d.status === 'Draft' || !d.status).map((doc) => (
                  <tr key={doc.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4"><div><p className="text-sm font-medium text-gray-900">{doc.title}</p><p className="text-xs text-gray-500 mt-1 line-clamp-2">{doc.description}</p></div></td>
                    <td className="px-6 py-4"><span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getCategoryColor(doc.category)}`}>{doc.category}</span></td>
                    <td className="px-6 py-4"><span className="px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-800">Draft</span></td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {doc.fileUrl && (<><button onClick={() => window.open(`${STATIC_BASE_URL}${doc.fileUrl}`, '_blank')} className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1"><Eye className="h-4 w-4" /><span className="text-sm">View</span></button><button onClick={() => { const link = document.createElement('a'); link.href = `${STATIC_BASE_URL}${doc.fileUrl}`; link.download = doc.fileName; link.click(); }} className="px-3 py-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors flex items-center gap-1"><Download className="h-4 w-4" /><span className="text-sm">Download</span></button></>)}
                        {canEditDocument(doc) && (<button onClick={() => handleOpenBuilder(doc)} className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1"><Edit className="h-4 w-4" /><span className="text-sm">Edit</span></button>)}
                        <button onClick={() => handlePrintDocument(doc)} className="px-3 py-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors flex items-center gap-1"><Printer className="h-4 w-4" /><span className="text-sm">Print</span></button>
                        {canDeleteDocument(doc) && (<button onClick={() => handleDelete(doc)} className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-1"><Trash2 className="h-4 w-4" /><span className="text-sm">Delete</span></button>)}
                        {canManageCoAuthors(doc) && (<button onClick={() => openCoAuthorModal(doc)} className="px-3 py-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors flex items-center gap-1"><UserPlus className="h-4 w-4" /><span className="text-sm">Add Author</span></button>)}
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

      {/* Pending Documents Table */}
      {documents.filter(d => d.status === 'Pending').length > 0 && (
      <div className="bg-white rounded-lg shadow overflow-hidden mb-8">
        <div className="bg-yellow-50 px-6 py-3 border-b border-yellow-200">
          <h3 className="text-lg font-semibold text-yellow-800 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-yellow-500"></span>
            Pending Documents ({documents.filter(d => d.status === 'Pending').length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Document</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading ? (
                <tr><td colSpan={4} className="px-6 py-8 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" /></td></tr>
              ) : documents.filter(d => d.status === 'Pending').length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-500">No pending documents</td></tr>
              ) : (
                documents.filter(d => d.status === 'Pending').map((doc) => (
                  <tr key={doc.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4"><div><p className="text-sm font-medium text-gray-900">{doc.title}</p><p className="text-xs text-gray-500 mt-1 line-clamp-2">{doc.description}</p></div></td>
                    <td className="px-6 py-4"><span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getCategoryColor(doc.category)}`}>{doc.category}</span></td>
                    <td className="px-6 py-4"><span className="px-2 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-800">Pending</span></td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {doc.fileUrl && (<><button onClick={() => window.open(`${STATIC_BASE_URL}${doc.fileUrl}`, '_blank')} className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1"><Eye className="h-4 w-4" /><span className="text-sm">View</span></button><button onClick={() => { const link = document.createElement('a'); link.href = `${STATIC_BASE_URL}${doc.fileUrl}`; link.download = doc.fileName; link.click(); }} className="px-3 py-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors flex items-center gap-1"><Download className="h-4 w-4" /><span className="text-sm">Download</span></button></>)}
                        {canEditDocument(doc) && (<button onClick={() => handleOpenBuilder(doc)} className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1"><Edit className="h-4 w-4" /><span className="text-sm">Edit</span></button>)}
                        <button onClick={() => handlePrintDocument(doc)} className="px-3 py-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors flex items-center gap-1"><Printer className="h-4 w-4" /><span className="text-sm">Print</span></button>
                        {canDeleteDocument(doc) && (<button onClick={() => handleDelete(doc)} className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-1"><Trash2 className="h-4 w-4" /><span className="text-sm">Delete</span></button>)}
                        {canManageCoAuthors(doc) && (<button onClick={() => openCoAuthorModal(doc)} className="px-3 py-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors flex items-center gap-1"><UserPlus className="h-4 w-4" /><span className="text-sm">Add Author</span></button>)}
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

      {/* Published Documents Table */}
      {documents.filter(d => d.status === 'Published').length > 0 && (
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="bg-green-50 px-6 py-3 border-b border-green-200">
          <h3 className="text-lg font-semibold text-green-800 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-green-500"></span>
            Published Documents ({documents.filter(d => d.status === 'Published').length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Document</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Downloads</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading ? (
                <tr><td colSpan={5} className="px-6 py-8 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" /></td></tr>
              ) : documents.filter(d => d.status === 'Published').length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-8 text-center text-gray-500">No published documents</td></tr>
              ) : (
                documents.filter(d => d.status === 'Published').map((doc) => (
                  <tr key={doc.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4"><div><p className="text-sm font-medium text-gray-900">{doc.title}</p><p className="text-xs text-gray-500 mt-1 line-clamp-2">{doc.description}</p></div></td>
                    <td className="px-6 py-4"><span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getCategoryColor(doc.category)}`}>{doc.category}</span></td>
                    <td className="px-6 py-4"><span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">Published</span></td>
                    <td className="px-6 py-4"><div className="flex items-center text-sm text-gray-900"><Download className="h-4 w-4 mr-1 text-gray-400" />{doc.downloadCount}</div></td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {doc.fileUrl && (<><button onClick={() => window.open(`${STATIC_BASE_URL}${doc.fileUrl}`, '_blank')} className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1"><Eye className="h-4 w-4" /><span className="text-sm">View</span></button><button onClick={() => { const link = document.createElement('a'); link.href = `${STATIC_BASE_URL}${doc.fileUrl}`; link.download = doc.fileName; link.click(); }} className="px-3 py-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors flex items-center gap-1"><Download className="h-4 w-4" /><span className="text-sm">Download</span></button></>)}
                        {canEditDocument(doc) && (<button onClick={() => handleOpenBuilder(doc)} className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1"><Edit className="h-4 w-4" /><span className="text-sm">Edit</span></button>)}
                        <button onClick={() => handlePrintDocument(doc)} className="px-3 py-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors flex items-center gap-1"><Printer className="h-4 w-4" /><span className="text-sm">Print</span></button>
                        {canDeleteDocument(doc) && (<button onClick={() => handleDelete(doc)} className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-1"><Trash2 className="h-4 w-4" /><span className="text-sm">Delete</span></button>)}
                        {canManageCoAuthors(doc) && (<button onClick={() => openCoAuthorModal(doc)} className="px-3 py-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors flex items-center gap-1"><UserPlus className="h-4 w-4" /><span className="text-sm">Add Author</span></button>)}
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

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="px-6 py-4 border-t border-gray-200 flex justify-between items-center">
          <p className="text-sm text-gray-500">
            Page {currentPage} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 border border-gray-300 rounded-lg text-sm hover:bg-gray-50 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 border border-gray-300 rounded-lg text-sm hover:bg-gray-50 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900">
                {editingDoc ? 'Edit Document' : 'Upload Document'}
              </h2>
              <button
                onClick={handleCloseModal}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Enter document title"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Description <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Enter document description"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Category <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div>
                {isAdmin && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={formData.isPublic}
                      onChange={(e) => setFormData({ ...formData, isPublic: e.target.checked })}
                      className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                    />
                    <span className="text-sm text-gray-700">Make publicly available</span>
                  </label>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  File {editingDoc ? '(Leave empty to keep current file)' : <span className="text-red-500">*</span>}
                </label>
                <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-lg hover:border-blue-400 transition-colors">
                  <div className="space-y-1 text-center">
                    <Upload className="mx-auto h-12 w-12 text-gray-400" />
                    <div className="flex text-sm text-gray-600">
                      <label className="relative cursor-pointer bg-white rounded-md font-medium text-blue-600 hover:text-blue-500 focus-within:outline-none">
                        <span>Upload a file</span>
                        <input
                          type="file"
                          onChange={handleFileChange}
                          className="sr-only"
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png"
                        />
                      </label>
                      <p className="pl-1">or drag and drop</p>
                    </div>
                    <p className="text-xs text-gray-500">
                      PDF, Word, Excel, PowerPoint, Images up to 50MB
                    </p>
                    {selectedFile && (
                      <p className="text-sm text-blue-600 font-medium">
                        Selected: {selectedFile?.name}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center"
                >
                  {submitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    editingDoc ? 'Update' : 'Upload'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Template Selection Modal */}
      {isTemplateSelectOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full p-6">
            <h2 className="text-xl font-semibold mb-4">Select Document Template</h2>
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
                  No templates available. Create a Document template in the Templates section.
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
                {editingDoc ? 'Edit Document' : 'New Document'}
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
                onClick={handleSubmit}
                disabled={submitting}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save
              </button>
            </div>
          </div>

          {/* Builder Content */}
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
                    <label className="text-xs font-medium text-gray-500 uppercase">Document Title</label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData(prev => ({...prev, title: e.target.value}))}
                      placeholder="Enter document title"
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData(prev => ({...prev, status: e.target.value}))}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Pending">Pending</option>
                      {isAdmin && <option value="Published">Published</option>}
                    </select>
                  </div>
                </div>
              </div>

              {/* Page Layout Section */}
              <div className="p-4 border-b">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <FileText className="h-4 w-4 mr-2" />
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
                      id="builder-file-upload"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*"
                    />
                    <label
                      htmlFor="builder-file-upload"
                      className="cursor-pointer flex flex-col items-center gap-2"
                    >
                      <Upload className="h-8 w-8 text-gray-400" />
                      <span className="text-sm text-gray-600">Click to upload file</span>
                      <span className="text-xs text-gray-400">PDF, Word, Excel, Images up to 50MB</span>
                    </label>
                    {selectedFile && (
                      <div className="mt-3 p-2 bg-blue-50 rounded text-left">
                        <p className="text-sm text-blue-800 font-medium truncate">{selectedFile?.name}</p>
                        <p className="text-xs text-blue-600">{selectedFile ? ((selectedFile.size ?? 0) / 1024 / 1024).toFixed(2) : 0} MB</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Main Editor Area */}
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
                  {/* Content Editor */}
                  <div
                    ref={editorRef}
                    className="w-full min-h-full focus:outline-none document-editor relative"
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
                      const target = e.currentTarget;
                      if (target) {
                        setFormData(prev => ({...prev, content: target.innerHTML}));
                      }
                    }}
                  />
                  
                  {/* Image Overlays */}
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
                        style={{ width: '100%', height: 'auto', display: 'block', pointerEvents: 'none' }}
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

              {/* Insert Table with Visual Grid Selector */}
              <div className="p-4 border-b bg-gray-50">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <Table className="h-4 w-4 mr-2" />
                  Insert Table
                </h3>
                <VisualTableSelector onSelect={insertTable} />
              </div>

              {/* Table Manipulation Section */}
              <div className="p-4 border-b">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <span className="mr-2">⊞</span>
                  Table Options
                </h3>
                <div className="space-y-3">
                  <label className="text-xs font-medium text-gray-500 uppercase">Insert Rows/Columns</label>
                  <div className="grid grid-cols-2 gap-1 mt-1">
                    <button
                      onClick={() => insertTableRow('above')}
                      className="p-2 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                      title="Insert Row Above"
                    >
                      ↑ Row Above
                    </button>
                    <button
                      onClick={() => insertTableRow('below')}
                      className="p-2 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                      title="Insert Row Below"
                    >
                      ↓ Row Below
                    </button>
                    <button
                      onClick={() => insertTableColumn('left')}
                      className="p-2 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                      title="Insert Column Left"
                    >
                      ← Col Left
                    </button>
                    <button
                      onClick={() => insertTableColumn('right')}
                      className="p-2 text-xs bg-gray-100 hover:bg-blue-100 rounded"
                      title="Insert Column Right"
                    >
                      → Col Right
                    </button>
                  </div>
                  <button
                    onClick={mergeCells}
                    className="w-full p-2 text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 rounded"
                    title="Merge Selected Cells (select 2+ cells)"
                  >
                    ⊞ Merge Cells
                  </button>
                  <button
                    onClick={deleteTableCell}
                    className="w-full p-2 text-xs bg-red-50 hover:bg-red-100 text-red-600 rounded"
                    title="Delete Selected Cell/Row"
                  >
                    ✕ Delete Cell/Row
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Co-Author Management Modal */}
      {coAuthorModalOpen && documentForCoAuthors && (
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
                {documentForCoAuthors.title}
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
                    {getEligibleCoAuthors(documentForCoAuthors)
                      .filter(user =>
                        user.id !== documentForCoAuthors.createdBy &&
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

export default DocumentsPage;
