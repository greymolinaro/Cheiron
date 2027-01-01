import 'dotenv/config';
import express from 'express';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import { Pool } from 'pg';
import { db } from './src/db/index.ts';
import {
  activeUserSessions,
  adCampaigns,
  authorizedUsers,
  billingRecords,
  catalogOrders,
  clients,
  codeSegments,
  compiledBuilds,
  hardeningPrompts,
  licenses,
  machines,
  paymentProviders,
  portalUsers,
  serverSettings,
  verificationLogs,
} from './src/db/schema.ts';
import { ensureDatabaseReady } from './src/db/bootstrap.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import {
  buildOtpAuthUri,
  createRegistrationToken,
  decryptProbeEnvelope,
  decryptString,
  encryptString,
  generateCode,
  generateTotpSecret,
  hashCpuId,
  isPersistentKeyConfigured,
  maskCpuId,
  signHmac,
  verifyRegistrationToken,
  verifyTotpCode,
} from './src/lib/crypto.ts';
import {
  buildExecutableProbePackage,
  compileProtectedArtifact,
  generateProbeScript,
  normalizeProbeTarget,
} from './src/lib/compiler.ts';
import { transformSourceWithPrompt } from './src/lib/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));

function resolveServerUrl(req: express.Request): string {
  const envUrl = process.env['APP_URL']?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl.replace(/\/+$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function getDetectedLocalIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function maskHostValue(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return 'No configurado';
  if (clean.startsWith('/cloudsql/')) return 'Cloud SQL Socket (administrado)';
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

async function loadServerSettings() {
  try {
    const rows = await db
      .select()
      .from(serverSettings)
      .where(eq(serverSettings.id, 'default'))
      .limit(1);
    if (rows.length) return rows[0];
  } catch {
    // Fallback safely if settings table isn't populated yet
  }
  return {
    id: 'default',
    internalServerUrl: '',
    externalServerUrl: '',
    autoDetectFallback: true,
    pgHostHint: '',
    pgPortHint: '5432',
    pgDbHint: '',
    pgSslMode: 'require',
    githubActionsRepo: '',
    githubActionsWorkflow: 'compile-cheiron.yml',
    smtpHost: '',
    smtpPort: '587',
    smtpFrom: '',
    webhookAlertUrl: '',
    notes: '',
    updatedByEmail: 'system',
    updatedAt: new Date(),
  };
}

async function loadEffectiveServerUrls(req: express.Request): Promise<{
  internalServerUrl: string;
  externalServerUrl: string;
  detectedExternalUrl: string;
}> {
  const detectedExternalUrl = resolveServerUrl(req);
  const cfg = await loadServerSettings();
  const internalServerUrl = (cfg.internalServerUrl || '').trim();
  const externalServerUrl =
    (cfg.externalServerUrl || '').trim() ||
    (cfg.autoDetectFallback !== false ? detectedExternalUrl : '');
  return { internalServerUrl, externalServerUrl, detectedExternalUrl };
}

function getClientIp(req: express.Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || '';
}

function safeParseCheckpoints(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((v) => String(v).trim()).filter(Boolean);
    }
  } catch {}
  return ['arranque', 'modulo_principal'];
}

function sendDbError(res: express.Response, error: unknown, fallbackMessage: string) {
  console.error(fallbackMessage, error);
  res.status(500).json({ error: fallbackMessage });
}

function isSafeHttpUrl(raw?: string | null): boolean {
  const s = (raw || '').trim();
  if (!s) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function buildBundleZip(
  build: typeof compiledBuilds.$inferSelect,
  machine: typeof machines.$inferSelect,
  segment: typeof codeSegments.$inferSelect,
  planType = 'monthly',
): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(build.targetFilename, build.compiledSource);
  zip.file(
    'MANIFEST_CHEIRON.json',
    JSON.stringify(
      {
        buildCode: build.buildCode,
        segment: segment.name,
        version: segment.version,
        language: build.language,
        planType,
        adsEnabled: planType === 'free',
        machineCode: machine.machineCode,
        cpuIdMasked: machine.cpuIdMasked,
        sha256: build.sha256Checksum,
        obfuscationLevel: build.obfuscationLevel,
        generatedAt: build.createdAt,
      },
      null,
      2,
    ),
  );
  if (build.language === 'python') {
    zip.file(
      'compilar_exe.bat',
      `@echo off\r\necho Compilando ejecutable vinculado a ${machine.machineCode}...\r\npip install pyinstaller\r\npyinstaller --onefile --clean "${build.targetFilename}"\r\npause\r\n`,
    );
    zip.file(
      'compilar_binario.sh',
      `#!/usr/bin/env bash\nset -e\npip install pyinstaller\npyinstaller --onefile --clean "${build.targetFilename}"\n`,
    );
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function fulfillOrderForMachine(
  orderId: number,
  machineRow: typeof machines.$inferSelect,
  serverUrl: string,
  ip: string,
) {
  const foundOrder = await db
    .select()
    .from(catalogOrders)
    .where(eq(catalogOrders.id, orderId))
    .limit(1);
  if (!foundOrder.length) return null;
  const order = foundOrder[0];

  const foundSeg = await db
    .select()
    .from(codeSegments)
    .where(eq(codeSegments.id, order.segmentId))
    .limit(1);
  if (!foundSeg.length) return null;
  const segment = foundSeg[0];

  const isFree = order.planType === 'free';
  const days = order.planType === 'annual' ? 365 : order.planType === 'monthly' ? 30 : 3650;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const serverUrlEnc = encryptString(serverUrl);

  const insertedLic = await db
    .insert(licenses)
    .values({
      licenseKey: generateCode('CHR', 6),
      machineId: machineRow.id,
      segmentId: segment.id,
      status: 'active',
      planType: order.planType,
      adsEnabled: isFree,
      targetOs: order.targetOs || machineRow.osName,
      orderId: order.id,
      serverUrlEncrypted: serverUrlEnc.cipherText,
      expiresAt,
      notes: `Orden ${order.orderCode} (${order.buyerEmail})`,
      activatedAt: new Date(),
      updatedByEmail: 'auto-fulfillment',
    })
    .returning();
  const lic = insertedLic[0];

  const sourceToCompile = segment.protectedSource.trim() || segment.originalSource;
  const checkpoints = safeParseCheckpoints(segment.verificationCheckpoints);
  const cfg = await loadServerSettings();
  const effectiveInternal = (cfg.internalServerUrl || '').trim() || undefined;
  const effectiveExternal =
    (cfg.externalServerUrl || '').trim() ||
    (cfg.autoDetectFallback !== false ? serverUrl : '');
  const artifact = compileProtectedArtifact({
    language: segment.language,
    segmentName: segment.name,
    segmentSlug: segment.slug,
    sourceCode: sourceToCompile,
    obfuscationLevel: segment.obfuscationLevel,
    serverUrl: effectiveExternal || serverUrl,
    internalServerUrl: effectiveInternal,
    externalServerUrl: effectiveExternal || serverUrl,
    licenseKey: lic.licenseKey,
    expectedCpuIdHash: machineRow.cpuIdHash,
    machineCode: machineRow.machineCode,
    checkpoints,
  });

  const buildCode = generateCode('BLD', 4);
  const insertedBuild = await db
    .insert(compiledBuilds)
    .values({
      buildCode,
      licenseId: lic.id,
      machineId: machineRow.id,
      segmentId: segment.id,
      language: segment.language,
      targetFilename: artifact.targetFilename,
      sha256Checksum: artifact.sha256Checksum,
      encryptedServerUrl: artifact.encryptedServerUrl,
      obfuscationLevel: segment.obfuscationLevel,
      compiledSource: artifact.compiledSource,
      createdByEmail: 'auto-fulfillment',
    })
    .returning();
  const build = insertedBuild[0];

  await db
    .update(codeSegments)
    .set({ downloadCount: sql`${codeSegments.downloadCount} + 1` })
    .where(eq(codeSegments.id, segment.id));

  await db
    .update(catalogOrders)
    .set({
      machineId: machineRow.id,
      licenseId: lic.id,
      buildId: build.id,
      fulfillmentStatus: 'compiled_ready',
      updatedAt: new Date(),
    })
    .where(eq(catalogOrders.id, order.id));

  await db.insert(verificationLogs).values({
    licenseId: lic.id,
    machineId: machineRow.id,
    segmentId: segment.id,
    eventType: 'build_compiled',
    cpuMatch: true,
    licenseStatusSnapshot: 'active',
    checkpointName: 'auto_compilacion_orden',
    ipAddress: ip,
    details: `Orden ${order.orderCode}: compilado ${buildCode} (${order.planType}, anuncios=${isFree ? 'si' : 'no'}).`,
  });

  return { orderCode: order.orderCode, buildCode, licenseKey: lic.licenseKey };
}

// ============================================================================
// PUBLIC RUNTIME ENDPOINTS (called by deployed probes & protected executables)
// ============================================================================

app.post('/api/probe/register', async (req, res) => {
  try {
    await ensureSeeded();
    const { token, envelope, directPayload } = req.body ?? {};
    let payload: Record<string, unknown> | null = null;
    let clientId: number | null = null;
    let orderId: number | null = null;

    if (typeof token === 'string' && typeof envelope === 'string') {
      const check = verifyRegistrationToken(token);
      if (!check.valid) {
        res.status(401).json({
          error: check.expired
            ? 'El token de registro de la sonda expiró. Descarga una nueva sonda desde Cheiron.'
            : 'Token de registro de sonda inválido.',
        });
        return;
      }
      clientId = check.clientId;
      orderId = check.orderId;
      const decrypted = decryptProbeEnvelope(envelope, token);
      if (!decrypted) {
        res.status(400).json({ error: 'No se pudo descifrar el paquete de hardware recibido.' });
        return;
      }
      payload = JSON.parse(decrypted);
    } else if (directPayload && typeof token === 'string') {
      const check = verifyRegistrationToken(token);
      if (!check.valid) {
        res.status(401).json({ error: 'Token de registro inválido o expirado.' });
        return;
      }
      clientId = check.clientId;
      orderId = check.orderId;
      payload = directPayload as Record<string, unknown>;
    } else {
      res.status(400).json({ error: 'Faltan el token y el paquete cifrado (.chp).' });
      return;
    }

    const rawCpuId = String(payload?.cpuId || '').trim();
    const hostname = String(payload?.hostname || '').trim() || 'equipo-sin-nombre';
    if (!rawCpuId) {
      res.status(400).json({ error: 'El paquete de análisis no contiene el identificador del procesador.' });
      return;
    }

    const cpuHash = hashCpuId(rawCpuId);
    const cpuMasked = maskCpuId(rawCpuId);
    const specsEnc = encryptString(JSON.stringify(payload));
    const ip = getClientIp(req);
    const consent = Boolean(payload?.marketingConsent);
    const activeUsersEst = Math.max(1, Math.min(500, Number(payload?.activeUsersEstimate) || 1));

    const existing = await db
      .select()
      .from(machines)
      .where(eq(machines.cpuIdHash, cpuHash))
      .limit(1);

    let machineRow;
    if (existing.length > 0) {
      const updated = await db
        .update(machines)
        .set({
          hostname,
          osName: String(payload?.osName || existing[0].osName),
          osVersion: String(payload?.osVersion || existing[0].osVersion),
          architecture: String(payload?.architecture || existing[0].architecture),
          cpuModel: String(payload?.cpuModel || existing[0].cpuModel),
          ramGb: String(payload?.ramGb || existing[0].ramGb),
          macHash: String(payload?.macHash || existing[0].macHash),
          ipAddress: ip,
          geoLocation: String(payload?.geoLocation || existing[0].geoLocation),
          department: String(payload?.department || existing[0].department),
          area: String(payload?.area || existing[0].area),
          description: String(payload?.description || existing[0].description),
          profession: consent ? String(payload?.profession || existing[0].profession) : existing[0].profession,
          medicalSpecialty: consent
            ? String(payload?.medicalSpecialty || existing[0].medicalSpecialty)
            : existing[0].medicalSpecialty,
          facilityType: consent
            ? String(payload?.facilityType || existing[0].facilityType)
            : existing[0].facilityType,
          marketingConsent: consent || existing[0].marketingConsent,
          activeUsersEstimate: activeUsersEst,
          clientId: clientId ?? existing[0].clientId,
          rawSpecsEncrypted: specsEnc.cipherText,
          encryptionKeyId: specsEnc.keyId,
          lastSeenAt: new Date(),
        })
        .where(eq(machines.id, existing[0].id))
        .returning();
      machineRow = updated[0];
    } else {
      const machineCode = generateCode('CHM', 4);
      const inserted = await db
        .insert(machines)
        .values({
          machineCode,
          clientId,
          cpuIdHash: cpuHash,
          cpuIdMasked: cpuMasked,
          hostname,
          osName: String(payload?.osName || ''),
          osVersion: String(payload?.osVersion || ''),
          architecture: String(payload?.architecture || ''),
          cpuModel: String(payload?.cpuModel || ''),
          ramGb: String(payload?.ramGb || ''),
          macHash: String(payload?.macHash || ''),
          ipAddress: ip,
          geoLocation: String(payload?.geoLocation || ''),
          department: String(payload?.department || ''),
          area: String(payload?.area || ''),
          description: String(payload?.description || ''),
          profession: consent ? String(payload?.profession || '') : '',
          medicalSpecialty: consent ? String(payload?.medicalSpecialty || '') : '',
          facilityType: consent ? String(payload?.facilityType || '') : '',
          marketingConsent: consent,
          activeUsersEstimate: activeUsersEst,
          rawSpecsEncrypted: specsEnc.cipherText,
          encryptionKeyId: specsEnc.keyId,
        })
        .returning();
      machineRow = inserted[0];
    }

    await db.insert(verificationLogs).values({
      machineId: machineRow.id,
      eventType: 'probe_registered',
      cpuMatch: true,
      licenseStatusSnapshot: 'pending',
      checkpointName: 'sonda_hardware',
      ipAddress: ip,
      geoLocation: machineRow.geoLocation,
      details: `Equipo ${machineRow.hostname} (${machineRow.machineCode}) registrado con paquete cifrado${consent ? ' y perfil clínico autorizado' : ''}.`,
    });

    let fulfillment = null;
    if (orderId) {
      fulfillment = await fulfillOrderForMachine(orderId, machineRow, resolveServerUrl(req), ip);
    }

    res.json({
      ok: true,
      machineId: machineRow.id,
      machineCode: machineRow.machineCode,
      cpuIdMasked: machineRow.cpuIdMasked,
      hostname: machineRow.hostname,
      isUpdate: existing.length > 0,
      fulfillment,
    });
  } catch (error) {
    sendDbError(res, error, 'Error procesando el registro cifrado del equipo.');
  }
});

app.post('/api/license/verify', async (req, res) => {
  try {
    await ensureSeeded();
    const { licenseKey, cpuId, checkpoint, mode } = req.body ?? {};
    const ip = getClientIp(req);
    const cp = String(checkpoint || 'arranque').slice(0, 80);

    if (!licenseKey || !cpuId) {
      res.status(400).json({ allow: false, reason: 'Solicitud incompleta de verificación.' });
      return;
    }

    const found = await db
      .select({
        license: licenses,
        machine: machines,
        segment: codeSegments,
      })
      .from(licenses)
      .innerJoin(machines, eq(licenses.machineId, machines.id))
      .innerJoin(codeSegments, eq(licenses.segmentId, codeSegments.id))
      .where(eq(licenses.licenseKey, String(licenseKey).trim()))
      .limit(1);

    if (!found.length) {
      await db.insert(verificationLogs).values({
        eventType: 'license_inactive',
        cpuMatch: false,
        licenseStatusSnapshot: 'not_found',
        checkpointName: cp,
        ipAddress: ip,
        details: `Clave de licencia desconocida (${String(licenseKey).slice(0, 12)}…)`,
      });
      res.status(403).json({
        allow: false,
        reason: 'Licencia no registrada en el repositorio Cheiron.',
      });
      return;
    }

    const { license, machine, segment } = found[0];
    const isCodeMode = mode === 'machine_code' || mode === 'html_hash';
    const cpuMatch = isCodeMode
      ? String(cpuId).trim().toUpperCase() === machine.machineCode.toUpperCase() ||
        hashCpuId(String(cpuId)) === machine.cpuIdHash
      : hashCpuId(String(cpuId)) === machine.cpuIdHash;

    const expired = license.expiresAt ? new Date(license.expiresAt).getTime() < Date.now() : false;
    const isLicenseActive = license.status === 'active' && !expired && segment.isActive;

    let allow = false;
    let eventType = 'startup_check';
    let reason = 'Autorización concedida.';

    if (!cpuMatch) {
      eventType = 'hardware_mismatch';
      reason = 'Violación de hardware: el identificador del procesador no coincide con la máquina autorizada.';
    } else if (!isLicenseActive) {
      eventType = 'license_inactive';
      reason = expired
        ? 'Licencia expirada en el servidor Cheiron.'
        : !segment.isActive
          ? 'Segmento de código deshabilitado por administración.'
          : `Licencia en estado ${license.status.toUpperCase()}. Ejecución bloqueada.`;
    } else {
      allow = true;
      eventType = cp.includes('arranque') ? 'startup_check' : 'critical_point';
    }

    await db.insert(verificationLogs).values({
      licenseId: license.id,
      machineId: machine.id,
      segmentId: segment.id,
      eventType,
      cpuMatch,
      licenseStatusSnapshot: expired ? 'expired' : license.status,
      checkpointName: cp,
      ipAddress: ip,
      geoLocation: machine.geoLocation,
      details: reason,
    });

    await db.update(machines).set({ lastSeenAt: new Date(), ipAddress: ip }).where(eq(machines.id, machine.id));

    const rawUserEmail = String(req.body?.userEmail || '').trim().toLowerCase().slice(0, 160);
    const hasValidEmail = rawUserEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawUserEmail);
    const rawUserName = String(req.body?.userName || '').trim().slice(0, 120);
    const rawProfession = String(req.body?.profession || '').trim().slice(0, 100);
    const rawSpecialty = String(req.body?.medicalSpecialty || req.body?.specialty || '').trim().slice(0, 100);
    const sessionEvent = String(req.body?.sessionEvent || '').trim().toLowerCase();
    const isLogout = sessionEvent === 'logout';

    if (cpuMatch && hasValidEmail && (allow || isLogout)) {
      const now = new Date();
      const existingSession = await db
        .select()
        .from(activeUserSessions)
        .where(
          and(
            eq(activeUserSessions.licenseId, license.id),
            eq(activeUserSessions.userEmail, rawUserEmail),
          ),
        )
        .orderBy(desc(activeUserSessions.lastHeartbeatAt))
        .limit(1);

      const centerName = machine.facilityType || '';
      const deptName = machine.department || '';
      const areaName = machine.area || '';

      if (existingSession.length) {
        const prev = existingSession[0];
        const incrementLogin = sessionEvent === 'user_login' || sessionEvent === 'startup';
        await db
          .update(activeUserSessions)
          .set({
            userName: rawUserName || prev.userName,
            profession: rawProfession || prev.profession || machine.profession,
            medicalSpecialty: rawSpecialty || prev.medicalSpecialty || machine.medicalSpecialty,
            centerName: centerName || prev.centerName,
            department: deptName || prev.department,
            area: areaName || prev.area,
            ipAddress: ip,
            status: isLogout ? 'offline' : 'online',
            checkpointName: cp,
            loginCount: incrementLogin ? prev.loginCount + 1 : prev.loginCount,
            lastHeartbeatAt: now,
            disconnectedAt: isLogout ? now : null,
          })
          .where(eq(activeUserSessions.id, prev.id));
      } else if (!isLogout) {
        await db.insert(activeUserSessions).values({
          licenseId: license.id,
          machineId: machine.id,
          segmentId: segment.id,
          userEmail: rawUserEmail,
          userName: rawUserName,
          profession: rawProfession || machine.profession,
          medicalSpecialty: rawSpecialty || machine.medicalSpecialty,
          centerName,
          department: deptName,
          area: areaName,
          ipAddress: ip,
          status: 'online',
          checkpointName: cp,
          loginCount: 1,
          connectedAt: now,
          lastHeartbeatAt: now,
        });
      }

      const onlineCutoff = new Date(Date.now() - 15 * 60 * 1000);
      const liveRows = await db
        .select({ id: activeUserSessions.id })
        .from(activeUserSessions)
        .where(
          and(
            eq(activeUserSessions.licenseId, license.id),
            eq(activeUserSessions.status, 'online'),
            gte(activeUserSessions.lastHeartbeatAt, onlineCutoff),
          ),
        );
      await db
        .update(licenses)
        .set({ loggedUsersCount: liveRows.length, updatedAt: now })
        .where(eq(licenses.id, license.id));
    } else {
      const activeUsersNum = Math.max(0, Math.min(5000, Number(req.body?.activeUsers) || 0));
      if (activeUsersNum > 0) {
        await db
          .update(licenses)
          .set({ loggedUsersCount: activeUsersNum, updatedAt: new Date() })
          .where(eq(licenses.id, license.id));
      }
    }

    // Serve targeted advertising tips ONLY to free/open licenses!
    const serveAds = allow && !isLogout && license.planType === 'free' && license.adsEnabled;
    let adsPayload: Array<{
      id: number;
      title: string;
      bodyText: string;
      mediaFormat: string;
      mediaUrl: string;
      clickUrl: string;
      sponsorName: string;
    }> = [];

    if (serveAds) {
      const approvedAds = await db
        .select()
        .from(adCampaigns)
        .where(eq(adCampaigns.approvalStatus, 'approved'))
        .orderBy(desc(adCampaigns.approvedAt))
        .limit(10);

      const mSpec = machine.medicalSpecialty.toLowerCase();
      const mProf = machine.profession.toLowerCase();
      const matched = approvedAds.filter((ad) => {
        const sp = ad.targetSpecialties.toLowerCase();
        const pr = ad.targetProfessions.toLowerCase();
        const spOk = !sp || sp.includes('todas') || (mSpec && sp.includes(mSpec));
        const prOk = !pr || pr.includes('todas') || (mProf && pr.includes(mProf));
        return spOk || prOk;
      });
      const chosen = (matched.length ? matched : approvedAds).slice(0, 2);
      adsPayload = chosen.map((a) => ({
        id: a.id,
        title: a.title,
        bodyText: a.bodyText,
        mediaFormat: a.mediaFormat,
        mediaUrl: a.mediaUrl,
        clickUrl: a.clickUrl,
        sponsorName: a.sponsorName,
      }));
      for (const a of chosen) {
        await db
          .update(adCampaigns)
          .set({ impressionsCount: sql`${adCampaigns.impressionsCount} + 1` })
          .where(eq(adCampaigns.id, a.id));
      }
    }

    const ts = Date.now();
    const signature = signHmac(`${license.licenseKey}|${allow}|${ts}|${cp}`);

    res.status(allow ? 200 : 403).json({
      allow,
      status: expired ? 'expired' : license.status,
      planType: license.planType,
      adsEnabled: serveAds,
      ads: adsPayload,
      reason,
      machineCode: machine.machineCode,
      timestamp: ts,
      signature,
    });
  } catch (error) {
    sendDbError(res, error, 'Error verificando licencia en Cheiron.');
  }
});

// ============================================================================
// PUBLIC CATALOG, ORDERS, COMMUNITY STATS & AD SUBMISSION ENDPOINTS
// ============================================================================

app.get('/api/public/catalog', async (_req, res) => {
  try {
    await ensureSeeded();
    const items = await db
      .select({
        id: codeSegments.id,
        slug: codeSegments.slug,
        name: codeSegments.name,
        language: codeSegments.language,
        version: codeSegments.version,
        description: codeSegments.description,
        publicCategory: codeSegments.publicCategory,
        shortPitch: codeSegments.shortPitch,
        priceMonthlyCents: codeSegments.priceMonthlyCents,
        priceAnnualCents: codeSegments.priceAnnualCents,
        currency: codeSegments.currency,
        allowFreeLicense: codeSegments.allowFreeLicense,
        targetOs: codeSegments.targetOs,
        downloadCount: codeSegments.downloadCount,
      })
      .from(codeSegments)
      .where(and(eq(codeSegments.isPublicCatalog, true), eq(codeSegments.isActive, true)))
      .orderBy(desc(codeSegments.updatedAt));

    const providers = await db
      .select({
        id: paymentProviders.id,
        code: paymentProviders.code,
        displayName: paymentProviders.displayName,
        providerType: paymentProviders.providerType,
        environment: paymentProviders.environment,
        merchantId: paymentProviders.merchantId,
        instructions: paymentProviders.instructions,
      })
      .from(paymentProviders)
      .where(eq(paymentProviders.isEnabled, true))
      .orderBy(paymentProviders.sortOrder, paymentProviders.id);

    res.json({ catalog: items, paymentProviders: providers });
  } catch (error) {
    sendDbError(res, error, 'Error cargando el catálogo público.');
  }
});

app.post('/api/public/orders', async (req, res) => {
  try {
    await ensureSeeded();
    const segmentId = Number(req.body?.segmentId);
    const planType = ['free', 'monthly', 'annual'].includes(req.body?.planType) ? String(req.body.planType) : 'monthly';
    const buyerName = String(req.body?.buyerName || '').trim();
    const buyerEmail = String(req.body?.buyerEmail || '').trim().toLowerCase();
    const targetOs = String(req.body?.targetOs || 'Windows').trim().slice(0, 40);
    const paymentMethodCode = String(req.body?.paymentMethodCode || 'google_pay').trim().toLowerCase();
    const paymentReference = String(req.body?.paymentReference || '').trim().slice(0, 160);

    if (!Number.isInteger(segmentId) || !buyerName || !buyerEmail.includes('@')) {
      res.status(400).json({ error: 'Completa la aplicación, tu nombre y un correo válido.' });
      return;
    }

    const foundSeg = await db
      .select()
      .from(codeSegments)
      .where(and(eq(codeSegments.id, segmentId), eq(codeSegments.isPublicCatalog, true)))
      .limit(1);
    if (!foundSeg.length) {
      res.status(404).json({ error: 'La aplicación seleccionada no está disponible en el catálogo.' });
      return;
    }
    const seg = foundSeg[0];
    if (planType === 'free' && !seg.allowFreeLicense) {
      res.status(400).json({ error: 'Esta aplicación no ofrece licencia gratuita.' });
      return;
    }

    const amountCents =
      planType === 'free' ? 0 : planType === 'annual' ? seg.priceAnnualCents : seg.priceMonthlyCents;

    // Google Pay instant confirmation only in TEST sandbox / free plan; manual transfers wait admin verification
    let paymentStatus = 'pending_payment';
    let fulfillmentStatus = 'awaiting_payment';
    if (planType === 'free') {
      paymentStatus = 'paid';
      fulfillmentStatus = 'awaiting_probe';
    } else if (paymentMethodCode === 'google_pay' && paymentReference) {
      paymentStatus = 'paid';
      fulfillmentStatus = 'awaiting_probe';
    }

    const orderCode = generateCode('ORD', 4);
    const inserted = await db
      .insert(catalogOrders)
      .values({
        orderCode,
        segmentId: seg.id,
        planType,
        amountCents,
        currency: seg.currency,
        paymentMethodCode: planType === 'free' ? 'free_license' : paymentMethodCode,
        paymentReference,
        paymentStatus,
        buyerName,
        buyerEmail,
        buyerPhone: String(req.body?.buyerPhone || '').trim().slice(0, 40),
        organization: String(req.body?.organization || '').trim().slice(0, 120),
        profession: String(req.body?.profession || '').trim().slice(0, 100),
        medicalSpecialty: String(req.body?.medicalSpecialty || '').trim().slice(0, 100),
        facilityType: String(req.body?.facilityType || '').trim().slice(0, 100),
        targetOs,
        fulfillmentStatus,
      })
      .returning();

    let orderRow = inserted[0];
    if (paymentStatus === 'paid') {
      const regToken = createRegistrationToken(1440, null, orderRow.id);
      const updated = await db
        .update(catalogOrders)
        .set({ registrationToken: regToken })
        .where(eq(catalogOrders.id, orderRow.id))
        .returning();
      orderRow = updated[0];
    }

    res.status(201).json({
      order: {
        orderCode: orderRow.orderCode,
        segmentName: seg.name,
        planType: orderRow.planType,
        amountCents: orderRow.amountCents,
        currency: orderRow.currency,
        paymentStatus: orderRow.paymentStatus,
        fulfillmentStatus: orderRow.fulfillmentStatus,
        targetOs: orderRow.targetOs,
        probeReady: Boolean(orderRow.registrationToken),
      },
    });
  } catch (error) {
    sendDbError(res, error, 'No se pudo procesar el pedido.');
  }
});

app.get('/api/public/orders/:orderCode', async (req, res) => {
  try {
    const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
    const found = await db
      .select({
        order: catalogOrders,
        segmentName: codeSegments.name,
        segmentLanguage: codeSegments.language,
        machineCode: machines.machineCode,
        hostname: machines.hostname,
        buildCode: compiledBuilds.buildCode,
        licenseKey: licenses.licenseKey,
      })
      .from(catalogOrders)
      .innerJoin(codeSegments, eq(catalogOrders.segmentId, codeSegments.id))
      .leftJoin(machines, eq(catalogOrders.machineId, machines.id))
      .leftJoin(compiledBuilds, eq(catalogOrders.buildId, compiledBuilds.id))
      .leftJoin(licenses, eq(catalogOrders.licenseId, licenses.id))
      .where(eq(catalogOrders.orderCode, orderCode))
      .limit(1);

    if (!found.length) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }
    const r = found[0];
    res.json({
      order: {
        orderCode: r.order.orderCode,
        segmentName: r.segmentName,
        segmentLanguage: r.segmentLanguage,
        planType: r.order.planType,
        amountCents: r.order.amountCents,
        currency: r.order.currency,
        paymentStatus: r.order.paymentStatus,
        fulfillmentStatus: r.order.fulfillmentStatus,
        targetOs: r.order.targetOs,
        probeReady: Boolean(r.order.registrationToken),
        machineCode: r.machineCode,
        hostname: r.hostname,
        buildCode: r.buildCode,
        licenseKey: r.licenseKey,
        createdAt: r.order.createdAt,
      },
    });
  } catch (error) {
    sendDbError(res, error, 'Error consultando el estado del pedido.');
  }
});

app.get('/api/public/orders/:orderCode/probe', async (req, res) => {
  try {
    const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
    const found = await db
      .select({ order: catalogOrders, segmentName: codeSegments.name })
      .from(catalogOrders)
      .innerJoin(codeSegments, eq(catalogOrders.segmentId, codeSegments.id))
      .where(eq(catalogOrders.orderCode, orderCode))
      .limit(1);

    if (!found.length || !found[0].order.registrationToken) {
      res.status(403).json({ error: 'La sonda estará disponible cuando el pago quede confirmado.' });
      return;
    }

    const requestedTarget = String(req.query.target || req.query.lang || '').trim();
    const target = normalizeProbeTarget(requestedTarget || found[0].order.targetOs);

    const effectiveUrls = await loadEffectiveServerUrls(req);
    const pkg = await buildExecutableProbePackage({
      target,
      serverUrl: effectiveUrls.detectedExternalUrl,
      internalServerUrl: effectiveUrls.internalServerUrl || undefined,
      externalServerUrl: effectiveUrls.externalServerUrl || effectiveUrls.detectedExternalUrl,
      registrationToken: found[0].order.registrationToken,
      clientLabel: found[0].order.organization || found[0].order.buyerName,
    });

    res.setHeader('Content-Type', pkg.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
    res.send(pkg.buffer);
  } catch (error) {
    sendDbError(res, error, 'Error generando la sonda del pedido.');
  }
});

app.get('/api/public/orders/:orderCode/download', async (req, res) => {
  try {
    const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
    const found = await db
      .select({
        order: catalogOrders,
        build: compiledBuilds,
        machine: machines,
        segment: codeSegments,
      })
      .from(catalogOrders)
      .innerJoin(compiledBuilds, eq(catalogOrders.buildId, compiledBuilds.id))
      .innerJoin(machines, eq(catalogOrders.machineId, machines.id))
      .innerJoin(codeSegments, eq(catalogOrders.segmentId, codeSegments.id))
      .where(eq(catalogOrders.orderCode, orderCode))
      .limit(1);

    if (!found.length) {
      res.status(404).json({ error: 'El ejecutable compilado aún no está disponible para este pedido.' });
      return;
    }
    const { order, build, machine, segment } = found[0];
    const buf = await buildBundleZip(build, machine, segment, order.planType);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="cheiron_${order.orderCode}_${build.buildCode}.zip"`);
    res.send(buf);
  } catch (error) {
    sendDbError(res, error, 'Error descargando el ejecutable personalizado.');
  }
});

app.get('/api/public/community', async (_req, res) => {
  try {
    await ensureSeeded();
    const [activeModulesRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(licenses)
      .where(eq(licenses.status, 'active'));

    const [freeModulesRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(licenses)
      .where(and(eq(licenses.status, 'active'), eq(licenses.planType, 'free')));

    const [usersEstRow] = await db
      .select({
        totalLogged: sql<number>`coalesce(sum(${licenses.loggedUsersCount}), 0)::int`,
      })
      .from(licenses)
      .where(eq(licenses.status, 'active'));

    const [machineUsersRow] = await db
      .select({
        totalEst: sql<number>`coalesce(sum(${machines.activeUsersEstimate}), 0)::int`,
      })
      .from(machines);

    const professionRows = await db
      .select({
        label: machines.profession,
        count: sql<number>`count(*)::int`,
      })
      .from(machines)
      .where(and(eq(machines.marketingConsent, true), sql`${machines.profession} <> ''`))
      .groupBy(machines.profession)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    const specialtyRows = await db
      .select({
        label: machines.medicalSpecialty,
        count: sql<number>`count(*)::int`,
      })
      .from(machines)
      .where(and(eq(machines.marketingConsent, true), sql`${machines.medicalSpecialty} <> ''`))
      .groupBy(machines.medicalSpecialty)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    const approvedAds = await db
      .select({
        id: adCampaigns.id,
        campaignCode: adCampaigns.campaignCode,
        sponsorName: adCampaigns.sponsorName,
        title: adCampaigns.title,
        bodyText: adCampaigns.bodyText,
        mediaFormat: adCampaigns.mediaFormat,
        mediaUrl: adCampaigns.mediaUrl,
        clickUrl: adCampaigns.clickUrl,
        targetSpecialties: adCampaigns.targetSpecialties,
        impressionsCount: adCampaigns.impressionsCount,
      })
      .from(adCampaigns)
      .where(eq(adCampaigns.approvalStatus, 'approved'))
      .orderBy(desc(adCampaigns.approvedAt))
      .limit(12);

    const providers = await db
      .select({
        code: paymentProviders.code,
        displayName: paymentProviders.displayName,
        providerType: paymentProviders.providerType,
        environment: paymentProviders.environment,
        merchantId: paymentProviders.merchantId,
        instructions: paymentProviders.instructions,
      })
      .from(paymentProviders)
      .where(eq(paymentProviders.isEnabled, true))
      .orderBy(paymentProviders.sortOrder, paymentProviders.id);

    res.json({
      stats: {
        activeModules: activeModulesRow?.count ?? 0,
        freeAdReachModules: freeModulesRow?.count ?? 0,
        loggedUsers: Math.max(usersEstRow?.totalLogged ?? 0, machineUsersRow?.totalEst ?? 0),
      },
      professions: professionRows,
      specialties: specialtyRows,
      approvedAds,
      paymentProviders: providers,
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando estadísticas de la comunidad.');
  }
});

app.post('/api/public/ads', async (req, res) => {
  try {
    await ensureSeeded();
    const sponsorName = String(req.body?.sponsorName || '').trim();
    const sponsorEmail = String(req.body?.sponsorEmail || '').trim().toLowerCase();
    const title = String(req.body?.title || '').trim();
    const bodyText = String(req.body?.bodyText || '').trim();
    const mediaFormat = ['tip_text', 'image', 'video', 'banner_link'].includes(req.body?.mediaFormat)
      ? String(req.body.mediaFormat)
      : 'tip_text';
    const mediaUrl = String(req.body?.mediaUrl || '').trim();
    const clickUrl = String(req.body?.clickUrl || '').trim();
    const durationDays = Math.max(7, Math.min(90, Number(req.body?.durationDays) || 15));
    const paymentMethodCode = String(req.body?.paymentMethodCode || 'google_pay').trim();
    const paymentReference = String(req.body?.paymentReference || '').trim();

    if (!sponsorName || !sponsorEmail.includes('@') || !title || !bodyText) {
      res.status(400).json({ error: 'Completa patrocinador, correo, título y mensaje del tip publicitario.' });
      return;
    }
    if (!isSafeHttpUrl(mediaUrl) || !isSafeHttpUrl(clickUrl)) {
      res.status(400).json({ error: 'Las URLs de imagen, video o enlace deben iniciar con http:// o https://.' });
      return;
    }

    const dailyRateCents = mediaFormat === 'video' ? 1800 : mediaFormat === 'image' ? 1200 : 800;
    const budgetCents = dailyRateCents * durationDays;
    const paymentStatus = paymentMethodCode === 'google_pay' && paymentReference ? 'paid' : 'pending_payment';

    const inserted = await db
      .insert(adCampaigns)
      .values({
        campaignCode: generateCode('AD', 4),
        sponsorName,
        sponsorEmail,
        sponsorPhone: String(req.body?.sponsorPhone || '').trim(),
        title,
        bodyText,
        mediaFormat,
        mediaUrl,
        clickUrl,
        targetProfessions: String(req.body?.targetProfessions || 'Todas').trim(),
        targetSpecialties: String(req.body?.targetSpecialties || 'Todas').trim(),
        durationDays,
        budgetCents,
        currency: 'USD',
        paymentMethodCode,
        paymentReference,
        paymentStatus,
        approvalStatus: 'pending_review',
      })
      .returning();

    res.status(201).json({
      campaign: {
        campaignCode: inserted[0].campaignCode,
        title: inserted[0].title,
        budgetCents: inserted[0].budgetCents,
        currency: inserted[0].currency,
        paymentStatus: inserted[0].paymentStatus,
        approvalStatus: inserted[0].approvalStatus,
      },
    });
  } catch (error) {
    sendDbError(res, error, 'No se pudo registrar la campaña publicitaria.');
  }
});

app.post('/api/public/ads/:id/click', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    await db
      .update(adCampaigns)
      .set({ clicksCount: sql`${adCampaigns.clicksCount} + 1` })
      .where(eq(adCampaigns.id, id));
    res.json({ ok: true });
  } catch {
    res.status(200).json({ ok: false });
  }
});

// ============================================================================
// ADMIN CATALOG, PRICING, PAYMENT GATEWAYS, ORDERS & ADS ENDPOINTS
// ============================================================================

app.patch('/api/segments/:id/catalog', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const updated = await db
      .update(codeSegments)
      .set({
        isPublicCatalog: Boolean(req.body?.isPublicCatalog),
        publicCategory: String(req.body?.publicCategory || 'Clínica General').trim(),
        shortPitch: String(req.body?.shortPitch || '').trim(),
        priceMonthlyCents: Math.max(0, Math.round(Number(req.body?.priceMonthlyCents) || 0)),
        priceAnnualCents: Math.max(0, Math.round(Number(req.body?.priceAnnualCents) || 0)),
        currency: String(req.body?.currency || 'USD').trim().toUpperCase().slice(0, 6),
        allowFreeLicense: Boolean(req.body?.allowFreeLicense),
        targetOs: String(req.body?.targetOs || 'Windows / Linux / macOS').trim(),
        updatedAt: new Date(),
      })
      .where(eq(codeSegments.id, id))
      .returning();
    res.json({ segment: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando precios y publicación en catálogo.');
  }
});

app.get('/api/admin/payment-providers', requireAuth, requireRole(['owner', 'admin']), async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(paymentProviders)
      .orderBy(paymentProviders.sortOrder, paymentProviders.id);
    res.json({ providers: rows });
  } catch (error) {
    sendDbError(res, error, 'Error cargando métodos de pago.');
  }
});

app.post('/api/admin/payment-providers', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const displayName = String(req.body?.displayName || '').trim();
    const code = String(req.body?.code || displayName.toLowerCase().replace(/[^a-z0-9]+/g, '_')).trim();
    const webhookUrl = String(req.body?.webhookUrl || '').trim();
    if (!displayName || !code) {
      res.status(400).json({ error: 'Nombre y código del método de pago son obligatorios.' });
      return;
    }
    if (!isSafeHttpUrl(webhookUrl)) {
      res.status(400).json({ error: 'La URL de webhook debe iniciar con http:// o https://.' });
      return;
    }
    const inserted = await db
      .insert(paymentProviders)
      .values({
        code,
        displayName,
        providerType: ['wallet', 'card', 'transfer', 'custom'].includes(req.body?.providerType)
          ? String(req.body.providerType)
          : 'custom',
        isEnabled: Boolean(req.body?.isEnabled),
        environment: req.body?.environment === 'PRODUCTION' ? 'PRODUCTION' : 'TEST',
        merchantId: String(req.body?.merchantId || '').trim(),
        publicKeyHint: String(req.body?.publicKeyHint || '').trim(),
        webhookUrl,
        instructions: String(req.body?.instructions || '').trim(),
        updatedByEmail: req.cheironUser!.email,
      })
      .returning();
    res.status(201).json({ provider: inserted[0] });
  } catch (error) {
    sendDbError(res, error, 'No se pudo agregar el sistema de pago.');
  }
});

app.patch('/api/admin/payment-providers/:id', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const webhookUrl = req.body?.webhookUrl !== undefined ? String(req.body.webhookUrl).trim() : undefined;
    if (webhookUrl !== undefined && !isSafeHttpUrl(webhookUrl)) {
      res.status(400).json({ error: 'La URL de webhook debe iniciar con http:// o https://.' });
      return;
    }
    const updated = await db
      .update(paymentProviders)
      .set({
        displayName: req.body?.displayName !== undefined ? String(req.body.displayName).trim() : undefined,
        isEnabled: req.body?.isEnabled !== undefined ? Boolean(req.body.isEnabled) : undefined,
        environment: req.body?.environment !== undefined ? (req.body.environment === 'PRODUCTION' ? 'PRODUCTION' : 'TEST') : undefined,
        merchantId: req.body?.merchantId !== undefined ? String(req.body.merchantId).trim() : undefined,
        publicKeyHint: req.body?.publicKeyHint !== undefined ? String(req.body.publicKeyHint).trim() : undefined,
        webhookUrl,
        instructions: req.body?.instructions !== undefined ? String(req.body.instructions).trim() : undefined,
        updatedByEmail: req.cheironUser!.email,
        updatedAt: new Date(),
      })
      .where(eq(paymentProviders.id, id))
      .returning();
    res.json({ provider: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando el método de pago.');
  }
});

app.get('/api/admin/orders', requireAuth, requireRole(['owner', 'admin']), async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        order: catalogOrders,
        segmentName: codeSegments.name,
        machineCode: machines.machineCode,
        buildCode: compiledBuilds.buildCode,
      })
      .from(catalogOrders)
      .innerJoin(codeSegments, eq(catalogOrders.segmentId, codeSegments.id))
      .leftJoin(machines, eq(catalogOrders.machineId, machines.id))
      .leftJoin(compiledBuilds, eq(catalogOrders.buildId, compiledBuilds.id))
      .orderBy(desc(catalogOrders.createdAt))
      .limit(100);
    res.json({
      orders: rows.map((r) => ({
        ...r.order,
        segmentName: r.segmentName,
        machineCode: r.machineCode,
        buildCode: r.buildCode,
      })),
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando órdenes del catálogo.');
  }
});

app.post('/api/admin/orders/:id/confirm-payment', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const found = await db.select().from(catalogOrders).where(eq(catalogOrders.id, id)).limit(1);
    if (!found.length) {
      res.status(404).json({ error: 'Orden no encontrada.' });
      return;
    }
    const regToken = found[0].registrationToken || createRegistrationToken(1440, null, id);
    const updated = await db
      .update(catalogOrders)
      .set({
        paymentStatus: 'paid',
        fulfillmentStatus: found[0].buildId ? 'compiled_ready' : 'awaiting_probe',
        registrationToken: regToken,
        updatedAt: new Date(),
      })
      .where(eq(catalogOrders.id, id))
      .returning();
    res.json({ order: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error confirmando el pago de la orden.');
  }
});

app.get('/api/admin/ads', requireAuth, requireRole(['owner', 'admin']), async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(adCampaigns).orderBy(desc(adCampaigns.createdAt)).limit(100);
    res.json({ ads: rows });
  } catch (error) {
    sendDbError(res, error, 'Error cargando campañas publicitarias.');
  }
});

app.patch('/api/admin/ads/:id/status', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const approvalStatus = String(req.body?.approvalStatus || '');
    const paymentStatus = req.body?.paymentStatus ? String(req.body.paymentStatus) : undefined;
    if (!Number.isInteger(id) || !['approved', 'rejected', 'paused', 'pending_review'].includes(approvalStatus)) {
      res.status(400).json({ error: 'Estado de campaña inválido.' });
      return;
    }
    const updated = await db
      .update(adCampaigns)
      .set({
        approvalStatus,
        paymentStatus: paymentStatus === 'paid' ? 'paid' : undefined,
        approvedByEmail: approvalStatus === 'approved' ? req.cheironUser!.email : undefined,
        approvedAt: approvalStatus === 'approved' ? new Date() : undefined,
        updatedAt: new Date(),
      })
      .where(eq(adCampaigns.id, id))
      .returning();
    res.json({ ad: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando la campaña publicitaria.');
  }
});

// Live connected users & audience analytics for ad commercialization
app.get('/api/admin/active-users', requireAuth, requireRole(['owner', 'admin']), async (_req: AuthRequest, res) => {
  try {
    const windowMinutes = 15;
    const cutoffMs = Date.now() - windowMinutes * 60 * 1000;

    const rows = await db
      .select({
        session: activeUserSessions,
        licenseKey: licenses.licenseKey,
        planType: licenses.planType,
        machineCode: machines.machineCode,
        hostname: machines.hostname,
        segmentName: codeSegments.name,
      })
      .from(activeUserSessions)
      .innerJoin(licenses, eq(activeUserSessions.licenseId, licenses.id))
      .leftJoin(machines, eq(activeUserSessions.machineId, machines.id))
      .leftJoin(codeSegments, eq(activeUserSessions.segmentId, codeSegments.id))
      .orderBy(desc(activeUserSessions.lastHeartbeatAt))
      .limit(200);

    const byProfessionMap = new Map<string, { online: number; total: number }>();
    const bySpecialtyMap = new Map<string, { online: number; total: number }>();
    const byCenterMap = new Map<string, { online: number; total: number }>();
    const uniqueOnlineEmails = new Set<string>();
    let onlineCount = 0;
    let freeOnlineCount = 0;

    const bump = (map: Map<string, { online: number; total: number }>, key: string, isOnline: boolean) => {
      const cleanKey = key.trim() || 'No especificado';
      const entry = map.get(cleanKey) || { online: 0, total: 0 };
      entry.total += 1;
      if (isOnline) entry.online += 1;
      map.set(cleanKey, entry);
    };

    const sessions = rows.map((r) => {
      const s = r.session;
      const isOnlineNow =
        s.status === 'online' && new Date(s.lastHeartbeatAt).getTime() >= cutoffMs;
      if (isOnlineNow) {
        onlineCount += 1;
        uniqueOnlineEmails.add(s.userEmail.toLowerCase());
        if (r.planType === 'free') freeOnlineCount += 1;
      }
      bump(byProfessionMap, s.profession, isOnlineNow);
      bump(bySpecialtyMap, s.medicalSpecialty, isOnlineNow);
      bump(byCenterMap, s.centerName || s.department, isOnlineNow);
      return {
        id: s.id,
        licenseId: s.licenseId,
        licenseKey: r.licenseKey,
        planType: r.planType,
        machineId: s.machineId,
        machineCode: r.machineCode || '—',
        hostname: r.hostname || '—',
        segmentName: r.segmentName || '—',
        userEmail: s.userEmail,
        userName: s.userName,
        profession: s.profession,
        medicalSpecialty: s.medicalSpecialty,
        centerName: s.centerName,
        department: s.department,
        area: s.area,
        ipAddress: s.ipAddress,
        status: s.status,
        isOnlineNow,
        checkpointName: s.checkpointName,
        loginCount: s.loginCount,
        connectedAt: s.connectedAt,
        lastHeartbeatAt: s.lastHeartbeatAt,
        disconnectedAt: s.disconnectedAt,
      };
    });

    const toSortedList = (map: Map<string, { online: number; total: number }>) =>
      Array.from(map.entries())
        .map(([label, counts]) => ({ label, ...counts }))
        .sort((a, b) => b.online - a.online || b.total - a.total)
        .slice(0, 12);

    res.json({
      windowMinutes,
      onlineCount,
      uniqueOnlineEmails: uniqueOnlineEmails.size,
      freeOnlineCount,
      totalSessions: sessions.length,
      byProfession: toSortedList(byProfessionMap),
      bySpecialty: toSortedList(bySpecialtyMap),
      byCenter: toSortedList(byCenterMap),
      sessions,
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando usuarios conectados en tiempo real.');
  }
});

// ============================================================================
// ADMIN SERVER & INFRASTRUCTURE CONFIGURATION (NO SECRETS STORED IN DB)
// ============================================================================

app.get('/api/admin/server-config', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const settings = await loadServerSettings();
    const detectedExternalUrl = resolveServerUrl(req);
    const effectiveInternal = (settings.internalServerUrl || '').trim();
    const effectiveExternal =
      (settings.externalServerUrl || '').trim() ||
      (settings.autoDetectFallback !== false ? detectedExternalUrl : '');

    res.json({
      settings,
      detectedExternalUrl,
      detectedInternalIps: getDetectedLocalIps(),
      effectiveUrls: {
        internalServerUrl: effectiveInternal,
        externalServerUrl: effectiveExternal,
      },
      environment: {
        sqlHostSet: Boolean(process.env['SQL_HOST']?.trim()),
        sqlHostMasked: maskHostValue(process.env['SQL_HOST']),
        sqlDbName: process.env['SQL_DB_NAME']?.trim() || '',
        sqlUserSet: Boolean(process.env['SQL_USER']?.trim()),
        sqlPasswordSet: Boolean(process.env['SQL_PASSWORD']),
        appUrlSet: Boolean(process.env['APP_URL']?.trim()),
        masterKeySet: Boolean(process.env['CHEIRON_MASTER_KEY'] && process.env['CHEIRON_MASTER_KEY'].trim().length >= 16),
        hmacSecretSet: Boolean(process.env['CHEIRON_HMAC_SECRET'] && process.env['CHEIRON_HMAC_SECRET'].trim().length >= 16),
        geminiKeySet: Boolean(process.env['GEMINI_API_KEY']?.trim()),
        githubTokenSet: Boolean(process.env['GITHUB_TOKEN']?.trim()),
        smtpPassSet: Boolean(process.env['SMTP_PASS']?.trim()),
      },
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando la configuración del servidor.');
  }
});

app.patch('/api/admin/server-config', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const internalServerUrl = String(req.body?.internalServerUrl || '').trim().replace(/\/+$/, '');
    const externalServerUrl = String(req.body?.externalServerUrl || '').trim().replace(/\/+$/, '');
    const webhookAlertUrl = String(req.body?.webhookAlertUrl || '').trim();
    const autoDetectFallback = req.body?.autoDetectFallback !== false;

    if (!isSafeHttpUrl(internalServerUrl) || !isSafeHttpUrl(externalServerUrl) || !isSafeHttpUrl(webhookAlertUrl)) {
      res.status(400).json({ error: 'Las direcciones interna, externa y webhook deben iniciar con http:// o https://.' });
      return;
    }

    const pgSslMode = ['disable', 'prefer', 'require'].includes(req.body?.pgSslMode)
      ? String(req.body.pgSslMode)
      : 'require';

    const payload = {
      id: 'default',
      internalServerUrl,
      externalServerUrl,
      autoDetectFallback,
      pgHostHint: String(req.body?.pgHostHint || '').trim().slice(0, 200),
      pgPortHint: String(req.body?.pgPortHint || '5432').trim().replace(/[^0-9]/g, '').slice(0, 5) || '5432',
      pgDbHint: String(req.body?.pgDbHint || '').trim().slice(0, 120),
      pgSslMode,
      githubActionsRepo: String(req.body?.githubActionsRepo || '').trim().slice(0, 160),
      githubActionsWorkflow: String(req.body?.githubActionsWorkflow || 'compile-cheiron.yml').trim().slice(0, 120),
      smtpHost: String(req.body?.smtpHost || '').trim().slice(0, 160),
      smtpPort: String(req.body?.smtpPort || '587').trim().replace(/[^0-9]/g, '').slice(0, 5) || '587',
      smtpFrom: String(req.body?.smtpFrom || '').trim().slice(0, 160),
      webhookAlertUrl,
      notes: String(req.body?.notes || '').trim().slice(0, 1000),
      updatedByEmail: req.cheironUser!.email,
      updatedAt: new Date(),
    };

    const existing = await db
      .select({ id: serverSettings.id })
      .from(serverSettings)
      .where(eq(serverSettings.id, 'default'))
      .limit(1);

    let saved;
    if (existing.length) {
      const updated = await db
        .update(serverSettings)
        .set(payload)
        .where(eq(serverSettings.id, 'default'))
        .returning();
      saved = updated[0];
    } else {
      const inserted = await db.insert(serverSettings).values(payload).returning();
      saved = inserted[0];
    }

    res.json({ ok: true, settings: saved });
  } catch (error) {
    sendDbError(res, error, 'Error guardando la configuración del servidor.');
  }
});

app.post('/api/admin/server-config/test-postgres', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  const mode = req.body?.mode === 'custom' ? 'custom' : 'active';
  const started = Date.now();

  if (mode === 'active') {
    try {
      const info = await db.execute(
        sql`SELECT current_database() AS db, current_user AS usr, version() AS ver, (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public') AS tables`,
      );
      const row = (info.rows?.[0] || {}) as { db?: string; usr?: string; ver?: string; tables?: number };
      res.json({
        ok: true,
        mode: 'active',
        latencyMs: Date.now() - started,
        database: row.db || '',
        user: row.usr || '',
        tableCount: Number(row.tables || 0),
        version: String(row.ver || '').split(',')[0],
      });
    } catch (error) {
      res.status(502).json({
        ok: false,
        error: error instanceof Error ? error.message : 'No se pudo conectar al pool PostgreSQL activo.',
      });
    }
    return;
  }

  // Transient test against a custom external PostgreSQL server (credentials never stored or logged)
  const host = String(req.body?.host || '').trim();
  const port = Math.min(Math.max(Number(req.body?.port) || 5432, 1), 65535);
  const database = String(req.body?.database || '').trim();
  const user = String(req.body?.user || '').trim();
  const password = String(req.body?.password || '');
  const sslMode = String(req.body?.sslMode || 'require');

  if (!host || !database || !user) {
    res.status(400).json({ ok: false, error: 'Completa host, base de datos y usuario para probar la conexión.' });
    return;
  }

  const testPool = new Pool({
    host,
    port,
    database,
    user,
    password,
    max: 1,
    connectionTimeoutMillis: 8000,
    ssl: sslMode === 'disable' ? false : { rejectUnauthorized: false },
  });

  try {
    const result = await testPool.query(
      `SELECT current_database() AS db, current_user AS usr, version() AS ver`,
    );
    const row = result.rows?.[0] || {};
    res.json({
      ok: true,
      mode: 'custom',
      latencyMs: Date.now() - started,
      database: String(row.db || database),
      user: String(row.usr || user),
      version: String(row.ver || '').split(',')[0],
    });
  } catch (error) {
    res.status(502).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Falló la conexión de prueba a PostgreSQL.',
    });
  } finally {
    await testPool.end().catch(() => {});
  }
});

