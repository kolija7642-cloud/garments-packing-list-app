import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, TouchEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Edit3,
  FilePlus2,
  FolderOpen,
  History,
  Loader2,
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
  DEFAULT_PACKING_LABELS,
  getTodayIsoDate,
} from './types';
import type {
  PackingHeaderData,
  PackingListLabels,
  PackingTableRow,
  SavedPackingRecord,
  UserTemplateSettings,
} from './types';

const MIN_ZOOM = 50;
const MAX_ZOOM = 250;
const ZOOM_STEP = 10;
const DEFAULT_ROW_COUNT = 8;
const MAX_TABLE_ROWS = 30;

interface PackingSheetDraft {
  activeRecordId: string;
  createdAtMs: number;
  zoom: number;
  header: PackingHeaderData;
  sizes: string[];
  labels: PackingListLabels;
  rows1: PackingTableRow[];
  rows2: PackingTableRow[];
  photoDataUrl: string;
}

function formatNum(val: number): string {
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(2).replace(/\.?0+$/, '');
}

function formatDiffValue(diff: number): string {
  if (Math.abs(diff) < 1e-9) return '0';
  if (diff > 0) return `+${formatNum(diff)}`;
  return formatNum(diff);
}

function getDiffColorClass(diff: number): string {
  if (Math.abs(diff) < 1e-9) return 'text-black';
  if (diff < 0) return 'text-red-600';
  return 'text-green-700';
}

function parseNum(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function getRowSizeValue(row: PackingTableRow, sizeLabel: string, sizeIndex: number): string {
  const key = `sz_${sizeIndex}`;
  if (row[key] !== undefined) return row[key];
  if (row[sizeLabel] !== undefined) return row[sizeLabel];
  const lower = sizeLabel.toLowerCase();
  if (row[lower] !== undefined) return row[lower];
  return '';
}

function createEmptyPackingRow(sizes: string[]): PackingTableRow {
  const row: PackingTableRow = {
    gw: '',
    nw: '',
    ctnNo: '',
    ctn: '',
    total: '',
  };
  sizes.forEach((_, idx) => {
    row[`sz_${idx}`] = '';
  });
  return row;
}

function createFreshPackingDraft(
  settings: UserTemplateSettings,
  zoom = 100
): PackingSheetDraft {
  const sizes = [...settings.sizes];
  return {
    activeRecordId: '',
    createdAtMs: 0,
    zoom,
    header: {
      date: getTodayIsoDate(),
      buyer: '',
      style: '',
      po: '',
      colour: '',
      shipQty: '',
      ctnNo: '',
    },
    sizes,
    labels: { ...DEFAULT_PACKING_LABELS },
    rows1: Array.from({ length: DEFAULT_ROW_COUNT }, () => createEmptyPackingRow(sizes)),
    rows2: Array.from({ length: DEFAULT_ROW_COUNT }, () => createEmptyPackingRow(sizes)),
    photoDataUrl: '',
  };
}

function hydratePackingRecord(rec: SavedPackingRecord, zoom = 100): PackingSheetDraft {
  const sizes = rec.sizes?.length ? [...rec.sizes] : ['S', 'M', 'L', 'XL', 'XXL'];
  const normalizeRows = (list: PackingTableRow[] | undefined): PackingTableRow[] => {
    const out = (list ?? []).map((r) => {
      const next: PackingTableRow = {
        gw: String(r.gw ?? ''),
        nw: String(r.nw ?? ''),
        ctnNo: String(r.ctnNo ?? ''),
        ctn: String(r.ctn ?? ''),
        total: String(r.total ?? ''),
      };
      sizes.forEach((sz, idx) => {
        next[`sz_${idx}`] = getRowSizeValue(r, sz, idx);
      });
      return next;
    });
    while (out.length < DEFAULT_ROW_COUNT) out.push(createEmptyPackingRow(sizes));
    return out;
  };

  return {
    activeRecordId: rec.id,
    createdAtMs: rec.createdAtMs || rec.updatedAtMs || Date.now(),
    zoom,
    header: {
      date: rec.header?.date || getTodayIsoDate(),
      buyer: rec.header?.buyer ?? '',
      style: rec.header?.style ?? '',
      po: rec.header?.po ?? '',
      colour: rec.header?.colour ?? '',
      shipQty: rec.header?.shipQty ?? '',
      ctnNo: rec.header?.ctnNo ?? '',
    },
    sizes,
    labels: { ...DEFAULT_PACKING_LABELS, ...(rec.labels ?? {}) },
    rows1: normalizeRows(rec.rows1),
    rows2: normalizeRows(rec.rows2),
    photoDataUrl: rec.photoDataUrl ?? '',
  };
}

function computePacking1(rows: PackingTableRow[], sizes: string[]) {
  let runningEnd = 0;
  let totalGw = 0;
  let totalNw = 0;
  let totalCtn = 0;
  let totalQty = 0;
  const sizeTotals: number[] = sizes.map(() => 0);

  const computed: PackingTableRow[] = rows.map((row): PackingTableRow => {
    const gwNum = parseNum(row.gw);
    if (gwNum !== null) totalGw += gwNum;
    const nwNum = parseNum(row.nw);
    if (nwNum !== null) totalNw += nwNum;

    const ctnNum = parseNum(row.ctn);
    const hasValidCtn = ctnNum !== null && ctnNum > 0;
    let ctnNo = '';
    if (hasValidCtn) {
      const count = Math.floor(ctnNum);
      if (count > 0) {
        const start = runningEnd + 1;
        const end = start + count - 1;
        runningEnd = end;
        ctnNo = start === end ? `${start}` : `${start}-${end}`;
      }
      totalCtn += ctnNum;
    }

    let perCtnSizeSum = 0;
    let hasAnySize = false;
    sizes.forEach((sz, idx) => {
      const v = parseNum(getRowSizeValue(row, sz, idx));
      if (v !== null) {
        hasAnySize = true;
        perCtnSizeSum += v;
        if (hasValidCtn) {
          sizeTotals[idx] += ctnNum * v;
        }
      }
    });

    let rowTotalStr = '';
    if (hasValidCtn && hasAnySize) {
      const rowTotal = ctnNum * perCtnSizeSum;
      totalQty += rowTotal;
      rowTotalStr = formatNum(rowTotal);
    }

    return {
      ...row,
      ctnNo,
      total: rowTotalStr,
    };
  });

  return { computed, totalGw, totalNw, totalCtn, sizeTotals, totalQty };
}

function computePacking2(rows: PackingTableRow[], sizes: string[]) {
  let totalGw = 0;
  let totalNw = 0;
  let totalCtn = 0;
  let totalQty = 0;
  const sizeTotals: number[] = sizes.map(() => 0);

  for (const row of rows) {
    const gwNum = parseNum(row.gw);
    if (gwNum !== null) totalGw += gwNum;
    const nwNum = parseNum(row.nw);
    if (nwNum !== null) totalNw += nwNum;

    const ctnNum = parseNum(row.ctn);
    const hasValidCtn = ctnNum !== null && ctnNum > 0;
    if (hasValidCtn) totalCtn += ctnNum;

    let sizeSum = 0;
    let hasAnySize = false;
    sizes.forEach((sz, idx) => {
      const v = parseNum(getRowSizeValue(row, sz, idx));
      if (v !== null) {
        hasAnySize = true;
        sizeSum += v;
        sizeTotals[idx] += hasValidCtn ? ctnNum * v : v;
      }
    });

    const manualRowTotal = parseNum(row.total);
    if (manualRowTotal !== null) {
      totalQty += manualRowTotal;
    } else if (hasValidCtn && hasAnySize) {
      totalQty += ctnNum * sizeSum;
    } else if (hasAnySize) {
      totalQty += sizeSum;
    }
  }

  return { totalGw, totalNw, totalCtn, sizeTotals, totalQty };
}

const MAX_PHOTO_DIM = 800;
const MAX_PHOTO_BYTES = 150 * 1024;

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to encode compressed image'));
    reader.readAsDataURL(blob);
  });
}

