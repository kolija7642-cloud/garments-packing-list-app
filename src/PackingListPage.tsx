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
  ImagePlus,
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
import { apiParsePackingList } from './api';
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
  p1Sizes?: string[];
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

function sanitizeCleanDecimal(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const cleaned = String(raw)
    .trim()
    .replace(/,/g, '')
    .replace(/\s*(?:kgs?|lbs?|g)\s*$/i, '')
    .trim();
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return '';
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? formatNum(n) : '';
}

function sanitizeCleanCtn(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const cleaned = String(raw)
    .trim()
    .replace(/,/g, '')
    .replace(/\s*(?:ctns?|cartons?|box(?:es)?)\s*$/i, '')
    .trim();
  if (!cleaned || !/^\d+$/.test(cleaned)) return '';
  const n = Number(cleaned);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? String(n) : '';
}

function sanitizeCleanQty(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const cleaned = String(raw)
    .trim()
    .replace(/,/g, '')
    .replace(/\s*(?:pcs?|pieces?|prs?|sets?|dz)\s*$/i, '')
    .trim();
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return '';
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? formatNum(n) : '';
}

function normalizeSizeToken(label: string): string {
  const up = label
    .trim()
    .toUpperCase()
    .replace(/^(?:SIZE|SZ)[:.\-\s]*/i, '')
    .replace(/\s+/g, '');
  if (up === 'XSMALL' || up === 'X-SMALL') return 'XS';
  if (up === 'SMALL') return 'S';
  if (up === 'MEDIUM' || up === 'MED') return 'M';
  if (up === 'LARGE') return 'L';
  if (up === 'XLARGE' || up === 'X-LARGE') return 'XL';
  if (up === '2XL' || up === '2X' || up === 'XXLARGE' || up === 'XX-LARGE') return 'XXL';
  if (up === '3XL' || up === '3X' || up === 'XXXLARGE' || up === 'XXX-LARGE') return 'XXXL';
  return up;
}

function sanitizeHeaderText(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const cleaned = String(raw).trim();
  if (!cleaned) return '';
  if (/^(n\/a|na|null|undefined|none|-+|\?+)$/i.test(cleaned)) return '';
  return cleaned;
}

function sanitizeHeaderShipQty(raw: unknown): string {
  const text = sanitizeHeaderText(raw);
  if (!text) return '';
  const match = text.match(/^([\d,]+(?:\.\d+)?)\s*(?:pcs|pc|pieces)?$/i);
  if (!match) return '';
  const num = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? formatNum(num) : '';
}

function sanitizeHeaderDate(raw: unknown): string {
  const text = sanitizeHeaderText(raw);
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const slashMatch = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;
    if (year >= 2000 && year <= 2099) {
      let month = second;
      let day = first;
      if (second > 12 && first <= 12) {
        month = first;
        day = second;
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }
  }
  return text;
}

