import { createContext, useContext, useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  RESTAURANT_CONFIG,
  THEME_SETTINGS_STORAGE_KEY,
  buildWhatsAppUrl,
  getWhatsAppDigits,
} from "../config/restaurant";
import { useTenant } from "./TenantContext";
import {
  getTenantStorageKey,
  isDefaultPrimaryTenant,
  type ActiveTenantSnapshot,
} from "../lib/tenantScope";
import { emitTenantLiveAction } from "../lib/liveActivity";

export interface ThemeSettings {
  primaryColor: string;
  primaryHover: string;
  bgColor: string;
  darkBgColor: string;
  titleColor: string;
  subtitleColor: string;
  bodyTextColor: string;
  lightTextColor: string;
  fontFamily: string;

  logoUrl: string;
  addressStreet: string;
  addressCityState: string;
  cep: string;
  mapsUrl: string;
  mapImageUrl: string;
  whatsappNumber: string;

  heroTitle: string;
  heroBadge: string;
  heroTagline: string;
  heroButtonText: string;
  heroButtonWhatsappText: string;
  heroWhatsappLink: string;
  heroBgImage: string;

  aboutTitle: string;
  aboutText: string;
  aboutLeftTitle: string;
  aboutLeftDesc: string;
  aboutRightTitle: string;
  aboutRightDesc: string;
  aboutImages: string[];

  menuSubtitle: string;

  middleTitle: string;
  middleSubtitle: string;
  middleButtonText: string;
  middleBgImage: string;

  contactTitle: string;
  contactSubtitle: string;
  contactPhone: string;
  contactHours: string;

  footerCopy: string;
  footerDescription: string;
  footerSubCopy: string;
  customCss: string;
}

export const defaultThemeSettings: ThemeSettings = {
  primaryColor: "#FF7A00",
  primaryHover: "#E85D04",
  bgColor: "#FFFFFF",
  darkBgColor: "#0B192C",
  titleColor: "#0C2340",
  subtitleColor: "#FF7A00",
  bodyTextColor: "#334155",
  lightTextColor: "#FFFFFF",
  fontFamily: "'Montserrat', sans-serif",

  logoUrl: RESTAURANT_CONFIG.logoUrl,
  addressStreet: RESTAURANT_CONFIG.addressStreet,
  addressCityState: RESTAURANT_CONFIG.addressCityState,
  cep: RESTAURANT_CONFIG.cep,
  mapsUrl: RESTAURANT_CONFIG.mapsUrl,
  mapImageUrl: RESTAURANT_CONFIG.mapImageUrl,
  whatsappNumber: RESTAURANT_CONFIG.whatsappNumber,

  heroTitle: RESTAURANT_CONFIG.name,
  heroBadge: RESTAURANT_CONFIG.taglineBadge,
  heroTagline:
    "Tapiocas Doces e Salgadas preparadas na hora!\nMassa artesanal leve e sequinha com recheios generosos.\n\nSabor e qualidade em cada mordida!",
  heroButtonText: "Ver Cardápio",
  heroButtonWhatsappText: "Pedir no WhatsApp",
  heroWhatsappLink: buildWhatsAppUrl(RESTAURANT_CONFIG.whatsappNumber),
  heroBgImage: "",

  aboutTitle: `Sobre a ${RESTAURANT_CONFIG.name}`,
  aboutText:
    "A Tapiocas BT nasceu com a paixão de levar tapiocas artesanais irresistíveis até você.\nCada tapioca é preparada na hora com goma selecionada e recheios generosos doces e salgados que conquistam em cada mordida!",
  aboutLeftTitle: "MASSA ARTESANAL",
  aboutLeftDesc: "Preparada na hora com goma selecionada para textura leve, macia e sequinha.",
  aboutRightTitle: "RECHEIOS GENEROSOS",
  aboutRightDesc: "Combinações doces, salgadas e rendadas preparadas com muito capricho.",
  aboutImages: [],

  menuSubtitle: RESTAURANT_CONFIG.menuSubtitle,

  middleTitle: RESTAURANT_CONFIG.taglineBadge,
  middleSubtitle:
    "Nossas tapiocas doces, salgadas e rendadas são preparadas na hora com ingredientes frescos e muito capricho. Peça agora e surpreenda-se!",
  middleButtonText: "CONHEÇA NOSSO CARDÁPIO",
  middleBgImage: "",

  contactTitle: "CONTATO & ATENDIMENTO",
  contactSubtitle: `${RESTAURANT_CONFIG.name} • Delivery & Retirada`,
  contactPhone: RESTAURANT_CONFIG.phone,
  contactHours: RESTAURANT_CONFIG.openingHours,

  footerCopy: RESTAURANT_CONFIG.footerCopy,
  footerDescription: RESTAURANT_CONFIG.footerDescription,
  footerSubCopy: `${RESTAURANT_CONFIG.taglineBadge} • Todos os direitos reservados.`,
  customCss: "",
};

