import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, parseDate, parseTime, welcome } from "../lib/booking.js";
import webhook from "../api/webhook.js";
import health from "../api/health.js";
import { run } from "../scripts/wa-health.js";

const now = Date.parse("2030-01-01T12:00Z");
const address = "Flat 4\n18 Example Road\nWare\nSG12 1AA";
const secret = "a".repeat(32);
const scheduler = {
  WA_HEALTH_URL: "https://atlas-whatsapp-webhook.vercel.app/api/health",
  WA_HEALTH_SECRET: secret,
  HEALTHCHECKS_PING_URL: "https://hc-ping.com/00000000-0000-0000-0000-000000000000",
};

function mock(t) {
  const original = globalThis.fetch;
  const originalNow = Date.now;
  const oldEnv = { ...process.env };
  t.after(() => {
    globalThis.fetch = original;
    Date.now = originalNow;
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key];
    Object.assign(process.env, oldEnv);
  });
  Date.now = () => now;
  delete process.env.WA_GRAPH_VERSION;
  Object.assign(process.env, {
    ...scheduler, KV_REST_API_URL: "https://redis.invalid", KV_REST_API_TOKEN: "mock-redis",
    RESEND_API_KEY: "re_mock", PHONE_NUMBER_ID: "123", WA_TOKEN: "mock-wa", VERIFY_TOKEN: "mock-verify",
  });
  const redis = new Map();
  const calls = [];
  const emails = new Map();
  const replies = [];
  const inject = {};
  globalThis.fetch = async (url, init) => {
    if (url === "https://redis.invalid") {
      const args = JSON.parse(init.body);
      calls.push(args);
      const [op, key, value, , , nx] = args;
      if (inject.redis === "down") throw new Error("mock-redis");
      if (op === "SET") {
        if (inject.redis === "write" && key.includes(":probe:")) return Response.json({ error: "mock-redis" });
        if (nx === "NX" && redis.has(key)) return Response.json({ result: null });
        redis.set(key, value);
        return Response.json({ result: "OK" });
      }
      if (op === "GET") {
        if (inject.redis && key.includes(":probe:")) {
          if (inject.redis === "first") inject.redis = null;
          throw new DOMException("mock-redis", "TimeoutError");
        }
        return Response.json({ result: redis.get(key) ?? null });
      }
      if (op === "DEL") return Response.json({ result: Number(redis.delete(key)) });
      if (value === 1) {
        const [, , , lock, owner] = args;
        return Response.json({ result: Number(redis.get(lock) === owner && redis.delete(lock)) });
      }
      const [, , , lock, state, processed, owner, saved, , finished] = args;
      if (redis.get(lock) !== owner) return Response.json({ result: 0 });
      if (saved && JSON.parse(saved).stage === "complete" && inject.completeWrite) {
        inject.completeWrite = false;
        throw new Error("mock Redis failure before completion write");
      }
      if (saved) redis.set(state, saved);
      if (finished) redis.set(processed, "1");
      return Response.json({ result: 1 });
    }
    if (url === "https://api.resend.com/emails") {
      const key = init.headers["Idempotency-Key"];
      assert.match(key, /^wa-booking\/[0-9a-f-]{36}$/);
      const payload = JSON.parse(init.body);
      if (emails.has(key)) assert.deepEqual(payload, emails.get(key));
      if (inject.rejectEmail) return new Response("mock-resend", { status: 429 });
      emails.set(key, payload);
      if (inject.email) {
        inject.email = false;
        throw new Error("lost response after acceptance");
      }
      return Response.json({ id: "mock" });
    }
    assert.match(url, /^https:\/\/graph.facebook.com\//);
    calls.push(["graph-url", url]);
    if (url.endsWith("/messages")) {
      replies.push(JSON.parse(init.body).text.body);
      return Response.json({});
    }
    calls.push(["meta", init.method]);
    if (inject.meta === "expired") {
      return Response.json({ error: { code: 190, message: "mock-wa" } }, { status: 400 });
    }
    return inject.meta ? new Response("mock-wa", { status: 403 }) : Response.json({ id: "123" });
  };
  return { redis, calls, emails, replies, inject };
}

