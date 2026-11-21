"use strict";
(() => {
  const A = FlightAtlas,
    {
      $,
      $$,
      state,
      num,
      pct,
      ratio,
      rate,
      measure,
      esc,
      kpis,
      panel,
      options,
      blank,
      invalid,
      fragment,
      api,
    } = A;
  state.renderers[2] = (root, data, focus = {}) => {
    const routes = data.routes,
      airports = data.airports,
      generation = state.version;
    let origin = "",
      limit = 160,
      search = "",
      page = 0,
      locked = null,
      hovered = null,
      sequence = 0;
    const trends = new Map();
    const trend = (r) => {
      const key = routeKey(r);
      if (!trends.has(key))
        trends.set(
          key,
          api("trend", { o: r.o, b: r.b }).catch((err) => {
            trends.delete(key);
            throw err;
          }),
        );
      return trends.get(key);
    };
    const routeKey = (r) => r.o + " → " + r.b,
      keyMap = new Map(routes.map((r) => [routeKey(r), r]));
    const pos = ([lon, lat]) => [(lon + 219) * 6, (74 - lat) * 8];
    const periods = data.window
      ? d3.utcDay.range(new Date(data.window[0]), d3.utcDay.offset(new Date(data.window[1]),1)).map(d3.utcFormat("%Y-%m-%d"))
      : d3.range(state.scope.first,state.scope.last+1);
    const dayZero = data.window ? periods[7] : null;
    let day = periods.includes(focus.routeDay) ? focus.routeDay : "";
    let dayCounts = null, dayError = false;
    const dayPicker = data.window ? '<label class="view-choice">Map date<select id="route-day">' +
      options([["","Window rates"], ...periods.map(x => [x, Number(x.slice(-2))+" Jul · cancelled"])],day) +
      '</select></label>' : "";
    root.innerHTML =
      kpis(data.totals) +
      '<div class="route-grid">' +
      panel(
        "Directed network",
        '<div class="map-shell"><svg id="map" role="group" aria-label="Interactive directed route map" preserveAspectRatio="xMidYMid meet"><defs><filter id="map-ink" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="table" tableValues=".80 .80 .80 .80 .80 .80 .25 .19 .095"/><feFuncG type="table" tableValues=".86 .86 .86 .86 .86 .86 .36 .24 .136"/><feFuncB type="table" tableValues=".91 .91 .91 .91 .91 .91 .42 .29 .165"/></feComponentTransfer></filter><pattern id="graticule" patternUnits="userSpaceOnUse" width="60" height="80"><path d="M 60 0 L 0 0 0 80" fill="none" stroke="#a1c7d9" stroke-opacity=".13" stroke-width=".55"/></pattern></defs><g id="plan-background"><image filter="url(#map-ink)" href="/assets/census-map.png" x="0" y="0" width="948" height="728" preserveAspectRatio="none"></image><rect x="0" y="0" width="948" height="728" fill="url(#graticule)" pointer-events="none"/></g><g id="globe-background" style="display:none"></g><g id="connections"></g><g id="place-labels"></g><g id="route-focus" pointer-events="none"></g></svg><div id="preview" class="map-preview" aria-live="polite" hidden></div><aside id="route-pair" hidden aria-label="Direction comparison"></aside><div class="map-controls"><button data-zoom="in" aria-label="Zoom in">+</button><button data-zoom="out" aria-label="Zoom out">−</button><button data-zoom="home" title="Contiguous United States">US</button><button data-zoom="alaska" title="Alaska map view">AK</button><button data-zoom="hawaii" title="Hawaii map view">HI</button><button data-zoom="full" title="Include Alaska, Hawaii and Pacific territories">Full extent</button></div></div><div class="map-legend" id="map-note"></div>',
        {
          cls: "map-panel",
          note: "Origin → destination",
          tools:
            dayPicker + A.metricSelect() + '<details class="scope-menu map-layers"><summary>Map options</summary><div class="menu-content map-options"><div id="map-layers"></div>' + A.viewSelect("projection-tabs", "Projection", ["Map", "Globe"]) +
            '<label class="view-choice">Routes drawn<select id="limit">' +
            options(
              [
                [160, "Top 160"],
                [500, "Top 500"],
                [99999, "All routes"],
              ],
              160,
            ) +
            "</select></label></div></details>",
        },
      ) +
      panel("Departure airports", '<div id="origin-ranks"></div>', {
        cls: "airport-ranks",
        note: "Scheduled departures",
        tools: '<input id="origin-search" type="search" aria-label="Find departure airport by code or name" placeholder="Find departure airport" autocomplete="off">',
      }) +
      '<div class="route-side">' +
      panel(
        "Route profile",
        '<div id="profile-label" aria-live="polite"></div><div id="route-profile" class="chart"></div>',
        {
          cls: "profile-panel",
          note: "Selected metric across the current window",
        },
      ) +
      panel(
        "Route inspector",
        '<div class="route-filters"><label>Find an endpoint<input id="route-search" placeholder="e.g. ATL" maxlength="8" autocomplete="off"></label></div><div class="lock-bar"><b id="pin-label"></b><button id="clear">Clear route</button></div><div class="route-table table-scroll" id="routes"></div><div id="route-pager" class="pager"></div>',
        { cls: "inspector", note: A.invalid() || (data.window ? A.eventDates() : A.monthRange()) + " 2024", tools: '<button class="story-link" data-chapter="3" title="Open whole-month traffic for the current airline and geography">Whole-month traffic →</button>' },
      ) +
      "</div></div>";
    const map = $("#map"),
      preview = $("#preview");
    let view,
      globeMode = false,
      previousPlan = [545, 170, 406, 236];
    const globe = A.globeView($("#globe-background"), () => {
      if (globeMode) draw();
    });
    const scopeSeries = api("overview").then((data) =>
      state.scope.mode === "event"
        ? data.days.map((r) => ({ ...r, x: r.Date }))
        : data.months.map((r) => ({ ...r, x: r.Month })),
    );
    let profileKey,
      profileTicket = 0;
    function profile(route) {
      const key = route ? routeKey(route) : "";
      $(".profile-panel h2").textContent = key || "Network trend";
      $(".profile-panel .panel-head small").textContent = key ? "Locked route" : "Selected network";
      if (profileKey === key) return;
      profileKey = key;
      const ticket = ++profileTicket;
      const node = $("#profile-label"),
        chart = $("#route-profile");
      node.textContent = "";
      node.onkeydown = null;
      chart.style.opacity = ".38";
      Promise.all([scopeSeries, route ? trend(route) : Promise.resolve(null)])
        .then(async ([network, selected]) => {
          if (generation !== state.version || ticket !== profileTicket) return;
          const event = state.scope.mode === "event";
          const cancel = state.scope.metric === "cancel";
          const volumeName = cancel ? "Scheduled flights" : "Valid arrivals";
          const lookup = new Map((selected || network).map(row => [row.x, row]));
          const points = network.map(net => {
            const row = lookup.get(net.x);
            const value = rate(row), reference = rate(net);
            return {label:event ? net.x.slice(8) + " Jul" : A.months[net.x - 1],
              value, reference, gap:value == null || reference == null ? null : 100 * (value - reference),
              volume:row?.[cancel ? "n" : "a"], count:row?.[cancel ? "c" : "d"]};
          });
          chart.style.opacity = "1";
          if (!points.length) {
            Plotly.purge(chart);
            chart.textContent = "";
            node.textContent = "No periods in this selection.";
            return;
          }
          const xs = points.map((p,i) => i);
          const main = selected ? {type:"bar", width:0.28,
            y:points.map(p => p.gap), marker:{color:points.map(p => p.gap > 0 ? "#ad502f" : "#487e88")}} :
            {type:"scatter", mode:"lines+markers", y:points.map(p => p.value),
             line:{color:A.teal,width:2}, marker:{size:5}, connectgaps:false};
          const unit = measure() + (selected ? " vs network (pp)" : " (%)");
          const shapes = [];
          if (event) {
            const day = network.findIndex(n => n.x === (state.scope.event === "cs" ? "2024-07-19" : "2024-07-08"));
            if (day >= 0) shapes.push({type:"line",xref:"x",x0:day,x1:day,yref:"paper",y0:0,y1:1,
              line:{width:1,dash:"dot",color:"#8a8fa9"},layer:"below"});
          }
          const readout = document.createElement("div");
          node.replaceChildren(readout);
          node.tabIndex = 0;
          node.setAttribute("aria-label","Inspect periods with arrow keys. Enter pins a period. Escape clears it.");
          let pinned = null, current = null;
          const signed = n => n == null ? "—" : (n > 0 ? "+" : "") + num(n,2) + " pp";
          function read(i) {
            current = i;
            const p = points[i];
            if (!p) {
              readout.innerHTML = '<small>Select a '+ (event ? 'day' : 'month') +' to pin</small>';
            } else {
              const rates = selected ? "Route " + pct(p.value) + " · Network " + pct(p.reference) : measure() + " " + pct(p.value);
              readout.innerHTML = '<b>' + esc((pinned != null ? "Pinned · " : "") + p.label + (selected ? "   " + signed(p.gap) : "")) +
                '</b><small>' + esc(rates + " · " + num(p.count) + " / " + num(p.volume) +
                (cancel ? " scheduled" : " valid arrivals")) + '</small>';
            }
            const band = i == null ? [] : [{type:"rect",xref:"x",x0:i-.41,x1:i+.41,yref:"paper",y0:0,y1:1,
              line:{width:0},fillcolor:"#f9e2ad",opacity:.65,layer:"below"}];
            Plotly.relayout(chart,{shapes:[...band,...shapes]});
          }
          await A.plot(chart, [
            {...main,x:xs,name:unit,hoverinfo:"none"},
            {type:"bar",x:xs,y:points.map(p => p.volume ?? null),yaxis:"y2",name:volumeName,
              width:.56,marker:{color:"#9cabb2"},hoverinfo:"none"}
          ], {
            hovermode:"x", margin:{l:44,r:12,t:21,b:25}, shapes, bargap:.3,
            annotations:[{text:unit,y:1},{text:volumeName,y:.18}].map(label => ({
              ...label,x:0,xref:"paper",yref:"paper",xanchor:"left",yanchor:"bottom",
              showarrow:false,font:{size:11},borderpad:0
            })),
            xaxis:{type:"linear",range:[-.55,points.length-.45],tickmode:"array",
              tickvals:xs.filter(i => !event || i%3===0 || i===xs.length-1),
              ticktext:points.filter((p,i) => !event || i%3===0 || i===xs.length-1).map(p=>p.label),
              tickangle:0,anchor:"y2",tickfont:{size:10}},
            yaxis:{domain:[.36,1],rangemode:"tozero",tickformat:selected ? ".2~f" : ".2~%",
              nticks:3,zeroline:true,zerolinecolor:"#9695a1",automargin:false},
            yaxis2:{domain:[0,.18],rangemode:"tozero",showticklabels:false,showgrid:false,fixedrange:true}
          });
          if (generation !== state.version || ticket !== profileTicket) return;
          function pin(i) {
            pinned = pinned === i ? null : i;
            read(pinned);
          }
          for (const name of ["plotly_click","plotly_hover","plotly_unhover"]) chart.removeAllListeners(name);
          chart.on("plotly_hover",e => { if (pinned == null && e.points.length) read(e.points[0].x); });
          chart.on("plotly_unhover",() => { if (pinned == null && current != null) read(null); });
          chart.on("plotly_click",e => { if (e.points.length) pin(e.points[0].x); });
          node.onkeydown = e => {
            if (!["ArrowLeft","ArrowRight","Enter","Escape"].includes(e.key)) return;
            e.preventDefault();
            if (e.key === "Escape") { pinned = null; read(null); }
            else if (e.key === "Enter") pin(current ?? 0);
            else { const i = Math.max(0,Math.min(xs.length-1,(current ?? -1)+(e.key==="ArrowRight" ? 1 : -1)));
              pinned = null; read(i); }
          };
          read(null);
        })
        .catch(() => {
          if (generation === state.version && ticket === profileTicket) {
            chart.style.opacity = "1";
            chart.textContent = "Profile unavailable";
          }
        });
    }
    $("#map-layers").innerHTML =
      '<div class="layer-controls">' +
      [
        ["borders", "Base geography"],
        ["labels", "Airport codes"],
        ["links", "Directed routes"],
      ]
        .map(
          ([key, label]) =>
            '<label><input type="checkbox" data-layer="' + key + '" checked> ' + label + "</label>",
        )
        .join("") +
      "</div>";
    $("#map-layers").onchange = (e) => {
      if (!e.target.dataset.layer) return;
      map.classList.toggle("hide-" + e.target.dataset.layer, !e.target.checked);
      hide();
    };
    const airportTotals = new Map();
    for (const r of routes) airportTotals.set(r.o, (airportTotals.get(r.o) || 0) + r.n);
    const rankedAirports = [...airportTotals].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]));
    const ranks = $("#origin-ranks"), airportSearch = $("#origin-search");
    function showAirports() {
      const term = airportSearch.value.trim().toLowerCase();
      const matches = term
        ? rankedAirports.filter(([code]) => (code + " " + (airports[code]?.[2] || "")).toLowerCase().includes(term))
        : rankedAirports.slice(0,8);
      if (!term && origin && !matches.some(([code]) => code === origin)) matches.push([origin, airportTotals.get(origin)]);
      ranks.classList.toggle("extended", matches.length > 8);
      ranks.innerHTML = matches.map(([code,n]) =>
        '<button class="airport-rank" data-airport="' + esc(code) + '" aria-pressed="' + (code === origin) +
        '" title="' + esc(airports[code]?.[2] || code) + '"><b>' + esc(code) +
        '</b><span class="rank-rule"><i style="width:' + (100*n/rankedAirports[0][1]) +
        '%"></i></span><span>' + num(n) + '</span></button>'
      ).join("") || blank(term ? "No matching departure airport." : invalid());
    }
    showAirports();
    airportSearch.oninput = showAirports;
    ranks.onclick = (e) => {
      const row = e.target.closest("[data-airport]");
      if (!row) return;
      origin = origin === row.dataset.airport ? "" : row.dataset.airport;
      rowPreview = null;
      page = 0;
      locked = null;
      airportSearch.value = "";
      showAirports();
      draw();
      list();
      (ranks.querySelector('[data-airport="' + row.dataset.airport + '"]') || airportSearch).focus();
    };
    function vbox(arr) {
      view = arr;
      map.setAttribute("viewBox", arr.join(" "));
    }
    vbox([545, 170, 406, 236]);
    function hide() {
      hovered = null;
      sequence++;
      preview.hidden = true;
      profile(locked ? keyMap.get(locked) : null);
    }
    function show(r) {
      if (!r) {
        hide();
        return;
      }
      const key = routeKey(r);
      if (hovered === key) return;
      hovered = key;
      const token = ++sequence;
      preview.hidden = false;
      preview.innerHTML =
        "<span>ROUTE PREVIEW</span><b>" +
        esc(key) +
        "</b><small>" +
        num(r.n) +
        " scheduled · " +
        pct(rate(r)) +
        " " +
        measure().toLowerCase() +
        '</small>' + (day ? '<small>'+Number(day.slice(-2))+' Jul · '+(!dayCounts ? (dayError ? 'unavailable' : 'loading') :
          dayCounts.get(key) == null ? 'no record' : num(dayCounts.get(key))+' cancelled')+'</small>' : '')+
        '<div class="trend-slot">Loading trend…</div>';
      trend(r)
        .then((rows) => {
          if (token !== sequence || hovered !== key || generation !== state.version) return;
          const event = state.scope.mode === "event";
          const values = new Map(rows.map((row) => [String(row.x), rate(row)]));
          const xs = event
            ? Array.from(
                { length: 15 },
                (_, i) => "2024-07-" + String(i + (state.scope.event === "cs" ? 12 : 1)).padStart(2, "0"),
              )
            : Array.from({ length: Math.max(0, state.scope.last - state.scope.first + 1) }, (_, i) =>
                String(i + state.scope.first),
              );
          const box = $(".trend-slot", preview);
          box.innerHTML =
            fragment(
              xs.map((x) => values.get(x) ?? null),
              152,
              29,
            ) +
            "<small>" +
            (event
              ? "Daily · " + A.eventDates()
              : "Whole months · " + A.months[state.scope.first - 1] + "–" + A.months[state.scope.last - 1]) +
            "</small>";
        })
        .catch(() => {
          if (token === sequence) $(".trend-slot", preview).textContent = "Trend unavailable";
        });
    }
    function reverseOf(r) {
      return r && r.b !== r.o ? keyMap.get(routeKey({o:r.b,b:r.o})) : null;
    }
    const pair = A.routePair($("#route-pair"), periods, dayZero, trend, r => {
      if (origin && origin !== r.o) {
        origin = r.o;
        page = 0;
        airportSearch.value = "";
        showAirports();
        draw();
      }
      lock(routeKey(r));
    });
    async function showDay(value) {
      day = value;
      dayCounts = null;
      dayError = false;
      draw();
      if (!value) return;
      try {
        const rows = await api("route-day",{day:value});
        if (generation !== state.version || day !== value) return;
        dayCounts = new Map(rows.map(r => [routeKey(r),r.c]));
      } catch {
        if (generation !== state.version || day !== value) return;
        dayError = true;
      }
      draw();
    }
    if (dayPicker) $("#route-day").onchange = e => showDay(e.target.value);
    const subset = () => routes.filter((r) => !origin || r.o === origin);
    function routeGeometry(r, paired = false) {
      const from = airports[r.o],
        to = airports[r.b];
      if (!from || !to) return null;
      let geometry, mark;
      if (globeMode) {
        const line = globe.route(from, to, paired);
        if (!line) return null;
        ({ geometry, mark } = line);
      } else {
        const [x1, y1] = pos(from),
          [x2, y2] = pos(to),
          dx = x2 - x1,
          dy = y2 - y1;
        const cx = (x1 + x2) / 2 + dy * 0.085,
          cy = (y1 + y2) / 2 - dx * 0.085,
          t = 0.61;
        geometry = "M" + x1 + " " + y1 + " Q" + cx + " " + cy + " " + x2 + " " + y2;
        mark = [
          (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2,
          (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2,
        ];
      }
      return { geometry, mark };
    }
    let rowPreview = null;
    function focusRoute() {
      const layer = $("#route-focus");
      const r = keyMap.get(locked || rowPreview);
      layer.replaceChildren();
      const reverse = locked && reverseOf(r);
      const line = r && routeGeometry(r, Boolean(reverse));
      if (!line) return;
      const points = [r.o, r.b].map((code) =>
        globeMode ? globe.point(airports[code]) : pos(airports[code]),
      );
      const direction = points[0] && points[1] && points[0][0] > points[1][0] ? -1 : 1;
      const returning = reverse && routeGeometry(reverse,true);
      layer.innerHTML =
        (returning ? '<path class="focus-track returning" d="'+returning.geometry+'"/>' : "") +
        (locked ? '<path class="route-halo" d="' + line.geometry + '"/>' : "") +
        '<path class="focus-track" d="' +
        line.geometry +
        '"/>' +
        points
          .map((pt, i) => {
            if (!pt) return "";
            const side = i === 0 ? -direction : direction,
              size = globeMode ? 10 : 5.8;
            return (
              '<g transform="translate(' +
              pt.join(" ") +
              ')"><circle r="' +
              size * 0.42 +
              '"/><text x="' +
              side * size * 0.8 +
              '" y="' +
              (i === 0 ? -size * 0.65 : size * 1.15) +
              '" text-anchor="' +
              (side > 0 ? "start" : "end") +
              '" style="font-size:' +
              size +
              'px">' +
              esc(i === 0 ? r.o : r.b) +
              "</text></g>"
            );
          })
          .join("");
      if (locked) for (const path of layer.querySelectorAll(".focus-track")) {
        const back = path.classList.contains("returning");
        if (!points[back ? 0 : 1]) continue;
        const length = path.getTotalLength();
        if (length < 3) continue;
        const tip = path.getPointAtLength(length * .64), tail = path.getPointAtLength(length * .60);
        const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x) * 180 / Math.PI;
        layer.insertAdjacentHTML("beforeend", '<path class="route-direction'+(back ? ' returning' : '')+'" transform="translate(' +
          tip.x + ' ' + tip.y + ') rotate(' + angle + ')" d="M-3.8,-2.4 L1.2,0 L-3.8,2.4 Z"/>');
        if (back) layer.lastElementChild.dataset.returnDirection = "true";
      }
    }
    function highlight() {
      const r = keyMap.get(locked);
      map.classList.toggle("pair-active",Boolean(r));
      pair(r,reverseOf(r),day);
      focusRoute();
      for (const label of $$("#place-labels [data-airport-code]",map)) {
        label.style.display = r && [r.o,r.b].includes(label.dataset.airportCode) ? "none" : "";
      }
      $$(".mark.pinned", map).forEach((el) => el.classList.remove("pinned"));
      if (locked) {
        const g = map.querySelector('[data-route="' + CSS.escape(locked) + '"]');
        if (g) g.classList.add("pinned");
      }
    }
    function draw() {
      hide();
      if (globeMode) globe.draw();
      const filtered = subset(),
        drawn = filtered.slice(0, limit),
        cut = state.scope.metric === "cancel" ? 0.05 : 0.25;
      map.classList.toggle("daily-counts", Boolean(day));
      const marks = drawn.map((r) => {
        const line = routeGeometry(r);
        if (!line) return "";
        const { geometry, mark } = line;
        const val = rate(r),
          tone = r.n < 100 || val == null ? "thin" : val >= cut ? "high" : "normal";
        const count = dayCounts?.get(routeKey(r));
        const bucket = count == null ? "unreported" : count === 0 ? "none" : count <= 2 ? "few" : count <= 9 ? "some" : "many";
        return (
          '<g class="mark ' +
          (day ? "count-"+bucket : tone) +
          '" data-route="' +
          esc(routeKey(r)) +
          '"><path d="' +
          geometry +
          '"/>' +
          (mark
            ? '<circle class="route-dot" cx="' +
              mark[0] +
              '" cy="' +
              mark[1] +
              '" r="' +
              (globeMode ? 2.6 : 1.8) +
              '"/>'
            : "") +
          "</g>"
        );
      });
      $("#connections").innerHTML = marks.reverse().join("");
      $("#place-labels").innerHTML = ["ANC", "HNL", "SEA", "LAX", "DFW", "IAH", "ORD", "ATL", "JFK", "SJU"]
        .filter((c) => airports[c])
        .map((c) => {
          const projected = globeMode ? globe.point(airports[c]) : pos(airports[c]);
          if (!projected) return "";
          const [x, y] = projected;
          return (
            '<g data-airport-code="' + esc(c) + '" transform="translate(' +
            x +
            " " +
            y +
            ')"><circle r="2.4"/><text x="4" y="-4">' +
            c +
            "</text></g>"
          );
        })
        .join("");
      if (day) {
        const status = dayError ? "Counts unavailable" : !dayCounts ? "Loading counts…" : "Cancelled flights";
        $("#map-note").innerHTML = '<span class="day-key">'+status+' · '+Number(day.slice(-2))+' Jul '+
          '<i class="few"></i>1–2 <i class="some"></i>3–9 <i class="many"></i>10+ <i class="zero"></i>0 <i class="missing"></i>No record</span>'+
          '<span>'+num(drawn.length)+' of '+num(filtered.length)+' routes · window KPIs</span>';
      } else $("#map-note").innerHTML =
        '<span class="key"><i></i>Below ' +
        pct(cut, 0) +
        ' <i class="hot"></i>' +
        pct(cut, 0) +
        '+ <i class="neutral"></i>Under 100 flights / unavailable</span><span>' +
        num(drawn.length) +
        " of " +
        num(filtered.length) +
        " routes · " +
        measure() +
        "</span>";
      highlight();
    }
    function list() {
      const ss = subset().filter((r) => !search || (r.o + " " + r.b).includes(search)),
        visible = locked ? [keyMap.get(locked)] : ss.slice(page * 40, page * 40 + 40);
      $("#clear").disabled = !locked;
      $("#pin-label").textContent = locked ? "Locked · " + locked :
        num(ss.length) + " directed routes" + (origin ? " from " + origin : "");
      $("#routes").innerHTML = visible.length
        ? "<table><thead><tr><th>Directed route</th><th>Scheduled flights</th><th>" +
          esc(measure()) +
          "</th></tr></thead><tbody>" +
          visible
            .map(
              (r) =>
                '<tr><td><button data-lock="' +
                esc(routeKey(r)) +
                '">' +
                esc(routeKey(r)) +
                "</button></td><td>" +
                num(r.n) +
                "</td><td>" +
                pct(rate(r)) +
                "</td></tr>",
            )
            .join("") +
          "</tbody></table>"
        : blank(invalid() || "No routes match these endpoints.");
      if (locked) {
        const r = keyMap.get(locked);
        $("#routes").innerHTML +=
          '<div class="readout"><small>Selected route denominators</small><span>Cancelled / scheduled</span><b>' +
          num(r.c) +
          " / " +
          num(r.n) +
          "</b><span>Delayed / valid arrivals</span><b>" +
          num(r.d) +
          " / " +
          num(r.a) +
          "</b></div>";
      }
      const pages = Math.max(1, Math.ceil(ss.length / 40));
      $("#route-pager").innerHTML = locked
        ? ""
        : '<button data-step="-1" ' +
          (!page ? "disabled" : "") +
          ">Previous</button><small>Page " +
          (page + 1) +
          " / " +
          pages +
          '</small><button data-step="1" ' +
          (page + 1 >= pages ? "disabled" : "") +
          ">Next</button>";
      highlight();
    }
    function lock(key) {
      rowPreview = null;
      locked = key;
      profile(key ? keyMap.get(key) : null);
      list();
    }
    map.addEventListener("pointerover", (e) => {
      const el = e.target.closest(".mark");
      if (el) show(keyMap.get(el.dataset.route));
    });
    map.addEventListener("pointerout", (e) => {
      const el = e.target.closest(".mark");
      if (el && el !== e.relatedTarget?.closest?.(".mark")) hide();
    });
    map.addEventListener("pointerleave", hide);
    const routeList = $("#routes");
    function tablePreview(key) {
      if (rowPreview === key) return;
      rowPreview = key;
      if (!locked) {
        focusRoute();
      }
    }
    routeList.onpointerover = (e) =>
      tablePreview(e.target.closest("tbody tr")?.querySelector("[data-lock]")?.dataset.lock || null);
    routeList.onpointerleave = () => tablePreview(null);
    routeList.onfocusin = (e) => tablePreview(e.target.closest("[data-lock]")?.dataset.lock || null);
    routeList.onfocusout = () => tablePreview(null);
    $("#routes").onclick = (e) => {
      const b = e.target.closest("[data-lock]");
      if (b) lock(b.dataset.lock);
    };
    $("#clear").onclick = () => lock(null);
    $("#route-search").oninput = (e) => {
      rowPreview = null;
      search = e.target.value.trim().toUpperCase();
      profile(null);
      page = 0;
      locked = null;
      list();
    };
    $("#limit").onchange = (e) => {
      limit = +e.target.value;
      draw();
    };
    $("#route-pager").onclick = (e) => {
      const b = e.target.closest("[data-step]");
      if (b) {
        tablePreview(null);
        page += +b.dataset.step;
        list();
        $("#routes").scrollTop = 0;
      }
    };
    function zoom(scale, cx = view[0] + view[2] / 2, cy = view[1] + view[3] / 2) {
      if (globeMode) {
        globe.zoom(scale);
        draw();
        return;
      }
      const w = Math.max(40, Math.min(1150, view[2] * scale)),
        k = w / view[2];
      vbox([cx + (view[0] - cx) * k, cy + (view[1] - cy) * k, w, view[3] * k]);
      hide();
    }
    $(".map-controls").onclick = (e) => {
      const op = e.target.dataset.zoom;
      if (globeMode && ["home", "alaska", "hawaii", "full"].includes(op)) {
        globe.preset(op);
        draw();
        return;
      }
      if (op === "home") vbox([545, 170, 406, 236]);
      if (op === "alaska") vbox([230, 12, 235, 142]);
      if (op === "hawaii") vbox([322, 394, 84, 49]);
      if (op === "full") vbox([0, 0, 948, 728]);
      if (op === "in") zoom(0.72);
      if (op === "out") zoom(1.38);
    };
    const pointer = (e) => {
      const p = map.createSVGPoint();
      p.x = e.clientX;
      p.y = e.clientY;
      return p.matrixTransform(map.getScreenCTM().inverse());
    };
    map.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const p = pointer(e);
        zoom(e.deltaY > 0 ? 1.12 : 0.89, p.x, p.y);
      },
      { passive: false },
    );
    let down = null,
      didPan = false;
    map.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      didPan = false;
      down = {
        pointerId: e.pointerId,
        reverse: Boolean(e.target.closest("[data-return-direction]")),
        x: e.clientX,
        y: e.clientY,
        view: [...view],
        rotation: globe.orientation(),
        key: e.target.closest(".mark")?.dataset.route,
      };
    });
    map.addEventListener("pointermove", (e) => {
      if (down?.pointerId !== e.pointerId || !(e.buttons & 1)) return;
      const dx = e.clientX - down.x,
        dy = e.clientY - down.y;
      if (!didPan && Math.hypot(dx, dy) < 5) return;
      didPan = true;
      map.setPointerCapture(e.pointerId);
      hide();
      const m = map.getScreenCTM();
      if (globeMode) {
        const scale = 57.3 / (globe.scale() * m.a);
        globe.rotate(dx * scale, dy * scale, down.rotation);
        draw();
        return;
      }
      vbox([down.view[0] - dx / m.a, down.view[1] - dy / m.d, view[2], view[3]]);
    });
    map.addEventListener("pointerup", (e) => {
      if (down?.pointerId !== e.pointerId || e.button !== 0) return;
      const start = down;
      down = null;
      if (didPan || Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5) return;
      const reverse = Boolean(e.target.closest("[data-return-direction]"));
      const key = e.target.closest(".mark")?.dataset.route;
      if (start.reverse !== reverse || start.key !== key) return;
      if (reverse) $("#route-pair [data-reverse]")?.click();
      else if (key || locked) lock(key ?? null);
    });
    map.addEventListener("pointercancel", (e) => {
      if (down?.pointerId === e.pointerId) down = null;
    });
    A.onView("projection-tabs", (i) => {
      if (globeMode === Boolean(i)) return;
      if (!globeMode) previousPlan = [...view];
      globeMode = Boolean(i);
      map.dataset.projection = globeMode ? "globe" : "map";
      $("#plan-background").style.display = globeMode ? "none" : "";
      $("#globe-background").style.display = globeMode ? "" : "none";
      vbox(globeMode ? [0, 0, 720, 425] : previousPlan);
      draw();
    });
    if (day) showDay(day);
    else draw();
    list();
  };
})();
