import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  getActiveTenant,
  getActiveTenantId,
  getActiveTenantSlug,
  getTenantStorageKey,
  isDefaultPrimaryTenant,
} from "./tenantScope";
import { emitTenantLiveAction } from "./liveActivity";

export const PRODUCT_AVAILABILITY_KEY = "tapiocas_bt_product_availability";
export const CATEGORY_AVAILABILITY_KEY = "tapiocas_bt_category_availability";
export const PRODUCT_AVAILABILITY_EVENT = "tapiocas-bt-product-availability-updated";
const AVAILABILITY_THEME_ROW_ID = 4;

export type ProductAvailabilityMap = Record<number, boolean>;
export type CategoryAvailabilityMap = Record<string, boolean>;

export type AvailabilitySnapshot = {
  products: ProductAvailabilityMap;
  categories: CategoryAvailabilityMap;
};

type ProductAvailabilityRow = {
  product_id: number;
  available: boolean;
};

const memoryBySlug = new Map<string, AvailabilitySnapshot>();
let isAvailabilityChannelSubscribed = false;
let subscribedTenantKey: string | null = null;
let pendingAvailabilityBroadcast = false;

const localAvailabilityBroadcast =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("nuvora_availability_bus")
    : null;

if (localAvailabilityBroadcast) {
  localAvailabilityBroadcast.onmessage = (event) => {
    if (event.data?.slug && event.data.slug !== getActiveTenantSlug()) return;

    if (event.data?.snapshot) {
      const snap = event.data.snapshot as AvailabilitySnapshot;
      saveLocalSnapshot(snap, false);
      notifyAvailabilitySubscribers();
    } else if (event.data?.availability) {
      const products = event.data.availability as ProductAvailabilityMap;
      saveLocalSnapshot({ products, categories: getCategoryAvailability() }, false);
      notifyAvailabilitySubscribers();
    }
  };
}

export function getProductAvailability(): ProductAvailabilityMap {
  const slug = getActiveTenantSlug();
  const cached = memoryBySlug.get(slug);
  if (cached) return cached.products;

  const activeAvail = getActiveTenant()?.product_availability as Partial<AvailabilitySnapshot> | undefined;
  if (activeAvail?.products && typeof activeAvail.products === "object") {
    return activeAvail.products;
  }

  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(getTenantStorageKey(PRODUCT_AVAILABILITY_KEY));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getCategoryAvailability(): CategoryAvailabilityMap {
  const slug = getActiveTenantSlug();
  const cached = memoryBySlug.get(slug);
  if (cached) return cached.categories;

  const activeAvail = getActiveTenant()?.product_availability as Partial<AvailabilitySnapshot> | undefined;
  if (activeAvail?.categories && typeof activeAvail.categories === "object") {
    return activeAvail.categories;
  }

  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(getTenantStorageKey(CATEGORY_AVAILABILITY_KEY));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function notifyProductAvailabilityUpdated(snapshot: AvailabilitySnapshot) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PRODUCT_AVAILABILITY_EVENT, { detail: snapshot }));
}

const availabilitySubscribers = new Set<() => void>();
let globalAvailabilityChannel: ReturnType<typeof supabase.channel> | null = null;

function notifyAvailabilitySubscribers() {
  availabilitySubscribers.forEach((callback) => {
    try {
      callback();
    } catch {
      // ignore
    }
  });
}

function saveLocalSnapshot(snapshot: AvailabilitySnapshot, broadcastAcrossTabs = true) {
  const slug = getActiveTenantSlug();
  memoryBySlug.set(slug, snapshot);

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(
        getTenantStorageKey(PRODUCT_AVAILABILITY_KEY),
        JSON.stringify(snapshot.products)
      );
      localStorage.setItem(
        getTenantStorageKey(CATEGORY_AVAILABILITY_KEY),
        JSON.stringify(snapshot.categories)
      );
    } catch {
      // ignore
    }
  }

  notifyProductAvailabilityUpdated(snapshot);
  if (broadcastAcrossTabs && localAvailabilityBroadcast) {
    try {
      localAvailabilityBroadcast.postMessage({ slug, snapshot });
    } catch {
      // ignore
    }
  }
}

