/* Carrier-day cutaways. All rows start at their own zero and share a rate scale. */
"use strict";
FlightAtlas.carrierProfiles = function (element, cells, days, detail, pin) {
  const A = FlightAtlas, dates = days.map(r => r.Date);
  const groups = d3.group(cells, r => r.Carrier);
  const first = ["9E", "DL", "UA", "AA", "WN"];
  const carriers = [...new Set([...first.filter(c => groups.has(c)), ...groups.keys()])];
  const peak = d3.max(cells, r => A.rate(r)) || 0;
  const ceiling = Math.max(.1, Math.ceil(peak * 10) / 10);
  const width = Math.max(240, element.clientWidth);
  const right = width - 24;
  const time = d3.scaleUtc().domain([new Date(Date.parse(dates[0])-43200000), new Date(Date.parse(dates.at(-1))+43200000)]).range([62, right]);
  const x = day => time(new Date(day));
  element.dateX = x;
  const space = element.parentElement.clientHeight;
  const step = Math.max(32,Math.min(46,(space-79)/Math.max(1,carriers.length-1)));
  const amplitude = Math.min(56,step*1.375), top = amplitude+23;
  const anchor = A.state.scope.event === "cs" ? "2024-07-19" : "2024-07-08";
  element.replaceChildren();
  const canvas = d3.select(element).append("svg")
    .attr("viewBox", "0 0 " + width + " " + (top + step * (carriers.length - 1) + 12))
    .attr("role", "group").attr("aria-label", "Daily carrier profiles");
  const ticks = dates.filter((_, i) => i % Math.max(1, Math.ceil(dates.length / 6)) === 0);
  if (dates.includes(anchor)) ticks.push(anchor);
  ticks.push(dates.at(-1));
  const header = A.$(".matrix .panel-head small");
  header.textContent = A.measure() + " · equal scales · full height " + A.pct(ceiling, 0);
  for (const day of new Set(ticks)) {
    if (day !== anchor && dates.includes(anchor) && Math.abs(x(day) - x(anchor)) < 38) continue;
    canvas.append("text").attr("x", x(day)).attr("y", 14).attr("text-anchor", "middle")
      .attr("fill", day === anchor ? "#a9581b" : "#55666a").text(day.slice(8) + " " + A.months[Number(day.slice(5,7))-1]);
  }
  carriers.forEach((carrier, i) => {
    const y0 = top + i * step;
    const byDate = new Map(groups.get(carrier).map(r => [r.Date, r]));
    const observed = dates.map(d => byDate.get(d));
    const y = r => y0 - amplitude * A.rate(r) / ceiling;
    const g = canvas.append("g").attr("data-profile", carrier);
    g.append("line").attr("x1", 55).attr("x2", right).attr("y1", y0).attr("y2", y0).attr("stroke", "#adbfbe");
    g.append("text").attr("x", 11).attr("y", y0).text(carrier);
    const area = d3.area().defined(r => A.rate(r) != null).x(r => x(r.Date)).y0(y0).y1(y);
    g.append("path").attr("d", area(observed)).attr("fill", "#007e80").attr("stroke", "#d6ebe8").attr("stroke-width", 1);
    const rows = groups.get(carrier).filter(r => A.rate(r) != null);
    if (dates.length <= 31) g.selectAll("line.sample").data(rows).join("line")
      .attr("x1", r => x(r.Date)).attr("x2", r => x(r.Date)).attr("y1", y0).attr("y2", y)
      .attr("stroke", "#d1e8e5").attr("stroke-width", 1);
    const selected = byDate.get(anchor);
    if (A.rate(selected) != null) g.append("circle").attr("cx", x(anchor)).attr("cy", y(selected)).attr("r", 3).attr("fill", "#d98737").attr("stroke", "#fff");
    let current = dates.includes(anchor) ? dates.indexOf(anchor) : dates.length - 1;
    const hit = g.append("rect").attr("x", 0).attr("width", width).attr("y", y0-step+1).attr("height", step)
      .attr("fill","transparent").attr("tabindex",0).attr("role","group").attr("aria-label",carrier + " daily rates; use arrow keys to inspect and Enter to pin");
    hit.lower();
    function read(index) {
      current = index;
      const r = observed[index], day = dates[index];
      detail(r || {Date:day}, carrier + " · " + day);
    }
    function pinDay() {
      const r = observed[current];
      if (r) pin(r,carrier+" · "+r.Date);
    }
    g.on("click",e => {
      const [px] = d3.pointer(e,canvas.node());
      current = d3.leastIndex(dates,d => Math.abs(px-x(d)));
      pinDay();
    });
    g.on("pointermove", e => {
      const [px] = d3.pointer(e, canvas.node());
      read(d3.leastIndex(dates, d => Math.abs(px - x(d))));
    });
    hit.on("focus", () => read(current)).on("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); pinDay(); return; }
      if (!["ArrowLeft","ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      read(Math.max(0,Math.min(dates.length-1,current+(e.key === "ArrowRight" ? 1 : -1))));
    });
  });
  canvas.append("line").attr("class","profile-guide").attr("y1",18)
    .attr("y2",top + step * (carriers.length-1)).attr("pointer-events","none");
};

// Each row uses the same horizontal calendar and the same vertical scale as its column.
(() => {
  const A = FlightAtlas;
  function pooled(rows, baseline = false) {
    const cancel = A.state.scope.metric === "cancel";
    const count = baseline ? (cancel ? "ec" : "ed") : (cancel ? "c" : "d");
    const denominator = cancel ? "n" : "a";
    if (!rows?.length || !rows.every(r => Number.isFinite(r[count]) && Number.isFinite(r[denominator]))) return null;
    return A.ratio(d3.sum(rows,r => r[count]), d3.sum(rows,r => r[denominator]));
  }

  A.periodSheet = function(host, cells, days, inspect, pin) {
    const dates = d3.utcDay.range(new Date(days[0].Date), d3.utcDay.offset(new Date(days.at(-1).Date),1))
      .map(day => day.toISOString().slice(0,10));
    const month = date => Number(date.slice(5,7)), quarter = date => Math.ceil(month(date)/3);
    const fields = [
      {label:"Quarter", bucket:quarter, format:n => "Q"+n},
      {label:"Month", bucket:month, format:n => A.months[n-1]},
      {label:"Daily pulse", bucket:date => date, format:date => date},
    ];
    const carriers = d3.groups(cells,r => r.Carrier).sort((a,b) => d3.descending(pooled(a[1]),pooled(b[1])) || a[0].localeCompare(b[0]));
    const series = fields.map(field => {
      const keys = [...new Set(dates.map(field.bucket))];
      const values = carriers.map(([,rows]) => {
        const groups = d3.group(rows,r => field.bucket(r.Date));
        return keys.map(key => pooled(groups.get(key)));
      });
      return {keys,values,max:d3.max(values,v => d3.max(v)) || .01};
    });
    host.innerHTML = '<div class="period-scroll"><div class="period-head"><b>Airline</b>' +
      fields.map((f,i) => '<span>'+f.label+' <small>0–'+A.pct(series[i].max,1)+'</small></span>').join("") +
      '</div><div class="period-rows"></div></div><output class="sheet-reading">Hover a period · Click a day to pin</output>';
    const read = host.querySelector("output");
    carriers.forEach(([carrier,rows], row) => {
      const el = document.createElement("div");
      el.className = "period-row";
      el.innerHTML = '<div><b>'+A.esc(carrier)+'</b><small>'+A.pct(pooled(rows))+'</small></div>';
      host.querySelector(".period-rows").append(el);
      const daily = new Map(rows.map(r => [r.Date,r]));
      fields.forEach((field,col) => {
        const {keys,values,max} = series[col], vals = values[row];
        const svg = d3.select(el).append("svg").attr("viewBox","0 0 240 38").attr("preserveAspectRatio","none")
          .attr("role","group").attr("tabindex",0).attr("aria-label",carrier+" · "+field.label+" · Use arrow keys to inspect");
        const x = i => 6 + 228*i/Math.max(1,keys.length-1), y = v => 34-29*v/max;
        svg.append("path").attr("class","period-line").attr("d",d3.line().defined(Number.isFinite).x((v,i)=>x(i)).y(y)(vals));
        if (col < 2) vals.forEach((v,i) => {
          if (Number.isFinite(v)) svg.append("circle").attr("cx",x(i)).attr("cy",y(v)).attr("r",2.6)
            .attr("fill",v === d3.max(vals) ? "#b34469" : "#627490");
        });
        const cursor = svg.append("circle").attr("r",3.6).attr("fill","#187e83").attr("visibility","hidden");
        let index = 0;
        function show(i, commit) {
          index = Math.max(0, Math.min(i,keys.length-1));
          const key = keys[index], value = vals[index];
          read.textContent = carrier+" · "+field.format(key)+" · "+A.measure()+" "+A.pct(value);
          cursor.attr("cx",x(index)).attr("cy",value == null ? 0 : y(value)).attr("visibility",value == null ? "hidden" : "visible");
          if (col === 2 && daily.has(key)) (commit ? pin : inspect)(daily.get(key), carrier+" · "+key);
        }
        function at(e) { return Math.round((d3.pointer(e,svg.node())[0]-6)/228*(keys.length-1)); }
        svg.on("pointermove",e => show(at(e))).on("click",e => show(at(e),true)).on("focus",() => show(index))
          .on("keydown",e => {
            if (!["ArrowLeft","ArrowRight","Enter"].includes(e.key)) return;
            e.preventDefault();
            show(index + Number(e.key==="ArrowRight") - Number(e.key==="ArrowLeft"),e.key==="Enter");
          });
        function reset() { cursor.attr("visibility","hidden"); read.textContent="Hover a period · Click a day to pin"; }
        svg.on("pointerleave",reset).on("blur",reset);
      });
    });
  };

  A.weekdaySheet = function(host,cells) {
    const weekdays = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
    const groups = d3.groups(cells,r => r.Carrier);
    const curves = groups.map(([id,rows]) => {
      const weeks = d3.group(rows,r => +d3.utcMonday.floor(new Date(r.Date)));
      const byDay = d3.group(rows,r => (new Date(r.Date).getUTCDay()+6)%7);
      const values = weekdays.map((_,i) => {
        const sample = byDay.get(i) || [], rates = sample.map(r=>A.rate(r)).filter(Number.isFinite);
        return {min:d3.min(rates),max:d3.max(rates),rate:pooled(sample),baseline:pooled(sample,true),n:rates.length};
      });
      return {id,values,weeks};
    });
    const ceiling = d3.max(curves,c => d3.max(c.values,v => d3.max([v.max,v.baseline]))) || .01;
    host.innerHTML = '<header class="week-key"><span><i></i>Min–max</span><span><b></b>Pooled rate</span>' +
      '<span><b class="dash"></b>Weekday baseline</span><label><input type="checkbox"> Show individual weeks</label></header>' +
      '<div class="week-grid"></div><output class="sheet-reading">Mon–Sun · Shared scale 0–'+A.pct(ceiling,1)+'</output>';
    const x = i => 13+27*i, y = v => 58-51*v/ceiling;
    const line = d3.line().defined(Number.isFinite).x((v,i)=>x(i)).y(y);
    for (const {id,values,weeks} of curves) {
      const card = d3.select(host.querySelector(".week-grid")).append("section");
      card.append("b").text(id);
      const svg = card.append("svg").attr("viewBox","0 0 190 75").attr("role","group").attr("aria-label",id+" weekly range");
      svg.append("path").attr("class","week-range").attr("d",d3.area().defined(v=>v.n>0)
        .x((v,i)=>x(i)).y0(v=>y(v.min)).y1(v=>y(v.max))(values));
      const traces = svg.append("g").attr("class","week-traces");
      for (const rows of weeks.values()) {
        const rates = Array(7).fill(null);
        rows.forEach(r => { rates[(new Date(r.Date).getUTCDay()+6)%7]=A.rate(r); });
        traces.append("path").attr("d",line(rates));
      }
      for (const key of ["baseline","rate"]) svg.append("path").attr("class","week-"+key).attr("d",line(values.map(v=>v[key])));
      values.forEach((v,i) => {
        svg.append("text").attr("x",x(i)).attr("y",72).attr("text-anchor","middle").text(weekdays[i].slice(0,2));
        if (!v.n) return;
        svg.append("circle").attr("cx",x(i)).attr("cy",y(v.rate)).attr("r",2).attr("fill","#177260");
        const hit = svg.append("rect").attr("fill","transparent").attr("x",x(i)-11).attr("width",22).attr("height",62)
          .attr("tabindex",0);
        const label = id+" · "+weekdays[i]+" · "+v.n+" measured "+(v.n===1?"week":"weeks")+" · range "+A.pct(v.min)+"–"+A.pct(v.max)+
          " · pooled "+A.pct(v.rate)+" · baseline "+A.pct(v.baseline);
        hit.attr("aria-label",label).on("pointerenter focus",()=>{ host.querySelector("output").textContent=label; });
      });
    }
    host.querySelector("input").onchange = e => host.classList.toggle("show-weeks",e.target.checked);
  };
})();
