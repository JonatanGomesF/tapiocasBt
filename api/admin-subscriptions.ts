import {
  DEFAULT_MONTHLY_PRICE_BRL,
  isMasterAdminEmail,
  normalizeSlug,
  parseJsonBody,
  requireAuthenticatedUser,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/supabaseAdmin.js";

type SubscriptionRow = {
  user_id: string;
  email: string;
  tenant_id?: string | null;
  status: "trial" | "active" | "expired";
  trial_ends_at: string | null;
  paid_at: string | null;
  subscription_expires_at?: string | null;
  amount_paid: number | null;
  monthly_price?: number | null;
  updated_at?: string;
};

type TenantRow = {
  id: string;
  slug: string;
  name: string;
  owner_email: string;
  logo_url: string;
  monthly_price: number;
  phone: string;
  whatsapp_number: string;
  created_at: string;
};

type ActionPayload = {
  action?:
    | "grant_trial"
    | "activate"
    | "revoke"
    | "update_price"
    | "create_tenant"
    | "live_activity";
  email?: string;
  days?: number;
  monthlyPrice?: number;
  tenantId?: string;
  name?: string;
  slug?: string;
  logoUrl?: string;
  password?: string;
  phone?: string;
  whatsappNumber?: string;
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const { supabaseAdmin, user } = await requireAuthenticatedUser(req);

    if (!isMasterAdminEmail(user.email)) {
      return res.status(403).json({
        error: "Acesso restrito ao administrador Master da plataforma.",
      });
    }

    if (req.method === "GET") {
      const [tenantsRes, subsRes, authUsersRes] = await Promise.all([
        supabaseAdmin
          .from("tenants")
          .select("id, slug, name, owner_email, logo_url, monthly_price, phone, whatsapp_number, created_at")
          .order("created_at", { ascending: false }),
        supabaseAdmin.from("subscriptions").select("*"),
        supabaseAdmin.auth.admin.listUsers({ perPage: 1000 }),
      ]);

      if (tenantsRes.error) {
        return res.status(500).json({ error: tenantsRes.error.message });
      }

      const tenants = (tenantsRes.data || []) as TenantRow[];
      const subs = (subsRes.data || []) as SubscriptionRow[];
      const authUsers = authUsersRes.data?.users || [];

      const subsByUserId = new Map(subs.map((s) => [s.user_id, s]));
      const subsByEmail = new Map(subs.map((s) => [(s.email || "").trim().toLowerCase(), s]));
      const subsByTenantId = new Map(
        subs.filter((s) => s.tenant_id).map((s) => [String(s.tenant_id), s])
      );
      const authByEmail = new Map(
        authUsers.map((u) => [(u.email || "").trim().toLowerCase(), u])
      );

      const tenantEmails = new Set<string>();

      const tenantRecords = tenants
        .filter((t) => !isMasterAdminEmail(t.owner_email))
        .map((t) => {
          const cleanEmail = (t.owner_email || "").trim().toLowerCase();
          tenantEmails.add(cleanEmail);
          const authUser = authByEmail.get(cleanEmail);
          const sub =
            subsByTenantId.get(t.id) ||
            (authUser ? subsByUserId.get(authUser.id) : undefined) ||
            subsByEmail.get(cleanEmail);

          const price = Number(t.monthly_price ?? sub?.monthly_price ?? DEFAULT_MONTHLY_PRICE_BRL);

          return {
            user_id: authUser?.id || sub?.user_id || t.id,
            tenant_id: t.id,
            slug: t.slug,
            name: t.name,
            logo_url: t.logo_url || "",
            email: cleanEmail,
            display_name: t.name,
            created_at: t.created_at || authUser?.created_at || new Date().toISOString(),
            is_admin: false,
            has_auth: Boolean(authUser),
            status: sub?.status || "expired",
            trial_ends_at: sub?.trial_ends_at || null,
            paid_at: sub?.paid_at || null,
            subscription_expires_at: sub?.subscription_expires_at || null,
            amount_paid: sub?.amount_paid ?? null,
            monthly_price: Number.isFinite(price) && price > 0 ? price : DEFAULT_MONTHLY_PRICE_BRL,
          };
        });

      // Usuários do Auth que ainda não possuem registro em public.tenants (exceto Master)
      const orphanAuthRecords = authUsers
        .filter((u) => {
          const em = (u.email || "").trim().toLowerCase();
          return em && !isMasterAdminEmail(em) && !tenantEmails.has(em);
        })
        .map((u) => {
          const cleanEmail = (u.email || "").trim().toLowerCase();
          const sub = subsByUserId.get(u.id) || subsByEmail.get(cleanEmail);
          const price = Number(sub?.monthly_price ?? DEFAULT_MONTHLY_PRICE_BRL);
          return {
            user_id: u.id,
            tenant_id: sub?.tenant_id || null,
            slug: null,
            name: (u.user_metadata?.full_name as string) || cleanEmail.split("@")[0],
            logo_url: "",
            email: cleanEmail,
            display_name: (u.user_metadata?.full_name as string) || "Restaurante",
            created_at: u.created_at,
            is_admin: false,
            has_auth: true,
            status: sub?.status || "expired",
            trial_ends_at: sub?.trial_ends_at || null,
            paid_at: sub?.paid_at || null,
            subscription_expires_at: sub?.subscription_expires_at || null,
            amount_paid: sub?.amount_paid ?? null,
            monthly_price: Number.isFinite(price) && price > 0 ? price : DEFAULT_MONTHLY_PRICE_BRL,
          };
        });

      return res.status(200).json({ users: [...tenantRecords, ...orphanAuthRecords] });
    }

    if (req.method === "POST") {
      const body = parseJsonBody<ActionPayload>(req);
      const action = body.action;

      if (!action) {
        return res.status(400).json({ error: "Ação não informada." });
      }

      if (action === "live_activity") {
        let tid = (body.tenantId || "").trim();
        const emailLookup = (body.email || "").trim().toLowerCase();

        const tenantQuery = tid
          ? supabaseAdmin
              .from("tenants")
              .select(
                "id, slug, name, owner_email, updated_at, menu_catalog, store_status, delivery_settings, product_availability"
              )
              .eq("id", tid)
              .maybeSingle()
          : supabaseAdmin
              .from("tenants")
              .select(
                "id, slug, name, owner_email, updated_at, menu_catalog, store_status, delivery_settings, product_availability"
              )
              .ilike("owner_email", emailLookup)
              .maybeSingle();

        const { data: tenantData, error: tErr } = await tenantQuery;
        if (tErr || !tenantData) {
          return res.status(404).json({ error: tErr?.message || "Restaurante não encontrado." });
        }
        tid = String(tenantData.id);

        const [ordersRes, oshRes, comandaHistRes, promoRes, custListRes, custCountRes] =
          await Promise.all([
            supabaseAdmin
              .from("orders")
              .select("id, customer_name, total, status, payment_method, created_at, updated_at")
              .eq("tenant_id", tid)
              .order("created_at", { ascending: false })
              .limit(25),
            supabaseAdmin
              .from("order_status_history")
              .select("id, order_id, old_status, new_status, changed_at")
              .eq("tenant_id", tid)
              .order("changed_at", { ascending: false })
              .limit(20),
            supabaseAdmin
              .from("comanda_history")
              .select("id, comanda_id, action, product_name, details, actor_email, created_at")
              .eq("tenant_id", tid)
              .order("created_at", { ascending: false })
              .limit(20),
            supabaseAdmin
              .from("promotions")
              .select("id, title, discount, active, created_at")
              .eq("tenant_id", tid)
              .order("created_at", { ascending: false })
              .limit(15),
            supabaseAdmin
              .from("customers")
              .select("id, name, phone, orders_count, total_spent, created_at")
              .eq("tenant_id", tid)
              .order("created_at", { ascending: false })
              .limit(15),
            supabaseAdmin
              .from("customers")
              .select("id", { count: "exact", head: true })
              .eq("tenant_id", tid),
          ]);

        const catalog = (tenantData.menu_catalog || { categories: [], products: [] }) as {
          categories?: Array<{ id?: string; name?: string }>;
          products?: Array<{
            id?: number;
            name?: string;
            price?: number;
            categoryId?: string;
            available?: boolean;
          }>;
        };
        const categories = Array.isArray(catalog.categories) ? catalog.categories : [];
        const products = Array.isArray(catalog.products) ? catalog.products : [];
        const storeStatus = (tenantData.store_status || { mode: "manual", manualOpen: true }) as {
          mode?: string;
          manualOpen?: boolean;
          updatedAt?: string;
        };

        const orders = (ordersRes.data || []) as Array<{
          id: number;
          customer_name: string;
          total: number;
          status: string;
          payment_method: string;
          created_at: string;
          updated_at?: string;
        }>;

        const todayPrefix = new Date().toLocaleDateString("en-CA", {
          timeZone: "America/Sao_Paulo",
        });
        const ordersTodayCount = orders.filter((o) => {
          const d = new Date(o.created_at).toLocaleDateString("en-CA", {
            timeZone: "America/Sao_Paulo",
          });
          return d === todayPrefix;
        }).length;

        const statusLabels: Record<string, string> = {
          pending: "Pendente",
          preparing: "Em Preparo",
          delivery: "Saiu p/ Entrega",
          delivered: "Entregue",
          cancelled: "Cancelado",
        };

        const events: Array<{
          id: string;
          kind: string;
          title: string;
          detail: string;
          timestamp: string;
          actor?: string;
          amount?: number | null;
        }> = [];

        orders.forEach((o) => {
          events.push({
            id: `order-${o.id}`,
            kind: "order",
            title: `Pedido #${o.id} • ${o.customer_name || "Cliente"}`,
            detail: `${statusLabels[o.status] || o.status} • ${o.payment_method || "PIX"}`,
            timestamp: o.created_at,
            amount: Number(o.total || 0),
          });
        });

        ((oshRes.data || []) as Array<{
          id: number;
          order_id: number;
          old_status: string | null;
          new_status: string;
          changed_at: string;
        }>).forEach((h) => {
          events.push({
            id: `osh-${h.id}`,
            kind: "order_status",
            title: `Pedido #${h.order_id}: ${statusLabels[h.old_status || ""] || h.old_status || "Início"} → ${statusLabels[h.new_status] || h.new_status}`,
            detail: "Alteração de status no painel",
            timestamp: h.changed_at,
          });
        });

        ((comandaHistRes.data || []) as Array<{
          id: number;
          comanda_id: number;
          action: string;
          product_name: string | null;
          details: string;
          actor_email: string;
          created_at: string;
        }>).forEach((ch) => {
          events.push({
            id: `cmd-${ch.id}`,
            kind: "comanda",
            title: ch.details || `Comanda #${ch.comanda_id} (${ch.action})`,
            detail: ch.actor_email ? `Por ${ch.actor_email}` : "Balcão / Garçom",
            timestamp: ch.created_at,
            actor: ch.actor_email,
          });
        });

        ((promoRes.data || []) as Array<{
          id: number;
          title: string;
          discount: number;
          active: boolean;
          created_at: string;
        }>).forEach((p) => {
          events.push({
            id: `promo-${p.id}`,
            kind: "promotion",
            title: `Promoção: ${p.title}`,
            detail: `${p.active ? "Ativa" : "Pausada"} • Desconto R$ ${Number(p.discount || 0).toFixed(2)}`,
            timestamp: p.created_at,
            amount: Number(p.discount || 0),
          });
        });

        ((custListRes.data || []) as Array<{
          id: number;
          name: string;
          phone: string;
          created_at: string;
        }>).forEach((c) => {
          events.push({
            id: `cust-${c.id}`,
            kind: "customer",
            title: `Cliente cadastrado: ${c.name}`,
            detail: c.phone || "Sem telefone",
            timestamp: c.created_at,
          });
        });

        if (storeStatus.updatedAt) {
          events.push({
            id: `status-${storeStatus.updatedAt}`,
            kind: "store_status",
            title:
              storeStatus.mode === "auto"
                ? "Horários automáticos atualizados"
                : storeStatus.manualOpen !== false
                ? "Loja aberta manualmente no painel"
                : "Loja fechada manualmente no painel",
            detail: "Alterado em Configurações / Horários",
            timestamp: storeStatus.updatedAt,
          });
        }

        if (tenantData.updated_at) {
          events.push({
            id: `tenant-upd-${tenantData.updated_at}`,
            kind: "menu",
            title: "Última atualização de loja / cardápio",
            detail: `${categories.length} categorias • ${products.length} itens cadastrados`,
            timestamp: String(tenantData.updated_at),
          });
        }

        events.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

        return res.status(200).json({
          summary: {
            isOpen: storeStatus.manualOpen !== false,
            storeStatusMode: storeStatus.mode || "manual",
            categoriesCount: categories.length,
            productsCount: products.length,
            ordersCount: orders.length,
            ordersTodayCount,
            customersCount: custCountRes.count ?? (custListRes.data || []).length,
            tenantUpdatedAt: String(tenantData.updated_at || ""),
          },
          catalogSnapshot: {
            categories: categories.map((c) => ({
              id: String(c.id || ""),
              name: String(c.name || ""),
            })),
            products: products.map((p) => ({
              id: Number(p.id || 0),
              name: String(p.name || ""),
              price: Number(p.price || 0),
              categoryId: String(p.categoryId || ""),
              available: p.available !== false,
            })),
          },
          events: events.slice(0, 60),
        });
      }

      if (action === "create_tenant") {
        const name = (body.name || "").trim();
        const email = (body.email || "").trim().toLowerCase();
        const slug = normalizeSlug(body.slug || name);
        const logoUrl = (body.logoUrl || "").trim();
        const monthlyPriceRaw = Number(body.monthlyPrice ?? DEFAULT_MONTHLY_PRICE_BRL);
        const monthlyPrice =
          Number.isFinite(monthlyPriceRaw) && monthlyPriceRaw > 0
            ? Number(monthlyPriceRaw.toFixed(2))
            : DEFAULT_MONTHLY_PRICE_BRL;
        const trialDays = Math.max(0, Math.min(365, Number(body.days ?? 3) || 0));
        const password = (body.password || "").trim();

        if (!name || !email || !slug) {
          return res.status(400).json({
            error: "Informe Nome do Restaurante, Slug e E-mail de acesso.",
          });
        }
        if (isMasterAdminEmail(email)) {
          return res.status(400).json({
            error: "O e-mail Master não pode ser usado como restaurante.",
          });
        }

        // 1. Verifica/cria usuário no Supabase Auth
        const { data: authList } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
        let targetUser = (authList?.users || []).find(
          (u) => (u.email || "").trim().toLowerCase() === email
        );

        if (!targetUser) {
          if (password.length < 6) {
            return res.status(400).json({
              error: "Informe uma senha inicial de pelo menos 6 caracteres para o novo usuário.",
            });
          }
          const createdAuth = await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name: name },
          });
          if (createdAuth.error || !createdAuth.data?.user) {
            return res.status(400).json({
              error: createdAuth.error?.message || "Não foi possível criar usuário no Auth.",
            });
          }
          targetUser = createdAuth.data.user;
        }
        if (!targetUser) {
          return res.status(400).json({ error: "Não foi possível resolver o usuário no Auth." });
        }

        // 2. Verifica se já existe registro em tenants para esse e-mail ou slug
        const { data: existingByEmail } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .ilike("owner_email", email)
          .maybeSingle();

        const { data: existingBySlug } = await supabaseAdmin
          .from("tenants")
          .select("id, owner_email")
          .ilike("slug", slug)
          .maybeSingle();

        if (
          existingBySlug &&
          (!existingByEmail || existingBySlug.id !== existingByEmail.id)
        ) {
          return res.status(400).json({
            error: `O slug "/${slug}" já está em uso por outro restaurante.`,
          });
        }

        let createdTenant = existingByEmail;

        if (existingByEmail) {
          const patch: Record<string, unknown> = {
            name,
            monthly_price: monthlyPrice,
            updated_at: new Date().toISOString(),
          };
          if (logoUrl) patch.logo_url = logoUrl;
          if ((body.phone || "").trim()) patch.phone = (body.phone || "").trim();
          if ((body.whatsappNumber || "").replace(/\D/g, "")) {
            patch.whatsapp_number = (body.whatsappNumber || "").replace(/\D/g, "");
          }

          const { data: updatedTenant, error: updErr } = await supabaseAdmin
            .from("tenants")
            .update(patch)
            .eq("id", existingByEmail.id)
            .select()
            .single();

          if (updErr || !updatedTenant) {
            return res.status(400).json({
              error: updErr?.message || "Erro ao vincular restaurante existente.",
            });
          }
          createdTenant = updatedTenant;
        } else {
          const cleanTheme = {
            primaryColor: "#FF7A00",
            primaryHover: "#E85D04",
            bgColor: "#FFFFFF",
            darkBgColor: "#0B192C",
            titleColor: "#0C2340",
            subtitleColor: "#FF7A00",
            bodyTextColor: "#334155",
            lightTextColor: "#FFFFFF",
            fontFamily: "'Montserrat', sans-serif",
            logoUrl,
            heroTitle: name,
            heroBadge: "SABOR • QUALIDADE • BOM ATENDIMENTO",
            heroTagline: `Bem-vindo ao ${name}!\nFaça seu pedido online com praticidade e rapidez.`,
            heroButtonText: "Ver Cardápio",
            heroButtonWhatsappText: "Pedir no WhatsApp",
            contactTitle: "CONTATO & ATENDIMENTO",
            contactSubtitle: `${name} • Delivery & Retirada`,
            contactPhone: (body.phone || "").trim() || "(00) 00000-0000",
            whatsappNumber: (body.whatsappNumber || "").replace(/\D/g, ""),
            footerCopy: `© ${new Date().getFullYear()} ${name.toUpperCase()}. TODOS OS DIREITOS RESERVADOS.`,
          };

          const { data: insertedTenant, error: tenantErr } = await supabaseAdmin
            .from("tenants")
            .insert({
              slug,
              name,
              owner_email: email,
              logo_url: logoUrl,
              monthly_price: monthlyPrice,
              phone: (body.phone || "").trim(),
              whatsapp_number: (body.whatsappNumber || "").replace(/\D/g, ""),
              theme_data: cleanTheme,
              menu_catalog: { categories: [], products: [] },
              store_status: { mode: "manual", manualOpen: true },
            })
            .select()
            .single();

          if (tenantErr || !insertedTenant) {
            return res.status(400).json({
              error: tenantErr?.message || "Erro ao cadastrar restaurante (verifique se slug ou e-mail já existem).",
            });
          }
          createdTenant = insertedTenant;
        }

        // 3. Vincula na tabela public.admins
        await supabaseAdmin.from("admins").upsert(
          {
            email,
            role: "admin",
            display_name: name,
            tenant_id: createdTenant.id,
            owner_email: email,
          },
          { onConflict: "email" }
        );

        // 4. Cria a assinatura inicial com monthly_price individual
        const trialEndsAt =
          trialDays > 0
            ? new Date(Date.now() + trialDays * 86400_000).toISOString()
            : null;

        await supabaseAdmin.from("subscriptions").upsert(
          {
            user_id: targetUser.id,
            email,
            tenant_id: createdTenant.id,
            status: trialDays > 0 ? "trial" : "expired",
            trial_ends_at: trialEndsAt,
            monthly_price: monthlyPrice,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );

        return res.status(200).json({ ok: true, tenant: createdTenant });
      }

      // Ações por e-mail / tenant_id (update_price, grant_trial, activate, revoke)
      const cleanEmail = (body.email || "").trim().toLowerCase();
      if (!cleanEmail) {
        return res.status(400).json({ error: "E-mail do restaurante não informado." });
      }
      if (isMasterAdminEmail(cleanEmail)) {
        return res.status(400).json({ error: "Operação inválida para o usuário Master." });
      }

      const [tenantRes, authList] = await Promise.all([
        supabaseAdmin
          .from("tenants")
          .select("id, monthly_price, name")
          .ilike("owner_email", cleanEmail)
          .maybeSingle(),
        supabaseAdmin.auth.admin.listUsers({ perPage: 1000 }),
      ]);

      const tenantRow = tenantRes.data as { id: string; monthly_price: number; name: string } | null;
      const targetAuthUser = (authList.data?.users || []).find(
        (u) => (u.email || "").trim().toLowerCase() === cleanEmail
      );

      if (action === "update_price") {
        const nextPrice = Number(body.monthlyPrice);
        if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
          return res.status(400).json({ error: "Informe um valor mensal válido maior que zero." });
        }
        const rounded = Number(nextPrice.toFixed(2));

        if (tenantRow?.id || body.tenantId) {
          const tid = body.tenantId || tenantRow?.id;
          await supabaseAdmin
            .from("tenants")
            .update({ monthly_price: rounded, updated_at: new Date().toISOString() })
            .eq("id", tid);
        }

        if (targetAuthUser) {
          await supabaseAdmin.from("subscriptions").upsert(
            {
              user_id: targetAuthUser.id,
              email: cleanEmail,
              tenant_id: tenantRow?.id || body.tenantId || null,
              monthly_price: rounded,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          );
        } else if (tenantRow?.id) {
          await supabaseAdmin
            .from("subscriptions")
            .update({ monthly_price: rounded, updated_at: new Date().toISOString() })
            .eq("tenant_id", tenantRow.id);
        }

        return res.status(200).json({ ok: true, monthlyPrice: rounded });
      }

      if (!targetAuthUser) {
        return res.status(404).json({
          error: `Usuário ${cleanEmail} ainda não tem login/senha no Supabase Auth. Clique em "Criar Login / Senha" no card da loja (ou em "Gerar Novo Restaurante" com este e-mail) para definir uma senha e liberar o acesso.`,
        });
      }

      const currentPrice = Number(tenantRow?.monthly_price ?? DEFAULT_MONTHLY_PRICE_BRL) || DEFAULT_MONTHLY_PRICE_BRL;
      const nowIso = new Date().toISOString();

      if (action === "grant_trial") {
        const days = Math.max(1, Math.min(365, Number(body.days ?? 3) || 3));
        const trialEnds = new Date(Date.now() + days * 86400_000).toISOString();
        const { error: subErr } = await supabaseAdmin.from("subscriptions").upsert(
          {
            user_id: targetAuthUser.id,
            email: cleanEmail,
            tenant_id: tenantRow?.id || null,
            status: "trial",
            trial_ends_at: trialEnds,
            monthly_price: currentPrice,
            updated_at: nowIso,
          },
          { onConflict: "user_id" }
        );
        if (subErr) return res.status(500).json({ error: subErr.message });
        return res.status(200).json({ ok: true, status: "trial", trialEndsAt: trialEnds });
      }

      if (action === "activate") {
        const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString();
        const { error: subErr } = await supabaseAdmin.from("subscriptions").upsert(
          {
            user_id: targetAuthUser.id,
            email: cleanEmail,
            tenant_id: tenantRow?.id || null,
            status: "active",
            paid_at: nowIso,
            subscription_expires_at: expiresAt,
            amount_paid: currentPrice,
            monthly_price: currentPrice,
            updated_at: nowIso,
          },
          { onConflict: "user_id" }
        );
        if (subErr) return res.status(500).json({ error: subErr.message });
        return res.status(200).json({ ok: true, status: "active" });
      }

      if (action === "revoke") {
        const { error: subErr } = await supabaseAdmin.from("subscriptions").upsert(
          {
            user_id: targetAuthUser.id,
            email: cleanEmail,
            tenant_id: tenantRow?.id || null,
            status: "expired",
            trial_ends_at: null,
            subscription_expires_at: null,
            mp_payment_id: null,
            mp_qr_code: null,
            mp_qr_code_base64: null,
            monthly_price: currentPrice,
            updated_at: nowIso,
          },
          { onConflict: "user_id" }
        );
        if (subErr) return res.status(500).json({ error: subErr.message });
        return res.status(200).json({ ok: true, status: "expired" });
      }

      return res.status(400).json({ error: `Ação desconhecida: ${action}` });
    }

    return res.status(405).json({ error: "Método não suportado." });
  } catch (err) {
    const statusCode =
      err && typeof err === "object" && "statusCode" in err
        ? Number((err as { statusCode: number }).statusCode)
        : 500;
    return res.status(statusCode || 500).json({
      error: err instanceof Error ? err.message : "Erro interno no servidor.",
    });
  }
}