function rowsToAvailability(rows: ProductAvailabilityRow[]): ProductAvailabilityMap {
  return rows.reduce<ProductAvailabilityMap>((acc, row) => {
    acc[row.product_id] = row.available;
    return acc;
  }, {});
}

export async function fetchAvailabilitySnapshot(): Promise<AvailabilitySnapshot> {
  const currentProducts = getProductAvailability();
  const currentCategories = getCategoryAvailability();
  const tenantId = getActiveTenantId();

  if (!isSupabaseConfigured) {
    return { products: currentProducts, categories: currentCategories };
  }

  try {
    let mergedProducts = { ...currentProducts };
    let mergedCategories = { ...currentCategories };

    if (tenantId) {
      const [prodRes, tenantRes] = await Promise.all([
        supabase
          .from("product_availability")
          .select("product_id, available")
          .eq("tenant_id", tenantId),
        supabase
          .from("tenants")
          .select("product_availability")
          .eq("id", tenantId)
          .maybeSingle(),
      ]);

      if (!prodRes.error && Array.isArray(prodRes.data)) {
        mergedProducts = { ...mergedProducts, ...rowsToAvailability(prodRes.data) };
      }

      const tAvail = tenantRes.data?.product_availability as Partial<AvailabilitySnapshot> | undefined;
      if (tAvail && typeof tAvail === "object") {
        if (tAvail.products && typeof tAvail.products === "object") {
          mergedProducts = { ...mergedProducts, ...tAvail.products };
        }
        if (tAvail.categories && typeof tAvail.categories === "object") {
          mergedCategories = { ...mergedCategories, ...tAvail.categories };
        }
      }
    } else if (isDefaultPrimaryTenant()) {
      const [prodRes, catThemeRes] = await Promise.all([
        supabase.from("product_availability").select("product_id, available"),
        supabase
          .from("site_theme")
          .select("theme_data")
          .eq("id", AVAILABILITY_THEME_ROW_ID)
          .maybeSingle(),
      ]);

      if (!prodRes.error && Array.isArray(prodRes.data)) {
        mergedProducts = { ...mergedProducts, ...rowsToAvailability(prodRes.data) };
      }

      if (!catThemeRes.error && catThemeRes.data?.theme_data) {
        const themeData = catThemeRes.data.theme_data as Partial<AvailabilitySnapshot>;
        if (themeData.products && typeof themeData.products === "object") {
          mergedProducts = { ...mergedProducts, ...themeData.products };
        }
        if (themeData.categories && typeof themeData.categories === "object") {
          mergedCategories = { ...mergedCategories, ...themeData.categories };
        }
      }
    }

    const snapshot: AvailabilitySnapshot = {
      products: mergedProducts,
      categories: mergedCategories,
    };
    saveLocalSnapshot(snapshot, false);
    return snapshot;
  } catch (error) {
    console.warn("Nao foi possivel carregar disponibilidade do Supabase.", error);
    return { products: currentProducts, categories: currentCategories };
  }
}

export async function fetchProductAvailability(): Promise<ProductAvailabilityMap> {
  const snap = await fetchAvailabilitySnapshot();
  return snap.products;
}

export async function fetchCategoryAvailability(): Promise<CategoryAvailabilityMap> {
  const snap = await fetchAvailabilitySnapshot();
  return snap.categories;
}

function sendAvailabilityBroadcastSignal(snapshot: AvailabilitySnapshot) {
  if (!globalAvailabilityChannel) return;
  if (!isAvailabilityChannelSubscribed) {
    pendingAvailabilityBroadcast = true;
    return;
  }
  globalAvailabilityChannel
    .send({
      type: "broadcast",
      event: "availability-updated",
      payload: { slug: getActiveTenantSlug(), snapshot, timestamp: Date.now() },
    })
    .catch(() => {});
}

