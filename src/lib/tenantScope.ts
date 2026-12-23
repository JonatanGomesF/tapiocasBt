import type { TenantRecord } from "../types/database";

export type ActiveTenantSnapshot = Partial<TenantRecord> & {
  id: string;
  slug: string;
  name: string;
};

const DEFAULT_SLUG = "tapiocas-bt";

let currentTenant: ActiveTenantSnapshot | null = null;
const listeners = new Set<(tenant: ActiveTenantSnapshot | null) => void>();

export const ACTIVE_TENANT_EVENT = "nuvora-active-tenant-changed";

function inferSlugFromWindowLocation(): string {
  if (typeof window === "undefined") return "";
  const pathname = window.location.pathname || "/";
  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/garcom") ||
    pathname.startsWith("/master")
  ) {
    return "";
  }
  const rMatch = /^\/r\/([^/]+)/i.exec(pathname);
  if (rMatch?.[1]) return rMatch[1].trim().toLowerCase();

  const rootMatch = /^\/([^/]+)/.exec(pathname);
  if (rootMatch?.[1]) return rootMatch[1].trim().toLowerCase();

  return DEFAULT_SLUG;
}

export function getActiveTenant(): ActiveTenantSnapshot | null {
  return currentTenant;
}

export function getActiveTenantId(): string | null {
  return currentTenant?.id || null;
}

export function getActiveTenantSlug(): string {
  return currentTenant?.slug || inferSlugFromWindowLocation() || DEFAULT_SLUG;
}

export function isDefaultPrimaryTenant(): boolean {
  if (currentTenant) {
    return currentTenant.slug.toLowerCase() === DEFAULT_SLUG;
  }
  return inferSlugFromWindowLocation() === DEFAULT_SLUG;
}

export function getTenantStorageKey(baseKey: string): string {
  const slug = getActiveTenantSlug();
  return `${baseKey}__${slug}`;
}

export function setActiveTenant(tenant: ActiveTenantSnapshot | null): void {
  currentTenant = tenant;
  listeners.forEach((cb) => {
    try {
      cb(tenant);
    } catch {
      // ignore
    }
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ACTIVE_TENANT_EVENT, { detail: tenant }));
  }
}

export function subscribeActiveTenant(
  callback: (tenant: ActiveTenantSnapshot | null) => void
): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function patchActiveTenantMenuCatalog(menuCatalog: ActiveTenantSnapshot["menu_catalog"]): void {
  if (!currentTenant) return;
  currentTenant = {
    ...currentTenant,
    menu_catalog: menuCatalog,
  };
}
