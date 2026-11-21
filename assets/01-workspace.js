/* Shared shell. The service supplies only the grain applicable to each chapter. */
"use strict";
window.FlightAtlas = (() => {
  const pages = [
    [
      "Network overview",
      "Aviation resilience",
      "overview",
      "US reporting network · 2024",
    ],
    [
      "Daily operations",
      "Daily operations",
      "operations",
      "Observed rates & weekday baselines",
    ],
    [
      "Airports & routes",
      "Airports & routes",
      "routes",
      "Departures & destinations",
    ],
    [
      "Monthly passenger segments",
      "Monthly passenger segments",
      "traffic",
      "Whole-month passenger segments",
    ],
    [
      "Financial context",
      "Airline finance",
      "finance",
      "Operating quarters · consolidated parent Q3",
    ],
    [
      "Disclosures",
      "Disclosures",
      "evidence",
      "Issuer evidence & original documents",
    ],
    [
      "Event response",
      "Event response",
      "audit",
      "Event clock · coverage · sensitivity",
    ],
  ];
  const codes = ["9E", "AA", "AS", "B6", "DL", "F9", "G4", "HA", "MQ", "NK", "OH", "OO", "UA", "WN", "YX"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const defaults = {
    mode: "carrier",
    carrier: "All",
    first: 1,
    last: 12,
    event: "cs",
    geo: "defined",
    metric: "cancel",
    phase: "all",
  };
  const state = { scope: { ...defaults }, chapter: 0, version: 0, renderers: {}, local: {}, data: null };
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const esc = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (k) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[k],
    );
  const num = (n, d = 0) =>
    n == null || !Number.isFinite(+n)
      ? "—"
      : (+n).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (x, n = 2) => (x == null ? "—" : num(x * 100, n) + "%");
  const ratio = (a, b) => (a == null || !(b > 0) ? null : a / b);
  const measure = () => (state.scope.metric === "cancel" ? "Cancellation rate" : "Arrival delay rate");
  const rate = (r, base = false) =>
    !r
      ? null
      : state.scope.metric === "cancel"
        ? ratio(r[base ? "ec" : "c"], r.n)
        : ratio(r[base ? "ed" : "d"], r.a);
  const eventName = () => (state.scope.event === "cs" ? "CrowdStrike" : "Beryl");
  const eventDates = () => (state.scope.event === "cs" ? "12–26 Jul" : "1–15 Jul");
  const geoName = () =>
    state.scope.geo === "houston" || state.scope.event === "beryl"
      ? "IAH / HOU endpoints"
      : "US reporting network";
  const eventWindow = () => state.scope.mode === "event" || state.chapter === 6;
  const monthRange = () => {
    const {first, last} = state.scope;
    if (first === 1 && last === 12) return "Full year";
    return months[first - 1] + (last === first ? "" : "–" + months[last - 1]);
  };
  function scopeName() {
    if (state.chapter === 5) {
      const coverage = eventWindow() && geoName() !== "US reporting network" ? " · Houston source coverage" : "";
      let ownership = "";
      if (state.scope.carrier === "HA") {
        if (eventWindow() || state.scope.last < 9) ownership = " · Hawaiian Holdings before 18 Sep";
        else if (state.scope.first > 9) ownership = " · Alaska Air Group from 18 Sep";
        else ownership = " · Hawaiian Holdings through 17 Sep, Alaska Air Group from 18 Sep";
      }
      return (state.scope.phase === "pre" ? "Pre-event disclosures" : "Historical disclosures") + " · issuer reporting periods" + ownership + coverage;
    }
    if (eventWindow()) {
      if (state.chapter === 4) return "Q3 2024 · operating and consolidated reports";
      return (state.chapter === 3 ? "July 2024 · whole month · traffic context" : eventDates() + " 2024") + " · " + geoName();
    }
    return (monthRange() === "Full year" ? "Full year 2024" : monthRange() + " 2024") +
      (state.chapter === 3 ? " · whole-month traffic context" : " · US reporting network");
  }
  const invalid = () => !eventWindow() && state.scope.first > state.scope.last ? "From month is after To month." : "";
  const blank = (msg) =>
    '<div class="empty"><strong>No matching records</strong><span>' +
    esc(msg || "This selection has no retained observations. A missing value has no rate.") +
    "</span></div>";
  const api = async (view, extra = {}) => {
    const scope = eventWindow() ? {...state.scope, first:7, last:7} : state.scope;
    const response = await fetch("/study/" + view + "?" + new URLSearchParams({ ...scope, ...extra }));
    if (!response.ok) throw Error("Flight data could not be loaded (" + response.status + ").");
    return response.json();
  };
  const panel = (title, body, opts = {}) =>
    '<section class="panel ' +
    (opts.cls || "") +
    '"><header class="panel-head"><div><h2>' +
    esc(title) +
    "</h2>" +
    (opts.note ? "<small>" + esc(opts.note) + "</small>" : "") +
    '</div><div class="panel-tools">' +
    (opts.tools || "") +
    '<button class="expand" title="Focus panel" aria-label="Focus ' +
    esc(title) +
    ' panel">⛶</button></div></header><div class="panel-body">' +
    body +
    "</div></section>";
  const options = (pairs, sel) =>
    pairs
      .map(
        ([v, t]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (String(v) === String(sel) ? "selected" : "") +
          ">" +
          esc(t) +
          "</option>",
      )
      .join("");
  const select = (key, label, pairs) =>
    '<label class="control"><span>' +
    esc(label) +
    '</span><select id="sel-' +
    key +
    '" data-scope="' +
    key +
    '">' +
    options(pairs, state.scope[key]) +
    "</select></label>";
  const kpis = (t) =>
    '<div id="kpis" class="kpis">' +
    [
      ["Scheduled flights", num(t.n)],
      ["Cancelled flights", num(t.c)],
      ["Cancellation rate", pct(ratio(t.c, t.n))],
      ["Arrival delay rate", pct(ratio(t.d, t.a))],
    ]
      .map(([a, b]) => "<div><span>" + a + "</span><strong>" + b + "</strong></div>")
      .join("") +
    "</div>";
  const viewSelect = (id, label, names, active = 0) =>
    '<label class="view-choice">' + esc(label) + '<select id="' + id + '">' +
    options(names.map((name, i) => [i, name]), active) + '</select></label>';
  function onView(id, callback) {
    const control = $("#" + id);
    if (control) control.onchange = () => callback(Number(control.value));
  }
  function table(head, rows) {
    return (
      "<table><thead><tr>" +
      head.map((h) => '<th scope="col">' + esc(h) + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows.map((row) => "<tr>" + row.map((v) => "<td>" + esc(v) + "</td>").join("") + "</tr>").join("") +
      "</tbody></table>"
    );
  }
  function nav() {
    const s = state.scope;
    $("#chapter-picker").innerHTML = options(pages.map((p,i) => [i, "0" + i + "  " + p[0]]), state.chapter);
    const mp = months.map((m, i) => [i + 1, m]);
    const controls = [];
    if (state.chapter !== 6) controls.push(select("mode", "Perspective", [["carrier","By airline"],["event","By event"]]));
    if (eventWindow()) controls.push(select("event", "Event", [["cs","CrowdStrike"],["beryl","Beryl"]]));
    controls.push(select("carrier", "Operating airline", [["All","All airlines"],...codes.map(c => [c,c])]));
    const ownershipPeriod = state.chapter === 5 && s.carrier === "HA";
    if (!eventWindow() && (state.chapter !== 5 || ownershipPeriod)) {
      const range = monthRange();
      controls.push('<details class="scope-menu" id="date-range"><summary>' +
        (ownershipPeriod ? "Ownership period · " + esc(range) : range === "Full year" ? "Date range" : esc(range)) + '</summary><form class="menu-content">' +
        '<label>From<select id="range-start">' + options(mp,s.first) + '</select></label>' +
        '<label>To<select id="range-end">' + options(mp,s.last) + '</select></label>' +
        '<button type="button" id="full-year">Full year</button><button type="submit">Apply</button>' +
        '<small id="date-error" hidden>Choose an end month on or after the start month.</small></form></details>');
    } else if (eventWindow() && s.event === "cs") {
      controls.push('<details class="scope-menu" id="geo-menu"><summary>' +
        ([4,5].includes(state.chapter) ? "Coverage" : "Geography") + '</summary><div class="menu-content">' +
        select("geo", "Event geography", [["defined","US reporting network"],["houston","IAH / HOU endpoints"]]) +
        '</div></details>');
    }
    $("#controlbar").innerHTML = controls.join("");
    const dateForm = $("#date-range form");
    if (dateForm) {
      const applyRange = (first,last) => {
        Object.assign(state.scope,{first,last});
        sessionStorage.setItem("atlas.scope",JSON.stringify(state.scope));
        render();
        $("#date-range summary")?.focus();
      };
      dateForm.onsubmit = e => {
        e.preventDefault();
        const first = Number($("#range-start").value), last = Number($("#range-end").value);
        if (first > last) { $("#date-error").hidden = false; return; }
        applyRange(first,last);
      };
      $("#full-year").onclick = () => applyRange(1,12);
    }
    $("#scope-line").textContent = scopeName();
    $("#grain").textContent = [
      "2024 reporting network",
      "Date × operating airline",
      "Origin → destination",
      "Month × operating airline × segment",
      "Operating quarter / parent Q3",
      "Issuer × document × reporting period",
      "Relative day / UTC hour",
    ][state.chapter];
    $("#page-title").textContent = pages[state.chapter][1];
    $("#sheet").dataset.chapter = state.chapter;
    $("#chapter-index").textContent = "CH 0" + state.chapter;
  }
  function dismissFocus() {
    const panel = $(".panel.focused");
    if (panel) {
      panel.classList.remove("focused");
      $(".expand", panel).title = "Focus panel";
    }
    document.body.classList.remove("focus-active");
  }
  async function render(focus = {}) {
    const version = ++state.version;
    dismissFocus();
    state.local.cleanup?.abort();
    state.local = {cleanup: new AbortController()};
    state.data = null;
    nav();
    const root = $("#sheet");
    for (const chart of $$(".js-plotly-plot", root)) {
      chart._sizeWatch?.disconnect();
      Plotly.purge(chart);
    }
    root.onclick = null;
    root.setAttribute("aria-busy", "true");
    root.innerHTML = '<div class="loading">Reading local extract…</div>';
    try {
      const data = await api(pages[state.chapter][2]);
      if (version !== state.version) return;
      state.data = data;
      root.innerHTML = "";
      await state.renderers[state.chapter](root, data, focus);
      if (version !== state.version) return;
    } catch (error) {
      if (version === state.version) root.innerHTML = blank(error.message);
    }
    if (version === state.version) root.setAttribute("aria-busy", "false");
  }
  function change(chapter, focus) {
    state.chapter = chapter;
    sessionStorage.setItem("atlas.chapter", chapter);
    render(focus);
  }
  function changeScope(key, val) {
    state.scope[key] = ["first", "last"].includes(key) ? Number(val) : val;
    sessionStorage.setItem("atlas.scope", JSON.stringify(state.scope));
    render();
  }
  function mount() {
    const app = $("#atlas");
    if (!app || $("#desk")) return true;
    try {
      Object.assign(state.scope, JSON.parse(sessionStorage.getItem("atlas.scope") || "{}"));
      state.chapter = Math.min(6, Math.max(0, Number(sessionStorage.getItem("atlas.chapter")) || 0));
    } catch {}
    app.innerHTML = `
      <div id="desk">
        <header class="application-bar">
          <div class="app-name"><span class="app-symbol" aria-hidden="true">◈</span> Flight Console</div>
          <select id="chapter-picker" aria-label="Workspace"></select>
        </header>
        <main id="main"><div id="workspace">
          <header class="title-block"><div class="title-copy"><div id="chapter-index"></div><h1 id="page-title"></h1><p id="scope-line"></p></div><div id="controlbar" role="group" aria-label="Analysis scope"></div></header>
          <div id="sheet" aria-live="off"></div>
        </div></main>
        <footer class="statusbar"><span>BTS · 2024</span><span id="grain"></span><span>Local extract</span></footer>
      </div>`;
    $("#chapter-picker").onchange = e => change(Number(e.target.value));
    document.addEventListener("pointerdown", e => {
      for (const menu of $$(".scope-menu[open]")) if (!menu.contains(e.target)) menu.open = false;
    });
    app.addEventListener("click", (e) => {
      const ch = e.target.closest("button[data-chapter]");
      if (ch) {
        if (ch.dataset.perspective || ch.dataset.operator) {
          if (ch.dataset.perspective) state.scope.mode = ch.dataset.perspective;
          if (ch.dataset.operator) state.scope.carrier = ch.dataset.operator;
          sessionStorage.setItem("atlas.scope", JSON.stringify(state.scope));
        }
        change(+ch.dataset.chapter, { issuer: ch.dataset.issuer, sourceId: ch.dataset.sourceId, reportDay: ch.dataset.reportDay, routeDay: ch.dataset.routeDay });
        return;
      }
      const b = e.target.closest(".expand");
      if (b) {
        const panel = b.closest(".panel"),
          open = !panel.classList.contains("focused");
        dismissFocus();
        if (open) {
          panel.classList.add("focused");
          document.body.classList.add("focus-active");
          b.title = "Restore panel";
        }
        window.dispatchEvent(new Event("resize"));
      }
    });
    app.addEventListener("change", (e) => {
      if (e.target.dataset.scope) changeScope(e.target.dataset.scope, e.target.value);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !document.querySelector(".filing-reader[open]")) {
        const menu = $(".scope-menu[open]");
        if (menu) { menu.open = false; $("summary",menu).focus(); return; }
        dismissFocus();
        window.dispatchEvent(new Event("resize"));
      }
    });
    render();
    return true;
  }
  return {
    change,
    pages,
    codes,
    months,
    state,
    $,
    $$,
    esc,
    num,
    pct,
    ratio,
    measure,
    rate,
    eventName,
    eventDates,
    monthRange,
    geoName,
    scopeName,
    invalid,
    blank,
    api,
    panel,
    kpis,
    viewSelect,
    metricSelect: () => select("metric","Chart metric",[["cancel","Cancellation rate"],["delay","Arrival delay rate"]]),
    onView,
    table,
    select,
    options,
    mount,
  };
})();
window.dash_clientside = Object.assign({}, window.dash_clientside, {
  atlas: { mount: () => FlightAtlas.mount() },
});
