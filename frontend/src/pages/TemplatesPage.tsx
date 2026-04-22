import React, { useState, useEffect, useRef } from 'react';
import { templatesAdminApi, API_BASE_URL, STATIC_BASE_URL, getFileUrl } from '../services/api';
import { 
  FileStack, Plus, Pencil, Trash2, Search, X, FileText, Grid, Eye, 
  Type, Image, Minus, AlignLeft, AlignCenter, AlignRight, Bold, Italic,
  Type as TypeIcon, Palette, Upload, Save, ChevronLeft, LayoutTemplate,
  MousePointer2, Move, AlignCenterHorizontal, AlignCenterVertical,
  ArrowUp, ArrowDown, Table, Loader2
} from 'lucide-react';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';

// Template element types
interface TemplateElement {
  id: string;
  type: 'text' | 'image' | 'divider' | 'header' | 'placeholder';
  content: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  color?: string;
  backgroundColor?: string;
  placeholder?: string;
  // New formatting properties
  textDecoration?: 'none' | 'underline' | 'line-through';
  lineHeight?: number;
  letterSpacing?: number;
  padding?: number;
  border?: string;
  listStyleType?: 'none' | 'disc' | 'decimal';
  indent?: number;
  // Image property
  imageUrl?: string;
  // Lock property to prevent movement
  locked?: boolean;
}

interface Template {
  id: string;
  templateName: string;
  content: string;
  type: 'Resolution' | 'Ordinance' | 'Procurement and Budget' | 'Document';
  elements: TemplateElement[];
  createdAt: string;
}

interface TemplateFormData {
  templateName: string;
  content: string;
  type: 'Resolution' | 'Ordinance' | 'Procurement and Budget' | 'Document';
  elements: TemplateElement[];
}

const TEMPLATE_TYPES = ['Resolution', 'Ordinance', 'Procurement and Budget', 'Document'];

const FONT_FAMILIES = [
  { value: 'Arial', label: 'Arial' },
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Calibri', label: 'Calibri' },
  { value: 'Georgia', label: 'Georgia' },
  { value: 'Helvetica', label: 'Helvetica' },
  { value: 'Cambria', label: 'Cambria' }
];

const FIELD_PALETTE = [
  { type: 'header', label: 'Document Header', icon: FileText, placeholder: 'Republic of the Philippines\nProvince of Southern Leyte\nMunicipality of San Francisco' },
  { type: 'text', label: 'Text Block', icon: Type, placeholder: 'Enter text content...' },
  { type: 'placeholder', label: 'Dynamic Field', icon: TypeIcon, placeholder: '{{resolutionNumber}}' },
  { type: 'image', label: 'Logo/Image', icon: Image, placeholder: '' },
  { type: 'divider', label: 'Divider Line', icon: Minus, placeholder: '' },
];

