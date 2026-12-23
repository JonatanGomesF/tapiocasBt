import { products, type Product, type ProductExtra } from "../data/products";
import { getDefaultExtrasForProduct } from "../data/extras";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  getActiveTenant,
  getActiveTenantId,
  getActiveTenantSlug,
  getTenantStorageKey,
  isDefaultPrimaryTenant,
  patchActiveTenantMenuCatalog,
} from "./tenantScope";
import { emitTenantLiveAction } from "./liveActivity";

export type { ProductExtra };

export type MenuCategory = {
  id: string;
  name: string;
  order: number;
  available?: boolean;
};

export type MenuProduct = Product & {
  categoryId: string;
  order: number;
  available?: boolean;
  extras?: ProductExtra[];
};

export type MenuCatalog = {
  categories: MenuCategory[];
  products: MenuProduct[];
};

export const MENU_CATALOG_STORAGE_KEY = "tapiocas_bt_menu_catalog";
export const MENU_CATALOG_EVENT = "tapiocas-bt-menu-catalog-updated";
const DEFAULT_CATEGORY_ID = "tapiocas-salgadas";

const catalogBySlug = new Map<string, MenuCatalog>();
const lastRemoteUpdatedBySlug = new Map<string, string>();
let isRealtimeSubscribed = false;
let subscribedTenantKey: string | null = null;
let pendingBroadcast = false;

export function normalizeCatalog(catalog: MenuCatalog): MenuCatalog {
  const categories = [...(catalog.categories || [])].sort((a, b) => a.order - b.order);
  const normalizedProducts: MenuProduct[] = [...(catalog.products || [])]
    .map((p) => ({
      ...p,
      extras: Array.isArray(p.extras) ? p.extras : undefined,
    }))
    .sort((a, b) => a.order - b.order);

  return {
    categories,
    products: normalizedProducts,
  };
}

export function getDefaultMenuCatalog(): MenuCatalog {
  if (!isDefaultPrimaryTenant()) {
    return { categories: [], products: [] };
  }

  const categories: MenuCategory[] = [
    { id: "tapiocas-doces", name: "Tapiocas Doces", order: 0 },
    { id: "tapiocas-salgadas", name: "Tapiocas Salgadas", order: 1 },
  ];
  return normalizeCatalog({
    categories,
    products: products.map((product, index) => ({
      ...product,
      categoryId: product.categoryId || DEFAULT_CATEGORY_ID,
      order: index,
      extras: Array.isArray(product.extras)
        ? product.extras
        : getDefaultExtrasForProduct(product.categoryId || product.name),
    })),
  });
}

export function hasSavedMenuCatalog(): boolean {
  const slug = getActiveTenantSlug();
  if (catalogBySlug.has(slug)) return true;
  const active = getActiveTenant();
  if (active?.menu_catalog && Array.isArray((active.menu_catalog as Partial<MenuCatalog>).products)) {
    return true;
  }
  if (typeof localStorage === "undefined") return false;
  try {
    const raw = localStorage.getItem(getTenantStorageKey(MENU_CATALOG_STORAGE_KEY));
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<MenuCatalog>;
    return Array.isArray(parsed?.categories) && Array.isArray(parsed?.products);
  } catch {
    return false;
  }
}

function notifyMenuCatalogUpdated(catalog: MenuCatalog) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MENU_CATALOG_EVENT, { detail: catalog }));
}

export function getMenuCatalog(): MenuCatalog {
  const active = getActiveTenant();
  if (!active && isSupabaseConfigured) {
    return { categories: [], products: [] };
  }

  const slug = getActiveTenantSlug();
  const cached = catalogBySlug.get(slug);
  if (cached) return cached;

  const tenantCat = active?.menu_catalog as Partial<MenuCatalog> | undefined;
  if (
    tenantCat &&
    Array.isArray(tenantCat.categories) &&
    Array.isArray(tenantCat.products) &&
    (tenantCat.products.length > 0 || tenantCat.categories.length > 0 || !isDefaultPrimaryTenant())
  ) {
    const normalized = normalizeCatalog(tenantCat as MenuCatalog);
    catalogBySlug.set(slug, normalized);
    return normalized;
  }

  if (typeof localStorage === "undefined") return getDefaultMenuCatalog();

  try {
    const raw = localStorage.getItem(getTenantStorageKey(MENU_CATALOG_STORAGE_KEY));
    if (!raw) return getDefaultMenuCatalog();

    const parsed = JSON.parse(raw) as MenuCatalog;
    if (!Array.isArray(parsed?.categories) || !Array.isArray(parsed?.products)) {
      return getDefaultMenuCatalog();
    }

    const normalized = normalizeCatalog(parsed);
    catalogBySlug.set(slug, normalized);
    return normalized;
  } catch {
    return getDefaultMenuCatalog();
  }
}

