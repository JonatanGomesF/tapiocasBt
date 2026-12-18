export type SubscriptionStatus = "trial" | "active" | "expired";

export interface UserSubscription {
  user_id: string;
  email: string;
  tenant_id?: string | null;
  status: SubscriptionStatus;
  trial_ends_at: string;
  paid_at: string | null;
  subscription_expires_at?: string | null;
  amount_paid: number | null;
  monthly_price?: number | null;
  mp_payment_id: string | null;
  mp_qr_code: string | null;
  mp_qr_code_base64: string | null;
  updated_at?: string;
}

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  owner_email: string;
  logo_url: string;
  monthly_price: number;
  phone: string;
  whatsapp_number: string;
  address_street: string;
  address_city_state: string;
  cep: string;
  maps_url: string;
  theme_data: Record<string, unknown>;
  menu_catalog: Record<string, unknown>;
  delivery_settings: Record<string, unknown>;
  store_status: Record<string, unknown>;
  product_availability: Record<string, unknown>;
  balcao_products?: unknown[];
  created_at?: string;
  updated_at?: string;
}

export interface PublicTenantPayload {
  found: boolean;
  subscription_valid?: boolean;
  tenant?: Partial<TenantRecord> & {
    id: string;
    slug: string;
    name: string;
  };
}
