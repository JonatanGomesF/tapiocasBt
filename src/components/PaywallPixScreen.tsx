import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  ACCESS_PRICE_BRL,
  checkMercadoPagoPix,
  createMercadoPagoPix,
} from "../services/subscriptionService";
import type { UserSubscription } from "../types/database";
import { formatCurrency } from "../utils/finance";

interface PaywallPixScreenProps {
  accessToken: string;
  userEmail: string;
  restaurantName?: string;
  subscription: UserSubscription | null;
  monthlyPrice?: number;
  canReturnToTrial?: boolean;
  onReturnToTrial?: () => void;
  onPaymentConfirmed: () => void;
  onSignOut: () => void;
}

export const PaywallPixScreen: React.FC<PaywallPixScreenProps> = ({
  accessToken,
  userEmail,
  restaurantName,
  subscription,
  monthlyPrice,
  canReturnToTrial = false,
  onReturnToTrial,
  onPaymentConfirmed,
  onSignOut,
}) => {
  const effectivePrice = Number(
    monthlyPrice ?? subscription?.monthly_price ?? ACCESS_PRICE_BRL
  ) || ACCESS_PRICE_BRL;

  const canReusePendingQr = Boolean(
    subscription &&
      subscription.status !== "active" &&
      subscription.mp_qr_code &&
      Number(subscription.monthly_price ?? effectivePrice) === effectivePrice
  );

  const [paymentId, setPaymentId] = useState<string>(
    canReusePendingQr ? subscription?.mp_payment_id || "" : ""
  );
  const [qrCode, setQrCode] = useState<string>(
    canReusePendingQr ? subscription?.mp_qr_code || "" : ""
  );
  const [qrCodeBase64, setQrCodeBase64] = useState<string>(
    canReusePendingQr ? subscription?.mp_qr_code_base64 || "" : ""
  );
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleGeneratePix = useCallback(async () => {
    setCreating(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await createMercadoPagoPix(accessToken);
      if (res.alreadyActive) {
        onPaymentConfirmed();
        return;
      }
      setPaymentId(res.paymentId || "");
      setQrCode(res.qrCode || "");
      setQrCodeBase64(res.qrCodeBase64 || "");
      setStatusMessage(
        "Pix gerado! Escaneie o QR Code ou use o Pix Copia e Cola no aplicativo do seu banco."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar Pix.");
    } finally {
      setCreating(false);
    }
  }, [accessToken, onPaymentConfirmed]);

  const handleCheckPayment = useCallback(
    async (silent = false) => {
      if (!paymentId && !subscription?.mp_payment_id) return;
      if (!silent) {
        setChecking(true);
        setError(null);
      }
      try {
        const res = await checkMercadoPagoPix(
          accessToken,
          paymentId || subscription?.mp_payment_id
        );
        if (res.paid) {
          onPaymentConfirmed();
        } else if (!silent) {
          setStatusMessage(
            "Pagamento ainda pendente no Mercado Pago. Aguarde alguns segundos após pagar e tente verificar novamente."
          );
        }
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error ? err.message : "Erro ao consultar pagamento."
          );
        }
      } finally {
        if (!silent) setChecking(false);
      }
    },
    [accessToken, paymentId, subscription, onPaymentConfirmed]
  );

  // Polling automático a cada 5 segundos enquanto QR Code estiver visível
  useEffect(() => {
    if (!qrCode || !paymentId) return;
    const interval = window.setInterval(() => {
      void handleCheckPayment(true);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [qrCode, paymentId, handleCheckPayment]);

  const handleCopyCode = async () => {
    if (!qrCode) return;
    try {
      await navigator.clipboard.writeText(qrCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione e copie o código.");
    }
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden bg-[#090909] text-white flex flex-col justify-center px-4 py-6 font-sans-montserrat">
      <div className="mx-auto w-full max-w-md space-y-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#050814] border border-sky-400/40 overflow-hidden shadow-lg shadow-sky-950/30">
              <img src="/nuvora-food-logo.jpg" alt="NUVORA Food" className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-black tracking-tight text-white">
                NUVORA <span className="text-sky-400">Food</span>
              </p>
              <p className="truncate text-[11px] text-white/50">
                {restaurantName ? `${restaurantName} • ` : ""}
                {userEmail}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs font-bold text-white/70 hover:text-rose-400 hover:border-rose-500/30 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>

        {/* Main Paywall Card */}
        <div className="rounded-3xl bg-[#141414] border border-white/[0.08] p-6 space-y-4 shadow-2xl">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-black tracking-tight text-white">
              Libere seu acesso via Pix
            </h1>
            <p className="text-xs text-white/60 leading-relaxed">
              {canReturnToTrial
                ? "Ative sua assinatura mensal agora e mantenha seu cardápio digital e painel administrativo funcionando sem interrupções."
                : "Seu período de teste encerrou (ou seu acesso ainda não foi ativado). Faça o pagamento mensal via Pix pelo Mercado Pago para liberar imediatamente o painel e a sua loja pública."}
            </p>
          </div>

          {/* Price Box */}
          <div className="rounded-2xl bg-gradient-to-r from-[#FF7A00]/15 to-emerald-500/15 border border-emerald-500/30 p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                Assinatura Mensal • Mercado Pago
              </p>
              <p className="text-xs text-white/60">
                Liberação automática por 30 dias
              </p>
            </div>
            <p className="text-2xl font-black tabular-nums text-white">
              {formatCurrency(effectivePrice)}
            </p>
          </div>

          {!qrCode ? (
            <button
              type="button"
              disabled={creating}
              onClick={handleGeneratePix}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7A00] to-emerald-500 py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-orange-950/30 hover:opacity-95 transition disabled:opacity-60 cursor-pointer"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Gerando Pix no Mercado Pago...</span>
                </>
              ) : (
                <>
                  <QrCode className="h-4 w-4" />
                  <span>Gerar Pix de {formatCurrency(effectivePrice)}</span>
                </>
              )}
            </button>
          ) : (
            <div className="space-y-3.5">
              {qrCodeBase64 && (
                <div className="flex flex-col items-center gap-2">
                  <div className="rounded-3xl bg-white p-3 shadow-md">
                    <img
                      src={`data:image/png;base64,${qrCodeBase64}`}
                      alt="QR Code Pix Mercado Pago"
                      className="h-48 w-48 object-contain"
                    />
                  </div>
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Aguardando confirmação automática do pagamento...
                  </span>
                </div>
              )}

              {/* Copia e Cola */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-white/45">
                  Pix Copia e Cola
                </label>
                <div className="rounded-2xl bg-black/50 border border-white/[0.08] p-2.5 text-[11px] font-mono text-white/75 break-all max-h-20 overflow-y-auto">
                  {qrCode}
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-white/[0.04] py-2.5 text-xs font-bold text-sky-400 hover:bg-white/[0.08] transition cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      <span className="text-emerald-400">Código Pix Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copiar Código Pix</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => handleCheckPayment(false)}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 py-3 text-xs font-black text-white shadow-md shadow-emerald-950/30 hover:bg-emerald-500 transition disabled:opacity-60 cursor-pointer"
                >
                  {checking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>Já paguei • Verificar</span>
                </button>

                <button
                  type="button"
                  disabled={creating}
                  onClick={handleGeneratePix}
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/[0.1] bg-white/[0.04] py-3 text-xs font-bold text-white/70 hover:text-white transition cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Gerar novo QR</span>
                </button>
              </div>
            </div>
          )}

          {statusMessage && (
            <p className="rounded-2xl bg-sky-500/10 border border-sky-500/25 px-3 py-2 text-xs text-sky-300 leading-relaxed">
              {statusMessage}
            </p>
          )}

          {error && (
            <p className="rounded-2xl bg-rose-500/15 border border-rose-500/25 px-3 py-2.5 text-xs text-rose-400 leading-relaxed break-words">
              {error}
            </p>
          )}

          {canReturnToTrial && onReturnToTrial && (
            <button
              type="button"
              onClick={onReturnToTrial}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/[0.1] bg-white/[0.04] py-2.5 text-xs font-semibold text-white/75 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar para o período de teste
            </button>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-white/40">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>Processado com segurança via Mercado Pago • NUVORA Food</span>
        </div>
      </div>
    </div>
  );
};