const neutralThemeSettings: ThemeSettings = {
  primaryColor: "#FF7A00",
  primaryHover: "#E85D04",
  bgColor: "#FFFFFF",
  darkBgColor: "#0B192C",
  titleColor: "#0C2340",
  subtitleColor: "#FF7A00",
  bodyTextColor: "#334155",
  lightTextColor: "#FFFFFF",
  fontFamily: "'Montserrat', sans-serif",
  logoUrl: "",
  addressStreet: "",
  addressCityState: "",
  cep: "",
  mapsUrl: "",
  mapImageUrl: "",
  whatsappNumber: "",
  heroTitle: "",
  heroBadge: "",
  heroTagline: "",
  heroButtonText: "Ver Cardápio",
  heroButtonWhatsappText: "Pedir no WhatsApp",
  heroWhatsappLink: "",
  heroBgImage: "",
  aboutTitle: "",
  aboutText: "",
  aboutLeftTitle: "PREPARO NA HORA",
  aboutLeftDesc: "",
  aboutRightTitle: "QUALIDADE & SABOR",
  aboutRightDesc: "",
  aboutImages: [],
  menuSubtitle: "",
  middleTitle: "",
  middleSubtitle: "",
  middleButtonText: "CONHEÇA NOSSO CARDÁPIO",
  middleBgImage: "",
  contactTitle: "CONTATO & ATENDIMENTO",
  contactSubtitle: "",
  contactPhone: "",
  contactHours: "",
  footerCopy: "",
  footerDescription: "",
  footerSubCopy: "",
  customCss: "",
};

function buildBaseSettingsForTenant(tenant: ActiveTenantSnapshot | null): ThemeSettings {
  if (!tenant) {
    return neutralThemeSettings;
  }

  if (tenant.slug === "tapiocas-bt") {
    return defaultThemeSettings;
  }

  const name = tenant.name || "Restaurante";
  const whatsapp = getWhatsAppDigits(tenant.whatsapp_number || tenant.phone || "");

  return {
    ...defaultThemeSettings,
    logoUrl: tenant.logo_url || "/logo.svg",
    addressStreet: tenant.address_street || "Endereço a definir",
    addressCityState: tenant.address_city_state || "",
    cep: tenant.cep || "",
    mapsUrl: tenant.maps_url || "",
    whatsappNumber: whatsapp,
    heroTitle: name,
    heroBadge: "SABOR • QUALIDADE • BOM ATENDIMENTO",
    heroTagline: `Bem-vindo ao ${name}!\nFaça seu pedido online com praticidade e rapidez.`,
    heroWhatsappLink: buildWhatsAppUrl(whatsapp),
    aboutTitle: `Sobre ${name}`,
    aboutText: `${name} prepara cada pedido na hora com ingredientes frescos e selecionados para levar qualidade até você.`,
    aboutLeftTitle: "PREPARO NA HORA",
    aboutLeftDesc: "Ingredientes frescos e preparo artesanal em cada pedido.",
    aboutRightTitle: "QUALIDADE & SABOR",
    aboutRightDesc: "Receitas selecionadas com muito capricho para encantar você.",
    menuSubtitle: `Conheça as opções preparadas na hora pelo ${name}.`,
    middleTitle: "QUALIDADE E BOM ATENDIMENTO",
    middleSubtitle: `Peça agora no ${name} e receba quentinho no conforto da sua casa!`,
    contactSubtitle: `${name} • Delivery & Retirada`,
    contactPhone: tenant.phone || "(00) 00000-0000",
    footerCopy: `© ${new Date().getFullYear()} ${name.toUpperCase()}. TODOS OS DIREITOS RESERVADOS.`,
    footerDescription: `${name} — Ingredientes selecionados e atendimento ágil para você.`,
    footerSubCopy: "Sabor • Qualidade • Bom Atendimento • Todos os direitos reservados.",
  };
}

