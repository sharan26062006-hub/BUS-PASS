import crypto from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { desc, eq, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { busRoutes, digitalPasses, passApplications } from '../../db/schema.ts';
import { type AuthRequest, optionalAuth, requireAuth } from '../middleware/auth.ts';
import { ensureSeeded } from '../services/seedService.ts';
import {
  findMatchingOfficialRoutes,
  formatDetectedBusNumbers,
} from '../../data/officialBusRoutes.ts';
import { getFixedPassPrice } from '../../data/passPricing.ts';
import {
  lookupPassInProductionDb,
  lookupPhotoInProductionDb,
  syncPassRecordToProductionDb,
} from '../services/productionPassSync.ts';

const router = Router();

const QR_GUARD_SECRET =
  process.env.QR_GUARD_SECRET ||
  process.env.JWT_SECRET ||
  'tn-digital-pass-qr-guard-secret-2026';

export function computeExpiryDate(issueDate: Date, validity: string): Date {
  const d = new Date(issueDate.getTime());
  switch (validity) {
    case 'Daily':
      d.setDate(d.getDate() + 1);
      break;
    case 'Weekly':
      d.setDate(d.getDate() + 7);
      break;
    case 'Monthly':
      d.setDate(d.getDate() + 30);
      break;
    case 'Yearly':
      d.setDate(d.getDate() + 365);
      break;
    default:
      d.setDate(d.getDate() + 30);
  }
  return d;
}

function generateCardPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += chars[crypto.randomInt(0, chars.length)];
    part2 += chars[crypto.randomInt(0, chars.length)];
  }
  return `${part1}-${part2}`;
}

export function computeQrGuardHash(payload: {
  passCode: string;
  userId: number;
  phone: string;
  source: string;
  destination: string;
  applyDate: Date;
  expiryDate: Date;
  cardPassword: string;
}): string {
  const canonical = [
    payload.passCode,
    payload.userId,
    payload.phone,
    payload.source,
    payload.destination,
    payload.applyDate.toISOString(),
    payload.expiryDate.toISOString(),
    payload.cardPassword,
  ].join('|');

  return crypto
    .createHmac('sha256', QR_GUARD_SECRET)
    .update(canonical)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();
}

export function isPassApprovedForQr(
  passStatus?: string | null,
  applicationStatus?: string | null
): boolean {
  if (!passStatus) return false;
  if (
    passStatus === 'Pending' ||
    passStatus === 'Rejected' ||
    passStatus === 'Cancelled' ||
    passStatus === 'Revoked' ||
    passStatus === 'Suspended'
  ) {
    return false;
  }
  if (applicationStatus === 'Pending' || applicationStatus === 'Rejected') {
    return false;
  }
  return applicationStatus === 'Approved' || passStatus === 'Active' || passStatus === 'Expired';
}

export function isPassEligibleForQr(
  passStatus?: string | null,
  applicationStatus?: string | null
): boolean {
  return isPassApprovedForQr(passStatus, applicationStatus);
}

export async function generateUniquePassCode(year?: number): Promise<string> {
  const yr = year || new Date().getFullYear();
  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = `TNDP-${yr}-${crypto.randomInt(100000, 999999)}`;
    const existing = await db
      .select({ id: digitalPasses.id })
      .from(digitalPasses)
      .where(eq(digitalPasses.passCode, candidate))
      .limit(1);
    if (existing.length === 0) {
      return candidate;
    }
  }
  const fallback = `TNDP-${yr}-${Date.now().toString().slice(-6)}${crypto.randomInt(10, 99)}`;
  return fallback;
}

export async function createPendingDigitalPassForApplication(
  app: typeof passApplications.$inferSelect
) {
  const existing = await db
    .select()
    .from(digitalPasses)
    .where(eq(digitalPasses.applicationId, app.id))
    .limit(1);

  if (existing.length > 0) {
    return ensurePassSecurityFields(existing[0]);
  }

  const applyDate = app.createdAt || new Date();
  const issueDate = applyDate;
  const expiryDate = app.expectedExpiryDate || computeExpiryDate(applyDate, app.validity);
  const passCode = await generateUniquePassCode(applyDate.getFullYear());
  const verificationToken = crypto.randomBytes(24).toString('hex');
  const cardPassword = generateCardPassword();
  const qrGuardHash = computeQrGuardHash({
    passCode,
    userId: app.userId,
    phone: app.phone,
    source: app.source,
    destination: app.destination,
    applyDate,
    expiryDate,
    cardPassword,
  });

  const detectedBus =
    app.busNumber ||
    formatDetectedBusNumbers(findMatchingOfficialRoutes(app.source, app.destination)) ||
    null;

  const [createdPass] = await db
    .insert(digitalPasses)
    .values({
      passCode,
      applicationId: app.id,
      userId: app.userId,
      routeId: app.routeId,
      passengerName: app.fullName,
      phone: app.phone,
      photoUrl: app.photoUrl,
      guardianName: app.guardianName || null,
      guardianPhone: app.guardianPhone || null,
      category: app.category,
      source: app.source,
      destination: app.destination,
      busNumber: detectedBus,
      validity: app.validity,
      applyDate,
      issueDate,
      expiryDate,
      status: 'Pending',
      verificationToken,
      qrGuardHash,
      cardPassword,
    })
    .returning();

  void syncPassRecordToProductionDb(createdPass.passCode);
  return createdPass;
}

