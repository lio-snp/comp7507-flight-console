"use strict";
(() => {
  const A = FlightAtlas,
    { $, state, rate, measure, pct, num, esc } = A;
  const teal = "#08767a",
    orange = "#b7672e",
    slate = "#687b88",
    ink = "#483d4a";
  const plot = (id, traces, layout = {}) => {
    const el = typeof id === "string" ? $("#" + id) : id;
    if (!el) return;
    const axis = {
      gridcolor: "#eceaec",
      zerolinecolor: "#a49ea4",
      gridwidth: 1,
      ticks: "outside",
      ticklen: 3,
      tickcolor: "#576b76",
      automargin: true,
      tickfont: { size: 11, color: "#645e65" },
      fixedrange: true,
    };
    const l = {
      margin: { l: 46, r: 15, t: 14, b: 34 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Poppins, Arial, sans-serif", size: 11, weight: 400, color: ink },
      showlegend: false,
      hovermode: "closest",
      ...layout,
    };
    l.xaxis = { ...axis, showgrid: false, ...layout.xaxis };
    l.yaxis = { ...axis, ...layout.yaxis };
    for (const a of [l.xaxis, l.yaxis]) {
      if (a.title?.text) a.title = { ...a.title, font: { size: 12, weight: 400 } };
    }
    l.hoverlabel = { bgcolor: "#223039", font: { color: "#ffffff", size: 12 }, bordercolor: "#62818c" };
    const result = Plotly.react(el, traces, l, {
      displayModeBar: false,
      responsive: true,
      displaylogo: false,
    });
    if (!el._sizeWatch) {
      const watch = new ResizeObserver(() => {
        if (
          el.isConnected &&
          el.clientWidth &&
          el.clientHeight &&
          el._fullLayout &&
          (el._fullLayout.width !== el.clientWidth || el._fullLayout.height !== el.clientHeight)
        )
          Plotly.relayout(el, { width: el.clientWidth, height: el.clientHeight });
      });
      watch.observe(el);
      el._sizeWatch = watch;
    }
    return result;
  };
  const relativeDays = Array.from({ length: 15 }, (_, i) => i - 7);
  function eventDayLayout() {
    return {
      margin: { l: 55, r: 70, t: 10, b: 39, autoexpand: false },
      xaxis: {
        type: "linear",
        range: [-7.5, 7.5],
        tickmode: "array",
        tickvals: [-7, -5, -3, -1, 0, 1, 3, 5, 7],
        title: { text: "Days from event", font: { size: 10 } },
        automargin: false,
      },
    };
  }
  function linePlot(id, rows, xField, { reference = rows, band, eventLine, dark = false } = {}) {
    const xs = rows.map((r) => r[xField]),
      observed = rows.map((r) => rate(r)),
      base = reference.map((r) => rate(r, true));
    const shapes = [];
    if (band && xs.length && xs[0] <= band[1] && xs[xs.length - 1] >= band[0])
      shapes.push({
        type: "rect",
        xref: "x",
        yref: "paper",
        x0: band[0],
        x1: band[1],
        y0: 0,
        y1: 1,
        fillcolor: "#f9e2ad",
        opacity: state.scope.mode === "event" ? 0.24 : 0.48,
        line: { width: 0 },
        layer: "below",
      });
    if (eventLine !== undefined)
      shapes.push({
        type: "line",
        xref: "x",
        yref: "paper",
        x0: eventLine,
        x1: eventLine,
        y0: 0,
        y1: 1,
        line: { color: orange, width: 1.4, dash: "dot" },
      });
    const label = measure();
    return plot(
      id,
      [
        {
          x: reference.map((r) => r[xField]),
          y: base,
          name: "Weekday baseline",
          mode: "lines",
          line: { color: dark ? "#c6bc8e" : slate, width: 1.7, dash: "dot" },
          hovertemplate: "Baseline %{y:.2%}<extra></extra>",
        },
        {
          x: xs,
          y: observed,
          name: label,
          mode: xs.length <= 30 ? "lines+markers" : "lines",
          marker: { size: 5 },
          line: { color: dark ? "#90e4bb" : teal, width: 2.2 },
          customdata: rows.map((r) => [r.n, r.c, r.a, r.d]),
          hovertemplate:
            "%{x}<br>" +
            label +
            " %{y:.2%}<br>Cancelled / scheduled %{customdata[1]:,} / %{customdata[0]:,}<br>Delayed / valid arrivals %{customdata[3]:,} / %{customdata[2]:,}<extra></extra>",
        },
      ],
      {
        shapes,
        xaxis: {
          title: xField === "RelativeDay" ? { text: "Days from event", font: { size: 10 } } : undefined,
          nticks: 7,
        },
        yaxis: {
          title: { text: label, font: { size: 10 } },
          tickformat: ".2~%",
          rangemode: "tozero",
          nticks: 5,
        },
        ...(xField === "RelativeDay" ? eventDayLayout() : {}),
      },
    );
  }
  const fragment = (values, w = 118, h = 34, color = teal, ceiling = null) => {
    const vs = values.filter((v) => v != null && Number.isFinite(v));
    if (!vs.length) return '<span class="subtle">No observations</span>';
    const high = ceiling || Math.max(...vs, 0.00001),
      low = 0,
      px = (i) => 3 + (i * (w - 6)) / Math.max(1, values.length - 1);
    let path = "",
      gap = true;
    const dots = [];
    values.forEach((v, i) => {
      if (v == null) {
        gap = true;
        return;
      }
      const x = px(i),
        y = h - 4 - ((v - low) / high) * (h - 8);
      path += (gap ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1) + " ";
      gap = false;
      dots.push([x, y]);
    });
    return (
      '<svg class="spark" aria-hidden="true" viewBox="0 0 ' +
      w +
      " " +
      h +
      '" preserveAspectRatio="none"><path d="M1 ' +
      (h - 3) +
      "H" +
      (w - 1) +
      '" stroke="currentColor" opacity=".15"/><path d="' +
      path +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="2" vector-effect="non-scaling-stroke"/>' +
      dots
        .filter((_, i) => values.length < 3 || i === dots.length - 1)
        .map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="2.8" fill="' + color + '"/>')
        .join("") +
      "</svg>"
    );
  };
  function heat(id, rows, field, kind) {
    const xs =
      field === "RelativeDay"
        ? relativeDays
        : [...new Set(rows.map((r) => r[field]))].sort((a, b) =>
            typeof a === "string" ? a.localeCompare(b) : a - b,
          );
    const ys = [...new Set(rows.map((r) => r.Carrier))].sort(),
      idx = new Map(rows.map((r) => [r.Carrier + "|" + r[field], r]));
    const dev = kind === "deviation",
      each = (y, x) => {
        const r = idx.get(y + "|" + x);
        return r ?? {};
      };
    const z = ys.map((y) =>
      xs.map((x) => {
        const r = each(y, x),
          o = rate(r),
          b = rate(r, true);
        return o == null ? null : dev ? (b == null ? null : 100 * (o - b)) : o;
      }),
    );
    return plot(
      id,
      [
        {
          type: "heatmap",
          x: xs,
          y: ys,
          z,
          colorscale: dev
            ? [
                [0, "#4d8fae"],
                [0.5, "#f1f2ed"],
                [1, "#ce7e3e"],
              ]
            : [
                [0, "#f0f5f4"],
                [0.4, "#9bbfc7"],
                [1, "#286b86"],
              ],
          zmid: dev ? 0 : undefined,
          showscale: true,
          colorbar: {
            thickness: 8,
            len: 0.86,
            x: 1.012,
            xpad: 0,
            tickfont: { size: 9 },
            tickformat: dev ? ".1f" : ".0%",
            title: { text: dev ? "Δ pp" : "Rate", font: { size: 9 } },
            outlinewidth: 0,
          },
          ygap: 2,
          xgap: xs.length < 32 ? 1 : 0,
          hoverongaps: false,
          hovertemplate:
            "%{y} · %{x}<br>" +
            (dev ? measure() + " deviation %{z:+.2f} pp" : measure() + " %{z:.2%}") +
            "<extra></extra>",
        },
      ],
      {
        margin: { l: 34, r: 55, t: 5, b: 26 },
        xaxis: { type: field === "Date" ? "date" : "category", nticks: 10 },
        yaxis: { autorange: "reversed", type: "category", dtick: 1, tickfont: { size: 9 }, showgrid: false },
        ...(field === "RelativeDay" ? eventDayLayout() : {}),
      },
    );
  }
  function denominator(rows, x = "Date") {
    return [
      {
        type: "scatter",
        mode: rows.length > 40 ? "lines" : "lines+markers",
        connectgaps: false,
        line: {color:"#577986",width:1.4},
        x: rows.map((r) => r[x]),
        y: rows.map((r) => (state.scope.metric === "cancel" ? r.n : r.a)),
        marker: { color: "#5b8e9d", size:4 },
        hovertemplate:
          "%{x}<br>%{y:,} " +
          (state.scope.metric === "cancel" ? "scheduled flights" : "valid arrivals") +
          "<extra></extra>",
      },
    ];
  }
  Object.assign(A, { plot, linePlot, fragment, heat, denominator, teal, orange, ink });
})();
