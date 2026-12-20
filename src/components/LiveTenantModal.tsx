import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Package,
  Palette,
  Radio,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Store,
  Tag,
  UserPlus,
  Utensils,
  X,
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  diffCatalogChanges,
  subscribeLiveBus,
  type CatalogSnapshotLight,
  type LiveActivityEvent,
  type LiveActivityKind,
  type TenantPresenceInfo,
} from "../lib/liveActivity";
import { formatCurrency } from "../utils/finance";
import type { MasterTenantRecord } from "../pages/MasterPanel";

interface LiveSummary {
  isOpen: boolean;
  storeStatusMode: string;
  categoriesCount: number;
  productsCount: number;
  ordersCount: number;
  ordersTodayCount: number;
  customersCount: number;
  tenantUpdatedAt: string;
}

interface LiveTenantModalProps {
  tenant: MasterTenantRecord | null;
  presence?: TenantPresenceInfo;
  accessToken: string;
  onClose: () => void;
}

function formatTimeBR(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "-";
  return new Date(ms).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getKindMeta(kind: LiveActivityKind) {
  switch (kind) {
    case "order":
      return {
        label: "Pedido",
        cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
        Icon: ShoppingBag,
      };
    case "order_status":
      return {
        label: "Status Pedido",
        cls: "bg-sky-500/15 text-sky-400 border-sky-500/30",
        Icon: Activity,
      };
    case "comanda":
      return {
        label: "Comanda",
        cls: "bg-amber-500/15 text-amber-400 border-amber-500/30",
        Icon: Receipt,
      };
    case "menu":
      return {
        label: "Cardápio",
        cls: "bg-orange-500/15 text-[#FF7A00] border-orange-500/30",
        Icon: Utensils,
      };
    case "store_status":
      return {
        label: "Loja / Horário",
        cls: "bg-purple-500/15 text-purple-300 border-purple-500/30",
        Icon: Clock,
      };
    case "stock":
      return {
        label: "Estoque",
        cls: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
        Icon: Package,
      };
    case "delivery":
      return {
        label: "Entrega",
        cls: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
        Icon: MapPin,
      };
    case "theme":
      return {
        label: "Aparência",
        cls: "bg-pink-500/15 text-pink-300 border-pink-500/30",
        Icon: Palette,
      };
    case "promotion":
      return {
        label: "Promoção",
        cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
        Icon: Tag,
      };
    case "customer":
      return {
        label: "Cliente",
        cls: "bg-teal-500/15 text-teal-300 border-teal-500/30",
        Icon: UserPlus,
      };
    case "navigation":
    default:
      return {
        label: "Painel Admin",
        cls: "bg-white/10 text-white/75 border-white/15",
        Icon: Activity,
      };
  }
}

export default function LiveTenantModal({
  tenant,
  presence,
  accessToken,
  onClose,
}: LiveTenantModalProps) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<LiveSummary | null>(null);
  const [events, setEvents] = useState<LiveActivityEvent[]>([]);
  const [filterTab, setFilterTab] = useState<"all" | "orders" | "admin">("all");

  const prevCatalogRef = useRef<CatalogSnapshotLight | null>(null);
  const prevStoreOpenRef = useRef<boolean | null>(null);

  const pushRealtimeEvents = useCallback((incoming: LiveActivityEvent[]) => {
    if (incoming.length === 0) return;
    setEvents((prev) => {
      const seen = new Set(prev.map((e) => e.id));
      const fresh = incoming.filter((e) => !seen.has(e.id));
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev]
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, 80);
    });
  }, []);

  const fetchSnapshot = useCallback(
    async (silent = false) => {
      if (!tenant || !accessToken) return;
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const res = await fetch("/api/admin-subscriptions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            action: "live_activity",
            tenantId: tenant.tenant_id || undefined,
            email: tenant.email,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          summary?: LiveSummary;
          catalogSnapshot?: CatalogSnapshotLight;
          events?: LiveActivityEvent[];
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || "Erro ao buscar atividades da loja.");
        }

        const nextSummary = data.summary || null;
        const nextCat = data.catalogSnapshot || null;
        const nowIso = new Date().toISOString();

        // Detecta mudanças entre snapshots (novos itens no cardápio, loja aberta/fechada)
        const diffEvents: LiveActivityEvent[] = [];
        if (prevCatalogRef.current && nextCat) {
          diffEvents.push(...diffCatalogChanges(prevCatalogRef.current, nextCat, nowIso));
        }
        if (
          prevStoreOpenRef.current !== null &&
          nextSummary &&
          prevStoreOpenRef.current !== nextSummary.isOpen
        ) {
          diffEvents.push({
            id: `diff-open-${nowIso}`,
            kind: "store_status",
            title: nextSummary.isOpen ? "Loja foi aberta no painel" : "Loja foi fechada no painel",
            detail: "Mudança detectada ao vivo",
            timestamp: nowIso,
            realtime: true,
          });
        }

        if (nextCat) prevCatalogRef.current = nextCat;
        if (nextSummary) prevStoreOpenRef.current = nextSummary.isOpen;
        if (nextSummary) setSummary(nextSummary);

        const baseEvents = data.events || [];
        setEvents((prev) => {
          const liveOnly = prev.filter((e) => e.realtime);
          const mergedMap = new Map<string, LiveActivityEvent>();
          [...diffEvents, ...liveOnly, ...baseEvents].forEach((ev) => {
            if (!mergedMap.has(ev.id)) mergedMap.set(ev.id, ev);
          });
          return Array.from(mergedMap.values())
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
            .slice(0, 80);
        });
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : "Erro ao carregar monitor.");
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tenant, accessToken]
  );

  // Carregamento inicial + polling de consistência a cada 5s
  useEffect(() => {
    if (!tenant) return;
    prevCatalogRef.current = null;
    prevStoreOpenRef.current = null;

    const initId = window.setTimeout(() => {
      void fetchSnapshot(false);
    }, 0);

    const pollId = window.setInterval(() => {
      void fetchSnapshot(true);
    }, 5000);

    return () => {
      window.clearTimeout(initId);
      window.clearInterval(pollId);
    };
  }, [tenant, fetchSnapshot]);

  // Escuta eventos ao vivo: Broadcast do Admin + Postgres Changes do Supabase
  useEffect(() => {
    const tid = tenant?.tenant_id;
    if (!isSupabaseConfigured || !tid) return;

    const unsubBus = subscribeLiveBus(tid, (ev) => {
      pushRealtimeEvents([ev]);
      void fetchSnapshot(true);
    });

    const channel = supabase
      .channel(`master-live-db-${tid}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `tenant_id=eq.${tid}` },
        (payload) => {
          const row = (payload.new || payload.old) as {
            id?: number;
            customer_name?: string;
            total?: number;
            status?: string;
            payment_method?: string;
          };
          const nowIso = new Date().toISOString();
          pushRealtimeEvents([
            {
              id: `rt-order-${payload.eventType}-${row?.id}-${nowIso}`,
              kind: payload.eventType === "UPDATE" ? "order_status" : "order",
              title:
                payload.eventType === "INSERT"
                  ? `Novo pedido #${row?.id} • ${row?.customer_name || "Cliente"}`
                  : payload.eventType === "DELETE"
                  ? `Pedido #${row?.id} excluído no painel`
                  : `Pedido #${row?.id} atualizado (${row?.status || ""})`,
              detail: `${row?.payment_method || "Online"} • Tempo Real`,
              timestamp: nowIso,
              amount: typeof row?.total === "number" ? row.total : null,
              realtime: true,
            },
          ]);
          void fetchSnapshot(true);
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "comanda_history", filter: `tenant_id=eq.${tid}` },
        (payload) => {
          const row = payload.new as {
            id?: number;
            details?: string;
            actor_email?: string;
            created_at?: string;
          };
          pushRealtimeEvents([
            {
              id: `rt-cmd-${row?.id || Date.now()}`,
              kind: "comanda",
              title: row?.details || "Movimentação em Comanda",
              detail: row?.actor_email ? `Por ${row.actor_email}` : "Balcão / Garçom",
              timestamp: row?.created_at || new Date().toISOString(),
              realtime: true,
            },
          ]);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "promotions", filter: `tenant_id=eq.${tid}` },
        (payload) => {
          const row = (payload.new || payload.old) as { id?: number; title?: string };
          pushRealtimeEvents([
            {
              id: `rt-promo-${row?.id}-${Date.now()}`,
              kind: "promotion",
              title:
                payload.eventType === "DELETE"
                  ? `Promoção removida: ${row?.title || ""}`
                  : `Promoção atualizada: ${row?.title || ""}`,
              detail: "Painel Admin • Promoções",
              timestamp: new Date().toISOString(),
              realtime: true,
            },
          ]);
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "tenants", filter: `id=eq.${tid}` },
        () => {
          void fetchSnapshot(true);
        }
      )
      .subscribe();

    return () => {
      unsubBus();
      supabase.removeChannel(channel);
    };
  }, [tenant?.tenant_id, pushRealtimeEvents, fetchSnapshot]);

  const filteredEvents = useMemo(() => {
    if (filterTab === "all") return events;
    if (filterTab === "orders") {
      return events.filter((e) =>
        e.kind === "order" || e.kind === "order_status" || e.kind === "comanda" || e.kind === "customer"
      );
    }
    return events.filter(
      (e) =>
        e.kind === "menu" ||
        e.kind === "store_status" ||
        e.kind === "stock" ||
        e.kind === "delivery" ||
        e.kind === "theme" ||
        e.kind === "promotion" ||
        e.kind === "navigation"
    );
  }, [events, filterTab]);

  if (!tenant) return null;

  const publicHref = tenant.slug ? `/${tenant.slug}` : "/";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 font-sans-montserrat"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-3xl bg-[#141416] border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3 bg-[#101012]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white p-1 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
              {tenant.logo_url ? (
                <img src={tenant.logo_url} alt={tenant.name} className="w-full h-full object-contain rounded-xl" />
              ) : (
                <Store className="h-6 w-6 text-slate-700" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white truncate">
                  {tenant.name}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-black text-emerald-400">
                  <Radio className="h-3 w-3 animate-pulse" />
                  AO VIVO
                </span>
              </div>
              <p className="text-xs text-white/50 truncate">{tenant.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={publicHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 px-3 py-2 text-xs font-bold text-sky-400 hover:bg-sky-500/25 transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Ver Vitrine</span>
            </a>

            <button
              type="button"
              onClick={() => void fetchSnapshot(true)}
              disabled={refreshing}
              aria-label="Sincronizar"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.05] border border-white/[0.08] text-white/70 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.05] border border-white/[0.08] text-white/60 hover:text-white transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Presença ao vivo do dono no /admin */}
        <div className="px-5 py-3 border-b border-white/[0.06] bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
          {presence ? (
            <div className="flex items-center gap-2.5 text-xs">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="font-bold text-emerald-300">
                Dono online no Painel Admin agora
              </span>
              <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 text-[11px] font-black text-emerald-300">
                Tela: {presence.pageLabel}
              </span>
              {presence.lastAction && (
                <span className="text-white/60 hidden sm:inline">
                  • Última ação: {presence.lastAction}
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-white/50">
              <span className="h-2 w-2 rounded-full bg-white/30 shrink-0" />
              <span>
                Nenhuma aba do /admin aberta neste instante • monitorando banco e novas ações em tempo real
              </span>
            </div>
          )}
        </div>

        {/* Mini KPIs */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 px-5 py-3.5 border-b border-white/[0.06]">
            <div className="rounded-2xl bg-black/30 border border-white/[0.06] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">Pedidos Hoje</p>
              <p className="text-lg font-black text-white mt-0.5">{summary.ordersTodayCount}</p>
            </div>
            <div className="rounded-2xl bg-black/30 border border-white/[0.06] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">Cardápio</p>
              <p className="text-sm font-black text-[#FF7A00] mt-1">
                {summary.productsCount} itens ({summary.categoriesCount} cat.)
              </p>
            </div>
            <div className="rounded-2xl bg-black/30 border border-white/[0.06] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">Loja</p>
              <p className={`text-sm font-black mt-1 ${summary.isOpen ? "text-emerald-400" : "text-rose-400"}`}>
                {summary.isOpen ? "Aberta" : "Fechada"}
              </p>
            </div>
            <div className="rounded-2xl bg-black/30 border border-white/[0.06] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">Clientes</p>
              <p className="text-lg font-black text-white mt-0.5">{summary.customersCount}</p>
            </div>
          </div>
        )}

        {/* Abas de filtro */}
        <div className="px-5 pt-3 flex items-center gap-2">
          {[
            { id: "all", label: "Tudo" },
            { id: "orders", label: "Pedidos & Comandas" },
            { id: "admin", label: "Ações no Painel Admin" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id as "all" | "orders" | "admin")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                filterTab === tab.id
                  ? "bg-[#FF7A00] border-[#FF7A00] text-white"
                  : "bg-white/[0.04] border-white/[0.08] text-white/60 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Feed Cronológico */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-white/50">
              <Loader2 className="h-6 w-6 animate-spin text-[#FF7A00]" />
              <p className="text-xs">Carregando atividades em tempo real...</p>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="rounded-2xl bg-black/25 border border-white/[0.06] p-8 text-center space-y-2">
              <Activity className="h-8 w-8 text-white/25 mx-auto" />
              <p className="text-xs text-white/50">
                Nenhuma atividade recente encontrada para este filtro ainda. Assim que o restaurante agir no painel ou receber um pedido, aparecerá aqui ao vivo.
              </p>
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const meta = getKindMeta(ev.kind);
              const Icon = meta.Icon;
              return (
                <div
                  key={ev.id}
                  className={`rounded-2xl border p-3.5 flex items-start justify-between gap-3 transition ${
                    ev.realtime
                      ? "bg-emerald-500/[0.06] border-emerald-500/25"
                      : "bg-[#19191d] border-white/[0.06]"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.cls}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-md border px-1.5 py-0.5 text-[9px] font-black uppercase ${meta.cls}`}>
                          {meta.label}
                        </span>
                        {ev.realtime && (
                          <span className="rounded-md bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 text-[9px] font-black uppercase">
                            AGORA
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-white mt-1 break-words">
                        {ev.title}
                      </p>
                      <p className="text-[11px] text-white/50 mt-0.5 break-words">{ev.detail}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <p className="text-[10px] font-mono text-white/40">
                      {formatTimeBR(ev.timestamp)}
                    </p>
                    {typeof ev.amount === "number" && ev.amount > 0 && (
                      <p className="text-xs font-black text-emerald-400">
                        {formatCurrency(ev.amount)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