export async function issueDigitalPassIfEligible(applicationId: number, req?: any) {
  const apps = await db
    .select()
    .from(passApplications)
    .where(eq(passApplications.id, applicationId))
    .limit(1);

  if (apps.length === 0) return null;
  const app = apps[0];

  if (app.paymentStatus !== 'Paid') {
    return null;
  }

  // Public passes become Active immediately after verified payment;
  // Student passes remain Pending until Admin approves student documents.
  let targetPassStatus = 'Pending';
  let effectiveApplicationStatus = app.applicationStatus;
  if (app.category === 'Public' || app.applicationStatus === 'Approved') {
    targetPassStatus = 'Active';
    effectiveApplicationStatus = 'Approved';
    if (app.applicationStatus !== 'Approved') {
      await db
        .update(passApplications)
        .set({
          applicationStatus: 'Approved',
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(passApplications.id, app.id));
    }
  } else if (app.applicationStatus === 'Rejected') {
    targetPassStatus = 'Rejected';
  }

  const existing = await db
    .select()
    .from(digitalPasses)
    .where(eq(digitalPasses.applicationId, app.id))
    .limit(1);

  const detectedBus =
    app.busNumber ||
    formatDetectedBusNumbers(findMatchingOfficialRoutes(app.source, app.destination)) ||
    null;

  if (existing.length > 0) {
    let pass = await ensurePassSecurityFields(existing[0]);
    const needsBusSync = !pass.busNumber && detectedBus;
    const needsStatusSync =
      pass.status !== targetPassStatus &&
      pass.status !== 'Suspended' &&
      pass.status !== 'Revoked' &&
      pass.status !== 'Expired';
    if (needsStatusSync || needsBusSync) {
      const activatingFromPending = pass.status === 'Pending' && targetPassStatus === 'Active';
      const nextIssueDate = activatingFromPending ? new Date() : pass.issueDate;
      const nextExpiryDate = activatingFromPending
        ? computeExpiryDate(nextIssueDate, app.validity)
        : pass.expiryDate;
      const nextGuardHash = activatingFromPending
        ? computeQrGuardHash({
            passCode: pass.passCode,
            userId: pass.userId,
            phone: pass.phone,
            source: pass.source,
            destination: pass.destination,
            applyDate: pass.applyDate || pass.createdAt || nextIssueDate,
            expiryDate: nextExpiryDate,
            cardPassword: pass.cardPassword,
          })
        : pass.qrGuardHash;

      const [updated] = await db
        .update(digitalPasses)
        .set({
          ...(needsStatusSync ? { status: targetPassStatus } : {}),
          ...(needsBusSync ? { busNumber: detectedBus } : {}),
          ...(activatingFromPending
            ? {
                issueDate: nextIssueDate,
                expiryDate: nextExpiryDate,
                qrGuardHash: nextGuardHash,
              }
            : {}),
        })
        .where(eq(digitalPasses.id, pass.id))
        .returning();
      pass = updated;
    }

    if (isPassApprovedForQr(pass.status, effectiveApplicationStatus)) {
      const persisted = await ensurePassQrPersisted(
        pass,
        pass.status,
        effectiveApplicationStatus,
        req
      );
      await syncPassRecordToProductionDb(persisted.pass.passCode);
      return persisted.pass;
    }
    await syncPassRecordToProductionDb(pass.passCode);
    return pass;
  }

  const applyDate = app.createdAt || new Date();
  const issueDate = new Date();
  const expiryDate = app.expectedExpiryDate || computeExpiryDate(issueDate, app.validity);
  const passCode = await generateUniquePassCode(issueDate.getFullYear());
  const verificationToken = crypto.randomBytes(24).toString('hex');
  const cardPassword = generateCardPassword();
  const qrGuardHash = computeQrGuardHash({
    passCode,
    userId: app.userId,
    phone: app.phone,
    source: app.source,
    destination: app.destination,
    applyDate,
    expiryDate,
    cardPassword,
  });

  const [createdPass] = await db
    .insert(digitalPasses)
    .values({
      passCode,
      applicationId: app.id,
      userId: app.userId,
      routeId: app.routeId,
      passengerName: app.fullName,
      phone: app.phone,
      photoUrl: app.photoUrl,
      guardianName: app.guardianName || null,
      guardianPhone: app.guardianPhone || null,
      category: app.category,
      source: app.source,
      destination: app.destination,
      busNumber: detectedBus,
      validity: app.validity,
      applyDate,
      issueDate,
      expiryDate,
      status: targetPassStatus,
      verificationToken,
      qrGuardHash,
      cardPassword,
    })
    .returning();

  if (isPassApprovedForQr(createdPass.status, effectiveApplicationStatus)) {
    const persisted = await ensurePassQrPersisted(
      createdPass,
      createdPass.status,
      effectiveApplicationStatus,
      req
    );
    await syncPassRecordToProductionDb(persisted.pass.passCode);
    return persisted.pass;
  }

  await syncPassRecordToProductionDb(createdPass.passCode);
  return createdPass;
}

export function isGooglePreviewHost(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    lower.includes('aistudio.google.com') ||
    lower.includes('ais-dev-') ||
    lower.includes('ais-pre-') ||
    lower.includes('makersuite.google.com')
  );
}

function isDisallowedLocalOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]'
  ) {
    return true;
  }
  if (
    lower.startsWith('10.') ||
    lower.startsWith('192.168.') ||
    lower.startsWith('169.254.')
  ) {
    return true;
  }
  if (lower.startsWith('172.')) {
    const secondOctet = Number(lower.split('.')[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }
  return false;
}

export function normalizePublicAppUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    if (isGooglePreviewHost(parsed.hostname) || isGooglePreviewHost(trimmed)) {
      return null;
    }
    if (isDisallowedLocalOrPrivateHost(parsed.hostname)) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath === '/' ? '' : cleanPath}`;
  } catch {
    return null;
  }
}

function normalizePreviewHttpsUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const lowerHost = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || !lowerHost) {
      return null;
    }
    if (
      lowerHost.includes('aistudio.google.com') ||
      lowerHost.includes('makersuite.google.com')
    ) {
      return null;
    }
    if (isDisallowedLocalOrPrivateHost(lowerHost)) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function resolvePreviewOriginUrl(req?: any): string | null {
  const forwardedHost = String(req?.headers?.['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const hostHeader = String(req?.get?.('host') || '').trim();

  const candidates: Array<string | null | undefined> = [
    forwardedHost ? `${forwardedProto === 'http' ? 'http' : 'https'}://${forwardedHost}` : null,
    req?.headers?.origin ? String(req.headers.origin) : null,
    req?.headers?.referer ? String(req.headers.referer) : null,
    hostHeader ? `https://${hostHeader}` : null,
    process.env.APP_URL,
  ];

  for (const candidate of candidates) {
    const normalized = normalizePreviewHttpsUrl(candidate);
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

export const DEFAULT_QR_VERIFICATION_BASE_URL = 'https://tnbusverify-9114.ai.studio';

export function resolvePublicFrontendBaseUrl(_req?: any): {
  baseUrl: string | null;
  isPublicDomainConfigured: boolean;
} {
  // 1. Explicit PUBLIC_APP_URL env override takes top priority if set to a valid public HTTPS domain.
  const explicitPublicUrl = normalizePublicAppUrl(process.env.PUBLIC_APP_URL);
  if (explicitPublicUrl) {
    return { baseUrl: explicitPublicUrl, isPublicDomainConfigured: true };
  }

  // 2. Default to the published TN BUS PASS VERIFICATION website URL.
  const defaultVerificationUrl = normalizePublicAppUrl(DEFAULT_QR_VERIFICATION_BASE_URL);
  if (defaultVerificationUrl) {
    return { baseUrl: defaultVerificationUrl, isPublicDomainConfigured: true };
  }

  return { baseUrl: null, isPublicDomainConfigured: false };
}

export function maskMobileNumber(phone?: string | null): string {
  const clean = String(phone || '').trim();
  if (!clean) return 'Not Provided';
  if (clean.length <= 4) return 'XXXX';
  if (clean.length <= 6) {
    return `${clean.slice(0, 1)}${'X'.repeat(clean.length - 2)}${clean.slice(-1)}`;
  }
  return `${clean.slice(0, 2)}${'X'.repeat(clean.length - 4)}${clean.slice(-2)}`;
}

export function maskDateOfBirth(dob?: string | null): string | null {
  const clean = String(dob || '').trim();
  if (!clean) return null;
  const yearMatch = clean.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch) {
    return `**/**/${yearMatch[1]}`;
  }
  return '**/**/****';
}

