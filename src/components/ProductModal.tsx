import { useState, useEffect, useMemo, useRef } from "react";
import type { Product, ProductExtra, PizzaSizeKey } from "../data/products";
import type { Product as CartProduct } from "../context/CartContext";
import { getDefaultExtrasForProduct } from "../data/extras";
import {
  doesExtraMatchSize,
  isBomSaborTenantActive,
  isCarlinhosIncludedChoiceExtra,
  isCarlinhosTwoOptionsProduct,
} from "../lib/productSizes";
import { X, Plus, Minus, Check, ChevronRight, Search } from "lucide-react";

const PIZZA_SIZE_OPTIONS: { key: PizzaSizeKey; label: string; slices: string }[] = [
  { key: "media", label: "Média", slices: "6 pedaços" },
  { key: "grande", label: "Grande", slices: "8 pedaços" },
  { key: "familia", label: "Família", slices: "12 pedaços" },
];

type Props = {
  open: boolean;
  product: Product | null;
  catalogProducts?: Product[];
  onClose: () => void;
  onAddToCart: (product: CartProduct) => void;
  storeOpen?: boolean;
};

export default function ProductModal({
  open,
  product,
  catalogProducts = [],
  onClose,
  onAddToCart,
  storeOpen = true,
}: Props) {
  const [quantity, setQuantity] = useState(1);
  const [observation, setObservation] = useState("");
  const [selectedExtras, setSelectedExtras] = useState<(string | number)[]>([]);
  const [activeExtraCategory, setActiveExtraCategory] = useState("Adicionais");
  const [selectedSize, setSelectedSize] = useState<PizzaSizeKey>("grande");
  const [selectedSizeOptionIndex, setSelectedSizeOptionIndex] = useState(0);
  const [halfAndHalf, setHalfAndHalf] = useState(false);
  const [secondFlavorId, setSecondFlavorId] = useState<number | null>(null);
  const [secondFlavorSearch, setSecondFlavorSearch] = useState("");
  const [visible, setVisible] = useState(false);
  const openedProductIdRef = useRef<number | null>(null);

  const rawProductExtras: ProductExtra[] = useMemo(() => {
    if (!product) return [];
    if (Array.isArray(product.extras)) {
      return product.extras.filter((e) => e.available !== false);
    }
    return getDefaultExtrasForProduct(product.categoryId || product.name).filter((e) => e.available !== false);
  }, [product]);

  const isConfigurablePizzaModal = Boolean(
    product?.isPizza &&
      product?.pizzaPrices &&
      !product?.promotionActive &&
      product?.categoryId !== "promocoes"
  );

  const hasCustomSizeOptionsModal = Boolean(
    !isConfigurablePizzaModal && product?.sizeOptions && product.sizeOptions.length > 0
  );

  const activeSizeForExtras: string | null = useMemo(() => {
    if (!product) return null;
    if (isConfigurablePizzaModal) return selectedSize;
    if (hasCustomSizeOptionsModal && isBomSaborTenantActive()) {
      const opt = product.sizeOptions![selectedSizeOptionIndex] ?? product.sizeOptions![0];
      return opt?.label || null;
    }
    if (
      /promoc/i.test(product.categoryId || "") ||
      /\b(média|media|grande|família|familia)\b/i.test(product.size || "")
    ) {
      if (/\bfam[ií]lia\b/i.test(product.size || "")) return "familia";
      if (/\bm[eé]dia\b/i.test(product.size || "")) return "media";
      if (/\bgrande\b/i.test(product.size || "")) return "grande";
    }
    return null;
  }, [product, isConfigurablePizzaModal, hasCustomSizeOptionsModal, selectedSize, selectedSizeOptionIndex]);

  const productExtras: ProductExtra[] = useMemo(() => {
    return rawProductExtras.filter((extra) =>
      doesExtraMatchSize(extra.sizes, activeSizeForExtras)
    );
  }, [rawProductExtras, activeSizeForExtras]);

  const extraCategories = useMemo(() => {
    return Array.from(new Set(productExtras.map((e) => e.category?.trim() || "Adicionais")));
  }, [productExtras]);

  const effectiveActiveExtraCategory = extraCategories.includes(activeExtraCategory)
    ? activeExtraCategory
    : extraCategories[0] ?? "Adicionais";

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      if (open && product) {
        if (openedProductIdRef.current !== product.id) {
          openedProductIdRef.current = product.id;
          setQuantity(1);
          setObservation("");
          setSelectedExtras([]);
          setSelectedSize("grande");
          setSelectedSizeOptionIndex(0);
          setHalfAndHalf(false);
          setSecondFlavorId(null);
          setSecondFlavorSearch("");

          const initialExtras = Array.isArray(product.extras)
            ? product.extras.filter((e) => e.available !== false)
            : getDefaultExtrasForProduct(product.categoryId || product.name).filter(
                (e) => e.available !== false
              );

          const cats = Array.from(
            new Set(initialExtras.map((e) => e.category?.trim() || "Adicionais"))
          );
          setActiveExtraCategory(cats[0] ?? "Adicionais");
        }
        setVisible(true);
      } else {
        openedProductIdRef.current = null;
        setVisible(false);
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [open, product]);

  if (!open || !product) return null;

  function toggleExtra(id: string | number) {
    setSelectedExtras((prev) => {
      const exists = prev.some((x) => String(x) === String(id));
      if (exists) {
        return prev.filter((x) => String(x) !== String(id));
      }

      if (isCarlinhosTwoChoicesLimited) {
        const targetExtra = productExtras.find((e) => String(e.id) === String(id));
        if (targetExtra && isCarlinhosIncludedChoiceExtra(targetExtra)) {
          const currentIncludedCount = prev.filter((selId) => {
            const match = productExtras.find((e) => String(e.id) === String(selId));
            return Boolean(match && isCarlinhosIncludedChoiceExtra(match));
          }).length;
          if (currentIncludedCount >= 2) {
            return prev;
          }
        }
      }

      return [...prev, id];
    });
  }

  const isCarlinhosTwoChoicesLimited = isCarlinhosTwoOptionsProduct(product);
  const selectedIncludedChoicesCount = isCarlinhosTwoChoicesLimited
    ? selectedExtras.filter((selId) => {
        const match = productExtras.find((e) => String(e.id) === String(selId));
        return Boolean(match && isCarlinhosIncludedChoiceExtra(match));
      }).length
    : 0;
  const isIncludedLimitReached = isCarlinhosTwoChoicesLimited && selectedIncludedChoicesCount >= 2;
  const isViewingLimitedChoicesGroup =
    isCarlinhosTwoChoicesLimited &&
    productExtras.some((e) => isCarlinhosIncludedChoiceExtra(e)) &&
    (extraCategories.length <= 1 ||
      effectiveActiveExtraCategory.trim().toLowerCase() === "2 opções à escolha");

  function handleSelectSize(newSize: PizzaSizeKey) {
    setSelectedSize(newSize);
    setSelectedExtras((prev) =>
      prev.filter((selectedId) => {
        const extra = rawProductExtras.find((e) => String(e.id) === String(selectedId));
        return extra ? doesExtraMatchSize(extra.sizes, newSize) : false;
      })
    );
  }

  function handleSelectCustomSizeOption(idx: number) {
    setSelectedSizeOptionIndex(idx);
    const optLabel = product?.sizeOptions?.[idx]?.label || null;
    if (isBomSaborTenantActive() && optLabel) {
      setSelectedExtras((prev) =>
        prev.filter((selectedId) => {
          const extra = rawProductExtras.find((e) => String(e.id) === String(selectedId));
          return extra ? doesExtraMatchSize(extra.sizes, optLabel) : false;
        })
      );
    }
  }

  const isAvailable = storeOpen && product.available !== false;

  const isConfigurablePizza = Boolean(
    product.isPizza &&
      product.pizzaPrices &&
      !product.promotionActive &&
      product.categoryId !== "promocoes"
  );

  const secondFlavorCandidates = isConfigurablePizza
    ? catalogProducts.filter(
        (p) =>
          p.id !== product.id &&
          Boolean(p.isPizza && p.pizzaPrices && !p.promotionActive && p.categoryId !== "promocoes") &&
          p.available !== false
      )
    : [];

  const filteredSecondFlavors = secondFlavorSearch.trim()
    ? secondFlavorCandidates.filter((p) =>
        p.name.toLowerCase().includes(secondFlavorSearch.trim().toLowerCase())
      )
    : secondFlavorCandidates;

  const secondFlavor =
    isConfigurablePizza && halfAndHalf && secondFlavorId != null
      ? secondFlavorCandidates.find((p) => p.id === secondFlavorId) ?? null
      : null;

  const hasCustomSizeOptions = Boolean(
    !isConfigurablePizza && product.sizeOptions && product.sizeOptions.length > 0
  );

  const activeCustomSizeOption = hasCustomSizeOptions
    ? (product.sizeOptions![selectedSizeOptionIndex] ?? product.sizeOptions![0])
    : null;

  const selectedSizeMeta =
    PIZZA_SIZE_OPTIONS.find((s) => s.key === selectedSize) ?? PIZZA_SIZE_OPTIONS[1];

  const flavor1Price =
    isConfigurablePizza && product.pizzaPrices
      ? Number(product.pizzaPrices[selectedSize] ?? product.price)
      : activeCustomSizeOption
      ? Number(activeCustomSizeOption.price)
      : Number(product.promotionalPrice ?? product.price);

  const flavor2Price =
    isConfigurablePizza && halfAndHalf && secondFlavor?.pizzaPrices
      ? Number(secondFlavor.pizzaPrices[selectedSize] ?? secondFlavor.price)
      : 0;

  const basePrice =
    isConfigurablePizza && halfAndHalf && secondFlavor
      ? Number(((flavor1Price + flavor2Price) / 2).toFixed(2))
      : flavor1Price;

  const needsSecondFlavor = isConfigurablePizza && halfAndHalf && !secondFlavor;
  const canAddToCart = isAvailable && !needsSecondFlavor;
  const resolvedSize = isConfigurablePizza
    ? `${selectedSizeMeta.label} (${selectedSizeMeta.slices})`
    : activeCustomSizeOption
    ? activeCustomSizeOption.label
    : product.size;
  const resolvedName =
    isConfigurablePizza && halfAndHalf && secondFlavor
      ? `1/2 ${product.name} + 1/2 ${secondFlavor.name}`
      : product.name;

  const extrasPrice = productExtras
    .filter((e) => selectedExtras.some((x) => String(x) === String(e.id)))
    .reduce((t, e) => t + Number(e.price || 0), 0);

  const finalPrice = (basePrice + extrasPrice) * quantity;

  const handleClose = () => {
    setVisible(false);
    setTimeout(onClose, 250);
  };

  return (
    <div
      className={`fixed inset-0 z-[999] flex items-end md:items-center justify-center p-0 md:p-6 transition-all duration-250 ${visible ? "bg-black/70 backdrop-blur-sm" : "bg-black/0 pointer-events-none"
        }`}
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-white w-full md:max-w-[520px] rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden flex flex-col transition-all duration-300 max-h-[92vh] md:max-h-[88vh] ${visible
            ? "translate-y-0 opacity-100 md:scale-100"
            : "translate-y-8 opacity-0 md:scale-95"
          }`}
      >
        {/* ── Image with gradient overlay ── */}
        <div className="relative h-52 md:h-60 flex-shrink-0 bg-gray-100 overflow-hidden">
          <img
            src={product.image}
            alt={product.name}
            className="w-full h-full object-cover"
          />
          {/* Gradient bottom to white */}
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/10 to-transparent" />

          {/* Close button */}
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 bg-black/40 hover:bg-black/70 text-white w-9 h-9 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer backdrop-blur-sm"
          >
            <X size={16} />
          </button>

          {/* Size + promo badge */}
          <div className="absolute top-4 left-4 flex gap-2">
            <span className="bg-black/50 backdrop-blur-sm text-white text-[10px] font-black px-3 py-1 rounded-full">
              {resolvedSize}
            </span>
            {product.promotionActive && (
              <span className="bg-primary text-white text-[10px] font-black px-3 py-1 rounded-full shadow-md">
                PROMOÇÃO
              </span>
            )}
          </div>
        </div>

        {/* ── Scrollable Body ── */}
        <div className="flex-1 overflow-y-auto">

          {/* Header */}
          <div className="px-6 pt-3 pb-4 border-b border-gray-100">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-black text-gray-900 leading-snug">{product.name}</h2>
              <div className="text-right flex-shrink-0 pt-0.5">
                {product.promotionActive ? (
                  <>
                    <p className="text-xs text-gray-400 line-through">R$ {product.price.toFixed(2)}</p>
                    <p className="text-lg font-black text-primary">R$ {basePrice.toFixed(2)}</p>
                  </>
                ) : (
                  <p className="text-lg font-black text-gray-900">R$ {basePrice.toFixed(2)}</p>
                )}
              </div>
            </div>
            <p className="text-[13px] text-gray-500 mt-1 leading-relaxed">{product.description}</p>
            {!isAvailable && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-2 text-red-700 text-xs font-black uppercase tracking-[0.16em]">
                {storeOpen ? "ESGOTADO" : "LOJA FECHADA"}
              </div>
            )}
          </div>

          {/* ── Custom Size Options (e.g. Marmitex Pequena / Média / Grande / Divisória) ── */}
          {hasCustomSizeOptions && product.sizeOptions && (
            <div className="px-6 py-4 border-b border-gray-100">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-[0.2em]">
                  Escolha o Tamanho
                </h3>
                <span className="text-[10px] font-bold text-primary uppercase">Obrigatório</span>
              </div>
              <div
                className={`grid gap-2 ${
                  product.sizeOptions.length === 3 ? "grid-cols-3" : "grid-cols-2"
                }`}
              >
                {product.sizeOptions.map((opt, idx) => {
                  const active =
                    (product.sizeOptions![selectedSizeOptionIndex] ? selectedSizeOptionIndex : 0) === idx;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => handleSelectCustomSizeOption(idx)}
                      className={`rounded-xl p-2.5 text-left border transition-all cursor-pointer ${
                        active
                          ? "border-primary bg-orange-50/70 shadow-sm"
                          : "border-gray-200 bg-gray-50/60 hover:border-gray-300"
                      }`}
                    >
                      <p className={`text-xs font-black ${active ? "text-primary" : "text-gray-800"}`}>
                        {opt.label}
                      </p>
                      <p className="text-xs font-extrabold text-gray-900 mt-1">
                        R$ {Number(opt.price).toFixed(2)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Pizza Size & Meio a Meio section ── */}
          {isConfigurablePizza && product.pizzaPrices && (
            <div className="px-6 py-4 border-b border-gray-100 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-[0.2em]">
                    Escolha o Tamanho
                  </h3>
                  <span className="text-[10px] font-bold text-primary uppercase">Obrigatório</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {PIZZA_SIZE_OPTIONS.map((opt) => {
                    const sizePrice = Number(product.pizzaPrices![opt.key] ?? product.price);
                    const active = selectedSize === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleSelectSize(opt.key)}
                        className={`rounded-xl p-2.5 text-left border transition-all cursor-pointer ${
                          active
                            ? "border-primary bg-orange-50/70 shadow-sm"
                            : "border-gray-200 bg-gray-50/60 hover:border-gray-300"
                        }`}
                      >
                        <p className={`text-xs font-black ${active ? "text-primary" : "text-gray-800"}`}>
                          {opt.label}
                        </p>
                        <p className="text-[10px] text-gray-400 font-semibold">{opt.slices}</p>
                        <p className="text-xs font-extrabold text-gray-900 mt-1">
                          R$ {sizePrice.toFixed(2)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {secondFlavorCandidates.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-[0.2em]">
                      Sabores ({selectedSizeMeta.label})
                    </h3>
                    <span className="text-[10px] text-gray-400 font-semibold">
                      Meio a meio: (Sabor 1 + Sabor 2) ÷ 2
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => {
                        setHalfAndHalf(false);
                        setSecondFlavorId(null);
                      }}
                      className={`rounded-xl py-2.5 px-3 text-xs font-black border transition-all cursor-pointer ${
                        !halfAndHalf
                          ? "border-primary bg-primary text-white shadow-sm"
                          : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      Inteira (1 Sabor)
                    </button>
                    <button
                      type="button"
                      onClick={() => setHalfAndHalf(true)}
                      className={`rounded-xl py-2.5 px-3 text-xs font-black border transition-all cursor-pointer ${
                        halfAndHalf
                          ? "border-primary bg-primary text-white shadow-sm"
                          : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      Meio a Meio (2 Sabores)
                    </button>
                  </div>

                  {halfAndHalf && (
                    <div className="space-y-2.5 rounded-2xl border border-orange-200/80 bg-orange-50/40 p-3">
                      <div className="text-[11px] font-bold text-gray-700">
                        1º Sabor: <span className="font-black text-gray-900">{product.name}</span>{" "}
                        <span className="text-gray-500">(R$ {flavor1Price.toFixed(2)})</span>
                      </div>

                      <div className="relative">
                        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={secondFlavorSearch}
                          onChange={(e) => setSecondFlavorSearch(e.target.value)}
                          placeholder="Buscar 2º sabor..."
                          className="w-full rounded-xl border border-gray-200 bg-white pl-8 pr-3 py-2 text-xs text-gray-800 outline-none focus:border-primary"
                        />
                      </div>

                      <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                        {filteredSecondFlavors.map((cand) => {
                          const candPrice = Number(cand.pizzaPrices?.[selectedSize] ?? cand.price);
                          const avgPrice = Number(((flavor1Price + candPrice) / 2).toFixed(2));
                          const picked = secondFlavorId === cand.id;
                          return (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() => setSecondFlavorId(cand.id)}
                              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left border transition-all cursor-pointer ${
                                picked
                                  ? "border-primary bg-white shadow-sm"
                                  : "border-gray-100 bg-white/70 hover:border-gray-200"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className={`text-xs font-bold truncate ${picked ? "text-primary" : "text-gray-800"}`}>
                                  {cand.name}
                                </p>
                                <p className="text-[10px] text-gray-400">
                                  Inteira: R$ {candPrice.toFixed(2)}
                                </p>
                              </div>
                              <span className="shrink-0 text-[11px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-lg">
                                Média R$ {avgPrice.toFixed(2)}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {secondFlavor ? (
                        <div className="rounded-xl bg-white border border-orange-200 px-3 py-2 text-[11px] font-bold text-gray-700 flex items-center justify-between">
                          <span>
                            (R$ {flavor1Price.toFixed(2)} + R$ {flavor2Price.toFixed(2)}) ÷ 2
                          </span>
                          <span className="text-primary font-black">= R$ {basePrice.toFixed(2)}</span>
                        </div>
                      ) : (
                        <p className="text-[11px] font-bold text-amber-700">
                          Selecione o 2º sabor acima para calcular o valor.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Extras section ── */}
          {productExtras.length > 0 && (
            <div className="px-6 py-4 border-b border-gray-100">
              <div className="flex items-center justify-between mb-3 gap-3">
                <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-[0.2em]">
                  {isViewingLimitedChoicesGroup ? "2 Opções à Escolha" : "Adicionais"}
                </h3>
                {isViewingLimitedChoicesGroup ? (
                  <span
                    className={`text-[11px] font-black px-2.5 py-0.5 rounded-full ${
                      isIncludedLimitReached
                        ? "bg-amber-100 text-amber-800 border border-amber-300"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {selectedIncludedChoicesCount}/2
                  </span>
                ) : (
                  <span className="text-[10px] text-gray-400 font-semibold">Opcional</span>
                )}
              </div>

              {extraCategories.length > 1 && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {extraCategories.map((category) => {
                    const isLimitedTab =
                      isCarlinhosTwoChoicesLimited &&
                      category.trim().toLowerCase() === "2 opções à escolha";
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setActiveExtraCategory(category)}
                        className={`px-3 py-2 rounded-full text-[12px] font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                          effectiveActiveExtraCategory === category
                            ? "bg-primary text-white shadow-md shadow-orange-950/20"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}
                      >
                        <span>{category}</span>
                        {isLimitedTab && (
                          <span
                            className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                              effectiveActiveExtraCategory === category
                                ? "bg-white/20 text-white"
                                : "bg-gray-200 text-gray-700"
                            }`}
                          >
                            {selectedIncludedChoicesCount}/2
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {isViewingLimitedChoicesGroup && isIncludedLimitReached && (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                  Limite de 2 opções atingido. Desmarque uma opção se quiser trocar.
                </div>
              )}

              <div className="space-y-2">
                {productExtras
                  .filter((extra) => {
                    if (extraCategories.length <= 1) return true;
                    return (extra.category?.trim() || "Adicionais") === effectiveActiveExtraCategory;
                  })
                  .map((extra) => {
                    const isChecked = selectedExtras.some((id) => String(id) === String(extra.id));
                    const isOptionLocked =
                      !isChecked &&
                      isIncludedLimitReached &&
                      isCarlinhosIncludedChoiceExtra(extra);
                    return (
                      <div
                        key={extra.id}
                        role="button"
                        tabIndex={isOptionLocked ? -1 : 0}
                        aria-disabled={isOptionLocked}
                        onClick={() => {
                          if (!isOptionLocked) toggleExtra(extra.id);
                        }}
                        onKeyDown={(e) => {
                          if (isOptionLocked) return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggleExtra(extra.id);
                          }
                        }}
                        className={`flex items-center justify-between rounded-xl p-3.5 select-none transition-all duration-200 border ${
                          isChecked
                            ? "border-primary bg-orange-50/60 cursor-pointer"
                            : isOptionLocked
                            ? "border-gray-100 bg-gray-100/70 opacity-50 cursor-not-allowed"
                            : "border-gray-100 bg-gray-50/50 hover:border-gray-200 cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-5 h-5 rounded-md flex items-center justify-center transition-all duration-200 shrink-0 ${
                              isChecked ? "bg-primary" : "border border-gray-300 bg-white"
                            }`}
                          >
                            {isChecked && <Check size={12} className="text-white stroke-3" />}
                          </div>
                          <span className="text-[13px] font-semibold text-gray-700">{extra.name}</span>
                        </div>
                        <span
                          className={`text-[12px] font-bold ${
                            Number(extra.price) > 0 ? "text-green-600" : "text-gray-400"
                          }`}
                        >
                          {Number(extra.price) > 0 ? `+ R$ ${Number(extra.price).toFixed(2)}` : "Grátis"}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* ── Observation ── */}
          <div className="px-6 py-4">
            <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-[0.2em] mb-2">
              Alguma observação?
            </h3>
            <textarea
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
              placeholder="Ex: sem tomate, sem orégano, mais crocante..."
              className="w-full border border-gray-200 bg-gray-50 rounded-xl p-3 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 placeholder-gray-400 transition-all duration-200 resize-none"
              rows={2}
            />
          </div>
        </div>

        {/* ── Sticky Footer ── */}
        <div className="px-6 py-4 border-t border-gray-100 bg-white flex items-center gap-3 flex-shrink-0 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">

          {/* Quantity selector */}
          <div className="flex items-center gap-2 bg-gray-100 rounded-xl p-1.5">
            <button
              onClick={() => setQuantity(Math.max(1, quantity - 1))}
              className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center transition-all duration-200 text-gray-500 cursor-pointer active:scale-90"
            >
              <Minus size={14} />
            </button>
            <span className="text-sm font-black px-2 text-gray-800 min-w-[1.5rem] text-center">
              {quantity}
            </span>
            <button
              onClick={() => setQuantity(quantity + 1)}
              className="w-8 h-8 rounded-lg bg-primary hover:bg-primary-hover flex items-center justify-center transition-all duration-200 text-white cursor-pointer active:scale-90"
            >
              <Plus size={14} />
            </button>
          </div>

          {/* Add to cart button */}
          <button
            onClick={() => {
              if (!canAddToCart) return;
              window.dispatchEvent(
                new CustomEvent("add-to-cart-animation", {
                  detail: { x: window.innerWidth / 2, y: window.innerHeight - 80, image: product.image },
                })
              );
              onAddToCart({
                ...product,
                productId: product.id,
                name: resolvedName,
                size: resolvedSize,
                quantity,
                observation,
                extras: productExtras.filter((e) => selectedExtras.some((id) => String(id) === String(e.id))),
                price: basePrice + extrasPrice,
                promotionalPrice: undefined,
              });
              handleClose();
            }}
            disabled={!canAddToCart}
            className={`flex-1 py-3.5 px-5 rounded-xl font-black text-sm flex items-center justify-between transition-all duration-300 ${
              canAddToCart
                ? "bg-primary hover:bg-primary-hover text-white shadow-lg shadow-orange-950/10 hover:shadow-orange-950/25 hover:-translate-y-0.5 active:scale-98 cursor-pointer group"
                : "bg-gray-300 text-gray-500 cursor-not-allowed"
            }`}
          >
            <span>
              {!isAvailable
                ? storeOpen
                  ? "Item pausado no momento"
                  : "Loja fechada no momento"
                : needsSecondFlavor
                ? "Escolha o 2º sabor"
                : "Adicionar ao carrinho"}
            </span>
            {canAddToCart && (
              <span className="flex items-center gap-1.5">
                <span className="opacity-60 text-xs">•</span>
                <span>R$ {finalPrice.toFixed(2)}</span>
                <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform duration-200" />
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}