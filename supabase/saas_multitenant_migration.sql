-- ============================================================
-- NUVORA Food — SaaS Multi-tenant + Assinaturas Pix Migration
-- Seguro e idempotente para rodar no projeto Supabase atual
-- (preserva 100% dos dados existentes da Tapiocas BT)
-- ============================================================

-- ─────────────────────────────────────────────
-- 1. TABELA DE TENANTS (RESTAURANTES)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tenants (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                 TEXT NOT NULL UNIQUE,
  name                 TEXT NOT NULL,
  owner_email          TEXT NOT NULL UNIQUE,
  logo_url             TEXT NOT NULL DEFAULT '',
  monthly_price        NUMERIC(10,2) NOT NULL DEFAULT 41.00,
  phone                TEXT NOT NULL DEFAULT '',
  whatsapp_number      TEXT NOT NULL DEFAULT '',
  address_street       TEXT NOT NULL DEFAULT '',
  address_city_state   TEXT NOT NULL DEFAULT '',
  cep                  TEXT NOT NULL DEFAULT '',
  maps_url             TEXT NOT NULL DEFAULT '',
  theme_data           JSONB NOT NULL DEFAULT '{}'::jsonb,
  menu_catalog         JSONB NOT NULL DEFAULT '{"categories":[],"products":[]}'::jsonb,
  delivery_settings    JSONB NOT NULL DEFAULT '{}'::jsonb,
  store_status         JSONB NOT NULL DEFAULT '{"mode":"manual","manualOpen":true}'::jsonb,
  product_availability JSONB NOT NULL DEFAULT '{"categories":{},"products":{}}'::jsonb,
  balcao_products      JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_slug_lower ON public.tenants (lower(slug));
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_owner_email_lower ON public.tenants (lower(owner_email));

-- ─────────────────────────────────────────────
-- 2. TABELA DE ASSINATURAS (COMPATÍVEL COM subscriptionService.ts)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id                 UUID PRIMARY KEY,
  email                   TEXT NOT NULL DEFAULT '',
  tenant_id               UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  status                  TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'expired')),
  trial_ends_at           TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '3 days'),
  paid_at                 TIMESTAMPTZ DEFAULT NULL,
  subscription_expires_at TIMESTAMPTZ DEFAULT NULL,
  amount_paid             NUMERIC(10,2) DEFAULT NULL,
  monthly_price           NUMERIC(10,2) NOT NULL DEFAULT 41.00,
  mp_payment_id           TEXT DEFAULT NULL,
  mp_qr_code              TEXT DEFAULT NULL,
  mp_qr_code_base64       TEXT DEFAULT NULL,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS monthly_price NUMERIC(10,2) NOT NULL DEFAULT 41.00;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS mp_payment_id TEXT DEFAULT NULL;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS mp_qr_code TEXT DEFAULT NULL;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS mp_qr_code_base64 TEXT DEFAULT NULL;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant_id ON public.subscriptions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_email_lower ON public.subscriptions(lower(email));

-- ─────────────────────────────────────────────
-- 3. SEED DO TENANT EXISTENTE (TAPIOCAS BT)
-- ─────────────────────────────────────────────
INSERT INTO public.tenants (
  slug,
  name,
  owner_email,
  logo_url,
  monthly_price,
  phone,
  whatsapp_number,
  address_street,
  address_city_state,
  cep,
  maps_url
) VALUES (
  'tapiocas-bt',
  'Tapiocas BT',
  'betotaniasouza@gmail.com',
  '/logo-tapiocas-bt.jpg',
  41.00,
  '(11) 96653-6098',
  '5511966536098',
  'Rua João Tarchiani, 33 — Jardim Santa Laura',
  'Itu — SP',
  '13306-671',
  'https://www.google.com/maps/search/?api=1&query=Rua+Jo%C3%A3o+Tarchiani%2C+33+-+Jardim+Santa+Laura%2C+Itu+-+SP%2C+13306-671'
)
ON CONFLICT (slug) DO UPDATE SET
  owner_email = EXCLUDED.owner_email,
  updated_at  = NOW();

-- Copia dados existentes de site_theme (ids 1..6) para Tapiocas BT caso ainda estejam vazios
DO $$
DECLARE
  v_tapioca_id UUID;
  v_theme JSONB;
  v_menu JSONB;
  v_balcao JSONB;
  v_avail JSONB;
  v_delivery JSONB;
  v_status JSONB;
