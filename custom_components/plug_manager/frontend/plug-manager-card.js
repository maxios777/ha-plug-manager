/*
 * Plug Manager card for Home Assistant
 * https://github.com/ESDN83/ha-plug-manager  (MIT License)
 *
 * Plain JavaScript, no build step. Needs the "Plug Manager" integration,
 * which serves this file and stores all settings.
 */
(() => {
  const CARD_VERSION = "1.2.2";
  const CARD_TAG = "plug-manager-card";
  const EDITOR_TAG = "plug-manager-card-editor";
  if (customElements.get(CARD_TAG)) return;

  // ------------------------------------------------------------------
  // Translations
  // ------------------------------------------------------------------
  const LANG_URL = "/api/plug_manager/lang/";
  const I18N = {}; // filled from the "common" section of translations/<code>.json
  function newCardId() {
    return `c${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  }
  const I18N_LOADING = {};

  function langCode(lang) {
    return String(lang || "en").split("-")[0].toLowerCase();
  }

  // Loads the card texts (translations/<code>.json, section "common") once; a missing file simply falls back to English.
  function loadLang(lang) {
    const code = langCode(lang);
    if (!I18N_LOADING[code]) {
      I18N_LOADING[code] = fetch(`${LANG_URL}${code}.json?v=${CARD_VERSION}`, { cache: "no-cache" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.common) I18N[code] = data.common;
          return !!(data && data.common);
        })
        .catch(() => false);
    }
    return I18N_LOADING[code];
  }

  loadLang("en");

  const PLATFORM_LABELS = {
    zha: "Zigbee", mqtt: "MQTT", matter: "Matter", fritzbox: "FRITZ!DECT", shelly: "Shelly",
    tasmota: "Tasmota", tplink: "TP-Link", tapo: "Tapo", tuya: "Tuya", localtuya: "Local Tuya",
    tuya_local: "Tuya Local", zwave_js: "Z-Wave", esphome: "ESPHome", hue: "Hue", deconz: "deCONZ",
    homekit_controller: "HomeKit", tradfri: "IKEA", switchbot: "SwitchBot", sonoff: "Sonoff",
    mystrom: "myStrom", wemo: "WeMo", xiaomi_miio: "Xiaomi", meross_lan: "Meross",
    meross_cloud: "Meross", smartthings: "SmartThings", homematicip_cloud: "Homematic IP",
  };

  const VALUE_KINDS = ["power", "energy", "voltage", "current", "temperature"];
  const RESTORE_ORDER = ["off", "on", "previous"];

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const svg = (body, size = 20) =>
    `<svg class="i" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const ICON = {
    plug: svg('<path d="M9 2v6M15 2v6"/><path d="M6 8h12v4a6 6 0 0 1-12 0V8z"/><path d="M12 18v4"/>', 22),
    shield: '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M21,11C21,16.55 17.16,21.74 12,23C6.84,21.74 3,16.55 3,11V5L12,1L21,5V11M12,21C15.75,20 19,15.54 19,11.22V6.3L12,3.18L5,6.3V11.22C5,15.54 8.25,20 12,21M14.8,11V9.5C14.8,8.1 13.4,7 12,7C10.6,7 9.2,8.1 9.2,9.5V11C8.6,11 8,11.6 8,12.2V15.7C8,16.4 8.6,17 9.2,17H14.7C15.4,17 16,16.4 16,15.8V12.3C16,11.6 15.4,11 14.8,11M13.5,11H10.5V9.5C10.5,8.7 11.2,8.2 12,8.2C12.8,8.2 13.5,8.7 13.5,9.5V11Z"/></svg>',
    lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 22),
    down: svg('<path d="M6 9l6 6 6-6"/>'),
    up: svg('<path d="M6 15l6-6 6 6"/>'),
    timer: svg('<circle cx="12" cy="14" r="7"/><path d="M12 10v4l2 1M9 3h6M12 3v4"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    bolt: svg('<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>', 18),
    trash: svg('<path d="M4 7h16M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>', 18),
    sliders: svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  };

  const pad = (n) => String(n).padStart(2, "0");
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toMs = (value) => (typeof value === "number" ? (value < 1e12 ? value * 1000 : value) : Date.parse(value));
  const newSlotId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // Slot times are "HH:MM" or a sun time like "sunset" or "sunrise-00:30" (same format as the integration).
  const SUN_TIME_RE = /^(sunrise|sunset)(?:([+-])(\d{2}):([0-5]\d))?$/;
  const SUN_OFFSETS = [-120, -90, -60, -45, -30, -15, 0, 15, 30, 45, 60, 90, 120];
  const NOMINAL_SUN = { sunrise: 6 * 60, sunset: 18 * 60 };
  const toMinutes = (hhmm) => {
    const [h, m] = String(hhmm).split(":").map(Number);
    return h * 60 + m;
  };
  const fromMinutes = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
  function parseSlotTime(value) {
    if (!value) return { kind: "none", offset: 0 };
    const m = SUN_TIME_RE.exec(value);
    if (!m) return { kind: "time", time: value, offset: 0 };
    const offset = m[2] ? (parseInt(m[3], 10) * 60 + parseInt(m[4], 10)) * (m[2] === "-" ? -1 : 1) : 0;
    return { kind: m[1], offset };
  }
  function sunTimeValue(kind, offset) {
    if (!offset) return kind;
    const abs = Math.abs(offset);
    return `${kind}${offset < 0 ? "-" : "+"}${fromMinutes(abs)}`;
  }
  // Minutes after midnight on the given day, using today's sun times ({sunrise, sunset} as "HH:MM").
  function resolveSlotTime(value, sun) {
    const t = parseSlotTime(value);
    if (t.kind === "none") return null;
    if (t.kind === "time") return toMinutes(t.time);
    const base = sun && sun[t.kind];
    if (!base) return null;
    return Math.max(0, Math.min(23 * 60 + 59, toMinutes(base) + t.offset));
  }
  // Same rule as the integration: does the off time belong to the next day?
  function isOvernight(on, off) {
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
  function findGridPrice(prefs) {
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
  function priceFactor(unit) {
    const u = String(unit || "").toLowerCase().replace(/\s/g, "");
    let factor = /^(ct|cent|cents|¢|p)\//.test(u) ? 0.01 : 1;
    if (/\/mwh$/.test(u)) factor /= 1000;
    else if (/\/wh$/.test(u)) factor *= 1000;
    return factor;
  }
  const errText = (err) => (err && (err.message || err.code)) || String(err);

  // Folded sections are remembered in this browser (localStorage may be unavailable).
  const COLLAPSED_KEY = "plug-manager-collapsed";
  const loadCollapsed = () => {
    try {
      const data = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "{}");
      return { timer: !!data.timer, schedule: !!data.schedule };
    } catch (err) {
      return { timer: false, schedule: false };
    }
  };
  const saveCollapsed = (state) => {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(state));
    } catch (err) {
      // not remembered, still works
    }
  };

  // Remaining time of a countdown as H:MM:SS.
  const fmtLeft = (ms) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const pad = (n) => String(n).padStart(2, "0");
    return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  };

  // The server sends short error codes (e.g. "plug_not_found"); translate the ones we know.
  const translateError = (err, t) => {
    const raw = errText(err);
    const key = `err_${raw}`;
    const text = t(key);
    return text === key ? raw : text;
  };
  const clone = (value) => JSON.parse(JSON.stringify(value));

  // ------------------------------------------------------------------
  // Tiny DOM morphing: keeps focus, cursor position and scroll while re-rendering.
  // ------------------------------------------------------------------
  const sameNode = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName;
  const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute("data-key") : null);

  function morphNode(from, to, active) {
    if (from.nodeType === 3 || from.nodeType === 8) {
      if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
      return;
    }
    for (const attr of Array.from(from.attributes)) {
      if (!to.hasAttribute(attr.name)) from.removeAttribute(attr.name);
    }
    for (const attr of Array.from(to.attributes)) {
      if (from.getAttribute(attr.name) !== attr.value) from.setAttribute(attr.name, attr.value);
    }
    if (from.nodeName === "INPUT") {
      if (from !== active) {
        if (from.type === "checkbox") from.checked = to.hasAttribute("checked");
        else {
          const value = to.getAttribute("value") ?? "";
          if (from.value !== value) from.value = value;
        }
      }
      return;
    }
    morphChildren(from, to, active);
    if (from.nodeName === "SELECT" && from !== active) {
      const selected = to.querySelector("option[selected]");
      const value = selected ? selected.getAttribute("value") : "";
      if (from.value !== value) from.value = value;
    }
  }

  function morphChildren(fromParent, toParent, active) {
    const toKids = Array.from(toParent.childNodes);
    const keyed = new Map();
    for (const node of Array.from(fromParent.childNodes)) {
      const key = keyOf(node);
      if (key) keyed.set(key, node);
    }
    let cursor = fromParent.firstChild;
    for (const toNode of toKids) {
      const key = keyOf(toNode);
      let match = null;
      if (key) {
        match = keyed.get(key) || null;
        if (match && !sameNode(match, toNode)) match = null;
        if (match) keyed.delete(key);
      } else if (cursor && !keyOf(cursor) && sameNode(cursor, toNode)) {
        match = cursor;
      }
      if (match) {
        if (match === cursor) cursor = cursor.nextSibling;
        else fromParent.insertBefore(match, cursor);
        morphNode(match, toNode, active);
      } else {
        fromParent.insertBefore(toNode, cursor);
      }
    }
    while (cursor) {
      const next = cursor.nextSibling;
      fromParent.removeChild(cursor);
      cursor = next;
    }
  }

  // ------------------------------------------------------------------
  // Styles
  // ------------------------------------------------------------------
  const STYLES = `
    :host { display: block; }
    ha-card { display: block; container: pmcard / inline-size; overflow: hidden; }
    .root {
      --pm-accent: var(--pm-accent-override, var(--primary-color, #1f5fd1));
      --pm-on-accent: var(--pm-on-accent-override, var(--text-primary-color, #ffffff));
      --pm-text: var(--primary-text-color, #1b1f24);
      --pm-muted: var(--secondary-text-color, #5b6470);
      --pm-border: var(--divider-color, rgba(0, 0, 0, 0.12));
      --pm-surface: var(--secondary-background-color, #f3f4f6);
      --pm-card: var(--ha-card-background, var(--card-background-color, #ffffff));
      --pm-active: var(--state-switch-active-color, var(--amber-color, #ffc107));
      --pm-danger: var(--error-color, #db4437);
      --pm-radius: 14px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      color: var(--pm-text);
    }
    button, input, select { font: inherit; color: inherit; }
    option, optgroup { color: var(--pm-text); background: var(--pm-card); }
    button { cursor: pointer; }
    button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--pm-accent); outline-offset: 2px; }
    .i { flex: none; display: block; }
    h2, h3, p { margin: 0; }
    .head { display: flex; align-items: flex-start; gap: 8px; }
    .head-text { flex: 1; min-width: 0; }
    .title { font-size: 1.3rem; font-weight: 600; line-height: 1.3; }
    .sub { color: var(--pm-muted); font-size: 0.9rem; }
    .icon-btn { flex: none; width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center;
      border-radius: 12px; border: 1px solid var(--pm-border); background: transparent; color: var(--pm-muted); padding: 0; }
    .icon-btn:hover { background: var(--pm-surface); }
    .btn { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--pm-border); background: var(--pm-card);
      font-size: 0.9rem; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
    .btn.primary { background: var(--pm-accent); border-color: var(--pm-accent); color: var(--pm-on-accent); }
    .btn.dashed { border-style: dashed; color: var(--pm-accent); align-self: flex-start; }
    .error { border-radius: 10px; padding: 8px 12px; background: color-mix(in srgb, var(--pm-danger) 12%, transparent);
      color: var(--pm-danger); font-size: 0.85rem; }
    .msg, .muted { color: var(--pm-muted); font-size: 0.9rem; }
    .small { font-size: 0.78rem; }
    .foot { font-size: 0.78rem; color: var(--pm-muted); }

    .plugs { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr); }
    @container pmcard (min-width: 900px) {
      .plugs { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
      .plug.expanded { grid-column: 1 / -1; }
    }
    .plug { border: 1px solid var(--pm-border); border-radius: var(--pm-radius); background: var(--pm-card); min-width: 0; }
    .plug-head { display: flex; align-items: center; gap: 4px; padding: 6px 6px 6px 10px; }
    .plug-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 0;
      border: 0; background: none; text-align: left; }
    .plug-icon { flex: none; width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center;
      justify-content: center; background: var(--pm-surface); color: var(--pm-muted); }
    .plug-icon.on { background: color-mix(in srgb, var(--pm-active) 22%, transparent); color: var(--pm-active); }
    .plug-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .plug-name { font-weight: 600; font-size: 1rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .plug-status { font-size: 0.85rem; color: var(--pm-muted); }
    .pm-power { display: inline-block; padding: 1px 8px; border-radius: 8px; background: rgba(128, 128, 128, 0.2); color: var(--primary-text-color); font-weight: 500; white-space: nowrap; }
    .chev { color: var(--pm-muted); display: flex; }
    .lock { flex: none; width: 56px; height: 44px; display: flex; align-items: center; justify-content: center; color: var(--pm-muted); }

    .sw { flex: none; width: 56px; height: 44px; display: inline-flex; align-items: center; justify-content: center;
      border: 0; background: none; padding: 0; }
    .sw .track { position: relative; width: 44px; height: 24px; border-radius: 12px;
      background: color-mix(in srgb, var(--pm-text) 42%, transparent); transition: background 0.15s; }
    .sw .knob { position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%; background: #fff;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); transition: left 0.15s; }
    .sw.on .track { background: var(--pm-accent); }
    .sw.on .knob { left: 22px; }
    .sw ha-switch { pointer-events: none; }
    .sched-fields { display: contents; }
    .sched-fields:disabled :is(button, input, select, .check) { opacity: .45; cursor: default; }
    .sw:disabled { opacity: .4; cursor: default; }

    .detail { display: grid; grid-template-columns: minmax(0, 1fr); border-top: 1px solid var(--pm-border); }
    @container pmcard (min-width: 640px) {
      .detail.two { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
      .detail.two .col-b { border-left: 1px solid var(--pm-border); }
    }
    /* Look of an opened plug (option "expand_style"):
       panel  = tinted panel with cards inside;
       accent = panel + colour bar on the left + tinted header + more air and a shadow.
       Only translucent overlays are used (no solid theme colours), so glass/transparent themes keep
       their see-through look, and overflow:hidden makes every inner part follow the rounded corners. */
    .plug.expanded.st-panel, .plug.expanded.st-accent { overflow: hidden; }
    .plug.expanded.st-panel .detail, .plug.expanded.st-accent .detail { background: color-mix(in srgb, var(--pm-text) 5%, transparent);
      padding: 10px; gap: 10px; }
    .plug.expanded.st-panel .detail.two .col-b, .plug.expanded.st-accent .detail.two .col-b { border-left: 0; }
    .plug.expanded.st-panel .col, .plug.expanded.st-accent .col { gap: 10px; }
    .plug.expanded.st-panel .sec, .plug.expanded.st-accent .sec { background: color-mix(in srgb, var(--pm-card) 70%, transparent);
      border: 1px solid var(--pm-border); border-radius: 12px; }
    .plug.expanded.st-panel .sec + .sec, .plug.expanded.st-accent .sec + .sec { border-top: 1px solid var(--pm-border); }
    .plug.expanded.st-accent { margin: 6px 0; border-left: 5px solid var(--pm-accent);
      box-shadow: 0 4px 16px color-mix(in srgb, var(--pm-text) 14%, transparent); }
    .plug.expanded.st-accent .plug-head { padding-left: 12px; background: color-mix(in srgb, var(--pm-accent) 8%, transparent); }
    .plug.expanded.st-accent .detail { padding: 14px 14px 14px 16px; gap: 14px; }
    .plug.expanded.st-accent .col { gap: 14px; }
    .col { container: pmcol / inline-size; min-width: 0; display: flex; flex-direction: column; }
    .sec { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
    .sec + .sec { border-top: 1px solid var(--pm-border); }
    .sec-head { display: flex; align-items: center; gap: 8px; min-height: 32px; }
    .sec-head h3 { font-size: 0.95rem; font-weight: 700; flex: 1; min-width: 0; }
    .sec-title { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 0; border: 0; background: none;
      color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .sec-title > span:first-of-type { flex: 1; min-width: 0; }
    .sec-chev { display: flex; color: var(--pm-muted); transition: transform 0.15s; }
    .sec-chev.open { transform: rotate(180deg); }
    .badge { font-size: 0.75rem; color: var(--pm-muted); }
    .badge.err { color: var(--pm-danger); }
    .lbl { font-size: 0.75rem; font-weight: 600; color: var(--pm-muted); }
    .val { font-size: 0.95rem; font-weight: 500; overflow-wrap: anywhere; }
    .row { display: flex; align-items: center; gap: 8px; }
    .row.wrap { flex-wrap: wrap; }
    .grow { flex: 1; min-width: 0; }
    .input { height: 44px; box-sizing: border-box; border: 1px solid var(--pm-border); border-radius: 10px; padding: 0 10px;
      background: var(--pm-card); width: 100%; min-width: 0; }
    .two-fields { display: flex; gap: 10px; }
    .field { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }

    .timer-row { display: flex; align-items: flex-start; gap: 10px; }
    .tfield { display: flex; flex-direction: column; align-items: center; gap: 2px; }
    .tnum { width: 76px; padding: 0; text-align: center; font-size: 1.5rem; font-weight: 600; font-variant-numeric: tabular-nums; }
    .tnum:disabled { opacity: 0.6; }
    .tcolon { height: 44px; display: flex; align-items: center; font-size: 1.5rem; font-weight: 700; }
    .slots { display: flex; flex-direction: column; gap: 8px; }
    .slots.dim { opacity: 0.55; }
    .slot { background: var(--pm-surface); border-radius: 12px; padding: 10px; display: grid; gap: 10px; }
    .slot-times { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 6.2em); gap: 6px; align-items: center; }
    .slot-times .input { padding: 0 2px 0 7px; font-size: 0.875rem; }
    .trow { display: contents; }
    .tl { min-width: 1.9em; }
    .sun-hint { grid-column: 1 / -1; margin: 0; }
    .slot-days { display: flex; align-items: center; gap: 6px; }
    .slot-days .days { flex: 1; min-width: 0; }
    .days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
    .day { height: 40px; border: 0; border-radius: 9px; padding: 0; font-size: 0.8rem; font-weight: 600;
      background: color-mix(in srgb, var(--pm-text) 9%, transparent); }
    .day.on { background: var(--pm-accent); color: var(--pm-on-accent); }
    @container pmcol (min-width: 780px) {
      .slot { grid-template-columns: minmax(0, 340px) minmax(0, 1fr); align-items: center; column-gap: 16px; }
    }
    .check { display: flex; align-items: center; gap: 10px; min-height: 44px; font-size: 0.9rem; cursor: pointer; }
    .check input { width: 20px; height: 20px; margin: 0; flex: none; accent-color: var(--pm-accent); }

    .tiles { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }
    .tile { text-align: left; border: 2px solid transparent; background: var(--pm-surface); border-radius: 12px;
      padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; min-height: 60px; min-width: 0; }
    .tile.sel { border-color: var(--pm-accent); }
    .tile-val { font-size: 1.1rem; font-weight: 700; overflow-wrap: anywhere; }
    .tile-sub { font-size: 0.75rem; color: var(--pm-muted); }
    .seg { display: inline-flex; gap: 2px; background: color-mix(in srgb, var(--pm-text) 8%, transparent);
      border-radius: 10px; padding: 3px; }
    .seg.full { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
    .seg-btn { min-height: 40px; padding: 0 10px; border: 0; border-radius: 8px; background: transparent;
      font-size: 0.8rem; font-weight: 600; color: var(--pm-muted); }
    .seg-btn.sel { background: var(--pm-card); color: var(--pm-text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18); }
    .charts { display: grid; gap: 10px; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); }
    .chart { background: var(--pm-surface); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .chart-title { font-size: 0.85rem; font-weight: 700; }
    .chart-stats, .chart-axis { display: flex; justify-content: space-between; gap: 6px; font-size: 0.75rem; color: var(--pm-muted); }
    .chart svg { display: block; width: 100%; height: 110px; background: var(--pm-card); border-radius: 8px; }
    .chart .line { fill: none; stroke: var(--pm-accent); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
    .chart .area { fill: var(--pm-accent); fill-opacity: 0.12; }
    .chart .bar { fill: var(--pm-accent); fill-opacity: 0.75; }
    .info { display: flex; gap: 10px; align-items: flex-start; color: var(--pm-muted); }
  `;

  // ------------------------------------------------------------------
  // The card
  // ------------------------------------------------------------------
  class PlugManagerCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._plugs = null;
      this._isAdmin = false;
      this._loadError = null;
      this._error = null;
      this._ui = { admin: false, expanded: null, editing: null, draft: "" };
      this._drafts = {};
      this._saveTimers = {};
      this._saveState = {};
      this._timerDraft = {}; // hours/minutes typed for the countdown timer, per plug
      this._collapsed = loadCollapsed(); // which sections (timer, schedule) are folded, kept per browser
      this._timerMsg = {};
      this._charts = {};
      this._range = {};
      this._series = {};
      this._costs = {};
      this._tracked = new Set();
      this._unsub = null;
      this._connecting = false;
      this._retryAt = 0;
      this._raf = 0;
      this.shadowRoot.innerHTML = `<style>${STYLES}</style><ha-card><div class="root"></div></ha-card>`;
      this._root = this.shadowRoot.querySelector(".root");
      customElements.whenDefined("ha-switch").then(() => this._scheduleRender());
      this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
      this.shadowRoot.addEventListener("change", (ev) => this._onChange(ev));
      this.shadowRoot.addEventListener("input", (ev) => this._onInput(ev));
    }

    // A new card starts empty: the keys below also mark it as made with the editor.
    static getStubConfig() {
      // card_id tells the server which card locks which plug, so a lock goes away with its card entry.
      return { version: 2, card_id: newCardId(), entities: [], locked_entities: [], guard_entities: [] };
    }

    static getConfigElement() {
      return document.createElement(EDITOR_TAG);
    }

    setConfig(config) {
      this._config = Object.assign({}, config || {});
      this._applyOverrides();
      this._applyLook();
      this._scheduleRender();
      this._syncConfig();
    }

    // Set by Home Assistant while the card is only a preview.
    set preview(value) {
      this._preview = !!value;
      if (!this._preview) this._syncConfig();
    }

    get preview() {
      return !!this._preview;
    }

    // Theme and accent colour of this card only; the rest of the interface keeps its theme.
    _applyLook() {
      const config = this._config || {};
      const themes = (this._hass && this._hass.themes) || {};
      const accent = Array.isArray(config.accent_color) && config.accent_color.length === 3 ? config.accent_color.map((n) => Math.max(0, Math.min(255, Number(n) || 0))) : null;
      const signature = JSON.stringify([config.theme || "", themes.darkMode, themes.theme, accent]);
      if (signature === this._lookSignature) return;
      this._lookSignature = signature;
      for (const name of this._lookVars || []) this.style.removeProperty(name);
      this._lookVars = [];
      const set = (name, value) => {
        this.style.setProperty(name, String(value));
        this._lookVars.push(name);
      };
      const theme = config.theme && config.theme !== "default" && themes.themes ? themes.themes[config.theme] : null;
      if (theme) {
        const modes = theme.modes && (themes.darkMode ? theme.modes.dark : theme.modes.light);
        for (const [key, value] of Object.entries(Object.assign({}, theme, modes))) {
          if (key !== "modes" && (typeof value === "string" || typeof value === "number")) set(key.startsWith("--") ? key : `--${key}`, value);
        }
      }
      if (accent) {
        set("--pm-accent-override", `rgb(${accent.join(", ")})`);
        const luminance = (0.299 * accent[0] + 0.587 * accent[1] + 0.114 * accent[2]) / 255;
        set("--pm-on-accent-override", luminance > 0.72 ? "#1b1f24" : "#ffffff");
      }
      const switchColor = accent ? `rgb(${accent.join(", ")})` : theme && (this.style.getPropertyValue("--primary-color") || "");
      if (switchColor) {
        set("--ha-switch-checked-background-color", switchColor);
        set("--ha-switch-checked-border-color", switchColor);
        set("--ha-switch-checked-thumb-background-color", "#ffffff");
        set("--ha-switch-checked-thumb-border-color", "#ffffff");
      }
    }

    // Name and room shown on this card only (set per plug in the card editor).
    _applyOverrides() {
      const names = this._config.names && typeof this._config.names === "object" ? this._config.names : {};
      const rooms = this._config.rooms && typeof this._config.rooms === "object" ? this._config.rooms : {};
      for (const plug of this._plugs || []) {
        plug.label = (typeof names[plug.entity_id] === "string" && names[plug.entity_id].trim()) || plug.name;
        const areaId = rooms[plug.entity_id];
        let place = plug.area;
        if (areaId) {
          const found = (this._areas || []).find((a) => a.id === areaId);
          const fromHass = this._hass && this._hass.areas && this._hass.areas[areaId];
          place = (found && found.name) || (fromHass && fromHass.name) || plug.area;
        }
        plug.place = place;
      }
    }

    getCardSize() {
      const count = this._plugs ? this._shownPlugs().length : 3;
      return 2 + count;
    }

    getGridOptions() {
      return { columns: 12, min_columns: 6 };
    }

    set hass(hass) {
      const old = this._hass;
      this._hass = hass;
      this._applyLook();
      if (!this._unsub && !this._connecting && Date.now() >= this._retryAt) this._connect();
      if (!old || this._relevantChanged(old, hass)) this._scheduleRender();
    }

    connectedCallback() {
      if (!this._tickTimer) this._tickTimer = setInterval(() => this._tickTimers(), 1000);
      if (this._hass && !this._unsub && !this._connecting) this._connect();
    }

    disconnectedCallback() {
      clearInterval(this._tickTimer);
      this._tickTimer = null;
      if (this._unsub) {
        const unsub = this._unsub;
        this._unsub = null;
        Promise.resolve(unsub).then((fn) => typeof fn === "function" && fn()).catch(() => {});
      }
    }

    // ---------------- data ----------------

    async _loadEnergyPrice() {
      try {
        this._energyPrice = findGridPrice(await this._hass.callWS({ type: "energy/get_prefs" }));
      } catch (err) {
        this._energyPrice = null;
      }
      if (this._energyPrice && this._energyPrice.entity) this._tracked.add(this._energyPrice.entity);
      // A plug may have been opened before the price settings arrived.
      const open = this._ui.expanded;
      if (open) {
        this._loadCost(open, "30d");
        if ((this._charts[open] || []).includes("energy")) this._loadCost(open, this._range[open] || "24h");
      }
      this._scheduleRender();
    }

    async _connect() {
      this._connecting = true;
      try {
        await this._fetch();
        if (this._energyPrice === undefined) this._loadEnergyPrice();
        this._unsub = this._hass.connection.subscribeMessage(() => this._fetchSoon(), {
          type: "plug_manager/subscribe",
        });
        await this._unsub;
      } catch (err) {
        this._unsub = null;
        this._loadError = err;
        this._retryAt = Date.now() + 30000;
        this._scheduleRender();
      } finally {
        this._connecting = false;
      }
    }

    async _fetch() {
      const result = await this._hass.callWS({ type: "plug_manager/list" });
      this._plugs = result.plugs || [];
      this._areas = result.areas || [];
      this._applyOverrides();
      this._floors = result.floors || [];
      this._sun = result.sun || null;
      this._isAdmin = !!result.is_admin;
      this._loadError = null;
      const tracked = new Set();
      for (const plug of this._plugs) {
        tracked.add(plug.entity_id);
        for (const id of Object.values(plug.related || {})) tracked.add(id);
      }
      if (this._energyPrice && this._energyPrice.entity) tracked.add(this._energyPrice.entity);
      this._tracked = tracked;
      this._scheduleRender();
      this._syncConfig();
    }

    _fetchSoon() {
      clearTimeout(this._fetchTimer);
      this._fetchTimer = setTimeout(() => this._fetch().catch((err) => this._showError(err)), 250);
    }

    _relevantChanged(old, hass) {
      if (old.locale !== hass.locale || old.language !== hass.language || old.user !== hass.user) return true;
      for (const id of this._tracked) {
        if (old.states[id] !== hass.states[id]) return true;
      }
      return false;
    }

    // `area:` in the card config limits the user view to one area, by name or area id.
    // Areas chosen in the editor (`areas`), plus the single `area` older cards used.
    _areaList() {
      const list = Array.isArray(this._config.areas) ? this._config.areas : [];
      const all = this._config.area ? [...list, this._config.area] : list;
      return all.filter((id) => typeof id === "string" && id).map((id) => id.trim().toLowerCase());
    }

    _inArea(plug) {
      const wanted = this._areaList();
      if (!wanted.length) return true;
      return wanted.includes((plug.area_id || "").toLowerCase()) || wanted.includes((plug.area || "").trim().toLowerCase());
    }

    _plug(id) {
      return (this._plugs || []).find((p) => p.id === id);
    }

    _state(entityId) {
      return entityId && this._hass ? this._hass.states[entityId] : undefined;
    }

    _schedule(plug) {
      return this._drafts[plug.id] ? this._drafts[plug.id].schedule : plug.schedule;
    }

    // ---------------- formatting ----------------

    _lang() {
      const lang = (this._hass && ((this._hass.locale && this._hass.locale.language) || this._hass.language)) || "en";
      return lang;
    }

    _t(key, vars) {
      const base = langCode(this._lang());
      if (this._langAsked !== base) {
        this._langAsked = base;
        Promise.all([loadLang("en"), loadLang(base)]).then(() => this._scheduleRender());
      }
      const dict = I18N[base] || I18N.en || {};
      const en = I18N.en || {};
      let text = dict[key] !== undefined ? dict[key] : en[key] !== undefined ? en[key] : key;
      if (vars && typeof text === "string") {
        for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
      }
      return text;
    }

    _num(value, digits) {
      return new Intl.NumberFormat(this._lang(), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
    }

    _digits(value) {
      const abs = Math.abs(value);
      if (abs >= 100) return 0;
      if (abs >= 10) return 1;
      if (abs >= 1) return 2;
      return 3;
    }

    _fmtState(entityId) {
      const state = this._state(entityId);
      if (!state || state.state === "unavailable" || state.state === "unknown") return "–";
      if (typeof this._hass.formatEntityState === "function") return this._hass.formatEntityState(state);
      const unit = state.attributes.unit_of_measurement || "";
      const number = parseFloat(state.state);
      return isFinite(number) ? `${this._num(number, this._digits(number))} ${unit}`.trim() : state.state;
    }

    _kwh(entityId, value) {
      const unit = (this._state(entityId)?.attributes?.unit_of_measurement || "").toLowerCase();
      if (unit === "kwh") return value;
      if (unit === "wh") return value / 1000;
      if (unit === "mwh") return value * 1000;
      return null;
    }

    // Where the electricity price comes from: the card option wins (0 hides costs),
    // otherwise the Energy dashboard (a fixed price or a price sensor).
    _priceSource() {
      const manual = this._config.price;
      if (manual !== undefined && manual !== null && manual !== "") {
        const value = Number(manual);
        return isFinite(value) && value > 0 ? { mode: "fixed", value, source: "card" } : null;
      }
      const energy = this._energyPrice;
      if (!energy) return null;
      if (energy.number) return { mode: "fixed", value: energy.number, source: "fixed" };
      return { mode: "entity", entity: energy.entity, source: "entity" };
    }

    // Current price per kWh; only used when a price sensor has no long-term statistics.
    _currentPrice(source) {
      if (!source) return null;
      if (source.mode === "fixed") return source.value;
      const state = this._state(source.entity);
      const value = parseFloat(state && state.state);
      return isFinite(value) ? value * priceFactor(state.attributes.unit_of_measurement) : null;
    }

    _money(amount) {
      const currency = this._config.currency || (this._hass.config && this._hass.config.currency) || "EUR";
      try {
        return new Intl.NumberFormat(this._lang(), { style: "currency", currency }).format(amount);
      } catch (err) {
        return `${this._num(amount, 2)} ${currency}`.trim();
      }
    }

    async _stats(statisticId, start, end, period, types) {
      const result = await this._hass.callWS({
        type: "recorder/statistics_during_period",
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        statistic_ids: [statisticId],
        period,
        types,
      });
      return (result && result[statisticId]) || [];
    }

    _costKey(plug, range) {
      const source = this._priceSource();
      const energy = plug && plug.related && plug.related.energy;
      if (!source || !energy) return null;
      return `${energy}|${range}|${source.mode}|${source.mode === "fixed" ? source.value : source.entity}`;
    }

    // Costs of a plug over 24 hours or 30 days. Nothing is stored by the card; it only
    // reads the long-term statistics Home Assistant keeps anyway (never purged):
    //  - fixed price: consumption x price
    //  - price sensor: hourly consumption x mean price of the same hour
    //  - price sensor without statistics: consumption x current price (an estimate)
    async _loadCost(id, range) {
      const plug = this._plug(id);
      const key = this._costKey(plug, range);
      if (!key) return;
      const cached = this._costs[key];
      if (cached && (cached.loading || Date.now() - cached.ts < 5 * 60 * 1000)) return;
      this._costs[key] = { loading: true, ts: Date.now() };
      const source = this._priceSource();
      const energyId = plug.related.energy;
      const toKwh = this._kwh(energyId, 1);
      let result = null;
      if (toKwh !== null) {
        const end = new Date();
        const start = new Date(end.getTime() - (range === "24h" ? 24 : 24 * 30) * 3600 * 1000);
        const sumKwh = (rows) => rows.reduce((sum, row) => sum + (Number(row.change) || 0), 0) * toKwh;
        try {
          if (source.mode === "fixed") {
            const rows = await this._stats(energyId, start, end, range === "24h" ? "hour" : "day", ["change"]);
            result = { amount: sumKwh(rows) * source.value, exact: true };
          } else {
            const [rows, prices] = await Promise.all([
              this._stats(energyId, start, end, "hour", ["change"]),
              this._stats(source.entity, new Date(start.getTime() - 3600 * 1000), end, "hour", ["mean"]),
            ]);
            const factor = priceFactor(this._state(source.entity)?.attributes?.unit_of_measurement);
            const byHour = new Map(
              prices.filter((p) => typeof p.mean === "number").map((p) => [toMs(p.start), p.mean * factor])
            );
            if (byHour.size) {
              const hours = [...byHour.keys()].sort((a, b) => a - b);
              let amount = 0;
              for (const row of rows) {
                const t = toMs(row.start);
                let price = byHour.get(t);
                if (price === undefined) {
                  // No price for this hour: use the closest earlier one (or the first one).
                  let earlier = hours[0];
                  for (const h of hours) {
                    if (h <= t) earlier = h;
                    else break;
                  }
                  price = byHour.get(earlier);
                }
                amount += (Number(row.change) || 0) * toKwh * price;
              }
              result = { amount, exact: true };
            } else {
              const current = this._currentPrice(source);
              result = current !== null ? { amount: sumKwh(rows) * current, exact: false } : null;
            }
          }
        } catch (err) {
          result = null;
        }
      }
      this._costs[key] = Object.assign({ loading: false, ts: Date.now() }, result || { none: true });
      this._scheduleRender();
    }

    _costOf(plug, range) {
      const key = this._costKey(plug, range);
      const cost = key && this._costs[key];
      if (!cost || cost.loading || cost.none || !isFinite(cost.amount)) return null;
      return { text: this._money(cost.amount), exact: cost.exact };
    }

    _nextText(next) {
      if (!next) return "";
      const at = new Date(next.at);
      if (isNaN(at)) return "";
      return this._t(next.action === "on" ? "next_on" : "next_off", { when: this._whenText(at) });
    }

    // "at 18:00", "tomorrow at 18:00", "Mon at 18:00" ...
    _whenText(at) {
      const lang = this._lang();
      const time = at.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
      const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const diff = Math.round((startOf(at) - startOf(new Date())) / 864e5);
      let when = this._t("at_time", { time });
      if (diff === 1) when = this._t("tomorrow_at", { time });
      else if (diff > 1 && diff < 7) when = this._t("day_at", { day: at.toLocaleDateString(lang, { weekday: "short" }), time });
      else if (diff >= 7) when = this._t("day_at", { day: at.toLocaleDateString(lang, { day: "numeric", month: "short" }), time });
      return when;
    }

    // Pieces of the line under the plug name; the power value is flagged so it can get a badge.
    _statusParts(plug) {
      const state = this._state(plug.entity_id);
      if (!state || state.state === "unavailable") {
        const parts = [];
        if (plug.place) parts.push({ text: plug.place });
        parts.push({ text: this._t("unavailable") });
        if (plug.pending) parts.push({ text: this._t(plug.pending === "on" ? "catch_up_on" : "catch_up_off") });
        return parts;
      }
      const parts = [];
      if (plug.place) parts.push({ text: plug.place });
      if (plug.locked) parts.push({ text: this._t(plug.guard ? "protected" : "locked") });
      parts.push({ text: state.state === "on" ? this._t("on") : state.state === "off" ? this._t("off") : state.state });
      const power = plug.related && plug.related.power;
      if (power && state.state === "on" && isFinite(parseFloat(this._state(power)?.state))) {
        parts.push({ text: this._fmtState(power), power: true });
      }
      if (!plug.locked && !this._drafts[plug.id] && plug.next) parts.push({ text: this._nextText(plug.next) });
      return parts;
    }

    _statusText(plug) {
      return this._statusParts(plug).map((part) => part.text).join(" · ");
    }

    // With "power_badge" on, the power value sits in a grey rounded badge.
    _statusHtml(plug) {
      if (!this._config.power_badge) return esc(this._statusText(plug));
      return this._statusParts(plug)
        .map((part) => (part.power ? `<span class="pm-power">${esc(part.text)}</span>` : esc(part.text)))
        .join(" · ");
    }

    _subText(plug) {
      const platform = PLATFORM_LABELS[plug.platform] || plug.platform || "";
      const maker = plug.manufacturer || "";
      let model = plug.model || "";
      // "Shelly" + "Shelly Power Strip" -> "Shelly Power Strip"
      if (maker && model.toLowerCase().startsWith(maker.toLowerCase())) model = model.slice(maker.length).trim();
      let device = [maker, model].filter(Boolean).join(" ");
      // The integration already names the maker (Shelly · Power Strip 4 Gen4)
      if (maker && platform.toLowerCase() === maker.toLowerCase()) device = model || "";
      return [platform, device, plug.place].filter(Boolean).join(" · ");
    }

    // ---------------- rendering ----------------

    _scheduleRender() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => this._render());
    }

    _render() {
      this._raf = 0;
      if (!this._hass) return;
      const template = document.createElement("template");
      template.innerHTML = this._html();
      morphChildren(this._root, template.content, this.shadowRoot.activeElement);
      for (const el of this._root.querySelectorAll("ha-switch[data-on]")) el.checked = el.dataset.on === "1";
    }

    // Home Assistant's own switch when it is loaded; the button around it keeps the state ours.
    _switchHtml(on, action, id, label, extra = "") {
      const control = customElements.get("ha-switch")
        ? `<ha-switch inert data-on="${on ? 1 : 0}" ${on ? "checked" : ""}></ha-switch>`
        : `<span class="track"><span class="knob"></span></span>`;
      return `<button class="sw ${on ? "on" : ""}" role="switch" aria-checked="${on ? "true" : "false"}" aria-label="${esc(label)}" data-action="${action}" data-id="${esc(id)}" ${extra}>${control}</button>`;
    }

    _html() {
      if (!this._plugs) {
        if (this._loadError) {
          const code = this._loadError && this._loadError.code;
          const text = code === "unknown_command" || code === "not_loaded" ? this._t("not_loaded") : this._t("error", { msg: translateError(this._loadError, (k) => this._t(k)) });
          return `<div class="msg" data-key="msg">${esc(text)}</div>`;
        }
        return `<div class="msg" data-key="msg">${esc(this._t("loading"))}</div>`;
      }
      const isAdmin = this._isAdmin && !(this._hass.user && this._hass.user.is_admin === false);
      const shared = this._shownPlugs();
      const onCount = shared.filter((p) => this._state(p.entity_id)?.state === "on").length;
      const title = this._config.title ?? this._t("title");
      const sub = this._t("summary_on", { on: onCount, total: shared.length });
      const error = this._error ? `<div class="error" role="alert" data-key="error">${esc(this._error)}</div>` : "";
      const count = this._config.show_count === false ? "" : `<div class="sub">${esc(sub)}</div>`;
      const heading = title ? `<h2 class="title">${esc(title)}</h2>` : "";
      const head = heading || count ? `<div class="head" data-key="head"><div class="head-text">${heading}${count}</div></div>` : "";
      const legacy = isAdmin && this._isLegacy() ? `<p class="muted" data-key="legacy">${esc(this._t("legacy_hint"))}</p>` : "";
      return head + error + legacy + this._userHtml(shared, isAdmin);
    }

    // Cards made before the editor have none of these keys: they keep showing every shared plug.
    _isLegacy() {
      return !["version", "entities", "locked_entities", "guard_entities"].some((key) => key in this._config);
    }

    // Plugs picked on this card (shown, locked, protected), in that order.
    _pickedIds() {
      return [...new Set([...this._entityList("entities"), ...this._entityList("locked_entities"), ...this._entityList("guard_entities")])];
    }

    // Plugs shown on this card: the picked ones plus all plugs of the chosen area.
    _shownPlugs() {
      const shared = this._plugs.filter((p) => !p.is_new && p.visible);
      if (this._isLegacy()) return shared.filter((p) => !p.hidden && this._inArea(p));
      const ids = this._pickedIds();
      const picked = ids.map((id) => shared.find((p) => p.entity_id === id)).filter(Boolean);
      const byArea = this._areaList().length ? shared.filter((p) => !p.hidden && !ids.includes(p.entity_id) && this._inArea(p)) : [];
      return picked.concat(byArea);
    }

    _entityList(key) {
      const value = this._config[key];
      return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
    }

    // Admins: share the plugs of this card with everybody and tell the server which plugs this
    // card locks or protects (protected plugs are locked too). The server keeps a lock as long
    // as one card asks for it and lifts it when the last card drops the plug. The area only
    // shares plugs, it never changes locks.
    async _syncConfig() {
      // The editor preview and edit mode show unsaved changes: nothing goes to the server then.
      if (this._preview || this._syncing || !this._plugs || !this._hass || this._isLegacy()) return;
      if (!this._isAdmin || (this._hass.user && this._hass.user.is_admin === false)) return;
      const cardId = typeof this._config.card_id === "string" ? this._config.card_id : "";
      const ids = this._pickedIds();
      const locked = this._entityList("locked_entities");
      const changed = this._config.guard_changes || {};
      const guardChanges = {};
      const jobs = [];
      const claims = {};
      for (const plug of this._plugs) {
        const picked = ids.includes(plug.entity_id);
        if (!picked && !(!plug.hidden && this._areaList().length && this._inArea(plug))) continue;
        if (!picked) claims[plug.id] = "shown";
        if (changed[plug.entity_id]) guardChanges[plug.id] = changed[plug.entity_id];
        const changes = {};
        if (plug.is_new || !plug.known) changes.known = true;
        if (!plug.visible) changes.visible = true;
        if (picked) {
          const wantLocked = locked.includes(plug.entity_id);
          claims[plug.id] = wantLocked ? "locked" : "shown";
          // Cards without card_id (made before it existed) can only add locks, never lift them.
          if (!cardId && wantLocked && !plug.locked) changes.locked = true;
        }
        if (Object.keys(changes).length) jobs.push([plug.id, changes]);
      }
      const signature = JSON.stringify([jobs, cardId ? [claims, guardChanges] : null]);
      const claimsSignature = JSON.stringify([claims, guardChanges]);
      const claimsChanged = !!cardId && claimsSignature !== this._lastClaims;
      if (!jobs.length && !claimsChanged) {
        this._lastSync = "";
        return;
      }
      if (signature === this._lastSync && !claimsChanged) return; // already tried, do not loop
      this._lastSync = signature;
      this._syncing = true;
      try {
        for (const [id, changes] of jobs) {
          await this._hass.callWS(Object.assign({ type: "plug_manager/configure", plug_id: id }, changes));
        }
        if (claimsChanged) {
          await this._hass.callWS({ type: "plug_manager/claims", card_id: cardId, claims, guard: guardChanges });
          this._lastClaims = claimsSignature;
        }
      } catch (err) {
        this._showError(err);
      } finally {
        this._syncing = false;
      }
      this._fetchSoon();
    }

    _userHtml(shared, isAdmin) {
      if (!shared.length) {
        return `<p class="muted" data-key="empty">${esc(this._t("empty"))}${isAdmin ? " " + esc(this._t("empty_admin")) : ""}</p>`;
      }
      return `<div class="plugs" data-key="plugs">${shared.map((p) => this._plugHtml(p)).join("")}</div>${this._config.hide_help ? "" : `<p class="foot" data-key="foot">${esc(this._t("footer"))}</p>`}`;
    }

    _plugHtml(plug) {
      const state = this._state(plug.entity_id);
      const on = state?.state === "on";
      const unavailable = !state || state.state === "unavailable" || state.state === "unknown";
      const expanded = this._ui.expanded === plug.id;
      let control = "";
      if (plug.locked) control = `<span class="lock" role="img" aria-label="${esc(this._t(plug.guard ? "ed_guard" : "locked"))}">${plug.guard ? ICON.shield : ICON.lock}</span>`;
      else if (!unavailable) control = this._switchHtml(on, "switch", plug.id, this._t(on ? "turn_off" : "turn_on", { name: plug.label }));
      const iconClass = on ? "on" : "";
      const style = ["panel", "accent"].includes(this._config.expand_style) ? ` st-${this._config.expand_style}` : "";
      return `<div class="plug ${expanded ? `expanded${style}` : ""}" data-key="plug-${esc(plug.id)}">
        <div class="plug-head">
          <button class="plug-main" data-action="expand" data-id="${esc(plug.id)}" aria-expanded="${expanded ? "true" : "false"}">
            <span class="plug-icon ${iconClass}">${ICON.plug}</span>
            <span class="plug-text"><span class="plug-name">${esc(plug.label)}</span><span class="plug-status">${this._statusHtml(plug)}</span></span>
            <span class="chev">${expanded ? ICON.up : ICON.down}</span>
          </button>${control}
        </div>${expanded ? this._detailHtml(plug) : ""}
      </div>`;
    }

    _detailHtml(plug) {
      const colA = plug.locked
        ? `<div class="sec"><div class="info">${plug.guard ? ICON.shield : ICON.lock}<p>${esc(this._t("locked_info"))}</p></div></div>` + this._scheduleHtml(plug)
        : this._timerHtml(plug) + this._scheduleHtml(plug);
      const colB = this._valuesHtml(plug) + (plug.locked ? "" : this._optionsHtml(plug));
      const two = colB ? "two" : "";
      return `<div class="detail ${two}"><div class="col col-a">${colA}</div>${colB ? `<div class="col col-b">${colB}</div>` : ""}</div>`;
    }

    // Title of a section; pressing it folds or unfolds that section only.
    _secTitle(sec, icon, title) {
      const open = !this._collapsed[sec];
      const label = this._t(open ? "sec_collapse" : "sec_expand");
      return `<h3><button class="sec-title" data-action="sec-toggle" data-sec="${sec}" aria-expanded="${open}" aria-label="${esc(label + ": " + title)}" title="${esc(label)}">${icon}<span>${esc(title)}</span><span class="sec-chev ${open ? "open" : ""}">${ICON.down}</span></button></h3>`;
    }

    // ---------------- countdown timer ----------------

    _timerValue(plug) {
      const draft = this._timerDraft[plug.id];
      if (draft) return draft;
      const total = plug.countdown && Number.isInteger(plug.countdown.minutes) ? plug.countdown.minutes : 30;
      const pad = (n) => String(n).padStart(2, "0");
      return { h: pad(Math.floor(total / 60)), m: pad(total % 60) };
    }

    _timerMinutes(plug) {
      const value = this._timerValue(plug);
      return (parseInt(value.h, 10) || 0) * 60 + (parseInt(value.m, 10) || 0);
    }

    _timerHtml(plug) {
      const id = esc(plug.id);
      const countdown = plug.countdown || {};
      const active = !!countdown.end;
      const value = this._timerValue(plug);
      const open = !this._collapsed.timer;
      const field = (name, val, max, unit) =>
        `<label class="tfield"><input class="input tnum" type="text" inputmode="numeric" maxlength="2" value="${esc(val)}" data-action="timer-${name}" data-id="${id}" data-max="${max}" aria-label="${esc(this._t(unit))}" ${active ? "disabled" : ""}><span class="muted small">${esc(this._t(unit))}</span></label>`;
      return `<div class="sec" data-key="timer">
        <div class="sec-head">${this._secTitle("timer", ICON.timer, this._t("timer"))}${this._switchHtml(active, "timer-toggle", plug.id, this._t("timer_active"))}</div>
        ${open ? `<div class="timer-row">${field("h", value.h, 99, "timer_hours")}<span class="tcolon" aria-hidden="true">:</span>${field("m", value.m, 59, "timer_minutes")}</div>` : ""}
        ${open || active ? this._timerStatusHtml(plug, countdown) : ""}
      </div>`;
    }

    _timerStatusHtml(plug, countdown) {
      const message = this._timerMsg[plug.id];
      if (message) return `<p class="badge err" role="alert" data-key="timer-status">${esc(message)}</p>`;
      if (!countdown.end) return this._config.hide_help ? "" : `<p class="muted small" data-key="timer-status">${esc(this._t("timer_hint"))}</p>`;
      if (countdown.due) return `<p class="muted small" data-key="timer-status">${esc(this._t("timer_due"))}</p>`;
      const at = new Date(countdown.end);
      const text = this._t(countdown.action === "on" ? "timer_turns_on" : "timer_turns_off", {
        when: this._whenText(at),
        left: "\u0001",
      });
      const left = `<span class="timer-left" data-end="${esc(countdown.end)}">${fmtLeft(at - Date.now())}</span>`;
      return `<p class="muted small" data-key="timer-status">${esc(text).replace("\u0001", left)}</p>`;
    }

    // Live countdown: only the numbers are updated, nothing is redrawn.
    _tickTimers() {
      for (const el of this.shadowRoot.querySelectorAll(".timer-left")) {
        el.textContent = fmtLeft(new Date(el.dataset.end) - Date.now());
      }
    }

    async _toggleTimer(id) {
      const plug = this._plug(id);
      if (!plug) return;
      const active = !!(plug.countdown && plug.countdown.end);
      const typed = this._timerMinutes(plug);
      this._timerMsg[id] = "";
      if (!active && typed < 1) {
        this._timerMsg[id] = this._t("timer_zero");
        this._scheduleRender();
        return;
      }
      const minutes = typed >= 1 ? typed : (plug.countdown && plug.countdown.minutes) || 30;
      try {
        await this._hass.callWS({ type: "plug_manager/countdown", plug_id: id, minutes, enabled: !active });
        const state = this._state(plug.entity_id);
        plug.countdown = Object.assign({}, plug.countdown, {
          minutes,
          due: false,
          end: active ? null : new Date(Date.now() + minutes * 60000).toISOString(),
          action: active ? null : state && state.state === "on" ? "off" : "on",
        });
        delete this._timerDraft[id];
      } catch (err) {
        this._timerMsg[id] = translateError(err, (k) => this._t(k));
      }
      this._scheduleRender();
      this._fetchSoon();
    }

    // Remember the typed duration (also without starting the timer).
    async _rememberTimer(id) {
      const plug = this._plug(id);
      const minutes = plug ? this._timerMinutes(plug) : 0;
      if (!plug || minutes < 1) return;
      try {
        await this._hass.callWS({ type: "plug_manager/countdown", plug_id: id, minutes });
        plug.countdown = Object.assign({}, plug.countdown, { minutes });
        delete this._timerDraft[id];
      } catch (err) {
        this._timerMsg[id] = translateError(err, (k) => this._t(k));
        this._scheduleRender();
      }
    }

    // One row of a timer slot: "On  [Time | Sunrise | Sunset | Never]  [18:00 | offset]".
    _timeRowHtml(id, sid, field, value) {
      const t = parseSlotTime(value);
      const label = this._t(field === "on" ? "slot_on" : "slot_off");
      const data = `data-id="${id}" data-slot="${sid}" data-field="${field}"`;
      const kinds = ["time", "sunrise", "sunset", "none"]
        .map((kind) => `<option value="${kind}" ${t.kind === kind ? "selected" : ""}>${esc(this._t(`kind_${kind}`))}</option>`)
        .join("");
      let control = `<span data-key="v-none"></span>`;
      if (t.kind === "time") {
        control = `<input class="input" type="time" value="${esc(t.time)}" data-key="v-time" data-action="slot-time" ${data} aria-label="${esc(label)}">`;
      } else if (t.kind !== "none") {
        const offsets = SUN_OFFSETS.includes(t.offset) ? SUN_OFFSETS : [...SUN_OFFSETS, t.offset].sort((a, b) => a - b);
        const options = offsets
          .map((min) => `<option value="${min}" ${min === t.offset ? "selected" : ""}>${esc(this._offsetText(min))}</option>`)
          .join("");
        control = `<select class="input" data-key="v-sun" data-action="slot-offset" ${data} aria-label="${esc(this._t("offset"))}">${options}</select>`;
      }
      return `<div class="trow" data-key="row-${field}">
        <span class="lbl tl">${esc(label)}</span>
        <select class="input" data-action="slot-kind" ${data} aria-label="${esc(`${label}: ${this._t("kind")}`)}">${kinds}</select>
        ${control}
      </div>`;
    }

    _offsetText(min) {
      if (!min) return this._t("offset_exact");
      const abs = Math.abs(min);
      const sign = min < 0 ? "\u2212" : "+";
      if (abs % 60 === 0) return this._t("offset_h", { sign, n: abs / 60 });
      if (abs === 90) return this._t("offset_h", { sign, n: "1\u00bd" });
      return this._t("offset_min", { sign, n: abs });
    }

    // "Today: on 15:46 · off 08:01 (next day)" for slots that use sunrise or sunset.
    _sunHint(slot) {
      const usesSun = [slot.on, slot.off].some((v) => v && SUN_TIME_RE.test(v));
      if (!usesSun || !this._sun) return "";
      const on = resolveSlotTime(slot.on, this._sun);
      const off = resolveSlotTime(slot.off, this._sun);
      const overnight = isOvernight(slot.on, slot.off);
      if (on !== null && off !== null && !overnight && off <= on) return this._t("sun_skip");
      const parts = [];
      if (on !== null) parts.push(this._t("sun_on", { time: this._clock(on) }));
      if (off !== null) parts.push(this._t("sun_off", { time: this._clock(off) }) + (overnight ? ` ${this._t("next_day")}` : ""));
      return parts.length ? this._t("sun_today", { times: parts.join(" \u00b7 ") }) : "";
    }

    _clock(minutes) {
      const d = new Date();
      d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
      return d.toLocaleTimeString(this._lang(), { hour: "2-digit", minute: "2-digit" });
    }

    _scheduleHtml(plug) {
      const schedule = this._schedule(plug);
      const period = schedule.period || { enabled: false };
      const days = [1, 2, 3, 4, 5, 6, 7].map((n) => this._t(`day_${n}`));
      const id = esc(plug.id);
      const saveState = this._saveState[plug.id];
      let badge = "";
      if (saveState === "saving" || saveState === "pending") badge = `<span class="badge">${esc(this._t("saving"))}</span>`;
      else if (saveState === "saved") badge = `<span class="badge">${esc(this._t("saved"))}</span>`;
      const problem =
        saveState === "incomplete"
          ? `<p class="badge err" role="alert">${esc(this._t("incomplete"))}</p>`
          : saveState && saveState.error
          ? `<p class="badge err" role="alert">${esc(this._t("save_error", { msg: saveState.error }))}</p>`
          : "";
      const slots = schedule.slots
        .map((slot) => {
          const sid = esc(slot.id);
          const dayButtons = days
            .map(
              (label, i) =>
                `<button class="day ${slot.days[i] ? "on" : ""}" aria-pressed="${slot.days[i] ? "true" : "false"}" data-action="day" data-id="${id}" data-slot="${sid}" data-day="${i}">${esc(label)}</button>`
            )
            .join("");
          const hint = this._sunHint(slot);
          return `<div class="slot" data-key="slot-${sid}">
            <div class="slot-times">
              ${this._timeRowHtml(id, sid, "on", slot.on)}
              ${this._timeRowHtml(id, sid, "off", slot.off)}
              ${hint ? `<p class="muted small sun-hint" data-key="sun-hint">${esc(hint)}</p>` : ""}
            </div>
            <div class="slot-days">
              <div class="days" role="group" aria-label="${esc(this._t("weekdays"))}">${dayButtons}</div>
              <button class="icon-btn" data-action="slot-remove" data-id="${id}" data-slot="${sid}" aria-label="${esc(this._t("delete_time"))}">${ICON.trash}</button>
            </div>
          </div>`;
        })
        .join("");
      const periodFields = period.enabled
        ? `<div class="two-fields" data-key="period-fields">
            <label class="field"><span class="lbl">${esc(this._t("from"))}</span><input class="input" type="date" value="${esc(period.from || "")}" data-action="period-date" data-field="from" data-id="${id}"></label>
            <label class="field"><span class="lbl">${esc(this._t("to"))}</span><input class="input" type="date" value="${esc(period.to || "")}" data-action="period-date" data-field="to" data-id="${id}"></label>
          </div>`
        : "";
      return `<div class="sec" data-key="schedule">
        <div class="sec-head">${this._secTitle("schedule", ICON.clock, this._t("schedule"))}${badge}${this._switchHtml(schedule.enabled && schedule.slots.length > 0, "sched-enabled", plug.id, this._t("schedule_active"), schedule.slots.length && !plug.locked ? "" : "disabled")}</div>
        ${
          this._collapsed.schedule
            ? ""
            : `${problem}
        ${schedule.slots.length ? "" : `<p class="muted">${esc(this._t("no_times"))}</p>`}
        <fieldset class="sched-fields" ${plug.locked ? "disabled" : ""}>
        <div class="slots ${schedule.enabled ? "" : "dim"}">${slots}</div>
        <button class="btn dashed" data-action="slot-add" data-id="${id}">${ICON.plus}<span>${esc(this._t("add_time"))}</span></button>
        <label class="check"><ha-switch data-action="period-toggle" data-id="${id}" data-on="${period.enabled ? 1 : 0}" ${period.enabled ? "checked" : ""} ${plug.locked ? "disabled" : ""}></ha-switch><span>${esc(this._t("period"))}</span></label>
        ${periodFields}
        </fieldset>`
        }
      </div>`;
    }

    _valuesHtml(plug) {
      const related = plug.related || {};
      const kinds = VALUE_KINDS.filter((kind) => related[kind]);
      if (!kinds.length) return "";
      const selected = this._charts[plug.id] || [];
      const id = esc(plug.id);
      const tiles = kinds
        .map((kind) => {
          const sel = selected.includes(kind);
          let sub = "";
          if (kind === "energy") {
            const cost = this._costOf(plug, "30d");
            if (cost) sub = `<span class="tile-sub">${esc(this._t("cost_30d", { cost: cost.text }))}</span>`;
          }
          return `<button class="tile ${sel ? "sel" : ""}" aria-pressed="${sel ? "true" : "false"}" data-action="value" data-id="${id}" data-kind="${kind}">
            <span class="lbl">${esc(this._t(kind))}</span><span class="tile-val">${esc(this._fmtState(related[kind]))}</span>${sub}</button>`;
        })
        .join("");
      let charts = this._config.hide_help ? "" : `<p class="muted small">${esc(this._t("tap_hint"))}</p>`;
      if (selected.length) {
        const range = this._range[plug.id] || "24h";
        const rangeButtons = ["24h", "30d"]
          .map(
            (r) =>
              `<button class="seg-btn ${range === r ? "sel" : ""}" aria-pressed="${range === r ? "true" : "false"}" data-action="range" data-id="${id}" data-range="${r}">${esc(this._t(`range_${r}`))}</button>`
          )
          .join("");
        charts = `<div class="row"><div class="seg" role="group" aria-label="${esc(this._t("time_range"))}">${rangeButtons}</div></div>
          <div class="charts">${selected.filter((k) => related[k]).map((kind) => this._chartHtml(plug, kind, range)).join("")}</div>`;
      }
      let priceHint = "";
      const source = related.energy ? this._priceSource() : null;
      const cost30 = source ? this._costOf(plug, "30d") : null;
      if (source && cost30) {
        const hint = source.source === "entity" ? (cost30.exact ? "cost_entity" : "cost_estimate") : `cost_${source.source}`;
        priceHint = `<p class="muted small">${esc(this._t(hint))}</p>`;
      }
      return `<div class="sec" data-key="values"><div class="sec-head">${ICON.bolt}<h3>${esc(this._t("values"))}</h3></div><div class="tiles">${tiles}</div>${charts}${priceHint}</div>`;
    }

    _chartHtml(plug, kind, range) {
      const entityId = plug.related[kind];
      const series = this._series[`${entityId}|${range}`];
      const energy = kind === "energy";
      const title = energy ? this._t("consumption") : this._t("history_of", { label: this._t(kind) });
      const unit = this._state(entityId)?.attributes?.unit_of_measurement || "";
      const fmt = (v) => `${this._num(v, this._digits(v))} ${unit}`.trim();
      let body;
      if (!series || series.loading) {
        body = `<p class="muted small">${esc(this._t("loading"))}</p>`;
      } else if (series.points.length < (energy ? 1 : 2)) {
        body = `<p class="muted small">${esc(this._t("no_history"))}</p>`;
      } else {
        const values = series.points.map((p) => p.v);
        let stats;
        let graphic;
        if (energy) {
          const total = values.reduce((a, b) => a + b, 0);
          const max = Math.max(...values, 0);
          const width = 320 / values.length;
          const bars = values
            .map((v, i) => {
              const h = max > 0 ? (Math.max(v, 0) / max) * 100 : 0;
              if (h < 0.5) return "";
              return `<rect class="bar" x="${(i * width + width * 0.15).toFixed(1)}" y="${(108 - h).toFixed(1)}" width="${(width * 0.7).toFixed(1)}" height="${h.toFixed(1)}" rx="1"></rect>`;
            })
            .join("");
          const cost = this._costOf(plug, range);
          stats = `<span>${esc(this._t("sum"))} ${esc(fmt(total))}${cost ? ` · ≈ ${esc(cost.text)}` : ""}</span><span>${esc(this._t("max"))} ${esc(fmt(max))}</span>`;
          graphic = `<svg viewBox="0 0 320 110" preserveAspectRatio="none" role="img" aria-label="${esc(title)}">${bars}</svg>`;
        } else {
          const min = Math.min(...values);
          const max = Math.max(...values);
          const avg = values.reduce((a, b) => a + b, 0) / values.length;
          let lo = min;
          let hi = max;
          if (hi - lo < 1e-9) {
            lo -= 1;
            hi += 1;
          }
          const points = values.map((v, i) => [(i / (values.length - 1)) * 320, 100 - ((v - lo) / (hi - lo)) * 90]);
          const line = "M" + points.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L");
          stats = `<span>${esc(this._t("max"))} ${esc(fmt(max))}</span><span>${esc(this._t("avg"))} ${esc(fmt(avg))}</span><span>${esc(this._t("min"))} ${esc(fmt(min))}</span>`;
          graphic = `<svg viewBox="0 0 320 110" preserveAspectRatio="none" role="img" aria-label="${esc(title)}"><path class="area" d="${line} L320,110 L0,110 Z"></path><path class="line" d="${line}"></path></svg>`;
        }
        body = `<div class="chart-stats">${stats}</div>${graphic}<div class="chart-axis"><span>${esc(this._t(range === "24h" ? "since_24h" : "since_30d"))}</span><span>${esc(this._t("now"))}</span></div>`;
      }
      return `<div class="chart" data-key="chart-${kind}"><div class="chart-title">${esc(title)}</div>${body}</div>`;
    }

    _optionsHtml(plug) {
      const related = plug.related || {};
      const id = esc(plug.id);
      const parts = [];
      const options = plug.restore_options || {};
      const available = RESTORE_ORDER.filter((key) => options[key]);
      if (related.restore && available.length) {
        const current = this._state(related.restore)?.state;
        const buttons = available
          .map((key) => {
            const sel = options[key] === current;
            return `<button class="seg-btn ${sel ? "sel" : ""}" aria-pressed="${sel ? "true" : "false"}" data-action="restore" data-id="${id}" data-value="${key}">${esc(this._t(`restore_${key}`))}</button>`;
          })
          .join("");
        parts.push(`<div class="field"><span class="lbl" id="restore-${id}">${esc(this._t("restore"))}</span><div class="seg full" role="group" aria-labelledby="restore-${id}">${buttons}</div></div>`);
      }
      if (related.led) {
        const on = this._state(related.led)?.state === "on";
        parts.push(`<div class="row"><span class="grow">${esc(this._t("led"))}</span>${this._switchHtml(on, "led", plug.id, this._t("led"))}</div>`);
      }
      if (!parts.length) return "";
      return `<div class="sec" data-key="options"><div class="sec-head">${ICON.sliders}<h3>${esc(this._t("settings"))}</h3></div>${parts.join("")}</div>`;
    }

    // ---------------- events ----------------

    _onClick(ev) {
      const el = ev.target.closest("[data-action]");
      if (!el) return;
      const action = el.dataset.action;
      const id = el.dataset.id;
      switch (action) {
        case "expand":
          this._ui.expanded = this._ui.expanded === id ? null : id;
          this._ui.editing = null;
          if (this._ui.expanded) this._loadCost(id, "30d");
          break;
        case "switch":
          this._switch(id);
          return;
        case "sec-toggle": {
          const sec = el.dataset.sec;
          if (sec === "timer" || sec === "schedule") {
            this._collapsed[sec] = !this._collapsed[sec];
            saveCollapsed(this._collapsed);
          }
          break;
        }
        case "timer-toggle":
          this._toggleTimer(id);
          return;
        case "sched-enabled":
          this._editSchedule(id, (s) => {
            s.enabled = !s.enabled;
          });
          return;
        case "slot-add":
          this._editSchedule(id, (s) => {
            s.slots.push({ id: newSlotId(), on: "18:00", off: "22:00", days: [true, true, true, true, true, true, true] });
            s.enabled = true;
          });
          return;
        case "slot-remove":
          this._editSchedule(id, (s) => {
            s.slots = s.slots.filter((slot) => slot.id !== el.dataset.slot);
          });
          return;
        case "day":
          this._editSchedule(id, (s) => {
            const slot = s.slots.find((x) => x.id === el.dataset.slot);
            const day = Number(el.dataset.day);
            if (slot) slot.days[day] = !slot.days[day];
          });
          return;
        case "value":
          this._toggleChart(id, el.dataset.kind);
          return;
        case "range":
          this._range[id] = el.dataset.range;
          for (const kind of this._charts[id] || []) this._loadSeries(id, kind);
          this._loadCost(id, el.dataset.range);
          break;
        case "restore":
          this._option(id, "restore", el.dataset.value);
          return;
        case "led": {
          const plug = this._plug(id);
          this._option(id, "led", this._state(plug?.related?.led)?.state !== "on");
          return;
        }
        default:
          return;
      }
      this._scheduleRender();
    }

    _onInput(ev) {
      const el = ev.target;
      const action = el.dataset && el.dataset.action;
      if (action !== "timer-h" && action !== "timer-m") return;
      el.value = el.value.replace(/\D/g, "").slice(0, 2);
      const plug = this._plug(el.dataset.id);
      if (!plug) return;
      this._timerDraft[plug.id] = Object.assign({}, this._timerValue(plug), { [action === "timer-h" ? "h" : "m"]: el.value });
      this._timerMsg[plug.id] = "";
    }

    _onChange(ev) {
      const el = ev.target;
      const action = el.dataset && el.dataset.action;
      if (!action) return;
      const id = el.dataset.id;
      if (action === "timer-h" || action === "timer-m") {
        const plug = this._plug(id);
        if (!plug) return;
        const clamped = Math.min(parseInt(el.dataset.max, 10), parseInt(el.value, 10) || 0);
        el.value = String(clamped).padStart(2, "0");
        this._timerDraft[id] = Object.assign({}, this._timerValue(plug), { [action === "timer-h" ? "h" : "m"]: el.value });
        this._rememberTimer(id);
        return;
      }
      if (action === "slot-time") {
        this._editSchedule(id, (s) => {
          const slot = s.slots.find((x) => x.id === el.dataset.slot);
          if (slot) slot[el.dataset.field] = el.value || null;
        });
      } else if (action === "slot-kind") {
        this._editSchedule(id, (s) => {
          const slot = s.slots.find((x) => x.id === el.dataset.slot);
          if (!slot) return;
          const field = el.dataset.field;
          const before = parseSlotTime(slot[field]);
          const kind = el.value;
          if (kind === "none") slot[field] = null;
          else if (kind === "time") {
            // Start from today's time of the sun event, rounded to 5 minutes, or a common default.
            const resolved = resolveSlotTime(slot[field], this._sun);
            slot[field] =
              resolved !== null && before.kind !== "none"
                ? fromMinutes(Math.min(23 * 60 + 55, Math.round(resolved / 5) * 5))
                : field === "on" ? "18:00" : "22:00";
          } else {
            const keep = before.kind === "sunrise" || before.kind === "sunset" ? before.offset : 0;
            slot[field] = sunTimeValue(kind, keep);
          }
        });
      } else if (action === "slot-offset") {
        this._editSchedule(id, (s) => {
          const slot = s.slots.find((x) => x.id === el.dataset.slot);
          if (!slot) return;
          const t = parseSlotTime(slot[el.dataset.field]);
          if (t.kind === "sunrise" || t.kind === "sunset") slot[el.dataset.field] = sunTimeValue(t.kind, parseInt(el.value, 10) || 0);
        });
      } else if (action === "period-toggle") {
        this._editSchedule(id, (s) => {
          s.period.enabled = el.checked;
          if (el.checked) {
            const today = new Date();
            if (!s.period.from) s.period.from = isoDate(today);
            if (!s.period.to) s.period.to = isoDate(new Date(today.getTime() + 30 * 864e5));
          }
        });
      } else if (action === "period-date") {
        this._editSchedule(id, (s) => {
          s.period[el.dataset.field] = el.value || null;
        });
      }
    }

    // ---------------- actions ----------------

    _showError(err) {
      this._error = this._t("error", { msg: translateError(err, (k) => this._t(k)) });
      this._scheduleRender();
      clearTimeout(this._errorTimer);
      this._errorTimer = setTimeout(() => {
        this._error = null;
        this._scheduleRender();
      }, 8000);
    }

    async _switch(id) {
      const plug = this._plug(id);
      if (!plug) return;
      const on = this._state(plug.entity_id)?.state !== "on";
      try {
        await this._hass.callWS({ type: "plug_manager/switch", plug_id: id, on });
      } catch (err) {
        this._showError(err);
      }
    }

    async _configure(id, changes) {
      const plug = this._plug(id);
      if (plug) {
        Object.assign(plug, changes);
        plug.is_new = false;
        if (changes.locked === false) plug.guard = false;
      }
      this._scheduleRender();
      try {
        await this._hass.callWS(Object.assign({ type: "plug_manager/configure", plug_id: id }, changes));
      } catch (err) {
        this._showError(err);
      }
      this._fetchSoon();
    }

    async _option(id, option, value) {
      try {
        await this._hass.callWS({ type: "plug_manager/option", plug_id: id, option, value });
      } catch (err) {
        this._showError(err);
      }
    }

    _editSchedule(id, mutate) {
      const plug = this._plug(id);
      if (!plug) return;
      const next = clone(this._schedule(plug) || { enabled: false, slots: [] });
      next.slots = next.slots || [];
      next.period = next.period || { enabled: false, from: null, to: null };
      mutate(next);
      if (!next.slots.length) next.enabled = false;
      const rev = ((this._drafts[id] && this._drafts[id].rev) || 0) + 1;
      this._drafts[id] = { schedule: next, rev };
      this._saveState[id] = "pending";
      this._scheduleRender();
      clearTimeout(this._saveTimers[id]);
      this._saveTimers[id] = setTimeout(() => this._saveSchedule(id, rev), 700);
    }

    async _saveSchedule(id, rev) {
      const draft = this._drafts[id];
      if (!draft || draft.rev !== rev) return;
      const schedule = draft.schedule;
      const incomplete =
        (schedule.period.enabled && (!schedule.period.from || !schedule.period.to)) ||
        schedule.slots.some((slot) => !slot.on && !slot.off);
      if (incomplete) {
        this._saveState[id] = "incomplete";
        this._scheduleRender();
        return;
      }
      this._saveState[id] = "saving";
      this._scheduleRender();
      try {
        await this._hass.callWS({ type: "plug_manager/schedule", plug_id: id, schedule });
        if (this._drafts[id] && this._drafts[id].rev === rev) {
          const plug = this._plug(id);
          if (plug) plug.schedule = schedule;
          delete this._drafts[id];
          this._saveState[id] = "saved";
          setTimeout(() => {
            if (this._saveState[id] === "saved") {
              delete this._saveState[id];
              this._scheduleRender();
            }
          }, 2500);
        }
        this._fetchSoon();
      } catch (err) {
        this._saveState[id] = { error: errText(err) };
      }
      this._scheduleRender();
    }

    _toggleChart(id, kind) {
      const selected = new Set(this._charts[id] || []);
      if (selected.has(kind)) selected.delete(kind);
      else {
        selected.add(kind);
        this._loadSeries(id, kind);
        if (kind === "energy") this._loadCost(id, this._range[id] || "24h");
      }
      this._charts[id] = VALUE_KINDS.filter((k) => selected.has(k));
      this._scheduleRender();
    }

    async _loadSeries(id, kind) {
      const plug = this._plug(id);
      const entityId = plug && plug.related && plug.related[kind];
      if (!entityId) return;
      const range = this._range[id] || "24h";
      const key = `${entityId}|${range}`;
      const cached = this._series[key];
      if (cached && (cached.loading || Date.now() - cached.ts < 5 * 60 * 1000)) return;
      this._series[key] = { loading: true, ts: Date.now(), points: [] };
      this._scheduleRender();
      const end = new Date();
      const hours = range === "24h" ? 24 : 24 * 30;
      const start = new Date(end.getTime() - hours * 3600 * 1000);
      const energy = kind === "energy";
      let points = [];
      try {
        const result = await this._hass.callWS({
          type: "recorder/statistics_during_period",
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          statistic_ids: [entityId],
          period: range === "24h" ? "hour" : "day",
          types: energy ? ["change"] : ["mean"],
        });
        points = ((result && result[entityId]) || [])
          .map((row) => ({ t: toMs(row.start), v: energy ? row.change : row.mean }))
          .filter((p) => typeof p.v === "number" && isFinite(p.v));
      } catch (err) {
        points = [];
      }
      if (!points.length && !energy) {
        try {
          points = await this._loadHistory(entityId, start, end, range === "24h" ? 24 : 30);
        } catch (err) {
          points = [];
        }
      }
      this._series[key] = { loading: false, ts: Date.now(), points };
      this._scheduleRender();
    }

    async _loadHistory(entityId, start, end, buckets) {
      const result = await this._hass.callWS({
        type: "history/history_during_period",
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        entity_ids: [entityId],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      const rows = (result && result[entityId]) || [];
      const span = end.getTime() - start.getTime();
      const sums = new Array(buckets).fill(0);
      const counts = new Array(buckets).fill(0);
      for (const row of rows) {
        const value = parseFloat(row.s);
        const time = toMs(row.lu !== undefined ? row.lu : row.lc);
        if (!isFinite(value) || !isFinite(time)) continue;
        const bucket = Math.min(buckets - 1, Math.max(0, Math.floor(((time - start.getTime()) / span) * buckets)));
        sums[bucket] += value;
        counts[bucket] += 1;
      }
      const points = [];
      let last = null;
      for (let i = 0; i < buckets; i++) {
        if (counts[i]) last = sums[i] / counts[i];
        if (last !== null) points.push({ t: start.getTime() + ((i + 0.5) * span) / buckets, v: last });
      }
      return points;
    }
  }

  // Integrations whose switches are plugs (mirrors the integration's discovery).
  const PLUG_PLATFORMS = new Set([
    "zha", "matter", "fritzbox", "shelly", "tasmota", "tplink", "tapo", "hue", "tradfri", "switchbot",
    "sonoff", "mystrom", "wemo", "meross_lan", "meross_cloud", "xiaomi_miio", "mqtt", "zwave_js",
  ]);

  // Suggest the card in the "add to dashboard by entity" dialog (Home Assistant 2026.6+)
  // for Plug Manager itself and for entities that look like plugs.
  function getEntitySuggestion(hass, entityId) {
    const suggestion = { config: { type: `custom:${CARD_TAG}` } };
    if (entityId === "update.plug_manager") return suggestion;
    if (!entityId.startsWith("switch.")) return null;
    const entry = hass && hass.entities && hass.entities[entityId];
    if (!entry || entry.entity_category) return null;
    const state = hass.states && hass.states[entityId];
    const outlet = state && state.attributes && state.attributes.device_class === "outlet";
    return outlet || PLUG_PLATFORMS.has(entry.platform) ? suggestion : null;
  }

  // ---------------------------------------------------------------------------
  // Card editor: general options plus the plug list. Every plug has hidden settings
  // (lock, protection, name, room) behind the "+" button.
  // ---------------------------------------------------------------------------

  const EDITOR_ICON = {
    chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
    add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16h7v-2H3v2zm15-2v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM14 6H3v2h11V6zm0 4H3v2h11v-2z"/></svg>',
  };

  const EDITOR_STYLES = `
    :host { display: block; }
    * { box-sizing: border-box; }
    .root { display: grid; gap: 20px; }
    .label { margin: 0 0 4px; font-size: 16px; font-weight: 400; color: var(--primary-text-color); }
    .help { margin: 8px 0 0; font-size: 13px; color: var(--secondary-text-color); line-height: 1.4; }
    .list { display: grid; }
    .row { border-bottom: 1px solid var(--divider-color, #d0d0d0); }
    .rhead { display: flex; align-items: center; gap: 4px; min-height: 56px; padding: 6px 0; }
    .ricon { flex: none; display: flex; align-items: center; justify-content: center; width: 40px; margin-right: 8px; color: var(--secondary-text-color); --mdc-icon-size: 24px; }
    .rname { flex: 1; min-width: 0; }
    .rname b { display: block; font-weight: 400; color: var(--primary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rname small { display: block; color: var(--secondary-text-color); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rname small.warn { color: var(--error-color, #db4437); }
    .icon { flex: none; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--primary-text-color); cursor: pointer; }
    .icon svg { width: 24px; height: 24px; fill: currentColor; transition: transform 0.15s; }
    .icon:hover, .icon:focus-visible { background: var(--secondary-background-color, #eee); outline: none; }
    .icon.x svg { width: 18px; height: 18px; }
    .icon.open svg { transform: rotate(180deg); }
    .more { display: grid; gap: 14px; padding: 0 0 16px 52px; }
    .chk { display: flex; gap: 10px; align-items: flex-start; padding-top: 4px; cursor: pointer; }
    .chk > span { flex: 1; min-width: 0; }
    .chk ha-switch, .toggle ha-switch { flex: none; }
    .help.top { margin: 0 0 8px; }
    .titlerow { display: flex; align-items: center; gap: 12px; }
    .titlerow #top { flex: 0 0 70%; min-width: 0; }
    .titlerow .toggle { flex: 1; min-width: 0; flex-direction: column; justify-content: center; gap: 4px; text-align: center; font-size: 12px; }
    .toggle { display: flex; align-items: center; gap: 10px; color: var(--primary-text-color); cursor: pointer; }
    .toggle.below { margin-top: 12px; min-height: 40px; }
    .chk b { display: block; font-weight: 500; color: var(--primary-text-color); }
    .chk small { display: block; margin-top: 2px; color: var(--secondary-text-color); font-size: 12.5px; line-height: 1.4; }
    .field { display: grid; gap: 4px; }
    .field > span { font-size: 13px; color: var(--secondary-text-color); }
    .field .help { margin: 0; }
    .inline { display: flex; gap: 8px; }
    input[type=text], select { width: 100%; min-width: 0; min-height: 40px; padding: 6px 10px; border: 1px solid var(--divider-color, #b0b0b0); border-radius: 8px; background: var(--card-background-color, #fff); color: var(--primary-text-color); font: inherit; }
    .btn { flex: none; min-height: 40px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); font: inherit; cursor: pointer; }
    .addbtn { display: inline-flex; align-items: center; gap: 8px; margin-top: 12px; padding: 10px 18px; border: 0; border-radius: 20px; background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent); color: var(--primary-color, #03a9f4); font: inherit; font-weight: 500; cursor: pointer; }
    .addbtn[aria-expanded="true"] { background: color-mix(in srgb, var(--error-color, #db4437) 18%, transparent); color: var(--error-color, #db4437); }
    .addbtn[aria-expanded="true"] svg { transform: rotate(45deg); }
    .addbtn svg { width: 24px; height: 24px; fill: currentColor; }
    .pick { margin-top: 12px; padding: 8px; border: 1px solid var(--divider-color, #d0d0d0); border-radius: 12px; }
    .pick[hidden] { display: none; }
    .pick input { width: 100%; min-width: 0; min-height: 40px; padding: 6px 10px; border: 1px solid var(--divider-color, #b0b0b0); border-radius: 8px; background: var(--card-background-color, #fff); color: var(--primary-text-color); font: inherit; }
    .options { max-height: 280px; overflow-y: auto; margin-top: 6px; }
    .option { display: flex; align-items: center; gap: 4px; width: 100%; min-height: 52px; padding: 6px 4px; border: 0; border-radius: 8px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .option:hover, .option:focus-visible { background: var(--secondary-background-color, #eee); outline: none; }
    .help.none { margin: 8px 4px; }
    .err { margin: 6px 0 0; color: var(--error-color, #db4437); font-size: 13px; }
  `;

  class PlugManagerCardEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._plugs = [];
      this._areas = [];
      this._open = new Set();
      this._error = "";
      this._ready = false;
      this._listed = false;
      this._adding = "";
      this._query = "";
      this._showHidden = false;
      this._drafts = {}; // names typed but not saved yet, so a redraw never loses them
    }

    set hass(hass) {
      this._hass = hass;
      for (const form of this._forms || []) form.hass = hass;
      if (this._ready) {
        this._fillIcons();
        this._updateGuardSwitches();
      }
      if (!this._ready) this._start();
    }

    setConfig(config) {
      const next = Object.assign({}, config || {});
      // Home Assistant hands our own change back: nothing to redraw then.
      if (this._ready && JSON.stringify(next) === JSON.stringify(this._config)) return;
      this._config = next;
      if (this._ready) this._update();
      else if (this._hass) this._start();
    }

    _lang() {
      return langCode((this._hass && this._hass.language) || document.documentElement.lang);
    }

    _t(key) {
      const dict = I18N[this._lang()] || I18N.en || {};
      const en = I18N.en || {};
      return dict[key] !== undefined ? dict[key] : en[key] !== undefined ? en[key] : key;
    }

    _help(key) {
      const dict = I18N[this._lang()] || I18N.en || {};
      return dict[key] || (I18N.en || {})[key] || "";
    }

    async _start() {
      if (this._starting || !this._hass) return;
      this._starting = true;
      await Promise.all([loadLang("en"), loadLang(this._lang())]);
      this._build();
      this._ready = true;
      this._update();
      this._load();
    }

    _build() {
      const section = (id, label, help, button) => `<section>
          <div class="label">${esc(label)}</div>
          <div class="list" id="${id}list"></div>
          <div class="pick" id="${id}pick" hidden></div>
          <button type="button" class="addbtn" data-add="${id}" aria-expanded="false">${EDITOR_ICON.add}<span>${esc(button)}</span></button>
          ${id === "plugs" ? `<label class="toggle below"><ha-switch data-opt="hidden"></ha-switch><span>${esc(this._t("ed_hidden"))}</span></label>` : ""}
          <p class="help">${esc(help)}</p>
        </section>`;
      this.shadowRoot.innerHTML = `<style>${EDITOR_STYLES}</style><div class="root">
        <div>
          <p class="help top">${esc(this._t("cfg_title_help"))}</p>
          <div class="titlerow">
            <div id="top"></div>
            <label class="toggle"><span>${esc(this._t("cfg_show_count"))}</span><ha-switch data-opt="count"></ha-switch></label>
          </div>
        </div>
        ${section("plugs", this._t("cfg_entities"), this._t("cfg_entities_help"), this._t("ed_add"))}
        ${section("areas", this._t("cfg_areas"), this._t("cfg_areas_help"), this._t("ed_add_area"))}
        <div id="rest"></div>
        <p class="err" id="err"></p>
      </div>`;
      const makeForm = (schema, host) => {
        const form = document.createElement("ha-form");
        form.hass = this._hass;
        form.schema = schema;
        form.computeLabel = (field) => this._t(`cfg_${field.name}`);
        form.computeHelper = (field) => (field.name === "title" ? "" : this._help(`cfg_${field.name}_help`));
        form.addEventListener("value-changed", (ev) => {
          ev.stopPropagation();
          const value = Object.assign({}, ev.detail.value);
          // A cleared title is stored as "" and hides the heading; a missing one means the default.
          if (host === "top") value.title = value.title || "";
          this._emit(Object.assign({}, this._config, value));
        });
        this.shadowRoot.getElementById(host).appendChild(form);
        return form;
      };
      this._formTop = makeForm([{ name: "title", selector: { text: {} } }], "top");
      this._formRest = makeForm(this._restSchema(), "rest");
      this._restSignature = this._restSignatureNow();
      this._forms = [this._formTop, this._formRest];

      const root = this.shadowRoot;
      root.addEventListener("click", (ev) => this._onClick(ev));
      root.addEventListener("change", (ev) => this._onChange(ev));
      root.addEventListener("input", (ev) => {
        const el = ev.target;
        if (el.dataset && el.dataset.search !== undefined) {
          this._query = el.value;
          this._renderPicker();
        }
        if (el.dataset && el.dataset.act === "name") this._drafts[el.dataset.eid] = el.value;
      });
      root.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && ev.target.dataset && ev.target.dataset.act === "name") {
          ev.preventDefault();
          this._rename(ev.target.dataset.eid, ev.target.value);
        }
      });
    }

    // Themes installed in Home Assistant, plus the one in the config even if it is gone.
    _themeOptions() {
      const installed = Object.keys((this._hass && this._hass.themes && this._hass.themes.themes) || {});
      const chosen = this._config.theme;
      if (chosen && chosen !== "default" && !installed.includes(chosen)) installed.push(chosen);
      return [{ value: "default", label: "\u00a0" }, ...installed.sort().map((name) => ({ value: name, label: name }))];
    }

    _restSignatureNow() {
      return JSON.stringify([this._themeOptions().map((o) => o.value), Array.isArray(this._config.accent_color)]);
    }

    _restSchema() {
      const schema = [
        { name: "price", selector: { number: { min: 0, step: 0.001, mode: "box" } } },
        { name: "currency", selector: { text: {} } },
        {
          name: "expand_style",
          selector: {
            select: {
              mode: "dropdown",
              options: ["none", "panel", "accent"].map((value) => ({ value, label: this._t(`ed_style_${value}`) })),
            },
          },
        },
        { name: "theme", selector: { select: { mode: "dropdown", options: this._themeOptions() } } },
        { name: "custom_accent", selector: { boolean: {} } },
      ];
      if (Array.isArray(this._config.accent_color)) schema.push({ name: "accent_color", selector: { color_rgb: {} } });
      schema.push({ name: "power_badge", selector: { boolean: {} } });
      schema.push({ name: "hide_help", selector: { boolean: {} } });
      return schema;
    }

    // The list of things to add opens above the "add" button and closes after a pick.
    _showPicker(kind) {
      this._adding = this._adding === kind ? "" : kind;
      this._query = "";
      for (const id of ["plugs", "areas"]) {
        const host = this.shadowRoot.getElementById(`${id}pick`);
        host.hidden = this._adding !== id;
        const open = this._adding === id;
        const button = this.shadowRoot.querySelector(`[data-add="${id}"]`);
        button.querySelector("span").textContent = this._t(open ? "ed_cancel" : id === "plugs" ? "ed_add" : "ed_add_area");
        host.textContent = "";
        this.shadowRoot.querySelector(`[data-add="${id}"]`).setAttribute("aria-expanded", String(this._adding === id));
      }
      if (!this._adding) return;
      const host = this.shadowRoot.getElementById(`${kind}pick`);
      const label = esc(this._t("ed_search"));
      host.innerHTML = `<input type="search" data-search placeholder="${label}" aria-label="${label}"><div class="options"></div>`;
      this._renderPicker();
      host.scrollIntoView({ block: "nearest" });
    }

    _pickerItems() {
      const hass = this._hass || {};
      const states = hass.states || {};
      if (this._adding === "areas") {
        const used = this._list("areas");
        const all = this._listed ? this._areas : Object.values(hass.areas || {}).map((a) => ({ id: a.area_id, name: a.name }));
        return all
          .filter((a) => !used.includes(a.id))
          .map((a) => ({ id: a.id, name: a.name || a.id, sub: "", icon: this._areaIcon(a.id) }));
      }
      const used = this._entities();
      const all = this._listed
        ? this._plugs
            .filter((p) => this._showHidden || !p.hidden)
            .map((p) => ({
              id: p.entity_id,
              name: p.name,
              sub: [p.area || p.entity_id, p.hidden ? this._t("ed_hidden_mark") : ""].filter(Boolean).join(" · "),
            }))
        : Object.keys(states)
            .filter((id) => id.startsWith("switch."))
            .map((id) => ({ id, name: states[id].attributes.friendly_name || id, sub: id }));
      return all.filter((item) => !used.includes(item.id)).map((item) => Object.assign(item, { plug: true }));
    }

    // Only the options are redrawn, so the search field keeps its text and focus.
    _renderPicker() {
      if (!this._adding) return;
      const box = this.shadowRoot.querySelector(`#${this._adding}pick .options`);
      if (!box) return;
      const query = this._query.trim().toLowerCase();
      const items = this._pickerItems().filter((i) => `${i.name} ${i.sub} ${i.id}`.toLowerCase().includes(query));
      box.innerHTML = items.length
        ? items
            .map(
              (i) => `<button type="button" class="option" data-act="pick" data-eid="${esc(i.id)}">
            <span class="ricon">${i.plug ? this._iconHtml(i.id) : `<ha-icon icon="${esc(i.icon)}"></ha-icon>`}</span>
            <span class="rname"><b>${esc(i.name)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</span>
          </button>`,
            )
            .join("")
        : `<p class="help none">${esc(this._t("ed_nothing"))}</p>`;
      this._fillIcons();
    }

    // ha-state-icon picks the same icon Home Assistant shows everywhere else.
    _iconHtml(entityId) {
      const state = this._hass && this._hass.states && this._hass.states[entityId];
      return state ? `<ha-state-icon data-icon="${esc(entityId)}"></ha-state-icon>` : `<ha-icon icon="mdi:power-socket-eu"></ha-icon>`;
    }

    _fillIcons() {
      for (const el of this.shadowRoot.querySelectorAll("ha-state-icon[data-icon]")) {
        el.hass = this._hass;
        el.stateObj = this._hass.states[el.dataset.icon];
      }
    }

    _areaIcon(areaId) {
      const area = this._hass && this._hass.areas && this._hass.areas[areaId];
      return (area && area.icon) || "mdi:texture-box";
    }

    async _load() {
      if (!this._hass) return;
      try {
        const result = await this._hass.callWS({ type: "plug_manager/list" });
        this._plugs = result.plugs || [];
        this._areas = result.areas || [];
        this._listed = true;
        this._error = "";
        this._migrate();
      } catch (err) {
        this._error = translateError(err, (k) => this._t(k));
      }
      this._update();
    }

    _update() {
      if (!this._ready) return;
      const c = this._config;
      this._formTop.data = { title: c.title ?? this._t("title") };
      this.shadowRoot.querySelector('[data-opt="count"]').checked = c.show_count !== false;
      this.shadowRoot.querySelector('[data-opt="hidden"]').checked = this._showHidden;
      const signature = this._restSignatureNow();
      if (signature !== this._restSignature) {
        this._restSignature = signature;
        this._formRest.schema = this._restSchema();
      }
      this._formRest.data = {
        price: c.price,
        currency: c.currency,
        power_badge: !!c.power_badge,
        expand_style: c.expand_style || "none",
        theme: c.theme || "default",
        custom_accent: Array.isArray(c.accent_color),
        accent_color: c.accent_color,
        hide_help: !!c.hide_help,
      };
      this._renderPicker();
      this.shadowRoot.getElementById("err").textContent = this._error;
      this._renderLists();
    }

    _areaId(value) {
      const wanted = String(value || "").trim().toLowerCase();
      const found = this._areas.find((a) => a.id.toLowerCase() === wanted || (a.name || "").trim().toLowerCase() === wanted);
      return found ? found.id : String(value);
    }

    _areaName(id) {
      const found = this._areas.find((a) => a.id === id);
      if (found) return found.name;
      const area = this._hass && this._hass.areas && this._hass.areas[id];
      return area && area.name ? area.name : id;
    }

    // Cards made before this editor are converted once: the single `area` becomes the `areas`
    // list, and a card without any list takes over what it showed (shared plugs, their locks).
    _migrate() {
      const c = this._config;
      const next = Object.assign({}, c);
      let changed = !c.card_id;
      if (c.area) {
        const areas = this._list("areas");
        const id = this._areaId(c.area);
        if (!areas.includes(id)) areas.push(id);
        next.areas = areas;
        delete next.area;
        changed = true;
      }
      const legacy = ["version", "entities", "locked_entities", "guard_entities"].every((key) => !(key in c));
      if (legacy) {
        const wanted = (next.areas || []).map((id) => String(id).toLowerCase());
        const shared = this._plugs.filter(
          (p) => !p.hidden && !p.is_new && p.visible && (!wanted.length || wanted.includes((p.area_id || "").toLowerCase())),
        );
        next.version = 2;
        next.entities = shared.map((p) => p.entity_id);
        next.locked_entities = shared.filter((p) => p.locked).map((p) => p.entity_id);
        next.guard_entities = shared.filter((p) => p.guard).map((p) => p.entity_id);
        changed = true;
      }
      if (changed) this._emit(next);
    }

    _entities() {
      return this._list("entities");
    }

    _list(key) {
      const list = this._config[key];
      return Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];
    }

    _emit(config, redraw = true) {
      if (config.expand_style === "none") delete config.expand_style;
      if (config.theme === "default") delete config.theme;
      if ("custom_accent" in config) {
        if (config.custom_accent && !Array.isArray(config.accent_color)) config.accent_color = [255, 152, 0];
        if (!config.custom_accent) delete config.accent_color;
        delete config.custom_accent;
      }
      if (!config.card_id) config.card_id = newCardId();
      if (!config.version) config.version = 2;
      for (const key of ["entities", "locked_entities", "guard_entities", "areas"]) {
        if (!Array.isArray(config[key])) config[key] = [];
      }
      this._config = config;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      if (redraw) this._update();
    }

    _addPlug(entityId) {
      const entities = this._entities();
      if (entities.includes(entityId)) return;
      this._emit(Object.assign({}, this._config, { entities: [...entities, entityId] }));
    }

    _addArea(areaId) {
      const areas = this._list("areas");
      if (areas.includes(areaId)) return;
      this._emit(Object.assign({}, this._config, { areas: [...areas, areaId] }));
    }

    _removeArea(areaId) {
      this._emit(Object.assign({}, this._config, { areas: this._list("areas").filter((id) => id !== areaId) }));
    }

    _removePlug(entityId) {
      // Removing a plug also lifts its lock and protection from this card.
      const without = (key) => this._list(key).filter((id) => id !== entityId);
      this._open.delete(entityId);
      delete this._drafts[entityId];
      const prune = (key) => {
        const map = Object.assign({}, this._config[key]);
        delete map[entityId];
        return map;
      };
      this._emit(
        Object.assign({}, this._config, {
          names: prune("names"),
          rooms: prune("rooms"),
          guard_changes: prune("guard_changes"),
          entities: without("entities"),
          locked_entities: without("locked_entities"),
          guard_entities: without("guard_entities"),
        }),
      );
    }

    _setFlag(entityId, key, on) {
      const list = this._list(key).filter((id) => id !== entityId);
      if (on) list.push(entityId);
      return list;
    }

    _plugFor(entityId) {
      return this._plugs.find((p) => p.entity_id === entityId);
    }

    _renderLists() {
      const focused = this.shadowRoot.activeElement;
      if (!(focused && focused.dataset && focused.dataset.act === "name")) {
        // do not disturb typing
        this.shadowRoot.getElementById("plugslist").innerHTML = this._entities().map((id) => this._rowHtml(id)).join("");
        this._fillIcons();
      }
      this.shadowRoot.getElementById("areaslist").innerHTML = this._list("areas")
        .map(
          (id) => `<div class="row"><div class="rhead">
            <div class="ricon"><ha-icon icon="${esc(this._areaIcon(id))}"></ha-icon></div>
            <div class="rname"><b>${esc(this._areaName(id))}</b></div>
            <button type="button" class="icon x" data-act="remove-area" data-eid="${esc(id)}" aria-label="${esc(this._t("ed_remove_area"))}" title="${esc(this._t("ed_remove_area"))}">${EDITOR_ICON.close}</button>
          </div></div>`,
        )
        .join("");
    }

    _isOn(entityId) {
      const state = this._hass && this._hass.states && this._hass.states[entityId];
      return !!state && state.state === "on";
    }

    // Protection belongs to the plug: the server's value, unless this card holds a newer change.
    _guardOn(entityId) {
      const plug = this._plugFor(entityId);
      const change = (this._config.guard_changes || {})[entityId];
      if (change && change[1] > ((plug && plug.guard_seq) || 0)) return !!change[0];
      return !!(plug && plug.guard);
    }

    // Protection can only be switched on while the plug is on; switching it off always works.
    _updateGuardSwitches() {
      for (const el of this.shadowRoot.querySelectorAll('ha-switch[data-act="guard"]')) {
        el.disabled = !this._guardOn(el.dataset.eid) && !this._isOn(el.dataset.eid);
      }
    }

    _roomName(entityId, plug) {
      const id = (this._config.rooms || {})[entityId];
      return id ? this._areaName(id) : plug.area;
    }

    _rowHtml(entityId) {
      const plug = this._plugFor(entityId);
      const open = this._open.has(entityId);
      const eid = esc(entityId);
      const name = plug ? (this._config.names || {})[entityId] || plug.name : entityId;
      let sub = entityId;
      if (plug) sub = this._roomName(entityId, plug) || entityId;
      else if (this._listed) sub = this._t("ed_missing");
      const warn = !plug && this._listed ? " warn" : "";
      const toggleLabel = this._t(open ? "ed_collapse" : "ed_expand");
      return `<div class="row" data-eid="${eid}">
        <div class="rhead">
          <div class="ricon">${this._iconHtml(entityId)}</div>
          <div class="rname"><b>${esc(name)}</b><small class="${warn}">${esc(sub)}</small></div>
          <button type="button" class="icon ${open ? "open" : ""}" data-act="toggle" data-eid="${eid}" aria-expanded="${open}" aria-label="${esc(toggleLabel)}" title="${esc(toggleLabel)}">${EDITOR_ICON.chevron}</button>
          <button type="button" class="icon x" data-act="remove" data-eid="${eid}" aria-label="${esc(this._t("ed_remove"))}" title="${esc(this._t("ed_remove"))}">${EDITOR_ICON.close}</button>
        </div>
        ${open ? this._moreHtml(entityId, plug) : ""}
      </div>`;
    }

    _moreHtml(entityId, plug) {
      const eid = esc(entityId);
      const guard = this._guardOn(entityId);
      const locked = guard || this._list("locked_entities").includes(entityId);
      let extra = "";
      if (plug) {
        const names = this._config.names || {};
        const rooms = this._config.rooms || {};
        const draft = this._drafts[entityId];
        const shown = draft !== undefined ? draft : names[entityId] || plug.name;
        const chosen = rooms[entityId] || plug.area_id || "";
        const options =
          (plug.area_id ? "" : `<option value="" ${chosen ? "" : "selected"}>${esc(this._t("ed_room_none"))}</option>`) +
          this._areas
            .map((a) => `<option value="${esc(a.id)}" ${a.id === chosen ? "selected" : ""}>${esc(a.name)}</option>`)
            .join("");
        extra = `<div class="field"><span>${esc(this._t("name"))}</span>
            <div class="inline"><input type="text" maxlength="64" value="${esc(shown)}" placeholder="${esc(plug.name)}" data-act="name" data-eid="${eid}">
            <button type="button" class="btn" data-act="rename" data-eid="${eid}">${esc(this._t("save"))}</button></div>
            <p class="help">${esc(this._t("rename_hint"))}</p></div>
          <div class="field"><span>${esc(this._t("room"))}</span><select data-act="room" data-eid="${eid}">${options}</select>
            <p class="help">${esc(this._t("ed_room_help"))}</p></div>`;
      }
      return `<div class="more">
        ${extra}
        <label class="chk"><span><b>${esc(this._t("ed_lock"))}</b><small>${esc(this._t("ed_lock_help"))}</small></span>
          <ha-switch data-act="lock" data-eid="${eid}" ${locked ? "checked" : ""} ${guard ? "disabled" : ""}></ha-switch></label>
        <label class="chk"><span><b>${esc(this._t("ed_guard"))}</b><small>${esc(this._t("ed_guard_help"))}</small></span>
          <ha-switch data-act="guard" data-eid="${eid}" ${guard ? "checked" : ""} ${!guard && !this._isOn(entityId) ? "disabled" : ""}></ha-switch></label>
      </div>`;
    }

    _onClick(ev) {
      const add = ev.target.closest("[data-add]");
      if (add) {
        this._showPicker(add.dataset.add);
        return;
      }
      const el = ev.target.closest("[data-act]");
      if (!el) return;
      const id = el.dataset.eid;
      switch (el.dataset.act) {
        case "pick": {
          const kind = this._adding;
          this._showPicker(kind); // closes the list
          if (kind === "plugs") this._addPlug(id);
          else this._addArea(id);
          break;
        }
        case "toggle":
          if (this._open.has(id)) this._open.delete(id);
          else this._open.add(id);
          this._renderLists();
          break;
        case "remove":
          this._removePlug(id);
          break;
        case "remove-area":
          this._removeArea(id);
          break;
        case "rename": {
          const input = el.parentElement.querySelector("input");
          this._rename(id, input ? input.value : "");
          break;
        }
        default:
      }
    }

    _onChange(ev) {
      const el = ev.target;
      if (el.dataset && el.dataset.opt === "count") {
        const config = Object.assign({}, this._config, { show_count: el.checked });
        if (el.checked) delete config.show_count;
        this._emit(config);
        return;
      }
      if (el.dataset && el.dataset.opt === "hidden") {
        this._showHidden = el.checked;
        this._renderPicker();
        return;
      }
      const id = el.dataset && el.dataset.eid;
      if (!id) return;
      if (el.dataset.act === "lock") {
        this._emit(Object.assign({}, this._config, { locked_entities: this._setFlag(id, "locked_entities", el.checked) }));
      } else if (el.dataset.act === "guard") {
        if (el.checked && !this._isOn(id)) {
          el.checked = false;
          this._updateGuardSwitches();
          return;
        }
        const plug = this._plugFor(id);
        const changes = Object.assign({}, this._config.guard_changes);
        const last = Math.max((plug && plug.guard_seq) || 0, (changes[id] && changes[id][1]) || 0);
        changes[id] = [el.checked, Math.max(Date.now(), last + 1)];
        this._emit(Object.assign({}, this._config, { guard_changes: changes }));
      } else if (el.dataset.act === "room") {
        this._setRoom(id, el.value);
      } else if (el.dataset.act === "name") {
        this._rename(id, el.value);
      }
    }

    // Name and room are stored in this card's configuration; Home Assistant is not touched.
    _rename(entityId, value) {
      const plug = this._plugFor(entityId);
      if (!plug) return;
      const name = String(value || "").trim();
      const names = Object.assign({}, this._config.names);
      if (name && name !== plug.name) names[entityId] = name;
      else delete names[entityId];
      delete this._drafts[entityId];
      this._emit(Object.assign({}, this._config, { names }), false);
      const title = this.shadowRoot.querySelector(`.row[data-eid="${CSS.escape(entityId)}"] .rname b`);
      if (title) title.textContent = names[entityId] || plug.name;
    }

    _setRoom(entityId, areaId) {
      const rooms = Object.assign({}, this._config.rooms);
      const own = this._plugFor(entityId);
      // The plug's own room is not stored, so the card keeps following Home Assistant.
      if (areaId && !(own && own.area_id === areaId)) rooms[entityId] = areaId;
      else delete rooms[entityId];
      this._emit(Object.assign({}, this._config, { rooms }), false);
      const plug = this._plugFor(entityId);
      const sub = this.shadowRoot.querySelector(`.row[data-eid="${CSS.escape(entityId)}"] .rname small`);
      if (sub && plug) sub.textContent = this._roomName(entityId, plug) || entityId;
    }
  }

  customElements.define(EDITOR_TAG, PlugManagerCardEditor);

  customElements.define(CARD_TAG, PlugManagerCard);
  // The card picker shows the description, so it is added once the texts are loaded.
  const registerCard = () => {
    const lang = langCode(document.documentElement.lang);
    const text = (I18N[lang] && I18N[lang].card_description) || (I18N.en && I18N.en.card_description) || "";
    window.customCards = window.customCards || [];
    window.customCards.push({
      type: CARD_TAG,
      name: "Plug Manager",
      description: text,
      preview: true,
      documentationURL: "https://github.com/ESDN83/ha-plug-manager",
      getEntitySuggestion,
    });
  };
  Promise.all([loadLang("en"), loadLang(document.documentElement.lang)]).then(registerCard, registerCard);
  console.info(`%c PLUG-MANAGER-CARD %c ${CARD_VERSION} `, "color:#fff;background:#1f5fd1;font-weight:700", "color:#1f5fd1");
})();
