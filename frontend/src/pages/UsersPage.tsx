import React, { useState, useEffect } from 'react';
import { usersApi } from '../services/api';
import { Users, Plus, Pencil, Trash2, Search, X, Eye, EyeOff, Loader2, UserPlus, Shield } from 'lucide-react';
import { useToast } from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';

interface User {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt?: string;
  assignedStaffId?: string;
}

interface UserFormData {
  username: string;
  fullName: string;
  email: string;
  password: string;
  role: string;
  isActive: boolean;
  assignedStaffId?: string;
}

const ROLES = ['System Administrator', 'Administrator', 'Vice Mayor', 'SB Member', 'Legislative Staff'];

const UsersPage: React.FC = () => {
  const { showToast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<UserFormData>({
    username: '',
    fullName: '',
    email: '',
    password: '',
    role: 'Legislative Staff',
    isActive: true,
    assignedStaffId: ''
  });
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // Get potential supervisors (Administrator, Vice Mayor, SB Member) for assignment
  const supervisors = users.filter(u => 
    ['Administrator', 'Vice Mayor', 'SB Member'].includes(u.role) && u.isActive
  );

  useEffect(() => {
    loadUsers();

    // Poll for real-time updates every 60 seconds, but only when tab is visible
    let interval: NodeJS.Timeout;
    const startPolling = () => {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          loadUsers();
        }
      }, 60000);
    };

    startPolling();

    // Pause/resume polling based on tab visibility
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadUsers(); // Refresh immediately when tab becomes visible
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

  const loadUsers = async () => {
    try {
      setLoading(true);
      const response = await usersApi.getAll();
      setUsers(response.users || []);
    } catch (error) {
      console.error('Error loading users:', error);
      showToast('Failed to load users', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (user?: User) => {
    if (user) {
      setEditingUser(user);
      setFormData({
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        password: '',
        role: user.role,
        isActive: user.isActive,
        assignedStaffId: user.assignedStaffId || ''
      });
    } else {
      setEditingUser(null);
      setFormData({
        username: '',
        fullName: '',
        email: '',
        password: '',
        role: 'Legislative Staff',
        isActive: true,
        assignedStaffId: ''
      });
    }
    setIsModalOpen(true);
    setShowPassword(false);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingUser(null);
    setFormData({
      username: '',
      fullName: '',
      email: '',
      password: '',
      role: 'Legislative Staff',
      isActive: true,
      assignedStaffId: ''
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (editingUser) {
        const updateData = { ...formData };
        if (!updateData.password) delete (updateData as any).password;
        await usersApi.update(editingUser.id, updateData);
        showToast('User updated successfully', 'success');
      } else {
        await usersApi.create(formData);
        showToast('User created successfully', 'success');
      }
      handleCloseModal();
      loadUsers();
    } catch (error: any) {
      showToast(error.message || 'Failed to save user', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await usersApi.delete(id);
      showToast('User deleted successfully', 'success');
      setDeleteConfirm(null);
      loadUsers();
    } catch (error: any) {
      showToast(error.message || 'Failed to delete user', 'error');
    }
  };

  const handleToggleStatus = async (user: User) => {
    try {
      await usersApi.update(user.id, { isActive: !user.isActive });
      showToast(`User ${user.isActive ? 'deactivated' : 'activated'} successfully`, 'success');
      loadUsers();
    } catch (error: any) {
      showToast(error.message || 'Failed to update status', 'error');
    }
  };

  const filteredUsers = users.filter(user =>
    user.fullName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.role?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="flex items-center gap-3 text-gov-gray-500">
          <Loader2 className="animate-spin h-8 w-8 text-gov-sidebar-600" />
          <span className="text-sm font-medium">Loading users...</span>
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
            <Users className="h-6 w-6 text-gov-sidebar-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gov-gray-900">User Management</h1>
            <p className="text-sm text-gov-gray-500 mt-0.5">Manage system users and their roles</p>
          </div>
        </div>
        <button 
          onClick={() => handleOpenModal()}
          className="gov-btn-primary self-start sm:self-auto"
        >
          <UserPlus className="h-4 w-4 mr-2" />
          Add User
        </button>
      </div>

      {/* Search */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov p-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gov-gray-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search users by name, username, email, or role..."
            className="gov-input pl-10"
          />
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-gov overflow-hidden">
        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center text-gov-gray-500">
                      <Users className="h-12 w-12 mb-3 text-gov-gray-300" />
                      <p className="text-sm font-medium">No users found</p>
                      <p className="text-xs mt-1">Try adjusting your search terms</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gov-sidebar-100 flex items-center justify-center">
                          <span className="text-sm font-semibold text-gov-sidebar-700">
                            {user.fullName?.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-gov-gray-900">{user.fullName}</p>
                          <p className="text-sm text-gov-gray-500">{user.email}</p>
                          <p className="text-xs text-gov-gray-400">@{user.username}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="gov-badge-info">
                        <Shield className="h-3 w-3 mr-1" />
                        {user.role}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => handleToggleStatus(user)}
                        className={`gov-badge cursor-pointer transition-colors ${
                          user.isActive 
                            ? 'gov-badge-success' 
                            : 'gov-badge-error'
                        }`}
                      >
                        {user.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={() => handleOpenModal(user)}
                          className="p-2 text-gov-sidebar-600 hover:bg-gov-sidebar-50 rounded-lg transition-colors"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button 
                          onClick={() => setDeleteConfirm(user.id)}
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

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen p-4">
            <div className="fixed inset-0 bg-gray-900/40 backdrop-blur-sm transition-opacity" onClick={handleCloseModal}></div>
            <div className="relative bg-white rounded-xl shadow-gov-lg max-w-lg w-full animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-gov-sidebar-100 rounded-lg">
                    {editingUser ? <Pencil className="h-5 w-5 text-gov-sidebar-700" /> : <UserPlus className="h-5 w-5 text-gov-sidebar-700" />}
                  </div>
                  <h2 className="text-lg font-semibold text-gov-gray-900">
                    {editingUser ? 'Edit User' : 'Add New User'}
                  </h2>
                </div>
                <button 
                  onClick={handleCloseModal} 
                  disabled={isSubmitting}
                  className="p-2 text-gov-gray-400 hover:text-gov-gray-600 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-sm font-medium text-gov-gray-700 mb-1.5">Full Name</label>
                    <input
                      type="text"
                      required
                      value={formData.fullName}
                      onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                      className="gov-input"
                      placeholder="Enter full name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gov-gray-700 mb-1.5">Username</label>
                    <input
                      type="text"
                      required
                      disabled={!!editingUser}
                      value={formData.username}
                      onChange={(e) => setFormData({...formData, username: e.target.value.toLowerCase()})}
                      className="gov-input disabled:bg-gray-50 disabled:text-gov-gray-500"
                      placeholder="Enter username"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gov-gray-700 mb-1.5">Email</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({...formData, email: e.target.value})}
                    className="gov-input"
                    placeholder="Enter email address"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gov-gray-700 mb-1.5">
                    Password {editingUser && <span className="text-gov-gray-500 font-normal">(leave blank to keep current)</span>}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editingUser}
                      value={formData.password}
                      onChange={(e) => setFormData({...formData, password: e.target.value})}
                      className="gov-input pr-10"
                      placeholder={editingUser ? 'Enter new password' : 'Enter password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gov-gray-400 hover:text-gov-gray-600 transition-colors"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-sm font-medium text-gov-gray-700 mb-1.5">Role</label>
                    <select
                      value={formData.role}
                      onChange={(e) => setFormData({...formData, role: e.target.value})}
                      className="gov-select"
                    >
                      {ROLES.map(role => (
                        <option key={role} value={role}>{role}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <div className="relative">
                        <input
                          type="checkbox"
                          checked={formData.isActive}
                          onChange={(e) => setFormData({...formData, isActive: e.target.checked})}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-gov-sidebar-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gov-sidebar-600"></div>
                      </div>
                      <span className="text-sm font-medium text-gov-gray-700">Active User</span>
                    </label>
                  </div>
                </div>
                {formData.role === 'Legislative Staff' && supervisors.length > 0 && (
                  <div className="p-4 bg-gov-gray-50 rounded-lg border border-gray-200">
                    <label className="block text-sm font-medium text-gov-gray-700 mb-1.5">
                      Assign to Supervisor <span className="text-gov-gray-500 font-normal">(Optional)</span>
                    </label>
                    <select
                      value={formData.assignedStaffId || ''}
                      onChange={(e) => setFormData({...formData, assignedStaffId: e.target.value})}
                      className="gov-select"
                    >
                      <option value="">-- Select Supervisor --</option>
                      {supervisors.map(supervisor => (
                        <option key={supervisor.id} value={supervisor.id}>
                          {supervisor.fullName} ({supervisor.role})
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-gov-gray-500 mt-2">
                      Documents created by this staff will be visible to the assigned supervisor
                    </p>
                  </div>
                )}
                <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    disabled={isSubmitting}
                    className="gov-btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="gov-btn-primary"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="animate-spin -ml-1 mr-2 h-4 w-4" />
                        {editingUser ? 'Updating...' : 'Creating...'}
                      </>
                    ) : (
                      <>
                        {editingUser ? 'Update User' : 'Create User'}
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmationDialog
        isOpen={!!deleteConfirm}
        title="Delete User"
        message="Are you sure you want to delete this user? This action cannot be undone and all associated data will be permanently removed."
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
        onConfirm={() => deleteConfirm && handleDelete(deleteConfirm)}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
};

export default UsersPage;
