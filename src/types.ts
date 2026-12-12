export type PackageId = '1m' | '2m' | '3m';

export interface PackagePricingConfig {
  bkashNumber: string;
  nagadNumber: string;
  price1Month: number;
  price2Months: number;
  price3Months: number;
}

export const DEFAULT_PACKAGE_PRICING: PackagePricingConfig = {
  bkashNumber: '01944527151',
  nagadNumber: '01357092551',
  price1Month: 300,
  price2Months: 500,
  price3Months: 800,
};

export interface FactoryUser {
  id: string;
  name: string;
  mobile: string;
  joinDateMs: number;
  packageName: string;
  expiresAtMs: number;
  freeAccess: boolean;
  isActive: boolean;
  updatedAtMs: number;
}

export interface PaymentHistoryItem {
  id: string;
  userId: string;
  userName: string;
  userMobile: string;
  packageType: PackageId | 'admin';
  packageLabel: string;
  durationDays: number;
  amountTk: number;
  method: 'bkash' | 'nagad' | 'admin';
  senderNumber: string;
  trxId: string;
  status: 'approved' | 'pending' | 'rejected';
  createdAtMs: number;
}

export type StoreItemMode = 'size' | 'total';

export interface StoreItemTemplate {
  id: string;
  name: string;
  mode: StoreItemMode;
  defaultUnit: string;
  qtyLabel?: string;
}

export interface UserTemplateSettings {
  sizes: string[];
  sizeMapping?: Record<string, string>;
  storeItems: StoreItemTemplate[];
  updatedAtMs: number;
}

export const DEFAULT_SIZES_LIST: string[] = ['S', 'M', 'L', 'XL', 'XXL'];

export const DEFAULT_STORE_ITEMS: StoreItemTemplate[] = [
  // A) SIZE-WISE ITEMS
  { id: 'carton', name: 'CARTON', mode: 'size', defaultUnit: 'PCS' },
  { id: 'poly_bag', name: 'POLY BAG', mode: 'size', defaultUnit: 'PCS' },
  {
    id: 'sticker',
    name: 'STICKER / CARTON STICKER',
    mode: 'size',
    defaultUnit: 'PCS',
  },
  {
    id: 'hang_tag',
    name: 'HANG TAG / PRICE TAG',
    mode: 'size',
    defaultUnit: 'PCS',
  },
  { id: 'tissue_paper', name: 'TISSUE PAPER', mode: 'size', defaultUnit: 'PCS' },
  { id: 'pocket_flasher', name: 'POCKET FLASHER', mode: 'size', defaultUnit: 'PCS' },
  { id: 'waist_tag', name: 'WAIST TAG', mode: 'size', defaultUnit: 'PCS' },

  // B) TOTAL-ONLY ITEMS
  {
    id: 'gum_tape',
    name: 'GUM TAPE',
    mode: 'total',
    defaultUnit: 'Roll',
    qtyLabel: 'Total Roll',
  },
  {
    id: 'pp_belt',
    name: 'PP BELT / STRAP',
    mode: 'total',
    defaultUnit: 'Pcs',
    qtyLabel: 'Total Pcs',
  },
  {
    id: 'silica_gel',
    name: 'SILICA GEL',
    mode: 'total',
    defaultUnit: 'Packet',
    qtyLabel: 'Total Packet',
  },
  {
    id: 'marker',
    name: 'MARKER / CHALK',
    mode: 'total',
    defaultUnit: 'Pcs',
    qtyLabel: 'Total Pcs',
  },
  {
    id: 'hangtag_lock',
    name: 'HANGTAG LOCK',
    mode: 'total',
    defaultUnit: 'Pcs',
    qtyLabel: 'Total Pcs',
  },
  {
    id: 'rope_lock',
    name: 'ROPE LOCK / STRING LOCK',
    mode: 'total',
    defaultUnit: 'Pcs',
    qtyLabel: 'Total Pcs',
  },
];

export const DEFAULT_USER_TEMPLATE_SETTINGS: UserTemplateSettings = {
  sizes: [...DEFAULT_SIZES_LIST],
  storeItems: DEFAULT_STORE_ITEMS.map((item) => ({ ...item })),
  updatedAtMs: 0,
};

