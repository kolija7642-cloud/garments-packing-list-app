import { useEffect, useMemo, useRef, useState } from 'react';
import type { TouchEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Edit3,
  FilePlus2,
  FolderOpen,
  History,
  Lock,
  Minus,
  Plus,
  Printer,
  Save,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_STORE_LABELS,
  getTodayIsoDate,
} from './types';
import type {
  SavedStoreRecord,
  StoreHeaderData,
  StoreItemEntryState,
  StoreItemTemplate,
  StoreListLabels,
  StoreSizeRow,
  UserTemplateSettings,
} from './types';

const MIN_ZOOM = 50;
const MAX_ZOOM = 250;
const ZOOM_STEP = 10;

export function parseCleanNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function formatNum(val: number): string {
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(2).replace(/\.?0+$/, '');
}

export function formatStoreFileName(
  buyerOrFallback: string,
  style: string,
  po: string,
  date?: string
): string {
  const b = buyerOrFallback.trim();
  const s = style.trim();
  const p = po.trim();
  const d = (date ?? '').trim();
  const parts = [d, s && `Style: ${s}`, b, p && `PO: ${p}`].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Store Entry';
}

function getRowSizeVal(row: StoreSizeRow, sizeLabel: string, sizeIndex: number): string {
  if (row.sizeVals && row.sizeVals[sizeLabel] !== undefined) {
    return row.sizeVals[sizeLabel];
  }
  const legacyKeys = ['s', 'm', 'l', 'xl', 'xxl'] as const;
  const lower = sizeLabel.toLowerCase();
  if (lower === 's') return row.s ?? '';
  if (lower === 'm') return row.m ?? '';
  if (lower === 'l') return row.l ?? '';
  if (lower === 'xl') return row.xl ?? '';
  if (lower === 'xxl') return row.xxl ?? '';
  if (sizeIndex < legacyKeys.length && row[legacyKeys[sizeIndex]] !== undefined) {
    return row[legacyKeys[sizeIndex]] ?? '';
  }
  return '';
}

export function getStoreSizeRowTotal(
  row: StoreSizeRow,
  sizes: string[]
): number | null {
  let hasAny = false;
  let sum = 0;
  sizes.forEach((sz, idx) => {
    const n = parseCleanNumber(getRowSizeVal(row, sz, idx));
    if (n !== null) {
      hasAny = true;
      sum += n;
    }
  });
  return hasAny ? sum : null;
}

export function getStoreItemEntryTotal(
  cfg: StoreItemTemplate,
  entry: StoreItemEntryState | undefined,
  sizes: string[]
): number {
  if (!entry || entry.notNeeded) return 0;
  if (cfg.mode === 'size') {
    let sum = 0;
    for (const row of entry.sizeRows) {
      const t = getStoreSizeRowTotal(row, sizes);
      if (t !== null) sum += t;
    }
    return sum;
  }
  return parseCleanNumber(entry.totalQty ?? '') ?? 0;
}

export function getStoreRecordTotalQty(record: SavedStoreRecord): number {
  const sizes = record.sizes?.length ? record.sizes : ['S', 'M', 'L', 'XL', 'XXL'];
  const configs = record.itemConfigs ?? [];
  let total = 0;
  for (const cfg of configs) {
    total += getStoreItemEntryTotal(cfg, record.items?.[cfg.id], sizes);
  }
  return total;
}

function createEmptySizeRow(defaultUnit: string, sizes: string[]): StoreSizeRow {
  const sizeVals: Record<string, string> = {};
  for (const sz of sizes) {
    sizeVals[sz] = '';
  }
  return {
    spec: '',
    sizeVals,
    unit: defaultUnit,
  };
}

interface StoreSheetDraft {
  activeRecordId: string;
  createdAtMs: number;
  zoom: number;
  header: StoreHeaderData;
  sizes: string[];
  itemConfigs: StoreItemTemplate[];
  labels: StoreListLabels;
  items: Record<string, StoreItemEntryState>;
}

function createFreshStoreSheet(settings: UserTemplateSettings, zoom = 100): StoreSheetDraft {
  const sizes = [...settings.sizes];
  const itemConfigs = settings.storeItems.map((i) => ({ ...i }));
  const items: Record<string, StoreItemEntryState> = {};
  for (const cfg of itemConfigs) {
    items[cfg.id] = {
      itemId: cfg.id,
      customName: cfg.name,
      notNeeded: false,
      sizeRows: [createEmptySizeRow(cfg.defaultUnit, sizes)],
      totalQty: '',
      unit: cfg.defaultUnit,
    };
  }
  return {
    activeRecordId: '',
    createdAtMs: 0,
    zoom,
    header: {
      buyer: '',
      style: '',
      po: '',
      color: '',
      date: getTodayIsoDate(),
      incharge: '',
    },
    sizes,
    itemConfigs,
    labels: { ...DEFAULT_STORE_LABELS },
    items,
  };
}

