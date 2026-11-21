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
      esc,
      invalid,
      blank,
      panel,
      table,
      fragment,
      options,
      viewSelect,
      onView,
      api,
      months,
    } = A;
  const formatM = (x) => (x == null ? "—" : num(x / 1e6, 2) + "M");
  const fact = (k, v) => '<div class="fact"><small>' + esc(k) + "</small><b>" + esc(v) + "</b></div>";
  const sum = (rows, k) => (rows.length ? rows.reduce((a, r) => a + (r[k] ?? 0), 0) : null);
  const link = (url, title) =>
    /^https?:\/\//i.test(url || "")
      ? '<a class="source-link" href="' +
        esc(url) +
        '" target="_blank" rel="noopener noreferrer">' +
        esc(title) +
        " ↗</a>"
      : "";
  const financePassages = {ALK:"E07", DAL:"F02", ALGT:"F08", JBLU:"E08", LUV:"F09", SAVE:"E05"};
  const filingBase = "/assets/filings/";
  let reportIndex;
  let reportPages = {};
  function loadReportPages() {
    return reportIndex ??= fetch(filingBase + "reports/index.json")
      .then(response => {
        if (!response.ok) throw Error("Report index unavailable");
        return response.json();
      })
      .then(pages => { reportPages = pages; })
      .catch(() => { reportIndex = null; });
  }
  const sourcePage = id => reportPages[id] ?? window.disclosurePassages[id];
  const publisherUrl = p => {
    const page = p.page ?? (p.copy.local ? p.copy.page : null);
    if (page) return p.url + "#page=" + page;
    return p.copy.local ? p.url : p.url + "#:~:text=" + encodeURIComponent(p.text).replace(/-/g,"%2D");
  };
  function passagePreview(id, group, label, claim, choices) {
    const p = choices ? sourcePage(id) : window.disclosurePassages[id];
    if (!p || p.group !== group || (claim && p.claim !== claim)) return "";
    const title = choices?.length > 1 ? '<select id="report-source" aria-label="Report source">' +
      options(choices.map(s => [s.id, s.label]), id) + '</select>' : '<strong>' + esc(label) + '</strong>';
    const action = p.copy.type === "records" ? "View source rows" : "View document";
    return '<figure class="disclosure-passage" data-passage="' + esc(id) + '">' +
      '<figcaption><div>' + title + '<span>' + esc(p.copy.local ? p.citation : id + " · " + p.citation) + '</span></div>' +
      '<button type="button" data-open-filing aria-haspopup="dialog">' + action + '</button>' +
      link(publisherUrl(p),"Publisher") + '</figcaption>' +
      '<button type="button" class="page-strip" data-open-filing aria-label="' + esc(action + " · " + p.citation) +
      '"><img src="' + filingBase + esc(p.copy.image || id + ".webp") + '" alt="' + esc(p.text) + '"></button></figure>';
  }

  // Only the small page clipping is loaded while browsing reports.
  document.addEventListener("click", e => {
    const trigger = e.target.closest("[data-open-filing]");
    if (!trigger) return;
    const id = trigger.closest("[data-passage]").dataset.passage;
    const p = sourcePage(id);
    const pdf = p.copy.type === "pdf";
    const local = filingBase + (p.copy.local || (pdf ? id + ".pdf#page=" + p.copy.page + "&view=FitH," + p.copy.top :
      id + ".html#filing-passage"));
    const kind = {pdf:"PDF", html:"Filed HTML", page:"Filed page", records:"BTS source rows"}[p.copy.type];
    const dlg = document.createElement("dialog");
    dlg.className = "filing-reader";
    dlg.setAttribute("aria-labelledby","filing-reader-title");
    dlg.innerHTML = '<header><div><small>Local document · ' + kind +
      '</small><h2 id="filing-reader-title">' + esc(p.citation) +
      '</h2></div>' + (p.copy.type === "records" ? '<a class="source-link" href="/assets/filings/reports/form41-2024.zip" download>Download CSV (.zip)</a>' : '') + link(publisherUrl(p),"Publisher") +
      '<button type="button" class="reader-close" autofocus>Close</button></header>';
    if (pdf && navigator.pdfViewerEnabled === false) {
      const fallback = document.createElement("div");
      fallback.className = "filing-fallback";
      fallback.innerHTML = '<a href="' + local + '" target="_blank" rel="noopener">Open local PDF ↗</a>' +
        '<img src="' + filingBase + esc((p.copy.image || id + ".webp").replace(/\.webp$/, "-page.webp")) + '" alt="' + esc(p.citation) + '">';
      dlg.append(fallback);
    } else {
      const frame = document.createElement("iframe");
      frame.title = p.citation;
      if (!pdf) frame.setAttribute("sandbox","");
      frame.src = local;
      dlg.append(frame);
    }
    document.body.append(dlg);
    dlg.querySelector(".reader-close").onclick = () => dlg.close();
    dlg.addEventListener("close", () => {
      dlg.remove();
      if (trigger.isConnected) trigger.focus({preventScroll:true});
    },{once:true});
    dlg.showModal();
  });
  // Each dot is one reporting entity. Position across the plot is its within-metric rank.
  function peerProfile(host, rows, selected, metrics, caption) {
    if (!rows.length) {
      host.textContent = "No comparable reports for this period.";
      return;
    }
    const left = 49, right = 244, top = 8, bottom = 57;
    const selectedRow = rows.find(row => row.id === selected);
    const charts = metrics.map(metric => {
      const peers = rows.filter(row => Number.isFinite(row[metric.key]))
        .sort((a,b) => a[metric.key] - b[metric.key] || a.id.localeCompare(b.id));
      const values = peers.map(row => row[metric.key]);
      const value = selectedRow?.[metric.key];
      if (peers.length < 2 || values[0] === values.at(-1)) {
        const number = selected ? value : values[0];
        return '<section class="peer-metric"><h4>' + esc(metric.title) + '</h4><p>' +
          (peers.length && (!selected || Number.isFinite(value)) ? esc(metric.format(number)) : "—") +
          '</p><small>' + (peers.length > 1 ? 'Same value across ' + peers.length + ' reports' :
            peers.length + ' valid reports') + '</small></section>';
      }
      const y = d3.scaleLinear().domain([values[0],values.at(-1)]).range([bottom,top]);
      const x = v => left + (right-left)*(d3.bisectLeft(values,v)+d3.bisectRight(values,v)-1)/(2*(peers.length-1));
      const selectedRank = Number.isFinite(value) ? peers.length - d3.bisectRight(values,value) + 1 : null;
      const selectedText = selectedRank === null ? peers.length + " reports" :
        metric.format(value) + " · #" + selectedRank + "/" + peers.length;
      const dots = peers.slice().sort((a,b) => Number(a.id === selected)-Number(b.id === selected))
        .map(row => '<circle data-peer="' + esc(row.id) + '" cx="' + x(row[metric.key]) +
          '" cy="' + y(row[metric.key]) + '" r="' + (row.id === selected ? 4.6 : 3.1) +
          '" class="' + (row.id === selected ? 'subject' : '') + '"><title>' +
          esc(row.id + " · " + metric.title + " " + metric.format(row[metric.key])) + '</title></circle>').join("");
      const zero = values[0] < 0 && values.at(-1) > 0 ?
        '<path class="zero" d="M' + left + ' ' + y(0) + 'H' + right + '"/><text x="45" y="' + (y(0)+3) + '" text-anchor="end">0</text>' : '';
      return '<section class="peer-metric"><h4>' + esc(metric.title) + '<span>' + esc(selectedText) +
        '</span></h4><svg role="img" aria-label="' + esc(metric.title + ", ranked low to high, " + selectedText) +
        '" viewBox="0 0 252 73"><path class="median" d="M146.5 5V60"/>' +
        '<text x="45" y="11" text-anchor="end">' + esc(metric.format(values.at(-1))) +
        '</text><text x="45" y="59" text-anchor="end">' + esc(metric.format(values[0])) +
        '</text>' + zero + dots + '<text x="49" y="71">Low</text><text x="146.5" y="71" text-anchor="middle">Median</text>' +
        '<text x="244" y="71" text-anchor="end">High</text></svg></section>';
    });
    host.innerHTML = '<div class="peer-head"><strong>Peer profile</strong><small>' + esc(caption) +
       '</small></div><div class="peer-plots">' + charts.join("") + '</div>' +
      '<div class="peer-reading" tabindex="0" aria-label="Inspect peers with left and right arrow keys"></div>';
    const readout = host.querySelector(".peer-reading");
    let index = -1, pinnedPeer = null;
    function read(id) {
      const row = rows.find(item => item.id === id);
      index = row ? rows.indexOf(row) : -1;
      for (const circle of host.querySelectorAll("[data-peer]")) {
        circle.classList.toggle("preview-peer", Boolean(row) && row.id === circle.dataset.peer && row.id !== selected);
      }
      readout.textContent = row ? (pinnedPeer ? "Pinned · " : "") + row.id + " · " + metrics.map(m => m.title + " " +
        (Number.isFinite(row[m.key]) ? m.format(row[m.key]) : "—")).join("  /  ") :
        (selected && !selectedRow ? selected + " outside this comparison set" :
          selected ? "Selected · " + selected : num(rows.length) + " entities") + " · Hover to compare · Click to pin";
    }
    host.onpointerover = e => {
      const dot = e.target.closest("[data-peer]");
      if (!pinnedPeer) read(dot?.dataset.peer);
    };
    function pin(id) {
      pinnedPeer = pinnedPeer === id ? null : id;
      read(pinnedPeer);
    }
    host.onclick = e => {
      const dot = e.target.closest("[data-peer]");
      if (dot) pin(dot.dataset.peer);
    };
    host.onpointerleave = () => read(pinnedPeer);
    readout.onkeydown = e => {
      if (!["ArrowLeft","ArrowRight","Enter","Escape"].includes(e.key)) return;
      e.preventDefault();
      if (e.key === "Escape") { pinnedPeer = null; read(null); }
      else if (e.key === "Enter") pin(rows[Math.max(0,index)].id);
      else {
        pinnedPeer = null;
        read(rows[(index + (e.key === "ArrowRight" ? 1 : -1) + rows.length) % rows.length].id);
      }
    };
    readout.onblur = () => read(pinnedPeer);
    read(null);
  }

  async function comparisonData(view, scoped) {
    if (state.scope.carrier === "All") return scoped;
    try {
      return await api(view, {carrier:"All"});
    } catch {
      return null;
    }
  }
  const volume = new Intl.NumberFormat("en-US", {notation:"compact", maximumFractionDigits:2});
  const trafficMetrics = [
    {key:"pax",title:"Passenger segments",format:n => volume.format(n)},
    {key:"distance",title:"Miles per segment",format:n => num(n,0)},
    {key:"load",title:"Load factor",format:n => pct(n,1)},
  ];
  const financeMetrics = [
    {key:"revenue",title:"Revenue ($m)",format:n => num(n,0)},
    {key:"margin",title:"Operating margin",format:n => num(n,1)+"%"},
  ];
  function trafficSheet(rows, carriers, xs) {
    const metrics = [
      {title:"Passenger segments",read:r => r?.pax,format:v => volume.format(v),color:"#127b86"},
      {title:"Seats",read:r => r?.seats,format:v => volume.format(v),color:"#bd673c"},
      {title:"Load factor",read:r => ratio(r?.rpm,r?.asm),format:v => pct(v,1),color:"#745c87"},
    ];
    const byCarrier = d3.rollup(rows,r => r[0],r => r.carrier,r => r.m);
    const limits = metrics.map(m => d3.extent(rows.map(m.read).filter(Number.isFinite)));
    function cell(carrier, metric, col) {
      const values = xs.map(month => metric.read(byCarrier.get(carrier)?.get(month)));
      const [low,high] = col === 2 ? limits[col] : d3.extent(values.filter(Number.isFinite));
      const x = i => 4+112*i/(xs.length-1);
      const y = v => high === low ? 15 : 27-24*(v-low)/(high-low);
      const path = d3.line().defined(Number.isFinite).x((v,i) => x(i)).y(y)(values);
      const dots = values.map((v,i) => Number.isFinite(v) ?
        '<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(i === xs.length-1 ? 2.8 : 1.6)+'"><title>'+
        esc(carrier+" · "+months[xs[i]-1]+" · "+metric.title+" "+metric.format(v))+'</title></circle>' : "").join("");
      const start = values[0], end = values.at(-1);
      return '<span class="spark-cell" style="--ink:'+metric.color+'"><small>'+ (Number.isFinite(start) ? esc(metric.format(start)) : "—")+
        '</small><svg viewBox="0 0 120 31" preserveAspectRatio="none" aria-hidden="true">' +
        '<path d="'+(path || "")+'"/>'+dots+'</svg><small>'+ (Number.isFinite(end) ? esc(metric.format(end)) : "—")+'</small></span>';
    }
    return '<div class="spark-head"><b>Airline</b>'+metrics.map((m,i) => {
      const extent = limits[i];
      const domain = Number.isFinite(extent[0]) ? m.format(extent[0])+"–"+m.format(extent[1]) : "—";
      return '<span>'+m.title+'<small>'+esc(i === 2 ? domain+" shared" : "Within airline")+'</small></span>';
    }).join("")+'</div>'+carriers.map(c => '<button type="button" class="mini spark-row" data-airline="'+esc(c)+'">'+
      '<b>'+esc(c)+'</b>'+metrics.map((m,i) => cell(c,m,i)).join("")+'</button>').join("");
  }
  let showRouteRecords;
  state.renderers[3] = async (root, d) => {
    const rows = d.series,
      version = state.version,
      s = state.scope;
    const xs = Array.from({ length: 12 }, (_, i) => i + 1).filter(
      (m) => s.mode === "event" ? m === 7 : m >= s.first && m <= s.last,
    );
    const carriers = [...new Set(rows.map((r) => r.carrier))].sort(
      (a, b) =>
        sum(
          rows.filter((r) => r.carrier === b),
          "pax",
        ) -
        sum(
          rows.filter((r) => r.carrier === a),
          "pax",
        ),
    );
    const peers = await comparisonData("traffic",d);
    if (version !== state.version) return;
    const cohort = d3.group(peers?.series ?? [],r => r.carrier);
    const ceiling = Math.max(1, ...rows.map((r) => r.pax));
    const flowAvailable = xs.length > 1 && carriers.length > 1;
    root.innerHTML =
      '<div class="traffic-grid">' +
      panel(
        flowAvailable ? "Traffic & capacity" : "Monthly passenger segments",
        (flowAvailable ? '<div id="traffic-flow" hidden></div>' : "") +
          '<div class="small-multiples">' +
          (flowAvailable ? trafficSheet(rows,carriers,xs) : "") +
          "</div>" +
          (!rows.length ? blank(invalid()) : ""),
        {
          cls: "traffic-main",
          note: flowAvailable ? months[xs[0]-1]+"–"+months[xs.at(-1)-1]+" · first and last month labelled" : "",
          tools: flowAvailable ? viewSelect("traffic-views", "Display", ["Volume bands", "Carrier sheets"], 1) : "",
        },
      ) +
      panel("Monthly detail", '<div id="monthly-detail" class="reader"></div>', {
        cls: "traffic-inspector",
      }) +
      '<details class="records-drawer"><summary>Route records</summary><div class="traffic-table">' +
      '<div class="record-tools"><label>Carrier or endpoint <input id="traffic-term" maxlength="6" placeholder="e.g. 9E or IAH"></label><span id="record-count"></span></div>' +
      '<div id="traffic-table" class="table-scroll"></div><div id="traffic-pager" class="pager"></div></div></details>' +
      "</div>";
    const recordsDrawer = $(".records-drawer");
    if (rows.length && showRouteRecords) {
      recordsDrawer.open = true;
      $(".traffic-grid").classList.add("records-open");
    }
    recordsDrawer.ontoggle = e => {
      showRouteRecords = e.currentTarget.open;
      $(".traffic-grid").classList.toggle("records-open", e.currentTarget.open);
    };
    function capacityProfile(group, period) {
      const total = key => group.length && group.every(r => Number.isFinite(r[key])) ? sum(group,key) : null;
      const rpm = total("rpm"), asm = total("asm");
      const peak = Math.max(rpm ?? 0, asm ?? 0);
      const bar = (key, value) => '<i class="' + key + '" style="width:' + (100*value/peak) + '%"></i>';
      const track = rpm != null && asm > 0 && rpm >= 0 ? '<div class="capacity-overlay" aria-hidden="true">' +
        bar("asm",asm) + bar("rpm",rpm) + '</div>' : "";
      return '<section class="capacity-profile"><small>' + esc(period) + '</small>' +
        fact("Load factor · RPM / ASM",pct(ratio(rpm,asm))) + track +
        '<div class="capacity-key">' + fact("Revenue passenger-miles",num(rpm)) +
        fact("Available seat-miles",num(asm)) + '</div></section>';
    }
    function detail(c, month = null) {
      const z = c ? rows.filter((r) => r.carrier === c) : rows;
      const t = xs.map((m) => [
        months[m - 1],
        ...["pax", "seats"].map((k) =>
          num(
            sum(
              z.filter((r) => r.m === m),
              k,
            ),
          ),
        ),
      ]);
      const focused = month ? z.filter(r => r.m === month) : z;
      const period = month || xs.length === 1 ? months[(month || xs[0])-1] + " 2024 · whole month" :
        months[xs[0]-1] + "–" + months[xs.at(-1)-1] + " 2024 · whole months";
      const capacity = capacityProfile(focused,period);
      $("#monthly-detail").innerHTML = rows.length === 1 ?
        '<div class="segment-profile"><div class="profile-head"><small>' + esc(rows[0].carrier) +
        '</small><strong>' + num(rows[0].pax) + '</strong><span>Passenger segments · ' +
        num(rows[0].seats) + ' seats</span></div>' + capacity + '</div>' :
        fact(c || "All selected operators",formatM(sum(focused,"pax")) + " passenger segments") + capacity +
        '<div class="peer-profile"></div>' + table(["Month", "Passenger segments", "Seats"], t);
      const host = $(".traffic-main .peer-feature") || $("#monthly-detail .peer-profile");
      if (!peers) host.textContent = "Peer data unavailable";
      else if (rows.length) {
        const periodMonths = month ? [month] : xs;
        const records = [];
        for (const [id,group] of cohort) {
          const matched = group.filter(r => periodMonths.includes(r.m));
          if (!matched.length || matched.length !== periodMonths.length) continue;
          const total = key => matched.every(r => Number.isFinite(r[key])) ? sum(matched,key) : null;
          const pax = total("pax"), rpm = total("rpm");
          records.push({id, pax, distance:ratio(rpm,pax), load:ratio(rpm,total("asm"))});
        }
        const periodName = periodMonths.length === 1 ? months[periodMonths[0]-1] :
          months[periodMonths[0]-1] + "–" + months[periodMonths.at(-1)-1];
        peerProfile(host,records,c,trafficMetrics,periodName + " 2024 · same geography · complete months");
      }
      $$("#monthly-detail tbody tr").forEach((tr, i) =>
        tr.classList.toggle("current-month", xs[i] === month),
      );
      $$(".mini").forEach((el) => el.classList.toggle("active", el.dataset.airline === c));
    }
    if (carriers.length === 1) {
      const c = carriers[0],
        z = rows.filter((r) => r.carrier === c),
        main = $(".traffic-main .panel-body");
      if (z.length === 1) {
        main.innerHTML = '<div class="peer-profile peer-feature"></div>';
        $(".traffic-main h2").textContent = c + " · traffic profile";
      } else {
        main.innerHTML = '<div class="chart" id="single-traffic"></div>';
        A.plot(
          "single-traffic",
          [
            {
              x: xs.map(m => months[m-1]),
              y: xs.map(m => z.find(r => r.m === m)?.pax ?? null),
              type: "scatter", mode:"lines+markers", connectgaps:false,
              line:{color:A.teal,width:2},
              marker: { color: A.teal },
              hovertemplate: "%{x} · %{y:,} passenger segments<extra></extra>",
            },
          ],
          { yaxis: { title: { text: "Passenger segments", font: { size: 10 } } } },
        );
        $("#single-traffic").on("plotly_click", e => detail(c,xs[e.points[0].pointNumber]));
        $("#single-traffic").on("plotly_doubleclick", () => detail(c));
      }
    } else if (xs.length === 1 && carriers.length > 1) {
      const list = $(".small-multiples");
      list.className = "month-bars";
      list.innerHTML = carriers.map(c => {
        const row = rows.find(r => r.carrier === c);
        return '<button class="mini" data-airline="' + esc(c) + '"><b>' + esc(c) +
          '</b><i style="width:' + (100 * row.pax / ceiling) + '%"></i><span>' +
          num(row.pax) + '</span></button>';
      }).join("");

    }
    detail(carriers.length === 1 ? carriers[0] : null);
    if (flowAvailable) {
      onView("traffic-views", (i) => {
        $(".traffic-main h2").textContent = i ? "Traffic & capacity" : "Monthly passenger segments";
        $(".traffic-main .panel-head small").textContent = i ? months[xs[0]-1]+"–"+months[xs.at(-1)-1]+" · first and last month labelled" : "Band width shows passenger segments";
        $("#traffic-flow").hidden = !!i;
        $(".small-multiples").hidden = !i;
        detail(null);
        if (!i) A.trafficFlow($("#traffic-flow"), rows, xs, carriers, detail);
      });
    }
    if ($(".small-multiples, .month-bars"))
      $(".small-multiples, .month-bars").onclick = (e) => {
        const b = e.target.closest(".mini");
        if (b) detail(b.classList.contains("active") ? null : b.dataset.airline);
      };
    let page = 0,
      token = 0,
      timer;
    async function records() {
      const ticket = ++token,
        term = $("#traffic-term").value;
      const z = await api("records", { term, page });
      if (ticket !== token || version !== state.version) return;
      $("#record-count").textContent = num(z.count) + " records";
      $("#traffic-table").innerHTML = table(
        ["Month", "Airline", "Route", "Passenger segments", "Seats", "RPM", "ASM", "Load factor"],
        z.rows.map((r) => [
          months[r.MONTH - 1],
          r.carrier,
          r.origin + " → " + r.dest,
          num(r.PASSENGERS),
          num(r.SEATS),
          num(r.RPM),
          num(r.ASM),
          pct(ratio(r.RPM, r.ASM)),
        ]),
      );
      $("#traffic-pager").innerHTML =
        '<button data-step="-1" ' +
        (!page ? "disabled" : "") +
        ">Previous</button><small>Page " +
        (page + 1) +
        " / " +
        Math.max(1, Math.ceil(z.count / 50)) +
        '</small><button data-step="1" ' +
        ((page + 1) * 50 >= z.count ? "disabled" : "") +
        ">Next</button>";
      $("#traffic-table").scrollTop = 0;
    }
    $("#traffic-term").oninput = () => {
      clearTimeout(timer);
      page = 0;
      timer = setTimeout(() => {
        if (state.version === version) records();
      }, 120);
    };
    $("#traffic-pager").onclick = (e) => {
      if (e.target.dataset.step) {
        page += +e.target.dataset.step;
        records();
      }
    };
    records();
  };
  state.renderers[4] = async (root, d, focus) => {
    const version = state.version;
    const [peers] = await Promise.all([comparisonData("finance",d), loadReportPages()]);
    if (version !== state.version) return;
    const op = d.airline,
      par = d.parents;
    const parentOf = r => par.findIndex(v => v.group_id === r?.group_id || v.OwnedOperators?.split(/[^A-Z0-9]+/).includes(r?.group_id));
    const initialOperator = focus.reportDay ? op.findIndex(r => {
      const [start,end] = r.period.split(" to ");
      return focus.reportDay >= start && focus.reportDay <= end;
    }) : 0;
    const initialParent = op.length ? parentOf(op[initialOperator]) : 0;
    function reportPicker(rows, selected, parent) {
      if (!rows.length || (rows.length === 1 && selected === 0)) return "";
      if (!parent && rows.every(row => row.group_id === rows[0].group_id)) {
        return '<fieldset class="quarter-picker"><legend>Operating revenue ($m)</legend><div>' +
          rows.map((row, i) =>
            '<label><input type="radio" class="sr-only" name="operating-quarter" data-fin-select="airline" value="' + i + '"' +
            (i === selected ? ' checked' : '') + '><span><b>Q' + Math.ceil(row.qmonth / 3) + '</b>' +
            '<span>' + num(row.q3_revenue_usd_m, 1) + '</span></span></label>'
          ).join("") + '</div></fieldset>';
      }
      const periods = new Map();
      rows.forEach((row, i) => {
        if (!periods.has(row.period)) periods.set(row.period, []);
        periods.get(row.period).push({row, i});
      });
      const groups = [...periods.keys()].sort().map(period => {
        const quarter = "Q" + Math.ceil(Number(period.slice(5,7)) / 3) + " " + period.slice(0,4);
        const reports = periods.get(period).sort((a,b) =>
          (b.row.q3_revenue_usd_m ?? -Infinity) - (a.row.q3_revenue_usd_m ?? -Infinity));
        const choices = reports.map(({row, i}) => [i, (parent ? row.july_financial_group : row.group_id) +
          " · " + quarter + " · " + (row.q3_revenue_usd_m == null ? "—" : "$" + num(row.q3_revenue_usd_m,1) + "m")]);
        return '<optgroup label="' + quarter + ' · Operating revenue">' + options(choices, selected) + '</optgroup>';
      });
      return '<select aria-label="' + (parent ? "Parent report" : "Operating airline report") +
        '" data-fin-select="' + (parent ? "parent" : "airline") + '">' +
        (selected < 0 ? '<option selected disabled>Select a report</option>' : '') + groups.join("") + '</select>';
    }
    function incomeBridge(r,margin) {
      const sales = r.q3_revenue_usd_m, costs = r.q3_opex_usd_m, income = r.q3_operating_income_usd_m;
      if (![sales,costs,income].every(Number.isFinite) || Math.abs(sales-costs-income) > 0.002) return "";
      const low = Math.min(0,sales,income), high = Math.max(0,sales,income);
      if (low === high) return "";
      const y = v => 8 + 54 * (high - v) / (high - low);
      const zero = y(0), revenue = y(sales), result = y(income);
      const limit = high >= -low ? high : low;
      const tick = d3.ticks(0,limit,2).at(-1);
      const tickLabel = (tick < 0 ? "−$" : "$") + (Math.abs(tick) >= 1000
        ? Math.abs(tick)/1000 + "bn" : Math.abs(tick) + "m");
      const signed = income < 0 ? "Operating loss" : "Operating income";
      const bar = (center, from, to, fill, label) =>
        '<rect x="'+(center-3.5)+'%" y="'+Math.min(from,to)+'" width="7%" height="'+Math.abs(from-to)+
        '" fill="'+fill+'"><title>'+esc(label)+'</title></rect>';
      const rule = (x1,x2,height,kind) => '<line class="'+kind+'" x1="'+x1+'%" x2="'+x2+
        '%" y1="'+height+'" y2="'+height+'"/>';
      return '<svg class="income-bridge" role="img" aria-label="'+esc("Operating revenue less expenses. "+signed+
        " "+num(income,3)+" million dollars. Operating margin "+margin+".")+'">' +
        rule(10,99,zero,"bridge-zero") + '<text x="0" y="'+(zero+4)+'">$0</text>'+
        rule(10,12,y(tick),"bridge-zero") + '<text x="0" y="'+(y(tick)+4)+'">'+tickLabel+'</text>'+
        rule(100/6+3.5,46.5,revenue,"bridge-step")+rule(53.5,500/6-3.5,result,"bridge-step")+
        bar(100/6,zero,revenue,"#747e9d","Operating revenue · $"+num(sales,3)+"m")+
        bar(50,revenue,result,"#c87485","Operating expenses · $"+num(costs,3)+"m")+
        bar(500/6,zero,result,income < 0 ? "#a34c66" : "#316f76",signed+" · $"+num(income,3)+"m")+
        '</svg>';
    }
    function statement(rows, i, parent) {
      const r = rows[i];
      if (!rows.length) return blank(invalid() || "No overlapping reporting period.");
      if (!r) return blank("No linked report for this entity and period.");
      const group = parent ? r.july_financial_group : r.group_id + " · Q" + Math.ceil(r.qmonth / 3);
      const margin = pct(ratio(r.q3_operating_income_usd_m,r.q3_revenue_usd_m),1);
      const bridge = incomeBridge(r,margin);
      return '<button class="fin-row aligned-statement" data-index="' + i + '" data-entity="' + (parent ? "parent" : "airline") +
        '"><strong>' + esc(group) + '</strong><small>' + esc(r.period) + ' · USD million' + (bridge ? ' · Within-report scale' : '') + '</small>' + bridge +
        [["Operating revenue", r.q3_revenue_usd_m], ["Operating expenses", r.q3_opex_usd_m], ["Operating income",r.q3_operating_income_usd_m]]
          .map(([label,value]) => '<span><small>' + label + '</small><b>' + num(value,3) + '</b>' +
            (bridge && label === "Operating income" ? '<small>Margin '+margin+'</small>' : '') + '</span>').join("") + '</button><div class="peer-profile"></div>';
    }
    const pickerSlot = (rows,i,parent) =>
      '<div class="finance-report-picker">'+reportPicker(rows,i,parent)+'</div>';
    root.innerHTML = '<div class="finance-grid">' +
      panel("Operating airline", statement(op,initialOperator,false), {cls:"air-fin", note:"DOT reporting quarter",tools:pickerSlot(op,initialOperator,false)}) +
      panel("Consolidated parent", statement(par,initialParent,true), {cls:"parent-fin", note:"Q3 2024 · July ownership reference",tools:pickerSlot(par,initialParent,true)}) +
      panel("Report details", '<div id="company" class="reader"></div>', {cls:"fin-inspector"}) + "</div>";
    function selectReport(parent,i) {
      const pane = $(parent ? ".parent-fin" : ".air-fin");
      const rows = parent ? par : op;
      pane.querySelector(".finance-report-picker").innerHTML = reportPicker(rows,i,parent);
      pane.querySelector(".panel-body").innerHTML = statement(rows,i,parent);
    }
    function paintComparison(parent) {
      const pane = $(parent ? ".parent-fin" : ".air-fin");
      const host = pane.querySelector(".peer-profile");
      if (!host) return;
      if (!peers) {
        host.textContent = "Peer data unavailable";
        return;
      }
      const selected = (parent ? par : op)[Number(pane.querySelector(".aligned-statement").dataset.index)];
      const rows = (parent ? peers.parents : peers.airline).filter(r => r.period === selected.period)
        .map(r => ({id:r.group_id, revenue:r.q3_revenue_usd_m, margin:r.q3_operating_margin_pct}));
      const quarter = Math.ceil(Number(selected.period.slice(5,7))/3);
      peerProfile(host,rows,selected.group_id,financeMetrics,"Q"+quarter+" "+selected.period.slice(0,4)+" · "+(parent ? "consolidated groups" : "reporting operators"));
    }
    function inspect(entity, i, selectedSource) {
      const operator = op[$(".air-fin .aligned-statement")?.dataset.index];
      const parent = par[$(".parent-fin .aligned-statement")?.dataset.index];
      const periods = [];
      if (operator) periods.push("Operating Q" + Math.ceil(operator.qmonth / 3) + " 2024");
      if (parent) periods.push("Parent Q3 2024");
      if (state.scope.mode === "event" && A.geoName() !== "US reporting network") periods.push("Houston coverage");
      $("#scope-line").textContent = periods.join(" · ") || "No overlapping quarterly reports";
      const isParent = entity === "parent",
        r = (isParent ? par : op)[i];
      if (!r) {
        $("#company").innerHTML = blank(invalid());
        return;
      }
      $$(".fin-row").forEach((b) =>
        b.classList.toggle("active", b.dataset.entity === entity && +b.dataset.index === i),
      );
      const issuer = isParent ? r : par[parentOf(r)];
      const beryl = state.scope.mode === "event" && state.scope.event === "beryl";
      // A July group disclosure belongs to the parent, including when viewing its Q3 operator.
      const q3 = r.period?.startsWith("2024-07-");
      const passageId = !beryl && q3 && issuer ? financePassages[issuer.group_id] : null;
      const context = isParent && ({HA:["F12-HA","Acquisition note · 13 days of Hawaiian results"],
        REPUBLIC_PRIVATE:["F14","Ownership evidence · September 2025 filing"]})[r.group_id];
      const filing = {id: context ? context[0] : isParent ? "Q3-" + r.group_id :
        "BTS-" + r.group_id + "-Q" + Math.ceil(r.qmonth / 3), group:r.group_id,
        label:context ? context[1] : isParent ? "Consolidated financial statement" : "Operating filing · BTS source rows"};
      const eventSource = {id:passageId, group:issuer?.group_id, label:isParent ? "CrowdStrike disclosure excerpt" : "Parent CrowdStrike disclosure"};
      const choices = (isParent && state.scope.mode === "event" ? [eventSource,filing] : [filing,eventSource])
        .filter(s => sourcePage(s.id)?.group === s.group && s.id);
      const active = choices.find(s => s.id === selectedSource) || choices[0];
      const excerpt = active ? passagePreview(active.id,active.group,active.label,null,choices) :
        '<p>Local preview unavailable.</p>';
      const repeatedConclusion = isParent && !beryl && r.event_disclosure && r.basis_warning?.startsWith(r.event_disclosure + "; ");
      const basis = repeatedConclusion ? r.basis_warning.slice(r.event_disclosure.length + 2) : r.basis_warning;
      const disclosureLink = (issuer ? '<button class="crosslink" data-chapter="5" data-issuer="' + esc(issuer.group_id) + '" data-source-id="' + esc(passageId || "") + '">' +
          esc(issuer.july_financial_group) + ' disclosures →</button>' : '');
      $("#company").innerHTML = '<div class="report-excerpt">' + excerpt + '</div><section class="report-notes"><div>' +
        '<div class="inspect-title"><small>' +
        esc(isParent ? "CONSOLIDATED PARENT" : "OPERATING AIRLINE") +
        "</small><h3>" +
        esc(r.july_financial_group) +
        "</h3><p>" +
        esc(r.period) +
        "</p>" + disclosureLink + "</div>" +
        '<div class="mini-facts">' +
        fact("Margin", r.q3_operating_margin_pct == null ? "—" : num(r.q3_operating_margin_pct, 2) + "%") +
        "</div>" +
        fact(isParent ? "July owned operating airlines" : "BTS operator", r.OwnedOperators) +
        "<p>" +
        esc(r.FinancialAvailability) +
        "</p></div><div><h4>Reporting scope</h4><p>" +
        esc(r.scope_warning) +
        "</p><p>" +
        esc(basis) +
        "</p>" +
        (isParent
          ? "<h4>" +
            esc(beryl ? "Beryl filing check" : "Issuer event disclosure") +
            "</h4><p>" +
            esc(beryl ? r.BerylEvidenceStatus : (r.event_disclosure ?? "No quantified amount located.")) +
            "</p>" +
            (!beryl && r.event_metric_unit ? fact("Original disclosure unit", r.event_metric_unit) : "")
          : "") +
        '<p class="locator">' +
        esc(r.source_locator) +
        "</p>" +
        (r.financial_source_url === sourcePage(active?.id)?.url ? "" : link(r.financial_source_url, "Open financial source")) +
        '</div></section>';
      const sourceSelect = $("#report-source");
      if (sourceSelect) sourceSelect.onchange = () => {
        inspect(entity, i, sourceSelect.value);
        $("#report-source")?.focus({preventScroll:true});
      };
    }
    root.onclick = (e) => {
      const b = e.target.closest(".fin-row");
      if (b) inspect(b.dataset.entity, +b.dataset.index);
    };
    root.addEventListener("change", function choose(e) {
      const entity = e.target.dataset.finSelect;
      if (!entity || !root.querySelector(".finance-grid")) return;
      const parent = entity === "parent", i = Number(e.target.value);
      selectReport(parent,i);
      if (parent) {
        const current = op[Number($(".air-fin .aligned-statement")?.dataset.index)];
        if (parentOf(current) !== i) {
          let related = op.findIndex(r => parentOf(r) === i && r.period === current?.period);
          if (related < 0) related = op.findIndex(r => parentOf(r) === i);
          selectReport(false,related);
        }
      } else {
        selectReport(true,parentOf(op[i]));
      }
      paintComparison(false);
      paintComparison(true);
      inspect(entity,i);
      const pane = root.querySelector(parent ? ".parent-fin" : ".air-fin");
      pane.querySelector(".quarter-picker input:checked, select[data-fin-select], .aligned-statement")?.focus({preventScroll:true});
    }, {signal: state.local.cleanup.signal});
    paintComparison(false);
    paintComparison(true);
    if (focus.reportDay && op[initialOperator]) inspect("airline",initialOperator);
    else inspect(par[initialParent] ? "parent" : "airline", par[initialParent] ? initialParent : initialOperator);
  };
  state.renderers[5] = (root, d, focus) => {
    const translate = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, window.disclosureEnglish.get(v) ?? v]));
    const status = value => value.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
    const src = d.sources.map(translate),
      claims = d.policy.map(translate);
    root.innerHTML =
      '<div class="evidence-grid">' +
      panel(
        "Disclosed status",
        '<div class="claims">' +
          (claims
            .map(
              (r, i) =>
                '<button class="claim" data-claim="' +
                i +
                '"><span class="claim-state" data-status="' + esc(r.evidence_state) + '">' +
                esc(status(r.evidence_state)) +
                "</span><b>" +
                esc(r.category_cn) +
                "</b><small>" +
                esc(r.parent_group) +
                " · " +
                esc(r.source_ids) +
                "</small></button>",
            )
            .join("") || blank(invalid() || "No disclosure in this search and period.")) +
          "</div>",
        { cls: "policies", note: "Issuer evidence · historical reporting periods", tools: A.select("phase","Source period",[["all","All periods"],["pre","Pre-event only"]]) },
      ) +
      '<details class="documents evidence-directory"><summary>Original documents · ' + num(src.length) +
        '</summary><div class="source-list">' +
          (src
            .map(
              (r, i) =>
                '<button data-source="' +
                i +
                '"><i>' +
                esc(r.SourceID) +
                "</i><span><b>" +
                esc(r.Title) +
                "</b><small>" +
                esc(r.Issuer) +
                " · " +
                esc(r.PublishedDate ?? "Undated") +
                "</small></span></button>",
            )
            .join("") || blank(invalid())) +
          "</div></details>" +
      panel("Source inspector", '<div id="source-detail" class="reader"></div>', {
        cls: "source-inspector",
        note: "Document details",
      }) +
      "</div>";
    $(".evidence-grid").classList.toggle("single-source", src.length <= 1);
    function claimSources(claim) {
      const ids = (claim?.source_ids || "").split(";").map(id => id.trim());
      return src.flatMap((r,i) => ids.includes(r.SourceID) && (r.Group === claim.Group || r.Group === "EVENT_CONTEXT")
        ? [[i,r.SourceID]] : []);
    }
    function inspect(i, claim = null) {
      const r = src[i];
      $$(".source-list button").forEach((b, j) => b.classList.toggle("active", j === i));
      $$(".claim").forEach((b, j) => b.classList.toggle("active", claims[j] === claim));
      const linked = claim ? claimSources(claim) : [];
      const rail = linked.length > 1 ? '<div id="claim-document" aria-label="Supporting documents">' +
        linked.slice().sort(([a],[b]) => (src[a].PublishedDate || "9999").localeCompare(src[b].PublishedDate || "9999")).map(([index,id]) =>
          '<button data-doc="' + index + '" aria-pressed="' + (index === i) + '"><b>' + esc(id) +
          '</b><small>' + esc(src[index].PublishedDate || "Undated") + '</small></button>').join("") + '</div>' : "";
      const context = claim
        ? '<section class="claim-context"><h4>Claim</h4><h3>' + esc(claim.category_cn) + '</h3><small>' +
          esc(claim.parent_group + " · " + status(claim.evidence_state)) + '</small><p>' + esc(claim.summary_cn) + '</p>' +
          rail + '</section>' : "";
      if (!r) {
        $("#source-detail").innerHTML =
          context + (claim ? "<h4>Scope</h4><p>" + esc(claim.scope_limit_cn) + "</p><small>" + esc(claim.locator) + "</small>" : "") + blank("No matching original document in the selected source period.");
        return;
      }
      $("#source-detail").innerHTML = '<section id="inspected-document"></section>';
      const detail = $("#source-detail");
      if (context) detail.insertAdjacentHTML(focus.issuer ? "beforeend" : "afterbegin",context);
      function paint(index) {
        const r = src[index];
        const url =
          r.SourceID === "P02"
            ? "https://s2.q4cdn.com/181345880/files/doc_downloads/annual/2024/dal-12-31-2023-10k-2-12-24-filed.pdf"
            : r.SourceURL;
        $("#inspected-document").innerHTML =
          (passagePreview(r.SourceID, r.Group, (focus.issuer && window.disclosurePassages[r.SourceID]?.finding) || "Disclosure excerpt", claim?.category_cn) ||
            (claim ? '<small>Excerpt unavailable for this claim</small>' : "")) +
          '<h4>Source summary</h4><p>' + esc(r.Preview) + '</p><h4>Scope</h4><p>' +
          esc(r.ScopeWarning) + '</p>' + (claim ? '<p>' + esc(claim.scope_limit_cn) + '</p>' : "") +
          '<h4>Source</h4><div class="inspect-title"><small>' + esc(r.SourceID + " · " + r.DocumentType) +
          '</small><h3>' + esc(r.Title) + '</h3><p>' + esc(r.Issuer) + '</p></div>' +
          fact("Reporting period", r.ReportPeriod) + fact("Published",r.PublishedDate ?? "Undated") +
          '<p class="locator">' + esc(r.Locator) + '</p>' +
          (claim ? '<p class="locator">' + esc(claim.locator) + '</p>' : "") + link(url,"Read original document");
        $$(".source-list button").forEach((b,j) => b.classList.toggle("active",j === index));
      }
      paint(i);
      const railEl = $("#claim-document");
      if (railEl) {
        let pinned = i;
        const show = e => {
          const choice = e.target.closest("[data-doc]");
          if (choice) paint(+choice.dataset.doc);
        };
        railEl.onpointerover = show;
        railEl.addEventListener("focusin",show);
        railEl.onpointerleave = () => {
          const focused = railEl.querySelector("button:focus-visible");
          paint(focused ? +focused.dataset.doc : pinned);
        };
        railEl.addEventListener("focusout",e => { if (!railEl.contains(e.relatedTarget)) paint(pinned); });
        railEl.onclick = e => {
          const choice = e.target.closest("[data-doc]");
          if (!choice) return;
          pinned = +choice.dataset.doc;
          for (const b of railEl.children) b.setAttribute("aria-pressed",String(b === choice));
          paint(pinned);
        };
      }
    }
    $(".source-list").onclick = (e) => {
      const b = e.target.closest("[data-source]");
      if (b) inspect(+b.dataset.source);
    };
    function inspectClaim(c) {
      inspect(claimSources(c)[0]?.[0] ?? -1,c);
    }
    $(".claims").onclick = e => {
      const b = e.target.closest("[data-claim]");
      if (b) inspectClaim(claims[+b.dataset.claim]);
    };
    if (focus.sourceId && focus.issuer) {
      const i = src.findIndex(r => r.SourceID === focus.sourceId && r.Group === focus.issuer);
      if (i >= 0) {
        const passage = window.disclosurePassages[focus.sourceId];
        const claim = claims.find(c => c.Group === focus.issuer && c.category_cn === passage?.claim &&
          claimSources(c).some(([index]) => index === i));
        inspect(i,claim);
      }
      else $("#source-detail").innerHTML = blank(focus.sourceId + " is outside the current disclosure filters.");
      $(".source-list .active")?.scrollIntoView({block:"nearest"});
    } else if (focus.issuer) {
      const issuerClaims = claims.filter(c => c.Group === focus.issuer);
      const documented = issuerClaims.flatMap(c => claimSources(c).filter(([,id]) => {
        const p = window.disclosurePassages[id];
        return p?.group === c.Group && p.claim === c.category_cn;
      }).map(([index]) => ({claim:c,index}))).at(0);
      const claim = issuerClaims.find(c => claimSources(c).length);
      if (documented) inspect(documented.index,documented.claim);
      else if (claim) inspectClaim(claim);
      else inspect(src.findIndex(r => r.Group === focus.issuer));
      $(".source-list .active")?.scrollIntoView({block:"nearest"});
      $(".claims .active")?.scrollIntoView({block:"nearest"});
    } else if (claims.length) {
      const documented = claims.find(c => claimSources(c).some(([i,id]) => {
        const excerpt = window.disclosurePassages[id];
        return excerpt?.group === src[i].Group && excerpt.claim === c.category_cn;
      }));
      inspectClaim(documented || claims.find(c => claimSources(c).length) || claims[0]);
      $(".claims .active")?.scrollIntoView({block:"nearest"});
    }
    else inspect(0);
  };
})();
