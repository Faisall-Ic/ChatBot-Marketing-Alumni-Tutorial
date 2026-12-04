import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Eye,
  MessageSquare,
  MessageSquareText,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  BentoCard,
  Drawer,
  EmptyState,
  PageTransition,
  StatusBadge,
} from '../components/ui/MotionPrimitives';

const SESSION_TABS = [
  { id: 'escalated', label: 'Escalated', icon: ShieldAlert },
  { id: 'active', label: 'Active', icon: PlayCircle },
  { id: 'all', label: 'Semua', icon: MessageSquareText },
];

export default function SessionsPage() {
  const [statusFilter, setStatusFilter] = useState('escalated');
  const [searchPhone, setSearchPhone] = useState('');
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [logsDrawerOpen, setLogsDrawerOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [replyInput, setReplyInput] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const query = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const data = await apiRequest(`/api/sessions${query}`);
      setSessions(Array.isArray(data) ? data : []);
    } catch (err) {
      setErrorMsg(err.message || 'Gagal memuat daftar sesi');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const filteredSessions = useMemo(() => {
    const q = searchPhone.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.phone?.toLowerCase().includes(q) ||
        s.lastMessage?.toLowerCase().includes(q)
    );
  }, [sessions, searchPhone]);

  const handleToggleStatus = async (session) => {
    const nextStatus = session.status === 'escalated' ? 'active' : 'escalated';
    try {
      await apiRequest(`/api/sessions/${encodeURIComponent(session.phone)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadSessions();
    } catch (err) {
      setErrorMsg(err.message || 'Gagal mengubah status sesi');
    }
  };

  const handleOpenLogs = async (session) => {
    setSelectedSession(session);
    setLogsDrawerOpen(true);
    setLogsLoading(true);
    setLogs([]);
    try {
      const data = await apiRequest(
        `/api/sessions/${encodeURIComponent(session.phone)}/logs?limit=50`
      );
      setLogs(data?.logs || []);
      if (data?.session) setSelectedSession(data.session);
    } catch (err) {
      setErrorMsg(err.message || 'Gagal memuat riwayat chat');
    } finally {
      setLogsLoading(false);
    }
  };

  const handleSendManualReply = async (e) => {
    e.preventDefault();
    if (!selectedSession || !replyInput.trim()) return;
    setSendingReply(true);
    try {
      const res = await apiRequest(
        `/api/sessions/${encodeURIComponent(selectedSession.phone)}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({ message: replyInput.trim() }),
        }
      );
      if (res?.log) {
        setLogs((prev) => [...prev, res.log]);
      }
      setReplyInput('');
      await loadSessions();
    } catch (err) {
      setErrorMsg(err.message || 'Gagal mengirim balasan manual');
    } finally {
      setSendingReply(false);
    }
  };

  const formatTime = (iso) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <PageTransition>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
        <div>
          <p className="text-sm text-[#64748B] font-medium">Monitoring & Human Handoff</p>
          <h1 className="text-3xl font-bold text-[#1E2455] tracking-tight mt-0.5">
            Sesi & Eskalasi
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Pantau nomor WhatsApp konsumen, tangani sesi eskalasi, dan atur status bot per nomor.
          </p>
        </div>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={loadSessions}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full bg-white/80 hover:bg-white border border-white text-[#1E2455] px-5 py-2.5 text-sm font-semibold alto-shadow transition-all"
        >
          <RefreshCw className={`w-4 h-4 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
          Refresh Sesi
        </motion.button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="inline-flex flex-wrap items-center bg-white/60 backdrop-blur-md p-1.5 rounded-full border border-white/70 alto-shadow self-start">
          {SESSION_TABS.map((tab) => {
            const isActive = statusFilter === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className="relative px-4 py-2 rounded-full text-xs sm:text-sm transition-colors flex items-center gap-2"
              >
                {isActive && (
                  <motion.span
                    layoutId="session-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 bg-white rounded-full shadow-sm"
                  />
                )}
                <span
                  className={`relative z-10 flex items-center gap-1.5 ${
                    isActive
                      ? 'text-[#1E2455] font-semibold'
                      : 'text-[#64748B] hover:text-[#1E2455] font-medium'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchPhone}
            onChange={(e) => setSearchPhone(e.target.value)}
            placeholder="Cari nomor WA atau pesan..."
            className="w-full pl-10 pr-4 py-2.5 text-sm text-[#1E2455] placeholder:text-slate-400 rounded-full bg-white/75 backdrop-blur-md border border-white/80 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 alto-shadow transition-all"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      <BentoCard hoverable={false} className="p-6 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                <th className="pb-3.5 pr-4">Nomor WhatsApp</th>
                <th className="pb-3.5 px-4">Pesan Terakhir</th>
                <th className="pb-3.5 px-4">Status Bot</th>
                <th className="pb-3.5 px-4">Interaksi Terakhir</th>
                <th className="pb-3.5 pl-4 text-right">Aksi Cepat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSessions.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      icon={MessageSquareText}
                      title={
                        loading
                          ? 'Memuat daftar sesi...'
                          : `Belum ada sesi pada filter "${
                              SESSION_TABS.find((t) => t.id === statusFilter)?.label
                            }"`
                      }
                      description="Nomor WhatsApp konsumen yang pernah menghubungi bot akan tampil di sini beserta riwayat chat dan kontrol status."
                    />
                  </td>
                </tr>
              ) : (
                filteredSessions.map((session) => (
                  <tr key={session._id || session.phone} className="hover:bg-slate-50/60">
                    <td className="py-3.5 pr-4 text-sm font-semibold text-[#1E2455]">
                      {session.phone}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#64748B] max-w-xs truncate">
                      {session.lastMessage || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge variant={session.status === 'escalated' ? 'escalated' : 'active'}>
                        {session.status}
                      </StatusBadge>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#64748B]">
                      {formatTime(session.lastInteractionAt)}
                    </td>
                    <td className="py-3.5 pl-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenLogs(session)}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1E2455] px-3 py-1.5 text-xs font-semibold transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Chat
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(session)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold text-white transition-colors ${
                            session.status === 'escalated'
                              ? 'bg-emerald-600 hover:bg-emerald-700'
                              : 'bg-amber-600 hover:bg-amber-700'
                          }`}
                        >
                          {session.status === 'escalated' ? 'Aktifkan Bot' : 'Eskalasi'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </BentoCard>

      <Drawer
        open={logsDrawerOpen}
        onClose={() => setLogsDrawerOpen(false)}
        title="Riwayat Chat Logs"
        subtitle={
          selectedSession
            ? `Nomor: ${selectedSession.phone} (${selectedSession.status})`
            : 'Riwayat percakapan'
        }
      >
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-[#1E2455]">
                Nomor Konsumen: {selectedSession?.phone || '—'}
              </p>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Terakhir aktif: {formatTime(selectedSession?.lastInteractionAt)}
              </p>
            </div>
            <StatusBadge
              variant={selectedSession?.status === 'escalated' ? 'escalated' : 'active'}
            >
              {selectedSession?.status || 'active'}
            </StatusBadge>
          </div>

          {logsLoading ? (
            <p className="text-center text-xs text-[#64748B] py-8">Memuat riwayat chat...</p>
          ) : logs.length === 0 ? (
            <div className="py-10 px-4 rounded-3xl border border-dashed border-slate-200 text-center">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                <MessageSquare className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-[#1E2455]">Belum ada riwayat percakapan</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[52vh] overflow-y-auto pr-1">
              {logs.map((log, idx) => {
                const isUser = log.role === 'user';
                return (
                  <div
                    key={log._id || idx}
                    className={`flex flex-col ${isUser ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        isUser
                          ? 'bg-slate-100 text-[#1E2455]'
                          : 'bg-[#2563EB] text-white'
                      }`}
                    >
                      {log.message}
                    </div>
                    <span className="text-[10px] text-[#64748B] mt-1 px-1">
                      {isUser ? 'Customer' : 'Bot / Admin'} • {formatTime(log.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleSendManualReply} className="pt-3 border-t border-slate-100 flex gap-2">
            <input
              type="text"
              value={replyInput}
              onChange={(e) => setReplyInput(e.target.value)}
              placeholder="Balas manual via WhatsApp..."
              className="flex-1 px-4 py-2.5 text-xs text-[#1E2455] rounded-full bg-slate-50 border border-slate-200 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={sendingReply || !replyInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white px-4 py-2.5 text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" />
              Kirim
            </button>
          </form>
        </div>
      </Drawer>
    </PageTransition>
  );
}
