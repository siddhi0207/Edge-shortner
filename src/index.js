import { createClient } from "@supabase/supabase-js";

const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

function generateBase62(length = 6) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < length; i++) {
    code += BASE62[bytes[i] % 62];
  }
  return code;
}

function isValidUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const HTML_UI = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EdgeShort — Edge-Cached URL Shortener</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
    body { background: #0b0f19; color: #e5e7eb; min-height: 100vh; padding: 32px 16px; }
    .container { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
    header { text-align: center; }
    header h1 { font-size: 2rem; color: #ffffff; margin-bottom: 6px; }
    header p { color: #9ca3af; font-size: 0.95rem; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 24px; }
    .card h2 { font-size: 1.15rem; margin-bottom: 16px; color: #f9fafb; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; }
    input {
      flex: 1; min-width: 200px; padding: 12px 14px; border-radius: 8px;
      border: 1px solid #374151; background: #0b0f19; color: #f9fafb; font-size: 0.95rem;
    }
    input:focus { outline: none; border-color: #3b82f6; }
    button {
      padding: 12px 18px; border-radius: 8px; border: none; background: #2563eb;
      color: #ffffff; font-weight: 600; cursor: pointer; font-size: 0.95rem;
    }
    button:hover { background: #1d4ed8; }
    button:disabled { opacity: 0.6; cursor: not-allowed; }
    button.secondary { background: #1f2937; border: 1px solid #374151; }
    button.secondary:hover { background: #374151; }
    .stack { display: flex; flex-direction: column; gap: 12px; }
    .msg { margin-top: 14px; padding: 12px 14px; border-radius: 8px; font-size: 0.9rem; display: none; }
    .msg.error { display: block; background: #450a0a; border: 1px solid #991b1b; color: #fecaca; }
    .msg.success { display: block; background: #052e16; border: 1px solid #166534; color: #bbf7d0; }
    .result-box { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .result-box a { color: #60a5fa; font-weight: 600; word-break: break-all; }
    .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-top: 16px; }
    .stat-tile { background: #0b0f19; border: 1px solid #1f2937; border-radius: 8px; padding: 14px; }
    .stat-label { font-size: 0.8rem; color: #9ca3af; margin-bottom: 4px; }
    .stat-value { font-size: 1.5rem; font-weight: 700; color: #ffffff; }
    .list { margin-top: 14px; font-size: 0.9rem; color: #d1d5db; }
    .list h3 { font-size: 0.9rem; color: #9ca3af; margin: 14px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 0.85rem; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid #1f2937; }
    th { color: #9ca3af; font-weight: 600; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>EdgeShort</h1>
      <p>Edge-Cached URL Shortener with Non-Blocking PostgreSQL Analytics</p>
    </header>

    <section class="card">
      <h2>Shorten a URL</h2>
      <form id="shortenForm" class="stack">
        <input id="longUrl" type="url" placeholder="https://example.com/very/long/link" required />
        <div class="row">
          <input id="customCode" type="text" placeholder="Custom alias (optional, e.g. portfolio)" />
          <button type="submit" id="shortenBtn">Shorten</button>
        </div>
      </form>
      <div id="shortenResult" class="msg"></div>
    </section>

    <section class="card">
      <h2>Link Analytics</h2>
      <form id="statsForm" class="row">
        <input id="statsCode" type="text" placeholder="Enter short code or paste short URL" required />
        <button type="submit">View Stats</button>
      </form>
      <div id="statsError" class="msg"></div>
      <div id="statsOutput" style="display:none;"></div>
    </section>
  </div>

  <script>
    function escapeHtml(str) {
   var a = String.fromCharCode(38);
   var l = String.fromCharCode(60);
   var g = String.fromCharCode(62);
   var q = String.fromCharCode(34);
   return String(str)
     .split(a).join(a + "amp;")
     .split(l).join(a + "lt;")
     .split(g).join(a + "gt;")
     .split(q).join(a + "quot;");
 }

    document.getElementById("shortenForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var box = document.getElementById("shortenResult");
      var btn = document.getElementById("shortenBtn");
      var url = document.getElementById("longUrl").value.trim();
      var customCode = document.getElementById("customCode").value.trim();

      box.className = "msg";
      box.textContent = "";
      btn.disabled = true;
      btn.textContent = "Shortening...";

      try {
        var payload = { url: url };
        if (customCode) payload.customCode = customCode;

        var res = await fetch("/api/shorten", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        var rawText = await res.text();
        var data;
        try {
          data = JSON.parse(rawText);
        } catch (parseErr) {
          throw new Error("Server error: " + rawText.slice(0, 120));
        }

        if (!res.ok) {
          box.className = "msg error";
          box.textContent = data.error || "Failed to shorten URL";
          return;
        }

        box.className = "msg success";
        box.innerHTML =
          '<div class="result-box">' +
            '<a href="' + escapeHtml(data.shortUrl) + '" target="_blank" rel="noopener">' + escapeHtml(data.shortUrl) + '</a>' +
            '<div class="row">' +
              '<button type="button" class="secondary" id="copyBtn">Copy</button>' +
              '<button type="button" class="secondary" id="checkStatsBtn">View Stats</button>' +
            '</div>' +
          '</div>';

        document.getElementById("copyBtn").addEventListener("click", function () {
          navigator.clipboard.writeText(data.shortUrl);
          this.textContent = "Copied!";
        });

        document.getElementById("checkStatsBtn").addEventListener("click", function () {
          document.getElementById("statsCode").value = data.shortCode;
          loadStats(data.shortCode);
        });
      } catch (err) {
        box.className = "msg error";
        box.textContent = err.message || "Network error";
      } finally {
        btn.disabled = false;
        btn.textContent = "Shorten";
      }
    });

    async function loadStats(rawValue) {
      var errBox = document.getElementById("statsError");
      var outBox = document.getElementById("statsOutput");
      errBox.className = "msg";
      errBox.textContent = "";
      outBox.style.display = "none";

      var parts = rawValue.trim().split("/").filter(Boolean);
      var code = parts.length ? parts[parts.length - 1] : "";
      if (!code) return;

      try {
        var res = await fetch("/api/stats/" + encodeURIComponent(code));
        var rawText = await res.text();
        var data;
        try {
          data = JSON.parse(rawText);
        } catch (parseErr) {
          throw new Error("Server error: " + rawText.slice(0, 120));
        }

        if (!res.ok) {
          errBox.className = "msg error";
          errBox.textContent = data.error || "Could not fetch stats";
          return;
        }

        var countries = Object.entries(data.byCountry || {})
          .map(function (kv) { return escapeHtml(kv[0]) + ": " + kv[1]; })
          .join(" | ") || "No clicks yet";

        var rows = (data.recentClicks || []).map(function (c) {
          return "<tr>" +
            "<td>" + escapeHtml(new Date(c.clicked_at).toLocaleString()) + "</td>" +
            "<td>" + escapeHtml(c.country || "-") + "</td>" +
            "<td>" + escapeHtml(c.city || "-") + "</td>" +
            "<td>" + escapeHtml(c.referrer || "Direct") + "</td>" +
          "</tr>";
        }).join("");

        outBox.innerHTML =
          '<div class="stats-grid">' +
            '<div class="stat-tile"><div class="stat-label">Total Clicks</div><div class="stat-value">' + data.totalClicks + '</div></div>' +
            '<div class="stat-tile"><div class="stat-label">Short Code</div><div class="stat-value">' + escapeHtml(data.shortCode) + '</div></div>' +
          '</div>' +
          '<div class="list">' +
            '<h3>Destination</h3><p style="word-break:break-all;">' + escapeHtml(data.longUrl) + '</p>' +
            '<h3>Clicks by Country</h3><p>' + countries + '</p>' +
            '<h3>Recent Clicks</h3>' +
            (rows
              ? '<table><thead><tr><th>Time</th><th>Country</th><th>City</th><th>Referrer</th></tr></thead><tbody>' + rows + '</tbody></table>'
              : '<p>Click your short link first, then click View Stats again.</p>') +
          '</div>';

        outBox.style.display = "block";
      } catch (err) {
        errBox.className = "msg error";
        errBox.textContent = err.message || "Network error";
      }
    }

    document.getElementById("statsForm").addEventListener("submit", function (e) {
      e.preventDefault();
      loadStats(document.getElementById("statsCode").value);
    });
  </script>
</body>
</html>`;

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_KEY);

    // Serve the Web Dashboard on root
    if (request.method === "GET" && (path === "/" || path === "")) {
      return new Response(HTML_UI, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (path === "/favicon.ico") {
      return new Response(null, { status: 404 });
    }

    // 1. WRITE PATH: Shorten a URL
    if (request.method === "POST" && path === "/api/shorten") {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON body" }, 400);
      }

      const longUrl = body.url?.trim();
      const customCode = body.customCode?.trim();

      if (!longUrl || !isValidUrl(longUrl)) {
        return jsonResponse({ error: "Please provide a valid http/https URL" }, 400);
      }

      if (customCode && !/^[a-zA-Z0-9_-]{3,20}$/.test(customCode)) {
        return jsonResponse(
          { error: "Custom alias must be 3-20 letters, numbers, - or _" },
          400
        );
      }

      const maxAttempts = customCode ? 1 : 5;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const shortCode = customCode || generateBase62(6);

        const { error } = await supabase
          .from("urls")
          .insert({ short_code: shortCode, long_url: longUrl });

        if (!error) {
          return jsonResponse(
            {
              shortCode,
              shortUrl: `${url.origin}/${shortCode}`,
              longUrl,
            },
            201
          );
        }

        if (error.code === "23505") {
          if (customCode) {
            return jsonResponse({ error: "Custom alias is already taken" }, 409);
          }
          continue;
        }

        return jsonResponse({ error: error.message }, 500);
      }

      return jsonResponse({ error: "Could not generate a unique code" }, 500);
    }

    // 2. ANALYTICS PATH: Get click stats
    if (request.method === "GET" && path.startsWith("/api/stats/")) {
      const shortCode = path.replace("/api/stats/", "").trim();

      const { data: urlData, error: urlError } = await supabase
        .from("urls")
        .select("short_code, long_url, created_at")
        .eq("short_code", shortCode)
        .single();

      if (urlError || !urlData) {
        return jsonResponse({ error: "Short URL not found" }, 404);
      }

      const { data: clicks, error: clicksError } = await supabase
        .from("clicks")
        .select("country, city, referrer, clicked_at")
        .eq("short_code", shortCode)
        .order("clicked_at", { ascending: false });

      if (clicksError) {
        return jsonResponse({ error: clicksError.message }, 500);
      }

      const byCountry = {};
      const byReferrer = {};
      for (const click of clicks) {
        byCountry[click.country] = (byCountry[click.country] || 0) + 1;
        byReferrer[click.referrer] = (byReferrer[click.referrer] || 0) + 1;
      }

      return jsonResponse({
        shortCode: urlData.short_code,
        longUrl: urlData.long_url,
        createdAt: urlData.created_at,
        totalClicks: clicks.length,
        byCountry,
        byReferrer,
        recentClicks: clicks.slice(0, 10),
      });
    }

    if (path.startsWith("/api/")) {
      return jsonResponse({ error: "API route not found" }, 404);
    }

    // 3. FAST READ PATH: Redirect with Edge Caching + Async Analytics
    // 3. FAST READ PATH: Redirect with Cloudflare KV Edge Cache + Async Analytics
    if (request.method === "GET") {
      const shortCode = path.slice(1);
      let longUrl = null;
      let cacheStatus = env.URL_CACHE ? "MISS" : "BYPASS";

      if (env.URL_CACHE) {
        try {
          longUrl = await env.URL_CACHE.get(shortCode);
          if (longUrl) {
            cacheStatus = "HIT";
          }
        } catch (err) {
          cacheStatus = "BYPASS";
          console.error("KV read error:", err.message);
        }
      }

      if (!longUrl) {
        const { data, error } = await supabase
          .from("urls")
          .select("long_url")
          .eq("short_code", shortCode)
          .single();

        if (error || !data) {
          return new Response("Short URL not found", { status: 404 });
        }

        longUrl = data.long_url;

        if (env.URL_CACHE) {
          ctx.waitUntil(
            env.URL_CACHE.put(shortCode, longUrl, { expirationTtl: 86400 }).catch(
              (err) => console.error("KV write error:", err.message)
            )
          );
        }
      }

      ctx.waitUntil(
        supabase
          .from("clicks")
          .insert({
            short_code: shortCode,
            country: request.cf?.country || "Local",
            city: request.cf?.city || "Local",
            referrer: request.headers.get("referer") || "Direct",
          })
          .then(({ error }) => {
            if (error) console.error("Click log error:", error.message);
          })
      );

      return new Response(null, {
        status: 302,
        headers: {
          Location: longUrl,
          "X-Cache": cacheStatus,
          "Cache-Control": "no-store",
        },
      });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
};