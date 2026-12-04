import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  BookOpen,
  Bot,
  Calendar,
  Flame,
  GraduationCap,
  HelpCircle,
  MessageSquareWarning,
  QrCode,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useUiPreview } from '../context/UiPreviewContext';
import {
  AnimatedSwitch,
  BentoCard,
  PageTransition,
  StatusBadge,
} from '../components/ui/MotionPrimitives';

export default function OverviewPage() {
  const {
    isBotEnabled,
    botUpdatedBy,
    handleToggleBot,
    waStatus,
    waLastCheckedAt,
    waPreviewConnected,
  } = useUiPreview();

  const [metrics, setMetrics] = useState({
    escalatedCount: 0,
    programCount: 0,
    promoCount: 0,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [sessions, knowledge] = await Promise.all([
          apiRequest('/api/sessions?status=escalated'),
          apiRequest('/api/knowledge'),
        ]);
        if (cancelled) return;
        const programs = (knowledge || []).filter((k) => k.category === 'program').length;
        const promos = (knowledge || []).filter((k) => k.category === 'promo').length;
        setMetrics({
          escalatedCount: (sessions || []).length,
          programCount: programs,
          promoCount: promos,
        });
      } catch {
        // Biarkan metrik default jika gagal memuat.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const lastCheckedText = waLastCheckedAt
    ? waLastCheckedAt.toLocaleTimeString('id-ID')
    : '—';

  return (
    <PageTransition>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
        <div>
          <p className="text-sm text-[#64748B] font-medium">Selamat datang kembali, Admin</p>
          <h1 className="text-3xl font-bold text-[#1E2455] tracking-tight mt-0.5">
            Dashboard Overview
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Pantau status koneksi WhatsApp, kontrol Master Switch AI, dan ringkasan Knowledge Base.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start sm:self-auto bg-white/75 backdrop-blur-md border border-white/80 rounded-full px-4 py-2 text-xs font-semibold text-[#1E2455] alto-shadow">
          <Calendar className="w-3.5 h-3.5 text-blue-600" />
          <span>{todayLabel}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        <BentoCard delay={0.04} className="lg:col-span-6 p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${
                  waPreviewConnected
                    ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
                    : 'bg-rose-50 text-rose-600 border-rose-100'
                }`}
              >
                {waPreviewConnected ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="text-base font-bold text-[#1E2455]">Koneksi WhatsApp</h2>
                <p className="text-xs text-[#64748B] mt-0.5">Gateway Baileys Real-time</p>
              </div>
            </div>

            <StatusBadge variant={waPreviewConnected ? 'connected' : 'disconnected'}>
              {waPreviewConnected ? 'Connected' : waStatus?.status === 'qr' ? 'QR Ready' : 'Disconnected'}
            </StatusBadge>
          </div>

          <div className="my-6 p-4 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#1E2455]">
                {waPreviewConnected
                  ? `Perangkat WhatsApp terhubung (${waStatus?.botNumber || '—'})`
                  : waStatus?.status === 'qr'
                  ? 'QR Code siap di-scan'
                  : 'WhatsApp belum terhubung'}
              </p>
              <p className="text-xs text-[#64748B] mt-0.5">
                {waPreviewConnected
                  ? 'Bot siap menerima & membalas pesan masuk.'
                  : 'Buka halaman WhatsApp untuk scan QR.'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#64748B]">Terakhir dicek: {lastCheckedText}</span>
            <Link
              to="/whatsapp"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2.5 text-xs font-semibold shadow-sm transition-all"
            >
              <QrCode className="w-3.5 h-3.5" />
              Buka Halaman QR
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </BentoCard>

        <BentoCard delay={0.08} className="lg:col-span-6 p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#1E2455]">Master Switch AI Bot</h2>
                <p className="text-xs text-[#64748B] mt-0.5">Kontrol global aktif / nonaktif</p>
              </div>
            </div>

            <StatusBadge variant={isBotEnabled ? 'active' : 'paused'}>
              {isBotEnabled ? 'Bot Aktif' : 'Bot Nonaktif'}
            </StatusBadge>
          </div>

          <div className="my-6 p-5 rounded-2xl bg-gradient-to-r from-blue-50/70 to-slate-50/80 border border-blue-100/70 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#1E2455]">
                {isBotEnabled ? 'AI Merespons Otomatis 24/7' : 'Semua Respons AI Dihentikan'}
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                Mematikan switch akan menampilkan modal konfirmasi terlebih dahulu.
              </p>
            </div>
            <AnimatedSwitch checked={isBotEnabled} onChange={handleToggleBot} size="lg" />
          </div>

          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Diperbarui oleh: {botUpdatedBy}</span>
            <span>Perubahan langsung berlaku real-time</span>
          </div>
        </BentoCard>

        <BentoCard delay={0.12} className="lg:col-span-4 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center">
              <MessageSquareWarning className="w-5 h-5" />
            </div>
            <Link
              to="/sessions"
              className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-600 hover:text-amber-700 transition-colors"
            >
              Eskalasi <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <p className="text-3xl font-bold text-[#1E2455] tracking-tight">
            {metrics.escalatedCount}
          </p>
          <p className="text-xs font-medium text-[#64748B] mt-1">
            Chat berstatus Escalated (menunggu admin)
          </p>
        </BentoCard>

        <BentoCard delay={0.16} className="lg:col-span-4 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <Link
              to="/knowledge-base?tab=programs"
              className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-blue-600 hover:text-blue-700 transition-colors"
            >
              Program <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <p className="text-3xl font-bold text-[#1E2455] tracking-tight">
            {metrics.programCount}
          </p>
          <p className="text-xs font-medium text-[#64748B] mt-1">Total Program Bimbel aktif</p>
        </BentoCard>

        <BentoCard delay={0.2} className="lg:col-span-4 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
              <Flame className="w-5 h-5" />
            </div>
            <Link
              to="/knowledge-base?tab=promos"
              className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-600 hover:text-emerald-700 transition-colors"
            >
              Promo <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <p className="text-3xl font-bold text-[#1E2455] tracking-tight">
            {metrics.promoCount}
          </p>
          <p className="text-xs font-medium text-[#64748B] mt-1">Total Promo aktif saat ini</p>
        </BentoCard>

        <BentoCard delay={0.24} hoverable={false} className="lg:col-span-12 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-bold text-[#1E2455]">Akses Cepat Knowledge Base</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Kelola materi utama yang menjadi referensi jawaban AI Chatbot ALTO.
              </p>
            </div>
            <Link
              to="/knowledge-base"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              Buka Knowledge Base <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              {
                title: 'Program Bimbel',
                desc: 'Atur daftar fasilitas, harga paket, dan jadwal kelas.',
                to: '/knowledge-base?tab=programs',
                icon: BookOpen,
              },
              {
                title: 'Promo Musiman',
                desc: 'Kelola promo TKA/SNBT dan masa berlaku otomatis.',
                to: '/knowledge-base?tab=promos',
                icon: Flame,
              },
              {
                title: 'FAQ & Link Daftar',
                desc: 'Update pertanyaan umum dan tautan Google Form resmi.',
                to: '/knowledge-base?tab=faqs',
                icon: HelpCircle,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.to} to={item.to}>
                  <motion.div
                    whileHover={{ y: -2 }}
                    className="p-4 rounded-2xl bg-slate-50/80 hover:bg-blue-50/50 border border-slate-100 hover:border-blue-100 transition-all h-full flex items-start gap-3.5"
                  >
                    <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#1E2455]">{item.title}</p>
                      <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{item.desc}</p>
                    </div>
                  </motion.div>
                </Link>
              );
            })}
          </div>
        </BentoCard>
      </div>
    </PageTransition>
  );
}
