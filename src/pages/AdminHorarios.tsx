import { useEffect, useState } from "react";
import AdminLayout from "../components/AdminLayout";
import {
  WEEKDAYS,
  fetchStoreStatusConfig,
  getDefaultStoreStatusConfig,
  getStoreStatusConfig,
  isStoreCurrentlyOpen,
  saveStoreStatusConfig,
  subscribeStoreStatus,
  type DayKey,
  type StoreScheduleMode,
  type StoreStatusConfig,
} from "../lib/storeStatus";
import {
  Clock,
  CheckCircle2,
  Power,
  PowerOff,
  Plus,
  Trash2,
  Save,
  Copy,
  CalendarClock,
  AlertCircle,
} from "lucide-react";

export default function AdminHorarios() {
  const [config, setConfig] = useState<StoreStatusConfig>(() => getStoreStatusConfig());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    fetchStoreStatusConfig().then((latest) => {
      if (active) setConfig(latest);
    });
    const unsubscribe = subscribeStoreStatus((latest) => {
      if (active) setConfig(latest);
    });
    const tick = window.setInterval(() => setNow(new Date()), 15000);

    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(tick);
    };
  }, []);

  const currentlyOpen = isStoreCurrentlyOpen(config, now);

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  };

  const persist = async (nextConfig: StoreStatusConfig, successText: string) => {
    setConfig(nextConfig);
    setSaving(true);
    const res = await saveStoreStatusConfig(nextConfig);
    setSaving(false);

    if (res.savedRemote) {
      showFeedback("success", successText);
    } else if (res.errorMessage) {
      showFeedback("error", `Salvo localmente, mas erro no Supabase: ${res.errorMessage}`);
    } else {
      showFeedback("success", `${successText} (salvo localmente)`);
    }
  };

  const handleOpenStoreNow = async () => {
    await persist(
      { ...config, mode: "manual", manualOpen: true },
      "Loja aberta! Todos os itens do cardápio foram liberados em tempo real."
    );
  };

  const handleCloseStoreNow = async () => {
    await persist(
      { ...config, mode: "manual", manualOpen: false },
      "Loja fechada! O cardápio agora exibe 'Loja Fechada' com os itens indisponíveis."
    );
  };

  const handleModeChange = async (mode: StoreScheduleMode) => {
    await persist(
      { ...config, mode },
      mode === "auto"
        ? "Modo automático ativado: a loja seguirá os horários configurados abaixo."
        : "Modo manual ativado: use os botões Abrir Loja / Fechar Loja."
    );
  };

  const toggleDay = (day: DayKey) => {
    setConfig((prev) => ({
      ...prev,
      schedule: {
        ...prev.schedule,
        [day]: {
          ...prev.schedule[day],
          enabled: !prev.schedule[day].enabled,
        },
      },
    }));
  };

  const updateShift = (day: DayKey, index: number, field: "open" | "close", value: string) => {
    setConfig((prev) => {
      const nextShifts = [...prev.schedule[day].shifts];
      nextShifts[index] = { ...nextShifts[index], [field]: value };
      return {
        ...prev,
        schedule: {
          ...prev.schedule,
          [day]: { ...prev.schedule[day], shifts: nextShifts },
        },
      };
    });
  };

  const addShift = (day: DayKey) => {
    setConfig((prev) => ({
      ...prev,
      schedule: {
        ...prev.schedule,
        [day]: {
          ...prev.schedule[day],
          enabled: true,
          shifts: [...prev.schedule[day].shifts, { open: "11:00", close: "15:00" }],
        },
      },
    }));
  };

  const removeShift = (day: DayKey, index: number) => {
    setConfig((prev) => {
      const current = prev.schedule[day].shifts;
      if (current.length <= 1) return prev;
      return {
        ...prev,
        schedule: {
          ...prev.schedule,
          [day]: {
            ...prev.schedule[day],
            shifts: current.filter((_, i) => i !== index),
          },
        },
      };
    });
  };

  const copyDayToAll = (sourceDay: DayKey) => {
    const source = config.schedule[sourceDay];
    setConfig((prev) => {
      const nextSchedule = { ...prev.schedule };
      for (const d of WEEKDAYS) {
        nextSchedule[d.key] = {
          enabled: source.enabled,
          shifts: source.shifts.map((s) => ({ ...s })),
        };
      }
      return { ...prev, schedule: nextSchedule };
    });
    showFeedback("success", "Horário copiado para todos os dias. Clique em Salvar Horários.");
  };

  const handleSaveSchedule = async () => {
    await persist(config, "Horários de funcionamento salvos com sucesso!");
  };

  const handleResetDefault = () => {
    const def = getDefaultStoreStatusConfig();
    setConfig((prev) => ({ ...prev, schedule: def.schedule }));
    showFeedback("success", "Horários restaurados ao padrão (clique em Salvar Horários).");
  };

  return (
    <AdminLayout>
      <div className="space-y-6 max-w-5xl">
        {/* Header */}
        <div className="rounded-3xl p-6 border border-white/[0.06] bg-[#141414] shadow-2xl">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-[#FF7A00]">
                  <Clock size={18} />
                </div>
                <div>
                  <h1 className="text-white font-black text-xl tracking-tight">
                    Horários de Funcionamento
                  </h1>
                  <p className="text-white/40 text-xs font-medium mt-0.5">
                    Controle a abertura e fechamento da loja em tempo real e configure seus turnos semanais estilo iFood.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-black uppercase tracking-wider ${
                  currentlyOpen
                    ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                    : "bg-red-500/15 border-red-500/30 text-red-400"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    currentlyOpen ? "bg-emerald-400 animate-pulse" : "bg-red-400"
                  }`}
                />
                {currentlyOpen ? "Loja Aberta" : "Loja Fechada"}
              </span>
            </div>
          </div>
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl border text-xs font-bold ${
              feedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                : "bg-amber-500/10 border-amber-500/30 text-amber-300"
            }`}
          >
            {feedback.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Controle imediato Abrir / Fechar Loja */}
        <div className="rounded-3xl p-6 border border-white/[0.06] bg-[#141414] shadow-2xl space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-white font-black text-base">Controle Imediato da Loja</h2>
              <p className="text-white/40 text-xs mt-1">
                {currentlyOpen
                  ? "A loja está aberta neste momento: clientes visualizam todos os itens disponíveis e podem fazer pedidos."
                  : "A loja está fechada neste momento: os clientes veem a mensagem 'Loja Fechada' e todos os itens aparecem indisponíveis."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleOpenStoreNow}
                disabled={saving}
                className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 ${
                  currentlyOpen && config.mode === "manual"
                    ? "bg-emerald-600 text-white shadow-lg shadow-emerald-950/40 ring-2 ring-emerald-400/50"
                    : "bg-emerald-500/15 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30"
                }`}
              >
                <Power size={15} />
                <span>Abrir Loja</span>
              </button>

              <button
                type="button"
                onClick={handleCloseStoreNow}
                disabled={saving}
                className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 ${
                  !currentlyOpen && config.mode === "manual"
                    ? "bg-red-600 text-white shadow-lg shadow-red-950/40 ring-2 ring-red-400/50"
                    : "bg-red-500/15 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/30"
                }`}
              >
                <PowerOff size={15} />
                <span>Fechar Loja</span>
              </button>
            </div>
          </div>

          {/* Seletor de modo estilo iFood */}
          <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleModeChange("manual")}
              disabled={saving}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                config.mode === "manual"
                  ? "bg-orange-500/10 border-[#FF7A00]/60 text-white"
                  : "bg-white/[0.02] border-white/[0.06] text-white/60 hover:border-white/20"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-black text-xs uppercase tracking-wider">Controle Manual</span>
                {config.mode === "manual" && (
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-[#FF7A00] text-white">
                    Ativo
                  </span>
                )}
              </div>
              <p className="text-[11px] text-white/45 mt-1">
                Você decide exatamente quando abrir ou fechar usando os botões <strong>Abrir Loja</strong> e <strong>Fechar Loja</strong>.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleModeChange("auto")}
              disabled={saving}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                config.mode === "auto"
                  ? "bg-orange-500/10 border-[#FF7A00]/60 text-white"
                  : "bg-white/[0.02] border-white/[0.06] text-white/60 hover:border-white/20"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <CalendarClock size={14} className="text-[#FF7A00]" />
                  Horário Programado (Automático)
                </span>
                {config.mode === "auto" && (
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-[#FF7A00] text-white">
                    Ativo
                  </span>
                )}
              </div>
              <p className="text-[11px] text-white/45 mt-1">
                Abre e fecha automaticamente conforme os dias e turnos configurados abaixo (estilo iFood).
              </p>
            </button>
          </div>
        </div>

        {/* Grade semanal estilo iFood */}
        <div className="rounded-3xl p-6 border border-white/[0.06] bg-[#141414] shadow-2xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-white font-black text-base">Turnos por Dia da Semana</h2>
              <p className="text-white/40 text-xs mt-0.5">
                Defina os dias de atendimento e adicione um ou mais turnos por dia.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetDefault}
                className="px-3.5 py-2.5 rounded-xl border border-white/[0.1] text-white/60 hover:text-white hover:bg-white/[0.05] text-xs font-bold transition-all cursor-pointer"
              >
                Restaurar Padrão
              </button>
              <button
                type="button"
                onClick={handleSaveSchedule}
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF7A00] hover:bg-[#E85D04] text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-orange-950/30 transition-all cursor-pointer disabled:opacity-50"
              >
                <Save size={14} />
                <span>{saving ? "Salvando..." : "Salvar Horários"}</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {WEEKDAYS.map(({ key, label }) => {
              const day = config.schedule[key];
              return (
                <div
                  key={key}
                  className={`rounded-2xl border p-4 transition-all ${
                    day.enabled
                      ? "bg-white/[0.03] border-white/[0.08]"
                      : "bg-white/[0.01] border-white/[0.04] opacity-65"
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Dia + Toggle */}
                    <div className="flex items-center justify-between lg:w-56 gap-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => toggleDay(key)}
                          aria-label={`Alternar ${label}`}
                          className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                            day.enabled ? "bg-emerald-500" : "bg-white/15"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                              day.enabled ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                        <div>
                          <div className="text-white font-bold text-sm">{label}</div>
                          <div
                            className={`text-[10px] font-bold uppercase tracking-wider ${
                              day.enabled ? "text-emerald-400" : "text-white/35"
                            }`}
                          >
                            {day.enabled ? "Aberto" : "Fechado"}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Turnos */}
                    <div className="flex-1 space-y-2">
                      {day.enabled ? (
                        day.shifts.map((shift, idx) => (
                          <div key={idx} className="flex flex-wrap items-center gap-2.5">
                            <span className="text-[11px] font-bold text-white/40 uppercase w-14">
                              Turno {idx + 1}
                            </span>
                            <input
                              type="time"
                              value={shift.open}
                              onChange={(e) => updateShift(key, idx, "open", e.target.value)}
                              className="bg-[#0e0e0e] border border-white/[0.1] focus:border-[#FF7A00] rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                            />
                            <span className="text-white/40 text-xs font-bold">às</span>
                            <input
                              type="time"
                              value={shift.close}
                              onChange={(e) => updateShift(key, idx, "close", e.target.value)}
                              className="bg-[#0e0e0e] border border-white/[0.1] focus:border-[#FF7A00] rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                            />

                            {day.shifts.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeShift(key, idx)}
                                title="Remover turno"
                                className="p-2 rounded-lg text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        ))
                      ) : (
                        <span className="text-xs text-white/30 italic">
                          Sem atendimento neste dia
                        </span>
                      )}
                    </div>

                    {/* Ações do dia */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {day.enabled && (
                        <button
                          type="button"
                          onClick={() => addShift(key)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-white/75 text-[11px] font-bold transition-all cursor-pointer"
                        >
                          <Plus size={12} />
                          <span>Turno</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => copyDayToAll(key)}
                        title="Copiar esta configuração para todos os dias"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-white/55 hover:text-white text-[11px] font-bold transition-all cursor-pointer"
                      >
                        <Copy size={12} />
                        <span>Copiar p/ todos</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