BEGIN
  SELECT id INTO v_tapioca_id FROM public.tenants WHERE slug = 'tapiocas-bt' LIMIT 1;

  IF to_regclass('public.site_theme') IS NOT NULL AND v_tapioca_id IS NOT NULL THEN
    SELECT theme_data INTO v_theme FROM public.site_theme WHERE id = 1;
    SELECT theme_data INTO v_menu FROM public.site_theme WHERE id = 2;
    SELECT theme_data INTO v_balcao FROM public.site_theme WHERE id = 3;
    SELECT theme_data INTO v_avail FROM public.site_theme WHERE id = 4;
    SELECT theme_data INTO v_delivery FROM public.site_theme WHERE id = 5;
    SELECT theme_data INTO v_status FROM public.site_theme WHERE id = 6;

    UPDATE public.tenants
    SET
      theme_data = CASE WHEN theme_data = '{}'::jsonb AND v_theme IS NOT NULL THEN v_theme ELSE theme_data END,
      menu_catalog = CASE WHEN (menu_catalog->>'products' = '[]' OR menu_catalog = '{"categories":[],"products":[]}'::jsonb) AND v_menu IS NOT NULL THEN COALESCE(v_menu->'catalog', v_menu) ELSE menu_catalog END,
      balcao_products = CASE WHEN balcao_products = '[]'::jsonb AND v_balcao IS NOT NULL AND jsonb_typeof(v_balcao->'products') = 'array' THEN v_balcao->'products' ELSE balcao_products END,
      product_availability = CASE WHEN product_availability = '{"categories":{},"products":{}}'::jsonb AND v_avail IS NOT NULL THEN v_avail ELSE product_availability END,
      delivery_settings = CASE WHEN delivery_settings = '{}'::jsonb AND v_delivery IS NOT NULL THEN v_delivery ELSE delivery_settings END,
      store_status = CASE WHEN v_status IS NOT NULL THEN v_status ELSE store_status END
    WHERE id = v_tapioca_id;
  END IF;
END $$;

-- Garante registro de assinatura com 5 dias de teste para a Tapiocas BT se o usuário já existir no Auth
DO $$
DECLARE
  v_tapioca_id UUID;
  v_uid UUID;
BEGIN
  SELECT id INTO v_tapioca_id FROM public.tenants WHERE slug = 'tapiocas-bt' LIMIT 1;
  SELECT id INTO v_uid FROM auth.users WHERE lower(email) = 'betotaniasouza@gmail.com' LIMIT 1;

  IF v_uid IS NOT NULL AND v_tapioca_id IS NOT NULL THEN
    INSERT INTO public.subscriptions (
      user_id, email, tenant_id, status, trial_ends_at, paid_at, subscription_expires_at, monthly_price
    ) VALUES (
      v_uid,
      'betotaniasouza@gmail.com',
      v_tapioca_id,
      'trial',
      NOW() + INTERVAL '5 days',
      NULL,
      NULL,
      41.00
    )
    ON CONFLICT (user_id) DO UPDATE SET
      tenant_id     = COALESCE(public.subscriptions.tenant_id, EXCLUDED.tenant_id),
      email         = EXCLUDED.email,
      status        = CASE WHEN public.subscriptions.status = 'active' THEN 'active' ELSE 'trial' END,
      trial_ends_at = CASE WHEN public.subscriptions.status = 'active' THEN public.subscriptions.trial_ends_at ELSE NOW() + INTERVAL '5 days' END,
      updated_at    = NOW();
  END IF;
END $$;

-- ─────────────────────────────────────────────
-- 4. ADICIONA tenant_id E owner_email EM TODAS AS TABELAS EXISTENTES
-- ─────────────────────────────────────────────
ALTER TABLE public.admins               ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.admins               ADD COLUMN IF NOT EXISTS owner_email TEXT DEFAULT '';
ALTER TABLE public.customers            ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.orders               ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.order_status_history ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.promotions           ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.product_availability ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_settings  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.site_theme           ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.menu_catalog         ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.comandas             ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.comanda_items        ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.comanda_history      ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;

-- Backfill seguro de todos os registros pré-existentes para Tapiocas BT
DO $$
DECLARE
  v_tapioca_id UUID;
