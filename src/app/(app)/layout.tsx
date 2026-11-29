import { headers } from "next/headers";
import { mfaRequiredForSession } from "@/lib/session-policy";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Shell } from "@/components/shell";
import { ExtensionAutoConnect } from "@/components/extension-auto-connect";
import { LiveUpdatesProvider } from "@/components/live-updates";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Middleware only knows whether a cookie exists; never render owner pages on that alone.
  const session = await getSession();
  if (!session) redirect("/login");
  if (mfaRequiredForSession(session) && !session.mfaEnabled && (await headers()).get("x-mybot-path") !== "/settings/security") redirect("/settings/security");
  return (
    <LiveUpdatesProvider>
      <Shell ownerName={session.ownerName}><ExtensionAutoConnect />{children}</Shell>
    </LiveUpdatesProvider>
  );
}
