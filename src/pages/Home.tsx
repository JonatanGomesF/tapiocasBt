import Hero from "../components/Hero";
import { useEffect, useMemo, useState } from "react";
import ProductCard from "../components/ProductCard";
import PromotionBanner from "../components/PromotionBanner";
import ProductModal from "../components/ProductModal";
import { useCart } from "../context/CartContext";
import { usePromotions } from "../hooks/usePromotions";
import {
  fetchAvailabilitySnapshot,
  getCategoryAvailability,
  getProductAvailability,
  PRODUCT_AVAILABILITY_EVENT,
  subscribeProductAvailability,
  type AvailabilitySnapshot,
  type CategoryAvailabilityMap,
  type ProductAvailabilityMap,
} from "../lib/productAvailability";
import {
  MENU_CATALOG_EVENT,
  fetchMenuCatalog,
  fetchMenuCatalogIfChanged,
  getMenuCatalog,
  subscribeMenuCatalog,
  type MenuCatalog,
} from "../lib/menuCatalog";
import type { Product } from "../data/products";
import { Phone, MapPin, Sparkles, MessageCircle, ChevronUp, ShieldCheck, Heart, Navigation, ExternalLink, PauseCircle, Lock, Store } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useTenant } from "../context/TenantContext";
import { RESTAURANT_CONFIG, buildWhatsAppUrl } from "../config/restaurant";
import { isDefaultPrimaryTenant } from "../lib/tenantScope";
import { smoothScrollTo } from "../lib/smoothScroll";
import {
  STORE_STATUS_EVENT,
  fetchStoreStatusConfig,
  getStoreStatusConfig,
  isStoreCurrentlyOpen,
  subscribeStoreStatus,
  type StoreStatusConfig,
} from "../lib/storeStatus";

// Assets locais (Tapiocas BT)
import docesImg from "../assets/tapiocas/nutella-morango.jpg";
import salgadasImg from "../assets/tapiocas/bauru.jpg";
import rendadaImg from "../assets/tapiocas/coco-rendada.jpg";
import classicasImg from "../assets/tapiocas/romeu-e-julieta.jpg";
import heroBg from "../assets/tapiocas/tapiocas-bt-banner.jpg";

