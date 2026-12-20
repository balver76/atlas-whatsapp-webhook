import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { emailConfig, graphVersion } from "../lib/config.js";
import { redis, unlock } from "../lib/redis.js";

const lock = "wa:health:lease";

function config() {
  const { from, to } = emailConfig();
  const nonblank = value => Boolean(value?.trim());
  const validEmail = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
  const validRedisUrl = value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
    } catch {
      return false;
    }
  };
  const check = (name, value, valid = nonblank) =>
    !nonblank(value) ? { name, status: "missing" } :
      !valid(value) ? { name, status: "invalid" } : null;
  return [
    check("KV_REST_API_URL", process.env.KV_REST_API_URL, validRedisUrl),
    check("KV_REST_API_TOKEN", process.env.KV_REST_API_TOKEN),
    check("VERIFY_TOKEN", process.env.VERIFY_TOKEN),
    check("WA_TOKEN", process.env.WA_TOKEN),
    check("PHONE_NUMBER_ID", process.env.PHONE_NUMBER_ID, value => /^\d+$/.test(value)),
    check("WA_GRAPH_VERSION", graphVersion(), value => /^v\d+\.\d+$/.test(value)),
    check("RESEND_API_KEY", process.env.RESEND_API_KEY, value => /^re_[a-z0-9_-]+$/i.test(value)),
    check("EMAIL_FROM", from, value => validEmail.test(value.match(/<([^<>]+)>$/)?.[1] || value)),
    check("BOOKING_EMAIL_TO", to, value => validEmail.test(value)),
  ].filter(Boolean);
}

async function probeRedis() {
  const value = randomUUID();
  if (await redis(["SET", lock, value, "EX", 45, "NX"]) !== "OK") return "busy";
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const key = "wa:health:probe:" + randomUUID();
      let matched = false;
      try {
        if (await redis(["SET", key, value, "EX", 45, "NX"]) !== "OK") throw new Error("write");
        matched = await redis(["GET", key]) === value;
      } catch {
        // The cleanup also runs when the write succeeded but its response was lost.
      }
      try {
        const removed = await redis(["DEL", key]);
        if (matched && removed === 1) return "ok";
      } catch {
        // The temporary key still expires.
      }
    }
    return "failed";
  } finally {
    await unlock(lock, value);
  }
}

async function probeWhatsApp() {
  try {
    const id = process.env.PHONE_NUMBER_ID;
    const result = await fetch("https://graph.facebook.com/" + graphVersion() + "/" + id + "?fields=id", {
      headers: { Authorization: "Bearer " + process.env.WA_TOKEN },
      signal: AbortSignal.timeout(4000), redirect: "error",
    });
    if (result.status === 401 || result.status === 403) return { connectivity: "ok", authentication: "failed" };
    if (!result.ok) {
      const body = await result.json().catch(() => null);
      const code = body?.error?.code;
      if ([104, 190, 200].includes(code)) return { connectivity: "ok", authentication: "failed" };
      return { connectivity: "ok", authentication: "unverified", phoneLookup: "failed" };
    }
    return { connectivity: "ok", authentication: (await result.json()).id === id ? "ok" : "failed" };
  } catch {
    return { connectivity: "failed", authentication: "unverified" };
  }
}

export default async function health(req, res) {
  const started = Date.now();
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/json");
  const send = (code, result) => {
    res.statusCode = code;
    return res.end(JSON.stringify(result));
  };
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(405, { status: "method_not_allowed" });
  }
  const secret = process.env.WA_HEALTH_SECRET;
  if (!secret || secret.length < 32) return send(503, { status: "authentication_configuration_failure" });
  const actual = Buffer.from(typeof req.headers?.authorization === "string" ? req.headers.authorization : "");
  const expected = Buffer.from("Bearer " + secret);
  const legacy = actual.length === expected.length && timingSafeEqual(actual, expected);
  // Digest of the dedicated VPS Authorization header. The random token stays on the VPS.
  const digest = Buffer.from("d53e2f2a80cc43b1c33ec2b89707e3224fa025ce972f353b4fb782cf716f7c37", "hex");
  const vps = digest.length === 32 && actual.length === 71 &&
    timingSafeEqual(createHash("sha256").update(actual).digest(), digest);
  if (!legacy && !vps) {
    return send(401, { status: "unauthorised" });
  }
  const report = (code, result) => {
    const record = {
      ...result, timestamp: new Date(started).toISOString(), durationMs: Date.now() - started,
      unperformed: ["whatsapp_message_delivery", "email_authentication", "email_delivery"],
    };
    console.info("wa_health", JSON.stringify(record));
    return send(code, record);
  };
  try {
    const configuration = config();
    if (configuration.length) return report(503, { status: "configuration_failure", configuration });
    const redisStatus = await probeRedis().catch(() => "failed");
    if (redisStatus === "busy") return report(429, { status: "busy" });
    const whatsapp = await probeWhatsApp();
    const checks = { configuration: "ok", redis: redisStatus, whatsapp };
    const ok = redisStatus === "ok" && whatsapp.authentication === "ok";
    return report(ok ? 200 : 503, { status: ok ? "ok" : "dependency_failure", checks });
  } catch {
    return report(500, { status: "application_failure" });
  }
}
