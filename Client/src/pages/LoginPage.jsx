import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Eye, EyeOff, Lock, User } from 'lucide-react';
import altoLogo from '../assets/alto-logo.png';
import { useUiPreview } from '../context/UiPreviewContext';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useUiPreview();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      await login(username, password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Gagal login ke server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-clip flex items-center justify-center p-4 sm:p-6">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-br from-[#DCE8FF] via-[#F2F6FF] to-[#E6EEFF]" />
      <motion.div
        animate={{ scale: [1, 1.08, 1], opacity: [0.45, 0.65, 0.45] }}
        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed -top-32 -left-24 w-96 h-96 rounded-full bg-blue-300/40 blur-3xl"
      />
      <motion.div
        animate={{ scale: [1, 1.1, 1], opacity: [0.4, 0.6, 0.4] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        className="pointer-events-none fixed -bottom-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-sky-200/50 blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-md bg-white/75 backdrop-blur-xl border border-white/85 rounded-[32px] alto-shadow p-7 sm:p-9"
      >
        <div className="flex flex-col items-center text-center mb-8">
          <motion.img
            whileHover={{ scale: 1.04 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            src={altoLogo}
            alt="Alumni Tutorial (ALTO)"
            className="h-20 w-auto object-contain mix-blend-multiply mb-3"
          />
          <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-600 border border-blue-100 mb-3">
            Internal Admin Portal
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1E2455] tracking-tight">
            ALTO Admin
          </h1>
          <p className="text-sm text-[#64748B] mt-1.5">
            Masuk untuk mengelola Knowledge Base & kontrol AI Chatbot WhatsApp.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5 ml-1">
              Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username admin"
                className="w-full pl-11 pr-4 py-3 text-sm text-[#1E2455] placeholder:text-slate-400 rounded-2xl bg-slate-50/80 border border-slate-200/80 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5 ml-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-11 pr-11 py-3 text-sm text-[#1E2455] placeholder:text-slate-400 rounded-2xl bg-slate-50/80 border border-slate-200/80 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-[#1E2455] transition-colors"
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            disabled={loading}
            type="submit"
            className="w-full mt-2 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white py-3 px-6 text-sm font-semibold shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all"
          >
            {loading ? 'Memverifikasi...' : 'Masuk ke Dashboard'}
            <ArrowRight className="w-4 h-4" />
          </motion.button>
        </form>

        <p className="text-center text-xs text-[#64748B] mt-6">
          Alumni Tutorial (ALTO) • Admin Dashboard
        </p>
      </motion.div>
    </div>
  );
}
