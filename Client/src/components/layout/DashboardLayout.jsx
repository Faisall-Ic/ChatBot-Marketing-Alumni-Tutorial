import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  QrCode,
  User,
  X,
} from 'lucide-react';
import altoLogo from '../../assets/alto-logo.png';
import { useUiPreview } from '../../context/UiPreviewContext';
import { AnimatedSwitch, Modal, StatusBadge } from '../ui/MotionPrimitives';

const NAV_ITEMS = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Knowledge Base', to: '/knowledge-base', icon: BookOpen },
  { label: 'Sessions', to: '/sessions', icon: MessageSquareText },
  { label: 'WhatsApp', to: '/whatsapp', icon: QrCode },
];

export default function DashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const {
    admin,
    logout,
    isBotEnabled,
    handleToggleBot,
    confirmDisableOpen,
    setConfirmDisableOpen,
    confirmDisableBot,
    waStatus,
    waPreviewConnected,
  } = useUiPreview();

  const handleLogout = () => {
    setProfileMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-clip p-3 sm:p-5 lg:p-7">
      {/* Fixed Mesh Gradient Backdrop */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-br from-[#DCE8FF] via-[#F2F6FF] to-[#E6EEFF]" />

      {/* Subtle Ambient Corner Glows */}
      <motion.div
        animate={{ scale: [1, 1.06, 1], opacity: [0.45, 0.6, 0.45] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed -top-32 -left-32 w-96 h-96 rounded-full bg-blue-300/35 blur-3xl"
      />
      <motion.div
        animate={{ scale: [1, 1.08, 1], opacity: [0.35, 0.55, 0.35] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
        className="pointer-events-none fixed -bottom-36 -right-32 w-[28rem] h-[28rem] rounded-full bg-sky-200/45 blur-3xl"
      />

      {/* Outer Frosted Glass Container */}
      <div className="relative z-10 mx-auto max-w-7xl min-h-[calc(100vh-1.5rem)] sm:min-h-[calc(100vh-2.5rem)] lg:min-h-[calc(100vh-3.5rem)] bg-white/40 backdrop-blur-xl border border-white/60 rounded-[32px] alto-shadow p-4 sm:p-6 lg:p-8 flex flex-col">
        {/* Top Floating Navbar */}
        <header className="flex items-center justify-between gap-3 mb-7">
          {/* Left: Brand */}
          <Link to="/dashboard" className="flex items-center gap-3 group shrink-0">
            <motion.img
              whileHover={{ scale: 1.04 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              src={altoLogo}
              alt="Alumni Tutorial (ALTO)"
              className="h-12 w-auto object-contain mix-blend-multiply"
            />
            <div className="leading-tight hidden sm:block">
              <span className="block text-sm font-extrabold tracking-tight text-[#1E2455]">
                Alumni Tutorial
              </span>
              <span className="block text-[11px] font-medium text-[#64748B]">
                AI Chatbot Marketing
              </span>
            </div>
          </Link>

          {/* Center: Floating Pill Navigation */}
          <nav className="hidden lg:flex items-center bg-white/60 backdrop-blur-md p-1.5 rounded-full border border-white/70 alto-shadow">
            {NAV_ITEMS.map((item) => {
              const isActive = location.pathname.startsWith(item.to);
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="relative px-4 py-1.5 rounded-full text-sm transition-colors duration-200 flex items-center gap-2"
                >
                  {isActive && (
                    <motion.span
                      layoutId="top-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-white rounded-full shadow-sm"
                    />
                  )}
                  <span
                    className={`relative z-10 flex items-center gap-1.5 ${isActive
                      ? 'text-[#1E2455] font-semibold'
                      : 'text-[#64748B] hover:text-[#1E2455] font-medium'
                      }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                </NavLink>
              );
            })}
          </nav>

          {/* Right: Quick Indicators & Avatar */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Master Switch Pill */}
            <div className="hidden sm:flex items-center gap-2.5 bg-white/70 backdrop-blur-md border border-white/80 rounded-full px-3.5 py-1.5 alto-shadow">
              <Bot className={`w-4 h-4 ${isBotEnabled ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="text-xs font-semibold text-[#1E2455]">
                Bot {isBotEnabled ? 'ON' : 'OFF'}
              </span>
              <AnimatedSwitch checked={isBotEnabled} onChange={handleToggleBot} size="md" />
            </div>

            {/* WA Status Chip */}
            <Link to="/whatsapp" className="hidden md:block">
              <StatusBadge
                variant={waPreviewConnected ? 'connected' : 'disconnected'}
                className="bg-white/80 backdrop-blur-md hover:bg-white transition-colors"
              >
                {waPreviewConnected
                  ? 'WA Connected'
                  : waStatus?.status === 'qr'
                  ? 'WA Scan QR'
                  : 'WA Offline'}
              </StatusBadge>
            </Link>

            {/* Admin Avatar */}
            <div className="relative">
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="w-10 h-10 rounded-full bg-white/80 border border-white text-[#1E2455] flex items-center justify-center alto-shadow hover:bg-white transition-colors"
                aria-label="Menu Admin"
              >
                <User className="w-4 h-4 text-blue-600" />
              </motion.button>

              <AnimatePresence>
                {profileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    className="absolute right-0 mt-2 w-52 bg-white/95 backdrop-blur-xl border border-white rounded-2xl alto-shadow p-2 z-40"
                  >
                    <div className="px-3 py-2 border-b border-slate-100 mb-1">
                      <p className="text-xs font-bold text-[#1E2455]">
                        {admin?.username || 'Admin Internal'}
                      </p>
                      <p className="text-[11px] text-[#64748B]">Sesi Login Aktif</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Keluar
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Mobile Hamburger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden w-10 h-10 rounded-full bg-white/80 border border-white text-[#1E2455] flex items-center justify-center alto-shadow"
              aria-label="Buka navigasi"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Mobile Floating Nav Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:hidden overflow-hidden mb-5"
            >
              <div className="bg-white/75 backdrop-blur-md border border-white rounded-3xl p-3 flex flex-col gap-1.5 alto-shadow">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-4 py-2.5 rounded-2xl text-sm transition-colors ${isActive
                          ? 'bg-white text-[#1E2455] font-semibold shadow-sm'
                          : 'text-[#64748B] hover:bg-white/60'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </NavLink>
                  );
                })}
                <div className="flex items-center justify-between px-4 py-2.5 mt-1 border-t border-slate-100">
                  <span className="text-xs font-semibold text-[#1E2455]">
                    Master Switch Bot ({isBotEnabled ? 'ON' : 'OFF'})
                  </span>
                  <AnimatedSwitch checked={isBotEnabled} onChange={handleToggleBot} size="md" />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Page Content */}
        <main className="flex-1">
          <Outlet />
        </main>
      </div>

      {/* Modal Konfirmasi Matikan Master Switch Bot */}
      <Modal
        open={confirmDisableOpen}
        onClose={() => setConfirmDisableOpen(false)}
        title="Matikan AI Chatbot Global?"
        subtitle="Konfirmasi sebelum menonaktifkan Master Switch"
        maxWidth="max-w-md"
      >
        <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-amber-50/80 border border-amber-100 mb-5">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <p className="text-sm text-[#1E2455] leading-relaxed">
            Jika Master Switch dimatikan, bot tidak akan membalas pesan WhatsApp yang masuk dari
            calon siswa sampai Anda menyalakannya kembali.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setConfirmDisableOpen(false)}
            className="px-5 py-2.5 rounded-full text-sm font-medium text-[#64748B] hover:bg-slate-100 transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={confirmDisableBot}
            className="px-5 py-2.5 rounded-full text-sm font-medium bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition-all"
          >
            Ya, Matikan Bot
          </button>
        </div>
      </Modal>
    </div>
  );
}
