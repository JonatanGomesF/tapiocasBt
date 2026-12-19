import { useState, useEffect } from "react";
import { Menu, X, ShoppingCart, UtensilsCrossed, Heart } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useTheme } from "../context/ThemeContext";
import { useTenant } from "../context/TenantContext";
import { RESTAURANT_CONFIG } from "../config/restaurant";
import { isDefaultPrimaryTenant } from "../lib/tenantScope";
import { smoothScrollTo } from "../lib/smoothScroll";

type NavbarProps = {
  onOpenCart: () => void;
};

export default function Navbar({ onOpenCart }: NavbarProps) {
  const [open, setOpen] = useState(false);
  const { totalItems } = useCart();
  const [animateCart, setAnimateCart] = useState(false);
  const { settings, loading: themeLoading } = useTheme();
  const { tenant, tenantSlug, subscriptionValid, tenantNotFound, tenantLoading } = useTenant();
  const homeHref = tenantSlug && !isDefaultPrimaryTenant() ? `/${tenantSlug}` : "/";
  const isStorefrontAvailable = subscriptionValid && !tenantNotFound;
  const isBooting = tenantLoading || themeLoading || (!tenant && !tenantNotFound);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith("#")) {
      e.preventDefault();
      smoothScrollTo(href, { duration: 1200, offset: -70 });
    }
  };

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (window.location.pathname === "/" || window.location.pathname === "") {
      e.preventDefault();
      smoothScrollTo(0, { duration: 1200 });
    }
  };

  useEffect(() => {
    if (totalItems === 0) return;
    setAnimateCart(true);
    const timer = setTimeout(() => setAnimateCart(false), 600);
    return () => clearTimeout(timer);
  }, [totalItems]);

  if (isBooting) {
    return (
      <header
        className="sticky top-0 z-50 backdrop-blur-md border-b border-stone-200/50 shadow-sm font-sans-montserrat"
        style={{ backgroundColor: "rgba(255,255,255,0.95)" }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-200/80 animate-pulse" />
            <div className="space-y-1.5">
              <div className="h-4 w-36 rounded bg-slate-200/80 animate-pulse" />
              <div className="h-2.5 w-24 rounded bg-slate-100 animate-pulse" />
            </div>
          </div>
          <div className="hidden md:flex items-center gap-6">
            <div className="h-3 w-16 rounded bg-slate-100 animate-pulse" />
            <div className="h-3 w-16 rounded bg-slate-100 animate-pulse" />
            <div className="h-3 w-16 rounded bg-slate-100 animate-pulse" />
          </div>
        </div>
      </header>
    );
  }

  const resolvedLogo =
    settings.logoUrl ||
    tenant?.logo_url ||
    (isDefaultPrimaryTenant() ? RESTAURANT_CONFIG.logoUrl : "/logo.svg");
  const resolvedTitle = settings.heroTitle || tenant?.name || "";

  return (
    <header
      className="sticky top-0 z-50 backdrop-blur-md border-b border-stone-200/50 shadow-sm font-sans-montserrat transition-colors duration-300"
      style={{
        backgroundColor: "color-mix(in srgb, var(--bg-color) 95%, transparent)",
        color: "var(--body-text-color)",
      }}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between">

        {/* ── Logo ── */}
        <a
          href={homeHref}
          onClick={handleLogoClick}
          className="flex items-center gap-2.5 sm:gap-3 transition-all duration-300 hover:opacity-90 active:scale-95 group cursor-pointer"
        >
          {resolvedLogo && resolvedLogo !== "/logo.svg" ? (
            <img
              src={resolvedLogo}
              alt={resolvedTitle}
              className="w-11 h-11 sm:w-12 sm:h-12 object-contain rounded-xl shadow-sm border border-orange-500/30 bg-white p-0.5 flex-shrink-0"
            />
          ) : (
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shadow-sm border border-orange-500/30 bg-orange-50 flex items-center justify-center flex-shrink-0 text-[#0C2340]">
              <UtensilsCrossed size={20} strokeWidth={2.3} />
            </div>
          )}

          {/* Nome e Slogan Pill */}
          <span className="flex flex-col items-start gap-1 leading-none">
            <span
              className="font-black text-base sm:text-lg tracking-tight"
              style={{
                fontFamily: "var(--font-family)",
                color: "var(--title-color)",
              }}
            >
              {resolvedTitle.includes("&") ? (
                <>
                  <span>{resolvedTitle.split("&")[0].trim()}</span>{" "}
                  <span style={{ color: "var(--primary-color)" }}>&</span>{" "}
                  <span>{resolvedTitle.split("&").slice(1).join("&").trim()}</span>
                </>
              ) : resolvedTitle.trim().includes(" ") ? (
                <>
                  <span>{resolvedTitle.trim().split(/\s+/).slice(0, -1).join(" ")}</span>{" "}
                  <span style={{ color: "var(--primary-color)" }}>
                    {resolvedTitle.trim().split(/\s+/).slice(-1)[0]}
                  </span>
                </>
              ) : (
                resolvedTitle
              )}
            </span>

            {/* Badge Pill configurável */}
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0A1A2F] border border-white/10 shadow-xs select-none">
              <UtensilsCrossed size={9} className="text-[#FF7A00] flex-shrink-0" strokeWidth={2.5} />
              {(settings.heroBadge || RESTAURANT_CONFIG.taglineBadge)
                .split("•")
                .map((part) => part.trim())
                .filter(Boolean)
                .map((part, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1">
                    {idx > 0 && <span className="w-1 h-1 rounded-full bg-[#FF7A00] flex-shrink-0" />}
                    <span className="text-[6.5px] sm:text-[7.5px] font-black tracking-[0.12em] uppercase text-white leading-none">
                      {part}
                    </span>
                  </span>
                ))}
              <Heart size={8} className="text-[#FF7A00] fill-[#FF7A00] flex-shrink-0" />
            </span>
          </span>
        </a>

        {/* ── Desktop nav ── */}
        {isStorefrontAvailable && (
          <nav className="hidden md:flex items-center gap-8 lg:gap-10 ml-6">
          {[
            { href: "#cardapio", label: "Cardápio" },
            { href: "#contato", label: "Contato" },
            { href: "#sobre", label: "Sobre Nós" },
          ].map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleNavClick(e, link.href)}
              className="text-[11px] font-bold uppercase tracking-[0.18em] relative py-2 transition-colors duration-300 cursor-pointer
                         after:absolute after:bottom-0 after:left-1/2 after:-translate-x-1/2 after:h-[1px] after:w-0
                         hover:after:w-full after:bg-primary after:transition-all after:duration-300"
              style={{ color: "color-mix(in srgb, var(--title-color) 60%, transparent)" }}
            >
              {link.label}
            </a>
          ))}
        </nav>
        )}

        {/* ── Cart + mobile toggle ── */}
        {isStorefrontAvailable && (
          <div className="flex items-center gap-3">
          <button
            type="button"
            id="cart-button-desktop"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onOpenCart(); }}
            className={`relative flex items-center justify-center w-9 h-9 rounded-full hover:bg-stone-200/50 cursor-pointer transition-all duration-300 ${animateCart ? "animate-cart-pop" : ""}`}
            style={{ color: "color-mix(in srgb, var(--title-color) 60%, transparent)" }}
          >
            <ShoppingCart size={19} />
            {totalItems > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 bg-primary text-white text-[9px] font-black w-[18px] h-[18px] rounded-full flex items-center justify-center border shadow-md"
                style={{ borderColor: "var(--bg-color)" }}
              >
                {totalItems}
              </span>
            )}
          </button>

          <button
            onClick={() => setOpen(!open)}
            className="md:hidden p-2 hover:opacity-80 transition-colors duration-300 cursor-pointer"
            style={{ color: "var(--title-color)" }}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        )}
      </div>

      {/* ── Mobile menu ── */}
      <div
        className="md:hidden overflow-hidden transition-all duration-300 ease-in-out border-t border-stone-200/50"
        style={{
          maxHeight: open ? "16rem" : "0",
          opacity: open ? "1" : "0",
          paddingTop: open ? "1rem" : "0",
          paddingBottom: open ? "1rem" : "0",
          backgroundColor: "var(--bg-color)",
        }}
      >
        <nav className="flex flex-col px-6 gap-5">
          {[
            { href: "#cardapio", label: "Cardápio" },
            { href: "#contato", label: "Contato" },
            { href: "#sobre", label: "Sobre Nós" },
          ].map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => {
                setOpen(false);
                handleNavClick(e, link.href);
              }}
              className="text-[11px] font-bold uppercase tracking-[0.18em] hover:opacity-80 py-1 transition-all duration-200 cursor-pointer"
              style={{ color: "color-mix(in srgb, var(--title-color) 60%, transparent)" }}
            >
              {link.label}
            </a>
          ))}

          <button
            type="button"
            id="cart-button-mobile"
            onClick={() => { onOpenCart(); setOpen(false); }}
            className="flex items-center justify-center gap-2 py-2.5 rounded-xl border border-stone-200 bg-stone-100 text-stone-700 font-bold hover:bg-stone-200 transition-all duration-200 text-[11px] tracking-wider cursor-pointer"
          >
            <ShoppingCart size={15} />
            {totalItems} item(ns) no carrinho
          </button>
        </nav>
      </div>
    </header>
  );
}