import { products, type Product, type ProductExtra } from "../data/products";
import { getDefaultExtrasForProduct } from "../data/extras";
import { supabase } from "../services/supabase";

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

// Cache em memória impede perda do cardápio quando o localStorage excede a cota (~5MB com fotos base64)
let inMemoryCatalog: MenuCatalog | null = null;
let lastKnownRemoteUpdatedAt: string | null = null;
let isRealtimeSubscribed = false;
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
      extras: product.extras ?? getDefaultExtrasForProduct(product.categoryId || product.name),
    })),
  });
}

export function hasSavedMenuCatalog(): boolean {
  if (inMemoryCatalog) return true;
  if (typeof localStorage === "undefined") return false;
  try {
    const raw = localStorage.getItem(MENU_CATALOG_STORAGE_KEY);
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

/**
 * Retorna o cardápio atual em memória/localStorage ou o padrão caso ainda não exista.
 */
export function getMenuCatalog(): MenuCatalog {
  if (inMemoryCatalog) return inMemoryCatalog;
  if (typeof localStorage === "undefined") return getDefaultMenuCatalog();

  try {
    const raw = localStorage.getItem(MENU_CATALOG_STORAGE_KEY);
    if (!raw) return getDefaultMenuCatalog();

    const parsed = JSON.parse(raw) as MenuCatalog;
    if (!Array.isArray(parsed?.categories) || !Array.isArray(parsed?.products)) {
      return getDefaultMenuCatalog();
    }

    const normalized = normalizeCatalog(parsed);
    inMemoryCatalog = normalized;
    return normalized;
  } catch {
    return getDefaultMenuCatalog();
  }
}

// ── BUS DE COMUNICAÇÃO LOCAL INSTANTÂNEA ENTRE ABAS (BROADCASTCHANNEL) ──
const localBroadcast =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("restaurant_modelo_menu_catalog_bus")
    : null;

if (localBroadcast) {
  localBroadcast.onmessage = (event) => {
    if (event.data?.catalog) {
      const normalized = normalizeCatalog(event.data.catalog);
      inMemoryCatalog = normalized;
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(MENU_CATALOG_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore quota overflow; inMemoryCatalog já está atualizado
        }
      }
      notifyMenuCatalogUpdated(normalized);
      notifySubscribers(normalized);
    } else if (event.data?.sync) {
      fetchMenuCatalog().then((latest) => notifySubscribers(latest));
    }
  };
}

/**
 * Salva localmente (memória + localStorage) e emite evento de sincronização instantânea
 */
export function saveLocalMenuCatalog(catalog: MenuCatalog, broadcastAcrossTabs = true): MenuCatalog {
  const normalized = normalizeCatalog(catalog);
  inMemoryCatalog = normalized;

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(MENU_CATALOG_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Catálogo com muitas fotos base64 pode ultrapassar ~5MB do localStorage; mantém em memória sem falhar
    }
  }

  notifyMenuCatalogUpdated(normalized);

  if (broadcastAcrossTabs && localBroadcast) {
    try {
      localBroadcast.postMessage({ catalog: normalized });
    } catch {
      try {
        localBroadcast.postMessage({ sync: true });
      } catch {
        // ignore
      }
    }
  }
  return normalized;
}

/**
 * Busca o cardápio mais recente do Supabase (nuvem) e atualiza o cache local.
 */
export async function fetchMenuCatalog(): Promise<MenuCatalog> {
  try {
    const { data, error } = await supabase
      .from("site_theme")
      .select("theme_data, updated_at")
      .eq("id", 2)
      .maybeSingle();

    if (!error && data?.theme_data) {
      if (data.updated_at) {
        lastKnownRemoteUpdatedAt = String(data.updated_at);
      }
      const parsed = (data.theme_data.catalog || data.theme_data) as MenuCatalog;
      if (Array.isArray(parsed?.categories) && Array.isArray(parsed?.products)) {
        return saveLocalMenuCatalog(parsed, false);
      }
    }

    return inMemoryCatalog ?? getMenuCatalog();
  } catch (error) {
    console.warn("Não foi possível carregar cardápio do Supabase:", error);
    return inMemoryCatalog ?? getMenuCatalog();
  }
}

/**
 * Verifica apenas o timestamp updated_at (~120 bytes) antes de baixar os MBs de fotos do catálogo.
 */
export async function fetchMenuCatalogIfChanged(): Promise<MenuCatalog | null> {
  if (!inMemoryCatalog) {
    return fetchMenuCatalog();
  }
  try {
    const { data, error } = await supabase
      .from("site_theme")
      .select("updated_at")
      .eq("id", 2)
      .maybeSingle();

    if (error || !data?.updated_at) return null;
    const remoteTs = String(data.updated_at);
    if (lastKnownRemoteUpdatedAt && remoteTs === lastKnownRemoteUpdatedAt) {
      return null;
    }
    return fetchMenuCatalog();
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
      payload: { timestamp: Date.now() },
    })
    .catch((err) => console.warn("Aviso ao enviar broadcast realtime:", err));
}

/**
 * Salva o cardápio tanto localmente quanto no Supabase e notifica clientes em tempo real.
 */
export async function saveMenuCatalog(
  catalog: MenuCatalog
): Promise<{ success: boolean; catalog: MenuCatalog; error?: string }> {
  const normalized = saveLocalMenuCatalog(catalog);
  let savedToRemote = false;
  let remoteError: string | undefined;
  const nowIso = new Date().toISOString();

  try {
    const { error: themeError } = await supabase.from("site_theme").upsert({
      id: 2,
      theme_data: {
        catalog: normalized,
      },
      updated_at: nowIso,
    });

    if (themeError) {
      console.warn("Aviso ao sincronizar cardápio no site_theme (Supabase):", themeError.message);
      remoteError = themeError.message;
    } else {
      savedToRemote = true;
      lastKnownRemoteUpdatedAt = nowIso;
    }
  } catch (err: unknown) {
    console.warn("Erro ao salvar cardápio no Supabase:", err);
    remoteError = err instanceof Error ? err.message : String(err);
  }

  // Notifica assinantes locais da aba
  notifySubscribers(normalized);

  // Envia sinal leve (poucos bytes, nunca excede limite do WebSocket) após salvar no Supabase
  try {
    ensureRealtimeSubscription();
    if (savedToRemote) {
      sendCatalogBroadcastSignal();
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

// ── GERENCIADOR SINGLETON DE REALTIME PARA EVITAR ERRO DE CANAL DUPLICADO ──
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
  if (typeof window === "undefined" || globalRealtimeChannel) return;

  try {
    globalRealtimeChannel = supabase
      .channel("menu-catalog-realtime-bus", {
        config: {
          broadcast: { self: false },
        },
      })
      // 1. Escuta sinal leve via Broadcast WebSocket e busca estado oficial do Supabase
      .on("broadcast", { event: "menu-catalog-updated" }, async () => {
        const latest = await fetchMenuCatalog();
        notifySubscribers(latest);
      })
      // 2. Escuta alterações diretas no banco Postgres apenas na linha id=2
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "site_theme", filter: "id=eq.2" },
        async () => {
          const latest = await fetchMenuCatalog();
          notifySubscribers(latest);
        }
      )
      .subscribe((status) => {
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

/**
 * Registra um callback para ouvir alterações em tempo real do cardápio via Supabase
 */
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
      isRealtimeSubscribed = false;
      pendingBroadcast = false;
    }
  };
}

/**
 * Redefine o cardápio para os itens originais de fábrica
 */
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