function hydrateRecordToSheet(rec: SavedStoreRecord, zoom = 100): StoreSheetDraft {
  const sizes = rec.sizes?.length ? [...rec.sizes] : ['S', 'M', 'L', 'XL', 'XXL'];
  const itemConfigs = (rec.itemConfigs ?? []).map((i) => ({ ...i }));
  const items: Record<string, StoreItemEntryState> = {};
  for (const cfg of itemConfigs) {
    const incoming = rec.items?.[cfg.id];
    const rows =
      incoming?.sizeRows && incoming.sizeRows.length > 0
        ? incoming.sizeRows.map((r) => {
            const sizeVals: Record<string, string> = {};
            sizes.forEach((sz, idx) => {
              sizeVals[sz] = getRowSizeVal(r, sz, idx);
            });
            return {
              spec: r.spec ?? '',
              sizeVals,
              unit: r.unit || cfg.defaultUnit,
            };
          })
        : [createEmptySizeRow(cfg.defaultUnit, sizes)];

    items[cfg.id] = {
      itemId: cfg.id,
      customName: incoming?.customName || cfg.name,
      notNeeded: Boolean(incoming?.notNeeded),
      sizeRows: rows,
      totalQty: incoming?.totalQty ?? '',
      unit: incoming?.unit || cfg.defaultUnit,
    };
  }

  return {
    activeRecordId: rec.id,
    createdAtMs: rec.createdAtMs || rec.updatedAtMs || Date.now(),
    zoom,
    header: {
      buyer: rec.header?.buyer ?? '',
      style: rec.header?.style ?? rec.style ?? '',
      po: rec.header?.po ?? rec.po ?? '',
      color: rec.header?.color ?? '',
      date: rec.header?.date || getTodayIsoDate(),
      incharge: rec.header?.incharge ?? '',
    },
    sizes,
    itemConfigs,
    labels: { ...DEFAULT_STORE_LABELS, ...(rec.labels ?? {}) },
    items,
  };
}

