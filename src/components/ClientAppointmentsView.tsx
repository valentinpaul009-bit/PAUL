import {
  Calendar,
  CheckCircle2,
  Clock,
  LogOut,
  MessageCircle,
  Plus,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Appointment, BrandConfig, ClientProfile } from '../types.ts';
import {
  buildWhatsappReceiptUrl,
  formatCurrencyBRL,
  formatShortDatePT,
  formatWhatsappDisplay,
  getContrastTextColor,
  getLocalTodayDate,
  withTenantQuery,
} from '../utils/format.ts';
import { ClientAuthPanel } from './ClientAuthModal.tsx';

interface ClientAppointmentsViewProps {
  tenantSlug: string;
  brand: BrandConfig;
  clientSession: { token: string; profile: ClientProfile } | null;
  onAuthSuccess: (token: string, profile: ClientProfile) => void;
  onLogout: () => void;
  onGoToBook: () => void;
}

export function ClientAppointmentsView({
  tenantSlug,
  brand,
  clientSession,
  onAuthSuccess,
  onLogout,
  onGoToBook,
}: ClientAppointmentsViewProps) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const accentText = getContrastTextColor(brand.primaryColor);
  const today = useMemo(() => getLocalTodayDate(), []);

  const fetchAppointments = useCallback(async () => {
    if (!clientSession) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(withTenantQuery('/api/client/appointments', tenantSlug), {
        headers: { Authorization: `Bearer ${clientSession.token}` },
      });
      const body = (await res.json()) as { appointments?: Appointment[]; error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          onLogout();
          return;
        }
        throw new Error(body.error || 'Erro ao carregar agendamentos.');
      }
      setAppointments(body.appointments || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao buscar agendamentos.');
    } finally {
      setLoading(false);
    }
  }, [clientSession, onLogout, tenantSlug]);

  useEffect(() => {
    fetchAppointments();
  }, [fetchAppointments]);

  const handleCancel = async (id: string) => {
    if (!clientSession) return;
    setCancellingId(id);
    setError('');
    try {
      const res = await fetch(
        withTenantQuery(`/api/client/appointments/${id}/cancel`, tenantSlug),
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${clientSession.token}` },
        }
      );
      const body = (await res.json()) as { appointment?: Appointment; error?: string };
      if (!res.ok || !body.appointment) {
        throw new Error(body.error || 'Não foi possível cancelar o agendamento.');
      }
      setAppointments((prev) =>
        prev.map((item) => (item.id === id ? body.appointment! : item))
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar.');
    } finally {
      setCancellingId(null);
    }
  };

  if (!clientSession) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <ClientAuthPanel
          tenantSlug={tenantSlug}
          primaryColor={brand.primaryColor}
          businessName={brand.businessName}
          onSuccess={onAuthSuccess}
          embedded
        />
      </main>
    );
  }

  const upcoming = appointments
    .filter((apt) => apt.status === 'pending' && apt.date >= today)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.startTime.localeCompare(b.startTime);
    });

  const history = appointments.filter(
    (apt) => apt.status !== 'pending' || apt.date < today
  );

  const renderStatusLabel = (status: Appointment['status'], isPastDate: boolean) => {
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Concluído
        </span>
      );
    }
    if (status === 'cancelled') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400">
          <XCircle className="w-3.5 h-3.5" />
          Cancelado
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--brand-accent)]">
        <Clock className="w-3.5 h-3.5" />
        {isPastDate ? 'Expirado / Pendente' : 'Confirmado'}
      </span>
    );
  };

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 pb-20 space-y-8">
      {/* Client Profile Header */}
      <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[var(--brand-accent)]">
            Meus Agendamentos
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--brand-text)] mt-1">
            Olá, {clientSession.profile.name}
          </h1>
          <p className="text-xs sm:text-sm font-mono-tabular text-[var(--brand-muted)] mt-1">
            WhatsApp: {formatWhatsappDisplay(clientSession.profile.whatsapp)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGoToBook}
            className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: brand.primaryColor, color: accentText }}
          >
            <Plus className="w-4 h-4" />
            <span>Novo Agendamento</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-medium border border-white/10 text-[var(--brand-muted)] hover:text-[var(--brand-text)] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-2xl border border-white/5 bg-[var(--brand-surface)] animate-pulse"
            />
          ))}
        </div>
      ) : appointments.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-8 sm:p-10 text-center">
          <Calendar className="w-8 h-8 text-[var(--brand-accent)] mx-auto mb-3 opacity-85" />
          <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
            Você ainda não possui agendamentos
          </h2>
          <p className="text-sm text-[var(--brand-muted)] mt-1 max-w-md mx-auto">
            Escolha um serviço, selecione o profissional e garanta seu horário em poucos segundos.
          </p>
          <button
            type="button"
            onClick={onGoToBook}
            className="mt-6 min-h-[46px] px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            style={{ backgroundColor: brand.primaryColor, color: accentText }}
          >
            <Plus className="w-4 h-4" />
            <span>Agendar Primeiro Horário</span>
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Upcoming Section */}
          <section aria-labelledby="heading-proximos">
            <div className="flex items-center justify-between mb-3">
              <h2
                id="heading-proximos"
                className="font-display text-2xl font-semibold text-[var(--brand-text)]"
              >
                Próximos Horários
              </h2>
              <span className="text-xs font-mono-tabular text-[var(--brand-muted)]">
                {upcoming.length} {upcoming.length === 1 ? 'agendamento' : 'agendamentos'}
              </span>
            </div>

            {upcoming.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 text-sm text-[var(--brand-muted)]">
                Nenhum agendamento futuro no momento.
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] divide-y divide-white/[0.07]">
                {upcoming.map((apt) => {
                  const waUrl = buildWhatsappReceiptUrl(
                    brand.whatsappNumber,
                    apt,
                    brand.businessName,
                    brand.address
                  );
                  return (
                    <div
                      key={apt.id}
                      className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <span className="font-mono-tabular font-semibold text-[var(--brand-muted)]">
                            {apt.code}
                          </span>
                          <span aria-hidden="true" className="text-white/20">
                            ·
                          </span>
                          {renderStatusLabel(apt.status, false)}
                        </div>
                        <div className="text-base font-semibold text-[var(--brand-text)]">
                          {apt.serviceName}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[var(--brand-muted)]">
                          <span className="capitalize">{formatShortDatePT(apt.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-[var(--brand-text)]">
                            {apt.startTime} – {apt.endTime}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Com {apt.professionalName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular font-semibold text-[var(--brand-accent)]">
                            {formatCurrencyBRL(apt.servicePrice)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3.5 rounded-xl border border-white/10 hover:border-[var(--brand-accent)]/60 text-xs font-medium text-[var(--brand-text)] inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                          <span>WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          disabled={cancellingId === apt.id}
                          onClick={() => handleCancel(apt.id)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-red-500/25 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          {cancellingId === apt.id ? 'Cancelando...' : 'Cancelar'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* History Section */}
          <section aria-labelledby="heading-historico">
            <div className="flex items-center justify-between mb-3">
              <h2
                id="heading-historico"
                className="font-display text-2xl font-semibold text-[var(--brand-text)]"
              >
                Histórico
              </h2>
              <span className="text-xs font-mono-tabular text-[var(--brand-muted)]">
                {history.length} {history.length === 1 ? 'registro' : 'registros'}
              </span>
            </div>

            {history.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 text-sm text-[var(--brand-muted)]">
                Você ainda não possui atendimentos anteriores.
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] divide-y divide-white/[0.07]">
                {history.map((apt) => (
                  <div
                    key={apt.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <span className="font-mono-tabular text-[var(--brand-muted)]">
                          {apt.code}
                        </span>
                        <span aria-hidden="true" className="text-white/20">
                          ·
                        </span>
                        {renderStatusLabel(apt.status, apt.date < today)}
                      </div>
                      <div className="text-sm sm:text-base font-medium text-[var(--brand-text)]">
                        {apt.serviceName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--brand-muted)]">
                        <span className="capitalize">{formatShortDatePT(apt.date)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {apt.startTime} – {apt.endTime}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{apt.professionalName}</span>
                      </div>
                    </div>

                    <div className="font-mono-tabular text-sm font-semibold text-[var(--brand-text)] shrink-0">
                      {formatCurrencyBRL(apt.servicePrice)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