export function buildVerificationUrl(req: any, passIdentifier: string): string | null {
  const { baseUrl } = resolvePublicFrontendBaseUrl(req);
  if (!baseUrl) {
    return null;
  }
  return `${baseUrl}/verify/${encodeURIComponent(passIdentifier)}`;
}

export async function generatePassQrDataUrlForUrl(verifyUrl: string): Promise<string> {
  return QRCode.toDataURL(verifyUrl, {
    width: 260,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0B1F3A', light: '#FFFFFF' },
  });
}

export async function generatePassQrDataUrl(
  pass: typeof digitalPasses.$inferSelect,
  _effectiveStatus: string,
  _routeCode?: string | null,
  req?: any
): Promise<string | null> {
  // Never store sensitive passenger details or localhost URLs inside the QR code;
  // encode the public verification URL with the unique Pass ID.
  const verifyUrl = buildVerificationUrl(req, pass.passCode || pass.verificationToken);
  if (!verifyUrl) {
    return null;
  }
  return generatePassQrDataUrlForUrl(verifyUrl);
}

export async function ensurePassQrPersisted(
  pass: typeof digitalPasses.$inferSelect,
  effectiveStatus: string,
  applicationStatus?: string | null,
  req?: any
): Promise<{
  pass: typeof digitalPasses.$inferSelect;
  verifyUrl: string | null;
  qrDataUrl: string | null;
  isPublicDomainConfigured: boolean;
}> {
  const { isPublicDomainConfigured } = resolvePublicFrontendBaseUrl(req);
  if (!isPassApprovedForQr(effectiveStatus, applicationStatus)) {
    return {
      pass,
      verifyUrl: null,
      qrDataUrl: null,
      isPublicDomainConfigured,
    };
  }

  const identifier = pass.passCode || pass.verificationToken;
  const computedVerifyUrl = buildVerificationUrl(req, identifier);
  const hasSavedQr =
    Boolean(pass.qrDataUrl) &&
    String(pass.qrDataUrl).startsWith('data:image/') &&
    Boolean(pass.qrVerifyUrl);

  if (hasSavedQr && pass.qrVerifyUrl) {
    const matchesTargetVerificationUrl =
      !computedVerifyUrl || pass.qrVerifyUrl === computedVerifyUrl;

    if (matchesTargetVerificationUrl) {
      return {
        pass,
        verifyUrl: pass.qrVerifyUrl,
        qrDataUrl: pass.qrDataUrl!,
        isPublicDomainConfigured:
          isPublicDomainConfigured || !isGooglePreviewHost(pass.qrVerifyUrl),
      };
    }
  }

  const targetVerifyUrl = computedVerifyUrl || pass.qrVerifyUrl || null;
  if (!targetVerifyUrl) {
    return {
      pass,
      verifyUrl: null,
      qrDataUrl: null,
      isPublicDomainConfigured,
    };
  }

  const qrDataUrl = await generatePassQrDataUrlForUrl(targetVerifyUrl);
  const [updated] = await db
    .update(digitalPasses)
    .set({
      qrVerifyUrl: targetVerifyUrl,
      qrDataUrl,
    })
    .where(eq(digitalPasses.id, pass.id))
    .returning();

  const resultPass = updated || { ...pass, qrVerifyUrl: targetVerifyUrl, qrDataUrl };
  void syncPassRecordToProductionDb(resultPass.passCode);
  return {
    pass: resultPass,
    verifyUrl: targetVerifyUrl,
    qrDataUrl,
    isPublicDomainConfigured: isPublicDomainConfigured || !isGooglePreviewHost(targetVerifyUrl),
  };
}

export async function ensurePassSecurityFields(pass: typeof digitalPasses.$inferSelect) {
  if (pass.qrGuardHash && pass.cardPassword && pass.verificationToken && pass.verificationToken.length >= 32) {
    return pass;
  }
  const cardPassword = pass.cardPassword || generateCardPassword();
  const applyDate = pass.applyDate || pass.createdAt || pass.issueDate;
  const verificationToken =
    pass.verificationToken && pass.verificationToken.length >= 32
      ? pass.verificationToken
      : crypto.randomBytes(24).toString('hex');
  const qrGuardHash = computeQrGuardHash({
    passCode: pass.passCode,
    userId: pass.userId,
    phone: pass.phone,
    source: pass.source,
    destination: pass.destination,
    applyDate,
    expiryDate: pass.expiryDate,
    cardPassword,
  });
  const [updated] = await db
    .update(digitalPasses)
    .set({ cardPassword, qrGuardHash, applyDate, verificationToken })
    .where(eq(digitalPasses.id, pass.id))
    .returning();
  return updated;
}

