import { useEffect, useState } from "react";
import AdminLayout from "../components/AdminLayout";
import type { Product } from "../data/products";
import { MENU_CATALOG_EVENT, fetchMenuCatalog, getMenuCatalog, saveLocalMenuCatalog, subscribeMenuCatalog } from "../lib/menuCatalog";
import {
  fetchProductAvailability,
  getProductAvailability,
  PRODUCT_AVAILABILITY_EVENT,
  setProductAvailability,
  subscribeProductAvailability,
} from "../lib/productAvailability";
import { ToggleLeft, ToggleRight } from "lucide-react";

export default function AdminProdutos() {
  const [availability, setAvailability] = useState<Record<number, boolean>>(() => getProductAvailability());
  const [products, setProducts] = useState(() => getMenuCatalog().products);
  const [savingProductId, setSavingProductId] = useState<number | null>(null);

  useEffect(() => {
    fetchProductAvailability().then(setAvailability);

    fetchMenuCatalog().then((cat) => setProducts(cat.products));

    const updateProducts = () => setProducts(getMenuCatalog().products);
    const updateAvailability = () => setAvailability(getProductAvailability());
    const unsubscribeAvailability = subscribeProductAvailability(updateAvailability);
    const unsubscribeCatalog = subscribeMenuCatalog((cat) => setProducts(cat.products));

    window.addEventListener("storage", updateProducts);
    window.addEventListener("storage", updateAvailability);
    window.addEventListener(MENU_CATALOG_EVENT, updateProducts);
    window.addEventListener(PRODUCT_AVAILABILITY_EVENT, updateAvailability);

    return () => {
      window.removeEventListener("storage", updateProducts);
      window.removeEventListener("storage", updateAvailability);
      window.removeEventListener(MENU_CATALOG_EVENT, updateProducts);
      window.removeEventListener(PRODUCT_AVAILABILITY_EVENT, updateAvailability);
      unsubscribeAvailability();
      unsubscribeCatalog();
    };
  }, []);

  const toggleAvailability = async (product: Product) => {
    const isCurrentlyAvailable =
      availability[product.id] !== undefined
        ? availability[product.id] !== false
        : product.available !== false;
    const nextState = !isCurrentlyAvailable;

    setSavingProductId(product.id);
    const nextAvailability = await setProductAvailability(product.id, nextState);
    setAvailability(nextAvailability);

    // Atualiza o cache local do catálogo sem reenviar imagens em base64 para o Supabase
    const currentCatalog = getMenuCatalog();
    const updatedProducts = currentCatalog.products.map((p) =>
      p.id === product.id ? { ...p, available: nextState } : p
    );
    saveLocalMenuCatalog({ ...currentCatalog, products: updatedProducts });
    setSavingProductId(null);
  };

  return (
    <AdminLayout>
      <div className="w-full max-w-full overflow-x-hidden space-y-4 sm:space-y-6">
        <div className="w-full max-w-full overflow-hidden rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-white/[0.06] bg-[#141414] shadow-2xl">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-white font-black text-xl tracking-tight">Estoque</h1>
              <p className="text-white/40 text-xs font-medium mt-2 max-w-2xl break-words">
                Pause e despause produtos individuais para mostrar aos clientes quais itens estão esgotados.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:gap-4 w-full min-w-0">
          {products.map((product) => {
            const isAvailable = availability[product.id] !== false && product.available !== false;
            return (
              <div
                key={product.id}
                className="w-full max-w-full overflow-hidden rounded-2xl sm:rounded-3xl border border-white/[0.06] bg-white/5 p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center gap-3 sm:gap-4"
              >
                <div className="flex items-start md:items-center gap-3 sm:gap-4 w-full min-w-0 md:flex-1">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 md:w-32 md:h-24 rounded-xl md:rounded-3xl overflow-hidden bg-gray-900 border border-white/[0.08] shrink-0">
                    <img
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-white font-black text-sm sm:text-base leading-snug break-words">
                          {product.name}
                        </h2>
                        <p className="text-white/40 text-xs sm:text-sm mt-1 line-clamp-2 break-words">
                          {product.description}
                        </p>
                      </div>
                      {product.size && (
                        <span className="text-[11px] sm:text-sm font-black text-white/60 sm:text-white/70 shrink-0">
                          {product.size}
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 sm:mt-3 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 sm:px-3 py-1 text-white/60">
                        R$ {product.price.toFixed(2)}
                        {product.promotionalPrice ? ` • Promo: R$ ${product.promotionalPrice.toFixed(2)}` : ""}
                      </span>
                      {!isAvailable && (
                        <span className="inline-flex items-center rounded-full bg-red-600/15 text-red-300 px-2.5 sm:px-3 py-1 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em]">
                          ESGOTADO
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleAvailability(product)}
                  disabled={savingProductId === product.id}
                  className={`w-full md:w-auto shrink-0 inline-flex items-center justify-center gap-2 rounded-xl md:rounded-2xl px-4 py-2.5 md:py-3 text-sm font-black transition-all duration-200 cursor-pointer ${
                    isAvailable
                      ? "bg-white/10 text-white border border-white/[0.08] hover:bg-white/15"
                      : "bg-red-600/15 text-red-100 border border-red-500/20 hover:bg-red-600/10"
                  } disabled:cursor-wait disabled:opacity-60`}
                >
                  {isAvailable ? <ToggleLeft size={16} /> : <ToggleRight size={16} />}
                  <span>
                    {savingProductId === product.id ? "Salvando..." : isAvailable ? "Pausar" : "Liberar"}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </AdminLayout>
  );
}