// ============================================================================
// ENTRY SESSION & PUBLIC USER REGISTRATION ROUTES (Firebase ID token required)
// ============================================================================

async function verifyBearerToken(req: express.Request) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

app.get('/api/portal/session', async (req, res) => {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    res.status(401).json({ error: 'No autorizado: sesión inválida o expirada.' });
    return;
  }

  try {
    await ensureSeeded();
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email) {
      res.status(403).json({ error: 'La cuenta no expone un correo electrónico verificado.' });
      return;
    }

    // 1. Check if this account is an authorized Cheiron administrator/operator
    const adminFound = await db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.email, email))
      .limit(1);

    if (adminFound.length && adminFound[0].isActive) {
      const row = adminFound[0];
      await db
        .update(authorizedUsers)
        .set({
          uid: decoded.uid,
          fullName: row.fullName || decoded.name || email.split('@')[0],
          lastLoginAt: new Date(),
        })
        .where(eq(authorizedUsers.id, row.id));

      res.json({
        accountType: 'admin',
        user: {
          id: row.id,
          uid: decoded.uid,
          email: row.email,
          fullName: row.fullName || decoded.name || email.split('@')[0],
          role: row.role,
          isActive: row.isActive,
          phoneHint: row.phoneHint,
          totpEnabled: row.totpEnabled,
        },
        encryptionPersistent: isPersistentKeyConfigured(),
        serverUrl: resolveServerUrl(req),
      });
      return;
    }

    // 2. Otherwise treat as external portal user (no admin API privileges)
    const portalFound = await db
      .select()
      .from(portalUsers)
      .where(eq(portalUsers.email, email))
      .limit(1);

    if (portalFound.length) {
      const p = portalFound[0];
      await db
        .update(portalUsers)
        .set({
          uid: decoded.uid,
          fullName: p.fullName || decoded.name || email.split('@')[0],
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(portalUsers.id, p.id));

      res.json({
        accountType: 'public',
        needsRegistration: p.purpose !== 'installer' && p.purpose !== 'advertiser',
        portalUser: {
          id: p.id,
          email: p.email,
          fullName: p.fullName || decoded.name || email.split('@')[0],
          purpose: p.purpose,
        },
      });
      return;
    }

    res.json({
      accountType: 'public',
      needsRegistration: true,
      portalUser: {
        email,
        fullName: decoded.name || email.split('@')[0],
        purpose: '',
      },
    });
  } catch (error) {
    sendDbError(res, error, 'Error verificando la sesión del usuario.');
  }
});

