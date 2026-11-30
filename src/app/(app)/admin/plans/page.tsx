import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { PlanEditor } from "@/components/plan-editor";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const catalog = await getPlanCatalog();
  return <PlanEditor initialCatalog={catalog} />;
}