router.get('/my', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.authUser!.id;
    const rows = await db
      .select({
        pass: digitalPasses,
        routeCode: busRoutes.routeCode,
        routeName: busRoutes.routeName,
        applicationCode: passApplications.applicationCode,
        applicationStatus: passApplications.applicationStatus,
        paymentStatus: passApplications.paymentStatus,
        amount: passApplications.amount,
        institutionName: passApplications.institutionName,
        dateOfBirth: passApplications.dateOfBirth,
      })
      .from(digitalPasses)
      .leftJoin(busRoutes, eq(digitalPasses.routeId, busRoutes.id))
      .leftJoin(passApplications, eq(digitalPasses.applicationId, passApplications.id))
      .where(eq(digitalPasses.userId, userId))
      .orderBy(desc(digitalPasses.createdAt));

    const now = Date.now();
    const enriched = await Promise.all(
      rows.map(async (r) => {
        const secured = await ensurePassSecurityFields(r.pass);
        let effectiveStatus = secured.status;
        if (effectiveStatus === 'Active' && secured.expiryDate.getTime() < now) {
          effectiveStatus = 'Expired';
          await db
            .update(digitalPasses)
            .set({ status: 'Expired' })
            .where(eq(digitalPasses.id, secured.id));
          void syncPassRecordToProductionDb(secured.passCode);
        }

        const applicationStatus = r.applicationStatus || 'Approved';
        const approvedForQr = isPassApprovedForQr(effectiveStatus, applicationStatus);
        const persistedQr = await ensurePassQrPersisted(
          secured,
          effectiveStatus,
          applicationStatus,
          req
        );

        return {
          ...persistedQr.pass,
          cardPassword: approvedForQr ? persistedQr.pass.cardPassword : null,
          applicationCode: r.applicationCode || persistedQr.pass.passCode,
          paymentStatus: r.paymentStatus || 'Paid',
          amount: r.amount ?? getFixedPassPrice(persistedQr.pass.validity),
          institutionName: r.institutionName || null,
          dateOfBirth: r.dateOfBirth || null,
          dobMasked: false,
          busNumber:
            persistedQr.pass.busNumber ||
            formatDetectedBusNumbers(
              findMatchingOfficialRoutes(persistedQr.pass.source, persistedQr.pass.destination)
            ) ||
            null,
          status: effectiveStatus,
          applicationStatus,
          routeCode: r.routeCode,
          routeName: r.routeName,
          verifyUrl: persistedQr.verifyUrl,
          qrDataUrl: persistedQr.qrDataUrl,
          qrBaseConfigured: persistedQr.isPublicDomainConfigured,
        };
      })
    );

    return res.json({ passes: enriched });
  } catch (error) {
    console.error('Get my passes error:', error);
    return res.status(500).json({ error: 'Failed to load digital passes.' });
  }
});

// Serves the stored passenger photo by verification token or Pass ID without browser CORS restrictions
router.get('/photo-proxy/:identifier', async (req, res) => {
  try {
    await ensureSeeded();
    const raw = decodeURIComponent(String(req.params.identifier || '')).trim();
    const upper = raw.toUpperCase();
    if (!raw) {
      return res.status(400).json({ error: 'Identifier is required.' });
    }

    let photoUrl: string | null = null;
    const foundPass = await db
      .select({ photoUrl: digitalPasses.photoUrl })
      .from(digitalPasses)
      .where(or(eq(digitalPasses.verificationToken, raw), eq(digitalPasses.passCode, upper)))
      .limit(1);

    if (foundPass.length > 0) {
      photoUrl = foundPass[0].photoUrl;
    } else {
      const foundApp = await db
        .select({ photoUrl: passApplications.photoUrl })
        .from(passApplications)
        .where(eq(passApplications.applicationCode, upper))
        .limit(1);
      if (foundApp.length > 0) {
        photoUrl = foundApp[0].photoUrl;
      } else {
        photoUrl = await lookupPhotoInProductionDb(raw, upper);
      }
    }

    if (!photoUrl) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    if (photoUrl.startsWith('data:image/')) {
      const match = photoUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).json({ error: 'Invalid stored image data.' });
      }
      const mimeType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(buffer);
    }

    if (photoUrl.startsWith('https://') || photoUrl.startsWith('http://')) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(photoUrl);
      } catch {
        return res.status(400).json({ error: 'Invalid photo URL.' });
      }
      if (
        (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') ||
        isDisallowedLocalOrPrivateHost(parsedUrl.hostname)
      ) {
        return res.status(400).json({ error: 'Unsupported remote photo host.' });
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const upstream = await fetch(parsedUrl.toString(), {
          signal: controller.signal,
          headers: { Accept: 'image/*' },
        });
        if (!upstream.ok) {
          return res.status(502).json({ error: 'Failed to load remote passenger photo.' });
        }
        const contentType = upstream.headers.get('content-type') || 'image/jpeg';
        if (!contentType.startsWith('image/')) {
          return res.status(400).json({ error: 'Remote resource is not an image.' });
        }
        const arrayBuf = await upstream.arrayBuffer();
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.send(Buffer.from(arrayBuf));
      } finally {
        clearTimeout(timeout);
      }
    }

    return res.status(404).json({ error: 'Unsupported photo source.' });
  } catch (error) {
    console.error('Photo proxy error:', error);
    return res.status(500).json({ error: 'Could not retrieve passenger photo.' });
  }
});