app.post('/api/portal/register', async (req, res) => {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    res.status(401).json({ error: 'No autorizado: sesión inválida o expirada.' });
    return;
  }

  try {
    const email = (decoded.email || '').trim().toLowerCase();
    const purpose = String(req.body?.purpose || '').trim();
    const fullName = String(req.body?.fullName || decoded.name || email.split('@')[0]).trim().slice(0, 120);

    if (!email) {
      res.status(400).json({ error: 'La cuenta no expone un correo válido.' });
      return;
    }
    if (purpose !== 'installer' && purpose !== 'advertiser') {
      res.status(400).json({ error: 'Selecciona si deseas descargar aplicaciones o enviar publicidad.' });
      return;
    }

    const existing = await db
      .select()
      .from(portalUsers)
      .where(eq(portalUsers.email, email))
      .limit(1);

    let saved;
    if (existing.length) {
      const updated = await db
        .update(portalUsers)
        .set({
          uid: decoded.uid,
          fullName,
          purpose,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(portalUsers.id, existing[0].id))
        .returning();
      saved = updated[0];
    } else {
      const inserted = await db
        .insert(portalUsers)
        .values({
          uid: decoded.uid,
          email,
          fullName,
          purpose,
        })
        .returning();
      saved = inserted[0];
    }

    res.json({
      ok: true,
      portalUser: {
        id: saved.id,
        email: saved.email,
        fullName: saved.fullName,
        purpose: saved.purpose,
      },
    });
  } catch (error) {
    sendDbError(res, error, 'Error registrando la preferencia del usuario.');
  }
});

