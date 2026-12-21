import { describe, it, expect, vi, afterEach } from "vitest";
import worker from "../src/index.js";

function createMockEnv(initialCache = {}) {
  const store = new Map(Object.entries(initialCache));
  return {
    SUPABASE_URL: "https://mock.supabase.co",
    SUPABASE_KEY: "mock-service-key",
    URL_CACHE: {
      get: vi.fn(async (key) => store.get(key) ?? null),
      put: vi.fn(async (key, value) => {
        store.set(key, value);
      }),
    },
  };
}

function createMockCtx() {
  const pending = [];
  return {
    waitUntil: (promise) => pending.push(promise),
    flush: () => Promise.all(pending),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("EdgeShort Worker", () => {
  it("serves the dashboard HTML without the broken quote sequence", async () => {
    const res = await worker.fetch(
      new Request("https://edge-short.test/"),
      createMockEnv(),
      createMockCtx()
    );
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(html).toContain("EdgeShort");
    expect(html).toContain("function escapeHtml(str)");
    expect(html).not.toContain('"""');
  });

  it("rejects non-http(s) URLs with 400", async () => {
    const res = await worker.fetch(
      new Request("https://edge-short.test/api/shorten", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "ftp://example.com/file" }),
      }),
      createMockEnv(),
      createMockCtx()
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("valid http/https URL");
  });

  it("rejects invalid custom aliases with 400", async () => {
    const res = await worker.fetch(
      new Request("https://edge-short.test/api/shorten", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://example.com", customCode: "a!" }),
      }),
      createMockEnv(),
      createMockCtx()
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("3-20");
  });

  it("returns 404 JSON for unknown API routes", async () => {
    const res = await worker.fetch(
      new Request("https://edge-short.test/api/unknown"),
      createMockEnv(),
      createMockCtx()
    );

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "API route not found" });
  });

  it("handles KV MISS -> writes cache -> serves HIT without re-querying urls", async () => {
    const env = createMockEnv();
    const ctx = createMockCtx();

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const target = typeof input === "string" ? input : input.url;
      if (target.includes("/rest/v1/urls")) {
        return new Response(
          JSON.stringify({ long_url: "https://github.com" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(null, { status: 201 });
    });

    // 1st request: MISS -> fetches urls, writes KV, logs click
    const missRes = await worker.fetch(
      new Request("https://edge-short.test/ghdemo"),
      env,
      ctx
    );
    await ctx.flush();

    expect(missRes.status).toBe(302);
    expect(missRes.headers.get("Location")).toBe("https://github.com");
    expect(missRes.headers.get("X-Cache")).toBe("MISS");
    expect(env.URL_CACHE.put).toHaveBeenCalledWith(
      "ghdemo",
      "https://github.com",
      { expirationTtl: 86400 }
    );

    // 2nd request: HIT -> skips urls query, still logs click
    const hitRes = await worker.fetch(
      new Request("https://edge-short.test/ghdemo"),
      env,
      ctx
    );
    await ctx.flush();

    expect(hitRes.status).toBe(302);
    expect(hitRes.headers.get("Location")).toBe("https://github.com");
    expect(hitRes.headers.get("X-Cache")).toBe("HIT");

    const urlQueries = fetchSpy.mock.calls.filter(([input]) => {
      const target = typeof input === "string" ? input : input.url;
      return target.includes("/rest/v1/urls");
    });
    const clickInserts = fetchSpy.mock.calls.filter(([input]) => {
      const target = typeof input === "string" ? input : input.url;
      return target.includes("/rest/v1/clicks");
    });

    expect(urlQueries).toHaveLength(1);
    expect(clickInserts).toHaveLength(2);
  });
});