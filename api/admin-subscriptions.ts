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
  action?: "grant_trial" | "activate" | "revoke" | "update_price" | "create_tenant";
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
