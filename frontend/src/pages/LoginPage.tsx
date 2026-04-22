import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../services/api';
import { Lock, User, AlertCircle } from 'lucide-react';

const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (authApi.isAuthenticated()) {
      navigate('/admin');
    }
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await authApi.login(username, password);
      navigate('/admin');
    } catch (err: any) {
      setError(err.message || 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Side - Background Image */}
      <div
        className="hidden lg:flex lg:w-1/2 xl:w-[55%] bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/background.jpg')" }}
      >
        <div className="w-full h-full bg-gradient-to-r from-black/40 to-transparent flex items-end p-10">
          <div className="text-white">
            <p className="text-2xl font-bold text-white/95 drop-shadow-md mb-2">Sangguniang Bayan - Municipality of San Francisco</p>
            <p className="text-xl font-medium text-white/90 drop-shadow">Management System</p>
            <p className="text-lg text-white/80 mt-2 drop-shadow">San Francisco, Southern Leyte</p>
          </div>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="w-full lg:w-1/2 xl:w-[45%] bg-gradient-to-br from-amber-900 via-amber-950 to-stone-900 flex items-center justify-center p-6 relative overflow-hidden">
        {/* Decorative elements */}
        <div className="absolute top-0 right-0 w-72 h-72 bg-amber-800/20 rounded-full blur-3xl" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-900/20 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-96 h-96 border border-amber-700/20 rounded-full -translate-x-1/2 translate-y-1/2" />
        <div className="absolute bottom-0 right-0 w-64 h-64 border border-amber-600/20 rounded-full -translate-x-1/4 translate-y-1/4" />

        <div className="w-full max-w-md relative z-10">
          {/* Form Card */}
          <div className="relative overflow-hidden">
            {/* Card Background with Gradient */}
            <div className="absolute inset-0 bg-gradient-to-br from-white via-amber-50/30 to-white rounded-2xl" />
            <div className="absolute inset-0 bg-white/90 backdrop-blur-md rounded-2xl" />

            {/* Decorative Top Accent */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-700 via-amber-800 to-amber-950 rounded-t-2xl" />

            {/* Decorative Corner Ornaments */}
            <div className="absolute -top-8 -right-8 w-24 h-24 bg-gradient-to-br from-amber-200/20 to-amber-400/10 rounded-full blur-xl" />
            <div className="absolute -bottom-6 -left-6 w-20 h-20 bg-gradient-to-tr from-amber-300/15 to-transparent rounded-full blur-lg" />

            {/* Subtle Pattern Overlay */}
            <div
              className="absolute inset-0 opacity-[0.03] rounded-2xl"
              style={{
                backgroundImage: `radial-gradient(circle at 2px 2px, #92400e 1px, transparent 0)`,
                backgroundSize: '20px 20px'
              }}
            />

            {/* Card Content */}
            <div className="relative p-8 rounded-2xl border border-amber-200/50 shadow-[0_20px_60px_-15px_rgba(120,53,15,0.3),0_0_0_1px_rgba(255,255,255,0.5)_inset]">
              {/* Logo & Header */}
              <div className="text-center mb-8">
                <div className="relative inline-block">
                  <div className="absolute -inset-1 bg-gradient-to-r from-amber-600 to-amber-900 rounded-2xl blur opacity-30" />
                  <div className="relative w-16 h-16 bg-gradient-to-br from-amber-800 to-amber-950 rounded-xl flex items-center justify-center shadow-lg">
                    <img src="logo.png" alt="Logo" className="h-10 w-10 object-contain" />
                  </div>
                </div>
                <h2 className="text-3xl font-bold text-gray-900 mt-5 drop-shadow-sm">Welcome Back</h2>
                <p className="text-gray-600 text-base mt-2 font-medium">Sign in to your account</p>
              </div>

            {/* Error Message */}
            {error && (
              <div className="mb-4 p-3 bg-red-50 border-l-4 border-red-500 rounded-r-lg flex items-center text-red-700 text-sm">
                <AlertCircle className="h-4 w-4 mr-2 flex-shrink-0" />
                {error}
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2 ml-1">
                  Username
                </label>
                <div className="relative group">
                  <User className="absolute left-4 top-1/2 transform -translate-y-1/2 h-5 w-5 text-amber-700 group-focus-within:text-amber-900 transition-colors" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-12 pr-4 py-3.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-700/20 focus:border-amber-800 outline-none transition-all text-sm hover:bg-white hover:border-amber-300"
                    placeholder="Enter your username"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2 ml-1">
                  Password
                </label>
                <div className="relative group">
                  <Lock className="absolute left-4 top-1/2 transform -translate-y-1/2 h-5 w-5 text-amber-700 group-focus-within:text-amber-900 transition-colors" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-12 pr-4 py-3.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-700/20 focus:border-amber-800 outline-none transition-all text-sm hover:bg-white hover:border-amber-300"
                    placeholder="Enter your password"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-amber-800 to-amber-950 text-white py-3.5 px-4 rounded-xl hover:from-amber-900 hover:to-black focus:ring-2 focus:ring-amber-700 focus:ring-offset-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed font-semibold shadow-lg shadow-amber-900/25 hover:shadow-xl hover:shadow-amber-900/30 hover:-translate-y-0.5"
              >
                {loading ? (
                  <div className="flex items-center justify-center">
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
                    Signing in...
                  </div>
                ) : (
                  'Sign In'
                )}
              </button>
            </form>

            {/* Divider */}
            <div className="mt-6 pt-6 border-t border-gray-100">
              <p className="text-center text-xs text-gray-400">
                Authorized personnel only
              </p>
            </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-6 text-center">
            <p className="text-sm text-amber-100/90">
              © {new Date().getFullYear()} Sangguniang Bayan - San Francisco, Southern Leyte
            </p>
            <p className="text-sm text-amber-100/70 mt-1">Administrative Portal</p>
            <p className="text-sm text-amber-100/60 mt-2">Developed by: Servando S. Tio III</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
