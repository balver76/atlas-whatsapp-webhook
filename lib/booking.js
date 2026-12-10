const london = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const monthNames = "january february march april may june july august september october november december".split(" ");
export const office = "For anything else please call 01920 282828.";
const pricing = "(Prices shown in WhatsApp apply only for Airports & Central London.)";
export const welcome = "Hi 👋 Welcome to Atlas Taxicabs!\n\nI'll help you with your booking request. Please answer each question one at a time.\n\n📍 Where would you like to be picked up from?";
export const start = /^(?:new booking|book a taxi|start again|restart|start|menu|hi|hello)$/i;
const singleVehicleGroupSize = 8;
const fields = ["pickup", "destination", "date", "time", "passengers", "confirm"];
const questions = {
  pickup: "Where would you like to be picked up from?",
  destination: "Where are you travelling to?",
  date: "What date are you travelling? For example, 26/01/2027 or 26 January 2027.",
  time: "What time would you like to travel? Use 24-hour time or include AM or PM, for example 18:30 or 6:30 pm. To choose a different date, reply CHANGE DATE.",
  passengers: "How many passengers are travelling?",
  confirm: "Please reply YES to submit your booking request or NO to cancel.",
};

function localParts(instant) {
  const p = Object.fromEntries(london.formatToParts(instant).map(({ type, value }) => [type, value]));
  return { date: [p.year, p.month, p.day].join("-"), time: [p.hour, p.minute].join(":") };
}

export function parseDate(input, now = Date.now()) {
  const numeric = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(input);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  const named = /^(\d{1,2}) ([a-z]+) (\d{4})$/i.exec(input);
  let day, month, year;
  if (numeric) [, day, month, year] = numeric;
  else if (iso) [, year, month, day] = iso;
  else if (named) {
    [, day, month, year] = named;
    month = monthNames.findIndex(name => [name, name.slice(0, 3)].includes(month.toLowerCase())) + 1;
  } else if (/^(today|tomorrow)$/i.test(input)) {
    const today = localParts(now).date;
    return input.toLowerCase() === "today" ? today :
      new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  } else return null;
  const date = [year, String(month).padStart(2, "0"), day.padStart(2, "0")].join("-");
  const parsed = new Date(date);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date && date >= localParts(now).date ? date : null;
}

export function parseTime(input, date, now = Date.now()) {
  const match = /^(\d{1,2})(?::([0-5]\d))?(?:\s*(am|pm))?$/i.exec(input);
  if (!match) return null;
  let [, hours, minutes, period] = match;
  hours = Number(hours);
  if (period) {
    if (hours < 1 || hours > 12) return null;
    hours = hours % 12 + (period.toLowerCase() === "pm" ? 12 : 0);
  } else if (!minutes || match[1].length !== 2 || hours > 23) return null;
  const time = [String(hours).padStart(2, "0"), minutes || "00"].join(":");
  const utc = Date.parse(date + "T" + time + ":00Z");
  if (!Number.isFinite(utc)) return null;
  const matches = [utc, utc - 3600000].filter(instant => {
    const local = localParts(instant);
    return local.date === date && local.time === time;
  });
  return matches.length === 1 && matches[0] > now ? { time, zone: matches[0] === utc ? "GMT" : "BST" } : null;
}

export function passengerCount(input) {
  const match = /^([1-9]\d*)(?:\s+(?:passengers?|people))?$/i.exec(String(input));
  const count = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(count) ? count : 0;
}

function isAddress(input) {
  const labels = new Set(Array.from(input.matchAll(/(?:^|[\n;,]|\s)(pickup|pick-up|from|destination|drop-off|to|date|time|passengers?|pax)\s*:/gi), match => match[1].toLowerCase()));
  if (labels.size > 1) return false;
  const lines = input.split(/\n|;|,(?=\s*(?:\d{1,2}:\d{2}|\d{1,2}[/.-]\d{1,2}|\d+\s+(?:passengers?|people|pax)))/i).map(line => line.trim()).filter(Boolean);
  const detail = /^(?:\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?(?:\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2}(?:\s*[ap]m)?|\d+\s+(?:passengers?|people|pax)|(?:date|time|passengers?|pax)\s*:.+)$/i;
  return lines.length > 0 && input.length <= 300 && !lines.some(line => detail.test(line)) &&
    !/^(?:yes|no|1|2|3|4)$/i.test(input);
}

