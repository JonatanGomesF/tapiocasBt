import { useEffect, useState } from "react";
import { supabase } from "../services/supabase";
import { useTenant } from "../context/TenantContext";
import { fetchMenuCatalog, getMenuCatalog, subscribeMenuCatalog } from "../lib/menuCatalog";
import type { Product } from "../data/products";
import AdminLayout from "../components/AdminLayout";
import { RefreshCw, Plus, Trash2, ToggleLeft, ToggleRight, Tag, X } from "lucide-react";

type Promotion = {
  id: number;
  title: string;
  description: string;
  discount: number;
  active: boolean;
  product_id: number;
  expires_at: string | null;
  created_at: string;
};

export default function AdminPromocoes() {
  const { tenantId } = useTenant();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<Product[]>(() => getMenuCatalog().products);
  const [loading, setLoading]       = useState(true);
  const [showForm, setShowForm]     = useState(false);

  // Form state
  const [productId,  setProductId]  = useState("");
  const [title,      setTitle]      = useState("");
  const [description,setDescription]= useState("");
  const [discount,   setDiscount]   = useState("");
  const [expiresAt,  setExpiresAt]  = useState("");
  const [saving,     setSaving]     = useState(false);
  const [formError,  setFormError]  = useState("");

  const load = async () => {
    setLoading(true);
    let q = supabase.from("promotions").select("*").order("created_at", { ascending: false });
    if (tenantId) q = q.eq("tenant_id", tenantId);
    const { data } = await q;
    setPromotions(data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    fetchMenuCatalog().then((cat) => setProducts(cat.products));
    const unsubscribeCatalog = subscribeMenuCatalog((cat) => setProducts(cat.products));
    return () => {
      unsubscribeCatalog();
    };
  }, [tenantId]);

  const selectedProduct = products.find((p) => p.id === Number(productId));

  const validate = () => {
    if (!title.trim())   return "Informe o título da promoção.";
    if (!productId)      return "Selecione um produto.";
    const d = Number(discount);
    if (isNaN(d) || d <= 0) return "Informe um desconto válido.";
    if (selectedProduct && d >= selectedProduct.price)
      return `Desconto não pode ser maior ou igual ao preço (R$ ${selectedProduct.price.toFixed(2)}).`;
    return null;
  };

  const create = async () => {
    const err = validate();
    if (err) { setFormError(err); return; }
    setFormError("");
    setSaving(true);
    const { error } = await supabase.from("promotions").insert([{
      ...(tenantId ? { tenant_id: tenantId } : {}),
      title, description,
      discount: Number(discount),
      product_id: Number(productId),
      active: false,
      expires_at: expiresAt || null,
    }]);
    setSaving(false);
    if (error) { setFormError("Erro ao salvar. Tente novamente."); return; }
    setTitle(""); setDescription(""); setDiscount(""); setProductId(""); setExpiresAt("");
    setShowForm(false);
    load();
  };

  const toggle = async (id: number, active: boolean) => {
    let q = supabase.from("promotions").update({ active: !active }).eq("id", id);
    if (tenantId) q = q.eq("tenant_id", tenantId);
    await q;
    setPromotions((prev) => prev.map((p) => p.id === id ? { ...p, active: !active } : p));
  };

  const remove = async (id: number) => {
    if (!confirm("Excluir esta promoção?")) return;
    let q = supabase.from("promotions").delete().eq("id", id);
    if (tenantId) q = q.eq("tenant_id", tenantId);
    await q;
    setPromotions((prev) => prev.filter((p) => p.id !== id));
  };

  const isExpired = (p: Promotion) =>
    p.expires_at ? new Date(p.expires_at) < new Date() : false;

  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-slate-900 font-black text-xl tracking-tight">Promoções</h1>
          <p className="text-slate-500 text-xs font-medium mt-0.5">
            {promotions.filter((p) => p.active && !isExpired(p)).length} ativa(s)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowForm((v) => !v)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c0261a] hover:bg-[#a31d12] text-white text-xs font-black transition-all cursor-pointer shadow-lg shadow-sm"
          >
            {showForm ? <X size={13} /> : <Plus size={13} />}
            {showForm ? "Fechar" : "Nova Promoção"}
          </button>
          <button onClick={load} className="p-2 rounded-xl border border-slate-300 text-slate-600 hover:text-slate-900 transition-all cursor-pointer">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Formulário */}
      {showForm && (
        <div className="rounded-2xl p-5 mb-6 space-y-4" style={{ background: "#FFFFFF", border: "1px solid rgba(255,255,255,0.07)" }}>
          <h2 className="text-slate-900 font-black text-sm flex items-center gap-2">
            <Tag size={15} className="text-[#c0261a]" /> Nova Promoção
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Título */}
            <div className="space-y-1 sm:col-span-2">
              <label className="text-slate-500 text-[10px] font-bold uppercase tracking-wider">Título *</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Super oferta de frango"
                className="w-full bg-white border border-slate-400 focus:border-[#c0261a]/50 rounded-xl px-4 py-2.5 text-slate-900 text-sm outline-none transition-all placeholder:text-slate-500 focus:ring-2 focus:ring-orange-500/20 disabled:bg-slate-200 disabled:text-slate-600 disabled:border-slate-300" />
            </div>

            {/* Produto */}
            <div className="space-y-1">
              <label className="text-slate-500 text-[10px] font-bold uppercase tracking-wider">Produto *</label>
              <select value={productId} onChange={(e) => setProductId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 focus:border-[#c0261a]/50 rounded-xl px-4 py-2.5 text-slate-900 text-sm outline-none cursor-pointer">
                <option className="bg-white text-slate-900" value="">Selecione...</option>
                {products.map((p) => (
                  <option className="bg-white text-slate-900" key={p.id} value={p.id}>{p.name} — {p.size}</option>
                ))}
              </select>
            </div>

            {/* Desconto */}
            <div className="space-y-1">
              <label className="text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                Desconto (R$) *{selectedProduct ? ` — Preço: R$ ${selectedProduct.price.toFixed(2)}` : ""}
              </label>
              <input type="number" step="0.01" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)}
                placeholder="0.00"
                className="w-full bg-white border border-slate-400 focus:border-[#c0261a]/50 rounded-xl px-4 py-2.5 text-slate-900 text-sm outline-none transition-all placeholder:text-slate-500 focus:ring-2 focus:ring-orange-500/20 disabled:bg-slate-200 disabled:text-slate-600 disabled:border-slate-300" />
              {selectedProduct && discount && Number(discount) > 0 && (
                <p className="text-emerald-700 text-[10px] font-semibold">
                  Preço com desconto: R$ {(selectedProduct.price - Number(discount)).toFixed(2)}
                </p>
              )}
            </div>

            {/* Descrição */}
            <div className="space-y-1">
              <label className="text-slate-500 text-[10px] font-bold uppercase tracking-wider">Descrição</label>
              <input value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder="Descrição opcional"
                className="w-full bg-white border border-slate-400 focus:border-[#c0261a]/50 rounded-xl px-4 py-2.5 text-slate-900 text-sm outline-none transition-all placeholder:text-slate-500 focus:ring-2 focus:ring-orange-500/20 disabled:bg-slate-200 disabled:text-slate-600 disabled:border-slate-300" />
            </div>

            {/* Validade */}
            <div className="space-y-1">
              <label className="text-slate-500 text-[10px] font-bold uppercase tracking-wider">Validade (opcional)</label>
              <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 focus:border-[#c0261a]/50 rounded-xl px-4 py-2.5 text-slate-900 text-sm outline-none transition-all" />
            </div>
          </div>

          {formError && (
            <div className="text-red-700 text-[11px] font-semibold bg-red-50 border border-red-300 rounded-lg px-3 py-2">{formError}</div>
          )}

          <button onClick={create} disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-[#c0261a] hover:bg-[#a31d12] text-white font-black text-sm transition-all cursor-pointer disabled:opacity-50 shadow-lg shadow-sm">
            {saving ? "Salvando..." : "Salvar Promoção"}
          </button>
        </div>
      )}

      {/* Lista */}
      {loading ? (
        <div className="text-slate-500 text-center py-16">Carregando...</div>
      ) : promotions.length === 0 ? (
        <div className="text-slate-500 text-center py-16">Nenhuma promoção cadastrada</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {promotions.map((promo) => {
            const prod    = products.find((p) => p.id === promo.product_id);
            const expired = isExpired(promo);
            const finalPrice = prod ? prod.price - promo.discount : null;

            return (
              <div key={promo.id} className="rounded-2xl p-4 space-y-3 flex flex-col"
                style={{ background: "#FFFFFF", border: `1px solid ${promo.active && !expired ? "rgba(192,38,26,0.35)" : "#CBD5E1"}` }}>

                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-slate-900 font-black text-sm truncate">{promo.title}</h3>
                    {prod && <p className="text-slate-600 text-[10px] font-semibold mt-0.5">{prod.name} — {prod.size}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {expired && <span className="text-[9px] font-bold text-orange-700 bg-orange-50 border border-orange-300 px-2 py-0.5 rounded-full">Expirada</span>}
                    {promo.active && !expired && <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded-full">Ativa</span>}
                  </div>
                </div>

                {/* Preço */}
                {prod && (
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500 text-xs line-through">R$ {prod.price.toFixed(2)}</span>
                    <span className="text-[#c0261a] font-black text-base">R$ {finalPrice?.toFixed(2)}</span>
                    <span className="text-xs font-bold text-slate-600">(-R$ {promo.discount.toFixed(2)})</span>
                  </div>
                )}

                {promo.description && <p className="text-slate-600 text-xs">{promo.description}</p>}

                {promo.expires_at && (
                  <p className="text-slate-500 text-[10px] font-semibold">
                    Válida até: {new Date(promo.expires_at).toLocaleString("pt-BR")}
                  </p>
                )}

                {/* Actions */}
                <div className="flex items-center gap-2 mt-auto pt-2">
                  <button onClick={() => toggle(promo.id, promo.active)}
                    className={`flex items-center gap-1.5 flex-1 justify-center py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${ promo.active ? "border-red-300 text-red-700 hover:bg-red-50" : "border-emerald-300 text-emerald-700 hover:bg-emerald-50" }`}>
                    {promo.active ? <><ToggleRight size={13} /> Desativar</> : <><ToggleLeft size={13} /> Ativar</>}
                  </button>
                  <button onClick={() => remove(promo.id)}
                    className="p-2 rounded-xl border border-slate-300 text-slate-500 hover:text-red-700 hover:border-red-300 transition-all cursor-pointer">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminLayout>
  );
}