import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export const MASTER_ADMIN_EMAIL = "jonatan.jc1919@gmail.com";
export const DEFAULT_MONTHLY_PRICE_BRL = 41;

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

export function isMasterAdminEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase() === MASTER_ADMIN_EMAIL;
}

function getSupabaseUrlFromEnv(): string {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  return rawUrl.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
}

export function getSupabaseAdminClient(): SupabaseClient {
  const url = getSupabaseUrlFromEnv();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!url || !serviceKey) {
    throw new Error(
      "Variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não configuradas no servidor."
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getSupabasePublicAuthClient(): SupabaseClient | null {
  const url = getSupabaseUrlFromEnv();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "").trim();
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function decodeJwtPayloadUnsafe(token: string): { exp?: number; iss?: string } | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64, "base64").toString("utf8");
    return JSON.parse(json) as { exp?: number; iss?: string };
  } catch {
    return null;
  }
}

function createAuthError(message: string, code: string) {
  return Object.assign(new Error(message), { statusCode: 401, code });
}

export function parseJsonBody<T = Record<string, unknown>>(req: ApiRequest): T {
  if (!req.body) return {} as T;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body) as T;
    } catch {
      return {} as T;
    }
  }
  return req.body as T;
}

export async function requireAuthenticatedUser(
  req: ApiRequest
): Promise<{ supabaseAdmin: SupabaseClient; user: User }> {
  const authHeaderRaw = req.headers.authorization || req.headers.Authorization;
  const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;

  if (!authHeader) {
    throw createAuthError(
      "Token de autenticação ausente no cabeçalho Authorization.",
      "AUTH_HEADER_MISSING"
    );
  }

  if (!/^bearer\s+/i.test(authHeader)) {
    throw createAuthError(
      "Formato do cabeçalho Authorization inválido (esperado: Bearer <token>).",
      "AUTH_HEADER_INVALID_FORMAT"
    );
  }

  const token = authHeader.replace(/^bearer\s+/i, "").trim();
  if (!token || token === "undefined" || token === "null") {
    throw createAuthError("Token de autenticação vazio ou inválido.", "AUTH_TOKEN_EMPTY");
  }

  const payload = decodeJwtPayloadUnsafe(token);
  const serverUrl = getSupabaseUrlFromEnv();
  if (payload?.iss && serverUrl) {
    try {
      const issHost = new URL(payload.iss).host.toLowerCase();
      const serverHost = new URL(serverUrl).host.toLowerCase();
      if (issHost && serverHost && issHost !== serverHost) {
        throw createAuthError(
          "Sessão inválida: token pertence a outro projeto Supabase. Verifique SUPABASE_URL / VITE_SUPABASE_URL.",
          "AUTH_PROJECT_MISMATCH"
        );
      }
    } catch (e) {
      if (e && typeof e === "object" && "statusCode" in e) throw e;
    }
  }

  if (payload?.exp && payload.exp * 1000 <= Date.now()) {
    throw createAuthError(
      "Sessão expirada. Atualize a sessão ou faça login novamente.",
      "AUTH_TOKEN_EXPIRED"
    );
  }

  const supabaseAdmin = getSupabaseAdminClient();
  let { data, error } = await supabaseAdmin.auth.getUser(token);

  if (error || !data?.user) {
    // Fallback com anon key caso SUPABASE_SERVICE_ROLE_KEY esteja desatualizada no ambiente
    const publicAuthClient = getSupabasePublicAuthClient();
    if (publicAuthClient) {
      const fallbackRes = await publicAuthClient.auth.getUser(token);
      if (!fallbackRes.error && fallbackRes.data?.user) {
        data = fallbackRes.data;
        error = null;
      }
    }
  }

  if (error || !data?.user) {
    const rawMsg = (error?.message || "").toLowerCase();
    if (rawMsg.includes("expired")) {
      throw createAuthError(
        "Sessão expirada. Atualize a sessão ou faça login novamente.",
        "AUTH_TOKEN_EXPIRED"
      );
    }
    throw createAuthError(
      `Sessão inválida ou expirada.${error?.message ? ` (${error.message})` : ""}`,
      "AUTH_TOKEN_INVALID"
    );
  }

  return { supabaseAdmin, user: data.user };
}

export function normalizeSlug(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface ResolvedTenantSub {
  tenant: {
    id: string;
    slug: string;
    name: string;
    owner_email: string;
    monthly_price: number | string | null;
  } | null;
  subscription: {
    user_id: string;
    email: string;
    tenant_id: string | null;
    status: "trial" | "active" | "expired";
    trial_ends_at: string | null;
    paid_at: string | null;
    subscription_expires_at: string | null;
    amount_paid: number | null;
    monthly_price: number | string | null;
    mp_payment_id: string | null;
    mp_qr_code: string | null;
    mp_qr_code_base64: string | null;
  } | null;
  monthlyPrice: number;
}

export async function resolveTenantAndSubscription(
  supabaseAdmin: SupabaseClient,
  userId: string,
  email: string
): Promise<ResolvedTenantSub> {
  const cleanEmail = email.trim().toLowerCase();

  let tenant: ResolvedTenantSub["tenant"] = null;

  const { data: byOwner } = await supabaseAdmin
    .from("tenants")
    .select("id, slug, name, owner_email, monthly_price")
    .ilike("owner_email", cleanEmail)
    .maybeSingle();

  if (byOwner) {
    tenant = byOwner as ResolvedTenantSub["tenant"];
  } else {
    const { data: adminRow } = await supabaseAdmin
      .from("admins")
      .select("tenant_id")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (adminRow?.tenant_id) {
      const { data: byAdminTenant } = await supabaseAdmin
        .from("tenants")
        .select("id, slug, name, owner_email, monthly_price")
        .eq("id", adminRow.tenant_id)
        .maybeSingle();
      if (byAdminTenant) {
        tenant = byAdminTenant as ResolvedTenantSub["tenant"];
      }
    }
  }

  let { data: sub } = await supabaseAdmin
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (!sub && tenant?.id) {
    const res = await supabaseAdmin
      .from("subscriptions")
      .select("*")
      .eq("tenant_id", tenant.id)
      .maybeSingle();
    sub = res.data;
  }

  if (!sub) {
    const res = await supabaseAdmin
      .from("subscriptions")
      .select("*")
      .ilike("email", cleanEmail)
      .maybeSingle();
    sub = res.data;
  }

  const rawPrice = Number(tenant?.monthly_price ?? sub?.monthly_price ?? DEFAULT_MONTHLY_PRICE_BRL);
  const monthlyPrice =
    Number.isFinite(rawPrice) && rawPrice > 0
      ? Number(rawPrice.toFixed(2))
      : DEFAULT_MONTHLY_PRICE_BRL;

  return {
    tenant,
    subscription: (sub as ResolvedTenantSub["subscription"]) || null,
    monthlyPrice,
  };
}