export default function StoreListPage({
  userId,
  settings,
  history,
  recordToOpen,
  onClearRecordToOpen,
  onSaveRecord,
  onDeleteRecord,
  onOpenSettings,
  onBackHome,
}: {
  userId: string;
  settings: UserTemplateSettings;
  history: SavedStoreRecord[];
  recordToOpen: SavedStoreRecord | null;
  onClearRecordToOpen: () => void;
  onSaveRecord: (record: SavedStoreRecord) => Promise<SavedStoreRecord>;
  onDeleteRecord: (id: string) => Promise<void>;
  onOpenSettings?: () => void;
  onBackHome: () => void;
}) {
  const draftStorageKey = `gsw_store_draft_v4_${userId}`;

  const [sheet, setSheet] = useState<StoreSheetDraft>(() => {
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StoreSheetDraft;
        if (parsed && Array.isArray(parsed.itemConfigs) && Array.isArray(parsed.sizes)) {
          return {
            ...parsed,
            header: {
              ...parsed.header,
              date: parsed.header?.date || getTodayIsoDate(),
            },
          };
        }
      }
    } catch {
      // ignore invalid draft
    }
    return createFreshStoreSheet(settings);
  });

  const [editMode, setEditMode] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmClearModal, setConfirmClearModal] = useState(false);

  const pinchStateRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  // Load record selected from unified History or external open
  useEffect(() => {
    if (recordToOpen) {
      setSheet((prev) => hydrateRecordToSheet(recordToOpen, prev.zoom));
      setEditMode(false);
      onClearRecordToOpen();
      showToast(`Opened: ${recordToOpen.style || recordToOpen.fileName}`);
    }
  }, [recordToOpen, onClearRecordToOpen]);

  // Persist local work draft automatically on every edit
  useEffect(() => {
    try {
      localStorage.setItem(draftStorageKey, JSON.stringify(sheet));
    } catch {
      // ignore storage quota errors
    }
  }, [sheet, draftStorageKey]);

  const sizeItems = useMemo(
    () => sheet.itemConfigs.filter((c) => c.mode === 'size'),
    [sheet.itemConfigs]
  );
  const totalItems = useMemo(
    () => sheet.itemConfigs.filter((c) => c.mode === 'total'),
    [sheet.itemConfigs]
  );

  const activeItemsCount = useMemo(
    () =>
      sheet.itemConfigs.filter((cfg) => !(sheet.items[cfg.id]?.notNeeded ?? false)).length,
    [sheet.itemConfigs, sheet.items]
  );

  const grandTotalQty = useMemo(() => {
    let sum = 0;
    for (const cfg of sheet.itemConfigs) {
      sum += getStoreItemEntryTotal(cfg, sheet.items[cfg.id], sheet.sizes);
    }
    return sum;
  }, [sheet.itemConfigs, sheet.items, sheet.sizes]);

  const handleNewStoreEntry = () => {
    setSheet((prev) => createFreshStoreSheet(settings, prev.zoom));
    setEditMode(false);
    showToast('নতুন Store Entry তৈরি হয়েছে');
  };

  const handleHeaderChange = (field: keyof StoreHeaderData, value: string) => {
    setSheet((prev) => ({
      ...prev,
      header: { ...prev.header, [field]: value },
    }));
  };

  const handleLabelChange = (field: keyof StoreListLabels, value: string) => {
    setSheet((prev) => ({
      ...prev,
      labels: { ...prev.labels, [field]: value },
    }));
  };

  const handleRenameSizeColumn = (sizeIdx: number, newName: string) => {
    setSheet((prev) => {
      const oldName = prev.sizes[sizeIdx];
      const cleanNew = newName;
      const nextSizes = prev.sizes.map((s, idx) => (idx === sizeIdx ? cleanNew : s));
      const nextItems: Record<string, StoreItemEntryState> = {};

      for (const [itemId, entry] of Object.entries(prev.items)) {
        nextItems[itemId] = {
          ...entry,
          sizeRows: entry.sizeRows.map((row) => {
            const nextVals = { ...(row.sizeVals ?? {}) };
            if (oldName !== undefined && oldName !== cleanNew) {
              const prevVal = nextVals[oldName] ?? getRowSizeVal(row, oldName, sizeIdx);
              delete nextVals[oldName];
              nextVals[cleanNew] = prevVal;
            }
            return { ...row, sizeVals: nextVals };
          }),
        };
      }

      return { ...prev, sizes: nextSizes, items: nextItems };
    });
  };

  const handleRenameItem = (itemId: string, newName: string) => {
    setSheet((prev) => ({
      ...prev,
      itemConfigs: prev.itemConfigs.map((cfg) =>
        cfg.id === itemId ? { ...cfg, name: newName } : cfg
      ),
      items: {
        ...prev.items,
        [itemId]: {
          ...prev.items[itemId],
          customName: newName,
        },
      },
    }));
  };

  const handleToggleNotNeeded = (itemId: string, checked: boolean) => {
    setSheet((prev) => ({
      ...prev,
      items: {
        ...prev.items,
        [itemId]: {
          ...prev.items[itemId],
          notNeeded: checked,
        },
      },
    }));
  };

  const handleSizeCellChange = (
    itemId: string,
    rowIdx: number,
    sizeLabel: string,
    value: string
  ) => {
    setSheet((prev) => {
      const item = prev.items[itemId];
      if (!item) return prev;
      const nextRows = item.sizeRows.map((r, idx) =>
        idx === rowIdx
          ? {
              ...r,
              sizeVals: { ...(r.sizeVals ?? {}), [sizeLabel]: value },
            }
          : r
      );
      return {
        ...prev,
        items: {
          ...prev.items,
          [itemId]: { ...item, sizeRows: nextRows },
        },
      };
    });
  };

  const handleSizeRowMetaChange = (
    itemId: string,
    rowIdx: number,
    field: 'spec' | 'unit',
    value: string
  ) => {
    setSheet((prev) => {
      const item = prev.items[itemId];
      if (!item) return prev;
      const nextRows = item.sizeRows.map((r, idx) =>
        idx === rowIdx ? { ...r, [field]: value } : r
      );
      return {
        ...prev,
        items: {
          ...prev.items,
          [itemId]: { ...item, sizeRows: nextRows },
        },
      };
    });
  };

  const handleAddSizeRow = (cfg: StoreItemTemplate) => {
    setSheet((prev) => {
      const item = prev.items[cfg.id];
      if (!item) return prev;
      return {
        ...prev,
        items: {
          ...prev.items,
          [cfg.id]: {
            ...item,
            sizeRows: [...item.sizeRows, createEmptySizeRow(cfg.defaultUnit, prev.sizes)],
          },
        },
      };
    });
  };

  const handleDeleteSizeRow = (itemId: string, rowIdx: number) => {
    setSheet((prev) => {
      const item = prev.items[itemId];
      if (!item || item.sizeRows.length <= 1) return prev;
      return {
        ...prev,
        items: {
          ...prev.items,
          [itemId]: {
            ...item,
            sizeRows: item.sizeRows.filter((_, idx) => idx !== rowIdx),
          },
        },
      };
    });
  };

  const handleTotalItemChange = (
    itemId: string,
    field: 'totalQty' | 'unit',
    value: string
  ) => {
    setSheet((prev) => ({
      ...prev,
      items: {
        ...prev.items,
        [itemId]: {
          ...prev.items[itemId],
          [field]: value,
        },
      },
    }));
  };

  const handleSaveEntry = async () => {
    setSaving(true);
    try {
      const now = Date.now();
      // Duplicate prevention rule: keep existing activeRecordId on re-save
      const recordId =
        sheet.activeRecordId ||
        `st_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const cleanSizes = sheet.sizes.map((s) => s.trim() || 'SIZE');
      const record: SavedStoreRecord = {
        id: recordId,
        ownerId: userId,
        fileName: formatStoreFileName(
          sheet.header.buyer || sheet.header.incharge,
          sheet.header.style,
          sheet.header.po,
          sheet.header.date
        ),
        style: sheet.header.style.trim(),
        po: sheet.header.po.trim(),
        header: {
          ...sheet.header,
          date: sheet.header.date || getTodayIsoDate(),
        },
        sizes: cleanSizes,
        itemConfigs: sheet.itemConfigs.map((c) => ({
          ...c,
          name: c.name.trim() || 'ITEM',
        })),
        labels: { ...sheet.labels },
        items: sheet.items,
        totalQty: grandTotalQty,
        createdAtMs: sheet.createdAtMs || now,
        updatedAtMs: now,
      };

      const saved = await onSaveRecord(record);
      setSheet((prev) => ({
        ...prev,
        activeRecordId: saved.id,
        createdAtMs: saved.createdAtMs || now,
      }));
      // After SAVE, Edit Mode locks again cleanly
      setEditMode(false);
      showToast('Store Entry সেভ হয়েছে (লক করা হয়েছে)');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleZoomStep = (delta: number) => {
    setSheet((prev) => ({
      ...prev,
      zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom + delta)),
    }));
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStateRef.current = {
        startDist: Math.hypot(dx, dy),
        startZoom: sheet.zoom,
      };
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStateRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchStateRef.current.startDist > 0) {
        const ratio = dist / pinchStateRef.current.startDist;
        const nextZoom = Math.round(
          Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinchStateRef.current.startZoom * ratio))
        );
        setSheet((prev) => ({ ...prev, zoom: nextZoom }));
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStateRef.current = null;
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return history;
    return history.filter((rec) =>
      [
        rec.header?.date,
        rec.header?.style,
        rec.style,
        rec.header?.buyer,
        rec.header?.po,
        rec.header?.incharge,
        rec.fileName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [history, historySearch]);

  const zoomScale = sheet.zoom / 100;

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 pb-20">
      {/* Top Toolbar (No Print) */}
      <header className="no-print sticky top-0 z-30 bg-green-700 text-white border-b-2 border-green-900 px-2.5 sm:px-4 py-2 shadow-sm">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>

            <button
              type="button"
              onClick={handleNewStoreEntry}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 border border-emerald-300 rounded-lg"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              + New
            </button>

            <button
              type="button"
              onClick={() => setEditMode((prev) => !prev)}
              className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold rounded-lg border transition-colors ${
                editMode
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-green-800 hover:bg-green-900 text-white border-green-500'
              }`}
            >
              {editMode ? <Edit3 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {editMode ? 'EDIT ON' : '✏️ EDIT'}
            </button>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold bg-green-800 hover:bg-green-900 text-white border border-green-500 rounded-lg"
                title="Setting Edit (Size / Item / Unit)"
              >
                <Settings className="w-3.5 h-3.5" />
                Setting
              </button>
            )}

            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
            >
              <History className="w-3.5 h-3.5" />
              History ({history.length})
            </button>

            <button
              type="button"
              onClick={() => setConfirmClearModal(true)}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold bg-red-600 hover:bg-red-700 border border-red-400 rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Zoom Controls */}
            <div className="inline-flex items-center bg-green-900 border border-green-500 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => handleZoomStep(-ZOOM_STEP)}
                className="min-w-[34px] min-h-[36px] flex items-center justify-center hover:bg-green-800"
                title="Zoom Out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-[11px] font-mono-tabular font-bold">
                {sheet.zoom}%
              </span>
              <button
                type="button"
                onClick={() => handleZoomStep(ZOOM_STEP)}
                className="min-w-[34px] min-h-[36px] flex items-center justify-center hover:bg-green-800"
                title="Zoom In"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="px-2.5 py-1.5 bg-green-950/60 border border-green-400 rounded-lg text-[11px] font-extrabold font-mono-tabular">
              Active Items: {activeItemsCount} / {sheet.itemConfigs.length}
            </div>
          </div>
        </div>
      </header>

      {toast && (
        <div className="no-print fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg text-xs font-bold shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {editMode && (
        <div className="no-print max-w-5xl mx-auto px-3 pt-3">
          <div className="bg-amber-100 border-2 border-amber-500 rounded-lg px-3 py-2 text-xs font-extrabold text-amber-950">
            ✏️ EDIT MODE ON — আপনি এখন সব শিরোনাম, হেডার নাম, আইটেম নাম, সাইজ নাম ও সংখ্যা এডিট করতে পারবেন। SAVE করলে আবার লক হয়ে যাবে।
          </div>
        </div>
      )}

      {/* A4 Zoomable Sheet Container */}
      <div
        className="print-container w-full overflow-x-auto py-4 px-2 sm:px-4 flex justify-start md:justify-center"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="zoom-wrapper origin-top-left md:origin-top"
          style={{
            width: `${210 * zoomScale}mm`,
          }}
        >
          <div
            className="a4-sheet border border-slate-400 shadow-md"
            style={{
              transform: `scale(${zoomScale})`,
              transformOrigin: 'top left',
            }}
          >
            {/* Sheet Title */}
            <div className="bg-green-700 text-white border border-black px-3 py-2 flex items-center justify-between mb-2">
              {editMode ? (
                <input
                  type="text"
                  value={sheet.labels.sheetTitle}
                  onChange={(e) => handleLabelChange('sheetTitle', e.target.value)}
                  className="bg-white text-black font-extrabold text-base px-2 py-0.5 rounded w-64 outline-none"
                />
              ) : (
                <h2 className="text-base font-extrabold tracking-wide uppercase">
                  {sheet.labels.sheetTitle}
                </h2>
              )}
              <span className="text-[11px] font-bold">
                ONE FILE ENTRY · Active: {activeItemsCount}/{sheet.itemConfigs.length}
              </span>
            </div>

            {/* Header Info Table: BUYER, STYLE, COLOR, DATE, PO, INCHARGE */}
            <table className="ruler-table mb-3 text-xs">
              <tbody>
                <tr>
                  <td className="bg-green-100 font-extrabold px-2 py-1 w-[15%]">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.buyerLabel}
                        onChange={(e) => handleLabelChange('buyerLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.buyerLabel
                    )}
                  </td>
                  <td className={`p-0 w-[35%] ${sheet.header.buyer.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.buyer}
                      onChange={(e) => handleHeaderChange('buyer', e.target.value)}
                      placeholder="Buyer Name"
                      className="w-full px-2 py-1.5 text-xs font-bold bg-transparent outline-none"
                    />
                  </td>
                  <td className="bg-green-100 font-extrabold px-2 py-1 w-[15%]">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.dateLabel}
                        onChange={(e) => handleLabelChange('dateLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.dateLabel
                    )}
                  </td>
                  <td className={`p-0 w-[35%] ${sheet.header.date.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.date}
                      onChange={(e) => handleHeaderChange('date', e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono-tabular font-bold bg-transparent outline-none"
                    />
                  </td>
                </tr>
                <tr>
                  <td className="bg-green-100 font-extrabold px-2 py-1">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.styleLabel}
                        onChange={(e) => handleLabelChange('styleLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.styleLabel
                    )}
                  </td>
                  <td className={`p-0 ${sheet.header.style.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.style}
                      onChange={(e) => handleHeaderChange('style', e.target.value)}
                      placeholder="Style Name / No"
                      className="w-full px-2 py-1.5 text-xs font-bold bg-transparent outline-none"
                    />
                  </td>
                  <td className="bg-green-100 font-extrabold px-2 py-1">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.poLabel}
                        onChange={(e) => handleLabelChange('poLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.poLabel
                    )}
                  </td>
                  <td className={`p-0 ${sheet.header.po.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.po}
                      onChange={(e) => handleHeaderChange('po', e.target.value)}
                      placeholder="PO No"
                      className="w-full px-2 py-1.5 text-xs font-mono-tabular font-bold bg-transparent outline-none"
                    />
                  </td>
                </tr>
                <tr>
                  <td className="bg-green-100 font-extrabold px-2 py-1">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.colorLabel}
                        onChange={(e) => handleLabelChange('colorLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.colorLabel
                    )}
                  </td>
                  <td className={`p-0 ${sheet.header.color.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.color}
                      onChange={(e) => handleHeaderChange('color', e.target.value)}
                      placeholder="Color"
                      className="w-full px-2 py-1.5 text-xs font-bold bg-transparent outline-none"
                    />
                  </td>
                  <td className="bg-green-100 font-extrabold px-2 py-1">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.inchargeLabel}
                        onChange={(e) => handleLabelChange('inchargeLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.inchargeLabel
                    )}
                  </td>
                  <td className={`p-0 ${sheet.header.incharge.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.incharge}
                      onChange={(e) => handleHeaderChange('incharge', e.target.value)}
                      placeholder="Store Incharge"
                      className="w-full px-2 py-1.5 text-xs font-bold bg-transparent outline-none"
                    />
                  </td>
                </tr>
              </tbody>
            </table>

            {/* SECTION A: SIZE-WISE ITEMS */}
            <div className="mb-3">
              <div className="bg-green-700 text-white border border-black px-2.5 py-1 text-xs font-extrabold uppercase mb-1.5">
                {editMode ? (
                  <input
                    type="text"
                    value={sheet.labels.sectionATitle}
                    onChange={(e) => handleLabelChange('sectionATitle', e.target.value)}
                    className="w-full bg-white text-black px-1.5 py-0.5 rounded outline-none"
                  />
                ) : (
                  sheet.labels.sectionATitle
                )}
              </div>

              <div className="space-y-2.5">
                {sizeItems.map((cfg, itemIndex) => {
                  const entry = sheet.items[cfg.id];
                  const notNeeded = entry?.notNeeded ?? false;
                  const itemTotal = getStoreItemEntryTotal(cfg, entry, sheet.sizes);

                  return (
                    <div
                      key={cfg.id}
                      className={`print-item-block border border-black ${
                        notNeeded ? 'opacity-50 bg-slate-100' : 'bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-green-100 border-b border-black px-2 py-1">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold">
                          <span>{itemIndex + 1}.</span>
                          {editMode ? (
                            <input
                              type="text"
                              value={cfg.name}
                              onChange={(e) => handleRenameItem(cfg.id, e.target.value)}
                              className="bg-white border border-slate-400 px-1.5 py-0.5 font-extrabold text-xs rounded outline-none w-52"
                            />
                          ) : (
                            <span className={notNeeded ? 'line-through' : ''}>{cfg.name}</span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-[11px] font-bold">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={notNeeded}
                              onChange={(e) => handleToggleNotNeeded(cfg.id, e.target.checked)}
                              className="w-4 h-4 accent-red-600"
                            />
                            <span className={notNeeded ? 'text-red-700 font-extrabold' : 'text-slate-700'}>
                              LAGBE NA / NOT NEEDED
                            </span>
                          </label>

                          {!notNeeded && (
                            <button
                              type="button"
                              onClick={() => handleAddSizeRow(cfg)}
                              className="no-print px-2 py-0.5 bg-green-700 hover:bg-green-800 text-white rounded font-extrabold text-[10px]"
                            >
                              + Row
                            </button>
                          )}
                        </div>
                      </div>

                      {!notNeeded && entry && (
                        <table className="ruler-table text-[11px]">
                          <thead>
                            <tr className="bg-slate-100">
                              <th className="py-1 px-1 text-left w-[24%]">
                                {editMode ? (
                                  <input
                                    type="text"
                                    value={sheet.labels.specColLabel}
                                    onChange={(e) =>
                                      handleLabelChange('specColLabel', e.target.value)
                                    }
                                    className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                                  />
                                ) : (
                                  sheet.labels.specColLabel
                                )}
                              </th>
                              {sheet.sizes.map((sz, szIdx) => (
                                <th key={`${cfg.id}-sz-${szIdx}`} className="py-1 px-0.5 text-center">
                                  {editMode ? (
                                    <input
                                      type="text"
                                      value={sz}
                                      onChange={(e) =>
                                        handleRenameSizeColumn(szIdx, e.target.value)
                                      }
                                      className="w-full bg-white border border-slate-400 text-center font-extrabold outline-none"
                                    />
                                  ) : (
                                    sz
                                  )}
                                </th>
                              ))}
                              <th className="py-1 px-1 text-center w-[12%] bg-emerald-50">
                                {editMode ? (
                                  <input
                                    type="text"
                                    value={sheet.labels.totalColLabel}
                                    onChange={(e) =>
                                      handleLabelChange('totalColLabel', e.target.value)
                                    }
                                    className="w-full bg-white border border-slate-400 text-center font-extrabold outline-none"
                                  />
                                ) : (
                                  sheet.labels.totalColLabel
                                )}
                              </th>
                              <th className="py-1 px-1 text-center w-[10%]">
                                {editMode ? (
                                  <input
                                    type="text"
                                    value={sheet.labels.unitColLabel}
                                    onChange={(e) =>
                                      handleLabelChange('unitColLabel', e.target.value)
                                    }
                                    className="w-full bg-white border border-slate-400 text-center font-extrabold outline-none"
                                  />
                                ) : (
                                  sheet.labels.unitColLabel
                                )}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {entry.sizeRows.map((row, rIdx) => {
                              const rowTotal = getStoreSizeRowTotal(row, sheet.sizes);
                              return (
                                <tr key={`${cfg.id}-r-${rIdx}`}>
                                  <td className={`p-0 relative ${row.spec.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                                    <div className="flex items-center">
                                      <input
                                        type="text"
                                        value={row.spec}
                                        onChange={(e) =>
                                          handleSizeRowMetaChange(cfg.id, rIdx, 'spec', e.target.value)
                                        }
                                        placeholder="Color / Spec"
                                        className="w-full px-1.5 py-1 text-[11px] font-semibold bg-transparent outline-none"
                                      />
                                      {entry.sizeRows.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteSizeRow(cfg.id, rIdx)}
                                          className="no-print px-1 text-red-600 hover:text-red-800"
                                          title="Remove row"
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  </td>

                                  {sheet.sizes.map((sz, szIdx) => {
                                    const val = getRowSizeVal(row, sz, szIdx);
                                    return (
                                      <td
                                        key={`${cfg.id}-r-${rIdx}-c-${szIdx}`}
                                        className={`p-0 ${val.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}
                                      >
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          value={val}
                                          onChange={(e) =>
                                            handleSizeCellChange(cfg.id, rIdx, sz, e.target.value)
                                          }
                                          className="w-full px-1 py-1 text-center font-mono-tabular font-semibold bg-transparent outline-none"
                                        />
                                      </td>
                                    );
                                  })}

                                  <td className="px-1 py-1 text-center font-mono-tabular font-extrabold bg-emerald-50">
                                    {rowTotal !== null ? formatNum(rowTotal) : ''}
                                  </td>

                                  <td className="p-0 bg-white">
                                    <input
                                      type="text"
                                      value={row.unit}
                                      onChange={(e) =>
                                        handleSizeRowMetaChange(cfg.id, rIdx, 'unit', e.target.value)
                                      }
                                      className="w-full px-1 py-1 text-center text-[10px] font-bold bg-transparent outline-none"
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 font-extrabold">
                              <td
                                colSpan={1 + sheet.sizes.length}
                                className="px-2 py-1 text-right text-[11px]"
                              >
                                ITEM TOTAL
                              </td>
                              <td className="px-1 py-1 text-center font-mono-tabular text-green-800">
                                {itemTotal > 0 ? formatNum(itemTotal) : '0'}
                              </td>
                              <td className="px-1 py-1 text-center text-[10px]">
                                {entry.sizeRows[0]?.unit || cfg.defaultUnit}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SECTION B: TOTAL-ONLY ITEMS */}
            <div className="mb-3 print-item-block">
              <div className="bg-green-700 text-white border border-black px-2.5 py-1 text-xs font-extrabold uppercase mb-1.5">
                {editMode ? (
                  <input
                    type="text"
                    value={sheet.labels.sectionBTitle}
                    onChange={(e) => handleLabelChange('sectionBTitle', e.target.value)}
                    className="w-full bg-white text-black px-1.5 py-0.5 rounded outline-none"
                  />
                ) : (
                  sheet.labels.sectionBTitle
                )}
              </div>

              <table className="ruler-table text-xs">
                <thead>
                  <tr className="bg-green-100">
                    <th className="py-1.5 px-2 text-left w-[40%]">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.itemNameColLabel}
                          onChange={(e) => handleLabelChange('itemNameColLabel', e.target.value)}
                          className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                        />
                      ) : (
                        sheet.labels.itemNameColLabel
                      )}
                    </th>
                    <th className="py-1.5 px-2 text-center w-[24%]">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.totalQtyColLabel}
                          onChange={(e) => handleLabelChange('totalQtyColLabel', e.target.value)}
                          className="w-full bg-white border border-slate-400 text-center font-extrabold outline-none"
                        />
                      ) : (
                        sheet.labels.totalQtyColLabel
                      )}
                    </th>
                    <th className="py-1.5 px-2 text-center w-[16%]">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.unitColLabel}
                          onChange={(e) => handleLabelChange('unitColLabel', e.target.value)}
                          className="w-full bg-white border border-slate-400 text-center font-extrabold outline-none"
                        />
                      ) : (
                        sheet.labels.unitColLabel
                      )}
                    </th>
                    <th className="py-1.5 px-2 text-center w-[20%]">LAGBE NA</th>
                  </tr>
                </thead>
                <tbody>
                  {totalItems.map((cfg, idx) => {
                    const entry = sheet.items[cfg.id];
                    const notNeeded = entry?.notNeeded ?? false;
                    const qty = entry?.totalQty ?? '';
                    const unit = entry?.unit || cfg.defaultUnit;
                    return (
                      <tr
                        key={cfg.id}
                        className={notNeeded ? 'opacity-50 bg-slate-100' : 'bg-white'}
                      >
                        <td className="px-2 py-1.5 font-extrabold">
                          <div className="flex items-center gap-1.5">
                            <span>{sizeItems.length + idx + 1}.</span>
                            {editMode ? (
                              <input
                                type="text"
                                value={cfg.name}
                                onChange={(e) => handleRenameItem(cfg.id, e.target.value)}
                                className="w-full bg-white border border-slate-400 px-1 py-0.5 font-extrabold outline-none"
                              />
                            ) : (
                              <span className={notNeeded ? 'line-through' : ''}>{cfg.name}</span>
                            )}
                          </div>
                        </td>
                        <td
                          className={`p-0 ${
                            notNeeded
                              ? 'bg-slate-100'
                              : qty.trim() === ''
                                ? 'bg-[#FEF9C3]'
                                : 'bg-white'
                          }`}
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={notNeeded}
                            value={notNeeded ? '' : qty}
                            onChange={(e) =>
                              handleTotalItemChange(cfg.id, 'totalQty', e.target.value)
                            }
                            placeholder={cfg.qtyLabel || 'Total Qty'}
                            className="w-full px-2 py-1.5 text-center font-mono-tabular font-bold bg-transparent outline-none"
                          />
                        </td>
                        <td className="p-0">
                          <input
                            type="text"
                            disabled={notNeeded}
                            value={unit}
                            onChange={(e) =>
                              handleTotalItemChange(cfg.id, 'unit', e.target.value)
                            }
                            className="w-full px-2 py-1.5 text-center font-bold bg-transparent outline-none"
                          />
                        </td>
                        <td className="px-2 py-1 text-center">
                          <label className="inline-flex items-center gap-1 cursor-pointer select-none text-[11px] font-bold">
                            <input
                              type="checkbox"
                              checked={notNeeded}
                              onChange={(e) =>
                                handleToggleNotNeeded(cfg.id, e.target.checked)
                              }
                              className="w-4 h-4 accent-red-600"
                            />
                            <span>LAGBE NA</span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary Box */}
            <div className="border-2 border-black bg-emerald-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
              <span>
                ACTIVE ITEMS: {activeItemsCount} / {sheet.itemConfigs.length}
              </span>
              <span className="font-mono-tabular text-sm text-green-900">
                GRAND TOTAL QTY: {formatNum(grandTotalQty)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Orange SAVE STORE ENTRY Button */}
      <div className="no-print fixed bottom-0 left-0 right-0 z-30 bg-white/95 border-t-2 border-slate-300 px-3 py-2.5 shadow-lg">
        <div className="max-w-3xl mx-auto">
          <button
            type="button"
            onClick={handleSaveEntry}
            disabled={saving}
            className="w-full min-h-[48px] bg-[#EA580C] hover:bg-orange-700 disabled:opacity-60 text-white text-sm sm:text-base font-extrabold rounded-xl shadow-md flex items-center justify-center gap-2 transition-colors"
          >
            <Save className="w-5 h-5" />
            {saving ? 'SAVING STORE ENTRY...' : 'SAVE STORE ENTRY'}
          </button>
        </div>
      </div>

      {/* Store List History Modal (No Incomplete text anywhere) */}
      {historyModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3">
          <div className="w-full max-w-2xl max-h-[88vh] bg-white border-2 border-green-700 rounded-xl shadow-xl flex flex-col overflow-hidden">
            <div className="bg-green-700 text-white px-4 py-3 flex items-center justify-between">
              <div className="font-extrabold text-sm flex items-center gap-2">
                <FolderOpen className="w-4 h-4" />
                STORE LIST HISTORY ({history.length})
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalOpen(false)}
                className="p-1 hover:bg-green-800 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Date বা STYLE দিয়ে খুঁজুন..."
                  className="w-full min-h-[40px] pl-9 pr-3 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none focus:border-green-700"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredHistory.length === 0 ? (
                <p className="text-center text-xs font-semibold text-slate-500 py-8">
                  কোনো সেভ করা Store List নেই।
                </p>
              ) : (
                filteredHistory.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 p-3 border border-slate-300 rounded-lg hover:border-green-600 bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSheet((prev) => hydrateRecordToSheet(rec, prev.zoom));
                        setEditMode(false);
                        setHistoryModalOpen(false);
                        showToast('Loaded from History');
                      }}
                      className="flex-1 text-left"
                    >
                      <div className="text-sm font-extrabold text-green-900">
                        {rec.header?.date || 'Today'} — STYLE: {rec.header?.style || rec.style || 'Untitled'}
                      </div>
                      <div className="text-xs font-semibold text-slate-600 mt-0.5">
                        Buyer: {rec.header?.buyer || '-'} · PO: {rec.header?.po || '-'} · Qty:{' '}
                        <span className="font-mono-tabular font-bold">
                          {formatNum(getStoreRecordTotalQty(rec))}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteRecord(rec.id);
                        if (sheet.activeRecordId === rec.id) {
                          setSheet((prev) => ({ ...prev, activeRecordId: '' }));
                        }
                      }}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center text-red-600 hover:bg-red-50 rounded-lg"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear / Delete Active Sheet Modal */}
      {confirmClearModal && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border-2 border-red-600 rounded-xl p-5 shadow-xl space-y-4">
            <h3 className="text-base font-extrabold text-red-700">
              বর্তমান Store Entry মুছে ফেলবেন?
            </h3>
            <p className="text-xs font-semibold text-slate-600">
              {sheet.activeRecordId
                ? 'এই সেভ করা Store List টি History থেকেও ডিলিট হবে এবং নতুন খালি ফর্ম খুলবে।'
                : 'বর্তমান সব লেখা মুছে গিয়ে নতুন খালি ফর্ম তৈরি হবে।'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearModal(false)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const idToDel = sheet.activeRecordId;
                  setConfirmClearModal(false);
                  if (idToDel) {
                    await onDeleteRecord(idToDel);
                  }
                  setSheet((prev) => createFreshStoreSheet(settings, prev.zoom));
                  setEditMode(false);
                  showToast('Store Entry cleared');
                }}
                className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
