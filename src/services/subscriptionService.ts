import { isSupabaseConfigured, supabase } from "../services/supabase";
import type { SubscriptionStatus, UserSubscription } from "../types/database";

export const ADMIN_EMAIL = "jonatan.jc1919@gmail.com";
export const ACCESS_PRICE_BRL = 41;

export interface AccessEvaluation {
  hasAccess: boolean;
  isAdmin: boolean;
  status: SubscriptionStatus;
  trialRemainingLabel: string | null;
  monthlyPrice: number;
  subscription: UserSubscription | null;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return (email || "").trim().toLowerCase() === ADMIN_EMAIL;
}

function formatRemainingDuration(ms: number): string {
  if (ms <= 0) return "Expirado";
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

function resolveMonthlyPrice(
  tenantPrice?: number | string | null,
  subPrice?: number | string | null
): number {
  const num = Number(tenantPrice ?? subPrice ?? ACCESS_PRICE_BRL);
  if (Number.isFinite(num) && num > 0) return Number(num.toFixed(2));
  return ACCESS_PRICE_BRL;
}

export async function fetchUserAccessStatus(
  userId: string,
  email: string | null | undefined
): Promise<AccessEvaluation> {
  if (isAdminEmail(email)) {
    return {
      hasAccess: true,
      isAdmin: true,
      status: "active",
      trialRemainingLabel: null,
      monthlyPrice: ACCESS_PRICE_BRL,
      subscription: null,
    };
  }

  if (!isSupabaseConfigured) {
    return {
      hasAccess: true,
      isAdmin: false,
      status: "trial",
      trialRemainingLabel: "3d 0h",
      monthlyPrice: ACCESS_PRICE_BRL,
      subscription: null,
    };
  }

  const cleanEmail = (email || "").trim().toLowerCase();

  const [subByUserRes, tenantRes] = await Promise.all([
    supabase.from("subscriptions").select("*").eq("user_id", userId).maybeSingle(),
    cleanEmail
      ? supabase
          .from("tenants")
          .select("id, monthly_price")
          .ilike("owner_email", cleanEmail)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  let subData = subByUserRes.data as UserSubscription | null;

  if (!subData && cleanEmail) {
    const byEmail = await supabase
      .from("subscriptions")
      .select("*")
      .ilike("email", cleanEmail)
      .maybeSingle();
    if (!byEmail.error && byEmail.data) {
      subData = byEmail.data as UserSubscription;
    }
  }

  if (!subData && tenantRes.data?.id) {
    const byTenant = await supabase
      .from("subscriptions")
      .select("*")
      .eq("tenant_id", tenantRes.data.id)
      .maybeSingle();
    if (!byTenant.error && byTenant.data) {
      subData = byTenant.data as UserSubscription;
    }
  }

  if (subByUserRes.error) {
    const msg = subByUserRes.error.message.toLowerCase();
    // Caso a migration SaaS ainda não tenha sido executada no banco, não derruba o painel legado
    if (msg.includes("does not exist") || msg.includes("could not find the table")) {
      return {
        hasAccess: true,
        isAdmin: false,
        status: "active",
        trialRemainingLabel: null,
        monthlyPrice: ACCESS_PRICE_BRL,
        subscription: null,
      };
    }
    throw new Error(`Erro ao verificar assinatura: ${subByUserRes.error.message}`);
  }

  const monthlyPrice = resolveMonthlyPrice(
    tenantRes.data?.monthly_price,
    subData?.monthly_price
  );

  if (!subData) {
    return {
      hasAccess: false,
      isAdmin: false,
      status: "expired",
      trialRemainingLabel: null,
      monthlyPrice,
      subscription: null,
    };
  }

  const sub: UserSubscription = { ...subData, monthly_price: monthlyPrice };

  if (sub.status === "active") {
    const expiresIso =
      sub.subscription_expires_at ||
      (sub.paid_at
        ? new Date(Date.parse(sub.paid_at) + 30 * 86400_000).toISOString()
        : null);

    if (expiresIso) {
      const diff = Date.parse(expiresIso) - Date.now();
      if (!Number.isFinite(diff) || diff <= 0) {
        return {
          hasAccess: false,
          isAdmin: false,
          status: "expired",
          trialRemainingLabel: null,
          monthlyPrice,
          subscription: sub,
        };
      }
      return {
        hasAccess: true,
        isAdmin: false,
        status: "active",
        trialRemainingLabel: formatRemainingDuration(diff),
        monthlyPrice,
        subscription: { ...sub, subscription_expires_at: expiresIso },
      };
    }

    return {
      hasAccess: true,
      isAdmin: false,
      status: "active",
      trialRemainingLabel: null,
      monthlyPrice,
      subscription: sub,
    };
  }

  if (sub.status === "trial") {
    const endsAt = Date.parse(sub.trial_ends_at);
    const diff = endsAt - Date.now();
    if (Number.isFinite(diff) && diff > 0) {
      return {
        hasAccess: true,
        isAdmin: false,
        status: "trial",
        trialRemainingLabel: formatRemainingDuration(diff),
        monthlyPrice,
        subscription: sub,
      };
    }
  }

  return {
    hasAccess: false,
    isAdmin: false,
    status: "expired",
    trialRemainingLabel: null,
    monthlyPrice,
    subscription: sub,
  };
}

export interface CreatePixResponse {
  alreadyActive?: boolean;
  paymentId?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  amount?: number;
  error?: string;
}

function isValidJwtString(token: string | null | undefined): token is string {
  const clean = (token || "").trim();
  return Boolean(clean && clean !== "undefined" && clean !== "null");
}

async function getFreshAccessToken(
  fallbackToken?: string,
  forceRefresh = false
): Promise<string> {
  if (!isSupabaseConfigured) {
    if (isValidJwtString(fallbackToken)) return fallbackToken;
    throw new Error("Supabase não configurado.");
  }

  if (forceRefresh) {
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && isValidJwtString(data.session?.access_token)) {
      return data.session.access_token;
    }
    throw new Error("Sua sessão expirou. Faça login novamente para gerar o Pix.");
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const expiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0;
  const isNearExpiry = !expiresAtMs || expiresAtMs - Date.now() < 90_000;

  if (isValidJwtString(session?.access_token) && !isNearExpiry) {
    return session.access_token;
  }

  const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
  if (!refreshErr && isValidJwtString(refreshed.session?.access_token)) {
    return refreshed.session.access_token;
  }

  if (isValidJwtString(session?.access_token)) {
    return session.access_token;
  }

  if (isValidJwtString(fallbackToken)) {
    return fallbackToken;
  }

  throw new Error("Sessão inválida ou expirada. Faça login novamente.");
}

async function postAuthorizedPixEndpoint<T extends { error?: string }>(
  endpoint: string,
  fallbackToken?: string,
  body?: Record<string, unknown>
): Promise<T> {
  const execute = async (token: string) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = (await res.json().catch(() => ({}))) as T;
    return { res, payload };
  };

  let token = await getFreshAccessToken(fallbackToken, false);
  let { res, payload } = await execute(token);

  // Se o servidor ainda retornar 401 (ex.: token recém-expirado), tenta refresh único
  if (res.status === 401 && isSupabaseConfigured) {
    try {
      token = await getFreshAccessToken(fallbackToken, true);
      ({ res, payload } = await execute(token));
    } catch {
      // Mantém resposta original de erro se refresh falhar
    }
  }

  if (!res.ok) {
    throw new Error(payload.error || `Erro na requisição (${res.status}).`);
  }

  return payload;
}

export async function createMercadoPagoPix(
  accessToken?: string
): Promise<CreatePixResponse> {
  return postAuthorizedPixEndpoint<CreatePixResponse>("/api/create-pix", accessToken);
}

export interface CheckPixResponse {
  paid: boolean;
  status: string;
  mpStatus?: string;
  error?: string;
}

export async function checkMercadoPagoPix(
  accessToken?: string,
  paymentId?: string | null
): Promise<CheckPixResponse> {
  return postAuthorizedPixEndpoint<CheckPixResponse>("/api/check-pix", accessToken, {
    paymentId: paymentId || undefined,
  });
}
