import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../services/supabase";
import { useTheme } from "../context/ThemeContext";
import { useTenant } from "../context/TenantContext";
import { parseStaffRoute } from "../lib/staffRoutes";
import { emitTenantLiveAction, stopAdminPresence, syncAdminPresence } from "../lib/liveActivity";
import {
  LayoutDashboard,
  ShoppingBag,
  Users,
  Tag,
  Package,
  LogOut,
  Menu,
  X,
  MapPin,
  Printer,
  Utensils,
  Clock,
  ExternalLink,
} from "lucide-react";

type Props = { children: React.ReactNode };

const navPaths = [
  { suffix: "",           label: "Dashboard",  Icon: LayoutDashboard },
  { suffix: "/pedidos",   label: "Pedidos",     Icon: ShoppingBag     },
  { suffix: "/cardapio",  label: "Cardapio",    Icon: Utensils        },
  { suffix: "/clientes",  label: "Clientes",    Icon: Users           },
  { suffix: "/promocoes", label: "Promoções",   Icon: Tag             },
  { suffix: "/estoque",   label: "Estoque",     Icon: Package         },
  { suffix: "/localidade", label: "Localidade", Icon: MapPin          },
  { suffix: "/horarios",   label: "Horários de Funcionamento", Icon: Clock },
  { suffix: "/impressora", label: "Impressora", Icon: Printer         },
];

function SidebarNavContent({
  onNavigate,
  onLogout,
  brandName,
  publicPath,
  adminBase,
}: {
  onNavigate: () => void;
  onLogout: () => void;
  brandName: string;
  publicPath: string;
  adminBase: string;
}) {
  return (
    <>
      {/* Logo NUVORA Food (exclusivo do Painel Admin) */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-200">
        <div className="w-11 h-11 rounded-xl bg-[#050814] p-0.5 flex items-center justify-center flex-shrink-0 shadow-sm border border-sky-500/40 overflow-hidden">
          <img src="/nuvora-food-logo.jpg" alt="NUVORA Food" className="w-full h-full object-cover rounded-[10px]" />
        </div>
        <div className="min-w-0">
          <div className="leading-none">
            <span className="text-slate-900 font-black text-sm tracking-tight">NUVORA</span>
            <span className="text-sky-600 font-black text-sm tracking-tight ml-1">Food</span>
          </div>
          <div className="text-amber-600 text-[9px] font-black tracking-[0.18em] uppercase leading-none mt-1">
            Painel Admin
          </div>
          <div className="text-slate-600 text-[10px] font-semibold truncate mt-1" title={brandName}>
            {brandName}
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {navPaths.map(({ suffix, label, Icon }) => {
          const to = `${adminBase}${suffix}`;
          return (
            <NavLink
              key={to}
              to={to}
              end={suffix === ""}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 group ${
                  isActive
                    ? "bg-primary text-white shadow-sm"
                    : "text-slate-700 hover:text-slate-900 hover:bg-slate-200/70"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={17} className={isActive ? "text-white" : "text-slate-500 group-hover:text-slate-800"} />
                  {label}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Link Loja Pública + Logout */}
      <div className="px-3 py-4 border-t border-slate-200 space-y-1">
        <a
          href={publicPath}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition-all duration-200"
        >
          <ExternalLink size={16} />
          Ver Loja Ao Vivo
        </a>
        <button
          onClick={onLogout}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 transition-all duration-200 cursor-pointer"
        >
          <LogOut size={17} />
          Sair
        </button>
      </div>
    </>
  );
}

export default function AdminLayout({ children }: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const staffRoute = parseStaffRoute(location.pathname);
  const { settings } = useTheme();
  const { tenant, tenantSlug } = useTenant();
  const brandName = tenant?.name || settings.heroTitle || "Minha Loja";
  const publicPath = tenantSlug ? `/${tenantSlug}` : "/";

  useEffect(() => {
    const cleanPath = location.pathname.toLowerCase();
    const pageLabel =
      cleanPath.endsWith("/pedidos")
        ? "Pedidos"
        : cleanPath.endsWith("/cardapio")
        ? "Cardápio"
        : cleanPath.endsWith("/clientes")
        ? "Clientes"
        : cleanPath.endsWith("/promocoes")
        ? "Promoções"
        : cleanPath.endsWith("/estoque")
        ? "Estoque"
        : cleanPath.endsWith("/localidade")
        ? "Localidade"
        : cleanPath.endsWith("/horarios")
        ? "Horários de Funcionamento"
        : cleanPath.endsWith("/impressora")
        ? "Impressora"
        : cleanPath.endsWith("/aparencia")
        ? "Aparência"
        : "Dashboard";

    const tid = tenant?.id;
    if (!tid) return;

    supabase.auth.getSession().then(({ data: { session } }) => {
      const email = session?.user?.email || "";
      if (!email) return;
      void syncAdminPresence(tid, email, pageLabel, location.pathname);
      emitTenantLiveAction({
        kind: "navigation",
        title: `Abriu a tela: ${pageLabel}`,
        detail: `Navegando no Painel Admin (${location.pathname})`,
        tenantId: tid,
        actor: email,
      });
    });
  }, [tenant?.id, location.pathname]);

  const logout = async () => {
    stopAdminPresence();
    await supabase.auth.signOut();
    navigate(staffRoute.loginPath);
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex font-sans-montserrat">

      {/* ── Sidebar Desktop ── */}
      <aside className="hidden md:flex flex-col w-56 bg-slate-50 border-r border-slate-200 flex-shrink-0 fixed top-0 left-0 h-full z-30">
        <SidebarNavContent
          onNavigate={() => setSidebarOpen(false)}
          onLogout={logout}
          brandName={brandName}
          publicPath={publicPath}
          adminBase={staffRoute.adminBase}
        />
      </aside>

      {/* ── Mobile overlay ── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-40 md:hidden backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar Mobile ── */}
      <aside
        className={`fixed top-0 left-0 h-full w-56 bg-slate-50 border-r border-slate-200 shadow-xl z-50 flex flex-col transition-transform duration-300 md:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          onClick={() => setSidebarOpen(false)}
          className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <X size={18} />
        </button>
        <SidebarNavContent
          onNavigate={() => setSidebarOpen(false)}
          onLogout={logout}
          brandName={brandName}
          publicPath={publicPath}
          adminBase={staffRoute.adminBase}
        />
      </aside>

      {/* ── Main content ── */}
      <div className="flex-1 min-w-0 flex flex-col md:ml-56 min-h-screen overflow-x-hidden">

        {/* Top bar mobile */}
        <header className="md:hidden flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200 sticky top-0 z-20">
          <button
            onClick={() => setSidebarOpen(true)}
            className="text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <img src="/nuvora-food-logo.jpg" alt="NUVORA Food" className="w-7 h-7 object-cover rounded-md bg-[#050814] border border-sky-500/40 shrink-0" />
            <span className="text-slate-900 font-black text-sm">NUVORA</span>
            <span className="text-sky-600 font-black text-sm">Food</span>
            <span className="text-slate-600 text-xs truncate max-w-[120px]">• {brandName}</span>
          </div>
          <div className="w-5" />
        </header>

        {/* Page content */}
        <main className="flex-1 p-3 sm:p-5 md:p-6 lg:p-8 min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
