import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const DAY_MS = 24 * 60 * 60 * 1000;
export const ADMIN_OWNER_EMAIL = 'kolija7642@gmail.com';
const USER_PROFILE_CACHE_PREFIX = 'gsw_user_profile_v1_';
const APP_SETTINGS_CACHE_KEY = 'gsw_app_settings_v2';

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return (email ?? '').trim().toLowerCase() === ADMIN_OWNER_EMAIL;
}

/* =========================================================
 * SUBSCRIPTION, REFERRAL & SEND MONEY TYPES & HELPERS
 * ========================================================= */

export interface AppSettingsConfig {
  bkashNumber: string;
  nagadNumber: string;
  price1Month: number;
  price3Months: number;
  updatedAtMs: number;
}

export const DEFAULT_APP_SETTINGS: AppSettingsConfig = {
  bkashNumber: '01944527151',
  nagadNumber: '01357092551',
  price1Month: 200,
  price3Months: 500,
  updatedAtMs: 0,
};

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  referCode: string;
  referredByCode: string;
  referredByUid: string;
  referralCount: number;
  referralBonusDays: number;
  trialDays: number;
  baseExpiresAtMs: number;
  lifetimeFree: boolean;
  isBlocked: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type PackageType = '1m' | '3m';
export type PaymentMethodType = 'bkash' | 'nagad';
export type PaymentStatusType = 'pending' | 'approved' | 'rejected';

export interface PaymentRequestRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  packageType: PackageType;
  durationDays: number;
  amountTk: number;
  method: PaymentMethodType;
  receiverNumber: string;
  senderNumber: string;
  trxId: string;
  status: PaymentStatusType;
  adminNote: string;
  createdAtMs: number;
  updatedAtMs: number;
}

function timestampToMs(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function generateReferCodeFromUid(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  let hash = 5381;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 33) ^ uid.charCodeAt(i);
  }
  const suffix = (hash >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4);
  const head = (clean.slice(0, 4) || 'USER').padEnd(4, 'X');
  return `GSW${head}${suffix}`.slice(0, 12);
}

export function computeEffectiveExpiresAtMs(profile: UserProfileRecord): number {
  return (
    profile.baseExpiresAtMs +
    (profile.trialDays + profile.referralBonusDays) * DAY_MS
  );
}

export function getRemainingDays(
  profile: UserProfileRecord | null,
  nowMs = Date.now()
): number {
  if (!profile) return 0;
  if (profile.lifetimeFree) return 99999;
  const diff = computeEffectiveExpiresAtMs(profile) - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / DAY_MS);
}

export function isUserAccessActive(
  profile: UserProfileRecord | null,
  nowMs = Date.now()
): boolean {
  if (!profile) return false;
  if (profile.isBlocked) return false;
  if (profile.lifetimeFree) return true;
  return computeEffectiveExpiresAtMs(profile) > nowMs;
}

