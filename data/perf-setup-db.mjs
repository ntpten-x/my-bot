import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const token = "perf-extension-token-0123456789abcdef";
await db.source.deleteMany({ where: { url: "https://www.facebook.com/groups/mybot-demo" } });
await db.setting.upsert({ where: { key: "extension_token" }, update: { value: token }, create: { key: "extension_token", value: token } });
await db.setting.upsert({ where: { key: "fetch_interval_minutes" }, update: { value: "10" }, create: { key: "fetch_interval_minutes", value: "10" } });
await db.setting.upsert({ where: { key: "max_groups_per_cycle" }, update: { value: "20" }, create: { key: "max_groups_per_cycle", value: "20" } });
const sources = [];
for (let i = 1; i <= 14; i++) {
  const url = `https://www.facebook.com/groups/perf-${i}`;
  sources.push(await db.source.upsert({
    where: { url },
    update: { enabled: true, type: "facebook_group", priority: i <= 3 ? "high" : "normal", intervalMinutes: i <= 3 ? 3 : 10 },
    create: { url, enabled: true, type: "facebook_group", name: `Perf Group ${i}`, priority: i <= 3 ? "high" : "normal", intervalMinutes: i <= 3 ? 3 : 10 },
  }));
}
await db.source.updateMany({ where: { type: { in: ["facebook_group", "facebook_marketplace"] }, url: { not: { startsWith: "https://www.facebook.com/groups/perf-" } } }, data: { enabled: false } });
console.log(JSON.stringify({ token, sources: sources.length, posts: await db.post.count(), owners: await db.owner.count() }));
await db.$disconnect();
