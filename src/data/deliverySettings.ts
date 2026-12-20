import { RESTAURANT_CONFIG } from "../config/restaurant";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  getActiveTenant,
  getActiveTenantId,
  getTenantStorageKey,
  isDefaultPrimaryTenant,
} from "../lib/tenantScope";
import { emitTenantLiveAction } from "../lib/liveActivity";

export const DELIVERY_SETTINGS_STORAGE_KEY = "tapiocas_bt_delivery_settings";
const DELIVERY_THEME_ROW_ID = 5;

export type DeliveryRule = {
  id: number;
  minKm: number;
  maxKm: number | null;
  fee: number;
  label: string;
};

export type DeliverySettings = {
  baseFee: number;
  freeDistanceKm: number;
  storeAddress: string;
  storeCep?: string;
  rules: DeliveryRule[];
};

const DEFAULT_RULES: DeliveryRule[] = [
  { id: 1, minKm: 1, maxKm: 1, fee: 3, label: "Acima de 1km" },
  { id: 2, minKm: 2, maxKm: 3, fee: 4, label: "Acima de 3km" },
  { id: 3, minKm: 4, maxKm: 4, fee: 6, label: "Acima de 4km" },
  { id: 4, minKm: 5, maxKm: 6, fee: 9, label: "Acima de 5km" },
  { id: 5, minKm: 7, maxKm: null, fee: 12, label: "Acima de 7km" },
];

export function getDefaultDeliverySettings(): DeliverySettings {
  const active = getActiveTenant();
  if (!isDefaultPrimaryTenant()) {
    const addr = active
      ? [active.address_street, active.address_city_state].filter(Boolean).join(", ")
      : "";
    return {
      baseFee: 0,
      freeDistanceKm: 1,
      storeAddress: addr,
      storeCep: active?.cep || "",
      rules: structuredClone(DEFAULT_RULES),
    };
  }

  return {
    baseFee: 0,
    freeDistanceKm: 1,
    storeAddress: `${RESTAURANT_CONFIG.addressStreet}, ${RESTAURANT_CONFIG.addressCityState}`,
    storeCep: RESTAURANT_CONFIG.cep,
    rules: structuredClone(DEFAULT_RULES),
  };
}

export function getLocalDeliverySettings(): DeliverySettings {
  const def = getDefaultDeliverySettings();
  const activeSettings = getActiveTenant()?.delivery_settings as Partial<DeliverySettings> | undefined;
  if (activeSettings && Object.keys(activeSettings).length > 0) {
    return {
      ...def,
      ...activeSettings,
      rules:
        Array.isArray(activeSettings.rules) && activeSettings.rules.length > 0
          ? activeSettings.rules
          : def.rules,
    };
  }

  if (typeof localStorage === "undefined") return def;
  try {
    const raw = localStorage.getItem(getTenantStorageKey(DELIVERY_SETTINGS_STORAGE_KEY));
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<DeliverySettings>;
    return {
      ...def,
      ...parsed,
      rules: Array.isArray(parsed.rules) && parsed.rules.length > 0 ? parsed.rules : def.rules,
    };
  } catch {
    return def;
  }
}

export async function fetchDeliverySettings(): Promise<DeliverySettings> {
  const localFallback = getLocalDeliverySettings();
  if (!isSupabaseConfigured) return localFallback;

  const tenantId = getActiveTenantId();

  try {
    if (tenantId) {
      const { data, error } = await supabase
        .from("tenants")
        .select("delivery_settings")
        .eq("id", tenantId)
        .maybeSingle();

      if (!error && data?.delivery_settings && Object.keys(data.delivery_settings).length > 0) {
        const incoming = data.delivery_settings as Partial<DeliverySettings>;
        const def = getDefaultDeliverySettings();
        const merged: DeliverySettings = {
          ...def,
          ...incoming,
          rules: Array.isArray(incoming.rules) && incoming.rules.length > 0 ? incoming.rules : def.rules,
        };
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(
            getTenantStorageKey(DELIVERY_SETTINGS_STORAGE_KEY),
            JSON.stringify(merged)
          );
        }
        return merged;
      }
    } else if (isDefaultPrimaryTenant()) {
      const { data, error } = await supabase
        .from("site_theme")
        .select("theme_data")
        .eq("id", DELIVERY_THEME_ROW_ID)
        .maybeSingle();

      if (!error && data?.theme_data && typeof data.theme_data === "object") {
        const incoming = data.theme_data as Partial<DeliverySettings>;
        const def = getDefaultDeliverySettings();
        const merged: DeliverySettings = {
          ...def,
          ...incoming,
          rules: Array.isArray(incoming.rules) && incoming.rules.length > 0 ? incoming.rules : def.rules,
        };
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(
            getTenantStorageKey(DELIVERY_SETTINGS_STORAGE_KEY),
            JSON.stringify(merged)
          );
        }
        return merged;
      }
    }
  } catch {
    // fallback
  }

  return localFallback;
}

export async function saveDeliverySettings(settings: DeliverySettings): Promise<boolean> {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(
      getTenantStorageKey(DELIVERY_SETTINGS_STORAGE_KEY),
      JSON.stringify(settings)
    );
  }

  if (!isSupabaseConfigured) return true;

  const tenantId = getActiveTenantId();
  const nowIso = new Date().toISOString();

  try {
    if (tenantId) {
      const { error } = await supabase
        .from("tenants")
        .update({
          delivery_settings: settings,
          cep: settings.storeCep || "",
          updated_at: nowIso,
        })
        .eq("id", tenantId);
      if (error) return false;
      emitTenantLiveAction({
        kind: "delivery",
        title: "Atualizou Localidade e Taxas de Entrega",
        detail: `${settings.rules.length} faixas • CEP ${settings.storeCep || "-"}`,
        tenantId,
      });
    }

    if (isDefaultPrimaryTenant() && !tenantId) {
      const { error } = await supabase.from("site_theme").upsert({
        id: DELIVERY_THEME_ROW_ID,
        theme_data: settings,
        updated_at: nowIso,
      });
      return !error;
    }

    return true;
  } catch {
    return false;
  }
}

function getRoundedDistanceKm(distanceKm: number): number {
  return Math.max(0, Math.ceil(distanceKm));
}

export function calculateDeliveryFee(distanceKm: number, settings: DeliverySettings) {
  if (distanceKm <= settings.freeDistanceKm) return settings.baseFee;

  const roundedDistance = getRoundedDistanceKm(distanceKm);
  const matchingRule = settings.rules.find((rule) => {
    if (rule.maxKm === null) return roundedDistance >= rule.minKm;
    return roundedDistance >= rule.minKm && roundedDistance <= rule.maxKm;
  });

  return matchingRule?.fee ?? settings.rules.at(-1)?.fee ?? settings.baseFee;
}
