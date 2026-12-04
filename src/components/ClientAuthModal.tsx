import { MessageCircle, User, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ClientProfile } from '../types.ts';
import { formatWhatsappMask, getContrastTextColor, withTenantQuery } from '../utils/format.ts';

interface ClientAuthPanelProps {
  tenantSlug: string;
  primaryColor: string;
  businessName: string;
  onSuccess: (token: string, client: ClientProfile) => void;
  onClose?: () => void;
  embedded?: boolean;
}

export function ClientAuthPanel({
  tenantSlug,
  primaryColor,
  businessName,
  onSuccess,
  onClose,
  embedded = false,
}: ClientAuthPanelProps) {
  const [whatsapp, setWhatsapp] = useState('');
  const [name, setName] = useState('');
  const [needsName, setNeedsName] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const accentText = getContrastTextColor(primaryColor);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const digits = whatsapp.replace(/\D/g, '');
    if (digits.length < 10) {
      setError('Informe seu número de WhatsApp com DDD.');
      return;
    }
    if (needsName && name.trim().length < 2) {
      setError('Informe seu nome para concluirmos seu acesso.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(withTenantQuery('/api/client/phone-login', tenantSlug), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          whatsapp: digits,
          ...(needsName ? { name: name.trim() } : {}),
        }),
      });

      const body = (await res.json()) as {
        needsName?: boolean;
        token?: string;
        client?: ClientProfile;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(body.error || 'Não foi possível entrar.');
      }

      if (body.needsName) {
        setNeedsName(true);
        return;
      }

      if (!body.token || !body.client) {
        throw new Error('Não foi possível validar seu acesso.');
      }

      onSuccess(body.token, body.client);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao entrar.');
    } finally {
      setLoading(false);
    }
  };

  const card = (
    <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 sm:p-7 shadow-2xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[var(--brand-accent)]">
            Acesso Rápido
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--brand-text)] mt-1">
            Entrar com WhatsApp
          </h2>
          <p className="text-xs sm:text-sm text-[var(--brand-muted)] mt-1">
            Digite apenas seu telefone para preencher seus dados e ver seus horários na{' '}
            {businessName}.
          </p>
        </div>

        {onClose && !embedded && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-white/10 text-[var(--brand-muted)] hover:text-[var(--brand-text)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="auth-client-whatsapp"
            className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
          >
            Seu WhatsApp (com DDD)
          </label>
          <div className="relative">
            <MessageCircle className="w-4 h-4 text-[var(--brand-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="auth-client-whatsapp"
              type="tel"
              inputMode="numeric"
              required
              autoFocus
              maxLength={16}
              placeholder="(11) 99999-8888"
              value={whatsapp}
              onChange={(e) => {
                setWhatsapp(formatWhatsappMask(e.target.value));
                if (needsName) {
                  setNeedsName(false);
                  setName('');
                }
              }}
              className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm font-mono-tabular text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
            />
          </div>
        </div>

        {needsName && (
          <div>
            <label
              htmlFor="auth-client-name"
              className="block text-xs font-medium text-[var(--brand-muted)] mb-1.5"
            >
              Primeiro acesso! Como podemos te chamar?
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[var(--brand-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="auth-client-name"
                type="text"
                required
                autoFocus
                maxLength={80}
                placeholder="Seu nome completo"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#0A0A0C] border border-white/10 text-sm text-[var(--brand-text)] placeholder:text-white/25 focus:outline-none focus:border-[var(--brand-accent)]"
              />
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center transition-opacity disabled:opacity-50 cursor-pointer"
          style={{ backgroundColor: primaryColor, color: accentText }}
        >
          {loading
            ? 'Verificando...'
            : needsName
              ? 'Salvar Nome e Entrar'
              : 'Continuar'}
        </button>
      </form>
    </div>
  );

  if (embedded) {
    return <div className="flex justify-center py-6 px-4">{card}</div>;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      {card}
    </div>
  );
}
