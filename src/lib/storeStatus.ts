import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  getActiveTenant,
  getActiveTenantId,
  getActiveTenantSlug,
  getTenantStorageKey,
  isDefaultPrimaryTenant,
} from "./tenantScope";
import { emitTenantLiveAction } from "./liveActivity";

export type DayKey = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type TimeShift = {
  open: string;
  close: string;
};

export type DaySchedule = {
  enabled: boolean;
  shifts: TimeShift[];
};

export type StoreScheduleMode = "manual" | "auto";

export type StoreStatusConfig = {
  mode: StoreScheduleMode;
  manualOpen: boolean;
  schedule: Record<DayKey, DaySchedule>;
  updatedAt?: string;
};

export const STORE_STATUS_STORAGE_KEY = "tapiocas_bt_store_status";
export const STORE_STATUS_EVENT = "tapiocas-bt-store-status-updated";
const STORE_STATUS_THEME_ROW_ID = 6;

export const WEEKDAYS: Array<{ key: DayKey; label: string; short: string }> = [
  { key: 0, label: "Domingo", short: "Dom" },
  { key: 1, label: "Segunda-feira", short: "Seg" },
  { key: 2, label: "Terça-feira", short: "Ter" },
  { key: 3, label: "Quarta-feira", short: "Qua" },
  { key: 4, label: "Quinta-feira", short: "Qui" },
  { key: 5, label: "Sexta-feira", short: "Sex" },
  { key: 6, label: "Sábado", short: "Sáb" },
];

export function getDefaultStoreStatusConfig(): StoreStatusConfig {
  return {
    mode: "manual",
    manualOpen: true,
    schedule: {
      0: { enabled: true, shifts: [{ open: "18:00", close: "23:30" }] },
      1: { enabled: false, shifts: [{ open: "18:00", close: "23:30" }] },
      2: { enabled: true, shifts: [{ open: "18:00", close: "23:30" }] },
      3: { enabled: true, shifts: [{ open: "18:00", close: "23:30" }] },
      4: { enabled: true, shifts: [{ open: "18:00", close: "23:30" }] },
      5: { enabled: true, shifts: [{ open: "18:00", close: "23:30" }] },
      6: { enabled: true, shifts: [{ open: "18:00", close: "23:30" }] },
    },
  };
}

function normalizeConfig(raw?: Partial<StoreStatusConfig> | null): StoreStatusConfig {
  const base = getDefaultStoreStatusConfig();
  if (!raw || typeof raw !== "object") return base;

  const schedule = { ...base.schedule };
  if (raw.schedule && typeof raw.schedule === "object") {
    for (const day of WEEKDAYS) {
      const incoming = (raw.schedule as Record<string, Partial<DaySchedule> | undefined>)[
        String(day.key)
      ];
      if (incoming && typeof incoming === "object") {
        const shifts = Array.isArray(incoming.shifts)
          ? incoming.shifts
              .filter((s) => s && typeof s.open === "string" && typeof s.close === "string")
              .map((s) => ({ open: s.open, close: s.close }))
          : base.schedule[day.key].shifts;
        schedule[day.key] = {
          enabled: typeof incoming.enabled === "boolean" ? incoming.enabled : base.schedule[day.key].enabled,
          shifts: shifts.length > 0 ? shifts : [{ open: "18:00", close: "23:30" }],
        };
      }
    }
  }

  return {
    mode: raw.mode === "auto" ? "auto" : "manual",
    manualOpen: typeof raw.manualOpen === "boolean" ? raw.manualOpen : true,
    schedule,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  };
}

function parseMinutes(hhmm: string, isEnd = false): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  const total = h * 60 + m;
  if (isEnd && total === 0) return 24 * 60;
  return total;
}

export function isWithinSchedule(
  schedule: Record<DayKey, DaySchedule>,
  now: Date = new Date()
): boolean {
  const currentDay = now.getDay() as DayKey;
  const prevDay = ((currentDay + 6) % 7) as DayKey;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todayConfig = schedule[currentDay];
  if (todayConfig?.enabled) {
    for (const shift of todayConfig.shifts || []) {
      const start = parseMinutes(shift.open, false);
      const end = parseMinutes(shift.close, true);
      if (start === null || end === null) continue;
      if (end > start) {
        if (nowMinutes >= start && nowMinutes < end) return true;
      } else if (end < start) {
        if (nowMinutes >= start) return true;
      }
    }
  }

  const yesterdayConfig = schedule[prevDay];
  if (yesterdayConfig?.enabled) {
    for (const shift of yesterdayConfig.shifts || []) {
      const start = parseMinutes(shift.open, false);
      const end = parseMinutes(shift.close, true);
      if (start === null || end === null) continue;
      if (end < start && nowMinutes < end) {
        return true;
      }
    }
  }

  return false;
}

