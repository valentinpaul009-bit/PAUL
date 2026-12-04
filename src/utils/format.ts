import type { Appointment } from '../types.ts';

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function getLocalTodayDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalNowMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatShortDatePT(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatFullDatePT(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatWhatsappMask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatWhatsappDisplay(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (clean.length === 13 && clean.startsWith('55')) {
    return formatWhatsappMask(clean.slice(2));
  }
  return formatWhatsappMask(clean);
}

export function getContrastTextColor(hexColor: string): string {
  const clean = hexColor.replace('#', '');
  if (clean.length !== 6) return '#0A0A0C';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.48 ? '#0A0A0C' : '#F8F7F4';
}

export function hexToRgba(hexColor: string, alpha: number): string {
  const clean = hexColor.replace('#', '');
  if (clean.length !== 6) return `rgba(212, 175, 55, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function buildWhatsappReceiptUrl(
  barbershopWhatsapp: string,
  appointment: Appointment,
  businessName: string,
  address: string
): string {
  const cleanShopPhone = barbershopWhatsapp.replace(/\D/g, '');
  const formattedPhone = cleanShopPhone.startsWith('55')
    ? cleanShopPhone
    : `55${cleanShopPhone}`;

  const message = [
    `*Comprovante de Agendamento — ${businessName}*`,
    `Código: *${appointment.code}*`,
    ``,
    `Cliente: ${appointment.clientName}`,
    `Serviço: ${appointment.serviceName}`,
    `Profissional: ${appointment.professionalName}`,
    `Data: ${formatFullDatePT(appointment.date)}`,
    `Horário: ${appointment.startTime} às ${appointment.endTime} (${appointment.serviceDuration} min)`,
    `Valor: ${formatCurrencyBRL(appointment.servicePrice)}`,
    ``,
    `Endereço: ${address}`,
  ].join('\n');

  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
}

export function withTenantQuery(path: string, tenantSlug?: string): string {
  if (!tenantSlug) return path;
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}tenant=${encodeURIComponent(tenantSlug)}`;
}

export function buildBillingWhatsappUrl(params: {
  ownerWhatsapp: string;
  ownerName: string;
  businessName: string;
  monthlyPrice: number;
  nextDueDate: string;
  pixKey?: string;
}): string {
  const cleanPhone = params.ownerWhatsapp.replace(/\D/g, '');
  const formattedPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
  const lines = [
    `Olá ${params.ownerName}! Tudo bem?`,
    ``,
    `Passando para lembrar da mensalidade do sistema de agendamento do *${params.businessName}*:`,
    `• Valor: *${formatCurrencyBRL(params.monthlyPrice)}*`,
    `• Vencimento: *${formatShortDatePT(params.nextDueDate)}*`,
  ];
  if (params.pixKey) {
    lines.push(``, `Chave Pix para pagamento: ${params.pixKey}`);
  }
  lines.push(``, `Qualquer dúvida, estou à disposição!`);
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