// ============================================================================
// AUTHENTICATED PORTAL ROUTES (require verified Firebase token + allowlist)
// ============================================================================

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({
    user: req.cheironUser,
    encryptionPersistent: isPersistentKeyConfigured(),
    serverUrl: resolveServerUrl(req),
  });
});

// Mobile 2FA (TOTP RFC 6238) setup & verification for authorized users
app.post('/api/auth/totp/setup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const secret = generateTotpSecret();
    const enc = encryptString(secret);
    const uri = buildOtpAuthUri(req.cheironUser!.email, secret, 'Cheiron');
    const qrDataUrl = await QRCode.toDataURL(uri, { width: 220, margin: 1 });

    await db
      .update(authorizedUsers)
      .set({ totpSecretEnc: enc.cipherText })
      .where(eq(authorizedUsers.id, req.cheironUser!.id));

    res.json({ secret, uri, qrDataUrl });
  } catch (error) {
    sendDbError(res, error, 'No se pudo generar el código QR de verificación móvil.');
  }
});

app.post('/api/auth/totp/confirm', requireAuth, async (req: AuthRequest, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    const found = await db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.id, req.cheironUser!.id))
      .limit(1);

    if (!found.length || !found[0].totpSecretEnc) {
      res.status(400).json({ error: 'Primero genera el código QR de enrolamiento móvil.' });
      return;
    }

    const secret = decryptString(found[0].totpSecretEnc);
    if (!secret) {
      res.status(400).json({ error: 'La clave de enrolamiento expiró por reinicio. Genera un nuevo QR.' });
      return;
    }

    if (!verifyTotpCode(secret, code)) {
      res.status(400).json({ error: 'Código de 6 dígitos incorrecto. Revisa tu aplicación autenticadora.' });
      return;
    }

    await db
      .update(authorizedUsers)
      .set({ totpEnabled: true })
      .where(eq(authorizedUsers.id, req.cheironUser!.id));

    res.json({ ok: true, totpEnabled: true });
  } catch (error) {
    sendDbError(res, error, 'Error confirmando la verificación en dos pasos.');
  }
});