export function isStoreCurrentlyOpen(
  config: StoreStatusConfig,
  now: Date = new Date()
): boolean {
  if (config.mode === "manual") {
    return Boolean(config.manualOpen);
  }
  return isWithinSchedule(config.schedule, now);
}

const memoryBySlug = new Map<string, StoreStatusConfig>();
const subscribers = new Set<(config: StoreStatusConfig) => void>();
let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let subscribedTenantKey: string | null = null;

function notifyAll(config: StoreStatusConfig) {
  subscribers.forEach((cb) => {
    try {
      cb(config);
    } catch {
      // ignore
    }
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORE_STATUS_EVENT, { detail: config }));
  }
}

const localBroadcast =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("nuvora_store_status_bus")
    : null;

if (localBroadcast) {
  localBroadcast.onmessage = (event) => {
    if (event.data?.slug && event.data.slug !== getActiveTenantSlug()) return;
    if (event.data?.config) {
      const normalized = normalizeConfig(event.data.config as Partial<StoreStatusConfig>);
      memoryBySlug.set(getActiveTenantSlug(), normalized);
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(
            getTenantStorageKey(STORE_STATUS_STORAGE_KEY),
            JSON.stringify(normalized)
          );
        } catch {
          // ignore
        }
      }
      notifyAll(normalized);
    }
  };
}

export function getStoreStatusConfig(): StoreStatusConfig {
  const slug = getActiveTenantSlug();
  const cached = memoryBySlug.get(slug);
  if (cached) return cached;

  const activeStatus = getActiveTenant()?.store_status as Partial<StoreStatusConfig> | undefined;
  if (activeStatus && Object.keys(activeStatus).length > 0) {
    const normalized = normalizeConfig(activeStatus);
    memoryBySlug.set(slug, normalized);
    return normalized;
  }

  if (typeof localStorage === "undefined") return getDefaultStoreStatusConfig();

  try {
    const raw = localStorage.getItem(getTenantStorageKey(STORE_STATUS_STORAGE_KEY));
    if (!raw) return getDefaultStoreStatusConfig();
    const parsed = normalizeConfig(JSON.parse(raw) as Partial<StoreStatusConfig>);
    memoryBySlug.set(slug, parsed);
    return parsed;
  } catch {
    return getDefaultStoreStatusConfig();
  }
}

export function saveLocalStoreStatusConfig(
  config: StoreStatusConfig,
  broadcastAcrossTabs = true
): StoreStatusConfig {
  const slug = getActiveTenantSlug();
  const normalized = normalizeConfig(config);
  memoryBySlug.set(slug, normalized);

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(
        getTenantStorageKey(STORE_STATUS_STORAGE_KEY),
        JSON.stringify(normalized)
      );
    } catch {
      // ignore
    }
  }

  notifyAll(normalized);

  if (broadcastAcrossTabs && localBroadcast) {
    try {
      localBroadcast.postMessage({ slug, config: normalized });
    } catch {
      // ignore
    }
  }

  return normalized;
}

export async function fetchStoreStatusConfig(): Promise<StoreStatusConfig> {
  if (!isSupabaseConfigured) {
    return getStoreStatusConfig();
  }

  const tenantId = getActiveTenantId();

  try {
    if (tenantId) {
      const { data, error } = await supabase
        .from("tenants")
        .select("store_status, updated_at")
        .eq("id", tenantId)
        .maybeSingle();

      if (!error && data?.store_status && typeof data.store_status === "object") {
        const merged = normalizeConfig({
          ...(data.store_status as Partial<StoreStatusConfig>),
          updatedAt: data.updated_at ? String(data.updated_at) : undefined,
        });
        return saveLocalStoreStatusConfig(merged, false);
      }
    } else if (isDefaultPrimaryTenant()) {
      const { data, error } = await supabase
        .from("site_theme")
        .select("theme_data, updated_at")
        .eq("id", STORE_STATUS_THEME_ROW_ID)
        .maybeSingle();

      if (!error && data?.theme_data && typeof data.theme_data === "object") {
        const merged = normalizeConfig({
          ...(data.theme_data as Partial<StoreStatusConfig>),
          updatedAt: data.updated_at ? String(data.updated_at) : undefined,
        });
        return saveLocalStoreStatusConfig(merged, false);
      }
    }
  } catch {
    // fallback
  }

  return memoryBySlug.get(getActiveTenantSlug()) ?? getStoreStatusConfig();
}

