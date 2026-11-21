"use strict";
(() => {
  const A = FlightAtlas,
    {
      $,
      $$,
      state,
      pages,
      esc,
      num,
      pct,
      ratio,
      rate,
      measure,
      kpis,
      invalid,
      blank,
      panel,
      viewSelect,
      onView,
      table,
      plot,
      heat,
      linePlot,
      denominator,
      fragment,
    } = A;
  const graph = (id) => '<div id="' + id + '" class="chart"></div>';
  const scopeWarning = () =>
    invalid() ? '<div class="notice">' + esc(invalid()) + " Missing values are shown as —.</div>" : "";
  const legend = '<span class="key"><i></i>Observed <i class="baseline"></i>Weekday baseline</span>';
  function bounds() {
    return state.scope.event === "cs" ? ["2024-07-12", "2024-07-26"] : ["2024-07-01", "2024-07-15"];
  }
  state.renderers[0] = (root, d) => {
    const t = d.totals,
      total = num(t.n);
    const cover =
      '<section class="cover"><div class="overview-metrics"><header class="monitor-header"><b>Network monitor</b><span>BTS / 2024</span></header><div class="cover-readings"><div><small>Scheduled flights</small><strong class="hero-count">' +
      total +
      "</strong></div><div><small>Cancelled</small><b>" +
      num(t.c) +
      "</b></div><div><small>Valid arrivals</small><b>" +
      num(t.a) +
      '</b></div></div></div><div class="overview-series"><div class="monitor-chart-head"><span>Daily ' + esc(measure().toLowerCase()) + '</span><span>Click a date to inspect daily operations</span></div><div class="chart" id="overview-signal"></div></div></section>';
    const guide = '<div class="entry-paths">' +
      '<button data-perspective="carrier" data-chapter="1"><strong>Explore airline operations</strong><span>Operations → finance → disclosures</span></button>' +
      '<button data-perspective="event" data-chapter="6"><strong>Inspect an event or region</strong><span>Event window → affected airports → directed routes</span></button></div>';
    root.innerHTML = scopeWarning() + '<div class="guide-grid">' +
      cover + '<nav class="business-entries" aria-label="Explore flights"><h2>Investigate</h2>' + guide + '</nav></div>';
    if (d.days.length) {
      const peak = d3.greatest(d.days.filter(row => Number.isFinite(rate(row))),r => rate(r));
      plot(
        "overview-signal",
        [
          {
            x: d.days.map((r) => r.Date),
            y: d.days.map((r) => rate(r)),
            mode: "lines",
            line: { color: A.teal, width: 1.7 },
            fill: "tozeroy",
            fillcolor: "rgba(45,127,156,.10)",
            hovertemplate: "%{x|%d %b} · " + measure() + " %{y:.2%}<extra></extra>",
          },
        ],
        {
          annotations: peak && rate(peak) > 0 && d.days.length > 1 ? [{
            x:peak.Date, y:rate(peak), text:peak.Date.slice(8) + " " + A.months[Number(peak.Date.slice(5,7))-1] + " · " + pct(rate(peak)),
            showarrow:true, arrowhead:0, ax:peak.Date === d.days.at(-1).Date ? -45 : 45, ay:14,
            arrowcolor:A.teal, bgcolor:"white", borderpad:3, font:{size:11,color:A.teal}, captureevents:false,
          }] : [],
          xaxis: { showgrid: false, nticks: 8 },
          yaxis: { tickformat: ".2~%", rangemode: "tozero", nticks: 6 },
          margin: { l: 46, r: 15, t: 12, b: 30 },
        },
      );
      $("#overview-signal").on("plotly_click", e => A.change(1, { day: e.points[0].x }));
    } else {
      $("#overview-signal").innerHTML = blank(invalid());
    }
  };
  state.renderers[1] = (root, d, focus) => {
    const carriers = [...new Set(d.cells.map(r => r.Carrier))].sort();
    const single = carriers.length === 1;
    const comparable = carriers.filter(c => d.cells.some(r => r.Carrier === c && r.n > 0 && r.a > 0));
    const defaultView = single ? 2 : 3;
    const viewNames = ["Carrier rates", "Monthly rates", "Baseline deviation", "Carrier profiles", "Quarter to day", "Weekday range"];
    const available = single ? [2,1] : [defaultView, ...[0,1,2,3].filter(i => i !== defaultView && (i !== 0 || comparable.length >= 2))];
    if (d.months.length > 1) available.push(4);
    if (d.days.length > 7) available.push(5);
    const comparisonControls =
      '<label class="control"><span>Comparison</span><select id="comparison-choice">' +
      A.options([[defaultView, viewNames[defaultView]]], defaultView) +
      '<optgroup label="Additional views">' + A.options(available.slice(1).map(i => [i, viewNames[i]]), defaultView) + '</optgroup>' + '</select></label>' +
      '<label id="series-choice" class="control" hidden><span>Deviation series</span><select>' +
      A.options([["","Selected network"], ...carriers.map(c => [c,c])], "") + "</select></label>";
    root.innerHTML =
      scopeWarning() +
      kpis(d.totals) +
      '<div class="operations-grid">' +
      panel("Daily rates", graph("daily") + '<div class="strip-label">' +
        (state.scope.metric === "cancel" ? "Scheduled flights" : "Valid arrivals") +
        ' · daily denominator</div>' + graph("denom"), {
        cls: "timeline",
        note: measure() + " · " + A.eventName() + " " + A.eventDates(),
        tools: A.metricSelect() + legend,
      }) +
      '<div class="measure-strip"><div class="readout" id="day-detail" aria-label="Selected observation" aria-live="polite" aria-atomic="true"></div>' +
      '<button id="pin-day" hidden></button><button id="to-finance" class="story-link" data-chapter="4" hidden></button><section id="day-contribution" hidden aria-label="Airline contribution"></section></div>' +
      panel(viewNames[defaultView], graph("matrix") + '<div id="exact-observation" class="reader" hidden></div><div id="carrier-profiles" hidden></div><div id="period-sheet" hidden></div>', {
        cls: "matrix",
        note: measure(),
        tools: comparisonControls,
      }) +
      "</div>";
    if (!d.days.length) {
      $(".operations-grid .matrix").hidden = true;
      $("#day-detail").innerHTML = blank(invalid());
      return;
    }
    const range = bounds(),
      band = state.scope.mode === "event" || d.days.some((r) => r.Date === range[0]) ? range : undefined;
    linePlot("daily", d.days, "Date", {
      band,
      eventLine: band ? (state.scope.event === "cs" ? "2024-07-19" : "2024-07-08") : undefined,
    });
    const dateStart = Date.parse(d.days[0].Date) - 43200000;
    const dateEnd = Date.parse(d.days.at(-1).Date) + 43200000;
    const axis = {type: "date", range: [new Date(dateStart).toISOString(), new Date(dateEnd).toISOString()], automargin: false};
    const margins = {l: 62, r: 24, autoexpand: false};
    Plotly.relayout($("#daily"), {"margin.l":62, "margin.r":24, "margin.autoexpand":false, "xaxis.range":axis.range, "xaxis.automargin":false});
    const denomKey = state.scope.metric === "cancel" ? "n" : "a";
    const counts = d.days.map(r => r[denomKey]).filter(Number.isFinite);
    const minCount = Math.min(...counts), maxCount = Math.max(...counts);
    const varying = counts.length && minCount !== maxCount;
    $("#denom").hidden = !varying;
    $(".strip-label").textContent = (denomKey === "n" ? "Scheduled flights" : "Valid arrivals") +
      " per day · " + (counts.length ? num(minCount) : "—") + (varying ? "–" + num(maxCount) : "");
    if (varying) plot("denom", denominator(d.days), {
      margin: {...margins, t: 4, b: 4},
      yaxis: {tickmode: "array", tickvals: [minCount,maxCount], tickformat: ",d", automargin:false},
      xaxis: {...axis, showticklabels: false, ticks: ""},
    });
    let compared = null;
    let pinned = false;
    let currentReading;
    let cursorDay = null;
    function trackDay(day) {
      if (!day) return;
      cursorDay = day;
      const charts = [$("#daily"), $("#denom")];
      if ($("#matrix").dataset.pattern === "deviation") charts.push($("#matrix"));
      for (const chart of charts.filter(chart => !chart.hidden)) {
        let line = chart.querySelector(".date-guide");
        if (!line) {
          line = document.createElement("i");
          line.className = "date-guide";
          chart.appendChild(line);
        }
        const axis = chart._fullLayout?.xaxis;
        if (axis) line.style.left = (axis._offset + axis.d2p(day)) + "px";
      }
      const cursor = $("#carrier-profiles .profile-guide");
      const tick = $("#carrier-profiles").dateX;
      if (cursor && tick) cursor.setAttribute("transform", "translate(" + tick(day) + ",0)");
    }
    $("#daily").on("plotly_afterplot", () => trackDay(cursorDay));
    function detail(row, label, series) {
      if (!row || pinned) return false;
      currentReading = row;
      $("#pin-day").hidden = !row.Date;
      $("#pin-day").textContent = "Pin day";
      trackDay(row.Date);
      $("#day-detail").innerHTML =
        "<small>" +
        esc(label) +
        "</small><strong>" +
        pct(rate(row)) +
        "</strong><span>" +
        esc(measure()) +
        " · baseline " +
        pct(rate(row, true)) +
        "</span><span>" +
        num(row.c) +
        " / " +
        num(row.n) +
        " cancelled · " +
        num(row.d) +
        " / " +
        num(row.a) +
        " delayed</span>" +
        (series
          ? fragment(
              series.map((r) => rate(r)),
              180,
              25,
            )
          : "");
      return true;
    }
    function gap(row) {
      const observed = rate(row), baseline = rate(row,true);
      return Number.isFinite(observed) && Number.isFinite(baseline) ? observed-baseline : null;
    }
    function peakDay(rows) {
      return d3.greatest(rows.filter(r => gap(r) != null),r => Math.abs(gap(r)));
    }
    const scopeLabel = single ? carriers[0] : "Network";
    const byCarrier = d3.group(d.cells,r => r.Carrier);
    function showOpening() {
      const carrier = compared || (single ? carriers[0] : null);
      const rows = carrier ? byCarrier.get(carrier) : d.days;
      const peak = peakDay(rows), row = peak || rows.at(-1);
      const delta = peak ? gap(peak)*100 : null;
      const label = (carrier || "Network")+" · "+row.Date+
        (peak ? " · Largest baseline gap ("+(delta>0 ? "+" : "")+num(delta,2)+" pp)" : "");
      if (!pinned) detail(row,label);
      const action = $("#to-finance");
      const operator = (pinned && currentReading?.Carrier) || carrier;
      action.hidden = !operator;
      if (operator) {
        const date = pinned ? currentReading.Date : row.Date;
        action.dataset.operator = operator;
        action.dataset.reportDay = date;
        action.textContent = "View "+operator+" Q"+Math.ceil(Number(date.slice(5,7))/3)+" financials →";
      }
    }
    showOpening();
    const cellsByDay = d3.group(d.cells, r => r.Date);
    function contribution(day) {
      const host = $("#day-contribution");
      host.hidden = single || !day;
      if (host.hidden) return;
      const cancel = state.scope.metric === "cancel";
      const count = cancel ? "c" : "d";
      const denom = cancel ? "n" : "a";
      const outcome = cancel ? "cancellations" : "delayed arrivals";
      const rows = (cellsByDay.get(day) || []).filter(r=>Number.isFinite(r[count]))
        .slice().sort((a,b)=>b[count]-a[count] || a.Carrier.localeCompare(b.Carrier));
      const total = d3.sum(rows,r=>r[count]);
      if (!total) {
        host.textContent = rows.length ? "No " + outcome + " recorded on " + day + "." : "No carrier records for this day.";
        return;
      }
      host.innerHTML = '<div class="contribution-head"><b>Daily ' + outcome +
        '</b><small>' + num(total) + ' across selected airlines</small><small class="carrier-count-detail"></small></div>' +
        '<div class="contribution-list"><div class="contribution-columns"><span>' +
        (cancel ? 'Cancelled flights' : 'Delayed arrivals') + '</span><span>Share of total</span></div>' + rows.map(r => {
          const share = r[count] / total;
          const description = r.Carrier + ' · ' + num(r[count]) + ' / ' + num(r[denom]) +
            (cancel ? ' scheduled' : ' valid arrivals') + ' · ' + pct(rate(r)) + ' ' + measure().toLowerCase();
          return '<div tabindex="0" class="contribution-row" data-detail="' + esc(description) + '" aria-label="' +
            esc(description + ' · ' + pct(share,1) + ' of daily ' + outcome) + '"><b>' + esc(r.Carrier) +
            '</b><span><i style="width:' + share*100 + '%"></i></span><em>' + num(r[count]) + '</em><small>' + pct(share,1) + '</small></div>';
        }).join('') + '</div>';
      const info = host.querySelector(".carrier-count-detail");
      const read = e => { info.textContent = e.target.closest(".contribution-row")?.dataset.detail || ""; };
      host.onpointerover = read;
      host.querySelectorAll(".contribution-row").forEach(row => {
        row.onfocus = read;
        row.onblur = () => { info.textContent = ""; };
      });
      host.onpointerleave = () => { info.textContent = ""; };
    }
    function pin(row, label) {
      pinned = false;
      detail(row, label);
      pinned = true;
      contribution(row.Date);
      $("#day-detail").prepend("Pinned · ");
      $("#pin-day").textContent = "Release";
      showOpening();
    }
    const linkedDay = d.days.find(r => r.Date === focus.day);
    if (linkedDay) pin(linkedDay, scopeLabel + " · " + linkedDay.Date);
    $("#pin-day").onclick = () => {
      if (pinned) {
        pinned = false;
        contribution(null);
        showOpening();
      } else if (currentReading?.Date) {
        pin(currentReading, $("#day-detail small").textContent);
      }
    };
    for (const chart of [$("#daily"), $("#denom")].filter(c => !c.hidden)) {
      const readPoint = (e, commit) => {
        const point = e.points[0], carrier = point.data.meta === "operator" ? point.data.name : null;
        const row = carrier ? d.cells.find(r => r.Date === point.x && r.Carrier === carrier) : d.days.find(r => r.Date === point.x);
        if (row) (commit ? pin : detail)(row, (carrier || scopeLabel) + " · " + row.Date);
      };
      chart.on("plotly_hover", e => readPoint(e,false));
      chart.on("plotly_click", e => readPoint(e,true));
    }
    const profiles = $("#carrier-profiles");
    let lastWidth = 0, lastHeight = 0;
    const resizeProfiles = new ResizeObserver(() => {
      if (!profiles.isConnected || profiles.hidden || !profiles.clientWidth) return;
      const height = profiles.parentElement.clientHeight;
      if (profiles.clientWidth === lastWidth && height === lastHeight) return;
      lastHeight = height;
      lastWidth = profiles.clientWidth;
      A.carrierProfiles(profiles, d.cells, d.days, detail, pin);
      trackDay(cursorDay);
    });
    resizeProfiles.observe(profiles.parentElement);
    state.local.cleanup.signal.addEventListener("abort", () => resizeProfiles.disconnect());
    let activeGroup = 0;
    const operators = new Map();
    for (const row of d.cells) {
      if (!operators.has(row.Carrier))
        operators.set(row.Carrier, { Carrier: row.Carrier, n: 0, c: 0, a: 0, d: 0, ec: 0, ed: 0 });
      const totals = operators.get(row.Carrier);
      for (const k of ["n", "c", "a", "d", "ec", "ed"]) totals[k] += row[k] ?? 0;
    }
    const operatorRows = [...operators.values()].filter(r => comparable.includes(r.Carrier)).sort((a, b) => a.Carrier.localeCompare(b.Carrier));
    const cancelRates = operatorRows.map((r) => ratio(r.c, r.n));
    const delayRates = operatorRows.map((r) => ratio(r.d, r.a));
    const cancelRef = ratio(d.totals.c, d.totals.n),
      delayRef = ratio(d.totals.d, d.totals.a);
    const compareNetwork = operatorRows.length > 1 && cancelRef !== null && delayRef !== null;
    const xmax = Math.max(0.005, ...cancelRates) * 1.09,
      ymax = Math.max(0.01, ...delayRates) * 1.18;
    const matrixChart = $("#matrix");
    const exact = $("#exact-observation");
    let bound = false;
    let rowIndex = new Map();
    function matrix(i) {
      activeGroup = i;
      const name = viewNames[i];
      $(".matrix h2").textContent = name;
      const subtitle = $(".matrix .panel-head small");
      const seriesChoice = $("#series-choice");
      seriesChoice.hidden = i !== 2 || single;
      matrixChart.hidden = i >= 3;
      const sheet = $("#period-sheet");
      sheet.hidden = i < 4;
      exact.hidden = true;
      $("#carrier-profiles").hidden = i !== 3;
      matrixChart.dataset.pattern = "";
      matrixChart.querySelector(".date-guide")?.remove();
      if (i >= 4) {
        sheet.classList.remove("show-weeks");
        subtitle.textContent = measure() + (i === 4 ? " · included dates · pooled by period" : " · Monday to Sunday");
        if (i === 4) A.periodSheet(sheet,d.cells,d.days,detail,pin);
        else A.weekdaySheet(sheet,d.cells);
        return;
      }
      if (i === 3) {
        subtitle.textContent = measure();
        lastWidth = profiles.clientWidth;
        A.carrierProfiles(profiles, d.cells, d.days, detail, pin);
        trackDay(cursorDay);
        return;
      }
      if (i === 2) {
        const carrier = single ? carriers[0] : $("select",seriesChoice).value;
        const rows = carrier ? d.cells.filter(r => r.Carrier === carrier) : d.days;
        rowIndex = new Map(rows.map(r => [r.Date,r]));
        const xs = d3.utcDay.range(new Date(d.days[0].Date), d3.utcDay.offset(new Date(d.days.at(-1).Date),1))
          .map(date => date.toISOString().slice(0,10));
        const values = xs.map(day => {
          const row = rowIndex.get(day), actual = rate(row), base = rate(row,true);
          return actual == null || base == null ? null : (actual-base)*100;
        });
        const limit = Math.max(.1, ...values.map(v => Math.abs(v ?? 0))) * 1.08;
        subtitle.textContent = (carrier || "Network") + " · " + measure() + " minus weekday baseline";
        matrixChart.dataset.pattern = "deviation";
        plot("matrix", [{
          type:"bar", x:xs, y:values,
          marker:{color:values.map(v => v > 0 ? "#b66939" : "#367b88")},
          customdata:xs.map(day => [pct(rate(rowIndex.get(day))),pct(rate(rowIndex.get(day),true))]),
          hovertemplate:"%{x|%d %b} · %{y:+.2f} pp<br>Observed %{customdata[0]} · baseline %{customdata[1]}<extra></extra>",
        }], {margin:{...margins,t:12,b:32}, xaxis:axis,
          yaxis:{title:{text:"Deviation (pp)"},range:[-limit,limit],zeroline:true,zerolinecolor:"#44525a",zerolinewidth:1.5},
          bargap:xs.length > 60 ? .05 : .32, hovermode:"x"});
      } else if (i === 1) {
        const months = [...new Set(d.monthCells.map(r => r.Month))].sort((a,b) => a-b);
        subtitle.textContent = measure() + " · included dates";
        if (single && months.length === 1) {
          const r = d.monthCells[0];
          matrixChart.hidden = true;
          exact.hidden = false;
          exact.innerHTML = '<small>' + esc(r.Carrier + " · " + A.months[r.Month-1]) +
            '</small><strong>' + pct(rate(r)) + '</strong><span>Weekday baseline · ' +
            pct(rate(r,true)) + '</span><span>' + (denomKey === "n" ? "Cancelled / scheduled · " + num(r.c) + " / " + num(r.n)
            : "Delayed / valid arrivals · " + num(r.d) + " / " + num(r.a)) + "</span>";
          return;
        }
        if (single || months.length === 1) {
          const rows = [...d.monthCells].sort(single ? (a,b) => a.Month-b.Month : (a,b) => (rate(b) ?? -1)-(rate(a) ?? -1));
          const series = single ? d3.range(months[0], months.at(-1)+1).map(m => rows.find(r => r.Month === m)) : rows;
          const xs = single ? series.map((_,i) => A.months[months[0]-1+i]) : rows.map(r => r.Carrier);
          plot("matrix", [{x:xs, y:series.map(r => rate(r)),customdata:series,connectgaps:false,
            mode:single ? "lines+markers" : "markers",line:{color:A.teal},marker:{size:8,color:A.teal},
            hovertemplate:"%{x} · %{y:.2%}<extra></extra>"}],
            {yaxis:{title:{text:measure()},tickformat:".2~%"},xaxis:{type:"category"}});
        } else heat("matrix",d.monthCells,"Month","rate");
      } else {
        subtitle.textContent = "Amber: above both network rates · size = scheduled flights";
        carrierScatter();
      }
      if (!bound) {
        matrixChart.on("plotly_hover", e => inspect(e.points[0],false));
        matrixChart.on("plotly_click", e => inspect(e.points[0],true));
        bound = true;
      }
      trackDay(cursorDay);
    }
    function carrierScatter() {
      plot(
        "matrix",
        [
          {
            x: cancelRates,
            y: delayRates,
            text: operatorRows.map((r) => r.Carrier),
            mode: "markers+text",
            textposition: "top center",
            customdata: operatorRows.map((r) => r.Carrier),
            marker: {
              size: operatorRows.map((r) => 7 + 20 * Math.sqrt(r.n / Math.max(1, d.totals.n))),
              color: operatorRows.map((r) => (r.Carrier === compared ? "#d55229" : "#5c7382")),
              line: { color: "#fff", width: 1 },
            },
            hovertemplate:
              "%{text}<br>Cancellation rate %{x:.2%}<br>Arrival delay rate %{y:.2%}<extra></extra>",
          },
        ],
        {
          margin: { l: 53, r: 24, t: 18, b: 43 },
          shapes: compareNetwork
            ? [
                {
                  name: "above both rates",
                  type: "rect",
                  x0: cancelRef,
                  x1: xmax,
                  y0: delayRef,
                  y1: ymax,
                  fillcolor: "#fae8b9",
                  opacity: 0.78,
                  line: { width: 0 },
                  layer: "below",
                },
                {
                  type: "line",
                  x0: cancelRef,
                  x1: cancelRef,
                  yref: "paper",
                  y0: 0,
                  y1: 1,
                  line: { width: 1, color: "#9c8056", dash: "dot" },
                  layer: "below",
                },
                {
                  type: "line",
                  xref: "paper",
                  x0: 0,
                  x1: 1,
                  y0: delayRef,
                  y1: delayRef,
                  line: { width: 1, color: "#9c8056", dash: "dot" },
                  layer: "below",
                },
              ]
            : [],
          xaxis: {
            tickformat: ".1%",
            range: [0, xmax],
            title: { text: "Cancellation rate", font: { size: 10 } },
            rangemode: "tozero",
            showgrid: true,
          },
          yaxis: {
            tickformat: ".2~%",
            title: { text: "Arrival delay rate", font: { size: 10 } },
            range: [0, ymax],
            rangemode: "tozero",
          },
        },
      );
    }
    function compare(carrier) {
      const graph = $("#daily");
      const prev = graph.data?.findIndex((t) => t.meta === "operator");
      if (prev >= 0) Plotly.deleteTraces(graph, prev);
      compared = compared === carrier ? null : carrier;
      if (compared) {
        const z = d.cells.filter((r) => r.Carrier === compared);
        Plotly.addTraces(graph, {
          meta: "operator",
          name: compared,
          mode: "lines",
          line: { width: 2, color: "#c2682b" },
          x: z.map((r) => r.Date),
          y: z.map((r) => rate(r)),
          hovertemplate: compared + " · %{x}<br>" + measure() + " %{y:.2%}<extra></extra>",
        });
      }
      const label = $(".timeline .panel-head small");
      label.textContent =
        measure() +
        " · " +
        (compared ? compared + " in orange · " : "") +
        "shaded band " +
        A.eventName() +
        " " +
        A.eventDates();
      matrix(0);
      showOpening();
    }
    function inspect(pt, commit) {
      if (activeGroup === 0) {
        const row = operators.get(pt.customdata);
        if (row) detail(row, row.Carrier + " · selected scope");
        if (commit && row) compare(row.Carrier);
        return;
      }
      if (activeGroup === 2) {
        const row = rowIndex.get(pt.x);
        if (row) (commit ? pin : detail)(row,(row.Carrier || scopeLabel) + " · " + row.Date);
        return;
      }
      const row = pt.customdata?.Month ? pt.customdata :
        d.monthCells.find(r => r.Carrier === pt.y && r.Month === +pt.x);
      if (!row) return;
      detail(row,row.Carrier + " · " + A.months[row.Month-1]);
      if (commit) {
        const start = "2024-" + String(row.Month).padStart(2,"0") + "-01";
        const end = new Date(Date.UTC(2024,row.Month,0)).toISOString().slice(0,10);
        const shapes = ($("#daily").layout.shapes || []).filter(s => s.name !== "selected");
        Plotly.relayout($("#daily"), {shapes:[...shapes,{name:"selected",type:"rect",xref:"x",yref:"paper",
          x0:start,x1:end,y0:0,y1:1,line:{width:0},fillcolor:"rgba(203,107,50,.14)",layer:"below"}]});
      }
    }
    matrix(defaultView);
    $("#comparison-choice").onchange = e => matrix(Number(e.target.value));
    $("#series-choice select").onchange = () => matrix(2);

  };

  function scheduledHours(rows) {
    if (!rows.length) {
      $("#utc-count").innerHTML = blank(
        invalid() || "No hourly records for these airlines and this geography.",
      );
      return;
    }
    const official = Date.parse(rows[0].OfficialAnchor);
    const stamp = (ms) => new Date(ms).toISOString();
    const interval = (hour) => {
      const start = stamp(official + hour * 3600000);
      const end = stamp(official + (hour + 1) * 3600000);
      return (
        start.slice(0, 10) +
        " " +
        start.slice(11, 16) +
        "–" +
        (start.slice(0, 10) === end.slice(0, 10) ? "" : end.slice(0, 10) + " ") +
        end.slice(11, 16) +
        " UTC"
      );
    };
    const hours = rows.map((r) => r.x),
      available = new Set(hours);
    // Paint right to left so the front edges of the teal Tableau marks remain visible.
    // Stop the ink at internal gaps. Each hover target still spans exactly one hourly bin.
    const painted = [...rows].reverse();
    const inRun = (h) => h < hours[0] || h > hours.at(-1) || available.has(h);
    const widths = painted.map((r) => {
      let radius = 0;
      while (radius < 3 && inRun(r.x - radius - 1) && inRun(r.x + radius + 1)) radius++;
      return 1 + 2 * radius;
    });
    plot(
      "utc-count",
      [
        {
          type: "bar",
          name: "Scheduled flights",
          x: painted.map((r) => r.x),
          y: painted.map((r) => r.n),
          width: widths,
          marker: { color: "#007f83", line: { color: "#d6e5e5", width: 1 } },
          hoverinfo: "skip",
        },
        {
          type: "bar",
          name: "Hour",
          x: hours,
          y: rows.map((r) => r.n),
          width: 1,
          marker: { color: "rgba(0,0,0,0)", line: { width: 0 } },
          meta: "hourly-hit-target",
          customdata: rows.map((r) => [interval(r.x), num(r.n), num(r.c), num(r.diverted)]),
          hovertemplate:
            "Hour %{x} · %{customdata[0]}<br>Scheduled %{customdata[1]}<br>Cancelled %{customdata[2]}<br>Diverted %{customdata[3]}<extra></extra>",
        },
      ],
      {
        margin: { l: 67, r: 17, t: 8, b: 42 },
        hovermode: "x",
        hoverdistance: 2,
        barmode: "overlay",
        shapes: [
          {
            type: "line",
            xref: "x",
            x0: 0,
            x1: 0,
            yref: "paper",
            y0: 0,
            y1: 1,
            line: { color: "#899a9b", dash: "dot", width: 1 },
            layer: "below",
          },
        ],
        xaxis: {
          type: "linear",
          range: [-188, 211],
          dtick: 50,
          showgrid: true,
          zeroline: false,
          title: { text: "Hours from event (UTC)", font: { size: 11 } },
        },
        yaxis: {
          rangemode: "tozero",
          nticks: 5,
          title: { text: "Scheduled flights", font: { size: 11 } },
        },
      },
    );
  }

  let eventInspection;
  state.renderers[6] = (root, d) => {
    const scopeKey = [state.scope.event,state.scope.carrier,A.geoName()].join("|");
    if (eventInspection?.scopeKey !== scopeKey) eventInspection = {scopeKey, day:0, carrier:null, view:0, tab:0};
    const inspection = eventInspection;
    const singleCoverage = state.scope.carrier !== "All" || d.coverage.length === 1;
    const official = d.timing[0]?.OfficialAnchor;
    const anchorTime =
      official &&
      official.slice(11, 16) + "–" + new Date(Date.parse(official) + 3600000).toISOString().slice(11, 16);
    const airline = state.scope.carrier === "All" ? "Selected airlines pooled" : state.scope.carrier;
    const dayScope = state.scope.carrier === "All" ? "All airlines" : state.scope.carrier;
    root.innerHTML =
      scopeWarning() +
      '<div class="event-actions">' + viewSelect("response-mode", "Workspace", ["Response", "Audit"], inspection.view) +
      '<button class="story-link" data-perspective="event" data-chapter="2">Explore ' +
      (A.geoName() === "IAH / HOU endpoints" ? "Houston" : "US") + ' airports &amp; routes →</button></div><div class="audit-grid">'  +
      panel("Scheduled flights by hour", graph("utc-count"), {
        cls: "hourly-schedule",
        note: airline + ". " + A.eventName() + (anchorTime ? " bin 0 = " + anchorTime + " UTC." : "."),
      }) +
      panel("Event clock", graph("event-line"), {
        cls: "timeline",
        note: A.eventName() + " · " + A.eventDates() + " · " + A.geoName(),
        tools: A.metricSelect() + legend,
      }) +
      panel("Day measurement", '<div id="day-measurement" class="reader"></div>' + (singleCoverage
        ? '<section class="window-coverage"><h3>Window coverage</h3><div id="coverage"></div></section>' : ""), {
        cls: "day-inspector",
        note: dayScope,
        tools: '<select id="audit-day" aria-label="Day from event"></select>',
      }) +
      (singleCoverage ? "" : panel("Carrier coverage", '<div id="coverage" class="reader"></div>', {
        cls: "audit-inspector",
        note: "Window totals · selected day",
      })) +
      panel("Audit views", '<div id="audit-body" class="audit-body"></div>', {
        cls: "audit-bottom",
        tools: viewSelect("audit-tabs", "Inspect", ["Carrier × day", "Sensitivity", "UTC timing"], inspection.tab),
      }) +
      "</div>";
    scheduledHours(d.timing);
    if (!d.days.length) {
      $("#event-line").innerHTML = blank(invalid());
    } else {
      linePlot("event-line", d.days, "RelativeDay", { reference: d.baseline, eventLine: 0 });
    }
    const observed = new Map(d.days.map((r) => [r.RelativeDay, r]));
    const reference = new Map(d.baseline.map((r) => [r.RelativeDay, r]));
    const cells = d3.group(
      d.cells,
      (r) => r.RelativeDay,
      (r) => r.Carrier,
    );
    const anchor = state.scope.event === "cs" ? 19 : 8;
    const dayLabel = (day) => "D" + (day < 0 ? "−" + Math.abs(day) : day > 0 ? "+" + day : "0");
    const daySelect = $("#audit-day");
    daySelect.innerHTML = Array.from({ length: 15 }, (_, i) => i - 7)
      .map((day) => '<option value="' + day + '">' + dayLabel(day) + " · " + (anchor + day) + " Jul</option>")
      .join("");
    daySelect.disabled = !d.days.length;
    function markDay(chart, heatmap) {
      if (!chart?.layout) return;
      const shapes = (chart.layout.shapes || []).filter((s) => s.name !== "measurement");
      shapes.push({
        name: "measurement",
        type: "rect",
        xref: "x",
        yref: "paper",
        x0: inspection.day - 0.46,
        x1: inspection.day + 0.46,
        y0: 0,
        y1: 1,
        fillcolor: heatmap ? "rgba(255,255,255,0)" : "rgba(239,173,60,.14)",
        line: { width: heatmap ? 2 : 1, color: "#9b702c" },
        layer: heatmap ? "above" : "below",
      });
      Plotly.relayout(chart, { shapes });
    }
    function readDay(day, carrier = null) {
      if (!Number.isInteger(day) || day < -7 || day > 7) return;
      inspection.day = day;
      $(".event-actions [data-chapter]").dataset.routeDay = "2024-07-" + String(anchor + day).padStart(2,"0");
      inspection.carrier = carrier;
      daySelect.value = String(day);
      $(".day-inspector .panel-head small").textContent = dayScope + " · " + (anchor + day) + " Jul";
      const row = observed.get(day),
        base = reference.get(day);
      const measured = rate(row),
        normal = rate(base, true);
      const delta = measured != null && normal != null ? (measured - normal) * 100 : null;
      const offset = delta == null ? "—" : (delta > 0 ? "+" : "") + num(delta, 2) + " pp";
      const stat = (name, value) => "<div><small>" + esc(name) + "</small><b>" + esc(value) + "</b></div>";
      $("#day-measurement").innerHTML =
        '<div class="day-stamp"><b>' +
        dayLabel(day) +
        "</b><span>" +
        (anchor + day) +
        " July 2024 · " +
        esc(A.eventName()) +
        '</span></div><div class="day-stats">' +
        stat(measure(), pct(measured)) +
        stat("Weekday baseline", pct(normal)) +
        stat("Observed − baseline", offset) +
        '</div><div class="day-counts">' +
        stat("Cancelled / scheduled", num(row?.c) + " / " + num(row?.n)) +
        stat("Delayed / valid arrivals", num(row?.d) + " / " + num(row?.a)) +
        "</div>";
      $("#coverage").innerHTML =
        '<p class="context-note">Baseline · ' +
        (state.scope.event === "cs" ? "1 Jun–18 Jul, excluding 7–10 Jul" : "1 Jun–6 Jul") +
        " · airline × weekday, weighted by flight exposure.</p>" +
        d.coverage
          .map((r) => {
            const z = cells.get(day)?.get(r.Carrier)?.[0];
            return (
              '<div class="coverage-row' +
              (!singleCoverage && r.Carrier === carrier ? " active" : "") +
              '" data-carrier="' +
              esc(r.Carrier) +
              '"><b>' +
              esc(r.Carrier) +
              "</b><span>" +
              esc(r.Dates ? r.Dates + " days · " + num(r.Scheduled) + " scheduled" : r.CoverageState) +
              "</span>" +
              (singleCoverage ? "" : "<small>" + dayLabel(day) + " · " + pct(rate(z)) +
                (state.scope.metric === "cancel" ? " cancelled" : " delayed") +
                " · cancelled " + num(z?.c) + " / " + num(z?.n) +
                " · delayed " + num(z?.d) + " / " + num(z?.a) + "</small>") + "</div>"
            );
          })
          .join("");
      for (const button of $$("#audit-days button")) button.setAttribute("aria-pressed", String(+button.dataset.day === day));
      if (carrier) $("#coverage .active")?.scrollIntoView({ block: "nearest" });
      markDay($("#event-line"), false);
      markDay($("#event-heat"), true);
    }
    if (d.days.length) $("#event-line").on("plotly_click", (e) => readDay(Number(e.points[0].x)));
    daySelect.onchange = () => readDay(Number(daySelect.value));
    readDay(inspection.day, inspection.carrier);
    function audit(i) {
      const el = $("#audit-body");
      inspection.tab = i;
      if (i === 0) {
        el.innerHTML = graph("event-heat");
        if (!d.cells.length) {
          $("#event-heat").innerHTML = blank(invalid());
          return;
        }
        const operators = new Set(d.cells.map(r => r.Carrier));
        if (operators.size === 1) {
          const carrier = d.cells[0].Carrier;
          const byDay = new Map(d.cells.map(r => [r.RelativeDay,r]));
          el.innerHTML = '<div class="table-scroll" id="audit-days"><table><thead><tr><th>Day</th><th>' +
            esc(carrier + " · " + measure()) + '</th><th>Cancelled / scheduled</th><th>Delayed / valid arrivals</th></tr></thead><tbody>' +
            Array.from({length:15}, (_,i) => i-7).map(day => {
              const row = byDay.get(day);
              return '<tr><td><button data-day="' + day + '" aria-pressed="' + (day===inspection.day) + '">' + dayLabel(day) + ' · ' +
                (anchor+day) + ' Jul</button></td><td>' + pct(rate(row)) + '</td><td>' + num(row?.c) + ' / ' + num(row?.n) +
                '</td><td>' + num(row?.d) + ' / ' + num(row?.a) + '</td></tr>';
            }).join("") + '</tbody></table></div>';
          $("#audit-days").onclick = e => {
            const b = e.target.closest("[data-day]");
            if (b) readDay(+b.dataset.day,carrier);
          };
          return;
        }
        const chart = $("#event-heat");
        Promise.resolve(heat("event-heat", d.cells, "RelativeDay", "rate")).then(() => {
          if (!chart.isConnected) return;
          markDay(chart, true);
          chart.on("plotly_click", (e) => readDay(Number(e.points[0].x), e.points[0].y));
        });
        return;
      }
      if (i === 1) {
        const rows = d.sensitivity;
        if (!rows.length) {
          el.innerHTML = blank("No sensitivity scenarios in this scope.");
          return;
        }
        const dateRange = text => String(text).replace(/(Jun|Jul)(\d+)-(Jun|Jul)(\d+)/g,
          (_,a,d,b,e) => a === b ? d + "–" + e + " " + a : d + " " + a + "–" + e + " " + b);
        const signed = x => Number.isFinite(x) ? (x > 0 ? "+" : "") + num(x,2) : "—";
        const extent = (values, zoom = false) => {
          const points = zoom && values.length > 1 && d3.min(values) !== d3.max(values) ? values : [0,...values];
          const lo = Math.min(...points), hi = Math.max(...points);
          return d3.scaleLinear().domain(lo === hi ? [-1,1] : [lo,hi]).nice(4).range([3,97]);
        };
        const values = group => group.map(r => r.DeviationPP).filter(Number.isFinite);
        const byCarrier = d3.group(rows,r => r.Carrier);
        const ordered = [...byCarrier].sort((a,b) =>
          (d3.max(values(b[1])) ?? -Infinity) - (d3.max(values(a[1])) ?? -Infinity) || a[0].localeCompare(b[0]));
        const shared = extent(values(rows));
        function scaleLabels(scale) {
          const [lo,hi] = scale.domain();
          return '<div class="scenario-scale"><span>' + num(lo,lo%1 ? 2 : 0) + '</span><span>' +
            num(hi,hi%1 ? 2 : 0) + ' pp</span></div>';
        }
        function track(group,scale) {
          const v = values(group);
          return '<span class="scenario-track">' + (scale.domain()[0] <= 0 && scale.domain()[1] >= 0 ? '<i style="left:' + scale(0) + '%"></i>' : "") +
            (v.length ? '<em style="left:' + scale(Math.min(...v)) + '%;width:' +
              (scale(Math.max(...v))-scale(Math.min(...v))) + '%"></em>' +
              v.map(n => '<b style="left:' + scale(n) + '%"></b>').join("") : "—") + '</span>';
        }
        el.innerHTML = '<p class="scope-note">Cancellation rate vs baseline (pp) · ' +
          esc(dateRange(rows[0].OutcomeWindow)) + ' · ' + esc(rows[0].Scope) + ' · One dot per baseline</p><div class="scenario-layout">' +
          (ordered.length > 1 ? '<section class="scenario-overview"><h3>All airlines <small>Shared scale</small></h3>' +
            scaleLabels(shared) + '<div class="scenario-list">' + ordered.map(([carrier,group]) =>
              '<button type="button" data-scenario-carrier="' + esc(carrier) + '" aria-label="' +
              esc(carrier + ' · ' + group.map(r=>signed(r.DeviationPP)).join(', ') + ' pp') + '">' +
              esc(carrier) + track(group,shared) + '</button>').join('') + '</div></section>' : '') +
          '<section id="scenario-detail"></section></div>';
        function selectScenario(carrier) {
          inspection.scenarioCarrier = carrier;
          const scenarios = byCarrier.get(carrier);
          const v = values(scenarios), scale = extent(v,true);
          const count = new Set(scenarios.map(r=>r.Scheduled)).size === 1;
          $("#scenario-detail").innerHTML = '<h3>' + esc(carrier) + ' <small>Detail scale</small></h3>' + scaleLabels(scale) +
            scenarios.map(r => '<div class="scenario-result"><div>' +
              esc(dateRange(r.Scenario)) + '<strong>' + signed(r.DeviationPP) + ' pp</strong></div>' + track([r],scale) +
              '<small>' + num(r.Cancelled) + ' cancelled · ' + num(r.ExpectedCancelled,2) + ' expected' +
              (count ? '' : ' · ' + num(r.Scheduled) + ' scheduled') + '</small></div>').join('') +
              (count ? '<p class="scope-note">' + num(scenarios[0].Scheduled) + ' scheduled flights in the outcome window</p>' : '');
          for (const button of el.querySelectorAll("[data-scenario-carrier]"))
            button.setAttribute("aria-pressed",String(button.dataset.scenarioCarrier === carrier));
        }
        const list = el.querySelector(".scenario-list");
        if (list) list.onclick = e => {
          const button = e.target.closest("[data-scenario-carrier]");
          if (button) selectScenario(button.dataset.scenarioCarrier);
        };
        selectScenario(byCarrier.has(inspection.scenarioCarrier) ? inspection.scenarioCarrier : ordered[0][0]);
        return;
      }
      el.innerHTML =
        '<p class="scope-note">Scheduled exposure relative to ' +
        esc(d.timing[0]?.OfficialAnchor ?? "the event anchor") +
        " · " +
        esc(d.timing[0]?.TimeBasis ?? "") +
        ". Installation time is unobserved.</p>" +
        graph("utc-rate");
      plot(
        "utc-rate",
        [
          {
            x: d.timing.map((r) => r.x),
            y: d.timing.map((r) => rate(r)),
            mode: "lines",
            line: { color: A.teal, width: 1.4 },
            hovertemplate: "Hour %{x}<br>" + measure() + " %{y:.2%}<extra></extra>",
          },
        ],
        {
          yaxis: { title: { text: measure(), font: { size: 10 } }, tickformat: ".2~%" },
          xaxis: { title: { text: "Hours from anchor", font: { size: 10 } } },
        },
      );
    }
    if (new Set(d.cells.map(r => r.Carrier)).size === 1) $("#audit-tabs").options[0].textContent = "Daily records";
    let auditReady = false;
    function switchMode(index) {
      inspection.view = index;
      const checking = index === 1;
      $(".audit-grid").classList.toggle("checking", checking);
      $(".hourly-schedule").hidden = checking;
      $(".audit-bottom").hidden = !checking;
      $(".audit-inspector, .window-coverage").hidden = !checking;
      if (checking && !auditReady) { audit(inspection.tab); auditReady = true; }
    }
    switchMode(inspection.view);
    onView("response-mode", switchMode);
    onView("audit-tabs", audit);
  };
})();
