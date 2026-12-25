// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const pad = (n) => String(n).padStart(2, "0");
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toMs = (value) => (typeof value === "number" ? (value < 1e12 ? value * 1000 : value) : Date.parse(value));
export const newSlotId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Slot times are "HH:MM" or a sun time like "sunset" or "sunrise-00:30" (same format as the integration).
export const SUN_TIME_RE = /^(sunrise|sunset)(?:([+-])(\d{2}):([0-5]\d))?$/;
export const SUN_OFFSETS = [-120, -90, -60, -45, -30, -15, 0, 15, 30, 45, 60, 90, 120];
export const NOMINAL_SUN = { sunrise: 6 * 60, sunset: 18 * 60 };
export const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
};
export const fromMinutes = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export function parseSlotTime(value) {
  if (!value) return { kind: "none", offset: 0 };
  const m = SUN_TIME_RE.exec(value);
  if (!m) return { kind: "time", time: value, offset: 0 };
  const offset = m[2] ? (parseInt(m[3], 10) * 60 + parseInt(m[4], 10)) * (m[2] === "-" ? -1 : 1) : 0;
  return { kind: m[1], offset };
}
export function sunTimeValue(kind, offset) {
  if (!offset) return kind;
  const abs = Math.abs(offset);
  return `${kind}${offset < 0 ? "-" : "+"}${fromMinutes(abs)}`;
}
// Minutes after midnight on the given day, using today's sun times ({sunrise, sunset} as "HH:MM").
export function resolveSlotTime(value, sun) {
  const t = parseSlotTime(value);
  if (t.kind === "none") return null;
  if (t.kind === "time") return toMinutes(t.time);
  const base = sun && sun[t.kind];
  if (!base) return null;
  return Math.max(0, Math.min(23 * 60 + 59, toMinutes(base) + t.offset));
}
// Same rule as the integration: does the off time belong to the next day?
export function isOvernight(on, off) {
  if (!on || !off) return false;
  const a = parseSlotTime(on);
  const b = parseSlotTime(off);
  const aSun = a.kind === "sunrise" || a.kind === "sunset";
  const bSun = b.kind === "sunrise" || b.kind === "sunset";
  if (aSun && bSun) return NOMINAL_SUN[b.kind] + b.offset <= NOMINAL_SUN[a.kind] + a.offset;
  if (bSun) return b.kind === "sunrise" && on >= "12:00";
  if (aSun) return a.kind === "sunset" && off < "12:00";
  return off <= on;
}

// Electricity price from the Energy dashboard settings. Handles the flat grid entries
// of current Home Assistant versions and the older "flow_from" list.
export function findGridPrice(prefs) {
  const entries = [];
  for (const source of (prefs && prefs.energy_sources) || []) {
    if (source.type !== "grid") continue;
    entries.push(source);
    for (const flow of source.flow_from || []) entries.push(flow);
  }
  for (const entry of entries) {
    if (entry.entity_energy_price) return { entity: entry.entity_energy_price };
    if (typeof entry.number_energy_price === "number" && entry.number_energy_price > 0) {
      return { number: entry.number_energy_price };
    }
  }
  return null;
}

// Factor that turns a price sensor's unit into "currency per kWh".
export function priceFactor(unit) {
  const u = String(unit || "").toLowerCase().replace(/\s/g, "");
  let factor = /^(ct|cent|cents|¢|p)\//.test(u) ? 0.01 : 1;
  if (/\/mwh$/.test(u)) factor /= 1000;
  else if (/\/wh$/.test(u)) factor *= 1000;
  return factor;
}
export const errText = (err) => (err && (err.message || err.code)) || String(err);

// Folded sections are remembered in this browser (localStorage may be unavailable).
export const COLLAPSED_KEY = "plug-manager-collapsed";
export const loadCollapsed = () => {
  try {
    const data = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "{}");
    return { timer: !!data.timer, schedule: !!data.schedule };
  } catch (err) {
    return { timer: false, schedule: false };
  }
};
export const saveCollapsed = (state) => {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(state));
  } catch (err) {
    // not remembered, still works
  }
};

// Remaining time of a countdown as H:MM:SS.
export const fmtLeft = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
};

// The server sends short error codes (e.g. "plug_not_found"); translate the ones we know.
export const translateError = (err, t) => {
  const raw = errText(err);
  const key = `err_${raw}`;
  const text = t(key);
  return text === key ? raw : text;
};
export const clone = (value) => JSON.parse(JSON.stringify(value));

export function newCardId() {
  return `c${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}