async function request(handler, req) {
  const headers = new Map();
  const res = { headers, setHeader: (k, v) => headers.set(k, v), end(body) { this.body = body; } };
  await handler(req, res);
  return res;
}
let sequence = 0;
const stateKey = "wa:state:44000000000";
function send(body, id = String(++sequence), timestamp = now / 1000) {
  const msg = { from: "44000000000", id, timestamp, type: "text", text: { body } };
  return request(webhook, { method: "POST", body: {
    entry: [{ changes: [{ value: { messages: [msg] } }] }],
  } });
}
async function booking() {
  for (const item of ["hello", address, "Example Airport", "02/01/2030", "6:30 pm", "3 passengers"]) {
    assert.equal((await send(item)).statusCode, 200);
  }
}

test("sequential booking, office notices, email and post-booking intent", async t => {
  const { emails, replies } = mock(t);
  await booking();
  assert.equal(replies[0], welcome);
  for (const [index, question] of ["travelling to", "What date", "What time", "How many"].entries()) {
    assert.equal(replies[index + 1].split("?").length, 2);
    assert.ok(replies[index + 1].includes(question));
  }
  assert.match(replies[5], /Pickup: Flat 4[\s\S]*Destination: Example Airport\nDate: 02\/01\/2030\nTime: 18:30 GMT\nPassengers: 3/);
  assert.match(replies[5], /Airports & Central London/);
  assert.match(replies[5], /01920 282828/);
  await send("YES");
  assert.match(replies.at(-1), /request has been received.*confirm availability/);
  assert.equal(emails.size, 1);
  assert.match([...emails.values()][0].text, /02\/01\/2030 18:30 GMT/);
  for (const input of ["YES", "Thank you", "Thanks", "OK", "Okay", "Cheers", "Thank you very much", "👍"]) await send(input);
  assert.equal(replies.length, 7);
  assert.equal(emails.size, 1);
  await send("Book a taxi");
  assert.equal(replies.at(-1), welcome);
});

test("multi-field input is rejected while multiline postal addresses and prior answers survive", async t => {
  const { redis, replies } = mock(t);
  await send("hello");
  await send("Pickup: Example Road\nDestination: Example Airport\n18:30");
  assert.match(replies.at(-1), /only the requested address/);
  await send(address);
  await send("Example Airport\n01/01/2030\n3 passengers");
  assert.equal(JSON.parse(redis.get(stateKey)).pickup, address);
  assert.equal(JSON.parse(redis.get(stateKey)).dest, undefined);
});

test("calendar validation, missing time, UK midnight, GMT/BST gaps and overlaps", () => {
  for (const day of ["31/02/2030", "31/12/2029", "02/01"]) assert.equal(parseDate(day, now), null);
  assert.equal(parseDate("2 January 2030", now), "2030-01-02");
  assert.equal(parseDate("today", Date.parse("2030-07-01T23:10Z")), "2030-07-02");
  for (const time of ["", "6", "24:00", "11:59", "18:80"]) assert.equal(parseTime(time, "2030-01-01", now), null);
  assert.equal(parseTime("01:30", "2030-03-31", now), null);
  assert.equal(parseTime("01:30", "2030-10-27", now), null);
  assert.deepEqual(parseTime("6 am", "2030-03-31", now), { time: "06:00", zone: "BST" });
  assert.deepEqual(parseTime("13:00", "2030-01-01", now), { time: "13:00", zone: "GMT" });
  const incomplete = advance({ stage: "time", pickup: "Road A", dest: "Road B", date: "2030-01-02" }, "", now);
  assert.match(incomplete.reply, /What time/);
  assert.equal(incomplete.state.time, undefined);
});

test("invalid passenger counts stay at their step; NO cancels", async t => {
  const { emails, replies } = mock(t);
  for (const input of ["hello", address, "Example Airport", "tomorrow", "20:00"]) await send(input);
  for (const input of ["0", "-1", "1.5", "lots", "9007199254740992"]) {
    await send(input);
    assert.match(replies.at(-1), /whole number/);
  }
  await send("8");
  assert.match(replies.at(-1), /Passengers: 8/);
  await send("NO");
  await send("YES");
  assert.equal(emails.size, 0);
  assert.match(replies.at(-1), /cancelled/);
});

