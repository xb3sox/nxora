/**
 * Unit tests — Haraj collector fetch loop (D67): robots first, tag pages
 * only, >= 5 s between requests, stop on 403 / 429 / challenge. Network and
 * clock are fakes; nothing here talks to Haraj.
 */
import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES, clampDelayMs, collectTagPages, readBodyCapped, type FetchedPage } from "@/lib/listings/collect";
import { HARAJ_ROBOTS_URL, MAX_REQUEST_DELAY_MS, MAX_TAGS_PER_RUN, MIN_REQUEST_DELAY_MS, isCollectableUrl, isRobotsTxt, robotsCrawlDelayMs, tagPageUrl } from "@/lib/listings/haraj";
import { HARAJ_ROBOTS_TXT, HARAJ_TAG_PAGE } from "./fixtures/haraj-tag-page";

function harness(respond: (url: string) => FetchedPage | Error, delayMs?: number) {
  const events: string[] = [];
  const logs: string[] = [];
  let inFlight = 0;
  const run = (tags: string[]) => collectTagPages(tags, {
    delayMs,
    log: (m) => logs.push(m),
    sleep: async (ms) => { events.push(`sleep:${ms}`); },
    fetchText: async (url) => {
      expect(inFlight).toBe(0);
      inFlight++;
      events.push(`GET ${url}`);
      await Promise.resolve();
      inFlight--;
      const r = respond(url);
      if (r instanceof Error) throw r;
      return r;
    },
  });
  return { run, events, logs };
}
const ok = (url: string): FetchedPage => ({ status: 200, body: url === HARAJ_ROBOTS_URL ? HARAJ_ROBOTS_TXT : HARAJ_TAG_PAGE });

describe("collectTagPages", () => {
  it("fetches robots.txt first, then each tag page once, with a pause before every page", async () => {
    const h = harness(ok);
    const r = await h.run(["تويوتا", "حراج العقار"]);
    expect(h.events).toEqual([
      `GET ${HARAJ_ROBOTS_URL}`,
      `sleep:${MIN_REQUEST_DELAY_MS}`, `GET ${tagPageUrl("تويوتا")}`,
      `sleep:${MIN_REQUEST_DELAY_MS}`, `GET ${tagPageUrl("حراج العقار")}`,
    ]);
    expect(r.stopped).toBeNull();
    expect(r.pagesFetched).toBe(2);
    expect(r.listings).toHaveLength(3); // the same three listings on both pages, once
  });

  it("only ever requests robots.txt and tag pages", async () => {
    const h = harness(ok);
    await h.run(["تويوتا", "a/b", "../post/1", "x?page=2"]);
    const urls = h.events.filter(e => e.startsWith("GET ")).map(e => e.slice(4));
    for (const u of urls) expect(u === HARAJ_ROBOTS_URL || isCollectableUrl(u)).toBe(true);
    for (const u of urls) expect(new URL(u).origin).toBe("https://haraj.com.sa");
  });

  it("the pause can be raised but never lowered", async () => {
    const low = harness(ok, 10);
    await low.run(["x"]);
    expect(low.events).toContain(`sleep:${MIN_REQUEST_DELAY_MS}`);
    const high = harness(ok, 12_000);
    await high.run(["x"]);
    expect(high.events).toContain("sleep:12000");
    const nan = harness(ok, Number.NaN);
    await nan.run(["x"]);
    expect(nan.events).toContain(`sleep:${MIN_REQUEST_DELAY_MS}`);
  });

  it(`never fetches more than ${MAX_TAGS_PER_RUN} pages in a run`, async () => {
    const h = harness(ok);
    const r = await h.run(Array.from({ length: 25 }, (_, i) => `t${i}`));
    expect(r.pagesFetched).toBe(MAX_TAGS_PER_RUN);
    expect(h.events.filter(e => e.startsWith("GET "))).toHaveLength(MAX_TAGS_PER_RUN + 1);
  });

  it.each([
    ["a non-200 answer", { status: 503, body: "" } as FetchedPage],
    ["a network failure", new Error("offline")],
  ])("requests nothing else when robots.txt gives %s", async (_n, robots) => {
    const h = harness((url) => (url === HARAJ_ROBOTS_URL ? robots : ok(url)));
    const r = await h.run(["تويوتا"]);
    expect(h.events).toEqual([`GET ${HARAJ_ROBOTS_URL}`]);
    expect(r.stopped).toMatch(/robots\.txt/);
    expect(r.listings).toEqual([]);
  });

  it("skips a tag that robots.txt disallows, without requesting it", async () => {
    const h = harness((url) => (url === HARAJ_ROBOTS_URL ? { status: 200, body: "User-agent: *\nDisallow: /tags/" } : ok(url)));
    const r = await h.run(["تويوتا", "x"]);
    expect(h.events).toEqual([`GET ${HARAJ_ROBOTS_URL}`]);
    expect(r.tagsSkipped).toBe(2);
    expect(h.logs.join("\n")).toMatch(/disallowed by robots\.txt/);
  });

  it.each([403, 429])("stops the whole run on HTTP %i", async (status) => {
    const h = harness((url) => (url === tagPageUrl("b") ? { status, body: "" } : ok(url)));
    const r = await h.run(["a", "b", "c"]);
    expect(r.stopped).toBe(`HTTP ${status} on a tag page`);
    expect(h.events.filter(e => e.startsWith("GET "))).toHaveLength(3); // robots, a, b — never c
    expect(r.pagesFetched).toBe(1);
  });

  it("stops the whole run on a bot challenge", async () => {
    const h = harness((url) => (url === tagPageUrl("a") ? { status: 200, body: "<html>Please solve the captcha</html>" } : ok(url)));
    const r = await h.run(["a", "b"]);
    expect(r.stopped).toMatch(/challenge/);
    expect(h.events.filter(e => e.startsWith("GET "))).toHaveLength(2);
  });

  it("a redirect, a 404 or one failed request skips that tag and continues", async () => {
    const h = harness((url) => (url === tagPageUrl("a") ? { status: 302, body: "" } : url === tagPageUrl("b") ? new Error("timeout") : ok(url)));
    const r = await h.run(["a", "b", "c"]);
    expect(r.stopped).toBeNull();
    expect(r.tagsSkipped).toBe(2);
    expect(r.pagesFetched).toBe(1);
  });

  // Review finding 10.
  it.each([500, 502, 503, 504, 599])("stops the whole run on HTTP %i", async (status) => {
    const h = harness((url) => (url === tagPageUrl("a") ? { status, body: "" } : ok(url)));
    const r = await h.run(["a", "b", "c"]);
    expect(r.stopped).toBe(`HTTP ${status} on a tag page`);
    expect(h.events.filter(e => e.startsWith("GET "))).toHaveLength(2); // robots, a
  });

  it("stops the run after two failed requests in a row", async () => {
    const h = harness((url) => (url === HARAJ_ROBOTS_URL ? ok(url) : new Error("timeout")));
    const r = await h.run(["a", "b", "c", "d"]);
    expect(r.stopped).toMatch(/2 requests in a row failed/);
    expect(h.events.filter(e => e.startsWith("GET "))).toHaveLength(3); // robots, a, b — never c
    expect(r.tagsSkipped).toBe(2);
  });

  it("an answered request in between resets the failure count", async () => {
    const failing = new Set([tagPageUrl("a"), tagPageUrl("c")]);
    const h = harness((url) => (failing.has(url) ? new Error("timeout") : url === tagPageUrl("b") ? { status: 404, body: "" } : ok(url)));
    const r = await h.run(["a", "b", "c", "d"]);
    expect(r.stopped).toBeNull();
    expect(r.pagesFetched).toBe(1);
    expect(r.tagsSkipped).toBe(3);
  });
});

