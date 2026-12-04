export type BusinessSegment = 'beauty' | 'barbershop';
export type BusinessMode = 'beauty' | 'barbershop' | 'both';
export type SubscriptionStatus = 'active' | 'trial' | 'suspended';

export interface BrandConfig {
  businessName: string;
  subtitle: string;
  businessMode: BusinessMode;
  address: string;
  whatsappNumber: string;
  logoUrl: string;
  heroImageUrl: string;
  primaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
}

export interface ScheduleConfig {
  openTime: string;
  closeTime: string;
  lunchStart: string;
  lunchEnd: string;
  slotIntervalMinutes: number;
  openDays: number[];
  daysAhead: number;
}

export interface ServiceItem {
  id: string;
  name: string;
  category: string;
  segment?: BusinessSegment;
  description: string;
  imageUrl?: string;
  price: number;
  durationMinutes: number;
  active: boolean;
}

export interface ProfessionalItem {
  id: string;
  name: string;
  role: string;
  segment?: BusinessSegment | 'both';
  avatarUrl: string;
  active: boolean;
}

export type AppointmentStatus = 'pending' | 'completed' | 'cancelled';

export interface Appointment {
  id: string;
  code: string;
  clientId?: string;
  clientName: string;
  clientWhatsapp: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  serviceDuration: number;
  professionalId: string;
  professionalName: string;
  date: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  createdAt: string;
}

export interface ClientProfile {
  id: string;
  name: string;
  whatsapp: string;
  createdAt: string;
}

export interface PlatformConfig {
  platformName: string;
  supportWhatsapp: string;
  pixKey: string;
  defaultMonthlyPrice: number;
}

export interface TenantSummary {
  id: string;
  slug: string;
  businessName: string;
  businessMode: BusinessMode;
  ownerName: string;
  ownerWhatsapp: string;
  monthlyPrice: number;
  billingDay: number;
  nextDueDate: string;
  subscriptionStatus: SubscriptionStatus;
  notes: string;
  appointmentsCount: number;
  servicesCount: number;
  hasAdminConfigured: boolean;
  createdAt: string;
}

export interface SuperAdminDashboardResponse {
  platform: PlatformConfig;
  defaultTenantSlug: string;
  tenants: TenantSummary[];
}

export interface PublicBootstrapResponse {
  tenantSlug: string;
  subscriptionStatus: SubscriptionStatus;
  supportWhatsapp: string;
  pixKey: string;
  brand: BrandConfig;
  schedule: ScheduleConfig;
  services: ServiceItem[];
  professionals: ProfessionalItem[];
}

export interface AvailabilityResponse {
  date: string;
  open: boolean;
  reason?: string;
  slots: string[];
}

export interface AdminDashboardResponse {
  tenantSlug: string;
  subscriptionStatus: SubscriptionStatus;
  supportWhatsapp: string;
  pixKey: string;
  monthlyPrice: number;
  nextDueDate: string;
  brand: BrandConfig;
  schedule: ScheduleConfig;
  services: ServiceItem[];
  professionals: ProfessionalItem[];
  appointments: Appointment[];
  envPasswordManaged: boolean;
}
