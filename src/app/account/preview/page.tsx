import { redirect } from "next/navigation";

// Keep existing bookmarks working while the member landing page lives at /account/home.
export default function LegacyMemberPreview() {
  redirect("/account/home");
}
