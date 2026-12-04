import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  QrCode,
  RefreshCw,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useUiPreview } from '../context/UiPreviewContext';
import { BentoCard, PageTransition, StatusBadge } from '../components/ui/MotionPrimitives';

export default function WhatsAppPage() {
  const { waStatus, waLastCheckedAt, refreshWaStatus, waPreviewConnected } = useUiPreview();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (waStatus?.status === 'qr' && waStatus?.qr) {
      QRCode.toDataURL(waStatus.qr, { width: 240, margin: 1 })
        .then((url) => {
          if (!cancelled) setQrDataUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrDataUrl('');
        });
    } else {
      setQrDataUrl('');
    }
    return () => {
      cancelled = true;
    };
  }, [waStatus]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshWaStatus();
    } finally {
      setRefreshing(false);
    }
  };

  const statusLabel =
    waStatus?.status === 'connected'
      ? 'Terhubung'
      : waStatus?.status === 'qr'
      ? 'Menunggu Scan QR'
      : waStatus?.status === 'connecting'
      ? 'Menyambungkan...'
      : 'Terputus';

  const lastCheckedText = waLastCheckedAt
    ? waLastCheckedAt.toLocaleTimeString('id-ID')
    : '—';

  return (
    <PageTransition>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
        <div>
          <p className="text-sm text-[#64748B] font-medium">Integrasi Baileys Gateway</p>
          <h1 className="text-3xl font-bold text-[#1E2455] tracking-tight mt-0.5">
            Koneksi WhatsApp
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Pantau status koneksi WhatsApp bot dan scan QR Code langsung jika sesi terputus.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full bg-white/80 hover:bg-white border border-white text-[#1E2455] px-5 py-2.5 text-xs font-semibold alto-shadow transition-all"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        <BentoCard delay={0.05} className="lg:col-span-5 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-6">
              <div className="flex items-center gap-3">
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
                  <h2 className="text-base font-bold text-[#1E2455]">Status Gateway</h2>
                  <p className="text-xs text-[#64748B]">Real-time Session Monitor</p>
                </div>
              </div>
              <StatusBadge variant={waPreviewConnected ? 'connected' : 'disconnected'}>
                {waPreviewConnected ? 'Connected' : waStatus?.status === 'qr' ? 'QR Ready' : 'Disconnected'}
              </StatusBadge>
            </div>

            <div className="space-y-3">
              {[
                { label: 'Status Sesi', value: statusLabel },
                { label: 'Nomor Bot Terhubung', value: waStatus?.botNumber || '—' },
                { label: 'Pembaruan Terakhir', value: lastCheckedText },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-50/80 border border-slate-100"
                >
                  <span className="text-xs font-medium text-[#64748B]">{row.label}</span>
                  <span className="text-xs font-bold text-[#1E2455]">{row.value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 p-4 rounded-2xl bg-blue-50/70 border border-blue-100/80 flex items-start gap-3">
            <Smartphone className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <p className="text-xs text-[#1E2455] leading-relaxed">
              Buka aplikasi <strong>WhatsApp</strong> di HP → <strong>Perangkat Tertaut</strong> →{' '}
              <strong>Tautkan Perangkat</strong> lalu arahkan kamera ke QR Code di sebelah.
            </p>
          </div>
        </BentoCard>

        <BentoCard
          delay={0.1}
          hoverable={false}
          className="lg:col-span-7 p-6 sm:p-8 flex flex-col items-center justify-center text-center min-h-[380px]"
        >
          {waPreviewConnected ? (
            <motion.div
              key="connected"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col items-center max-w-sm"
            >
              <div className="w-20 h-20 rounded-3xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center mb-5">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-bold text-[#1E2455]">WhatsApp Sudah Terhubung</h3>
              <p className="text-sm text-[#64748B] mt-2 leading-relaxed">
                Sesi Baileys aktif pada nomor <strong>{waStatus?.botNumber}</strong>. Tidak perlu
                melakukan scan QR Code saat ini.
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="qr"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col items-center"
            >
              <div className="relative w-64 h-64 rounded-3xl bg-white p-4 border border-slate-200/80 shadow-sm flex items-center justify-center overflow-hidden mb-5">
                <span className="absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-blue-500 rounded-tl-lg" />
                <span className="absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-blue-500 rounded-tr-lg" />
                <span className="absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-blue-500 rounded-bl-lg" />
                <span className="absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-blue-500 rounded-br-lg" />

                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR Code WhatsApp Bot"
                    className="w-52 h-52 object-contain rounded-xl"
                  />
                ) : (
                  <>
                    <motion.div
                      animate={{ y: [-75, 75, -75] }}
                      transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-x-6 h-0.5 bg-gradient-to-r from-transparent via-blue-500/70 to-transparent"
                    />
                    <div className="flex flex-col items-center text-slate-400">
                      <QrCode className="w-20 h-20 text-[#1E2455]/20 mb-2" />
                      <span className="text-[11px] font-semibold text-[#64748B]">
                        Menunggu QR Code
                      </span>
                    </div>
                  </>
                )}
              </div>

              <h3 className="text-lg font-bold text-[#1E2455]">
                {qrDataUrl ? 'Scan QR Code Sekarang' : 'Menunggu QR Code dari Backend'}
              </h3>
              <p className="text-xs text-[#64748B] max-w-sm mt-1.5 leading-relaxed">
                {qrDataUrl
                  ? 'QR otomatis diperbarui setiap 3 detik selama sesi belum terhubung.'
                  : 'Pastikan server Node.js berjalan agar QR Code muncul otomatis di kotak ini.'}
              </p>
            </motion.div>
          )}
        </BentoCard>
      </div>
    </PageTransition>
  );
}