interface ThemeContextType {
  settings: ThemeSettings;
  updateSettings: (newSettings: Partial<ThemeSettings>) => Promise<boolean>;
  loading: boolean;
  refreshTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

function normalizeThemeSettings(
  raw: Partial<ThemeSettings>,
  base: ThemeSettings = defaultThemeSettings
): ThemeSettings {
  const merged: ThemeSettings = { ...base, ...raw };
  const resolvedWhatsapp = getWhatsAppDigits(merged.whatsappNumber || merged.heroWhatsappLink);
  merged.whatsappNumber = resolvedWhatsapp;
  if (!merged.heroWhatsappLink && resolvedWhatsapp) {
    merged.heroWhatsappLink = buildWhatsAppUrl(resolvedWhatsapp);
  }
  return merged;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { tenant, tenantId, tenantSlug, tenantLoading } = useTenant();
  const [settings, setSettings] = useState<ThemeSettings>(() => neutralThemeSettings);
  const [loading, setLoading] = useState(true);

  const applyStyles = (theme: ThemeSettings) => {
    let styleVarsEl = document.getElementById("dynamic-theme-vars");
    if (!styleVarsEl) {
      styleVarsEl = document.createElement("style");
      styleVarsEl.id = "dynamic-theme-vars";
      document.head.appendChild(styleVarsEl);
    }
    styleVarsEl.innerHTML = `
      :root {
        --primary-color: ${theme.primaryColor};
        --primary-hover: ${theme.primaryHover};
        --bg-color: ${theme.bgColor};
        --dark-bg-color: ${theme.darkBgColor};
        --title-color: ${theme.titleColor};
        --subtitle-color: ${theme.subtitleColor};
        --body-text-color: ${theme.bodyTextColor};
        --light-text-color: ${theme.lightTextColor};
        --font-family: ${theme.fontFamily};
      }
      body {
        font-family: var(--font-family) !important;
        background-color: var(--bg-color);
        color: var(--body-text-color);
      }
    `;

    let styleCssEl = document.getElementById("dynamic-theme-css");
    if (!styleCssEl) {
      styleCssEl = document.createElement("style");
      styleCssEl.id = "dynamic-theme-css";
      document.head.appendChild(styleCssEl);
    }
    styleCssEl.innerHTML = theme.customCss || "";

    if (typeof document !== "undefined" && theme.heroTitle) {
      document.title = theme.heroBadge
        ? `${theme.heroTitle} – ${theme.heroBadge}`
        : theme.heroTitle;
    }
  };

  const loadTheme = async () => {
    if (tenantLoading) {
      setLoading(true);
      setSettings(neutralThemeSettings);
      return;
    }
    setLoading(true);
    const base = buildBaseSettingsForTenant(tenant);
    const storageKey = getTenantStorageKey(THEME_SETTINGS_STORAGE_KEY);

    try {
      if (tenant?.theme_data && Object.keys(tenant.theme_data).length > 0) {
        const merged = normalizeThemeSettings(tenant.theme_data as Partial<ThemeSettings>, base);
        setSettings(merged);
        localStorage.setItem(storageKey, JSON.stringify(merged));
        applyStyles(merged);
        return;
      }

      if (isSupabaseConfigured && tenantId) {
        const { data, error } = await supabase
          .from("tenants")
          .select("theme_data")
          .eq("id", tenantId)
          .maybeSingle();

        if (!error && data?.theme_data && Object.keys(data.theme_data).length > 0) {
          const merged = normalizeThemeSettings(data.theme_data as Partial<ThemeSettings>, base);
          setSettings(merged);
          localStorage.setItem(storageKey, JSON.stringify(merged));
          applyStyles(merged);
          return;
        }
      }

      if (isSupabaseConfigured && isDefaultPrimaryTenant() && !tenantId) {
        const { data, error } = await supabase
          .from("site_theme")
          .select("theme_data")
          .eq("id", 1)
          .maybeSingle();

        if (!error && data?.theme_data && Object.keys(data.theme_data).length > 0) {
          const merged = normalizeThemeSettings(data.theme_data as Partial<ThemeSettings>, base);
          setSettings(merged);
          localStorage.setItem(storageKey, JSON.stringify(merged));
          applyStyles(merged);
          return;
        }
      }

      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = normalizeThemeSettings(JSON.parse(saved) as Partial<ThemeSettings>, base);
        setSettings(parsed);
        applyStyles(parsed);
      } else {
        setSettings(base);
        applyStyles(base);
      }
    } catch (err) {
      console.warn("Erro ao buscar tema do Supabase, utilizando local/default:", err);
      setSettings(base);
      applyStyles(base);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTheme();
  }, [tenantLoading, tenantId, tenantSlug, tenant?.theme_data]);

