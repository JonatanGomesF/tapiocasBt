import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  getActiveTenant,
  getActiveTenantId,
  getActiveTenantSlug,
  getTenantStorageKey,
  isDefaultPrimaryTenant,
} from "./tenantScope";

export type BalcaoProduct = {
  id: string;
  name: string;
  price: number;
  category: string;
  description?: string;
  available?: boolean;
  isBalcaoOnly: true;
  created_at?: string;
};

export const BALCAO_STORAGE_KEY = "restaurant_modelo_balcao_products";
export const BALCAO_EVENT = "restaurant-modelo-balcao-products-updated";

const DEFAULT_BALCAO_PRODUCTS: BalcaoProduct[] = [
  {
    id: "balcao-1",
    name: "Cerveja Litrão (Skol / Brahma)",
    price: 14.0,
    category: "Bebidas",
    description: "Consumo exclusivo no local (garrafa retornável)",
    available: true,
    isBalcaoOnly: true,
  },
  {
    id: "balcao-2",
    name: "Cigarro (Maço)",
    price: 13.0,
    category: "Tabacaria",
    description: "Venda exclusiva no balcão (+18)",
    available: true,
    isBalcaoOnly: true,
  },
  {
    id: "balcao-3",
    name: "Dose de Cachaça Artesanal",
    price: 6.0,
    category: "Bebidas",
    description: "Dose no balcão",
    available: true,
    isBalcaoOnly: true,
  },
];

const subscribers = new Set<(products: BalcaoProduct[]) => void>();

function notifySubscribers(products: BalcaoProduct[]) {
  subscribers.forEach((fn) => {
    try {
      fn(products);
    } catch {
      // ignore
    }
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(BALCAO_EVENT, { detail: products }));
  }
}

const localBroadcast =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("nuvora_balcao_bus")
    : null;

if (localBroadcast) {
  localBroadcast.onmessage = (event) => {
    if (event.data?.slug && event.data.slug !== getActiveTenantSlug()) return;
    if (event.data?.products && Array.isArray(event.data.products)) {
      const items = event.data.products as BalcaoProduct[];
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(getTenantStorageKey(BALCAO_STORAGE_KEY), JSON.stringify(items));
        } catch {
          // ignore
        }
      }
      notifySubscribers(items);
    }
  };
}

export function getBalcaoProducts(): BalcaoProduct[] {
  const fromTenant = getActiveTenant()?.balcao_products;
  if (Array.isArray(fromTenant)) {
    return fromTenant as BalcaoProduct[];
  }

  const fallback = isDefaultPrimaryTenant() ? DEFAULT_BALCAO_PRODUCTS : [];
  if (typeof localStorage === "undefined") return fallback;

  try {
    const raw = localStorage.getItem(getTenantStorageKey(BALCAO_STORAGE_KEY));
    if (!raw) {
      localStorage.setItem(getTenantStorageKey(BALCAO_STORAGE_KEY), JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function saveLocalBalcaoProducts(products: BalcaoProduct[]): BalcaoProduct[] {
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(getTenantStorageKey(BALCAO_STORAGE_KEY), JSON.stringify(products));
    } catch (err) {
      console.warn("Aviso ao salvar produtos de balcão localmente:", err);
    }
  }
  notifySubscribers(products);
  if (localBroadcast) {
    try {
      localBroadcast.postMessage({ slug: getActiveTenantSlug(), products });
    } catch {
      // ignore
    }
  }
  return products;
}

export async function fetchBalcaoProducts(): Promise<BalcaoProduct[]> {
  if (!isSupabaseConfigured) return getBalcaoProducts();
  const tenantId = getActiveTenantId();

  try {
    if (tenantId) {
      const { data, error } = await supabase
        .from("tenants")
        .select("balcao_products")
        .eq("id", tenantId)
        .maybeSingle();

      if (!error && Array.isArray(data?.balcao_products)) {
        return saveLocalBalcaoProducts(data.balcao_products as BalcaoProduct[]);
      }
    } else if (isDefaultPrimaryTenant()) {
      const { data, error } = await supabase
        .from("site_theme")
        .select("theme_data")
        .eq("id", 3)
        .maybeSingle();

      if (!error && data?.theme_data && Array.isArray(data.theme_data.products)) {
        return saveLocalBalcaoProducts(data.theme_data.products);
      }
    }

    return getBalcaoProducts();
  } catch (err) {
    console.warn("Não foi possível carregar produtos de balcão do Supabase:", err);
    return getBalcaoProducts();
  }
}

export async function saveBalcaoProducts(products: BalcaoProduct[]): Promise<BalcaoProduct[]> {
  saveLocalBalcaoProducts(products);
  if (!isSupabaseConfigured) return products;

  const tenantId = getActiveTenantId();
  const nowIso = new Date().toISOString();

  try {
    if (tenantId) {
      await supabase
        .from("tenants")
        .update({
          balcao_products: products,
          updated_at: nowIso,
        })
        .eq("id", tenantId);
    } else if (isDefaultPrimaryTenant()) {
      await supabase.from("site_theme").upsert({
        id: 3,
        theme_data: {
          products,
          updated_at: nowIso,
        },
        updated_at: nowIso,
      });
    }
  } catch (err) {
    console.warn("Aviso ao sincronizar produtos de balcão com Supabase:", err);
  }

  return products;
}

export function subscribeBalcaoProducts(callback: (products: BalcaoProduct[]) => void): () => void {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}
