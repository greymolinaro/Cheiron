import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { Client } from 'pg';

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

function assertSafeIdentifier(value: string, label: string): string {
  const clean = value.trim();
  if (!IDENT_RE.test(clean)) {
    throw new Error(
      `Identificador PostgreSQL inválido para ${label}. Usa solo letras, números y guion bajo (máx. 63 caracteres, iniciando con letra o guion bajo).`,
    );
  }
  return clean;
}

function resolveSslOption(): false | { rejectUnauthorized: boolean } {
  const raw = (process.env['SQL_SSL'] || '').trim().toLowerCase();
  if (raw === 'true' || raw === '1' || raw === 'require') {
    return { rejectUnauthorized: false };
  }
  return false;
}

function buildClientConfig(params: {
  host: string;
  database: string;
  user: string;
  password: string;
}) {
  const isUnixSocket = params.host.startsWith('/');
  const portRaw = Number(process.env['SQL_PORT'] || 5432);
  const port = Number.isInteger(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : 5432;

  return {
    host: params.host,
    database: params.database,
    user: params.user,
    password: params.password,
    ...(isUnixSocket ? {} : { port, ssl: resolveSslOption() }),
    connectionTimeoutMillis: 15000,
  };
}

const SCHEMA_DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "authorized_users" (
    "id" serial PRIMARY KEY NOT NULL,
    "uid" text UNIQUE,
    "email" text NOT NULL UNIQUE,
    "full_name" text DEFAULT '' NOT NULL,
    "role" text DEFAULT 'operator' NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "phone_hint" text DEFAULT '' NOT NULL,
    "totp_enabled" boolean DEFAULT false NOT NULL,
    "totp_secret_enc" text,
    "added_by_email" text DEFAULT 'system' NOT NULL,
    "last_login_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "clients" (
    "id" serial PRIMARY KEY NOT NULL,
    "code" text NOT NULL UNIQUE,
    "name" text NOT NULL,
    "contact_name" text DEFAULT '' NOT NULL,
    "contact_email" text DEFAULT '' NOT NULL,
    "contact_phone" text DEFAULT '' NOT NULL,
    "department" text DEFAULT '' NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "billing_status" text DEFAULT 'pending_module' NOT NULL,
    "created_by_email" text DEFAULT 'system' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "hardening_prompts" (
    "id" serial PRIMARY KEY NOT NULL,
    "code" text NOT NULL UNIQUE,
    "name" text NOT NULL,
    "language" text NOT NULL,
    "version" text DEFAULT '1.0' NOT NULL,
    "system_prompt" text NOT NULL,
    "user_prompt_template" text NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "created_by_email" text DEFAULT 'system' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "code_segments" (
    "id" serial PRIMARY KEY NOT NULL,
    "slug" text NOT NULL UNIQUE,
    "name" text NOT NULL,
    "language" text NOT NULL,
    "version" text DEFAULT '1.0.0' NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "client_id" integer REFERENCES "clients"("id") ON DELETE SET NULL,
    "prompt_id" integer REFERENCES "hardening_prompts"("id") ON DELETE SET NULL,
    "original_source" text NOT NULL,
    "protected_source" text DEFAULT '' NOT NULL,
    "obfuscation_level" text DEFAULT 'high' NOT NULL,
    "verification_checkpoints" text DEFAULT '["arranque","modulo_principal"]' NOT NULL,
    "download_count" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "is_public_catalog" boolean DEFAULT false NOT NULL,
    "public_category" text DEFAULT 'Clínica General' NOT NULL,
    "short_pitch" text DEFAULT '' NOT NULL,
    "price_monthly_cents" integer DEFAULT 0 NOT NULL,
    "price_annual_cents" integer DEFAULT 0 NOT NULL,
    "currency" text DEFAULT 'USD' NOT NULL,
    "allow_free_license" boolean DEFAULT false NOT NULL,
    "target_os" text DEFAULT 'Windows / Linux / macOS' NOT NULL,
    "created_by_email" text DEFAULT 'system' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "machines" (
    "id" serial PRIMARY KEY NOT NULL,
    "machine_code" text NOT NULL UNIQUE,
    "client_id" integer REFERENCES "clients"("id") ON DELETE SET NULL,
    "cpu_id_hash" text NOT NULL,
    "cpu_id_masked" text NOT NULL,
    "hostname" text NOT NULL,
    "os_name" text DEFAULT '' NOT NULL,
    "os_version" text DEFAULT '' NOT NULL,
    "architecture" text DEFAULT '' NOT NULL,
    "cpu_model" text DEFAULT '' NOT NULL,
    "ram_gb" text DEFAULT '' NOT NULL,
    "mac_hash" text DEFAULT '' NOT NULL,
    "ip_address" text DEFAULT '' NOT NULL,
    "geo_location" text DEFAULT '' NOT NULL,
    "department" text DEFAULT '' NOT NULL,
    "area" text DEFAULT '' NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "profession" text DEFAULT '' NOT NULL,
    "medical_specialty" text DEFAULT '' NOT NULL,
    "facility_type" text DEFAULT '' NOT NULL,
    "marketing_consent" boolean DEFAULT false NOT NULL,
    "active_users_estimate" integer DEFAULT 1 NOT NULL,
    "raw_specs_encrypted" text DEFAULT '' NOT NULL,
    "encryption_key_id" text DEFAULT 'env-v1' NOT NULL,
    "first_seen_at" timestamp DEFAULT now() NOT NULL,
    "last_seen_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "licenses" (
    "id" serial PRIMARY KEY NOT NULL,
    "license_key" text NOT NULL UNIQUE,
    "machine_id" integer NOT NULL REFERENCES "machines"("id") ON DELETE CASCADE,
    "segment_id" integer NOT NULL REFERENCES "code_segments"("id") ON DELETE CASCADE,
    "client_id" integer REFERENCES "clients"("id") ON DELETE SET NULL,
    "status" text DEFAULT 'active' NOT NULL,
    "plan_type" text DEFAULT 'monthly' NOT NULL,
    "ads_enabled" boolean DEFAULT false NOT NULL,
    "logged_users_count" integer DEFAULT 0 NOT NULL,
    "target_os" text DEFAULT '' NOT NULL,
    "order_id" integer,
    "server_url_encrypted" text DEFAULT '' NOT NULL,
    "expires_at" timestamp,
    "max_checks_per_day" integer DEFAULT 200 NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "activated_at" timestamp,
    "deactivated_at" timestamp,
    "updated_by_email" text DEFAULT 'system' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "compiled_builds" (
    "id" serial PRIMARY KEY NOT NULL,
    "build_code" text NOT NULL UNIQUE,
    "license_id" integer NOT NULL REFERENCES "licenses"("id") ON DELETE CASCADE,
    "machine_id" integer NOT NULL REFERENCES "machines"("id") ON DELETE CASCADE,
    "segment_id" integer NOT NULL REFERENCES "code_segments"("id") ON DELETE CASCADE,
    "language" text NOT NULL,
    "target_filename" text NOT NULL,
    "sha256_checksum" text NOT NULL,
    "encrypted_server_url" text NOT NULL,
    "obfuscation_level" text DEFAULT 'high' NOT NULL,
    "compiled_source" text NOT NULL,
    "created_by_email" text DEFAULT 'system' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "verification_logs" (
    "id" serial PRIMARY KEY NOT NULL,
    "license_id" integer REFERENCES "licenses"("id") ON DELETE SET NULL,
    "machine_id" integer REFERENCES "machines"("id") ON DELETE SET NULL,
    "segment_id" integer REFERENCES "code_segments"("id") ON DELETE SET NULL,
    "event_type" text NOT NULL,
    "cpu_match" boolean DEFAULT true NOT NULL,
    "license_status_snapshot" text DEFAULT 'active' NOT NULL,
    "checkpoint_name" text DEFAULT 'arranque' NOT NULL,
    "ip_address" text DEFAULT '' NOT NULL,
    "geo_location" text DEFAULT '' NOT NULL,
    "details" text DEFAULT '' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "billing_records" (
    "id" serial PRIMARY KEY NOT NULL,
    "client_id" integer NOT NULL REFERENCES "clients"("id") ON DELETE CASCADE,
    "license_id" integer REFERENCES "licenses"("id") ON DELETE SET NULL,
    "invoice_ref" text DEFAULT '' NOT NULL,
    "concept" text NOT NULL,
    "amount_cents" integer DEFAULT 0 NOT NULL,
    "currency" text DEFAULT 'USD' NOT NULL,
    "status" text DEFAULT 'future_module' NOT NULL,
    "period_label" text DEFAULT '' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "payment_providers" (
    "id" serial PRIMARY KEY NOT NULL,
    "code" text NOT NULL UNIQUE,
    "display_name" text NOT NULL,
    "provider_type" text DEFAULT 'custom' NOT NULL,
    "is_enabled" boolean DEFAULT false NOT NULL,
    "environment" text DEFAULT 'TEST' NOT NULL,
    "merchant_id" text DEFAULT '' NOT NULL,
    "public_key_hint" text DEFAULT '' NOT NULL,
    "webhook_url" text DEFAULT '' NOT NULL,
    "instructions" text DEFAULT '' NOT NULL,
    "sort_order" integer DEFAULT 10 NOT NULL,
    "updated_by_email" text DEFAULT 'system' NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "catalog_orders" (
    "id" serial PRIMARY KEY NOT NULL,
    "order_code" text NOT NULL UNIQUE,
    "segment_id" integer NOT NULL REFERENCES "code_segments"("id") ON DELETE CASCADE,
    "plan_type" text DEFAULT 'monthly' NOT NULL,
    "amount_cents" integer DEFAULT 0 NOT NULL,
    "currency" text DEFAULT 'USD' NOT NULL,
    "payment_method_code" text DEFAULT 'google_pay' NOT NULL,
    "payment_reference" text DEFAULT '' NOT NULL,
    "payment_status" text DEFAULT 'pending_payment' NOT NULL,
    "buyer_name" text NOT NULL,
    "buyer_email" text NOT NULL,
    "buyer_phone" text DEFAULT '' NOT NULL,
    "organization" text DEFAULT '' NOT NULL,
    "profession" text DEFAULT '' NOT NULL,
    "medical_specialty" text DEFAULT '' NOT NULL,
    "facility_type" text DEFAULT '' NOT NULL,
    "target_os" text DEFAULT 'Windows' NOT NULL,
    "registration_token" text DEFAULT '' NOT NULL,
    "machine_id" integer REFERENCES "machines"("id") ON DELETE SET NULL,
    "license_id" integer REFERENCES "licenses"("id") ON DELETE SET NULL,
    "build_id" integer REFERENCES "compiled_builds"("id") ON DELETE SET NULL,
    "fulfillment_status" text DEFAULT 'awaiting_payment' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "ad_campaigns" (
    "id" serial PRIMARY KEY NOT NULL,
    "campaign_code" text NOT NULL UNIQUE,
    "sponsor_name" text NOT NULL,
    "sponsor_email" text NOT NULL,
    "sponsor_phone" text DEFAULT '' NOT NULL,
    "title" text NOT NULL,
    "body_text" text NOT NULL,
    "media_format" text DEFAULT 'tip_text' NOT NULL,
    "media_url" text DEFAULT '' NOT NULL,
    "click_url" text DEFAULT '' NOT NULL,
    "target_professions" text DEFAULT '' NOT NULL,
    "target_specialties" text DEFAULT '' NOT NULL,
    "duration_days" integer DEFAULT 15 NOT NULL,
    "budget_cents" integer DEFAULT 0 NOT NULL,
    "currency" text DEFAULT 'USD' NOT NULL,
    "payment_method_code" text DEFAULT 'google_pay' NOT NULL,
    "payment_reference" text DEFAULT '' NOT NULL,
    "payment_status" text DEFAULT 'pending_payment' NOT NULL,
    "approval_status" text DEFAULT 'pending_review' NOT NULL,
    "impressions_count" integer DEFAULT 0 NOT NULL,
    "clicks_count" integer DEFAULT 0 NOT NULL,
    "approved_by_email" text DEFAULT '' NOT NULL,
    "approved_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "portal_users" (
    "id" serial PRIMARY KEY NOT NULL,
    "uid" text NOT NULL UNIQUE,
    "email" text NOT NULL UNIQUE,
    "full_name" text DEFAULT '' NOT NULL,
    "purpose" text DEFAULT '' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "last_login_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "server_settings" (
    "id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
    "internal_server_url" text DEFAULT '' NOT NULL,
    "external_server_url" text DEFAULT '' NOT NULL,
    "auto_detect_fallback" boolean DEFAULT true NOT NULL,
    "pg_host_hint" text DEFAULT '' NOT NULL,
    "pg_port_hint" text DEFAULT '5432' NOT NULL,
    "pg_db_hint" text DEFAULT '' NOT NULL,
    "pg_ssl_mode" text DEFAULT 'require' NOT NULL,
    "github_actions_repo" text DEFAULT '' NOT NULL,
    "github_actions_workflow" text DEFAULT 'compile-cheiron.yml' NOT NULL,
    "smtp_host" text DEFAULT '' NOT NULL,
    "smtp_port" text DEFAULT '587' NOT NULL,
    "smtp_from" text DEFAULT '' NOT NULL,
    "webhook_alert_url" text DEFAULT '' NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "updated_by_email" text DEFAULT 'system' NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "active_user_sessions" (
    "id" serial PRIMARY KEY NOT NULL,
    "license_id" integer NOT NULL REFERENCES "licenses"("id") ON DELETE CASCADE,
    "machine_id" integer REFERENCES "machines"("id") ON DELETE SET NULL,
    "segment_id" integer REFERENCES "code_segments"("id") ON DELETE SET NULL,
    "user_email" text NOT NULL,
    "user_name" text DEFAULT '' NOT NULL,
    "profession" text DEFAULT '' NOT NULL,
    "medical_specialty" text DEFAULT '' NOT NULL,
    "center_name" text DEFAULT '' NOT NULL,
    "department" text DEFAULT '' NOT NULL,
    "area" text DEFAULT '' NOT NULL,
    "ip_address" text DEFAULT '' NOT NULL,
    "status" text DEFAULT 'online' NOT NULL,
    "checkpoint_name" text DEFAULT 'arranque' NOT NULL,
    "login_count" integer DEFAULT 1 NOT NULL,
    "connected_at" timestamp DEFAULT now() NOT NULL,
    "last_heartbeat_at" timestamp DEFAULT now() NOT NULL,
    "disconnected_at" timestamp
  );`,
];

export interface BootstrapResult {
  skipped: boolean;
  roleCreated: boolean;
  databaseCreated: boolean;
  tablesEnsured: number;
  warnings: string[];
}

let bootstrapPromise: Promise<BootstrapResult> | null = null;

async function ensureRoleAndDatabase(params: {
  host: string;
  dbName: string;
  appUser: string;
  appPassword: string;
  adminUser: string;
  adminPassword: string;
  maintenanceDb: string;
}): Promise<{ roleCreated: boolean; databaseCreated: boolean; warnings: string[] }> {
  let roleCreated = false;
  let databaseCreated = false;
  const warnings: string[] = [];

  const adminClient = new Client(
    buildClientConfig({
      host: params.host,
      database: params.maintenanceDb,
      user: params.adminUser,
      password: params.adminPassword,
    }),
  );

  try {
    await adminClient.connect();

    const safeDb = assertSafeIdentifier(params.dbName, 'SQL_DB_NAME');
    const safeAdmin = assertSafeIdentifier(params.adminUser, 'SQL_ADMIN_USER');
    const hasDistinctAppUser = Boolean(params.appUser && params.appUser !== params.adminUser);
    const safeAppUser = hasDistinctAppUser ? assertSafeIdentifier(params.appUser, 'SQL_USER') : '';

    // 1. Create least-privilege application role if missing
    if (safeAppUser) {
      if (!params.appPassword) {
        warnings.push('SQL_PASSWORD está vacío; se omitió la creación automática del rol de aplicación.');
      } else {
        const roleCheck = await adminClient.query<{ exists: number }>(
          'SELECT 1 AS exists FROM pg_roles WHERE rolname = $1 LIMIT 1',
          [safeAppUser],
        );
        if (roleCheck.rowCount === 0) {
          const escapedRole = adminClient.escapeIdentifier(safeAppUser);
          const escapedPwd = adminClient.escapeLiteral(params.appPassword);
          await adminClient.query(
            `CREATE ROLE ${escapedRole} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${escapedPwd}`,
          );
          roleCreated = true;
          console.log(`[db:bootstrap] Usuario de aplicación "${safeAppUser}" creado.`);
        }
      }
    }

    // 2. Create database if missing
    const dbCheck = await adminClient.query<{ exists: number }>(
      'SELECT 1 AS exists FROM pg_database WHERE datname = $1 LIMIT 1',
      [safeDb],
    );
    if (dbCheck.rowCount === 0) {
      const escapedDb = adminClient.escapeIdentifier(safeDb);
      const ownerIdent = adminClient.escapeIdentifier(
        safeAppUser && params.appPassword ? safeAppUser : safeAdmin,
      );
      await adminClient.query(`CREATE DATABASE ${escapedDb} OWNER ${ownerIdent}`);
      databaseCreated = true;
      console.log(`[db:bootstrap] Base de datos "${safeDb}" creada.`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    warnings.push(`Paso administrativo (rol/base de datos) omitido o no permitido: ${msg}`);
  } finally {
    await adminClient.end().catch(() => {});
  }

  return { roleCreated, databaseCreated, warnings };
}

async function ensureSchemaAndGrants(params: {
  host: string;
  dbName: string;
  user: string;
  password: string;
  appUser: string;
}): Promise<{ tablesCreated: number; warnings: string[] }> {
  const warnings: string[] = [];
  let tablesCreated = 0;
  const client = new Client(
    buildClientConfig({
      host: params.host,
      database: params.dbName,
      user: params.user,
      password: params.password,
    }),
  );

  try {
    await client.connect();

    // Check which tables already exist so least-privilege runtime users don't fail on CREATE TABLE
    const expectedTables = SCHEMA_DDL_STATEMENTS.map((stmt) => {
      const match = stmt.match(/CREATE TABLE IF NOT EXISTS "([^"]+)"/);
      return match ? match[1] : '';
    }).filter(Boolean);

    const existingRes = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [expectedTables],
    );
    const existingSet = new Set(existingRes.rows.map((r) => r.table_name));
    const missingStatements = SCHEMA_DDL_STATEMENTS.filter((stmt) => {
      const match = stmt.match(/CREATE TABLE IF NOT EXISTS "([^"]+)"/);
      return match ? !existingSet.has(match[1]) : true;
    });

    if (missingStatements.length > 0) {
      await client.query('BEGIN');
      for (const ddl of missingStatements) {
        await client.query(ddl);
      }
      await client.query('COMMIT');
      tablesCreated = missingStatements.length;
    }

    // Grant runtime privileges to app user when executing with admin credentials
    const hasDistinctAppUser = Boolean(params.appUser && params.appUser !== params.user);
    if (hasDistinctAppUser) {
      try {
        const safeDb = assertSafeIdentifier(params.dbName, 'SQL_DB_NAME');
        const safeAppUser = assertSafeIdentifier(params.appUser, 'SQL_USER');
        const escapedDb = client.escapeIdentifier(safeDb);
        const escapedUser = client.escapeIdentifier(safeAppUser);

        await client.query(`GRANT CONNECT ON DATABASE ${escapedDb} TO ${escapedUser}`);
        await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${escapedUser}`);
        await client.query(
          `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${escapedUser}`,
        );
        await client.query(
          `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${escapedUser}`,
        );
        await client.query(
          `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${escapedUser}`,
        );
        await client.query(
          `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${escapedUser}`,
        );
      } catch (grantErr) {
        const msg = grantErr instanceof Error ? grantErr.message : String(grantErr);
        warnings.push(`No se pudieron ajustar privilegios para "${params.appUser}": ${msg}`);
      }
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end().catch(() => {});
  }

  return { tablesCreated, warnings };
}

/**
 * Idempotently initializes the PostgreSQL role, database, grants, and all Cheiron tables
 * on first startup. Safe on both brand-new self-hosted servers and managed Cloud SQL.
 */
export async function bootstrapPostgres(): Promise<BootstrapResult> {
  if ((process.env['AUTO_BOOTSTRAP_DB'] || '').trim().toLowerCase() === 'false') {
    return {
      skipped: true,
      roleCreated: false,
      databaseCreated: false,
      tablesEnsured: 0,
      warnings: ['AUTO_BOOTSTRAP_DB=false: inicialización automática desactivada.'],
    };
  }

  const host = (process.env['SQL_HOST'] || '').trim();
  const dbName = (process.env['SQL_DB_NAME'] || '').trim();
  const appUser = (process.env['SQL_USER'] || '').trim();
  const appPassword = process.env['SQL_PASSWORD'] || '';
  const adminUser = (process.env['SQL_ADMIN_USER'] || '').trim();
  const adminPassword = process.env['SQL_ADMIN_PASSWORD'] || '';
  const maintenanceDb = (process.env['SQL_MAINTENANCE_DB'] || 'postgres').trim();

  if (!host || !dbName) {
    return {
      skipped: true,
      roleCreated: false,
      databaseCreated: false,
      tablesEnsured: 0,
      warnings: ['SQL_HOST o SQL_DB_NAME no están configurados; se omitió el bootstrap automático.'],
    };
  }

  const warnings: string[] = [];
  let roleCreated = false;
  let databaseCreated = false;

  // Step 1: Create application role and target database (requires admin credentials)
  if (adminUser && adminPassword) {
    const safeMaintenanceDb = assertSafeIdentifier(maintenanceDb, 'SQL_MAINTENANCE_DB');
    const step1 = await ensureRoleAndDatabase({
      host,
      dbName,
      appUser,
      appPassword,
      adminUser,
      adminPassword,
      maintenanceDb: safeMaintenanceDb,
    });
    roleCreated = step1.roleCreated;
    databaseCreated = step1.databaseCreated;
    warnings.push(...step1.warnings);
  }

  // Step 2: Create missing tables (prefer admin credentials, fall back to app credentials)
  const ddlUser = adminUser && adminPassword ? adminUser : appUser;
  const ddlPassword = adminUser && adminPassword ? adminPassword : appPassword;

  if (!ddlUser || !ddlPassword) {
    warnings.push('No hay credenciales PostgreSQL completas para verificar o crear las tablas.');
    return {
      skipped: true,
      roleCreated,
      databaseCreated,
      tablesEnsured: 0,
      warnings,
    };
  }

  const safeDb = assertSafeIdentifier(dbName, 'SQL_DB_NAME');
  const step2 = await ensureSchemaAndGrants({
    host,
    dbName: safeDb,
    user: ddlUser,
    password: ddlPassword,
    appUser,
  });
  warnings.push(...step2.warnings);

  const actionNote =
    step2.tablesCreated > 0
      ? `${step2.tablesCreated} tablas creadas, ${SCHEMA_DDL_STATEMENTS.length} verificadas`
      : `${SCHEMA_DDL_STATEMENTS.length} tablas verificadas (ya existentes)`;
  console.log(`[db:bootstrap] Esquema PostgreSQL listo en "${safeDb}" (${actionNote}).`);
  for (const w of warnings) {
    console.warn(`[db:bootstrap] Aviso: ${w}`);
  }

  return {
    skipped: false,
    roleCreated,
    databaseCreated,
    tablesEnsured: SCHEMA_DDL_STATEMENTS.length,
    warnings,
  };
}

export function ensureDatabaseReady(): Promise<BootstrapResult> {
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrapPostgres().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}

// Allow standalone execution: npx tsx src/db/bootstrap.ts
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  bootstrapPostgres()
    .then(async (result) => {
      console.log('[db:bootstrap] Resultado:', JSON.stringify(result));
      const { ensureSeeded } = await import('./seed.ts');
      await ensureSeeded();
      process.exit(0);
    })
    .catch((err) => {
      console.error('[db:bootstrap] Error fatal:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
