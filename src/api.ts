import type {
  FactoryUser,
  PackageId,
  PackagePricingConfig,
  PaymentHistoryItem,
  SavedPackingRecord,
  SavedStoreRecord,
  UserTemplateSettings,
} from './types';

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'fetch',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    credentials: 'same-origin',
    signal: options.signal,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const errMsg =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return parsed as T;
}

/* ---------- User Auth ---------- */

export interface AuthResponse {
  token: string;
  user: FactoryUser;
  settings: UserTemplateSettings;
  config: PackagePricingConfig;
}

export function apiSignup(payload: {
  name: string;
  mobile: string;
  password: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: payload,
  });
}

export function apiLogin(payload: {
  mobile: string;
  password: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: payload,
  });
}

export function apiFetchMe(token?: string | null): Promise<{
  user: FactoryUser;
  settings: UserTemplateSettings;
  config: PackagePricingConfig;
}> {
  return apiRequest('/api/auth/me', { token });
}

export function apiLogout(token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest('/api/auth/logout', { method: 'POST', token });
}

/* ---------- Package Pricing & Payments ---------- */

export function apiGetPackageConfig(): Promise<PackagePricingConfig> {
  return apiRequest('/api/packages/config');
}

export function apiBuyPackage(
  token: string | null,
  payload: {
    packageType: PackageId;
    method: 'bkash' | 'nagad';
    senderNumber: string;
    trxId: string;
  }
): Promise<{ user: FactoryUser; payment: PaymentHistoryItem }> {
  return apiRequest('/api/packages/buy', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiGetMyPayments(token: string | null): Promise<PaymentHistoryItem[]> {
  return apiRequest('/api/packages/my-history', { token });
}

/* ---------- User Template Settings ---------- */

export function apiSaveUserSettings(
  token: string | null,
  settings: UserTemplateSettings
): Promise<UserTemplateSettings> {
  return apiRequest('/api/user-settings', {
    method: 'PUT',
    token,
    body: settings,
  });
}

/* ---------- Packing Lists ---------- */

export function apiGetPackingLists(token: string | null): Promise<SavedPackingRecord[]> {
  return apiRequest('/api/packing-lists', { token });
}

export function apiSavePackingList(
  token: string | null,
  record: SavedPackingRecord
): Promise<SavedPackingRecord> {
  return apiRequest(`/api/packing-lists/${encodeURIComponent(record.id)}`, {
    method: 'PUT',
    token,
    body: record,
  });
}

export function apiDeletePackingList(
  token: string | null,
  id: string
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/packing-lists/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  });
}

export interface ParsedPackingPhotoResponse {
  header?: {
    buyer?: string;
    style?: string;
    po?: string;
    order?: string;
    shipQty?: string;
    color?: string;
    date?: string;
    ctnNo?: string;
  };
  sizes?: string[];
  rows?: Array<{
    color?: string;
    gw?: string;
    nw?: string;
    ctnNo?: string;
    ctn?: string;
    sizeQuantities?: string[];
    total?: string;
  }>;
  unclearFields?: string[];
}

export function apiParsePackingList(
  token: string | null,
  payload: {
    files: Array<{ name: string; mimeType: string; base64Data: string }>;
    targetSizes: string[];
  },
  signal?: AbortSignal
): Promise<ParsedPackingPhotoResponse> {
  return apiRequest<ParsedPackingPhotoResponse>('/api/parse-packing-list', {
    method: 'POST',
    token,
    body: payload,
    signal,
  });
}

/* ---------- Store Lists ---------- */

export function apiGetStoreLists(token: string | null): Promise<SavedStoreRecord[]> {
  return apiRequest('/api/store-lists', { token });
}

export function apiSaveStoreList(
  token: string | null,
  record: SavedStoreRecord
): Promise<SavedStoreRecord> {
  return apiRequest(`/api/store-lists/${encodeURIComponent(record.id)}`, {
    method: 'PUT',
    token,
    body: record,
  });
}

export function apiDeleteStoreList(
  token: string | null,
  id: string
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/store-lists/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  });
}

/* ---------- Admin API ---------- */

export function apiAdminStatus(): Promise<{
  configuredViaEnv: boolean;
  needsSetup: boolean;
}> {
  return apiRequest('/api/admin/status');
}

export function apiAdminSetup(password: string): Promise<{ token: string }> {
  return apiRequest('/api/admin/setup', {
    method: 'POST',
    body: { password },
  });
}

export function apiAdminLogin(password: string): Promise<{ token: string }> {
  return apiRequest('/api/admin/login', {
    method: 'POST',
    body: { password },
  });
}

export function apiAdminLogout(token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/logout', { method: 'POST', token });
}

export function apiAdminChangePassword(
  token: string | null,
  newPassword: string
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/change-password', {
    method: 'POST',
    token,
    body: { newPassword },
  });
}

export interface AdminOverviewResponse {
  users: FactoryUser[];
  payments: PaymentHistoryItem[];
  config: PackagePricingConfig;
  stats: {
    totalUsers: number;
    activeUsers: number;
    expiredOrOffUsers: number;
    totalRevenueTk: number;
    totalPackingLists: number;
    totalStoreLists: number;
  };
}

export function apiAdminOverview(token: string | null): Promise<AdminOverviewResponse> {
  return apiRequest('/api/admin/overview', { token });
}

export function apiAdminExtendUser(
  token: string | null,
  userId: string,
  payload: { deltaDays?: number; exactExpiresAtMs?: number; packageName?: string }
): Promise<FactoryUser> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(userId)}/extend`, {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiAdminToggleFreeAccess(
  token: string | null,
  userId: string,
  freeAccess: boolean
): Promise<FactoryUser> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(userId)}/free-access`, {
    method: 'POST',
    token,
    body: { freeAccess },
  });
}

export function apiAdminToggleActive(
  token: string | null,
  userId: string,
  isActive: boolean
): Promise<FactoryUser> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(userId)}/toggle-active`, {
    method: 'POST',
    token,
    body: { isActive },
  });
}

export function apiAdminDeleteUser(
  token: string | null,
  userId: string
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    token,
  });
}

export function apiAdminUpdateConfig(
  token: string | null,
  config: PackagePricingConfig
): Promise<PackagePricingConfig> {
  return apiRequest('/api/admin/config', {
    method: 'PUT',
    token,
    body: config,
  });
}
