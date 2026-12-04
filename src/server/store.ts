import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Appointment,
  BrandConfig,
  BusinessMode,
  BusinessSegment,
  ClientProfile,
  PlatformConfig,
  ProfessionalItem,
  ScheduleConfig,
  ServiceItem,
  SubscriptionStatus,
  TenantSummary,
} from '../types.ts';

export const BEAUTY_HERO_IMAGE = '/src/assets/images/hero_beauty_studio_luxury_1796411119991.jpg';
export const BARBERSHOP_HERO_IMAGE = '/src/assets/images/hero_barbershop_luxury_1796408123657.jpg';

const RESERVED_SLUGS = new Set([
  'admin',
  'dono',
  'api',
  'meus-agendamentos',
  'assets',
  'src',
  's',
]);

export function slugifyTenantName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

export function isValidTenantSlug(slug: string): boolean {
  return (
    slug.length >= 3 &&
    slug.length <= 50 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    !RESERVED_SLUGS.has(slug)
  );
}

export function isServiceVisibleInMode(service: ServiceItem, mode: BusinessMode): boolean {
  if (mode === 'both') return true;
  const inferred: BusinessSegment =
    service.segment ||
    (service.category.toLowerCase().includes('barbear') ? 'barbershop' : 'beauty');
  return inferred === mode;
}

export function isProfessionalVisibleInMode(pro: ProfessionalItem, mode: BusinessMode): boolean {
  if (mode === 'both') return true;
  const seg = pro.segment || 'beauty';
  return seg === 'both' || seg === mode;
}

export interface AdminAuthRecord {
  username?: string;
  salt: string;
  hash: string;
  recoverySalt?: string;
  recoveryHash?: string;
  updatedAt: string;
}

export interface ClientAccountRecord extends ClientProfile {
  salt?: string;
  hash?: string;
}

export interface TenantRecord {
  id: string;
  slug: string;
  ownerName: string;
  ownerWhatsapp: string;
  monthlyPrice: number;
  billingDay: number;
  nextDueDate: string;
  subscriptionStatus: SubscriptionStatus;
  notes: string;
  createdAt: string;
  brand: BrandConfig;
  schedule: ScheduleConfig;
  services: ServiceItem[];
  professionals: ProfessionalItem[];
  appointments: Appointment[];
  clients: ClientAccountRecord[];
  adminAuth: AdminAuthRecord | null;
}

export interface DatabaseState {
  platform: PlatformConfig;
  superAdminAuth: AdminAuthRecord | null;
  defaultTenantSlug: string;
  tenants: TenantRecord[];
}

interface LegacySingleTenantState {
  brand?: BrandConfig;
  schedule?: ScheduleConfig;
  services?: ServiceItem[];
  professionals?: ProfessionalItem[];
  appointments?: Appointment[];
  clients?: ClientAccountRecord[];
  adminAuth?: AdminAuthRecord | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'barbershop.json');

