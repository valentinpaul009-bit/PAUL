import {
  Calendar,
  Check,
  Clock,
  LogIn,
  MapPin,
  MessageCircle,
  RotateCcw,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  Appointment,
  AvailabilityResponse,
  ClientProfile,
  PublicBootstrapResponse,
} from '../types.ts';
import {
  addDaysIso,
  buildWhatsappReceiptUrl,
  formatCurrencyBRL,
  formatFullDatePT,
  formatShortDatePT,
  formatWhatsappDisplay,
  formatWhatsappMask,
  getContrastTextColor,
  getLocalNowMinutes,
  getLocalTodayDate,
  withTenantQuery,
} from '../utils/format.ts';
import { BrandImage } from './BrandImage.tsx';
import { CalendarPicker } from './CalendarPicker.tsx';

interface PublicBookingViewProps {
  data: PublicBootstrapResponse;
  clientSession: { token: string; profile: ClientProfile } | null;
  onOpenClientAuth: () => void;
  onOpenMyAppointments: () => void;
  onBooked?: () => void;
}

export function PublicBookingView({
  data,
  clientSession,
  onOpenClientAuth,
  onOpenMyAppointments,
  onBooked,
}: PublicBookingViewProps) {
  const { brand, schedule, services, professionals } = data;
  const accentText = getContrastTextColor(brand.primaryColor);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(services.map((s) => s.category)));
    return ['Todos', ...unique];
  }, [services]);

  const [activeCategory, setActiveCategory] = useState<string>('Todos');
  const [selectedServiceId, setSelectedServiceId] = useState<string>(services[0]?.id || '');
  const [selectedProId, setSelectedProId] = useState<string>(professionals[0]?.id || '');

  const defaultOpenDate = useMemo(() => {
    const today = getLocalTodayDate();
    for (let i = 0; i <= schedule.daysAhead; i += 1) {
      const iso = addDaysIso(today, i);
      const [y, m, d] = iso.split('-').map(Number);
      const wd = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
      if (schedule.openDays.includes(wd)) return iso;
    }
    return today;
  }, [schedule.openDays, schedule.daysAhead]);

  const [selectedDate, setSelectedDate] = useState<string>(defaultOpenDate);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [slotsError, setSlotsError] = useState<string>('');

  const [clientName, setClientName] = useState<string>(
    clientSession?.profile.name || ''
  );
  const [clientWhatsapp, setClientWhatsapp] = useState<string>(
    clientSession ? formatWhatsappDisplay(clientSession.profile.whatsapp) : ''
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [confirmedAppointment, setConfirmedAppointment] = useState<Appointment | null>(null);

  // Pre-fill Name and WhatsApp automatically when client logs in
  useEffect(() => {
    if (clientSession) {
      setClientName(clientSession.profile.name);
      setClientWhatsapp(formatWhatsappDisplay(clientSession.profile.whatsapp));
    }
  }, [clientSession]);

  useEffect(() => {
    if (!services.some((s) => s.id === selectedServiceId)) {
      setSelectedServiceId(services[0]?.id || '');
    }
  }, [services, selectedServiceId]);

  useEffect(() => {
    if (!professionals.some((p) => p.id === selectedProId)) {
      setSelectedProId(professionals[0]?.id || '');
    }
  }, [professionals, selectedProId]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const selectedProfessional = useMemo(
    () => professionals.find((p) => p.id === selectedProId) || null,
    [professionals, selectedProId]
  );

  const filteredServices = useMemo(() => {
    if (activeCategory === 'Todos') return services;
    return services.filter((s) => s.category === activeCategory);
  }, [services, activeCategory]);

  useEffect(() => {
    if (!selectedServiceId || !selectedProId || !selectedDate) {
      setAvailability(null);
      return;
    }

    let cancelled = false;
    setLoadingSlots(true);
    setSlotsError('');
    setSelectedSlot('');

    const params = new URLSearchParams({
      date: selectedDate,
      professionalId: selectedProId,
      serviceId: selectedServiceId,
      clientDate: getLocalTodayDate(),
      clientNowMinutes: String(getLocalNowMinutes()),
    });

    fetch(withTenantQuery(`/api/public/availability?${params.toString()}`, data.tenantSlug))
      .then(async (res) => {
        const body = (await res.json()) as AvailabilityResponse & { error?: string };
        if (!res.ok) {
          throw new Error(body.error || 'Erro ao buscar horários.');
        }
        return body;
      })
      .then((body) => {
        if (!cancelled) {
          setAvailability(body);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSlotsError(err instanceof Error ? err.message : 'Erro ao carregar horários.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingSlots(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedServiceId, selectedProId, selectedDate]);

  const handleBookingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!selectedService || !selectedProfessional) {
      setSubmitError('Selecione o serviço e o profissional.');
      return;
    }
    if (!selectedDate || !selectedSlot) {
      setSubmitError('Escolha uma data e um horário livre.');
      return;
    }
    const trimmedName = clientName.trim();
    const digitsPhone = clientWhatsapp.replace(/\D/g, '');
    if (trimmedName.length < 2) {
      setSubmitError('Por favor, informe seu nome.');
      return;
    }
    if (digitsPhone.length < 10) {
      setSubmitError('Informe um número de WhatsApp válido com DDD.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (clientSession?.token) {
        headers.Authorization = `Bearer ${clientSession.token}`;
      }

      const res = await fetch(withTenantQuery('/api/public/appointments', data.tenantSlug), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clientName: trimmedName,
          clientWhatsapp: digitsPhone,
          serviceId: selectedService.id,
          professionalId: selectedProfessional.id,
          date: selectedDate,
          startTime: selectedSlot,
          clientDate: getLocalTodayDate(),
          clientNowMinutes: getLocalNowMinutes(),
        }),
      });
      const payload = (await res.json()) as { appointment?: Appointment; error?: string };
      if (!res.ok || !payload.appointment) {
        throw new Error(payload.error || 'Não foi possível concluir o agendamento.');
      }

      setConfirmedAppointment(payload.appointment);
      onBooked?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Erro ao confirmar reserva.');
      setSelectedSlot('');
    } finally {
      setSubmitting(false);
    }
  };

  const resetBooking = () => {
    setConfirmedAppointment(null);
    setSelectedSlot('');
    setSubmitError('');
  };

  if (confirmedAppointment) {
    const waUrl = buildWhatsappReceiptUrl(
      brand.whatsappNumber,
      confirmedAppointment,
      brand.businessName,
      brand.address
    );

    return (
      <main className="max-w-2xl mx-auto px-4 py-8 sm:py-12 pb-20">
        <div className="rounded-3xl border border-white/10 bg-[var(--brand-surface)] p-6 sm:p-10 shadow-2xl">
          <div className="flex flex-col items-center text-center">
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center mb-5"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              <Check className="w-8 h-8" strokeWidth={2.2} />
            </div>
            <p className="text-xs tracking-widest uppercase text-[var(--brand-accent)] font-semibold mb-2">
              Reserva Confirmada · {confirmedAppointment.code}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--brand-text)]">
              Seu horário está garantido
            </h1>
            <p className="mt-2 text-sm text-[var(--brand-muted)] max-w-md">
              Confira os detalhes abaixo e envie o comprovante diretamente para o WhatsApp da{' '}
              {brand.businessName}.
            </p>
          </div>

          <div className="mt-8 border-t border-b border-white/10 divide-y divide-white/[0.07] text-sm">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--brand-muted)]">Cliente</span>
              <span className="font-medium text-right text-[var(--brand-text)]">
                {confirmedAppointment.clientName}
              </span>
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--brand-muted)]">WhatsApp</span>
              <span className="font-mono-tabular text-right text-[var(--brand-text)]">
                {formatWhatsappDisplay(confirmedAppointment.clientWhatsapp)}
              </span>
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--brand-muted)]">Serviço</span>
              <span className="font-medium text-right text-[var(--brand-text)]">
                {confirmedAppointment.serviceName}
              </span>
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--brand-muted)]">Profissional</span>
              <span className="font-medium text-right text-[var(--brand-text)]">
                {confirmedAppointment.professionalName}
              </span>
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--brand-muted)]">Data e Horário</span>
              <span className="font-medium text-right text-[var(--brand-text)] capitalize">
                {formatShortDatePT(confirmedAppointment.date)} ·{' '}
                <span className="font-mono-tabular">
                  {confirmedAppointment.startTime} – {confirmedAppointment.endTime}
                </span>
              </span>
            </div>
            <div className="py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--brand-muted)]">Investimento</span>
              <span className="font-mono-tabular text-base font-semibold text-[var(--brand-accent)]">
                {formatCurrencyBRL(confirmedAppointment.servicePrice)}
              </span>
            </div>
            <div className="py-3.5 flex items-start justify-between gap-4">
              <span className="text-[var(--brand-muted)] shrink-0">Endereço</span>
              <span className="text-right text-[var(--brand-text)]">{brand.address}</span>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-3">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[52px] w-full rounded-xl px-5 py-3.5 font-semibold text-sm flex items-center justify-center gap-2.5 transition-transform active:scale-[0.99]"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              <MessageCircle className="w-5 h-5" />
              <span>Enviar Comprovante no WhatsApp</span>
            </a>
            {clientSession && (
              <button
                type="button"
                onClick={onOpenMyAppointments}
                className="min-h-[48px] w-full rounded-xl px-5 py-3 text-sm font-medium border border-[var(--brand-accent)]/40 text-[var(--brand-accent)] hover:bg-[var(--brand-accent)]/10 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Calendar className="w-4 h-4" />
                <span>Ver Meus Agendamentos</span>
              </button>
            )}
            <button
              type="button"
              onClick={resetBooking}
              className="min-h-[48px] w-full rounded-xl px-5 py-3 text-sm font-medium border border-white/10 text-[var(--brand-text)] hover:bg-white/5 flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Fazer Outro Agendamento</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (data.subscriptionStatus === 'suspended') {
    const cleanShopPhone = brand.whatsappNumber.replace(/\D/g, '');
    const waShopUrl = cleanShopPhone
      ? `https://wa.me/${cleanShopPhone.startsWith('55') ? cleanShopPhone : `55${cleanShopPhone}`}`
      : '';

    return (
      <main className="max-w-xl mx-auto px-4 py-14 sm:py-20">
        <div className="rounded-3xl border border-white/10 bg-[var(--brand-surface)] p-6 sm:p-10 text-center shadow-2xl space-y-5">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border border-white/10 mx-auto">
            <BrandImage
              src={brand.logoUrl}
              alt={brand.businessName}
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-[var(--brand-accent)]">
              {brand.businessName}
            </p>
            <h1 className="font-display text-3xl font-semibold text-[var(--brand-text)] mt-1">
              Agenda Temporariamente Indisponível
            </h1>
            <p className="text-sm text-[var(--brand-muted)] mt-2 leading-relaxed">
              O agendamento online deste estabelecimento está temporariamente pausado. Entre em contato diretamente pelo WhatsApp para marcar seu horário.
            </p>
          </div>
          {waShopUrl && (
            <a
              href={waShopUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-6 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              <MessageCircle className="w-4 h-4" />
              <span>Falar no WhatsApp do Studio</span>
            </a>
          )}
        </div>
      </main>
    );
  }

  return (
    <div className="pb-28 lg:pb-16">
      {/* Studio Hero Banner */}
      <section className="relative border-b border-white/10 overflow-hidden">
        <div className="relative h-64 sm:h-80 lg:h-96 w-full">
          <BrandImage
            src={brand.heroImageUrl}
            alt={`Interior ${brand.businessName}`}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--brand-bg)] via-[#0A0A0C]/75 to-black/35" />
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 -mt-28 sm:-mt-32 relative z-10 pb-8">
          <div className="flex flex-col sm:flex-row sm:items-end gap-5">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-[var(--brand-accent)]/40 bg-[#0A0A0C] shadow-xl shrink-0">
              <BrandImage
                src={brand.logoUrl}
                alt={`Logo ${brand.businessName}`}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium tracking-widest uppercase text-[var(--brand-accent)]">
                {brand.subtitle}
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[var(--brand-text)] mt-1 leading-tight">
                {brand.businessName}
              </h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[var(--brand-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[var(--brand-accent)] shrink-0" />
                  <span>{brand.address}</span>
                </span>
                <span aria-hidden="true" className="hidden sm:inline text-white/20">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs sm:text-sm">
                  <Clock className="w-4 h-4 text-[var(--brand-accent)] shrink-0" />
                  <span>
                    {schedule.openTime} às {schedule.closeTime}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Booking Grid */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Column: 4-Step Booking Flow */}
          <div className="lg:col-span-7 space-y-10">
            {/* Step 1: Services */}
            <section id="servicos" aria-labelledby="heading-servicos">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
                <div>
                  <span className="text-xs font-medium text-[var(--brand-accent)] tracking-wide">
                    01. Catálogo
                  </span>
                  <h2
                    id="heading-servicos"
                    className="font-display text-2xl sm:text-3xl font-semibold text-[var(--brand-text)]"
                  >
                    Escolha o Serviço
                  </h2>
                </div>

                {categories.length > 2 && (
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--brand-surface)] border border-white/10 overflow-x-auto">
                    {categories.map((cat) => {
                      const active = activeCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setActiveCategory(cat)}
                          className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--brand-accent)] text-[#0A0A0C] font-semibold'
                              : 'text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {filteredServices.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 text-sm text-[var(--brand-muted)]">
                  Nenhum serviço disponível nesta categoria no momento.
                </div>
              ) : (
                <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] divide-y divide-white/[0.07] overflow-hidden">
                  {filteredServices.map((service) => {
                    const isSelected = service.id === selectedServiceId;
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => setSelectedServiceId(service.id)}
                        className={`w-full text-left p-4 sm:p-5 flex items-center justify-between gap-3.5 sm:gap-4 transition-colors min-h-[84px] cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--brand-accent)]/[0.09]'
                            : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="w-20 h-16 sm:w-24 sm:h-[72px] rounded-xl overflow-hidden border border-white/10 shrink-0">
                          <BrandImage
                            src={service.imageUrl}
                            alt={service.name}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'border-[var(--brand-accent)] bg-[var(--brand-accent)]'
                                  : 'border-white/30'
                              }`}
                            >
                              {isSelected && (
                                <Check className="w-2.5 h-2.5 text-[#0A0A0C]" strokeWidth={3} />
                              )}
                            </span>
                            <span className="font-semibold text-sm sm:text-base text-[var(--brand-text)] truncate">
                              {service.name}
                            </span>
                          </div>
                          {service.description && (
                            <p className="mt-1 pl-6 text-xs text-[var(--brand-muted)] leading-relaxed line-clamp-2">
                              {service.description}
                            </p>
                          )}
                          <div className="mt-1.5 pl-6 flex items-center gap-2 text-xs text-[var(--brand-muted)]">
                            <span>{service.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{service.durationMinutes} min</span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="font-mono-tabular text-sm sm:text-base font-semibold text-[var(--brand-accent)]">
                            {formatCurrencyBRL(service.price)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Step 2: Professionals */}
            <section id="profissionais" aria-labelledby="heading-profissionais">
              <div className="mb-5">
                <span className="text-xs font-medium text-[var(--brand-accent)] tracking-wide">
                  02. Especialistas
                </span>
                <h2
                  id="heading-profissionais"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[var(--brand-text)]"
                >
                  Selecione o Profissional
                </h2>
              </div>

              {professionals.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 text-sm text-[var(--brand-muted)]">
                  Nenhum profissional cadastrado no momento.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {professionals.map((pro) => {
                    const isSelected = pro.id === selectedProId;
                    return (
                      <button
                        key={pro.id}
                        type="button"
                        onClick={() => setSelectedProId(pro.id)}
                        className={`rounded-2xl p-4 border text-left flex sm:flex-col items-center sm:items-start gap-3.5 transition-all duration-150 cursor-pointer ${
                          isSelected
                            ? 'border-[var(--brand-accent)] bg-[var(--brand-accent)]/[0.09]'
                            : 'border-white/10 bg-[var(--brand-surface)] hover:border-white/25'
                        }`}
                      >
                        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-white/10 shrink-0">
                          <BrandImage
                            src={pro.avatarUrl}
                            alt={pro.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-sm text-[var(--brand-text)] truncate">
                            {pro.name}
                          </div>
                          <div className="text-xs text-[var(--brand-muted)] mt-0.5 line-clamp-2">
                            {pro.role}
                          </div>
                        </div>
                        {isSelected && (
                          <div
                            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 sm:self-end"
                            style={{ backgroundColor: brand.primaryColor, color: accentText }}
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Step 3: Calendar & Time Slots */}
            <section id="horarios" aria-labelledby="heading-horarios">
              <div className="mb-5">
                <span className="text-xs font-medium text-[var(--brand-accent)] tracking-wide">
                  03. Disponibilidade
                </span>
                <h2
                  id="heading-horarios"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[var(--brand-text)]"
                >
                  Data e Horário Livre
                </h2>
              </div>

              <CalendarPicker
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                openDays={schedule.openDays}
                daysAhead={schedule.daysAhead}
              />

              <div className="mt-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-medium text-[var(--brand-text)] capitalize">
                    Horários para {formatShortDatePT(selectedDate)}
                  </span>
                  {selectedService && (
                    <span className="text-xs font-mono-tabular text-[var(--brand-muted)]">
                      Duração: {selectedService.durationMinutes} min
                    </span>
                  )}
                </div>

                {loadingSlots ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {Array.from({ length: 8 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-11 rounded-xl bg-[var(--brand-surface)] border border-white/5 animate-pulse"
                      />
                    ))}
                  </div>
                ) : slotsError ? (
                  <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                    {slotsError}
                  </div>
                ) : availability && !availability.open ? (
                  <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 text-sm text-[var(--brand-muted)]">
                    {availability.reason || 'Fechado nesta data.'}
                  </div>
                ) : availability && availability.slots.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 text-sm text-[var(--brand-muted)]">
                    Todos os horários deste dia já foram preenchidos para {selectedProfessional?.name}.
                    Experimente selecionar outra data ou outro profissional.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {availability?.slots.map((slot) => {
                      const active = selectedSlot === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedSlot(slot)}
                          className={`min-h-[46px] rounded-xl font-mono-tabular text-sm font-medium border transition-all duration-150 cursor-pointer ${
                            active
                              ? 'bg-[var(--brand-accent)] text-[#0A0A0C] border-[var(--brand-accent)] font-semibold'
                              : 'bg-[var(--brand-surface)] text-[var(--brand-text)] border-white/10 hover:border-[var(--brand-accent)]/60'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Step 4: Client Name & WhatsApp */}
            <section id="confirmacao" aria-labelledby="heading-dados">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
                <div>
                  <span className="text-xs font-medium text-[var(--brand-accent)] tracking-wide">
                    04. Identificação
                  </span>
                  <h2
                    id="heading-dados"
                    className="font-display text-2xl sm:text-3xl font-semibold text-[var(--brand-text)]"
                  >
                    Seus Dados
                  </h2>
                  <p className="text-sm text-[var(--brand-muted)] mt-1">
                    {clientSession
                      ? 'Dados preenchidos automaticamente pela sua conta.'
                      : 'Informe seu nome e WhatsApp para confirmar ou entre na sua conta.'}
                  </p>
                </div>

                {!clientSession && (
                  <button
                    type="button"
                    onClick={onOpenClientAuth}
                    className="min-h-[38px] px-3.5 rounded-xl border border-[var(--brand-accent)]/40 text-xs font-medium text-[var(--brand-accent)] hover:bg-[var(--brand-accent)]/10 inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Entrar com Telefone</span>
                  </button>
                )}
              </div>

              <form
                id="booking-form"
                onSubmit={handleBookingSubmit}
                className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-4"
              >
                <div>
                  <label
                    htmlFor="client-name"
                    className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                  >
                    Seu Nome
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[var(--brand-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="client-name"
                      type="text"
                      required
                      maxLength={80}
                      placeholder="Ex.: Mariana Silva"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)] transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="client-whatsapp"
                    className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                  >
                    WhatsApp (com DDD)
                  </label>
                  <div className="relative">
                    <MessageCircle className="w-4 h-4 text-[var(--brand-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="client-whatsapp"
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={16}
                      placeholder="(11) 99999-8888"
                      value={clientWhatsapp}
                      onChange={(e) => setClientWhatsapp(formatWhatsappMask(e.target.value))}
                      className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)] transition-colors"
                    />
                  </div>
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-200"
                  >
                    {submitError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !selectedSlot || !selectedService || !selectedProfessional}
                  className="hidden lg:flex w-full min-h-[52px] rounded-xl font-semibold text-sm items-center justify-center gap-2 transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  style={{ backgroundColor: brand.primaryColor, color: accentText }}
                >
                  {submitting ? 'Confirmando...' : 'Confirmar Agendamento'}
                </button>
              </form>
            </section>
          </div>

          {/* Right Column: Desktop Sticky Booking Summary */}
          <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6">
              <h3 className="font-display text-2xl font-semibold text-[var(--brand-text)] pb-4 border-b border-white/10">
                Resumo da Reserva
              </h3>

              <div className="divide-y divide-white/[0.07] text-sm">
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[var(--brand-muted)]">Serviço</span>
                  <span className="font-medium text-right text-[var(--brand-text)]">
                    {selectedService ? selectedService.name : '—'}
                  </span>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[var(--brand-muted)]">Profissional</span>
                  <span className="font-medium text-right text-[var(--brand-text)]">
                    {selectedProfessional ? selectedProfessional.name : '—'}
                  </span>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[var(--brand-muted)]">Data</span>
                  <span className="font-medium text-right text-[var(--brand-text)] capitalize">
                    {selectedDate ? formatFullDatePT(selectedDate) : '—'}
                  </span>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[var(--brand-muted)]">Horário</span>
                  <span className="font-mono-tabular font-medium text-right text-[var(--brand-text)]">
                    {selectedSlot || 'Selecione um horário'}
                  </span>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[var(--brand-muted)]">Duração</span>
                  <span className="font-mono-tabular text-[var(--brand-text)]">
                    {selectedService ? `${selectedService.durationMinutes} min` : '—'}
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between">
                <span className="text-sm text-[var(--brand-muted)]">Total Previsto</span>
                <span className="font-mono-tabular text-2xl font-semibold text-[var(--brand-accent)]">
                  {selectedService ? formatCurrencyBRL(selectedService.price) : 'R$ 0,00'}
                </span>
              </div>

              <div className="mt-5 flex items-center gap-2 text-xs text-[var(--brand-muted)]">
                <Calendar className="w-4 h-4 text-[var(--brand-accent)] shrink-0" />
                <span>
                  {selectedSlot
                    ? 'Revise seus dados e confirme sua reserva.'
                    : 'Escolha um horário disponível ao lado para continuar.'}
                </span>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile Sticky Bottom CTA Bar (compact <= 15% viewport height) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#0A0A0C]/95 backdrop-blur-md px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-[var(--brand-muted)] truncate">
              {selectedSlot
                ? `${formatShortDatePT(selectedDate)} · ${selectedSlot}`
                : selectedService?.name || 'Selecione'}
            </div>
            <div className="font-mono-tabular text-base font-semibold text-[var(--brand-accent)]">
              {selectedService ? formatCurrencyBRL(selectedService.price) : 'R$ 0,00'}
            </div>
          </div>

          {!selectedSlot ? (
            <a
              href="#horarios"
              className="min-h-[44px] px-5 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center whitespace-nowrap shrink-0"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              Escolher Horário
            </a>
          ) : (
            <button
              type="submit"
              form="booking-form"
              disabled={submitting}
              className="min-h-[44px] px-5 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center whitespace-nowrap shrink-0 disabled:opacity-50"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              {submitting ? 'Confirmando...' : 'Confirmar Reserva'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