  useEffect(() => {
    applyStyles(settings);
  }, [settings]);

  const updateSettings = async (newSettings: Partial<ThemeSettings>) => {
    const base = buildBaseSettingsForTenant(tenant);
    const updated = normalizeThemeSettings({ ...settings, ...newSettings }, base);
    const storageKey = getTenantStorageKey(THEME_SETTINGS_STORAGE_KEY);
    setSettings(updated);
    localStorage.setItem(storageKey, JSON.stringify(updated));
    applyStyles(updated);

    if (!isSupabaseConfigured) {
      return true;
    }

    try {
      const nowIso = new Date().toISOString();
      if (tenantId) {
        const { error } = await supabase
          .from("tenants")
          .update({
            name: updated.heroTitle || tenant?.name || "Restaurante",
            logo_url: updated.logoUrl || "",
            phone: updated.contactPhone || "",
            whatsapp_number: updated.whatsappNumber || "",
            address_street: updated.addressStreet || "",
            address_city_state: updated.addressCityState || "",
            cep: updated.cep || "",
            maps_url: updated.mapsUrl || "",
            theme_data: updated,
            updated_at: nowIso,
          })
          .eq("id", tenantId);

        if (error) {
          console.error("Erro ao salvar tema do tenant no Supabase:", error);
          return false;
        }
        emitTenantLiveAction({
          kind: "theme",
          title: "Atualizou Aparência / Identidade da loja",
          detail: updated.heroTitle || "Tema salvo",
          tenantId,
        });
      }

      if (isDefaultPrimaryTenant()) {
        await supabase.from("site_theme").upsert({
          id: 1,
          theme_data: updated,
          updated_at: nowIso,
        });
      }

      return true;
    } catch (err) {
      console.error("Erro na requisição para salvar tema:", err);
      return false;
    }
  };

  return (
    <ThemeContext.Provider value={{ settings, updateSettings, loading, refreshTheme: loadTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme deve ser usado dentro de ThemeProvider");
  }
  return context;
}
