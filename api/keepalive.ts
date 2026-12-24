import type { ApiRequest, ApiResponse } from "./_lib/supabaseAdmin.js";

function resolveSupabaseConfig(): { url: string; key: string } {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const url = rawUrl.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!url || !key) {
    throw new Error(
      "Credenciais do Supabase ausentes no servidor (configure SUPABASE_URL ou VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY ou VITE_SUPABASE_ANON_KEY)."
    );
  }

  return { url, key };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método não permitido." });
  }

  try {
    const cronSecret = (process.env.CRON_SECRET || "").trim();
    if (cronSecret) {
      const authHeaderRaw = req.headers.authorization || req.headers.Authorization;
      const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;
      const provided = (authHeader || "").replace(/^bearer\s+/i, "").trim();
      if (!provided || provided !== cronSecret) {
        return res.status(401).json({ ok: false, error: "Token CRON_SECRET inválido ou ausente." });
      }
    }

    const { url, key } = resolveSupabaseConfig();
    const startedAt = Date.now();

    const response = await fetch(`${url}/rest/v1/menu_catalog?select=id&limit=1`, {
      method: "GET",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      throw new Error(
        `Falha ao consultar Supabase (HTTP ${response.status})${bodyText ? `: ${bodyText}` : "."}`
      );
    }

    await response.json().catch(() => null);

    const latencyMs = Date.now() - startedAt;
    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      ok: true,
      service: "nuvora-food-keepalive",
      latencyMs,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      service: "nuvora-food-keepalive",
      error: err instanceof Error ? err.message : "Erro interno no keepalive.",
      timestamp: new Date().toISOString(),
    });
  }
}
