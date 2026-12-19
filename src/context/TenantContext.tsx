import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import { RESTAURANT_CONFIG } from "../config/restaurant";
import { setActiveTenant, type ActiveTenantSnapshot } from "../lib/tenantScope";
import { parseStaffRoute } from "../lib/staffRoutes";
import { isAdminEmail } from "../services/subscriptionService";
import type { PublicTenantPayload, TenantRecord } from "../types/database";

interface TenantContextValue {
  tenant: ActiveTenantSnapshot | null;
  tenantId: string | null;
  tenantSlug: string;
  subscriptionValid: boolean;
  tenantLoading: boolean;
  tenantNotFound: boolean;
  refreshTenant: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | null>(null);

function extractPublicSlug(pathname: string): string | null {
  if (parseStaffRoute(pathname).isStaff) {
    return null;
  }

  const rMatch = /^\/r\/([^/]+)/i.exec(pathname);
  if (rMatch?.[1]) return rMatch[1].trim().toLowerCase();

  const rootMatch = /^\/([^/]+)/.exec(pathname);
  if (rootMatch?.[1]) return rootMatch[1].trim().toLowerCase();

  return "";
}

function buildFallbackPrimaryTenant(): ActiveTenantSnapshot {
  return {
    id: "",
    slug: RESTAURANT_CONFIG.slug,
    name: RESTAURANT_CONFIG.name,
    logo_url: RESTAURANT_CONFIG.logoUrl,
    phone: RESTAURANT_CONFIG.phone,
    whatsapp_number: RESTAURANT_CONFIG.whatsappNumber,
    address_street: RESTAURANT_CONFIG.addressStreet,
    address_city_state: RESTAURANT_CONFIG.addressCityState,
    cep: RESTAURANT_CONFIG.cep,
    maps_url: RESTAURANT_CONFIG.mapsUrl,
  };
}

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [tenant, setTenant] = useState<ActiveTenantSnapshot | null>(null);
  const [subscriptionValid, setSubscriptionValid] = useState(true);
  const [tenantLoading, setTenantLoading] = useState(true);
  const [tenantNotFound, setTenantNotFound] = useState(false);

  const staffRoute = parseStaffRoute(location.pathname);
  const isStaffRoute = staffRoute.isStaff;

  const publicSlug = extractPublicSlug(location.pathname);