async function persistLightweightSnapshot(
  nextProducts: ProductAvailabilityMap,
  nextCategories: CategoryAvailabilityMap,
  productIdsToUpsert: Array<{ product_id: number; available: boolean }>
): Promise<{ success: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  const tenantId = getActiveTenantId();
  let errorMsg: string | undefined;

  if (!isSupabaseConfigured) {
    return { success: false };
  }

  try {
    if (tenantId) {
      const { error: tenantErr } = await supabase
        .from("tenants")
        .update({
          product_availability: {
            categories: nextCategories,
            products: nextProducts,
            updated_at: nowIso,
          },
          updated_at: nowIso,
        })
        .eq("id", tenantId);
      if (tenantErr) errorMsg = tenantErr.message;

      if (productIdsToUpsert.length > 0) {
        const rows = productIdsToUpsert.map((item) => ({
          tenant_id: tenantId,
          product_id: item.product_id,
          available: item.available,
          updated_at: nowIso,
        }));
        const { error: prodError } = await supabase
          .from("product_availability")
          .upsert(rows, { onConflict: "tenant_id,product_id" });
        if (prodError && !errorMsg) errorMsg = prodError.message;
      }
    }

    if (isDefaultPrimaryTenant() && !tenantId) {
      const { error: themeError } = await supabase.from("site_theme").upsert({
        id: AVAILABILITY_THEME_ROW_ID,
        theme_data: {
          categories: nextCategories,
          products: nextProducts,
          updated_at: nowIso,
        },
        updated_at: nowIso,
      });
      if (themeError) errorMsg = themeError.message;
    }
  } catch (err: unknown) {
    if (!errorMsg) errorMsg = err instanceof Error ? err.message : String(err);
  }

  return { success: !errorMsg, error: errorMsg };
}

export async function setProductsAvailabilityBatch(
  updates: Record<number, boolean>
): Promise<{ products: ProductAvailabilityMap; success: boolean; error?: string }> {
  const entries = Object.entries(updates);
  const currentProducts = getProductAvailability();
  const currentCategories = getCategoryAvailability();

  if (entries.length === 0) {
    return { products: currentProducts, success: true };
  }

  const nextProducts: ProductAvailabilityMap = { ...currentProducts };
  const productRows = entries.map(([idStr, available]) => {
    const product_id = Number(idStr);
    nextProducts[product_id] = available;
    return { product_id, available };
  });

  const snapshot: AvailabilitySnapshot = {
    products: nextProducts,
    categories: currentCategories,
  };

  saveLocalSnapshot(snapshot);
  notifyAvailabilitySubscribers();

  const res = await persistLightweightSnapshot(nextProducts, currentCategories, productRows);

  try {
    ensureAvailabilityChannel();
    if (res.success) {
      sendAvailabilityBroadcastSignal(snapshot);
      emitTenantLiveAction({
        kind: "stock",
        title: "Alterou disponibilidade de itens no Estoque",
        detail: `${entries.length} item(ns) atualizado(s)`,
      });
    }
  } catch {
    // ignore
  }

  return { products: nextProducts, success: res.success, error: res.error };
}

export async function setProductAvailability(
  productId: number,
  available: boolean
): Promise<ProductAvailabilityMap> {
  const res = await setProductsAvailabilityBatch({ [productId]: available });
  return res.products;
}

