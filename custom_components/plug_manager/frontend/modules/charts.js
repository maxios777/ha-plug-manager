import { VALUE_KINDS } from "./const.js";
import { ICON } from "./ui.js";
import { esc, findGridPrice, priceFactor, toMs } from "./utils.js";

// Measured values, electricity cost and history charts.
// These methods are added to the card class (see card.js).
export class ChartMethods {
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
      priceHint = this._config.hide_help ? "" : `<p class="muted small">${esc(this._t(hint))}</p>`;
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