const localBroadcast =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("nuvora_menu_catalog_bus")
    : null;

if (localBroadcast) {
  localBroadcast.onmessage = (event) => {
    const targetSlug = event.data?.slug;
    if (targetSlug && targetSlug !== getActiveTenantSlug()) return;

    if (event.data?.catalog) {
      const normalized = normalizeCatalog(event.data.catalog);
      catalogBySlug.set(getActiveTenantSlug(), normalized);
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(
            getTenantStorageKey(MENU_CATALOG_STORAGE_KEY),
            JSON.stringify(normalized)
          );
        } catch {
          // ignore
        }
      }
      notifyMenuCatalogUpdated(normalized);
      notifySubscribers(normalized);
    } else if (event.data?.sync) {
      void fetchMenuCatalog().then((latest) => notifySubscribers(latest));
    }
  };
}

export function saveLocalMenuCatalog(catalog: MenuCatalog, broadcastAcrossTabs = true): MenuCatalog {
  const slug = getActiveTenantSlug();
  const normalized = normalizeCatalog(catalog);
  catalogBySlug.set(slug, normalized);
  patchActiveTenantMenuCatalog(normalized);

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(
        getTenantStorageKey(MENU_CATALOG_STORAGE_KEY),
        JSON.stringify(normalized)
      );
    } catch {
      // ignore quota overflow
    }
  }

  notifyMenuCatalogUpdated(normalized);

  if (broadcastAcrossTabs && localBroadcast) {
    try {
      localBroadcast.postMessage({ slug, catalog: normalized });
    } catch {
      try {
        localBroadcast.postMessage({ slug, sync: true });
      } catch {
        // ignore
      }
    }
  }
  return normalized;
}

export async function fetchMenuCatalog(): Promise<MenuCatalog> {
  const slug = getActiveTenantSlug();
  const tenantId = getActiveTenantId();
  const active = getActiveTenant();

  if (!active && isSupabaseConfigured) {
    return { categories: [], products: [] };
  }

  try {
    if (isSupabaseConfigured && tenantId) {
      const { data, error } = await supabase
        .from("tenants")
        .select("menu_catalog, updated_at")
        .eq("id", tenantId)
        .maybeSingle();

      if (!error && data?.menu_catalog) {
        if (data.updated_at) {
          lastRemoteUpdatedBySlug.set(slug, String(data.updated_at));
        }
        const parsed = data.menu_catalog as MenuCatalog;
        if (
          Array.isArray(parsed?.categories) &&
          Array.isArray(parsed?.products) &&
          (parsed.products.length > 0 || parsed.categories.length > 0 || !isDefaultPrimaryTenant())
        ) {
          return saveLocalMenuCatalog(parsed, false);
        }
      }
    }

    if (isSupabaseConfigured && isDefaultPrimaryTenant()) {
      const { data, error } = await supabase
        .from("site_theme")
        .select("theme_data, updated_at")
        .eq("id", 2)
        .maybeSingle();

      if (!error && data?.theme_data) {
        if (data.updated_at) {
          lastRemoteUpdatedBySlug.set(slug, String(data.updated_at));
        }
        const parsed = (data.theme_data.catalog || data.theme_data) as MenuCatalog;
        if (Array.isArray(parsed?.categories) && Array.isArray(parsed?.products)) {
          return saveLocalMenuCatalog(parsed, false);
        }
      }
    }

    const tenantCat = active?.menu_catalog as Partial<MenuCatalog> | undefined;
    if (
      tenantCat &&
      Array.isArray(tenantCat.categories) &&
      Array.isArray(tenantCat.products) &&
      (tenantCat.products.length > 0 || tenantCat.categories.length > 0)
    ) {
      return saveLocalMenuCatalog(tenantCat as MenuCatalog, false);
    }

    return catalogBySlug.get(slug) ?? getMenuCatalog();
  } catch (error) {
    console.warn("Não foi possível carregar cardápio do Supabase:", error);
    return catalogBySlug.get(slug) ?? getMenuCatalog();
  }
}

