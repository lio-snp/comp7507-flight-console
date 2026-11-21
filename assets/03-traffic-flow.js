/* Month-to-month carrier ranks. Each measured cross-section uses a common absolute passenger scale. */
"use strict";
(() => {
  const A = FlightAtlas;
  A.trafficFlow = (element, records, months, carriers, onInspect) => {
    const palette = [
      "#437da0",
      "#66aaa0",
      "#be8b5d",
      "#8a7cbb",
      "#b86378",
      "#97ad63",
      "#6f94bd",
      "#c8a952",
      "#a37aa5",
      "#71a7c1",
      "#8d9b85",
      "#c68f93",
      "#6c90a0",
      "#b09577",
      "#7586a6",
    ];
    const airlineOrder = [
      "WN",
      "DL",
      "AA",
      "UA",
      "OO",
      "NK",
      "AS",
      "F9",
      "B6",
      "YX",
      "G4",
      "MQ",
      "OH",
      "9E",
      "HA",
    ];
    const color = new Map(airlineOrder.map((code, i) => [code, palette[i]]));
    const width = 800,
      height = Math.max(300, Math.min(560, Math.round(800 * (element.clientHeight - 70) / Math.max(element.clientWidth, 1)))),
      left = 40,
      right = 47,
      top = 20,
      bottom = 25,
      gap = 1.1;
    const usable = height - top - bottom,
      xs = d3
        .scalePoint()
        .domain(months)
        .range([left, width - right]);
    const byMonth = d3.group(records, (r) => r.m);
    const maximum = d3.max(months, (m) => d3.sum(byMonth.get(m) || [], (r) => r.pax)) || 1;
    const unit = (usable - gap * (carriers.length - 1)) / maximum;
    const series = new Map(carriers.map((c) => [c, new Map()]));
    for (const month of months) {
      const group = [...(byMonth.get(month) || [])].sort(
        (a, b) => b.pax - a.pax || a.carrier.localeCompare(b.carrier),
      );
      const bandHeight = d3.sum(group, (r) => r.pax) * unit + Math.max(0, group.length - 1) * gap;
      let y = top + (usable - bandHeight) / 2;
      group.forEach((r, i) => {
        const h = r.pax * unit;
        series
          .get(r.carrier)
          .set(month, { m: month, x: xs(month), lo: y, hi: y + h, rank: i + 1, record: r });
        y += h + gap;
      });
    }
    function ribbon(a, b) {
      const mid = (a.x + b.x) / 2;
      return `M${a.x},${a.lo} C${mid},${a.lo} ${mid},${b.lo} ${b.x},${b.lo} L${b.x},${b.hi} C${mid},${b.hi} ${mid},${a.hi} ${a.x},${a.hi} Z`;
    }
    element.innerHTML =
      '<div class="flow-readout" aria-live="polite"></div><svg class="flow-canvas" viewBox="0 0 800 ' + height + '" aria-label="Carrier ranks and passenger segments by month"></svg><div class="flow-legend"></div>';
    const svg = d3.select(element.querySelector("svg"));
    svg
      .append("g")
      .selectAll("line")
      .data(months)
      .join("line")
      .attr("class", "month-line")
      .attr("x1", (m) => xs(m))
      .attr("x2", (m) => xs(m))
      .attr("y1", top - 4)
      .attr("y2", height - bottom + 4);
    const bands = svg
      .append("g")
      .selectAll("g")
      .data(carriers)
      .join("g")
      .attr("class", "traffic-band")
      .attr("data-carrier", (d) => d)
      .attr("fill", (c) => color.get(c));
    bands.each(function (c) {
      const rows = series.get(c),
        group = d3.select(this);
      for (let i = 0; i < months.length; i++) {
        const a = rows.get(months[i]),
          b = rows.get(months[i + 1]);
        if (!a) continue;
        if (b) group.append("path").attr("d", ribbon(a, b));
        group
          .append("rect")
          .attr("x", a.x - 1)
          .attr("y", a.lo)
          .attr("width", 2)
          .attr("height", Math.max(0.5, a.hi - a.lo))
          .attr("fill", "#fff").attr("fill-opacity", 0.68);
      }
    });
    // Label only at measured month positions, inside bands tall enough to hold type.
    const checkpoints =
      months.length < 5
        ? [months[Math.floor(months.length / 2)]]
        : [months[Math.round((months.length - 1) * 0.2)], months[Math.round((months.length - 1) * 0.7)]];
    bands.each(function (carrier) {
      const marks = checkpoints
        .map((month) => series.get(carrier).get(month))
        .filter((v) => v && v.hi - v.lo >= 19);
      d3.select(this)
        .selectAll("text")
        .data(marks)
        .join("text")
        .attr("class", "band-caption")
        .attr("x", (v) => v.x)
        .attr("y", (v) => (v.lo + v.hi) / 2)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central")
        .style("fill", d3.lab(color.get(carrier)).l < 52 ? "#fff" : "#142733")
        .text((v) => carrier + "  " + A.num(v.record.pax / 1e6, 1) + "M");
    });
    const last = months.at(-1);
    svg
      .append("g")
      .selectAll("text")
      .data(
        carriers.filter((c) => {
          const v = series.get(c).get(last);
          return v && v.hi - v.lo >= 10;
        }),
      )
      .join("text")
      .attr("x", width - right + 6)
      .attr("y", (c) => {
        const v = series.get(c).get(last);
        return (v.lo + v.hi) / 2 + 3;
      })
      .text((c) => c);
    svg
      .append("g")
      .selectAll("text")
      .data(months)
      .join("text")
      .attr("text-anchor", "middle")
      .attr("x", (m) => xs(m))
      .attr("y", height - 6)
      .text((m) => A.months[m - 1]);
    const cursor = svg
      .append("line")
      .attr("class", "flow-cursor")
      .attr("y1", top - 5)
      .attr("y2", height - bottom + 5)
      .style("display", "none");
    const legend = element.querySelector(".flow-legend"),
      readout = element.querySelector(".flow-readout");
    legend.innerHTML = carriers
      .map(
        (c) =>
          '<button data-carrier="' +
          c +
          '"><i style="background:' +
          color.get(c) +
          '"></i>' +
          c +
          "</button>",
      )
      .join("");
    let locked = null,
      lockMonth = last,
      shown = null,
      shownMonth = null;
    function show(carrier, month) {
      const r = series.get(carrier)?.get(month);
      bands.classed("inspected",c => c === carrier)
        .style("opacity", c => carrier && c !== carrier ? 0.26 : 1);
      for (const b of legend.children) b.setAttribute("aria-pressed", String(b.dataset.carrier === locked));
      if (!r) {
        cursor.style("display", "none");
        readout.textContent = "Band width = monthly passenger segments · ordered by volume at each month";
      } else {
        cursor.attr("x1", xs(month)).attr("x2", xs(month)).style("display", "");
        readout.textContent =
          (locked ? "Locked · " : "") +
          carrier +
          "  /  " +
          A.months[month - 1] +
          "  /  " +
          A.num(r.record.pax) +
          " passenger segments  /  rank " +
          r.rank;
      }
      if (carrier !== shown || month !== shownMonth) {
        shown = carrier;
        shownMonth = month;
        onInspect(carrier, carrier ? month : null);
      }
    }
    function setLock(c, m) {
      locked = locked === c && lockMonth === m ? null : c;
      lockMonth = m;
      show(locked, m);
      const panel = document.querySelector("#monthly-detail");
      panel.querySelector(".rank-shifts")?.remove();
      if (!locked) return;
      const changes = [];
      for (const month of months.slice(1)) {
        const current = series.get(c).get(month), prior = series.get(c).get(month-1);
        if (!current || !prior) continue;
        const crossed = carriers.filter(other => {
          const before = series.get(other).get(month-1), after = series.get(other).get(month);
          return before && after && (before.record.pax-prior.record.pax)*(after.record.pax-current.record.pax) < 0;
        });
        if (crossed.length) changes.push(A.months[month-1] + " · " + crossed.join(", "));
      }
      const shift = document.createElement("p");
      shift.className = "rank-shifts";
      shift.textContent = changes.length ? "Rank crossings · " + changes.join(" / ") : "No rank crossings in the selected months.";
      panel.append(shift);
    }
    function nearest(event) {
      const [x] = d3.pointer(event, svg.node());
      return months.reduce((a, b) => (Math.abs(xs(a) - x) < Math.abs(xs(b) - x) ? a : b));
    }
    bands
      .on("pointermove", (e, c) => {
        show(locked || c, locked ? lockMonth : nearest(e));
      })
      .on("click", (e, c) => setLock(c, nearest(e)));
    svg.on("pointerleave", () => show(locked, lockMonth));
    legend.onclick = (e) => {
      const b = e.target.closest("button");
      if (b) setLock(b.dataset.carrier, last);
    };
    show(null, last);
  };
})();
