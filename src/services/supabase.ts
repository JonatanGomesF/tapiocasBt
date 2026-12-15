import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const supabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const UNCONFIGURED_ERROR = {
  message:
    "Banco de dados Supabase ainda não configurado. Preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env.",
  code: "SUPABASE_UNCONFIGURED",
};

function createUnconfiguredQueryBuilder() {
  const result = { data: null, count: 0, error: UNCONFIGURED_ERROR };
  const builder: Record<string, unknown> = {
    then(
      onFulfilled?: (value: typeof result) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };

  const chainMethods = [
    "select",
    "insert",
    "update",
    "upsert",
    "delete",
    "eq",
    "neq",
    "gt",
    "gte",
    "lt",
    "lte",
    "like",
    "ilike",
    "is",
    "in",
    "contains",
    "order",
    "limit",
    "range",
    "single",
    "maybeSingle",
  ];

  for (const method of chainMethods) {
    builder[method] = () => builder;
  }

  return builder;
}

function createUnconfiguredChannel() {
  const channel: Record<string, unknown> = {
    on: () => channel,
    subscribe: () => channel,
    unsubscribe: async () => "ok",
    send: async () => "ok",
  };
  return channel;
}

function createUnconfiguredClient(): SupabaseClient {
  const stub = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: async () => ({
        data: { user: null, session: null },
        error: { message: UNCONFIGURED_ERROR.message },
      }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
    },
    from: () => createUnconfiguredQueryBuilder(),
    rpc: async () => ({ data: null, error: UNCONFIGURED_ERROR }),
    channel: () => createUnconfiguredChannel(),
    removeChannel: async () => "ok",
  };

  return stub as unknown as SupabaseClient;
}

export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : createUnconfiguredClient();
