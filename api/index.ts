import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

type PackageId = '1m' | '2m' | '3m';

interface PackagePricingConfig {
  bkashNumber: string;
  nagadNumber: string;
  price1Month: number;
  price2Months: number;
  price3Months: number;
}

const DEFAULT_PACKAGE_PRICING: PackagePricingConfig = {
  bkashNumber: '01944527151',
  nagadNumber: '01357092551',
  price1Month: 300,
  price2Months: 500,
  price3Months: 800,
};

interface FactoryUser {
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

interface PaymentHistoryItem {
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

type StoreItemMode = 'size' | 'total';

interface StoreItemTemplate {
  id: string;
  name: string;
  mode: StoreItemMode;
  defaultUnit: string;
  qtyLabel?: string;
}

interface UserTemplateSettings {
  sizes: string[];
  sizeMapping?: Record<string, string>;
  storeItems: StoreItemTemplate[];
  updatedAtMs: number;
}

const DEFAULT_SIZES_LIST: string[] = ['S', 'M', 'L', 'XL', 'XXL'];

const DEFAULT_STORE_ITEMS: StoreItemTemplate[] = [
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

const DEFAULT_USER_TEMPLATE_SETTINGS: UserTemplateSettings = {
  sizes: [...DEFAULT_SIZES_LIST],
  storeItems: DEFAULT_STORE_ITEMS.map((item) => ({ ...item })),
  updatedAtMs: 0,
};

interface PackingListLabels {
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

interface PackingHeaderData {
  date: string;
  buyer: string;
  style: string;
  po: string;
  colour: string;
  shipQty: string;
  ctnNo: string;
}

type PackingTableRow = Record<string, string>;

interface SavedPackingRecord {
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

interface StoreListLabels {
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

interface StoreSizeRow {
  spec: string;
  sizeVals: Record<string, string>;
  s?: string;
  m?: string;
  l?: string;
  xl?: string;
  xxl?: string;
  unit: string;
}

interface StoreItemEntryState {
  itemId: string;
  customName?: string;
  notNeeded: boolean;
  sizeRows: StoreSizeRow[];
  totalQty: string;
  unit: string;
}

interface StoreHeaderData {
  buyer: string;
  style: string;
  po: string;
  color: string;
  date: string;
  incharge: string;
}

interface SavedStoreRecord {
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

function isUserRecordActive(user: FactoryUser | null, nowMs = Date.now()): boolean {
  if (!user) return false;
  if (!user.isActive) return false;
  if (user.freeAccess) return true;
  return user.expiresAtMs > nowMs;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_DAYS = 7;
const SESSION_TTL_MS = 365 * DAY_MS;

function resolveWritableDataDir(): string {
  const candidates = [
    process.env.DATA_DIR?.trim(),
    process.env.VERCEL ? '/tmp/factory-data' : path.resolve(process.cwd(), '.data'),
    '/tmp/factory-data',
  ].filter((d): d is string => Boolean(d));

  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const probe = path.join(dir, '.write_test');
      fs.writeFileSync(probe, 'ok', 'utf8');
      fs.unlinkSync(probe);
      return dir;
    } catch {
      // Try next candidate
    }
  }
  return '/tmp/factory-data';
}

const DATA_DIR = resolveWritableDataDir();
const DB_FILE_PATH = path.join(DATA_DIR, 'factory-db.json');

interface StoredUserRecord extends FactoryUser {
  passwordHash: string;
}

interface FactoryDatabase {
  sessionSecret: string;
  adminPasswordHash: string | null;
  revokedTokens: Record<string, number>;
  config: PackagePricingConfig;
  users: Record<string, StoredUserRecord>;
  userSettings: Record<string, UserTemplateSettings>;
  packingLists: Record<string, SavedPackingRecord>;
  storeLists: Record<string, SavedStoreRecord>;
  payments: PaymentHistoryItem[];
}

function createInitialDatabase(): FactoryDatabase {
  return {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    adminPasswordHash: null,
    revokedTokens: {},
    config: { ...DEFAULT_PACKAGE_PRICING },
    users: {},
    userSettings: {},
    packingLists: {},
    storeLists: {},
    payments: [],
  };
}

function loadDatabase(): FactoryDatabase {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE_PATH)) {
      const fresh = createInitialDatabase();
      saveDatabase(fresh);
      return fresh;
    }
    const raw = fs.readFileSync(DB_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FactoryDatabase>;
    const fresh = createInitialDatabase();
    const now = Date.now();
    const revokedTokens: Record<string, number> = {};
    if (parsed.revokedTokens && typeof parsed.revokedTokens === 'object') {
      for (const [jti, exp] of Object.entries(parsed.revokedTokens)) {
        if (typeof exp === 'number' && exp > now) {
          revokedTokens[jti] = exp;
        }
      }
    }
    return {
      sessionSecret:
        typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 16
          ? parsed.sessionSecret
          : fresh.sessionSecret,
      adminPasswordHash:
        typeof parsed.adminPasswordHash === 'string' && parsed.adminPasswordHash.includes(':')
          ? parsed.adminPasswordHash
          : null,
      revokedTokens,
      config: {
        ...DEFAULT_PACKAGE_PRICING,
        ...(parsed.config ?? {}),
      },
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      userSettings:
        parsed.userSettings && typeof parsed.userSettings === 'object' ? parsed.userSettings : {},
      packingLists:
        parsed.packingLists && typeof parsed.packingLists === 'object' ? parsed.packingLists : {},
      storeLists:
        parsed.storeLists && typeof parsed.storeLists === 'object' ? parsed.storeLists : {},
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    };
  } catch (err) {
    console.error('Failed to load factory DB, initializing fresh store:', err);
    return createInitialDatabase();
  }
}

function saveDatabase(database: FactoryDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = `${DB_FILE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(database, null, 2), 'utf8');
  fs.renameSync(tempPath, DB_FILE_PATH);
}

const db: FactoryDatabase = loadDatabase();

function getSigningSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : db.sessionSecret;
}

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeCompareText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function normalizeMobile(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[\s\-()]/g, '')
    .replace(/^\+88(?=01\d{9}$)/, '');
}

function sanitizeUser(u: StoredUserRecord): FactoryUser {
  return {
    id: u.id,
    name: u.name,
    mobile: u.mobile,
    joinDateMs: u.joinDateMs,
    packageName: u.packageName,
    expiresAtMs: u.expiresAtMs,
    freeAccess: Boolean(u.freeAccess),
    isActive: Boolean(u.isActive),
    updatedAtMs: u.updatedAtMs,
  };
}

function cloneDefaultSettings(): UserTemplateSettings {
  return {
    sizes: [...DEFAULT_USER_TEMPLATE_SETTINGS.sizes],
    storeItems: DEFAULT_USER_TEMPLATE_SETTINGS.storeItems.map((item) => ({ ...item })),
    updatedAtMs: Date.now(),
  };
}

function getOrInitUserSettings(userId: string): UserTemplateSettings {
  if (!db.userSettings[userId]) {
    db.userSettings[userId] = cloneDefaultSettings();
    saveDatabase(db);
  }
  return db.userSettings[userId];
}

interface TokenPayload {
  role: 'user' | 'admin';
  sub: string;
  exp: number;
  jti?: string;
}

function signToken(payload: Omit<TokenPayload, 'jti'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    jti: crypto.randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string | undefined | null): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    if (decoded.jti && db.revokedTokens[decoded.jti]) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function revokeToken(token: string | undefined | null): void {
  const payload = verifyToken(token);
  if (!payload?.jti) return;
  const now = Date.now();
  for (const [jti, exp] of Object.entries(db.revokedTokens)) {
    if (exp <= now) {
      delete db.revokedTokens[jti];
    }
  }
  db.revokedTokens[payload.jti] = payload.exp;
  saveDatabase(db);
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function extractRequestToken(
  req: Request,
  cookieName: string
): { token: string | null; viaCookie: boolean } {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[cookieName] ?? null;
  return { token: cookieToken, viaCookie: Boolean(cookieToken) };
}

function isCookieMutationAllowed(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'fetch') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim();
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function setSessionCookie(req: Request, res: Response, name: string, token: string, maxAgeMs: number): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAgeSec = Math.max(0, Math.floor(maxAgeMs / 1000));
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response, name: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${name}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

interface AuthedRequest extends Request {
  authedUser?: StoredUserRecord;
}

function requireAuthUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const { token, viaCookie } = extractRequestToken(req, 'gsw_user_token');
  if (viaCookie && !isCookieMutationAllowed(req)) {
    return res.status(403).json({ error: 'Cross-site request blocked.' });
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'user') {
    return res.status(401).json({ error: 'Please login to continue.' });
  }
  const user = db.users[payload.sub];
  if (!user) {
    return res.status(401).json({ error: 'Account not found. Please login again.' });
  }
  req.authedUser = user;
  return next();
}

function requireActiveUser(req: AuthedRequest, res: Response, next: NextFunction) {
  return requireAuthUser(req, res, () => {
    const user = req.authedUser!;
    if (!user.isActive) {
      return res.status(403).json({
        error: 'Your account is turned OFF by Admin. Please contact Admin.',
      });
    }
    if (!isUserRecordActive(user)) {
      return res.status(403).json({
        error: 'Your trial/package has expired. Please buy a package to continue.',
      });
    }
    return next();
  });
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const { token, viaCookie } = extractRequestToken(req, 'gsw_admin_token');
  if (viaCookie && !isCookieMutationAllowed(req)) {
    return res.status(403).json({ error: 'Cross-site request blocked.' });
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    return res.status(401).json({ error: 'Admin authorization required.' });
  }
  return next();
}

interface UploadedFilePayload {
  name: string;
  mimeType: string;
  base64Data: string;
}

function getGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const packingListSchema = {
  type: Type.OBJECT,
  properties: {
    header: {
      type: Type.OBJECT,
      properties: {
        buyer: { type: Type.STRING, description: 'Buyer or customer name, empty string "" if not found or unclear.' },
        style: { type: Type.STRING, description: 'Style number or style name, empty string "" if not found or unclear.' },
        po: { type: Type.STRING, description: 'PO number, empty string "" if not found or unclear.' },
        order: { type: Type.STRING, description: 'Order number or order ref, empty string "" if not found or unclear.' },
        shipQty: { type: Type.STRING, description: 'Total ship quantity or order quantity (digits only if possible), empty string "" if not found or unclear.' },
        color: { type: Type.STRING, description: 'Main color(s) / colour listed in the header, empty string "" if not found or unclear.' },
        date: { type: Type.STRING, description: 'Document date (prefer YYYY-MM-DD if clear, otherwise exact legible date text), empty string "" if not found or unclear.' },
        ctnNo: { type: Type.STRING, description: 'Header CTN NO or carton range (e.g. "1-25"), empty string "" if not found or unclear.' },
      },
      required: ['buyer', 'style', 'po', 'order', 'shipQty', 'color', 'date', 'ctnNo'],
    },
    sizes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Exact list of garment size column labels in left-to-right order as printed in the uploaded document (e.g. ["29","30","32","33","34","36","38","40","42"] or ["S","M","L","XL","XXL"]). NEVER convert numeric sizes to S/M/L or omit any size column.',
    },
    rows: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          gw: { type: Type.STRING, description: 'Gross weight (G.W) for this row, or ""' },
          nw: { type: Type.STRING, description: 'Net weight (N.W) for this row, or ""' },
          ctnNo: { type: Type.STRING, description: 'CASE NO / CTN NO or range (e.g. "1-10", "11", "1~5"), or ""' },
          ctn: { type: Type.STRING, description: 'Number of cartons (CTN) in this row, or ""' },
          sizeQuantities: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Quantities for EVERY size in the exact order and length of the extracted sizes array. Output "" ONLY when a cell is blank/empty/dash or illegible.',
          },
          total: { type: Type.STRING, description: 'Row total quantity, or ""' },
        },
        required: ['gw', 'nw', 'ctnNo', 'ctn', 'sizeQuantities', 'total'],
      },
      description: 'All individual line rows from the packing list table (excluding grand total summary rows).',
    },
    unclearFields: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Short labels of any header fields or table cells that were blurry, missing, smudged, or uncertain (e.g. "PO", "Date", "Row 2 G.W"). Empty array [] if everything was clearly legible.',
    },
  },
  required: ['header', 'sizes', 'rows', 'unclearFields'],
};

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  // Normalize Vercel /api rewrite paths so /api/* routes match regardless of rewrite behavior
  app.use((req, _res, next) => {
    if (req.url) {
      const qIdx = req.url.indexOf('?');
      const rawPath = qIdx >= 0 ? req.url.slice(0, qIdx) : req.url;
      const rawQuery = qIdx >= 0 ? req.url.slice(qIdx + 1) : '';
      const params = new URLSearchParams(rawQuery);
      const forwardedPath = params.get('__path');

      if (forwardedPath !== null) {
        params.delete('__path');
        const cleanSub = forwardedPath.replace(/^\/+/, '');
        const remaining = params.toString();
        if (rawPath === '/api/index' || rawPath === '/api' || rawPath === '/') {
          req.url = `/api/${cleanSub}${remaining ? `?${remaining}` : ''}`;
        } else {
          req.url = `${rawPath}${remaining ? `?${remaining}` : ''}`;
        }
      } else if (
        process.env.VERCEL &&
        rawPath !== '/api' &&
        !rawPath.startsWith('/api/')
      ) {
        req.url = `/api${rawPath.startsWith('/') ? rawPath : `/${rawPath}`}${rawQuery ? `?${rawQuery}` : ''}`;
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  /* ---------- Auth Routes (Mobile + Password, NO OTP) ---------- */

  app.post('/api/auth/signup', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const mobile = normalizeMobile(req.body?.mobile);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      return res.status(400).json({ error: 'দয়া করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।' });
    }
    if (!/^[+\d]{6,18}$/.test(mobile)) {
      return res.status(400).json({ error: 'সঠিক মোবাইল নম্বর দিন (কমপক্ষে ৬ ডিজিট)।' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' });
    }

    const exists = Object.values(db.users).some((u) => u.mobile === mobile);
    if (exists) {
      return res.status(409).json({
        error: 'এই মোবাইল নম্বরে আগেই একাউন্ট আছে। অনুগ্রহ করে Login করুন।',
      });
    }

    const now = Date.now();
    const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const newUser: StoredUserRecord = {
      id,
      name: name.slice(0, 100),
      mobile,
      passwordHash: hashPassword(password),
      joinDateMs: now,
      packageName: '7 Days Free Trial',
      expiresAtMs: now + TRIAL_DAYS * DAY_MS,
      freeAccess: false,
      isActive: true,
      updatedAtMs: now,
    };

    db.users[id] = newUser;
    db.userSettings[id] = cloneDefaultSettings();
    saveDatabase(db);

    const token = signToken({
      role: 'user',
      sub: id,
      exp: now + SESSION_TTL_MS,
    });
    setSessionCookie(req, res, 'gsw_user_token', token, SESSION_TTL_MS);

    return res.status(201).json({
      token,
      user: sanitizeUser(newUser),
      settings: db.userSettings[id],
      config: db.config,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const mobile = normalizeMobile(req.body?.mobile);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!mobile || !password) {
      return res.status(400).json({ error: 'মোবাইল নম্বর এবং পাসওয়ার্ড দিন।' });
    }

    const user = Object.values(db.users).find((u) => u.mobile === mobile);
    if (!user || !verifyPasswordHash(password, user.passwordHash)) {
      return res.status(401).json({ error: 'মোবাইল নম্বর বা পাসওয়ার্ড ভুল হয়েছে।' });
    }

    const settings = getOrInitUserSettings(user.id);
    const token = signToken({
      role: 'user',
      sub: user.id,
      exp: Date.now() + SESSION_TTL_MS,
    });
    setSessionCookie(req, res, 'gsw_user_token', token, SESSION_TTL_MS);

    return res.json({
      token,
      user: sanitizeUser(user),
      settings,
      config: db.config,
    });
  });

  app.get('/api/auth/me', requireAuthUser, (req: AuthedRequest, res) => {
    const user = req.authedUser!;
    const settings = getOrInitUserSettings(user.id);
    return res.json({
      user: sanitizeUser(user),
      settings,
      config: db.config,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const { token } = extractRequestToken(req, 'gsw_user_token');
    revokeToken(token);
    clearSessionCookie(req, res, 'gsw_user_token');
    return res.json({ ok: true });
  });

  /* ---------- Package Pricing & Purchases ---------- */

  app.get('/api/packages/config', (_req, res) => {
    return res.json(db.config);
  });

  app.post('/api/packages/buy', requireAuthUser, (req: AuthedRequest, res) => {
    const user = req.authedUser!;
    if (!user.isActive) {
      return res.status(403).json({
        error: 'Your account is turned OFF by Admin. Contact Admin to reactivate.',
      });
    }

    const packageType = req.body?.packageType as PackageId;
    const method = req.body?.method === 'nagad' ? 'nagad' : 'bkash';
    const senderNumber =
      typeof req.body?.senderNumber === 'string' ? req.body.senderNumber.trim() : '';
    const trxId =
      typeof req.body?.trxId === 'string' ? req.body.trxId.trim().toUpperCase() : '';

    const packageMap: Record<PackageId, { label: string; days: number; price: number }> = {
      '1m': { label: '1 Month', days: 30, price: db.config.price1Month },
      '2m': { label: '2 Months', days: 60, price: db.config.price2Months },
      '3m': { label: '3 Months', days: 90, price: db.config.price3Months },
    };

    const chosen = packageMap[packageType];
    if (!chosen) {
      return res.status(400).json({ error: 'Invalid package selected.' });
    }
    if (senderNumber.length < 6 || senderNumber.length > 24) {
      return res.status(400).json({ error: 'সঠিক প্রেরক (Sender) মোবাইল নম্বর লিখুন।' });
    }
    if (trxId.length < 4 || trxId.length > 50) {
      return res.status(400).json({ error: 'সঠিক TrxID লিখুন।' });
    }

    const now = Date.now();
    const baseMs = Math.max(now, user.expiresAtMs || 0);
    user.expiresAtMs = baseMs + chosen.days * DAY_MS;
    user.packageName = chosen.label;
    user.updatedAtMs = now;

    const payment: PaymentHistoryItem = {
      id: `pay_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: user.id,
      userName: user.name,
      userMobile: user.mobile,
      packageType,
      packageLabel: chosen.label,
      durationDays: chosen.days,
      amountTk: chosen.price,
      method,
      senderNumber,
      trxId,
      status: 'approved',
      createdAtMs: now,
    };

    db.payments.unshift(payment);
    saveDatabase(db);

    return res.json({
      user: sanitizeUser(user),
      payment,
    });
  });

