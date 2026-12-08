/**
 * Same-origin proxy to the Google Apps Script backend.
 *
 * School web filters often block script.google.com, so the site calls
 * /api/sync on its own *.pages.dev domain and this function forwards the
 * request server-side. The Apps Script URL lives in the GOOGLE_SCRIPT_URL
 * secret (npx wrangler pages secret put GOOGLE_SCRIPT_URL ...).
 *
 * GET  /api/sync[?type=announcements]  -> forwarded with its query string
 * POST /api/sync                        -> body forwarded as text/plain
 */

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const MAX_BODY_BYTES = 100_000; // admin config is capped at ~45k by the backend

function reply(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: JSON_HEADERS });
}

async function forward(request, env, init) {
  const target = String(env.GOOGLE_SCRIPT_URL || "").trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(target)) {
    return reply({ ok: false, error: "proxy_not_configured" }, 500);
  }

  const url = new URL(target);
  url.search = new URL(request.url).search; // keep ?type=announcements etc.

  try {
    // Apps Script answers with a 302 to googleusercontent.com; follow it
    const upstream = await fetch(url, { ...init, redirect: "follow" });
    const text = await upstream.text();
    try {
      JSON.parse(text);
    } catch {
      // An HTML error page (e.g. a bad deployment) — don't pass it through
      return reply({ ok: false, error: "bad_upstream_response", status: upstream.status }, 502);
    }
    return new Response(text, { status: upstream.ok ? 200 : upstream.status, headers: JSON_HEADERS });
  } catch (err) {
    return reply({ ok: false, error: "upstream_unreachable" }, 502);
  }
}

export async function onRequestGet({ request, env }) {
  return forward(request, env, { method: "GET" });
}

export async function onRequestPost({ request, env }) {
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return reply({ ok: false, error: "too_large" }, 413);
  return forward(request, env, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body,
  });
}

export async function onRequest() {
  return reply({ ok: false, error: "method_not_allowed" }, 405);
}