export function getTodayDateString(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function addDaysDateString(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const BEAUTY_SEED_SERVICES: ServiceItem[] = [
  {
    id: 'srv_escova_modelada',
    name: 'Escova Modelada & Tratamento',
    category: 'Cabelos',
    segment: 'beauty',
    description: 'Higienização nutritiva, reconstrução rápida dos fios e escova com brilho espelhado.',
    imageUrl: '/src/assets/images/service_hair_styling_1796410410578.jpg',
    price: 120,
    durationMinutes: 60,
    active: true,
  },
  {
    id: 'srv_corte_feminino',
    name: 'Corte Feminino & Finalização',
    category: 'Cabelos',
    segment: 'beauty',
    description: 'Consultoria de visagismo, corte em camadas ou reto de precisão e finalização com ondas.',
    imageUrl: '/src/assets/images/service_hair_styling_1796410410578.jpg',
    price: 110,
    durationMinutes: 60,
    active: true,
  },
  {
    id: 'srv_sobrancelha_design',
    name: 'Design de Sobrancelhas & Spa Facial',
    category: 'Sobrancelhas & Estética',
    segment: 'beauty',
    description: 'Mapeamento facial simétrico, design personalizado e hidratação revitalizante.',
    imageUrl: '/src/assets/images/service_beauty_brow_spa_1796410411171.jpg',
    price: 60,
    durationMinutes: 30,
    active: true,
  },
  {
    id: 'srv_coloracao_hidratacao',
    name: 'Coloração & Hidratação Profunda',
    category: 'Cabelos',
    segment: 'beauty',
    description: 'Coloração de alta definição aliada a ritual de nutrição intensiva e proteção térmica.',
    imageUrl: '/src/assets/images/service_hair_styling_1796410410578.jpg',
    price: 220,
    durationMinutes: 90,
    active: true,
  },
];

const BARBERSHOP_SEED_SERVICES: ServiceItem[] = [
  {
    id: 'srv_corte_visagista',
    name: 'Corte Masculino Visagista',
    category: 'Barbearia',
    segment: 'barbershop',
    description: 'Consultoria de visagismo, corte na tesoura e máquina, lavagem e finalização premium.',
    imageUrl: '/src/assets/images/service_haircut_luxury_1796410409890.jpg',
    price: 85,
    durationMinutes: 45,
    active: true,
  },
  {
    id: 'srv_barba_terapia',
    name: 'Barba Terapia & Toalha Quente',
    category: 'Barbearia',
    segment: 'barbershop',
    description: 'Alinhamento à navalha com vapor de ozônio, óleos essenciais e bálsamo calmante.',
    imageUrl: '/src/assets/images/service_beard_therapy_1796410410622.jpg',
    price: 65,
    durationMinutes: 30,
    active: true,
  },
  {
    id: 'srv_combo_aurum',
    name: 'Combo Corte + Barba Completa',
    category: 'Barbearia',
    segment: 'barbershop',
    description: 'Experiência completa de corte visagista e barba terapia com toalha quente.',
    imageUrl: '/src/assets/images/service_haircut_luxury_1796410409890.jpg',
    price: 135,
    durationMinutes: 75,
    active: true,
  },
];

const BEAUTY_SEED_PROFESSIONALS: ProfessionalItem[] = [
  {
    id: 'pro_camila',
    name: 'Camila Nogueira',
    role: 'Hair & Beauty Stylist',
    segment: 'beauty',
    avatarUrl: '/src/assets/images/stylist_camila_portrait_1796408124833.jpg',
    active: true,
  },
  {
    id: 'pro_juliana',
    name: 'Juliana Prado',
    role: 'Designer de Sobrancelhas & Estética',
    segment: 'beauty',
    avatarUrl: '/src/assets/images/stylist_juliana_portrait_1796411120274.jpg',
    active: true,
  },
  {
    id: 'pro_beatriz',
    name: 'Beatriz Alencar',
    role: 'Colorista & Terapeuta Capilar',
    segment: 'beauty',
    avatarUrl: '/src/assets/images/stylist_beatriz_portrait_1796411120818.jpg',
    active: true,
  },
];

const BARBERSHOP_SEED_PROFESSIONALS: ProfessionalItem[] = [
  {
    id: 'pro_rafael',
    name: 'Rafael Monteiro',
    role: 'Master Barber & Visagista',
    segment: 'barbershop',
    avatarUrl: '/src/assets/images/barber_rafael_portrait_1796408124848.jpg',
    active: true,
  },
  {
    id: 'pro_lucas',
    name: 'Lucas Andrade',
    role: 'Especialista em Barba & Fade',
    segment: 'barbershop',
    avatarUrl: '/src/assets/images/barber_lucas_portrait_1796408125816.jpg',
    active: true,
  },
];

export function createTenantTemplate(params: {
  id?: string;
  slug: string;
  businessName: string;
  businessMode?: BusinessMode;
  address?: string;
  whatsappNumber?: string;
  ownerName: string;
  ownerWhatsapp: string;
  monthlyPrice: number;
  billingDay: number;
  nextDueDate: string;
  subscriptionStatus: SubscriptionStatus;
  notes?: string;
  adminAuth?: AdminAuthRecord | null;
  withDemoAppointments?: boolean;
}): TenantRecord {
  const today = getTodayDateString();
  const nowIso = new Date().toISOString();
  const mode: BusinessMode = params.businessMode || 'beauty';
  const subtitle =
    mode === 'barbershop'
      ? 'Barbearia'
      : mode === 'both'
        ? 'Barbearia & Studio de Beleza'
        : 'Studio de Beleza';
  const heroImageUrl = mode === 'barbershop' ? BARBERSHOP_HERO_IMAGE : BEAUTY_HERO_IMAGE;

  const appointments: Appointment[] = params.withDemoAppointments
    ? [
        {
          id: 'apt_seed_1',
          code: 'AUR-1042',
          clientName: 'Fernanda Vasconcelos',
          clientWhatsapp: '11988776655',
          serviceId: 'srv_sobrancelha_design',
          serviceName: 'Design de Sobrancelhas & Spa Facial',
          servicePrice: 60,
          serviceDuration: 30,
          professionalId: 'pro_juliana',
          professionalName: 'Juliana Prado',
          date: today,
          startTime: '10:00',
          endTime: '10:30',
          status: 'completed',
          createdAt: nowIso,
        },
        {
          id: 'apt_seed_2',
          code: 'AUR-1043',
          clientName: 'Mariana Albuquerque',
          clientWhatsapp: '11977665544',
          serviceId: 'srv_escova_modelada',
          serviceName: 'Escova Modelada & Tratamento',
          servicePrice: 120,
          serviceDuration: 60,
          professionalId: 'pro_camila',
          professionalName: 'Camila Nogueira',
          date: today,
          startTime: '14:30',
          endTime: '15:30',
          status: 'pending',
          createdAt: nowIso,
        },
        {
          id: 'apt_seed_3',
          code: 'AUR-1044',
          clientName: 'Sofia Mendonça',
          clientWhatsapp: '11966554433',
          serviceId: 'srv_coloracao_hidratacao',
          serviceName: 'Coloração & Hidratação Profunda',
          servicePrice: 220,
          serviceDuration: 90,
          professionalId: 'pro_beatriz',
          professionalName: 'Beatriz Alencar',
          date: today,
          startTime: '16:00',
          endTime: '17:30',
          status: 'pending',
          createdAt: nowIso,
        },
      ]
    : [];

  return {
    id: params.id || `ten_${crypto.randomBytes(6).toString('hex')}`,
    slug: params.slug,
    ownerName: params.ownerName,
    ownerWhatsapp: params.ownerWhatsapp,
    monthlyPrice: params.monthlyPrice,
    billingDay: params.billingDay,
    nextDueDate: params.nextDueDate,
    subscriptionStatus: params.subscriptionStatus,
    notes: params.notes || '',
    createdAt: nowIso,
    brand: {
      businessName: params.businessName,
      subtitle,
      businessMode: mode,
      address: params.address || 'Endereço a definir · Centro',
      whatsappNumber: params.whatsappNumber || params.ownerWhatsapp,
      logoUrl: '/src/assets/images/logo_emblem_gold_1796408123076.jpg',
      heroImageUrl,
      primaryColor: '#D4AF37',
      backgroundColor: '#0A0A0C',
      surfaceColor: '#141418',
    },
    schedule: {
      openTime: '09:00',
      closeTime: '20:00',
      lunchStart: '12:30',
      lunchEnd: '13:30',
      slotIntervalMinutes: 30,
      openDays: [1, 2, 3, 4, 5, 6],
      daysAhead: 21,
    },
    services: structuredClone([...BEAUTY_SEED_SERVICES, ...BARBERSHOP_SEED_SERVICES]),
    professionals: structuredClone([...BEAUTY_SEED_PROFESSIONALS, ...BARBERSHOP_SEED_PROFESSIONALS]),
    appointments,
    clients: [],
    adminAuth: params.adminAuth || null,
  };
}

function createInitialState(): DatabaseState {
  const today = getTodayDateString();
  const primaryTenant = createTenantTemplate({
    id: 'tenant_atelier_aurum',
    slug: 'atelier-aurum',
    businessName: 'Atelier Aurum',
    businessMode: 'beauty',
    address: 'Av. Paulista, 1480 · Jardins, São Paulo',
    whatsappNumber: '5511999998888',
    ownerName: 'Atelier Aurum (Principal)',
    ownerWhatsapp: '5511999998888',
    monthlyPrice: 79.9,
    billingDay: 10,
    nextDueDate: addDaysDateString(today, 30),
    subscriptionStatus: 'active',
    notes: 'Studio modelo / demonstração principal',
    withDemoAppointments: true,
  });

  return {
    platform: {
      platformName: 'Aurum Agenda SaaS',
      supportWhatsapp: '5511999998888',
      pixKey: '',
      defaultMonthlyPrice: 79.9,
    },
    superAdminAuth: null,
    defaultTenantSlug: 'atelier-aurum',
    tenants: [primaryTenant],
  };
}

function normalizeTenantDefaults(tenant: TenantRecord): boolean {
  let mutated = false;
  if (!tenant.brand.businessMode) {
    tenant.brand.businessMode = 'beauty';
    if (tenant.brand.subtitle === 'Barbearia & Studio de Beleza') {
      tenant.brand.subtitle = 'Studio de Beleza';
    }
    if (tenant.brand.heroImageUrl === BARBERSHOP_HERO_IMAGE) {
      tenant.brand.heroImageUrl = BEAUTY_HERO_IMAGE;
    }
    mutated = true;
  }

  if (!Array.isArray(tenant.clients)) {
    tenant.clients = [];
    mutated = true;
  }

  const defaultImages: Record<string, string> = {
    srv_corte_visagista: '/src/assets/images/service_haircut_luxury_1796410409890.jpg',
    srv_barba_terapia: '/src/assets/images/service_beard_therapy_1796410410622.jpg',
    srv_combo_aurum: '/src/assets/images/service_haircut_luxury_1796410409890.jpg',
    srv_escova_modelada: '/src/assets/images/service_hair_styling_1796410410578.jpg',
    srv_corte_feminino: '/src/assets/images/service_hair_styling_1796410410578.jpg',
    srv_sobrancelha_design: '/src/assets/images/service_beauty_brow_spa_1796410411171.jpg',
    srv_coloracao_hidratacao: '/src/assets/images/service_hair_styling_1796410410578.jpg',
  };

  const barbershopServiceIds = new Set(['srv_corte_visagista', 'srv_barba_terapia', 'srv_combo_aurum']);
  const barbershopProIds = new Set(['pro_rafael', 'pro_lucas']);

  if (Array.isArray(tenant.services)) {
    tenant.services = tenant.services.map((srv) => {
      const nextSegment: BusinessSegment =
        srv.segment ||
        (barbershopServiceIds.has(srv.id) || srv.category.toLowerCase().includes('barbear')
          ? 'barbershop'
          : 'beauty');
      const nextImage =
        srv.imageUrl === undefined && defaultImages[srv.id]
          ? defaultImages[srv.id]
          : srv.imageUrl;
      if (srv.segment !== nextSegment || nextImage !== srv.imageUrl) {
        mutated = true;
      }
      return {
        ...srv,
        segment: nextSegment,
        imageUrl: nextImage,
      };
    });
  }

  if (Array.isArray(tenant.professionals)) {
    tenant.professionals = tenant.professionals.map((pro) => {
      const nextSegment =
        pro.segment || (barbershopProIds.has(pro.id) ? 'barbershop' : 'beauty');
      if (pro.segment !== nextSegment) {
        mutated = true;
      }
      return {
        ...pro,
        segment: nextSegment,
      };
    });
  }

  return mutated;
}

let cachedState: DatabaseState | null = null;
let mutexChain: Promise<unknown> = Promise.resolve();

function ensureLoaded(): DatabaseState {
  if (cachedState) {
    return cachedState;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialState();
    saveSync(initial);
    cachedState = initial;
    return cachedState;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as DatabaseState & LegacySingleTenantState;
    let mutated = false;

    // Migrate legacy single-tenant JSON seamlessly into multi-tenant state
    if (!Array.isArray(parsed.tenants) || parsed.tenants.length === 0) {
      const today = getTodayDateString();
      const base = createInitialState();
      const primary = base.tenants[0];
      if (parsed.brand) primary.brand = parsed.brand;
      if (parsed.schedule) primary.schedule = parsed.schedule;
      if (Array.isArray(parsed.services)) primary.services = parsed.services;
      if (Array.isArray(parsed.professionals)) primary.professionals = parsed.professionals;
      if (Array.isArray(parsed.appointments)) primary.appointments = parsed.appointments;
      if (Array.isArray(parsed.clients)) primary.clients = parsed.clients;
      if (parsed.adminAuth !== undefined) primary.adminAuth = parsed.adminAuth;
      primary.ownerName = primary.brand.businessName || primary.ownerName;
      primary.ownerWhatsapp = primary.brand.whatsappNumber || primary.ownerWhatsapp;
      primary.nextDueDate = addDaysDateString(today, 30);

      normalizeTenantDefaults(primary);
      const migrated: DatabaseState = {
        platform: {
          platformName: 'Aurum Agenda SaaS',
          supportWhatsapp: primary.brand.whatsappNumber || '5511999998888',
          pixKey: '',
          defaultMonthlyPrice: 79.9,
        },
        superAdminAuth: null,
        defaultTenantSlug: primary.slug,
        tenants: [primary],
      };
      saveSync(migrated);
      cachedState = migrated;
      return cachedState;
    }

    if (!parsed.platform) {
      parsed.platform = {
        platformName: 'Aurum Agenda SaaS',
        supportWhatsapp: parsed.tenants[0]?.brand.whatsappNumber || '5511999998888',
        pixKey: '',
        defaultMonthlyPrice: 79.9,
      };
      mutated = true;
    }
    if (parsed.superAdminAuth === undefined) {
      parsed.superAdminAuth = null;
      mutated = true;
    }
    if (!parsed.defaultTenantSlug) {
      parsed.defaultTenantSlug = parsed.tenants[0].slug;
      mutated = true;
    }

    for (const tenant of parsed.tenants) {
      if (normalizeTenantDefaults(tenant)) {
        mutated = true;
      }
    }

    if (mutated) {
      saveSync(parsed);
    }
    cachedState = parsed;
    return cachedState;
  } catch {
    const initial = createInitialState();
    saveSync(initial);
    cachedState = initial;
    return cachedState;
  }
}

function saveSync(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_FILE);
}

export function readDb(): DatabaseState {
  return structuredClone(ensureLoaded());
}

export function mutateDb<T>(fn: (state: DatabaseState) => T): Promise<T> {
  const run = mutexChain.then(() => {
    const state = structuredClone(ensureLoaded());
    const result = fn(state);
    saveSync(state);
    cachedState = state;
    return result;
  });
  mutexChain = run.catch(() => undefined);
  return run;
}

export function resolveTenant(state: DatabaseState, slugInput?: string | null): TenantRecord | null {
  const clean = (slugInput || '').trim().toLowerCase();
  if (!clean) {
    return (
      state.tenants.find((t) => t.slug === state.defaultTenantSlug) ||
      state.tenants[0] ||
      null
    );
  }
  return state.tenants.find((t) => t.slug === clean) || null;
}

export function toTenantSummary(tenant: TenantRecord): TenantSummary {
  return {
    id: tenant.id,
    slug: tenant.slug,
    businessName: tenant.brand.businessName,
    businessMode: tenant.brand.businessMode || 'beauty',
    ownerName: tenant.ownerName,
    ownerWhatsapp: tenant.ownerWhatsapp,
    monthlyPrice: tenant.monthlyPrice,
    billingDay: tenant.billingDay,
    nextDueDate: tenant.nextDueDate,
    subscriptionStatus: tenant.subscriptionStatus,
    notes: tenant.notes,
    appointmentsCount: tenant.appointments.length,
    servicesCount: tenant.services.length,
    hasAdminConfigured: Boolean(tenant.adminAuth),
    createdAt: tenant.createdAt,
  };
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getWeekdayFromIsoDate(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

export function computeAvailableSlots(
  tenant: Pick<TenantRecord, 'schedule' | 'appointments'>,
  params: {
    date: string;
    professionalId: string;
    durationMinutes: number;
    clientDate?: string;
    clientNowMinutes?: number;
  }
): { open: boolean; reason?: string; slots: string[] } {
  const { schedule, appointments } = tenant;
  const weekday = getWeekdayFromIsoDate(params.date);

  if (!schedule.openDays.includes(weekday)) {
    return {
      open: false,
      reason: 'Não atendemos neste dia da semana.',
      slots: [],
    };
  }

  const openMin = timeToMinutes(schedule.openTime);
  const closeMin = timeToMinutes(schedule.closeTime);
  const hasLunch =
    Boolean(schedule.lunchStart && schedule.lunchEnd) &&
    timeToMinutes(schedule.lunchStart) < timeToMinutes(schedule.lunchEnd);
  const lunchStartMin = hasLunch ? timeToMinutes(schedule.lunchStart) : -1;
  const lunchEndMin = hasLunch ? timeToMinutes(schedule.lunchEnd) : -1;
  const step = Math.max(15, Math.min(60, schedule.slotIntervalMinutes || 30));
  const duration = Math.max(15, Math.min(240, params.durationMinutes));

  if (openMin >= closeMin) {
    return {
      open: false,
      reason: 'Horário de funcionamento indisponível.',
      slots: [],
    };
  }

  const busyIntervals = appointments
    .filter(
      (apt) =>
        apt.date === params.date &&
        apt.professionalId === params.professionalId &&
        apt.status !== 'cancelled'
    )
    .map((apt) => ({
      start: timeToMinutes(apt.startTime),
      end: timeToMinutes(apt.endTime),
    }));

  const isSameDayAsClient =
    params.clientDate === params.date &&
    typeof params.clientNowMinutes === 'number' &&
    Number.isFinite(params.clientNowMinutes);

  const minAllowedStart = isSameDayAsClient
    ? (params.clientNowMinutes as number) + 15
    : -1;

  const slots: string[] = [];

  for (let start = openMin; start + duration <= closeMin; start += step) {
    const end = start + duration;

    if (isSameDayAsClient && start < minAllowedStart) {
      continue;
    }

    if (hasLunch && start < lunchEndMin && end > lunchStartMin) {
      continue;
    }

    const overlapsBooking = busyIntervals.some(
      (busy) => start < busy.end && end > busy.start
    );
    if (overlapsBooking) {
      continue;
    }

    slots.push(minutesToTime(start));
  }

  return {
    open: true,
    slots,
  };
}
