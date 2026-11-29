import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getMemberSession } from "@/lib/identity/member-session";
import { AccountLogout } from "./sign-out";

export const dynamic = "force-dynamic";
export default async function AccountPage() {
  const session = await getMemberSession();
  if (!session) redirect("/login");
  return (
    <main className="flex min-h-svh items-center justify-center bg-bg px-4 py-12 text-fg">
      <section className="w-full max-w-lg space-y-6 rounded-2xl border border-line bg-card p-7 sm:p-9" aria-labelledby="account-title">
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
        <AccountLogout />
      </section>
    </main>
  );
}