test("duplicate, simultaneous and old events cannot duplicate a booking email", async t => {
  const { emails, replies } = mock(t);
  await booking();
  await send("YES", "old", now / 1000 - 601);
  assert.equal(emails.size, 0);
  await Promise.all([send("YES", "a"), send("YES", "a"), send("YES", "b")]);
  await send("YES", "a");
  await send("YES", "b");
  assert.equal(emails.size, 1);
  assert.equal(replies.filter(reply => reply.includes("request has been received")).length, 1);
});

test("ambiguous email response retries with the same key", async t => {
  const { redis, emails, inject } = mock(t);
  await booking();
  inject.email = true;
  assert.equal((await send("YES", "retry")).statusCode, 503);
  assert.equal(JSON.parse(redis.get(stateKey)).stage, "pending");
  assert.equal((await send("YES", "retry")).statusCode, 200);
  assert.equal(emails.size, 1);
});

test("above eight, large groups can submit the full count without a price or availability promise", async t => {
  const { replies, emails } = mock(t);
  for (const size of [8, 9, 120]) {
    for (const input of ["New booking", address, "Example Airport", "tomorrow", "20:00", String(size)]) {
      await send(input);
    }
    const summary = replies.at(-1);
    assert.match(summary, new RegExp("Passengers: " + size + "\\b"));
    assert.equal(summary.includes("may require multiple vehicles"), size > 8);
    assert.equal(summary.includes("office will confirm availability"), size > 8);
    assert.doesNotMatch(summary, /£|vehicles (?:are|have been) (?:available|allocated)/i);
    await send("YES");
    assert.match([...emails.values()].at(-1).text, new RegExp("Passengers: " + size + "$"));
    assert.match(replies.at(-1), /contact you to confirm availability/);
  }
  assert.equal(emails.size, 3);
});

