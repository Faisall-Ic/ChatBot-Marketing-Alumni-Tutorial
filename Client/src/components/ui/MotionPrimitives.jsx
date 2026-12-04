import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  PauseCircle,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

export function PageTransition({ children, className = '' }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function BentoCard({
  children,
  className = '',
  delay = 0,
  hoverable = true,
  ...props
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={hoverable ? { y: -2, transition: { duration: 0.2 } } : undefined}
      className={`bg-white/85 backdrop-blur-md border border-white/80 rounded-3xl alto-shadow transition-shadow duration-300 ${hoverable ? 'hover:alto-shadow-hover' : ''
        } ${className}`}
      {...props}
    >
      {children}
    </motion.div>
  );
}

const STATUS_CONFIG = {
  active: {
    wrapper: 'bg-white/90 text-[#1E2455] border-emerald-200/80',
    iconBox: 'bg-emerald-500/12 text-emerald-600',
    icon: CheckCircle2,
  },
  connected: {
    wrapper: 'bg-white/90 text-[#1E2455] border-emerald-200/80',
    iconBox: 'bg-emerald-500/12 text-emerald-600',
    icon: Wifi,
  },
  escalated: {
    wrapper: 'bg-white/90 text-[#1E2455] border-amber-200/90',
    iconBox: 'bg-amber-500/15 text-amber-600',
    icon: AlertTriangle,
  },
  warning: {
    wrapper: 'bg-white/90 text-[#1E2455] border-amber-200/90',
    iconBox: 'bg-amber-500/15 text-amber-600',
    icon: AlertTriangle,
  },
  paused: {
    wrapper: 'bg-white/90 text-[#1E2455] border-slate-200/90',
    iconBox: 'bg-slate-500/10 text-slate-600',
    icon: PauseCircle,
  },
  disconnected: {
    wrapper: 'bg-white/90 text-[#1E2455] border-rose-200/90',
    iconBox: 'bg-rose-500/12 text-rose-600',
    icon: WifiOff,
  },
  info: {
    wrapper: 'bg-white/90 text-[#1E2455] border-blue-200/90',
    iconBox: 'bg-blue-500/12 text-blue-600',
    icon: Info,
  },
  neutral: {
    wrapper: 'bg-white/90 text-[#64748B] border-slate-200/80',
    iconBox: 'bg-slate-100 text-slate-500',
    icon: Info,
  },
};

export function StatusBadge({ variant = 'info', children, className = '' }) {
  const cfg = STATUS_CONFIG[variant] || STATUS_CONFIG.info;
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl text-xs font-semibold border shadow-2xs backdrop-blur-sm ${cfg.wrapper} ${className}`}
    >
      <span
        className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 ${cfg.iconBox}`}
      >
        <Icon className="w-3.5 h-3.5" />
      </span>
      <span>{children}</span>
    </span>
  );
}

export function AnimatedSwitch({ checked, onChange, disabled = false, size = 'md' }) {
  const dimensions =
    size === 'lg'
      ? { track: 'w-14 h-8 p-1', thumb: 'w-6 h-6', xOn: 24 }
      : { track: 'w-11 h-6 p-0.5', thumb: 'w-5 h-5', xOn: 20 };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange?.(!checked)}
      className={`relative inline-flex items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-4 focus:ring-blue-500/15 ${dimensions.track
        } ${checked ? 'bg-[#2563EB]' : 'bg-slate-200'} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        }`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        animate={{ x: checked ? dimensions.xOn : 0 }}
        className={`inline-block rounded-full bg-white shadow-sm ${dimensions.thumb}`}
      />
    </button>
  );
}

export function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-xl' }) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1E2455]/25 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className={`relative z-10 w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white/95 backdrop-blur-xl border border-white rounded-3xl alto-shadow overflow-hidden`}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-[#1E2455]">{title}</h3>
                {subtitle && <p className="text-sm text-[#64748B] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full text-slate-400 hover:text-[#1E2455] hover:bg-slate-100 transition-colors"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export function Drawer({ open, onClose, title, subtitle, children }) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end p-3 sm:p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1E2455]/25 backdrop-blur-sm"
          />
          <motion.div
            initial={{ x: 40, opacity: 0, scale: 0.98 }}
            animate={{ x: 0, opacity: 1, scale: 1 }}
            exit={{ x: 40, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="relative z-10 w-full max-w-md h-full bg-white/95 backdrop-blur-xl border border-white rounded-3xl alto-shadow flex flex-col overflow-hidden"
          >
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-[#1E2455]">{title}</h3>
                {subtitle && <p className="text-sm text-[#64748B] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full text-slate-400 hover:text-[#1E2455] hover:bg-slate-100 transition-colors"
                aria-label="Tutup drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center justify-center text-center py-14 px-6"
    >
      {Icon && (
        <div className="relative flex items-center justify-center w-36 h-24 mb-4">
          {/* Soft ambient halo */}
          <motion.div
            animate={{ scale: [0.92, 1.15, 0.92], opacity: [0.35, 0.65, 0.35] }}
            transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute w-20 h-20 rounded-full bg-blue-200/45 blur-xl"
          />

          {/* Subtle floating ghost row pills (left & right) */}
          <motion.div
            animate={{ y: [0, -4, 0], x: [0, -2, 0] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute left-1 top-4 w-11 h-7 rounded-xl bg-white/90 border border-blue-100/80 shadow-xs flex items-center gap-1 px-2"
          >
            <span className="w-2 h-2 rounded-full bg-blue-200" />
            <span className="h-1.5 flex-1 rounded-full bg-slate-100" />
          </motion.div>

          <motion.div
            animate={{ y: [0, 4, 0], x: [0, 2, 0] }}
            transition={{ duration: 4.4, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
            className="absolute right-1 bottom-3 w-12 h-7 rounded-xl bg-white/90 border border-blue-100/80 shadow-xs flex items-center gap-1 px-2"
          >
            <span className="h-1.5 flex-1 rounded-full bg-blue-100" />
            <span className="w-2 h-2 rounded-full bg-sky-200" />
          </motion.div>

          {/* Expanding soft ring */}
          <motion.span
            animate={{ scale: [1, 1.45], opacity: [0.4, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeOut' }}
            className="absolute w-14 h-14 rounded-2xl border border-blue-300/60"
          />

          {/* Main floating icon card */}
          <motion.div
            animate={{ y: [0, -5, 0] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
            className="relative z-10 w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-50 to-white text-blue-600 flex items-center justify-center border border-blue-100 shadow-sm"
          >
            <Icon className="w-6 h-6" />
          </motion.div>
        </div>
      )}
      <h4 className="text-base font-bold text-[#1E2455]">{title}</h4>
      <p className="text-sm text-[#64748B] max-w-sm mt-1.5 leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}
