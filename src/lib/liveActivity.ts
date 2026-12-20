import { supabase, isSupabaseConfigured } from "../services/supabase";
import { getActiveTenantId, getActiveTenantSlug } from "./tenantScope";

export type LiveActivityKind =
  | "order"
  | "order_status"
  | "comanda"
  | "menu"
  | "store_status"
  | "promotion"
  | "customer"
  | "delivery"
  | "stock"
  | "theme"
  | "navigation";

export interface LiveActivityEvent {
  id: string;
  kind: LiveActivityKind;
  title: string;
  detail: string;
  timestamp: string;
  actor?: string;
  amount?: number | null;
  realtime?: boolean;
}

export interface TenantPresenceInfo {
  tenantId: string;
  slug?: string;
  email: string;
  pageLabel: string;
  pathname: string;
  onlineAt: string;
  lastAction?: string;
  lastActionAt?: string;
}

export interface CatalogDiffItem {
  id: number;
  name: string;
  price?: number;
  categoryId?: string;
  available?: boolean;
}

export interface CatalogSnapshotLight {
  categories: Array<{ id: string; name: string }>;
  products: CatalogDiffItem[];
}

const PRESENCE_CHANNEL_NAME = "nuvora-master-presence";
const LIVE_BUS_CHANNEL_NAME = "nuvora-master-live-bus";

let adminPresenceChannel: ReturnType<typeof supabase.channel> | null = null;
let adminBusChannel: ReturnType<typeof supabase.channel> | null = null;
let adminBusSubscribed = false;
let currentPresencePayload: TenantPresenceInfo | null = null;

function isInsideAdminArea(): boolean {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname || "";
  return (
    p.startsWith("/admin") ||
    /^\/([^/]+)\/admin(?:\/.*)?$/i.test(p) ||
    /^\/r\/([^/]+)\/admin(?:\/.*)?$/i.test(p) ||
    p.startsWith("/garcom") ||
    /^\/([^/]+)\/garcom(?:\/.*)?$/i.test(p)
  );
}

function ensureAdminBusChannel() {
  if (!isSupabaseConfigured) return null;
  if (!adminBusChannel) {
    adminBusChannel = supabase.channel(LIVE_BUS_CHANNEL_NAME);
    adminBusChannel.subscribe((status) => {
      adminBusSubscribed = status === "SUBSCRIBED";
    });
  }
  return adminBusChannel;
}

export async function syncAdminPresence(
  tenantId: string | null | undefined,
  email: string,
  pageLabel: string,
  pathname: string
): Promise<void> {
  if (!isSupabaseConfigured || !tenantId || !email) return;

  ensureAdminBusChannel();

  const payload: TenantPresenceInfo = {
    tenantId,
    slug: getActiveTenantSlug(),
    email: email.trim().toLowerCase(),
    pageLabel,
    pathname,
    onlineAt: new Date().toISOString(),
    lastAction: currentPresencePayload?.lastAction,
    lastActionAt: currentPresencePayload?.lastActionAt,
  };
  currentPresencePayload = payload;

  if (!adminPresenceChannel) {
    const ch = supabase.channel(PRESENCE_CHANNEL_NAME, {
      config: { presence: { key: tenantId } },
    });
    adminPresenceChannel = ch;
    ch.subscribe(async (status) => {
      if (status === "SUBSCRIBED" && currentPresencePayload) {
        await ch.track(currentPresencePayload).catch(() => {});
      }
    });
  } else {
    await adminPresenceChannel.track(payload).catch(() => {});
  }
}

export function stopAdminPresence(): void {
  currentPresencePayload = null;
  if (adminPresenceChannel) {
    try {
      void adminPresenceChannel.untrack();
      supabase.removeChannel(adminPresenceChannel);
    } catch {
      // ignore
    }
    adminPresenceChannel = null;
  }
  if (adminBusChannel) {
    try {
      supabase.removeChannel(adminBusChannel);
    } catch {
      // ignore
    }
    adminBusChannel = null;
    adminBusSubscribed = false;
  }
}

export function emitTenantLiveAction(params: {
  kind: LiveActivityKind;
  title: string;
  detail: string;
  tenantId?: string | null;
  actor?: string;
}): void {
  if (!isSupabaseConfigured || !isInsideAdminArea()) return;
  const tenantId = params.tenantId || getActiveTenantId();
  if (!tenantId) return;

  const nowIso = new Date().toISOString();
  const event: LiveActivityEvent & { tenantId: string } = {
    id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tenantId,
    kind: params.kind,
    title: params.title,
    detail: params.detail,
    timestamp: nowIso,
    actor: params.actor || currentPresencePayload?.email || "Painel Admin",
    realtime: true,
  };

  if (currentPresencePayload && adminPresenceChannel) {
    currentPresencePayload = {
      ...currentPresencePayload,
      lastAction: params.title,
      lastActionAt: nowIso,
    };
    void adminPresenceChannel.track(currentPresencePayload).catch(() => {});
  }

  const ch = ensureAdminBusChannel();
  if (!ch) return;
  if (adminBusSubscribed) {
    void ch
      .send({
        type: "broadcast",
        event: "tenant-admin-action",
        payload: event,
      })
      .catch(() => {});
  } else {
    window.setTimeout(() => {
      if (adminBusChannel) {
        void adminBusChannel
          .send({
            type: "broadcast",
            event: "tenant-admin-action",
            payload: event,
          })
          .catch(() => {});
      }
    }, 600);
  }
}

