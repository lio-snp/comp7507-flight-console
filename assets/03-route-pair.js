"use strict";
(() => {
  const {esc, num, pct, ratio, months} = FlightAtlas;
  FlightAtlas.routePair = (host, periods, dayZero, trend, onSwitch) => {
    let current = null, selected = "", revision = 0;
    const label = x => typeof x === "number" ? months[x-1] : Number(x.slice(-2)) + " Jul";
    function render(route, reverse, datasets) {
      const peak = Math.max(1, ...datasets.flatMap(rows => rows.map(row => row.c ?? 0)));
      const row = (r, series, index) => {
        if (!r) return '<div class="pair-missing">Return direction · No matching records</div>';
        const byPeriod = new Map(series.map(v => [v.x,v]));
        const bars = periods.map((x,i) => {
          const n = byPeriod.get(x);
          const left = 2 + i * 12;
          const height = n?.c > 0 ? Math.max(1,26*n.c/peak) : 0;
          const title = label(x) + " · " + (n?.c == null ? "No record" : num(n.c)+" cancelled / "+num(n.n)+" scheduled");
          const band = x === dayZero ? '<rect class="pair-zero" x="'+left+'" y="0" width="10" height="32"/>' : '';
          const mark = n?.c == null ? '<path class="pair-empty" d="M'+(left+2)+' 29l5 -4"/>' :
            '<rect x="'+(left+2)+'" y="'+(29-height)+'" width="6" height="'+(height || 1)+'"/>';
          const cursor = x === selected ? '<path class="pair-cursor" d="M'+left+' 31h10"/>' : '';
          return '<g><title>'+esc(title)+'</title>'+band+mark+cursor+'<rect x="'+left+'" width="11" height="32" fill="transparent"/></g>';
        }).join("");
        const active = selected || dayZero;
        const activeIndex = periods.indexOf(active);
        let annotation = "";
        if (activeIndex >= 0) {
          const point = byPeriod.get(active);
          const leftSide = activeIndex >= periods.length * .68;
          const x = 2 + activeIndex*12 + (leftSide ? -2 : 12);
          const value = point?.c == null ? "—" : num(point.c);
          annotation = '<text class="pair-day-value" x="'+x+'" y="10" text-anchor="'+(leftSide ? 'end' : 'start')+'">'+value+'</text>';
        }
        const key = esc(r.o + " → " + r.b);
        return '<div class="pair-row"><div>'+(index ? '<button type="button" data-reverse title="Lock return direction">'+key+' ↗</button>' : '<b>'+key+'</b>')+
          '<span>'+num(r.c)+' of '+num(r.n)+' · '+pct(ratio(r.c,r.n))+'</span></div><svg role="img" aria-label="'+key+' cancellations by period" viewBox="0 0 '+(periods.length*12+4)+' 33" preserveAspectRatio="none">'+bars+annotation+'</svg></div>';
      };
      host.innerHTML = '<header>Cancelled flights per '+ (dayZero ? 'day' : 'month') +'</header>'+
        '<div class="pair-columns"><small>Direction</small><small title="Cancelled flights out of all scheduled flights">Window total</small></div>'+
        row(route,datasets[0],0)+row(reverse,datasets[1],1)+'<footer><span>'+label(periods[0])+'</span>'+
        (dayZero ? '<span>Day zero · '+label(dayZero)+'</span>' : '')+'<span>'+label(periods.at(-1))+'</span></footer>';
      const button = host.querySelector("[data-reverse]");
      if (button) button.onclick = () => onSwitch(reverse);
    }
    return async (route, reverse, day) => {
      if (current === route && selected === day) return;
      const ticket = ++revision;
      current = route;
      selected = day;
      host.hidden = !route;
      if (!route) return;
      host.textContent = "Loading directions…";
      try {
        const series = await Promise.all([trend(route), reverse ? trend(reverse) : []]);
        if (ticket === revision && host.isConnected) render(route,reverse,series);
      } catch {
        if (ticket === revision) {
          host.textContent = "Direction comparison unavailable.";
          current = null;
        }
      }
    };
  };
})();
