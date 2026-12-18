import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { supabase } from "../services/supabase";
import { useTheme } from "../context/ThemeContext";
import { useTenant } from "../context/TenantContext";
import { RESTAURANT_CONFIG } from "../config/restaurant";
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

const navItems = [
  { to: "/admin",           label: "Dashboard",  Icon: LayoutDashboard },
  { to: "/admin/pedidos",   label: "Pedidos",     Icon: ShoppingBag     },
  { to: "/admin/cardapio",  label: "Cardapio",    Icon: Utensils        },
  { to: "/admin/clientes",  label: "Clientes",    Icon: Users           },
  { to: "/admin/promocoes", label: "Promoções",   Icon: Tag             },
  { to: "/admin/estoque",   label: "Estoque",     Icon: Package         },
  { to: "/admin/localidade", label: "Localidade", Icon: MapPin          },
  { to: "/admin/horarios",   label: "Horários de Funcionamento", Icon: Clock },
  { to: "/admin/impressora", label: "Impressora", Icon: Printer         },
];

function SidebarNavContent({
  onNavigate,
  onLogout,
  brandName,
  logoUrl,
  publicPath,
}: {
  onNavigate: () => void;
  onLogout: () => void;
  brandName: string;
  logoUrl: string;
  publicPath: string;
}) {
  const words = brandName.trim().split(/\s+/);
  const firstPart = words.length > 1 ? words.slice(0, -1).join(" ") : brandName;
  const lastPart = words.length > 1 ? words[words.length - 1] : "";

  return (
    <>
      {/* Logo */}
      <div className="flex items-center gap-3 px-6 py-5 border-b border-white/[0.06]">
        <div className="w-10 h-10 rounded-xl bg-white p-0.5 flex items-center justify-center flex-shrink-0 shadow-md shadow-orange-950/30 border border-orange-500/30">
          <img src={logoUrl} alt={brandName} className="w-full h-full object-contain rounded-lg" />
        </div>
        <div className="min-w-0">
          <span className="text-white font-black text-sm tracking-tight">{firstPart}</span>
          {lastPart && (
            <span className="text-[#FF7A00] font-black text-sm tracking-tight ml-1">{lastPart}</span>
          )}
          <div className="text-[#FFB703] text-[9px] font-black tracking-[0.2em] uppercase leading-none mt-0.5">
            Painel Admin
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {navItems.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/admin"}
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
        ))}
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
  const { settings } = useTheme();
  const { tenant, tenantSlug } = useTenant();
  const brandName = tenant?.name || settings.heroTitle || RESTAURANT_CONFIG.name;
  const logoUrl = tenant?.logo_url || settings.logoUrl || RESTAURANT_CONFIG.logoUrl;
  const publicPath = tenantSlug ? `/${tenantSlug}` : "/";
  const words = brandName.trim().split(/\s+/);
  const firstPart = words.length > 1 ? words.slice(0, -1).join(" ") : brandName;
  const lastPart = words.length > 1 ? words[words.length - 1] : "";

  const logout = async () => {
    await supabase.auth.signOut();
    navigate("/admin/login");
  };

  return (
    <div className="min-h-screen bg-[#0f0f0f] flex font-sans-montserrat">

      {/* ── Sidebar Desktop ── */}
      <aside className="hidden md:flex flex-col w-56 bg-[#141414] border-r border-white/[0.05] flex-shrink-0 fixed top-0 left-0 h-full z-30">
        <SidebarNavContent
          onNavigate={() => setSidebarOpen(false)}
          onLogout={logout}
          brandName={brandName}
          logoUrl={logoUrl}
          publicPath={publicPath}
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
          logoUrl={logoUrl}
          publicPath={publicPath}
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
          <div className="flex items-center gap-2">
            <img src={logoUrl} alt={brandName} className="w-7 h-7 object-contain rounded-md bg-white p-0.5" />
            <span className="text-white font-black text-sm">{firstPart}</span>
            {lastPart && <span className="text-[#FF7A00] font-black text-sm">{lastPart}</span>}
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