test("provider rejection does not acknowledge receipt, and a later YES can retry", async t => {
  const { redis, replies, emails, inject } = mock(t);
  await booking();
  inject.rejectEmail = true;
  assert.equal((await send("YES")).statusCode, 503);
  assert.equal(emails.size, 0);
  assert.match(replies.at(-1), /couldn't verify receipt/);
  assert.equal(JSON.parse(redis.get(stateKey)).stage, "pending");
  inject.rejectEmail = false;
  assert.equal((await send("YES")).statusCode, 200);
  assert.equal(emails.size, 1);
});

test("recover from a Redis failure after email acceptance without duplicating the email", async t => {
  const { redis, replies, emails, inject } = mock(t);
  await booking();
  inject.completeWrite = true;
  assert.equal((await send("YES", "confirm-retry")).statusCode, 503);
  assert.equal(emails.size, 1);
  assert.equal(JSON.parse(redis.get(stateKey)).stage, "pending");
  assert.doesNotMatch(replies.at(-1), /request has been received/);
  assert.equal((await send("YES", "confirm-retry")).statusCode, 200);
  assert.equal(emails.size, 1);
  assert.match(replies.at(-1), /request has been received/);
});

test("legacy pickup resumes at destination and a date correction preserves both addresses", async t => {
  const { redis, replies } = mock(t);
  redis.set(stateKey, JSON.stringify({ step: 2, pickup: address }));
  await send("Example Airport");
  await send("today");
  await send("11:00");
  assert.match(replies.at(-1), /invalid, has passed or is ambiguous/);
  await send("CHANGE DATE");
  await send("tomorrow");
  await send("07:00");
  await send("10");
  assert.match(replies.at(-1), /Pickup: Flat 4[\s\S]*Destination: Example Airport\nDate: 02\/01\/2030\nTime: 07:00 GMT\nPassengers: 10/);
});

test("expired completion does not turn a late acknowledgement into a booking", async t => {
  const { redis, replies } = mock(t);
  await booking();
  await send("YES");
  redis.delete(stateKey);
  const previous = replies.length;
  await send("Thanks!");
  assert.equal(replies.length, previous);
  assert.equal(redis.has(stateKey), false);
  await send("New booking");
  assert.equal(replies.at(-1), welcome);
});

test("legacy sessions retain addresses and reconfirm interpreted dates", async t => {
  const { redis, emails, replies } = mock(t);
  redis.set(stateKey, JSON.stringify({ step: 5, pickup: address, dest: "Airport", datetime: "02/01/2030 18:30", pax: "2" }));
  await send("YES");
  assert.equal(emails.size, 0);
  assert.match(replies.at(-1), /Time: 18:30 GMT/);
  await send("YES");
  assert.equal(emails.size, 1);
  redis.set(stateKey, JSON.stringify({ step: 4, pickup: address, dest: "Airport", datetime: "02/01/2030" }));
  await send("3");
  assert.match(replies.at(-1), /What date/);
  assert.equal(JSON.parse(redis.get(stateKey)).pickup, address);
});

test("GET webhook verification still supports the Meta challenge", async t => {
  mock(t);
  for (const [token, status] of [["mock-verify", 200], ["wrong", 403]]) {
    const res = await request(webhook, { method: "GET", query: {
      "hub.mode": "subscribe", "hub.verify_token": token, "hub.challenge": "42",
    } });
    assert.equal(res.statusCode, status);
    if (status === 200) assert.equal(res.body, "42");
  }
});

const check = (token = secret) => request(health, { method: "GET", headers: { authorization: "Bearer " + token } });

test("health probe uses short TTLs and deletes its key without touching sessions, bookings or sends", async t => {
  const { redis, calls, replies, emails } = mock(t);
  redis.set(stateKey, "preserved");
  const res = await check();
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers.get("Cache-Control"), "private, no-store");
  const payload = JSON.parse(res.body);
  assert.equal(payload.checks.redis, "ok");
  assert.equal(payload.checks.whatsapp.authentication, "ok");
  assert.ok(payload.unperformed.includes("whatsapp_message_delivery"));
  assert.ok(Number.isFinite(Date.parse(payload.timestamp)));
  assert.deepEqual(calls.map(item => item[0]), ["SET", "SET", "GET", "DEL", "EVAL", "graph-url", "meta"]);
  assert.match(calls[1][1], /^wa:health:probe:/);
  assert.deepEqual(calls[1].slice(3), ["EX", 45, "NX"]);
  assert.equal(calls[1][1], calls[2][1]);
  assert.equal(calls[2][1], calls[3][1]);
  assert.equal(calls[6][1], undefined);
  assert.deepEqual([...redis.entries()], [[stateKey, "preserved"]]);
  assert.equal(replies.length + emails.size, 0);
});

test("authorization and invalid or missing configuration prevent dependency requests", async t => {
  const { calls } = mock(t);
  assert.equal((await check("wrong")).statusCode, 401);
  delete process.env.WA_TOKEN;
  process.env.KV_REST_API_URL = "http://mock-redis.invalid";
  const res = await check();
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(res.body).configuration, [
    { name: "KV_REST_API_URL", status: "invalid" }, { name: "WA_TOKEN", status: "missing" },
  ]);
  assert.equal(calls.length, 0);
  assert.doesNotMatch(res.body, /mock-redis/);
});

for (const mode of ["down", "write", "timeout", "first", "meta"]) {
  test("health dependency outcome for " + mode, async t => {
    const { calls, redis, inject } = mock(t);
    if (mode === "meta") inject.meta = true;
    else inject.redis = mode;
    const res = await check();
    assert.equal(res.statusCode, mode === "first" ? 200 : 503);
    if (["timeout", "first"].includes(mode)) assert.equal(calls.filter(item => item[0] === "GET").length, 2);
    assert.equal(redis.size, 0);
    assert.doesNotMatch(res.body, /mock-(redis|wa)/);
  });
}

