import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  addDaysDateString,
  computeAvailableSlots,
  createTenantTemplate,
  getTodayDateString,
  isProfessionalVisibleInMode,
  isServiceVisibleInMode,
  isValidTenantSlug,
  minutesToTime,
  mutateDb,
  readDb,
  resolveTenant,
  slugifyTenantName,
  timeToMinutes,
  toTenantSummary,
} from './src/server/store.ts';
import type {
  Appointment,
  AppointmentStatus,
  BusinessMode,
  BusinessSegment,
  ClientProfile,
  ProfessionalItem,
  ServiceItem,
  SubscriptionStatus,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isSafeImageUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed === '') return true;
  if (trimmed.length > 1_500_000) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getEnvAdminUser(): string {
  return (process.env.ADMIN_USER || 'admin').trim().toLowerCase();
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getEnvSuperAdminUser(): string {
  return (process.env.SUPER_ADMIN_USER || 'dono').trim().toLowerCase();
}

function getEnvSuperAdminPassword(): string {
  return (process.env.SUPER_ADMIN_PASSWORD || '').trim();
}

function getEnvOwnerRecoveryKey(): string {
  return (process.env.OWNER_RECOVERY_KEY || '').trim();
}

function generateRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  let raw = '';
  for (let i = 0; i < 12; i += 1) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `REC-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function normalizeRecoveryCode(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function createAuthRecordWithRecovery(username: string, password: string) {
  const { salt, hash } = hashPassword(password);
  const recoveryCode = generateRecoveryCode();
  const { salt: recoverySalt, hash: recoveryHash } = hashPassword(recoveryCode);
  return {
    record: {
      username,
      salt,
      hash,
      recoverySalt,
      recoveryHash,
      updatedAt: new Date().toISOString(),
    },
    recoveryCode,
  };
}

function verifySecretEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

interface TokenClaims {
  role: 'superadmin' | 'admin' | 'client';
  tenantId?: string;
  clientId?: string;
  exp: number;
  nonce: string;
}

function createSignedToken(
  role: 'superadmin' | 'admin' | 'client',
  opts?: { tenantId?: string; clientId?: string }
): string {
  const claims: TokenClaims = {
    role,
    ...(opts?.tenantId ? { tenantId: opts.tenantId } : {}),
    ...(opts?.clientId ? { clientId: opts.clientId } : {}),
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function parseVerifiedToken(token: string): TokenClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!verifySecretEqual(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as TokenClaims;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return null;
    if (
      decoded.role !== 'superadmin' &&
      decoded.role !== 'admin' &&
      decoded.role !== 'client'
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeDigits(value: unknown, maxLen = 15): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\D/g, '').slice(0, maxLen);
}

function normalizeWhatsappKey(digits: string): string {
  if (digits.length >= 12 && digits.startsWith('55')) {
    return digits.slice(2);
  }
  return digits;
}

function toPublicClientProfile(record: {
  id: string;
  name: string;
  whatsapp: string;
  createdAt: string;
}): ClientProfile {
  return {
    id: record.id,
    name: record.name,
    whatsapp: record.whatsapp,
    createdAt: record.createdAt,
  };
}

function getRequestedTenantSlug(req: Request): string {
  const headerSlug = typeof req.headers['x-tenant-slug'] === 'string' ? req.headers['x-tenant-slug'] : '';
  const querySlug = typeof req.query.tenant === 'string' ? req.query.tenant : '';
  return sanitizeText(headerSlug || querySlug, 60).toLowerCase();
}

interface ScopedRequest extends Request {
  tenantId?: string;
  clientId?: string;
}

function requireAdmin(req: ScopedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const claims = token ? parseVerifiedToken(token) : null;
  if (!claims || claims.role !== 'admin' || !claims.tenantId) {
    res.status(401).json({ error: 'Sessão expirada ou não autorizada.' });
    return;
  }
  const db = readDb();
  const tenant = resolveTenant(db, getRequestedTenantSlug(req));
  if (!tenant || tenant.id !== claims.tenantId) {
    res.status(401).json({ error: 'Sessão inválida para este estabelecimento.' });
    return;
  }
  req.tenantId = tenant.id;
  next();
}

function requireClient(req: ScopedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const claims = token ? parseVerifiedToken(token) : null;
  if (!claims || claims.role !== 'client' || !claims.clientId || !claims.tenantId) {
    res.status(401).json({ error: 'Faça login para acessar seus agendamentos.' });
    return;
  }
  const db = readDb();
  const tenant = resolveTenant(db, getRequestedTenantSlug(req));
  if (!tenant || tenant.id !== claims.tenantId) {
    res.status(401).json({ error: 'Faça login novamente neste estabelecimento.' });
    return;
  }
  req.tenantId = tenant.id;
  req.clientId = claims.clientId;
  next();
}

function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const claims = token ? parseVerifiedToken(token) : null;
  if (!claims || claims.role !== 'superadmin') {
    res.status(401).json({ error: 'Sessão do painel de dono expirada ou não autorizada.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Public bootstrap (scoped by tenant slug, hides catalog if suspended)
  app.get('/api/public/bootstrap', (req, res) => {
    const db = readDb();
    const tenant = resolveTenant(db, getRequestedTenantSlug(req));
    if (!tenant) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }

    const mode = tenant.brand.businessMode || 'beauty';
    const isSuspended = tenant.subscriptionStatus === 'suspended';

    res.json({
      tenantSlug: tenant.slug,
      subscriptionStatus: tenant.subscriptionStatus,
      supportWhatsapp: db.platform.supportWhatsapp,
      pixKey: db.platform.pixKey,
      brand: tenant.brand,
      schedule: tenant.schedule,
      services: isSuspended
        ? []
        : tenant.services.filter((s) => s.active && isServiceVisibleInMode(s, mode)),
      professionals: isSuspended
        ? []
        : tenant.professionals.filter((p) => p.active && isProfessionalVisibleInMode(p, mode)),
    });
  });

  // Public slot availability (returns only free HH:MM times, zero client PII)
  app.get('/api/public/availability', (req, res) => {
    const date = sanitizeText(req.query.date, 10);
    const professionalId = sanitizeText(req.query.professionalId, 80);
    const serviceId = sanitizeText(req.query.serviceId, 80);
    const clientDate = sanitizeText(req.query.clientDate, 10);
    const clientNowRaw = req.query.clientNowMinutes;
    const clientNowMinutes =
      typeof clientNowRaw === 'string' && /^\d+$/.test(clientNowRaw)
        ? Number(clientNowRaw)
        : undefined;

    if (!DATE_RE.test(date)) {
      res.status(400).json({ error: 'Data inválida.' });
      return;
    }

    const db = readDb();
    const tenant = resolveTenant(db, getRequestedTenantSlug(req));
    if (!tenant) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }
    if (tenant.subscriptionStatus === 'suspended') {
      res.status(403).json({
        error: 'Agendamento online temporariamente suspenso para este estabelecimento.',
      });
      return;
    }

    const mode = tenant.brand.businessMode || 'beauty';
    const professional = tenant.professionals.find(
      (p) => p.id === professionalId && p.active && isProfessionalVisibleInMode(p, mode)
    );
    const service = tenant.services.find(
      (s) => s.id === serviceId && s.active && isServiceVisibleInMode(s, mode)
    );

    if (!professional || !service) {
      res.status(404).json({ error: 'Serviço ou profissional não encontrado.' });
      return;
    }

    const result = computeAvailableSlots(tenant, {
      date,
      professionalId: professional.id,
      durationMinutes: service.durationMinutes,
      clientDate: DATE_RE.test(clientDate) ? clientDate : undefined,
      clientNowMinutes,
    });

    res.json({
      date,
      open: result.open,
      reason: result.reason,
      slots: result.slots,
    });
  });

  // Public booking creation (tenant-scoped, atomic lock + server-side price/duration lookup)
  app.post('/api/public/appointments', async (req, res) => {
    const requestedSlug = getRequestedTenantSlug(req);
    const clientName = sanitizeText(req.body?.clientName, 80);
    const clientWhatsapp = normalizeWhatsappKey(sanitizeDigits(req.body?.clientWhatsapp, 15));
    const serviceId = sanitizeText(req.body?.serviceId, 80);
    const professionalId = sanitizeText(req.body?.professionalId, 80);
    const date = sanitizeText(req.body?.date, 10);
    const startTime = sanitizeText(req.body?.startTime, 5);
    const clientDate = sanitizeText(req.body?.clientDate, 10);
    const clientNowMinutes =
      typeof req.body?.clientNowMinutes === 'number' && Number.isFinite(req.body.clientNowMinutes)
        ? Math.floor(req.body.clientNowMinutes)
        : undefined;

    const bearer = extractBearerToken(req);
    const claims = bearer ? parseVerifiedToken(bearer) : null;

    if (clientName.length < 2) {
      res.status(400).json({ error: 'Informe seu nome completo.' });
      return;
    }
    if (clientWhatsapp.length < 10 || clientWhatsapp.length > 13) {
      res.status(400).json({ error: 'Informe um WhatsApp válido com DDD.' });
      return;
    }
    if (!DATE_RE.test(date) || !TIME_RE.test(startTime)) {
      res.status(400).json({ error: 'Data ou horário inválido.' });
      return;
    }

    try {
      const outcome = await mutateDb((db) => {
        const tenant = resolveTenant(db, requestedSlug);
        if (!tenant) {
          return { status: 404 as const, error: 'Estabelecimento não encontrado.' };
        }
        if (tenant.subscriptionStatus === 'suspended') {
          return {
            status: 403 as const,
            error: 'Agendamento online temporariamente suspenso para este estabelecimento.',
          };
        }

        const authenticatedClientId =
          claims?.role === 'client' && claims.tenantId === tenant.id
            ? claims.clientId
            : undefined;

        const mode = tenant.brand.businessMode || 'beauty';
        const service = tenant.services.find(
          (s) => s.id === serviceId && s.active && isServiceVisibleInMode(s, mode)
        );
        const professional = tenant.professionals.find(
          (p) => p.id === professionalId && p.active && isProfessionalVisibleInMode(p, mode)
        );

        if (!service || !professional) {
          return { status: 404 as const, error: 'Serviço ou profissional indisponível.' };
        }

        const availability = computeAvailableSlots(tenant, {
          date,
          professionalId: professional.id,
          durationMinutes: service.durationMinutes,
          clientDate: DATE_RE.test(clientDate) ? clientDate : undefined,
          clientNowMinutes,
        });

        if (!availability.open || !availability.slots.includes(startTime)) {
          return {
            status: 409 as const,
            error: 'Este horário não está mais disponível. Por favor, escolha outro horário.',
          };
        }

        const startMin = timeToMinutes(startTime);
        const endTime = minutesToTime(startMin + service.durationMinutes);
        const randomCode = Math.floor(1000 + Math.random() * 9000);

        let linkedClient = tenant.clients.find(
          (c) => normalizeWhatsappKey(c.whatsapp) === clientWhatsapp
        );
        if (!linkedClient) {
          linkedClient = {
            id: authenticatedClientId || `cli_${crypto.randomBytes(6).toString('hex')}`,
            name: clientName,
            whatsapp: clientWhatsapp,
            createdAt: new Date().toISOString(),
          };
          tenant.clients.push(linkedClient);
        }

        const appointment: Appointment = {
          id: `apt_${crypto.randomBytes(6).toString('hex')}`,
          code: `AUR-${randomCode}`,
          clientId: authenticatedClientId || linkedClient.id,
          clientName,
          clientWhatsapp,
          serviceId: service.id,
          serviceName: service.name,
          servicePrice: service.price,
          serviceDuration: service.durationMinutes,
          professionalId: professional.id,
          professionalName: professional.name,
          date,
          startTime,
          endTime,
          status: 'pending',
          createdAt: new Date().toISOString(),
        };

        tenant.appointments.push(appointment);
        return { status: 201 as const, appointment };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.status(201).json({ appointment: outcome.appointment });
    } catch {
      res.status(500).json({ error: 'Erro interno ao registrar agendamento.' });
    }
  });

  // Client Auth: Simple Phone-Only Login (scoped per tenant)
  app.post('/api/client/phone-login', async (req, res) => {
    const requestedSlug = getRequestedTenantSlug(req);
    const whatsapp = normalizeWhatsappKey(sanitizeDigits(req.body?.whatsapp, 15));
    const name = sanitizeText(req.body?.name, 80);

    if (whatsapp.length < 10 || whatsapp.length > 13) {
      res.status(400).json({ error: 'Informe um WhatsApp válido com DDD.' });
      return;
    }

    const outcome = await mutateDb((db) => {
      const tenant = resolveTenant(db, requestedSlug);
      if (!tenant) return { status: 404 as const, error: 'Estabelecimento não encontrado.' };

      let client = tenant.clients.find((c) => normalizeWhatsappKey(c.whatsapp) === whatsapp);

      if (!client) {
        const previousApt = [...tenant.appointments]
          .reverse()
          .find((apt) => normalizeWhatsappKey(apt.clientWhatsapp) === whatsapp);

        const resolvedName = name.length >= 2 ? name : previousApt?.clientName || '';
        if (resolvedName.length < 2) {
          return { needsName: true as const };
        }

        client = {
          id: `cli_${crypto.randomBytes(6).toString('hex')}`,
          name: resolvedName,
          whatsapp,
          createdAt: new Date().toISOString(),
        };
        tenant.clients.push(client);
      } else if (name.length >= 2 && client.name !== name) {
        client.name = name;
      }

      return {
        needsName: false as const,
        tenantId: tenant.id,
        client: toPublicClientProfile(client),
      };
    });

    if ('error' in outcome && outcome.status) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    if ('needsName' in outcome && outcome.needsName) {
      res.json({ needsName: true });
      return;
    }

    const token = createSignedToken('client', {
      tenantId: outcome.tenantId,
      clientId: outcome.client.id,
    });
    res.json({ needsName: false, token, client: outcome.client });
  });

  app.get('/api/client/me', requireClient, (req: ScopedRequest, res) => {
    const db = readDb();
    const tenant = db.tenants.find((t) => t.id === req.tenantId);
    const client = tenant?.clients.find((c) => c.id === req.clientId);
    if (!client) {
      res.status(401).json({ error: 'Conta não encontrada.' });
      return;
    }
    res.json({ client: toPublicClientProfile(client) });
  });

  app.get('/api/client/appointments', requireClient, (req: ScopedRequest, res) => {
    const db = readDb();
    const tenant = db.tenants.find((t) => t.id === req.tenantId);
    const client = tenant?.clients.find((c) => c.id === req.clientId);
    if (!tenant || !client) {
      res.status(401).json({ error: 'Conta não encontrada.' });
      return;
    }

    const clientPhone = normalizeWhatsappKey(client.whatsapp);
    const ownAppointments = tenant.appointments
      .filter(
        (apt) =>
          apt.clientId === client.id ||
          normalizeWhatsappKey(apt.clientWhatsapp) === clientPhone
      )
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.startTime.localeCompare(a.startTime);
      });

    res.json({ appointments: ownAppointments });
  });

  app.patch('/api/client/appointments/:id/cancel', requireClient, async (req: ScopedRequest, res) => {
    const id = sanitizeText(req.params.id, 80);
    const outcome = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      const client = tenant?.clients.find((c) => c.id === req.clientId);
      if (!tenant || !client) return { status: 401 as const, error: 'Conta não encontrada.' };

      const clientPhone = normalizeWhatsappKey(client.whatsapp);
      const apt = tenant.appointments.find((item) => item.id === id);
      if (
        !apt ||
        (apt.clientId !== client.id && normalizeWhatsappKey(apt.clientWhatsapp) !== clientPhone)
      ) {
        return { status: 404 as const, error: 'Agendamento não encontrado.' };
      }

      if (apt.status !== 'pending') {
        return {
          status: 409 as const,
          error: 'Apenas agendamentos pendentes podem ser cancelados.',
        };
      }

      apt.status = 'cancelled';
      return { status: 200 as const, appointment: apt };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ appointment: outcome.appointment });
  });

  // Studio Admin Auth status (scoped per tenant)
  app.get('/api/auth/status', (req, res) => {
    const db = readDb();
    const tenant = resolveTenant(db, getRequestedTenantSlug(req));
    if (!tenant) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }
    const envPassword =
      tenant.slug === db.defaultTenantSlug ? getEnvAdminPassword() : '';
    const token = extractBearerToken(req);
    const claims = token ? parseVerifiedToken(token) : null;
    const authenticated = Boolean(
      claims && claims.role === 'admin' && claims.tenantId === tenant.id
    );
    const setupRequired = !envPassword && !tenant.adminAuth;

    res.json({
      authenticated,
      setupRequired,
      envManaged: Boolean(envPassword),
    });
  });

  app.post('/api/auth/setup', async (req, res) => {
    const requestedSlug = getRequestedTenantSlug(req);
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (username.length < 3) {
      res.status(400).json({ error: 'O login do administrador deve ter pelo menos 3 caracteres.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const outcome = await mutateDb((db) => {
      const tenant = resolveTenant(db, requestedSlug);
      if (!tenant) {
        return { status: 404 as const, error: 'Estabelecimento não encontrado.' };
      }
      const envPassword =
        tenant.slug === db.defaultTenantSlug ? getEnvAdminPassword() : '';
      if (envPassword) {
        return {
          status: 403 as const,
          error: 'As credenciais administrativas são gerenciadas pelas variáveis de ambiente.',
        };
      }
      if (tenant.adminAuth) {
        return { status: 409 as const, error: 'O acesso administrativo já foi configurado.' };
      }
      const { record, recoveryCode } = createAuthRecordWithRecovery(username, password);
      tenant.adminAuth = record;
      return { status: 200 as const, tenantId: tenant.id, recoveryCode };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    const token = createSignedToken('admin', { tenantId: outcome.tenantId });
    res.json({ token, recoveryCode: outcome.recoveryCode });
  });

  app.post('/api/auth/recover', async (req, res) => {
    const requestedSlug = getRequestedTenantSlug(req);
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const recoveryCode = normalizeRecoveryCode(req.body?.recoveryCode);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (username.length < 3 || !recoveryCode) {
      res.status(400).json({ error: 'Informe o login e o código de recuperação.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'A nova senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const outcome = await mutateDb((db) => {
      const tenant = resolveTenant(db, requestedSlug);
      if (!tenant) {
        return { status: 404 as const, error: 'Estabelecimento não encontrado.' };
      }
      if (tenant.slug === db.defaultTenantSlug && getEnvAdminPassword()) {
        return {
          status: 403 as const,
          error: 'As credenciais são gerenciadas pelas variáveis de ambiente do servidor.',
        };
      }
      if (!tenant.adminAuth) {
        return {
          status: 409 as const,
          error: 'O acesso administrativo ainda não foi configurado.',
        };
      }
      if (!tenant.adminAuth.recoverySalt || !tenant.adminAuth.recoveryHash) {
        return {
          status: 400 as const,
          error: 'Esta conta ainda não possui código de recuperação. Solicite a redefinição ao suporte.',
        };
      }

      const storedUser = (tenant.adminAuth.username || 'admin').toLowerCase();
      const { hash: recoveryAttempt } = hashPassword(recoveryCode, tenant.adminAuth.recoverySalt);
      if (
        !verifySecretEqual(username, storedUser) ||
        !verifySecretEqual(recoveryAttempt, tenant.adminAuth.recoveryHash)
      ) {
        return { status: 401 as const, error: 'Login ou código de recuperação incorreto.' };
      }

      const { record, recoveryCode: nextRecoveryCode } = createAuthRecordWithRecovery(
        storedUser,
        newPassword
      );
      tenant.adminAuth = record;
      return { status: 200 as const, tenantId: tenant.id, recoveryCode: nextRecoveryCode };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.json({
      token: createSignedToken('admin', { tenantId: outcome.tenantId }),
      recoveryCode: outcome.recoveryCode,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const requestedSlug = getRequestedTenantSlug(req);
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Informe o login e a senha de acesso.' });
      return;
    }

    const db = readDb();
    const tenant = resolveTenant(db, requestedSlug);
    if (!tenant) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }

    const envPassword =
      tenant.slug === db.defaultTenantSlug ? getEnvAdminPassword() : '';

    if (envPassword) {
      const expectedUser = getEnvAdminUser();
      if (!verifySecretEqual(username, expectedUser) || !verifySecretEqual(password, envPassword)) {
        res.status(401).json({ error: 'Login ou senha incorretos.' });
        return;
      }
      res.json({ token: createSignedToken('admin', { tenantId: tenant.id }) });
      return;
    }

    if (!tenant.adminAuth) {
      res.status(409).json({ error: 'Defina o login e a senha inicial do administrador primeiro.' });
      return;
    }

    const storedUser = (tenant.adminAuth.username || 'admin').toLowerCase();
    const { hash } = hashPassword(password, tenant.adminAuth.salt);
    if (!verifySecretEqual(username, storedUser) || !verifySecretEqual(hash, tenant.adminAuth.hash)) {
      res.status(401).json({ error: 'Login ou senha incorretos.' });
      return;
    }

    res.json({ token: createSignedToken('admin', { tenantId: tenant.id }) });
  });

  // Protected Studio Admin Dashboard data
  app.get('/api/admin/dashboard', requireAdmin, (req: ScopedRequest, res) => {
    const db = readDb();
    const tenant = db.tenants.find((t) => t.id === req.tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }
    const envPasswordManaged = Boolean(
      tenant.slug === db.defaultTenantSlug && getEnvAdminPassword()
    );
    res.json({
      tenantSlug: tenant.slug,
      subscriptionStatus: tenant.subscriptionStatus,
      supportWhatsapp: db.platform.supportWhatsapp,
      pixKey: db.platform.pixKey,
      monthlyPrice: tenant.monthlyPrice,
      nextDueDate: tenant.nextDueDate,
      brand: tenant.brand,
      schedule: tenant.schedule,
      services: tenant.services,
      professionals: tenant.professionals,
      appointments: [...tenant.appointments].sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return a.startTime.localeCompare(b.startTime);
      }),
      envPasswordManaged,
    });
  });

  app.patch('/api/admin/appointments/:id', requireAdmin, async (req: ScopedRequest, res) => {
    const id = sanitizeText(req.params.id, 80);
    const status = req.body?.status as AppointmentStatus;
    if (!['pending', 'completed', 'cancelled'].includes(status)) {
      res.status(400).json({ error: 'Status inválido.' });
      return;
    }

    const updated = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      const apt = tenant?.appointments.find((item) => item.id === id);
      if (!apt) return null;
      apt.status = status;
      return apt;
    });

    if (!updated) {
      res.status(404).json({ error: 'Agendamento não encontrado.' });
      return;
    }
    res.json({ appointment: updated });
  });

  // Studio Services CRUD
  app.post('/api/admin/services', requireAdmin, async (req: ScopedRequest, res) => {
    const name = sanitizeText(req.body?.name, 80);
    const category = sanitizeText(req.body?.category, 50) || 'Studio de Beleza';
    const segmentRaw = sanitizeText(req.body?.segment, 20);
    const description = sanitizeText(req.body?.description, 240);
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const price = Number(req.body?.price);
    const durationMinutes = Math.round(Number(req.body?.durationMinutes));
    const active = req.body?.active !== false;

    if (segmentRaw && segmentRaw !== 'beauty' && segmentRaw !== 'barbershop') {
      res.status(400).json({ error: 'Segmento do serviço inválido.' });
      return;
    }
    const segment: BusinessSegment = segmentRaw === 'barbershop' ? 'barbershop' : 'beauty';

    if (
      name.length < 2 ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(durationMinutes) ||
      durationMinutes < 10 ||
      durationMinutes > 360
    ) {
      res.status(400).json({ error: 'Dados do serviço inválidos.' });
      return;
    }
    if (!isSafeImageUrl(imageUrl)) {
      res.status(400).json({ error: 'URL ou imagem do serviço inválida.' });
      return;
    }

    const service: ServiceItem = {
      id: `srv_${crypto.randomBytes(6).toString('hex')}`,
      name,
      category,
      segment,
      description,
      imageUrl,
      price: Math.round(price * 100) / 100,
      durationMinutes,
      active,
    };

    const saved = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return false;
      tenant.services.push(service);
      return true;
    });
    if (!saved) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }
    res.status(201).json({ service });
  });

  app.put('/api/admin/services/:id', requireAdmin, async (req: ScopedRequest, res) => {
    const id = sanitizeText(req.params.id, 80);
    const name = sanitizeText(req.body?.name, 80);
    const category = sanitizeText(req.body?.category, 50) || 'Studio de Beleza';
    const segmentRaw = sanitizeText(req.body?.segment, 20);
    const description = sanitizeText(req.body?.description, 240);
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const price = Number(req.body?.price);
    const durationMinutes = Math.round(Number(req.body?.durationMinutes));
    const active = req.body?.active !== false;

    if (segmentRaw && segmentRaw !== 'beauty' && segmentRaw !== 'barbershop') {
      res.status(400).json({ error: 'Segmento do serviço inválido.' });
      return;
    }

    if (
      name.length < 2 ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(durationMinutes) ||
      durationMinutes < 10 ||
      durationMinutes > 360
    ) {
      res.status(400).json({ error: 'Dados do serviço inválidos.' });
      return;
    }
    if (!isSafeImageUrl(imageUrl)) {
      res.status(400).json({ error: 'URL ou imagem do serviço inválida.' });
      return;
    }

    const updated = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return null;
      const idx = tenant.services.findIndex((s) => s.id === id);
      if (idx === -1) return null;
      const resolvedSegment: BusinessSegment =
        segmentRaw === 'barbershop'
          ? 'barbershop'
          : segmentRaw === 'beauty'
            ? 'beauty'
            : tenant.services[idx].segment || 'beauty';
      tenant.services[idx] = {
        ...tenant.services[idx],
        name,
        category,
        segment: resolvedSegment,
        description,
        imageUrl,
        price: Math.round(price * 100) / 100,
        durationMinutes,
        active,
      };
      return tenant.services[idx];
    });

    if (!updated) {
      res.status(404).json({ error: 'Serviço não encontrado.' });
      return;
    }
    res.json({ service: updated });
  });

  app.delete('/api/admin/services/:id', requireAdmin, async (req: ScopedRequest, res) => {
    const id = sanitizeText(req.params.id, 80);
    const removed = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return false;
      const idx = tenant.services.findIndex((s) => s.id === id);
      if (idx === -1) return false;
      tenant.services.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Serviço não encontrado.' });
      return;
    }
    res.json({ ok: true });
  });

  // Studio Professionals CRUD
  app.post('/api/admin/professionals', requireAdmin, async (req: ScopedRequest, res) => {
    const name = sanitizeText(req.body?.name, 80);
    const role = sanitizeText(req.body?.role, 80) || 'Profissional';
    const segmentRaw = sanitizeText(req.body?.segment, 20);
    const avatarUrl = typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl.trim() : '';
    const active = req.body?.active !== false;

    if (segmentRaw && !['beauty', 'barbershop', 'both'].includes(segmentRaw)) {
      res.status(400).json({ error: 'Segmento do profissional inválido.' });
      return;
    }
    const segment: BusinessSegment | 'both' =
      segmentRaw === 'barbershop' || segmentRaw === 'both' ? segmentRaw : 'beauty';

    if (name.length < 2) {
      res.status(400).json({ error: 'Nome do profissional inválido.' });
      return;
    }
    if (!isSafeImageUrl(avatarUrl)) {
      res.status(400).json({ error: 'URL ou imagem de foto inválida.' });
      return;
    }

    const professional: ProfessionalItem = {
      id: `pro_${crypto.randomBytes(6).toString('hex')}`,
      name,
      role,
      segment,
      avatarUrl,
      active,
    };

    const saved = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return false;
      tenant.professionals.push(professional);
      return true;
    });
    if (!saved) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }
    res.status(201).json({ professional });
  });

  app.put('/api/admin/professionals/:id', requireAdmin, async (req: ScopedRequest, res) => {
    const id = sanitizeText(req.params.id, 80);
    const name = sanitizeText(req.body?.name, 80);
    const role = sanitizeText(req.body?.role, 80) || 'Profissional';
    const segmentRaw = sanitizeText(req.body?.segment, 20);
    const avatarUrl = typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl.trim() : '';
    const active = req.body?.active !== false;

    if (segmentRaw && !['beauty', 'barbershop', 'both'].includes(segmentRaw)) {
      res.status(400).json({ error: 'Segmento do profissional inválido.' });
      return;
    }

    if (name.length < 2) {
      res.status(400).json({ error: 'Nome do profissional inválido.' });
      return;
    }
    if (!isSafeImageUrl(avatarUrl)) {
      res.status(400).json({ error: 'URL ou imagem de foto inválida.' });
      return;
    }

    const updated = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return null;
      const idx = tenant.professionals.findIndex((p) => p.id === id);
      if (idx === -1) return null;
      const resolvedSegment: BusinessSegment | 'both' =
        segmentRaw === 'barbershop' || segmentRaw === 'both' || segmentRaw === 'beauty'
          ? segmentRaw
          : tenant.professionals[idx].segment || 'beauty';
      tenant.professionals[idx] = {
        ...tenant.professionals[idx],
        name,
        role,
        segment: resolvedSegment,
        avatarUrl,
        active,
      };
      return tenant.professionals[idx];
    });

    if (!updated) {
      res.status(404).json({ error: 'Profissional não encontrado.' });
      return;
    }
    res.json({ professional: updated });
  });

  app.delete('/api/admin/professionals/:id', requireAdmin, async (req: ScopedRequest, res) => {
    const id = sanitizeText(req.params.id, 80);
    const removed = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return false;
      const idx = tenant.professionals.findIndex((p) => p.id === id);
      if (idx === -1) return false;
      tenant.professionals.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Profissional não encontrado.' });
      return;
    }
    res.json({ ok: true });
  });

  app.put('/api/admin/schedule', requireAdmin, async (req: ScopedRequest, res) => {
    const openTime = sanitizeText(req.body?.openTime, 5);
    const closeTime = sanitizeText(req.body?.closeTime, 5);
    const lunchStart = sanitizeText(req.body?.lunchStart, 5);
    const lunchEnd = sanitizeText(req.body?.lunchEnd, 5);
    const slotIntervalMinutes = Number(req.body?.slotIntervalMinutes);
    const daysAhead = Number(req.body?.daysAhead || 21);
    const openDaysRaw: unknown[] = Array.isArray(req.body?.openDays) ? req.body.openDays : [];
    const openDays = Array.from(
      new Set<number>(
        openDaysRaw
          .map((d) => Number(d))
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);

    if (
      !TIME_RE.test(openTime) ||
      !TIME_RE.test(closeTime) ||
      timeToMinutes(openTime) >= timeToMinutes(closeTime)
    ) {
      res.status(400).json({ error: 'Horário de abertura e fechamento inválido.' });
      return;
    }

    if (
      (lunchStart || lunchEnd) &&
      (!TIME_RE.test(lunchStart) ||
        !TIME_RE.test(lunchEnd) ||
        timeToMinutes(lunchStart) >= timeToMinutes(lunchEnd))
    ) {
      res.status(400).json({ error: 'Intervalo de almoço inválido.' });
      return;
    }

    if (![15, 20, 30, 45, 60].includes(slotIntervalMinutes)) {
      res.status(400).json({ error: 'Intervalo entre horários inválido.' });
      return;
    }

    const schedule = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return null;
      tenant.schedule = {
        openTime,
        closeTime,
        lunchStart,
        lunchEnd,
        slotIntervalMinutes,
        openDays,
        daysAhead: Math.max(7, Math.min(60, Math.round(daysAhead))),
      };
      return tenant.schedule;
    });

    if (!schedule) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }
    res.json({ schedule });
  });

  app.put('/api/admin/brand', requireAdmin, async (req: ScopedRequest, res) => {
    const businessName = sanitizeText(req.body?.businessName, 80);
    const subtitle = sanitizeText(req.body?.subtitle, 100);
    const businessModeRaw = sanitizeText(req.body?.businessMode, 20);
    const address = sanitizeText(req.body?.address, 140);
    const whatsappNumber = sanitizeDigits(req.body?.whatsappNumber, 15);
    const logoUrl = typeof req.body?.logoUrl === 'string' ? req.body.logoUrl.trim() : '';
    const heroImageUrl =
      typeof req.body?.heroImageUrl === 'string' ? req.body.heroImageUrl.trim() : '';
    const primaryColor = sanitizeText(req.body?.primaryColor, 7);
    const backgroundColor = sanitizeText(req.body?.backgroundColor, 7);
    const surfaceColor = sanitizeText(req.body?.surfaceColor, 7);

    if (businessModeRaw && !['beauty', 'barbershop', 'both'].includes(businessModeRaw)) {
      res.status(400).json({ error: 'Segmento de atuação inválido.' });
      return;
    }
    if (businessName.length < 2 || address.length < 3 || whatsappNumber.length < 10) {
      res.status(400).json({ error: 'Nome da empresa, endereço e WhatsApp são obrigatórios.' });
      return;
    }
    if (!isSafeImageUrl(logoUrl) || !isSafeImageUrl(heroImageUrl)) {
      res.status(400).json({ error: 'URL de logo ou imagem de capa inválida.' });
      return;
    }
    if (
      !HEX_COLOR_RE.test(primaryColor) ||
      !HEX_COLOR_RE.test(backgroundColor) ||
      !HEX_COLOR_RE.test(surfaceColor)
    ) {
      res.status(400).json({ error: 'Cores inválidas. Use o formato hexadecimal #RRGGBB.' });
      return;
    }

    const brand = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return null;
      const businessMode: BusinessMode =
        businessModeRaw === 'barbershop' || businessModeRaw === 'both' || businessModeRaw === 'beauty'
          ? businessModeRaw
          : tenant.brand.businessMode || 'beauty';
      tenant.brand = {
        businessName,
        subtitle,
        businessMode,
        address,
        whatsappNumber,
        logoUrl,
        heroImageUrl,
        primaryColor,
        backgroundColor,
        surfaceColor,
      };
      return tenant.brand;
    });

    if (!brand) {
      res.status(404).json({ error: 'Estabelecimento não encontrado.' });
      return;
    }
    res.json({ brand });
  });

  app.post('/api/admin/change-password', requireAdmin, async (req: ScopedRequest, res) => {
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'A nova senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const outcome = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return { status: 404 as const, error: 'Estabelecimento não encontrado.' };
      if (tenant.slug === db.defaultTenantSlug && getEnvAdminPassword()) {
        return { status: 403 as const, error: 'Senha gerenciada via variável de ambiente.' };
      }
      const { salt, hash } = hashPassword(newPassword);
      tenant.adminAuth = {
        username: tenant.adminAuth?.username || 'admin',
        salt,
        hash,
        recoverySalt: tenant.adminAuth?.recoverySalt,
        recoveryHash: tenant.adminAuth?.recoveryHash,
        updatedAt: new Date().toISOString(),
      };
      return { status: 200 as const };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/regenerate-recovery-code', requireAdmin, async (req: ScopedRequest, res) => {
    const outcome = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === req.tenantId);
      if (!tenant) return { status: 404 as const, error: 'Estabelecimento não encontrado.' };
      if (tenant.slug === db.defaultTenantSlug && getEnvAdminPassword()) {
        return { status: 403 as const, error: 'Credenciais gerenciadas via variável de ambiente.' };
      }
      if (!tenant.adminAuth) {
        return { status: 409 as const, error: 'Configure login e senha primeiro.' };
      }
      const recoveryCode = generateRecoveryCode();
      const { salt: recoverySalt, hash: recoveryHash } = hashPassword(recoveryCode);
      tenant.adminAuth = {
        ...tenant.adminAuth,
        recoverySalt,
        recoveryHash,
        updatedAt: new Date().toISOString(),
      };
      return { status: 200 as const, recoveryCode };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ recoveryCode: outcome.recoveryCode });
  });

  // =========================================================================
  // SUPER ADMIN (PAINEL DO DONO — Gestão de Assinantes e Mensalidades)
  // =========================================================================

  app.get('/api/superadmin/auth/status', (req, res) => {
    const db = readDb();
    const envPassword = getEnvSuperAdminPassword();
    const token = extractBearerToken(req);
    const claims = token ? parseVerifiedToken(token) : null;
    const authenticated = Boolean(claims && claims.role === 'superadmin');
    const setupRequired = !envPassword && !db.superAdminAuth;

    res.json({
      authenticated,
      setupRequired,
      envManaged: Boolean(envPassword),
    });
  });

  app.post('/api/superadmin/auth/setup', async (req, res) => {
    const envPassword = getEnvSuperAdminPassword();
    if (envPassword) {
      res.status(403).json({ error: 'Credenciais do dono gerenciadas por variáveis de ambiente.' });
      return;
    }
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (username.length < 3) {
      res.status(400).json({ error: 'O login do dono deve ter pelo menos 3 caracteres.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const outcome = await mutateDb((db) => {
      if (db.superAdminAuth) {
        return { status: 409 as const, error: 'O acesso do dono já foi configurado.' };
      }
      const { record, recoveryCode } = createAuthRecordWithRecovery(username, password);
      db.superAdminAuth = record;
      return { status: 200 as const, recoveryCode };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.json({
      token: createSignedToken('superadmin'),
      recoveryCode: outcome.recoveryCode,
    });
  });

  app.post('/api/superadmin/auth/recover', async (req, res) => {
    if (getEnvSuperAdminPassword()) {
      res.status(403).json({
        error: 'As credenciais do dono são gerenciadas por variáveis de ambiente do servidor.',
      });
      return;
    }
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const rawCode = typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode.trim() : '';
    const normalizedCode = normalizeRecoveryCode(rawCode);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (username.length < 3 || !normalizedCode) {
      res.status(400).json({ error: 'Informe seu login de dono e o código de recuperação.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'A nova senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const envRecoveryKey = getEnvOwnerRecoveryKey();

    const outcome = await mutateDb((db) => {
      const storedUser = db.superAdminAuth?.username
        ? db.superAdminAuth.username.toLowerCase()
        : username;

      if (db.superAdminAuth && !verifySecretEqual(username, storedUser)) {
        return { status: 401 as const, error: 'Login ou código de recuperação incorreto.' };
      }

      const matchesStoredCode = Boolean(
        db.superAdminAuth?.recoverySalt &&
          db.superAdminAuth?.recoveryHash &&
          verifySecretEqual(
            hashPassword(normalizedCode, db.superAdminAuth.recoverySalt).hash,
            db.superAdminAuth.recoveryHash
          )
      );

      const matchesEnvRecoveryKey = Boolean(
        envRecoveryKey &&
          (verifySecretEqual(rawCode, envRecoveryKey) ||
            verifySecretEqual(normalizedCode, envRecoveryKey.toUpperCase()))
      );

      if (!matchesStoredCode && !matchesEnvRecoveryKey) {
        if (!db.superAdminAuth?.recoveryHash && !envRecoveryKey) {
          return {
            status: 400 as const,
            error:
              'Nenhum código de recuperação salvo. Configure OWNER_RECOVERY_KEY nas variáveis do servidor para recuperar.',
          };
        }
        return { status: 401 as const, error: 'Login ou código de recuperação incorreto.' };
      }

      const { record, recoveryCode: nextRecoveryCode } = createAuthRecordWithRecovery(
        storedUser,
        newPassword
      );
      db.superAdminAuth = record;
      return { status: 200 as const, recoveryCode: nextRecoveryCode };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.json({
      token: createSignedToken('superadmin'),
      recoveryCode: outcome.recoveryCode,
    });
  });

  app.post('/api/superadmin/change-password', requireSuperAdmin, async (req, res) => {
    if (getEnvSuperAdminPassword()) {
      res.status(403).json({ error: 'Senha gerenciada via variável de ambiente.' });
      return;
    }
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'A nova senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const outcome = await mutateDb((db) => {
      if (!db.superAdminAuth) {
        return { status: 409 as const, error: 'Configure o login e senha do dono primeiro.' };
      }
      const { salt, hash } = hashPassword(newPassword);
      db.superAdminAuth = {
        username: db.superAdminAuth.username,
        salt,
        hash,
        recoverySalt: db.superAdminAuth.recoverySalt,
        recoveryHash: db.superAdminAuth.recoveryHash,
        updatedAt: new Date().toISOString(),
      };
      return { status: 200 as const };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/superadmin/regenerate-recovery-code', requireSuperAdmin, async (_req, res) => {
    if (getEnvSuperAdminPassword()) {
      res.status(403).json({ error: 'Credenciais gerenciadas via variável de ambiente.' });
      return;
    }
    const outcome = await mutateDb((db) => {
      if (!db.superAdminAuth) {
        return { status: 409 as const, error: 'Configure o login e senha do dono primeiro.' };
      }
      const recoveryCode = generateRecoveryCode();
      const { salt: recoverySalt, hash: recoveryHash } = hashPassword(recoveryCode);
      db.superAdminAuth = {
        ...db.superAdminAuth,
        recoverySalt,
        recoveryHash,
        updatedAt: new Date().toISOString(),
      };
      return { status: 200 as const, recoveryCode };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ recoveryCode: outcome.recoveryCode });
  });

  app.post('/api/superadmin/auth/login', (req, res) => {
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Informe login e senha do dono.' });
      return;
    }

    const envPassword = getEnvSuperAdminPassword();
    const db = readDb();

    if (envPassword) {
      const expectedUser = getEnvSuperAdminUser();
      if (!verifySecretEqual(username, expectedUser) || !verifySecretEqual(password, envPassword)) {
        res.status(401).json({ error: 'Login ou senha incorretos.' });
        return;
      }
      res.json({ token: createSignedToken('superadmin') });
      return;
    }

    if (!db.superAdminAuth) {
      res.status(409).json({ error: 'Configure o login e senha do dono primeiro.' });
      return;
    }

    const storedUser = (db.superAdminAuth.username || 'dono').toLowerCase();
    const { hash } = hashPassword(password, db.superAdminAuth.salt);
    if (!verifySecretEqual(username, storedUser) || !verifySecretEqual(hash, db.superAdminAuth.hash)) {
      res.status(401).json({ error: 'Login ou senha incorretos.' });
      return;
    }

    res.json({ token: createSignedToken('superadmin') });
  });

  app.get('/api/superadmin/dashboard', requireSuperAdmin, (_req, res) => {
    const db = readDb();
    res.json({
      platform: db.platform,
      defaultTenantSlug: db.defaultTenantSlug,
      tenants: db.tenants.map(toTenantSummary),
    });
  });

  app.post('/api/superadmin/tenants', requireSuperAdmin, async (req, res) => {
    const businessName = sanitizeText(req.body?.businessName, 80);
    const rawSlug = sanitizeText(req.body?.slug, 50);
    const slug = slugifyTenantName(rawSlug || businessName);
    const businessModeRaw = sanitizeText(req.body?.businessMode, 20) || 'beauty';
    const ownerName = sanitizeText(req.body?.ownerName, 80);
    const ownerWhatsapp = sanitizeDigits(req.body?.ownerWhatsapp, 15);
    const address = sanitizeText(req.body?.address, 140);
    const monthlyPrice = Number(req.body?.monthlyPrice);
    const billingDay = Math.max(1, Math.min(28, Math.round(Number(req.body?.billingDay || 10))));
    const nextDueDate =
      sanitizeText(req.body?.nextDueDate, 10) || addDaysDateString(getTodayDateString(), 30);
    const statusRaw = sanitizeText(req.body?.subscriptionStatus, 20) || 'active';
    const notes = sanitizeText(req.body?.notes, 240);
    const adminUsername = sanitizeText(req.body?.adminUsername, 60).toLowerCase();
    const adminPassword = typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';

    if (businessName.length < 2 || ownerName.length < 2 || ownerWhatsapp.length < 10) {
      res.status(400).json({
        error: 'Informe nome do studio, nome do responsável e WhatsApp válido com DDD.',
      });
      return;
    }
    if (!isValidTenantSlug(slug)) {
      res.status(400).json({
        error: 'Link inválido. Use pelo menos 3 letras ou números (ex.: studio-da-ana).',
      });
      return;
    }
    if (!['beauty', 'barbershop', 'both'].includes(businessModeRaw)) {
      res.status(400).json({ error: 'Segmento inválido.' });
      return;
    }
    if (!['active', 'trial', 'suspended'].includes(statusRaw)) {
      res.status(400).json({ error: 'Status de assinatura inválido.' });
      return;
    }
    if (!Number.isFinite(monthlyPrice) || monthlyPrice < 0) {
      res.status(400).json({ error: 'Valor da mensalidade inválido.' });
      return;
    }
    if (!DATE_RE.test(nextDueDate)) {
      res.status(400).json({ error: 'Data de vencimento inválida.' });
      return;
    }
    if (adminPassword && (adminPassword.length < 6 || adminUsername.length < 3)) {
      res.status(400).json({
        error: 'Para definir acesso inicial do cliente, informe login (mín. 3 letras) e senha (mín. 6 caracteres).',
      });
      return;
    }

    const adminAuth =
      adminPassword && adminUsername
        ? createAuthRecordWithRecovery(adminUsername, adminPassword).record
        : null;

    const outcome = await mutateDb((db) => {
      if (db.tenants.some((t) => t.slug === slug)) {
        return {
          status: 409 as const,
          error: 'Já existe um cliente usando este link. Escolha outro nome de link.',
        };
      }
      const created = createTenantTemplate({
        slug,
        businessName,
        businessMode: businessModeRaw as BusinessMode,
        address: address || 'Endereço a configurar · Centro',
        whatsappNumber: ownerWhatsapp.startsWith('55') ? ownerWhatsapp : `55${ownerWhatsapp}`,
        ownerName,
        ownerWhatsapp,
        monthlyPrice: Math.round(monthlyPrice * 100) / 100,
        billingDay,
        nextDueDate,
        subscriptionStatus: statusRaw as SubscriptionStatus,
        notes,
        adminAuth,
        withDemoAppointments: false,
      });
      db.tenants.push(created);
      return { status: 201 as const, tenant: toTenantSummary(created) };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.status(201).json({ tenant: outcome.tenant });
  });

  app.patch('/api/superadmin/tenants/:id', requireSuperAdmin, async (req, res) => {
    const id = sanitizeText(req.params.id, 80);
    const businessName =
      req.body?.businessName !== undefined ? sanitizeText(req.body.businessName, 80) : undefined;
    const businessModeRaw =
      req.body?.businessMode !== undefined ? sanitizeText(req.body.businessMode, 20) : undefined;
    const ownerName =
      req.body?.ownerName !== undefined ? sanitizeText(req.body.ownerName, 80) : undefined;
    const ownerWhatsapp =
      req.body?.ownerWhatsapp !== undefined ? sanitizeDigits(req.body.ownerWhatsapp, 15) : undefined;
    const monthlyPrice =
      req.body?.monthlyPrice !== undefined ? Number(req.body.monthlyPrice) : undefined;
    const billingDay =
      req.body?.billingDay !== undefined
        ? Math.max(1, Math.min(28, Math.round(Number(req.body.billingDay))))
        : undefined;
    const nextDueDate =
      req.body?.nextDueDate !== undefined ? sanitizeText(req.body.nextDueDate, 10) : undefined;
    const statusRaw =
      req.body?.subscriptionStatus !== undefined
        ? sanitizeText(req.body.subscriptionStatus, 20)
        : undefined;
    const notes = req.body?.notes !== undefined ? sanitizeText(req.body.notes, 240) : undefined;
    const resetAdminUser = sanitizeText(req.body?.adminUsername, 60).toLowerCase();
    const resetAdminPass =
      typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';

    if (businessModeRaw !== undefined && !['beauty', 'barbershop', 'both'].includes(businessModeRaw)) {
      res.status(400).json({ error: 'Segmento inválido.' });
      return;
    }
    if (statusRaw !== undefined && !['active', 'trial', 'suspended'].includes(statusRaw)) {
      res.status(400).json({ error: 'Status de assinatura inválido.' });
      return;
    }
    if (monthlyPrice !== undefined && (!Number.isFinite(monthlyPrice) || monthlyPrice < 0)) {
      res.status(400).json({ error: 'Valor da mensalidade inválido.' });
      return;
    }
    if (nextDueDate !== undefined && !DATE_RE.test(nextDueDate)) {
      res.status(400).json({ error: 'Data de vencimento inválida.' });
      return;
    }
    if (resetAdminPass && (resetAdminPass.length < 6 || resetAdminUser.length < 3)) {
      res.status(400).json({
        error: 'Para redefinir o acesso do cliente, informe login (mín. 3) e senha (mín. 6).',
      });
      return;
    }

    const updated = await mutateDb((db) => {
      const tenant = db.tenants.find((t) => t.id === id);
      if (!tenant) return null;

      if (businessName && businessName.length >= 2) {
        tenant.brand.businessName = businessName;
      }
      if (businessModeRaw) {
        tenant.brand.businessMode = businessModeRaw as BusinessMode;
      }
      if (ownerName && ownerName.length >= 2) {
        tenant.ownerName = ownerName;
      }
      if (ownerWhatsapp && ownerWhatsapp.length >= 10) {
        tenant.ownerWhatsapp = ownerWhatsapp;
      }
      if (monthlyPrice !== undefined) {
        tenant.monthlyPrice = Math.round(monthlyPrice * 100) / 100;
      }
      if (billingDay !== undefined) {
        tenant.billingDay = billingDay;
      }
      if (nextDueDate !== undefined) {
        tenant.nextDueDate = nextDueDate;
      }
      if (statusRaw !== undefined) {
        tenant.subscriptionStatus = statusRaw as SubscriptionStatus;
      }
      if (notes !== undefined) {
        tenant.notes = notes;
      }
      if (resetAdminPass && resetAdminUser) {
        tenant.adminAuth = createAuthRecordWithRecovery(resetAdminUser, resetAdminPass).record;
      }

      return toTenantSummary(tenant);
    });

    if (!updated) {
      res.status(404).json({ error: 'Assinante não encontrado.' });
      return;
    }
    res.json({ tenant: updated });
  });

  app.delete('/api/superadmin/tenants/:id', requireSuperAdmin, async (req, res) => {
    const id = sanitizeText(req.params.id, 80);
    const outcome = await mutateDb((db) => {
      const idx = db.tenants.findIndex((t) => t.id === id);
      if (idx === -1) return { status: 404 as const, error: 'Assinante não encontrado.' };
      if (db.tenants[idx].slug === db.defaultTenantSlug || db.tenants.length <= 1) {
        return {
          status: 400 as const,
          error: 'Não é possível excluir o studio principal do sistema.',
        };
      }
      db.tenants.splice(idx, 1);
      return { status: 200 as const };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ ok: true });
  });

  app.put('/api/superadmin/platform', requireSuperAdmin, async (req, res) => {
    const platformName = sanitizeText(req.body?.platformName, 80);
    const supportWhatsapp = sanitizeDigits(req.body?.supportWhatsapp, 15);
    const pixKey = sanitizeText(req.body?.pixKey, 120);
    const defaultMonthlyPrice = Number(req.body?.defaultMonthlyPrice);

    if (platformName.length < 2 || supportWhatsapp.length < 10) {
      res.status(400).json({ error: 'Informe o nome da sua plataforma e seu WhatsApp.' });
      return;
    }
    if (!Number.isFinite(defaultMonthlyPrice) || defaultMonthlyPrice < 0) {
      res.status(400).json({ error: 'Valor padrão da mensalidade inválido.' });
      return;
    }

    const platform = await mutateDb((db) => {
      db.platform = {
        platformName,
        supportWhatsapp,
        pixKey,
        defaultMonthlyPrice: Math.round(defaultMonthlyPrice * 100) / 100,
      };
      return db.platform;
    });

    res.json({ platform });
  });

  // Vite dev middleware vs static production serving
  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
