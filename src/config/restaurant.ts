/**
 * Configuração central da identidade comercial do restaurante.
 *
 * Você pode personalizar estes valores diretamente aqui, via variáveis de
 * ambiente (`VITE_RESTAURANT_*` no arquivo `.env`) ou pelo painel administrativo
 * em `/admin/aparencia`.
 */
export interface RestaurantConfig {
  name: string;
  slug: string;
  taglineBadge: string;
  description: string;
  logoUrl: string;
  faviconUrl: string;
  addressStreet: string;
  addressCityState: string;
  cep: string;
  mapsUrl: string;
  mapImageUrl: string;
  phone: string;
  whatsappNumber: string;
  openingHours: string;
  footerCopy: string;
  footerDescription: string;
  menuSubtitle: string;
  adminEmailPlaceholder: string;
  websiteUrl: string;
}

const env = import.meta.env;

function envString(key: string, fallback: string): string {
  const value = env[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export function getWhatsAppDigits(value?: string | null): string {
  const digits = (value || "").replace(/\D/g, "");
  if (!digits) return "";
  // Se vier com DDD + número (10 ou 11 dígitos), prefixa DDI 55 (Brasil)
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phoneOrLink?: string | null, message?: string): string {
  const raw = (phoneOrLink || "").trim();
  if (!raw) return "";

  let baseUrl: string;
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    baseUrl = raw.split("?")[0];
  } else {
    const digits = getWhatsAppDigits(raw);
    if (!digits) return "";
    baseUrl = `https://wa.me/${digits}`;
  }

  if (!message) return baseUrl;
  return `${baseUrl}?text=${encodeURIComponent(message)}`;
}

export function getRestaurantSlug(name?: string | null): string {
  const base = (name || RESTAURANT_CONFIG.name || "restaurante")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "restaurante";
}

export const THEME_SETTINGS_STORAGE_KEY = "tapiocas_bt_theme_settings";

export const RESTAURANT_CONFIG: RestaurantConfig = {
  name: envString("VITE_RESTAURANT_NAME", "Tapiocas BT"),
  slug: envString("VITE_RESTAURANT_SLUG", "tapiocas-bt"),
  taglineBadge: envString("VITE_RESTAURANT_TAGLINE", "SABOR E QUALIDADE EM CADA MORDIDA!"),
  description: envString(
    "VITE_RESTAURANT_DESCRIPTION",
    "Tapiocas BT – Sabor e qualidade em cada mordida! Tapiocas doces e salgadas preparadas na hora com recheios generosos."
  ),
  logoUrl: envString("VITE_RESTAURANT_LOGO_URL", "/logo-tapiocas-bt.jpg"),
  faviconUrl: envString("VITE_RESTAURANT_FAVICON_URL", "/favicon.svg"),
  addressStreet: envString(
    "VITE_RESTAURANT_ADDRESS_STREET",
    "Rua João Tarchiani, 33 — Jardim Santa Laura"
  ),
  addressCityState: envString("VITE_RESTAURANT_ADDRESS_CITY", "Itu — SP"),
  cep: envString("VITE_RESTAURANT_CEP", "13306-671"),
  mapsUrl: envString(
    "VITE_RESTAURANT_MAPS_URL",
    "https://www.google.com/maps/search/?api=1&query=Rua+Jo%C3%A3o+Tarchiani%2C+33+-+Jardim+Santa+Laura%2C+Itu+-+SP%2C+13306-671"
  ),
  mapImageUrl: envString("VITE_RESTAURANT_MAP_IMAGE_URL", "/mapa-placeholder.svg"),
  phone: envString("VITE_RESTAURANT_PHONE", "(11) 96653-6098"),
  whatsappNumber: getWhatsAppDigits(envString("VITE_RESTAURANT_WHATSAPP", "5511966536098")),
  openingHours: envString(
    "VITE_RESTAURANT_HOURS",
    "Ter - Sex: 18h00 às 23h30\nSáb & Dom: 18h00 às 00h00"
  ),
  footerCopy: envString(
    "VITE_RESTAURANT_FOOTER_COPY",
    `© ${new Date().getFullYear()} TAPIOCAS BT. TODOS OS DIREITOS RESERVADOS.`
  ),
  footerDescription: envString(
    "VITE_RESTAURANT_FOOTER_DESC",
    "Sabor e qualidade em cada mordida! Tapiocas artesanais doces e salgadas preparadas na hora com ingredientes selecionados."
  ),
  menuSubtitle: envString(
    "VITE_RESTAURANT_MENU_SUBTITLE",
    "Tapiocas doces e salgadas preparadas na hora, massa leve e recheios generosos."
  ),
  adminEmailPlaceholder: envString("VITE_RESTAURANT_ADMIN_EMAIL", "admin@tapiocasbt.com"),
  websiteUrl: envString("VITE_RESTAURANT_WEBSITE_URL", ""),
};

export function getActiveRestaurantIdentity(): {
  name: string;
  phone: string;
  whatsappNumber: string;
  logoUrl: string;
  addressStreet: string;
  addressCityState: string;
  cep: string;
} {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(THEME_SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          heroTitle: string;
          contactPhone: string;
          whatsappNumber: string;
          heroWhatsappLink: string;
          logoUrl: string;
          addressStreet: string;
          addressCityState: string;
          cep: string;
        }>;
        const name = (parsed.heroTitle || RESTAURANT_CONFIG.name).trim();
        const phone = (parsed.contactPhone || RESTAURANT_CONFIG.phone).trim();
        const whatsappNumber = getWhatsAppDigits(
          parsed.whatsappNumber || parsed.heroWhatsappLink || RESTAURANT_CONFIG.whatsappNumber
        );
        return {
          name,
          phone,
          whatsappNumber,
          logoUrl: (parsed.logoUrl || RESTAURANT_CONFIG.logoUrl).trim(),
          addressStreet: (parsed.addressStreet || RESTAURANT_CONFIG.addressStreet).trim(),
          addressCityState: (parsed.addressCityState || RESTAURANT_CONFIG.addressCityState).trim(),
          cep: (parsed.cep ?? RESTAURANT_CONFIG.cep).trim(),
        };
      }
    }
  } catch {
    // ignore storage errors
  }

  return {
    name: RESTAURANT_CONFIG.name,
    phone: RESTAURANT_CONFIG.phone,
    whatsappNumber: RESTAURANT_CONFIG.whatsappNumber,
    logoUrl: RESTAURANT_CONFIG.logoUrl,
    addressStreet: RESTAURANT_CONFIG.addressStreet,
    addressCityState: RESTAURANT_CONFIG.addressCityState,
    cep: RESTAURANT_CONFIG.cep,
  };
}
