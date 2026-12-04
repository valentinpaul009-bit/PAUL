import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  BrandConfig,
  BusinessMode,
  PlatformConfig,
  SubscriptionStatus,
  SuperAdminDashboardResponse,
  TenantSummary,
} from '../types.ts';
import {
  addDaysIso,
  buildBillingWhatsappUrl,
  formatCurrencyBRL,
  formatShortDatePT,
  formatWhatsappDisplay,
  formatWhatsappMask,
  getContrastTextColor,
  getLocalTodayDate,
} from '../utils/format.ts';

interface SuperAdminViewProps {
  brand: BrandConfig;
  superAdminToken: string | null;
  onSuperAdminTokenChange: (token: string | null) => void;
  onOpenTenant: (slug: string) => void;
  onDataUpdated: () => void;
  onBackToPublic: () => void;
}

type OwnerTab = 'clientes' | 'cobranca' | 'seguranca';

function slugifyClientInput(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

export function SuperAdminView({
  brand,
  superAdminToken,
  onSuperAdminTokenChange,
  onOpenTenant,
  onDataUpdated,
  onBackToPublic,
}: SuperAdminViewProps) {
  const [authStatus, setAuthStatus] = useState<{
    checked: boolean;
    setupRequired: boolean;
    envManaged: boolean;
  }>({ checked: false, setupRequired: false, envManaged: false });
  const [usernameInput, setUsernameInput] = useState('dono');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmNewPasswordInput, setConfirmNewPasswordInput] = useState('');
  const [justGeneratedRecoveryCode, setJustGeneratedRecoveryCode] = useState('');
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Owner Security Tab States
  const [secNewPassword, setSecNewPassword] = useState('');
  const [secConfirmPassword, setSecConfirmPassword] = useState('');
  const [savingSecPassword, setSavingSecPassword] = useState(false);
  const [secFeedback, setSecFeedback] = useState('');
  const [regeneratingCode, setRegeneratingCode] = useState(false);

  const [dashboard, setDashboard] = useState<SuperAdminDashboardResponse | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashError, setDashError] = useState('');
  const [activeTab, setActiveTab] = useState<OwnerTab>('clientes');

  // Filter & feedback states
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionStatus>('all');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [updatingTenantId, setUpdatingTenantId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create / Edit Tenant Modal
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<TenantSummary | null>(null);
  const [formBusinessName, setFormBusinessName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [formMode, setFormMode] = useState<BusinessMode>('beauty');
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formOwnerWhatsapp, setFormOwnerWhatsapp] = useState('');
  const [formMonthlyPrice, setFormMonthlyPrice] = useState('79.90');
  const [formBillingDay, setFormBillingDay] = useState('10');
  const [formNextDueDate, setFormNextDueDate] = useState('');
  const [formStatus, setFormStatus] = useState<SubscriptionStatus>('active');
  const [formNotes, setFormNotes] = useState('');
  const [formAdminUser, setFormAdminUser] = useState('');
  const [formAdminPass, setFormAdminPass] = useState('');
  const [savingTenant, setSavingTenant] = useState(false);

  // Platform Settings Form
  const [platformDraft, setPlatformDraft] = useState<PlatformConfig | null>(null);
  const [savingPlatform, setSavingPlatform] = useState(false);
  const [platformFeedback, setPlatformFeedback] = useState('');

  const accentText = getContrastTextColor(brand.primaryColor);

  const checkAuthStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (superAdminToken) headers.Authorization = `Bearer ${superAdminToken}`;
      const res = await fetch('/api/superadmin/auth/status', { headers });
      const body = (await res.json()) as {
        authenticated: boolean;
        setupRequired: boolean;
        envManaged: boolean;
      };
      setAuthStatus({
        checked: true,
        setupRequired: body.setupRequired,
        envManaged: body.envManaged,
      });
      if (!body.authenticated && superAdminToken) {
        onSuperAdminTokenChange(null);
      }
    } catch {
      setAuthStatus({ checked: true, setupRequired: false, envManaged: false });
    }
  }, [superAdminToken, onSuperAdminTokenChange]);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  const fetchDashboard = useCallback(async () => {
    if (!superAdminToken) return;
    setLoadingDash(true);
    setDashError('');
    try {
      const res = await fetch('/api/superadmin/dashboard', {
        headers: { Authorization: `Bearer ${superAdminToken}` },
      });
      const body = (await res.json()) as SuperAdminDashboardResponse & { error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          onSuperAdminTokenChange(null);
          return;
        }
        throw new Error(body.error || 'Erro ao carregar Painel do Dono.');
      }
      setDashboard(body);
      setPlatformDraft(body.platform);
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao carregar dados.');
    } finally {
      setLoadingDash(false);
    }
  }, [superAdminToken, onSuperAdminTokenChange]);

  useEffect(() => {
    if (superAdminToken) {
      fetchDashboard();
    }
  }, [superAdminToken, fetchDashboard]);

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (usernameInput.trim().length < 3) {
      setAuthError('O login deve ter pelo menos 3 caracteres.');
      return;
    }
    if (passwordInput.length < 6) {
      setAuthError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('As senhas não coincidem.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/superadmin/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      const body = (await res.json()) as {
        token?: string;
        recoveryCode?: string;
        error?: string;
      };
      if (!res.ok || !body.token) {
        throw new Error(body.error || 'Falha ao configurar acesso do dono.');
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      if (body.recoveryCode) {
        setJustGeneratedRecoveryCode(body.recoveryCode);
      }
      onSuperAdminTokenChange(body.token);
      setAuthStatus((prev) => ({ ...prev, setupRequired: false }));
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Erro na configuração.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/superadmin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      const body = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !body.token) {
        throw new Error(body.error || 'Login ou senha incorretos.');
      }
      setPasswordInput('');
      onSuperAdminTokenChange(body.token);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao entrar.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRecoverOwner = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (usernameInput.trim().length < 3) {
      setAuthError('Informe seu login de dono.');
      return;
    }
    if (!recoveryCodeInput.trim()) {
      setAuthError('Informe seu código de recuperação.');
      return;
    }
    if (newPasswordInput.length < 6) {
      setAuthError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPasswordInput !== confirmNewPasswordInput) {
      setAuthError('As novas senhas não coincidem.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/superadmin/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          recoveryCode: recoveryCodeInput.trim(),
          newPassword: newPasswordInput,
        }),
      });
      const body = (await res.json()) as {
        token?: string;
        recoveryCode?: string;
        error?: string;
      };
      if (!res.ok || !body.token) {
        throw new Error(body.error || 'Não foi possível redefinir sua senha.');
      }
      setRecoveryMode(false);
      setRecoveryCodeInput('');
      setNewPasswordInput('');
      setConfirmNewPasswordInput('');
      if (body.recoveryCode) {
        setJustGeneratedRecoveryCode(body.recoveryCode);
      }
      onSuperAdminTokenChange(body.token);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao recuperar acesso.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCopyRecoveryCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 2000);
    } catch {
      setCopiedRecovery(true);
    }
  };

  const handleChangeOwnerPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!superAdminToken) return;
    setSecFeedback('');
    setDashError('');
    if (secNewPassword.length < 6) {
      setDashError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (secNewPassword !== secConfirmPassword) {
      setDashError('As senhas digitadas não coincidem.');
      return;
    }
    setSavingSecPassword(true);
    try {
      const res = await fetch('/api/superadmin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superAdminToken}`,
        },
        body: JSON.stringify({ newPassword: secNewPassword }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao alterar senha.');
      setSecNewPassword('');
      setSecConfirmPassword('');
      setSecFeedback('Sua senha de dono foi alterada com sucesso.');
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setSavingSecPassword(false);
    }
  };

  const handleRegenerateRecoveryCode = async () => {
    if (!superAdminToken) return;
    setRegeneratingCode(true);
    setDashError('');
    setSecFeedback('');
    try {
      const res = await fetch('/api/superadmin/regenerate-recovery-code', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superAdminToken}` },
      });
      const body = (await res.json()) as { recoveryCode?: string; error?: string };
      if (!res.ok || !body.recoveryCode) {
        throw new Error(body.error || 'Erro ao gerar código de recuperação.');
      }
      setJustGeneratedRecoveryCode(body.recoveryCode);
      setSecFeedback('Novo código gerado. Anote e guarde em um lugar seguro!');
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao gerar código.');
    } finally {
      setRegeneratingCode(false);
    }
  };

  const metrics = useMemo(() => {
    const list = dashboard?.tenants || [];
    const activeCount = list.filter((t) => t.subscriptionStatus === 'active').length;
    const trialCount = list.filter((t) => t.subscriptionStatus === 'trial').length;
    const suspendedCount = list.filter((t) => t.subscriptionStatus === 'suspended').length;
    const monthlyRecurring = list
      .filter((t) => t.subscriptionStatus === 'active')
      .reduce((sum, t) => sum + t.monthlyPrice, 0);
    const totalAppointments = list.reduce((sum, t) => sum + t.appointmentsCount, 0);
    return {
      activeCount: activeCount + trialCount,
      monthlyRecurring,
      suspendedCount,
      totalAppointments,
    };
  }, [dashboard?.tenants]);

  const filteredTenants = useMemo(() => {
    const list = dashboard?.tenants || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((t) => {
      if (statusFilter !== 'all' && t.subscriptionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        t.businessName.toLowerCase().includes(q) ||
        t.ownerName.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q)
      );
    });
  }, [dashboard?.tenants, searchQuery, statusFilter]);

  const openCreateTenantModal = () => {
    const defaultPrice = dashboard?.platform.defaultMonthlyPrice ?? 79.9;
    setEditingTenant(null);
    setFormBusinessName('');
    setFormSlug('');
    setSlugTouched(false);
    setFormMode('beauty');
    setFormOwnerName('');
    setFormOwnerWhatsapp('');
    setFormMonthlyPrice(String(defaultPrice));
    setFormBillingDay('10');
    setFormNextDueDate(addDaysIso(getLocalTodayDate(), 30));
    setFormStatus('active');
    setFormNotes('');
    setFormAdminUser('');
    setFormAdminPass('');
    setTenantModalOpen(true);
  };

  const openEditTenantModal = (tenant: TenantSummary) => {
    setEditingTenant(tenant);
    setFormBusinessName(tenant.businessName);
    setFormSlug(tenant.slug);
    setSlugTouched(true);
    setFormMode(tenant.businessMode);
    setFormOwnerName(tenant.ownerName);
    setFormOwnerWhatsapp(formatWhatsappDisplay(tenant.ownerWhatsapp));
    setFormMonthlyPrice(String(tenant.monthlyPrice));
    setFormBillingDay(String(tenant.billingDay));
    setFormNextDueDate(tenant.nextDueDate);
    setFormStatus(tenant.subscriptionStatus);
    setFormNotes(tenant.notes);
    setFormAdminUser('');
    setFormAdminPass('');
    setTenantModalOpen(true);
  };

  const handleSaveTenant = async (e: FormEvent) => {
    e.preventDefault();
    if (!superAdminToken) return;
    setSavingTenant(true);
    setDashError('');
    try {
      const payload: Record<string, unknown> = {
        businessName: formBusinessName.trim(),
        businessMode: formMode,
        ownerName: formOwnerName.trim(),
        ownerWhatsapp: formOwnerWhatsapp.replace(/\D/g, ''),
        monthlyPrice: Number(formMonthlyPrice),
        billingDay: Number(formBillingDay),
        nextDueDate: formNextDueDate,
        subscriptionStatus: formStatus,
        notes: formNotes.trim(),
      };
      if (!editingTenant) {
        payload.slug = formSlug.trim() || slugifyClientInput(formBusinessName);
      }
      if (formAdminPass.trim()) {
        payload.adminUsername = formAdminUser.trim() || 'admin';
        payload.adminPassword = formAdminPass;
      }

      const url = editingTenant
        ? `/api/superadmin/tenants/${editingTenant.id}`
        : '/api/superadmin/tenants';
      const method = editingTenant ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superAdminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao salvar assinante.');

      setTenantModalOpen(false);
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    } finally {
      setSavingTenant(false);
    }
  };

  const handleQuickStatusToggle = async (tenant: TenantSummary) => {
    if (!superAdminToken) return;
    setUpdatingTenantId(tenant.id);
    setDashError('');
    const nextStatus: SubscriptionStatus =
      tenant.subscriptionStatus === 'suspended' ? 'active' : 'suspended';
    try {
      const res = await fetch(`/api/superadmin/tenants/${tenant.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superAdminToken}`,
        },
        body: JSON.stringify({ subscriptionStatus: nextStatus }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao atualizar assinatura.');
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao alterar status.');
    } finally {
      setUpdatingTenantId(null);
    }
  };

  const handleDeleteTenant = async (id: string) => {
    if (!superAdminToken) return;
    setDashError('');
    try {
      const res = await fetch(`/api/superadmin/tenants/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${superAdminToken}` },
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao excluir assinante.');
      setConfirmDeleteId(null);
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao excluir assinante.');
    }
  };

  const handleSavePlatform = async (e: FormEvent) => {
    e.preventDefault();
    if (!superAdminToken || !platformDraft) return;
    setSavingPlatform(true);
    setPlatformFeedback('');
    setDashError('');
    try {
      const res = await fetch('/api/superadmin/platform', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superAdminToken}`,
        },
        body: JSON.stringify(platformDraft),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao salvar configurações.');
      setPlatformFeedback('Configurações de cobrança e suporte salvas.');
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSavingPlatform(false);
    }
  };

  const handleCopyTenantUrl = async (slug: string) => {
    const fullUrl = `${window.location.origin}/s/${slug}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((cur) => (cur === slug ? null : cur)), 2000);
    } catch {
      setCopiedSlug(slug);
    }
  };

  // Auth Gate Screen
  if (!superAdminToken) {
    if (!authStatus.checked) {
      return (
        <main className="max-w-md mx-auto px-4 py-16">
          <div className="h-64 rounded-2xl border border-white/10 bg-[var(--brand-surface)] animate-pulse" />
        </main>
      );
    }

    return (
      <main className="max-w-md mx-auto px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 sm:p-8 shadow-2xl">
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center mb-5"
            style={{ backgroundColor: brand.primaryColor, color: accentText }}
          >
            {recoveryMode && !authStatus.setupRequired ? (
              <KeyRound className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>

          <p className="text-xs font-medium tracking-widest uppercase text-[var(--brand-accent)]">
            Área Exclusiva do Dono
          </p>
          <h1 className="font-display text-3xl font-semibold text-[var(--brand-text)] mt-1">
            {authStatus.setupRequired
              ? 'Criar Seu Acesso de Dono'
              : recoveryMode
                ? 'Recuperar Senha do Dono'
                : 'Painel do Dono'}
          </h1>
          <p className="text-sm text-[var(--brand-muted)] mt-1.5">
            {authStatus.setupRequired
              ? 'Primeiro acesso! Crie o login e a senha que só você vai usar para gerenciar seus assinantes.'
              : recoveryMode
                ? 'Informe o código de recuperação que você anotou (ou a chave de emergência) para definir uma nova senha.'
                : 'Entre para cadastrar novos clientes, gerar links dos studios e controlar mensalidades.'}
          </p>

          {recoveryMode && !authStatus.setupRequired ? (
            <form onSubmit={handleRecoverOwner} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="superadmin-recover-username"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Seu Login de Dono
                </label>
                <input
                  id="superadmin-recover-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={60}
                  placeholder="dono"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="superadmin-recover-code"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Código de Recuperação ou Chave de Emergência
                </label>
                <input
                  id="superadmin-recover-code"
                  type="text"
                  required
                  placeholder="REC-XXXX-XXXX-XXXX"
                  value={recoveryCodeInput}
                  onChange={(e) => setRecoveryCodeInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="superadmin-recover-pass"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Nova Senha (mínimo 6 caracteres)
                </label>
                <input
                  id="superadmin-recover-pass"
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="superadmin-recover-confirm"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Confirmar Nova Senha
                </label>
                <input
                  id="superadmin-recover-confirm"
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={confirmNewPasswordInput}
                  onChange={(e) => setConfirmNewPasswordInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              {authError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center transition-opacity disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: brand.primaryColor, color: accentText }}
              >
                {authLoading ? 'Validando...' : 'Redefinir Senha e Entrar'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(false);
                  setAuthError('');
                }}
                className="w-full min-h-[42px] rounded-xl text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] transition-colors cursor-pointer"
              >
                Voltar para o login
              </button>
            </form>
          ) : (
            <form
              onSubmit={authStatus.setupRequired ? handleSetup : handleLogin}
              className="mt-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="superadmin-username"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Seu Login de Dono
                </label>
                <input
                  id="superadmin-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={60}
                  placeholder="dono"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="superadmin-password"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  {authStatus.setupRequired ? 'Sua Senha (mínimo 6 caracteres)' : 'Senha'}
                </label>
                <input
                  id="superadmin-password"
                  type="password"
                  required
                  minLength={authStatus.setupRequired ? 6 : 1}
                  placeholder="••••••••"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              {authStatus.setupRequired && (
                <div>
                  <label
                    htmlFor="superadmin-password-confirm"
                    className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                  >
                    Confirmar Senha
                  </label>
                  <input
                    id="superadmin-password-confirm"
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center transition-opacity disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: brand.primaryColor, color: accentText }}
              >
                {authLoading
                  ? 'Validando...'
                  : authStatus.setupRequired
                    ? 'Salvar Meu Acesso e Entrar'
                    : 'Entrar no Painel do Dono'}
              </button>

              {!authStatus.setupRequired && !authStatus.envManaged && (
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(true);
                    setAuthError('');
                  }}
                  className="w-full min-h-[40px] rounded-xl text-xs font-medium text-[var(--brand-accent)] hover:underline transition-colors cursor-pointer"
                >
                  Esqueci minha senha
                </button>
              )}

              <button
                type="button"
                onClick={onBackToPublic}
                className="w-full min-h-[42px] rounded-xl text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] transition-colors cursor-pointer"
              >
                Voltar para o Site
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[var(--brand-accent)]">
            Painel do Dono · Controle de Assinaturas
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--brand-text)] mt-0.5">
            {dashboard?.platform.platformName || 'Gestão de Clientes'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToPublic}
            className="min-h-[42px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <span>Ver Site Principal</span>
          </button>
          <button
            type="button"
            onClick={() => onSuperAdminTokenChange(null)}
            className="min-h-[42px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav
        aria-label="Seções do painel do dono"
        className="mt-6 flex items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--brand-surface)] border border-white/10 overflow-x-auto w-fit max-w-full"
      >
        <button
          type="button"
          onClick={() => setActiveTab('clientes')}
          className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeTab === 'clientes'
              ? 'bg-[var(--brand-accent)] text-[#0A0A0C] font-semibold'
              : 'text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Meus Clientes</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('cobranca')}
          className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeTab === 'cobranca'
              ? 'bg-[var(--brand-accent)] text-[#0A0A0C] font-semibold'
              : 'text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Cobrança e Guia</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('seguranca')}
          className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeTab === 'seguranca'
              ? 'bg-[var(--brand-accent)] text-[#0A0A0C] font-semibold'
              : 'text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Minha Senha</span>
        </button>
      </nav>

      {justGeneratedRecoveryCode && (
        <div className="mt-6 rounded-2xl border border-[var(--brand-accent)]/40 bg-[var(--brand-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--brand-accent)]">
              Anote seu Código de Recuperação de Dono
            </p>
            <p className="text-xs text-[var(--brand-muted)]">
              Guarde este código em um lugar seguro (bloco de notas ou papel). Se você esquecer sua senha no futuro, basta clicar em Esqueci minha senha e digitar este código:
            </p>
            <p className="font-mono-tabular text-base sm:text-lg font-semibold text-[var(--brand-text)] pt-1">
              {justGeneratedRecoveryCode}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopyRecoveryCode(justGeneratedRecoveryCode)}
              className="min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              {copiedRecovery ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedRecovery ? 'Copiado!' : 'Copiar Código'}</span>
            </button>
            <button
              type="button"
              onClick={() => setJustGeneratedRecoveryCode('')}
              className="min-h-[40px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] whitespace-nowrap cursor-pointer"
            >
              Já anotei
            </button>
          </div>
        </div>
      )}

      {dashError && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {dashError}
        </div>
      )}

      {loadingDash && !dashboard ? (
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-2xl border border-white/5 bg-[var(--brand-surface)] animate-pulse"
            />
          ))}
        </div>
      ) : null}

      {/* TAB 1: SUBSCRIBER STUDIOS */}
      {activeTab === 'clientes' && dashboard && (
        <div className="mt-6 space-y-6">
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">Studios Ativos / Teste</p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--brand-text)] mt-2">
                {metrics.activeCount}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">Mensalidades Ativas</p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--brand-accent)] mt-2">
                {formatCurrencyBRL(metrics.monthlyRecurring)}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">Studios Bloqueados</p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-red-400 mt-2">
                {metrics.suspendedCount}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">Total de Agendamentos</p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-emerald-400 mt-2">
                {metrics.totalAppointments}
              </p>
            </div>
          </div>

          {/* Search, Filter & Add Client */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[var(--brand-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por nome do studio, dono ou link..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[var(--brand-surface)] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--brand-surface)] border border-white/10 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'active', label: 'Ativos' },
                    { id: 'trial', label: 'Teste' },
                    { id: 'suspended', label: 'Bloqueados' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStatusFilter(item.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                      statusFilter === item.id
                        ? 'bg-[var(--brand-accent)] text-[#0A0A0C] font-semibold'
                        : 'text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={openCreateTenantModal}
              className="min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              <Plus className="w-4 h-4" />
              <span>Novo Cliente</span>
            </button>
          </div>

          {/* Subscribers List */}
          {filteredTenants.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-8 text-center space-y-3">
              <p className="text-sm text-[var(--brand-muted)]">
                Nenhum cliente encontrado com esse filtro.
              </p>
              <button
                type="button"
                onClick={openCreateTenantModal}
                className="min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                style={{ backgroundColor: brand.primaryColor, color: accentText }}
              >
                <Plus className="w-4 h-4" />
                <span>Cadastrar Novo Cliente</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] divide-y divide-white/[0.07]">
              {filteredTenants.map((tenant) => {
                const isDefault = tenant.slug === dashboard.defaultTenantSlug;
                const isSuspended = tenant.subscriptionStatus === 'suspended';
                const billingUrl = buildBillingWhatsappUrl({
                  ownerWhatsapp: tenant.ownerWhatsapp,
                  ownerName: tenant.ownerName,
                  businessName: tenant.businessName,
                  monthlyPrice: tenant.monthlyPrice,
                  nextDueDate: tenant.nextDueDate,
                  pixKey: dashboard.platform.pixKey,
                });

                return (
                  <div
                    key={tenant.id}
                    className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-5"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        {tenant.subscriptionStatus === 'active' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ativo
                          </span>
                        ) : tenant.subscriptionStatus === 'trial' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--brand-accent)]">
                            <Clock className="w-3.5 h-3.5" />
                            Período de Teste
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-medium text-red-400">
                            <XCircle className="w-3.5 h-3.5" />
                            Bloqueado
                          </span>
                        )}

                        <span aria-hidden="true" className="text-white/20">
                          ·
                        </span>
                        <span className="font-mono-tabular text-[var(--brand-muted)]">
                          /s/{tenant.slug}
                        </span>
                        {isDefault && (
                          <>
                            <span aria-hidden="true" className="text-white/20">
                              ·
                            </span>
                            <span className="text-[var(--brand-accent)]">Site Principal</span>
                          </>
                        )}
                      </div>

                      <div className="text-lg font-semibold text-[var(--brand-text)]">
                        {tenant.businessName}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[var(--brand-muted)]">
                        <span>Responsável: {tenant.ownerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {formatWhatsappDisplay(tenant.ownerWhatsapp)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular font-semibold text-[var(--brand-accent)]">
                          {formatCurrencyBRL(tenant.monthlyPrice)}/mês
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular capitalize">
                          Vencimento: {formatShortDatePT(tenant.nextDueDate)}
                        </span>
                      </div>

                      {tenant.notes && (
                        <p className="text-xs text-[var(--brand-muted)]/80">{tenant.notes}</p>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyTenantUrl(tenant.slug)}
                        className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        {copiedSlug === tenant.slug ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Link Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copiar Link</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenTenant(tenant.slug)}
                        className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir Site</span>
                      </button>

                      <a
                        href={billingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                        <span>Cobrar</span>
                      </a>

                      <button
                        type="button"
                        disabled={updatingTenantId === tenant.id}
                        onClick={() => handleQuickStatusToggle(tenant)}
                        className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                          isSuspended
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                            : 'bg-red-500/10 border-red-500/25 text-red-300 hover:bg-red-500/20'
                        }`}
                      >
                        {isSuspended ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Liberar Acesso</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>Bloquear</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditTenantModal(tenant)}
                        aria-label={`Editar ${tenant.businessName}`}
                        className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      {!isDefault && (
                        confirmDeleteId === tenant.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteTenant(tenant.id)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-red-500/20 border border-red-500/40 text-xs font-semibold text-red-200 whitespace-nowrap cursor-pointer"
                          >
                            Confirmar Exclusão
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(tenant.id)}
                            aria-label={`Excluir ${tenant.businessName}`}
                            className="min-h-[40px] min-w-[40px] rounded-xl border border-red-500/25 text-red-300 hover:bg-red-500/10 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BILLING & BEGINNER GUIDE */}
      {activeTab === 'cobranca' && platformDraft && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSavePlatform} className="lg:col-span-7 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                Seus Dados de Cobrança e Suporte
              </h2>
              <p className="text-xs sm:text-sm text-[var(--brand-muted)]">
                Se um cliente for bloqueado por falta de pagamento, o sistema mostra seu WhatsApp e sua Chave Pix para ele regularizar com você.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-4">
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Nome da Sua Empresa / Sistema
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={platformDraft.platformName}
                  onChange={(e) =>
                    setPlatformDraft({ ...platformDraft, platformName: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Seu WhatsApp de Vendas e Suporte (com DDI 55 e DDD)
                </label>
                <input
                  type="tel"
                  required
                  maxLength={15}
                  value={platformDraft.supportWhatsapp}
                  onChange={(e) =>
                    setPlatformDraft({
                      ...platformDraft,
                      supportWhatsapp: e.target.value.replace(/\D/g, ''),
                    })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Sua Chave Pix para Receber Mensalidades (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="CPF, CNPJ, E-mail, Celular ou Chave Aleatória"
                  value={platformDraft.pixKey}
                  onChange={(e) =>
                    setPlatformDraft({ ...platformDraft, pixKey: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Valor Padrão da Mensalidade (R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={platformDraft.defaultMonthlyPrice}
                  onChange={(e) =>
                    setPlatformDraft({
                      ...platformDraft,
                      defaultMonthlyPrice: Number(e.target.value),
                    })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>

              {platformFeedback && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                  {platformFeedback}
                </div>
              )}

              <button
                type="submit"
                disabled={savingPlatform}
                className="min-h-[48px] px-6 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: brand.primaryColor, color: accentText }}
              >
                {savingPlatform ? 'Salvando...' : 'Salvar Configurações'}
              </button>
            </div>
          </form>

          {/* Beginner Guide */}
          <aside className="lg:col-span-5 rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[var(--brand-text)] pb-3 border-b border-white/10">
              Como Vender na Prática
            </h3>

            <div className="space-y-4 text-sm text-[var(--brand-muted)] leading-relaxed">
              <div>
                <p className="font-semibold text-[var(--brand-text)]">
                  01. Cadastre o cliente que comprou
                </p>
                <p className="text-xs mt-1">
                  Na aba Meus Clientes, clique em Novo Cliente, coloque o nome do studio, o WhatsApp da dona e o valor mensal combinado.
                </p>
              </div>
              <div className="pt-3 border-t border-white/[0.07]">
                <p className="font-semibold text-[var(--brand-text)]">
                  02. Envie o link pronto para o cliente
                </p>
                <p className="text-xs mt-1">
                  Clique em Copiar Link e envie para ela colocar no Instagram. Para ela gerenciar o próprio painel, basta adicionar <span className="font-mono-tabular text-[var(--brand-text)]">/admin</span> no final do link dela.
                </p>
              </div>
              <div className="pt-3 border-t border-white/[0.07]">
                <p className="font-semibold text-[var(--brand-text)]">
                  03. Controle mensal com 1 clique
                </p>
                <p className="text-xs mt-1">
                  Todo mês você envia a cobrança pelo botão Cobrar (abre direto no WhatsApp dela). Se não pagar, aperte Bloquear para travar a agenda na hora. Pagou o Pix? Aperte Liberar Acesso.
                </p>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 3: OWNER PASSWORD & RECOVERY */}
      {activeTab === 'seguranca' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <form
            onSubmit={handleChangeOwnerPassword}
            className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                Alterar Senha do Dono
              </h2>
              <p className="text-xs sm:text-sm text-[var(--brand-muted)] mt-1">
                Defina uma nova senha de acesso sempre que desejar.
              </p>
            </div>

            {authStatus.envManaged ? (
              <p className="text-xs text-[var(--brand-muted)]">
                A senha de dono está controlada pelas configurações do servidor.
              </p>
            ) : (
              <>
                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                    Nova senha (mínimo 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    placeholder="••••••••"
                    value={secNewPassword}
                    onChange={(e) => setSecNewPassword(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                    Confirmar nova senha
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    placeholder="••••••••"
                    value={secConfirmPassword}
                    onChange={(e) => setSecConfirmPassword(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingSecPassword}
                  className="min-h-[46px] px-6 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: brand.primaryColor, color: accentText }}
                >
                  {savingSecPassword ? 'Salvando...' : 'Atualizar Senha'}
                </button>
              </>
            )}

            {secFeedback && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                {secFeedback}
              </div>
            )}
          </form>

          <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                Código de Recuperação
              </h2>
              <p className="text-xs sm:text-sm text-[var(--brand-muted)] mt-1">
                Gere um código para nunca ficar trancado fora do Painel do Dono caso esqueça sua senha. Se um cliente seu esquecer a senha do studio dele, você também pode criar uma nova senha para ele na aba Meus Clientes clicando em Editar.
              </p>
            </div>

            {!authStatus.envManaged && (
              <button
                type="button"
                disabled={regeneratingCode}
                onClick={handleRegenerateRecoveryCode}
                className="min-h-[46px] px-5 rounded-xl border border-white/15 text-xs sm:text-sm font-semibold text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4 text-[var(--brand-accent)]" />
                <span>
                  {regeneratingCode ? 'Gerando...' : 'Gerar Novo Código de Recuperação'}
                </span>
              </button>
            )}

            {justGeneratedRecoveryCode && (
              <div className="rounded-xl border border-[var(--brand-accent)]/40 bg-[#0A0A0C] p-4 space-y-2">
                <p className="text-xs text-[var(--brand-muted)]">
                  Seu código ativo (guarde em segurança; cada código vale uma vez e o anterior é substituído):
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-tabular text-base font-semibold text-[var(--brand-text)]">
                    {justGeneratedRecoveryCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyRecoveryCode(justGeneratedRecoveryCode)}
                    className="min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ backgroundColor: brand.primaryColor, color: accentText }}
                  >
                    {copiedRecovery ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedRecovery ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE / EDIT TENANT MODAL */}
      {tenantModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveTenant}
            className="w-full max-w-xl rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 space-y-4 shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                {editingTenant ? 'Editar Assinante' : 'Cadastrar Novo Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setTenantModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-white/10 flex items-center justify-center text-[var(--brand-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  Nome do Studio / Empresa
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  placeholder="Ex.: Studio Beleza Viva"
                  value={formBusinessName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormBusinessName(val);
                    if (!editingTenant && !slugTouched) {
                      setFormSlug(slugifyClientInput(val));
                    }
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              {!editingTenant && (
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[var(--brand-muted)] mb-1">
                    Link Exclusivo do Cliente (endereço na URL)
                  </label>
                  <div className="flex items-center rounded-xl bg-[#0A0A0C] border border-white/10 px-3.5 min-h-[44px]">
                    <span className="text-xs font-mono-tabular text-[var(--brand-muted)] shrink-0">
                      /s/
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={50}
                      placeholder="studio-beleza-viva"
                      value={formSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setFormSlug(slugifyClientInput(e.target.value));
                      }}
                      className="w-full bg-transparent pl-1 text-sm font-mono-tabular text-[var(--brand-text)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  Nome do Responsável
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  placeholder="Ex.: Ana Paula"
                  value={formOwnerName}
                  onChange={(e) => setFormOwnerName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  WhatsApp do Responsável
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={16}
                  placeholder="(11) 99999-8888"
                  value={formOwnerWhatsapp}
                  onChange={(e) => setFormOwnerWhatsapp(formatWhatsappMask(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  Segmento Inicial
                </label>
                <select
                  value={formMode}
                  onChange={(e) => setFormMode(e.target.value as BusinessMode)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                >
                  <option value="beauty">Studio de Beleza</option>
                  <option value="barbershop">Barbearia</option>
                  <option value="both">Studio & Barbearia</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  Status da Assinatura
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as SubscriptionStatus)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                >
                  <option value="active">Ativo (Liberado)</option>
                  <option value="trial">Período de Teste</option>
                  <option value="suspended">Bloqueado (Inadimplente)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  Mensalidade (R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={formMonthlyPrice}
                  onChange={(e) => setFormMonthlyPrice(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  Próximo Vencimento
                </label>
                <input
                  type="date"
                  required
                  value={formNextDueDate}
                  onChange={(e) => setFormNextDueDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>

              <div className="sm:col-span-2 pt-2 border-t border-white/10">
                <p className="text-xs font-medium text-[var(--brand-text)] mb-1">
                  {editingTenant
                    ? 'Redefinir Acesso Admin do Cliente (opcional)'
                    : 'Login e Senha do Cliente no Painel (opcional)'}
                </p>
                <p className="text-[11px] text-[var(--brand-muted)] mb-2">
                  Se deixar em branco, o próprio cliente cria o login e a senha dele na primeira vez que abrir /s/{formSlug || 'link'}/admin.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    maxLength={60}
                    placeholder="Login (ex.: ana)"
                    value={formAdminUser}
                    onChange={(e) => setFormAdminUser(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[var(--brand-text)]"
                  />
                  <input
                    type="password"
                    maxLength={128}
                    placeholder="Senha (mín. 6 caracteres)"
                    value={formAdminPass}
                    onChange={(e) => setFormAdminPass(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[var(--brand-text)]"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--brand-muted)] mb-1">
                  Observações internas (só você vê)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  placeholder="Ex.: Pagou 1º mês no Pix dia 04"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[var(--brand-text)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTenantModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingTenant}
                className="min-h-[44px] px-5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: brand.primaryColor, color: accentText }}
              >
                {savingTenant ? 'Salvando...' : editingTenant ? 'Salvar Alterações' : 'Criar Cliente'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