export function nextField(state) {
  return fields.find(field => !({
    pickup: state.pickup, destination: state.dest, date: state.date,
    time: state.time, passengers: state.pax,
  })[field]);
}

export function normalize(state, now) {
  if (!state) return {};
  if (state.stage) return state;
  const result = { pickup: isAddress(state.pickup || "") ? state.pickup : "",
    dest: isAddress(state.dest || "") ? state.dest : "" };
  const combined = /^(.*?)\s+(\d{1,2}(?::\d{2})?(?:\s*[ap]m)?)$/i.exec(state.datetime?.trim() || "");
  if (combined) {
    result.date = parseDate(combined[1], now);
    const time = result.date && parseTime(combined[2], result.date, now);
    if (time) Object.assign(result, time);
  }
  const count = passengerCount(state.pax);
  if (count > 0) result.pax = count;
  return result;
}

export function saveShape(state) {
  const stage = state.stage || nextField(state);
  const step = { pickup: 1, destination: 2, date: 3, time: 3, passengers: 4, confirm: 5 }[stage] ?? 6;
  const datetime = state.date && state.time ? displayDate(state.date) + " " + state.time + " " + state.zone : "";
  return { ...state, stage, step, datetime };
}

function displayDate(date) {
  return date.split("-").reverse().join("/");
}

function summary(state) {
  return ["Please review your booking request.", "",
    "Pickup: " + state.pickup, "Destination: " + state.dest,
    "Date: " + displayDate(state.date), "Time: " + state.time + " " + state.zone,
    "Passengers: " + state.pax,
    ...(state.pax > singleVehicleGroupSize
      ? ["Your group may require multiple vehicles. The office will confirm availability."]
      : []),
    "", pricing, office, "", questions.confirm].join("\n");
}

export function advance(raw, input, now) {
  const state = normalize(raw, now);
  const command = input.toLowerCase().replace(/[!.,]+$/, "").trim();
  if (state.stage === "pending") return { reply: "Your request is awaiting submission. Please reply YES to retry, or call 01920 282828." };
  if (start.test(command)) return { state: {}, reply: welcome };
  if (["complete", "cancelled"].includes(state.stage)) return {};
  if ((!raw || raw.step === 0) && /^(?:thanks?|thank you(?: very much)?|ok(?:ay)?|cheers|👍.*|yes|no)$/.test(command)) return {};
  if (!raw) return { state: {}, reply: welcome };
  const field = nextField(state);
  if (command === "change date" && ["time", "passengers", "confirm"].includes(field)) {
    return { state: { ...state, stage: "date", date: null, time: null, zone: null }, reply: questions.date };
  }
  const updated = { ...state, stage: undefined };
  switch (field) {
    case "pickup":
    case "destination":
      if (!isAddress(input)) return { state: updated, reply: "Please send only the requested address. " + questions[field] };
      updated[field === "pickup" ? "pickup" : "dest"] = input;
      break;
    case "date":
      updated.date = parseDate(input, now);
      if (!updated.date) return { state: updated, reply: "Please enter a valid date that has not passed. " + questions.date };
      break;
    case "time": {
      const time = parseTime(input, state.date, now);
      if (!time) return { state: updated, reply: "That time is invalid, has passed or is ambiguous in the UK. " + questions.time };
      Object.assign(updated, time);
      break;
    }
    case "passengers":
      updated.pax = passengerCount(input);
      if (!updated.pax) return { reply: "Enter a whole number of at least 1. " + questions.passengers };
      break;
    case "confirm":
      if (command === "no") return { state: { stage: "cancelled" }, reply: "Request cancelled. Reply NEW BOOKING to start again." };
      if (!parseTime(state.time, state.date, now)) {
        const date = parseDate(state.date, now);
        return { state: { ...updated, date, time: null, zone: null }, reply: questions[date ? "time" : "date"] };
      }
      if (command === "yes" && raw.stage === "confirm") return { submit: updated };
      return { state: updated, reply: summary(updated) };
  }
  const next = nextField(updated);
  return { state: updated, reply: next === "confirm" ? summary(updated) : questions[next] };
}