export function loadCachedUserProfile(uid: string): UserProfileRecord | null {
  try {
    const raw = localStorage.getItem(`${USER_PROFILE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    return JSON.parse(raw) as UserProfileRecord;
  } catch {
    return null;
  }
}

function cacheUserProfile(profile: UserProfileRecord) {
  try {
    localStorage.setItem(
      `${USER_PROFILE_CACHE_PREFIX}${profile.uid}`,
      JSON.stringify(profile)
    );
  } catch {
    // Ignore cache quota error
  }
}

export function loadCachedAppSettings(): AppSettingsConfig {
  try {
    const raw = localStorage.getItem(APP_SETTINGS_CACHE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettingsConfig>;
    return {
      bkashNumber: parsed.bkashNumber || DEFAULT_APP_SETTINGS.bkashNumber,
      nagadNumber: parsed.nagadNumber || DEFAULT_APP_SETTINGS.nagadNumber,
      price1Month:
        typeof parsed.price1Month === 'number'
          ? parsed.price1Month
          : DEFAULT_APP_SETTINGS.price1Month,
      price3Months:
        typeof parsed.price3Months === 'number'
          ? parsed.price3Months
          : DEFAULT_APP_SETTINGS.price3Months,
      updatedAtMs: parsed.updatedAtMs ?? 0,
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

function cacheAppSettings(cfg: AppSettingsConfig) {
  try {
    localStorage.setItem(APP_SETTINGS_CACHE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

function mapUserProfileDoc(uid: string, data: Record<string, unknown>): UserProfileRecord {
  return {
    uid,
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    referCode: String(data.referCode ?? generateReferCodeFromUid(uid)),
    referredByCode: String(data.referredByCode ?? ''),
    referredByUid: String(data.referredByUid ?? ''),
    referralCount: Number(data.referralCount ?? 0),
    referralBonusDays: Number(data.referralBonusDays ?? 0),
    trialDays: Number(data.trialDays ?? 0),
    baseExpiresAtMs: timestampToMs(data.baseExpiresAt),
    lifetimeFree: Boolean(data.lifetimeFree),
    isBlocked: Boolean(data.isBlocked),
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

function mapPaymentRequestDoc(
  id: string,
  data: Record<string, unknown>
): PaymentRequestRecord {
  return {
    id,
    userId: String(data.userId ?? ''),
    userEmail: String(data.userEmail ?? ''),
    userName: String(data.userName ?? ''),
    packageType: data.packageType === '3m' ? '3m' : '1m',
    durationDays: Number(data.durationDays ?? 30),
    amountTk: Number(data.amountTk ?? 200),
    method: data.method === 'nagad' ? 'nagad' : 'bkash',
    receiverNumber: String(data.receiverNumber ?? ''),
    senderNumber: String(data.senderNumber ?? ''),
    trxId: String(data.trxId ?? ''),
    status:
      data.status === 'approved'
        ? 'approved'
        : data.status === 'rejected'
          ? 'rejected'
          : 'pending',
    adminNote: String(data.adminNote ?? ''),
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export async function ensureUserProfile(user: User): Promise<UserProfileRecord> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = clampStr(user.email, 160);
  const displayName = clampStr(user.displayName, 120);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const referCode = generateReferCodeFromUid(user.uid);
      const batch = writeBatch(db);
      batch.set(userRef, {
        uid: user.uid,
        email,
        displayName,
        referCode,
        referredByCode: '',
        referredByUid: '',
        referralCount: 0,
        referralBonusDays: 0,
        trialDays: 30,
        baseExpiresAt: serverTimestamp(),
        lifetimeFree: false,
        isBlocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'referCodes', referCode), {
        referCode,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      const now = Date.now();
      const created: UserProfileRecord = {
        uid: user.uid,
        email,
        displayName,
        referCode,
        referredByCode: '',
        referredByUid: '',
        referralCount: 0,
        referralBonusDays: 0,
        trialDays: 30,
        baseExpiresAtMs: now,
        lifetimeFree: false,
        isBlocked: false,
        createdAtMs: now,
        updatedAtMs: now,
      };
      cacheUserProfile(created);
      return created;
    }

    const existingProfile = mapUserProfileDoc(
      user.uid,
      snap.data() as Record<string, unknown>
    );

    // Sync profile email/name only if changed
    if (
      (email && existingProfile.email !== email) ||
      (displayName && existingProfile.displayName !== displayName)
    ) {
      await updateDoc(userRef, {
        email: email || existingProfile.email,
        displayName: displayName || existingProfile.displayName,
        updatedAt: serverTimestamp(),
      });
      existingProfile.email = email || existingProfile.email;
      existingProfile.displayName = displayName || existingProfile.displayName;
    }

    cacheUserProfile(existingProfile);
    return existingProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeMyUserProfile(
  uid: string,
  onChange: (profile: UserProfileRecord | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      const mapped = mapUserProfileDoc(uid, snap.data() as Record<string, unknown>);
      cacheUserProfile(mapped);
      onChange(mapped);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeAppSettings(
  onChange: (cfg: AppSettingsConfig) => void
): () => void {
  const path = 'appSettings/config';
  return onSnapshot(
    doc(db, 'appSettings', 'config'),
    (snap) => {
      if (!snap.exists()) {
        onChange(loadCachedAppSettings());
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const cfg: AppSettingsConfig = {
        bkashNumber: String(data.bkashNumber ?? DEFAULT_APP_SETTINGS.bkashNumber),
        nagadNumber: String(data.nagadNumber ?? DEFAULT_APP_SETTINGS.nagadNumber),
        price1Month: Number(data.price1Month ?? DEFAULT_APP_SETTINGS.price1Month),
        price3Months: Number(data.price3Months ?? DEFAULT_APP_SETTINGS.price3Months),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
      cacheAppSettings(cfg);
      onChange(cfg);
    },
    (error) => {
      console.warn('AppSettings read warning:', error.message);
      onChange(loadCachedAppSettings());
    }
  );
}

export async function saveAppSettings(
  cfg: Pick<
    AppSettingsConfig,
    'bkashNumber' | 'nagadNumber' | 'price1Month' | 'price3Months'
  >
): Promise<void> {
  const path = 'appSettings/config';
  try {
    await setDoc(doc(db, 'appSettings', 'config'), {
      bkashNumber: clampStr(cfg.bkashNumber.trim(), 30) || DEFAULT_APP_SETTINGS.bkashNumber,
      nagadNumber: clampStr(cfg.nagadNumber.trim(), 30) || DEFAULT_APP_SETTINGS.nagadNumber,
      price1Month: Math.max(0, Math.min(100000, Math.round(cfg.price1Month))),
      price3Months: Math.max(0, Math.min(100000, Math.round(cfg.price3Months))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function claimReferralCode(
  newUserUid: string,
  rawCode: string
): Promise<void> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6 || code.length > 16) {
    throw new Error('সঠিক Refer Code লিখুন।');
  }

  let ownerUid = '';
  try {
    const codeSnap = await getDoc(doc(db, 'referCodes', code));
    if (!codeSnap.exists()) {
      throw new Error('এই Refer Code টি পাওয়া যায়নি।');
    }
    ownerUid = String(codeSnap.data().ownerUid ?? '');
  } catch (error) {
    if (error instanceof Error && error.message.includes('পাওয়া যায়নি')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `referCodes/${code}`);
  }

  if (!ownerUid || ownerUid === newUserUid) {
    throw new Error('নিজের Refer Code নিজে ব্যবহার করা যাবে না।');
  }

  const userSnap = await getDoc(doc(db, 'users', newUserUid));
  if (!userSnap.exists()) {
    throw new Error('ইউজার প্রোফাইল পাওয়া যায়নি।');
  }
  if (String(userSnap.data().referredByUid ?? '') !== '') {
    throw new Error('আপনি আগেই একটি Refer Code ব্যবহার করেছেন।');
  }

  const path = `referrals/${newUserUid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'referrals', newUserUid), {
      newUserUid,
      referrerUid: ownerUid,
      referCode: code,
      bonusDays: 7,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', newUserUid), {
      referredByUid: ownerUid,
      referredByCode: code,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', ownerUid), {
      referralCount: increment(1),
      referralBonusDays: increment(7),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitPaymentRequest(params: {
  user: User;
  packageType: PackageType;
  amountTk: number;
  method: PaymentMethodType;
  receiverNumber: string;
  senderNumber: string;
  trxId: string;
}): Promise<PaymentRequestRecord> {
  const cleanTrx = clampStr(params.trxId.trim().toUpperCase(), 60);
  if (cleanTrx.length < 4) {
    throw new Error('সঠিক Transaction ID (TrxID) লিখুন।');
  }

  const reqId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const durationDays = params.packageType === '3m' ? 90 : 30;
  const amountTk = Math.max(0, Math.min(100000, Math.round(params.amountTk)));
  const receiverNumber = clampStr(params.receiverNumber.trim(), 30) || '01944527151';
  const senderNumber = clampStr(params.senderNumber.trim(), 30);
  const userEmail = clampStr(params.user.email, 160);
  const userName = clampStr(params.user.displayName, 120);
  const path = `paymentRequests/${reqId}`;

  try {
    await setDoc(doc(db, 'paymentRequests', reqId), {
      userId: params.user.uid,
      userEmail,
      userName,
      packageType: params.packageType,
      durationDays,
      amountTk,
      method: params.method,
      receiverNumber,
      senderNumber,
      trxId: cleanTrx,
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const now = Date.now();
    return {
      id: reqId,
      userId: params.user.uid,
      userEmail,
      userName,
      packageType: params.packageType,
      durationDays,
      amountTk,
      method: params.method,
      receiverNumber,
      senderNumber,
      trxId: cleanTrx,
      status: 'pending',
      adminNote: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeMyPaymentRequests(
  uid: string,
  onChange: (items: PaymentRequestRecord[]) => void
): () => void {
  const path = 'paymentRequests';
  const q = query(
    collection(db, path),
    where('userId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPaymentRequestDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/* =========================================================
 * ADMIN FIRESTORE OPERATIONS
 * ========================================================= */

export function subscribeAllUsersForAdmin(
  onChange: (users: UserProfileRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'users';
  const q = query(collection(db, path), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapUserProfileDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeAllPaymentRequestsForAdmin(
  onChange: (items: PaymentRequestRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'paymentRequests';
  const q = query(collection(db, path), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPaymentRequestDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function adminApprovePaymentRequest(
  req: PaymentRequestRecord,
  cachedTargetUser?: UserProfileRecord
): Promise<void> {
  const path = `paymentRequests/${req.id}`;
  try {
    let targetUser = cachedTargetUser;
    if (!targetUser) {
      const snap = await getDoc(doc(db, 'users', req.userId));
      if (!snap.exists()) {
        throw new Error('User profile not found for this payment.');
      }
      targetUser = mapUserProfileDoc(req.userId, snap.data() as Record<string, unknown>);
    }

    const currentEff = computeEffectiveExpiresAtMs(targetUser);
    const baseStart = Math.max(currentEff, Date.now());
    const newEff = baseStart + req.durationDays * DAY_MS;
    const newBaseMs = newEff - targetUser.referralBonusDays * DAY_MS;

    const batch = writeBatch(db);
    batch.update(doc(db, 'paymentRequests', req.id), {
      status: 'approved',
      adminNote: 'Approved',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', targetUser.uid), {
      trialDays: 0,
      baseExpiresAt: Timestamp.fromMillis(newBaseMs),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminRejectPaymentRequest(
  reqId: string,
  adminNote = 'Rejected'
): Promise<void> {
  const path = `paymentRequests/${reqId}`;
  try {
    await updateDoc(doc(db, 'paymentRequests', reqId), {
      status: 'rejected',
      adminNote: clampStr(adminNote, 200) || 'Rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminToggleUserLifetimeFree(
  uid: string,
  lifetimeFree: boolean
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lifetimeFree,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminToggleUserBlocked(
  uid: string,
  isBlocked: boolean
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isBlocked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminAdjustUserExpiryDays(
  user: UserProfileRecord,
  deltaDays: number
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const currentEff = computeEffectiveExpiresAtMs(user);
    const anchor = deltaDays > 0 && currentEff < Date.now() ? Date.now() : currentEff;
    const newEff = anchor + deltaDays * DAY_MS;
    const newBaseMs = newEff - user.referralBonusDays * DAY_MS;
    await updateDoc(doc(db, 'users', user.uid), {
      trialDays: 0,
      baseExpiresAt: Timestamp.fromMillis(newBaseMs),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetUserExpiryDate(
  user: UserProfileRecord,
  targetMs: number
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const newBaseMs = targetMs - user.referralBonusDays * DAY_MS;
    await updateDoc(doc(db, 'users', user.uid), {
      trialDays: 0,
      baseExpiresAt: Timestamp.fromMillis(newBaseMs),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* =========================================================
 * PACKING LIST CLOUD STORAGE
 * ========================================================= */

export interface ColumnDefRecord {
  id: string;
  label: string;
  headerBg: string;
  isSize?: boolean;
  editableHeader?: boolean;
}

export interface PackingListDataPayload {
  style: string;
  po: string;
  buyer: string;
  order: string;
  shipQty: string;
  color: string;
  rowCount: number;
  sizes: string[];
  sizeQtyValues: string[];
  sizeCtnValues: string[];
  columns: ColumnDefRecord[];
  rows: Record<string, string>[];
  totalRow: Record<string, string>;
  totalDashRow: Record<string, string>;
}

export interface SavedPackingList extends PackingListDataPayload {
  id: string;
  ownerId: string;
  fileName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DraftPackingList extends PackingListDataPayload {
  activeRecordId: string;
  zoom: number;
  updatedAtMs: number;
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function sanitizePayload(data: PackingListDataPayload): PackingListDataPayload {
  const sizes = (data.sizes.length > 0 ? data.sizes : ['S'])
    .slice(0, 15)
    .map((s) => clampStr(s, 30) || '-');
  const sizeQtyValues = data.sizeQtyValues
    .slice(0, 15)
    .map((v) => clampStr(v, 30));
  const sizeCtnValues = data.sizeCtnValues
    .slice(0, 15)
    .map((v) => clampStr(v, 30));
  const columns = (data.columns.length >= 2 ? data.columns : [
    { id: 'color', label: 'COLOR', headerBg: '#FB923C' },
    { id: 'total', label: 'TOTAL', headerBg: '#F87171' },
  ])
    .slice(0, 20)
    .map((c) => ({
      id: clampStr(c.id, 40),
      label: clampStr(c.label, 30),
      headerBg: clampStr(c.headerBg, 20),
      isSize: Boolean(c.isSize),
      editableHeader: Boolean(c.editableHeader),
    }));

  const rows = (data.rows.length > 0 ? data.rows : [{}])
    .slice(0, 50)
    .map((r) => {
      const clean: Record<string, string> = {};
      for (const col of columns) {
        clean[col.id] = clampStr(r[col.id], 60);
      }
      if (r.__t === '1' || r.__t === '2') {
        clean.__t = r.__t;
      }
      return clean;
    });

  const cleanTotal: Record<string, string> = {};
  const cleanTotalDash: Record<string, string> = {};
  for (const col of columns) {
    cleanTotal[col.id] = clampStr(data.totalRow[col.id], 60);
    cleanTotalDash[col.id] = clampStr(data.totalDashRow[col.id], 60);
  }

  return {
    style: clampStr(data.style, 100),
    po: clampStr(data.po, 100),
    buyer: clampStr(data.buyer, 120),
    order: clampStr(data.order, 100),
    shipQty: clampStr(data.shipQty, 60),
    color: clampStr(data.color, 120),
    rowCount: Math.min(50, Math.max(1, Math.round(data.rowCount || rows.length))),
    sizes,
    sizeQtyValues,
    sizeCtnValues,
    columns,
    rows,
    totalRow: cleanTotal,
    totalDashRow: cleanTotalDash,
  };
}

export function formatRecordFileName(style: string, po: string): string {
  const s = style.trim();
  const p = po.trim();
  if (s && p) return `${s} - ${p}`.slice(0, 200);
  if (s) return `Style: ${s}`.slice(0, 200);
  if (p) return `PO: ${p}`.slice(0, 200);
  return 'Untitled Packing List';
}

export async function savePackingListToCloud(
  uid: string,
  recordId: string,
  payload: PackingListDataPayload,
  isExistingRecord: boolean
): Promise<SavedPackingList> {
  const clean = sanitizePayload(payload);
  const fileName = formatRecordFileName(clean.style, clean.po);
  const path = `packingLists/${recordId}`;

  try {
    const ref = doc(db, 'packingLists', recordId);
    if (isExistingRecord) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        await setDoc(ref, {
          ownerId: String(existingData.ownerId ?? uid),
          fileName,
          ...clean,
          createdAt: existingData.createdAt,
          updatedAt: serverTimestamp(),
        });
        return {
          id: recordId,
          ownerId: String(existingData.ownerId ?? uid),
          fileName,
          ...clean,
          createdAtMs: timestampToMs(existingData.createdAt),
          updatedAtMs: Date.now(),
        };
      }
    }

    await setDoc(ref, {
      ownerId: uid,
      fileName,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: recordId,
      ownerId: uid,
      fileName,
      ...clean,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingRecord ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function loadUserHistoryFromCloud(
  uid: string
): Promise<SavedPackingList[]> {
  const path = 'packingLists';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    const items: SavedPackingList[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        fileName: String(data.fileName ?? 'Untitled Packing List'),
        style: String(data.style ?? ''),
        po: String(data.po ?? ''),
        buyer: String(data.buyer ?? ''),
        order: String(data.order ?? ''),
        shipQty: String(data.shipQty ?? ''),
        color: String(data.color ?? ''),
        rowCount: Number(data.rowCount ?? 15),
        sizes: Array.isArray(data.sizes) ? data.sizes : [...['S', 'M', 'L', 'XL', 'XXL']],
        sizeQtyValues: Array.isArray(data.sizeQtyValues) ? data.sizeQtyValues : [],
        sizeCtnValues: Array.isArray(data.sizeCtnValues) ? data.sizeCtnValues : [],
        columns: Array.isArray(data.columns) ? data.columns : [],
        rows: Array.isArray(data.rows) ? data.rows : [],
        totalRow: (data.totalRow as Record<string, string>) ?? {},
        totalDashRow: (data.totalDashRow as Record<string, string>) ?? {},
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    });
    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteHistoryRecordFromCloud(recordId: string): Promise<void> {
  const path = `packingLists/${recordId}`;
  try {
    await deleteDoc(doc(db, 'packingLists', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDraftToCloud(
  uid: string,
  activeRecordId: string,
  zoom: number,
  payload: PackingListDataPayload
): Promise<void> {
  const clean = sanitizePayload(payload);
  const path = `users/${uid}/drafts/current`;
  try {
    await setDoc(doc(db, 'users', uid, 'drafts', 'current'), {
      ownerId: uid,
      activeRecordId: clampStr(activeRecordId, 128),
      zoom: Math.min(300, Math.max(50, Math.round(zoom))),
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadDraftFromCloud(
  uid: string
): Promise<DraftPackingList | null> {
  const path = `users/${uid}/drafts/current`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'drafts', 'current'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      activeRecordId: String(data.activeRecordId ?? ''),
      zoom: Number(data.zoom ?? 100),
      style: String(data.style ?? ''),
      po: String(data.po ?? ''),
      buyer: String(data.buyer ?? ''),
      order: String(data.order ?? ''),
      shipQty: String(data.shipQty ?? ''),
      color: String(data.color ?? ''),
      rowCount: Number(data.rowCount ?? 15),
      sizes: Array.isArray(data.sizes) ? data.sizes : ['S', 'M', 'L', 'XL', 'XXL'],
      sizeQtyValues: Array.isArray(data.sizeQtyValues) ? data.sizeQtyValues : [],
      sizeCtnValues: Array.isArray(data.sizeCtnValues) ? data.sizeCtnValues : [],
      columns: Array.isArray(data.columns) ? data.columns : [],
      rows: Array.isArray(data.rows) ? data.rows : [],
      totalRow: (data.totalRow as Record<string, string>) ?? {},
      totalDashRow: (data.totalDashRow as Record<string, string>) ?? {},
      updatedAtMs: timestampToMs(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteDraftFromCloud(uid: string): Promise<void> {
  const path = `users/${uid}/drafts/current`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'drafts', 'current'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
