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
      <div className="flex items-center gap-3 px-5 py-5 border-b border-white/[0.06]">
        <div className="w-11 h-11 rounded-xl bg-[#050814] p-0.5 flex items-center justify-center flex-shrink-0 shadow-md shadow-sky-950/40 border border-sky-400/40 overflow-hidden">
          <img src="/nuvora-food-logo.jpg" alt="NUVORA Food" className="w-full h-full object-cover rounded-[10px]" />
        </div>
        <div className="min-w-0">
          <div className="leading-none">
            <span className="text-white font-black text-sm tracking-tight">NUVORA</span>
            <span className="text-sky-400 font-black text-sm tracking-tight ml-1">Food</span>
          </div>
          <div className="text-[#FFB703] text-[9px] font-black tracking-[0.18em] uppercase leading-none mt-1">
            Painel Admin
          </div>
          <div className="text-white/50 text-[10px] font-semibold truncate mt-1" title={brandName}>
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
                    ? "bg-primary text-white shadow-lg shadow-orange-950/40"
                    : "text-white/50 hover:text-white hover:bg-white/[0.07]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={17} className={isActive ? "text-white" : "text-white/40 group-hover:text-white/70"} />
                  {label}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Link Loja Pública + Logout */}
      <div className="px-3 py-4 border-t border-white/[0.06] space-y-1">
        <a
          href={publicPath}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 transition-all duration-200"
        >
          <ExternalLink size={16} />
          Ver Loja Ao Vivo
        </a>
        <button
          onClick={onLogout}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-semibold text-white/40 hover:text-red-400 hover:bg-red-500/10 transition-all duration-200 cursor-pointer"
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
    <div className="min-h-screen bg-[#0f0f0f] flex font-sans-montserrat">

      {/* ── Sidebar Desktop ── */}
      <aside className="hidden md:flex flex-col w-56 bg-[#141414] border-r border-white/[0.05] flex-shrink-0 fixed top-0 left-0 h-full z-30">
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
          className="fixed inset-0 bg-black/70 z-40 md:hidden backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar Mobile ── */}
      <aside
        className={`fixed top-0 left-0 h-full w-56 bg-[#141414] border-r border-white/[0.05] z-50 flex flex-col transition-transform duration-300 md:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          onClick={() => setSidebarOpen(false)}
          className="absolute top-4 right-4 text-white/40 hover:text-white transition-colors cursor-pointer"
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
        <header className="md:hidden flex items-center justify-between px-4 py-3 bg-[#141414] border-b border-white/[0.05] sticky top-0 z-20">
          <button
            onClick={() => setSidebarOpen(true)}
            className="text-white/60 hover:text-white transition-colors cursor-pointer"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <img src="/nuvora-food-logo.jpg" alt="NUVORA Food" className="w-7 h-7 object-cover rounded-md bg-[#050814] border border-sky-400/40 shrink-0" />
            <span className="text-white font-black text-sm">NUVORA</span>
            <span className="text-sky-400 font-black text-sm">Food</span>
            <span className="text-white/40 text-xs truncate max-w-[120px]">• {brandName}</span>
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