// Public Digital Pass Verification Handler — Lookup by unique Pass ID or verification token
async function handlePublicVerifyPass(req: any, res: any) {
  try {
    await ensureSeeded();
    const candidateParam =
      req.params.token ?? req.query.passId ?? req.query.id ?? req.query.code ?? '';
    let decodedIdentifier = String(candidateParam || '');
    try {
      decodedIdentifier = decodeURIComponent(decodedIdentifier);
    } catch {
      // Keep original string if a scanner sends a non-percent-encoded value
    }
    const rawIdentifier = decodedIdentifier.replace(/[\s\u200B-\u200D\uFEFF]+/g, '').trim();
    const upperIdentifier = rawIdentifier.toUpperCase();
    const providedGuard =
      typeof req.query.guard === 'string' ? req.query.guard.trim().toUpperCase() : '';

    if (!rawIdentifier) {
      return res.status(400).json({
        valid: false,
        qrGuardVerified: false,
        status: 'Invalid',
        statusLabel: 'INVALID',
        statusColor: 'red',
        message: 'Verification Pass ID or token is required.',
      });
    }

    let fromProductionFallback = false;
    let found = await db
      .select({
        pass: digitalPasses,
        routeCode: busRoutes.routeCode,
        routeName: busRoutes.routeName,
        applicationCode: passApplications.applicationCode,
        applicationStatus: passApplications.applicationStatus,
        institutionName: passApplications.institutionName,
        dateOfBirth: passApplications.dateOfBirth,
        gender: passApplications.gender,
      })
      .from(digitalPasses)
      .leftJoin(busRoutes, eq(digitalPasses.routeId, busRoutes.id))
      .leftJoin(passApplications, eq(digitalPasses.applicationId, passApplications.id))
      .where(
        or(
          eq(digitalPasses.passCode, upperIdentifier),
          eq(digitalPasses.verificationToken, rawIdentifier)
        )
      )
      .limit(1);

    if (found.length === 0) {
      const prodMatch = await lookupPassInProductionDb(rawIdentifier, upperIdentifier);
      if (prodMatch) {
        found = [prodMatch];
        fromProductionFallback = true;
      }
    }

    const caller = req.authUser as AuthRequest['authUser'] | undefined;

    if (found.length === 0) {
      // Check if an unissued application matches by Application Code
      const apps = await db
        .select({
          application: passApplications,
          routeCode: busRoutes.routeCode,
          routeName: busRoutes.routeName,
        })
        .from(passApplications)
        .leftJoin(busRoutes, eq(passApplications.routeId, busRoutes.id))
        .where(eq(passApplications.applicationCode, upperIdentifier))
        .limit(1);

      if (apps.length > 0) {
        const app = apps[0].application;
        const isRejected = app.applicationStatus === 'Rejected';
        const canViewFullDob = Boolean(
          caller && (caller.role === 'ADMIN' || caller.id === app.userId)
        );
        return res.json({
          valid: false,
          qrGuardVerified: false,
          status: isRejected ? 'Rejected' : 'Pending',
          statusLabel: isRejected ? 'REJECTED' : 'PENDING',
          statusColor: isRejected ? 'red' : 'amber',
          pass: {
            passCode: app.applicationCode,
            applicationCode: app.applicationCode,
            passengerName: app.fullName,
            phone: maskMobileNumber(app.phone),
            photoUrl: app.photoUrl,
            guardianName: app.guardianName,
            guardianPhone: app.guardianPhone ? maskMobileNumber(app.guardianPhone) : null,
            dateOfBirth: canViewFullDob
              ? app.dateOfBirth
              : maskDateOfBirth(app.dateOfBirth),
            dobMasked: !canViewFullDob,
            institutionName: app.institutionName || null,
            category: app.category,
            validity: app.validity,
            source: app.source,
            boardingLocation: app.source,
            destination: app.destination,
            busNumber:
              app.busNumber ||
              formatDetectedBusNumbers(findMatchingOfficialRoutes(app.source, app.destination)) ||
              null,
            routeCode: apps[0].routeCode,
            routeName: apps[0].routeName,
            applyDate: app.createdAt,
            issueDate: null,
            expiryDate: app.expectedExpiryDate,
            applicationStatus: app.applicationStatus,
            currentPassStatus: isRejected ? 'Rejected' : 'Pending',
            status: isRejected ? 'Rejected' : 'Pending',
            qrDataUrl: null,
            verifyUrl: null,
          },
          message: isRejected
            ? 'Application was rejected by Transit Administration. Not valid for travel.'
            : 'Application is pending administrator approval and payment. Not valid for boarding.',
        });
      }

      return res.status(404).json({
        valid: false,
        qrGuardVerified: false,
        status: 'Invalid',
        statusLabel: 'INVALID',
        statusColor: 'red',
        message: 'Invalid verification Pass ID or token. No TN BUS SEVAI digital pass matches this code.',
      });
    }

    const record = fromProductionFallback
      ? found[0].pass
      : await ensurePassSecurityFields(found[0].pass);
    const applicationStatus = found[0].applicationStatus || 'Approved';

    // Recompute cryptographic QR Guard HMAC to verify integrity
    const expectedGuard = computeQrGuardHash({
      passCode: record.passCode,
      userId: record.userId,
      phone: record.phone,
      source: record.source,
      destination: record.destination,
      applyDate: record.applyDate || record.createdAt || record.issueDate,
      expiryDate: record.expiryDate,
      cardPassword: record.cardPassword,
    });

    const hashMatchesStored =
      record.qrGuardHash.length === expectedGuard.length &&
      crypto.timingSafeEqual(
        Buffer.from(record.qrGuardHash, 'utf8'),
        Buffer.from(expectedGuard, 'utf8')
      );

    const guardParamMatches =
      !providedGuard ||
      (providedGuard.length === expectedGuard.length &&
        crypto.timingSafeEqual(
          Buffer.from(providedGuard, 'utf8'),
          Buffer.from(expectedGuard, 'utf8')
        ));

    if (!hashMatchesStored || !guardParamMatches) {
      return res.status(400).json({
        valid: false,
        qrGuardVerified: false,
        status: 'Invalid',
        statusLabel: 'INVALID',
        statusColor: 'red',
        qrGuardHash: expectedGuard,
        pass: {
          passCode: record.passCode,
          passengerName: record.passengerName,
          phone: maskMobileNumber(record.phone),
          photoUrl: record.photoUrl,
          guardianName: record.guardianName,
          guardianPhone: record.guardianPhone ? maskMobileNumber(record.guardianPhone) : null,
          category: record.category,
          validity: record.validity,
          source: record.source,
          boardingLocation: record.source,
          destination: record.destination,
          busNumber:
            record.busNumber ||
            formatDetectedBusNumbers(findMatchingOfficialRoutes(record.source, record.destination)) ||
            null,
          routeCode: found[0].routeCode,
          routeName: found[0].routeName,
          applyDate: record.applyDate,
          issueDate: record.issueDate,
          expiryDate: record.expiryDate,
          applicationStatus,
          currentPassStatus: 'Invalid',
          status: 'Invalid',
          qrDataUrl: null,
          verifyUrl: null,
        },
        message: 'QR Guard security check failed — invalid or tampered pass credential.',
      });
    }

    // Live expiry enforcement
    let effectiveStatus = record.status;
    if (effectiveStatus === 'Active' && record.expiryDate.getTime() < Date.now()) {
      effectiveStatus = 'Expired';
      if (!fromProductionFallback) {
        await db
          .update(digitalPasses)
          .set({ status: 'Expired' })
          .where(eq(digitalPasses.id, record.id));
        void syncPassRecordToProductionDb(record.passCode);
      }
    }

    let valid = false;
    let statusLabel = 'INVALID';
    let statusColor: 'green' | 'red' | 'orange' | 'amber' = 'red';
    let message = 'This bus pass is not valid for travel.';

    if (
      effectiveStatus === 'Cancelled' ||
      effectiveStatus === 'Revoked' ||
      effectiveStatus === 'Suspended'
    ) {
      statusLabel = 'CANCELLED';
      statusColor = 'orange';
      message =
        effectiveStatus === 'Cancelled'
          ? 'This digital bus pass has been cancelled and is no longer valid for travel.'
          : 'This digital bus pass has been revoked or suspended by Tamil Nadu State Transport Administration.';
    } else if (effectiveStatus === 'Pending' || applicationStatus === 'Pending') {
      effectiveStatus = 'Pending';
      statusLabel = 'PENDING';
      statusColor = 'amber';
      message = 'Application is pending administrator approval. Not valid for boarding.';
    } else if (effectiveStatus === 'Rejected' || applicationStatus === 'Rejected') {
      effectiveStatus = 'Rejected';
      statusLabel = 'REJECTED';
      statusColor = 'red';
      message = 'Application was rejected by Transit Administration. Not authorized for travel.';
    } else if (effectiveStatus === 'Expired') {
      statusLabel = 'EXPIRED';
      statusColor = 'red';
      message = 'This digital bus pass has expired. Renewal required.';
    } else if (effectiveStatus === 'Active' && applicationStatus === 'Approved') {
      valid = true;
      statusLabel = 'ACTIVE';
      statusColor = 'green';
      message = 'Approved, active, and within validity period. Authorized for boarding.';
    }

    const persistedQr = fromProductionFallback
      ? {
          pass: record,
          verifyUrl:
            record.qrVerifyUrl ||
            buildVerificationUrl(req, record.passCode || record.verificationToken),
          qrDataUrl:
            record.qrDataUrl ||
            (await generatePassQrDataUrl(record, effectiveStatus, found[0].routeCode, req)),
          isPublicDomainConfigured: resolvePublicFrontendBaseUrl(req).isPublicDomainConfigured,
        }
      : await ensurePassQrPersisted(record, effectiveStatus, applicationStatus, req);

    const canViewPrivateFields = Boolean(
      caller && (caller.role === 'ADMIN' || (!fromProductionFallback && caller.id === record.userId))
    );
    const canViewFullDob = canViewPrivateFields;
    const rawDob = found[0].dateOfBirth || null;

    // Public verification payload — masks full mobile numbers and masks DOB unless authenticated owner/admin;
    // never expose card passwords on unauthenticated public verification responses.
    return res.json({
      valid,
      qrGuardVerified: true,
      qrGuardHash: persistedQr.pass.qrGuardHash,
      cardPassword: valid && canViewPrivateFields ? persistedQr.pass.cardPassword : null,
      status: effectiveStatus,
      statusLabel,
      statusColor,
      qrBaseConfigured: persistedQr.isPublicDomainConfigured,
      pass: {
        passCode: persistedQr.pass.passCode,
        applicationCode: found[0].applicationCode || persistedQr.pass.passCode,
        passengerName: persistedQr.pass.passengerName,
        phone: maskMobileNumber(persistedQr.pass.phone),
        photoUrl: persistedQr.pass.photoUrl,
        gender: found[0].gender || null,
        dateOfBirth: canViewFullDob ? rawDob : maskDateOfBirth(rawDob),
        dobMasked: !canViewFullDob,
        institutionName: found[0].institutionName || null,
        guardianName: persistedQr.pass.guardianName,
        guardianPhone: persistedQr.pass.guardianPhone
          ? maskMobileNumber(persistedQr.pass.guardianPhone)
          : null,
        category: persistedQr.pass.category,
        validity: persistedQr.pass.validity,
        source: persistedQr.pass.source,
        boardingLocation: persistedQr.pass.source,
        destination: persistedQr.pass.destination,
        busNumber:
          persistedQr.pass.busNumber ||
          formatDetectedBusNumbers(
            findMatchingOfficialRoutes(persistedQr.pass.source, persistedQr.pass.destination)
          ) ||
          null,
        routeCode: found[0].routeCode,
        routeName: found[0].routeName,
        applyDate: persistedQr.pass.applyDate,
        issueDate: persistedQr.pass.issueDate,
        expiryDate: persistedQr.pass.expiryDate,
        applicationStatus,
        currentPassStatus: effectiveStatus,
        status: effectiveStatus,
        qrGuardHash: persistedQr.pass.qrGuardHash,
        cardPassword: valid && canViewPrivateFields ? persistedQr.pass.cardPassword : null,
        qrDataUrl: persistedQr.qrDataUrl,
        verifyUrl: persistedQr.verifyUrl,
        qrBaseConfigured: persistedQr.isPublicDomainConfigured,
        photoToken: persistedQr.pass.passCode,
      },
      message,
    });
  } catch (error) {
    console.error('Verify pass error:', error);
    return res.status(500).json({
      valid: false,
      isServiceError: true,
      status: 'ServiceError',
      statusLabel: 'VERIFICATION ERROR',
      statusColor: 'amber',
      message: 'Verification service temporarily unavailable. Please retry.',
      error: 'Verification service temporarily unavailable.',
    });
  }
}

router.get('/verify', optionalAuth, handlePublicVerifyPass);
router.get('/verify/:token', optionalAuth, handlePublicVerifyPass);
router.get('/verify-pass/:token', optionalAuth, handlePublicVerifyPass);

export default router;
