import React, { useState, useEffect, useRef } from 'react';
import { ordinancesAdminApi, templatesAdminApi, authApi, usersApi, API_BASE_URL, STATIC_BASE_URL, getFileUrl } from '../services/api';
import { approvalRequestsApi } from '../services/approvalApi';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';
import {
  Scale, Plus, Pencil, Trash2, Search, X, Eye, Loader2,
  AlignLeft, AlignCenter, AlignRight, Bold, Italic, LayoutTemplate, Palette,
  ChevronLeft, Save, FileText, Table, List, ListOrdered, Download, Printer,
  ZoomIn, ZoomOut, Maximize, UserPlus, Users
} from 'lucide-react';

interface Ordinance {
  id: string;
  ordinanceNumber: string;
  series: string;
  title: string;
  content: string;
  status: 'Draft' | 'Pending' | 'Approved';
  isPublic: boolean;
  author: string;
  createdAt: string;
  updatedAt?: string;
  fileId?: string;
  pdfUrl?: string;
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

interface OrdinanceFormData {
  ordinanceNumber: string;
  series: string;
  title: string;
  content: string;
  status: 'Draft' | 'Pending' | 'Approved';
  isPublic: boolean;
  author: string;
  assignedTo?: string;
}

const STATUSES = ['Draft', 'Pending', 'Approved'];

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

interface Template {
  id: string;
  templateName: string;
  type: 'Resolution' | 'Ordinance';
  content?: string;
  elements?: any[];
  pageSize?: 'letter' | 'legal' | 'a4';
  pageOrientation?: 'portrait' | 'landscape';
  pageMargins?: { top: number; bottom: number; left: number; right: number };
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

const OrdinancesPage: React.FC = () => {
  const [ordinances, setOrdinances] = useState<Ordinance[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isTemplateSelectOpen, setIsTemplateSelectOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [editingOrdinance, setEditingOrdinance] = useState<Ordinance | null>(null);
  const [previewOrdinance, setPreviewOrdinance] = useState<Ordinance | null>(null);
  
  // Page layout state
  const [pageSize, setPageSize] = useState<'letter' | 'legal' | 'a4'>('letter');
  const [pageOrientation, setPageOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pageMargins, setPageMargins] = useState({ top: 72, bottom: 72, left: 72, right: 72 });
  
  // Zoom state
  const [zoomLevel, setZoomLevel] = useState(100);
  const zoomIn = () => setZoomLevel(prev => Math.min(prev + 10, 200));
  const zoomOut = () => setZoomLevel(prev => Math.max(prev - 10, 50));
  const zoomFit = () => setZoomLevel(100);
  
  // Image elements state - separate from text content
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
  
  // Text formatting state
  const [textFormatting, setTextFormatting] = useState({
    fontFamily: 'Times New Roman',
    fontSize: 12,
    fontWeight: 'normal',
    fontStyle: 'normal',
    textAlign: 'justify' as 'left' | 'center' | 'right' | 'justify',
    textDecoration: 'none' as 'none' | 'underline' | 'line-through',
    lineHeight: 1.5,
    color: '#000000'
  });
  
  const canvasRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<string[]>(['']);
  const [formData, setFormData] = useState<OrdinanceFormData>({
    ordinanceNumber: '',
    series: new Date().getFullYear().toString(),
    title: '',
    content: '',
    status: 'Draft',
    isPublic: false,
    author: '',
    assignedTo: ''
  });
  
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
  const { showToast } = useToast();
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  
  // Approval workflow state
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [ordinanceToApprove, setOrdinanceToApprove] = useState<Ordinance | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  // Co-author management state
  const [coAuthorModalOpen, setCoAuthorModalOpen] = useState(false);
  const [ordinanceForCoAuthors, setOrdinanceForCoAuthors] = useState<Ordinance | null>(null);
  const [coAuthors, setCoAuthors] = useState<Array<{id: string, fullName: string, role: string, email?: string}>>([]);
  const [selectedCoAuthorId, setSelectedCoAuthorId] = useState('');
  const [isManagingCoAuthors, setIsManagingCoAuthors] = useState(false);

  // Get current user for role checking
  const currentUser = authApi.getUser();
  const isSystemAdmin = currentUser?.role === 'System Administrator';
  const isAdmin = authApi.isAdmin(); // Check if user is System Administrator or Administrator

  // Helper function to check if user can edit a document
  // Allows: creator, co-author, assigned user, or staff of creator
  const canEditDocument = (document: Ordinance) => {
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
  const canDeleteDocument = (document: Ordinance) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    const isCreator = currentUser.id === document.createdBy;
    const isCoAuthor = document.coAuthors?.includes(currentUser.id);

    return isCreator || isCoAuthor;
  };

  // Helper function to check if user can manage co-authors
  // Only creator or System Admin can add/remove co-authors
  const canManageCoAuthors = (document: Ordinance) => {
    if (!currentUser) return false;
    if (isSystemAdmin) return true;

    return currentUser.id === document.createdBy;
  };

  useEffect(() => {
    loadOrdinances();

    // Poll for real-time updates every 30 seconds
    const interval = setInterval(() => {
      loadOrdinances();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  // Set editor content when builder opens
  useEffect(() => {
    if (isBuilderOpen && editorRef.current) {
      editorRef.current.innerHTML = formData.content || '<p><br></p>';
    }
  }, [isBuilderOpen]);

  const loadOrdinances = async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (statusFilter) params.status = statusFilter;
      if (searchTerm) params.search = searchTerm;
      const response = await ordinancesAdminApi.getAll(params);
      setOrdinances(response.ordinances || []);
    } catch (error) {
      console.error('Error loading ordinances:', error);
      showToast('Failed to load ordinances', 'error');
    } finally {
      setLoading(false);
    }
  };


  const handleNewOrdinance = () => {
    // Show template selection modal
    loadTemplatesForSelection();
    setIsTemplateSelectOpen(true);
  };

  const loadTemplatesForSelection = async () => {
    try {
      const response = await templatesAdminApi.getAll();
      // Filter only Ordinance templates
      const ordinanceTemplates = (response.templates || []).filter(
        (t: Template) => t.type === 'Ordinance'
      );
      setTemplates(ordinanceTemplates);
    } catch (error) {
      console.error('Error loading templates:', error);
      setTemplates([]);
    }
  };

  const handleSelectTemplate = async (template?: Template) => {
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
          // Get text elements, but filter out header elements if content already exists
          const textElements = fullTemplate.elements
            .filter((el: any) => {
              if (el.type === 'text' || el.type === 'placeholder') return true;
              // Only include header if content is empty
              if (el.type === 'header') return !templateContent || templateContent === '<p><br></p>';
              return false;
            })
            .map((el: any) => el.content ? `<p style="margin:0.5em 0;">${el.content}</p>` : '')
            .join('');
          
          if (textElements) templateContent = textElements;
          
          // Extract images into imageElements state (like TemplatesPage)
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
        
        setEditingOrdinance(null);
        setFormData({
          ordinanceNumber: '',
          series: new Date().getFullYear().toString(),
          title: '',
          content: templateContent,
          status: 'Draft',
          isPublic: false,
          author: ''
        });
      } catch (error) {
        console.error('Error loading template:', error);
        setEditingOrdinance(null);
        setFormData({
          ordinanceNumber: '',
          series: new Date().getFullYear().toString(),
          title: '',
          content: template.content || '',
          status: 'Draft',
          isPublic: false,
          author: '',
          assignedTo: ''
        });
      }
    } else {
      setEditingOrdinance(null);
      setFormData({
        ordinanceNumber: '',
        series: new Date().getFullYear().toString(),
        title: '',
        content: '',
        status: 'Draft',
        isPublic: false,
        author: '',
        assignedTo: ''
      });
    }
    setIsBuilderOpen(true);
  };

  // Set editor content when builder opens
  useEffect(() => {
    if (isBuilderOpen && editorRef.current) {
      editorRef.current.innerHTML = formData.content || '<p><br></p>';
    }
  }, [isBuilderOpen]);

const handleOpenBuilder = (ordinance?: Ordinance) => {
  if (ordinance) {
    setEditingOrdinance(ordinance);
    setFormData({
      ordinanceNumber: ordinance.ordinanceNumber,
      series: ordinance.series,
      title: ordinance.title,
      content: ordinance.content || '',
      status: ordinance.status,
      isPublic: ordinance.isPublic,
      author: ordinance.author,
      assignedTo: ordinance.assignedTo || ''
    });
    // Load existing image elements if any
    if (ordinance.imageElements && ordinance.imageElements.length > 0) {
      setImageElements(ordinance.imageElements);
    } else {
      setImageElements([]);
    }
  } else {
    setEditingOrdinance(null);
    setFormData({
      ordinanceNumber: '',
      series: new Date().getFullYear().toString(),
      title: '',
      content: '',
      status: 'Draft',
      isPublic: false,
      author: '',
      assignedTo: ''
    });
    setImageElements([]);
  }
  setIsBuilderOpen(true);
};

  const handleCloseBuilder = () => {
    setIsBuilderOpen(false);
    setEditingOrdinance(null);
  };

  const handleContentInput = (e: React.FormEvent<HTMLDivElement>) => {
    const content = e.currentTarget.innerHTML;
    setFormData(prev => ({...prev, content}));
  };

  // Handle image paste and upload to server
  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.indexOf('image') !== -1) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (blob) {
          await uploadAndInsertImage(blob);
        }
      }
    }
  };

  // Handle image drop and upload to server
  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (!files) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.type.indexOf('image') !== -1) {
        await uploadAndInsertImage(file);
      }
    }
  };

  // Upload image to server and insert into content
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [imageUploadProgress, setImageUploadProgress] = useState<number>(0);

  const uploadAndInsertImage = async (file: File) => {
    // Check file size (100MB limit)
    if (file.size > 100 * 1024 * 1024) {
      showToast('File is too large. Maximum size is 100MB.', 'error');
      return;
    }

    setIsUploadingImage(true);
    setImageUploadProgress(0);

    try {
      const formData = new FormData();
      formData.append('image', file);
      
      const response = await ordinancesAdminApi.uploadImage(formData, (progress) => {
        setImageUploadProgress(progress);
      });
      
      if (response.imageUrl) {
        // Insert the image URL into the editor
        const imageUrl = getFileUrl(response.imageUrl);
        const imgHtml = `<img src="${imageUrl}" alt="${file.name}" style="max-width:100%;height:auto;" />`;
        
        if (editorRef.current) {
          document.execCommand('insertHTML', false, imgHtml);
          const newContent = editorRef.current.innerHTML;
          setFormData(prev => ({...prev, content: newContent}));
        }
        
        showToast('Image uploaded successfully', 'success');
      }
    } catch (error: any) {
      console.error('Error uploading image:', error);
      showToast(error.message || 'Failed to upload image', 'error');
    } finally {
      setIsUploadingImage(false);
      setImageUploadProgress(0);
    }
  };

  const applyFormatting = (command: string, value: string = '') => {
    if (editorRef.current) {
      editorRef.current.focus();
      setTimeout(() => {
        try {
          document.execCommand(command, false, value);
          if (editorRef.current) {
            const newContent = editorRef.current.innerHTML;
            setFormData(prev => ({...prev, content: newContent}));
          }
        } catch (e) {
          console.error('Formatting error:', e);
        }
      }, 10);
    }
  };

  const handleUndo = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('undo', false, '');
      const newContent = editorRef.current.innerHTML;
      setFormData(prev => ({...prev, content: newContent}));
    }
  };

  const handleRedo = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('redo', false, '');
      const newContent = editorRef.current.innerHTML;
      setFormData(prev => ({...prev, content: newContent}));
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
          const newContent = editorRef.current.innerHTML;
          setFormData(prev => ({...prev, content: newContent}));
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
          const newContent = editorRef.current.innerHTML;
          setFormData(prev => ({...prev, content: newContent}));
        } catch (e) {
          console.error('Numbering style error:', e);
        }
      }, 10);
    }
  };

  const applyFontSize = (size: number) => {
    if (editorRef.current) {
      editorRef.current.focus();
      setTimeout(() => {
        try {
          document.execCommand('fontSize', false, '7');
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (!range.collapsed) {
              const span = document.createElement('span');
              span.style.fontSize = `${size}pt`;
              try {
                range.surroundContents(span);
              } catch (e) {
                const contents = range.extractContents();
                span.appendChild(contents);
                range.insertNode(span);
              }
              selection.removeAllRanges();
              const newRange = document.createRange();
              newRange.selectNodeContents(span);
              selection.addRange(newRange);
            }
          }
          if (editorRef.current) {
            const newContent = editorRef.current.innerHTML;
            setFormData(prev => ({...prev, content: newContent}));
          }
        } catch (e) {
          console.error('Font size error:', e);
        }
      }, 10);
    }
  };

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
      setTimeout(() => {
        try {
          document.execCommand('insertHTML', false, tableHtml);
          if (editorRef.current) {
            const newContent = editorRef.current.innerHTML;
            setFormData(prev => ({...prev, content: newContent}));
          }
        } catch (e) {
          console.error('Table insertion error:', e);
        }
      }, 10);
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
      newCell.style.cssText = 'border:1px solid #000;padding:8px;';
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
      newCell.style.cssText = 'border:1px solid #000;padding:8px;';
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

  const handleSave = async () => {
    try {
      // Auto-set isPublic to true if status is Approved
      const dataToSave = {
        ...formData,
        isPublic: formData.status === 'Approved' ? true : formData.isPublic,
        imageElements: imageElements // Include image elements in save
      };
      
      if (editingOrdinance) {
        await ordinancesAdminApi.update(editingOrdinance.id, dataToSave);
        showToast('Ordinance updated successfully', 'success');
      } else {
        await ordinancesAdminApi.create(dataToSave);
        showToast('Ordinance created successfully', 'success');
      }
      handleCloseBuilder();
      loadOrdinances();
    } catch (error: any) {
      showToast(error.message || 'Failed to save ordinance', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await ordinancesAdminApi.delete(id);
      showToast('Ordinance deleted successfully', 'success');
      setDeleteConfirm(null);
      loadOrdinances();
    } catch (error: any) {
      showToast(error.message || 'Failed to delete ordinance', 'error');
    }
  };

  const handleToggleStatus = async (ordinance: Ordinance, newStatus: string) => {
    try {
      // Auto-set isPublic to true if status is being changed to Approved
      const updateData: any = { status: newStatus };
      if (newStatus === 'Approved') {
        updateData.isPublic = true;
      }
      
      await ordinancesAdminApi.update(ordinance.id, updateData);
      showToast(`Status updated to ${newStatus}`, 'success');
      loadOrdinances();
    } catch (error: any) {
      showToast(error.message || 'Failed to update status', 'error');
    }
  };

  const handleTogglePublic = async (ordinance: Ordinance) => {
    try {
      await ordinancesAdminApi.update(ordinance.id, { isPublic: !ordinance.isPublic });
      showToast(ordinance.isPublic ? 'Ordinance is now private' : 'Ordinance is now public', 'success');
      loadOrdinances();
    } catch (error: any) {
      showToast(error.message || 'Failed to update visibility', 'error');
    }
  };

  const handlePreview = (ordinance: Ordinance) => {
    setPreviewOrdinance(ordinance);
    setIsPreviewOpen(true);
  };

  // Print document function - shows full builder content with images
  const handlePrintDocument = (ordinance: Ordinance) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    // Build image elements HTML if they exist
    let imagesHtml = '';
    if (ordinance.imageElements && ordinance.imageElements.length > 0) {
      imagesHtml = ordinance.imageElements.map(img => `
        <div style="position:absolute;left:${img.x}px;top:${img.y + 20}px;width:${img.width}px;height:auto;z-index:10;">
          <img src="${img.src}" alt="${img.alt}" style="width:100%;height:auto;display:block;" />
        </div>
      `).join('');
    }

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Ordinance ${ordinance.ordinanceNumber} - Series ${ordinance.series}</title>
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
          ${ordinance.content || '<p>No content available</p>'}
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

  // Download approved file
  const handleDownloadFile = (ordinance: Ordinance) => {
    if (!ordinance.fileId && !ordinance.pdfUrl) {
      showToast('No approved file available for download', 'error');
      return;
    }
    
    const fileId = ordinance.fileId || ordinance.pdfUrl?.split('id=')[1];
    if (!fileId) {
      showToast('Could not determine file ID', 'error');
      return;
    }
    
    const downloadUrl = `${STATIC_BASE_URL}/api/uploads/download/${fileId}`;
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = `Ordinance_${ordinance.ordinanceNumber}_Series_${ordinance.series}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Download started', 'success');
  };

  const handleApprove = async () => {
    if (!ordinanceToApprove || !pdfFile) {
      showToast('Please select a PDF file', 'error');
      return;
    }

    try {
      const formDataObj = new FormData();
      formDataObj.append('pdf', pdfFile);
      formDataObj.append('status', 'Approved');
      formDataObj.append('isPublic', 'true'); // Auto-set to public when approved

      // Use updateWithPdf for proper FormData handling
      await ordinancesAdminApi.updateWithPdf(ordinanceToApprove.id, formDataObj);
      showToast('Ordinance approved and made public', 'success');
      setApprovalModalOpen(false);
      setOrdinanceToApprove(null);
      setPdfFile(null);
      loadOrdinances();
    } catch (error: any) {
      showToast(error.message || 'Failed to approve ordinance', 'error');
    }
  };

  // Co-author management functions
  const openCoAuthorModal = async (ordinance: Ordinance) => {
    setOrdinanceForCoAuthors(ordinance);
    setCoAuthorModalOpen(true);
    setSelectedCoAuthorId('');
    await loadCoAuthors(ordinance.id);
  };

  const loadCoAuthors = async (ordinanceId: string) => {
    try {
      setIsManagingCoAuthors(true);
      const response = await ordinancesAdminApi.getCoAuthors(ordinanceId);
      setCoAuthors(response.coAuthors || []);
    } catch (error: any) {
      showToast(error.message || 'Failed to load co-authors', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  const handleAddCoAuthor = async () => {
    if (!ordinanceForCoAuthors || !selectedCoAuthorId) return;

    try {
      setIsManagingCoAuthors(true);
      await ordinancesAdminApi.addCoAuthor(ordinanceForCoAuthors.id, selectedCoAuthorId);
      showToast('Co-author added successfully', 'success');
      setSelectedCoAuthorId('');
      await loadCoAuthors(ordinanceForCoAuthors.id);
      loadOrdinances(); // Refresh to update coAuthors in list
    } catch (error: any) {
      showToast(error.message || 'Failed to add co-author', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  const handleRemoveCoAuthor = async (userId: string) => {
    if (!ordinanceForCoAuthors) return;

    try {
      setIsManagingCoAuthors(true);
      await ordinancesAdminApi.removeCoAuthor(ordinanceForCoAuthors.id, userId);
      showToast('Co-author removed successfully', 'success');
      await loadCoAuthors(ordinanceForCoAuthors.id);
      loadOrdinances(); // Refresh to update coAuthors in list
    } catch (error: any) {
      showToast(error.message || 'Failed to remove co-author', 'error');
    } finally {
      setIsManagingCoAuthors(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Approved': return 'bg-green-100 text-green-800';
      case 'Pending': return 'bg-yellow-100 text-yellow-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // Ordinance Builder View
  if (isBuilderOpen) {
    return (
      <div className="h-screen flex flex-col bg-gov-gray-50">
        {/* Header */}
        <div className="bg-white border-b px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button 
              onClick={handleCloseBuilder}
              className="flex items-center text-gray-600 hover:text-gray-800"
            >
              <ChevronLeft className="h-5 w-5 mr-1" />
              Back
            </button>
            <div className="h-6 w-px bg-gray-300"></div>
            <h1 className="text-lg font-semibold text-gray-900">
              {editingOrdinance ? 'Edit Ordinance' : 'New Ordinance'}
            </h1>
          </div>
          <div className="flex items-center space-x-3">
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
            <select
              value={formData.status}
              onChange={(e) => setFormData({...formData, status: e.target.value as any})}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
            >
              {STATUSES.map(s => (<option key={s} value={s}>{s}</option>))}
            </select>
            <button 
              onClick={handleSave}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Save className="h-4 w-4 mr-2" />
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
                  <label className="text-xs font-medium text-gray-500 uppercase">Ordinance Title</label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData(prev => ({...prev, title: e.target.value}))}
                    placeholder="Enter ordinance title"
                    className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">Ordinance No.</label>
                  <input
                    type="text"
                    value={formData.ordinanceNumber}
                    onChange={(e) => setFormData(prev => ({...prev, ordinanceNumber: e.target.value}))}
                    placeholder="e.g., 001"
                    className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">Series Year</label>
                  <input
                    type="text"
                    value={formData.series}
                    onChange={(e) => setFormData(prev => ({...prev, series: e.target.value}))}
                    placeholder="e.g., 2024"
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
                  className="w-full min-h-full focus:outline-none ordinance-editor relative"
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
                  onInput={(e) => handleContentInput(e)}
                  onPaste={handlePaste}
                  onDrop={handleDrop}
                  onDragOver={(e) => e.preventDefault()}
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
            {/* Properties Section */}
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
                    <p className="text-xs text-gray-400 mt-1">Select text first</p>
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
                      onClick={() => applyFormatting('removeFormat')}
                      className="p-2 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                      title="Clear Formatting"
                    >
                      <span className="text-sm">✕</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">Alignment</label>
                  <div className="flex space-x-2 mt-1">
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
                          backgroundImage: color === 'transparent' ? 'linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%, #ccc), linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%, #ccc)' : 'none',
                          backgroundSize: color === 'transparent' ? '8px 8px' : 'auto',
                          backgroundPosition: color === 'transparent' ? '0 0, 4px 4px' : 'auto'
                        }}
                        title={color === 'transparent' ? 'No Highlight' : color}
                      />
                    ))}
                  </div>
                </div>

                {/* Bullet Library */}
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase flex items-center gap-1">
                    <List className="h-3 w-3" />
                    Bullet Library
                  </label>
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

                {/* Numbering Library */}
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase flex items-center gap-1">
                    <ListOrdered className="h-3 w-3" />
                    Numbering Library
                  </label>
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

                {/* Insert Table with Visual Grid Selector */}
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase flex items-center gap-1">
                    <Table className="h-3 w-3" />
                    Insert Table
                  </label>
                  <VisualTableSelector onSelect={insertTable} />
                </div>

                {/* Table Manipulation */}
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
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="flex items-center gap-3 text-gov-gray-500">
          <Loader2 className="animate-spin h-8 w-8 text-gov-sidebar-600" />
          <span className="text-sm font-medium">Loading ordinances...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Approval Modal */}
      {approvalModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setApprovalModalOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Approve Ordinance</h3>
              <p className="text-gray-600 mb-4">
                Upload the signed PDF document to approve Ordinance No. {ordinanceToApprove?.ordinanceNumber}
              </p>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">Signed PDF Document</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
                {pdfFile && (
                  <p className="text-sm text-green-600 mt-2">Selected: {pdfFile.name}</p>
                )}
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => {
                    setApprovalModalOpen(false);
                    setOrdinanceToApprove(null);
                    setPdfFile(null);
                  }}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleApprove}
                  disabled={!pdfFile}
                  className={`px-4 py-2 text-white rounded-lg transition-colors ${
                    pdfFile 
                      ? 'bg-purple-600 hover:bg-purple-700' 
                      : 'bg-gray-400 cursor-not-allowed'
                  }`}
                >
                  Approve Ordinance
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gov-sidebar-100 rounded-xl">
            <Scale className="h-6 w-6 text-gov-sidebar-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gov-gray-900">Ordinances Management</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">Manage legislative ordinances</p>
          </div>
        </div>
        <button 
          onClick={handleNewOrdinance}
          className="gov-btn-primary self-start sm:self-auto"
        >
          <Plus className="h-4 w-4 mr-2" />
          New Ordinance
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gov-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search ordinances..."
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
            onClick={loadOrdinances}
            className="gov-btn-secondary"
          >
            <Search className="h-4 w-4 mr-2" />
            Search
          </button>
        </div>
      </div>

      {/* Draft & Pending Ordinances Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden mb-8">
        <div className="bg-amber-50 px-6 py-3 border-b border-amber-200">
          <h3 className="text-lg font-semibold text-amber-800 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-amber-500"></span>
            Draft & Pending Ordinances ({ordinances.filter(o => o.status === 'Draft' || o.status === 'Pending').length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Ordinance</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Visibility</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {ordinances.filter(o => o.status === 'Draft' || o.status === 'Pending').length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                    No draft or pending ordinances
                  </td>
                </tr>
              ) : (
                ordinances.filter(o => o.status === 'Draft' || o.status === 'Pending').map((ordinance) => (
                  <tr key={ordinance.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div>
                        <p className="text-sm font-medium text-gray-900">
                          Ordinance No. {ordinance.ordinanceNumber}, Series {ordinance.series}
                        </p>
                        <p className="text-sm text-gray-500 truncate max-w-md">{ordinance.title}</p>
                        <p className="text-xs text-gray-400">By: {ordinance.author}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(ordinance.status)}`}>
                        {ordinance.status}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {isAdmin ? (
                        <button
                          onClick={() => handleTogglePublic(ordinance)}
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                            ordinance.isPublic 
                              ? 'bg-green-100 text-green-800 hover:bg-green-200' 
                              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                          }`}
                        >
                          {ordinance.isPublic ? 'Public' : 'Private'}
                        </button>
                      ) : (
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          ordinance.isPublic 
                            ? 'bg-green-100 text-green-800' 
                            : 'bg-gray-100 text-gray-800'
                        }`}>
                          {ordinance.isPublic ? 'Public' : 'Private'}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex space-x-2">
                        {ordinance.status === 'Pending' && isAdmin && (
                          <button 
                            onClick={() => {
                              setOrdinanceToApprove(ordinance);
                              setApprovalModalOpen(true);
                            }}
                            className="p-2 text-purple-600 hover:bg-purple-50 rounded transition-colors"
                            title="Approve with PDF"
                          >
                            <span className="text-xs font-bold">Approve</span>
                          </button>
                        )}
                        <button 
                          onClick={() => handlePreview(ordinance)}
                          className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded transition-colors flex items-center gap-1"
                          title="Preview"
                        >
                          <Eye className="h-4 w-4" />
                          <span className="text-sm">View</span>
                        </button>
                        <button 
                          onClick={() => handlePrintDocument(ordinance)}
                          className="px-3 py-2 text-purple-600 hover:bg-purple-50 rounded transition-colors flex items-center gap-1"
                          title="Print Document"
                        >
                          <Printer className="h-4 w-4" />
                          <span className="text-sm">Print</span>
                        </button>
                        {/* Edit button - creator, assigned user, or staff of creator can edit */}
                        {canEditDocument(ordinance) && (
                          <button 
                            onClick={() => handleOpenBuilder(ordinance)}
                            className="px-3 py-2 text-green-600 hover:bg-green-50 rounded transition-colors flex items-center gap-1"
                            title="Edit"
                          >
                            <Pencil className="h-4 w-4" />
                            <span className="text-sm">Edit</span>
                          </button>
                        )}
                        {/* Delete button - only creator or System Admin can delete */}
                        {canDeleteDocument(ordinance) && (
                          <button
                            onClick={() => setDeleteConfirm(ordinance.id)}
                            className="px-3 py-2 text-red-600 hover:bg-red-50 rounded transition-colors flex items-center gap-1"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span className="text-sm">Delete</span>
                          </button>
                        )}
                        {/* Add Author button - only owner or admin can manage co-authors */}
                        {canManageCoAuthors(ordinance) && (
                          <button
                            onClick={() => openCoAuthorModal(ordinance)}
                            className="px-3 py-2 text-indigo-600 hover:bg-indigo-50 rounded transition-colors flex items-center gap-1"
                            title="Manage Co-Authors"
                          >
                            <UserPlus className="h-4 w-4" />
                            <span className="text-sm">Add Author</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Approved Ordinances Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="bg-purple-50 px-6 py-3 border-b border-purple-200">
          <h3 className="text-lg font-semibold text-purple-800 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-purple-500"></span>
            Approved Ordinances ({ordinances.filter(o => o.status === 'Approved').length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Ordinance</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Visibility</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {ordinances.filter(o => o.status === 'Approved').length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                    No approved ordinances
                  </td>
                </tr>
              ) : (
                ordinances.filter(o => o.status === 'Approved').map((ordinance) => (
                  <tr key={ordinance.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div>
                        <p className="text-sm font-medium text-gray-900">
                          Ordinance No. {ordinance.ordinanceNumber}, Series {ordinance.series}
                        </p>
                        <p className="text-sm text-gray-500 truncate max-w-md">{ordinance.title}</p>
                        <p className="text-xs text-gray-400">By: {ordinance.author}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(ordinance.status)}`}>
                        {ordinance.status}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {isAdmin ? (
                        <button
                          onClick={() => handleTogglePublic(ordinance)}
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                            ordinance.isPublic 
                              ? 'bg-green-100 text-green-800 hover:bg-green-200' 
                              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                          }`}
                        >
                          {ordinance.isPublic ? 'Public' : 'Private'}
                        </button>
                      ) : (
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          ordinance.isPublic 
                            ? 'bg-green-100 text-green-800' 
                            : 'bg-gray-100 text-gray-800'
                        }`}>
                          {ordinance.isPublic ? 'Public' : 'Private'}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex space-x-2">
                        <button 
                          onClick={() => handlePreview(ordinance)}
                          className="px-3 py-2 text-blue-600 hover:bg-blue-50 rounded transition-colors flex items-center gap-1"
                          title="Preview"
                        >
                          <Eye className="h-4 w-4" />
                          <span className="text-sm">View</span>
                        </button>
                        <button 
                          onClick={() => handlePrintDocument(ordinance)}
                          className="px-3 py-2 text-purple-600 hover:bg-purple-50 rounded transition-colors flex items-center gap-1"
                          title="Print Document"
                        >
                          <Printer className="h-4 w-4" />
                          <span className="text-sm">Print</span>
                        </button>
                        {/* Download button - only for approved ordinances with file */}
                        {(ordinance.fileId || ordinance.pdfUrl) && (
                          <button 
                            onClick={() => handleDownloadFile(ordinance)}
                            className="px-3 py-2 text-indigo-600 hover:bg-indigo-50 rounded transition-colors flex items-center gap-1"
                            title="Download Approved File"
                          >
                            <Download className="h-4 w-4" />
                            <span className="text-sm">Download</span>
                          </button>
                        )}
                        {/* Edit button - creator, assigned user, or staff of creator can edit */}
                        {canEditDocument(ordinance) && (
                          <button 
                            onClick={() => handleOpenBuilder(ordinance)}
                            className="px-3 py-2 text-green-600 hover:bg-green-50 rounded transition-colors flex items-center gap-1"
                            title="Edit"
                          >
                            <Pencil className="h-4 w-4" />
                            <span className="text-sm">Edit</span>
                          </button>
                        )}
                        {/* Delete button - only creator or System Admin can delete */}
                        {canDeleteDocument(ordinance) && (
                          <button 
                            onClick={() => setDeleteConfirm(ordinance.id)}
                            className="px-3 py-2 text-red-600 hover:bg-red-50 rounded transition-colors flex items-center gap-1"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span className="text-sm">Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Template Selection Modal */}
      {isTemplateSelectOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsTemplateSelectOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-2xl w-full p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold text-gray-900">Select Template</h2>
                <button onClick={() => setIsTemplateSelectOpen(false)} className="p-2 hover:bg-gray-100 rounded">
                  <X className="h-5 w-5 text-gray-500" />
                </button>
              </div>
              
              <p className="text-gray-600 mb-4">Choose a template to start with, or select blank page.</p>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                {/* Blank Page Option */}
                <button
                  onClick={() => handleSelectTemplate(undefined)}
                  className="p-6 border-2 border-dashed border-gray-300 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-all text-center"
                >
                  <FileText className="h-10 w-10 mx-auto mb-3 text-gray-400" />
                  <h3 className="font-semibold text-gray-700">Blank Page</h3>
                  <p className="text-sm text-gray-500 mt-1">Start with an empty document</p>
                </button>
                
                {/* Template Options */}
                {templates.length === 0 ? (
                  <div className="p-6 border border-gray-200 rounded-lg text-center text-gray-500">
                    <p>No ordinance templates available</p>
                    <p className="text-sm mt-1">Create templates in the Templates page</p>
                  </div>
                ) : (
                  templates.map((template) => (
                    <button
                      key={template.id}
                      onClick={() => handleSelectTemplate(template)}
                      className="p-6 border-2 border-gray-200 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-all text-left"
                    >
                      <LayoutTemplate className="h-8 w-8 mb-3 text-blue-500" />
                      <h3 className="font-semibold text-gray-900">{template.templateName}</h3>
                      <p className="text-xs text-gray-500 mt-1 uppercase">{template.type}</p>
                      {template.elements && (
                        <p className="text-sm text-gray-500 mt-2">
                          {template.elements.length} element{template.elements.length !== 1 ? 's' : ''}
                        </p>
                      )}
                    </button>
                  ))
                )}
              </div>
              
              <div className="flex justify-end">
                <button
                  onClick={() => setIsTemplateSelectOpen(false)}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal - matches print view style */}
      {isPreviewOpen && previewOrdinance && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsPreviewOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[95vh] overflow-y-auto">
              <div className="flex items-center justify-between p-4 border-b bg-gray-50">
                <h2 className="text-xl font-semibold text-gray-900">
                  Ordinance No. {previewOrdinance.ordinanceNumber} - Series {previewOrdinance.series}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePrintDocument(previewOrdinance)}
                    className="px-4 py-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors flex items-center gap-1"
                  >
                    <Printer className="h-4 w-4" />
                    <span className="text-sm">Print</span>
                  </button>
                  <button onClick={() => setIsPreviewOpen(false)} className="p-2 hover:bg-gray-200 rounded">
                    <X className="h-5 w-5 text-gray-500" />
                  </button>
                </div>
              </div>
              <div className="p-8 bg-gray-100 flex justify-center">
                {/* Ordinance Page - matches document builder layout exactly like print view */}
                <div
                  className="relative bg-white mx-auto"
                  style={{
                    width: '816px',
                    minHeight: '1056px',
                    padding: '72px',
                    boxShadow: '0 0 0 1px #d1d5db',
                    fontFamily: "'Times New Roman', Times, serif",
                    fontSize: '12pt',
                    lineHeight: 1.6,
                    color: '#000'
                  }}
                >
                  {/* Image Elements - Absolutely positioned on top of content */}
                  {previewOrdinance.imageElements && previewOrdinance.imageElements.map((img) => (
                    <div
                      key={img.id}
                      className="absolute"
                      style={{
                        left: `${img.x}px`,
                        top: `${img.y}px`,
                        width: `${img.width}px`,
                        height: 'auto',
                        zIndex: 10
                      }}
                    >
                      <img
                        src={img.src}
                        alt={img.alt}
                        style={{
                          width: '100%',
                          height: 'auto',
                          display: 'block'
                        }}
                      />
                    </div>
                  ))}
                  {/* Ordinance Content */}
                  <div 
                    className="text-justify"
                    style={{
                      fontFamily: "'Times New Roman', Times, serif",
                      fontSize: '12pt',
                      lineHeight: 1.6
                    }}
                    dangerouslySetInnerHTML={{ __html: previewOrdinance.content || '<p>No content available</p>' }} 
                  />
                </div>
              </div>
              <div className="p-4 border-t bg-gray-50 text-center">
                <p className="text-sm text-gray-600">
                  Status: <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(previewOrdinance.status)}`}>
                    {previewOrdinance.status}
                  </span>
                  <span className="mx-2">|</span>
                  {previewOrdinance.isPublic ? 'Public Document' : 'Private Document'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Approval Modal */}
      {approvalModalOpen && ordinanceToApprove && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setApprovalModalOpen(false)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Approve Ordinance</h3>
              <p className="text-gray-600 mb-4">
                Ordinance No. {ordinanceToApprove.ordinanceNumber}, Series {ordinanceToApprove.series}
              </p>
              <p className="text-sm text-gray-500 mb-4">
                Upload the signed PDF copy to approve this ordinance.
              </p>
              
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">Signed PDF Document</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                />
                {pdfFile && (
                  <p className="text-sm text-green-600 mt-1">Selected: {pdfFile.name}</p>
                )}
              </div>
              
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => {
                    setApprovalModalOpen(false);
                    setOrdinanceToApprove(null);
                    setPdfFile(null);
                  }}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleApprove}
                  disabled={!pdfFile}
                  className={`px-4 py-2 rounded-lg transition-colors ${
                    pdfFile 
                      ? 'bg-green-600 text-white hover:bg-green-700' 
                      : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  Approve & Upload
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Co-Author Management Modal */}
      {coAuthorModalOpen && ordinanceForCoAuthors && (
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
                Ordinance No. {ordinanceForCoAuthors.ordinanceNumber} - Series {ordinanceForCoAuthors.series}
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
                    {getEligibleCoAuthors(ordinanceForCoAuthors)
                      .filter(user =>
                        user.id !== ordinanceForCoAuthors.createdBy &&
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

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setDeleteConfirm(null)}></div>
            <div className="relative bg-white rounded-lg shadow-xl max-w-sm w-full p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Confirm Delete</h3>
              <p className="text-gray-600 mb-4">Are you sure you want to delete this ordinance? This action cannot be undone.</p>
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDelete(deleteConfirm)}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrdinancesPage;