describe("pause between requests (review finding 2)", () => {
  it("is clamped to [5 s, 10 min] whatever is configured", () => {
    expect([MIN_REQUEST_DELAY_MS, MAX_REQUEST_DELAY_MS]).toEqual([5_000, 600_000]);
    for (const low of [0, 10, -1, 4_999, Number.NaN, Number.NEGATIVE_INFINITY, undefined, null, "abc"]) expect(clampDelayMs(low)).toBe(5_000);
    for (const high of [600_001, 3_000_000_000, 2 ** 31, Number.MAX_SAFE_INTEGER, Number.POSITIVE_INFINITY, 1e300]) expect(clampDelayMs(high)).toBe(600_000);
    expect(clampDelayMs(12_000)).toBe(12_000);
    expect(clampDelayMs(12_000.7)).toBe(12_001);
    expect(clampDelayMs("9000")).toBe(9_000);
  });

  it("a value that overflows the timer is never handed to sleep", async () => {
    // setTimeout fires at once for a delay above 2^31 - 1 ms.
    for (const delayMs of [3_000_000_000, Number.POSITIVE_INFINITY]) {
      const h = harness(ok, delayMs);
      await h.run(["x", "y"]);
      expect(h.events.filter(e => e.startsWith("sleep:"))).toEqual(["sleep:600000", "sleep:600000"]);
    }
  });
});

describe("robots.txt must be a robots.txt (review finding 3)", () => {
  it("recognises an empty file or one with a user-agent line, nothing else", () => {
    for (const body of ["", "  \n\n", HARAJ_ROBOTS_TXT, "User-agent: *\nDisallow:", "# note\nUSER-AGENT : x\nDisallow: /", "\ufeffUser-agent: *"]) expect(isRobotsTxt(body)).toBe(true);
    for (const body of ["<!doctype html><html><body>Not found</body></html>", "<html><head><title>user-agent: *</title></head></html>", "{\"error\":\"x\"}", "Disallow: /tags/", "# only a comment", "garbage", "Sitemap: https://haraj.com.sa/sitemap.xml"]) expect(isRobotsTxt(body)).toBe(false);
  });

  it.each([
    ["an HTML page", "<!doctype html><html><body>Welcome</body></html>"],
    ["garbage", "\u0000\u0001 not a robots file"],
    ["rules without any user-agent line", "Disallow: /tags/"],
  ])("requests nothing else when robots.txt is %s", async (_n, body) => {
    const h = harness((url) => (url === HARAJ_ROBOTS_URL ? { status: 200, body } : ok(url)));
    const r = await h.run(["تويوتا"]);
    expect(h.events).toEqual([`GET ${HARAJ_ROBOTS_URL}`]);
    expect(r.stopped).toMatch(/robots\.txt/);
  });

  it("an empty robots.txt allows the run", async () => {
    const h = harness((url) => (url === HARAJ_ROBOTS_URL ? { status: 200, body: "" } : ok(url)));
    const r = await h.run(["تويوتا"]);
    expect(r.stopped).toBeNull();
    expect(r.pagesFetched).toBe(1);
  });
});

