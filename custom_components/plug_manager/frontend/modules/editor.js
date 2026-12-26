import { I18N, langCode, loadLang } from "./ui.js";
import { esc, newCardId, translateError } from "./utils.js";

// ---------------------------------------------------------------------------
// Card editor: general options plus the plug list. Every plug has hidden settings
// (lock, protection, name, room) behind the "+" button.
// ---------------------------------------------------------------------------

export const EDITOR_ICON = {
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16h7v-2H3v2zm15-2v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM14 6H3v2h11V6zm0 4H3v2h11v-2z"/></svg>',
};

export const EDITOR_STYLES = `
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
  .list[hidden] { display: none; }
  .addrow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; }
  .chip { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 16px; border: 1px solid var(--divider-color, #d0d0d0); border-radius: 20px; background: transparent; color: var(--secondary-text-color); font: inherit; cursor: pointer; --mdc-icon-size: 20px; }
  .chip[hidden] { display: none; }
  .chip[aria-pressed="true"] { border-color: transparent; background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent); color: var(--primary-color, #03a9f4); }
  .chk b { display: block; font-weight: 500; color: var(--primary-text-color); }
  .chk small { display: block; margin-top: 2px; color: var(--secondary-text-color); font-size: 12.5px; line-height: 1.4; }
  .field { display: grid; gap: 4px; }
  .field > span { font-size: 13px; color: var(--secondary-text-color); }
  .field .help { margin: 0; }
  .inline { display: flex; gap: 8px; }
  input[type=text], select { width: 100%; min-width: 0; min-height: 40px; padding: 6px 10px; border: 1px solid var(--divider-color, #b0b0b0); border-radius: 8px; background: var(--card-background-color, #fff); color: var(--primary-text-color); font: inherit; }
  .btn { flex: none; min-height: 40px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); font: inherit; cursor: pointer; }
  .addbtn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border: 0; border-radius: 20px; background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent); color: var(--primary-color, #03a9f4); font: inherit; font-weight: 500; cursor: pointer; }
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

export class PlugManagerCardEditor extends HTMLElement {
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
        <div class="addrow">
          <button type="button" class="addbtn" data-add="${id}" aria-expanded="false">${EDITOR_ICON.add}<span>${esc(button)}</span></button>
          ${id === "plugs" ? `<button type="button" class="chip" data-hidden aria-pressed="false" hidden><ha-icon icon="mdi:eye-off-outline"></ha-icon><span>${esc(this._t("ed_hidden"))}</span></button>` : ""}
        </div>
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

  _hasPrice() {
    return Number(this._config.price) > 0;
  }

  _restSignatureNow() {
    return JSON.stringify([this._themeOptions().map((o) => o.value), Array.isArray(this._config.accent_color), this._hasPrice()]);
  }

  _restSchema() {
    const schema = [
      { name: "price", selector: { number: { min: 0, step: 0.001, mode: "box" } } },
      ...(this._hasPrice() ? [{ name: "currency", selector: { text: {} } }] : []),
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
      // The list to choose from takes the place of the chosen ones.
      this.shadowRoot.getElementById(`${id}list`).hidden = open;
      if (id === "plugs") {
        this.shadowRoot.querySelector("[data-hidden]").hidden = !open;
        if (!open) this._setShowHidden(false);
      }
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

  _setShowHidden(on) {
    this._showHidden = on;
    const chip = this.shadowRoot.querySelector("[data-hidden]");
    chip.setAttribute("aria-pressed", String(on));
    chip.querySelector("ha-icon").setAttribute("icon", on ? "mdi:eye-outline" : "mdi:eye-off-outline");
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
    if (ev.target.closest("[data-hidden]")) {
      this._setShowHidden(!this._showHidden);
      this._renderPicker();
      return;
    }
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