  const resolveTenant = useCallback(async () => {
    await Promise.resolve();
    setTenantLoading(true);
    setTenantNotFound(false);
    setActiveTenant(null);

    try {
      if (!isSupabaseConfigured) {
        const fallback = buildFallbackPrimaryTenant();
        setTenant(fallback);
        setActiveTenant(fallback);
        setSubscriptionValid(true);
        return;
      }

      if (isStaffRoute) {
        if (staffRoute.kind === "master") {
          setTenant(null);
          setActiveTenant(null);
          setSubscriptionValid(true);
          return;
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        const userEmail = (session?.user?.email || "").trim().toLowerCase();
        if (!userEmail) {
          // Quando acessa /:slug/admin/login ainda deslogado, carrega identidade daquela loja
          if (staffRoute.slug) {
            const { data } = await supabase.rpc("get_public_tenant_by_slug", {
              p_slug: staffRoute.slug,
            });
            const payload = data as PublicTenantPayload | null;
            if (payload?.found && payload.tenant) {
              setTenant(payload.tenant);
              setActiveTenant(payload.tenant);
              setSubscriptionValid(true);
              return;
            }
          }
          setTenant(null);
          setActiveTenant(null);
          setSubscriptionValid(true);
          return;
        }

        if (isAdminEmail(userEmail)) {
          setTenant(null);
          setActiveTenant(null);
          setSubscriptionValid(true);
          return;
        }

        // Busca tenant pelo owner_email ou pela tabela admins
        let resolved: TenantRecord | null = null;
        const { data: byOwner } = await supabase
          .from("tenants")
          .select("*")
          .ilike("owner_email", userEmail)
          .maybeSingle();

        if (byOwner) {
          resolved = byOwner as TenantRecord;
        } else {
          const { data: adminRow } = await supabase
            .from("admins")
            .select("tenant_id")
            .ilike("email", userEmail)
            .maybeSingle();

          if (adminRow?.tenant_id) {
            const { data: byTid } = await supabase
              .from("tenants")
              .select("*")
              .eq("id", adminRow.tenant_id)
              .maybeSingle();
            if (byTid) resolved = byTid as TenantRecord;
          }
        }

        if (resolved) {
          setTenant(resolved);
          setActiveTenant(resolved);
        } else if (userEmail === "betotaniasouza@gmail.com") {
          const fallback = buildFallbackPrimaryTenant();
          setTenant(fallback);
          setActiveTenant(fallback);
        } else {
          setTenant(null);
          setActiveTenant(null);
        }
        setSubscriptionValid(true);
        return;
      }

      // Rota pública (/, /:slug, /r/:slug)
      const { data, error } = await supabase.rpc("get_public_tenant_by_slug", {
        p_slug: publicSlug || null,
      });

      if (error) {
        // Caso a função RPC multi-tenant ainda não exista no banco, mantém fallback seguro apenas na rota raiz
        const msg = error.message.toLowerCase();
        if (
          (!publicSlug || publicSlug === RESTAURANT_CONFIG.slug) &&
          (msg.includes("could not find the function") || msg.includes("does not exist"))
        ) {
          const fallback = buildFallbackPrimaryTenant();
          setTenant(fallback);
          setActiveTenant(fallback);
          setSubscriptionValid(true);
          return;
        }
        console.warn("Erro ao carregar tenant público:", error.message);
        if (!publicSlug || publicSlug === RESTAURANT_CONFIG.slug) {
          const fallback = buildFallbackPrimaryTenant();
          setTenant(fallback);
          setActiveTenant(fallback);
          setSubscriptionValid(true);
          return;
        }
        setTenantNotFound(true);
        setTenant(null);
        setActiveTenant(null);
        return;
      }

      const payload = data as PublicTenantPayload | null;
      if (!payload || !payload.found || !payload.tenant) {
        if (!publicSlug) {
          const fallback = buildFallbackPrimaryTenant();
          setTenant(fallback);
          setActiveTenant(fallback);
          setSubscriptionValid(true);
          return;
        }
        setTenantNotFound(true);
        setTenant(null);
        setActiveTenant(null);
        setSubscriptionValid(false);
        return;
      }

      setTenant(payload.tenant);
      setActiveTenant(payload.tenant);
      setSubscriptionValid(Boolean(payload.subscription_valid));
    } finally {
      setTenantLoading(false);
    }
  }, [isStaffRoute, staffRoute.kind, staffRoute.slug, publicSlug]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void resolveTenant();
    });
    return () => {
      active = false;
    };
  }, [resolveTenant]);

  // Re-resolve imediatamente ao fazer login / logout no Auth (ex.: /admin/login -> /admin)
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        void resolveTenant();
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [resolveTenant]);

  // Realtime: escuta mudanças de assinatura/tenant em tempo real na rota pública
  useEffect(() => {
    if (!isSupabaseConfigured || !tenant?.id || isStaffRoute) return;

    const channel = supabase
      .channel(`tenant-public-sync-${tenant.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tenants",
          filter: `id=eq.${tenant.id}`,
        },
        () => {
          void resolveTenant();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenant?.id, isStaffRoute, resolveTenant]);

  return (
    <TenantContext.Provider
      value={{
        tenant,
        tenantId: tenant?.id || null,
        tenantSlug: tenant?.slug || publicSlug || RESTAURANT_CONFIG.slug,
        subscriptionValid,
        tenantLoading,
        tenantNotFound,
        refreshTenant: resolveTenant,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error("useTenant deve ser usado dentro de TenantProvider");
  }
  return ctx;
}