app.post('/api/auth/totp/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    const found = await db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.id, req.cheironUser!.id))
      .limit(1);

    if (!found.length || !found[0].totpEnabled || !found[0].totpSecretEnc) {
      res.json({ verified: true });
      return;
    }
    const secret = decryptString(found[0].totpSecretEnc);
    if (!secret) {
      res.status(400).json({ verified: false, error: 'Clave secreta no disponible; contacte al propietario.' });
      return;
    }
    if (!verifyTotpCode(secret, code)) {
      res.status(401).json({ verified: false, error: 'Código móvil inválido.' });
      return;
    }
    res.json({ verified: true });
  } catch (error) {
    sendDbError(res, error, 'Error validando código de teléfono.');
  }
});

app.post('/api/auth/totp/disable', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(authorizedUsers)
      .set({ totpEnabled: false, totpSecretEnc: null })
      .where(eq(authorizedUsers.id, req.cheironUser!.id));
    res.json({ ok: true, totpEnabled: false });
  } catch (error) {
    sendDbError(res, error, 'No se pudo desactivar el segundo factor móvil.');
  }
});

// Dashboard summary & statistics
app.get('/api/dashboard', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const [clientCount] = await db.select({ count: sql<number>`count(*)::int` }).from(clients);
    const [segmentCount] = await db.select({ count: sql<number>`count(*)::int` }).from(codeSegments);
    const [machineCount] = await db.select({ count: sql<number>`count(*)::int` }).from(machines);
    const [activeLicCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(licenses)
      .where(eq(licenses.status, 'active'));
    const [totalLicCount] = await db.select({ count: sql<number>`count(*)::int` }).from(licenses);
    const [violationCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(verificationLogs)
      .where(sql`${verificationLogs.eventType} in ('hardware_mismatch', 'license_inactive', 'auth_denied')`);
    const [buildCount] = await db.select({ count: sql<number>`count(*)::int` }).from(compiledBuilds);

    const recentLogs = await db
      .select({
        id: verificationLogs.id,
        eventType: verificationLogs.eventType,
        cpuMatch: verificationLogs.cpuMatch,
        licenseStatusSnapshot: verificationLogs.licenseStatusSnapshot,
        checkpointName: verificationLogs.checkpointName,
        ipAddress: verificationLogs.ipAddress,
        details: verificationLogs.details,
        createdAt: verificationLogs.createdAt,
        machineCode: machines.machineCode,
        hostname: machines.hostname,
        segmentName: codeSegments.name,
      })
      .from(verificationLogs)
      .leftJoin(machines, eq(verificationLogs.machineId, machines.id))
      .leftJoin(codeSegments, eq(verificationLogs.segmentId, codeSegments.id))
      .orderBy(desc(verificationLogs.createdAt))
      .limit(12);

    const since = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000);
    const seriesLogs = await db
      .select({
        eventType: verificationLogs.eventType,
        createdAt: verificationLogs.createdAt,
      })
      .from(verificationLogs)
      .where(gte(verificationLogs.createdAt, since));

    const buckets = new Map<string, { day: string; ok: number; blocked: number; probes: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      buckets.set(key, { day: key.slice(5), ok: 0, blocked: 0, probes: 0 });
    }
    for (const log of seriesLogs) {
      const key = new Date(log.createdAt).toISOString().slice(0, 10);
      const bucket = buckets.get(key);
      if (!bucket) continue;
      if (log.eventType === 'startup_check' || log.eventType === 'critical_point') bucket.ok++;
      else if (log.eventType === 'probe_registered' || log.eventType === 'build_compiled') bucket.probes++;
      else if (['hardware_mismatch', 'license_inactive', 'auth_denied'].includes(log.eventType)) bucket.blocked++;
    }

    res.json({
      stats: {
        clients: clientCount?.count ?? 0,
        segments: segmentCount?.count ?? 0,
        machines: machineCount?.count ?? 0,
        activeLicenses: activeLicCount?.count ?? 0,
        totalLicenses: totalLicCount?.count ?? 0,
        violations: violationCount?.count ?? 0,
        builds: buildCount?.count ?? 0,
      },
      chart: Array.from(buckets.values()),
      recentLogs,
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando el resumen del repositorio.');
  }
});

// Clients CRUD
app.get('/api/clients', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(clients).orderBy(desc(clients.createdAt));
    res.json({ clients: rows });
  } catch (error) {
    sendDbError(res, error, 'Error cargando clientes.');
  }
});

