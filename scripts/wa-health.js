import { pathToFileURL } from "node:url";

const ukTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", dateStyle: "medium", timeStyle: "long",
});

function outcome(code, body) {
  if (code === 200 && body?.status === "ok" &&
      body.checks?.redis === "ok" && body.checks?.whatsapp?.authentication === "ok") return "ok";
  if ([401, 403].includes(code) || body?.status === "authentication_configuration_failure") return "health_authentication";
  if (body?.status === "configuration_failure") return "application_configuration";
  if (body?.checks?.redis === "failed") return "redis";
  if (body?.checks?.whatsapp?.authentication === "failed") return "whatsapp_authentication";
  if (body?.status === "dependency_failure") return "whatsapp_provider";
  if (code === 429) return "health_check_busy";
  return "application";
}

export async function run(env = process.env, http = fetch) {
  const started = Date.now();
  const endpoint = "https://atlas-whatsapp-webhook.vercel.app/api/health";
  const heartbeat = env.HEALTHCHECKS_PING_URL || "";
  if (!/^https:\/\/hc-ping\.com\/[0-9a-f-]{36}$/i.test(heartbeat)) {
    return { status: "failure", component: "heartbeat_configuration", notification: "unavailable" };
  }
  let component = "scheduler_configuration";
  if (env.WA_HEALTH_URL === endpoint && env.HEALTH_CHECK_SECRET?.length >= 32) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await http(endpoint, {
          headers: { Authorization: "Bearer " + env.HEALTH_CHECK_SECRET },
          signal: AbortSignal.timeout(30000), redirect: "error",
        });
        const body = await response.json().catch(() => null);
        component = outcome(response.status, body);
      } catch {
        component = "application_unreachable_or_timeout";
      }
      if (!["application_unreachable_or_timeout", "health_check_busy"].includes(component)) break;
    }
  }
  const status = component === "ok" ? "ok" : "failure";
  const record = { status, component, timeUK: ukTime.format(started), durationMs: Date.now() - started };
  const message = [
    "Atlas WhatsApp Bot", record.timeUK, "Result: " + status, "Component: " + component,
    "Check the scheduled run history and the relevant provider status. Review the last successful ping in Healthchecks.",
  ].join("\n");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await http(heartbeat + (status === "ok" ? "" : "/fail"), {
        method: "POST", body: message, redirect: "error", signal: AbortSignal.timeout(5000),
      });
      if (response.ok) return { ...record, notification: "heartbeat_accepted" };
    } catch {
      // Missing heartbeat detection remains independent of the scheduler.
    }
  }
  return { ...record, notification: "heartbeat_delivery_failed" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const record = await run();
  console.log(JSON.stringify(record));
  if (record.status !== "ok" || record.notification !== "heartbeat_accepted") process.exitCode = 1;
}
