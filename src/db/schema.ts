import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const authorizedUsers = pgTable('authorized_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default(''),
  role: text('role').notNull().default('operator'), // 'owner' | 'admin' | 'operator' | 'viewer'
  isActive: boolean('is_active').notNull().default(true),
  phoneHint: text('phone_hint').notNull().default(''),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpSecretEnc: text('totp_secret_enc'),
  addedByEmail: text('added_by_email').notNull().default('system'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clients = pgTable('clients', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  contactName: text('contact_name').notNull().default(''),
  contactEmail: text('contact_email').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  department: text('department').notNull().default(''),
  notes: text('notes').notNull().default(''),
  billingStatus: text('billing_status').notNull().default('pending_module'),
  createdByEmail: text('created_by_email').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hardeningPrompts = pgTable('hardening_prompts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  language: text('language').notNull(),
  version: text('version').notNull().default('1.0'),
  systemPrompt: text('system_prompt').notNull(),
  userPromptTemplate: text('user_prompt_template').notNull(),
  notes: text('notes').notNull().default(''),
  isDefault: boolean('is_default').notNull().default(false),
  createdByEmail: text('created_by_email').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const codeSegments = pgTable('code_segments', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  language: text('language').notNull(),
  version: text('version').notNull().default('1.0.0'),
  description: text('description').notNull().default(''),
  clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
  promptId: integer('prompt_id').references(() => hardeningPrompts.id, { onDelete: 'set null' }),
  originalSource: text('original_source').notNull(),
  protectedSource: text('protected_source').notNull().default(''),
  obfuscationLevel: text('obfuscation_level').notNull().default('high'),
  verificationCheckpoints: text('verification_checkpoints').notNull().default('["arranque","modulo_principal"]'),
  downloadCount: integer('download_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  // Public catalog & pricing fields
  isPublicCatalog: boolean('is_public_catalog').notNull().default(false),
  publicCategory: text('public_category').notNull().default('Clínica General'),
  shortPitch: text('short_pitch').notNull().default(''),
  priceMonthlyCents: integer('price_monthly_cents').notNull().default(0),
  priceAnnualCents: integer('price_annual_cents').notNull().default(0),
  currency: text('currency').notNull().default('USD'),
  allowFreeLicense: boolean('allow_free_license').notNull().default(false),
  targetOs: text('target_os').notNull().default('Windows / Linux / macOS'),
  createdByEmail: text('created_by_email').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const machines = pgTable('machines', {
  id: serial('id').primaryKey(),
  machineCode: text('machine_code').notNull().unique(),
  clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
  cpuIdHash: text('cpu_id_hash').notNull(),
  cpuIdMasked: text('cpu_id_masked').notNull(),
  hostname: text('hostname').notNull(),
  osName: text('os_name').notNull().default(''),
  osVersion: text('os_version').notNull().default(''),
  architecture: text('architecture').notNull().default(''),
  cpuModel: text('cpu_model').notNull().default(''),
  ramGb: text('ram_gb').notNull().default(''),
  macHash: text('mac_hash').notNull().default(''),
  ipAddress: text('ip_address').notNull().default(''),
  geoLocation: text('geo_location').notNull().default(''),
  department: text('department').notNull().default(''),
  area: text('area').notNull().default(''),
  description: text('description').notNull().default(''),
  // Voluntary clinical / marketing profile (no patient data)
  profession: text('profession').notNull().default(''),
  medicalSpecialty: text('medical_specialty').notNull().default(''),
  facilityType: text('facility_type').notNull().default(''),
  marketingConsent: boolean('marketing_consent').notNull().default(false),
  activeUsersEstimate: integer('active_users_estimate').notNull().default(1),
  rawSpecsEncrypted: text('raw_specs_encrypted').notNull().default(''),
  encryptionKeyId: text('encryption_key_id').notNull().default('env-v1'),
  firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
});

export const licenses = pgTable('licenses', {
  id: serial('id').primaryKey(),
  licenseKey: text('license_key').notNull().unique(),
  machineId: integer('machine_id')
    .references(() => machines.id, { onDelete: 'cascade' })
    .notNull(),
  segmentId: integer('segment_id')
    .references(() => codeSegments.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('active'), // 'active' | 'inactive' | 'suspended' | 'revoked'
  planType: text('plan_type').notNull().default('monthly'), // 'free' | 'monthly' | 'annual' | 'enterprise'
  adsEnabled: boolean('ads_enabled').notNull().default(false),
  loggedUsersCount: integer('logged_users_count').notNull().default(0),
  targetOs: text('target_os').notNull().default(''),
  orderId: integer('order_id'),
  serverUrlEncrypted: text('server_url_encrypted').notNull().default(''),
  expiresAt: timestamp('expires_at'),
  maxChecksPerDay: integer('max_checks_per_day').notNull().default(200),
  notes: text('notes').notNull().default(''),
  activatedAt: timestamp('activated_at'),
  deactivatedAt: timestamp('deactivated_at'),
  updatedByEmail: text('updated_by_email').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const compiledBuilds = pgTable('compiled_builds', {
  id: serial('id').primaryKey(),
  buildCode: text('build_code').notNull().unique(),
  licenseId: integer('license_id')
    .references(() => licenses.id, { onDelete: 'cascade' })
    .notNull(),
  machineId: integer('machine_id')
    .references(() => machines.id, { onDelete: 'cascade' })
    .notNull(),
  segmentId: integer('segment_id')
    .references(() => codeSegments.id, { onDelete: 'cascade' })
    .notNull(),
  language: text('language').notNull(),
  targetFilename: text('target_filename').notNull(),
  sha256Checksum: text('sha256_checksum').notNull(),
  encryptedServerUrl: text('encrypted_server_url').notNull(),
  obfuscationLevel: text('obfuscation_level').notNull().default('high'),
  compiledSource: text('compiled_source').notNull(),
  createdByEmail: text('created_by_email').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const verificationLogs = pgTable('verification_logs', {
  id: serial('id').primaryKey(),
  licenseId: integer('license_id').references(() => licenses.id, { onDelete: 'set null' }),
  machineId: integer('machine_id').references(() => machines.id, { onDelete: 'set null' }),
  segmentId: integer('segment_id').references(() => codeSegments.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  cpuMatch: boolean('cpu_match').notNull().default(true),
  licenseStatusSnapshot: text('license_status_snapshot').notNull().default('active'),
  checkpointName: text('checkpoint_name').notNull().default('arranque'),
  ipAddress: text('ip_address').notNull().default(''),
  geoLocation: text('geo_location').notNull().default(''),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const billingRecords = pgTable('billing_records', {
  id: serial('id').primaryKey(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  licenseId: integer('license_id').references(() => licenses.id, { onDelete: 'set null' }),
  invoiceRef: text('invoice_ref').notNull().default(''),
  concept: text('concept').notNull(),
  amountCents: integer('amount_cents').notNull().default(0),
  currency: text('currency').notNull().default('USD'),
  status: text('status').notNull().default('future_module'),
  periodLabel: text('period_label').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentProviders = pgTable('payment_providers', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  displayName: text('display_name').notNull(),
  providerType: text('provider_type').notNull().default('custom'), // 'wallet' | 'card' | 'transfer' | 'custom'
  isEnabled: boolean('is_enabled').notNull().default(false),
  environment: text('environment').notNull().default('TEST'), // 'TEST' | 'PRODUCTION'
  merchantId: text('merchant_id').notNull().default(''),
  publicKeyHint: text('public_key_hint').notNull().default(''),
  webhookUrl: text('webhook_url').notNull().default(''),
  instructions: text('instructions').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(10),
  updatedByEmail: text('updated_by_email').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const catalogOrders = pgTable('catalog_orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  segmentId: integer('segment_id')
    .references(() => codeSegments.id, { onDelete: 'cascade' })
    .notNull(),
  planType: text('plan_type').notNull().default('monthly'), // 'free' | 'monthly' | 'annual'
  amountCents: integer('amount_cents').notNull().default(0),
  currency: text('currency').notNull().default('USD'),
  paymentMethodCode: text('payment_method_code').notNull().default('google_pay'),
  paymentReference: text('payment_reference').notNull().default(''),
  paymentStatus: text('payment_status').notNull().default('pending_payment'), // 'pending_payment' | 'paid' | 'failed'
  buyerName: text('buyer_name').notNull(),
  buyerEmail: text('buyer_email').notNull(),
  buyerPhone: text('buyer_phone').notNull().default(''),
  organization: text('organization').notNull().default(''),
  profession: text('profession').notNull().default(''),
  medicalSpecialty: text('medical_specialty').notNull().default(''),
  facilityType: text('facility_type').notNull().default(''),
  targetOs: text('target_os').notNull().default('Windows'),
  registrationToken: text('registration_token').notNull().default(''),
  machineId: integer('machine_id').references(() => machines.id, { onDelete: 'set null' }),
  licenseId: integer('license_id').references(() => licenses.id, { onDelete: 'set null' }),
  buildId: integer('build_id').references(() => compiledBuilds.id, { onDelete: 'set null' }),
  fulfillmentStatus: text('fulfillment_status').notNull().default('awaiting_payment'), // 'awaiting_payment' | 'awaiting_probe' | 'compiled_ready'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adCampaigns = pgTable('ad_campaigns', {
  id: serial('id').primaryKey(),
  campaignCode: text('campaign_code').notNull().unique(),
  sponsorName: text('sponsor_name').notNull(),
  sponsorEmail: text('sponsor_email').notNull(),
  sponsorPhone: text('sponsor_phone').notNull().default(''),
  title: text('title').notNull(),
  bodyText: text('body_text').notNull(),
  mediaFormat: text('media_format').notNull().default('tip_text'), // 'tip_text' | 'image' | 'video' | 'banner_link'
  mediaUrl: text('media_url').notNull().default(''),
  clickUrl: text('click_url').notNull().default(''),
  targetProfessions: text('target_professions').notNull().default(''),
  targetSpecialties: text('target_specialties').notNull().default(''),
  durationDays: integer('duration_days').notNull().default(15),
  budgetCents: integer('budget_cents').notNull().default(0),
  currency: text('currency').notNull().default('USD'),
  paymentMethodCode: text('payment_method_code').notNull().default('google_pay'),
  paymentReference: text('payment_reference').notNull().default(''),
  paymentStatus: text('payment_status').notNull().default('pending_payment'), // 'pending_payment' | 'paid'
  approvalStatus: text('approval_status').notNull().default('pending_review'), // 'pending_review' | 'approved' | 'rejected' | 'paused'
  impressionsCount: integer('impressions_count').notNull().default(0),
  clicksCount: integer('clicks_count').notNull().default(0),
  approvedByEmail: text('approved_by_email').notNull().default(''),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const portalUsers = pgTable('portal_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default(''),
  purpose: text('purpose').notNull().default(''), // '' | 'installer' | 'advertiser'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastLoginAt: timestamp('last_login_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const serverSettings = pgTable('server_settings', {
  id: text('id').primaryKey().default('default'),
  internalServerUrl: text('internal_server_url').notNull().default(''),
  externalServerUrl: text('external_server_url').notNull().default(''),
  autoDetectFallback: boolean('auto_detect_fallback').notNull().default(true),
  pgHostHint: text('pg_host_hint').notNull().default(''),
  pgPortHint: text('pg_port_hint').notNull().default('5432'),
  pgDbHint: text('pg_db_hint').notNull().default(''),
  pgSslMode: text('pg_ssl_mode').notNull().default('require'),
  githubActionsRepo: text('github_actions_repo').notNull().default(''),
  githubActionsWorkflow: text('github_actions_workflow').notNull().default('compile-cheiron.yml'),
  smtpHost: text('smtp_host').notNull().default(''),
  smtpPort: text('smtp_port').notNull().default('587'),
  smtpFrom: text('smtp_from').notNull().default(''),
  webhookAlertUrl: text('webhook_alert_url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activeUserSessions = pgTable('active_user_sessions', {
  id: serial('id').primaryKey(),
  licenseId: integer('license_id')
    .references(() => licenses.id, { onDelete: 'cascade' })
    .notNull(),
  machineId: integer('machine_id').references(() => machines.id, { onDelete: 'set null' }),
  segmentId: integer('segment_id').references(() => codeSegments.id, { onDelete: 'set null' }),
  userEmail: text('user_email').notNull(),
  userName: text('user_name').notNull().default(''),
  profession: text('profession').notNull().default(''),
  medicalSpecialty: text('medical_specialty').notNull().default(''),
  centerName: text('center_name').notNull().default(''),
  department: text('department').notNull().default(''),
  area: text('area').notNull().default(''),
  ipAddress: text('ip_address').notNull().default(''),
  status: text('status').notNull().default('online'), // 'online' | 'offline'
  checkpointName: text('checkpoint_name').notNull().default('arranque'),
  loginCount: integer('login_count').notNull().default(1),
  connectedAt: timestamp('connected_at').defaultNow().notNull(),
  lastHeartbeatAt: timestamp('last_heartbeat_at').defaultNow().notNull(),
  disconnectedAt: timestamp('disconnected_at'),
});