describe("Crawl-delay (review finding 3)", () => {
  it("is read from the group that applies to the collector", () => {
    expect(robotsCrawlDelayMs("User-agent: *\nCrawl-delay: 10\nDisallow: /x")).toBe(10_000);
    expect(robotsCrawlDelayMs("User-agent: *\ncrawl-delay : 2.5")).toBe(2_500);
    expect(robotsCrawlDelayMs("User-agent: googlebot\nCrawl-delay: 90\n\nUser-agent: *\nDisallow:")).toBeNull();
    expect(robotsCrawlDelayMs("User-agent: *\nCrawl-delay: 3\n\nUser-agent: nexora-listing-collector\nCrawl-delay: 40")).toBe(40_000);
    expect(robotsCrawlDelayMs("User-agent: *\nCrawl-delay: 3\n\nUser-agent: nexora-listing-collector\nDisallow:")).toBeNull();
    expect(robotsCrawlDelayMs("User-agent: *\nCrawl-delay: 7\nCrawl-delay: 30")).toBe(30_000);
    for (const bad of ["abc", "-5", "", "1e999", "0"]) expect(robotsCrawlDelayMs(`User-agent: *\nCrawl-delay: ${bad}`)).toBeNull();
    expect(robotsCrawlDelayMs(HARAJ_ROBOTS_TXT)).toBeNull();
  });

  const withDelay = (seconds: number | string) => (url: string): FetchedPage => (url === HARAJ_ROBOTS_URL ? { status: 200, body: `User-agent: *\nCrawl-delay: ${seconds}\nAllow: /` } : ok(url));

  it("raises the pause, and never lowers a longer configured one", async () => {
    const raised = harness(withDelay(30));
    await raised.run(["x", "y"]);
    expect(raised.events.filter(e => e.startsWith("sleep:"))).toEqual(["sleep:30000", "sleep:30000"]);
    const configuredLonger = harness(withDelay(30), 45_000);
    await configuredLonger.run(["x"]);
    expect(configuredLonger.events).toContain("sleep:45000");
    const belowFloor = harness(withDelay(1));
    await belowFloor.run(["x"]);
    expect(belowFloor.events).toContain(`sleep:${MIN_REQUEST_DELAY_MS}`);
    const atCeiling = harness(withDelay(600));
    await atCeiling.run(["x"]);
    expect(atCeiling.events).toContain("sleep:600000");
  });

  it("a Crawl-delay beyond the 10-minute ceiling ends the run instead of being cut short", async () => {
    const h = harness(withDelay(601));
    const r = await h.run(["x"]);
    expect(h.events).toEqual([`GET ${HARAJ_ROBOTS_URL}`]);
    expect(r.stopped).toMatch(/Crawl-delay/);
  });
});

describe("readBodyCapped (review finding 10)", () => {
  const streamOf = (chunks: Uint8Array[]) => new Response(new ReadableStream<Uint8Array>({
    start(controller) { for (const c of chunks) controller.enqueue(c); controller.close(); },
  }));

  it("the cap is about 2 MB", () => expect(MAX_BODY_BYTES).toBe(2 * 1024 * 1024));

  it("returns a body within the cap, multi-byte text intact across chunks", async () => {
    expect(await readBodyCapped(new Response("User-agent: *"), 100)).toBe("User-agent: *");
    expect(await readBodyCapped(new Response(""), 100)).toBe("");
    expect(await readBodyCapped(new Response(null), 100)).toBe("");
    const bytes = new TextEncoder().encode("تويوتا كامري");
    expect(await readBodyCapped(streamOf([bytes.slice(0, 3), bytes.slice(3, 4), bytes.slice(4)]), 100)).toBe("تويوتا كامري");
    expect(await readBodyCapped(new Response("x".repeat(100)), 100)).toHaveLength(100);
  });

  it("refuses a body over the cap, declared or not, without reading it all", async () => {
    await expect(readBodyCapped(new Response("x".repeat(101)), 100)).rejects.toThrow(/larger than/);
    await expect(readBodyCapped(new Response("x", { headers: { "content-length": "5000" } }), 100)).rejects.toThrow(/larger than/);
    let pulled = 0;
    let cancelled = false;
    const endless = new Response(new ReadableStream<Uint8Array>({
      pull(controller) { pulled++; controller.enqueue(new Uint8Array(60)); },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 }));
    await expect(readBodyCapped(endless, 100)).rejects.toThrow(/larger than/);
    expect(pulled).toBeLessThanOrEqual(3);
    expect(cancelled).toBe(true);
  });
});
