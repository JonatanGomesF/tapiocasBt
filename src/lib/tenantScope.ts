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

export function getActiveTenant(): ActiveTenantSnapshot | null {
  return currentTenant;
}

export function getActiveTenantId(): string | null {
  return currentTenant?.id || null;
}

export function getActiveTenantSlug(): string {
  return currentTenant?.slug || DEFAULT_SLUG;
}

export function isDefaultPrimaryTenant(): boolean {
  return getActiveTenantSlug().toLowerCase() === DEFAULT_SLUG;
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
