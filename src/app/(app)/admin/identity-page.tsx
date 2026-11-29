import { redirect } from "next/navigation";
import { IdentityAdmin, type IdentityAdminData } from "@/components/identity-admin";
import { getSession } from "@/lib/auth";
import { listIdentityAdmin } from "@/lib/identity/registry";

export async function IdentityAdminPage({ view }: { view: "users" | "roles" }) {
  const session = await getSession();
  if (!session) redirect("/login");

  let initialData: IdentityAdminData | null = null;
  try {
    const data = await listIdentityAdmin(session.ownerId);
    initialData = {
      ...data,
      users: data.users.map(user => ({
        ...user,
        status: user.status as IdentityAdminData["users"][number]["status"],
        createdAt: user.createdAt.toISOString(),
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      })),
    };
  } catch {
    // The client request displays the existing API error, including migration
    // guidance, when the server could not load the initial view.
  }
  return <IdentityAdmin key={view} view={view} initialData={initialData} />;
}
