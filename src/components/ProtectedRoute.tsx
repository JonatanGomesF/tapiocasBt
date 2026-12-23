import { Navigate, useLocation } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { Clock, QrCode } from "lucide-react";
import { supabase } from "../services/supabase";
import { fetchStaffProfileByEmail, type StaffRole } from "../services/staffAuth";
import {
  fetchUserAccessStatus,
  isAdminEmail,
  type AccessEvaluation,
} from "../services/subscriptionService";
import { PaywallPixScreen } from "./PaywallPixScreen";
import { useTenant } from "../context/TenantContext";
import { parseStaffRoute } from "../lib/staffRoutes";
import { formatCurrency } from "../utils/finance";

type Props = {
  children: React.ReactNode;
  allowedRoles?: StaffRole[];
  masterOnly?: boolean;
};

const AUTH_CHECK_TIMEOUT = 10000;

export default function ProtectedRoute({
  children,
  allowedRoles = ["admin"],
  masterOnly = false,
}: Props) {
  const location = useLocation();
  const staffRoute = parseStaffRoute(location.pathname);
  const { tenant } = useTenant();
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [isMaster, setIsMaster] = useState(false);
  const [userRole, setUserRole] = useState<StaffRole | null>(null);
  const [accessToken, setAccessToken] = useState<string>("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [accessEval, setAccessEval] = useState<AccessEvaluation | null>(null);
  const [showPaywallFromTrial, setShowPaywallFromTrial] = useState(false);

  const checkAuth = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      setLoading(false);
    };

    const timer = setTimeout(() => {
      console.warn(
        "Verificação de acesso excedeu o tempo limite. " +
          "Verifique sua conexão e se o projeto Supabase está ativo."
      );
      setAuthenticated(false);
      setUserRole(null);
      finish();
    }, AUTH_CHECK_TIMEOUT);

    try {
      const sessionRes = await supabase.auth.getSession();
      let session = sessionRes.data.session;
      const sessionError = sessionRes.error;

      if (sessionError) {
        console.error("Erro ao obter sessão:", sessionError);
      }

      if (session?.expires_at && session.expires_at * 1000 - Date.now() < 90_000) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session) {
          session = refreshed.session;
        }
      }

      if (!session) {
        setAuthenticated(false);
        setUserRole(null);
        setIsMaster(false);
        finish();
        return;
      }

      const email = (session.user.email || "").trim().toLowerCase();
      setAccessToken(session.access_token);
      setUserEmail(email);

      if (isAdminEmail(email)) {
        setAuthenticated(true);
        setIsMaster(true);
        setUserRole("admin");
        setAccessEval({
          hasAccess: true,
          isAdmin: true,
          status: "active",
          trialRemainingLabel: null,
          monthlyPrice: 41,
          subscription: null,
        });
        finish();
        return;
      }

      setIsMaster(false);
      const { profile, error } = await fetchStaffProfileByEmail(email);

      if (error || !profile) {
        setAuthenticated(false);
        setUserRole(null);
        if (!profile) {
          supabase.auth.signOut().catch(() => {});
        }
        finish();
        return;
      }

      const evaluation = await fetchUserAccessStatus(session.user.id, email);
      setAccessEval(evaluation);
      setAuthenticated(true);
      setUserRole(profile.role);
      finish();
    } catch (error) {
      console.error("Erro na verificação de autenticação:", error);
      setAuthenticated(false);
      setUserRole(null);
      finish();
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void checkAuth();
    }, 0);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (nextSession?.access_token) {
        setAccessToken(nextSession.access_token);
      }
    });
    return () => {
      window.clearTimeout(id);
      subscription.unsubscribe();
    };
  }, [checkAuth]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    window.location.href = staffRoute.loginPath;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090909] flex flex-col items-center justify-center font-sans-montserrat">
        <div className="flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-primary flex items-center justify-center shadow-lg shadow-orange-950/30">
            <svg className="w-7 h-7 text-white animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
          <span className="text-white/40 text-[10px] font-bold tracking-[0.2em] uppercase">
            Verificando Acesso...
          </span>
        </div>
      </div>
    );
  }

  if (!authenticated || !userRole) {
    return <Navigate to={staffRoute.loginPath} replace />;
  }

  if (masterOnly) {
    return isMaster ? <>{children}</> : <Navigate to="/admin" replace />;
  }

  // Conta Master é estritamente administrativa (não entra em vitrine/painel de restaurante)
  if (isMaster) {
    return <Navigate to="/master" replace />;
  }

  if (!allowedRoles.includes(userRole)) {
    return (
      <Navigate
        to={userRole === "waiter" ? staffRoute.garcomPath : staffRoute.adminBase}
        replace
      />
    );
  }

  const mustShowPaywall =
    Boolean(accessEval && !accessEval.hasAccess) || showPaywallFromTrial;

  if (mustShowPaywall && accessEval) {
    return (
      <PaywallPixScreen
        accessToken={accessToken}
        userEmail={userEmail}
        restaurantName={tenant?.name}
        subscription={accessEval.subscription}
        monthlyPrice={accessEval.monthlyPrice}
        canReturnToTrial={accessEval.hasAccess && accessEval.status === "trial"}
        onReturnToTrial={() => setShowPaywallFromTrial(false)}
        onPaymentConfirmed={() => {
          setShowPaywallFromTrial(false);
          void checkAuth();
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  const showTrialBanner =
    accessEval?.status === "trial" && Boolean(accessEval.trialRemainingLabel);

  return (
    <>
      {showTrialBanner && accessEval && (
        <div className="sticky top-0 z-50 w-full bg-gradient-to-r from-amber-500 via-[#FF7A00] to-amber-500 text-slate-950 px-4 py-2 shadow-lg">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs font-black">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                Teste gratuito: restam {accessEval.trialRemainingLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPaywallFromTrial(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 text-white px-3 py-1.5 text-[11px] font-black hover:bg-slate-800 transition cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5 text-amber-400" />
              <span>Ativar via Pix ({formatCurrency(accessEval.monthlyPrice)})</span>
            </button>
          </div>
        </div>
      )}
      {children}
    </>
  );
}