test("health auth uses WA_HEALTH_SECRET and fails closed when it is missing", async t => {
  const { calls } = mock(t);
  delete process.env.WA_HEALTH_SECRET;
  process.env.HEALTH_CHECK_SECRET = secret;
  const res = await check();
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(res.body), { status: "authentication_configuration_failure" });
  assert.equal(calls.length, 0);
});

test("supported Graph version defaults and overrides apply to both WhatsApp paths", async t => {
  const { calls } = mock(t);
  for (const version of ["v25.0", "v26.0"]) {
    if (version === "v26.0") process.env.WA_GRAPH_VERSION = version;
    assert.equal((await send("New booking")).statusCode, 200);
    assert.equal((await check()).statusCode, 200);
    const base = "https://graph.facebook.com/" + version + "/123";
    assert.deepEqual(calls.filter(call => call[0] === "graph-url").slice(-2), [
      ["graph-url", base + "/messages"], ["graph-url", base + "?fields=id"],
    ]);
  }
});

test("Graph 400 OAuth expiry is reported as sanitized authentication failure", async t => {
  const { inject } = mock(t);
  inject.meta = "expired";
  const res = await check();
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(res.body).checks.whatsapp, { connectivity: "ok", authentication: "failed" });
  assert.doesNotMatch(res.body, /mock-wa/);
});

test("concurrent health probes permit one writer", async t => {
  const { calls } = mock(t);
  const responses = await Promise.all([check(), check()]);
  assert.deepEqual(responses.map(item => item.statusCode).sort(), [200, 429]);
  assert.equal(calls.filter(item => item[0] === "SET" && item[1].includes(":probe:")).length, 1);
});

for (const [httpCode, body, component] of [
  [200, { status: "ok", checks: { redis: "ok", whatsapp: { authentication: "ok" } } }, "ok"],
  [503, { status: "dependency_failure", checks: { redis: "failed" } }, "redis"],
  [0, null, "application_unreachable_or_timeout"],
  [401, { status: "unauthorised" }, "health_authentication"],
  [503, { status: "configuration_failure" }, "application_configuration"],
]) {
  test("external scheduler heartbeat for " + component, async () => {
    let ping = 0;
    const record = await run(scheduler, async (url, init) => {
      if (url === scheduler.WA_HEALTH_URL) {
        if (!httpCode) throw new Error("network timeout");
        assert.equal(init.headers.Authorization, "Bearer " + secret);
        return Response.json(body, { status: httpCode });
      }
      ping++;
      assert.equal(url, scheduler.HEALTHCHECKS_PING_URL + (component === "ok" ? "" : "/fail"));
      assert.match(init.body, /Atlas WhatsApp Bot/);
      assert.ok(!init.body.includes(secret));
      return new Response("OK");
    });
    assert.equal(ping, 1);
    assert.equal(record.component, component);
    assert.equal(record.notification, "heartbeat_accepted");
  });
}

test("heartbeat delivery failures retry twice and are recorded without the URL", async () => {
  let attempts = 0;
  const record = await run({ ...scheduler, WA_HEALTH_SECRET: "" }, async () => {
    attempts++;
    return new Response("failure", { status: 503 });
  });
  assert.equal(attempts, 2);
  assert.equal(record.component, "scheduler_configuration");
  assert.equal(record.notification, "heartbeat_delivery_failed");
  assert.ok(!JSON.stringify(record).includes(scheduler.HEALTHCHECKS_PING_URL));
});


test("external endpoint timeouts are bounded and independently signalled", async () => {
  let requests = 0;
  const result = await run(scheduler, async (url, init) => {
    assert.ok(init.signal instanceof AbortSignal);
    if (url === scheduler.WA_HEALTH_URL) {
      requests++;
      throw new DOMException("synthetic timeout", "TimeoutError");
    }
    assert.equal(url, scheduler.HEALTHCHECKS_PING_URL + "/fail");
    assert.match(init.body, /application_unreachable_or_timeout/);
    return new Response("OK");
  });
  assert.equal(requests, 2);
  assert.equal(result.status, "failure");
  assert.equal(result.notification, "heartbeat_accepted");
});