app.post('/api/clients', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'El nombre del cliente es obligatorio.' });
      return;
    }
    const code = String(req.body?.code || '').trim().toUpperCase() || generateCode('CLI', 3);
    const inserted = await db
      .insert(clients)
      .values({
        code,
        name,
        contactName: String(req.body?.contactName || '').trim(),
        contactEmail: String(req.body?.contactEmail || '').trim(),
        contactPhone: String(req.body?.contactPhone || '').trim(),
        department: String(req.body?.department || '').trim(),
        notes: String(req.body?.notes || '').trim(),
        billingStatus: 'pending_module',
        createdByEmail: req.cheironUser!.email,
      })
      .returning();
    res.status(201).json({ client: inserted[0] });
  } catch (error) {
    sendDbError(res, error, 'No se pudo crear el cliente (verifica que el código sea único).');
  }
});

app.delete('/api/clients/:id', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    await db.delete(clients).where(eq(clients.id, id));
    res.json({ ok: true });
  } catch (error) {
    sendDbError(res, error, 'Error eliminando cliente.');
  }
});

// Prompts CRUD
app.get('/api/prompts', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(hardeningPrompts).orderBy(hardeningPrompts.language, hardeningPrompts.id);
    res.json({ prompts: rows });
  } catch (error) {
    sendDbError(res, error, 'Error cargando prompts de protección.');
  }
});

app.post('/api/prompts', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const language = String(req.body?.language || 'python').trim().toLowerCase();
    const systemPrompt = String(req.body?.systemPrompt || '').trim();
    const userPromptTemplate = String(req.body?.userPromptTemplate || '').trim();
    if (!name || !systemPrompt || !userPromptTemplate) {
      res.status(400).json({ error: 'Nombre, prompt de sistema y plantilla son obligatorios.' });
      return;
    }
    const inserted = await db
      .insert(hardeningPrompts)
      .values({
        code: generateCode('CHP', 3),
        name,
        language,
        version: String(req.body?.version || '1.0').trim(),
        systemPrompt,
        userPromptTemplate,
        notes: String(req.body?.notes || '').trim(),
        isDefault: Boolean(req.body?.isDefault),
        createdByEmail: req.cheironUser!.email,
      })
      .returning();
    res.status(201).json({ prompt: inserted[0] });
  } catch (error) {
    sendDbError(res, error, 'Error guardando prompt.');
  }
});

app.patch('/api/prompts/:id', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const updated = await db
      .update(hardeningPrompts)
      .set({
        name: req.body?.name ? String(req.body.name).trim() : undefined,
        version: req.body?.version ? String(req.body.version).trim() : undefined,
        systemPrompt: req.body?.systemPrompt ? String(req.body.systemPrompt).trim() : undefined,
        userPromptTemplate: req.body?.userPromptTemplate ? String(req.body.userPromptTemplate).trim() : undefined,
        notes: req.body?.notes !== undefined ? String(req.body.notes).trim() : undefined,
        updatedAt: new Date(),
      })
      .where(eq(hardeningPrompts.id, id))
      .returning();
    res.json({ prompt: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando prompt.');
  }
});

// Code segments CRUD + Gemini prompt hardening
app.get('/api/segments', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        segment: codeSegments,
        clientName: clients.name,
        promptName: hardeningPrompts.name,
      })
      .from(codeSegments)
      .leftJoin(clients, eq(codeSegments.clientId, clients.id))
      .leftJoin(hardeningPrompts, eq(codeSegments.promptId, hardeningPrompts.id))
      .orderBy(desc(codeSegments.updatedAt));

    res.json({
      segments: rows.map((r) => ({
        ...r.segment,
        clientName: r.clientName ?? null,
        promptName: r.promptName ?? null,
        checkpoints: safeParseCheckpoints(r.segment.verificationCheckpoints),
      })),
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando segmentos de código.');
  }
});

app.post('/api/segments', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const originalSource = String(req.body?.originalSource || '');
    const language = String(req.body?.language || 'python').trim().toLowerCase();
    if (!name || !originalSource.trim()) {
      res.status(400).json({ error: 'El nombre y el código fuente son obligatorios.' });
      return;
    }
    const slugBase = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    const slug = `${slugBase || 'segmento'}-${Date.now().toString(36).slice(-4)}`;
    const checkpoints = Array.isArray(req.body?.checkpoints)
      ? req.body.checkpoints.map((c: unknown) => String(c).trim()).filter(Boolean)
      : ['arranque', 'modulo_principal'];

    const inserted = await db
      .insert(codeSegments)
      .values({
        slug,
        name,
        language,
        version: String(req.body?.version || '1.0.0').trim(),
        description: String(req.body?.description || '').trim(),
        clientId: req.body?.clientId ? Number(req.body.clientId) : null,
        promptId: req.body?.promptId ? Number(req.body.promptId) : null,
        originalSource,
        protectedSource: String(req.body?.protectedSource || ''),
        obfuscationLevel: String(req.body?.obfuscationLevel || 'high'),
        verificationCheckpoints: JSON.stringify(checkpoints.length ? checkpoints : ['arranque']),
        createdByEmail: req.cheironUser!.email,
      })
      .returning();

    res.status(201).json({ segment: { ...inserted[0], checkpoints } });
  } catch (error) {
    sendDbError(res, error, 'Error guardando el segmento de código.');
  }
});

app.patch('/api/segments/:id', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const updates: Partial<typeof codeSegments.$inferInsert> = { updatedAt: new Date() };
    if (req.body?.name !== undefined) updates.name = String(req.body.name).trim();
    if (req.body?.version !== undefined) updates.version = String(req.body.version).trim();
    if (req.body?.description !== undefined) updates.description = String(req.body.description).trim();
    if (req.body?.originalSource !== undefined) updates.originalSource = String(req.body.originalSource);
    if (req.body?.protectedSource !== undefined) updates.protectedSource = String(req.body.protectedSource);
    if (req.body?.obfuscationLevel !== undefined) updates.obfuscationLevel = String(req.body.obfuscationLevel);
    if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);
    if (req.body?.promptId !== undefined) updates.promptId = req.body.promptId ? Number(req.body.promptId) : null;
    if (req.body?.clientId !== undefined) updates.clientId = req.body.clientId ? Number(req.body.clientId) : null;
    if (Array.isArray(req.body?.checkpoints)) {
      updates.verificationCheckpoints = JSON.stringify(req.body.checkpoints.map((c: unknown) => String(c).trim()).filter(Boolean));
    }

    const updated = await db
      .update(codeSegments)
      .set(updates)
      .where(eq(codeSegments.id, id))
      .returning();

    res.json({ segment: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando el segmento.');
  }
});

app.post('/api/segments/:id/apply-prompt', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const found = await db.select().from(codeSegments).where(eq(codeSegments.id, id)).limit(1);
    if (!found.length) {
      res.status(404).json({ error: 'Segmento no encontrado.' });
      return;
    }
    const seg = found[0];
    const promptId = req.body?.promptId ? Number(req.body.promptId) : seg.promptId;
    let promptRow = null;
    if (promptId) {
      const p = await db.select().from(hardeningPrompts).where(eq(hardeningPrompts.id, promptId)).limit(1);
      promptRow = p[0] ?? null;
    }
    if (!promptRow) {
      const p = await db
        .select()
        .from(hardeningPrompts)
        .where(eq(hardeningPrompts.language, seg.language))
        .limit(1);
      promptRow = p[0] ?? null;
    }
    if (!promptRow) {
      const p = await db.select().from(hardeningPrompts).limit(1);
      promptRow = p[0] ?? null;
    }
    if (!promptRow) {
      res.status(400).json({ error: 'No hay prompts de protección registrados.' });
      return;
    }

    const machineId = req.body?.machineId ? Number(req.body.machineId) : null;
    let boundMachine: { machineCode: string; cpuIdHash: string } | null = null;
    if (machineId) {
      if (!Number.isInteger(machineId)) {
        res.status(400).json({ error: 'ID de equipo sondeado inválido.' });
        return;
      }
      const mRows = await db
        .select({ machineCode: machines.machineCode, cpuIdHash: machines.cpuIdHash })
        .from(machines)
        .where(eq(machines.id, machineId))
        .limit(1);
      if (!mRows.length) {
        res.status(404).json({ error: 'Equipo sondeado no encontrado.' });
        return;
      }
      boundMachine = mRows[0];
    }

    const serverCheckIntervalMinutes = Math.max(
      1,
      Math.min(1440, Number(req.body?.serverCheckIntervalMinutes) || 15),
    );
    const checkpoints = safeParseCheckpoints(seg.verificationCheckpoints);
    const transformed = await transformSourceWithPrompt({
      language: seg.language,
      systemPrompt: promptRow.systemPrompt,
      userPromptTemplate: promptRow.userPromptTemplate,
      sourceCode: seg.originalSource,
      checkpoints,
      obfuscationLevel: seg.obfuscationLevel,
      cpuIdHash: boundMachine?.cpuIdHash,
      machineCode: boundMachine?.machineCode,
      serverCheckIntervalSeconds: serverCheckIntervalMinutes * 60,
    });

    const updated = await db
      .update(codeSegments)
      .set({
        protectedSource: transformed,
        promptId: promptRow.id,
        updatedAt: new Date(),
      })
      .where(eq(codeSegments.id, id))
      .returning();

    res.json({
      segment: updated[0],
      protectedSource: transformed,
      promptUsed: promptRow.name,
      boundMachineCode: boundMachine?.machineCode || null,
      cpuIdHashShort: boundMachine ? boundMachine.cpuIdHash.slice(0, 12) : null,
      serverCheckIntervalMinutes,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Error aplicando el prompt de protección.';
    console.error('Prompt transform error:', error);
    res.status(500).json({ error: msg });
  }
});