async function decodeImageSource(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // fallback to HTMLImageElement
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not load photo'));
    };
    img.src = objectUrl;
  });
}

async function compressPhotoToWebp(file: File): Promise<string> {
  const source = await decodeImageSource(file);
  try {
    let targetW = source.width;
    let targetH = source.height;
    if (targetW > MAX_PHOTO_DIM || targetH > MAX_PHOTO_DIM) {
      const scale = MAX_PHOTO_DIM / Math.max(targetW, targetH);
      targetW = Math.max(1, Math.round(targetW * scale));
      targetH = Math.max(1, Math.round(targetH * scale));
    }

    const canvas = document.createElement('canvas');
    const drawAt = (w: number, h: number): boolean => {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      source.draw(ctx, w, h);
      return true;
    };

    if (!drawAt(targetW, targetH)) {
      throw new Error('Canvas unavailable for compression');
    }

    const qualities = [0.8, 0.68, 0.56, 0.44, 0.34, 0.25];
    let bestBlob: Blob | null = null;

    // First verify WebP support; fall back to JPEG only if browser lacks WebP encoding
    const probeBlob = await canvasToBlobAsync(canvas, 'image/webp', 0.8);
    const targetMime =
      probeBlob && probeBlob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

    if (probeBlob && probeBlob.type === targetMime && probeBlob.size < MAX_PHOTO_BYTES) {
      return blobToDataUrl(probeBlob);
    }
    if (probeBlob && probeBlob.type === targetMime) {
      bestBlob = probeBlob;
    }

    for (let dimRound = 0; dimRound < 4; dimRound++) {
      if (dimRound > 0) {
        targetW = Math.max(160, Math.round(targetW * 0.78));
        targetH = Math.max(160, Math.round(targetH * 0.78));
        if (!drawAt(targetW, targetH)) break;
      }

      for (const q of qualities) {
        if (dimRound === 0 && targetMime === 'image/webp' && q === 0.8) continue;
        const blob = await canvasToBlobAsync(canvas, targetMime, q);
        if (!blob) continue;
        bestBlob = blob;
        if (blob.size < MAX_PHOTO_BYTES) {
          return blobToDataUrl(blob);
        }
      }
    }

    if (bestBlob) {
      return blobToDataUrl(bestBlob);
    }
    return canvas.toDataURL(targetMime, 0.4);
  } finally {
    source.cleanup();
  }
}