export default function Home() {
  const { addToCart } = useCart();
  const promotions = usePromotions();
  const { settings, loading: themeLoading } = useTheme();
  const { tenant, tenantId, tenantSlug, subscriptionValid, tenantLoading, tenantNotFound } = useTenant();
  
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [catalog, setCatalog] = useState<MenuCatalog>({ categories: [], products: [] });
  const [catalogReady, setCatalogReady] = useState(false);
  const [loadedTenantKey, setLoadedTenantKey] = useState<string | null>(null);
  const [availability, setAvailability] = useState<ProductAvailabilityMap>(() => getProductAvailability());
  const [categoryAvailability, setCategoryAvailability] = useState<CategoryAvailabilityMap>(() =>
    getCategoryAvailability()
  );
  const [storeStatus, setStoreStatus] = useState<StoreStatusConfig>(() => getStoreStatusConfig());
  const [now, setNow] = useState(() => new Date());
  const [modalOpen, setModalOpen] = useState(false);

  const activeTenantKey = tenant ? (tenant.id || tenant.slug) : null;

  const storeOpen = useMemo(() => isStoreCurrentlyOpen(storeStatus, now), [storeStatus, now]);

  const availableProducts = useMemo(() => {
    return catalog.products.map((product) => {
      const category = catalog.categories.find((c) => c.id === product.categoryId);
      const categoryAvailable =
        categoryAvailability[product.categoryId] !== undefined
          ? categoryAvailability[product.categoryId] !== false
          : category?.available !== false;
      const productAvailable =
        availability[product.id] !== undefined
          ? availability[product.id] !== false
          : product.available !== false;
      return {
        ...product,
        available: storeOpen && categoryAvailable && productAvailable,
      };
    });
  }, [catalog.products, catalog.categories, availability, categoryAvailability, storeOpen]);

  const liveSelectedProduct = useMemo(() => {
    if (!selectedProduct) return null;
    return availableProducts.find((p) => p.id === selectedProduct.id) ?? selectedProduct;
  }, [selectedProduct, availableProducts]);

  useEffect(() => {
    if (tenantLoading || !tenant) return;
    let active = true;
    const currentKey = tenant.id || tenant.slug;

    const updateCatalog = (e?: Event) => {
      const detail = (e as CustomEvent<MenuCatalog> | undefined)?.detail;
      setCatalog(detail && Array.isArray(detail.products) ? detail : getMenuCatalog());
      setCatalogReady(true);
    };
    const updateAvailability = (e?: Event) => {
      const detail = (e as CustomEvent<AvailabilitySnapshot | ProductAvailabilityMap> | undefined)?.detail;
      if (detail && typeof detail === "object" && "products" in detail && "categories" in detail) {
        const snap = detail as AvailabilitySnapshot;
        setAvailability(snap.products);
        setCategoryAvailability(snap.categories);
      } else {
        setAvailability(getProductAvailability());
        setCategoryAvailability(getCategoryAvailability());
      }
    };

    const unsubscribeAvailability = subscribeProductAvailability(() => {
      setAvailability(getProductAvailability());
      setCategoryAvailability(getCategoryAvailability());
    });
    const unsubscribeCatalog = subscribeMenuCatalog((latest) => {
      if (!active) return;
      setCatalog(latest);
      setCatalogReady(true);
    });
    const updateStoreStatus = (e?: Event) => {
      const detail = (e as CustomEvent<StoreStatusConfig> | undefined)?.detail;
      setStoreStatus(detail || getStoreStatusConfig());
    };
    const unsubscribeStoreStatus = subscribeStoreStatus((latest) => {
      if (!active) return;
      setStoreStatus(latest);
    });

    // Busca o cardápio atualizado, disponibilidade e status da loja do Supabase
    Promise.all([
      fetchMenuCatalog(),
      fetchAvailabilitySnapshot(),
      fetchStoreStatusConfig(),
    ]).then(([latestCatalog, latestSnap, latestStore]) => {
      if (!active) return;
      setCatalog(latestCatalog);
      setCatalogReady(true);
      setAvailability(latestSnap.products);
      setCategoryAvailability(latestSnap.categories);
      setStoreStatus(latestStore);
      setLoadedTenantKey(currentKey);
    });

    // Heartbeat leve a cada 3.5 segundos + relógio para modo automático
    const clockTick = setInterval(() => {
      if (active) setNow(new Date());
    }, 15000);
    const heartbeat = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchMenuCatalogIfChanged().then((latest) => {
        if (!active || !latest) return;
        setCatalogReady(true);
        setCatalog(latest);
      });
      fetchAvailabilitySnapshot().then((snap) => {
        if (!active) return;
        setAvailability(snap.products);
        setCategoryAvailability(snap.categories);
      });
      fetchStoreStatusConfig().then((latest) => {
        if (!active) return;
        setStoreStatus(latest);
      });
    }, 3500);

    const handleFocusSync = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchMenuCatalogIfChanged().then((latest) => {
          if (!active || !latest) return;
          setCatalog(latest);
          setCatalogReady(true);
        });
        fetchAvailabilitySnapshot().then((snap) => {
          if (!active) return;
          setAvailability(snap.products);
          setCategoryAvailability(snap.categories);
        });
        fetchStoreStatusConfig().then((latest) => {
          if (!active) return;
          setStoreStatus(latest);
        });
      }
    };

    window.addEventListener("focus", handleFocusSync);
    document.addEventListener("visibilitychange", handleFocusSync);
    window.addEventListener("storage", updateCatalog);
    window.addEventListener("storage", updateAvailability);
    window.addEventListener("storage", updateStoreStatus);
    window.addEventListener(MENU_CATALOG_EVENT, updateCatalog);
    window.addEventListener(PRODUCT_AVAILABILITY_EVENT, updateAvailability);
    window.addEventListener(STORE_STATUS_EVENT, updateStoreStatus);

    return () => {
      active = false;
      clearInterval(heartbeat);
      clearInterval(clockTick);
      window.removeEventListener("focus", handleFocusSync);
      document.removeEventListener("visibilitychange", handleFocusSync);
      window.removeEventListener("storage", updateCatalog);
      window.removeEventListener("storage", updateAvailability);
      window.removeEventListener("storage", updateStoreStatus);
      window.removeEventListener(MENU_CATALOG_EVENT, updateCatalog);
      window.removeEventListener(PRODUCT_AVAILABILITY_EVENT, updateAvailability);
      window.removeEventListener(STORE_STATUS_EVENT, updateStoreStatus);
      unsubscribeAvailability();
      unsubscribeCatalog();
      unsubscribeStoreStatus();
    };
  }, [tenantLoading, tenant, tenantId, tenantSlug]);

  // Form states
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  const scrollToMenu = () => {
    smoothScrollTo("cardapio", { duration: 1200, offset: -70 });
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !message) {
      alert("Por favor, preencha todos os campos do formulário.");
      return;
    }

    const msg = `*Mensagem de Contato - ${settings.heroTitle}*\n\n*Nome:* ${name}\n*E-mail:* ${email}\n*Mensagem:* ${message}`;
    const whatsappUrl = buildWhatsAppUrl(
      settings.whatsappNumber || settings.heroWhatsappLink || settings.contactPhone,
      msg
    );
    if (!whatsappUrl) {
      alert("WhatsApp do restaurante ainda não configurado. Edite em Aparência ou em src/config/restaurant.ts.");
      return;
    }
    window.open(whatsappUrl, "_blank");
    
    setName("");
    setEmail("");
    setMessage("");
  };

  const showPrimarySpecialties =
    isDefaultPrimaryTenant() || Boolean(settings.aboutImages?.some((u) => Boolean(u && u.trim())));

  const specialtyDishes = [
    { name: "Tapiocas Doces", img: (settings.aboutImages && settings.aboutImages[0]) || docesImg },
    { name: "Tapiocas Salgadas", img: (settings.aboutImages && settings.aboutImages[1]) || salgadasImg },
    { name: "Tapiocas Rendadas", img: (settings.aboutImages && settings.aboutImages[2]) || rendadaImg },
    { name: "Clássicas", img: (settings.aboutImages && settings.aboutImages[3]) || classicasImg },
  ];

  if (
    tenantLoading ||
    themeLoading ||
    (!tenantNotFound && subscriptionValid && activeTenantKey && loadedTenantKey !== activeTenantKey)
  ) {
    return (
      <div className="min-h-[80vh] bg-white flex flex-col items-center justify-center px-6 text-center font-sans-montserrat">
        <div className="w-12 h-12 rounded-2xl border-4 border-orange-200 border-t-[#FF7A00] animate-spin mb-4" />
        <p className="text-sm font-bold text-slate-500">Carregando cardápio...</p>
      </div>
    );
  }

  if (tenantNotFound) {
    return (
      <div className="min-h-[80vh] bg-slate-50 flex flex-col items-center justify-center px-6 text-center font-sans-montserrat">
        <div className="max-w-md w-full rounded-3xl bg-white border border-slate-200 p-8 shadow-xl space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Store size={28} />
          </div>
          <h1 className="text-2xl font-black text-slate-900">Restaurante não encontrado</h1>
          <p className="text-sm text-slate-500">
            Verifique o link informado e tente novamente.
          </p>
        </div>
      </div>
    );
  }

  // Regra crítica SaaS: se o restaurante NÃO for pagante/ativo nem em teste válido, exibe "Loja indisponível" e oculta todo o cardápio
  if (!subscriptionValid) {
    const logo = tenant?.logo_url || settings.logoUrl || "/logo.svg";
    const restaurantName = tenant?.name || settings.heroTitle || "Restaurante";
    return (
      <div className="min-h-[80vh] bg-slate-50 flex flex-col items-center justify-center px-6 py-16 text-center font-sans-montserrat">
        <div className="max-w-md w-full rounded-3xl bg-white border border-slate-200 p-8 shadow-xl space-y-5">
          <div className="w-20 h-20 rounded-2xl bg-white border border-slate-200 p-1.5 mx-auto shadow-sm flex items-center justify-center overflow-hidden">
            <img src={logo} alt={restaurantName} className="w-full h-full object-contain rounded-xl" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-black text-[#0C2340]">{restaurantName}</h1>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-black uppercase tracking-wider">
              <Lock size={14} />
              <span>Loja indisponível</span>
            </div>
            <p className="text-xs text-slate-500 pt-1 leading-relaxed">
              Esta loja está temporariamente indisponível no momento.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-800 font-sans-montserrat">
      
      {/* Hero section */}
      <section id="inicio">
        {!storeOpen && (
          <div className="w-full bg-red-600 text-white py-2.5 px-4 text-center shadow-md">
            <div className="max-w-5xl mx-auto flex items-center justify-center gap-2 text-xs sm:text-sm font-black uppercase tracking-wider">
              <Lock size={15} className="flex-shrink-0" />
              <span>Loja Fechada — No momento não estamos aceitando pedidos</span>
            </div>
          </div>
        )}
        <Hero />
        <PromotionBanner />
      </section>

      {/* Seção "Sobre Nós" */}
      <section
        id="sobre"
        className="bg-white py-20 border-b border-slate-100 relative overflow-hidden"
      >
        <div className="max-w-4xl mx-auto px-6 text-center space-y-6 relative z-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-50 border border-orange-200/80 shadow-xs">
            <Sparkles size={14} className="text-[#FF7A00]" />
            <span className="text-[11px] font-black uppercase tracking-[0.2em] text-[#FF7A00]">
              Nossa História
            </span>
          </div>

          <h2 className="text-3xl md:text-5xl font-black text-[#0C2340] tracking-tight">
            {settings.aboutTitle}
          </h2>

          {/* Separador */}
          <div className="w-16 h-1 bg-gradient-to-r from-[#00A8E8] via-[#FF7A00] to-[#FFB703] rounded-full mx-auto" />

          <p className="mt-4 text-sm md:text-base text-slate-600 font-medium max-w-2xl mx-auto leading-relaxed whitespace-pre-line">
            {settings.aboutText}
          </p>

          {/* ── CARD DE LOCALIZAÇÃO & ATENDIMENTO (ESTILO GOOGLE MAPS) ── */}
          <div className="w-full max-w-4xl mx-auto mt-10 p-5 sm:p-8 rounded-3xl bg-white border border-slate-200 shadow-xl text-left grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            
            {/* Coluna 1: Mapa com Pin & Card do Google Maps */}
            <a
              href={settings.mapsUrl || "#contato"}
              target={settings.mapsUrl ? "_blank" : undefined}
              rel={settings.mapsUrl ? "noopener noreferrer" : undefined}
              onClick={
                settings.mapsUrl
                  ? undefined
                  : (e) => {
                      e.preventDefault();
                      smoothScrollTo("contato", { duration: 1000, offset: -70 });
                    }
              }
              className="relative block rounded-2xl overflow-hidden border border-slate-200/90 shadow-md group hover:shadow-xl transition-all duration-300 cursor-pointer bg-slate-100"
            >
              {/* Imagem do mapa configurável */}
              {settings.mapImageUrl || isDefaultPrimaryTenant() ? (
                <img
                  src={settings.mapImageUrl || RESTAURANT_CONFIG.mapImageUrl}
                  alt={`Mapa ${settings.heroTitle}`}
                  className="w-full h-64 sm:h-72 object-cover group-hover:scale-105 transition-transform duration-500"
                />
              ) : (
                <div className="w-full h-64 sm:h-72 bg-gradient-to-br from-slate-200 via-slate-100 to-orange-50 flex items-center justify-center">
                  <MapPin size={44} className="text-[#FF7A00]/60" />
                </div>
              )}

              {/* Card Flutuante Superior Esquerdo estilo Google Maps */}
              <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-md px-3.5 py-2.5 rounded-xl shadow-lg border border-slate-200/80 max-w-[210px] sm:max-w-[230px] flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-orange-50 border border-orange-200 flex items-center justify-center flex-shrink-0 text-[#FF7A00]">
                  <MapPin size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-black text-xs text-[#0C2340] leading-tight truncate">
                    {settings.heroTitle}
                  </h4>
                  <p className="text-[10px] text-slate-500 truncate mt-0.5">
                    {settings.addressCityState}
                  </p>
                  {settings.mapsUrl && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-[#FF7A00] mt-1 hover:underline">
                      <span>Ver no Maps</span>
                      <ExternalLink size={10} />
                    </span>
                  )}
                </div>
              </div>

              {/* Botão flutuante inferior no mapa */}
              {settings.mapsUrl && (
                <div className="absolute bottom-3 right-3 bg-[#0C2340] text-white text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-lg shadow-md flex items-center gap-1.5 group-hover:bg-[#FF7A00] transition-colors">
                  <Navigation size={12} />
                  <span>Abrir Rota</span>
                </div>
              )}
            </a>

            {/* Coluna 2: Informações da Empresa */}
            <div className="space-y-4">
              <div>
                <span className="text-[10px] font-black tracking-[0.2em] uppercase text-[#FF7A00] bg-orange-50 border border-orange-200/60 px-2.5 py-1 rounded-full inline-block mb-1.5">
                  Localização &amp; Contato
                </span>
                <h3 className="text-2xl sm:text-3xl font-black text-[#0C2340] tracking-tight">
                  {settings.heroTitle}
                </h3>
              </div>

              {/* Endereço */}
              <div className="space-y-1 text-xs text-slate-600 font-medium">
                <div className="flex items-start gap-2">
                  <MapPin size={16} className="text-[#FF7A00] flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-slate-800 font-bold">{settings.addressStreet}</p>
                    <p className="text-slate-500">
                      {settings.addressCityState}
                      {settings.cep ? `, ${settings.cep}` : ""}
                    </p>
                  </div>
                </div>
              </div>

              {/* Contatos */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-black uppercase tracking-wider text-[#0C2340]">Contatos</p>
                <div className="space-y-1 text-xs text-slate-600">
                  <p className="flex items-center gap-2 font-bold text-slate-800">
                    <Phone size={14} className="text-[#00A8E8]" />
                    {settings.contactPhone} <span className="text-[10px] text-slate-400 font-normal">(WhatsApp &amp; Pedidos)</span>
                  </p>
                </div>
              </div>

              {/* Botões de Ação */}
              <div className="pt-3 flex flex-col sm:flex-row items-center gap-3">
                {(() => {
                  const whatsappHref = buildWhatsAppUrl(
                    settings.whatsappNumber || settings.heroWhatsappLink
                  );
                  return (
                    <a
                      href={whatsappHref || "#contato"}
                      target={whatsappHref ? "_blank" : undefined}
                      rel={whatsappHref ? "noopener noreferrer" : undefined}
                      onClick={
                        whatsappHref
                          ? undefined
                          : (e) => {
                              e.preventDefault();
                              smoothScrollTo("contato", { duration: 1000, offset: -70 });
                            }
                      }
                      className="w-full sm:w-auto flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0C2340] hover:bg-[#FF7A00] text-white font-black text-xs tracking-wider uppercase shadow-md transition-all duration-300 hover:scale-102 cursor-pointer"
                    >
                      <MessageCircle size={16} className="text-green-400" />
                      <span>{settings.heroButtonWhatsappText || "Pedir no WhatsApp"}</span>
                    </a>
                  );
                })()}

                {settings.mapsUrl && (
                  <a
                    href={settings.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border-2 border-slate-200 hover:border-[#FF7A00] hover:text-[#FF7A00] text-slate-700 font-black text-xs tracking-wider uppercase transition-all duration-300 cursor-pointer"
                  >
                    <Navigation size={14} />
                    <span>Como Chegar</span>
                  </a>
                )}
              </div>

            </div>
          </div>

          {/* Fotos dos destaques */}
          {showPrimarySpecialties && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 mt-10 select-none max-w-4xl mx-auto">
            {specialtyDishes.map((dish, i) => (
              <div
                key={i}
                className="group relative overflow-hidden rounded-2xl shadow-lg border-2 border-orange-100/80 bg-white aspect-square hover:shadow-2xl transition-all duration-300 hover:-translate-y-1.5"
              >
                <img
                  src={dish.img}
                  alt={dish.name}
                  className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0C2340]/90 via-[#0C2340]/20 to-transparent flex items-end p-3.5 sm:p-4">
                  <span className="text-white font-black text-xs sm:text-sm tracking-wider uppercase drop-shadow-md">
                    {dish.name}
                  </span>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      </section>

      {/* Menu/Cardápio */}
      <section
        id="cardapio"
        className="max-w-6xl mx-auto px-6 py-20"
      >
        <div className="text-center mb-16 space-y-3">
          <span className="text-[11px] font-black text-[#FF7A00] tracking-[0.25em] uppercase bg-orange-100/70 border border-orange-300 px-4 py-1.5 rounded-full inline-block shadow-xs">
            Sabores Selecionados
          </span>

          <h2 className="text-3xl md:text-5xl font-black text-[#0C2340] tracking-tight">
            Cardápio
          </h2>

          <p className="text-slate-600 text-sm md:text-base max-w-lg mx-auto font-medium leading-relaxed">
            {settings.menuSubtitle}
          </p>
        </div>

        {!storeOpen && (
          <div className="mb-10 rounded-3xl border-2 border-red-200 bg-red-50 px-6 py-5 flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left shadow-sm">
            <div className="w-11 h-11 rounded-2xl bg-red-600 text-white flex items-center justify-center flex-shrink-0 shadow-md">
              <Lock size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-red-700 uppercase tracking-wide">
                Loja Fechada
              </h3>
              <p className="text-xs sm:text-sm text-red-600 font-semibold mt-0.5">
                No momento nossa loja está fechada e todos os itens estão temporariamente indisponíveis.
              </p>
            </div>
          </div>
        )}

        <div className="space-y-14">
          {!catalogReady ? (
            <div className="grid gap-4 grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-3xl border border-gray-100 bg-gray-50 p-4 space-y-3 animate-pulse"
                >
                  <div className="aspect-[4/3] rounded-2xl bg-gray-200" />
                  <div className="h-4 w-3/4 rounded bg-gray-200" />
                  <div className="h-3 w-full rounded bg-gray-200" />
                  <div className="h-5 w-1/3 rounded bg-gray-200" />
                </div>
              ))}
            </div>
          ) : (
          catalog.categories.map((category) => {
            const categoryProducts = availableProducts.filter((product) => product.categoryId === category.id);
            if (categoryProducts.length === 0) return null;

            const isCategoryPaused =
              categoryAvailability[category.id] !== undefined
                ? categoryAvailability[category.id] === false
                : category.available === false;
            return (
              <div key={category.id} className="space-y-6">
                <div className="flex flex-wrap items-center gap-3">
                  <div className={`w-3 h-3 rounded-full ${isCategoryPaused ? "bg-amber-500" : "bg-[#FF7A00]"}`} />
                  <h3 className="text-xl md:text-2xl font-black text-[#0C2340] tracking-tight">{category.name}</h3>
                  {isCategoryPaused && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 text-xs font-black uppercase tracking-wider">
                      <PauseCircle size={13} />
                      Categoria Pausada
                    </span>
                  )}
                  <div className="h-0.5 flex-1 bg-gradient-to-r from-orange-200 to-transparent" />
                </div>

                <div className="grid gap-4 grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {categoryProducts.map((product) => {
                    const promotion = promotions.find(
                      (p) => p.product_id === product.id && p.active
                    );

                    return (
                      <ProductCard
                        key={product.id}
                        unavailableLabel={storeOpen ? "Pausado" : "Indisponível"}
                        product={{
                          ...product,
                          promotionActive: !!promotion || !!product.promotionActive,
                          promotionalPrice: promotion
                            ? product.price - promotion.discount
                            : product.promotionActive
                            ? product.promotionalPrice
                            : undefined,
                        }}
                        onAddToCart={addToCart}
                        onOpenProduct={(product) => {
                          setSelectedProduct(product);
                          setModalOpen(true);
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })
          )}
        </div>
      </section>

      <ProductModal
        open={modalOpen}
        product={liveSelectedProduct}
        catalogProducts={availableProducts}
        storeOpen={storeOpen}
        onClose={() => {
          setModalOpen(false);
          setSelectedProduct(null);
        }}
        onAddToCart={addToCart}
      />

      {/* Seção: Banner Meio (Fundo Ocean Navy com Parallax) */}
      <section
        className="relative overflow-hidden text-center min-h-[44vh] flex items-center bg-[#0B192C]"
      >
        <img 
          src={settings.middleBgImage || heroBg} 
          alt={`${settings.heroTitle} Banner`} 
          className="absolute inset-0 w-full h-full object-cover opacity-25 select-none pointer-events-none scale-105"
        />
        <div
          className="absolute inset-0 z-0 bg-gradient-to-t from-[#0B192C] via-[#0B192C]/80 to-[#0B192C]"
        />

        <div className="relative z-10 max-w-4xl mx-auto px-6 py-20 space-y-6">
          <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-white/10 border border-white/20 backdrop-blur-md">
            <ShieldCheck size={16} className="text-[#FFB703]" />
            <span className="text-[11px] font-black uppercase tracking-[0.2em] text-[#FFB703]">
              Qualidade Garantida
            </span>
          </div>

          <h2 className="text-2xl md:text-4xl font-black tracking-wide text-white leading-snug uppercase drop-shadow-md">
            {settings.middleTitle}
          </h2>
          
          <p className="text-slate-200 text-sm md:text-base font-medium tracking-wide max-w-2xl mx-auto leading-relaxed drop-shadow-xs">
            {settings.middleSubtitle}
          </p>

          <div className="pt-4">
            <button 
              onClick={scrollToMenu}
              className="px-10 py-4 bg-gradient-to-r from-[#FF7A00] to-[#FF9E00] hover:from-[#E05A00] hover:to-[#FF7A00] text-white font-black text-xs md:text-sm tracking-[0.25em] uppercase rounded-full shadow-xl shadow-orange-950/40 hover:scale-105 active:scale-95 transition-all duration-300 cursor-pointer"
            >
              {settings.middleButtonText}
            </button>
          </div>
        </div>
      </section>

      {/* Seção: "CONTATO" */}
      <section
        id="contato"
        className="text-white py-20 border-b border-black/10 relative overflow-hidden"
        style={{
          background: "linear-gradient(135deg, #FF7A00 0%, #E85D04 50%, #C44900 100%)",
        }}
      >
        <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 md:grid-cols-2 gap-12 items-start relative z-10">
          
          {/* Coluna Esquerda: Informações de Contato */}
          <div className="space-y-6">
            <div>
              <span className="text-[11px] font-black tracking-[0.25em] uppercase bg-white/20 px-3.5 py-1 rounded-full text-white inline-block mb-3">
                Fale Conosco
              </span>
              <h2 className="text-3xl md:text-4xl font-black uppercase tracking-tight">{settings.contactTitle}</h2>
              <p className="text-sm text-white/90 font-medium mt-2">{settings.contactSubtitle}</p>
            </div>

            <div className="space-y-4 text-sm font-semibold tracking-wide text-white">
              <div className="flex items-start gap-3.5 bg-black/10 p-3.5 rounded-xl backdrop-blur-xs">
                <Phone size={20} className="text-white mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-[10px] text-white/70 uppercase tracking-widest font-black">Telefone / WhatsApp</p>
                  <p className="text-base font-bold">{settings.contactPhone}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Coluna Direita: Formulário de Contato */}
          <form onSubmit={handleContactSubmit} className="space-y-4 bg-black/20 p-6 sm:p-8 rounded-3xl backdrop-blur-md border border-white/20 shadow-2xl">
            <h3 className="text-lg font-black text-white uppercase tracking-wider mb-2">Envie uma Mensagem</h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-white tracking-wider uppercase">Seu Nome</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Carlos Silva"
                  className="w-full border border-white/30 focus:border-white focus:bg-white/15 bg-white/10 rounded-xl p-3 text-sm outline-none text-white placeholder:text-white/40 transition-all duration-300"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-white tracking-wider uppercase">E-mail</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@email.com"
                  className="w-full border border-white/30 focus:border-white focus:bg-white/15 bg-white/10 rounded-xl p-3 text-sm outline-none text-white placeholder:text-white/40 transition-all duration-300"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-white tracking-wider uppercase">Mensagem</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Como podemos te ajudar?"
                rows={3}
                className="w-full border border-white/30 focus:border-white focus:bg-white/15 bg-white/10 rounded-xl p-3 text-sm outline-none text-white placeholder:text-white/40 transition-all duration-300 resize-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-4 bg-white hover:bg-slate-100 text-[#E05A00] font-black text-xs sm:text-sm tracking-widest uppercase rounded-xl hover:scale-[1.02] active:scale-95 transition-all duration-300 shadow-lg cursor-pointer"
            >
              ENVIAR NO WHATSAPP
            </button>
          </form>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          RODAPÉ PREMIUM & ALTO CONTRASTE
         ═══════════════════════════════════════════════════════════════ */}
      <footer className="bg-[#0B192C] text-white pt-16 pb-10 border-t-4 border-[#FF7A00]">
        <div className="max-w-6xl mx-auto px-6">
          
          {/* Seção Centralizada: Marca & Logo */}
          <div className="flex flex-col items-center text-center max-w-xl mx-auto space-y-4 pb-12 border-b border-white/15">
            <div className="flex items-center justify-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-white p-1 shadow-lg border-2 border-orange-500/50 flex items-center justify-center">
                <img
                  src={
                    settings.logoUrl ||
                    tenant?.logo_url ||
                    (isDefaultPrimaryTenant() ? RESTAURANT_CONFIG.logoUrl : "/logo.svg")
                  }
                  alt={settings.heroTitle || tenant?.name || "Restaurante"}
                  className="w-full h-full object-contain rounded-xl"
                />
              </div>
              <div className="text-left">
                <h3 className="font-black text-2xl text-white tracking-tight leading-none">
                  {settings.heroTitle.trim().includes(" ") ? (
                    <>
                      {settings.heroTitle.trim().split(/\s+/).slice(0, -1).join(" ")}{" "}
                      <span className="text-[#FF7A00]">
                        {settings.heroTitle.trim().split(/\s+/).slice(-1)[0]}
                      </span>
                    </>
                  ) : (
                    settings.heroTitle
                  )}
                </h3>
                <p className="text-[10px] font-black text-[#FFB703] tracking-[0.15em] uppercase mt-1">
                  OBRIGADO PELA PREFERÊNCIA!
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed font-medium max-w-md">
              {settings.footerDescription}
            </p>

            <div className="flex items-center gap-2 text-xs font-bold text-[#FFB703] bg-white/5 py-1.5 px-3 rounded-lg border border-white/10 w-fit">
              <Heart size={14} className="text-red-400 fill-red-400" />
              Feito com carinho e qualidade
            </div>
          </div>

          {/* Bottom Bar / Copyright */}
          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div className="space-y-1">
              <p className="text-xs font-bold text-white tracking-wider">
                {settings.footerCopy}
              </p>
              <p className="text-[10px] text-slate-400 font-semibold">
                {settings.footerSubCopy}
              </p>
            </div>

            {/* Botão de Voltar ao Topo */}
            <button
              onClick={() => smoothScrollTo(0, { duration: 1300 })}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-[#FF7A00] text-white text-xs font-black tracking-wider transition-all duration-300 cursor-pointer border border-white/10 hover:border-transparent hover:scale-105"
            >
              <span>Voltar ao Topo</span>
              <ChevronUp size={16} />
            </button>
          </div>

        </div>
      </footer>
    </div>
  );
}