function parseCtnRangeBounds(
  rawCtnNo: unknown
): { start: number; end: number; count: number; normalized: string } | null {
  const text = sanitizeHeaderText(rawCtnNo)
    .replace(/^(?:CASE|CTN|CARTON|BOX)\s*(?:NO\.?|#)?\s*[:.\-]?\s*/i, '')
    .replace(/^#\s*/, '')
    .trim();
  if (!text) return null;
  const singleMatch = text.match(/^(\d+)$/);
  if (singleMatch) {
    const n = Number(singleMatch[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 100000) {
      return { start: n, end: n, count: 1, normalized: String(n) };
    }
    return null;
  }
  const match = text.match(/^(\d+)\s*(?:[-–—~]|to)\s*(\d+)$/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) {
    return null;
  }
  const count = end - start + 1;
  if (count < 1 || count > 100000) return null;
  return {
    start,
    end,
    count,
    normalized: start === end ? `${start}` : `${start}-${end}`,
  };
}

function deriveCtnFromRange(rawCtnNo: unknown): string {
  const bounds = parseCtnRangeBounds(rawCtnNo);
  return bounds ? String(bounds.count) : '';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.split(',')[1] ?? '';
      if (!base64) {
        reject(new Error('Could not read file contents.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
    reader.readAsDataURL(file);
  });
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
    p1Sizes: undefined,
    labels: { ...DEFAULT_PACKING_LABELS },
    rows1: Array.from({ length: DEFAULT_ROW_COUNT }, () => createEmptyPackingRow(sizes)),
    rows2: Array.from({ length: DEFAULT_ROW_COUNT }, () => createEmptyPackingRow(sizes)),
    photoDataUrl: '',
  };
}

function hydratePackingRecord(rec: SavedPackingRecord, zoom = 100): PackingSheetDraft {
  const sizes = rec.sizes?.length ? [...rec.sizes] : ['S', 'M', 'L', 'XL', 'XXL'];
  const p1Sizes = rec.p1Sizes?.length ? [...rec.p1Sizes] : undefined;
  const normalizeRows = (
    list: PackingTableRow[] | undefined,
    rowSizes: string[]
  ): PackingTableRow[] => {
    const out = (list ?? []).map((r) => {
      const next: PackingTableRow = {
        gw: String(r.gw ?? ''),
        nw: String(r.nw ?? ''),
        ctnNo: String(r.ctnNo ?? ''),
        ctn: String(r.ctn ?? ''),
        total: String(r.total ?? ''),
        ...(r.sourceCtnNo ? { sourceCtnNo: String(r.sourceCtnNo) } : {}),
      };
      rowSizes.forEach((sz, idx) => {
        next[`sz_${idx}`] = getRowSizeValue(r, sz, idx);
      });
      return next;
    });
    while (out.length < DEFAULT_ROW_COUNT) out.push(createEmptyPackingRow(rowSizes));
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
    ...(p1Sizes ? { p1Sizes } : {}),
    labels: { ...DEFAULT_PACKING_LABELS, ...(rec.labels ?? {}) },
    rows1: normalizeRows(rec.rows1, p1Sizes ?? sizes),
    rows2: normalizeRows(rec.rows2, p1Sizes ?? sizes),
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
    const explicitSourceCtnNo = (row.sourceCtnNo ?? '').trim();
    if (explicitSourceCtnNo) {
      ctnNo = explicitSourceCtnNo;
      const bounds = parseCtnRangeBounds(explicitSourceCtnNo);
      if (bounds) {
        runningEnd = Math.max(runningEnd, bounds.end);
      } else if (hasValidCtn) {
        runningEnd += Math.floor(ctnNum);
      }
      if (hasValidCtn) {
        totalCtn += ctnNum;
      }
    } else if (hasValidCtn) {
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

    let rowTotalStr = '';
    if (hasValidCtn && hasAnySize) {
      const rowTotal = ctnNum * sizeSum;
      totalQty += rowTotal;
      rowTotalStr = formatNum(rowTotal);
    } else if (hasAnySize) {
      totalQty += sizeSum;
      rowTotalStr = formatNum(sizeSum);
    } else {
      const manualRowTotal = parseNum(row.total);
      if (manualRowTotal !== null) {
        totalQty += manualRowTotal;
        rowTotalStr = row.total ?? '';
      }
    }

    return {
      ...row,
      ctnNo,
      total: rowTotalStr,
    };
  });

  return { computed, totalGw, totalNw, totalCtn, sizeTotals, totalQty };
}

const MAX_PHOTO_WIDTH = 1320;
const PHOTO_JPEG_QUALITY = 0.75;
const OCR_MAX_PHOTO_WIDTH = 1320;
const OCR_PHOTO_JPEG_QUALITY = 0.75;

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

async function compressImageWithOptions(
  file: File,
  maxWidth: number,
  quality: number
): Promise<string> {
  const source = await decodeImageSource(file);
  try {
    let targetW = source.width;
    let targetH = source.height;
    if (targetW > maxWidth) {
      const scale = maxWidth / targetW;
      targetW = maxWidth;
      targetH = Math.max(1, Math.round(targetH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable for compression');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    source.draw(ctx, targetW, targetH);

    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    source.cleanup();
  }
}

async function compressPhotoToJpeg(file: File): Promise<string> {
  return compressImageWithOptions(file, MAX_PHOTO_WIDTH, PHOTO_JPEG_QUALITY);
}

async function compressPhotoForOcr(file: File): Promise<string> {
  return compressImageWithOptions(file, OCR_MAX_PHOTO_WIDTH, OCR_PHOTO_JPEG_QUALITY);
}

export default function PackingListPage({
  userId,
  authToken,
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
  const [p1Scanning, setP1Scanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<{
    elapsedMs: number;
    progressPct: number;
    fileCount: number;
  } | null>(null);
  const [extractionReview, setExtractionReview] = useState<{
    summary: string;
    needsCorrection: string[];
    canToggleOriginalVsMapped?: boolean;
    usingOriginalSizes?: boolean;
    hasUnmappedSizes?: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const p1PhotoInputRef = useRef<HTMLInputElement | null>(null);
  const previewBlobUrlRef = useRef<string | null>(null);
  const captureSeqRef = useRef<number>(0);
  const pendingCompressionRef = useRef<Promise<string> | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const pinchStateRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const lastOcrPayloadRef = useRef<{
    rawRows: NonNullable<Awaited<ReturnType<typeof apiParsePackingList>>['rows']>;
    extractedSizes: string[];
    headerUpdatedCount: number;
    batchFileCount: number;
    baseIssues: string[];
    resolvedShipQty: string;
  } | null>(null);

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
      scanAbortRef.current?.abort();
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
      setExtractionReview(null);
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

  const activeP1Sizes = useMemo(
    () => (sheet.p1Sizes && sheet.p1Sizes.length > 0 ? sheet.p1Sizes : sheet.sizes),
    [sheet.p1Sizes, sheet.sizes]
  );

  // Sync PACKING-2 size columns 1-to-1 with PACKING-1 positions using explicit Settings Size Mapping.
  const activeP2Sizes = useMemo(() => {
    const mappingLookup = new Map<string, string>();
    for (const [src, tgt] of Object.entries(settings.sizeMapping ?? {})) {
      const srcTok = normalizeSizeToken(src);
      const cleanTgt = tgt.trim();
      if (srcTok && cleanTgt) {
        mappingLookup.set(srcTok, cleanTgt);
      }
    }
    return activeP1Sizes.map((p1Sz) => {
      const mapped = mappingLookup.get(normalizeSizeToken(p1Sz));
      return mapped || p1Sz;
    });
  }, [activeP1Sizes, settings.sizeMapping]);

  const p1 = useMemo(
    () => computePacking1(sheet.rows1, activeP1Sizes),
    [sheet.rows1, activeP1Sizes]
  );
  const p2 = useMemo(
    () => computePacking2(sheet.rows2, activeP2Sizes),
    [sheet.rows2, activeP2Sizes]
  );

  const totalDiffQty = p2.totalQty - p1.totalQty;

  const handleNewPackingList = () => {
    clearInstantPreview();
    lastOcrPayloadRef.current = null;
    setExtractionReview(null);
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

  const handleRenameP1Size = (sizeIdx: number, value: string) => {
    setSheet((prev) => {
      if (prev.p1Sizes && prev.p1Sizes.length > 0) {
        return {
          ...prev,
          p1Sizes: prev.p1Sizes.map((s, idx) => (idx === sizeIdx ? value : s)),
        };
      }
      return {
        ...prev,
        sizes: prev.sizes.map((s, idx) => (idx === sizeIdx ? value : s)),
      };
    });
  };

  const handleRowCellChange = (
    table: 1 | 2,
    rowIdx: number,
    key: string,
    value: string
  ) => {
    setSheet((prev) => {
      const targetKey = table === 1 ? 'rows1' : 'rows2';
      const nextRows = prev[targetKey].map((r, idx) => {
        if (idx !== rowIdx) return r;
        const updated = { ...r, [key]: value };
        if (table === 1 && key === 'ctn') {
          delete updated.sourceCtnNo;
        }
        return updated;
      });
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
      const rowSizes =
        prev.p1Sizes && prev.p1Sizes.length > 0 ? prev.p1Sizes : prev.sizes;
      return {
        ...prev,
        [targetKey]: [...prev[targetKey], createEmptyPackingRow(rowSizes)],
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

  const buildPacking1RowsFromOcr = (params: {
    rawRows: NonNullable<Awaited<ReturnType<typeof apiParsePackingList>>['rows']>;
    extractedSizes: string[];
    appSizes: string[];
    sizeMapping?: Record<string, string>;
    mode: 'auto' | 'original' | 'mapped';
  }) => {
    const { rawRows, extractedSizes, appSizes, sizeMapping, mode } = params;
    const cleanExtractedSizes = extractedSizes
      .map((sz) => String(sz ?? '').trim())
      .filter(Boolean);

    const appSizeTokenToIdx = new Map<string, number>();
    appSizes.forEach((sz, idx) => {
      const tok = normalizeSizeToken(sz);
      if (tok && !appSizeTokenToIdx.has(tok)) {
        appSizeTokenToIdx.set(tok, idx);
      }
    });

    const explicitMappingTokenToIdx = new Map<string, number>();
    for (const [src, tgt] of Object.entries(sizeMapping ?? {})) {
      const srcTok = normalizeSizeToken(src);
      const tgtIdx = appSizeTokenToIdx.get(normalizeSizeToken(tgt));
      if (srcTok && tgtIdx !== undefined) {
        explicitMappingTokenToIdx.set(srcTok, tgtIdx);
      }
    }

    const unmappedSizes: string[] = [];
    let hasDifferentOrderOrLabels = false;
    cleanExtractedSizes.forEach((sz, idx) => {
      const tok = normalizeSizeToken(sz);
      const exactIdx = appSizeTokenToIdx.get(tok);
      const mappedIdx = explicitMappingTokenToIdx.get(tok);
      if (exactIdx === undefined && mappedIdx === undefined) {
        unmappedSizes.push(sz);
      }
      if (exactIdx === undefined || exactIdx !== idx || cleanExtractedSizes.length !== appSizes.length) {
        hasDifferentOrderOrLabels = true;
      }
    });

    // Determine target columns for PACKING-1:
    // NEVER guess unmapped numeric sizes into S/M/L/XL/XXL!
    // If any size is unmapped (or user explicitly chose 'original'), create/use Original Size columns on PACKING-1.
    const canMapAllToAppSizes =
      cleanExtractedSizes.length > 0 && unmappedSizes.length === 0;
    const useOriginalColumns =
      cleanExtractedSizes.length > 0 &&
      (mode === 'original' || (mode === 'auto' && !canMapAllToAppSizes));

    const targetColumns = useOriginalColumns ? cleanExtractedSizes : appSizes;
    const p1SizesToUse = useOriginalColumns ? cleanExtractedSizes : undefined;

    const mappedRows: PackingTableRow[] = [];
    const rowIssues: string[] = [];
    const seenRowKeys = new Set<string>();
    let totalExtractedPieces = 0;

    for (const item of rawRows) {
      if (!item || typeof item !== 'object') continue;
      const row = createEmptyPackingRow(targetColumns);
      row.gw = sanitizeCleanDecimal(item.gw);
      row.nw = sanitizeCleanDecimal(item.nw);

      const rawCtnBounds = parseCtnRangeBounds(item.ctnNo);
      row.ctn = sanitizeCleanCtn(item.ctn) || (rawCtnBounds ? String(rawCtnBounds.count) : '');
      if (rawCtnBounds) {
        row.sourceCtnNo = rawCtnBounds.normalized;
      } else {
        const cleanRawCtnNo = sanitizeHeaderText(item.ctnNo);
        if (cleanRawCtnNo) {
          row.sourceCtnNo = cleanRawCtnNo;
        }
      }

      const rawQtys = Array.isArray(item.sizeQuantities) ? item.sizeQuantities : [];
      // First sanitize per-extracted-column quantities cleanly
      const colLength = Math.max(cleanExtractedSizes.length, rawQtys.length);
      const sanitizedSourceQtys: string[] = Array.from({ length: colLength }, (_, i) =>
        sanitizeCleanQty(rawQtys[i])
      );

      // If source sheet printed row totals in size cells instead of per-carton qty
      // (e.g. CTN=10, 30=200, TOTAL=200), normalize each size qty by dividing by CTN.
      const ctnNum = parseNum(row.ctn);
      const rawTotalNum = parseNum(sanitizeCleanQty(item.total));
      if (ctnNum !== null && ctnNum > 1 && rawTotalNum !== null && rawTotalNum > 0) {
        let rawSizeSum = 0;
        const numericCells: Array<number | null> = sanitizedSourceQtys.map((q) => {
          const parsed = parseNum(q);
          if (parsed !== null) rawSizeSum += parsed;
          return parsed;
        });
        if (
          rawSizeSum > 0 &&
          Math.abs(rawSizeSum - rawTotalNum) < 0.01 &&
          Math.abs(rawSizeSum * ctnNum - rawTotalNum) > 0.01
        ) {
          const divided = numericCells.map((val) => {
            if (val === null) return '';
            const perCtn = val / ctnNum;
            const rounded = Math.round(perCtn * 100) / 100;
            return Math.abs(perCtn - rounded) < 0.001 && rounded > 0 ? formatNum(rounded) : null;
          });
          if (divided.every((v) => v !== null)) {
            divided.forEach((v, idx) => {
              sanitizedSourceQtys[idx] = v ?? '';
            });
          }
        }
      }

      // Now map into targetColumns cleanly (either 1-to-1 Original Columns or explicit mapped App Sizes)
      const numericAccum = targetColumns.map(() => 0);
      const hasAccum = targetColumns.map(() => false);

      if (useOriginalColumns) {
        cleanExtractedSizes.forEach((_, srcIdx) => {
          const v = parseNum(sanitizedSourceQtys[srcIdx]);
          if (v !== null && v > 0) {
            numericAccum[srcIdx] += v;
            hasAccum[srcIdx] = true;
          }
        });
      } else if (cleanExtractedSizes.length > 0) {
        cleanExtractedSizes.forEach((srcSize, srcIdx) => {
          const v = parseNum(sanitizedSourceQtys[srcIdx]);
          if (v === null || v <= 0) return;
          const tok = normalizeSizeToken(srcSize);
          const targetIdx = appSizeTokenToIdx.get(tok) ?? explicitMappingTokenToIdx.get(tok);
          if (targetIdx !== undefined) {
            numericAccum[targetIdx] += v;
            hasAccum[targetIdx] = true;
          }
        });
      } else {
        targetColumns.forEach((_, idx) => {
          const v = parseNum(sanitizedSourceQtys[idx]);
          if (v !== null && v > 0) {
            numericAccum[idx] += v;
            hasAccum[idx] = true;
          }
        });
      }

      let hasSizeVal = false;
      let perCtnSum = 0;
      targetColumns.forEach((_, szIdx) => {
        const cleanQty = hasAccum[szIdx] ? formatNum(numericAccum[szIdx]) : '';
        row[`sz_${szIdx}`] = cleanQty;
        if (cleanQty !== '') {
          hasSizeVal = true;
          perCtnSum += numericAccum[szIdx];
        }
      });

      const hasAnyField =
        row.gw !== '' ||
        row.nw !== '' ||
        row.ctn !== '' ||
        Boolean(row.sourceCtnNo) ||
        hasSizeVal;
      if (!hasAnyField) continue;

      const cleanRowCtnNo = (row.sourceCtnNo ?? '').toUpperCase().replace(/\s+/g, '');
      const sizeSignature = targetColumns.map((_, idx) => row[`sz_${idx}`] ?? '').join(',');
      const rowKey = `${cleanRowCtnNo}|${row.gw}|${row.nw}|${row.ctn}|${sizeSignature}`;
      if (seenRowKeys.has(rowKey)) {
        continue;
      }
      seenRowKeys.add(rowKey);

      if (ctnNum !== null && ctnNum > 0 && hasSizeVal) {
        totalExtractedPieces += ctnNum * perCtnSum;
      }

      const rowNum = mappedRows.length + 1;
      const missingCols: string[] = [];
      if (!row.gw) missingCols.push('G.W');
      if (!row.nw) missingCols.push('N.W');
      if (!row.ctn) missingCols.push('CTN');
      if (!hasSizeVal) missingCols.push('Sizes');
      if (missingCols.length > 0) {
        rowIssues.push(`Row ${rowNum} (${missingCols.join(', ')})`);
      }
      mappedRows.push(row);
    }

    return {
      p1SizesToUse,
      targetColumns,
      mappedRows,
      rowIssues,
      unmappedSizes,
      totalExtractedPieces,
      canToggleOriginalVsMapped: canMapAllToAppSizes && hasDifferentOrderOrLabels,
      useOriginalColumns,
    };
  };

  const applyOcrLayoutMode = (mode: 'original' | 'mapped') => {
    const snap = lastOcrPayloadRef.current;
    if (!snap) return;
    const built = buildPacking1RowsFromOcr({
      rawRows: snap.rawRows,
      extractedSizes: snap.extractedSizes,
      appSizes: sheet.sizes,
      sizeMapping: settings.sizeMapping,
      mode,
    });
    const nextRows1 = [...built.mappedRows];
    while (nextRows1.length < DEFAULT_ROW_COUNT) {
      nextRows1.push(createEmptyPackingRow(built.targetColumns));
    }
    setSheet((prev) => ({
      ...prev,
      p1Sizes: built.p1SizesToUse,
      rows1: built.mappedRows.length > 0 ? nextRows1 : prev.rows1,
    }));

    const shipQtyNum = parseNum(snap.resolvedShipQty);
    const shipCheckMsg =
      shipQtyNum !== null && built.mappedRows.length > 0
        ? Math.abs(built.totalExtractedPieces - shipQtyNum) < 0.01
          ? ` | SHIP QTY Match: ${formatNum(built.totalExtractedPieces)} ✓`
          : ` | SHIP QTY Diff: Extracted ${formatNum(built.totalExtractedPieces)} vs ${formatNum(shipQtyNum)}`
        : '';
    const extraShipIssue =
      shipQtyNum !== null &&
      built.mappedRows.length > 0 &&
      Math.abs(built.totalExtractedPieces - shipQtyNum) >= 0.01
        ? [
            `SHIP QTY mismatch (Extracted ${formatNum(built.totalExtractedPieces)} vs Header ${formatNum(shipQtyNum)})`,
          ]
        : [];
    const unmappedNote =
      built.unmappedSizes.length > 0
        ? [
            `Unmapped image sizes shown as Original Columns (${built.unmappedSizes.join(', ')}) — add Size Mapping in Setting if needed`,
          ]
        : [];

    setExtractionReview({
      summary: `Extracted ${snap.headerUpdatedCount} header field${snap.headerUpdatedCount === 1 ? '' : 's'} & ${built.mappedRows.length} PACKING-1 row${built.mappedRows.length === 1 ? '' : 's'} from ${snap.batchFileCount} file${snap.batchFileCount === 1 ? '' : 's'} (PACKING-2 unchanged)${shipCheckMsg}.`,
      needsCorrection: Array.from(
        new Set([...snap.baseIssues, ...built.rowIssues, ...extraShipIssue, ...unmappedNote])
      ),
      canToggleOriginalVsMapped: built.canToggleOriginalVsMapped,
      usingOriginalSizes: built.useOriginalColumns,
      hasUnmappedSizes: built.unmappedSizes.length > 0,
    });
  };

  const processPacking1Files = async (
    rawFiles: File[],
    precompressedPrimaryPromise?: Promise<string>
  ) => {
    if (rawFiles.length === 0) return;

    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    const batchFiles = rawFiles.slice(0, 6);
    const startedAt = Date.now();
    let prepCompletedAt: number | null = null;
    let timedOut = false;

    setP1Scanning(true);
    setScanStatus({ elapsedMs: 0, progressPct: 12, fileCount: batchFiles.length });

    const timerId = window.setInterval(() => {
      const elapsedMs = Date.now() - startedAt;
      setScanStatus((prev) => {
        if (!prev) return prev;
        const targetPct =
          prepCompletedAt !== null
            ? Math.min(
                92,
                38 + Math.round((Math.max(0, Date.now() - prepCompletedAt) / 2600) * 52)
              )
            : Math.min(35, 12 + Math.round((elapsedMs / 600) * 20));
        return {
          ...prev,
          elapsedMs,
          progressPct: Math.max(prev.progressPct, targetPct),
        };
      });
    }, 200);

    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 120_000);

    try {
      const preparedFiles = await Promise.all(
        batchFiles.map(async (file, idx) => {
          const isPdf =
            file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
          let mimeType = 'image/jpeg';
          let base64Data = '';

          if (isPdf) {
            mimeType = 'application/pdf';
            base64Data = await readFileAsBase64(file);
          } else {
            let jpegDataUrl = '';
            if (idx === 0 && precompressedPrimaryPromise) {
              jpegDataUrl = await precompressedPrimaryPromise;
            }
            if (!jpegDataUrl) {
              jpegDataUrl = await compressPhotoForOcr(file);
            }
            base64Data = jpegDataUrl.split(',')[1] ?? '';
          }

          if (!base64Data) {
            throw new Error(`Could not prepare file "${file.name || idx + 1}".`);
          }

          return {
            name: file.name || (isPdf ? `packing-${idx + 1}.pdf` : `packing-${idx + 1}.jpg`),
            mimeType,
            base64Data,
          };
        })
      );

      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      prepCompletedAt = Date.now();
      setScanStatus((prev) =>
        prev
          ? {
              ...prev,
              elapsedMs: prepCompletedAt! - startedAt,
              progressPct: Math.max(prev.progressPct, 40),
            }
          : prev
      );

      const result = await apiParsePackingList(
        authToken,
        {
          files: preparedFiles,
          targetSizes: sheet.sizes,
        },
        controller.signal
      );

      setScanStatus((prev) =>
        prev
          ? {
              ...prev,
              elapsedMs: Date.now() - startedAt,
              progressPct: 100,
            }
          : prev
      );

      const rawHeader = result.header ?? {};
      const extractedBuyer = sanitizeHeaderText(rawHeader.buyer);
      const extractedStyle = sanitizeHeaderText(rawHeader.style);
      const extractedPo = sanitizeHeaderText(rawHeader.po);
      const extractedColour = sanitizeHeaderText(rawHeader.color);
      const extractedShipQty = sanitizeHeaderShipQty(rawHeader.shipQty);
      const extractedDate = sanitizeHeaderDate(rawHeader.date);
      const extractedCtnNo = sanitizeHeaderText(rawHeader.ctnNo);

      const rawRows = Array.isArray(result.rows) ? result.rows : [];
      const extractedSizes = Array.isArray(result.sizes) ? result.sizes : [];

      const built = buildPacking1RowsFromOcr({
        rawRows,
        extractedSizes,
        appSizes: sheet.sizes,
        sizeMapping: settings.sizeMapping,
        mode: 'auto',
      });

      const derivedTotalCtn = built.mappedRows.reduce((sum, r) => {
        const n = parseNum(r.ctn);
        return n !== null && n > 0 ? sum + Math.floor(n) : sum;
      }, 0);
      const resolvedCtnNo =
        extractedCtnNo ||
        (derivedTotalCtn > 0 ? (derivedTotalCtn === 1 ? '1' : `1-${derivedTotalCtn}`) : '');

      const headerIssues: string[] = [];
      let headerUpdatedCount = 0;

      if (extractedBuyer) headerUpdatedCount++;
      else headerIssues.push('Buyer');

      if (extractedStyle) headerUpdatedCount++;
      else headerIssues.push('Style');

      if (extractedPo) headerUpdatedCount++;
      else headerIssues.push('PO');

      if (extractedColour) headerUpdatedCount++;
      else headerIssues.push('Colour');

      if (extractedShipQty) headerUpdatedCount++;
      else headerIssues.push('Ship Qty');

      if (extractedDate) headerUpdatedCount++;
      else headerIssues.push('Date');

      if (resolvedCtnNo) headerUpdatedCount++;
      else headerIssues.push('CTN NO');

      const aiUnclear = Array.isArray(result.unclearFields)
        ? result.unclearFields
            .map((u) => (typeof u === 'string' ? u.trim() : ''))
            .filter(Boolean)
        : [];

      const extraBatchNote =
        rawFiles.length > 6
          ? [`Only first 6 of ${rawFiles.length} selected files were processed in this batch`]
          : [];

      const resolvedShipQty = extractedShipQty || sheet.header.shipQty;
      const shipQtyNum = parseNum(resolvedShipQty);
      const shipMismatchNote =
        shipQtyNum !== null &&
        built.mappedRows.length > 0 &&
        Math.abs(built.totalExtractedPieces - shipQtyNum) >= 0.01
          ? [
              `SHIP QTY mismatch (Extracted ${formatNum(built.totalExtractedPieces)} vs Header ${formatNum(shipQtyNum)})`,
            ]
          : [];

      const unmappedNote =
        built.unmappedSizes.length > 0
          ? [
              `Unmapped image sizes shown as Original Columns (${built.unmappedSizes.join(', ')}) — add Size Mapping in Setting if needed`,
            ]
          : [];

      const baseIssues = Array.from(
        new Set([...extraBatchNote, ...headerIssues, ...aiUnclear])
      );
      const allNeedsCorrection = Array.from(
        new Set([...baseIssues, ...built.rowIssues, ...shipMismatchNote, ...unmappedNote])
      );

      if (headerUpdatedCount === 0 && built.mappedRows.length === 0) {
        lastOcrPayloadRef.current = null;
        setExtractionReview({
          summary:
            'Could not clearly read data from the uploaded image(s). Existing fields were left unchanged.',
          needsCorrection: allNeedsCorrection,
        });
        showToast('ফটো থেকে পরিষ্কার ডাটা পাওয়া যায়নি');
        return;
      }

      lastOcrPayloadRef.current = {
        rawRows,
        extractedSizes,
        headerUpdatedCount,
        batchFileCount: batchFiles.length,
        baseIssues,
        resolvedShipQty,
      };

      const nextRows1 = [...built.mappedRows];
      if (nextRows1.length > 0) {
        while (nextRows1.length < DEFAULT_ROW_COUNT) {
          nextRows1.push(createEmptyPackingRow(built.targetColumns));
        }
      }

      // Strictly update ONLY top header fields (leaving unclear ones unchanged) and PACKING-1 (rows1 + p1Sizes).
      // PACKING-2 (rows2 & sheet.sizes) is NEVER touched.
      setSheet((prev) => ({
        ...prev,
        header: {
          ...prev.header,
          buyer: extractedBuyer || prev.header.buyer,
          style: extractedStyle || prev.header.style,
          po: extractedPo || prev.header.po,
          colour: extractedColour || prev.header.colour,
          shipQty: extractedShipQty || prev.header.shipQty,
          date: extractedDate || prev.header.date,
          ctnNo: resolvedCtnNo || prev.header.ctnNo,
        },
        ...(built.mappedRows.length > 0
          ? { p1Sizes: built.p1SizesToUse, rows1: nextRows1 }
          : {}),
      }));

      const shipCheckMsg =
        shipQtyNum !== null && built.mappedRows.length > 0
          ? Math.abs(built.totalExtractedPieces - shipQtyNum) < 0.01
            ? ` | SHIP QTY Match: ${formatNum(built.totalExtractedPieces)} ✓`
            : ` | SHIP QTY Diff: Extracted ${formatNum(built.totalExtractedPieces)} vs ${formatNum(shipQtyNum)}`
          : '';

      setExtractionReview({
        summary: `Extracted ${headerUpdatedCount} header field${headerUpdatedCount === 1 ? '' : 's'} & ${built.mappedRows.length} PACKING-1 row${built.mappedRows.length === 1 ? '' : 's'} from ${batchFiles.length} file${batchFiles.length === 1 ? '' : 's'} (PACKING-2 unchanged)${shipCheckMsg}. Please review before saving.`,
        needsCorrection:
          built.mappedRows.length === 0
            ? [...allNeedsCorrection, 'PACKING-1 rows (not detected — left unchanged)']
            : allNeedsCorrection,
        canToggleOriginalVsMapped: built.canToggleOriginalVsMapped,
        usingOriginalSizes: built.useOriginalColumns,
        hasUnmappedSizes: built.unmappedSizes.length > 0,
      });

      showToast('ডাটা বসানো হয়েছে — Save করার আগে চেক করুন');
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');
      if (isAbort) {
        if (timedOut) {
          showToast('সময় বেশি লাগায় বাতিল হয়েছে — দয়া করে স্পষ্ট ছবি দিয়ে আবার চেষ্টা করুন।');
        }
      } else {
        showToast(err instanceof Error ? err.message : 'ফটো পড়া যায়নি।');
      }
    } finally {
      window.clearInterval(timerId);
      window.clearTimeout(timeoutId);
      if (scanAbortRef.current === controller) {
        scanAbortRef.current = null;
      }
      setScanStatus(null);
      setP1Scanning(false);
    }
  };

  const handleCameraCapture = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const primaryFile = files[0];

    // 1. Instant preview on screen immediately (< 5ms, no waiting for upload/compression)
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = null;
    }
    const instantUrl = URL.createObjectURL(primaryFile);
    previewBlobUrlRef.current = instantUrl;
    setPreviewPhotoUrl(instantUrl);

    const seq = ++captureSeqRef.current;

    // 2. Fast single-pass client compression shared with OCR (avoids double canvas encode)
    const compressionPromise = compressPhotoToJpeg(primaryFile)
      .then((jpegDataUrl) => {
        if (captureSeqRef.current === seq) {
          setSheet((prev) => ({
            ...prev,
            photoDataUrl: jpegDataUrl,
          }));
          setPreviewPhotoUrl(null);
          if (previewBlobUrlRef.current === instantUrl) {
            URL.revokeObjectURL(instantUrl);
            previewBlobUrlRef.current = null;
          }
          pendingCompressionRef.current = null;
        }
        return jpegDataUrl;
      })
      .catch(() => {
        if (captureSeqRef.current === seq) {
          pendingCompressionRef.current = null;
        }
        return '';
      });

    pendingCompressionRef.current = compressionPromise;

    // 3. Automatically run OCR & fill Header + PACKING-1 from uploaded image(s)
    showToast('ছবি থেকে ডাটা পড়া হচ্ছে...');
    void processPacking1Files(files, compressionPromise);
  };

  const handleRemovePhoto = () => {
    clearInstantPreview();
    setSheet((prev) => ({
      ...prev,
      photoDataUrl: '',
    }));
  };

  const handlePacking1PhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    await processPacking1Files(files);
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
        ...(sheet.p1Sizes && sheet.p1Sizes.length > 0
          ? { p1Sizes: sheet.p1Sizes.map((s) => s.trim() || 'SIZE') }
          : {}),
        labels: { ...sheet.labels },
        rows1: p1.computed,
        rows2: p2.computed,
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
      setExtractionReview(null);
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
    <div className="min-h-screen bg-emerald-50 text-slate-900 pb-8">
      {/* Hidden Gallery / Files Image Input */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleCameraCapture}
      />

      {/* Hidden PACKING-1 Photo / Document Upload Input */}
      <input
        ref={p1PhotoInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="hidden"
        onChange={handlePacking1PhotoUpload}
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

            {/* 2. Camera / Upload Icon (Gallery / Files Picker) */}
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={p1Scanning}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-green-800 hover:bg-green-900 disabled:opacity-60 border border-green-500 rounded-lg"
              title="Upload Photo"
            >
              {p1Scanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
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

      {p1Scanning && scanStatus && (
        <div className="no-print max-w-5xl mx-auto px-3 pt-2.5">
          <div className="bg-white border-2 border-green-700 rounded-lg px-3 py-2.5 text-xs text-slate-900 shadow-sm space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-green-900">
                <Loader2 className="w-4 h-4 animate-spin text-green-700 shrink-0" />
                <span>
                  {scanStatus.elapsedMs >= 3000
                    ? `Processing status (${(scanStatus.elapsedMs / 1000).toFixed(1)}s) — ছবি বা নেটওয়ার্কের কারণে একটু সময় লাগছে, সঠিক তথ্য না পাওয়া পর্যন্ত অপেক্ষা করুন...`
                    : `Uploading & Extracting Packing List... (${(scanStatus.elapsedMs / 1000).toFixed(1)}s)`}
                </span>
              </div>
              <span className="font-mono-tabular font-extrabold text-green-800 shrink-0">
                {scanStatus.progressPct}%
              </span>
            </div>
            <div className="w-full h-2 bg-emerald-100 rounded-full overflow-hidden border border-green-300">
              <div
                className="h-full bg-green-700 transition-all duration-200"
                style={{ width: `${scanStatus.progressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {extractionReview && (
        <div className="no-print max-w-5xl mx-auto px-3 pt-2.5">
          <div className="bg-amber-50 border-2 border-amber-500 rounded-lg px-3 py-2 text-xs text-slate-900 flex items-start justify-between gap-2 shadow-sm">
            <div className="space-y-1.5">
              <div className="font-extrabold text-green-900">
                {extractionReview.summary}
              </div>
              {extractionReview.needsCorrection.length > 0 && (
                <div className="font-bold text-red-700">
                  Manual check needed (unchanged or unclear):{' '}
                  {extractionReview.needsCorrection.join(' · ')}
                </div>
              )}
              {(extractionReview.canToggleOriginalVsMapped ||
                (extractionReview.hasUnmappedSizes && onOpenSettings)) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {extractionReview.canToggleOriginalVsMapped && (
                    <button
                      type="button"
                      onClick={() =>
                        applyOcrLayoutMode(
                          extractionReview.usingOriginalSizes ? 'mapped' : 'original'
                        )
                      }
                      className="px-2.5 py-1 rounded bg-green-700 hover:bg-green-800 text-white text-[11px] font-extrabold"
                    >
                      {extractionReview.usingOriginalSizes
                        ? `Map to ${sheet.sizes.join('/')}`
                        : 'Show Original Image Sizes'}
                    </button>
                  )}
                  {extractionReview.hasUnmappedSizes && onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="px-2.5 py-1 rounded bg-white hover:bg-amber-100 border border-amber-600 text-amber-950 text-[11px] font-extrabold"
                    >
                      Configure Size Mapping (Setting)
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setExtractionReview(null)}
              className="shrink-0 p-1 rounded hover:bg-amber-200 text-slate-700"
              title="Dismiss Review Notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="no-print fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg text-xs font-bold shadow-lg flex items-center gap-2">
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
                    onClick={() => p1PhotoInputRef.current?.click()}
                    disabled={p1Scanning}
                    className="px-2 py-0.5 bg-green-900 hover:bg-green-800 disabled:opacity-60 border border-green-400 rounded text-[10px] inline-flex items-center gap-1"
                    title="Upload Photo to Fill PACKING-1"
                  >
                    {p1Scanning ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3 h-3" />
                    )}
                    {p1Scanning ? 'Reading...' : 'Photo'}
                  </button>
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

              <table className={`ruler-table ${activeP1Sizes.length > 7 ? 'text-[10px]' : 'text-[11px]'}`}>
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
                    {activeP1Sizes.map((sz, szIdx) => (
                      <th key={`p1-sz-${szIdx}`} className="py-1 px-0.5">
                        {editMode ? (
                          <input
                            type="text"
                            value={sz}
                            onChange={(e) => handleRenameP1Size(szIdx, e.target.value)}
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
                      {activeP1Sizes.map((sz, szIdx) => {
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

              <table className={`ruler-table ${activeP1Sizes.length > 7 ? 'text-[10px]' : 'text-[11px]'}`}>
                <thead>
                  <tr className="bg-green-100">
                    <th className="py-1 px-0.5 w-[8%]">{sheet.labels.gwHeaderLabel}</th>
                    <th className="py-1 px-0.5 w-[8%]">{sheet.labels.nwHeaderLabel}</th>
                    <th className="py-1 px-0.5 w-[12%]">{sheet.labels.ctnNoColLabel}</th>
                    <th className="py-1 px-0.5 w-[9%]">{sheet.labels.ctnColLabel}</th>
                    {activeP2Sizes.map((sz, szIdx) => (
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
                  {p2.computed.map((row, rIdx) => (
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
                      {/* CTN NO (AUTO-CONTINUED FROM CTN) */}
                      <td className="py-1 px-0.5 text-center font-mono-tabular font-bold bg-slate-100">
                        {row.ctnNo}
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
                      {activeP2Sizes.map((sz, szIdx) => {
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
                      {/* TOTAL (AUTO CALCULATED: SUM OF SIZES x CTN) */}
                      <td className="py-1 px-0.5 text-center font-mono-tabular font-extrabold bg-emerald-50">
                        {row.total}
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
                    {activeP2Sizes.map((_, idx) => {
                      const sizeDiff = (p2.sizeTotals[idx] ?? 0) - (p1.sizeTotals[idx] ?? 0);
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
                  setExtractionReview(null);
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
