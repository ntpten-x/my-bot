import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CreditCard, LockKeyhole, ShieldCheck } from "lucide-react";
import { getMemberSession } from "@/lib/identity/member-session";
import { getPlanCatalog } from "@/lib/membership/catalog-store";
import { priceLabel } from "@/lib/membership/catalog";
import { checkoutPreview, isPlanId } from "@/lib/membership/checkout";

export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  const catalog = await getPlanCatalog();
  const requested = (await searchParams).plan ?? "starter";
  const selected = isPlanId(requested) ? requested : "starter";
  const quote = checkoutPreview(catalog, selected);
  return (
    <main className="min-h-svh bg-bg px-4 py-9 text-fg sm:py-14">
      <div className="mx-auto max-w-5xl">
        <Link href="/account" className="inline-flex items-center gap-2 text-sm text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><ArrowLeft size={16} aria-hidden="true" /> กลับไปบัญชีของคุณ</Link>
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px] lg:items-start">
          <div>
            <div className="mb-6 flex items-center gap-3"><div className="rounded-xl border border-line bg-card p-3 text-accent"><CreditCard size={23} aria-hidden="true" /></div><div><h1 className="text-2xl font-semibold sm:text-3xl">ตรวจสอบแพ็กเกจ</h1><p className="text-sm text-muted">เลือกแพ็กเกจแล้วดูรายละเอียดก่อนเปิดรับชำระเงิน</p></div></div>
            <div className="rounded-2xl border border-line bg-card p-5 sm:p-6">
              <h2 className="font-semibold">แพ็กเกจที่ต้องการ</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">{catalog.plans.map(plan => <Link key={plan.id} href={`/account/billing?plan=${plan.id}`} aria-current={plan.id === selected ? "true" : undefined} className={`rounded-xl border p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${plan.id === selected ? "border-accent bg-accent/10" : "border-line bg-bg hover:border-accent/50"}`}><span className="block font-semibold">{plan.name}</span><span className="mt-2 block text-lg font-semibold">{priceLabel(plan.priceSatang)}</span><span className="block text-xs text-muted">{plan.durationDays} วัน</span></Link>)}</div>
              <div className="mt-6 border-t border-line pt-5 text-sm leading-7"><h3 className="font-semibold">สิ่งที่รวมในแพ็กเกจ {quote.plan.name}</h3><ul className="mt-2 text-muted"><li>ดึงฟีดจาก {quote.plan.limits.sources} แหล่งข้อมูล</li><li>คำสำคัญ {quote.plan.limits.keywords} คำ และโพสต์ {quote.plan.limits.postsPerMonth.toLocaleString("th-TH")} รายการต่อรอบ</li><li>คอมเมนต์อัตโนมัติ: {quote.plan.features.autoComments ? `สูงสุด ${quote.plan.limits.commentsPerMonth.toLocaleString("th-TH")} ครั้งต่อรอบ เมื่อได้รับอนุญาตและเปิดระบบ` : "ไม่รวม"}</li></ul></div>
            </div>
          </div>
          <aside className="rounded-2xl border border-line bg-card p-6" aria-label="สรุปยอด">
            <h2 className="text-lg font-semibold">สรุปยอด</h2>
            <dl className="mt-5 space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-muted">แพ็กเกจ</dt><dd className="font-medium">{quote.plan.name}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted">ระยะเวลา</dt><dd>{quote.periodDays} วัน</dd></div><div className="flex justify-between gap-3 border-t border-line pt-4 text-base"><dt className="font-semibold">ยอดตามราคาแพ็กเกจ</dt><dd className="text-xl font-semibold text-accent">{priceLabel(quote.amountSatang)}</dd></div></dl>
            <div className="mt-5 rounded-xl border border-line bg-bg p-4 text-sm leading-6"><div className="flex items-start gap-2"><LockKeyhole size={17} className="mt-1 shrink-0 text-accent" aria-hidden="true" /><div><p className="font-medium">ยังไม่เปิดรับชำระเงิน</p><p className="mt-1 text-muted">หน้านี้เป็นตัวอย่างสรุปแพ็กเกจ ยังไม่มี QR หรือช่องทางจ่ายเงิน และยังไม่เปิดสิทธิ์การใช้งาน</p></div></div></div>
            <button type="button" disabled className="mt-5 w-full cursor-not-allowed rounded-xl bg-accent/40 px-4 py-3 font-semibold text-fg/70" aria-describedby="payment-unavailable">{quote.amountSatang === 0 ? "ยังไม่เปิดทดลองใช้" : "ยังไม่เปิดชำระเงิน"}</button>
            <p id="payment-unavailable" className="mt-3 text-xs leading-5 text-muted">เมื่อเชื่อมธนาคารและเปิดระบบสมาชิกแล้ว จึงจะเริ่มขั้นตอนสมัครได้ ราคาและเงื่อนไขอาจเปลี่ยนก่อนเปิดจริง</p>
            <p className="mt-5 flex items-center gap-2 border-t border-line pt-4 text-xs text-muted"><ShieldCheck size={15} aria-hidden="true" /> ไม่มีการสร้างรายการชำระหรือหักเงิน</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