  app.get('/api/packages/my-history', requireAuthUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const mine = db.payments
      .filter((p) => p.userId === userId)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    return res.json(mine);
  });

  /* ---------- User Template Settings ---------- */

  app.get('/api/user-settings', requireActiveUser, (req: AuthedRequest, res) => {
    const settings = getOrInitUserSettings(req.authedUser!.id);
    return res.json(settings);
  });

  app.put('/api/user-settings', requireActiveUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const rawSizes = Array.isArray(req.body?.sizes) ? req.body.sizes : [];
    const sizes = rawSizes
      .map((s: unknown) => (typeof s === 'string' ? s.trim() : ''))
      .filter((s: string) => s.length > 0)
      .slice(0, 15);

    if (sizes.length === 0) {
      return res.status(400).json({ error: 'কমপক্ষে ১টি সাইজ থাকতে হবে।' });
    }

    const rawItems = Array.isArray(req.body?.storeItems) ? req.body.storeItems : [];
    const storeItems = rawItems
      .filter((item: unknown) => item && typeof item === 'object')
      .map((item: { id?: unknown; name?: unknown; mode?: unknown; defaultUnit?: unknown; qtyLabel?: unknown }) => {
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const mode = item.mode === 'total' ? ('total' as const) : ('size' as const);
        const defaultUnit =
          typeof item.defaultUnit === 'string' && item.defaultUnit.trim()
            ? item.defaultUnit.trim()
            : mode === 'total'
              ? 'Pcs'
              : 'PCS';
        const id =
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `item_${crypto.randomUUID().slice(0, 8)}`;
        const qtyLabel =
          typeof item.qtyLabel === 'string' && item.qtyLabel.trim()
            ? item.qtyLabel.trim()
            : mode === 'total'
              ? `Total ${defaultUnit}`
              : undefined;
        return { id, name, mode, defaultUnit, qtyLabel };
      })
      .filter((item: { name: string }) => item.name.length > 0)
      .slice(0, 60);

    if (storeItems.length === 0) {
      return res.status(400).json({ error: 'কমপক্ষে ১টি স্টোর আইটেম থাকতে হবে।' });
    }

    const rawSizeMapping =
      req.body?.sizeMapping && typeof req.body.sizeMapping === 'object'
        ? (req.body.sizeMapping as Record<string, unknown>)
        : {};
    const sizeMapping: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawSizeMapping)) {
      const cleanK = k.trim();
      const cleanV = typeof v === 'string' ? v.trim() : '';
      if (cleanK && cleanV && Object.keys(sizeMapping).length < 40) {
        sizeMapping[cleanK] = cleanV;
      }
    }

    const updated: UserTemplateSettings = {
      sizes,
      ...(Object.keys(sizeMapping).length > 0 ? { sizeMapping } : {}),
      storeItems,
      updatedAtMs: Date.now(),
    };
    db.userSettings[userId] = updated;
    saveDatabase(db);
    return res.json(updated);
  });

  /* ---------- Packing List CRUD (Duplicate-Safe Upsert by ID) ---------- */

  app.get('/api/packing-lists', requireActiveUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const list = Object.values(db.packingLists)
      .filter((r) => r.ownerId === userId)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return res.json(list);
  });

  app.put('/api/packing-lists/:id', requireActiveUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const recordId = req.params.id.trim();
    if (!recordId || recordId.length > 120 || !/^[a-zA-Z0-9_-]+$/.test(recordId)) {
      return res.status(400).json({ error: 'Invalid packing list ID.' });
    }

    const existing = db.packingLists[recordId];
    if (existing && existing.ownerId !== userId) {
      return res.status(403).json({ error: 'Access denied for this packing list.' });
    }

    const body = req.body as Partial<SavedPackingRecord>;
    const now = Date.now();
    const rawPhoto = typeof body.photoDataUrl === 'string' ? body.photoDataUrl.trim() : '';
    const validPhotoDataUrl =
      rawPhoto &&
      /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(rawPhoto) &&
      rawPhoto.length <= 1_500_000
        ? rawPhoto
        : undefined;

    const saved: SavedPackingRecord = {
      id: recordId,
      ownerId: userId,
      fileName:
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 200)
          : 'Packing List',
      header: body.header ?? {
        date: '',
        buyer: '',
        style: '',
        po: '',
        colour: '',
        shipQty: '',
        ctnNo: '',
      },
      sizes: Array.isArray(body.sizes) && body.sizes.length > 0 ? body.sizes : ['S', 'M', 'L', 'XL', 'XXL'],
      ...(Array.isArray(body.p1Sizes) && body.p1Sizes.length > 0
        ? { p1Sizes: body.p1Sizes.map((s) => String(s).trim()).filter(Boolean) }
        : {}),
      labels: body.labels!,
      rows1: Array.isArray(body.rows1) ? body.rows1 : [],
      rows2: Array.isArray(body.rows2) ? body.rows2 : [],
      totalQty1: Number(body.totalQty1) || 0,
      totalQty2: Number(body.totalQty2) || 0,
      totalDiff: Number(body.totalDiff) || 0,
      ...(validPhotoDataUrl ? { photoDataUrl: validPhotoDataUrl } : {}),
      createdAtMs: existing ? existing.createdAtMs : body.createdAtMs || now,
      updatedAtMs: now,
    };

    db.packingLists[recordId] = saved;
    saveDatabase(db);
    return res.json(saved);
  });

  app.delete('/api/packing-lists/:id', requireActiveUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const recordId = req.params.id.trim();
    const existing = db.packingLists[recordId];
    if (!existing) {
      return res.json({ ok: true });
    }
    if (existing.ownerId !== userId) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    delete db.packingLists[recordId];
    saveDatabase(db);
    return res.json({ ok: true });
  });

  /* ---------- Store List CRUD (Duplicate-Safe Upsert by ID) ---------- */

  app.get('/api/store-lists', requireActiveUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const list = Object.values(db.storeLists)
      .filter((r) => r.ownerId === userId)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return res.json(list);
  });

  app.put('/api/store-lists/:id', requireActiveUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const recordId = req.params.id.trim();
    if (!recordId || recordId.length > 120 || !/^[a-zA-Z0-9_-]+$/.test(recordId)) {
      return res.status(400).json({ error: 'Invalid store list ID.' });
    }

    const existing = db.storeLists[recordId];
    if (existing && existing.ownerId !== userId) {
      return res.status(403).json({ error: 'Access denied for this store list.' });
    }

    const body = req.body as Partial<SavedStoreRecord>;
    const now = Date.now();
    const saved: SavedStoreRecord = {
      id: recordId,
      ownerId: userId,
      fileName:
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 200)
          : 'Store Entry',
      style: typeof body.style === 'string' ? body.style : '',
      po: typeof body.po === 'string' ? body.po : '',
      header: body.header ?? {
        buyer: '',
        style: '',
        po: '',
        color: '',
        date: '',
        incharge: '',
      },
      sizes: Array.isArray(body.sizes) && body.sizes.length > 0 ? body.sizes : ['S', 'M', 'L', 'XL', 'XXL'],
      itemConfigs: Array.isArray(body.itemConfigs) ? body.itemConfigs : [],
      labels: body.labels!,
      items: body.items && typeof body.items === 'object' ? body.items : {},
      totalQty: Number(body.totalQty) || 0,
      createdAtMs: existing ? existing.createdAtMs || now : body.createdAtMs || now,
      updatedAtMs: now,
    };

    db.storeLists[recordId] = saved;
    saveDatabase(db);
    return res.json(saved);
  });

  app.delete('/api/store-lists/:id', requireActiveUser, (req: AuthedRequest, res) => {
    const userId = req.authedUser!.id;
    const recordId = req.params.id.trim();
    const existing = db.storeLists[recordId];
    if (!existing) {
      return res.json({ ok: true });
    }
    if (existing.ownerId !== userId) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    delete db.storeLists[recordId];
    saveDatabase(db);
    return res.json({ ok: true });
  });

  /* ---------- Admin Auth & Management Routes ---------- */

  app.get('/api/admin/status', (_req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    return res.json({
      configuredViaEnv: Boolean(envPass),
      needsSetup: !envPass && !db.adminPasswordHash,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass || db.adminPasswordHash) {
      return res.status(403).json({
        error: 'Admin password is already configured. Please login.',
      });
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 4) {
      return res.status(400).json({ error: 'Admin password must be at least 4 characters.' });
    }
    db.adminPasswordHash = hashPassword(password);
    saveDatabase(db);

    const token = signToken({
      role: 'admin',
      sub: 'admin',
      exp: Date.now() + 7 * DAY_MS,
    });
    setSessionCookie(req, res, 'gsw_admin_token', token, 7 * DAY_MS);
    return res.json({ token });
  });

  app.post('/api/admin/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password) {
      return res.status(400).json({ error: 'Admin password is required.' });
    }

    const envPass = process.env.ADMIN_PASSCODE?.trim();
    let valid = false;
    if (envPass) {
      valid = safeCompareText(password, envPass);
    } else if (db.adminPasswordHash) {
      valid = verifyPasswordHash(password, db.adminPasswordHash);
    } else {
      return res.status(400).json({ error: 'Admin password is not set up yet.' });
    }

    if (!valid) {
      return res.status(401).json({ error: 'Wrong Admin Password' });
    }

    const token = signToken({
      role: 'admin',
      sub: 'admin',
      exp: Date.now() + 7 * DAY_MS,
    });
    setSessionCookie(req, res, 'gsw_admin_token', token, 7 * DAY_MS);
    return res.json({ token });
  });

  app.post('/api/admin/logout', (req, res) => {
    const { token } = extractRequestToken(req, 'gsw_admin_token');
    revokeToken(token);
    clearSessionCookie(req, res, 'gsw_admin_token');
    return res.json({ ok: true });
  });

  app.post('/api/admin/change-password', requireAdminAuth, (req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      return res.status(400).json({
        error: 'Admin passcode is managed by environment configuration (ADMIN_PASSCODE).',
      });
    }
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (newPassword.length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters.' });
    }
    db.adminPasswordHash = hashPassword(newPassword);
    saveDatabase(db);
    return res.json({ ok: true });
  });

  app.get('/api/admin/overview', requireAdminAuth, (_req, res) => {
    const now = Date.now();
    const users = Object.values(db.users)
      .map(sanitizeUser)
      .sort((a, b) => b.joinDateMs - a.joinDateMs);

    const activeUsers = users.filter((u) => isUserRecordActive(u, now)).length;
    const totalRevenueTk = db.payments
      .filter((p) => p.status === 'approved')
      .reduce((acc, p) => acc + (p.amountTk || 0), 0);

    return res.json({
      users,
      payments: [...db.payments].sort((a, b) => b.createdAtMs - a.createdAtMs),
      config: db.config,
      stats: {
        totalUsers: users.length,
        activeUsers,
        expiredOrOffUsers: users.length - activeUsers,
        totalRevenueTk,
        totalPackingLists: Object.keys(db.packingLists).length,
        totalStoreLists: Object.keys(db.storeLists).length,
      },
    });
  });

  app.post('/api/admin/users/:userId/extend', requireAdminAuth, (req, res) => {
    const user = db.users[req.params.userId];
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const now = Date.now();
    const deltaDays =
      typeof req.body?.deltaDays === 'number' && Number.isFinite(req.body.deltaDays)
        ? Math.trunc(req.body.deltaDays)
        : null;
    const exactExpiresAtMs =
      typeof req.body?.exactExpiresAtMs === 'number' && Number.isFinite(req.body.exactExpiresAtMs)
        ? req.body.exactExpiresAtMs
        : null;

    if (deltaDays !== null) {
      const base = deltaDays >= 0 ? Math.max(now, user.expiresAtMs || 0) : user.expiresAtMs || now;
      user.expiresAtMs = base + deltaDays * DAY_MS;
      if (deltaDays > 0 && typeof req.body?.packageName === 'string' && req.body.packageName.trim()) {
        user.packageName = req.body.packageName.trim();
      } else if (deltaDays > 0 && (!user.packageName || user.packageName === 'Expired')) {
        user.packageName = `Admin +${deltaDays}d`;
      }
    } else if (exactExpiresAtMs !== null) {
      user.expiresAtMs = exactExpiresAtMs;
      if (typeof req.body?.packageName === 'string' && req.body.packageName.trim()) {
        user.packageName = req.body.packageName.trim();
      }
    } else {
      return res.status(400).json({ error: 'Provide deltaDays or exactExpiresAtMs.' });
    }

    user.updatedAtMs = now;
    saveDatabase(db);
    return res.json(sanitizeUser(user));
  });

  app.post('/api/admin/users/:userId/free-access', requireAdminAuth, (req, res) => {
    const user = db.users[req.params.userId];
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const freeAccess = Boolean(req.body?.freeAccess);
    user.freeAccess = freeAccess;
    if (freeAccess) {
      user.packageName = 'Free Access (Admin)';
      user.isActive = true;
    } else if (user.packageName === 'Free Access (Admin)') {
      user.packageName = user.expiresAtMs > Date.now() ? 'Extended' : '7 Days Free Trial';
    }
    user.updatedAtMs = Date.now();
    saveDatabase(db);
    return res.json(sanitizeUser(user));
  });

  app.post('/api/admin/users/:userId/toggle-active', requireAdminAuth, (req, res) => {
    const user = db.users[req.params.userId];
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    user.isActive = Boolean(req.body?.isActive);
    user.updatedAtMs = Date.now();
    saveDatabase(db);
    return res.json(sanitizeUser(user));
  });

  app.delete('/api/admin/users/:userId', requireAdminAuth, (req, res) => {
    const userId = req.params.userId;
    if (!db.users[userId]) {
      return res.status(404).json({ error: 'User not found.' });
    }
    delete db.users[userId];
    delete db.userSettings[userId];
    for (const [id, rec] of Object.entries(db.packingLists)) {
      if (rec.ownerId === userId) delete db.packingLists[id];
    }
    for (const [id, rec] of Object.entries(db.storeLists)) {
      if (rec.ownerId === userId) delete db.storeLists[id];
    }
    saveDatabase(db);
    return res.json({ ok: true });
  });

  app.put('/api/admin/config', requireAdminAuth, (req, res) => {
    const body = req.body as Partial<PackagePricingConfig>;
    db.config = {
      bkashNumber:
        typeof body.bkashNumber === 'string' && body.bkashNumber.trim()
          ? body.bkashNumber.trim()
          : db.config.bkashNumber,
      nagadNumber:
        typeof body.nagadNumber === 'string' && body.nagadNumber.trim()
          ? body.nagadNumber.trim()
          : db.config.nagadNumber,
      price1Month:
        typeof body.price1Month === 'number' && body.price1Month >= 0
          ? Math.round(body.price1Month)
          : db.config.price1Month,
      price2Months:
        typeof body.price2Months === 'number' && body.price2Months >= 0
          ? Math.round(body.price2Months)
          : db.config.price2Months,
      price3Months:
        typeof body.price3Months === 'number' && body.price3Months >= 0
          ? Math.round(body.price3Months)
          : db.config.price3Months,
    };
    saveDatabase(db);
    return res.json(db.config);
  });

  /* ---------- Export & AI Packing Photo Parser ---------- */

  app.get('/api/download-single-html', (_req, res) => {
    const singleFilePath = path.resolve(process.cwd(), 'github-export', 'index.html');
    if (!fs.existsSync(singleFilePath)) {
      return res.status(404).send('Single-file export not generated yet.');
    }
    return res.download(singleFilePath, 'index.html');
  });

  app.post('/api/parse-packing-list', requireActiveUser, async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
        });
      }

      const files = req.body?.files as UploadedFilePayload[] | undefined;
      const rawTargetSizes = Array.isArray(req.body?.targetSizes)
        ? (req.body.targetSizes as unknown[])
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter(Boolean)
        : [];
      const targetSizes =
        rawTargetSizes.length > 0 ? rawTargetSizes : ['S', 'M', 'L', 'XL', 'XXL'];

      if (!Array.isArray(files) || files.length === 0) {
        return res.status(400).json({ error: 'No files provided.' });
      }

      if (files.length > 6) {
        return res.status(400).json({ error: 'Please upload up to 6 files at a time.' });
      }

      const parts: Array<
        | { inlineData: { mimeType: string; data: string } }
        | { text: string }
      > = [];

      for (const file of files) {
        if (
          !file ||
          typeof file.base64Data !== 'string' ||
          typeof file.mimeType !== 'string'
        ) {
          return res.status(400).json({ error: 'Invalid file payload.' });
        }
        const isAllowed =
          file.mimeType.startsWith('image/') ||
          file.mimeType === 'application/pdf';
        if (!isAllowed) {
          return res.status(400).json({
            error: `Unsupported file type: ${file.mimeType}. Upload an image or PDF.`,
          });
        }
        parts.push({
          inlineData: {
            mimeType: file.mimeType,
            data: file.base64Data,
          },
        });
      }

      const fallbackSizesHint = targetSizes.join(', ');
      parts.push({
        text: `Extract garment packing list header and carton rows from all uploaded files.
Rules:
1. "sizes": EVERY size column header left-to-right (e.g. ["29","30","32","33","34","36","38","40","42"] or ["S","M","L","XL","XXL"]). Never force numeric sizes into [${fallbackSizesHint}].
2. Multiple files: combine rows in reading order; deduplicate exact overlaps.
3. "header": buyer, style, po, color, shipQty, date (YYYY-MM-DD if clear), ctnNo. "" if missing/unclear.
4. "rows": each carton row's gw, nw, ctnNo (CASE/CTN NO), ctn (derive from ctnNo if missing), sizeQuantities (same order/length as "sizes"; "" only for blank/dash/unclear), total. Exclude grand total/summary rows.
5. Per-carton qty: if cells show row totals while ctn > 1 (sum == total), divide by ctn if cleanly divisible.
6. Plain numeric strings only (no units/commas). Never guess unclear values—put "" and list in unclearFields.`,
      });

      const ai = getGeminiClient();
      const callOcrModel = async (
        model: string,
        thinkingLevel: ThinkingLevel
      ): Promise<Record<string, unknown>> => {
        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: packingListSchema,
          },
        });
        const rawText = (response.text ?? '').trim();
        if (!rawText) {
          throw new Error('Empty OCR response');
        }
        const cleanedJson = rawText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        return JSON.parse(cleanedJson) as Record<string, unknown>;
      };

      let parsed: Record<string, unknown>;
      try {
        parsed = await callOcrModel('gemini-3.5-flash-lite', ThinkingLevel.MINIMAL);
      } catch (primaryErr) {
        console.warn(
          'Primary fast OCR fallback to gemini-4-hydrogen:',
          primaryErr instanceof Error ? primaryErr.message.slice(0, 120) : 'error'
        );
        parsed = await callOcrModel('gemini-4-hydrogen', ThinkingLevel.LOW);
      }

      return res.json(parsed);
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error ? err.message : String(err ?? 'Failed to parse packing list.');
      const errObj = err as { status?: number; code?: number; message?: string };
      console.error('Error parsing packing list:', rawMessage);

      let parsedErrorCode: number | undefined = errObj?.status ?? errObj?.code;
      let parsedErrorText = rawMessage;
      const trimmed = rawMessage.trim();
      if (trimmed.startsWith('{')) {
        try {
          const parsedErr = JSON.parse(trimmed) as {
            error?: { code?: number; status?: string; message?: string };
            code?: number;
            status?: string;
            message?: string;
          };
          parsedErrorCode = parsedErrorCode ?? parsedErr.error?.code ?? parsedErr.code;
          const nestedMsg = parsedErr.error?.message || parsedErr.message;
          if (nestedMsg) {
            parsedErrorText = nestedMsg;
          }
        } catch {
          // ignore malformed JSON
        }
      }

      const isBusy503 =
        parsedErrorCode === 503 ||
        /\b503\b|UNAVAILABLE|high demand|overloaded|Service Unavailable/i.test(rawMessage);

      if (isBusy503) {
        return res.status(503).json({
          error: 'Server busy, 2 min por abar try korun',
        });
      }

      const safeMessage =
        parsedErrorText.trim().startsWith('{') || parsedErrorText.length > 180
          ? 'Could not read packing list. Please try again.'
          : parsedErrorText;

      return res.status(500).json({ error: safeMessage });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return app;
}

const apiApp = createApiApp();
export default apiApp;
