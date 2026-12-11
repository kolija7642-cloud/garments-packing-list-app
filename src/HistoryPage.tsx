import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ClipboardList,
  FolderOpen,
  Search,
  Trash2,
  Warehouse,
} from 'lucide-react';
import { getStoreRecordTotalQty, formatNum } from './StoreListPage';
import type { SavedPackingRecord, SavedStoreRecord } from './types';

type UnifiedHistoryItem =
  | {
      kind: 'packing';
      id: string;
      date: string;
      style: string;
      buyer: string;
      po: string;
      summary: string;
      updatedAtMs: number;
      raw: SavedPackingRecord;
    }
  | {
      kind: 'store';
      id: string;
      date: string;
      style: string;
      buyer: string;
      po: string;
      summary: string;
      updatedAtMs: number;
      raw: SavedStoreRecord;
    };

export default function HistoryPage({
  packingHistory,
  storeHistory,
  onOpenPacking,
  onOpenStore,
  onDeletePacking,
  onDeleteStore,
  onBackHome,
}: {
  packingHistory: SavedPackingRecord[];
  storeHistory: SavedStoreRecord[];
  onOpenPacking: (record: SavedPackingRecord) => void;
  onOpenStore: (record: SavedStoreRecord) => void;
  onDeletePacking: (id: string) => Promise<void>;
  onDeleteStore: (id: string) => Promise<void>;
  onBackHome: () => void;
}) {
  const [filterKind, setFilterKind] = useState<'all' | 'packing' | 'store'>('all');
  const [search, setSearch] = useState('');

  const items = useMemo<UnifiedHistoryItem[]>(() => {
    const pItems: UnifiedHistoryItem[] = packingHistory.map((rec) => ({
      kind: 'packing',
      id: rec.id,
      date: rec.header?.date || new Date(rec.updatedAtMs).toISOString().slice(0, 10),
      style: rec.header?.style?.trim() || 'Untitled Style',
      buyer: rec.header?.buyer?.trim() || '',
      po: rec.header?.po?.trim() || '',
      summary: `P1: ${formatNum(rec.totalQty1 ?? 0)} · P2: ${formatNum(rec.totalQty2 ?? 0)}`,
      updatedAtMs: rec.updatedAtMs,
      raw: rec,
    }));

    const sItems: UnifiedHistoryItem[] = storeHistory.map((rec) => ({
      kind: 'store',
      id: rec.id,
      date: rec.header?.date || new Date(rec.updatedAtMs).toISOString().slice(0, 10),
      style: rec.header?.style?.trim() || rec.style?.trim() || 'Untitled Style',
      buyer: rec.header?.buyer?.trim() || '',
      po: rec.header?.po?.trim() || rec.po?.trim() || '',
      summary: `Store Total: ${formatNum(getStoreRecordTotalQty(rec))}`,
      updatedAtMs: rec.updatedAtMs,
      raw: rec,
    }));

    return [...pItems, ...sItems].sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.updatedAtMs - a.updatedAtMs;
    });
  }, [packingHistory, storeHistory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filterKind !== 'all' && item.kind !== filterKind) return false;
      if (!q) return true;
      return [item.date, item.style, item.buyer, item.po]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [items, filterKind, search]);

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 pb-10">
      <header className="sticky top-0 z-20 bg-green-700 text-white border-b-2 border-green-900 px-3 sm:px-5 py-3 shadow-sm">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-bold text-white bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <h1 className="text-sm sm:text-base font-extrabold tracking-wide flex items-center gap-2">
              <FolderOpen className="w-4 h-4" />
              HISTORY ({items.length})
            </h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Search + Type Filter */}
        <div className="bg-white border-2 border-slate-300 rounded-xl p-3 space-y-3 shadow-sm">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Date বা STYLE বা Buyer দিয়ে খুঁজুন..."
              className={`w-full min-h-[44px] pl-9 pr-3 text-sm font-semibold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                search.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
              }`}
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setFilterKind('all')}
              className={`min-h-[40px] rounded-lg text-xs font-extrabold border ${
                filterKind === 'all'
                  ? 'bg-green-700 text-white border-green-800'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterKind('packing')}
              className={`min-h-[40px] rounded-lg text-xs font-extrabold border ${
                filterKind === 'packing'
                  ? 'bg-green-700 text-white border-green-800'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Packing List ({packingHistory.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterKind('store')}
              className={`min-h-[40px] rounded-lg text-xs font-extrabold border ${
                filterKind === 'store'
                  ? 'bg-green-700 text-white border-green-800'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Store List ({storeHistory.length})
            </button>
          </div>
        </div>

        {/* History List (By Date and STYLE, ZERO Incomplete text) */}
        {filtered.length === 0 ? (
          <div className="bg-white border-2 border-slate-300 rounded-xl p-8 text-center text-sm font-semibold text-slate-500">
            কোনো সেভ করা ফাইল পাওয়া যায়নি।
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                className="bg-white border-2 border-slate-300 hover:border-green-600 rounded-xl p-3 flex items-center justify-between gap-2 shadow-sm transition-colors"
              >
                <button
                  type="button"
                  onClick={() =>
                    item.kind === 'packing'
                      ? onOpenPacking(item.raw)
                      : onOpenStore(item.raw)
                  }
                  className="flex-1 text-left flex items-start gap-3"
                >
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      item.kind === 'packing'
                        ? 'bg-emerald-100 text-green-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.kind === 'packing' ? (
                      <ClipboardList className="w-5 h-5" />
                    ) : (
                      <Warehouse className="w-5 h-5" />
                    )}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-mono-tabular font-bold text-slate-600">
                        <Calendar className="w-3.5 h-3.5 text-green-700" />
                        {item.date}
                      </span>
                      <span className="text-[11px] font-extrabold uppercase text-green-800">
                        {item.kind === 'packing' ? 'PACKING LIST' : 'STORE LIST'}
                      </span>
                    </div>

                    <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5">
                      STYLE: {item.style}
                    </div>

                    <div className="text-xs font-semibold text-slate-600 mt-0.5">
                      {item.buyer && `Buyer: ${item.buyer} · `}
                      {item.po && `PO: ${item.po} · `}
                      <span className="font-mono-tabular font-bold text-slate-800">
                        {item.summary}
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (item.kind === 'packing') {
                      await onDeletePacking(item.id);
                    } else {
                      await onDeleteStore(item.id);
                    }
                  }}
                  className="min-w-[42px] min-h-[42px] flex items-center justify-center text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
