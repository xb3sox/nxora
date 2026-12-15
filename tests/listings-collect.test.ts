/**
 * Unit tests — Haraj collector fetch loop (D67): robots first, tag pages
 * only, >= 5 s between requests, stop on 403 / 429 / challenge. Network and
 * clock are fakes; nothing here talks to Haraj.
 */
import { describe, expect, it } from "vitest";
import { collectTagPages, type FetchedPage } from "@/lib/listings/collect";
import { HARAJ_ROBOTS_URL, MAX_TAGS_PER_RUN, MIN_REQUEST_DELAY_MS, isCollectableUrl, tagPageUrl } from "@/lib/listings/haraj";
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

  it("a redirect, a 404 or a failed request skips that tag and continues", async () => {
    const h = harness((url) => (url === tagPageUrl("a") ? { status: 302, body: "" } : url === tagPageUrl("b") ? new Error("timeout") : ok(url)));
    const r = await h.run(["a", "b", "c"]);
    expect(r.stopped).toBeNull();
    expect(r.tagsSkipped).toBe(2);
    expect(r.pagesFetched).toBe(1);
  });
});