app.delete('/api/segments/:id', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    await db.delete(codeSegments).where(eq(codeSegments.id, id));
    res.json({ ok: true });
  } catch (error) {
    sendDbError(res, error, 'Error eliminando segmento.');
  }
});

// Machines & Hardware Probe generation
app.get('/api/machines', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        machine: machines,
        clientName: clients.name,
      })
      .from(machines)
      .leftJoin(clients, eq(machines.clientId, clients.id))
      .orderBy(desc(machines.lastSeenAt));

    res.json({
      machines: rows.map((r) => ({
        id: r.machine.id,
        machineCode: r.machine.machineCode,
        clientId: r.machine.clientId,
        clientName: r.clientName ?? null,
        cpuIdMasked: r.machine.cpuIdMasked,
        cpuIdHashShort: r.machine.cpuIdHash.slice(0, 16),
        hostname: r.machine.hostname,
        osName: r.machine.osName,
        osVersion: r.machine.osVersion,
        architecture: r.machine.architecture,
        cpuModel: r.machine.cpuModel,
        ramGb: r.machine.ramGb,
        macHash: r.machine.macHash,
        ipAddress: r.machine.ipAddress,
        geoLocation: r.machine.geoLocation,
        department: r.machine.department,
        area: r.machine.area,
        description: r.machine.description,
        profession: r.machine.profession,
        medicalSpecialty: r.machine.medicalSpecialty,
        facilityType: r.machine.facilityType,
        marketingConsent: r.machine.marketingConsent,
        activeUsersEstimate: r.machine.activeUsersEstimate,
        encryptionKeyId: r.machine.encryptionKeyId,
        firstSeenAt: r.machine.firstSeenAt,
        lastSeenAt: r.machine.lastSeenAt,
      })),
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando equipos registrados.');
  }
});

app.post('/api/probe/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const target = normalizeProbeTarget(req.body?.target || req.body?.language);
    const packageFormat =
      String(req.body?.packageFormat || req.query?.format || 'executable').toLowerCase();
    const clientId = req.body?.clientId ? Number(req.body.clientId) : null;
    let clientLabel = '';
    if (clientId) {
      const c = await db.select().from(clients).where(eq(clients.id, clientId)).limit(1);
      clientLabel = c[0]?.name || '';
    }
    const ttlMinutes = Math.min(Math.max(Number(req.body?.ttlMinutes) || 120, 15), 1440);
    const registrationToken = createRegistrationToken(ttlMinutes, clientId);
    const effectiveUrls = await loadEffectiveServerUrls(req);

    if (packageFormat === 'script') {
      const legacyLang: 'python' | 'powershell' | 'bash' =
        target === 'windows' ? 'powershell' : target === 'linux' || target === 'macos' ? 'bash' : 'python';
      const artifact = generateProbeScript({
        language: legacyLang,
        serverUrl: effectiveUrls.detectedExternalUrl,
        internalServerUrl: effectiveUrls.internalServerUrl || undefined,
        externalServerUrl: effectiveUrls.externalServerUrl || effectiveUrls.detectedExternalUrl,
        registrationToken,
        clientLabel,
      });

      res.json({
        ...artifact,
        target,
        registrationToken,
        expiresInMinutes: ttlMinutes,
        serverUrl: effectiveUrls.externalServerUrl || effectiveUrls.detectedExternalUrl,
        internalServerUrl: effectiveUrls.internalServerUrl,
        externalServerUrl: effectiveUrls.externalServerUrl || effectiveUrls.detectedExternalUrl,
      });
      return;
    }

    const pkg = await buildExecutableProbePackage({
      target,
      serverUrl: effectiveUrls.detectedExternalUrl,
      internalServerUrl: effectiveUrls.internalServerUrl || undefined,
      externalServerUrl: effectiveUrls.externalServerUrl || effectiveUrls.detectedExternalUrl,
      registrationToken,
      clientLabel,
    });

    res.setHeader('Content-Type', pkg.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
    res.setHeader('X-Cheiron-Probe-Filename', pkg.filename);
    res.setHeader('X-Cheiron-Probe-Entry', pkg.entryFile);
    res.setHeader('X-Cheiron-Probe-Ttl', String(ttlMinutes));
    res.send(pkg.buffer);
  } catch (error) {
    sendDbError(res, error, 'No se pudo generar la sonda de análisis.');
  }
});

// Import manual machine registration directly from portal (authenticated)
app.post('/api/machines/manual', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const rawCpuId = String(req.body?.cpuId || '').trim();
    const hostname = String(req.body?.hostname || '').trim();
    if (!rawCpuId || !hostname) {
      res.status(400).json({ error: 'Hostname y CPU ID son obligatorios.' });
      return;
    }
    const cpuHash = hashCpuId(rawCpuId);
    const specsEnc = encryptString(JSON.stringify(req.body));
    const inserted = await db
      .insert(machines)
      .values({
        machineCode: generateCode('CHM', 4),
        clientId: req.body?.clientId ? Number(req.body.clientId) : null,
        cpuIdHash: cpuHash,
        cpuIdMasked: maskCpuId(rawCpuId),
        hostname,
        osName: String(req.body?.osName || ''),
        osVersion: String(req.body?.osVersion || ''),
        architecture: String(req.body?.architecture || 'x64'),
        cpuModel: String(req.body?.cpuModel || ''),
        ramGb: String(req.body?.ramGb || ''),
        geoLocation: String(req.body?.geoLocation || ''),
        department: String(req.body?.department || ''),
        area: String(req.body?.area || ''),
        description: String(req.body?.description || ''),
        rawSpecsEncrypted: specsEnc.cipherText,
        encryptionKeyId: specsEnc.keyId,
      })
      .returning();

    await db.insert(verificationLogs).values({
      machineId: inserted[0].id,
      eventType: 'probe_registered',
      cpuMatch: true,
      licenseStatusSnapshot: 'pending',
      checkpointName: 'alta_manual',
      ipAddress: getClientIp(req),
      details: `Registro manual de equipo ${hostname} (${inserted[0].machineCode})`,
    });

    res.status(201).json({ machine: inserted[0] });
  } catch (error) {
    sendDbError(res, error, 'Error registrando el equipo.');
  }
});

app.patch('/api/machines/:id', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const existing = await db.select().from(machines).where(eq(machines.id, id)).limit(1);
    if (!existing.length) {
      res.status(404).json({ error: 'Equipo no encontrado.' });
      return;
    }
    const b = req.body ?? {};
    const nextClientId =
      b.clientId === null || b.clientId === ''
        ? null
        : b.clientId !== undefined && Number.isInteger(Number(b.clientId))
          ? Number(b.clientId)
          : existing[0].clientId;
    const nextUsersEst =
      b.activeUsersEstimate !== undefined
        ? Math.max(1, Math.min(5000, Number(b.activeUsersEstimate) || 1))
        : existing[0].activeUsersEstimate;

    const updated = await db
      .update(machines)
      .set({
        clientId: nextClientId,
        facilityType: b.facilityType !== undefined ? String(b.facilityType).trim().slice(0, 140) : existing[0].facilityType,
        department: b.department !== undefined ? String(b.department).trim().slice(0, 120) : existing[0].department,
        area: b.area !== undefined ? String(b.area).trim().slice(0, 120) : existing[0].area,
        geoLocation: b.geoLocation !== undefined ? String(b.geoLocation).trim().slice(0, 140) : existing[0].geoLocation,
        description: b.description !== undefined ? String(b.description).trim().slice(0, 260) : existing[0].description,
        profession: b.profession !== undefined ? String(b.profession).trim().slice(0, 100) : existing[0].profession,
        medicalSpecialty: b.medicalSpecialty !== undefined ? String(b.medicalSpecialty).trim().slice(0, 100) : existing[0].medicalSpecialty,
        marketingConsent: b.marketingConsent !== undefined ? Boolean(b.marketingConsent) : existing[0].marketingConsent,
        activeUsersEstimate: nextUsersEst,
      })
      .where(eq(machines.id, id))
      .returning();

    res.json({ machine: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando la ficha institucional del equipo.');
  }
});

app.delete('/api/machines/:id', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    await db.delete(machines).where(eq(machines.id, id));
    res.json({ ok: true });
  } catch (error) {
    sendDbError(res, error, 'Error eliminando equipo.');
  }
});

// Licenses CRUD & Instant Toggle
app.get('/api/licenses', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        license: licenses,
        machineCode: machines.machineCode,
        hostname: machines.hostname,
        cpuIdMasked: machines.cpuIdMasked,
        department: machines.department,
        segmentName: codeSegments.name,
        segmentLanguage: codeSegments.language,
        segmentVersion: codeSegments.version,
        clientName: clients.name,
      })
      .from(licenses)
      .innerJoin(machines, eq(licenses.machineId, machines.id))
      .innerJoin(codeSegments, eq(licenses.segmentId, codeSegments.id))
      .leftJoin(clients, eq(licenses.clientId, clients.id))
      .orderBy(desc(licenses.updatedAt));

    res.json({
      licenses: rows.map((r) => ({
        ...r.license,
        machineCode: r.machineCode,
        hostname: r.hostname,
        cpuIdMasked: r.cpuIdMasked,
        department: r.department,
        segmentName: r.segmentName,
        segmentLanguage: r.segmentLanguage,
        segmentVersion: r.segmentVersion,
        clientName: r.clientName ?? null,
      })),
    });
  } catch (error) {
    sendDbError(res, error, 'Error cargando licencias.');
  }
});

app.post('/api/licenses', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const machineId = Number(req.body?.machineId);
    const segmentId = Number(req.body?.segmentId);
    if (!Number.isInteger(machineId) || !Number.isInteger(segmentId)) {
      res.status(400).json({ error: 'Selecciona un equipo y un segmento de código válidos.' });
      return;
    }
    const status = ['active', 'inactive', 'suspended', 'revoked'].includes(req.body?.status)
      ? req.body.status
      : 'active';
    const serverUrlEnc = encryptString(resolveServerUrl(req));
    const expiresAt = req.body?.expiresAt ? new Date(String(req.body.expiresAt)) : null;

    const inserted = await db
      .insert(licenses)
      .values({
        licenseKey: generateCode('CHR', 6),
        machineId,
        segmentId,
        clientId: req.body?.clientId ? Number(req.body.clientId) : null,
        status,
        serverUrlEncrypted: serverUrlEnc.cipherText,
        expiresAt,
        notes: String(req.body?.notes || '').trim(),
        activatedAt: status === 'active' ? new Date() : null,
        updatedByEmail: req.cheironUser!.email,
      })
      .returning();

    res.status(201).json({ license: inserted[0] });
  } catch (error) {
    sendDbError(res, error, 'No se pudo emitir la licencia.');
  }
});

app.patch('/api/licenses/:id/status', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '');
    if (!Number.isInteger(id) || !['active', 'inactive', 'suspended', 'revoked'].includes(status)) {
      res.status(400).json({ error: 'Estado o ID de licencia inválido.' });
      return;
    }

    const updated = await db
      .update(licenses)
      .set({
        status,
        activatedAt: status === 'active' ? new Date() : undefined,
        deactivatedAt: status !== 'active' ? new Date() : undefined,
        updatedByEmail: req.cheironUser!.email,
        updatedAt: new Date(),
      })
      .where(eq(licenses.id, id))
      .returning();

    if (!updated.length) {
      res.status(404).json({ error: 'Licencia no encontrada.' });
      return;
    }

    await db.insert(verificationLogs).values({
      licenseId: updated[0].id,
      machineId: updated[0].machineId,
      segmentId: updated[0].segmentId,
      eventType: 'license_toggled',
      cpuMatch: true,
      licenseStatusSnapshot: status,
      checkpointName: 'control_admin',
      ipAddress: getClientIp(req),
      details: `${req.cheironUser!.email} cambió el estado a ${status.toUpperCase()}.`,
    });

    res.json({ license: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando el estado de la licencia.');
  }
});

