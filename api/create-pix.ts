import {
  isMasterAdminEmail,
  requireAuthenticatedUser,
  resolveTenantAndSubscription,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/supabaseAdmin.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  try {
    const { supabaseAdmin, user } = await requireAuthenticatedUser(req);
    const email = (user.email || "").trim().toLowerCase();

    if (isMasterAdminEmail(email)) {
      return res.status(200).json({ alreadyActive: true });
    }

    const mpAccessToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || "").trim();
    if (!mpAccessToken) {
      return res.status(500).json({
        error: "MERCADOPAGO_ACCESS_TOKEN não configurado nas variáveis de ambiente do servidor.",
      });
    }

    // Busca tenant + assinatura diretamente no banco para ler monthly_price seguro
    const { tenant, subscription, monthlyPrice } = await resolveTenantAndSubscription(
      supabaseAdmin,
      user.id,
      email
    );

    if (subscription?.status === "active") {
      const expiresMs = subscription.subscription_expires_at
        ? Date.parse(subscription.subscription_expires_at)
        : subscription.paid_at
        ? Date.parse(subscription.paid_at) + 30 * 86400_000
        : Infinity;

      if (Number.isFinite(expiresMs) ? expiresMs > Date.now() : true) {
        return res.status(200).json({ alreadyActive: true });
      }
    }

    const restaurantLabel = tenant?.name || "Restaurante";
    const idempotencyKey = `nuvora-${user.id}-${monthlyPrice}-${Math.floor(Date.now() / 10000)}`;

    const mpResponse = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${mpAccessToken}`,
        "X-Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        transaction_amount: monthlyPrice,
        description: `NUVORA Food - Assinatura Mensal (${restaurantLabel})`,
        payment_method_id: "pix",
        payer: {
          email,
        },
        external_reference: tenant?.id || user.id,
      }),
    });

    const mpData = (await mpResponse.json().catch(() => ({}))) as {
      id?: number | string;
      message?: string;
      cause?: Array<{ description?: string; code?: string | number }>;
      point_of_interaction?: {
        transaction_data?: {
          qr_code?: string;
          qr_code_base64?: string;
          ticket_url?: string;
        };
      };
    };

    if (!mpResponse.ok || !mpData?.id) {
      const causeMsg = mpData?.cause?.[0]?.description;
      return res.status(502).json({
        error: causeMsg || mpData?.message || `Erro ao criar pagamento Pix no Mercado Pago (HTTP ${mpResponse.status}).`,
      });
    }

    const tx = mpData.point_of_interaction?.transaction_data;
    const paymentId = String(mpData.id);
    const qrCode = tx?.qr_code || "";
    const qrCodeBase64 = tx?.qr_code_base64 || "";
    const ticketUrl = tx?.ticket_url || "";

    const { error: upsertErr } = await supabaseAdmin.from("subscriptions").upsert(
      {
        user_id: user.id,
        email,
        tenant_id: tenant?.id || subscription?.tenant_id || null,
        status: subscription?.status || "expired",
        trial_ends_at: subscription?.trial_ends_at || null,
        monthly_price: monthlyPrice,
        mp_payment_id: paymentId,
        mp_qr_code: qrCode,
        mp_qr_code_base64: qrCodeBase64,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (upsertErr) {
      console.error("Erro ao salvar Pix na tabela subscriptions:", upsertErr.message);
    }

    return res.status(200).json({
      paymentId,
      qrCode,
      qrCodeBase64,
      ticketUrl,
      amount: monthlyPrice,
    });
  } catch (err) {
    const statusCode =
      err && typeof err === "object" && "statusCode" in err
        ? Number((err as { statusCode: number }).statusCode)
        : 500;
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : undefined;
    return res.status(statusCode || 500).json({
      error: err instanceof Error ? err.message : "Erro interno ao gerar Pix.",
      ...(code ? { code } : {}),
    });
  }
}
