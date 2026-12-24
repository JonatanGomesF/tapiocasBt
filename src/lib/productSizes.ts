import type { PizzaPrices, ProductSizeOption } from "../data/products";
import { getActiveTenant } from "./tenantScope";

export const BOM_SABOR_TENANT_ID = "bb810232-7405-42a8-bebd-ab82f2b33a18";
export const BOM_SABOR_OWNER_EMAIL = "bomsaborrestaurante@gmail.com";

export const CARLINHOS_TENANT_ID = "84ba350b-084b-47b6-8105-f06cc3772fdf";
export const CARLINHOS_OWNER_EMAIL = "carlos.alves.pim@gmail.com";

export type SizeChoice = {
  key: string;
  label: string;
};

export const PIZZA_SIZE_CHOICES: SizeChoice[] = [
  { key: "media", label: "Média" },
  { key: "grande", label: "Grande" },
  { key: "familia", label: "Família" },
];

export function isBomSaborTenantActive(): boolean {
  const tenant = getActiveTenant();
  if (!tenant) return false;
  return (
    tenant.id === BOM_SABOR_TENANT_ID ||
    String(tenant.owner_email || "").trim().toLowerCase() === BOM_SABOR_OWNER_EMAIL
  );
}

export function isCarlinhosTenantActive(): boolean {
  const tenant = getActiveTenant();
  if (!tenant) return false;
  return (
    tenant.id === CARLINHOS_TENANT_ID ||
    String(tenant.owner_email || "").trim().toLowerCase() === CARLINHOS_OWNER_EMAIL
  );
}

export function isCarlinhosTwoOptionsProduct(
  product: { name?: string; categoryId?: string } | null | undefined
): boolean {
  if (!product || !isCarlinhosTenantActive()) return false;
  const cat = String(product.categoryId || "").trim().toLowerCase();
  const name = normalizeSizeKey(product.name || "");
  return (
    (cat === "hot-dog" && name.includes("cachorro-quente especial")) ||
    (cat === "batata-no-pote" && name.includes("batata no pote"))
  );
}

export function isCarlinhosIncludedChoiceExtra(extra: {
  name?: string;
  category?: string;
}): boolean {
  const cat = normalizeSizeKey(extra.category || "");
  const name = normalizeSizeKey(extra.name || "");
  return cat === "2 opcoes a escolha" || name.includes("opcao inclusa");
}

export function normalizeSizeKey(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function extractCleanSizeLabel(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/\(\s*\d+\s*peda[çc]os?\s*\)/gi, "")
    .replace(/^marmitex\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function getProductSizeChoices(
  product:
    | {
        isPizza?: boolean;
        pizzaPrices?: PizzaPrices;
        promotionActive?: boolean;
        categoryId?: string;
        sizeOptions?: ProductSizeOption[];
        size?: string;
      }
    | null
    | undefined
): SizeChoice[] {
  if (!product) return [];

  if (
    product.isPizza &&
    product.pizzaPrices &&
    !product.promotionActive &&
    product.categoryId !== "promocoes"
  ) {
    return PIZZA_SIZE_CHOICES;
  }

  // Dynamic non-pizza multi-size extraction strictly scoped to Bom Sabor tenant
  if (!isBomSaborTenantActive()) {
    return [];
  }

  if (Array.isArray(product.sizeOptions) && product.sizeOptions.length > 1) {
    const seen = new Set<string>();
    const choices: SizeChoice[] = [];
    for (const opt of product.sizeOptions) {
      const label = extractCleanSizeLabel(opt.label) || opt.label.trim();
      const key = normalizeSizeKey(label);
      if (key && !seen.has(key)) {
        seen.add(key);
        choices.push({ key, label });
      }
    }
    return choices;
  }

  if (typeof product.size === "string" && product.size.includes("|")) {
    const parts = product.size
      .split("|")
      .map((s) => extractCleanSizeLabel(s))
      .filter(Boolean);
    const seen = new Set<string>();
    const choices: SizeChoice[] = [];
    for (const label of parts) {
      const key = normalizeSizeKey(label);
      if (key && !seen.has(key)) {
        seen.add(key);
        choices.push({ key, label });
      }
    }
    return choices.length > 1 ? choices : [];
  }

  return [];
}

export function doesExtraMatchSize(
  extraSizes: string[] | undefined,
  activeSize: string | null | undefined
): boolean {
  if (!extraSizes || extraSizes.length === 0) return true;
  if (!activeSize) return true;

  const activeClean = normalizeSizeKey(extractCleanSizeLabel(activeSize));
  const activeRaw = normalizeSizeKey(activeSize);

  return extraSizes.some((sz) => {
    const szClean = normalizeSizeKey(extractCleanSizeLabel(sz));
    const szRaw = normalizeSizeKey(sz);
    return (
      szClean === activeClean ||
      szRaw === activeRaw ||
      szClean === activeRaw ||
      szRaw === activeClean
    );
  });
}

export function formatExtraSizeLabel(sizeKeyOrLabel: string, choices: SizeChoice[]): string {
  const norm = normalizeSizeKey(extractCleanSizeLabel(sizeKeyOrLabel));
  const match = choices.find(
    (c) => normalizeSizeKey(c.key) === norm || normalizeSizeKey(c.label) === norm
  );
  if (match) return match.label;
  const pizzaMatch = PIZZA_SIZE_CHOICES.find((c) => c.key === norm);
  if (pizzaMatch) return pizzaMatch.label;
  return extractCleanSizeLabel(sizeKeyOrLabel) || sizeKeyOrLabel;
}
