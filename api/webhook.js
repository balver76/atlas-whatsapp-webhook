import { randomUUID } from "node:crypto";
import { advance, saveShape } from "../lib/booking.js";
import { emailConfig, graphVersion } from "../lib/config.js";
import { redis, unlock } from "../lib/redis.js";

const sessionSeconds = 6 * 60 * 60;
const processedSeconds = 24 * 60 * 60;
const acknowledgement = "Thank you! Your booking request has been received. Our team will review your request and contact you to confirm availability and the booking details.";

async function sendText(to, message) {
  const result = await fetch("https://graph.facebook.com/" + graphVersion() + "/" + process.env.PHONE_NUMBER_ID + "/messages", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(4000),
    headers: { Authorization: "Bearer " + process.env.WA_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, text: { body: message } }),
  });
  if (!result.ok) console.error("whatsapp_reply_failed", result.status);
}

async function sendBookingEmail(customer, state) {
  const { from, to } = emailConfig();
  const text = [
    "New WhatsApp Booking Request", "", "Customer WhatsApp: " + customer,
    "Pickup: " + state.pickup, "Destination: " + state.dest,
    "Date/Time: " + state.datetime, "Passengers: " + state.pax,
  ].join("\n");
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(4000),
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json",
      "Idempotency-Key": "wa-booking/" + state.requestId,
    },
    body: JSON.stringify({ from, to: [to], subject: "New WhatsApp Booking Request - Atlas TaxiCabs", text }),
  });
  return result.ok;
}

const commit = "if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end " +
  "if ARGV[2] ~= '' then redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3]) end " +
  "if ARGV[4] ~= '' then redis.call('SET', KEYS[3], '1', 'EX', ARGV[4]) end return 1";

async function processMessage(msg) {
  const { from, id, type } = msg;
  if (!/^\d+$/.test(from || "") || !id || Date.now() / 1000 - Number(msg.timestamp) > 600) return;
  const stateKey = "wa:state:" + from;
  const lockKey = "wa:lock:" + from;
  const processed = "wa:processed:" + id;
  const owner = randomUUID();
  if (await redis(["SET", lockKey, owner, "EX", 60, "NX"]) !== "OK") {
    if (await redis(["GET", processed])) return;
    throw new Error("sender_busy");
  }

  try {
    if (await redis(["GET", processed])) return;
    const raw = await redis(["GET", stateKey]);
    const state = raw ? JSON.parse(raw) : null;
    const input = (msg.text?.body || "").trim();
    const now = Date.now();
    const save = async (next, finished) => {
      const stored = next ? JSON.stringify(saveShape(next)) : "";
      if (await redis(["EVAL", commit, 3, lockKey, stateKey, processed, owner, stored, sessionSeconds,
        finished ? processedSeconds : ""]) !== 1) throw new Error("lost_sender_lock");
    };

    let result;
    if (type === "text") result = advance(state, input, now);
    else if (state?.stage === "complete" || state?.stage === "cancelled") result = {};
    else result = { reply: "Please send a text message to continue. Reply RESTART to start again." };

    if (result.submit || (state?.stage === "pending" && /^yes[!.,]*$/i.test(input))) {
      const pending = result.submit ? saveShape({
        ...result.submit, stage: "pending", requestId: randomUUID(), startedAt: now,
      }) : state;
      // Keep ambiguous email retries within the provider's 24-hour deduplication window.
      if (now - pending.startedAt >= sessionSeconds * 1000) {
        result = { state: { stage: "complete" }, reply: "Please call 01920 282828 to check whether your request was received." };
      } else {
        if (result.submit) await save(pending, false);
        let accepted = false;
        try {
          accepted = await sendBookingEmail(from, pending);
        } catch {
          console.error("booking_email_delivery_unknown");
        }
        if (accepted) result = { state: { stage: "complete" }, reply: acknowledgement };
        else {
          console.error("booking_email_not_acknowledged");
          await sendText(from, "We couldn't verify receipt of your request. Reply YES to retry or call 01920 282828.");
          throw new Error("booking_email_unconfirmed");
        }
      }
    }

    await save(result.state, true);
    if (result.reply) await sendText(from, result.reply);
  } finally {
    try {
      await unlock(lockKey, owner);
    } catch {
      console.error("sender_lock_cleanup_failed");
    }
  }
}

export default async function handler(req, res) {
  const end = (status, body) => {
    res.statusCode = status;
    return res.end(body);
  };
  if (req.method === "GET") {
    const query = req.query || {};
    if (process.env.VERIFY_TOKEN && query["hub.mode"] === "subscribe" &&
        query["hub.verify_token"] === process.env.VERIFY_TOKEN) {
      return end(200, String(query["hub.challenge"] || ""));
    }
    return end(403, "Forbidden");
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return end(405, "Method Not Allowed");
  }
  try {
    for (const entry of req.body?.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const message of change.value?.messages ?? []) await processMessage(message);
      }
    }
    return end(200, "OK");
  } catch {
    console.error("whatsapp_webhook_processing_failed");
    return end(503, "Retry later");
  }
}
