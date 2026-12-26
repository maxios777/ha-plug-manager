// Everything about the interface: styles, icons, screen updates, texts and the card suggestion.
import { CARD_TAG, CARD_VERSION } from "./const.js";

// ------------------------------------------------------------------
// Styles
// ------------------------------------------------------------------
export const STYLES = `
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
  .plug { border: 1px solid var(--pm-border); border-radius: var(--pm-radius); background: var(--pm-card); min-width: 0; scroll-margin: calc(var(--header-height, 56px) + 8px) 0 8px; }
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
  .tcolon { width: 8px; justify-content: center; }
  /* As wide as hours, colon and minutes together, so the middle button sits under the colon. */
  .timer-quick { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .timer-add { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; width: 180px; }
  .tbtn { height: 34px; min-width: 0; border: 0; border-radius: 9px; padding: 0; font: inherit; font-size: 0.90rem; font-weight: 600;
    background: var(--pm-accent); color: var(--pm-on-accent); cursor: pointer; }
  /* 40px in the 56px width of the switch above: the same centre. */
  .timer-quick .icon-btn { width: 40px; height: 34px; border-radius: 9px; margin-right: 8px; }
  .tbtn:disabled, .timer-quick .icon-btn:disabled { opacity: .4; cursor: default; }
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
// Icons
// ------------------------------------------------------------------
export const svg = (body, size = 20) =>
  `<svg class="i" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICON = {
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

// ------------------------------------------------------------------
// Screen updates
// ------------------------------------------------------------------
export const sameNode = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName;
export const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute("data-key") : null);

export function morphNode(from, to, active) {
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

export function morphChildren(fromParent, toParent, active) {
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
// Translations
// ------------------------------------------------------------------
export const LANG_URL = "/api/plug_manager/lang/";
export const I18N = {}; // filled from the "common" section of translations/<code>.json
export const I18N_LOADING = {};

export function langCode(lang) {
  return String(lang || "en").split("-")[0].toLowerCase();
}

// Loads the card texts (translations/<code>.json, section "common") once; a missing file simply falls back to English.
export function loadLang(lang) {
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

// ------------------------------------------------------------------
// Card suggestion
// ------------------------------------------------------------------
// Integrations whose switches are plugs (mirrors the integration's discovery).
export const PLUG_PLATFORMS = new Set([
  "zha", "matter", "fritzbox", "shelly", "tasmota", "tplink", "tapo", "hue", "tradfri", "switchbot",
  "sonoff", "mystrom", "wemo", "meross_lan", "meross_cloud", "xiaomi_miio", "mqtt", "zwave_js",
]);

// Suggest the card in the "add to dashboard by entity" dialog (Home Assistant 2026.6+)
// for Plug Manager itself and for entities that look like plugs.
export function getEntitySuggestion(hass, entityId) {
  const suggestion = { config: { type: `custom:${CARD_TAG}` } };
  if (entityId === "update.plug_manager") return suggestion;
  if (!entityId.startsWith("switch.")) return null;
  const entry = hass && hass.entities && hass.entities[entityId];
  if (!entry || entry.entity_category) return null;
  const state = hass.states && hass.states[entityId];
  const outlet = state && state.attributes && state.attributes.device_class === "outlet";
  return outlet || PLUG_PLATFORMS.has(entry.platform) ? suggestion : null;
}
