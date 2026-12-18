export type StaffRouteInfo = {
  isStaff: boolean;
  kind: "master" | "admin" | "garcom" | null;
  slug: string | null;
  prefix: string;
  adminBase: string;
  loginPath: string;
  garcomPath: string;
};

/**
 * Analisa se o pathname pertence às rotas administrativas/garçom,
 * tanto na raiz (`/admin`, `/garcom`, `/master`) quanto com prefixo
 * do restaurante (`/:slug/admin`, `/r/:slug/admin`, `/:slug/garcom`).
 */
export function parseStaffRoute(pathname: string): StaffRouteInfo {
  const clean = pathname || "/";

  if (clean === "/master" || clean.startsWith("/master/")) {
    return {
      isStaff: true,
      kind: "master",
      slug: null,
      prefix: "",
      adminBase: "/admin",
      loginPath: "/admin/login",
      garcomPath: "/garcom",
    };
  }

  if (clean === "/admin" || clean.startsWith("/admin/")) {
    return {
      isStaff: true,
      kind: "admin",
      slug: null,
      prefix: "",
      adminBase: "/admin",
      loginPath: "/admin/login",
      garcomPath: "/garcom",
    };
  }

  if (clean === "/garcom" || clean.startsWith("/garcom/")) {
    return {
      isStaff: true,
      kind: "garcom",
      slug: null,
      prefix: "",
      adminBase: "/admin",
      loginPath: "/garcom/login",
      garcomPath: "/garcom",
    };
  }

  const rMatch = /^\/r\/([^/]+)\/(admin|garcom)(?:\/.*)?$/i.exec(clean);
  if (rMatch?.[1] && rMatch[2]) {
    const slug = rMatch[1].trim().toLowerCase();
    const kind = rMatch[2].toLowerCase() as "admin" | "garcom";
    const prefix = `/r/${slug}`;
    return {
      isStaff: true,
      kind,
      slug,
      prefix,
      adminBase: `${prefix}/admin`,
      loginPath: `${prefix}/${kind}/login`,
      garcomPath: `${prefix}/garcom`,
    };
  }

  const slugMatch = /^\/([^/]+)\/(admin|garcom)(?:\/.*)?$/i.exec(clean);
  if (slugMatch?.[1] && slugMatch[2]) {
    const slug = slugMatch[1].trim().toLowerCase();
    const kind = slugMatch[2].toLowerCase() as "admin" | "garcom";
    const prefix = `/${slug}`;
    return {
      isStaff: true,
      kind,
      slug,
      prefix,
      adminBase: `${prefix}/admin`,
      loginPath: `${prefix}/${kind}/login`,
      garcomPath: `${prefix}/garcom`,
    };
  }

  return {
    isStaff: false,
    kind: null,
    slug: null,
    prefix: "",
    adminBase: "/admin",
    loginPath: "/admin/login",
    garcomPath: "/garcom",
  };
}
