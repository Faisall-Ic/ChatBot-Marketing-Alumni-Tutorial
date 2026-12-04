import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Flame,
  GraduationCap,
  HelpCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  BentoCard,
  EmptyState,
  Modal,
  PageTransition,
} from '../components/ui/MotionPrimitives';

const KB_TABS = [
  { id: 'programs', label: 'Program Bimbel', icon: GraduationCap, cta: 'Tambah Program' },
  { id: 'promos', label: 'Promo Musiman', icon: Flame, cta: 'Tambah Promo' },
  { id: 'faqs', label: 'FAQ & Info Lain', icon: HelpCircle, cta: 'Tambah FAQ / Info' },
];

const FAQ_CATEGORIES = [
  { id: 'all', label: 'Semua' },
  { id: 'faq', label: 'FAQ' },
  { id: 'biaya', label: 'Biaya' },
  { id: 'jadwal', label: 'Jadwal' },
  { id: 'link_pendaftaran', label: 'Link Pendaftaran' },
];

const inputClass =
  'w-full px-4 py-2.5 text-sm text-[#1E2455] placeholder:text-slate-400 rounded-2xl bg-slate-50/80 border border-slate-200/80 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all';

export default function KnowledgeBasePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = KB_TABS.some((t) => t.id === rawTab) ? rawTab : 'programs';
  const currentTabMeta = KB_TABS.find((t) => t.id === activeTab);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [faqCategory, setFaqCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal states
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);

  // Program form state
  const [programTitle, setProgramTitle] = useState('');
  const [programTarget, setProgramTarget] = useState('');
  const [programDesc, setProgramDesc] = useState('');
  const [facilities, setFacilities] = useState(['']);
  const [packages, setPackages] = useState([{ packageName: '', price: '', schedule: '' }]);

  // Promo form state
  const [promoTitle, setPromoTitle] = useState('');
  const [promoProgram, setPromoProgram] = useState('');
  const [promoDiscount, setPromoDiscount] = useState('');
  const [promoStart, setPromoStart] = useState('');
  const [promoEnd, setPromoEnd] = useState('');
  const [promoDesc, setPromoDesc] = useState('');

  // FAQ form state
  const [faqFormCategory, setFaqFormCategory] = useState('faq');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');

  // Edit form state
  const [editCategory, setEditCategory] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');

  const loadKnowledge = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiRequest('/api/knowledge');
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setErrorMsg(err.message || 'Gagal memuat data Knowledge Base');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKnowledge();
  }, [loadKnowledge]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeTab === 'programs' && item.category !== 'program') return false;
      if (activeTab === 'promos' && item.category !== 'promo') return false;
      if (activeTab === 'faqs') {
        if (item.category === 'program' || item.category === 'promo') return false;
        if (faqCategory !== 'all' && item.category !== faqCategory) return false;
      }

      if (!q) return true;
      return (
        item.title?.toLowerCase().includes(q) ||
        item.content?.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q)
      );
    });
  }, [items, activeTab, faqCategory, searchQuery]);

  const handleTabChange = (tabId) => setSearchParams({ tab: tabId });

  const handleOpenCreateModal = () => {
    if (activeTab === 'programs') setProgramModalOpen(true);
    if (activeTab === 'promos') setPromoModalOpen(true);
    if (activeTab === 'faqs') setFaqModalOpen(true);
  };

  const addFacilityRow = () => setFacilities((prev) => [...prev, '']);
  const removeFacilityRow = (idx) =>
    setFacilities((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  const updateFacilityRow = (idx, value) =>
    setFacilities((prev) => prev.map((item, i) => (i === idx ? value : item)));

  const addPackageRow = () =>
    setPackages((prev) => [...prev, { packageName: '', price: '', schedule: '' }]);
  const removePackageRow = (idx) =>
    setPackages((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  const updatePackageRow = (idx, field, value) =>
    setPackages((prev) =>
      prev.map((pkg, i) => (i === idx ? { ...pkg, [field]: value } : pkg))
    );

  const createKnowledgeItem = async ({ category, title, content }) => {
    setSaving(true);
    setErrorMsg('');
    try {
      await apiRequest('/api/knowledge', {
        method: 'POST',
        body: JSON.stringify({ category, title, content }),
      });
      await loadKnowledge();
    } catch (err) {
      setErrorMsg(err.message || 'Gagal menyimpan data');
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleCreateProgram = async (e) => {
    e.preventDefault();
    const lines = [];
    if (programTarget.trim()) lines.push(`Target Siswa: ${programTarget.trim()}`);
    if (programDesc.trim()) lines.push(`Deskripsi: ${programDesc.trim()}`);

    const cleanFacilities = facilities.map((f) => f.trim()).filter(Boolean);
    if (cleanFacilities.length) {
      lines.push('Fasilitas:');
      cleanFacilities.forEach((f) => lines.push(`- ${f}`));
    }

    const cleanPackages = packages.filter(
      (p) => p.packageName.trim() || p.price.trim() || p.schedule.trim()
    );
    if (cleanPackages.length) {
      lines.push('Paket Biaya & Jadwal:');
      cleanPackages.forEach((p) => {
        const parts = [p.packageName.trim(), p.price.trim(), p.schedule.trim()].filter(Boolean);
        lines.push(`- ${parts.join(' | ')}`);
      });
    }

    await createKnowledgeItem({
      category: 'program',
      title: programTitle.trim(),
      content: lines.join('\n') || programTitle.trim(),
    });

    setProgramTitle('');
    setProgramTarget('');
    setProgramDesc('');
    setFacilities(['']);
    setPackages([{ packageName: '', price: '', schedule: '' }]);
    setProgramModalOpen(false);
  };

  const handleCreatePromo = async (e) => {
    e.preventDefault();
    const lines = [];
    if (promoProgram.trim()) lines.push(`Program Terkait: ${promoProgram.trim()}`);
    if (promoDiscount.trim()) lines.push(`Info Diskon: ${promoDiscount.trim()}`);
    if (promoStart || promoEnd) {
      lines.push(`Periode: ${promoStart || '-'} s/d ${promoEnd || '-'}`);
    }
    if (promoDesc.trim()) lines.push(`Ketentuan: ${promoDesc.trim()}`);

    await createKnowledgeItem({
      category: 'promo',
      title: promoTitle.trim(),
      content: lines.join('\n') || promoTitle.trim(),
    });

    setPromoTitle('');
    setPromoProgram('');
    setPromoDiscount('');
    setPromoStart('');
    setPromoEnd('');
    setPromoDesc('');
    setPromoModalOpen(false);
  };

  const handleCreateFaq = async (e) => {
    e.preventDefault();
    await createKnowledgeItem({
      category: faqFormCategory,
      title: faqQuestion.trim(),
      content: faqAnswer.trim(),
    });

    setFaqQuestion('');
    setFaqAnswer('');
    setFaqModalOpen(false);
  };

  const openEditModal = (item) => {
    setEditItem(item);
    setEditCategory(item.category);
    setEditTitle(item.title);
    setEditContent(item.content);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editItem) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await apiRequest(`/api/knowledge/${editItem._id}`, {
        method: 'PUT',
        body: JSON.stringify({
          category: editCategory.trim(),
          title: editTitle.trim(),
          content: editContent.trim(),
        }),
      });
      setEditItem(null);
      await loadKnowledge();
    } catch (err) {
      setErrorMsg(err.message || 'Gagal memperbarui data');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Hapus data Knowledge Base ini?')) return;
    setErrorMsg('');
    try {
      await apiRequest(`/api/knowledge/${id}`, { method: 'DELETE' });
      await loadKnowledge();
    } catch (err) {
      setErrorMsg(err.message || 'Gagal menghapus data');
    }
  };

  const programOptions = items.filter((i) => i.category === 'program');

  return (
    <PageTransition>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
        <div>
          <p className="text-sm text-[#64748B] font-medium">Content Management System</p>
          <h1 className="text-3xl font-bold text-[#1E2455] tracking-tight mt-0.5">
            Knowledge Base
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Kelola Program, Promo Musiman, dan FAQ yang menjadi sumber jawaban AI Chatbot ALTO.
          </p>
        </div>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={handleOpenCreateModal}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2.5 text-sm font-semibold shadow-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          {currentTabMeta?.cta}
        </motion.button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="inline-flex flex-wrap items-center bg-white/60 backdrop-blur-md p-1.5 rounded-full border border-white/70 alto-shadow self-start">
          {KB_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className="relative px-4 py-2 rounded-full text-xs sm:text-sm transition-colors flex items-center gap-2"
              >
                {isActive && (
                  <motion.span
                    layoutId="kb-tab-pill"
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
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Cari ${currentTabMeta?.label.toLowerCase()}...`}
            className="w-full pl-10 pr-4 py-2.5 text-sm text-[#1E2455] placeholder:text-slate-400 rounded-full bg-white/75 backdrop-blur-md border border-white/80 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 alto-shadow transition-all"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {activeTab === 'faqs' && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {FAQ_CATEGORIES.map((cat) => {
            const selected = faqCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFaqCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                  selected
                    ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                    : 'bg-white/75 text-[#64748B] border-white/80 hover:text-[#1E2455] hover:bg-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
        >
          <BentoCard hoverable={false} className="p-6 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    <th className="pb-3.5 pr-4">Kategori</th>
                    <th className="pb-3.5 px-4">Judul / Pertanyaan</th>
                    <th className="pb-3.5 px-4">Isi Informasi</th>
                    <th className="pb-3.5 pl-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <EmptyState
                          icon={BookOpen}
                          title={
                            loading
                              ? 'Memuat Knowledge Base...'
                              : `Belum ada data pada tab ${currentTabMeta?.label}`
                          }
                          description="Tambahkan data resmi Alumni Tutorial di sini agar AI Chatbot dapat menjawab pertanyaan calon siswa secara akurat."
                          action={
                            <button
                              type="button"
                              onClick={handleOpenCreateModal}
                              className="inline-flex items-center gap-2 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2.5 text-xs font-semibold shadow-sm transition-all"
                            >
                              <Plus className="w-4 h-4" />
                              {currentTabMeta?.cta}
                            </button>
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => (
                      <tr key={item._id} className="hover:bg-slate-50/60 align-top">
                        <td className="py-3.5 pr-4">
                          <span className="inline-flex px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700">
                            {item.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-sm font-semibold text-[#1E2455]">
                          {item.title}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#64748B] whitespace-pre-line max-w-md">
                          {item.content}
                        </td>
                        <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-2 rounded-xl text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                              aria-label="Edit item"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item._id)}
                              className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              aria-label="Hapus item"
                            >
                              <Trash2 className="w-4 h-4" />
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
        </motion.div>
      </AnimatePresence>

      {/* Modal Tambah Program */}
      <Modal
        open={programModalOpen}
        onClose={() => setProgramModalOpen(false)}
        title="Tambah Program Bimbel"
        subtitle="Data ini akan menjadi sumber jawaban AI tentang program & biaya"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateProgram} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
                Nama Program *
              </label>
              <input
                type="text"
                required
                value={programTitle}
                onChange={(e) => setProgramTitle(e.target.value)}
                placeholder="Contoh: Intensif SNBT"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
                Target Siswa
              </label>
              <input
                type="text"
                value={programTarget}
                onChange={(e) => setProgramTarget(e.target.value)}
                placeholder="Contoh: Kelas 12 SMA / Gap Year"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">Deskripsi</label>
            <textarea
              rows={3}
              value={programDesc}
              onChange={(e) => setProgramDesc(e.target.value)}
              placeholder="Ringkasan program yang akan dipahami AI..."
              className={inputClass}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-[#1E2455]">Daftar Fasilitas</label>
              <button
                type="button"
                onClick={addFacilityRow}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Fasilitas
              </button>
            </div>
            <div className="space-y-2">
              {facilities.map((fac, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={fac}
                    onChange={(e) => updateFacilityRow(idx, e.target.value)}
                    placeholder={`Fasilitas #${idx + 1}`}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => removeFacilityRow(idx)}
                    disabled={facilities.length === 1}
                    className="p-2.5 rounded-2xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40 transition-colors"
                    aria-label="Hapus fasilitas"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-[#1E2455]">Paket Biaya & Jadwal</label>
              <button
                type="button"
                onClick={addPackageRow}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Paket
              </button>
            </div>
            <div className="space-y-2.5">
              {packages.map((pkg, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-2xl bg-slate-50/70 border border-slate-100"
                >
                  <input
                    type="text"
                    value={pkg.packageName}
                    onChange={(e) => updatePackageRow(idx, 'packageName', e.target.value)}
                    placeholder="Nama Paket"
                    className={`${inputClass} sm:col-span-4`}
                  />
                  <input
                    type="text"
                    value={pkg.price}
                    onChange={(e) => updatePackageRow(idx, 'price', e.target.value)}
                    placeholder="Biaya"
                    className={`${inputClass} sm:col-span-3`}
                  />
                  <input
                    type="text"
                    value={pkg.schedule}
                    onChange={(e) => updatePackageRow(idx, 'schedule', e.target.value)}
                    placeholder="Jadwal"
                    className={`${inputClass} sm:col-span-4`}
                  />
                  <button
                    type="button"
                    onClick={() => removePackageRow(idx)}
                    disabled={packages.length === 1}
                    className="sm:col-span-1 flex items-center justify-center p-2.5 rounded-2xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40 transition-colors"
                    aria-label="Hapus paket"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setProgramModalOpen(false)}
              className="px-5 py-2.5 rounded-full text-sm font-medium text-[#64748B] hover:bg-slate-100 transition-colors"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white px-5 py-2.5 text-sm font-semibold shadow-sm transition-all"
            >
              {saving ? 'Menyimpan...' : 'Simpan Program'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah Promo */}
      <Modal
        open={promoModalOpen}
        onClose={() => setPromoModalOpen(false)}
        title="Tambah Promo Musiman"
        subtitle="Informasi promo resmi yang dapat disampaikan AI kepada calon siswa"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreatePromo} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
              Judul Promo *
            </label>
            <input
              type="text"
              required
              value={promoTitle}
              onChange={(e) => setPromoTitle(e.target.value)}
              placeholder="Contoh: Promo Early Bird SNBT"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
                Program Terkait (Opsional)
              </label>
              <select
                value={promoProgram}
                onChange={(e) => setPromoProgram(e.target.value)}
                className={inputClass}
              >
                <option value="">Semua Program</option>
                {programOptions.map((prog) => (
                  <option key={prog._id} value={prog.title}>
                    {prog.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
                Info Diskon
              </label>
              <input
                type="text"
                value={promoDiscount}
                onChange={(e) => setPromoDiscount(e.target.value)}
                placeholder="Contoh: Potongan Rp 500rb"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
                Tanggal Mulai
              </label>
              <input
                type="date"
                value={promoStart}
                onChange={(e) => setPromoStart(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
                Tanggal Berakhir
              </label>
              <input
                type="date"
                value={promoEnd}
                onChange={(e) => setPromoEnd(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">Deskripsi</label>
            <textarea
              rows={3}
              value={promoDesc}
              onChange={(e) => setPromoDesc(e.target.value)}
              placeholder="Syarat & ketentuan promo..."
              className={inputClass}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPromoModalOpen(false)}
              className="px-5 py-2.5 rounded-full text-sm font-medium text-[#64748B] hover:bg-slate-100 transition-colors"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white px-5 py-2.5 text-sm font-semibold shadow-sm transition-all"
            >
              {saving ? 'Menyimpan...' : 'Simpan Promo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah FAQ */}
      <Modal
        open={faqModalOpen}
        onClose={() => setFaqModalOpen(false)}
        title="Tambah FAQ / Info Lain"
        subtitle="Pertanyaan umum, biaya, jadwal, atau tautan pendaftaran resmi"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateFaq} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">Kategori</label>
            <select
              value={faqFormCategory}
              onChange={(e) => setFaqFormCategory(e.target.value)}
              className={inputClass}
            >
              <option value="faq">FAQ / Umum</option>
              <option value="biaya">Biaya</option>
              <option value="jadwal">Jadwal</option>
              <option value="link_pendaftaran">Link Pendaftaran</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
              Judul / Pertanyaan *
            </label>
            <input
              type="text"
              required
              value={faqQuestion}
              onChange={(e) => setFaqQuestion(e.target.value)}
              placeholder="Contoh: Jam Operasional & Lokasi Alumni Tutorial"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
              Jawaban / Isi Informasi *
            </label>
            <textarea
              rows={4}
              required
              value={faqAnswer}
              onChange={(e) => setFaqAnswer(e.target.value)}
              placeholder="Tulis jawaban lengkap atau masukkan URL Google Form..."
              className={inputClass}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFaqModalOpen(false)}
              className="px-5 py-2.5 rounded-full text-sm font-medium text-[#64748B] hover:bg-slate-100 transition-colors"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white px-5 py-2.5 text-sm font-semibold shadow-sm transition-all"
            >
              {saving ? 'Menyimpan...' : 'Simpan Data'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Item */}
      <Modal
        open={Boolean(editItem)}
        onClose={() => setEditItem(null)}
        title="Edit Knowledge Base"
        subtitle="Perbarui informasi yang digunakan oleh AI Chatbot"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">Kategori</label>
            <input
              type="text"
              required
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">Judul</label>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1E2455] mb-1.5">
              Isi Informasi
            </label>
            <textarea
              rows={6}
              required
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setEditItem(null)}
              className="px-5 py-2.5 rounded-full text-sm font-medium text-[#64748B] hover:bg-slate-100 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white px-5 py-2.5 text-sm font-semibold shadow-sm transition-all"
            >
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
}
