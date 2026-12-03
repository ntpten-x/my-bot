import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, BILLING_BACKUP_TABLES, IDENTITY_BACKUP_TABLES, MEMBER_DATA_BACKUP_TABLES, makeBackup, validateBackup } from "../../src/lib/backup-format";

const emptyTables = () => Object.fromEntries(BACKUP_TABLES.map(name => [name, []]));
const MEMBER_BACKUP_TABLES = [...BILLING_BACKUP_TABLES, ...MEMBER_DATA_BACKUP_TABLES];
describe("backup preflight", () => {
  it("accepts complete v4 files, rejects missing tables, corruption and unknown versions", () => {
    const data = makeBackup(emptyTables());
    expect(Object.keys(validateBackup(data))).toHaveLength(BACKUP_TABLES.length);
    const missing = structuredClone(data); delete missing.tables.ExtensionDevice;
    expect(() => validateBackup(missing)).toThrow(/Missing backup table/);
    const corrupt = structuredClone(data); corrupt.tables.Owner.push({ id: "tampered" });
    expect(() => validateBackup(corrupt)).toThrow(/integrity/);
    expect(() => validateBackup({ ...data, version: 99 })).toThrow(/format/);
  });
  it("requires explicit consent for complete v2 files predating Google identity, never for partial v4 data", () => {
    const old = { ...makeBackup(emptyTables()), version: 2 };
    for (const name of IDENTITY_BACKUP_TABLES) { delete old.tables[name]; delete old.manifest[name]; }
    for (const name of MEMBER_BACKUP_TABLES) { delete old.tables[name]; delete old.manifest[name]; }
    expect(() => validateBackup(old)).toThrow(/Missing backup table/);
    expect(validateBackup(old, true).AppUser).toEqual([]);
    expect(() => validateBackup({ ...old, version: 4 }, true)).toThrow(/Missing backup table/);
  });
  it("accepts complete v3 backups without member tables, but rejects partial member data", () => {
    const old = { ...makeBackup(emptyTables()), version: 3 };
    for (const name of MEMBER_BACKUP_TABLES) { delete old.tables[name]; delete old.manifest[name]; }
    expect(validateBackup(old).MemberSubscription).toEqual([]);
    old.tables.MemberSubscription = [];
    old.manifest.MemberSubscription = { count: 0, sha256: "synthetic" };
    expect(() => validateBackup(old)).toThrow(/Missing backup table/);
  });
  it("requires explicit legacy consent, preserving old backup support", () => {
    const old = { format: "mybot-backup", version: 1, tables: { Category: [] } };
    expect(() => validateBackup(old)).toThrow(/allow-legacy/);
    expect(validateBackup(old, true).ExtensionDevice).toEqual([]);
  });
  it("requires consent for v2 backups predating Auto Comment without weakening older-table checks", () => {
    const partial = makeBackup(emptyTables());
    delete partial.tables.AutoCommentJob; delete partial.manifest.AutoCommentJob;
    expect(() => validateBackup(partial, true)).toThrow(/Missing backup table/);
    const old = { ...makeBackup(emptyTables()), version: 2 };
    for (const name of MEMBER_BACKUP_TABLES) { delete old.tables[name]; delete old.manifest[name]; }
    for (const name of BACKUP_TABLES.filter(table => table.startsWith("AutoComment"))) { delete old.tables[name]; delete old.manifest[name]; }
    expect(() => validateBackup(old)).toThrow(/Missing backup table/);
    expect(validateBackup(old, true).AutoCommentJob).toEqual([]);
    delete old.tables.ExtensionDevice;
    expect(() => validateBackup(old, true)).toThrow(/Missing backup table/);
  });
  it("requires explicit consent for backups predating the evaluation table", () => {
    const old = { ...makeBackup(emptyTables()), version: 2 };
    for (const name of MEMBER_BACKUP_TABLES) { delete old.tables[name]; delete old.manifest[name]; }
    delete old.tables.AutoCommentEvaluation; delete old.manifest.AutoCommentEvaluation;
    expect(() => validateBackup(old)).toThrow(/Missing backup table/);
    expect(validateBackup(old, true).AutoCommentEvaluation).toEqual([]);
    delete old.tables.AutoCommentJob;
    expect(() => validateBackup(old, true)).toThrow(/Missing backup table/);
  });
  it("rejects malformed rows, duplicate ids and invalid category trees before deletion", () => {
    const tables = emptyTables();
    tables.Category = [{ id: "child", name: "child", slug: "child", parentId: "missing" }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow(/Category tree/);
    tables.Category = [{ id: "a", name: "a", slug: "a" }, { id: "a", name: "b", slug: "b" }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow(/Duplicate primary/);
    tables.Category = [{ id: "a", slug: "a" }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow(/Missing required/);
  });
  it("rejects invalid authority links before touching the database", () => {
    const tables = emptyTables();
    tables.AccessRole = [{ id: "role", name: "Reader" }] as never[];
    tables.AppUser = [{ id: "user", email: "user@example.invalid", roleId: "role" }] as never[];
    tables.IdentityState = [{ id: "platform", defaultRoleId: "role", ownerUserId: "user" }] as never[];
    tables.PersonalWorkspace = [{ id: "workspace", ownerUserId: "user" }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow(/pinned owner/);
    tables.IdentityState = [{ id: "platform", defaultRoleId: "role" }] as never[];
    tables.RolePermission = [{ id: "permission", roleId: "role", permissionKey: "*" }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow();
    tables.RolePermission = [];
    tables.UserIdentity = [{ id: "identity", userId: "unknown-user", provider: "google", subject: "synthetic-subject", verifiedEmail: "user@example.invalid" }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow(/identity binding/);
  });
  it("rejects member posts and devices assigned across workspaces", () => {
    const tables = emptyTables();
    tables.AccessRole = [{ id: "role", name: "Member" }] as never[];
    tables.IdentityState = [{ id: "platform", defaultRoleId: "role" }] as never[];
    tables.AppUser = ["a", "b"].map(id => ({ id, email: `${id}@example.invalid`, roleId: "role" })) as never[];
    tables.PersonalWorkspace = ["a", "b"].map(id => ({ id: `workspace-${id}`, ownerUserId: id })) as never[];
    tables.MemberSource = [{ id: "source-a", workspaceId: "workspace-a", type: "facebook_group",
      name: "Synthetic", url: "https://example.invalid/a" }] as never[];
    tables.MemberPost = [{ id: "post-a", workspaceId: "workspace-b", sourceId: "source-a",
      externalUrl: "https://example.invalid/post", contentHash: "synthetic",
      text: "Synthetic", normalizedText: "synthetic" }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow(/member post source binding/);
    tables.MemberPost = [];
    tables.MemberDevice = [{ id: "device-a", workspaceId: "workspace-b", userId: "a",
      tokenHash: "a".repeat(64) }] as never[];
    expect(() => validateBackup(makeBackup(tables))).toThrow(/member device owner binding/);
  });
});