export default function PackingListPage({
  userId,
  authToken: _authToken,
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
  authToken: string | null;
  settings: UserTemplateSettings;
  history: SavedPackingRecord[];
  recordToOpen: SavedPackingRecord | null;
  onClearRecordToOpen: () => void;
  onSaveRecord: (record: SavedPackingRecord) => Promise<SavedPackingRecord>;
  onDeleteRecord: (id: string) => Promise<void>;
  onOpenSettings?: () => void;
  onBackHome: () => void;
}) {
  const draftKey = `gsw_packing_draft_v6_${userId}`;

  const [sheet, setSheet] = useState<PackingSheetDraft>(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PackingSheetDraft;
        if (parsed && Array.isArray(parsed.rows1) && Array.isArray(parsed.rows2)) {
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
    return createFreshPackingDraft(settings);
  });

  const [editMode, setEditMode] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewBlobUrlRef = useRef<string | null>(null);
  const captureSeqRef = useRef<number>(0);
  const pendingCompressionRef = useRef<Promise<string> | null>(null);
  const pinchStateRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  const clearInstantPreview = () => {
    captureSeqRef.current += 1;
    pendingCompressionRef.current = null;
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = null;
    }
    setPreviewPhotoUrl(null);
  };

  useEffect(() => {
    return () => {
      if (previewBlobUrlRef.current) {
        URL.revokeObjectURL(previewBlobUrlRef.current);
        previewBlobUrlRef.current = null;
      }
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  useEffect(() => {
    if (recordToOpen) {
      clearInstantPreview();
      setSheet((prev) => hydratePackingRecord(recordToOpen, prev.zoom));
      setEditMode(false);
      onClearRecordToOpen();
      showToast(`Loaded: ${recordToOpen.header?.style || recordToOpen.fileName}`);
    }
  }, [recordToOpen, onClearRecordToOpen]);

  // Auto-save working draft locally on every keystroke
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(sheet));
    } catch {
      // ignore storage errors
    }
  }, [sheet, draftKey]);

  const p1 = useMemo(() => computePacking1(sheet.rows1, sheet.sizes), [sheet.rows1, sheet.sizes]);
  const p2 = useMemo(() => computePacking2(sheet.rows2, sheet.sizes), [sheet.rows2, sheet.sizes]);

  const totalDiffQty = p2.totalQty - p1.totalQty;

  const handleNewPackingList = () => {
    clearInstantPreview();
    setSheet((prev) => createFreshPackingDraft(settings, prev.zoom));
    setEditMode(false);
    showToast('নতুন Packing List খোলা হয়েছে');
  };

  const handleHeaderChange = (field: keyof PackingHeaderData, value: string) => {
    setSheet((prev) => ({
      ...prev,
      header: { ...prev.header, [field]: value },
    }));
  };

  const handleLabelChange = (field: keyof PackingListLabels, value: string) => {
    setSheet((prev) => ({
      ...prev,
      labels: { ...prev.labels, [field]: value },
    }));
  };

  const handleRenameSize = (sizeIdx: number, value: string) => {
    setSheet((prev) => ({
      ...prev,
      sizes: prev.sizes.map((s, idx) => (idx === sizeIdx ? value : s)),
    }));
  };

  const handleRowCellChange = (
    table: 1 | 2,
    rowIdx: number,
    key: string,
    value: string
  ) => {
    setSheet((prev) => {
      const targetKey = table === 1 ? 'rows1' : 'rows2';
      const nextRows = prev[targetKey].map((r, idx) =>
        idx === rowIdx ? { ...r, [key]: value } : r
      );
      return {
        ...prev,
        [targetKey]: nextRows,
      };
    });
  };

  const handleAddRow = (table: 1 | 2) => {
    setSheet((prev) => {
      const targetKey = table === 1 ? 'rows1' : 'rows2';
      if (prev[targetKey].length >= MAX_TABLE_ROWS) return prev;
      return {
        ...prev,
        [targetKey]: [...prev[targetKey], createEmptyPackingRow(prev.sizes)],
      };
    });
  };

  const handleRemoveRow = (table: 1 | 2) => {
    setSheet((prev) => {
      const targetKey = table === 1 ? 'rows1' : 'rows2';
      if (prev[targetKey].length <= 1) return prev;
      return {
        ...prev,
        [targetKey]: prev[targetKey].slice(0, -1),
      };
    });
  };

  const handleCameraCapture = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    // 1. Instant preview on screen immediately (< 5ms, no waiting for upload/compression)
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = null;
    }
    const instantUrl = URL.createObjectURL(file);
    previewBlobUrlRef.current = instantUrl;
    setPreviewPhotoUrl(instantUrl);

    const seq = ++captureSeqRef.current;

    // 2. Compress on device to max 800px, <150KB, WebP format
    const compressionPromise = compressPhotoToWebp(file)
      .then((webpDataUrl) => {
        if (captureSeqRef.current === seq) {
          setSheet((prev) => ({
            ...prev,
            photoDataUrl: webpDataUrl,
          }));
          setPreviewPhotoUrl(null);
          if (previewBlobUrlRef.current === instantUrl) {
            URL.revokeObjectURL(instantUrl);
            previewBlobUrlRef.current = null;
          }
          pendingCompressionRef.current = null;
        }
        return webpDataUrl;
      })
      .catch(() => {
        if (captureSeqRef.current === seq) {
          pendingCompressionRef.current = null;
        }
        return '';
      });

    pendingCompressionRef.current = compressionPromise;
  };

  const handleRemovePhoto = () => {
    clearInstantPreview();
    setSheet((prev) => ({
      ...prev,
      photoDataUrl: '',
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let resolvedPhoto = sheet.photoDataUrl || '';
      if (pendingCompressionRef.current) {
        const compressed = await pendingCompressionRef.current;
        if (compressed) {
          resolvedPhoto = compressed;
        }
      }

      const now = Date.now();
      // Duplicate prevention rule: keep existing activeRecordId so re-save updates in place
      const recordId =
        sheet.activeRecordId ||
        `pk_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const cleanDate = sheet.header.date || getTodayIsoDate();
      const styleStr = sheet.header.style.trim();
      const buyerStr = sheet.header.buyer.trim();
      const poStr = sheet.header.po.trim();
      const fileName =
        [cleanDate, styleStr && `Style: ${styleStr}`, buyerStr, poStr && `PO: ${poStr}`]
          .filter(Boolean)
          .join(' · ') || 'Packing List';

      const record: SavedPackingRecord = {
        id: recordId,
        ownerId: userId,
        fileName,
        header: {
          ...sheet.header,
          date: cleanDate,
        },
        sizes: sheet.sizes.map((s) => s.trim() || 'SIZE'),
        labels: { ...sheet.labels },
        rows1: p1.computed,
        rows2: sheet.rows2,
        totalQty1: p1.totalQty,
        totalQty2: p2.totalQty,
        totalDiff: totalDiffQty,
        ...(resolvedPhoto ? { photoDataUrl: resolvedPhoto } : {}),
        createdAtMs: sheet.createdAtMs || now,
        updatedAtMs: now,
      };

      const saved = await onSaveRecord(record);
      setSheet((prev) => ({
        ...prev,
        activeRecordId: saved.id,
        createdAtMs: saved.createdAtMs || now,
        photoDataUrl: saved.photoDataUrl ?? resolvedPhoto,
      }));
      // After SAVE, lock Edit mode again
      setEditMode(false);
      showToast('Packing List সেভ হয়েছে (লক করা হয়েছে)');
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
        rec.header?.buyer,
        rec.header?.po,
        rec.fileName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [history, historySearch]);

  const zoomScale = sheet.zoom / 100;
  const displayedPhoto = previewPhotoUrl || sheet.photoDataUrl || '';

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 pb-20">
      {/* Hidden Camera Input */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleCameraCapture}
      />

      {/* Top Header Bar */}
      <header className="no-print sticky top-0 z-30 bg-green-700 text-white border-b-2 border-green-900 px-2 sm:px-4 py-2 shadow-sm">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* Left: Back + Title + + New Packing List + EDIT */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1 text-xs font-extrabold bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>

            <span className="text-xs sm:text-sm font-extrabold tracking-wide px-1">
              PACKING LIST
            </span>

            <button
              type="button"
              onClick={handleNewPackingList}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 border border-emerald-300 rounded-lg"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              + New Packing List
            </button>

            <button
              type="button"
              onClick={() => setEditMode((prev) => !prev)}
              className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1 text-xs font-extrabold rounded-lg border ${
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
                className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1 text-xs font-extrabold bg-green-800 hover:bg-green-900 text-white border border-green-500 rounded-lg"
                title="Setting Edit (Size / Item / Unit)"
              >
                <Settings className="w-3.5 h-3.5" />
                Setting
              </button>
            )}
          </div>

          {/* Right: 5 Action Icons + Zoom */}
          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center bg-green-900 border border-green-500 rounded-lg overflow-hidden mr-1">
              <button
                type="button"
                onClick={() => handleZoomStep(-ZOOM_STEP)}
                className="min-w-[32px] min-h-[36px] flex items-center justify-center hover:bg-green-800"
                title="Zoom Out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11px] font-mono-tabular font-bold">
                {sheet.zoom}%
              </span>
              <button
                type="button"
                onClick={() => handleZoomStep(ZOOM_STEP)}
                className="min-w-[32px] min-h-[36px] flex items-center justify-center hover:bg-green-800"
                title="Zoom In"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 1. History Icon */}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg relative"
              title="History"
            >
              <History className="w-4 h-4" />
              {history.length > 0 && (
                <span className="absolute -top-1 -right-1 bg-amber-400 text-slate-950 text-[9px] font-extrabold px-1 rounded-full">
                  {history.length}
                </span>
              )}
            </button>

            {/* 2. Camera Icon (Instant Camera Capture) */}
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
              title="Take Photo"
            >
              <Camera className="w-4 h-4" />
            </button>

            {/* 3. Printer Icon */}
            <button
              type="button"
              onClick={() => window.print()}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
              title="Print / PDF"
            >
              <Printer className="w-4 h-4" />
            </button>

            {/* 4. Trash Icon (Red) */}
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-red-600 hover:bg-red-700 border border-red-400 rounded-lg text-white"
              title="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            {/* 5. Save Icon (Green) */}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-emerald-500 hover:bg-emerald-400 border border-emerald-200 rounded-lg text-slate-950"
              title="Save"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {editMode && (
        <div className="no-print max-w-5xl mx-auto px-3 pt-2.5">
          <div className="bg-amber-100 border-2 border-amber-500 rounded-lg px-3 py-2 text-xs font-extrabold text-amber-950">
            ✏️ EDIT MODE ON — আপনি এখন সব শিরোনাম, হেডার নাম, সাইজ নাম ও সংখ্যা এডিট করতে পারবেন। SAVE করলে আবার লক হয়ে যাবে।
          </div>
        </div>
      )}

      {toast && (
        <div className="no-print fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg text-xs font-bold shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* A4 Zoomable Sheet */}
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
            className="a4-sheet border border-slate-400 shadow-md space-y-3"
            style={{
              transform: `scale(${zoomScale})`,
              transformOrigin: 'top left',
            }}
          >
            {/* Title */}
            <div className="bg-green-700 text-white border border-black px-3 py-2 flex items-center justify-between">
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
              <span className="text-[11px] font-bold font-mono-tabular">
                DATE: {sheet.header.date}
              </span>
            </div>

            {/* Header Info Fields: DATE, BUYER, STYLE, PO, COLOUR, SHIP QTY, CTN NO */}
            <table className="ruler-table text-xs">
              <tbody>
                <tr>
                  <td className="bg-green-100 font-extrabold px-2 py-1 w-[14%]">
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
                  <td className={`p-0 w-[36%] ${sheet.header.date.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.date}
                      onChange={(e) => handleHeaderChange('date', e.target.value)}
                      className="w-full px-2 py-1.5 font-mono-tabular font-bold bg-transparent outline-none"
                    />
                  </td>
                  <td className="bg-green-100 font-extrabold px-2 py-1 w-[14%]">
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
                  <td className={`p-0 w-[36%] ${sheet.header.buyer.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.buyer}
                      onChange={(e) => handleHeaderChange('buyer', e.target.value)}
                      placeholder="Buyer Name"
                      className="w-full px-2 py-1.5 font-bold bg-transparent outline-none"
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
                      className="w-full px-2 py-1.5 font-bold bg-transparent outline-none"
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
                      className="w-full px-2 py-1.5 font-mono-tabular font-bold bg-transparent outline-none"
                    />
                  </td>
                </tr>

                <tr>
                  <td className="bg-green-100 font-extrabold px-2 py-1">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.colourLabel}
                        onChange={(e) => handleLabelChange('colourLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.colourLabel
                    )}
                  </td>
                  <td className={`p-0 ${sheet.header.colour.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      value={sheet.header.colour}
                      onChange={(e) => handleHeaderChange('colour', e.target.value)}
                      placeholder="Colour"
                      className="w-full px-2 py-1.5 font-bold bg-transparent outline-none"
                    />
                  </td>
                  <td className="bg-green-100 font-extrabold px-2 py-1">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.shipQtyLabel}
                        onChange={(e) => handleLabelChange('shipQtyLabel', e.target.value)}
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.shipQtyLabel
                    )}
                  </td>
                  <td className={`p-0 ${sheet.header.shipQty.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={sheet.header.shipQty}
                      onChange={(e) => handleHeaderChange('shipQty', e.target.value)}
                      placeholder="Ship Qty"
                      className="w-full px-2 py-1.5 font-mono-tabular font-bold bg-transparent outline-none"
                    />
                  </td>
                </tr>

                <tr>
                  <td className="bg-green-100 font-extrabold px-2 py-1">
                    {editMode ? (
                      <input
                        type="text"
                        value={sheet.labels.ctnNoHeaderLabel}
                        onChange={(e) =>
                          handleLabelChange('ctnNoHeaderLabel', e.target.value)
                        }
                        className="w-full bg-white border border-slate-400 px-1 font-extrabold outline-none"
                      />
                    ) : (
                      sheet.labels.ctnNoHeaderLabel
                    )}
                  </td>
                  <td
                    colSpan={3}
                    className={`p-0 ${sheet.header.ctnNo.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}
                  >
                    <input
                      type="text"
                      value={sheet.header.ctnNo}
                      onChange={(e) => handleHeaderChange('ctnNo', e.target.value)}
                      placeholder="CTN NO Range / Note"
                      className="w-full px-2 py-1.5 font-mono-tabular font-bold bg-transparent outline-none"
                    />
                  </td>
                </tr>
              </tbody>
            </table>

            {/* TABLE 1: PACKING-1 (ALL AUTO) */}
            <div className="print-item-block">
              <div className="bg-green-700 text-white border border-black px-2.5 py-1 flex items-center justify-between text-xs font-extrabold">
                {editMode ? (
                  <input
                    type="text"
                    value={sheet.labels.table1Title}
                    onChange={(e) => handleLabelChange('table1Title', e.target.value)}
                    className="bg-white text-black px-1.5 py-0.5 rounded outline-none w-64"
                  />
                ) : (
                  <span>{sheet.labels.table1Title}</span>
                )}
                <div className="no-print flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAddRow(1)}
                    className="px-2 py-0.5 bg-green-900 hover:bg-green-800 border border-green-400 rounded text-[10px]"
                  >
                    + Row
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(1)}
                    className="px-2 py-0.5 bg-green-900 hover:bg-green-800 border border-green-400 rounded text-[10px]"
                  >
                    - Row
                  </button>
                </div>
              </div>

              <table className="ruler-table text-[11px]">
                <thead>
                  <tr className="bg-green-100">
                    <th className="py-1 px-0.5 w-[8%]">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.gwHeaderLabel}
                          onChange={(e) => handleLabelChange('gwHeaderLabel', e.target.value)}
                          className="w-full bg-white text-center border border-slate-400 outline-none"
                        />
                      ) : (
                        sheet.labels.gwHeaderLabel
                      )}
                    </th>
                    <th className="py-1 px-0.5 w-[8%]">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.nwHeaderLabel}
                          onChange={(e) => handleLabelChange('nwHeaderLabel', e.target.value)}
                          className="w-full bg-white text-center border border-slate-400 outline-none"
                        />
                      ) : (
                        sheet.labels.nwHeaderLabel
                      )}
                    </th>
                    <th className="py-1 px-0.5 w-[12%]">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.ctnNoColLabel}
                          onChange={(e) => handleLabelChange('ctnNoColLabel', e.target.value)}
                          className="w-full bg-white text-center border border-slate-400 outline-none"
                        />
                      ) : (
                        sheet.labels.ctnNoColLabel
                      )}
                    </th>
                    <th className="py-1 px-0.5 w-[9%]">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.ctnColLabel}
                          onChange={(e) => handleLabelChange('ctnColLabel', e.target.value)}
                          className="w-full bg-white text-center border border-slate-400 outline-none"
                        />
                      ) : (
                        sheet.labels.ctnColLabel
                      )}
                    </th>
                    {sheet.sizes.map((sz, szIdx) => (
                      <th key={`p1-sz-${szIdx}`} className="py-1 px-0.5">
                        {editMode ? (
                          <input
                            type="text"
                            value={sz}
                            onChange={(e) => handleRenameSize(szIdx, e.target.value)}
                            className="w-full bg-white text-center border border-slate-400 outline-none"
                          />
                        ) : (
                          sz
                        )}
                      </th>
                    ))}
                    <th className="py-1 px-0.5 w-[12%] bg-emerald-50">
                      {editMode ? (
                        <input
                          type="text"
                          value={sheet.labels.totalColLabel}
                          onChange={(e) => handleLabelChange('totalColLabel', e.target.value)}
                          className="w-full bg-white text-center border border-slate-400 outline-none"
                        />
                      ) : (
                        sheet.labels.totalColLabel
                      )}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {p1.computed.map((row, rIdx) => (
                    <tr key={`p1-r-${rIdx}`}>
                      <td className={`p-0 ${(row.gw ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.gw ?? ''}
                          onChange={(e) => handleRowCellChange(1, rIdx, 'gw', e.target.value)}
                          className="w-full py-1 px-0.5 text-center font-mono-tabular bg-transparent outline-none"
                        />
                      </td>
                      <td className={`p-0 ${(row.nw ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.nw ?? ''}
                          onChange={(e) => handleRowCellChange(1, rIdx, 'nw', e.target.value)}
                          className="w-full py-1 px-0.5 text-center font-mono-tabular bg-transparent outline-none"
                        />
                      </td>
                      {/* CTN NO (AUTO READ-ONLY) */}
                      <td className="py-1 px-0.5 text-center font-mono-tabular font-bold bg-slate-100">
                        {row.ctnNo}
                      </td>
                      <td className={`p-0 ${(row.ctn ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={row.ctn ?? ''}
                          onChange={(e) => handleRowCellChange(1, rIdx, 'ctn', e.target.value)}
                          className="w-full py-1 px-0.5 text-center font-mono-tabular font-bold bg-transparent outline-none"
                        />
                      </td>
                      {sheet.sizes.map((sz, szIdx) => {
                        const val = getRowSizeValue(row, sz, szIdx);
                        return (
                          <td
                            key={`p1-r-${rIdx}-c-${szIdx}`}
                            className={`p-0 ${val.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}
                          >
                            <input
                              type="text"
                              inputMode="numeric"
                              value={val}
                              onChange={(e) =>
                                handleRowCellChange(1, rIdx, `sz_${szIdx}`, e.target.value)
                              }
                              className="w-full py-1 px-0.5 text-center font-mono-tabular font-semibold bg-transparent outline-none"
                            />
                          </td>
                        );
                      })}
                      {/* TOTAL (AUTO READ-ONLY) */}
                      <td className="py-1 px-0.5 text-center font-mono-tabular font-extrabold bg-emerald-50">
                        {row.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-green-100 font-extrabold">
                    <td className="py-1 px-0.5 text-center font-mono-tabular">
                      {p1.totalGw > 0 ? formatNum(p1.totalGw) : ''}
                    </td>
                    <td className="py-1 px-0.5 text-center font-mono-tabular">
                      {p1.totalNw > 0 ? formatNum(p1.totalNw) : ''}
                    </td>
                    <td className="py-1 px-1 text-center">TOTAL</td>
                    <td className="py-1 px-0.5 text-center font-mono-tabular">
                      {p1.totalCtn > 0 ? formatNum(p1.totalCtn) : '0'}
                    </td>
                    {p1.sizeTotals.map((t, idx) => (
                      <td key={`p1-tot-${idx}`} className="py-1 px-0.5 text-center font-mono-tabular">
                        {t > 0 ? formatNum(t) : '0'}
                      </td>
                    ))}
                    <td className="py-1 px-0.5 text-center font-mono-tabular text-green-900 bg-emerald-200">
                      {formatNum(p1.totalQty)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* TABLE 2: PACKING-2 (MANUAL) */}
            <div className="print-item-block">
              <div className="bg-green-700 text-white border border-black px-2.5 py-1 flex items-center justify-between text-xs font-extrabold">
                {editMode ? (
                  <input
                    type="text"
                    value={sheet.labels.table2Title}
                    onChange={(e) => handleLabelChange('table2Title', e.target.value)}
                    className="bg-white text-black px-1.5 py-0.5 rounded outline-none w-64"
                  />
                ) : (
                  <span>{sheet.labels.table2Title}</span>
                )}
                <div className="no-print flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAddRow(2)}
                    className="px-2 py-0.5 bg-green-900 hover:bg-green-800 border border-green-400 rounded text-[10px]"
                  >
                    + Row
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(2)}
                    className="px-2 py-0.5 bg-green-900 hover:bg-green-800 border border-green-400 rounded text-[10px]"
                  >
                    - Row
                  </button>
                </div>
              </div>

              <table className="ruler-table text-[11px]">
                <thead>
                  <tr className="bg-green-100">
                    <th className="py-1 px-0.5 w-[8%]">{sheet.labels.gwHeaderLabel}</th>
                    <th className="py-1 px-0.5 w-[8%]">{sheet.labels.nwHeaderLabel}</th>
                    <th className="py-1 px-0.5 w-[12%]">{sheet.labels.ctnNoColLabel}</th>
                    <th className="py-1 px-0.5 w-[9%]">{sheet.labels.ctnColLabel}</th>
                    {sheet.sizes.map((sz, szIdx) => (
                      <th key={`p2-sz-${szIdx}`} className="py-1 px-0.5">
                        {sz}
                      </th>
                    ))}
                    <th className="py-1 px-0.5 w-[12%] bg-emerald-50">
                      {sheet.labels.totalColLabel}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows2.map((row, rIdx) => (
                    <tr key={`p2-r-${rIdx}`}>
                      <td className={`p-0 ${(row.gw ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.gw ?? ''}
                          onChange={(e) => handleRowCellChange(2, rIdx, 'gw', e.target.value)}
                          className="w-full py-1 px-0.5 text-center font-mono-tabular bg-transparent outline-none"
                        />
                      </td>
                      <td className={`p-0 ${(row.nw ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.nw ?? ''}
                          onChange={(e) => handleRowCellChange(2, rIdx, 'nw', e.target.value)}
                          className="w-full py-1 px-0.5 text-center font-mono-tabular bg-transparent outline-none"
                        />
                      </td>
                      {/* CTN NO (MANUAL EDITABLE) */}
                      <td className={`p-0 ${(row.ctnNo ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                        <input
                          type="text"
                          value={row.ctnNo ?? ''}
                          onChange={(e) => handleRowCellChange(2, rIdx, 'ctnNo', e.target.value)}
                          placeholder="1-10"
                          className="w-full py-1 px-0.5 text-center font-mono-tabular font-bold bg-transparent outline-none"
                        />
                      </td>
                      <td className={`p-0 ${(row.ctn ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={row.ctn ?? ''}
                          onChange={(e) => handleRowCellChange(2, rIdx, 'ctn', e.target.value)}
                          className="w-full py-1 px-0.5 text-center font-mono-tabular font-bold bg-transparent outline-none"
                        />
                      </td>
                      {sheet.sizes.map((sz, szIdx) => {
                        const val = getRowSizeValue(row, sz, szIdx);
                        return (
                          <td
                            key={`p2-r-${rIdx}-c-${szIdx}`}
                            className={`p-0 ${val.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'}`}
                          >
                            <input
                              type="text"
                              inputMode="numeric"
                              value={val}
                              onChange={(e) =>
                                handleRowCellChange(2, rIdx, `sz_${szIdx}`, e.target.value)
                              }
                              className="w-full py-1 px-0.5 text-center font-mono-tabular font-semibold bg-transparent outline-none"
                            />
                          </td>
                        );
                      })}
                      {/* TOTAL (MANUAL EDITABLE) */}
                      <td className={`p-0 ${(row.total ?? '').trim() === '' ? 'bg-[#FEF9C3]' : 'bg-emerald-50'}`}>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={row.total ?? ''}
                          onChange={(e) => handleRowCellChange(2, rIdx, 'total', e.target.value)}
                          className="w-full py-1 px-0.5 text-center font-mono-tabular font-extrabold bg-transparent outline-none"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-green-100 font-extrabold">
                    <td className="py-1 px-0.5 text-center font-mono-tabular">
                      {p2.totalGw > 0 ? formatNum(p2.totalGw) : ''}
                    </td>
                    <td className="py-1 px-0.5 text-center font-mono-tabular">
                      {p2.totalNw > 0 ? formatNum(p2.totalNw) : ''}
                    </td>
                    <td className="py-1 px-1 text-center">TOTAL</td>
                    <td className="py-1 px-0.5 text-center font-mono-tabular">
                      {p2.totalCtn > 0 ? formatNum(p2.totalCtn) : '0'}
                    </td>
                    {p2.sizeTotals.map((t, idx) => (
                      <td key={`p2-tot-${idx}`} className="py-1 px-0.5 text-center font-mono-tabular">
                        {t > 0 ? formatNum(t) : '0'}
                      </td>
                    ))}
                    <td className="py-1 px-0.5 text-center font-mono-tabular text-green-900 bg-emerald-200">
                      {formatNum(p2.totalQty)}
                    </td>
                  </tr>
                  <tr className="bg-white font-extrabold">
                    <td className="py-1 px-0.5 text-center font-mono-tabular"></td>
                    <td className="py-1 px-0.5 text-center font-mono-tabular"></td>
                    <td className="py-1 px-1 text-center text-black">TOTAL -</td>
                    <td
                      className={`py-1 px-0.5 text-center font-mono-tabular ${getDiffColorClass(
                        p2.totalCtn - p1.totalCtn
                      )}`}
                    >
                      {formatDiffValue(p2.totalCtn - p1.totalCtn)}
                    </td>
                    {sheet.sizes.map((_, idx) => {
                      const sizeDiff = p2.sizeTotals[idx] - p1.sizeTotals[idx];
                      return (
                        <td
                          key={`p2-diff-${idx}`}
                          className={`py-1 px-0.5 text-center font-mono-tabular ${getDiffColorClass(
                            sizeDiff
                          )}`}
                        >
                          {formatDiffValue(sizeDiff)}
                        </td>
                      );
                    })}
                    <td
                      className={`py-1 px-0.5 text-center font-mono-tabular bg-slate-50 ${getDiffColorClass(
                        p2.totalQty - p1.totalQty
                      )}`}
                    >
                      {formatDiffValue(p2.totalQty - p1.totalQty)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Captured Photo Preview (Below PACKING-2, Above SAVE PACKING LIST) */}
            {displayedPhoto && (
              <div className="print-item-block pt-2 flex justify-center">
                <div className="relative inline-block max-w-full border border-slate-300 bg-white p-1 rounded">
                  <img
                    src={displayedPhoto}
                    alt="Packing List Photo"
                    className="max-h-[95mm] w-auto max-w-full object-contain block"
                  />
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="no-print absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow"
                    title="Remove Photo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Orange SAVE Button */}
      <div className="no-print fixed bottom-0 left-0 right-0 z-30 bg-white/95 border-t-2 border-slate-300 px-3 py-2.5 shadow-lg">
        <div className="max-w-3xl mx-auto">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full min-h-[48px] bg-[#EA580C] hover:bg-orange-700 disabled:opacity-60 text-white text-sm sm:text-base font-extrabold rounded-xl shadow-md flex items-center justify-center gap-2 transition-colors"
          >
            <Save className="w-5 h-5" />
            {saving ? 'SAVING PACKING LIST...' : 'SAVE PACKING LIST'}
          </button>
        </div>
      </div>

      {/* Packing List History Modal (No Incomplete text anywhere) */}
      {historyOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3">
          <div className="w-full max-w-2xl max-h-[88vh] bg-white border-2 border-green-700 rounded-xl shadow-xl flex flex-col overflow-hidden">
            <div className="bg-green-700 text-white px-4 py-3 flex items-center justify-between">
              <div className="font-extrabold text-sm flex items-center gap-2">
                <FolderOpen className="w-4 h-4" />
                PACKING LIST HISTORY ({history.length})
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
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
                  কোনো সেভ করা Packing List নেই।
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
                        clearInstantPreview();
                        setSheet((prev) => hydratePackingRecord(rec, prev.zoom));
                        setEditMode(false);
                        setHistoryOpen(false);
                        showToast('Loaded from History');
                      }}
                      className="flex-1 text-left"
                    >
                      <div className="text-sm font-extrabold text-green-900">
                        {rec.header?.date || 'Today'} — STYLE: {rec.header?.style || 'Untitled'}
                      </div>
                      <div className="text-xs font-semibold text-slate-600 mt-0.5">
                        Buyer: {rec.header?.buyer || '-'} · PO: {rec.header?.po || '-'} · P1:{' '}
                        <span className="font-mono-tabular font-bold">
                          {formatNum(rec.totalQty1 ?? 0)}
                        </span>{' '}
                        · P2:{' '}
                        <span className="font-mono-tabular font-bold">
                          {formatNum(rec.totalQty2 ?? 0)}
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

      {/* Confirm Delete Modal */}
      {confirmDeleteOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border-2 border-red-600 rounded-xl p-5 shadow-xl space-y-4">
            <h3 className="text-base font-extrabold text-red-700">
              বর্তমান Packing List মুছে ফেলবেন?
            </h3>
            <p className="text-xs font-semibold text-slate-600">
              {sheet.activeRecordId
                ? 'এই সেভ করা Packing List টি History থেকেও ডিলিট হবে এবং নতুন ফর্ম তৈরি হবে।'
                : 'বর্তমান সব লেখা মুছে গিয়ে নতুন খালি ফর্ম তৈরি হবে।'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const idToDel = sheet.activeRecordId;
                  setConfirmDeleteOpen(false);
                  if (idToDel) {
                    await onDeleteRecord(idToDel);
                  }
                  clearInstantPreview();
                  setSheet((prev) => createFreshPackingDraft(settings, prev.zoom));
                  setEditMode(false);
                  showToast('Packing List deleted');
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
