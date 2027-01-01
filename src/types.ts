export type ViewKey =
  | 'overview'
  | 'clients'
  | 'segments'
  | 'prompts'
  | 'machines'
  | 'licenses'
  | 'catalog_admin'
  | 'ads_admin'
  | 'audit'
  | 'server_config'
  | 'users';

export type PublicRoute = 'entry' | 'catalog' | 'community' | 'admin';

export type PortalPurpose = 'installer' | 'advertiser' | '';

export interface PortalUserProfile {
  id?: number;
  email: string;
  fullName: string;
  purpose: PortalPurpose;
}

export interface ServerSettingsRow {
  id: string;
  internalServerUrl: string;
  externalServerUrl: string;
  autoDetectFallback: boolean;
  pgHostHint: string;
  pgPortHint: string;
  pgDbHint: string;
  pgSslMode: string;
  githubActionsRepo: string;
  githubActionsWorkflow: string;
  smtpHost: string;
  smtpPort: string;
  smtpFrom: string;
  webhookAlertUrl: string;
  notes: string;
  updatedByEmail: string;
  updatedAt?: string;
}

export interface ServerConfigResponse {
  settings: ServerSettingsRow;
  detectedExternalUrl: string;
  detectedInternalIps: string[];
  effectiveUrls: {
    internalServerUrl: string;
    externalServerUrl: string;
  };
  environment: {
    sqlHostSet: boolean;
    sqlHostMasked: string;
    sqlDbName: string;
    sqlUserSet: boolean;
    sqlPasswordSet: boolean;
    appUrlSet: boolean;
    masterKeySet: boolean;
    hmacSecretSet: boolean;
    geminiKeySet: boolean;
    githubTokenSet: boolean;
    smtpPassSet: boolean;
  };
}

export interface CheironUser {
  id: number;
  uid?: string | null;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  phoneHint: string;
  totpEnabled: boolean;
  addedByEmail?: string;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface ClientRow {
  id: number;
  code: string;
  name: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  department: string;
  notes: string;
  billingStatus: string;
  createdAt: string;
}

export interface PromptRow {
  id: number;
  code: string;
  name: string;
  language: string;
  version: string;
  systemPrompt: string;
  userPromptTemplate: string;
  notes: string;
  isDefault: boolean;
  updatedAt: string;
}

export interface SegmentRow {
  id: number;
  slug: string;
  name: string;
  language: string;
  version: string;
  description: string;
  clientId: number | null;
  clientName: string | null;
  promptId: number | null;
  promptName: string | null;
  originalSource: string;
  protectedSource: string;
  obfuscationLevel: string;
  checkpoints: string[];
  downloadCount: number;
  isActive: boolean;
  isPublicCatalog: boolean;
  publicCategory: string;
  shortPitch: string;
  priceMonthlyCents: number;
  priceAnnualCents: number;
  currency: string;
  allowFreeLicense: boolean;
  targetOs: string;
  updatedAt: string;
}

export interface MachineRow {
  id: number;
  machineCode: string;
  clientId: number | null;
  clientName: string | null;
  cpuIdMasked: string;
  cpuIdHashShort: string;
  hostname: string;
  osName: string;
  osVersion: string;
  architecture: string;
  cpuModel: string;
  ramGb: string;
  macHash: string;
  ipAddress: string;
  geoLocation: string;
  department: string;
  area: string;
  description: string;
  profession?: string;
  medicalSpecialty?: string;
  facilityType?: string;
  marketingConsent?: boolean;
  activeUsersEstimate?: number;
  encryptionKeyId: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface LicenseRow {
  id: number;
  licenseKey: string;
  machineId: number;
  segmentId: number;
  clientId: number | null;
  status: string;
  planType?: string;
  adsEnabled?: boolean;
  expiresAt: string | null;
  notes: string;
  updatedByEmail: string;
  updatedAt: string;
  machineCode: string;
  hostname: string;
  cpuIdMasked: string;
  department: string;
  segmentName: string;
  segmentLanguage: string;
  segmentVersion: string;
  clientName: string | null;
}

export interface BuildRow {
  id: number;
  buildCode: string;
  licenseId: number;
  language: string;
  targetFilename: string;
  sha256Checksum: string;
  obfuscationLevel: string;
  createdByEmail: string;
  createdAt: string;
  machineCode: string;
  hostname: string;
  segmentName: string;
  licenseKey: string;
}

export interface VerificationLogRow {
  id: number;
  eventType: string;
  cpuMatch: boolean;
  licenseStatusSnapshot: string;
  checkpointName: string;
  ipAddress: string;
  geoLocation?: string;
  details: string;
  createdAt: string;
  machineCode: string | null;
  hostname: string | null;
  segmentName: string | null;
  licenseKey?: string | null;
}

export interface DashboardData {
  stats: {
    clients: number;
    segments: number;
    machines: number;
    activeLicenses: number;
    totalLicenses: number;
    violations: number;
    builds: number;
  };
  chart: Array<{ day: string; ok: number; blocked: number; probes: number }>;
  recentLogs: VerificationLogRow[];
}

export interface PublicCatalogItem {
  id: number;
  slug: string;
  name: string;
  language: string;
  version: string;
  description: string;
  publicCategory: string;
  shortPitch: string;
  priceMonthlyCents: number;
  priceAnnualCents: number;
  currency: string;
  allowFreeLicense: boolean;
  targetOs: string;
  downloadCount: number;
}

export interface PaymentProviderRow {
  id?: number;
  code: string;
  displayName: string;
  providerType: string;
  isEnabled?: boolean;
  environment: string;
  merchantId: string;
  publicKeyHint?: string;
  webhookUrl?: string;
  instructions: string;
  sortOrder?: number;
}

export interface CatalogOrderRow {
  id: number;
  orderCode: string;
  segmentId: number;
  segmentName?: string;
  planType: string;
  amountCents: number;
  currency: string;
  paymentMethodCode: string;
  paymentReference: string;
  paymentStatus: string;
  buyerName: string;
  buyerEmail: string;
  organization: string;
  profession: string;
  medicalSpecialty: string;
  facilityType: string;
  targetOs: string;
  fulfillmentStatus: string;
  machineCode?: string | null;
  buildCode?: string | null;
  createdAt: string;
}

export interface AdCampaignRow {
  id: number;
  campaignCode: string;
  sponsorName: string;
  sponsorEmail: string;
  sponsorPhone: string;
  title: string;
  bodyText: string;
  mediaFormat: string;
  mediaUrl: string;
  clickUrl: string;
  targetProfessions: string;
  targetSpecialties: string;
  durationDays: number;
  budgetCents: number;
  currency: string;
  paymentMethodCode: string;
  paymentReference: string;
  paymentStatus: string;
  approvalStatus: string;
  impressionsCount: number;
  clicksCount: number;
  approvedByEmail: string;
  createdAt: string;
}

export interface CommunityData {
  stats: {
    activeModules: number;
    freeAdReachModules: number;
    loggedUsers: number;
  };
  professions: Array<{ label: string; count: number }>;
  specialties: Array<{ label: string; count: number }>;
  approvedAds: Array<{
    id: number;
    campaignCode: string;
    sponsorName: string;
    title: string;
    bodyText: string;
    mediaFormat: string;
    mediaUrl: string;
    clickUrl: string;
    targetSpecialties: string;
    impressionsCount: number;
  }>;
  paymentProviders: PaymentProviderRow[];
}

export function formatMoney(cents: number, currency = 'USD'): string {
  const val = (cents || 0) / 100;
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
    }).format(val);
  } catch {
    return `$${val.toFixed(2)} ${currency}`;
  }
}

