import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import { fetchStaffProfileByEmail } from "../services/staffAuth";
import { isAdminEmail } from "../services/subscriptionService";
import { useTenant } from "../context/TenantContext";
import { parseStaffRoute } from "../lib/staffRoutes";
import { Mail, Lock, LogIn, Eye, EyeOff } from "lucide-react";

// Detecta falhas de rede/conexão (backend fora do ar, projeto Supabase
// pausado, sem internet, etc.) para exibir uma mensagem útil ao invés do
// erro técnico original.
function isConnectionError(message?: string) {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes("failed to fetch") ||
    m.includes("load failed") ||
    m.includes("fetch failed") ||
    m.includes("networkerror") ||
    m.includes("network error") ||
    m.includes("timeout") ||
    m.includes("timed out") ||
    m.includes("could not resolve") ||
    m.includes("enotfound") ||
    m.includes("econnrefused")
  );
}

const CONNECTION_ERROR_MESSAGE =
  "Não foi possível conectar ao servidor. Verifique sua internet e se o projeto do Supabase está ativo (não pausado).";

export default function AdminLogin() {
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd]   = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const staffRoute = parseStaffRoute(location.pathname);
  const { tenant, refreshTenant } = useTenant();
  const storeName = staffRoute.slug && tenant?.name ? tenant.name : "";
  const nuvoraLogoUrl = "/nuvora-food-logo.jpg";

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const cleanEmail = email.trim();
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (authError) {
        if (authError.message?.toLowerCase().includes("invalid login credentials")) {
          setError("E-mail ou senha incorretos.");
        } else if (authError.message?.toLowerCase().includes("email not confirmed")) {
          setError("E-mail ainda não confirmado no Supabase.");
        } else if (isConnectionError(authError.message)) {
          setError(CONNECTION_ERROR_MESSAGE);
        } else {
          setError(authError.message || "Erro ao realizar login.");
        }
        setLoading(false);
        return;
      }

      if (!authData?.session) {
        setError("Não foi possível iniciar a sessão.");
        setLoading(false);
        return;
      }

      // Conta Master (jonatan.jc1919@gmail.com) redireciona diretamente para /master
      if (isAdminEmail(cleanEmail)) {
        setLoading(false);
        navigate("/master");
        return;
      }

      // Verifica o perfil do usuário na tabela admins ('admin' ou 'waiter')
      const { profile, error: adminError } = await fetchStaffProfileByEmail(cleanEmail);

      if (adminError) {
        setError(
          isConnectionError(adminError.message)
            ? CONNECTION_ERROR_MESSAGE
            : "Erro ao verificar permissão de acesso. Tente novamente."
        );
        setLoading(false);
        return;
      }

      if (!profile) {
        supabase.auth.signOut().catch(() => {});
        setError("Acesso restrito: Seu e-mail não possui permissão cadastrada na tabela public.admins.");
        setLoading(false);
        return;
      }

      await refreshTenant();
      setLoading(false);
      navigate(profile.role === "waiter" ? staffRoute.garcomPath : staffRoute.adminBase);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Erro inesperado ao realizar login.";
      setError(message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4 font-sans-montserrat">
      {/* Glow suave de fundo */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_60%,rgba(249,115,22,0.08)_0%,transparent_70%)] pointer-events-none" />

      <div className="relative w-full max-w-sm">
        {/* Card */}
        <div className="rounded-2xl p-8 space-y-6 bg-white border border-slate-300 shadow-sm">
          {/* Header */}
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="w-20 h-20 rounded-2xl bg-[#050814] p-0.5 flex items-center justify-center shadow-sm border border-sky-500/40 overflow-hidden">
              <img src={nuvoraLogoUrl} alt="NUVORA Food" className="w-full h-full object-cover rounded-[14px]" />
            </div>
            <div>
              <h1 className="text-slate-900 font-black text-xl tracking-tight">
                NUVORA <span className="text-sky-600">Food</span>
              </h1>
              <p className="text-amber-600 text-[10px] font-black tracking-[0.2em] mt-0.5 uppercase">
                Painel Administrativo
              </p>
              {storeName && (
                <p className="text-slate-600 text-[11px] font-semibold mt-1 truncate max-w-[240px]">
                  {storeName}
                </p>
              )}
            </div>
          </div>

          {!isSupabaseConfigured && (
            <div className="text-[11px] text-amber-800 font-semibold bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
              Banco de dados Supabase não configurado neste ambiente. Configure <code className="font-mono">.env</code> antes de autenticar.
            </div>
          )}

          {/* Divider */}
          <div className="h-px bg-slate-200" />

          {/* Form */}
          <form onSubmit={login} className="space-y-4">
            {/* Email */}
            <div className="space-y-1.5">
              <label className="text-slate-700 text-[10px] font-bold tracking-[0.2em] uppercase">E-mail</label>
              <div className="relative">
                <Mail size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="seuemail@restaurante.com"
                  className="w-full bg-white border border-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 rounded-xl pl-9 pr-4 py-3 text-slate-900 text-sm outline-none transition-all duration-200 placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Senha */}
            <div className="space-y-1.5">
              <label className="text-slate-700 text-[10px] font-bold tracking-[0.2em] uppercase">Senha</label>
              <div className="relative">
                <Lock size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type={showPwd ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="w-full bg-white border border-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 rounded-xl pl-9 pr-10 py-3 text-slate-900 text-sm outline-none transition-all duration-200 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                >
                  {showPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            {/* Erro */}
            {error && (
              <div className="text-[11px] text-red-700 font-semibold bg-red-50 border border-red-300 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="group w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white font-black text-sm tracking-wider uppercase rounded-xl py-3.5 transition-all duration-300 hover:scale-[1.02] active:scale-95 shadow-sm cursor-pointer overflow-hidden relative"
            >
              <span className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/10 to-white/0 -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
              <LogIn size={16} className="relative z-10" />
              <span className="relative z-10">{loading ? "Entrando..." : "Entrar"}</span>
            </button>
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-slate-500 text-[10px] font-semibold mt-4">
          © {new Date().getFullYear()} NUVORA Food — Acesso restrito
        </p>
      </div>
    </div>
  );
}