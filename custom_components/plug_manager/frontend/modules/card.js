import { EDITOR_TAG, PLATFORM_LABELS, RESTORE_ORDER } from "./const.js";
import { I18N, ICON, STYLES, langCode, loadLang, morphChildren } from "./ui.js";
import { esc, fromMinutes, isoDate, loadCollapsed, newCardId, newSlotId, parseSlotTime, resolveSlotTime, saveCollapsed, sunTimeValue, translateError } from "./utils.js";
import { ScheduleMethods } from "./schedule.js";
import { ChartMethods } from "./charts.js";

// ------------------------------------------------------------------
// The card
// ------------------------------------------------------------------
export class PlugManagerCard extends HTMLElement {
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

  // Scroll the page just far enough to show the opened plug; a tall one starts at the top.
  _reveal(id) {
    const scroll = () => {
      if (this._ui.expanded !== id) return;
      const el = [...this._root.querySelectorAll("[data-key]")].find((node) => node.dataset.key === `plug-${id}`);
      el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    // Once the details are drawn, and again when late content has made them taller.
    setTimeout(scroll, 50);
    setTimeout(scroll, 450);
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
        if (this._ui.expanded) {
          this._loadCost(id, "30d");
          this._reveal(id);
        }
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
      case "timer-add": {
        const plug = this._plug(id);
        if (plug) this._setTimer(id, this._timerMinutes(plug) + Number(el.dataset.value));
        return;
      }
      case "timer-clear":
        this._setTimer(id, 0);
        return;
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
}

// Timer and chart methods live in their own files.
for (const part of [ScheduleMethods, ChartMethods]) {
  for (const name of Object.getOwnPropertyNames(part.prototype)) {
    if (name !== "constructor") Object.defineProperty(PlugManagerCard.prototype, name, Object.getOwnPropertyDescriptor(part.prototype, name));
  }
}
