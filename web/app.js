/* Star Citizen Helper front end. Plain JavaScript, no build step. */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  // Local app runs on localhost. The public website runs on Netlify.
  const IS_LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";

  const state = {
    status: null,
    trading: null,
    routes: null,
    routesReqId: 0,
    loadouts: null,
    slotKey: "shields",
    newcontent: null,
    activeTab: "trading",
    routeTimer: null,
    searchTimer: null,
    sort: {
      routes: { key: "profit_per_trip", dir: "desc" },
      uexRoutes: { key: "profit_per_trip", dir: "desc" },
      commodities: { key: "name", dir: "asc" },
      loadouts: { key: "price_min", dir: "asc" },
    },
  };

  const GOTO_MAP = {
    "first-trade": "trading",
    "first-loadout": "loadouts",
    "money-buffer": "trading",
    "money-gear": "loadouts",
    "money-upgrade": "loadouts",
    "money-gather": "trading",
  };

  /* ---------------- sortable table columns ---------------- */

  const ROUTE_COLUMNS = [
    { key: "commodity_name", type: "text" },
    { key: "buy_terminal", type: "text" },
    { key: "sell_terminal", type: "text" },
    { key: "buy_price", type: "number" },
    { key: "sell_price", type: "number" },
    { key: "margin_per_scu", type: "number" },
    { key: "run_scu", type: "number" },
    { key: "run_cost", type: "number" },
    { key: "run_profit", type: "number" },
    { key: "profit_per_trip", type: "number" },
  ];

  const UEX_ROUTE_COLUMNS = [
    { key: "buy_terminal", type: "text" },
    { key: "sell_terminal", type: "text" },
    { key: "buy_price", type: "number" },
    { key: "sell_price", type: "number" },
    { key: "margin_per_scu", type: "number" },
    { key: "run_scu", type: "number" },
    { key: "run_cost", type: "number" },
    { key: "run_profit", type: "number" },
  ];

  const COMMODITY_COLUMNS = [
    { key: "name", type: "text" },
    { key: "best_buy", type: "number", get: (c) => (c.best_buy > 0 ? c.best_buy : null) },
    { key: "buy_terminal", type: "text", get: (c) => (c.best_buy > 0 ? c.buy_terminal : null) },
    { key: "best_sell", type: "number", get: (c) => (c.best_sell > 0 ? c.best_sell : null) },
    { key: "sell_terminal", type: "text", get: (c) => (c.best_sell > 0 ? c.sell_terminal : null) },
    { key: "margin", type: "number", get: (c) => (c.best_buy > 0 && c.best_sell > 0 ? c.margin : null) },
    { key: "avg_buy", type: "number", get: (c) => (c.avg_buy > 0 ? c.avg_buy : null) },
    { key: "avg_sell", type: "number", get: (c) => (c.avg_sell > 0 ? c.avg_sell : null) },
  ];

  const LOADOUT_COLUMNS = [
    { key: "name", label: "Item", type: "text" },
    { key: "company", label: "Maker", type: "text", get: (r) => (r.company ? r.company : null) },
    { key: "size", label: "Size", type: "number", get: (r) => (r.size !== "" && isFinite(Number(r.size)) ? Number(r.size) : null) },
    { key: "category", label: "Class", type: "text" },
    { key: "price_min", label: "Cheapest", type: "number", firstDir: "asc", get: (r) => (r.price_min > 0 ? r.price_min : null) },
  ];

  // Armor and personal gear get weight class and damage reduction from the wiki.
  const GEAR_COLUMNS = [
    { key: "name", label: "Item", type: "text" },
    { key: "company", label: "Maker", type: "text", get: (r) => (r.company ? r.company : null) },
    { key: "size", label: "Size", type: "number", get: (r) => (r.size !== "" && isFinite(Number(r.size)) ? Number(r.size) : null) },
    { key: "weight_class", label: "Weight class", type: "text", get: (r) => (r.weight_class ? r.weight_class : null) },
    { key: "damage_reduction", label: "Damage reduction", type: "number", firstDir: "desc", get: (r) => (typeof r.damage_reduction === "number" ? r.damage_reduction : null) },
    { key: "category", label: "Part", type: "text" },
    { key: "price_min", label: "Cheapest", type: "number", firstDir: "asc", get: (r) => (r.price_min > 0 ? r.price_min : null) },
  ];

  const WEIGHT_RANK = {
    "Flight suit / undersuit": 1,
    Light: 2,
    Medium: 3,
    Heavy: 4,
    "Super heavy / specialized": 5,
  };
  const WEIGHT_ORDER = ["Flight suit / undersuit", "Light", "Medium", "Heavy", "Super heavy / specialized"];

  // Weapon lists (ship guns, personal weapons, missiles, turrets) get these.
  const WEAPON_COLUMNS = [
    { key: "name", label: "Item", type: "text" },
    { key: "company", label: "Maker", type: "text", get: (r) => (r.company ? r.company : null) },
    { key: "size", label: "Size", type: "number", get: (r) => (r.size !== "" && isFinite(Number(r.size)) ? Number(r.size) : null) },
    { key: "price_min", label: "Price", type: "number", firstDir: "asc", get: (r) => (r.price_min > 0 ? r.price_min : null) },
    { key: "damage", label: "Damage", type: "number", firstDir: "desc", get: (r) => (typeof r.damage === "number" ? r.damage : null) },
    { key: "dps", label: "DPS", type: "number", firstDir: "desc", get: (r) => (typeof r.dps === "number" ? r.dps : null) },
    { key: "weapon_type", label: "Type", type: "text", get: (r) => (r.weapon_type ? r.weapon_type : null) },
    { key: "dps_rank", label: "Rank by DPS", type: "number", firstDir: "asc", get: (r) => (typeof r.dps_rank === "number" ? r.dps_rank : null) },
  ];

  function currentLoadoutSlot() {
    const data = state.loadouts;
    if (!data) return null;
    return (data.slots || []).find((s) => s.key === state.slotKey) || (data.slots || [])[0] || null;
  }

  function loadoutColumns() {
    const slot = currentLoadoutSlot();
    if (slot && slot.weapon) return WEAPON_COLUMNS;
    if (slot && slot.gear) return GEAR_COLUMNS;
    return LOADOUT_COLUMNS;
  }

  const SORT_TABLES = {
    "routes-table": { stateKey: "routes", columns: () => ROUTE_COLUMNS, render: renderRoutes },
    "uex-routes-table": { stateKey: "uexRoutes", columns: () => UEX_ROUTE_COLUMNS, render: renderUexRoutes },
    "commodities-table": { stateKey: "commodities", columns: () => COMMODITY_COLUMNS, render: renderCommodities },
    "loadout-table": { stateKey: "loadouts", columns: loadoutColumns, render: renderSlot },
  };

  function updateSortHeaders() {
    Object.keys(SORT_TABLES).forEach((tableId) => {
      const table = document.getElementById(tableId);
      if (!table) return;
      const cfg = SORT_TABLES[tableId];
      const cur = state.sort[cfg.stateKey];
      $$("thead th[data-sort]", table).forEach((th) => {
        th.classList.add("sortable");
        th.tabIndex = 0;
        let arrow = $(".sort-arrow", th);
        if (!arrow) {
          arrow = document.createElement("span");
          arrow.className = "sort-arrow";
          arrow.setAttribute("aria-hidden", "true");
          th.appendChild(arrow);
        }
        const active = th.dataset.sort === cur.key;
        th.classList.toggle("is-sorted", active);
        th.setAttribute("aria-sort", active ? (cur.dir === "asc" ? "ascending" : "descending") : "none");
        arrow.textContent = active ? (cur.dir === "asc" ? "\u25B2" : "\u25BC") : "";
      });
    });
  }

  function activateSortHeader(th) {
    const table = th.closest("table");
    const cfg = table && SORT_TABLES[table.id];
    if (!cfg) return;
    const key = th.dataset.sort;
    const col = cfg.columns().find((c) => c.key === key);
    if (!col) return;
    const firstDir = col.firstDir || (col.type === "number" ? "desc" : "asc");
    state.sort[cfg.stateKey] = SchSort.nextSort(state.sort[cfg.stateKey], key, firstDir);
    updateSortHeaders();
    cfg.render();
  }

  function bindSortableHeaders() {
    if (document.body.dataset.sortBound) {
      updateSortHeaders();
      return;
    }
    document.body.dataset.sortBound = "1";
    document.addEventListener("click", (ev) => {
      const th = ev.target && ev.target.closest ? ev.target.closest("th[data-sort]") : null;
      if (th) activateSortHeader(th);
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      const th = ev.target && ev.target.closest ? ev.target.closest("th[data-sort]") : null;
      if (th) {
        ev.preventDefault();
        activateSortHeader(th);
      }
    });
    updateSortHeaders();
  }

  /* ---------------- helpers ---------------- */

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
    ));
  }

  function fmtNum(value, digits) {
    const n = Number(value);
    if (!isFinite(n)) return "0";
    const d = digits == null ? 0 : digits;
    return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function auec(value) {
    return fmtNum(Math.round(Number(value) || 0)) + " aUEC";
  }

  function fmtStat(value) {
    if (typeof value !== "number" || !isFinite(value)) return "n/a";
    const rounded = Math.round(value);
    return Math.abs(value - rounded) < 0.05 ? fmtNum(value, 0) : fmtNum(value, 1);
  }

  function timeText(unix) {
    if (!unix) return "unknown";
    try {
      return new Date(unix * 1000).toLocaleString();
    } catch (e) {
      return "unknown";
    }
  }

  function setNotice(sel, message, kind) {
    const el = $(sel);
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.className = "notice " + (kind || "notice-info");
    el.innerHTML = Array.isArray(message)
      ? message.map((m) => "<p>" + esc(m) + "</p>").join("")
      : "<p>" + esc(message) + "</p>";
  }

  let toastTimer = null;
  function toast(message, isError) {
    const el = $("#toast");
    el.textContent = message;
    el.className = "toast" + (isError ? " toast-error" : "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  async function api(path, options) {
    const opts = Object.assign({ headers: { Accept: "application/json" } }, options || {});
    if (opts.body) {
      opts.headers = Object.assign({}, opts.headers, { "Content-Type": "application/json" });
    }
    let res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      throw new Error(IS_LOCAL
        ? "Could not reach the local app. Is Start.bat still running?"
        : "Could not reach the site. Check your internet connection and try again.");
    }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      throw new Error((data && data.error) || ("The app returned an error (" + res.status + ")."));
    }
    return data;
  }

  /* ---------------- status + tabs ---------------- */

  async function loadStatus() {
    try {
      const s = await api("/api/status");
      state.status = s;
      renderTokenPill();
    } catch (e) {
      const pill = $("#token-pill");
      pill.textContent = IS_LOCAL ? "App offline?" : "Data source offline?";
      pill.className = "pill pill-warn";
    }
  }

  function renderTokenPill() {
    const pill = $("#token-pill");
    if (!pill) return;
    if (!IS_LOCAL) {
      if (state.status && state.status.has_token) {
        pill.textContent = "UEX data source ready";
        pill.className = "pill pill-good";
      } else {
        pill.textContent = "UEX data source limited";
        pill.className = "pill pill-warn";
      }
      pill.title = "Prices come from player reports on UEX";
      return;
    }
    if (state.status && state.status.has_token) {
      pill.textContent = "UEX token saved";
      pill.className = "pill pill-good";
    } else {
      pill.textContent = "No UEX token yet";
      pill.className = "pill pill-warn";
    }
  }

  function switchTab(name) {
    state.activeTab = name;
    $$(".tab").forEach((btn) => {
      const on = btn.dataset.tab === name;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    $$(".panel").forEach((panel) => {
      panel.hidden = panel.id !== "tab-" + name;
    });
    if (name === "trading") ensureTrading();
    if (name === "loadouts") ensureLoadouts();
    if (name === "newcontent") ensureNewContent();
  }

  /* ---------------- trading tab ---------------- */

  async function ensureTrading() {
    if (state.trading) {
      loadRoutes();
      return;
    }
    setNotice("#trading-status", "Loading prices from UEX...", "notice-info");
    try {
      const data = await api("/api/trading/data");
      state.trading = data;
      renderTradingMeta();
      fillShipPicker(data);
      fillSystems(data);
      fillCommodityFilter(data);
      renderCommodities();
      loadRoutes();
    } catch (e) {
      setNotice("#trading-status", e.message, "notice-error");
      $("#routes-body").innerHTML = '<tr><td colspan="11" class="empty">No route data yet.</td></tr>';
    }
  }

  function renderTradingMeta() {
    const d = state.trading;
    const u = d.updated || {};
    const lines = [
      "Prices come from player reports on UEX. They are crowd-sourced and can be up to 30 minutes old.",
      "Prices fetched: " + timeText(u.fetched_at) + ". Newest price report in the data: " + timeText(u.newest_report) + ".",
    ];
    setNotice("#trading-status", lines, "notice-info");
    setNotice("#trading-warnings", d.warnings && d.warnings.length ? d.warnings : "", "notice-warn");
  }

  function fillShipPicker(data) {
    const sel = $("#ship-picker");
    const ships = SchSort.sortShipsByName(
      (data.ships || []).filter((s) => s.scu > 0),
      (s) => s.name_full
    );
    sel.innerHTML = '<option value="">Pick a ship...</option>' + ships.map((s) => (
      '<option value="' + esc(s.scu) + '">' + esc(s.name_full) + " - " + esc(s.scu) + " SCU</option>"
    )).join("");
    if (!sel.dataset.bound) {
      sel.dataset.bound = "1";
      sel.addEventListener("change", () => {
        if (sel.value) {
          $("#cargo-input").value = sel.value;
          loadRoutes();
        }
      });
    }
  }

  function fillSystems(data) {
    const sel = $("#system-filter");
    const current = sel.value;
    sel.innerHTML = '<option value="">Any system</option>' + (data.systems || []).map((s) => (
      '<option value="' + esc(s) + '">' + esc(s) + "</option>"
    )).join("");
    sel.value = current;
  }

  function fillCommodityFilter(data) {
    const sel = $("#commodity-filter");
    const current = sel.value || "0";
    const rows = (data.commodities || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    sel.innerHTML = '<option value="0">All commodities (computed routes)</option>' + rows.map((c) => (
      '<option value="' + esc(c.id) + '">' + esc(c.name) + (c.is_illegal ? " (restricted)" : "") + "</option>"
    )).join("");
    sel.value = current;
    if (sel.value !== current) sel.value = "0";
  }

  function routeParams() {
    const cargo = Math.max(1, parseInt($("#cargo-input").value, 10) || 1);
    const budget = Math.max(0, parseFloat($("#budget-input").value) || 0);
    const system = $("#system-filter").value || "";
    const commodityId = parseInt($("#commodity-filter").value, 10) || 0;
    return { cargo, budget, system, commodity_id: commodityId };
  }

  function scheduleRoutes() {
    clearTimeout(state.routeTimer);
    state.routeTimer = setTimeout(loadRoutes, 280);
  }

  async function loadRoutes() {
    const p = routeParams();
    const reqId = ++state.routesReqId;
    $("#routes-body").innerHTML = '<tr><td colspan="11" class="empty">Finding routes...</td></tr>';
    try {
      const qs = new URLSearchParams({
        cargo: String(p.cargo),
        budget: String(p.budget),
        system: p.system,
        commodity_id: String(p.commodity_id),
      });
      const data = await api("/api/trading/routes?" + qs.toString());
      if (reqId !== state.routesReqId) return;
      state.routes = data;
      renderRoutes();
      renderUexRoutes();
      renderRouteNotes();
    } catch (e) {
      if (reqId !== state.routesReqId) return;
      state.routes = null;
      $("#routes-body").innerHTML = '<tr><td colspan="11" class="empty">' + esc(e.message) + "</td></tr>";
      $("#route-count").textContent = "";
      setNotice("#route-notes", "", "notice-info");
      $("#uex-routes-card").hidden = true;
    }
  }

  function renderRouteNotes() {
    const d = state.routes;
    if (!d) return;
    const notes = (d.notes || []).slice();
    const u = d.updated || {};
    setNotice(
      "#route-notes",
      notes.length ? notes : "",
      "notice-info"
    );
    const uexNote = "Prices fetched " + timeText(u.fetched_at) + ". Newest price report " + timeText(u.newest_report) + ".";
    const meta = $("#route-meta");
    meta.textContent = "Cargo " + d.cargo + " SCU" + (d.budget > 0 ? ", budget " + auec(d.budget) : ", no budget limit") +
      (d.system ? ", " + d.system + " only" : "") + ". " + uexNote;
  }

  function renderRoutes() {
    const d = state.routes;
    if (!d) return;
    const rows = SchSort.sortRows(d.computed || [], ROUTE_COLUMNS, state.sort.routes);
    const shown = rows.slice(0, 60);
    const body = $("#routes-body");
    if (!shown.length) {
      body.innerHTML = '<tr><td colspan="11" class="empty">No routes with a positive margin for these filters. Try another system, a larger budget, or a different cargo size.</td></tr>';
      $("#route-count").textContent = "";
      return;
    }
    body.innerHTML = shown.map((r, i) => {
      const haul = r.budget_limited
        ? esc(r.run_scu) + '<span class="tag" title="Budget cap. Full cargo haul is ' + esc(r.max_haul_scu) + ' SCU.">budget</span>'
        : esc(r.run_scu);
      return "<tr>" +
        '<td class="num">' + (i + 1) + "</td>" +
        '<td><span class="cell-main">' + esc(r.commodity_name) + "</span></td>" +
        "<td><span class=\"cell-main\">" + esc(r.buy_terminal) + '</span><div class="cell-sub">' + esc(r.buy_place) + "</div></td>" +
        "<td><span class=\"cell-main\">" + esc(r.sell_terminal) + '</span><div class="cell-sub">' + esc(r.sell_place) + "</div></td>" +
        '<td class="num">' + fmtNum(r.buy_price) + "</td>" +
        '<td class="num">' + fmtNum(r.sell_price) + "</td>" +
        '<td class="num good">' + fmtNum(r.margin_per_scu) + "</td>" +
        '<td class="num">' + haul + "</td>" +
        '<td class="num">' + fmtNum(r.run_cost) + "</td>" +
        '<td class="num good">' + fmtNum(r.run_profit) + "</td>" +
        '<td class="num good">' + fmtNum(r.profit_per_trip) + "</td>" +
        "</tr>";
    }).join("");
    $("#route-count").textContent = "Showing " + shown.length + " of " + rows.length + " matching routes";
  }

  function renderUexRoutes() {
    const d = state.routes;
    const card = $("#uex-routes-card");
    const body = $("#uex-routes-body");
    if (!d || !d.commodity_id) {
      card.hidden = true;
      return;
    }
    const rows = d.uex_common || [];
    const commodityName = (d.computed && d.computed[0] && d.computed[0].commodity_name) ||
      (rows[0] && rows[0].commodity_name) || "";
    const nameEl = $("#uex-commodity-name");
    if (!commodityName) {
      const opt = $('#commodity-filter option[value="' + d.commodity_id + '"]');
      nameEl.textContent = opt ? opt.textContent : "selected commodity";
    } else {
      nameEl.textContent = commodityName;
    }
    if (!rows.length) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const sorted = SchSort.sortRows(rows, UEX_ROUTE_COLUMNS, state.sort.uexRoutes);
    const shown = sorted.slice(0, 40);
    body.innerHTML = shown.map((r, i) => {
      const haul = r.budget_limited
        ? esc(r.run_scu) + '<span class="tag" title="Budget cap. Full cargo haul is ' + esc(r.max_haul_scu) + ' SCU.">budget</span>'
        : esc(r.run_scu);
      const link = r.url
        ? '<a class="btn btn-ghost btn-small" href="' + esc(r.url) + '" target="_blank" rel="noopener">Open on UEX</a>'
        : "";
      return "<tr>" +
        '<td class="num">' + (i + 1) + "</td>" +
        "<td><span class=\"cell-main\">" + esc(r.buy_terminal) + '</span><div class="cell-sub">' + esc(r.buy_place) + "</div></td>" +
        "<td><span class=\"cell-main\">" + esc(r.sell_terminal) + '</span><div class="cell-sub">' + esc(r.sell_place) + "</div></td>" +
        '<td class="num">' + fmtNum(r.buy_price) + "</td>" +
        '<td class="num">' + fmtNum(r.sell_price) + "</td>" +
        '<td class="num good">' + fmtNum(r.margin_per_scu) + "</td>" +
        '<td class="num">' + haul + "</td>" +
        '<td class="num">' + fmtNum(r.run_cost) + "</td>" +
        '<td class="num good">' + fmtNum(r.run_profit) + "</td>" +
        "<td>" + link + "</td>" +
        "</tr>";
    }).join("");
  }

  function renderCommodities() {
    const d = state.trading;
    if (!d) return;
    const q = ($("#commodity-search").value || "").trim().toLowerCase();
    let rows = (d.commodities || []).slice();
    if (q) {
      rows = rows.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q));
    }
    rows = SchSort.sortRows(rows, COMMODITY_COLUMNS, state.sort.commodities);
    const shown = rows.slice(0, 100);
    const body = $("#commodities-body");
    if (!shown.length) {
      body.innerHTML = '<tr><td colspan="8" class="empty">No commodity matches that search.</td></tr>';
      $("#commodity-count").textContent = "";
      return;
    }
    body.innerHTML = shown.map((c) => {
      const illegal = c.is_illegal ? '<span class="tag">restricted</span>' : "";
      return "<tr>" +
        '<td><span class="cell-main">' + esc(c.name) + "</span>" + illegal + "</td>" +
        '<td class="num">' + (c.best_buy > 0 ? fmtNum(c.best_buy) : "-") + "</td>" +
        "<td>" + (c.best_buy > 0 ? '<span class="cell-main">' + esc(c.buy_terminal) + '</span><div class="cell-sub">' + esc(c.buy_place) + "</div>" : '<span class="cell-sub">No buyer reported</span>') + "</td>" +
        '<td class="num">' + (c.best_sell > 0 ? fmtNum(c.best_sell) : "-") + "</td>" +
        "<td>" + (c.best_sell > 0 ? '<span class="cell-main">' + esc(c.sell_terminal) + '</span><div class="cell-sub">' + esc(c.sell_place) + "</div>" : '<span class="cell-sub">No seller reported</span>') + "</td>" +
        '<td class="num ' + (c.margin > 0 ? "good" : "") + '">' + (c.best_buy > 0 && c.best_sell > 0 ? fmtNum(c.margin) : "-") + "</td>" +
        '<td class="num">' + (c.avg_buy > 0 ? fmtNum(c.avg_buy) : "-") + "</td>" +
        '<td class="num">' + (c.avg_sell > 0 ? fmtNum(c.avg_sell) : "-") + "</td>" +
        "</tr>";
    }).join("");
    $("#commodity-count").textContent = "Showing " + shown.length + " of " + rows.length + " commodities";
  }

  /* ---------------- loadouts tab ---------------- */

  async function ensureLoadouts() {
    if (state.loadouts) {
      renderSlot();
      return;
    }
    setNotice("#loadouts-status", "Loading loadout data from UEX. The first load can take a few seconds because there are many items.", "notice-info");
    try {
      const data = await api("/api/loadouts/data");
      state.loadouts = data;
      renderLoadoutsMeta(data);
      fillLoadoutShips(data);
      fillCoreArmorOptions(data);
      renderSlotButtons(data);
      renderSlot();
    } catch (e) {
      setNotice("#loadouts-status", e.message, "notice-error");
      $("#loadout-body").innerHTML = '<tr><td colspan="6" class="empty">No loadout data yet.</td></tr>';
    }
  }

  function renderLoadoutsMeta(data) {
    const u = data.updated || {};
    setNotice(
      "#loadouts-status",
      "Item prices from player reports on UEX. Prices fetched: " + timeText(u.fetched_at) +
        ". Newest price report in the data: " + timeText(u.newest_report) + ".",
      "notice-info"
    );
    setNotice("#loadouts-warnings", data.warnings && data.warnings.length ? data.warnings : "", "notice-warn");
    setNotice("#loadouts-notes", data.notes && data.notes.length ? data.notes : "", "notice-info");
  }

  function fillLoadoutShips(data) {
    const sel = $("#loadout-ship");
    const ships = SchSort.sortShipsByName(data.ships || [], (s) => s.name_full);
    const ground = SchSort.sortShipsByName(data.ground_vehicles || [], (s) => s.name_full);
    const opt = (v) => '<option value="' + esc(v.id) + '">' + esc(v.name_full) + (v.scu > 0 ? " (" + esc(v.scu) + " SCU)" : "") + "</option>";
    sel.innerHTML = '<option value="">Pick a ship...</option>' +
      '<optgroup label="Ships">' + ships.map(opt).join("") + "</optgroup>" +
      (ground.length ? '<optgroup label="Ground vehicles">' + ground.map(opt).join("") + "</optgroup>" : "");
  }

  function fillCoreArmorOptions(data) {
    const sel = $("#core-armor");
    if (!sel) return;
    const torso = (data.slots || []).find((s) => s.key === "torso");
    const items = ((torso && torso.items) || []).filter((it) => it.weight_class);
    let html = '<option value="">Any core armor</option>';
    WEIGHT_ORDER.forEach((cls) => {
      const group = items.filter((it) => it.weight_class === cls).sort((a, b) => a.name.localeCompare(b.name));
      if (!group.length) return;
      html += '<optgroup label="' + esc(cls) + '">' + group.map((it) =>
        '<option value="' + esc(it.id) + '" data-class="' + esc(cls) + '">' + esc(it.name) + " (" + esc(cls) + ")</option>"
      ).join("") + "</optgroup>";
    });
    sel.innerHTML = html;
  }

  function renderShipInfo() {
    const data = state.loadouts;
    const info = $("#ship-info");
    const id = parseInt($("#loadout-ship").value, 10) || 0;
    if (!data || !id) {
      info.textContent = "No ship picked yet.";
      return;
    }
    const all = (data.ships || []).concat(data.ground_vehicles || []);
    const ship = all.find((s) => s.id === id);
    if (!ship) {
      info.textContent = "No ship picked yet.";
      return;
    }
    const kind = ship.is_ground_vehicle ? "Ground vehicle" : "Ship";
    info.innerHTML =
      '<div class="cell-main">' + esc(ship.name_full) + "</div>" +
      '<div class="cell-sub">' + esc(kind) + (ship.company_name ? " by " + esc(ship.company_name) : "") + "</div>" +
      '<div style="margin-top:6px">Cargo: <strong>' + esc(ship.scu) + " SCU</strong> &middot; Crew: <strong>" + esc(ship.crew || "not listed") + "</strong></div>" +
      '<div class="cell-sub" style="margin-top:6px">Slot sizes for this ship are not in the UEX data. Check the loadout screen in game before you buy a part.</div>';
  }

  function renderSlotButtons(data) {
    const wrap = $("#slot-buttons");
    const groups = [];
    (data.slots || []).forEach((slot) => {
      let g = groups.find((x) => x.name === slot.group);
      if (!g) { g = { name: slot.group, slots: [] }; groups.push(g); }
      g.slots.push(slot);
    });
    wrap.innerHTML = groups.map((g) => (
      '<div class="chip-group">' + esc(g.name) + "</div>" +
      g.slots.map((slot) => (
        '<button type="button" class="chip' + (slot.key === state.slotKey ? " is-active" : "") + '" data-slot="' + esc(slot.key) + '">' +
        esc(slot.label) + " <span class=\"muted\">" + esc(slot.priced_count) + "</span></button>"
      )).join("")
    )).join("");
    $$(".chip", wrap).forEach((btn) => {
      btn.addEventListener("click", () => {
        state.slotKey = btn.dataset.slot;
        state.sort.loadouts = { key: "price_min", dir: "asc" };
        $$(".chip", wrap).forEach((b) => b.classList.toggle("is-active", b === btn));
        renderSlot();
      });
    });
  }

  function renderLoadoutHead(cols) {
    const head = $("#loadout-head");
    if (!head) return;
    const sig = cols.map((c) => c.key).join(",");
    if (head.dataset.cols === sig) {
      updateSortHeaders();
      return;
    }
    head.dataset.cols = sig;
    head.innerHTML = "<tr>" + cols.map((c) => (
      '<th data-sort="' + esc(c.key) + '"' + (c.type === "number" ? ' class="num"' : "") + ">" +
      esc(c.label) + '<span class="sort-arrow" aria-hidden="true"></span></th>'
    )).join("") + "<th>Where to buy (aUEC)</th></tr>";
    updateSortHeaders();
  }

  function renderWeaponNote(slot, isWeapon) {
    const note = $("#loadout-weapon-note");
    if (!note) return;
    if (!isWeapon) {
      note.hidden = true;
      note.innerHTML = "";
      return;
    }
    let text = 'Damage and DPS numbers come from the <a href="https://api.star-citizen.wiki/" target="_blank" rel="noopener">Star Citizen Wiki API</a>, checked 2026-12-29. ' +
      "They are for the item in its stock setup. Actual DPS depends on the ship's power and heat. " +
      '"n/a" means the wiki has no number for that item yet.';
    if (slot.key === "missiles") {
      text += " Missiles are one-shot, so DPS does not apply and DPS and Rank by DPS show n/a.";
    }
    if (slot.key === "turrets") {
      text += " Turret mounts have no damage numbers of their own, so Damage, DPS and Rank by DPS show n/a.";
    }
    note.innerHTML = "<p>" + text + "</p>";
    note.hidden = false;
  }

  function renderSlot() {
    const data = state.loadouts;
    if (!data) return;
    const slot = (data.slots || []).find((s) => s.key === state.slotKey) || (data.slots || [])[0];
    if (!slot) return;
    const isWeapon = Boolean(slot.weapon);
    const isGear = Boolean(slot.gear);
    const isBackpacks = slot.key === "backpacks";
    const cols = isWeapon ? WEAPON_COLUMNS : isGear ? GEAR_COLUMNS : LOADOUT_COLUMNS;
    renderLoadoutHead(cols);
    renderWeaponNote(slot, isWeapon);
    const coreRow = $("#core-armor-row");
    const coreHelp = $("#backpack-help");
    if (coreRow) coreRow.hidden = !isBackpacks;
    if (coreHelp) coreHelp.hidden = !isBackpacks;
    const coreSel = $("#core-armor");
    const coreOpt = isBackpacks && coreSel && coreSel.value ? coreSel.selectedOptions[0] : null;
    const coreClass = coreOpt ? coreOpt.dataset.class : "";
    const size = $("#slot-size").value;
    const q = ($("#item-search").value || "").trim().toLowerCase();
    let items = (slot.items || []).slice();
    if (isBackpacks && coreClass) {
      const limit = WEIGHT_RANK[coreClass] || 0;
      items = items.filter((it) => {
        const rank = WEIGHT_RANK[it.weight_class] || 0;
        return rank > 0 && rank <= limit;
      });
    }
    if (size) items = items.filter((it) => it.size === size);
    if (q) {
      items = items.filter((it) => (
        it.name.toLowerCase().includes(q) ||
        it.company.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        (it.weapon_type || "").toLowerCase().includes(q) ||
        (it.weight_class || "").toLowerCase().includes(q)
      ));
    }
    items = SchSort.sortRows(items, cols, state.sort.loadouts);
    const total = items.length;
    const shown = items.slice(0, 250);
    $("#slot-title").textContent = slot.label;
    $("#slot-count").textContent = "Showing " + shown.length + " of " + total + " items" +
      (size ? " (size " + size + ")" : "") +
      (isBackpacks && coreClass ? " (" + coreClass + " core or lighter)" : "");
    const body = $("#loadout-body");
    if (!shown.length) {
      body.innerHTML = '<tr><td colspan="' + (cols.length + 1) + '" class="empty">No items match these filters.' +
        (size ? " Gear and weapons usually have no size; set the size filter back to Any size." : "") + "</td></tr>";
      return;
    }
    body.innerHTML = shown.map((it) => {
      const offers = (it.offers || []).map((o) => (
        '<div><span class="cell-sub">' + esc(o.terminal) + '</span> <span class="num">' + auec(o.price) + "</span></div>"
      )).join("");
      const more = it.offer_count > (it.offers || []).length
        ? '<div class="cell-sub">+' + (it.offer_count - it.offers.length) + " more shops</div>"
        : "";
      const buyCell = offers ? (offers + more) : '<span class="cell-sub">No shop price in UEX yet</span>';
      const itemCell = '<td><span class="cell-main">' + esc(it.name) + "</span></td>";
      const makerCell = '<td><span class="cell-sub">' + esc(it.company || "-") + "</span></td>";
      const sizeCell = "<td>" + (it.size ? "Size " + esc(it.size) : '<span class="cell-sub">Not listed</span>') + "</td>";
      const priceCell = '<td class="num' + (it.price_min > 0 ? " good" : "") + '">' + (it.price_min > 0 ? fmtNum(it.price_min) : "-") + "</td>";
      if (isWeapon) {
        return "<tr>" + itemCell + makerCell + sizeCell + priceCell +
          '<td class="num">' + fmtStat(it.damage) + "</td>" +
          '<td class="num">' + fmtStat(it.dps) + "</td>" +
          "<td>" + (it.weapon_type ? esc(it.weapon_type) : '<span class="cell-sub">Not listed</span>') + "</td>" +
          '<td class="num">' + (typeof it.dps_rank === "number" ? "#" + it.dps_rank : '<span class="cell-sub">n/a</span>') + "</td>" +
          "<td>" + buyCell + "</td>" +
          "</tr>";
      }
      if (isGear) {
        const classCell = "<td>" + (it.weight_class ? esc(it.weight_class) : '<span class="cell-sub">Not listed</span>') + "</td>";
        const drCell = '<td class="num">' + (typeof it.damage_reduction === "number" ? esc(it.damage_reduction) + "%" : '<span class="cell-sub">Not listed</span>') + "</td>";
        return "<tr>" + itemCell + makerCell + sizeCell + classCell + drCell +
          "<td>" + esc(it.category || "-") + "</td>" +
          priceCell +
          "<td>" + buyCell + "</td>" +
          "</tr>";
      }
      return "<tr>" + itemCell + makerCell + sizeCell +
        "<td>" + esc(it.category || "-") + "</td>" +
        priceCell +
        "<td>" + buyCell + "</td>" +
        "</tr>";
    }).join("");
  }

  /* ---------------- new content tab ---------------- */

  async function ensureNewContent() {
    if (state.newcontent) return;
    try {
      const data = await api("/api/newcontent");
      state.newcontent = data;
      renderNewContent();
    } catch (e) {
      $("#nc-root").innerHTML = '<div class="notice notice-error"><p>' + esc(e.message) + "</p></div>";
    }
  }

  function ncStorageKey(patch) {
    return "sch_newcontent_done_v1::" + patch;
  }

  function ncLoadDone(patch) {
    try {
      const raw = localStorage.getItem(ncStorageKey(patch));
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function ncSaveDone(patch, list) {
    try {
      localStorage.setItem(ncStorageKey(patch), JSON.stringify(list));
    } catch (e) {
      /* private mode or storage full: ticks just will not persist */
    }
  }

  function allChecklistItems(data) {
    const ids = [];
    (data.sections || []).forEach((sec) => {
      (sec.items || []).forEach((item) => ids.push(item.id));
    });
    return ids;
  }

  function renderNewContent() {
    const data = state.newcontent;
    const root = $("#nc-root");
    const doneIds = ncLoadDone(data.patch);
    const done = new Set(doneIds);
    const allIds = allChecklistItems(data);
    const doneCount = allIds.filter((id) => done.has(id)).length;
    const pct = allIds.length ? Math.round((doneCount / allIds.length) * 100) : 0;

    let html = "";
    html += '<article class="card">' +
      '<div class="nc-head">' +
        '<div class="nc-title"><h2>' + esc(data.patch) + ": " + esc(data.title) + '</h2>' +
        '<div class="nc-sub">' + esc(data.status_line || "") + "</div></div>" +
      "</div>" +
      '<p style="margin-top:10px">' + esc(data.intro || "") + "</p>" +
      '<div class="facts">' +
        '<div class="fact"><div class="fact-label">Live since</div><div class="fact-value">' + esc(data.live_since || "") + "</div></div>" +
        '<div class="fact"><div class="fact-label">Build</div><div class="fact-value">' + esc(data.build || "") + "</div></div>" +
        '<div class="fact"><div class="fact-label">Wipe</div><div class="fact-value">' + esc(data.wipe || "") + "</div></div>" +
        '<div class="fact"><div class="fact-label">Starting aUEC</div><div class="fact-value">' + esc(fmtNum(data.starting_auec)) + " aUEC</div></div>" +
        '<div class="fact"><div class="fact-label">Guide checked on</div><div class="fact-value">' + esc(data.checked_on || "") + " (sources at the bottom)</div></div>" +
      "</div>" +
      '<div class="progress-row">' +
        '<div class="progress"><span id="nc-progress-bar" style="width:' + pct + '%"></span></div>' +
        '<strong id="nc-progress-text">' + doneCount + " of " + allIds.length + " steps done</strong>" +
        '<button type="button" class="btn btn-ghost btn-small" id="nc-reset">Reset checklist</button>' +
      "</div>" +
    "</article>";

    (data.sections || []).forEach((sec) => {
      html += '<article class="card">' +
        "<h2>" + esc(sec.title) + "</h2>" +
        (sec.summary ? '<p class="help" style="margin-bottom:12px">' + esc(sec.summary) + "</p>" : "") +
        (sec.items || []).map((item) => {
          const isDone = done.has(item.id);
          const goto = GOTO_MAP[item.id];
          const links = [];
          if (item.link && item.link.url) {
            links.push('<a href="' + esc(item.link.url) + '" target="_blank" rel="noopener">' + esc(item.link.label || "Open source") + "</a>");
          }
          if (goto) {
            links.push('<button type="button" class="btn btn-ghost btn-small" data-goto="' + esc(goto) + '">Open the ' +
              (goto === "trading" ? "Trading" : "Loadouts") + " tab</button>");
          }
          return '<div class="check-item' + (isDone ? " is-done" : "") + '" data-nc-item="' + esc(item.id) + '">' +
            '<input type="checkbox" id="nc-' + esc(item.id) + '" data-nc-id="' + esc(item.id) + '"' + (isDone ? " checked" : "") + ">" +
            '<div class="nc-body">' +
              '<label for="nc-' + esc(item.id) + '"><h3>' + esc(item.title) + "</h3></label>" +
              "<p>" + esc(item.body || "") + "</p>" +
              (links.length ? '<div class="check-links">' + links.join("") + "</div>" : "") +
            "</div>" +
          "</div>";
        }).join("") +
      "</article>";
    });

    if ((data.ships || []).length) {
      html += '<article class="card"><h2>New ships and vehicles to try</h2>' +
        '<p class="help" style="margin-bottom:12px">Five new ships and vehicles came with Alpha 5.0: one ship and four ground vehicles.</p>' +
        '<div class="ships-grid">' + data.ships.map((s) => (
          '<div class="ship-card">' +
            "<h3>" + esc(s.name) + "</h3>" +
            '<div class="ship-type">' + esc(s.type || "") + "</div>" +
            "<p>" + esc(s.body || "") + "</p>" +
            (s.link && s.link.url ? '<a href="' + esc(s.link.url) + '" target="_blank" rel="noopener">' + esc(s.link.label || "Open source") + "</a>" : "") +
          "</div>"
        )).join("") + "</div></article>";
    }

    if ((data.links || []).length) {
      html += '<article class="card"><h2>Official links and guides</h2><ul class="link-list">' +
        data.links.map((l) => (
          '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + "</a></li>"
        )).join("") + "</ul></article>";
    }

    if ((data.sources || []).length) {
      html += '<article class="card"><h2>Sources checked for this guide</h2><ul class="source-list">' +
        data.sources.map((s) => (
          '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + "</a>" +
          (s.note ? '<span class="source-note">' + esc(s.note) + "</span>" : "") + "</li>"
        )).join("") + "</ul></article>";
    }

    root.innerHTML = html;

    const saveAndRefresh = () => {
      const checked = $$('#nc-root input[type="checkbox"]:checked').map((el) => el.dataset.ncId);
      ncSaveDone(data.patch, checked);
      const n = checked.length;
      const p = allIds.length ? Math.round((n / allIds.length) * 100) : 0;
      $("#nc-progress-bar").style.width = p + "%";
      $("#nc-progress-text").textContent = n + " of " + allIds.length + " steps done";
    };

    $$('#nc-root input[type="checkbox"]').forEach((box) => {
      box.addEventListener("change", () => {
        const row = box.closest(".check-item");
        if (row) row.classList.toggle("is-done", box.checked);
        saveAndRefresh();
      });
    });

    $$('#nc-root [data-goto]').forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.goto));
    });

    const resetBtn = $("#nc-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        ncSaveDone(data.patch, []);
        renderNewContent();
        toast("Checklist reset.");
      });
    }
  }

  /* ---------------- settings + refresh ---------------- */

  function openSettings() {
    if (!IS_LOCAL) return;
    const modal = $("#modal-settings");
    modal.hidden = false;
    $("#token-input").value = "";
    const has = state.status && state.status.has_token;
    const status = $("#settings-status");
    if (has) {
      const src = state.status.token_source === "env" ? "the UEX_TOKEN environment variable" : "data\\settings.json";
      status.textContent = "A token is saved (" + src + "). Paste a new one to replace it, or click Remove token.";
    } else {
      status.textContent = "No token saved yet. The app still works without one.";
    }
    setTimeout(() => $("#token-input").focus(), 30);
  }

  function closeSettings() {
    $("#modal-settings").hidden = true;
    $("#token-input").value = "";
  }

  async function saveToken() {
    const token = $("#token-input").value.trim();
    if (!token) {
      $("#settings-status").textContent = "The box is empty. Paste a token first, or click Remove token.";
      return;
    }
    try {
      const res = await api("/api/settings", { method: "POST", body: JSON.stringify({ token }) });
      state.status = res;
      renderTokenPill();
      $("#token-input").value = "";
      $("#settings-status").textContent = "Token saved on this PC.";
      toast("UEX token saved.");
    } catch (e) {
      $("#settings-status").textContent = e.message;
    }
  }

  async function clearToken() {
    try {
      const res = await api("/api/settings", { method: "POST", body: JSON.stringify({ token: "" }) });
      state.status = res;
      renderTokenPill();
      $("#token-input").value = "";
      $("#settings-status").textContent = "Token removed from this PC.";
      toast("UEX token removed.");
    } catch (e) {
      $("#settings-status").textContent = e.message;
    }
  }

  async function refreshData() {
    const btn = $("#btn-refresh");
    btn.disabled = true;
    try {
      const res = await api("/api/refresh", { method: "POST", body: JSON.stringify({}) });
      state.status = res;
      renderTokenPill();
      state.trading = null;
      state.routes = null;
      state.loadouts = null;
      state.newcontent = null;
      toast("Data cache cleared. Loading fresh data...");
      if (state.activeTab === "trading") ensureTrading();
      if (state.activeTab === "loadouts") ensureLoadouts();
      if (state.activeTab === "newcontent") ensureNewContent();
    } catch (e) {
      toast(e.message, true);
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------------- wiring ---------------- */

  function bindUi() {
    $$(".tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    $("#btn-close-settings").addEventListener("click", closeSettings);
    $("#btn-save-token").addEventListener("click", saveToken);
    $("#btn-clear-token").addEventListener("click", clearToken);
    $("#btn-refresh").addEventListener("click", refreshData);
    if (IS_LOCAL) {
      $("#btn-settings").addEventListener("click", openSettings);
      $("#token-pill").addEventListener("click", openSettings);
    } else {
      // The website token lives on the server. Friends do not need Settings.
      $("#btn-settings").hidden = true;
      $("#modal-settings").hidden = true;
    }

    const modal = $("#modal-settings");
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) closeSettings();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !modal.hidden) closeSettings();
    });
    $("#token-input").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        saveToken();
      }
    });

    $("#cargo-input").addEventListener("input", scheduleRoutes);
    $("#budget-input").addEventListener("input", scheduleRoutes);
    $("#system-filter").addEventListener("change", loadRoutes);
    $("#commodity-filter").addEventListener("change", loadRoutes);
    $("#sort-select").addEventListener("change", () => {
      const key = $("#sort-select").value === "scu" ? "margin_per_scu" : "profit_per_trip";
      state.sort.routes = { key: key, dir: "desc" };
      state.sort.uexRoutes = { key: key, dir: "desc" };
      updateSortHeaders();
      renderRoutes();
      renderUexRoutes();
    });
    $("#commodity-search").addEventListener("input", () => {
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(renderCommodities, 120);
    });

    $("#loadout-ship").addEventListener("change", renderShipInfo);
    $("#slot-size").addEventListener("change", renderSlot);
    const coreArmorSel = $("#core-armor");
    if (coreArmorSel) coreArmorSel.addEventListener("change", renderSlot);
    $("#item-search").addEventListener("input", () => {
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(renderSlot, 120);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindUi();
    bindSortableHeaders();
    loadStatus().then(() => switchTab("trading"));
  });
})();