BEGIN
  SELECT id INTO v_tapioca_id FROM public.tenants WHERE slug = 'tapiocas-bt' LIMIT 1;
  IF v_tapioca_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.admins SET tenant_id = v_tapioca_id, owner_email = 'betotaniasouza@gmail.com' WHERE tenant_id IS NULL;
  UPDATE public.customers SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.orders SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.order_status_history SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.promotions SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.product_availability SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.restaurant_settings SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.site_theme SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.menu_catalog SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.comandas SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.comanda_items SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
  UPDATE public.comanda_history SET tenant_id = v_tapioca_id WHERE tenant_id IS NULL;
END $$;

-- Permite códigos de comanda repetidos entre restaurantes diferentes (CMD-0001 em cada tenant)
ALTER TABLE public.comandas DROP CONSTRAINT IF EXISTS comandas_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_comandas_tenant_code ON public.comandas(tenant_id, code);

-- Permite product_id igual em restaurantes diferentes em product_availability
ALTER TABLE public.product_availability DROP CONSTRAINT IF EXISTS product_availability_pkey;
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_availability_tenant_prod ON public.product_availability(tenant_id, product_id);
ALTER TABLE public.product_availability REPLICA IDENTITY FULL;

-- Índices por tenant_id
CREATE INDEX IF NOT EXISTS idx_admins_tenant_id          ON public.admins(tenant_id);
CREATE INDEX IF NOT EXISTS idx_customers_tenant_id       ON public.customers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_orders_tenant_id          ON public.orders(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_promotions_tenant_id      ON public.promotions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_comandas_tenant_id        ON public.comandas(tenant_id, status, opened_at DESC);

-- ─────────────────────────────────────────────
-- 5. FUNÇÕES DE SEGURANÇA MULTI-TENANT E MASTER ADMIN
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_master_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN lower(COALESCE(auth.jwt() ->> 'email', '')) = 'jonatan.jc1919@gmail.com';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS UUID AS $$
DECLARE
  v_email TEXT;
  v_tid   UUID;
BEGIN
  v_email := lower(COALESCE(auth.jwt() ->> 'email', ''));
  IF v_email = '' THEN
    RETURN NULL;
  END IF;

  SELECT a.tenant_id INTO v_tid
  FROM public.admins a
  WHERE lower(a.email) = v_email
    AND a.tenant_id IS NOT NULL
  LIMIT 1;

  IF v_tid IS NOT NULL THEN
    RETURN v_tid;
  END IF;

  SELECT t.id INTO v_tid
  FROM public.tenants t
  WHERE lower(t.owner_email) = v_email
  LIMIT 1;

  RETURN v_tid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  IF public.is_master_admin() THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.admins
    WHERE lower(email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
      AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN AS $$
BEGIN
  IF public.is_master_admin() THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.admins
    WHERE lower(email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
      AND role IN ('admin', 'waiter')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ─────────────────────────────────────────────
-- 6. RLS ISOLAMENTO ABSOLUTO POR TENANT
-- ─────────────────────────────────────────────

-- TENANTS
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenants_master_all ON public.tenants;
CREATE POLICY tenants_master_all ON public.tenants
  FOR ALL TO authenticated
  USING (public.is_master_admin())
  WITH CHECK (public.is_master_admin());

DROP POLICY IF EXISTS tenants_owner_select ON public.tenants;
CREATE POLICY tenants_owner_select ON public.tenants
  FOR SELECT TO authenticated
  USING (id = public.current_tenant_id());

DROP POLICY IF EXISTS tenants_owner_update ON public.tenants;
CREATE POLICY tenants_owner_update ON public.tenants
  FOR UPDATE TO authenticated
  USING (public.is_admin() AND id = public.current_tenant_id())
  WITH CHECK (public.is_admin() AND id = public.current_tenant_id());

-- SUBSCRIPTIONS
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscriptions_master_all ON public.subscriptions;
CREATE POLICY subscriptions_master_all ON public.subscriptions
  FOR ALL TO authenticated
  USING (public.is_master_admin())
  WITH CHECK (public.is_master_admin());

DROP POLICY IF EXISTS subscriptions_read_own ON public.subscriptions;
CREATE POLICY subscriptions_read_own ON public.subscriptions
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR lower(email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
    OR tenant_id = public.current_tenant_id()
  );

-- ADMINS
DROP POLICY IF EXISTS admins_auth_all ON public.admins;
CREATE POLICY admins_auth_all ON public.admins
  FOR ALL TO authenticated
  USING (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  );

-- ORDERS
DROP POLICY IF EXISTS orders_auth_all ON public.orders;
CREATE POLICY orders_auth_all ON public.orders
  FOR ALL TO authenticated
  USING (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  );

DROP POLICY IF EXISTS orders_insert_anon ON public.orders;
CREATE POLICY orders_insert_anon ON public.orders
  FOR INSERT TO anon, authenticated
  WITH CHECK (tenant_id IS NOT NULL);

-- ORDER STATUS HISTORY
DROP POLICY IF EXISTS osh_auth_all ON public.order_status_history;
CREATE POLICY osh_auth_all ON public.order_status_history
  FOR ALL TO authenticated
  USING (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  );

-- CUSTOMERS
DROP POLICY IF EXISTS customers_insert_anon ON public.customers;
CREATE POLICY customers_insert_anon ON public.customers
  FOR INSERT TO anon, authenticated
  WITH CHECK (tenant_id IS NOT NULL);

DROP POLICY IF EXISTS customers_auth_all ON public.customers;
CREATE POLICY customers_auth_all ON public.customers
  FOR ALL TO authenticated
  USING (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  );

-- PROMOTIONS
DROP POLICY IF EXISTS promotions_read_anon ON public.promotions;
DROP POLICY IF EXISTS promotions_read_all ON public.promotions;
CREATE POLICY promotions_read_all ON public.promotions
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS promotions_auth_all ON public.promotions;
CREATE POLICY promotions_auth_all ON public.promotions
  FOR ALL TO authenticated
  USING (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  );

-- PRODUCT AVAILABILITY
DROP POLICY IF EXISTS product_availability_read_anon ON public.product_availability;
DROP POLICY IF EXISTS product_availability_read_all ON public.product_availability;
CREATE POLICY product_availability_read_all ON public.product_availability
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS product_availability_auth_all ON public.product_availability;
CREATE POLICY product_availability_auth_all ON public.product_availability
  FOR ALL TO authenticated
  USING (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  );

-- RESTAURANT SETTINGS
DROP POLICY IF EXISTS settings_read_all ON public.restaurant_settings;
DROP POLICY IF EXISTS settings_auth_all ON public.restaurant_settings;
CREATE POLICY settings_auth_all ON public.restaurant_settings
  FOR ALL TO authenticated
  USING (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.is_admin() AND tenant_id = public.current_tenant_id())
  );

-- COMANDAS / ITENS / HISTÓRICO ISOLADOS POR TENANT
DROP POLICY IF EXISTS comandas_staff_select ON public.comandas;
CREATE POLICY comandas_staff_select ON public.comandas
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR (
      tenant_id = public.current_tenant_id()
      AND (public.is_admin() OR (public.is_staff() AND status = 'open'))
    )
  );

DROP POLICY IF EXISTS comandas_admin_write ON public.comandas;
CREATE POLICY comandas_admin_write ON public.comandas
  FOR ALL TO authenticated
  USING (public.is_master_admin() OR (public.is_admin() AND tenant_id = public.current_tenant_id()))
  WITH CHECK (public.is_master_admin() OR (public.is_admin() AND tenant_id = public.current_tenant_id()));

DROP POLICY IF EXISTS comanda_items_staff_select ON public.comanda_items;
CREATE POLICY comanda_items_staff_select ON public.comanda_items
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR (
      tenant_id = public.current_tenant_id()
      AND (
        public.is_admin()
        OR (
          public.is_staff()
          AND EXISTS (
            SELECT 1 FROM public.comandas c
            WHERE c.id = comanda_id AND c.tenant_id = public.current_tenant_id() AND c.status = 'open'
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS comanda_items_admin_write ON public.comanda_items;
CREATE POLICY comanda_items_admin_write ON public.comanda_items
  FOR ALL TO authenticated
  USING (public.is_master_admin() OR (public.is_admin() AND tenant_id = public.current_tenant_id()))
  WITH CHECK (public.is_master_admin() OR (public.is_admin() AND tenant_id = public.current_tenant_id()));

DROP POLICY IF EXISTS comanda_history_staff_select ON public.comanda_history;
CREATE POLICY comanda_history_staff_select ON public.comanda_history
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR (
      tenant_id = public.current_tenant_id()
      AND (
        public.is_admin()
        OR (
          public.is_staff()
          AND EXISTS (
            SELECT 1 FROM public.comandas c
            WHERE c.id = comanda_id AND c.tenant_id = public.current_tenant_id() AND c.status = 'open'
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS comanda_history_admin_write ON public.comanda_history;
CREATE POLICY comanda_history_admin_write ON public.comanda_history
  FOR ALL TO authenticated
  USING (public.is_master_admin() OR (public.is_admin() AND tenant_id = public.current_tenant_id()))
  WITH CHECK (public.is_master_admin() OR (public.is_admin() AND tenant_id = public.current_tenant_id()));

-- ─────────────────────────────────────────────
-- 7. ATUALIZAÇÃO DAS RPCs DE COMANDAS COM ISOLAMENTO POR TENANT
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.open_comanda(
  p_label TEXT,
  p_notes TEXT DEFAULT ''
)
RETURNS public.comandas AS $$
DECLARE
  v_actor     TEXT;
  v_label     TEXT;
  v_tenant_id UUID;
  v_comanda   public.comandas;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autorizado.';
  END IF;

  v_tenant_id := public.current_tenant_id();
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante (tenant) não identificado para este usuário.';
  END IF;

  v_label := trim(COALESCE(p_label, ''));
  IF v_label = '' THEN
    RAISE EXCEPTION 'A identificação da comanda é obrigatória.';
  END IF;

  v_actor := COALESCE(NULLIF(auth.jwt() ->> 'email', ''), 'Equipe');

  INSERT INTO public.comandas (tenant_id, code, label, status, opened_by, notes)
  VALUES (v_tenant_id, '', v_label, 'open', v_actor, trim(COALESCE(p_notes, '')))
  RETURNING * INTO v_comanda;

  INSERT INTO public.comanda_history (tenant_id, comanda_id, action, details, actor_email)
  VALUES (v_tenant_id, v_comanda.id, 'opened', 'Comanda aberta: ' || v_label, v_actor);

  RETURN v_comanda;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.add_comanda_item(
  p_comanda_id     BIGINT,
  p_product_key    TEXT,
  p_product_name   TEXT,
  p_product_size   TEXT DEFAULT NULL,
  p_category       TEXT DEFAULT '',
  p_unit_price     NUMERIC DEFAULT 0,
  p_quantity       INTEGER DEFAULT 1,
  p_is_balcao_only BOOLEAN DEFAULT false,
  p_observation    TEXT DEFAULT ''
)
RETURNS public.comandas AS $$
DECLARE
  v_actor     TEXT;
  v_tenant_id UUID;
  v_comanda   public.comandas;
  v_existing  public.comanda_items;
  v_obs       TEXT;
  v_price     NUMERIC(10,2);
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autorizado.';
  END IF;

  v_tenant_id := public.current_tenant_id();
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantidade deve ser maior que zero.';
  END IF;

  v_price := ROUND(COALESCE(p_unit_price, 0), 2);
  IF v_price < 0 THEN
    RAISE EXCEPTION 'Preço inválido.';
  END IF;

  v_actor := COALESCE(NULLIF(auth.jwt() ->> 'email', ''), 'Equipe');
  v_obs := trim(COALESCE(p_observation, ''));

  SELECT * INTO v_comanda
  FROM public.comandas
  WHERE id = p_comanda_id AND tenant_id = v_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comanda não encontrada.';
  END IF;

  IF v_comanda.status <> 'open' THEN
    RAISE EXCEPTION 'Comanda fechada não pode receber novos lançamentos.';
  END IF;

  SELECT * INTO v_existing
  FROM public.comanda_items
  WHERE comanda_id = p_comanda_id
    AND tenant_id = v_tenant_id
    AND product_key = p_product_key
    AND unit_price = v_price
    AND observation = v_obs
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.comanda_items
    SET quantity = v_existing.quantity + p_quantity, updated_by = v_actor
    WHERE id = v_existing.id;

    INSERT INTO public.comanda_history (
      tenant_id, comanda_id, action, product_name, old_quantity, new_quantity, unit_price, details, actor_email
    ) VALUES (
      v_tenant_id, p_comanda_id, 'item_added', p_product_name, v_existing.quantity, v_existing.quantity + p_quantity,
      v_price, '+' || p_quantity || 'x ' || p_product_name || CASE WHEN v_obs <> '' THEN ' (' || v_obs || ')' ELSE '' END, v_actor
    );
  ELSE
    INSERT INTO public.comanda_items (
      tenant_id, comanda_id, product_key, product_name, product_size, category,
      unit_price, quantity, is_balcao_only, observation, added_by, updated_by
    ) VALUES (
      v_tenant_id, p_comanda_id, p_product_key, trim(p_product_name), NULLIF(trim(COALESCE(p_product_size, '')), ''),
      trim(COALESCE(p_category, '')), v_price, p_quantity, COALESCE(p_is_balcao_only, false),
      v_obs, v_actor, v_actor
    );

    INSERT INTO public.comanda_history (
      tenant_id, comanda_id, action, product_name, old_quantity, new_quantity, unit_price, details, actor_email
    ) VALUES (
      v_tenant_id, p_comanda_id, 'item_added', p_product_name, 0, p_quantity,
      v_price, '+' || p_quantity || 'x ' || p_product_name || CASE WHEN v_obs <> '' THEN ' (' || v_obs || ')' ELSE '' END, v_actor
    );
  END IF;

  SELECT * INTO v_comanda FROM public.comandas WHERE id = p_comanda_id;
  RETURN v_comanda;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.update_comanda_item_qty(
  p_item_id      BIGINT,
  p_new_quantity INTEGER
)
RETURNS public.comandas AS $$
DECLARE
  v_actor     TEXT;
  v_tenant_id UUID;
  v_item      public.comanda_items;
  v_comanda   public.comandas;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autorizado.';
  END IF;

  v_tenant_id := public.current_tenant_id();
  v_actor := COALESCE(NULLIF(auth.jwt() ->> 'email', ''), 'Equipe');

  SELECT * INTO v_item FROM public.comanda_items WHERE id = p_item_id AND tenant_id = v_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item da comanda não encontrado.';
  END IF;

  SELECT * INTO v_comanda
  FROM public.comandas
  WHERE id = v_item.comanda_id AND tenant_id = v_tenant_id
  FOR UPDATE;

  IF v_comanda.status <> 'open' THEN
    RAISE EXCEPTION 'Comanda fechada não pode ser alterada.';
  END IF;

  IF p_new_quantity IS NULL OR p_new_quantity <= 0 THEN
    DELETE FROM public.comanda_items WHERE id = p_item_id AND tenant_id = v_tenant_id;

    INSERT INTO public.comanda_history (
      tenant_id, comanda_id, action, product_name, old_quantity, new_quantity, unit_price, details, actor_email
    ) VALUES (
      v_tenant_id, v_comanda.id, 'item_removed', v_item.product_name, v_item.quantity, 0,
      v_item.unit_price, 'Removido ' || v_item.quantity || 'x ' || v_item.product_name, v_actor
    );
  ELSE
    UPDATE public.comanda_items
    SET quantity = p_new_quantity, updated_by = v_actor
    WHERE id = p_item_id AND tenant_id = v_tenant_id;

    IF v_item.quantity <> p_new_quantity THEN
      INSERT INTO public.comanda_history (
        tenant_id, comanda_id, action, product_name, old_quantity, new_quantity, unit_price, details, actor_email
      ) VALUES (
        v_tenant_id, v_comanda.id, 'item_updated', v_item.product_name, v_item.quantity, p_new_quantity,
        v_item.unit_price, 'Qtd alterada: ' || v_item.product_name || ' (' || v_item.quantity || ' → ' || p_new_quantity || ')', v_actor
      );
    END IF;
  END IF;

  SELECT * INTO v_comanda FROM public.comandas WHERE id = v_comanda.id;
  RETURN v_comanda;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.update_comanda_notes(
  p_comanda_id BIGINT,
  p_notes      TEXT DEFAULT ''
)
RETURNS public.comandas AS $$
DECLARE
  v_actor     TEXT;
  v_tenant_id UUID;
  v_comanda   public.comandas;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autorizado.';
  END IF;

  v_tenant_id := public.current_tenant_id();
  v_actor := COALESCE(NULLIF(auth.jwt() ->> 'email', ''), 'Equipe');

  SELECT * INTO v_comanda FROM public.comandas WHERE id = p_comanda_id AND tenant_id = v_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comanda não encontrada.';
  END IF;
  IF v_comanda.status <> 'open' THEN
    RAISE EXCEPTION 'Comanda fechada não pode ser alterada.';
  END IF;

  UPDATE public.comandas
  SET notes = trim(COALESCE(p_notes, '')), updated_at = NOW()
  WHERE id = p_comanda_id AND tenant_id = v_tenant_id
  RETURNING * INTO v_comanda;

  INSERT INTO public.comanda_history (tenant_id, comanda_id, action, details, actor_email)
  VALUES (v_tenant_id, p_comanda_id, 'notes_updated', 'Observação da comanda atualizada', v_actor);

  RETURN v_comanda;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.delete_empty_comanda(p_comanda_id BIGINT)
RETURNS BOOLEAN AS $$
DECLARE
  v_tenant_id UUID;
  v_comanda   public.comandas;
  v_count     INTEGER;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autorizado.';
  END IF;

  v_tenant_id := public.current_tenant_id();

  SELECT * INTO v_comanda FROM public.comandas WHERE id = p_comanda_id AND tenant_id = v_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_comanda.status <> 'open' THEN
    RAISE EXCEPTION 'Não é possível excluir uma comanda já fechada.';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_count FROM public.comanda_items WHERE comanda_id = p_comanda_id;
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Remova os itens da comanda antes de cancelá-la.';
  END IF;

  DELETE FROM public.comandas WHERE id = p_comanda_id AND tenant_id = v_tenant_id;
  RETURN true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.close_comanda(
  p_comanda_id     BIGINT,
  p_payment_method TEXT DEFAULT 'PIX',
  p_change_for     NUMERIC DEFAULT NULL,
  p_notes          TEXT DEFAULT '',
  p_close_token    TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_actor      TEXT;
  v_tenant_id  UUID;
  v_comanda    public.comandas;
  v_order      public.orders;
  v_items_json JSONB;
  v_total      NUMERIC(10,2);
  v_items_cnt  INTEGER;
  v_payment    TEXT;
  v_notes      TEXT;
  v_token      TEXT;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autorizado.';
  END IF;

  v_tenant_id := public.current_tenant_id();
  v_actor := COALESCE(NULLIF(auth.jwt() ->> 'email', ''), 'Equipe');
  v_token := NULLIF(trim(COALESCE(p_close_token, '')), '');

  IF v_token IS NOT NULL THEN
    SELECT * INTO v_comanda FROM public.comandas WHERE close_token = v_token AND tenant_id = v_tenant_id;
    IF FOUND AND v_comanda.status = 'closed' AND v_comanda.order_id IS NOT NULL THEN
      SELECT * INTO v_order FROM public.orders WHERE id = v_comanda.order_id;
      RETURN jsonb_build_object(
        'comanda', to_jsonb(v_comanda),
        'order', to_jsonb(v_order),
        'already_closed', true
      );
    END IF;
  END IF;

  SELECT * INTO v_comanda
  FROM public.comandas
  WHERE id = p_comanda_id AND tenant_id = v_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comanda não encontrada.';
  END IF;

  IF v_comanda.status <> 'open' THEN
    RAISE EXCEPTION 'Esta comanda já foi fechada.';
  END IF;

  SELECT
    COALESCE(SUM(quantity), 0)::INTEGER,
    COALESCE(ROUND(SUM(subtotal), 2), 0),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'name', product_name,
          'size', product_size,
          'quantity', quantity,
          'price', unit_price,
          'extras', '[]'::jsonb,
          'observation', CASE
            WHEN observation <> '' THEN observation
            WHEN is_balcao_only THEN 'Item de balcão'
            ELSE NULL
          END
        )
        ORDER BY created_at ASC, id ASC
      ),
      '[]'::jsonb
    )
  INTO v_items_cnt, v_total, v_items_json
  FROM public.comanda_items
  WHERE comanda_id = p_comanda_id;

  IF v_items_cnt <= 0 THEN
    RAISE EXCEPTION 'Não é possível fechar uma comanda sem produtos lançados.';
  END IF;

  v_payment := COALESCE(NULLIF(trim(p_payment_method), ''), 'PIX');
  v_notes := trim(CONCAT_WS(' - ',
    '[COMANDA ' || v_comanda.code || ']',
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    CASE WHEN NULLIF(trim(COALESCE(p_notes, '')), '') IS NULL THEN NULLIF(trim(v_comanda.notes), '') ELSE NULL END
  ));

  INSERT INTO public.orders (
    tenant_id, customer_name, customer_phone, street, number, district,
    items, total, payment_method, change_for, status, notes
  ) VALUES (
    v_tenant_id, v_comanda.label, '', 'Consumo no Balcão', v_comanda.code, 'Presencial',
    v_items_json, v_total, v_payment, p_change_for, 'delivered', v_notes
  )
  RETURNING * INTO v_order;

  UPDATE public.comandas
  SET
    status         = 'closed',
    closed_by      = v_actor,
    closed_at      = NOW(),
    payment_method = v_payment,
    change_for     = p_change_for,
    notes          = COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), v_comanda.notes),
    order_id       = v_order.id,
    close_token    = v_token,
    items_count    = v_items_cnt,
    total_amount   = v_total,
    updated_at     = NOW()
  WHERE id = p_comanda_id
  RETURNING * INTO v_comanda;

  INSERT INTO public.comanda_history (
    tenant_id, comanda_id, action, details, actor_email
  ) VALUES (
    v_tenant_id, p_comanda_id, 'closed',
    'Conta fechada (' || v_payment || ') • Venda #' || v_order.id || ' • Total R$ ' || TO_CHAR(v_total, 'FM9999990.00'),
    v_actor
  );

  RETURN jsonb_build_object(
    'comanda', to_jsonb(v_comanda),
    'order', to_jsonb(v_order),
    'already_closed', false
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ─────────────────────────────────────────────
-- 8. RPC PÚBLICA DO CARDÁPIO POR SLUG + VALIDAÇÃO DE ASSINATURA
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_public_tenant_by_slug(p_slug TEXT DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_tenant     public.tenants;
  v_sub        public.subscriptions;
  v_valid      BOOLEAN := false;
  v_clean_slug TEXT;
BEGIN
  v_clean_slug := lower(trim(COALESCE(p_slug, '')));

  IF v_clean_slug = '' THEN
    SELECT * INTO v_tenant
    FROM public.tenants
    ORDER BY (slug = 'tapiocas-bt') DESC, created_at ASC
    LIMIT 1;
  ELSE
    SELECT * INTO v_tenant
    FROM public.tenants
    WHERE lower(slug) = v_clean_slug
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT * INTO v_sub
  FROM public.subscriptions s
  WHERE s.tenant_id = v_tenant.id
     OR lower(s.email) = lower(v_tenant.owner_email)
  ORDER BY s.updated_at DESC
  LIMIT 1;

  IF FOUND THEN
    IF v_sub.status = 'active' AND (v_sub.subscription_expires_at IS NULL OR v_sub.subscription_expires_at > NOW()) THEN
      v_valid := true;
    ELSIF v_sub.status = 'trial' AND v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at > NOW() THEN
      v_valid := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'subscription_valid', v_valid,
    'tenant', jsonb_build_object(
      'id', v_tenant.id,
      'slug', v_tenant.slug,
      'name', v_tenant.name,
      'logo_url', v_tenant.logo_url,
      'phone', v_tenant.phone,
      'whatsapp_number', v_tenant.whatsapp_number,
      'address_street', v_tenant.address_street,
      'address_city_state', v_tenant.address_city_state,
      'cep', v_tenant.cep,
      'maps_url', v_tenant.maps_url,
      'theme_data', CASE WHEN v_valid THEN v_tenant.theme_data ELSE '{}'::jsonb END,
      'menu_catalog', CASE WHEN v_valid THEN v_tenant.menu_catalog ELSE '{"categories":[],"products":[]}'::jsonb END,
      'delivery_settings', CASE WHEN v_valid THEN v_tenant.delivery_settings ELSE '{}'::jsonb END,
      'store_status', CASE WHEN v_valid THEN v_tenant.store_status ELSE '{"mode":"manual","manualOpen":false}'::jsonb END,
      'product_availability', CASE WHEN v_valid THEN v_tenant.product_availability ELSE '{"categories":{},"products":{}}'::jsonb END
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_public_tenant_by_slug(TEXT) TO anon, authenticated;

-- Realtime na tabela tenants para atualização instantânea de cardápio, status e aparência por tenant
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_publication p ON p.oid = pr.prpubid
    WHERE p.pubname = 'supabase_realtime' AND n.nspname = 'public' AND c.relname = 'tenants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tenants;
  END IF;
END $$;

-- Permissões de API para os novos objetos
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT SELECT, UPDATE ON public.tenants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenants, public.subscriptions TO service_role;
