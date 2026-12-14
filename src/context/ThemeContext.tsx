import { createContext, useContext, useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import {
  RESTAURANT_CONFIG,
  THEME_SETTINGS_STORAGE_KEY,
  buildWhatsAppUrl,
  getWhatsAppDigits,
} from "../config/restaurant";

export interface ThemeSettings {
  // Cores
  primaryColor: string;
  primaryHover: string;
  bgColor: string;
  darkBgColor: string;
  titleColor: string;
  subtitleColor: string;
  bodyTextColor: string;
  lightTextColor: string;

  // Fontes
  fontFamily: string;

  // Identidade Comercial & Localização
  logoUrl: string;
  addressStreet: string;
  addressCityState: string;
  cep: string;
  mapsUrl: string;
  mapImageUrl: string;
  whatsappNumber: string;

  // Seção Hero
  heroTitle: string;
  heroBadge: string;
  heroTagline: string;
  heroButtonText: string;
  heroButtonWhatsappText: string;
  heroWhatsappLink: string;
  heroBgImage: string;

  // Seção Sobre Nós
  aboutTitle: string;
  aboutText: string;
  aboutLeftTitle: string;
  aboutLeftDesc: string;
  aboutRightTitle: string;
  aboutRightDesc: string;
  aboutImages: string[];

  // Seção Cardápio
  menuSubtitle: string;

  // Seção Banner Meio (Parallax)
  middleTitle: string;
  middleSubtitle: string;
  middleButtonText: string;
  middleBgImage: string;

  // Seção Contato
  contactTitle: string;
  contactSubtitle: string;
  contactPhone: string;
  contactHours: string;

  // Rodapé
  footerCopy: string;
  footerDescription: string;
  footerSubCopy: string;

  // Custom CSS livre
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

interface ThemeContextType {
  settings: ThemeSettings;
  updateSettings: (newSettings: Partial<ThemeSettings>) => Promise<boolean>;
  loading: boolean;
  refreshTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

function normalizeThemeSettings(raw: Partial<ThemeSettings>): ThemeSettings {
  const merged: ThemeSettings = { ...defaultThemeSettings, ...raw };
  const resolvedWhatsapp = getWhatsAppDigits(merged.whatsappNumber || merged.heroWhatsappLink);
  merged.whatsappNumber = resolvedWhatsapp;
  if (!merged.heroWhatsappLink && resolvedWhatsapp) {
    merged.heroWhatsappLink = buildWhatsAppUrl(resolvedWhatsapp);
  }
  return merged;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<ThemeSettings>(() => {
    const saved = localStorage.getItem(THEME_SETTINGS_STORAGE_KEY);
    if (saved) {
      try {
        return normalizeThemeSettings(JSON.parse(saved));
      } catch {
        return defaultThemeSettings;
      }
    }
    return defaultThemeSettings;
  });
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
    setLoading(true);
    try {
      if (!isSupabaseConfigured) {
        applyStyles(settings);
        return;
      }

      const { data, error } = await supabase
        .from("site_theme")
        .select("theme_data")
        .eq("id", 1)
        .single();

      if (!error && data?.theme_data) {
        const mergedSettings = normalizeThemeSettings(data.theme_data);
        setSettings(mergedSettings);
        localStorage.setItem(THEME_SETTINGS_STORAGE_KEY, JSON.stringify(mergedSettings));
        applyStyles(mergedSettings);
      } else {
        applyStyles(settings);
      }
    } catch (err) {
      console.warn("Erro ao buscar tema do Supabase, utilizando local/default:", err);
      applyStyles(settings);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTheme();
  }, []);

  useEffect(() => {
    applyStyles(settings);
  }, [settings]);

  const updateSettings = async (newSettings: Partial<ThemeSettings>) => {
    const updated = normalizeThemeSettings({ ...settings, ...newSettings });
    setSettings(updated);
    localStorage.setItem(THEME_SETTINGS_STORAGE_KEY, JSON.stringify(updated));
    applyStyles(updated);

    if (!isSupabaseConfigured) {
      return true;
    }

    try {
      const { error } = await supabase.from("site_theme").upsert({
        id: 1,
        theme_data: updated,
        updated_at: new Date().toISOString(),
      });

      if (error) {
        console.error("Erro ao salvar tema no Supabase:", error);
        return false;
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
