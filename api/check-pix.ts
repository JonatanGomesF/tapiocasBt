import {
  isMasterAdminEmail,
  parseJsonBody,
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
      return res.status(200).json({ paid: true, status: "active" });
    }

    const mpAccessToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || "").trim();
    if (!mpAccessToken) {
      return res.status(500).json({
        error: "MERCADOPAGO_ACCESS_TOKEN não configurado no servidor.",
      });
    }

    const body = parseJsonBody<{ paymentId?: string }>(req);
    const { tenant, subscription, monthlyPrice } = await resolveTenantAndSubscription(
      supabaseAdmin,
      user.id,
      email
    );

    const paymentId = (body.paymentId || subscription?.mp_payment_id || "").trim();
    if (!paymentId) {
      return res.status(400).json({ error: "ID do pagamento Pix não encontrado." });
    }

    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${mpAccessToken}`,
      },
    });

    const mpData = (await mpRes.json().catch(() => ({}))) as {
      status?: string;
      transaction_amount?: number;
      message?: string;
    };

    if (!mpRes.ok) {
      return res.status(502).json({
        error: mpData?.message || "Erro ao consultar pagamento no Mercado Pago.",
      });
    }

    const mpStatus = String(mpData.status || "pending").toLowerCase();
    const paid = mpStatus === "approved";

    if (paid) {
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString();
      const amountPaid = Number(mpData.transaction_amount ?? monthlyPrice) || monthlyPrice;

      await supabaseAdmin.from("subscriptions").upsert(
        {
          user_id: user.id,
          email,
          tenant_id: tenant?.id || subscription?.tenant_id || null,
          status: "active",
          paid_at: nowIso,
          subscription_expires_at: expiresAt,
          amount_paid: amountPaid,
          monthly_price: monthlyPrice,
          mp_payment_id: paymentId,
          updated_at: nowIso,
        },
        { onConflict: "user_id" }
      );

      return res.status(200).json({
        paid: true,
        status: "active",
        mpStatus,
      });
    }

    return res.status(200).json({
      paid: false,
      status: subscription?.status || "expired",
      mpStatus,
    });
  } catch (err) {
    const statusCode =
      err && typeof err === "object" && "statusCode" in err
        ? Number((err as { statusCode: number }).statusCode)
        : 500;
    return res.status(statusCode || 500).json({
      error: err instanceof Error ? err.message : "Erro ao verificar pagamento Pix.",
    });
  }
}