// Compile machine-bound artifact & download ZIP bundle
app.post('/api/licenses/:id/compile', requireAuth, requireRole(['owner', 'admin', 'operator']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const found = await db
      .select({ license: licenses, machine: machines, segment: codeSegments })
      .from(licenses)
      .innerJoin(machines, eq(licenses.machineId, machines.id))
      .innerJoin(codeSegments, eq(licenses.segmentId, codeSegments.id))
      .where(eq(licenses.id, id))
      .limit(1);

    if (!found.length) {
      res.status(404).json({ error: 'Licencia no encontrada.' });
      return;
    }

    const { license, machine, segment } = found[0];
    const sourceToCompile = segment.protectedSource.trim() || segment.originalSource;
    const effectiveUrls = await loadEffectiveServerUrls(req);
    const rawInternal = typeof req.body?.internalServerUrl === 'string' ? req.body.internalServerUrl.trim() : '';
    const rawExternal = typeof req.body?.externalServerUrl === 'string' ? req.body.externalServerUrl.trim() : '';

    const isValidHttpUrl = (u: string) => !u || /^https?:\/\/[^\s]+$/i.test(u);
    if (!isValidHttpUrl(rawInternal) || !isValidHttpUrl(rawExternal)) {
      res.status(400).json({ error: 'Las direcciones interna y externa deben comenzar con http:// o https://.' });
      return;
    }

    const finalInternal = rawInternal || effectiveUrls.internalServerUrl || undefined;
    const finalExternal = rawExternal || effectiveUrls.externalServerUrl || effectiveUrls.detectedExternalUrl;
    const checkpoints = safeParseCheckpoints(segment.verificationCheckpoints);

    const artifact = compileProtectedArtifact({
      language: segment.language,
      segmentName: segment.name,
      segmentSlug: segment.slug,
      sourceCode: sourceToCompile,
      obfuscationLevel: segment.obfuscationLevel,
      serverUrl: finalExternal,
      internalServerUrl: finalInternal,
      externalServerUrl: finalExternal,
      licenseKey: license.licenseKey,
      expectedCpuIdHash: machine.cpuIdHash,
      machineCode: machine.machineCode,
      checkpoints,
    });

    const buildCode = generateCode('BLD', 4);
    const inserted = await db
      .insert(compiledBuilds)
      .values({
        buildCode,
        licenseId: license.id,
        machineId: machine.id,
        segmentId: segment.id,
        language: segment.language,
        targetFilename: artifact.targetFilename,
        sha256Checksum: artifact.sha256Checksum,
        encryptedServerUrl: artifact.encryptedServerUrl,
        obfuscationLevel: segment.obfuscationLevel,
        compiledSource: artifact.compiledSource,
        createdByEmail: req.cheironUser!.email,
      })
      .returning();

    await db
      .update(codeSegments)
      .set({ downloadCount: sql`${codeSegments.downloadCount} + 1` })
      .where(eq(codeSegments.id, segment.id));

    await db.insert(verificationLogs).values({
      licenseId: license.id,
      machineId: machine.id,
      segmentId: segment.id,
      eventType: 'build_compiled',
      cpuMatch: true,
      licenseStatusSnapshot: license.status,
      checkpointName: 'compilacion',
      ipAddress: getClientIp(req),
      details: `Artefacto ${artifact.targetFilename} (${buildCode}) compilado para ${machine.hostname}.`,
    });

    res.status(201).json({
      build: inserted[0],
      instructions: artifact.buildInstructions,
    });
  } catch (error) {
    sendDbError(res, error, 'Error compilando el artefacto protegido.');
  }
});

app.get('/api/builds', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: compiledBuilds.id,
        buildCode: compiledBuilds.buildCode,
        licenseId: compiledBuilds.licenseId,
        language: compiledBuilds.language,
        targetFilename: compiledBuilds.targetFilename,
        sha256Checksum: compiledBuilds.sha256Checksum,
        obfuscationLevel: compiledBuilds.obfuscationLevel,
        createdByEmail: compiledBuilds.createdByEmail,
        createdAt: compiledBuilds.createdAt,
        machineCode: machines.machineCode,
        hostname: machines.hostname,
        segmentName: codeSegments.name,
        licenseKey: licenses.licenseKey,
      })
      .from(compiledBuilds)
      .innerJoin(machines, eq(compiledBuilds.machineId, machines.id))
      .innerJoin(codeSegments, eq(compiledBuilds.segmentId, codeSegments.id))
      .innerJoin(licenses, eq(compiledBuilds.licenseId, licenses.id))
      .orderBy(desc(compiledBuilds.createdAt))
      .limit(50);

    res.json({ builds: rows });
  } catch (error) {
    sendDbError(res, error, 'Error cargando historial de compilaciones.');
  }
});

app.get('/api/builds/:id/download', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const found = await db
      .select({ build: compiledBuilds, machine: machines, segment: codeSegments, license: licenses })
      .from(compiledBuilds)
      .innerJoin(machines, eq(compiledBuilds.machineId, machines.id))
      .innerJoin(codeSegments, eq(compiledBuilds.segmentId, codeSegments.id))
      .innerJoin(licenses, eq(compiledBuilds.licenseId, licenses.id))
      .where(eq(compiledBuilds.id, id))
      .limit(1);

    if (!found.length) {
      res.status(404).json({ error: 'Compilación no encontrada.' });
      return;
    }
    const { build, machine, segment } = found[0];
    const zip = new JSZip();
    zip.file(build.targetFilename, build.compiledSource);
    zip.file(
      'MANIFEST_CHEIRON.json',
      JSON.stringify(
        {
          buildCode: build.buildCode,
          segment: segment.name,
          version: segment.version,
          language: build.language,
          machineCode: machine.machineCode,
          cpuIdMasked: machine.cpuIdMasked,
          sha256: build.sha256Checksum,
          obfuscationLevel: build.obfuscationLevel,
          generatedAt: build.createdAt,
        },
        null,
        2,
      ),
    );
    if (build.language === 'python') {
      zip.file(
        'compilar_exe.bat',
        `@echo off\r\necho Compilando ejecutable vinculado a ${machine.machineCode}...\r\npip install pyinstaller\r\npyinstaller --onefile --clean "${build.targetFilename}"\r\npause\r\n`,
      );
      zip.file(
        'compilar_binario.sh',
        `#!/usr/bin/env bash\nset -e\npip install pyinstaller\npyinstaller --onefile --clean "${build.targetFilename}"\n`,
      );
    }

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="cheiron_${build.buildCode}.zip"`);
    res.send(buf);
  } catch (error) {
    sendDbError(res, error, 'Error descargando el paquete compilado.');
  }
});

// Verification Logs
app.get('/api/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventFilter = req.query.eventType ? String(req.query.eventType) : '';
    const baseQuery = db
      .select({
        id: verificationLogs.id,
        eventType: verificationLogs.eventType,
        cpuMatch: verificationLogs.cpuMatch,
        licenseStatusSnapshot: verificationLogs.licenseStatusSnapshot,
        checkpointName: verificationLogs.checkpointName,
        ipAddress: verificationLogs.ipAddress,
        geoLocation: verificationLogs.geoLocation,
        details: verificationLogs.details,
        createdAt: verificationLogs.createdAt,
        machineCode: machines.machineCode,
        hostname: machines.hostname,
        segmentName: codeSegments.name,
        licenseKey: licenses.licenseKey,
      })
      .from(verificationLogs)
      .leftJoin(machines, eq(verificationLogs.machineId, machines.id))
      .leftJoin(codeSegments, eq(verificationLogs.segmentId, codeSegments.id))
      .leftJoin(licenses, eq(verificationLogs.licenseId, licenses.id));

    const rows = eventFilter
      ? await baseQuery.where(eq(verificationLogs.eventType, eventFilter)).orderBy(desc(verificationLogs.createdAt)).limit(200)
      : await baseQuery.orderBy(desc(verificationLogs.createdAt)).limit(200);

    res.json({ logs: rows });
  } catch (error) {
    sendDbError(res, error, 'Error cargando estadísticas de verificación.');
  }
});

// Authorized Users Management (Owner / Admin)
app.get('/api/users', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: authorizedUsers.id,
        email: authorizedUsers.email,
        fullName: authorizedUsers.fullName,
        role: authorizedUsers.role,
        isActive: authorizedUsers.isActive,
        phoneHint: authorizedUsers.phoneHint,
        totpEnabled: authorizedUsers.totpEnabled,
        addedByEmail: authorizedUsers.addedByEmail,
        lastLoginAt: authorizedUsers.lastLoginAt,
        createdAt: authorizedUsers.createdAt,
      })
      .from(authorizedUsers)
      .orderBy(authorizedUsers.id);

    res.json({ users: rows });
  } catch (error) {
    sendDbError(res, error, 'Error cargando usuarios autorizados.');
  }
});

app.post('/api/users', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = ['admin', 'operator', 'viewer'].includes(req.body?.role) ? req.body.role : 'operator';
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Introduce un correo electrónico válido.' });
      return;
    }
    const inserted = await db
      .insert(authorizedUsers)
      .values({
        email,
        fullName: String(req.body?.fullName || '').trim(),
        role,
        isActive: true,
        phoneHint: String(req.body?.phoneHint || '').trim(),
        addedByEmail: req.cheironUser!.email,
      })
      .returning({
        id: authorizedUsers.id,
        email: authorizedUsers.email,
        fullName: authorizedUsers.fullName,
        role: authorizedUsers.role,
        isActive: authorizedUsers.isActive,
        phoneHint: authorizedUsers.phoneHint,
        totpEnabled: authorizedUsers.totpEnabled,
        addedByEmail: authorizedUsers.addedByEmail,
        lastLoginAt: authorizedUsers.lastLoginAt,
        createdAt: authorizedUsers.createdAt,
      });

    res.status(201).json({ user: inserted[0] });
  } catch (error) {
    sendDbError(res, error, 'No se pudo autorizar el usuario (puede que ya exista).');
  }
});

app.patch('/api/users/:id', requireAuth, requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const target = await db.select().from(authorizedUsers).where(eq(authorizedUsers.id, id)).limit(1);
    if (!target.length) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    if (target[0].email === 'greymolinaro@gmail.com' && req.body?.isActive === false) {
      res.status(400).json({ error: 'La cuenta propietaria principal no puede desactivarse.' });
      return;
    }
    const nextRole =
      target[0].email === 'greymolinaro@gmail.com'
        ? 'owner'
        : ['admin', 'operator', 'viewer'].includes(req.body?.role)
          ? req.body.role
          : target[0].role;

    const updated = await db
      .update(authorizedUsers)
      .set({
        role: nextRole,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : target[0].isActive,
        phoneHint: req.body?.phoneHint !== undefined ? String(req.body.phoneHint).trim() : target[0].phoneHint,
      })
      .where(and(eq(authorizedUsers.id, id)))
      .returning({
        id: authorizedUsers.id,
        email: authorizedUsers.email,
        fullName: authorizedUsers.fullName,
        role: authorizedUsers.role,
        isActive: authorizedUsers.isActive,
        phoneHint: authorizedUsers.phoneHint,
        totpEnabled: authorizedUsers.totpEnabled,
        addedByEmail: authorizedUsers.addedByEmail,
        lastLoginAt: authorizedUsers.lastLoginAt,
        createdAt: authorizedUsers.createdAt,
      });

    res.json({ user: updated[0] });
  } catch (error) {
    sendDbError(res, error, 'Error actualizando usuario autorizado.');
  }
});

// Billing records (future module schema ready)
app.get('/api/billing', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        record: billingRecords,
        clientName: clients.name,
      })
      .from(billingRecords)
      .innerJoin(clients, eq(billingRecords.clientId, clients.id))
      .orderBy(desc(billingRecords.createdAt));

    res.json({ records: rows.map((r) => ({ ...r.record, clientName: r.clientName })) });
  } catch (error) {
    sendDbError(res, error, 'Error cargando registros de facturación.');
  }
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC
// ============================================================================

const PORT = Number(process.env.PORT || 3000);

async function start() {
  try {
    await ensureDatabaseReady();
    await ensureSeeded();
  } catch (err) {
    console.error(
      '[db:bootstrap] No se pudo completar la inicialización automática (se reintentará bajo demanda):',
      err instanceof Error ? err.message : err,
    );
  }

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cheiron server listening on http://0.0.0.0:${PORT}`);
  });
}

start();
