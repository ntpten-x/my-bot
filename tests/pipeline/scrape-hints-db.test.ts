import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const helper = process.getBuiltinModule("node:module").createRequire(`${process.cwd()}/package.json`)("./tests/helpers/pg-test-db.cjs");
  return { ...helper.setupTestDatabase("test_scrape_hints"), drop: helper.dropTestSchema };
});
import { prisma } from "../../src/lib/prisma";
import { buildExtensionConfig } from "../../src/lib/scrape-runs";
import { buildKnownHints } from "../../src/lib/scrape-hints";

beforeAll(() => {
  if (fixture.enabled) execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], { stdio: "pipe" });
}, 180000);
afterAll(async () => {
  if (fixture.enabled) { await fixture.drop(prisma, fixture.schema); await prisma.$disconnect(); }
});

describe.skipIf(!fixture.enabled)("batched scrape hints on disposable Postgres", () => {
  it("matches per-source reads, including the 300-row cap, null dates and legacy truncated text", async () => {
    const now = new Date("2026-12-05T09:00:00.000Z");
    const sources = await Promise.all([12345, 67890].map(id =>
      prisma.source.create({ data: { type: "facebook_group", name: `Synthetic ${id}`, url: `https://www.facebook.com/groups/${id}` } })));
    await prisma.post.createMany({ data: [
      ...Array.from({ length: 320 }, (_, index) => ({
        sourceId: sources[0].id,
        externalUrl: `${sources[0].url}/posts/${10000 + index}/`,
        text: index === 319 ? "ข้อความ… ดูเพิ่มเติม" : `Synthetic post ${index}`,
        normalizedText: `synthetic post ${index}`,
        contentHash: `hint-hash-a-${index}`,
        postedAt: index === 319 ? null : new Date(now.getTime() - (index + 1) * 60_000),
        createdAt: new Date(now.getTime() - (index + 1) * 60_000),
      })),
      ...Array.from({ length: 5 }, (_, index) => ({
        sourceId: sources[1].id,
        externalUrl: `${sources[1].url}/posts/${20000 + index}/`,
        text: `Other synthetic post ${index}`,
        normalizedText: `other synthetic post ${index}`,
        contentHash: `hint-hash-b-${index}`,
        postedAt: new Date(now.getTime() - (index + 1) * 60_000),
        createdAt: new Date(now.getTime() - (index + 1) * 60_000),
      })),
    ] });
    const since = new Date(now.getTime() - 24 * 3600_000);
    const expectedRows = (await Promise.all(sources.map(source => prisma.post.findMany({
      where: { sourceId: source.id, OR: [{ postedAt: { gte: since } }, { postedAt: null, createdAt: { gte: since } }] },
      orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
      take: 300,
      select: { sourceId: true, externalUrl: true, postedAt: true, createdAt: true, text: true },
    })))).flat();
    const expected = buildKnownHints(sources.map(source => source.id), expectedRows);
    const result = await buildExtensionConfig(now);
    for (const source of sources) {
      const actual = result.groups.find(group => group.id === source.id);
      expect(actual?.knownKeys).toEqual(expected.get(source.id)?.keys);
      expect(actual?.lastSeenAt).toBe(expected.get(source.id)?.lastSeenAt);
      expect(actual?.refetchUrls).toEqual(expected.get(source.id)?.legacyTruncated);
    }
    expect(result.groups.find(group => group.id === sources[0].id)?.knownKeys).toHaveLength(300);
  });
});
