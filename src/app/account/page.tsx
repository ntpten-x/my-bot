import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { getMemberSession } from "@/lib/identity/member-session";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { priceLabel } from "@/lib/membership/catalog";
import { AccountLogout } from "./sign-out";

export const dynamic = "force-dynamic";
export default async function AccountPage() {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  const catalog = await getPlanCatalog();
  return (
    <main className="min-h-svh bg-bg px-4 py-12 text-fg">
      <section className="mx-auto w-full max-w-5xl space-y-6 rounded-2xl border border-line bg-card p-7 sm:p-9" aria-labelledby="account-title">
        <ShieldCheck size={32} className="text-accent" aria-hidden="true" />
        <div>
          <h1 id="account-title" className="text-2xl font-semibold">บัญชีของคุณ</h1>
          <p className="mt-2 break-all text-sm text-muted">{session.email}</p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
          <dt className="text-muted">ชื่อ</dt><dd>{session.displayName}</dd>
          <dt className="text-muted">บทบาท</dt><dd>{session.roleName}</dd>
          <dt className="text-muted">สถานะบัญชี</dt><dd>{session.status === "active" ? "อนุมัติบัญชีแล้ว" : "รอการอนุมัติ"}</dd>
        </dl>
        <div className="rounded-xl border border-line bg-bg p-4 text-sm leading-7">
          <h2 className="font-medium">พื้นที่ส่วนตัวยังไม่เปิดให้ใช้งาน</h2>
          <p className="mt-1 text-muted">ลงทะเบียนด้วย Google แล้ว ระบบกำลังเตรียมการแยกข้อมูลแต่ละบัญชี เพื่อป้องกันไม่ให้เห็นข้อมูลของผู้ใช้อื่น บทบาทที่ได้รับยังไม่เปิดสิทธิ์ใช้ฟีเจอร์เดิมจนกว่าการตรวจแยกข้อมูลจะครบ</p>
        </div>
        <section aria-labelledby="plans-title" className="space-y-4">
          <div><h2 id="plans-title" className="text-lg font-semibold">แพ็กเกจที่กำลังเตรียม</h2><p className="mt-1 text-sm text-muted">ราคาและขอบเขตต่อรอบเป็นฉบับร่าง ยังไม่เปิดสมัครหรือรับชำระเงิน</p></div>
          <div className="grid gap-3 md:grid-cols-3">{catalog.plans.map(plan => <div key={plan.id} className="rounded-xl border border-line bg-bg p-4 text-sm">
            <h3 className="font-semibold">{plan.name}</h3>
            <p className="mt-1 text-xl font-semibold">{priceLabel(plan.priceSatang)} <span className="text-xs font-normal text-muted">/ {plan.durationDays} วัน</span></p>
            <p className="mt-2 text-muted">{plan.description}</p>
            <ul className="mt-3 space-y-1 text-muted"><li>ดึงฟีด: มี</li><li>คอมเมนต์อัตโนมัติ: {plan.features.autoComments ? "มีสิทธิ์เมื่อระบบเปิดและยินยอมแยก" : "ไม่มี"}</li><li>แหล่งข้อมูล {plan.limits.sources} แห่ง</li><li>คำสำคัญ {plan.limits.keywords} คำ</li><li>โพสต์ {plan.limits.postsPerMonth.toLocaleString("th-TH")} รายการต่อรอบ</li><li>ประวัติ {plan.limits.historyDays} วัน</li>{plan.features.autoComments ? <><li>คอมเมนต์สูงสุด {plan.limits.commentsPerMonth.toLocaleString("th-TH")} ครั้งต่อรอบ</li><li>ข้อความสำเร็จรูป {plan.limits.templates} ชุด · กฎ {plan.limits.rules} ข้อ</li></> : null}</ul>
            <Link href={`/account/billing?plan=${plan.id}`} className="mt-4 inline-flex rounded-lg border border-accent px-3 py-2 font-medium text-accent hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">ดูสรุปแพ็กเกจ</Link>
          </div>)}</div>
        </section>
        <AccountLogout />
      </section>
    </main>
  );
}