export interface PackingListLabels {
  sheetTitle: string;
  table1Title: string;
  table2Title: string;
  summaryTitle: string;
  dateLabel: string;
  buyerLabel: string;
  styleLabel: string;
  poLabel: string;
  colourLabel: string;
  shipQtyLabel: string;
  ctnNoHeaderLabel: string;
  gwHeaderLabel: string;
  nwHeaderLabel: string;
  ctnNoColLabel: string;
  ctnColLabel: string;
  totalColLabel: string;
}

export const DEFAULT_PACKING_LABELS: PackingListLabels = {
  sheetTitle: 'PACKING LIST',
  table1Title: 'PACKING-1 (ALL AUTO)',
  table2Title: 'PACKING-2 (MANUAL)',
  summaryTitle: 'TOTAL & TOTAL - SUMMARY (PACKING-1 - PACKING-2)',
  dateLabel: 'DATE',
  buyerLabel: 'BUYER',
  styleLabel: 'STYLE',
  poLabel: 'PO',
  colourLabel: 'COLOUR',
  shipQtyLabel: 'SHIP QTY',
  ctnNoHeaderLabel: 'CTN NO',
  gwHeaderLabel: 'G.W',
  nwHeaderLabel: 'N.W',
  ctnNoColLabel: 'CTN NO',
  ctnColLabel: 'CTN',
  totalColLabel: 'TOTAL',
};

export interface PackingHeaderData {
  date: string;
  buyer: string;
  style: string;
  po: string;
  colour: string;
  shipQty: string;
  ctnNo: string;
}

export type PackingTableRow = Record<string, string>;

export interface SavedPackingRecord {
  id: string;
  ownerId: string;
  fileName: string;
  header: PackingHeaderData;
  sizes: string[];
  p1Sizes?: string[];
  labels: PackingListLabels;
  rows1: PackingTableRow[];
  rows2: PackingTableRow[];
  totalQty1: number;
  totalQty2: number;
  totalDiff: number;
  photoDataUrl?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoreListLabels {
  sheetTitle: string;
  sectionATitle: string;
  sectionBTitle: string;
  buyerLabel: string;
  dateLabel: string;
  styleLabel: string;
  poLabel: string;
  colorLabel: string;
  inchargeLabel: string;
  specColLabel: string;
  totalColLabel: string;
  unitColLabel: string;
  itemNameColLabel: string;
  totalQtyColLabel: string;
}

export const DEFAULT_STORE_LABELS: StoreListLabels = {
  sheetTitle: 'PACKING STORE LIST',
  sectionATitle: 'A. SIZE-WISE ITEMS',
  sectionBTitle: 'B. TOTAL-ONLY ITEMS (NO SIZE TABLE — TOTAL QTY + UNIT)',
  buyerLabel: 'BUYER',
  dateLabel: 'DATE',
  styleLabel: 'STYLE',
  poLabel: 'PO',
  colorLabel: 'COLOR',
  inchargeLabel: 'INCHARGE',
  specColLabel: 'COLOR / SPEC',
  totalColLabel: 'TOTAL',
  unitColLabel: 'UNIT',
  itemNameColLabel: 'ITEM NAME',
  totalQtyColLabel: 'TOTAL QTY',
};

export interface StoreSizeRow {
  spec: string;
  sizeVals: Record<string, string>;
  // legacy compatibility fields
  s?: string;
  m?: string;
  l?: string;
  xl?: string;
  xxl?: string;
  unit: string;
}

export interface StoreItemEntryState {
  itemId: string;
  customName?: string;
  notNeeded: boolean;
  sizeRows: StoreSizeRow[];
  totalQty: string;
  unit: string;
}

export interface StoreHeaderData {
  buyer: string;
  style: string;
  po: string;
  color: string;
  date: string;
  incharge: string;
}

export interface SavedStoreRecord {
  id: string;
  ownerId?: string;
  fileName: string;
  style: string;
  po: string;
  header: StoreHeaderData;
  sizes: string[];
  itemConfigs: StoreItemTemplate[];
  labels: StoreListLabels;
  items: Record<string, StoreItemEntryState>;
  totalQty: number;
  createdAtMs?: number;
  updatedAtMs: number;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isUserRecordActive(user: FactoryUser | null, nowMs = Date.now()): boolean {
  if (!user) return false;
  if (!user.isActive) return false;
  if (user.freeAccess) return true;
  return user.expiresAtMs > nowMs;
}

export function getUserRemainingDays(user: FactoryUser | null, nowMs = Date.now()): number {
  if (!user) return 0;
  if (!user.isActive) return 0;
  if (user.freeAccess) return 99999;
  const diff = user.expiresAtMs - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}
