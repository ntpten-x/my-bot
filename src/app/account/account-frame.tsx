import { MemberAppFrame } from "./member-app-frame";
import styles from "./account.module.css";

export function AccountFrame({ displayName, section = "account", children }: { displayName: string; section?: "account" | "billing"; children: React.ReactNode }) {
  return <MemberAppFrame displayName={displayName} selected={section} mainClassName={styles.content}>{children}</MemberAppFrame>;
}
