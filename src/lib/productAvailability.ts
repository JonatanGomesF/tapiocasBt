import { supabase } from "../services/supabase";

export const PRODUCT_AVAILABILITY_KEY = "restaurant_modelo_product_availability";
export const CATEGORY_AVAILABILITY_KEY = "restaurant_modelo_category_availability";
export const PRODUCT_AVAILABILITY_EVENT = "restaurant-modelo-product-availability-updated";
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

let inMemoryProducts: ProductAvailabilityMap | null = null;
let inMemoryCategories: CategoryAvailabilityMap | null = null;
let isAvailabilityChannelSubscribed = false;
let pendingAvailabilityBroadcast = false;

// ── BUS DE COMUNICAÇÃO LOCAL INSTANTÂNEA ENTRE ABAS ──
const localAvailabilityBroadcast =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("restaurant_modelo_availability_bus")
    : null;

if (localAvailabilityBroadcast) {
  localAvailabilityBroadcast.onmessage = (event) => {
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

const availabilitySubscribers = new Set<() => void>();
let globalAvailabilityChannel: ReturnType<typeof supabase.channel> | null = null;

function notifyAvailabilitySubscribers() {
  availabilitySubscribers.forEach((cb) => {
    try {
      cb();
    } catch (e) {
      console.error(e);
    }
  });
}

function notifyProductAvailabilityUpdated(snapshot?: AvailabilitySnapshot) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PRODUCT_AVAILABILITY_EVENT, { detail: snapshot }));
}

export function getProductAvailability(): ProductAvailabilityMap {
  if (inMemoryProducts) return inMemoryProducts;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PRODUCT_AVAILABILITY_KEY);
    const parsed = raw ? (JSON.parse(raw) as ProductAvailabilityMap) : {};
    inMemoryProducts = parsed;
    return parsed;
  } catch {
    return {};
  }
}

export function getCategoryAvailability(): CategoryAvailabilityMap {
  if (inMemoryCategories) return inMemoryCategories;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CATEGORY_AVAILABILITY_KEY);
    const parsed = raw ? (JSON.parse(raw) as CategoryAvailabilityMap) : {};
    inMemoryCategories = parsed;
    return parsed;
  } catch {
    return {};
  }
}

function saveLocalSnapshot(snapshot: AvailabilitySnapshot, broadcastAcrossTabs = true) {
  inMemoryProducts = snapshot.products;
  inMemoryCategories = snapshot.categories;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRODUCT_AVAILABILITY_KEY, JSON.stringify(snapshot.products));
    window.localStorage.setItem(CATEGORY_AVAILABILITY_KEY, JSON.stringify(snapshot.categories));
  } catch {
    // ignore
  }
  notifyProductAvailabilityUpdated(snapshot);
  if (broadcastAcrossTabs && localAvailabilityBroadcast) {
    try {
      localAvailabilityBroadcast.postMessage({ snapshot });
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

  try {
    const [prodRes, catThemeRes] = await Promise.all([
      supabase.from("product_availability").select("product_id, available"),
      supabase
        .from("site_theme")
        .select("theme_data")
        .eq("id", AVAILABILITY_THEME_ROW_ID)
        .maybeSingle(),
    ]);

    let mergedProducts = { ...currentProducts };
    if (!prodRes.error && Array.isArray(prodRes.data)) {
      mergedProducts = { ...mergedProducts, ...rowsToAvailability(prodRes.data) };
    }

    let mergedCategories = { ...currentCategories };
    if (!catThemeRes.error && catThemeRes.data?.theme_data) {
      const themeData = catThemeRes.data.theme_data as {
        categories?: CategoryAvailabilityMap;
        products?: ProductAvailabilityMap;
      };
      if (themeData.products && typeof themeData.products === "object") {
        mergedProducts = { ...mergedProducts, ...themeData.products };
      }
      if (themeData.categories && typeof themeData.categories === "object") {
        mergedCategories = { ...mergedCategories, ...themeData.categories };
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
      payload: { snapshot, timestamp: Date.now() },
    })
    .catch(() => {});
}

async function persistLightweightSnapshot(
  nextProducts: ProductAvailabilityMap,
  nextCategories: CategoryAvailabilityMap,
  productIdsToUpsert: Array<{ product_id: number; available: boolean }>
): Promise<{ success: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  let errorMsg: string | undefined;

  // 1. Grava registro leve (< 1 KB) em site_theme id=4 (categorias + produtos)
  try {
    const { error: themeError } = await supabase.from("site_theme").upsert({
      id: AVAILABILITY_THEME_ROW_ID,
      theme_data: {
        categories: nextCategories,
        products: nextProducts,
        updated_at: nowIso,
      },
      updated_at: nowIso,
    });
    if (themeError) {
      errorMsg = themeError.message;
    }
  } catch (err: unknown) {
    errorMsg = err instanceof Error ? err.message : String(err);
  }

  // 2. Sincroniza também na tabela product_availability em lote único
  if (productIdsToUpsert.length > 0) {
    try {
      const rows = productIdsToUpsert.map((item) => ({
        product_id: item.product_id,
        available: item.available,
        updated_at: nowIso,
      }));
      const { error: prodError } = await supabase
        .from("product_availability")
        .upsert(rows, { onConflict: "product_id" });
      if (prodError && !errorMsg) {
        errorMsg = prodError.message;
      }
    } catch (err: unknown) {
      if (!errorMsg) {
        errorMsg = err instanceof Error ? err.message : String(err);
      }
    }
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
    }
  } catch {
    // ignore
  }

  return { snapshot, success: res.success, error: res.error };
}

function ensureAvailabilityChannel() {
  if (typeof window === "undefined" || globalAvailabilityChannel) return;

  try {
    globalAvailabilityChannel = supabase
      .channel("product-availability-bus", {
        config: { broadcast: { self: false } },
      })
      .on(
        "broadcast",
        { event: "availability-updated" },
        async (payload: { payload?: { snapshot?: AvailabilitySnapshot; next?: ProductAvailabilityMap } }) => {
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
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "product_availability" },
        async () => {
          await fetchAvailabilitySnapshot();
          notifyAvailabilitySubscribers();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "site_theme", filter: `id=eq.${AVAILABILITY_THEME_ROW_ID}` },
        async () => {
          await fetchAvailabilitySnapshot();
          notifyAvailabilitySubscribers();
        }
      )
      .subscribe((status) => {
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
      isAvailabilityChannelSubscribed = false;
      pendingAvailabilityBroadcast = false;
    }
  };
}
