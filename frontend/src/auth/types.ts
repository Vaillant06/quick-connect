export type AccountRole = "volunteer" | "coordinator" | "platform_admin";

export type Account = {
  id: string;
  email: string;
  role: AccountRole;
  organization_id: string | null;
};

export const ROLE_LABELS: Record<AccountRole, string> = {
  volunteer: "Volunteer",
  coordinator: "Coordinator",
  platform_admin: "Platform admin",
};

export const ROLE_HOME: Record<AccountRole, string> = {
  volunteer: "/volunteer",
  coordinator: "/coordinator",
  platform_admin: "/admin",
};