export function formatEventLabel(eventType: string): string {
  switch (eventType) {
    case 'startup_check':
      return 'Arranque autorizado';
    case 'critical_point':
      return 'Punto crítico OK';
    case 'hardware_mismatch':
      return 'Procesador distinto';
    case 'license_inactive':
      return 'Licencia inactiva';
    case 'probe_registered':
      return 'Equipo registrado';
    case 'build_compiled':
      return 'Artefacto compilado';
    case 'auth_denied':
      return 'Acceso denegado';
    case 'license_toggled':
      return 'Estado actualizado';
    default:
      return eventType;
  }
}

export function formatLanguageLabel(lang: string): string {
  switch (lang.toLowerCase()) {
    case 'python':
      return 'Python';
    case 'html':
      return 'HTML / Web';
    case 'appscript':
      return 'Apps Script';
    case 'javascript':
      return 'JavaScript';
    case 'powershell':
      return 'PowerShell';
    case 'bash':
      return 'Bash / Shell';
    default:
      return 'Otro';
  }
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case 'owner':
      return 'Propietario';
    case 'admin':
      return 'Administrador';
    case 'operator':
      return 'Operador';
    default:
      return 'Consulta';
  }
}

export function formatPlanLabel(plan?: string): string {
  switch (plan) {
    case 'free':
      return 'Licencia abierta (con anuncios)';
    case 'annual':
      return 'Suscripción anual';
    case 'enterprise':
      return 'Empresarial';
    default:
      return 'Suscripción mensual';
  }
}

export function formatAdFormatLabel(fmt: string): string {
  switch (fmt) {
    case 'image':
      return 'Imagen / Banner';
    case 'video':
      return 'Video promocional';
    case 'banner_link':
      return 'Enlace patrocinado';
    default:
      return 'Tip clínico / Texto';
  }
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface ActiveUserSessionRow {
  id: number;
  licenseId: number;
  licenseKey: string;
  planType: string;
  machineId: number | null;
  machineCode: string;
  hostname: string;
  segmentName: string;
  userEmail: string;
  userName: string;
  profession: string;
  medicalSpecialty: string;
  centerName: string;
  department: string;
  area: string;
  ipAddress: string;
  status: string;
  isOnlineNow: boolean;
  checkpointName: string;
  loginCount: number;
  connectedAt: string;
  lastHeartbeatAt: string;
  disconnectedAt: string | null;
}

export interface ActiveUsersSummaryResponse {
  windowMinutes: number;
  onlineCount: number;
  uniqueOnlineEmails: number;
  freeOnlineCount: number;
  totalSessions: number;
  byProfession: Array<{ label: string; online: number; total: number }>;
  bySpecialty: Array<{ label: string; online: number; total: number }>;
  byCenter: Array<{ label: string; online: number; total: number }>;
  sessions: ActiveUserSessionRow[];
}

