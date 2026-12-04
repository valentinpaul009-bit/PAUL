import { LockKeyhole, Settings } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { BrandImage } from './components/BrandImage.tsx';
import { ClientAppointmentsView } from './components/ClientAppointmentsView.tsx';
import { ClientAuthPanel } from './components/ClientAuthModal.tsx';
import { PublicBookingView } from './components/PublicBookingView.tsx';
import { SuperAdminView } from './components/SuperAdminView.tsx';
import type { ClientProfile, PublicBootstrapResponse } from './types.ts';
import { getContrastTextColor, hexToRgba, withTenantQuery } from './utils/format.ts';

type ActiveRoute = 'booking' | 'my-appointments' | 'admin' | 'owner';

interface LocationState {
  tenantSlug: string;
  route: ActiveRoute;
}

function resolveLocationState(): LocationState {
  const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const lowerPath = rawPath.toLowerCase();
  const hash = window.location.hash.toLowerCase();

  if (lowerPath === '/dono' || hash === '#dono') {
    return { tenantSlug: '', route: 'owner' };
  }

  const tenantMatch = lowerPath.match(/^\/s\/([a-z0-9-]+)(?:\/(admin|meus-agendamentos))?$/);
  if (tenantMatch) {
    const slug = tenantMatch[1];
    const sub = tenantMatch[2];
    return {
      tenantSlug: slug,
      route: sub === 'admin' ? 'admin' : sub === 'meus-agendamentos' ? 'my-appointments' : 'booking',
    };
  }

  if (lowerPath === '/admin' || hash === '#admin') {
    return { tenantSlug: '', route: 'admin' };
  }
  if (lowerPath === '/meus-agendamentos' || hash === '#meus-agendamentos') {
    return { tenantSlug: '', route: 'my-appointments' };
  }

  const queryTenant = new URLSearchParams(window.location.search).get('studio') || '';
  return {
    tenantSlug: queryTenant.trim().toLowerCase(),
    route: 'booking',
  };
}

function buildTargetPath(tenantSlug: string, route: ActiveRoute, defaultSlug?: string): string {
  if (route === 'owner') return '/dono';
  const usePrefix = Boolean(tenantSlug && tenantSlug !== defaultSlug);
  const base = usePrefix ? `/s/${tenantSlug}` : '';
  if (route === 'admin') return `${base}/admin`;
  if (route === 'my-appointments') return `${base}/meus-agendamentos`;
  return base || '/';
}