export function subscribeMasterPresence(
  onChange: (presenceByTenantId: Record<string, TenantPresenceInfo>) => void
): () => void {
  if (!isSupabaseConfigured) {
    onChange({});
    return () => {};
  }

  const ch = supabase.channel(`${PRESENCE_CHANNEL_NAME}`, {
    config: { presence: { key: "master-observer" } },
  });

  const emitState = () => {
    const raw = ch.presenceState<TenantPresenceInfo>();
    const map: Record<string, TenantPresenceInfo> = {};
    Object.entries(raw).forEach(([key, entries]) => {
      if (key === "master-observer" || !Array.isArray(entries) || entries.length === 0) return;
      const latest = entries[entries.length - 1];
      if (latest?.tenantId) {
        map[latest.tenantId] = latest;
      }
    });
    onChange(map);
  };

  ch.on("presence", { event: "sync" }, emitState)
    .on("presence", { event: "join" }, emitState)
    .on("presence", { event: "leave" }, emitState)
    .subscribe();

  return () => {
    try {
      supabase.removeChannel(ch);
    } catch {
      // ignore
    }
  };
}

export function subscribeLiveBus(
  tenantId: string,
  onEvent: (event: LiveActivityEvent) => void
): () => void {
  if (!isSupabaseConfigured || !tenantId) return () => {};

  const ch = supabase
    .channel(`${LIVE_BUS_CHANNEL_NAME}-master-${tenantId}`)
    .on("broadcast", { event: "tenant-admin-action" }, (msg) => {
      const p = (msg as { payload?: LiveActivityEvent & { tenantId?: string } }).payload;
      if (!p || p.tenantId !== tenantId) return;
      onEvent({ ...p, realtime: true });
    })
    .subscribe();

  return () => {
    try {
      supabase.removeChannel(ch);
    } catch {
      // ignore
    }
  };
}

export function diffCatalogChanges(
  prev: CatalogSnapshotLight | null,
  next: CatalogSnapshotLight | null,
  timestampIso: string
): LiveActivityEvent[] {
  if (!prev || !next) return [];
  const events: LiveActivityEvent[] = [];

  const prevCatIds = new Set(prev.categories.map((c) => c.id));
  const nextCatIds = new Set(next.categories.map((c) => c.id));
  next.categories.forEach((c) => {
    if (!prevCatIds.has(c.id)) {
      events.push({
        id: `diff-cat-add-${c.id}-${timestampIso}`,
        kind: "menu",
        title: `Categoria criada no Cardápio: ${c.name}`,
        detail: "Adicionada pelo dono no Painel Admin",
        timestamp: timestampIso,
        realtime: true,
      });
    }
  });
  prev.categories.forEach((c) => {
    if (!nextCatIds.has(c.id)) {
      events.push({
        id: `diff-cat-del-${c.id}-${timestampIso}`,
        kind: "menu",
        title: `Categoria removida: ${c.name}`,
        detail: "Removida do cardápio",
        timestamp: timestampIso,
        realtime: true,
      });
    }
  });

  const prevProdMap = new Map(prev.products.map((p) => [p.id, p]));
  const nextProdMap = new Map(next.products.map((p) => [p.id, p]));

  next.products.forEach((p) => {
    const oldP = prevProdMap.get(p.id);
    if (!oldP) {
      events.push({
        id: `diff-prod-add-${p.id}-${timestampIso}`,
        kind: "menu",
        title: `Novo item no Cardápio: ${p.name}`,
        detail: `Preço: R$ ${Number(p.price || 0).toFixed(2)}`,
        timestamp: timestampIso,
        amount: p.price ?? null,
        realtime: true,
      });
    } else if (
      oldP.name !== p.name ||
      Number(oldP.price || 0) !== Number(p.price || 0) ||
      oldP.categoryId !== p.categoryId ||
      oldP.available !== p.available
    ) {
      events.push({
        id: `diff-prod-upd-${p.id}-${timestampIso}`,
        kind: "menu",
        title: `Item atualizado no Cardápio: ${p.name}`,
        detail:
          oldP.available !== p.available
            ? p.available === false
              ? "Item pausado / indisponível"
              : "Item reativado no cardápio"
            : `Valor atual: R$ ${Number(p.price || 0).toFixed(2)}`,
        timestamp: timestampIso,
        amount: p.price ?? null,
        realtime: true,
      });
    }
  });

  prev.products.forEach((p) => {
    if (!nextProdMap.has(p.id)) {
      events.push({
        id: `diff-prod-del-${p.id}-${timestampIso}`,
        kind: "menu",
        title: `Item removido do Cardápio: ${p.name}`,
        detail: "Excluído pelo painel admin",
        timestamp: timestampIso,
        realtime: true,
      });
    }
  });

  return events;
}