export async function setCategoryAvailability(
  categoryId: string,
  available: boolean,
  productUpdates: Record<number, boolean> = {}
): Promise<{ snapshot: AvailabilitySnapshot; success: boolean; error?: string }> {
  const currentProducts = getProductAvailability();
  const currentCategories = getCategoryAvailability();

  const nextCategories: CategoryAvailabilityMap = {
    ...currentCategories,
    [categoryId]: available,
  };

  const nextProducts: ProductAvailabilityMap = { ...currentProducts };
  const productRows = Object.entries(productUpdates).map(([idStr, prodAvail]) => {
    const product_id = Number(idStr);
    nextProducts[product_id] = prodAvail;
    return { product_id, available: prodAvail };
  });

  const snapshot: AvailabilitySnapshot = {
    products: nextProducts,
    categories: nextCategories,
  };

  saveLocalSnapshot(snapshot);
  notifyAvailabilitySubscribers();

  const res = await persistLightweightSnapshot(nextProducts, nextCategories, productRows);

  try {
    ensureAvailabilityChannel();
    if (res.success) {
      sendAvailabilityBroadcastSignal(snapshot);
      emitTenantLiveAction({
        kind: "stock",
        title: available ? "Reativou categoria no Estoque" : "Pausou categoria no Estoque",
        detail: `${categoryId} (${productRows.length} item(ns))`,
      });
    }
  } catch {
    // ignore
  }

  return { snapshot, success: res.success, error: res.error };
}

function ensureAvailabilityChannel() {
  const tenantKey = getActiveTenantId() || getActiveTenantSlug();
  if (typeof window === "undefined") return;
  if (globalAvailabilityChannel && subscribedTenantKey === tenantKey) return;

  if (globalAvailabilityChannel) {
    try {
      supabase.removeChannel(globalAvailabilityChannel);
    } catch {
      // ignore
    }
    globalAvailabilityChannel = null;
    isAvailabilityChannelSubscribed = false;
  }

  subscribedTenantKey = tenantKey;

  try {
    const tenantId = getActiveTenantId();
    const channel = supabase
      .channel(`product-availability-rt-${tenantKey}`, {
        config: { broadcast: { self: false } },
      })
      .on(
        "broadcast",
        { event: "availability-updated" },
        async (payload: {
          payload?: { slug?: string; snapshot?: AvailabilitySnapshot; next?: ProductAvailabilityMap };
        }) => {
          if (payload?.payload?.slug && payload.payload.slug !== getActiveTenantSlug()) return;
          if (payload?.payload?.snapshot) {
            saveLocalSnapshot(payload.payload.snapshot, false);
          } else if (payload?.payload?.next) {
            saveLocalSnapshot(
              { products: payload.payload.next, categories: getCategoryAvailability() },
              false
            );
          } else {
            await fetchAvailabilitySnapshot();
          }
          notifyAvailabilitySubscribers();
        }
      );

    if (tenantId) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tenants", filter: `id=eq.${tenantId}` },
        async () => {
          await fetchAvailabilitySnapshot();
          notifyAvailabilitySubscribers();
        }
      );
    } else {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "site_theme", filter: `id=eq.${AVAILABILITY_THEME_ROW_ID}` },
        async () => {
          await fetchAvailabilitySnapshot();
          notifyAvailabilitySubscribers();
        }
      );
    }

    globalAvailabilityChannel = channel.subscribe((status) => {
      isAvailabilityChannelSubscribed = status === "SUBSCRIBED";
      if (status === "SUBSCRIBED" && pendingAvailabilityBroadcast) {
        pendingAvailabilityBroadcast = false;
        sendAvailabilityBroadcastSignal({
          products: getProductAvailability(),
          categories: getCategoryAvailability(),
        });
      }
    });
  } catch (err) {
    console.warn("Nao foi possivel conectar canal de estoque:", err);
  }
}

export function subscribeProductAvailability(onChange: () => void) {
  availabilitySubscribers.add(onChange);
  ensureAvailabilityChannel();

  return () => {
    availabilitySubscribers.delete(onChange);
    if (availabilitySubscribers.size === 0 && globalAvailabilityChannel) {
      try {
        supabase.removeChannel(globalAvailabilityChannel);
      } catch {
        // ignore
      }
      globalAvailabilityChannel = null;
      subscribedTenantKey = null;
      isAvailabilityChannelSubscribed = false;
      pendingAvailabilityBroadcast = false;
    }
  };
}