export default function App() {
  const [loc, setLoc] = useState<LocationState>(() => resolveLocationState());
  const [bootstrap, setBootstrap] = useState<PublicBootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Auth tokens kept strictly in React memory and isolated per tenant
  const [adminTokensBySlug, setAdminTokensBySlug] = useState<Record<string, string>>({});
  const [clientSessionsBySlug, setClientSessionsBySlug] = useState<
    Record<string, { token: string; profile: ClientProfile }>
  >({});
  const [superAdminToken, setSuperAdminToken] = useState<string | null>(null);
  const [clientAuthModalOpen, setClientAuthModalOpen] = useState(false);

  const effectiveSlug = bootstrap?.tenantSlug || loc.tenantSlug;
  const adminToken = effectiveSlug ? adminTokensBySlug[effectiveSlug] || null : null;
  const clientSession = effectiveSlug ? clientSessionsBySlug[effectiveSlug] || null : null;

  const navigate = useCallback(
    (nextRoute: ActiveRoute, overrideSlug?: string) => {
      const targetSlug =
        overrideSlug !== undefined
          ? overrideSlug
          : nextRoute === 'owner'
            ? loc.tenantSlug
            : loc.tenantSlug || bootstrap?.tenantSlug || '';

      setLoc({ tenantSlug: targetSlug, route: nextRoute });
      const targetPath = buildTargetPath(
        targetSlug,
        nextRoute,
        overrideSlug !== undefined ? undefined : bootstrap?.tenantSlug
      );
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [loc.tenantSlug, bootstrap?.tenantSlug]
  );

  useEffect(() => {
    const onPopState = () => {
      setLoc(resolveLocationState());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(withTenantQuery('/api/public/bootstrap', loc.tenantSlug));
      const payload = (await res.json()) as PublicBootstrapResponse & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Estabelecimento não encontrado.');
      }
      setBootstrap(payload);
      setError('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar com o servidor.');
    } finally {
      setLoading(false);
    }
  }, [loc.tenantSlug]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Apply dynamic brand theme CSS variables + document title
  useEffect(() => {
    if (!bootstrap) return;
    const { brand } = bootstrap;
    const root = document.documentElement;
    root.style.setProperty('--brand-accent', brand.primaryColor);
    root.style.setProperty('--brand-accent-soft', hexToRgba(brand.primaryColor, 0.14));
    root.style.setProperty('--brand-bg', brand.backgroundColor);
    root.style.setProperty('--brand-surface', brand.surfaceColor);
    document.title =
      loc.route === 'owner'
        ? `Painel do Dono — ${brand.businessName}`
        : `${brand.businessName} — ${brand.subtitle}`;
  }, [bootstrap, loc.route]);

  const setTenantAdminToken = useCallback(
    (token: string | null) => {
      if (!effectiveSlug) return;
      setAdminTokensBySlug((prev) => {
        const next = { ...prev };
        if (token) next[effectiveSlug] = token;
        else delete next[effectiveSlug];
        return next;
      });
    },
    [effectiveSlug]
  );

  const handleClientAuthSuccess = useCallback(
    (token: string, profile: ClientProfile) => {
      if (!effectiveSlug) return;
      setClientSessionsBySlug((prev) => ({
        ...prev,
        [effectiveSlug]: { token, profile },
      }));
      setClientAuthModalOpen(false);
    },
    [effectiveSlug]
  );

  const handleClientLogout = useCallback(() => {
    if (!effectiveSlug) return;
    setClientSessionsBySlug((prev) => {
      const next = { ...prev };
      delete next[effectiveSlug];
      return next;
    });
  }, [effectiveSlug]);

  if (loading && !bootstrap) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-[#F4F1EA] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin mx-auto" />
          <p className="text-sm text-[#9E9A90]">Carregando agenda...</p>
        </div>
      </div>
    );
  }

  if (error && !bootstrap) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-[#F4F1EA] flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-red-500/30 bg-[#141418] p-6 text-center space-y-4">
          <p className="text-sm text-red-200">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={loadBootstrap}
              className="min-h-[44px] px-5 rounded-xl bg-[#D4AF37] text-[#0A0A0C] text-sm font-semibold cursor-pointer"
            >
              Tentar Novamente
            </button>
            <button
              type="button"
              onClick={() => navigate('booking', '')}
              className="min-h-[44px] px-5 rounded-xl border border-white/10 text-sm text-[#F4F1EA] cursor-pointer"
            >
              Ir para o Início
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!bootstrap) return null;

  const { brand } = bootstrap;
  const accentText = getContrastTextColor(brand.primaryColor);

  return (
    <div className="min-h-screen bg-[var(--brand-bg)] text-[var(--brand-text)] flex flex-col">
      {/* Top Bar Contract: Zone 1 (Brand) — Zone 2 (Client Links, Admin/Owner tabs ONLY when authenticated) — Zone 3 (1 Primary Action) */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[var(--brand-bg)]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate('booking')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg overflow-hidden border border-[var(--brand-accent)]/40 shrink-0">
              <BrandImage
                src={brand.logoUrl}
                alt={brand.businessName}
                className="w-full h-full object-cover"
              />
            </div>
            <span className="font-display text-xl font-semibold tracking-tight text-[var(--brand-text)] whitespace-nowrap shrink-0">
              {brand.businessName}
            </span>
          </button>

          {/* Zone 2: Single-Line Navigation Links */}
          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => navigate('booking')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                loc.route === 'booking'
                  ? 'border-[var(--brand-accent)] text-[var(--brand-text)]'
                  : 'border-transparent text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
              }`}
            >
              Agendar
            </button>
            <button
              type="button"
              onClick={() => navigate('my-appointments')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                loc.route === 'my-appointments'
                  ? 'border-[var(--brand-accent)] text-[var(--brand-text)]'
                  : 'border-transparent text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
              }`}
            >
              Meus Agendamentos
            </button>
            {adminToken && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  loc.route === 'admin'
                    ? 'border-[var(--brand-accent)] text-[var(--brand-text)]'
                    : 'border-transparent text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
                }`}
              >
                Painel Admin
              </button>
            )}
            {superAdminToken && (
              <button
                type="button"
                onClick={() => navigate('owner')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  loc.route === 'owner'
                    ? 'border-[var(--brand-accent)] text-[var(--brand-text)]'
                    : 'border-transparent text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
                }`}
              >
                Painel do Dono
              </button>
            )}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="hidden sm:flex items-center shrink-0">
            {clientSession ? (
              <button
                type="button"
                onClick={() => navigate('my-appointments')}
                className="min-h-[38px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                style={{ backgroundColor: brand.primaryColor, color: accentText }}
              >
                {clientSession.profile.name.split(' ')[0]}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setClientAuthModalOpen(true)}
                className="min-h-[38px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                style={{ backgroundColor: brand.primaryColor, color: accentText }}
              >
                Entrar
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1">
        {loc.route === 'booking' && (
          <PublicBookingView
            data={bootstrap}
            clientSession={clientSession}
            onOpenClientAuth={() => setClientAuthModalOpen(true)}
            onOpenMyAppointments={() => navigate('my-appointments')}
            onBooked={loadBootstrap}
          />
        )}

        {loc.route === 'my-appointments' && (
          <ClientAppointmentsView
            tenantSlug={effectiveSlug}
            brand={brand}
            clientSession={clientSession}
            onAuthSuccess={handleClientAuthSuccess}
            onLogout={handleClientLogout}
            onGoToBook={() => navigate('booking')}
          />
        )}

        {loc.route === 'admin' && (
          <AdminDashboardView
            tenantSlug={effectiveSlug}
            brand={brand}
            supportWhatsapp={bootstrap.supportWhatsapp}
            adminToken={adminToken}
            onAdminTokenChange={(token) => {
              setTenantAdminToken(token);
              if (!token) {
                navigate('booking');
              }
            }}
            onDataUpdated={loadBootstrap}
            onBackToPublic={() => navigate('booking')}
          />
        )}

        {loc.route === 'owner' && (
          <SuperAdminView
            brand={brand}
            superAdminToken={superAdminToken}
            onSuperAdminTokenChange={(token) => {
              setSuperAdminToken(token);
              if (!token) {
                navigate('booking');
              }
            }}
            onOpenTenant={(slug) => navigate('booking', slug)}
            onDataUpdated={loadBootstrap}
            onBackToPublic={() => navigate('booking')}
          />
        )}
      </div>

      {/* Quiet Footer with discreet Admin & Owner access links */}
      {loc.route !== 'admin' && loc.route !== 'owner' && (
        <footer className="border-t border-white/[0.06] py-6 px-4 sm:px-6 mb-16 lg:mb-0">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--brand-muted)]">
            <span>
              {brand.businessName} · {brand.address}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('admin')}
                aria-label="Gestão do Studio"
                title="Gestão do Studio"
                className="inline-flex items-center justify-center p-1.5 rounded-lg text-[var(--brand-muted)]/65 hover:text-[var(--brand-accent)] transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <button
                type="button"
                onClick={() => navigate('owner')}
                aria-label="Acesso do Dono"
                title="Acesso do Dono"
                className="inline-flex items-center justify-center p-1.5 rounded-lg text-[var(--brand-muted)]/65 hover:text-[var(--brand-accent)] transition-colors cursor-pointer"
              >
                <LockKeyhole className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Client Auth Modal */}
      {clientAuthModalOpen && (
        <ClientAuthPanel
          tenantSlug={effectiveSlug}
          primaryColor={brand.primaryColor}
          businessName={brand.businessName}
          onSuccess={handleClientAuthSuccess}
          onClose={() => setClientAuthModalOpen(false)}
        />
      )}
    </div>
  );
}