const TemplatesPage: React.FC = () => {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [pageSize, setPageSize] = useState<'letter' | 'legal' | 'a4'>('letter');
  const [pageOrientation, setPageOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pageMargins, setPageMargins] = useState({ top: 72, bottom: 72, left: 72, right: 72 });
  const canvasRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Text formatting state like ResolutionsPage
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
  
  const [formData, setFormData] = useState<TemplateFormData>({
    templateName: '',
    content: '',
    type: 'Resolution',
    elements: []
  });

  const { showToast } = useToast();
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<HTMLImageElement | null>(null);
  const [selectedImageField, setSelectedImageField] = useState<string | null>(null);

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

  useEffect(() => {
    loadTemplates();

    // Poll for real-time updates every 30 seconds
    const interval = setInterval(() => {
      loadTemplates();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  // Set editor content when builder opens
  useEffect(() => {
    if (isBuilderOpen && editorRef.current) {
      editorRef.current.innerHTML = formData.content || '<p><br></p>';
    }
  }, [isBuilderOpen]);

  const loadTemplates = async () => {
    try {
      setLoading(true);
      const response = await templatesAdminApi.getAll();
      let data = response.templates || [];
      if (typeFilter) {
        data = data.filter((t: Template) => t.type === typeFilter);
      }
      if (searchTerm) {
        data = data.filter((t: Template) => 
          t.templateName.toLowerCase().includes(searchTerm.toLowerCase())
        );
      }
      setTemplates(data);
    } catch (error: any) {
      console.log('Templates API not available');
      if (error.response?.status === 404) {
        showToast('Templates API not available yet. Feature coming soon.', 'info');
      } else {
        showToast('Failed to load templates', 'error');
      }
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenBuilder = async (template?: Template) => {
    if (template) {
      try {
        // Fetch fresh template data with reconstructed images from GridFS
        const response = await templatesAdminApi.getById(template.id);
        const freshTemplate = response.template;
        
        setEditingTemplate(freshTemplate);
        setFormData({
          templateName: freshTemplate.templateName,
          content: freshTemplate.content,
          type: freshTemplate.type,
          elements: freshTemplate.elements || []
        });
        
        // Load image elements from template into imageElements state
        if (freshTemplate.elements && freshTemplate.elements.length > 0) {
          const loadedImages = freshTemplate.elements
            .filter((el: any) => el.type === 'image')
            .map((el: any) => {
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
                gridfsId: el.gridfsId // Preserve gridfsId for saving
              };
            });
          setImageElements(loadedImages);
        } else {
          setImageElements([]);
        }
        
        // Load page properties if they exist
        if (freshTemplate.pageSize) setPageSize(freshTemplate.pageSize);
        if (freshTemplate.pageOrientation) setPageOrientation(freshTemplate.pageOrientation);
        if (freshTemplate.pageMargins) setPageMargins(freshTemplate.pageMargins);
        
      } catch (error) {
        // Fallback to cached data if fetch fails
        setEditingTemplate(template);
        setFormData({
          templateName: template.templateName,
          content: template.content,
          type: template.type,
          elements: template.elements || []
        });
        setImageElements([]);
      }
    } else {
      setEditingTemplate(null);
      setFormData({ 
        templateName: '', 
        content: '', 
        type: 'Resolution',
        elements: []
      });
      setImageElements([]);
    }
    setIsBuilderOpen(true);
  };

  const handleCloseBuilder = () => {
    setIsBuilderOpen(false);
    setEditingTemplate(null);
  };

  // Apply formatting to selected text only - like ResolutionsPage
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

  // Apply font size to selected text only
  const applyFontSize = (size: number) => {
    if (editorRef.current) {
      editorRef.current.focus();
      
      setTimeout(() => {
        try {
          // execCommand fontSize expects 1-7 scale, convert pt to approximate size
          let fontSizeValue: string;
          if (size <= 10) fontSizeValue = '1';
          else if (size <= 13) fontSizeValue = '2';
          else if (size <= 16) fontSizeValue = '3';
          else if (size <= 18) fontSizeValue = '4';
          else if (size <= 24) fontSizeValue = '5';
          else if (size <= 32) fontSizeValue = '6';
          else fontSizeValue = '7';
          
          document.execCommand('fontSize', false, fontSizeValue);
          
          // Also apply style to ensure it sticks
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

  // Apply line height to selected text only
  const applyLineHeight = (lineHeight: number) => {
    if (editorRef.current) {
      editorRef.current.focus();
      
      setTimeout(() => {
        try {
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (!range.collapsed) {
              const span = document.createElement('span');
              span.style.lineHeight = String(lineHeight);
              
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
          console.error('Line height error:', e);
        }
      }, 10);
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

  // Handle content input
  const handleContentInput = (e: React.FormEvent<HTMLDivElement>) => {
    const content = e.currentTarget.innerHTML;
    setFormData(prev => ({...prev, content}));
  };

  // Make images draggable and resizable
  const updateDraggableImages = () => {
    if (!editorRef.current) return;
    
    const images = editorRef.current.querySelectorAll('img');
    images.forEach((img) => {
      (img as HTMLElement).setAttribute('draggable', 'true');
      img.style.cursor = 'move';
      
      // Add click handler for selection
      img.onclick = (e) => {
        e.stopPropagation();
        setSelectedImage(img as HTMLImageElement);
        // Add visual selection indicator
        images.forEach(i => i.style.outline = 'none');
        img.style.outline = '2px solid #3b82f6';
        img.style.outlineOffset = '2px';
      };
      
      img.addEventListener('mousedown', (e) => {
        const mouseEvent = e as MouseEvent;
        const target = mouseEvent.target as HTMLElement;
        const rect = target.getBoundingClientRect();
        const isNearEdge = mouseEvent.clientX > rect.right - 10 || 
                          mouseEvent.clientY > rect.bottom - 10;
        
        if (isNearEdge) {
          target.style.cursor = 'se-resize';
          handleResize(mouseEvent, target as HTMLImageElement);
        } else {
          target.style.cursor = 'move';
          handleDrag(mouseEvent, target);
        }
      });
    });
    
    // Clear selection when clicking outside images
    editorRef.current.onclick = (e) => {
      if (e.target === editorRef.current) {
        setSelectedImage(null);
        images.forEach(i => i.style.outline = 'none');
      }
    };
  };

  const handleDrag = (e: MouseEvent, element: HTMLElement) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = element.offsetLeft;
    const startTop = element.offsetTop;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      element.style.position = 'relative';
      element.style.left = `${startLeft + dx}px`;
      element.style.top = `${startTop + dy}px`;
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      element.style.cursor = 'move';
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleResize = (e: MouseEvent, element: HTMLImageElement) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = element.offsetWidth;
    const startHeight = element.offsetHeight;
    const aspectRatio = startWidth / startHeight;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      moveEvent.preventDefault();
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      
      // Use the larger delta for proportional scaling
      const delta = Math.max(dx, dy);
      const newWidth = Math.max(50, startWidth + delta);
      const newHeight = newWidth / aspectRatio;
      
      element.style.width = `${newWidth}px`;
      element.style.height = `${newHeight}px`;
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      element.style.cursor = 'move';
      // Save the new size to formData
      if (editorRef.current) {
        const newContent = editorRef.current.innerHTML;
        setFormData(prev => ({...prev, content: newContent}));
      }
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Handle image upload as separate field element - server side
  const [imageUploadProgress, setImageUploadProgress] = useState<number>(0);
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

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
      
      const response = await templatesAdminApi.uploadImage(formData, (progress) => {
        setImageUploadProgress(progress);
      });
      
      if (response.imageUrl) {
        const newImage = {
          id: `img_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          src: `${API_BASE_URL}/files/gridfs/${response.gridfsId}`, // Use direct API URL for image
          alt: file.name,
          x: 50,
          y: 50,
          width: 150,
          height: 100,
          locked: false,
          gridfsId: response.gridfsId // Store gridfsId for reconstruction
        };
        setImageElements(prev => [...prev, newImage]);
        showToast('Image uploaded successfully', 'success');
      } else {
        showToast('Failed to upload image', 'error');
      }
    } catch (error: any) {
      console.error('Error uploading image:', error);
      showToast(error.message || 'Failed to upload image', 'error');
    } finally {
      setIsUploadingImage(false);
      setImageUploadProgress(0);
    }
    
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Update image position
  const updateImagePosition = (id: string, x: number, y: number) => {
    setImageElements(prev => prev.map(img => 
      img.id === id ? {...img, x, y} : img
    ));
  };

  // Update image size
  const updateImageSize = (id: string, width: number, height: number) => {
    setImageElements(prev => prev.map(img => 
      img.id === id ? {...img, width, height} : img
    ));
  };

  // Delete image element
  const deleteImage = (id: string) => {
    setImageElements(prev => prev.filter(img => img.id !== id));
    setSelectedImageField(null);
  };

  // Toggle lock status for image
  const toggleImageLock = (id: string) => {
    setImageElements(prev => prev.map(img => 
      img.id === id ? {...img, locked: !img.locked} : img
    ));
  };

  // Handle image field drag
  const handleImageFieldDrag = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    const img = imageElements.find(i => i.id === id);
    if (!img) return;
    
    // Don't drag if locked
    if (img.locked) return;
    
    const startX = e.clientX;
    const startY = e.clientY;
    const startImgX = img.x;
    const startImgY = img.y;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      moveEvent.preventDefault();
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      updateImagePosition(id, startImgX + dx, startImgY + dy);
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Handle image field resize
  const handleImageFieldResize = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    const img = imageElements.find(i => i.id === id);
    if (!img) return;
    
    // Don't resize if locked
    if (img.locked) return;
    
    const startX = e.clientX;
    const startWidth = img.width;
    const aspectRatio = img.width / img.height;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      moveEvent.preventDefault();
      const dx = moveEvent.clientX - startX;
      const newWidth = Math.max(50, startWidth + dx);
      const newHeight = newWidth / aspectRatio;
      updateImageSize(id, newWidth, newHeight);
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Save template
  const handleSave = async () => {
    try {
      // Get the latest content from the editor before saving (ensure sync)
      const latestContent = editorRef.current?.innerHTML || formData.content || '<p><br></p>';
      
      // Update formData with latest content
      setFormData(prev => ({ ...prev, content: latestContent }));
      
      // Save content
      const contentToSave = latestContent;
      
      // Build elements array including image elements with proper structure
      // Images now use server-side URLs instead of base64
      const elementsToSave = [
        // Add text/header elements from the content structure
        ...(formData.elements || []).filter((el: any) => el.type !== 'image'),
        
        // Add image elements - now with server-side URLs
        ...imageElements.map(img => ({
          id: img.id,
          type: 'image' as const,
          content: img.alt,
          imageUrl: img.src, // Keep gridfs:// or data: URL as is
          x: img.x,
          y: img.y,
          width: img.width,
          height: img.height,
          locked: img.locked || false,
          gridfsId: img.gridfsId // Preserve gridfsId for reconstruction
        }))
      ];
      
      const dataToSave = {
        templateName: formData.templateName,
        type: formData.type,
        content: contentToSave,
        elements: elementsToSave,
        pageSize,
        pageOrientation,
        pageMargins
      };
      
      if (editingTemplate) {
        await templatesAdminApi.update(editingTemplate.id, dataToSave);
        showToast('Template updated successfully', 'success');
      } else {
        await templatesAdminApi.create(dataToSave);
        showToast('Template created successfully', 'success');
      }
      handleCloseBuilder();
      loadTemplates();
    } catch (error: any) {
      if (error.response?.status === 404) {
        showToast('Templates API not available yet.', 'info');
      } else {
        showToast(error.message || 'Failed to save template', 'error');
      }
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await templatesAdminApi.delete(id);
      showToast('Template deleted successfully', 'success');
      setDeleteConfirm(null);
      loadTemplates();
    } catch (error: any) {
      showToast(error.message || 'Failed to delete template', 'error');
    }
  };

  const getTypeColor = (type: string) => {
    switch(type) {
      case 'Resolution': return 'bg-purple-100 text-purple-800';
      case 'Ordinance': return 'bg-green-100 text-green-800';
      case 'Procurement and Budget': return 'bg-blue-100 text-blue-800';
      default: return 'bg-gray-100 text-gray-800';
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
      
      // Add resize handles to cells
      const cells = table.querySelectorAll('td, th');
      const rows = table.querySelectorAll('tr');
      const cols = table.querySelectorAll('col');
      
      cells.forEach((cell) => {
        const cellEl = cell as HTMLElement;
        cellEl.style.position = 'relative';
        
        // Remove existing handles if any
        const existingHandles = cellEl.querySelectorAll('.resize-handle');
        existingHandles.forEach(h => h.remove());
        
        // Create resize handles for all 4 sides
        const sides = ['top', 'right', 'bottom', 'left'] as const;
        
        sides.forEach((side) => {
          const handle = document.createElement('div');
          handle.className = 'resize-handle';
          
          if (side === 'top' || side === 'bottom') {
            // Row resize handles (horizontal line, row-resize cursor)
            handle.style.cssText = `position:absolute;${side}:0;left:0;width:100%;height:5px;cursor:row-resize;z-index:20;background:transparent;`;
          } else {
            // Column resize handles (vertical line, col-resize cursor)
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
            const rowIndex = Array.from(rows).indexOf(cellEl.parentElement as HTMLTableRowElement);
            
            const handleMouseMove = (moveEvent: MouseEvent) => {
              if (side === 'left' || side === 'right') {
                // Column resize
                const dx = moveEvent.clientX - startX;
                const newWidth = Math.max(30, startWidth + (side === 'right' ? dx : -dx));
                
                // Update all cells in this column
                rows.forEach((row) => {
                  const rowCells = row.querySelectorAll('td, th');
                  if (rowCells[cellIndex]) {
                    (rowCells[cellIndex] as HTMLElement).style.width = newWidth + 'px';
                    (rowCells[cellIndex] as HTMLElement).style.minWidth = newWidth + 'px';
                  }
                });
                
                // Update col element if exists
                if (cols[cellIndex]) {
                  cols[cellIndex].style.width = newWidth + 'px';
                }
              } else {
                // Row resize
                const dy = moveEvent.clientY - startY;
                const newHeight = Math.max(20, startHeight + (side === 'bottom' ? dy : -dy));
                
                // Update the row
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

  // Make table draggable
  const makeTableDraggable = (tableEl: HTMLElement) => {
    let isDragging = false;
    let startX = 0, startY = 0;
    let initialLeft = 0, initialTop = 0;
    
    // Add drag handle to table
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
    
    // Show/hide drag handle on hover
    tableEl.addEventListener('mouseenter', () => {
      dragHandle.style.display = 'block';
    });
    tableEl.addEventListener('mouseleave', () => {
      if (!isDragging) dragHandle.style.display = 'none';
    });
  };

  // Table manipulation functions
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
      newCell.style.cssText = 'border:1px solid #000;padding:8px;position:relative;user-select:text;-webkit-user-select:text;cursor:text;';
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
      setTimeout(() => {
        makeTablesResizable();
      }, 50);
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
      newCell.style.cssText = 'border:1px solid #000;padding:8px;position:relative;user-select:text;-webkit-user-select:text;cursor:text;';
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
      setTimeout(() => {
        makeTablesResizable();
      }, 50);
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
        // If this is the last cell, delete the row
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

  // Template Builder View - Rich Text Editor like ResolutionsPage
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
              {editingTemplate ? 'Edit Template' : 'New Template'}
            </h1>
          </div>
          <div className="flex items-center space-x-3">
            <input
              type="text"
              placeholder="Template Name"
              value={formData.templateName}
              onChange={(e) => setFormData({...formData, templateName: e.target.value})}
              className="px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
            />
            <select
              value={formData.type}
              onChange={(e) => setFormData({...formData, type: e.target.value as any})}
              className="px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
            >
              {TEMPLATE_TYPES.map(t => (<option key={t} value={t}>{t}</option>))}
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
          {/* Center - Document Canvas with Multiple Pages */}
          <div className="flex-1 bg-gray-300 overflow-auto p-8">
            {/* Page Container - Multiple Pages Stack */}
            <div className="flex flex-col gap-8 pb-8">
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
                {/* Template Content Editor */}
                <div
                  ref={editorRef}
                  className="w-full min-h-full focus:outline-none relative"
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
                />
                
                {/* Image Fields - Absolutely positioned on top of editor */}
                {imageElements.map((img) => (
                  <div
                    key={img.id}
                    className="absolute cursor-move"
                    style={{
                      left: `${img.x}px`,
                      top: `${img.y}px`,
                      width: `${img.width}px`,
                      height: 'auto',
                      zIndex: 10
                    }}
                    onMouseDown={(e) => handleImageFieldDrag(e, img.id)}
                  >
                    <img
                      src={img.src}
                      alt={img.alt}
                      style={{
                        width: '100%',
                        height: 'auto',
                        display: 'block'
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedImageField(img.id);
                      }}
                    />
                    {/* Resize handle - only show if not locked */}
                    {selectedImageField === img.id && !img.locked && (
                      <div
                        className="absolute bottom-0 right-0 w-4 h-4 bg-blue-500 cursor-se-resize"
                        onMouseDown={(e) => handleImageFieldResize(e, img.id)}
                      />
                    )}
                    {/* Lock/Unlock button */}
                    {selectedImageField === img.id && (
                      <button
                        className={`absolute -top-6 left-0 ${img.locked ? 'bg-yellow-500' : 'bg-gray-500'} text-white text-xs px-2 py-1 rounded`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleImageLock(img.id);
                        }}
                        title={img.locked ? 'Unlock position' : 'Lock position'}
                      >
                        {img.locked ? '🔒 Locked' : '🔓 Unlocked'}
                      </button>
                    )}
                    {/* Delete button */}
                    {selectedImageField === img.id && (
                      <button
                        className="absolute -top-6 right-0 bg-red-500 text-white text-xs px-2 py-1 rounded"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteImage(img.id);
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
              
              {/* Page 2 - for overflow content */}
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
                  <p>Additional pages will be created automatically when content overflows</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Sidebar - Page Layout & Text Properties */}
          <div className="w-72 bg-white border-l overflow-y-auto">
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

            {/* Text Properties Section - Like ResolutionsPage */}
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
                    onChange={(e) => {
                      const newFont = e.target.value;
                      setTextFormatting({...textFormatting, fontFamily: newFont});
                      applyFormatting('fontName', newFont);
                    }}
                    className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                  >
                    {FONT_FAMILIES.map(font => (
                      <option key={font.value} value={font.value}>{font.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">Font Size (Selected Text)</label>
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
                  <p className="text-xs text-gray-400 mt-1">Select text first, then choose size</p>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">Style</label>
                  <div className="flex gap-2 mt-1">
                    <button
                      onClick={() => applyFormatting('bold')}
                      className={`p-2 rounded border ${textFormatting.fontWeight === 'bold' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      title="Bold"
                    >
                      <Bold className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => applyFormatting('italic')}
                      className={`p-2 rounded border ${textFormatting.fontStyle === 'italic' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      title="Italic"
                    >
                      <Italic className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => applyFormatting('underline')}
                      className={`p-2 rounded border ${textFormatting.textDecoration === 'underline' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      title="Underline"
                    >
                      <Minus className="h-4 w-4" />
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
                  <label className="text-xs font-medium text-gray-500 uppercase">Alignment</label>
                  <div className="flex gap-2 mt-1">
                    <button
                      onClick={() => {
                        setTextFormatting({...textFormatting, textAlign: 'left'});
                        applyFormatting('justifyLeft');
                      }}
                      className={`p-2 rounded border ${textFormatting.textAlign === 'left' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      title="Align Left"
                    >
                      <AlignLeft className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => {
                        setTextFormatting({...textFormatting, textAlign: 'center'});
                        applyFormatting('justifyCenter');
                      }}
                      className={`p-2 rounded border ${textFormatting.textAlign === 'center' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      title="Center"
                    >
                      <AlignCenter className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => {
                        setTextFormatting({...textFormatting, textAlign: 'right'});
                        applyFormatting('justifyRight');
                      }}
                      className={`p-2 rounded border ${textFormatting.textAlign === 'right' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      title="Align Right"
                    >
                      <AlignRight className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => {
                        setTextFormatting({...textFormatting, textAlign: 'justify'});
                        applyFormatting('justifyFull');
                      }}
                      className={`p-2 rounded border ${textFormatting.textAlign === 'justify' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50'}`}
                      title="Justify"
                    >
                      <AlignLeft className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">Line Spacing (Selected Text)</label>
                  <select
                    value={textFormatting.lineHeight}
                    onChange={(e) => {
                      const newLineHeight = parseFloat(e.target.value);
                      setTextFormatting({...textFormatting, lineHeight: newLineHeight});
                      applyLineHeight(newLineHeight);
                    }}
                    className="w-full mt-1 px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={1}>Single (1.0)</option>
                    <option value={1.15}>1.15</option>
                    <option value={1.5}>1.5</option>
                    <option value={2}>Double (2.0)</option>
                  </select>
                  <p className="text-xs text-gray-400 mt-1">Select text first, then choose spacing</p>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">Color</label>
                  <input
                    type="color"
                    value={textFormatting.color}
                    onChange={(e) => {
                      const newColor = e.target.value;
                      setTextFormatting({...textFormatting, color: newColor});
                      applyFormatting('foreColor', newColor);
                    }}
                    className="w-full mt-1 h-10 rounded border border-gray-300 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Insert Fields Section */}
            <div className="p-4 border-b">
              <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                <TypeIcon className="h-4 w-4 mr-2" />
                Insert Fields
              </h3>
              <div className="space-y-2">
                <p className="text-xs text-gray-500 mb-2">Click to insert dynamic fields:</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => applyFormatting('insertHTML', '<span class="text-blue-600 font-semibold">{{resolutionNumber}}</span>')}
                    className="px-2 py-1.5 bg-blue-50 text-blue-700 rounded text-xs hover:bg-blue-100 text-left"
                  >
                    Resolution No.
                  </button>
                  <button
                    onClick={() => applyFormatting('insertHTML', '<span class="text-blue-600 font-semibold">{{series}}</span>')}
                    className="px-2 py-1.5 bg-blue-50 text-blue-700 rounded text-xs hover:bg-blue-100 text-left"
                  >
                    Series
                  </button>
                  <button
                    onClick={() => applyFormatting('insertHTML', '<span class="text-blue-600 font-semibold">{{title}}</span>')}
                    className="px-2 py-1.5 bg-blue-50 text-blue-700 rounded text-xs hover:bg-blue-100 text-left"
                  >
                    Title
                  </button>
                  <button
                    onClick={() => applyFormatting('insertHTML', '<span class="text-blue-600 font-semibold">{{date}}</span>')}
                    className="px-2 py-1.5 bg-blue-50 text-blue-700 rounded text-xs hover:bg-blue-100 text-left"
                  >
                    Date
                  </button>
                  <button
                    onClick={() => applyFormatting('insertHTML', '<span class="text-blue-600 font-semibold">{{author}}</span>')}
                    className="px-2 py-1.5 bg-blue-50 text-blue-700 rounded text-xs hover:bg-blue-100 text-left"
                  >
                    Author
                  </button>
                  <button
                    onClick={() => applyFormatting('insertHTML', '<span class="text-blue-600 font-semibold">{{ordinanceNumber}}</span>')}
                    className="px-2 py-1.5 bg-blue-50 text-blue-700 rounded text-xs hover:bg-blue-100 text-left"
                  >
                    Ordinance No.
                  </button>
                </div>
              </div>
            </div>

            {/* Table Options Section */}
            <div className="p-4 border-b bg-gray-50">
              <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                <Table className="h-4 w-4 mr-2" />
                Table Options
              </h3>
              <div className="space-y-2">
                <label className="text-xs font-medium text-gray-500 uppercase">Insert Table</label>
                <div className="grid grid-cols-5 gap-1">
                  {Array.from({ length: 25 }, (_, i) => {
                    const row = Math.floor(i / 5) + 1;
                    const col = (i % 5) + 1;
                    return (
                      <button
                        key={i}
                        onClick={() => insertTable(row, col)}
                        className="w-full aspect-square bg-gray-200 hover:bg-blue-200 border border-gray-300 rounded"
                        title={`${row}x${col} table`}
                      />
                    );
                  })}
                </div>
                <p className="text-xs text-gray-500 mt-1">Click grid to insert table</p>
                
                <div className="grid grid-cols-2 gap-1 mt-3">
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
                  onClick={deleteTableCell}
                  className="w-full p-1 text-xs bg-red-50 hover:bg-red-100 text-red-600 rounded mt-2"
                  title="Delete Selected Cell/Row"
                >
                  ✕ Delete Cell/Row
                </button>
              </div>
            </div>

            {/* Image Properties - Shows when image field is selected */}
            {selectedImageField && imageElements.find(img => img.id === selectedImageField) && (
              <div className="p-4 border-b bg-blue-50">
                <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                  <Image className="h-4 w-4 mr-2" />
                  Image Properties
                </h3>
                <div className="space-y-3">
                  {(() => {
                    const img = imageElements.find(i => i.id === selectedImageField)!;
                    return (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs font-medium text-gray-500 uppercase">X Position</label>
                            <input
                              type="number"
                              value={img.x}
                              onChange={(e) => updateImagePosition(img.id, parseInt(e.target.value) || 0, img.y)}
                              className="w-full mt-1 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-medium text-gray-500 uppercase">Y Position</label>
                            <input
                              type="number"
                              value={img.y}
                              onChange={(e) => updateImagePosition(img.id, img.x, parseInt(e.target.value) || 0)}
                              className="w-full mt-1 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs font-medium text-gray-500 uppercase">Width (px)</label>
                            <input
                              type="number"
                              value={img.width}
                              onChange={(e) => {
                                const newWidth = parseInt(e.target.value) || 50;
                                const aspectRatio = img.width / img.height;
                                updateImageSize(img.id, newWidth, newWidth / aspectRatio);
                              }}
                              className="w-full mt-1 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-medium text-gray-500 uppercase">Height (px)</label>
                            <input
                              type="number"
                              value={Math.round(img.height)}
                              readOnly
                              className="w-full mt-1 px-2 py-1 border border-gray-300 rounded text-sm bg-gray-100"
                            />
                          </div>
                        </div>

                        <div className="pt-2 border-t">
                          <button
                            onClick={() => toggleImageLock(img.id)}
                            className={`w-full px-4 py-2 mb-2 ${img.locked ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'} rounded flex items-center justify-center`}
                          >
                            {img.locked ? '🔒 Unlock Position' : '🔓 Lock Position'}
                          </button>
                          <button
                            onClick={() => deleteImage(img.id)}
                            className="w-full px-4 py-2 bg-red-100 text-red-700 rounded hover:bg-red-200 flex items-center justify-center"
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete Image
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Insert Elements Section */}
            <div className="p-4 border-b">
              <h3 className="font-semibold text-gray-900 flex items-center mb-4">
                <Image className="h-4 w-4 mr-2" />
                Insert Elements
              </h3>
              <div className="space-y-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 flex items-center justify-center"
                >
                  <Upload className="h-4 w-4 mr-2" />
                  Upload Logo/Image
                </button>
                <p className="text-xs text-gray-500 text-center">
                  Click an image to select, drag to move, resize from corner
                </p>
                <button
                  onClick={() => applyFormatting('insertHTML', '<hr style="border: none; border-top: 2px solid #000; margin: 16px 0;" />')}
                  className="w-full px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 flex items-center justify-center"
                >
                  <Minus className="h-4 w-4 mr-2" />
                  Insert Divider
                </button>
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
          <span className="text-sm font-medium">Loading templates...</span>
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
            <FileStack className="h-6 w-6 text-gov-sidebar-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gov-gray-900">Document Templates</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">Manage reusable document templates</p>
          </div>
        </div>
        <button 
          onClick={() => handleOpenBuilder()}
          className="gov-btn-primary self-start sm:self-auto"
        >
          <Plus className="h-4 w-4 mr-2" />
          New Template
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
              placeholder="Search templates..."
              className="gov-input pl-10"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="gov-select max-w-[180px]"
          >
            <option value="">All Types</option>
            {TEMPLATE_TYPES.map(t => (<option key={t} value={t}>{t}</option>))}
          </select>
          <button onClick={loadTemplates} className="gov-btn-secondary">
            <Search className="h-4 w-4 mr-2" />
            Search
          </button>
        </div>
      </div>

      {/* Templates Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov overflow-hidden">
        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>Template</th>
                <th>Type</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {templates.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center text-gov-gray-500">
                      <FileStack className="h-12 w-12 mb-3 text-gov-gray-300" />
                      <p className="text-sm font-medium">No templates found</p>
                      <p className="text-xs mt-1">Create a new template to get started</p>
                    </div>
                  </td>
                </tr>
              ) : (
                templates.map((template) => (
                  <tr key={template.id}>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-gov-sidebar-100 rounded-lg">
                          <FileText className="h-4 w-4 text-gov-sidebar-600" />
                        </div>
                        <p className="text-sm font-semibold text-gov-gray-900">{template.templateName}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`gov-badge ${getTypeColor(template.type)}`}>
                        {template.type}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={() => handleOpenBuilder(template)} 
                          className="p-2 text-gov-sidebar-600 hover:bg-gov-sidebar-50 rounded-lg transition-colors"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button 
                          onClick={() => setDeleteConfirm(template.id)} 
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

      {/* Delete Confirmation */}
      <ConfirmationDialog
        isOpen={!!deleteConfirm}
        title="Delete Template"
        message="Are you sure you want to delete this document template? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
        onConfirm={() => deleteConfirm && handleDelete(deleteConfirm)}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
};

export default TemplatesPage;
