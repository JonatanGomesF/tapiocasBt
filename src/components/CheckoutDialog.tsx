import { useEffect, useMemo, useState } from "react";
import { useCart } from "../context/CartContext";
import { supabase } from "../services/supabase";
import {
  calculateDeliveryFee,
  fetchDeliverySettings,
  getLocalDeliverySettings,
  type DeliverySettings,
} from "../data/deliverySettings";
import { useTheme } from "../context/ThemeContext";
import { useTenant } from "../context/TenantContext";
import { RESTAURANT_CONFIG, buildWhatsAppUrl } from "../config/restaurant";
import { geocodeLocation, haversineDistanceKm, resolveCepAddress } from "../lib/distance";
import {
  fetchStoreStatusConfig,
  getStoreStatusConfig,
  isStoreCurrentlyOpen,
  subscribeStoreStatus,
} from "../lib/storeStatus";
import { X, CheckCircle, MessageSquare, MapPin } from "lucide-react";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
};

export default function CheckoutDialog({ open, onOpenChange }: Props) {
  const { cartItems, clearCart, totalPrice } = useCart();
  const { settings: themeSettings } = useTheme();
  const { tenantId, subscriptionValid } = useTenant();

  const [name, setName] = useState("");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [district, setDistrict] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [cep, setCep] = useState("");
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [payment, setPayment] = useState("PIX");
  const [troco, setTroco] = useState("");
  const [phone, setPhone] = useState("");
  
  const [isSending, setIsSending] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [settings, setSettings] = useState<DeliverySettings>(getLocalDeliverySettings);
  const [cepLoading, setCepLoading] = useState(false);
  const [storeOpen, setStoreOpen] = useState<boolean>(() =>
    isStoreCurrentlyOpen(getStoreStatusConfig())
  );

  // ── GPS Geolocation State ──
  type GeoLocationData = {
    latitude: number;
    longitude: number;
    accuracy: number;
    url: string;
  };

  const [geoData, setGeoData] = useState<GeoLocationData | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const handleCaptureLocation = () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setGeoError("Seu navegador não possui suporte a geolocalização.");
      return;
    }

    setGeoData(null);
    setGeoLoading(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracy = position.coords.accuracy;

        if (
          typeof lat !== "number" ||
          isNaN(lat) ||
          lat < -90 ||
          lat > 90 ||
          typeof lng !== "number" ||
          isNaN(lng) ||
          lng < -180 ||
          lng > 180
        ) {
          setGeoLoading(false);
          setGeoError("Coordenadas GPS inválidas retornadas pelo navegador. Tente novamente.");
          return;
        }

        const url = `https://www.google.com/maps?q=${lat},${lng}`;
        setGeoData({
          latitude: lat,
          longitude: lng,
          accuracy,
          url,
        });
        setGeoLoading(false);
        setGeoError(null);
      },
      (error) => {
        setGeoLoading(false);
        setGeoData(null);
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError("Precisamos da sua localização para concluir a entrega. Habilite o acesso à localização no navegador e tente novamente.");
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setGeoError("GPS desativado ou sinal indisponível. Por favor, ative a localização no seu aparelho e tente novamente.");
        } else if (error.code === error.TIMEOUT) {
          setGeoError("Tempo limite esgotado ao buscar o sinal GPS. Verifique sua conexão e tente novamente.");
        } else {
          setGeoError("Não foi possível obter sua localização GPS. Verifique as permissões do dispositivo e tente novamente.");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchDeliverySettings().then((loaded) => {
      if (active) setSettings(loaded);
    });
    fetchStoreStatusConfig().then((status) => {
      if (active) setStoreOpen(isStoreCurrentlyOpen(status));
    });
    const unsubscribeStatus = subscribeStoreStatus((status) => {
      if (active) setStoreOpen(isStoreCurrentlyOpen(status));
    });
    return () => {
      active = false;
      unsubscribeStatus();
    };
  }, [open]);

  const totalWithDelivery = useMemo(() => totalPrice + deliveryFee, [totalPrice, deliveryFee]);

  const updateDeliveryFee = async (override?: {
    cep?: string;
    street?: string;
    district?: string;
    city?: string;
    state?: string;
    gpsLat?: number;
    gpsLon?: number;
  }) => {
    const targetCep = (override?.cep ?? cep).replace(/\D/g, "");
    const targetStreet = (override?.street ?? street).trim();
    const targetDistrict = (override?.district ?? district).trim();
    const targetCity = (override?.city ?? city).trim();
    const targetState = (override?.state ?? state).trim();
    const gpsLat = override?.gpsLat ?? geoData?.latitude;
    const gpsLon = override?.gpsLon ?? geoData?.longitude;

    const hasAddressInput = targetCep.length === 8 || Boolean(targetStreet);
    const hasGps = typeof gpsLat === "number" && typeof gpsLon === "number";

    if (!hasAddressInput && !hasGps) {
      setDistanceKm(null);
      setDeliveryFee(0);
      return;
    }

    // Origem: prioriza o CEP do restaurante (13306-671) via ViaCEP + Nominatim BR
    const origin = await geocodeLocation({
      cep: settings.storeCep,
      fallbackAddress: settings.storeAddress,
    });

    if (!origin) {
      setDistanceKm(null);
      setDeliveryFee(0);
      return;
    }

    let destination = hasAddressInput
      ? await geocodeLocation({
          cep: targetCep,
          street: targetStreet,
          district: targetDistrict,
          city: targetCity,
          state: targetState,
          fallbackAddress: [targetStreet, targetDistrict, targetCity, targetState, "Brasil"]
            .filter(Boolean)
            .join(", "),
        })
      : null;

    if (!destination && hasGps) {
      destination = { lat: gpsLat, lon: gpsLon };
    }

    if (!destination) {
      setDistanceKm(null);
      setDeliveryFee(0);
      return;
    }

    const distance = haversineDistanceKm(origin, destination);
    const fee = calculateDeliveryFee(distance, settings);
    setDistanceKm(Number(distance.toFixed(1)));
    setDeliveryFee(fee);
  };

  useEffect(() => {
    if (!open) return;
    const hasCep = cep.length === 8;
    const hasGps = Boolean(geoData);
    if (!hasCep && !hasGps) return;
    void updateDeliveryFee();
  }, [open, settings, street, district, city, state, cep, geoData]);

  const handleCepChange = async (value: string) => {
    const cleaned = value.replace(/\D/g, "").slice(0, 8);
    setCep(cleaned);

    if (cleaned.length !== 8) {
      setCity("");
      setState("");
      if (!geoData) {
        setDistanceKm(null);
        setDeliveryFee(0);
      }
      return;
    }

    setCepLoading(true);
    let streetValue = street;
    let districtValue = district;
    let cityValue = city;
    let stateValue = state;

    try {
      const data = await resolveCepAddress(cleaned);
      if (data) {
        streetValue = data.street || "";
        districtValue = data.district || "";
        cityValue = data.city || "";
        stateValue = data.state || "";
        setStreet(streetValue);
        setDistrict(districtValue);
        setCity(cityValue);
        setState(stateValue);
      }
    } finally {
      setCepLoading(false);
    }

    await updateDeliveryFee({
      cep: cleaned,
      street: streetValue,
      district: districtValue,
      city: cityValue,
      state: stateValue,
    });
  };

  if (!open) return null;

  const send = async () => {
    if (!storeOpen || !subscriptionValid) {
      alert("A loja está indisponível no momento e não está aceitando pedidos.");
      return;
    }

    if (!name || !phone || !street || !number) {
      alert("Por favor, preencha os campos obrigatórios: Nome, WhatsApp, Rua e Número.");
      return;
    }

    if (!geoData || !geoData.url) {
      alert("Para continuar, compartilhe sua localização atual. Isso ajudará nosso motoboy a encontrar seu endereço com mais facilidade.");
      return;
    }

    setIsSending(true);

    // Save customer in Supabase
    try {
      await supabase
        .from("customers")
        .insert([
          {
            ...(tenantId ? { tenant_id: tenantId } : {}),
            name,
            phone,
            street,
            number,
            district,
            last_order_value: totalPrice,
          },
        ]);
    } catch (error) {
      console.error("Erro ao salvar cliente:", error);
    }

    // Save order in Supabase
    try {
      const trocoClean = troco ? troco.replace(/[^\d,.]/g, "").replace(",", ".") : "";
      const trocoNumber = payment === "Dinheiro" && trocoClean ? parseFloat(trocoClean) : null;
      const baseNotes = cartItems.map((i) => i.observation).filter(Boolean).join(" | ");

      const primaryPayload = {
        ...(tenantId ? { tenant_id: tenantId } : {}),
        customer_name: name,
        customer_phone: phone,
        street,
        number,
        district: district || "",
        items: cartItems,
        total: totalWithDelivery,
        payment_method: payment,
        change_for: trocoNumber && !isNaN(trocoNumber) ? trocoNumber : null,
        status: "pending",
        notes: baseNotes,
        latitude: geoData.latitude,
        longitude: geoData.longitude,
        location_url: geoData.url,
        location_accuracy: geoData.accuracy,
      };

      const { error: insertErr } = await supabase.from("orders").insert([primaryPayload]);
      if (insertErr) {
        console.warn("Falha ao salvar colunas GPS em orders, usando fallback seguro...", insertErr);
        // Fallback: append GPS link into notes so it's always preserved even before migration
        const fallbackNotes = [
          baseNotes,
          `Localização GPS: ${geoData.url} (Precisão: ~${Math.round(geoData.accuracy)}m)`,
        ]
          .filter(Boolean)
          .join(" | ");

        await supabase.from("orders").insert([
          {
            ...(tenantId ? { tenant_id: tenantId } : {}),
            customer_name: name,
            customer_phone: phone,
            street,
            number,
            district: district || "",
            items: cartItems,
            total: totalWithDelivery,
            payment_method: payment,
            change_for: trocoNumber && !isNaN(trocoNumber) ? trocoNumber : null,
            status: "pending",
            notes: fallbackNotes,
          },
        ]);
      }
    } catch (error) {
      console.error("Erro ao salvar pedido:", error);
    }

    const restaurantName = (themeSettings.heroTitle || RESTAURANT_CONFIG.name).toUpperCase();
    let msg = `*NOVO PEDIDO - ${restaurantName}*\n\n`;

    msg += `*Nome:* ${name}\n`;
    msg += `*WhatsApp:* ${phone}\n`;
    msg += `*Endereço:* ${street}, ${number}`;

    if (district) {
      msg += ` - ${district}`;
    }

    if (cep) {
      msg += ` (CEP: ${cep})`;
    }

    msg += `\n\n📍 *LOCALIZAÇÃO NO MAPS:*\n${geoData.url}\n`;
    if (geoData.accuracy) {
      msg += `🎯 *Precisão GPS:* aprox. ${Math.round(geoData.accuracy)}m\n`;
    }

    msg += `\n*Pedido:*\n`;

    cartItems.forEach((item) => {
      msg += `• ${item.quantity}x ${item.name}`;

      if (item.size) {
        msg += ` (${item.size})`;
      }

      msg += `\n`;

      if (item.promotionActive) {
        msg += `🔥 PROMOÇÃO ATIVA\n`;
      }

      if (
        item.extras &&
        item.extras.length > 0
      ) {
        msg += `  Adicionais:\n`;

        item.extras.forEach((extra) => {
          msg += `   + ${extra.name} (R$ ${extra.price.toFixed(2)})\n`;
        });
      }

      if (item.observation) {
        msg += `  Obs: ${item.observation}\n`;
      }

      msg += `  Subtotal: R$ ${(item.price * item.quantity).toFixed(2)}\n\n`;
    });

    if (deliveryFee > 0) {
      msg += `*Taxa de entrega:* R$ ${deliveryFee.toFixed(2)}\n`;
    }
    msg += `*Total:* R$ ${totalWithDelivery.toFixed(2)}\n`;
    msg += `*Pagamento:* ${payment}`;

    if (payment === "Dinheiro" && troco) {
      msg += ` (troco para R$ ${troco})`;
    }

    const url = buildWhatsAppUrl(
      themeSettings.whatsappNumber || themeSettings.heroWhatsappLink,
      msg
    );

    setIsSending(false);
    setIsSuccess(true);

    // Play success screen for 2 seconds then redirect and close
    setTimeout(() => {
      if (url) {
        window.open(url, "_blank");
      } else {
        alert(
          "Pedido registrado! Configure o WhatsApp do restaurante em Aparência ou em src/config/restaurant.ts para abrir o atendimento automaticamente."
        );
      }
      clearCart();
      setIsSuccess(false);
      onOpenChange(false);
      // Reset fields
      setName("");
      setStreet("");
      setNumber("");
      setDistrict("");
      setCity("");
      setState("");
      setCep("");
      setDistanceKm(null);
      setDeliveryFee(0);
      setPhone("");
      setTroco("");
      setGeoData(null);
      setGeoError(null);
      setGeoLoading(false);
    }, 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-[999] p-2 sm:p-4 backdrop-blur-sm animate-fade-in">
      
      {isSuccess ? (
        /* Order Success State Screen */
        <div 
          className="w-full max-w-md rounded-3xl p-8 shadow-2xl flex flex-col items-center justify-center text-center space-y-6 animate-scale-up"
          style={{ background: "rgba(250,246,240,0.98)", border: "1px solid rgba(0,0,0,0.06)", backdropFilter: "blur(12px)" }}
        >
          <div className="w-20 h-20 bg-green-500/10 border border-green-500/20 rounded-full flex items-center justify-center text-green-600 animate-bounce">
            <CheckCircle size={48} className="stroke-[2.5]" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-stone-900">Pedido Confirmado!</h2>
            <p className="text-sm text-stone-600 font-medium max-w-xs mx-auto">
              Estamos preparando seu pedido. Redirecionando você para o WhatsApp em instantes...
            </p>
          </div>
          <div className="w-12 h-1.5 bg-stone-200 rounded-full overflow-hidden relative">
            <div className="absolute top-0 left-0 bottom-0 bg-green-500 rounded-full w-1/2 animate-[bannerScroll_1.5s_linear_infinite]" />
          </div>
        </div>
      ) : (
        /* Checkout Form State */
        <div 
          className="w-full max-w-xl max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:p-5 space-y-3 relative shadow-2xl animate-scale-up"
          style={{ background: "rgba(250,246,240,0.98)", border: "1px solid rgba(0,0,0,0.06)", backdropFilter: "blur(12px)" }}
        >
          {/* Close button */}
          <button
            onClick={() => onOpenChange(false)}
            className="absolute top-3 right-3 text-stone-400 hover:text-stone-800 transition-colors duration-200 cursor-pointer"
          >
            <X size={20} />
          </button>

          <div>
            <h2 className="text-xl font-black text-stone-900 tracking-tight">Finalizar Pedido</h2>
            <p className="text-xs text-stone-500 font-semibold mt-1">Preencha os detalhes para entrega rápida</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">Nome Completo *</label>
              <input
                placeholder="Seu nome"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 text-stone-800 text-sm outline-none transition-all duration-300 placeholder:text-stone-300"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">WhatsApp *</label>
              <input
                placeholder="Ex: (11) 99999-9999"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 text-stone-800 text-sm outline-none transition-all duration-300 placeholder:text-stone-300"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">CEP</label>
              <div className="relative">
                <input
                  placeholder="Digite o CEP"
                  value={cep}
                  onChange={(e) => handleCepChange(e.target.value)}
                  className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 pr-10 text-stone-800 text-sm outline-none transition-all duration-300 placeholder:text-stone-300"
                />
                {cepLoading && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-primary text-[10px] font-black uppercase">Buscando...</div>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">Endereço de Entrega *</label>
              <input
                placeholder="Nome da Rua / Avenida"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 text-stone-800 text-sm outline-none transition-all duration-300 placeholder:text-stone-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">Número *</label>
                <input
                  placeholder="Nº"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 text-stone-800 text-sm outline-none transition-all duration-300 placeholder:text-stone-300"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">Bairro</label>
                <input
                  placeholder="Seu bairro"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 text-stone-800 text-sm outline-none transition-all duration-300 placeholder:text-stone-300"
                />
              </div>
            </div>

            {/* ── CAMPO OBRIGATÓRIO: LOCALIZAÇÃO NO MAPS ── */}
            <div
              className="sm:col-span-2 space-y-2 rounded-xl p-3 sm:p-3.5 border transition-all duration-300 bg-white"
              style={{
                borderColor: geoData
                  ? "rgba(34, 197, 94, 0.5)"
                  : geoError
                  ? "rgba(239, 68, 68, 0.4)"
                  : "rgba(234, 88, 12, 0.35)",
                boxShadow: geoData ? "0 0 10px rgba(34, 197, 94, 0.1)" : "none",
              }}
            >
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black text-stone-700 uppercase tracking-widest flex items-center gap-1.5">
                  <span className="text-primary text-xs">📍</span>
                  <span>LOCALIZAÇÃO NO MAPS *</span>
                </label>
                {geoData ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">
                    <CheckCircle size={11} className="text-green-600" />
                    GPS Confirmado (~{Math.round(geoData.accuracy)}m)
                  </span>
                ) : (
                  <span className="text-[9px] font-black uppercase text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                    Obrigatório
                  </span>
                )}
              </div>

              {!geoData ? (
                <>
                  <button
                    type="button"
                    onClick={handleCaptureLocation}
                    disabled={geoLoading}
                    className="w-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 active:scale-[0.99] text-white py-3 px-4 rounded-xl font-black text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {geoLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Obtendo localização GPS...</span>
                      </>
                    ) : (
                      <>
                        <span className="text-base">📍</span>
                        <span className="tracking-wide">COMPARTILHAR MINHA LOCALIZAÇÃO</span>
                      </>
                    )}
                  </button>
                  <p className="text-[11px] text-stone-500 font-medium">
                    Compartilhe sua localização atual para facilitar a entrega do seu pedido.
                  </p>
                </>
              ) : (
                <div className="space-y-2 pt-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-green-700 font-bold flex items-center gap-1">
                      <CheckCircle size={13} className="text-green-600" />
                      Localização capturada com sucesso!
                    </span>
                    <button
                      type="button"
                      onClick={handleCaptureLocation}
                      disabled={geoLoading}
                      className="text-[10px] text-stone-500 hover:text-stone-800 underline font-bold cursor-pointer"
                    >
                      Atualizar localização
                    </button>
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={geoData.url}
                    className="w-full bg-stone-50 border border-green-300 text-stone-700 text-xs rounded-lg p-2.5 font-mono select-all cursor-text outline-none"
                    title="Link do Google Maps gerado com suas coordenadas reais"
                  />
                  <p className="text-[10px] text-stone-500">
                    O motoboy receberá este link e o QR Code impresso para navegar até sua porta.
                  </p>
                </div>
              )}

              {geoError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl space-y-2 text-left mt-2 animate-scale-up">
                  <p className="text-xs text-red-700 font-semibold leading-relaxed">{geoError}</p>
                  <button
                    type="button"
                    onClick={handleCaptureLocation}
                    disabled={geoLoading}
                    className="w-full bg-red-600 hover:bg-red-700 text-white py-2 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <span>🔄 TENTAR NOVAMENTE</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">Método de Pagamento</label>
              <select
                value={payment}
                onChange={(e) => setPayment(e.target.value)}
                className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 text-stone-850 text-sm outline-none transition-all duration-300 font-semibold cursor-pointer"
              >
                <option value="PIX">PIX</option>
                <option value="Crédito">Cartão de Crédito</option>
                <option value="Débito">Cartão de Débito</option>
                <option value="Dinheiro">Dinheiro</option>
              </select>
            </div>

            {payment === "Dinheiro" && (
              <div className="space-y-1.5 animate-scale-up">
                <label className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">Troco para quanto?</label>
                <input
                  placeholder="Ex: R$ 100,00"
                  value={troco}
                  onChange={(e) => setTroco(e.target.value)}
                  className="w-full bg-white border border-stone-200 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl p-3 text-stone-800 text-sm outline-none transition-all duration-300 placeholder:text-stone-300"
                />
              </div>
            )}
          </div>

          <div className="rounded-lg border border-stone-200/60 bg-stone-50 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-stone-600 font-semibold">
              <span>Subtotal</span>
              <span>R$ {totalPrice.toFixed(2)}</span>
            </div>
            {deliveryFee > 0 && (
              <div className="flex items-center justify-between text-[11px] text-stone-600 font-semibold">
                <span>Taxa de entrega</span>
                <span>R$ {deliveryFee.toFixed(2)}</span>
              </div>
            )}
            {distanceKm !== null && (
              <div className="flex items-center gap-2 text-[10px] text-primary font-semibold">
                <MapPin size={12} />
                <span>Distância estimada: {distanceKm.toFixed(1)} km</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-stone-200/60">
              <span className="text-[10px] font-black text-stone-500 uppercase tracking-widest">Total do Pedido</span>
              <span className="text-lg font-black text-primary">R$ {totalWithDelivery.toFixed(2)}</span>
            </div>
          </div>

          {!geoData && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2">
              <span className="text-base flex-shrink-0">⚠️</span>
              <p className="text-[11px] text-amber-800 font-semibold leading-tight">
                Para continuar, compartilhe sua localização atual. Isso ajudará nosso motoboy a encontrar seu endereço com mais facilidade.
              </p>
            </div>
          )}

          <button
            onClick={send}
            disabled={isSending || !geoData}
            className={`w-full py-3.5 rounded-xl font-black transition-all duration-300 flex items-center justify-center gap-2 text-sm font-sans active:scale-98 ${
              !geoData
                ? "bg-stone-300 text-stone-500 cursor-not-allowed shadow-none"
                : "bg-primary hover:bg-primary-hover text-white shadow-lg shadow-orange-500/25 hover:shadow-orange-500/35 cursor-pointer"
            }`}
          >
            <MessageSquare size={16} />
            <span>{isSending ? "Processando..." : "Enviar pedido no WhatsApp"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