export async function fetchMenuCatalogIfChanged(): Promise<MenuCatalog | null> {
  const slug = getActiveTenantSlug();
  const tenantId = getActiveTenantId();

  if (!catalogBySlug.has(slug)) {
    return fetchMenuCatalog();
  }

  if (!isSupabaseConfigured) return null;

  try {
    if (tenantId) {
      const { data, error } = await supabase
        .from("tenants")
        .select("updated_at")
        .eq("id", tenantId)
        .maybeSingle();

      if (error || !data?.updated_at) return null;
      const remoteTs = String(data.updated_at);
      if (lastRemoteUpdatedBySlug.get(slug) === remoteTs) {
        return null;
      }
      lastRemoteUpdatedBySlug.set(slug, remoteTs);

      const { data: fullRow } = await supabase
        .from("tenants")
        .select("menu_catalog")
        .eq("id", tenantId)
        .maybeSingle();

      const parsed = fullRow?.menu_catalog as MenuCatalog | undefined;
      if (parsed && Array.isArray(parsed.categories) && Array.isArray(parsed.products)) {
        return saveLocalMenuCatalog(parsed, false);
      }
      return null;
    }

    if (isDefaultPrimaryTenant()) {
      const { data, error } = await supabase
        .from("site_theme")
        .select("updated_at")
        .eq("id", 2)
        .maybeSingle();

      if (error || !data?.updated_at) return null;
      const remoteTs = String(data.updated_at);
      if (lastRemoteUpdatedBySlug.get(slug) === remoteTs) {
        return null;
      }
      lastRemoteUpdatedBySlug.set(slug, remoteTs);
      return fetchMenuCatalog();
    }

    return null;
  } catch {
    return null;
  }
}

function sendCatalogBroadcastSignal() {
  if (!globalRealtimeChannel) return;
  if (!isRealtimeSubscribed) {
    pendingBroadcast = true;
    return;
  }
  globalRealtimeChannel
    .send({
      type: "broadcast",
      event: "menu-catalog-updated",
      payload: { slug: getActiveTenantSlug(), timestamp: Date.now() },
    })
    .catch(() => {});
}

export async function saveMenuCatalog(catalog: MenuCatalog): Promise<{
  success: boolean;
  catalog: MenuCatalog;
  error?: string;
}> {
  const slug = getActiveTenantSlug();
  const tenantId = getActiveTenantId();
  const normalized = saveLocalMenuCatalog(catalog);
  const nowIso = new Date().toISOString();

  let savedToRemote = false;
  let remoteError: string | undefined;

  try {
    if (tenantId) {
      const { data: updatedRow, error: tenantErr } = await supabase
        .from("tenants")
        .update({
          menu_catalog: normalized,
          updated_at: nowIso,
        })
        .eq("id", tenantId)
        .select("id, updated_at")
        .maybeSingle();

      if (tenantErr) {
        remoteError = tenantErr.message;
      } else if (!updatedRow?.id) {
        remoteError = "Permissão negada ou restaurante não encontrado ao salvar no Supabase.";
      } else {
        savedToRemote = true;
        lastRemoteUpdatedBySlug.set(slug, String(updatedRow.updated_at || nowIso));
      }
    }

    if (isDefaultPrimaryTenant()) {
      const { error: themeError } = await supabase.from("site_theme").upsert({
        id: 2,
        theme_data: {
          catalog: normalized,
          updated_at: nowIso,
        },
        updated_at: nowIso,
      });

      if (!tenantId) {
        if (themeError) {
          remoteError = themeError.message;
        } else {
          savedToRemote = true;
          lastRemoteUpdatedBySlug.set(slug, nowIso);
        }
      }
    }
  } catch (err: unknown) {
    console.warn("Erro ao salvar cardápio no Supabase:", err);
    remoteError = err instanceof Error ? err.message : String(err);
  }

  notifySubscribers(normalized);

  try {
    ensureRealtimeSubscription();
    if (savedToRemote) {
      sendCatalogBroadcastSignal();
      emitTenantLiveAction({
        kind: "menu",
        title: "Cardápio atualizado no Painel Admin",
        detail: `${normalized.categories.length} categorias • ${normalized.products.length} itens`,
        tenantId,
      });
    }
  } catch (e) {
    console.warn("Aviso ao enviar broadcast realtime:", e);
  }

  return {
    success: savedToRemote,
    catalog: normalized,
    error: savedToRemote ? undefined : remoteError,
  };
}

