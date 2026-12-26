import { ICON } from "./ui.js";
import { SUN_OFFSETS, SUN_TIME_RE, clone, errText, esc, fmtLeft, isOvernight, parseSlotTime, resolveSlotTime, translateError } from "./utils.js";

// Countdown and weekly timer of one plug.
// These methods are added to the card class (see card.js).
export class ScheduleMethods {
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
      ${open ? `<div class="timer-row">${field("h", value.h, 99, "timer_hours")}<span class="tcolon" aria-hidden="true">:</span>${field("m", value.m, 59, "timer_minutes")}</div>${this._timerQuickHtml(id, active)}` : ""}
      ${open || active ? this._timerStatusHtml(plug, countdown) : ""}
    </div>`;
  }

  // Buttons that add to the typed time, and one that sets it back to zero.
  _timerQuickHtml(id, active) {
    const off = active ? "disabled" : "";
    const unit = this._t("timer_minutes");
    const add = [60, 30, 5]
      .map((n) => `<button class="tbtn" data-action="timer-add" data-id="${id}" data-value="${n}" aria-label="+${n} ${esc(unit)}" ${off}>+${n}</button>`)
      .join("");
    return `<div class="timer-quick"><div class="timer-add">${add}</div><button class="icon-btn" data-action="timer-clear" data-id="${id}" aria-label="${esc(this._t("timer_clear"))}" title="${esc(this._t("timer_clear"))}" ${off}>${ICON.trash}</button></div>`;
  }

  // Put a duration (in minutes) into the hour and minute fields.
  _setTimer(id, total) {
    const plug = this._plug(id);
    if (!plug || (plug.countdown && plug.countdown.end)) return;
    const minutes = Math.min(total, 99 * 60 + 59);
    const pad = (n) => String(n).padStart(2, "0");
    const value = { h: pad(Math.floor(minutes / 60)), m: pad(minutes % 60) };
    this._timerDraft[id] = value;
    this._timerMsg[id] = "";
    // Also a field that still has the focus, which a redraw leaves alone.
    for (const input of this.shadowRoot.querySelectorAll("input[data-action^='timer-']")) {
      if (input.dataset.id === id) input.value = value[input.dataset.action === "timer-h" ? "h" : "m"];
    }
    this._scheduleRender();
    this._rememberTimer(id);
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
    const draft = this._timerDraft[id];
    try {
      await this._hass.callWS({ type: "plug_manager/countdown", plug_id: id, minutes });
      plug.countdown = Object.assign({}, plug.countdown, { minutes });
      // A button may have changed the time again while this was being saved.
      if (this._timerDraft[id] === draft) delete this._timerDraft[id];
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
}
