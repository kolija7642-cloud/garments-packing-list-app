import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_SIZES_LIST,
  DEFAULT_STORE_ITEMS,
} from './types';
import type {
  StoreItemMode,
  StoreItemTemplate,
  UserTemplateSettings,
} from './types';

export default function SettingsPage({
  settings,
  onSaveSettings,
  onBackHome,
}: {
  settings: UserTemplateSettings;
  onSaveSettings: (next: UserTemplateSettings) => Promise<void>;
  onBackHome: () => void;
}) {
  const [sizes, setSizes] = useState<string[]>([...settings.sizes]);
  const [newSizeName, setNewSizeName] = useState('');
  const [sizeMappingRows, setSizeMappingRows] = useState<Array<{ source: string; target: string }>>(
    () =>
      Object.entries(settings.sizeMapping ?? {}).map(([source, target]) => ({
        source,
        target,
      }))
  );
  const [newMapSource, setNewMapSource] = useState('');
  const [newMapTarget, setNewMapTarget] = useState(settings.sizes[0] || 'S');
  const [storeItems, setStoreItems] = useState<StoreItemTemplate[]>(
    settings.storeItems.map((i) => ({ ...i }))
  );

  const [newItemName, setNewItemName] = useState('');
  const [newItemMode, setNewItemMode] = useState<StoreItemMode>('size');
  const [newItemUnit, setNewItemUnit] = useState('PCS');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const sizeItems = storeItems.filter((item) => item.mode === 'size');
  const totalItems = storeItems.filter((item) => item.mode === 'total');

  const handleAddSize = () => {
    const clean = newSizeName.trim();
    if (!clean) return;
    if (sizes.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setFeedback({ type: 'err', text: `"${clean}" সাইজটি আগেই আছে।` });
      return;
    }
    setSizes((prev) => [...prev, clean]);
    setNewSizeName('');
    setFeedback(null);
  };

  const handleRenameSize = (idx: number, val: string) => {
    setSizes((prev) => prev.map((s, i) => (i === idx ? val : s)));
  };

  const handleDeleteSize = (idx: number) => {
    if (sizes.length <= 1) {
      setFeedback({ type: 'err', text: 'কমপক্ষে ১টি সাইজ রাখতে হবে।' });
      return;
    }
    setSizes((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateItem = (id: string, patch: Partial<StoreItemTemplate>) => {
    setStoreItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...patch };
        if (next.mode === 'total' && patch.defaultUnit !== undefined) {
          next.qtyLabel = `Total ${patch.defaultUnit || 'Pcs'}`;
        }
        return next;
      })
    );
  };

  const handleDeleteItem = (id: string) => {
    if (storeItems.length <= 1) {
      setFeedback({ type: 'err', text: 'কমপক্ষে ১টি আইটেম রাখতে হবে।' });
      return;
    }
    setStoreItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddItem = () => {
    const cleanName = newItemName.trim().toUpperCase();
    const cleanUnit = newItemUnit.trim() || (newItemMode === 'size' ? 'PCS' : 'Pcs');
    if (!cleanName) {
      setFeedback({ type: 'err', text: 'নতুন আইটেমের নাম লিখুন।' });
      return;
    }
    const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextItem: StoreItemTemplate = {
      id,
      name: cleanName,
      mode: newItemMode,
      defaultUnit: cleanUnit,
      qtyLabel: newItemMode === 'total' ? `Total ${cleanUnit}` : undefined,
    };
    setStoreItems((prev) => [...prev, nextItem]);
    setNewItemName('');
    setNewItemUnit(newItemMode === 'size' ? 'PCS' : 'Pcs');
    setFeedback(null);
  };

  const handleAddSizeMapping = () => {
    const cleanSource = newMapSource.trim();
    const cleanTarget = newMapTarget.trim();
    if (!cleanSource || !cleanTarget) {
      setFeedback({ type: 'err', text: 'Original সাইজ এবং Target অ্যাপ সাইজ দিন।' });
      return;
    }
    if (
      sizeMappingRows.some((m) => m.source.toLowerCase() === cleanSource.toLowerCase())
    ) {
      setFeedback({
        type: 'err',
        text: `"${cleanSource}" সাইজের ম্যাপিং আগেই যোগ করা আছে।`,
      });
      return;
    }
    setSizeMappingRows((prev) => [...prev, { source: cleanSource, target: cleanTarget }]);
    setNewMapSource('');
    setFeedback(null);
  };

  const handleUpdateSizeMapping = (idx: number, target: string) => {
    setSizeMappingRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, target } : row))
    );
  };

  const handleDeleteSizeMapping = (idx: number) => {
    setSizeMappingRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleResetDefault = () => {
    setSizes([...DEFAULT_SIZES_LIST]);
    setSizeMappingRows([]);
    setNewMapTarget(DEFAULT_SIZES_LIST[0] || 'S');
    setStoreItems(DEFAULT_STORE_ITEMS.map((item) => ({ ...item })));
    setFeedback({
      type: 'ok',
      text: 'ডিফল্ট সাইজ এবং ১৩টি স্টোর আইটেম লোড করা হয়েছে। সেভ করতে নিচের SAVE বাটনে চাপ দিন।',
    });
  };

  const handleSave = async () => {
    const cleanSizes = sizes.map((s) => s.trim()).filter(Boolean);
    const cleanItems = storeItems
      .map((item) => ({
        ...item,
        name: item.name.trim(),
        defaultUnit: item.defaultUnit.trim() || 'PCS',
      }))
      .filter((item) => item.name.length > 0);

    if (cleanSizes.length === 0) {
      setFeedback({ type: 'err', text: 'কমপক্ষে ১টি সাইজ লিখুন।' });
      return;
    }
    if (cleanItems.length === 0) {
      setFeedback({ type: 'err', text: 'কমপক্ষে ১টি স্টোর আইটেম রাখুন।' });
      return;
    }

    const cleanMapping: Record<string, string> = {};
    for (const m of sizeMappingRows) {
      const src = m.source.trim();
      const tgt = m.target.trim();
      if (src && tgt && cleanSizes.includes(tgt)) {
        cleanMapping[src] = tgt;
      }
    }

    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings({
        sizes: cleanSizes,
        ...(Object.keys(cleanMapping).length > 0 ? { sizeMapping: cleanMapping } : {}),
        storeItems: cleanItems,
        updatedAtMs: Date.now(),
      });
      setSizes(cleanSizes);
      setSizeMappingRows(
        Object.entries(cleanMapping).map(([source, target]) => ({ source, target }))
      );
      setStoreItems(cleanItems);
      setFeedback({
        type: 'ok',
        text: 'Settings সেভ হয়েছে! এখন থেকে নতুন Packing List ও Store List এ এই সেটিং ব্যবহার হবে।',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Settings সেভ করা যায়নি।',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 pb-12">
      {/* Factory Green Header */}
      <header className="sticky top-0 z-20 bg-green-700 text-white border-b-2 border-green-900 px-3 sm:px-5 py-3 shadow-sm">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-bold text-white bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <h1 className="text-sm sm:text-base font-extrabold tracking-wide flex items-center gap-2">
              <Settings className="w-4 h-4" />
              SETTING / তালিকা সেটআপ
            </h1>
          </div>

          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-bold text-white bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Default
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-3 sm:px-5 py-5 space-y-5">
        <div className="bg-white border border-green-300 rounded-xl p-4 text-xs sm:text-sm font-semibold text-slate-700">
          এখানে আপনি <strong>Sizes (S, M, L, XL...)</strong>, <strong>Store Item নাম</strong>, এবং{' '}
          <strong>UNIT (Pcs / Roll / Packet)</strong> পরিবর্তন, নতুন যোগ বা ডিলিট করতে পারবেন।{' '}
          <span className="text-green-800 font-bold">
            এই পরিবর্তনগুলো পরবর্তী নতুন Packing List ও Store List এ প্রযোজ্য হবে।
          </span>
        </div>

        {/* 1. Sizes Setup */}
        <section className="bg-white border-2 border-slate-300 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <h2 className="text-sm sm:text-base font-extrabold text-green-800">
              1. SIZE SETUP (সাইজ লিস্ট — {sizes.length}টি)
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {sizes.map((sz, idx) => (
              <div
                key={`sz-${idx}`}
                className="flex items-center gap-1 border border-slate-300 rounded-lg p-1.5 bg-slate-50"
              >
                <input
                  type="text"
                  value={sz}
                  onChange={(e) => handleRenameSize(idx, e.target.value)}
                  className={`w-full min-h-[38px] px-2 text-center font-extrabold text-sm border border-slate-300 rounded outline-none focus:border-green-700 ${
                    sz.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => handleDeleteSize(idx)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-red-600 hover:bg-red-100 rounded transition-colors"
                  title="Delete size"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={newSizeName}
              onChange={(e) => setNewSizeName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSize();
                }
              }}
              placeholder="নতুন সাইজ লিখুন (যেমন: 3XL বা 32)"
              className={`flex-1 min-h-[44px] px-3 text-sm font-semibold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                newSizeName.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
              }`}
            />
            <button
              type="button"
              onClick={handleAddSize}
              className="min-h-[44px] px-4 bg-green-700 hover:bg-green-800 text-white text-xs sm:text-sm font-extrabold rounded-lg flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Size
            </button>
          </div>
        </section>

        {/* 1B. Numeric / Image Size Mapping */}
        <section className="bg-white border-2 border-slate-300 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="border-b border-slate-200 pb-2">
            <h2 className="text-sm sm:text-base font-extrabold text-green-800">
              1B. SIZE MAPPING (ছবির Numeric Size → App Size)
            </h2>
            <p className="text-xs font-semibold text-slate-600 mt-0.5">
              ছবিতে 29, 30, 32, 33, 34, 36, 38, 40, 42 ইত্যাদি সাইজ থাকলে কোনটি S/M/L/XL/XXL কলামে বসবে তা এখানে সেট করুন। ম্যাপিং না থাকলে ছবি আপলোডে Original Numeric Size কলাম অটো তৈরি হবে।
            </p>
          </div>

          {sizeMappingRows.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {sizeMappingRows.map((row, idx) => (
                <div
                  key={`map-${idx}-${row.source}`}
                  className="flex items-center gap-1.5 border border-slate-300 rounded-lg p-1.5 bg-slate-50"
                >
                  <span className="px-2.5 py-1.5 min-w-[54px] text-center font-mono-tabular font-extrabold text-xs bg-white border border-slate-300 rounded">
                    {row.source}
                  </span>
                  <span className="text-xs font-extrabold text-slate-500">→</span>
                  <select
                    value={row.target}
                    onChange={(e) => handleUpdateSizeMapping(idx, e.target.value)}
                    className="flex-1 min-h-[34px] px-2 text-xs font-extrabold bg-white border border-slate-300 rounded outline-none"
                  >
                    {sizes
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .map((sz) => (
                        <option key={`opt-${idx}-${sz}`} value={sz}>
                          {sz}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDeleteSizeMapping(idx)}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center text-red-600 hover:bg-red-100 rounded transition-colors"
                    title="Delete mapping"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap sm:flex-nowrap gap-2 pt-1">
            <input
              type="text"
              value={newMapSource}
              onChange={(e) => setNewMapSource(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSizeMapping();
                }
              }}
              placeholder="Image Size (যেমন: 29, 30, 32)"
              className="flex-1 min-w-[140px] min-h-[42px] px-3 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg outline-none focus:border-green-700 bg-white"
            />
            <select
              value={newMapTarget}
              onChange={(e) => setNewMapTarget(e.target.value)}
              className="min-h-[42px] px-3 text-xs font-extrabold bg-white border border-slate-300 rounded-lg outline-none"
            >
              {sizes
                .map((s) => s.trim())
                .filter(Boolean)
                .map((sz) => (
                  <option key={`new-map-${sz}`} value={sz}>
                    {sz}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={handleAddSizeMapping}
              className="min-h-[42px] px-4 bg-green-700 hover:bg-green-800 text-white text-xs sm:text-sm font-extrabold rounded-lg flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Map
            </button>
          </div>
        </section>

        {/* 2. Section A Size-Wise Store Items */}
        <section className="bg-white border-2 border-slate-300 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
          <h2 className="text-sm sm:text-base font-extrabold text-green-800 border-b border-slate-200 pb-2">
            2. SECTION A — SIZE-WISE ITEMS ({sizeItems.length}টি)
          </h2>

          <div className="space-y-2.5">
            {sizeItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 border border-slate-300 rounded-lg bg-slate-50"
              >
                <span className="text-xs font-extrabold text-slate-500 w-6 shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={item.name}
                  onChange={(e) => handleUpdateItem(item.id, { name: e.target.value })}
                  placeholder="Item Name"
                  className={`flex-1 min-h-[42px] px-3 text-sm font-bold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                    item.name.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                  }`}
                />
                <div className="flex items-center gap-2">
                  <select
                    value={item.defaultUnit}
                    onChange={(e) => handleUpdateItem(item.id, { defaultUnit: e.target.value })}
                    className="min-h-[42px] px-2.5 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none"
                  >
                    <option value="PCS">PCS</option>
                    <option value="Pcs">Pcs</option>
                    <option value="Roll">Roll</option>
                    <option value="Packet">Packet</option>
                    <option value="Kg">Kg</option>
                    <option value="Set">Set</option>
                  </select>
                  <input
                    type="text"
                    value={item.defaultUnit}
                    onChange={(e) => handleUpdateItem(item.id, { defaultUnit: e.target.value })}
                    placeholder="Unit"
                    className="w-24 min-h-[42px] px-2.5 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    className="min-w-[42px] min-h-[42px] flex items-center justify-center bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg transition-colors"
                    title="Delete item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Section B Total-Only Store Items */}
        <section className="bg-white border-2 border-slate-300 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
          <h2 className="text-sm sm:text-base font-extrabold text-green-800 border-b border-slate-200 pb-2">
            3. SECTION B — TOTAL-ONLY ITEMS ({totalItems.length}টি)
          </h2>

          <div className="space-y-2.5">
            {totalItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 border border-slate-300 rounded-lg bg-slate-50"
              >
                <span className="text-xs font-extrabold text-slate-500 w-6 shrink-0">
                  {sizeItems.length + idx + 1}.
                </span>
                <input
                  type="text"
                  value={item.name}
                  onChange={(e) => handleUpdateItem(item.id, { name: e.target.value })}
                  placeholder="Item Name"
                  className={`flex-1 min-h-[42px] px-3 text-sm font-bold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                    item.name.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                  }`}
                />
                <div className="flex items-center gap-2">
                  <select
                    value={item.defaultUnit}
                    onChange={(e) => handleUpdateItem(item.id, { defaultUnit: e.target.value })}
                    className="min-h-[42px] px-2.5 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none"
                  >
                    <option value="Pcs">Pcs</option>
                    <option value="Roll">Roll</option>
                    <option value="Packet">Packet</option>
                    <option value="PCS">PCS</option>
                    <option value="Kg">Kg</option>
                    <option value="Box">Box</option>
                  </select>
                  <input
                    type="text"
                    value={item.defaultUnit}
                    onChange={(e) => handleUpdateItem(item.id, { defaultUnit: e.target.value })}
                    placeholder="Unit"
                    className="w-24 min-h-[42px] px-2.5 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    className="min-w-[42px] min-h-[42px] flex items-center justify-center bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg transition-colors"
                    title="Delete item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Add New Store Item */}
        <section className="bg-white border-2 border-green-600 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
          <h2 className="text-sm sm:text-base font-extrabold text-green-800">
            + ADD NEW ITEM (নতুন স্টোর আইটেম যোগ করুন)
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder="আইটেমের নাম (যেমন: BARCODE STICKER)"
              className={`sm:col-span-5 min-h-[44px] px-3 text-sm font-bold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                newItemName.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
              }`}
            />
            <select
              value={newItemMode}
              onChange={(e) => {
                const nextMode = e.target.value === 'total' ? 'total' : 'size';
                setNewItemMode(nextMode);
                setNewItemUnit(nextMode === 'size' ? 'PCS' : 'Pcs');
              }}
              className="sm:col-span-3 min-h-[44px] px-3 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none"
            >
              <option value="size">Size-Wise (S/M/L/XL)</option>
              <option value="total">Total-Only (Only Qty)</option>
            </select>
            <input
              type="text"
              value={newItemUnit}
              onChange={(e) => setNewItemUnit(e.target.value)}
              placeholder="Unit (Pcs/Roll)"
              className="sm:col-span-2 min-h-[44px] px-3 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none"
            />
            <button
              type="button"
              onClick={handleAddItem}
              className="sm:col-span-2 min-h-[44px] px-3 bg-green-700 hover:bg-green-800 text-white text-xs font-extrabold rounded-lg flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" />
              ADD
            </button>
          </div>
        </section>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                : 'bg-red-100 border-red-400 text-red-800'
            }`}
          >
            {feedback.type === 'ok' && <Check className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Prominent Orange Save Button */}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="w-full min-h-[52px] bg-[#EA580C] hover:bg-orange-700 disabled:opacity-60 text-white text-base font-extrabold rounded-xl shadow-md flex items-center justify-center gap-2 transition-colors"
        >
          {saving ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              সেভ হচ্ছে...
            </>
          ) : (
            <>
              <Save className="w-5 h-5" />
              SAVE SETTINGS (সেটিং সেভ করুন)
            </>
          )}
        </button>
      </main>
    </div>
  );
}
