import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "../services/supabase";
import { useTenant } from "../context/TenantContext";

export type Promotion = {
  id: number;
  product_id: number;
  discount: number;
  active: boolean;
  tenant_id?: string | null;
};

export function usePromotions() {
  const { tenantId, subscriptionValid, tenantLoading } = useTenant();
  const [promotions, setPromotions] = useState<Promotion[]>([]);

  useEffect(() => {
    if (!isSupabaseConfigured || tenantLoading || !subscriptionValid) {
      setPromotions([]);
      return;
    }

    let active = true;
    async function loadPromotions() {
      let query = supabase.from("promotions").select("*").eq("active", true);
      if (tenantId) {
        query = query.eq("tenant_id", tenantId);
      }
      const { data } = await query;
      if (active && data) {
        setPromotions(data as Promotion[]);
      }
    }

    void loadPromotions();
    return () => {
      active = false;
    };
  }, [tenantId, subscriptionValid, tenantLoading]);

  return promotions;
}