export async function saveStoreStatusConfig(
  config: StoreStatusConfig
): Promise<{ savedRemote: boolean; config: StoreStatusConfig; errorMessage?: string }> {
  const nowIso = new Date().toISOString();
  const normalized = saveLocalStoreStatusConfig({ ...config, updatedAt: nowIso }, true);

  if (!isSupabaseConfigured) {
    return { savedRemote: false, config: normalized };
  }

  const tenantId = getActiveTenantId();
  const effectiveOpen = isStoreCurrentlyOpen(normalized);

  try {
    let errMsg: string | undefined;

    if (tenantId) {
      const { error } = await supabase
        .from("tenants")
        .update({
          store_status: normalized,
          updated_at: nowIso,
        })
        .eq("id", tenantId);
      if (error) errMsg = error.message;
    }

    if (isDefaultPrimaryTenant() && !tenantId) {
      const [themeRes] = await Promise.all([
        supabase.from("site_theme").upsert({
          id: STORE_STATUS_THEME_ROW_ID,
          theme_data: normalized,
          updated_at: nowIso,
        }),
        supabase.from("restaurant_settings").upsert({
          id: 1,
          is_open: effectiveOpen,
          updated_at: nowIso,
        }),
      ]);
      if (themeRes.error) errMsg = themeRes.error.message;
    }

    if (errMsg) {
      return { savedRemote: false, config: normalized, errorMessage: errMsg };
    }

    try {
      const ch = realtimeChannel ?? supabase.channel(`nuvora-store-status-${tenantId || getActiveTenantSlug()}`);
      await ch.send({
        type: "broadcast",
        event: "store_status_changed",
        payload: { slug: getActiveTenantSlug(), config: normalized },
      });
      emitTenantLiveAction({
        kind: "store_status",
        title:
          normalized.mode === "auto"
            ? "Atualizou horários automáticos da loja"
            : normalized.manualOpen
            ? "Abriu a loja manualmente"
            : "Fechou a loja manualmente",
        detail: normalized.mode === "auto" ? "Modo automático por horário" : "Alteração imediata no painel",
        tenantId,
      });
    } catch {
      // ignore
    }

    return { savedRemote: true, config: normalized };
  } catch (err) {
    return {
      savedRemote: false,
      config: normalized,
      errorMessage: err instanceof Error ? err.message : "Erro ao salvar status da loja.",
    };
  }
}

export function subscribeStoreStatus(callback: (config: StoreStatusConfig) => void): () => void {
  subscribers.add(callback);

  const tenantKey = getActiveTenantId() || getActiveTenantSlug();
  if (isSupabaseConfigured && (!realtimeChannel || subscribedTenantKey !== tenantKey)) {
    if (realtimeChannel) {
      try {
        supabase.removeChannel(realtimeChannel);
      } catch {
        // ignore
      }
      realtimeChannel = null;
    }
    subscribedTenantKey = tenantKey;

    const tenantId = getActiveTenantId();
    const channel = supabase
      .channel(`nuvora-store-status-${tenantKey}`)
      .on(
        "broadcast",
        { event: "store_status_changed" },
        (payload: { payload?: { slug?: string; config?: Partial<StoreStatusConfig> } }) => {
          if (payload?.payload?.slug && payload.payload.slug !== getActiveTenantSlug()) return;
          if (payload?.payload?.config) {
            const normalized = normalizeConfig(payload.payload.config);
            saveLocalStoreStatusConfig(normalized, false);
          } else {
            void fetchStoreStatusConfig();
          }
        }
      );

    if (tenantId) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tenants", filter: `id=eq.${tenantId}` },
        (payload) => {
          const row = payload.new as { store_status?: Partial<StoreStatusConfig>; updated_at?: string } | undefined;
          if (row?.store_status) {
            const normalized = normalizeConfig({
              ...row.store_status,
              updatedAt: row.updated_at ? String(row.updated_at) : undefined,
            });
            saveLocalStoreStatusConfig(normalized, false);
          } else {
            void fetchStoreStatusConfig();
          }
        }
      );
    } else {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "site_theme", filter: `id=eq.${STORE_STATUS_THEME_ROW_ID}` },
        (payload) => {
          const row = payload.new as { theme_data?: Partial<StoreStatusConfig>; updated_at?: string } | undefined;
          if (row?.theme_data) {
            const normalized = normalizeConfig({
              ...row.theme_data,
              updatedAt: row.updated_at ? String(row.updated_at) : undefined,
            });
            saveLocalStoreStatusConfig(normalized, false);
          } else {
            void fetchStoreStatusConfig();
          }
        }
      );
    }

    realtimeChannel = channel.subscribe();
  }

  return () => {
    subscribers.delete(callback);
    if (subscribers.size === 0 && realtimeChannel) {
      supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
      subscribedTenantKey = null;
    }
  };
}
