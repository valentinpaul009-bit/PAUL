import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  Palette,
  Plus,
  Scissors,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  AdminDashboardResponse,
  AppointmentStatus,
  BrandConfig,
  BusinessMode,
  BusinessSegment,
  ProfessionalItem,
  ScheduleConfig,
  ServiceItem,
} from '../types.ts';
import {
  formatCurrencyBRL,
  formatShortDatePT,
  formatWhatsappDisplay,
  getContrastTextColor,
  getLocalTodayDate,
  withTenantQuery,
} from '../utils/format.ts';
import { BrandImage } from './BrandImage.tsx';

const BEAUTY_HERO_URL = '/src/assets/images/hero_beauty_studio_luxury_1796411119991.jpg';
const BARBERSHOP_HERO_URL = '/src/assets/images/hero_barbershop_luxury_1796408123657.jpg';
const BUILTIN_SUBTITLES = new Set([
  'Studio de Beleza',
  'Barbearia',
  'Barbearia & Studio de Beleza',
]);
const BUILTIN_HEROES = new Set([BEAUTY_HERO_URL, BARBERSHOP_HERO_URL]);

interface AdminDashboardViewProps {
  tenantSlug: string;
  brand: BrandConfig;
  supportWhatsapp?: string;
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  onDataUpdated: () => void;
  onBackToPublic?: () => void;
}

type AdminTab = 'agenda' | 'servicos' | 'profissionais' | 'horarios' | 'personalizar' | 'seguranca';

const WEEKDAY_BUTTONS = [
  { day: 0, label: 'Dom' },
  { day: 1, label: 'Seg' },
  { day: 2, label: 'Ter' },
  { day: 3, label: 'Qua' },
  { day: 4, label: 'Qui' },
  { day: 5, label: 'Sex' },
  { day: 6, label: 'Sáb' },
];

const THEME_PRESETS = [
  {
    name: 'Ouro Clássico',
    primaryColor: '#D4AF37',
    backgroundColor: '#0A0A0C',
    surfaceColor: '#141418',
  },
  {
    name: 'Bronze Rosé',
    primaryColor: '#D49A79',
    backgroundColor: '#0B090A',
    surfaceColor: '#161214',
  },
  {
    name: 'Prata Platina',
    primaryColor: '#CBD5E1',
    backgroundColor: '#090A0D',
    surfaceColor: '#13151B',
  },
  {
    name: 'Âmbar Imperial',
    primaryColor: '#E59F3C',
    backgroundColor: '#0A0908',
    surfaceColor: '#161411',
  },
];