const subscribers = new Set<(catalog: MenuCatalog) => void>();
let globalRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;

function notifySubscribers(catalog: MenuCatalog) {
  subscribers.forEach((callback) => {
    try {
      callback(catalog);
    } catch (e) {
      console.error("Erro no callback do realtime de cardápio:", e);
    }
  });
}

function ensureRealtimeSubscription() {
  const tenantKey = getActiveTenantId() || getActiveTenantSlug();
  if (typeof window === "undefined") return;
  if (globalRealtimeChannel && subscribedTenantKey === tenantKey) return;

  if (globalRealtimeChannel) {
    try {
      supabase.removeChannel(globalRealtimeChannel);
    } catch {
      // ignore
    }
    globalRealtimeChannel = null;
    isRealtimeSubscribed = false;
  }

  subscribedTenantKey = tenantKey;

  try {
    const tenantId = getActiveTenantId();
    const channel = supabase
      .channel(`menu-catalog-rt-${tenantKey}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "menu-catalog-updated" }, async (msg: { payload?: { slug?: string } }) => {
        if (msg?.payload?.slug && msg.payload.slug !== getActiveTenantSlug()) return;
        const latest = await fetchMenuCatalog();
        notifySubscribers(latest);
      });

    if (tenantId) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tenants", filter: `id=eq.${tenantId}` },
        async () => {
          const latest = await fetchMenuCatalog();
          notifySubscribers(latest);
        }
      );
    } else {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "site_theme", filter: "id=eq.2" },
        async () => {
          const latest = await fetchMenuCatalog();
          notifySubscribers(latest);
        }
      );
    }

    globalRealtimeChannel = channel.subscribe((status) => {
      isRealtimeSubscribed = status === "SUBSCRIBED";
      if (status === "SUBSCRIBED" && pendingBroadcast) {
        pendingBroadcast = false;
        sendCatalogBroadcastSignal();
      }
    });
  } catch (err) {
    console.warn("Não foi possível iniciar canal realtime do cardápio:", err);
  }
}

export function subscribeMenuCatalog(onChange: (catalog: MenuCatalog) => void) {
  subscribers.add(onChange);
  ensureRealtimeSubscription();

  return () => {
    subscribers.delete(onChange);
    if (subscribers.size === 0 && globalRealtimeChannel) {
      try {
        supabase.removeChannel(globalRealtimeChannel);
      } catch (err) {
        console.warn("Erro ao remover canal de realtime:", err);
      }
      globalRealtimeChannel = null;
      subscribedTenantKey = null;
      isRealtimeSubscribed = false;
      pendingBroadcast = false;
    }
  };
}

export async function resetMenuCatalog(): Promise<MenuCatalog> {
  const defaultCatalog = getDefaultMenuCatalog();
  await saveMenuCatalog(defaultCatalog);
  return defaultCatalog;
}

export function createCategoryId(name: string) {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return `${base || "categoria"}-${Date.now()}`;
}

export function createProductId(catalog: MenuCatalog) {
  const highestId = (catalog.products || []).reduce(
    (max, product) => Math.max(max, product.id),
    0
  );
  return highestId + 1;
}
