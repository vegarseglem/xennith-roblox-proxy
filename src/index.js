export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. Proxy thumbnail headshot Roblox (dengan cache 1 jam)
    if (request.method === "GET" && url.pathname === "/v1/users/avatar-headshot") {
      const userIds = url.searchParams.get("userIds");
      if (!userIds || !/^\d+(,\d+)*$/.test(userIds)) {
        return new Response(JSON.stringify({ error: "Invalid userIds" }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      }

      const size = url.searchParams.get("size") || "420x420";
      const format = url.searchParams.get("format") || "Png";
      const isCircular = url.searchParams.get("isCircular") || "false";
      const target = `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userIds}&size=${encodeURIComponent(size)}&format=${encodeURIComponent(format)}&isCircular=${encodeURIComponent(isCircular)}`;

      const cache = caches.default;
      const cacheKey = new Request(target, { method: "GET" });
      let res = await cache.match(cacheKey);

      if (!res) {
        const upstream = await fetch(target, { headers: { accept: "application/json" } });
        const body = await upstream.text();
        res = new Response(body, {
          status: upstream.status,
          headers: {
            "content-type": "application/json",
            "cache-control": "public, max-age=3600",
          },
        });
        if (upstream.ok) {
          ctx.waitUntil(cache.put(cacheKey, res.clone()));
        }
      }
      return res;
    }

    // 2. Relay webhook Discord (Feedback & Donasi)
    if (
      request.method === "POST" &&
      (url.pathname === "/webhook" || url.pathname === "/webhook/donation")
    ) {
      const auth = request.headers.get("x-proxy-key");
      if (env.PROXY_KEY && auth !== env.PROXY_KEY) {
        return new Response("Unauthorized", { status: 401 });
      }

      const isDonation =
        url.pathname === "/webhook/donation" || url.searchParams.get("type") === "donation";
      const targetWebhook = isDonation
        ? env.DONATION_WEBHOOK_URL || env.DISCORD_WEBHOOK_URL
        : env.DISCORD_WEBHOOK_URL;

      if (!targetWebhook) {
        return new Response("Missing webhook secret", { status: 500 });
      }

      const payload = await request.text();
      const discordRes = await fetch(targetWebhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
      });

      return new Response(await discordRes.text(), { status: discordRes.status });
    }

    return new Response("Not Found", { status: 404 });
  },
};