async function resizeImageFileToDataUrl(file: File, maxDim = 800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Erro ao processar imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function AdminDashboardView({
  tenantSlug,
  brand,
  supportWhatsapp,
  adminToken,
  onAdminTokenChange,
  onDataUpdated,
  onBackToPublic,
}: AdminDashboardViewProps) {
  const [authStatus, setAuthStatus] = useState<{
    checked: boolean;
    setupRequired: boolean;
    envManaged: boolean;
  }>({ checked: false, setupRequired: false, envManaged: false });
  const [usernameInput, setUsernameInput] = useState('admin');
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

  // Security Tab States
  const [secNewPassword, setSecNewPassword] = useState('');
  const [secConfirmPassword, setSecConfirmPassword] = useState('');
  const [savingSecPassword, setSavingSecPassword] = useState(false);
  const [secFeedback, setSecFeedback] = useState('');
  const [regeneratingCode, setRegeneratingCode] = useState(false);

  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashError, setDashError] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('agenda');

  // Agenda Filters
  const [filterDate, setFilterDate] = useState<string>(getLocalTodayDate());
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [updatingAptId, setUpdatingAptId] = useState<string | null>(null);

  // Service Form State
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [serviceFormOpen, setServiceFormOpen] = useState(false);
  const [srvName, setSrvName] = useState('');
  const [srvCategory, setSrvCategory] = useState('Cabelos');
  const [srvSegment, setSrvSegment] = useState<BusinessSegment>('beauty');
  const [srvPrice, setSrvPrice] = useState('80');
  const [srvDuration, setSrvDuration] = useState('45');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvImageUrl, setSrvImageUrl] = useState('');
  const [srvActive, setSrvActive] = useState(true);
  const [savingService, setSavingService] = useState(false);

  // Professional Form State
  const [editingPro, setEditingPro] = useState<ProfessionalItem | null>(null);
  const [proFormOpen, setProFormOpen] = useState(false);
  const [proName, setProName] = useState('');
  const [proRole, setProRole] = useState('');
  const [proSegment, setProSegment] = useState<BusinessSegment | 'both'>('beauty');
  const [proAvatar, setProAvatar] = useState('');
  const [proActive, setProActive] = useState(true);
  const [savingPro, setSavingPro] = useState(false);

  // Schedule Form State
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleConfig | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleFeedback, setScheduleFeedback] = useState('');

  // Brand Form State
  const [brandDraft, setBrandDraft] = useState<BrandConfig | null>(null);
  const [savingBrand, setSavingBrand] = useState(false);
  const [brandFeedback, setBrandFeedback] = useState('');

  const accentText = getContrastTextColor(brand.primaryColor);

  const checkAuthStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
      const res = await fetch(withTenantQuery('/api/auth/status', tenantSlug), { headers });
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
      if (!body.authenticated && adminToken) {
        onAdminTokenChange(null);
      }
    } catch {
      setAuthStatus({ checked: true, setupRequired: false, envManaged: false });
    }
  }, [adminToken, onAdminTokenChange, tenantSlug]);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  const fetchDashboard = useCallback(async () => {
    if (!adminToken) return;
    setLoadingDash(true);
    setDashError('');
    try {
      const res = await fetch(withTenantQuery('/api/admin/dashboard', tenantSlug), {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const body = (await res.json()) as AdminDashboardResponse & { error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          onAdminTokenChange(null);
          return;
        }
        throw new Error(body.error || 'Erro ao carregar painel.');
      }
      setDashboard(body);
      setScheduleDraft(body.schedule);
      setBrandDraft(body.brand);
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao carregar dados.');
    } finally {
      setLoadingDash(false);
    }
  }, [adminToken, onAdminTokenChange, tenantSlug]);

  useEffect(() => {
    if (adminToken) {
      fetchDashboard();
    }
  }, [adminToken, fetchDashboard]);

  const handleSetupAdmin = async (e: FormEvent) => {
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
      const res = await fetch(withTenantQuery('/api/auth/setup', tenantSlug), {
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
        throw new Error(body.error || 'Falha ao configurar acesso.');
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      if (body.recoveryCode) {
        setJustGeneratedRecoveryCode(body.recoveryCode);
      }
      onAdminTokenChange(body.token);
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
      const res = await fetch(withTenantQuery('/api/auth/login', tenantSlug), {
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
      onAdminTokenChange(body.token);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Erro no login.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRecoverAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (usernameInput.trim().length < 3) {
      setAuthError('Informe seu login de administrador.');
      return;
    }
    if (!recoveryCodeInput.trim()) {
      setAuthError('Informe o código de recuperação.');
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
      const res = await fetch(withTenantQuery('/api/auth/recover', tenantSlug), {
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
        throw new Error(body.error || 'Não foi possível redefinir a senha.');
      }
      setRecoveryMode(false);
      setRecoveryCodeInput('');
      setNewPasswordInput('');
      setConfirmNewPasswordInput('');
      if (body.recoveryCode) {
        setJustGeneratedRecoveryCode(body.recoveryCode);
      }
      onAdminTokenChange(body.token);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Erro na recuperação.');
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

  const handleChangeAdminPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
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
      const res = await fetch(withTenantQuery('/api/admin/change-password', tenantSlug), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ newPassword: secNewPassword }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao alterar senha.');
      setSecNewPassword('');
      setSecConfirmPassword('');
      setSecFeedback('Senha alterada com sucesso.');
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setSavingSecPassword(false);
    }
  };

  const handleRegenerateRecoveryCode = async () => {
    if (!adminToken) return;
    setRegeneratingCode(true);
    setDashError('');
    setSecFeedback('');
    try {
      const res = await fetch(
        withTenantQuery('/api/admin/regenerate-recovery-code', tenantSlug),
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      const body = (await res.json()) as { recoveryCode?: string; error?: string };
      if (!res.ok || !body.recoveryCode) {
        throw new Error(body.error || 'Erro ao gerar código de recuperação.');
      }
      setJustGeneratedRecoveryCode(body.recoveryCode);
      setSecFeedback('Novo código de recuperação gerado. Anote em um lugar seguro!');
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao gerar código.');
    } finally {
      setRegeneratingCode(false);
    }
  };

  // Daily summary metrics for selected date (or today if showing all)
  const summaryDate = filterDate || getLocalTodayDate();
  const dayStats = useMemo(() => {
    const list = dashboard?.appointments || [];
    const dayAppointments = list.filter((a) => a.date === summaryDate);
    const activeDay = dayAppointments.filter((a) => a.status !== 'cancelled');
    const pendingCount = activeDay.filter((a) => a.status === 'pending').length;
    const completedCount = activeDay.filter((a) => a.status === 'completed').length;
    const expectedRevenue = activeDay.reduce((sum, item) => sum + item.servicePrice, 0);
    return {
      totalActive: activeDay.length,
      pendingCount,
      completedCount,
      expectedRevenue,
    };
  }, [dashboard?.appointments, summaryDate]);

  const filteredAppointments = useMemo(() => {
    const list = dashboard?.appointments || [];
    return list.filter((apt) => {
      if (!showAllDates && filterDate && apt.date !== filterDate) return false;
      if (statusFilter !== 'all' && apt.status !== statusFilter) return false;
      return true;
    });
  }, [dashboard?.appointments, showAllDates, filterDate, statusFilter]);

  const handleAppointmentStatus = async (id: string, status: AppointmentStatus) => {
    if (!adminToken) return;
    setUpdatingAptId(id);
    setDashError('');
    try {
      const res = await fetch(withTenantQuery(`/api/admin/appointments/${id}`, tenantSlug), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao atualizar status.');
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao atualizar agendamento.');
    } finally {
      setUpdatingAptId(null);
    }
  };

  // Services handlers
  const openServiceModal = (service?: ServiceItem) => {
    const activeMode = dashboard?.brand.businessMode || brand.businessMode || 'beauty';
    if (service) {
      setEditingService(service);
      setSrvName(service.name);
      setSrvCategory(service.category);
      setSrvSegment(service.segment || 'beauty');
      setSrvPrice(String(service.price));
      setSrvDuration(String(service.durationMinutes));
      setSrvDesc(service.description);
      setSrvImageUrl(service.imageUrl || '');
      setSrvActive(service.active);
    } else {
      const defaultSegment: BusinessSegment = activeMode === 'barbershop' ? 'barbershop' : 'beauty';
      setEditingService(null);
      setSrvName('');
      setSrvCategory(defaultSegment === 'barbershop' ? 'Barbearia' : 'Cabelos');
      setSrvSegment(defaultSegment);
      setSrvPrice('90');
      setSrvDuration('45');
      setSrvDesc('');
      setSrvImageUrl('');
      setSrvActive(true);
    }
    setServiceFormOpen(true);
  };

  const handleServiceImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 800);
      setSrvImageUrl(dataUrl);
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao carregar imagem do serviço.');
    }
  };

  const handleSaveService = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingService(true);
    setDashError('');
    try {
      const url = withTenantQuery(
        editingService ? `/api/admin/services/${editingService.id}` : '/api/admin/services',
        tenantSlug
      );
      const method = editingService ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: srvName,
          category: srvCategory,
          segment: srvSegment,
          description: srvDesc,
          imageUrl: srvImageUrl,
          price: Number(srvPrice),
          durationMinutes: Number(srvDuration),
          active: srvActive,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao salvar serviço.');
      setServiceFormOpen(false);
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao salvar serviço.');
    } finally {
      setSavingService(false);
    }
  };

  const handleDeleteService = async (id: string) => {
    if (!adminToken) return;
    setDashError('');
    try {
      const res = await fetch(withTenantQuery(`/api/admin/services/${id}`, tenantSlug), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Erro ao excluir serviço.');
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao excluir serviço.');
    }
  };

  // Professionals handlers
  const openProModal = (pro?: ProfessionalItem) => {
    const activeMode = dashboard?.brand.businessMode || brand.businessMode || 'beauty';
    if (pro) {
      setEditingPro(pro);
      setProName(pro.name);
      setProRole(pro.role);
      setProSegment(pro.segment || 'beauty');
      setProAvatar(pro.avatarUrl);
      setProActive(pro.active);
    } else {
      const defaultSegment: BusinessSegment = activeMode === 'barbershop' ? 'barbershop' : 'beauty';
      setEditingPro(null);
      setProName('');
      setProRole(defaultSegment === 'barbershop' ? 'Barbeiro & Visagista' : 'Especialista em Beleza');
      setProSegment(defaultSegment);
      setProAvatar('');
      setProActive(true);
    }
    setProFormOpen(true);
  };

  const handleProPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 600);
      setProAvatar(dataUrl);
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao carregar foto.');
    }
  };

  const handleSavePro = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingPro(true);
    setDashError('');
    try {
      const url = withTenantQuery(
        editingPro
          ? `/api/admin/professionals/${editingPro.id}`
          : '/api/admin/professionals',
        tenantSlug
      );
      const method = editingPro ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: proName,
          role: proRole,
          segment: proSegment,
          avatarUrl: proAvatar,
          active: proActive,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao salvar profissional.');
      setProFormOpen(false);
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao salvar profissional.');
    } finally {
      setSavingPro(false);
    }
  };

  const handleDeletePro = async (id: string) => {
    if (!adminToken) return;
    setDashError('');
    try {
      const res = await fetch(withTenantQuery(`/api/admin/professionals/${id}`, tenantSlug), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Erro ao excluir profissional.');
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao excluir profissional.');
    }
  };

  // Schedule save
  const handleSaveSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !scheduleDraft) return;
    setSavingSchedule(true);
    setScheduleFeedback('');
    setDashError('');
    try {
      const res = await fetch(withTenantQuery('/api/admin/schedule', tenantSlug), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(scheduleDraft),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao salvar horários.');
      setScheduleFeedback('Horários de funcionamento atualizados.');
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao salvar horários.');
    } finally {
      setSavingSchedule(false);
    }
  };

  // Brand save
  const handleBrandImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    field: 'logoUrl' | 'heroImageUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !brandDraft) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, field === 'logoUrl' ? 500 : 1200);
      setBrandDraft({ ...brandDraft, [field]: dataUrl });
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao processar imagem.');
    }
  };

  const handleSaveBrand = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !brandDraft) return;
    setSavingBrand(true);
    setBrandFeedback('');
    setDashError('');
    try {
      const res = await fetch(withTenantQuery('/api/admin/brand', tenantSlug), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(brandDraft),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Erro ao salvar personalização.');
      setBrandFeedback('Identidade visual atualizada com sucesso.');
      await fetchDashboard();
      onDataUpdated();
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Erro ao salvar personalização.');
    } finally {
      setSavingBrand(false);
    }
  };

  // Auth Gate Screen
  if (!adminToken) {
    if (!authStatus.checked) {
      return (
        <main className="max-w-md mx-auto px-4 py-16">
          <div className="h-64 rounded-2xl border border-white/10 bg-[var(--brand-surface)] animate-pulse" />
        </main>
      );
    }

    const effectiveSupportWa = (supportWhatsapp || '').replace(/\D/g, '');
    const resetSupportUrl = effectiveSupportWa
      ? `https://wa.me/${effectiveSupportWa.startsWith('55') ? effectiveSupportWa : `55${effectiveSupportWa}`}?text=${encodeURIComponent(`Olá! Esqueci a senha do painel administrativo de ${brand.businessName} (link: ${tenantSlug}). Pode me ajudar a redefinir?`)}`
      : '';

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
            Painel Administrativo
          </p>
          <h1 className="font-display text-3xl font-semibold text-[var(--brand-text)] mt-1">
            {authStatus.setupRequired
              ? 'Configurar Acesso Admin'
              : recoveryMode
                ? 'Recuperar Minha Senha'
                : 'Acesso Restrito'}
          </h1>
          <p className="text-sm text-[var(--brand-muted)] mt-1.5">
            {authStatus.setupRequired
              ? 'Primeiro acesso detectado. Defina seu login e senha de administrador.'
              : recoveryMode
                ? 'Use o código de recuperação que você anotou para criar uma nova senha agora.'
                : 'Informe seu login e senha de administrador para acessar o painel.'}
          </p>

          {recoveryMode && !authStatus.setupRequired ? (
            <form onSubmit={handleRecoverAdmin} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-recover-username"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Login do Administrador
                </label>
                <input
                  id="admin-recover-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={60}
                  placeholder="admin"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-recover-code"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Código de Recuperação
                </label>
                <input
                  id="admin-recover-code"
                  type="text"
                  required
                  placeholder="REC-XXXX-XXXX-XXXX"
                  value={recoveryCodeInput}
                  onChange={(e) => setRecoveryCodeInput(e.target.value.toUpperCase())}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular uppercase text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-recover-pass"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Nova senha (mínimo 6 caracteres)
                </label>
                <input
                  id="admin-recover-pass"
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
                  htmlFor="admin-recover-confirm"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Confirmar nova senha
                </label>
                <input
                  id="admin-recover-confirm"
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

              {resetSupportUrl && (
                <div className="pt-3 border-t border-white/10 space-y-2 text-center">
                  <p className="text-xs text-[var(--brand-muted)]">
                    Perdeu também o código de recuperação?
                  </p>
                  <a
                    href={resetSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 inline-flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4 text-[var(--brand-accent)]" />
                    <span>Pedir Nova Senha ao Suporte</span>
                  </a>
                </div>
              )}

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
              onSubmit={authStatus.setupRequired ? handleSetupAdmin : handleLogin}
              className="mt-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="admin-username"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  Login do Administrador
                </label>
                <input
                  id="admin-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={60}
                  placeholder="admin"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                >
                  {authStatus.setupRequired ? 'Nova senha (mínimo 6 caracteres)' : 'Senha'}
                </label>
                <input
                  id="admin-password"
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
                    htmlFor="admin-password-confirm"
                    className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
                  >
                    Confirmar senha
                  </label>
                  <input
                    id="admin-password-confirm"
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
                    ? 'Salvar Credenciais e Entrar'
                    : 'Entrar no Painel'}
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

              {onBackToPublic && (
                <button
                  type="button"
                  onClick={onBackToPublic}
                  className="w-full min-h-[42px] rounded-xl text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] transition-colors cursor-pointer"
                >
                  Voltar para Agendamento
                </button>
              )}
            </form>
          )}
        </div>
      </main>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Calendar }> = [
    { id: 'agenda', label: 'Agenda', icon: Calendar },
    { id: 'servicos', label: 'Serviços', icon: Scissors },
    { id: 'profissionais', label: 'Equipe', icon: Users },
    { id: 'horarios', label: 'Horários', icon: Clock },
    { id: 'personalizar', label: 'Personalizar', icon: Palette },
    { id: 'seguranca', label: 'Segurança', icon: ShieldCheck },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-20">
      {/* Top Admin Header & Logout */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[var(--brand-accent)]">
            Painel Administrativo
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--brand-text)] mt-0.5">
            {brand.businessName}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onAdminTokenChange(null)}
          className="min-h-[42px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] inline-flex items-center gap-2 self-start sm:self-auto whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Encerrar Sessão</span>
        </button>
      </div>

      {/* Navigation Tabs */}
      <nav
        aria-label="Seções administrativas"
        className="mt-6 flex items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--brand-surface)] border border-white/10 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--brand-accent)] text-[#0A0A0C] font-semibold'
                  : 'text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {justGeneratedRecoveryCode && (
        <div className="mt-6 rounded-2xl border border-[var(--brand-accent)]/40 bg-[var(--brand-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--brand-accent)]">
              Anote seu Código de Recuperação de Emergência
            </p>
            <p className="text-xs text-[var(--brand-muted)]">
              Guarde este código em um lugar seguro. Se você esquecer sua senha no futuro, ele permite criar uma nova senha na hora (cada código funciona uma vez):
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

      {dashboard?.subscriptionStatus === 'suspended' && (
        <div className="mt-6 rounded-2xl border border-red-500/35 bg-red-500/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-red-200">
              Assinatura Suspensa — Agendamento Público Pausado
            </p>
            <p className="text-xs text-red-200/80">
              Regularize a mensalidade de {formatCurrencyBRL(dashboard.monthlyPrice)} para reativar seu link de agendamentos.
              {dashboard.pixKey ? ` Chave Pix: ${dashboard.pixKey}` : ''}
            </p>
          </div>
          {dashboard.supportWhatsapp && (
            <a
              href={`https://wa.me/${dashboard.supportWhatsapp.startsWith('55') ? dashboard.supportWhatsapp : `55${dashboard.supportWhatsapp}`}?text=${encodeURIComponent(`Olá! Gostaria de regularizar a assinatura do ${brand.businessName}.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 rounded-xl bg-red-500/20 border border-red-400/40 text-xs font-semibold text-red-100 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Regularizar no WhatsApp</span>
            </a>
          )}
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

      {/* TAB 1: AGENDA & DAILY SUMMARY */}
      {activeTab === 'agenda' && dashboard && (
        <div className="mt-6 space-y-6">
          {/* 4-Column KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">
                Agendamentos ({formatShortDatePT(summaryDate)})
              </p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--brand-text)] mt-2">
                {dayStats.totalActive}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">Faturamento Previsto</p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--brand-accent)] mt-2">
                {formatCurrencyBRL(dayStats.expectedRevenue)}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">Pendentes no Dia</p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--brand-text)] mt-2">
                {dayStats.pendingCount}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4 sm:p-5">
              <p className="text-xs text-[var(--brand-muted)]">Concluídos no Dia</p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-emerald-400 mt-2">
                {dayStats.completedCount}
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                aria-label="Filtrar por data"
                value={filterDate}
                onChange={(e) => {
                  setFilterDate(e.target.value);
                  setShowAllDates(false);
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--brand-surface)] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
              />
              <button
                type="button"
                onClick={() => setShowAllDates((prev) => !prev)}
                className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-medium whitespace-nowrap cursor-pointer ${
                  showAllDates
                    ? 'bg-[var(--brand-accent)] text-[#0A0A0C] border-[var(--brand-accent)] font-semibold'
                    : 'bg-[var(--brand-surface)] border-white/10 text-[var(--brand-muted)] hover:text-[var(--brand-text)]'
                }`}
              >
                {showAllDates ? 'Mostrando Todos os Dias' : 'Ver Todos os Dias'}
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--brand-surface)] border border-white/10 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'pending', label: 'Pendentes' },
                  { id: 'completed', label: 'Concluídos' },
                  { id: 'cancelled', label: 'Cancelados' },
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

          {/* Appointments List */}
          {filteredAppointments.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-8 text-center text-sm text-[var(--brand-muted)]">
              Nenhum agendamento encontrado para este filtro.
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] divide-y divide-white/[0.07]">
              {filteredAppointments.map((apt) => (
                <div
                  key={apt.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <span className="font-mono-tabular font-semibold text-[var(--brand-muted)]">
                        {apt.code}
                      </span>
                      <span aria-hidden="true" className="text-white/20">
                        ·
                      </span>
                      {apt.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Concluído
                        </span>
                      ) : apt.status === 'cancelled' ? (
                        <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                          <XCircle className="w-3.5 h-3.5" />
                          Cancelado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--brand-accent)] font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          Pendente
                        </span>
                      )}
                      <span aria-hidden="true" className="text-white/20">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[var(--brand-text)] capitalize">
                        {formatShortDatePT(apt.date)} · {apt.startTime}–{apt.endTime}
                      </span>
                    </div>

                    <div className="text-base font-semibold text-[var(--brand-text)]">
                      {apt.clientName}{' '}
                      <span className="text-xs font-mono-tabular font-normal text-[var(--brand-muted)] ml-1.5">
                        {formatWhatsappDisplay(apt.clientWhatsapp)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[var(--brand-muted)]">
                      <span>{apt.serviceName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{apt.professionalName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular font-semibold text-[var(--brand-accent)]">
                        {formatCurrencyBRL(apt.servicePrice)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {apt.status !== 'completed' && (
                      <button
                        type="button"
                        disabled={updatingAptId === apt.id}
                        onClick={() => handleAppointmentStatus(apt.id, 'completed')}
                        className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Concluir</span>
                      </button>
                    )}
                    {apt.status !== 'cancelled' && (
                      <button
                        type="button"
                        disabled={updatingAptId === apt.id}
                        onClick={() => handleAppointmentStatus(apt.id, 'cancelled')}
                        className="min-h-[40px] px-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 hover:bg-red-500/20 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancelar</span>
                      </button>
                    )}
                    {apt.status !== 'pending' && (
                      <button
                        type="button"
                        disabled={updatingAptId === apt.id}
                        onClick={() => handleAppointmentStatus(apt.id, 'pending')}
                        className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)] hover:text-[var(--brand-text)] whitespace-nowrap cursor-pointer disabled:opacity-40"
                      >
                        Reabrir
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SERVICES CRUD */}
      {activeTab === 'servicos' && dashboard && (
        <div className="mt-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                Catálogo de Serviços
              </h2>
              <p className="text-xs sm:text-sm text-[var(--brand-muted)]">
                Cadastre e edite preços e durações usados no cálculo automático de horários.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openServiceModal()}
              className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              <Plus className="w-4 h-4" />
              <span>Novo Serviço</span>
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] divide-y divide-white/[0.07]">
            {dashboard.services.map((srv) => {
              const seg = srv.segment || 'beauty';
              const hiddenInSite =
                dashboard.brand.businessMode !== 'both' && seg !== dashboard.brand.businessMode;
              return (
                <div
                  key={srv.id}
                  className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    hiddenInSite ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-16 h-12 rounded-xl overflow-hidden border border-white/10 shrink-0">
                      <BrandImage
                        src={srv.imageUrl}
                        alt={srv.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-base text-[var(--brand-text)]">
                          {srv.name}
                        </span>
                        {!srv.active && (
                          <span className="text-xs text-red-400">· Inativo</span>
                        )}
                        {hiddenInSite && (
                          <span className="text-xs text-[var(--brand-muted)]">
                            · Salvo ({seg === 'barbershop' ? 'Barbearia' : 'Studio de Beleza'} · Oculto no site)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--brand-muted)] flex flex-wrap items-center gap-2">
                        <span>{srv.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{seg === 'barbershop' ? 'Barbearia' : 'Studio de Beleza'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{srv.durationMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[var(--brand-accent)] font-semibold">
                          {formatCurrencyBRL(srv.price)}
                        </span>
                      </div>
                      {srv.description && (
                        <p className="text-xs text-[var(--brand-muted)]/80">{srv.description}</p>
                      )}
                    </div>
                  </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openServiceModal(srv)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteService(srv.id)}
                    aria-label={`Excluir ${srv.name}`}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-red-500/25 text-red-300 hover:bg-red-500/10 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>

          {serviceFormOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <form
                onSubmit={handleSaveService}
                className="w-full max-w-lg rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                    {editingService ? 'Editar Serviço' : 'Novo Serviço'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setServiceFormOpen(false)}
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-white/10 flex items-center justify-center text-[var(--brand-muted)] hover:text-[var(--brand-text)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-[var(--brand-muted)] mb-1">Nome</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={srvName}
                      onChange={(e) => setSrvName(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--brand-muted)] mb-1">Segmento</label>
                    <select
                      value={srvSegment}
                      onChange={(e) => setSrvSegment(e.target.value as BusinessSegment)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    >
                      <option value="beauty">Studio de Beleza</option>
                      <option value="barbershop">Barbearia</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--brand-muted)] mb-1">Categoria</label>
                    <input
                      type="text"
                      required
                      maxLength={50}
                      value={srvCategory}
                      onChange={(e) => setSrvCategory(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--brand-muted)] mb-1">Preço (R$)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={srvPrice}
                      onChange={(e) => setSrvPrice(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--brand-muted)] mb-1">
                      Duração (minutos)
                    </label>
                    <input
                      type="number"
                      min="10"
                      max="360"
                      step="5"
                      required
                      value={srvDuration}
                      onChange={(e) => setSrvDuration(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center pt-1">
                    <label className="inline-flex items-center gap-2 text-sm text-[var(--brand-text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={srvActive}
                        onChange={(e) => setSrvActive(e.target.checked)}
                        className="w-4 h-4 accent-[var(--brand-accent)]"
                      />
                      <span>Serviço ativo para clientes</span>
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-[var(--brand-muted)] mb-1">
                      Imagem do Serviço (URL ou Upload)
                    </label>
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-16 h-12 rounded-xl overflow-hidden border border-white/10 shrink-0">
                        <BrandImage
                          src={srvImageUrl}
                          alt="Preview do serviço"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <label className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)] inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Enviar Foto</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleServiceImageUpload}
                          className="hidden"
                        />
                      </label>
                      {srvImageUrl && (
                        <button
                          type="button"
                          onClick={() => setSrvImageUrl('')}
                          className="min-h-[40px] px-3 rounded-xl border border-white/10 text-xs text-[var(--brand-muted)] hover:text-red-300 cursor-pointer"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="https://... ou envie uma foto"
                      value={srvImageUrl}
                      onChange={(e) => setSrvImageUrl(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-[var(--brand-muted)] mb-1">
                      Descrição (opcional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={240}
                      value={srvDesc}
                      onChange={(e) => setSrvDesc(e.target.value)}
                      className="w-full p-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setServiceFormOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingService}
                    className="min-h-[44px] px-5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: brand.primaryColor, color: accentText }}
                  >
                    {savingService ? 'Salvando...' : 'Salvar Serviço'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PROFESSIONALS CRUD */}
      {activeTab === 'profissionais' && dashboard && (
        <div className="mt-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                Equipe de Profissionais
              </h2>
              <p className="text-xs sm:text-sm text-[var(--brand-muted)]">
                Gerencie os profissionais disponíveis para agendamento online.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openProModal()}
              className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              <Plus className="w-4 h-4" />
              <span>Novo Profissional</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {dashboard.professionals.map((pro) => {
              const seg = pro.segment || 'beauty';
              const hiddenInSite =
                dashboard.brand.businessMode !== 'both' &&
                seg !== 'both' &&
                seg !== dashboard.brand.businessMode;
              return (
                <div
                  key={pro.id}
                  className={`rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 flex items-center justify-between gap-4 ${
                    hiddenInSite ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-xl overflow-hidden border border-white/10 shrink-0">
                      <BrandImage
                        src={pro.avatarUrl}
                        alt={pro.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[var(--brand-text)] truncate">
                        {pro.name}
                      </div>
                      <div className="text-xs text-[var(--brand-muted)] truncate">{pro.role}</div>
                      <div className="text-[11px] text-[var(--brand-muted)]/80 mt-0.5 truncate">
                        {seg === 'barbershop'
                          ? 'Barbearia'
                          : seg === 'both'
                            ? 'Studio & Barbearia'
                            : 'Studio de Beleza'}
                        {hiddenInSite ? ' · Oculto no site' : ''}
                      </div>
                      {!pro.active && (
                        <div className="text-[11px] text-red-400 mt-0.5">Inativo</div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openProModal(pro)}
                      aria-label={`Editar ${pro.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-white/10 text-[var(--brand-text)] hover:border-[var(--brand-accent)]/60 flex items-center justify-center cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePro(pro.id)}
                      aria-label={`Excluir ${pro.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-red-500/25 text-red-300 hover:bg-red-500/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {proFormOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <form
                onSubmit={handleSavePro}
                className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                    {editingPro ? 'Editar Profissional' : 'Novo Profissional'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setProFormOpen(false)}
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-white/10 flex items-center justify-center text-[var(--brand-muted)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1">Nome</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={proName}
                    onChange={(e) => setProName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1">
                    Especialidade / Cargo
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={proRole}
                    onChange={(e) => setProRole(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1">
                    Segmento de Atendimento
                  </label>
                  <select
                    value={proSegment}
                    onChange={(e) => setProSegment(e.target.value as BusinessSegment | 'both')}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                  >
                    <option value="beauty">Studio de Beleza</option>
                    <option value="barbershop">Barbearia</option>
                    <option value="both">Studio de Beleza & Barbearia</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1">
                    Foto (URL ou Upload)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="https://... ou envie um arquivo"
                      value={proAvatar}
                      onChange={(e) => setProAvatar(e.target.value)}
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[var(--brand-text)] focus:outline-none focus:border-[var(--brand-accent)]"
                    />
                    <label className="min-h-[44px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleProPhotoUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-sm text-[var(--brand-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proActive}
                    onChange={(e) => setProActive(e.target.checked)}
                    className="w-4 h-4 accent-[var(--brand-accent)]"
                  />
                  <span>Disponível para agendamentos</span>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setProFormOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-muted)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingPro}
                    className="min-h-[44px] px-5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: brand.primaryColor, color: accentText }}
                  >
                    {savingPro ? 'Salvando...' : 'Salvar Profissional'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: OPERATING HOURS */}
      {activeTab === 'horarios' && scheduleDraft && (
        <form onSubmit={handleSaveSchedule} className="mt-6 max-w-2xl space-y-6">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
              Horário de Funcionamento
            </h2>
            <p className="text-xs sm:text-sm text-[var(--brand-muted)]">
              Defina abertura, fechamento, intervalo de almoço e dias de atendimento.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">Abertura</label>
                <input
                  type="time"
                  required
                  value={scheduleDraft.openTime}
                  onChange={(e) =>
                    setScheduleDraft({ ...scheduleDraft, openTime: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Fechamento
                </label>
                <input
                  type="time"
                  required
                  value={scheduleDraft.closeTime}
                  onChange={(e) =>
                    setScheduleDraft({ ...scheduleDraft, closeTime: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Início do Almoço
                </label>
                <input
                  type="time"
                  value={scheduleDraft.lunchStart}
                  onChange={(e) =>
                    setScheduleDraft({ ...scheduleDraft, lunchStart: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Fim do Almoço
                </label>
                <input
                  type="time"
                  value={scheduleDraft.lunchEnd}
                  onChange={(e) =>
                    setScheduleDraft({ ...scheduleDraft, lunchEnd: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--brand-muted)] mb-2">
                Dias de Atendimento
              </label>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_BUTTONS.map((item) => {
                  const active = scheduleDraft.openDays.includes(item.day);
                  return (
                    <button
                      key={item.day}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? scheduleDraft.openDays.filter((d) => d !== item.day)
                          : [...scheduleDraft.openDays, item.day];
                        setScheduleDraft({ ...scheduleDraft, openDays: next });
                      }}
                      className={`min-h-[44px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--brand-accent)] text-[#0A0A0C] border-[var(--brand-accent)] font-semibold'
                          : 'bg-[#0A0A0C] text-[var(--brand-muted)] border-white/10'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Grade de Horários
                </label>
                <select
                  value={scheduleDraft.slotIntervalMinutes}
                  onChange={(e) =>
                    setScheduleDraft({
                      ...scheduleDraft,
                      slotIntervalMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                >
                  <option value={15}>A cada 15 minutos</option>
                  <option value={20}>A cada 20 minutos</option>
                  <option value={30}>A cada 30 minutos</option>
                  <option value={45}>A cada 45 minutos</option>
                  <option value={60}>A cada 60 minutos</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Janela de Agendamento (dias)
                </label>
                <input
                  type="number"
                  min={7}
                  max={60}
                  value={scheduleDraft.daysAhead}
                  onChange={(e) =>
                    setScheduleDraft({
                      ...scheduleDraft,
                      daysAhead: Number(e.target.value),
                    })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>
            </div>

            {scheduleFeedback && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                {scheduleFeedback}
              </div>
            )}

            <button
              type="submit"
              disabled={savingSchedule}
              className="min-h-[48px] px-6 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              {savingSchedule ? 'Salvando...' : 'Salvar Horários'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 5: EASY BRAND CUSTOMIZATION */}
      {activeTab === 'personalizar' && brandDraft && (
        <form onSubmit={handleSaveBrand} className="mt-6 max-w-3xl space-y-6">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
              Personalização da Marca
            </h2>
            <p className="text-xs sm:text-sm text-[var(--brand-muted)]">
              Altere nome da empresa, endereço, WhatsApp, logotipo e cores do tema facilmente.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-5">
            {/* Segmento Ativo do Site (preserva o catálogo da Barbearia salvo para o futuro) */}
            <div className="pb-5 border-b border-white/10">
              <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                Segmento Exibido no Site Público
              </label>
              <p className="text-xs text-[var(--brand-muted)] mb-3">
                Os serviços e profissionais de Barbearia ficam salvos com segurança e podem ser ativados a qualquer momento.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'beauty', label: 'Apenas Studio de Beleza', sub: 'Studio de Beleza', hero: BEAUTY_HERO_URL },
                    { id: 'barbershop', label: 'Apenas Barbearia', sub: 'Barbearia', hero: BARBERSHOP_HERO_URL },
                    { id: 'both', label: 'Studio & Barbearia', sub: 'Barbearia & Studio de Beleza', hero: BEAUTY_HERO_URL },
                  ] as const
                ).map((modeOpt) => {
                  const active = (brandDraft.businessMode || 'beauty') === modeOpt.id;
                  return (
                    <button
                      key={modeOpt.id}
                      type="button"
                      onClick={() => {
                        const nextSubtitle = BUILTIN_SUBTITLES.has(brandDraft.subtitle)
                          ? modeOpt.sub
                          : brandDraft.subtitle;
                        const nextHero = BUILTIN_HEROES.has(brandDraft.heroImageUrl)
                          ? modeOpt.hero
                          : brandDraft.heroImageUrl;
                        setBrandDraft({
                          ...brandDraft,
                          businessMode: modeOpt.id as BusinessMode,
                          subtitle: nextSubtitle,
                          heroImageUrl: nextHero,
                        });
                      }}
                      className={`min-h-[46px] px-4 rounded-xl border text-xs font-medium text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--brand-accent)] text-[#0A0A0C] border-[var(--brand-accent)] font-semibold'
                          : 'bg-[#0A0A0C] border-white/10 text-[var(--brand-text)] hover:border-white/25'
                      }`}
                    >
                      {modeOpt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Nome do Studio / Empresa
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={brandDraft.businessName}
                  onChange={(e) =>
                    setBrandDraft({ ...brandDraft, businessName: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Subtítulo
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={brandDraft.subtitle}
                  onChange={(e) =>
                    setBrandDraft({ ...brandDraft, subtitle: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Endereço Completo
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={brandDraft.address}
                  onChange={(e) =>
                    setBrandDraft({ ...brandDraft, address: e.target.value })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  WhatsApp da Empresa (com DDI 55 e DDD, somente números)
                </label>
                <input
                  type="tel"
                  required
                  maxLength={15}
                  value={brandDraft.whatsappNumber}
                  onChange={(e) =>
                    setBrandDraft({
                      ...brandDraft,
                      whatsappNumber: e.target.value.replace(/\D/g, ''),
                    })
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)]"
                />
              </div>
            </div>

            {/* Logo & Hero Upload */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Logo (URL ou Upload)
                </label>
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-12 h-12 rounded-xl overflow-hidden border border-white/10 shrink-0">
                    <BrandImage
                      src={brandDraft.logoUrl}
                      alt="Preview Logo"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <label className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Enviar Logo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleBrandImageUpload(e, 'logoUrl')}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={brandDraft.logoUrl}
                  onChange={(e) => setBrandDraft({ ...brandDraft, logoUrl: e.target.value })}
                  placeholder="/src/assets/..."
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[var(--brand-text)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                  Imagem de Capa (URL ou Upload)
                </label>
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-20 h-12 rounded-xl overflow-hidden border border-white/10 shrink-0">
                    <BrandImage
                      src={brandDraft.heroImageUrl}
                      alt="Preview Capa"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <label className="min-h-[40px] px-3.5 rounded-xl border border-white/10 text-xs font-medium text-[var(--brand-text)] hover:border-[var(--brand-accent)] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Enviar Capa</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleBrandImageUpload(e, 'heroImageUrl')}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={brandDraft.heroImageUrl}
                  onChange={(e) =>
                    setBrandDraft({ ...brandDraft, heroImageUrl: e.target.value })
                  }
                  placeholder="/src/assets/..."
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[var(--brand-text)]"
                />
              </div>
            </div>

            {/* Color Presets & Pickers */}
            <div className="pt-2 border-t border-white/10 space-y-4">
              <div>
                <span className="block text-xs text-[var(--brand-muted)] mb-2">
                  Paletas Prontas
                </span>
                <div className="flex flex-wrap gap-2">
                  {THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() =>
                        setBrandDraft({
                          ...brandDraft,
                          primaryColor: preset.primaryColor,
                          backgroundColor: preset.backgroundColor,
                          surfaceColor: preset.surfaceColor,
                        })
                      }
                      className="min-h-[38px] px-3 rounded-xl border border-white/10 bg-[#0A0A0C] text-xs font-medium text-[var(--brand-text)] inline-flex items-center gap-2 hover:border-white/25 cursor-pointer"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.primaryColor }}
                      />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                    Cor de Destaque (Botões)
                  </label>
                  <div className="flex items-center gap-2 rounded-xl bg-[#0A0A0C] border border-white/10 px-3 min-h-[44px]">
                    <input
                      type="color"
                      value={brandDraft.primaryColor}
                      onChange={(e) =>
                        setBrandDraft({ ...brandDraft, primaryColor: e.target.value })
                      }
                      className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                    />
                    <span className="text-xs font-mono-tabular text-[var(--brand-text)]">
                      {brandDraft.primaryColor}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                    Fundo Principal
                  </label>
                  <div className="flex items-center gap-2 rounded-xl bg-[#0A0A0C] border border-white/10 px-3 min-h-[44px]">
                    <input
                      type="color"
                      value={brandDraft.backgroundColor}
                      onChange={(e) =>
                        setBrandDraft({ ...brandDraft, backgroundColor: e.target.value })
                      }
                      className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                    />
                    <span className="text-xs font-mono-tabular text-[var(--brand-text)]">
                      {brandDraft.backgroundColor}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[var(--brand-muted)] mb-1.5">
                    Fundo dos Cards
                  </label>
                  <div className="flex items-center gap-2 rounded-xl bg-[#0A0A0C] border border-white/10 px-3 min-h-[44px]">
                    <input
                      type="color"
                      value={brandDraft.surfaceColor}
                      onChange={(e) =>
                        setBrandDraft({ ...brandDraft, surfaceColor: e.target.value })
                      }
                      className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                    />
                    <span className="text-xs font-mono-tabular text-[var(--brand-text)]">
                      {brandDraft.surfaceColor}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {brandFeedback && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                {brandFeedback}
              </div>
            )}

            <button
              type="submit"
              disabled={savingBrand}
              className="min-h-[48px] px-6 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: brand.primaryColor, color: accentText }}
            >
              {savingBrand ? 'Salvando...' : 'Salvar Personalização'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 6: SECURITY & PASSWORD RECOVERY */}
      {activeTab === 'seguranca' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <form
            onSubmit={handleChangeAdminPassword}
            className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--brand-text)]">
                Alterar Senha do Painel
              </h2>
              <p className="text-xs sm:text-sm text-[var(--brand-muted)] mt-1">
                Troque sua senha sempre que precisar manter o acesso do studio protegido.
              </p>
            </div>

            {dashboard?.envPasswordManaged ? (
              <p className="text-xs text-[var(--brand-muted)]">
                A senha deste painel está definida nas variáveis de ambiente do servidor.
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
                Se você esquecer sua senha na tela de entrada, clique em Esqueci minha senha e informe um código válido para criar uma nova senha na hora.
              </p>
            </div>

            {!dashboard?.envPasswordManaged && (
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
                  Seu código ativo (salve em um local seguro — ao gerar um novo, o anterior deixa de valer):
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
    </main>
  );
}
