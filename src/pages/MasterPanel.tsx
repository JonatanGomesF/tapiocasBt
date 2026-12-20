import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  Loader2,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Search,
  Store,
  Upload,
  X,
} from "lucide-react";
import { supabase } from "../services/supabase";
import { ACCESS_PRICE_BRL } from "../services/subscriptionService";
import { formatCurrency, formatDateBR } from "../utils/finance";
import { subscribeMasterPresence, type TenantPresenceInfo } from "../lib/liveActivity";
import LiveTenantModal from "../components/LiveTenantModal";

export interface MasterTenantRecord {
  user_id: string;
  tenant_id: string | null;
  slug: string | null;
  name: string;
  logo_url: string;
  email: string;
  display_name: string;
  created_at: string;
  is_admin: boolean;
  has_auth?: boolean;
  status: "active" | "trial" | "expired";
  trial_ends_at: string | null;
  paid_at: string | null;
  subscription_expires_at?: string | null;
  amount_paid: number | null;
  monthly_price: number;
}

function toSlug(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function compressLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const maxSide = 320;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png", 0.88));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function MasterPanel() {
  const navigate = useNavigate();
  const [accessToken, setAccessToken] = useState<string>("");
  const [masterEmail, setMasterEmail] = useState<string>("");
  const [users, setUsers] = useState<MasterTenantRecord[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [trialDays, setTrialDays] = useState("3");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  // Modal "Gerar Novo Restaurante"
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newLogoUrl, setNewLogoUrl] = useState("");
  const [newMonthlyPrice, setNewMonthlyPrice] = useState(String(ACCESS_PRICE_BRL));
  const [newTrialDays, setNewTrialDays] = useState("3");
  const [newPhone, setNewPhone] = useState("");
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Monitor "Ao Vivo" por restaurante + presença em tempo real no /admin
  const [liveTenant, setLiveTenant] = useState<MasterTenantRecord | null>(null);
  const [presenceMap, setPresenceMap] = useState<Record<string, TenantPresenceInfo>>({});

  useEffect(() => {
    const unsub = subscribeMasterPresence((map) => {
      setPresenceMap(map);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.access_token) {
        setAccessToken(session.access_token);
        setMasterEmail(session.user.email || "");
      }
    });
  }, []);

  const loadUsers = useCallback(async () => {
    if (!accessToken) return;
    await Promise.resolve();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin-subscriptions", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as {
        users?: MasterTenantRecord[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Erro ao carregar restaurantes (${res.status}).`);
      }
      const list = data.users || [];
      setNowMs(Date.now());
      setUsers(list);
      const nextDrafts: Record<string, string> = {};
      list.forEach((u) => {
        nextDrafts[u.email] = Number(u.monthly_price ?? ACCESS_PRICE_BRL).toFixed(2);
      });
      setPriceDrafts(nextDrafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao consultar Painel Master.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    const id = window.setTimeout(() => {
      void loadUsers();
    }, 0);
    return () => window.clearTimeout(id);
  }, [accessToken, loadUsers]);

  const runAction = async (
    action: "grant_trial" | "activate" | "revoke",
    email: string,
    days = 3
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError("Informe o e-mail cadastrado do restaurante.");
      return;
    }
    setBusyKey(`${action}:${cleanEmail}`);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin-subscriptions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action, email: cleanEmail, days }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Falha ao atualizar acesso.");
      }

      if (action === "grant_trial") {
        setFeedback(`Teste gratuito de ${days} dia(s) liberado para ${cleanEmail}!`);
        setEmailInput("");
      } else if (action === "activate") {
        setFeedback(`Acesso ativo liberado por 30 dias para ${cleanEmail}!`);
      } else {
        setFeedback(`Acesso bloqueado para ${cleanEmail}.`);
      }
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao executar ação.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSavePrice = async (tenant: MasterTenantRecord) => {
    const raw = (priceDrafts[tenant.email] || "").replace(",", ".");
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Informe um valor mensal de Pix válido maior que zero.");
      return;
    }

    setBusyKey(`price:${tenant.email}`);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin-subscriptions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: "update_price",
          email: tenant.email,
          tenantId: tenant.tenant_id,
          monthlyPrice: parsed,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; monthlyPrice?: number };
      if (!res.ok) {
        throw new Error(data.error || "Falha ao atualizar valor mensal do Pix.");
      }
      setFeedback(
        `Valor do Pix de ${tenant.name || tenant.email} atualizado para ${formatCurrency(
          data.monthlyPrice ?? parsed
        )}!`
      );
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar valor.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingTenant(true);
    setModalError(null);
    setError(null);
    setFeedback(null);

    try {
      const parsedPrice = Number(newMonthlyPrice.replace(",", ".")) || ACCESS_PRICE_BRL;
      const res = await fetch("/api/admin-subscriptions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: "create_tenant",
          name: newName.trim(),
          slug: toSlug(newSlug || newName),
          email: newEmail.trim().toLowerCase(),
          password: newPassword,
          logoUrl: newLogoUrl.trim(),
          monthlyPrice: parsedPrice,
          days: Number(newTrialDays) || 3,
          phone: newPhone.trim(),
          whatsappNumber: newPhone.replace(/\D/g, ""),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Erro ao criar restaurante.");
      }

      setFeedback(`Restaurante "${newName.trim()}" criado e isolado com sucesso!`);
      setCreateOpen(false);
      setNewName("");
      setNewSlug("");
      setSlugTouched(false);
      setNewEmail("");
      setNewPassword("");
      setNewLogoUrl("");
      setNewMonthlyPrice(String(ACCESS_PRICE_BRL));
      setNewTrialDays("3");
      setNewPhone("");
      await loadUsers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao criar restaurante.";
      setModalError(msg);
      setError(msg);
    } finally {
      setCreatingTenant(false);
    }
  };

  const stats = useMemo(() => {
    const nonAdmin = users.filter((u) => !u.is_admin);
    const active = nonAdmin.filter(
      (u) =>
        u.status === "active" &&
        (!u.subscription_expires_at || Date.parse(u.subscription_expires_at) > nowMs)
    ).length;
    const trial = nonAdmin.filter(
      (u) =>
        u.status === "trial" &&
        u.trial_ends_at &&
        Date.parse(u.trial_ends_at) > nowMs
    ).length;
    const expired = Math.max(0, nonAdmin.length - active - trial);
    return { total: nonAdmin.length, active, trial, expired };
  }, [users, nowMs]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = users.filter((u) => !u.is_admin);
    if (!q) return list;
    return list.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        (u.slug || "").toLowerCase().includes(q)
    );
  }, [users, search]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/admin/login");
  };

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white font-sans-montserrat">
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        {/* Header Master */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-3xl bg-[#141416] border border-white/[0.08] p-5 shadow-2xl">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="h-10 w-10 rounded-xl bg-[#050814] border border-sky-400/40 flex items-center justify-center overflow-hidden shrink-0">
                <img src="/nuvora-food-logo.jpg" alt="NUVORA Food" className="h-full w-full object-cover" />
              </div>
              <div>
                <h1 className="text-xl font-black tracking-tight text-white">
                  NUVORA <span className="text-sky-400">Food</span> • Painel Master
                </h1>
                <p className="text-xs text-white/45 truncate">
                  Gestão Multi-tenant e assinaturas Pix • {masterEmail}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E85D04] px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-orange-950/40 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Gerar Novo Restaurante</span>
            </button>

            <button
              type="button"
              onClick={loadUsers}
              disabled={loading}
              aria-label="Atualizar lista"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/60 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] px-3.5 py-2.5 text-xs font-bold text-white/60 hover:text-rose-400 hover:border-rose-500/30 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </header>

        {/* Resumo numérico */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-[#141416] border border-white/[0.07] p-4 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">Restaurantes</p>
            <p className="text-2xl font-black tabular-nums text-white mt-1">{stats.total}</p>
          </div>
          <div className="rounded-2xl bg-[#141416] border border-emerald-500/20 p-4 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">Pagos</p>
            <p className="text-2xl font-black tabular-nums text-emerald-400 mt-1">{stats.active}</p>
          </div>
          <div className="rounded-2xl bg-[#141416] border border-amber-500/20 p-4 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Em Teste</p>
            <p className="text-2xl font-black tabular-nums text-amber-400 mt-1">{stats.trial}</p>
          </div>
          <div className="rounded-2xl bg-[#141416] border border-rose-500/20 p-4 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-400">Bloqueados</p>
            <p className="text-2xl font-black tabular-nums text-rose-400 mt-1">{stats.expired}</p>
          </div>
        </section>

        {/* Conceder Teste Gratuito */}
        <section className="rounded-3xl bg-[#141416] border border-amber-500/25 p-5 space-y-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
              <Gift className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white">Conceder Teste Gratuito</h2>
              <p className="text-[11px] text-white/45">
                Libera apenas para o e-mail cadastrado informado
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction("grant_trial", emailInput, Number(trialDays) || 3);
            }}
            className="space-y-3"
          >
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="E-mail cadastrado do restaurante (ex.: betotaniasouza@gmail.com)"
              className="w-full rounded-2xl border border-white/[0.1] bg-[#0c0c0e] px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-amber-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {[3, 7, 15].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setTrialDays(String(d))}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      trialDays === String(d)
                        ? "bg-amber-500 text-slate-950"
                        : "bg-white/[0.06] text-white/70 hover:text-white"
                    }`}
                  >
                    {d} dias
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                <span className="text-[11px] text-white/50">Dias:</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={trialDays}
                  onChange={(e) => setTrialDays(e.target.value)}
                  className="w-16 rounded-xl border border-white/[0.1] bg-[#0c0c0e] px-2.5 py-1.5 text-center text-xs font-bold text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={Boolean(busyKey)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-400 transition disabled:opacity-60 cursor-pointer"
            >
              {busyKey?.startsWith("grant_trial:") ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gift className="h-4 w-4" />
              )}
              <span>Liberar Teste de {trialDays || 3} dia(s)</span>
            </button>
          </form>

          {feedback && (
            <p className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2.5 text-xs font-semibold text-emerald-300">
              {feedback}
            </p>
          )}

          {error && (
            <p className="rounded-2xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-xs font-semibold text-rose-300 break-words">
              {error}
            </p>
          )}
        </section>

        {/* Busca */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar restaurantes por nome, slug ou e-mail..."
            className="w-full rounded-2xl border border-white/[0.08] bg-[#141416] py-3 pl-11 pr-4 text-sm text-white placeholder:text-white/30 focus:border-[#FF7A00] focus:outline-none"
          />
        </div>

        {/* Cards por Restaurante */}
        {loading && users.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 gap-2 text-white/50">
            <Loader2 className="h-7 w-7 animate-spin text-[#FF7A00]" />
            <p className="text-xs font-medium">Carregando restaurantes...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="rounded-3xl bg-[#141416] border border-white/[0.07] p-10 text-center space-y-2">
            <Store className="mx-auto h-9 w-9 text-white/25" />
            <p className="text-xs text-white/50">Nenhum restaurante encontrado.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredUsers.map((u) => {
              const trialValid =
                u.status === "trial" &&
                u.trial_ends_at &&
                Date.parse(u.trial_ends_at) > nowMs;
              const activeValid =
                u.status === "active" &&
                (!u.subscription_expires_at ||
                  Date.parse(u.subscription_expires_at) > nowMs);
              const effectiveStatus = activeValid ? "active" : trialValid ? "trial" : "expired";

              const badge =
                effectiveStatus === "active"
                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                  : effectiveStatus === "trial"
                  ? "bg-sky-500/15 text-sky-400 border-sky-500/30"
                  : "bg-rose-500/15 text-rose-400 border-rose-500/30";

              const badgeLabel =
                effectiveStatus === "active"
                  ? "Pago / Ativo"
                  : effectiveStatus === "trial"
                  ? "Em Teste"
                  : "Bloqueado / Expirado";

              const publicHref = u.slug ? `/${u.slug}` : "/";

              return (
                <div
                  key={u.email}
                  className="rounded-3xl bg-[#141416] border border-white/[0.08] p-5 space-y-4 shadow-xl flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    {/* Topo: Logo + Nome + Status */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-13 h-13 rounded-2xl bg-white p-1 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
                          {u.logo_url ? (
                            <img
                              src={u.logo_url}
                              alt={u.name}
                              className="w-full h-full object-contain rounded-xl"
                            />
                          ) : (
                            <Store className="h-6 w-6 text-slate-700" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-black text-white truncate">
                            {u.name}
                          </h3>
                          <p className="text-xs text-white/55 truncate">{u.email}</p>
                          <p className="text-[11px] text-white/35 mt-0.5">
                            Cadastro {formatDateBR(u.created_at)}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${badge}`}
                      >
                        {badgeLabel}
                      </span>
                    </div>

                    {/* Datas de validade */}
                    {effectiveStatus === "trial" && u.trial_ends_at && (
                      <p className="flex items-center gap-1.5 text-xs text-sky-400 font-semibold">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        Teste válido até {formatDateBR(u.trial_ends_at)}
                      </p>
                    )}
                    {effectiveStatus === "active" && u.paid_at && (
                      <p className="flex items-center gap-1.5 text-xs text-emerald-400 font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        Pago em {formatDateBR(u.paid_at)}
                        {u.subscription_expires_at
                          ? ` • Expira em ${formatDateBR(u.subscription_expires_at)}`
                          : ""}
                      </p>
                    )}

                    {/* Link direto + Admin + Ao Vivo (Monitor) + Ver Vitrine */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/35 border border-white/[0.06] px-3 py-2">
                      <a
                        href={publicHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-mono text-sky-400 hover:underline truncate flex items-center gap-1.5 min-w-0 max-w-full"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{publicHref}</span>
                      </a>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <a
                          href={`${publicHref === "/" ? "" : publicHref}/admin`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-white/[0.06] border border-white/[0.1] px-2.5 py-1 text-[11px] font-bold text-white/80 hover:text-white hover:border-[#FF7A00]/50 transition"
                        >
                          <span>Admin</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => setLiveTenant(u)}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-black transition cursor-pointer ${
                            u.tenant_id && presenceMap[u.tenant_id]
                              ? "bg-emerald-500/25 border-emerald-400/50 text-emerald-300 shadow-sm shadow-emerald-950/50"
                              : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25"
                          }`}
                        >
                          <Radio className="h-3 w-3 animate-pulse" />
                          <span>
                            Ao Vivo{u.tenant_id && presenceMap[u.tenant_id] ? " • Online" : ""}
                          </span>
                        </button>
                        <a
                          href={publicHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 px-2.5 py-1 text-[11px] font-black text-sky-400 hover:bg-sky-500/25 transition"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Ver Vitrine</span>
                        </a>
                      </div>
                    </div>

                    {u.tenant_id && presenceMap[u.tenant_id] && (
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                        <span>
                          Online no painel: {presenceMap[u.tenant_id].pageLabel}
                          {presenceMap[u.tenant_id].lastAction
                            ? ` • ${presenceMap[u.tenant_id].lastAction}`
                            : ""}
                        </span>
                      </p>
                    )}

                    {/* Input editável de Valor Mensal do Pix (R$) */}
                    <div className="flex items-center gap-2 rounded-2xl bg-white/[0.03] border border-white/[0.06] p-2.5">
                      <div className="flex-1 min-w-0">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-white/40 mb-1">
                          Valor Mensal do Pix (R$)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          value={priceDrafts[u.email] ?? String(u.monthly_price)}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({ ...prev, [u.email]: e.target.value }))
                          }
                          className="w-full rounded-xl bg-[#0b0b0d] border border-white/[0.1] px-3 py-1.5 text-sm font-black text-white outline-none focus:border-[#FF7A00]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busyKey === `price:${u.email}`}
                        onClick={() => handleSavePrice(u)}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#FF7A00] hover:bg-[#E85D04] px-3.5 py-2 text-xs font-black text-white transition disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {busyKey === `price:${u.email}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        <span>Salvar</span>
                      </button>
                    </div>
                  </div>

                  {/* Controles rápidos de assinatura */}
                  {u.has_auth === false ? (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-bold text-amber-400">
                        Loja pré-cadastrada sem login/senha no Auth.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setNewName(u.name || "");
                          setNewSlug(u.slug || "");
                          setSlugTouched(true);
                          setNewEmail(u.email || "");
                          setNewPassword("");
                          setNewLogoUrl("");
                          setNewMonthlyPrice(String(u.monthly_price || ACCESS_PRICE_BRL));
                          setNewTrialDays(trialDays || "3");
                          setNewPhone("");
                          setCreateOpen(true);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#FF7A00] hover:bg-[#E85D04] py-2.5 text-xs font-black text-white transition cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Criar Login / Senha e Liberar Teste</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          void runAction("grant_trial", u.email, Number(trialDays) || 3)
                        }
                        className="flex items-center justify-center gap-1 rounded-xl bg-amber-500/15 border border-amber-500/30 py-2 text-[11px] font-bold text-amber-400 hover:bg-amber-500/25 transition disabled:opacity-50 cursor-pointer"
                      >
                        <Gift className="h-3.5 w-3.5" />
                        Teste {trialDays || 3}d
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void runAction("activate", u.email)}
                        className="flex items-center justify-center gap-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-2 text-[11px] font-bold text-emerald-400 hover:bg-emerald-500/25 transition disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Liberar
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void runAction("revoke", u.email)}
                        className="flex items-center justify-center gap-1 rounded-xl bg-rose-500/15 border border-rose-500/30 py-2 text-[11px] font-bold text-rose-400 hover:bg-rose-500/25 transition disabled:opacity-50 cursor-pointer"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Bloquear
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Monitor Ao Vivo do Restaurante */}
      <LiveTenantModal
        tenant={liveTenant}
        presence={liveTenant?.tenant_id ? presenceMap[liveTenant.tenant_id] : undefined}
        accessToken={accessToken}
        onClose={() => setLiveTenant(null)}
      />

      {/* Modal: Gerar Novo Restaurante */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-[#161618] border border-white/[0.1] p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-white">Gerar Novo Restaurante</h2>
                <p className="text-xs text-white/45">
                  Cria um tenant isolado com cardápio, painel e cobrança Pix independentes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-white/40 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTenant} className="space-y-3.5">
              {modalError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                  Nome do Restaurante *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewName(val);
                    if (!slugTouched) setNewSlug(toSlug(val));
                  }}
                  placeholder="Ex.: Pizzaria Bella Massa"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF7A00]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                  Slug (Link público: /{toSlug(newSlug || newName) || "seu-restaurante"}) *
                </label>
                <input
                  type="text"
                  required
                  value={newSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setNewSlug(toSlug(e.target.value));
                  }}
                  placeholder="pizzaria-bella-massa"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm font-mono text-white outline-none focus:border-[#FF7A00]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                    E-mail de acesso ao /admin *
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="contato@restaurante.com"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF7A00]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                    Senha inicial (mín. 6) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF7A00]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                    Valor Pix Mensal (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={newMonthlyPrice}
                    onChange={(e) => setNewMonthlyPrice(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-[#FF7A00]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                    Dias de Teste
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    value={newTrialDays}
                    onChange={(e) => setNewTrialDays(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-[#FF7A00]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                    WhatsApp (opcional)
                  </label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="5511999999999"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF7A00]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-white/50 mb-1">
                  Logotipo (URL ou Upload)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newLogoUrl}
                    onChange={(e) => setNewLogoUrl(e.target.value)}
                    placeholder="https://... ou faça upload ao lado"
                    className="flex-1 rounded-xl border border-white/[0.1] bg-[#0d0d0f] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF7A00]"
                  />
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] px-3 py-2.5 text-xs font-bold text-white cursor-pointer shrink-0">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const dataUrl = await compressLogoFile(file);
                          setNewLogoUrl(dataUrl);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-white/[0.1] px-4 py-2.5 text-xs font-bold text-white/60 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingTenant}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E85D04] px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg transition disabled:opacity-60 cursor-pointer"
                >
                  {creatingTenant && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Criar Restaurante</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
