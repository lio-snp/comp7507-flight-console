/* Run against a local workbench using an installed Playwright Chromium. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const base = process.env.ATLAS_URL || "http://127.0.0.1:8067";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw Error("Local preview required");
const output = process.env.ATLAS_EVIDENCE_DIR || path.join(__dirname, "../output/playwright/pattern-review");
fs.mkdirSync(output, { recursive: true });
const log = [];
const record = (s) => {
  log.push(s);
  console.log(s);
};
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const errors = [],
      external = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const documentRequests = [];
    page.on("request", (r) => {
      if (/\/assets\/filings\/.+\.(pdf|html)([?#]|$)/i.test(r.url())) documentRequests.push(r.url());
      if (/^https?:/.test(r.url()) && !r.url().startsWith(base + "/")) external.push(r.url());
    });
    await page.goto(base, { waitUntil: "networkidle" });
    const sheet = page.locator("#sheet");
    const ready = async () => {
      await page.waitForFunction(
        () => document.querySelector("#sheet")?.getAttribute("aria-busy") === "false",
      );
    };
    const snap = async (file) => {
      await page.screenshot({ path: path.join(output, file + ".png"), animations: "disabled" });
    };
    const chapter = async (i) => {
      await page.selectOption("#chapter-picker", String(i));
      await ready();
      assert.equal(await sheet.getAttribute("data-chapter"), String(i));
      assert.equal(await page.locator("#sheet>.empty").count(), 0);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1),
        "Desktop page scroll",
      );
    };
    const select = async (k, v) => {
      await page.selectOption("#sel-" + k, v);
      await ready();
    };
    const contains = async (sel, needle) =>
      assert.ok((await page.locator(sel).innerText()).includes(needle), sel + " missing " + needle);
    await ready();
    await contains(".hero-count", "7,079,081");
    await page.evaluate(() => document.fonts.ready);
    const loadedFonts = await page.evaluate(() =>
      Array.from(document.fonts)
        .filter((f) => f.status === "loaded")
        .map((f) => f.family + " " + f.weight),
    );
    for (const spec of ["Poppins 300", "Poppins 400"])
      assert.ok(loadedFonts.includes(spec), spec + " did not load locally");
    record("Local Poppins Light and Regular loaded in Chrome.");
    assert.doesNotMatch(await page.locator("body").innerText(), /study boundar|coursework|COMP7507/i);
    assert.equal(await page.locator("#chapters, .view-tabs").count(), 0);
    await snap("00-network-overview");
    const overviewPoint = await page.locator("#overview-signal").evaluate(el => {
      const data = el.data[0], i = data.y.indexOf(Math.max(...data.y));
      const {xaxis, yaxis} = el._fullLayout, rect = el.getBoundingClientRect();
      return {day:data.x[i], x:rect.left+xaxis._offset+xaxis.d2p(data.x[i]), y:rect.top+yaxis._offset+yaxis.d2p(data.y[i])};
    });
    await page.mouse.click(overviewPoint.x,overviewPoint.y);
    await page.waitForFunction(() => document.querySelector("#day-detail")?.textContent.includes("Pinned"));
    await contains("#day-detail",overviewPoint.day);
    await chapter(0);
    for (const [mode, target] of [["event",6],["carrier",1]]) {
      await contains("[data-perspective="+mode+"]", mode === "event" ? "Inspect an event" : "Explore airline operations");
      await page.locator("[data-perspective="+mode+"]").click();
      await ready();
      assert.equal(await sheet.getAttribute("data-chapter"), String(target));
      if (target === 6) assert.equal(await page.locator("#sel-mode").count(),0);
      await chapter(0);
      assert.equal(await page.inputValue("#sel-mode"), mode);
    }
    await chapter(3);
    assert.equal(await page.locator(".records-drawer").getAttribute("open"),null);
    await page.locator(".records-drawer summary").click();
    await page.waitForSelector("#traffic-table tbody tr");
    await contains("#traffic-table thead","Passenger segments");
    await contains("#monthly-detail thead","Passenger segments");
    await contains("#monthly-detail .peer-metric:first-child h4","Passenger segments");
    await page.locator(".records-drawer summary").click();
    assert.equal(await page.locator(".mini").count(), 15);
    assert.equal(await page.inputValue("#traffic-views"), "1");
    await page.selectOption("#traffic-views", "0");
    assert.ok((await page.locator(".band-caption").count()) > 0);
    const band = page.locator(".traffic-band[data-carrier=WN] .band-caption").first();
    const bb = await band.boundingBox();
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await contains(".flow-readout", "Locked · WN");
    const lockedMonth = await page.locator("#monthly-detail .current-month td").first().innerText();
    assert.ok(lockedMonth !== "Dec", "Inspect a measured month inside the ribbon");
    await page.locator("#page-title").hover();
    await contains(".flow-readout", lockedMonth);
    await contains(".capacity-profile",lockedMonth + " 2024 · whole month");
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.locator("#page-title").hover();
    await snap("03-monthly-volume-bands");
    const legend9E = page.locator(".flow-legend [data-carrier='9E']");
    await legend9E.click();
    await contains(".flow-readout", "Locked · 9E");
    await contains("#monthly-detail", "9E");
    await snap("03-annual-network");
    await page.selectOption("#traffic-views", "1");
    assert.ok(await page.locator(".mini").first().isVisible());
    await page.locator(".mini[data-airline='DL']").click();
    await contains("#monthly-detail", "DL");
    record(
      "03 volume bands and carrier sheets share measured monthly passenger records; selecting 9E locks the band and updates the inspector.",
    );
    await chapter(4);
    const parentReports = page.locator("[data-fin-select=parent]");
    const american = await parentReports.locator("option").evaluateAll(opts => opts.find(o => o.textContent.startsWith("American Airlines Group")).value);
    await parentReports.selectOption(american);
    assert.match(await page.locator(".air-fin .aligned-statement strong").innerText(), /^(AA|MQ|OH) ·/);
    const reports = page.locator("[data-fin-select=airline]");
    const united = await reports.locator("option").evaluateAll(els => els.find(e => e.textContent.startsWith("UA ·")).value);
    await reports.selectOption(united);
    await contains(".parent-fin .aligned-statement", "United Airlines");
    await page.locator("#company [data-issuer='UAL']").click();
    await ready();
    await contains("#source-detail", "United");
    assert.equal(await page.inputValue("#sel-carrier"), "All");
    await chapter(4);
    assert.equal(await reports.locator("optgroup").count(), 4);
    await select("carrier","AS");
    const quarters = page.locator(".air-fin .quarter-picker");
    assert.deepEqual(await quarters.locator("label b").allTextContents(), ["Q1","Q2","Q3","Q4"]);
    assert.deepEqual(await quarters.locator("label > span > span").allTextContents(),
      ["2,229.3","2,894.7","2,973.5","2,759.0"]);
    assert.equal(await page.locator(".finance-grid select[data-fin-select], .revenue-ranks").count(), 0);
    await quarters.locator("label").last().click();
    await contains(".air-fin .aligned-statement.active","2,759.030");
    await contains(".air-fin .peer-profile","Q4 2024");
    await contains("#scope-line","Operating Q4 2024 · Parent Q3 2024");
    await contains("#company","2024-10-01 to 2024-12-31");
    await snap("04-as-quarterly-revenue");
    await page.keyboard.press("ArrowLeft");
    await contains(".air-fin .aligned-statement","2,973.521");
    await contains("#company","2024-07-01 to 2024-09-30");
    assert.equal(await quarters.locator("input:checked:focus").count(), 1);
    await select("mode","event");
    assert.equal(await page.locator(".finance-grid [data-fin-select]").count(), 0);
    await contains(".air-fin .aligned-statement","AS · Q3");
    await select("mode","carrier");
    await select("carrier","9E");
    await quarters.locator("label").nth(1).click();
    await contains(".air-fin .aligned-statement","-74.223");
    assert.equal(await page.locator(".air-fin .income-bridge rect").count(),3);
    assert.deepEqual(await page.locator(".air-fin .income-bridge text").allTextContents(),["$0","$100m"]);
    assert.deepEqual(await page.locator(".parent-fin .income-bridge text").allTextContents(),["$0","$10bn"]);
    await contains(".air-fin .aligned-statement > span:last-child","Margin -50.2%");
    await contains(".parent-fin .aligned-statement > span:last-child","Margin ");
    await snap("04-9e-income-bridge");
    await select("carrier","All");
    record("04: one chronological quarter control shows AS revenue, selects the statement, same-quarter peers and report details by pointer or keyboard. The parent stays in Q3. Single reports have no redundant selector.");
    await chapter(1);
    await contains("#kpis", "7,079,081");
    await select("mode","event");
    await ready();
    await contains("#kpis", "312,097");
    await contains("#kpis", "14,787");
    await page.selectOption("#comparison-choice","5");
    await contains(".week-key","Min–max");
    assert.deepEqual(await page.locator(".week-grid section").first().locator("svg text").allTextContents(),
      ["Mo","Tu","We","Th","Fr","Sa","Su"]);
    await page.locator(".week-grid section").first().locator("rect").nth(3).hover();
    await contains("#period-sheet output","Thu");
    await page.selectOption("#comparison-choice","3");
    await page.locator("#pin-day").click();
    await contains("#day-contribution","3,548");
    await contains(".contribution-columns","Cancelled flights");
    await contains(".contribution-columns","Share of total");
    await page.locator(".contribution-row").first().hover();
    await contains(".carrier-count-detail","DL · 1,325 / 3,167");
    await snap("01-daily-contribution");
    await page.locator("#pin-day").click();
    assert.ok(await page.locator("#day-contribution").isHidden());
    await select("metric","delay");
    await page.locator("#pin-day").click();
    await contains(".contribution-columns","Delayed arrivals");
    await contains(".contribution-columns","Share of total");
    await select("metric","cancel");
    await chapter(3);
    assert.equal(await page.locator(".month-bars button").count(),15);
    await page.locator(".month-bars [data-airline='9E']").click();
    await contains("#monthly-detail", "991,747");
    await snap("03-whole-month-bars");
    await chapter(1);
    await page.locator("[data-profile='9E'] [tabindex]").focus();
    await contains("#day-detail", "49.00%");
    assert.equal(await page.locator("#profile-readout").count(),0);
    await page.keyboard.press("ArrowRight");
    await contains("#day-detail", "2024-07-20");
    await page.locator("#page-title").hover();
    await page.keyboard.press("ArrowLeft");
    await page.locator("#page-title").click();
    const alignment = await page.evaluate(() => {
      const guide = document.querySelector(".profile-guide");
      const px = guide.getScreenCTM().e;
      const others = Array.from(document.querySelectorAll(".date-guide"), el => el.getBoundingClientRect().left);
      return others.map(x => Math.abs(x-px));
    });
    assert.ok(alignment.length === 2 && alignment.every(dx => dx < 1.6), "Daily axis alignment: " + alignment);
    await snap("01-carrier-profiles");
    await page.locator(".matrix .expand").click();
    await page.locator("[data-profile='9E'] [tabindex]").focus();
    assert.ok(await page.locator("#day-detail").evaluate(el => {
      const rect = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(rect.x + 2, rect.y + 2));
    }));
    await page.keyboard.press("Escape");
    await page.selectOption("#comparison-choice", "0");
    const operatorMark = await page.locator("#matrix .scatterlayer .point").first().boundingBox();
    await page.mouse.click(operatorMark.x + operatorMark.width / 2, operatorMark.y + operatorMark.height / 2);
    await page.waitForFunction(() =>
      document.querySelector(".timeline .panel-head small")?.textContent.includes("9E in orange"),
    );
    await contains(".timeline .panel-head small", "9E in orange");
    await contains("#kpis", "312,097");
    const quadrant = await page
      .locator("#matrix")
      .evaluate((el) => el.layout.shapes.find((s) => s.name === "above both rates"));
    assert.ok(
      Math.abs(quadrant.x0 - 14787 / 312097) < 1e-9 && Math.abs(quadrant.y0 - 106152 / 295957) < 1e-9,
    );
    await page.locator("#page-title").hover();
    await snap("01-daily-operations");
    await page.selectOption("#comparison-choice", "2");
    await page.waitForSelector("#matrix .barlayer .point");
    await select("carrier", "AS");
    assert.equal(await page.inputValue("#comparison-choice"), "2");
    assert.deepEqual(await page.locator("#comparison-choice option").evaluateAll(opts => opts.map(o => o.value)), ["2", "1", "5"]);
    const asData = await (await page.request.get(base + "/study/operations?mode=event&event=cs&carrier=AS")).json();
    const deviation = await page.locator("#matrix").evaluate(el => ({dates:el.data[0].x, values:el.data[0].y, range:el.layout.yaxis.range}));
    assert.equal(deviation.range[0], -deviation.range[1]);
    assert.deepEqual(deviation.dates, asData.days.map(d => d.Date));
    asData.days.forEach((d,i) => assert.ok(Math.abs(deviation.values[i] - (d.c-d.ec)/d.n*100) < 1e-9));
    const bars = page.locator("#matrix .barlayer .point path");
    const kpisAS = await page.locator("#kpis").innerText();
    await bars.nth(8).click({force:true});
    await contains("#day-detail", "Pinned");
    const pinnedDay = await page.locator("#day-detail").innerText();
    await bars.nth(6).hover({force:true});
    assert.equal(await page.locator("#day-detail").innerText(), pinnedDay);
    assert.equal(await page.locator("#kpis").innerText(), kpisAS);
    await page.locator("#page-title").hover();
    await snap("01-as-daily-deviation");
    await page.locator("#pin-day").click();
    assert.ok(!(await page.locator("#day-detail").innerText()).includes("Pinned"));
    await page.selectOption("#comparison-choice","1");
    await contains("#exact-observation","Cancelled / scheduled");
    assert.ok(await page.locator("#matrix").isHidden());
    await chapter(6);
    await page.selectOption("#response-mode","1");
    assert.equal(await page.locator("#audit-days button").count(),15);
    await page.locator("#audit-days [data-day='2']").click();
    assert.equal(await page.inputValue("#audit-day"), "2");
    await contains("#day-measurement", "21 July 2024");
    await contains(".day-inspector .panel-head","AS · 21 Jul");
    assert.doesNotMatch(await page.locator("#coverage").innerText(),/D\+2|delayed|cancelled/i);
    await contains("#coverage","11,577 scheduled");
    assert.equal(await page.locator(".day-inspector #coverage").count(),1);
    assert.equal(await page.locator(".audit-inspector").count(),0);
    assert.ok(await page.locator(".day-stats > div:last-child b").evaluate(el => {
      const rect = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(rect.x+3, rect.bottom-2));
    }), "Baseline difference stays visible above window coverage");
    assert.ok(await page.locator(".day-counts").isHidden());
    await select("metric","delay");
    assert.equal(await page.inputValue("#response-mode"),"1");
    assert.equal(await page.inputValue("#audit-day"),"2");
    await select("metric","cancel");
    await snap("06-as-day-ledger");
    await select("carrier", "All");
    await chapter(5);
    const multiClaim = page.locator(".claim").filter({hasText:"E10;E02"}).first();
    await multiClaim.click();
    const linkedDocs = page.locator("#claim-document");
    assert.deepEqual((await linkedDocs.locator("button b").allTextContents()).sort(), ["E02","E10"]);
    const pinnedDoc = linkedDocs.locator("[aria-pressed=true]");
    const firstDoc = await pinnedDoc.locator("b").innerText();
    const other = linkedDocs.locator("button[aria-pressed=false]");
    const nextDoc = await other.locator("b").innerText();
    await other.hover();
    await contains("#inspected-document .inspect-title",nextDoc);
    await page.locator("#page-title").hover();
    await contains("#inspected-document .inspect-title",firstDoc);
    await other.click();
    await page.locator("#page-title").hover();
    await contains("#inspected-document .inspect-title",nextDoc);
    await other.focus();
    await contains("#inspected-document .inspect-title",firstDoc);
    await other.press("Tab");
    await page.locator("#page-title").hover();
    await contains("#inspected-document .inspect-title",nextDoc);
    await snap("05-linked-documents");
    record("The overview spike opens its exact day. Finance opens the inspected issuer with the global scope intact. The E10/E02 claim retains its context when switching supporting documents.");
    record("AS: 15 signed daily differences match the source, date pin survives pointer movement, KPIs stay fixed, one month prints its counts, and the audit ledger selects the event day.");
    record(
      "01 a real click on the 9E comparison mark adds its daily curve while the original network denominator remains in place.",
    );
    await chapter(2);
    await contains("#kpis", "312,097");
    const baseline = await page.locator("#kpis").innerText(),
      initial = await page.locator("#pin-label").innerText();
    const tableRoute = page.locator("#routes [data-lock]").first();
    await tableRoute.hover();
    assert.equal(
      (await page.locator("#route-focus text").allTextContents()).join(" → "),
      await tableRoute.innerText(),
    );
    await page.locator("#page-title").hover();
    await page.waitForFunction(() => !document.querySelector("#route-focus path"));
    const beforeZoom = await page.locator("#map").getAttribute("viewBox");
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    const zoom = await page.locator("#map").getAttribute("viewBox");
    assert.notEqual(zoom, beforeZoom);
    const hits = await page.locator("#map .route-dot").evaluateAll((circles) => {
      const seen = new Set(),
        result = [];
      for (const c of circles) {
        const b = c.getBoundingClientRect(),
          x = b.x + b.width / 2,
          y = b.y + b.height / 2;
        const actual = document.elementFromPoint(x, y)?.closest(".mark"),
          g = c.closest(".mark");
        if (actual === g && !seen.has(g.dataset.route) && !/(HOU|IAH)/.test(g.dataset.route)) {
          if (result.some((r) => Math.hypot(r.x - x, r.y - y) < 30)) continue;
          result.push({ key: g.dataset.route, x, y });
          seen.add(g.dataset.route);
        }
      }
      return result;
    });
    assert.ok(hits.length >= 2, "Two distinct rendered routes");
    const [a, b] = hits;
    const response = await page.request.get(base + "/study/routes?mode=event");
    const byRoute = new Map((await response.json()).routes.map((r) => [r.o + " → " + r.b, r]));
    const hover = async (h) => {
      await page.mouse.move(h.x, h.y);
      await page.waitForFunction((key) => {
        const p = document.querySelector("#preview");
        return !p.hidden && p.querySelector("b")?.textContent === key && p.querySelector(".trend-slot svg");
      }, h.key);
      const text = await page.locator("#preview").innerText();
      assert.ok(text.includes("Daily · 12–26 Jul"));
      const route = byRoute.get(h.key);
      assert.ok(text.includes(route.n.toLocaleString("en-US") + " scheduled"));
      assert.ok(text.includes(((100 * route.c) / route.n).toFixed(2) + "%"));
      const trend = await (
        await page.request.get(
          base + "/study/trend?" + new URLSearchParams({ mode: "event", o: route.o, b: route.b }),
        )
      ).json();
      const daily = new Map(trend.map((r) => [r.x, r.n > 0 ? r.c / r.n : null]));
      const values = Array.from({ length: 15 }, (_, i) => daily.get("2024-07-" + (12 + i)) ?? null);
      const peak = Math.max(0.00001, ...values.filter((v) => v != null));
      const coords = values.flatMap((v, i) =>
        v == null ? [] : [(3 + (i * 146) / 14).toFixed(1), (25 - (v / peak) * 21).toFixed(1)],
      );
      const stroke = await page.locator("#preview .spark path").last().getAttribute("d");
      assert.deepEqual(
        stroke.match(/-?[0-9]+[.][0-9]+/g),
        coords,
        "Hover sparkline must match each dated route rate",
      );
    };
    const off = async () => {
      await page.locator("#page-title").hover();
      await page.waitForFunction(() => document.querySelector("#preview").hidden);
    };
    await hover(a);
    await hover(b);
    await contains(".profile-panel h2","Network trend");
    await off();
    assert.equal(await page.locator("#pin-label").innerText(), initial);
    await hover(a);
    await page.mouse.click(a.x, a.y);
    await contains("#pin-label", a.key);
    await hover(b);
    assert.equal(await page.locator("#routes tbody tr").count(), 1);
    await contains("#routes tbody", a.key);
    assert.equal(await page.locator("#kpis").innerText(), baseline);
    assert.equal(await page.locator("#map").getAttribute("viewBox"), zoom);
    await contains(".profile-panel h2", a.key);
    await contains(".profile-panel .panel-head small","Locked");
    assert.equal(await page.locator("#route-focus .route-direction:not(.returning)").count(), 1);
    assert.equal(await page.locator("#route-focus .route-halo").count(), 1);
    await snap("02-route-lock-and-hover");
    await off();
    await page.locator("#clear").click();
    assert.equal(await page.locator("#pin-label").innerText(), initial);
    await hover(a);
    await page.mouse.click(a.x, a.y);
    await select("event", "beryl");
    await contains("#kpis", "14,906");
    assert.ok(
      !(await (await page.request.get(base + "/study/routes?mode=event&event=beryl")).json()).routes.some(
        (r) => r.o + " → " + r.b === a.key,
      ),
    );
    assert.ok(await page.locator("#clear").isDisabled());
    assert.ok(!(await page.locator("#pin-label").innerText()).includes(a.key));
    record(
      "02 physical pointer " +
        a.key +
        " → " +
        b.key +
        " → leave; locked table and KPIs stable; zoom preserved; clear restored " +
        initial +
        "; Beryl removed stale pin.",
    );
    await page.locator(".map-layers summary").click();
    await page.selectOption("#projection-tabs", "1");
    await page.locator(".map-layers summary").click();
    await page.waitForSelector("#globe-background .land path");
    const polygonBefore = await page.locator("#globe-background .latitude-grid").getAttribute("d");
    const region = await page.locator("#map").boundingBox();
    await page.mouse.move(region.x + region.width * 0.44, region.y + region.height * 0.34);
    await page.mouse.down();
    await page.mouse.move(region.x + region.width * 0.48, region.y + region.height * 0.36, { steps: 4 });
    await page.mouse.up();
    assert.notEqual(await page.locator("#globe-background .latitude-grid").getAttribute("d"), polygonBefore);
    await page.locator(".map-layers summary").click();
    await page.locator("[data-layer='labels']").uncheck();
    assert.ok(await page.locator("#place-labels").isHidden());
    await page.locator("[data-layer='labels']").check();
    await page.locator(".map-layers summary").click();
    const leaders = await page.locator(".airport-rank b").allTextContents();
    const berylRoutes = await (await page.request.get(base + "/study/routes?mode=event&event=beryl")).json();
    const outside = berylRoutes.routes.find(r => !leaders.includes(r.o)).o;
    await page.locator("#origin-search").fill(outside);
    await page.locator('.airport-rank[data-airport="'+outside+'"]').click();
    assert.ok((await page.locator("#routes [data-lock]").allTextContents()).every(s => s.startsWith(outside+" → ")));
    const selectedAirport = page.locator('.airport-rank[aria-pressed="true"]');
    assert.equal(await selectedAirport.getAttribute("data-airport"),outside);
    await selectedAirport.click();
    assert.equal(await selectedAirport.count(),0);
    await page.locator(".airport-rank").first().click();
    assert.equal(await selectedAirport.getAttribute("data-airport"),leaders[0]);
    const firstRoute = page.locator("#routes [data-lock]").first();
    const pinned = await firstRoute.getAttribute("data-lock");
    await firstRoute.click();
    await contains(".profile-panel h2", pinned);
    await page.waitForFunction(
      () => Array.from(document.querySelector("#route-profile")?.data || []).length === 2,
    );
    await snap("02-globe-and-profile");
    await page.locator(".map-layers summary").click();
    await page.selectOption("#projection-tabs", "0");
    await page.locator(".map-layers summary").click();
    await contains("#pin-label", pinned);
    await page.locator(".map-panel .expand").click();
    assert.equal(await page.locator(".map-panel.focused").count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#rail, #properties-toggle, #view-tree").count(),0);
    record(
      "02 geographic globe rotation, local land features, layer toggles, departure ranking, persistent locked curve across Map/Globe, map focus and inline layer controls checked.",
    );
    await select("carrier", "9E");
    await contains("#kpis", "—");
    await chapter(6);
    await page.selectOption("#response-mode", "1");
    await contains("#coverage", "No retained flight records");
    await page.selectOption("#response-mode", "0");
    await contains("#utc-count", "No hourly records");
    await select("event", "cs");
    await chapter(1);
    await contains("#kpis", "8,520");
    await contains("#kpis", "1,169");
    await select("metric", "delay");
    await contains(".timeline .panel-head", "Arrival delay rate");
    await chapter(3);
    await contains("#scope-line", "July 2024 · whole month");
    assert.equal(await page.locator("#monthly-label").count(),0);
    assert.equal(await page.locator(".records-drawer").getAttribute("open"),null);
    await page.locator(".records-drawer summary").click();
    await page.waitForSelector("#traffic-table tbody tr");
    await page.locator(".records-drawer summary").click();
    await contains(".segment-profile", "9E");
    await contains(".segment-profile", "991,747");
    assert.equal((await page.locator(".segment-profile").innerText()).split("991,747").length-1,1);
    await contains(".segment-profile", "1,195,095");
    const comparison = page.locator(".traffic-grid .peer-profile");
    const july = await (await page.request.get(base + "/study/traffic?mode=event&event=cs")).json();
    const op9E = july.series.find(r => r.carrier === "9E");
    const milesRank = 1 + july.series.filter(r => r.pax && r.rpm/r.pax > op9E.rpm/op9E.pax).length;
    await contains(".traffic-grid .peer-metric:nth-child(2)", "#"+milesRank+"/15");
    assert.equal(await comparison.locator("circle.subject[data-peer='9E']").count(),3);
    await comparison.locator(".peer-metric").first().locator("circle[data-peer='WN']").hover();
    await contains(".traffic-grid .peer-reading", "WN ·");
    assert.equal(await comparison.locator(".preview-peer").count(),3);
    await comparison.locator(".peer-metric").first().locator("circle[data-peer='WN']").click();
    await page.locator("#page-title").hover();
    await contains(".traffic-grid .peer-reading", "Pinned · WN");
    await comparison.locator(".peer-reading").focus();
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue("#sel-carrier"), "9E");
    await page.locator("#page-title").hover();
    await snap("03-july-segments");
    await chapter(4);
    await contains(".air-fin", "9E · Q3");
    await contains(".parent-fin", "Delta Air Lines");
    await contains("#scope-line","Operating Q3 2024 · Parent Q3 2024");
    await contains(".air-fin", "143.810");
    await contains(".parent-fin", "15,677.000");
    await contains("#company", "9E");
    const peerFinance = await (await page.request.get(base + "/study/finance?mode=event")).json();
    for (const [pane, id, rows] of [["air-fin","9E",peerFinance.airline],["parent-fin","DAL",peerFinance.parents]]) {
      const margins = rows.filter(r => Number.isFinite(r.q3_operating_margin_pct));
      const selected = margins.find(r => r.group_id === id);
      const rank = 1 + margins.filter(r => r.q3_operating_margin_pct > selected.q3_operating_margin_pct).length;
      const box = page.locator("." + pane);
      assert.equal(await box.locator("circle.subject[data-peer='"+id+"']").count(),2);
      await contains("."+pane+" .peer-metric:nth-child(2)", "#"+rank+"/"+margins.length);
      await box.locator(".peer-reading").focus();
      await page.keyboard.press("ArrowRight");
      assert.ok((await box.locator(".peer-reading").innerText()).includes("Revenue"));
      await page.keyboard.press("Escape");
    }
    record("03: three July peer metrics use 15 operators, mileage rank reconciles, hover links the same airline across panels. 04: 9E and DAL margin ranks match separate same-quarter cohorts, missing margins excluded, keyboard inspection retained both statements.");
    assert.match(await page.locator("#company [data-passage='F02'] img").getAttribute("alt"), /approximately \$380 million/);
    assert.equal(documentRequests.length,0,"Selecting reports loads crops only");
    await page.locator("#company .page-strip").click();
    const htmlReader = page.frameLocator(".filing-reader iframe");
    await htmlReader.locator("#filing-passage").waitFor({state:"visible"});
    assert.ok((await htmlReader.locator("#filing-passage").innerText()).includes("approximately $380 million"));
    await page.waitForFunction(() => document.querySelector(".filing-reader iframe").src.endsWith("F02.html#filing-passage"));
    await page.screenshot({path:path.join(output,"04-delta-filing-reader.png")});
    await page.locator(".reader-close").click();
    await page.locator(".filing-reader").waitFor({state:"detached"});
    assert.ok(await page.locator("#company .page-strip").evaluate(el => document.activeElement===el));
    const boxPassage = await page.locator("#company .disclosure-passage").boundingBox();
    assert.ok(boxPassage.width > 3 * boxPassage.height, "Desktop disclosure is a landscape strip");
    await page.locator(".air-fin .aligned-statement").click();
    assert.equal(await page.locator("#company [data-passage]").getAttribute("data-passage"),"BTS-9E-Q3");
    await page.selectOption("#report-source","F02");
    await contains("#company .disclosure-passage figcaption","Parent CrowdStrike disclosure");
    await page.locator(".parent-fin .aligned-statement").click();
    await snap("04-endeavor-delta");
    await page.locator("#company [data-source-id='F02']").click();
    await ready();
    await contains("#source-detail .disclosure-passage","Delta Air Lines");
    await select("carrier","AS");
    await chapter(4);
    assert.match(await page.locator("#company [data-passage='E07'] img").getAttribute("alt"), /additional revenue in July/);
    assert.ok((await page.locator("#company .disclosure-passage a").getAttribute("href")).includes("#:~:text="));
    await snap("04-alaska-disclosure");
    const alaskaReport = await page.locator("#company").innerText();
    assert.equal(alaskaReport.split("no isolated event amount found in searched documents").length-1,1);
    assert.match(alaskaReport,/other revenue trends and fuel contributed/);
    const pdfResponse = page.waitForResponse(r => r.url().includes("/assets/filings/E07.pdf") && [200,206].includes(r.status()));
    await page.getByRole("button",{name:"View document",exact:true}).click();
    const pdf = await pdfResponse;
    assert.match(pdf.headers()["content-type"],/pdf/);
    assert.match(await page.locator(".filing-reader iframe").getAttribute("src"), /E07.pdf#page=4&view=FitH/);
    await page.locator(".reader-close").focus();
    await page.keyboard.press("Escape");
    await page.locator(".filing-reader").waitFor({state:"detached"});
    record("Source previews: local crops loaded first. Delta opened the marked text in a sandboxed filed HTML document; Alaska loaded the local PDF at file page 4. Close restored focus. No publisher request during preview.");
    await select("event","beryl");
    assert.equal(await page.locator("#company [data-passage]").getAttribute("data-passage"),"Q3-ALK");
    assert.equal(await page.locator("#report-source option[value=E07]").count(),0);
    await select("event","cs");
    await select("carrier","9E");
    record("04 quote strip: Delta Q3, operating vs parent attribution, matching 05 source, AS issuer update, and Beryl clearing confirmed.");
    await chapter(5);
    await select("phase", "pre");
    await page.locator(".evidence-directory summary").click();
    await contains(".source-list", "Delta");
    await page.locator(".source-list button").filter({ hasText: "P02" }).click();
    await contains("#source-detail", "P02");
    assert.match(await page.locator("#source-detail [data-passage='P02'] img").getAttribute("alt"),/table-top exercises/);
    assert.ok((await page.locator("#source-detail .disclosure-passage a").getAttribute("href")).endsWith("#page=30"));
    await page.locator(".claims button").first().click();
    assert.ok(!/\p{Script=Han}/u.test(await sheet.innerText()), "Disclosure text must be English");
    await snap("05-delta-source");
    await chapter(6);
    await select("carrier", "All");
    await contains("#scope-line", "12–26 Jul 2024");
    await select("metric", "cancel");
    const auditData = await (await page.request.get(base + "/study/audit?mode=event&event=cs")).json();
    const hourly = page.locator(".hourly-schedule");
    await contains(".hourly-schedule .panel-head", "Scheduled flights by hour");
    await contains(".hourly-schedule .panel-head", "04:09–05:09 UTC");
    const series = await page
      .locator("#utc-count")
      .evaluate((el) =>
        el.data.filter((t) => t.meta !== "hourly-hit-target").map((t) => ({ type: t.type, x: t.x, y: t.y })),
      );
    assert.equal(series.length, 1);
    assert.equal(series[0].type, "bar");
    assert.deepEqual(series[0].x, auditData.timing.map((r) => r.x).reverse());
    assert.deepEqual(series[0].y, auditData.timing.map((r) => r.n).reverse());
    assert.equal(series[0].x.length, 360);
    const hoverHour = async (hour, count) => {
      const xy = await page.locator("#utc-count").evaluate(
        (el, [x, y]) => {
          const r = el.getBoundingClientRect(),
            axes = el._fullLayout;
          return [
            r.x + axes.xaxis._offset + axes.xaxis.d2p(x),
            r.y + axes.yaxis._offset + axes.yaxis.d2p(y / 2),
          ];
        },
        [hour, count],
      );
      await page.mouse.move(...xy);
    };
    await hoverHour(0, 254);
    await page.waitForFunction(() =>
      document.querySelector("#utc-count .hoverlayer")?.textContent.includes("Scheduled 254"),
    );
    const hourTooltip = await page.locator("#utc-count .hoverlayer").textContent();
    for (const label of ["04:09–05:09 UTC", "Cancelled 37", "Diverted 0"])
      assert.ok(hourTooltip.includes(label), "Hourly tooltip missing " + label);
    await page.locator("#page-title").hover();
    await hourly.locator(".expand").click();
    await page.setViewportSize({ width: 1440, height: 480 });
    await page.waitForFunction(
      () =>
        document.querySelector("#utc-count")._fullLayout.width > 1350 &&
        document.querySelector("#utc-count")._fullLayout.height < 465,
    );
    await hourly.screenshot({ path: path.join(output, "06-scheduled-by-hour.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1440, height: 900 });
    await select("event", "beryl");
    await contains(".hourly-schedule .panel-head", "09:00–10:00 UTC");
    const berylZero = await page
      .locator("#utc-count")
      .evaluate((el) => el.data[0].y[el.data[0].x.indexOf(0)]);
    assert.equal(berylZero, 2);
    await select("event", "cs");
    record(
      "06 hourly schedule is visible on entry; 360 CrowdStrike hourly marks reconcile. Actual mouse hover on hour zero gives 254 scheduled, 37 cancelled and 0 diverted, and switching to Beryl changes the anchor and counts. Empty carrier updates and panel focus verified.",
    );
    const dayPoint = page.locator("#event-line .scatterlayer .trace").last().locator(".point").nth(8);
    const box = await dayPoint.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(() => document.querySelector("#audit-day").value === "1");
    await contains("#day-measurement", "20 July 2024");
    const counts = auditData.days.find((r) => r.RelativeDay === 1);
    await contains(
      "#day-measurement",
      counts.c.toLocaleString("en-US") + " / " + counts.n.toLocaleString("en-US"),
    );
    await page.locator("#page-title").hover();
    await snap("06-response");
    assert.equal(await page.locator(".audit-bottom").isVisible(), false);
    await page.selectOption("#response-mode", "1");
    assert.equal(await page.locator("#audit-day").inputValue(), "1");
    await page.waitForSelector("#event-heat .heatmaplayer image");
    const heatPoint = await page.locator("#event-heat").evaluate((el) => {
      const { xaxis: x, yaxis: y } = el._fullLayout,
        bounds = el.getBoundingClientRect();
      return { x: bounds.left + x._offset + x.d2p(2), y: bounds.top + y._offset + y.d2p("DL") };
    });
    const timelineX = await page.locator("#event-line").evaluate((el) => {
      const x = el._fullLayout.xaxis;
      return el.getBoundingClientRect().left + x._offset + x.d2p(2);
    });
    assert.ok(
      Math.abs(timelineX - heatPoint.x) < 1.5,
      "The two day axes must align to the same screen coordinate",
    );
    await page.mouse.click(heatPoint.x, heatPoint.y);
    await page.waitForFunction(
      () =>
        document.querySelector("#coverage .active")?.dataset.carrier === "DL" &&
        document.querySelector("#audit-day").value === "2",
    );
    await contains("#day-measurement", "21 July 2024");
    await contains(".day-inspector .panel-head","All airlines · 21 Jul");
    await contains("#coverage .active small","% cancelled");
    await page.selectOption("#audit-day", "0");
    await contains("#day-measurement", "19 July 2024");
    await page.locator("#page-title").hover();
    await snap("06-linked-day");
    record(
      "Amber quadrant uses exact aggregated denominators. Route table highlights mapped endpoints. A point on the event clock and a carrier×day cell select the same day across plots and measurements; the day control restores day zero.",
    );
    await page.selectOption("#audit-tabs", "1");
    await contains("#audit-body", "Cancellation rate vs baseline (pp) · 19–31 Jul");
    await contains("#audit-body", "One dot per baseline");
    await page.locator("[data-scenario-carrier=AS]").click();
    await contains("#scenario-detail","-0.04 pp");
    await contains("#scenario-detail","+0.06 pp");
    assert.equal(await page.locator(".scenario-result").count(),3);
    await snap("06-event-sensitivity");
    await select("event","beryl");
    await page.selectOption("#response-mode","1");
    await page.selectOption("#audit-tabs","1");
    await contains("#audit-body","8–15 Jul · Houston");
    await select("event","cs");
    await page.selectOption("#response-mode","1");
    await page.selectOption("#audit-tabs", "2");
    await contains("#audit-body", "04:09:00Z");
    await page.locator(".timeline .expand").click();
    assert.equal(await page.locator(".panel.focused").count(), 1);
    await page.keyboard.press("Escape");
    await chapter(3);
    await contains("#scope-line","July 2024 · whole month");
    assert.equal(await page.locator("#date-range").count(),0);
    await select("mode","carrier");
    await page.locator("#date-range summary").click();
    await page.selectOption("#range-start","8");
    await page.selectOption("#range-end","2");
    await page.locator("#date-range [type=submit]").click();
    assert.ok(await page.locator("#date-error").isVisible());
    await page.selectOption("#range-end","12");
    await page.locator("#date-range [type=submit]").click();
    await ready();
    await contains("#scope-line","Aug–Dec 2024");
    await select("mode","event");
    await contains("#scope-line","July 2024 · whole month");
    assert.ok(await page.locator(".month-bars button").count() > 1);
    await page.locator("#geo-menu summary").click();
    await select("geo","houston");
    await contains("#scope-line","IAH / HOU endpoints");
    await page.locator("#geo-menu summary").click();
    await select("geo","defined");
    await select("mode","carrier");
    await contains("#scope-line","Aug–Dec 2024");
    await chapter(6);
    await contains("#scope-line","12–26 Jul 2024");
    assert.equal(await page.locator("#utc-count").evaluate(el => el.data[0].x.length),360);
    await chapter(3);
    assert.equal(await page.inputValue("#sel-mode"),"carrier");
    await contains("#date-range summary","Aug–Dec");
    await page.locator("#date-range summary").click();
    await page.locator("#full-year").click();
    await ready();
    await contains("#scope-line","Full year 2024");
    await select("mode","event");
    record("Title controls: airline months survive perspective and chapter changes; fixed event and audit windows ignore the airline range. Whole-month traffic, quarterly report labels, Houston geography, invalid range and full-year reset verified.");
    await select("event", "beryl");
    await chapter(2);
    await contains("#kpis", "14,906");
    await snap("02-beryl-houston");
    await chapter(5);
    await select("mode","carrier");
    await select("carrier","AS");
    await select("phase","all");
    assert.equal(await page.locator("#date-range, #geo-menu").count(),0);
    assert.equal(await page.locator(".source-list button").count(),8);
    await select("phase","pre");
    assert.ok(await page.locator(".source-list button").count() < 8);
    await select("phase","all");
    await select("carrier","HA");
    const ownership = page.locator("#date-range summary");
    await contains("#date-range summary","Ownership period");
    for (const [month, issuers, expected] of [
      [8,"Hawaiian Holdings before 18 Sep",7], [9,"Hawaiian Holdings through 17 Sep, Alaska Air Group from 18 Sep",11],
      [10,"Alaska Air Group from 18 Sep",8],
    ]) {
      await ownership.click();
      await page.selectOption("#range-start",String(month));
      await page.selectOption("#range-end",String(month));
      await page.locator("#date-range [type=submit]").click();
      await ready();
      await contains("#scope-line",issuers);
      assert.equal(await page.locator(".source-list button").count(),expected);
      if (month === 9) await snap("05-hawaiian-ownership");
    }
    record("00–06 duplicate-control review: distinct home links, one accessible carrier readout, airport search beyond the ranking, one July passenger count, distinct Alaska disclosure and caveat, Hawaiian ownership before/during/after September, and single-carrier audit coverage verified.");
    // Compare the local time selection against a known full-year directional route.
    await chapter(2);
    await select("carrier","All");
    await select("mode","carrier");
    await page.locator("#date-range summary").click();
    await page.selectOption("#range-start","1");
    await page.selectOption("#range-end","12");
    await page.locator("#date-range [type=submit]").click();
    await ready();
    await select("metric","cancel");
    await page.locator("#route-search").fill("LAX");
    await page.locator("[data-lock='LAX → DFW']").click();
    const label = page.locator("#profile-label");
    await page.waitForFunction(() => document.querySelector("#route-profile")?.data?.[0].type === "bar" &&
      document.querySelector("#route-profile").data[1].y[4] === 654);
    const may = await page.locator("#route-profile .barlayer .point path").nth(4).boundingBox();
    await page.mouse.click(may.x + may.width/2,may.y + may.height/2);
    await contains("#profile-label","Pinned · May");
    await contains("#profile-label","+3.54 pp");
    await contains("#profile-label","32 / 654 scheduled");
    const axes = page.locator("#route-profile .annotation-text");
    assert.deepEqual(await axes.allTextContents(),["Cancellation rate vs network (pp)","Scheduled flights"]);
    await contains("#route-pair header","Cancelled flights per month");
    await page.locator("#page-title").hover();
    await contains("#profile-label","Pinned · May");
    await snap("02-lax-dfw-may");
    await label.focus();
    await page.keyboard.press("Escape");
    assert.doesNotMatch(await label.innerText(),/Pinned/);
    await page.keyboard.press("ArrowRight");
    await contains("#profile-label","Jan");
    await select("metric","delay");
    await axes.filter({hasText:"Valid arrivals"}).waitFor();
    assert.match((await axes.allTextContents())[0],/^Arrival delay rate/);
    assert.doesNotMatch(await label.innerText(),/Pinned/);
    record("02: transient map hover keeps network context. Locked LAX → DFW in May shows +3.54 pp and 32/654. Period click, mouse leave, keyboard release and denominator change verified.");
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    record(
      "00–06 rendered; global event/airline/metric retained, 9E → Delta, missing 9E Beryl, full July traffic, source lock, sensitivity/UTC and independent month scopes checked.",
    );
    record(
      "1440 × 900 desktop: no document scroll. No page errors or external network requests.",
    );
    await chapter(4);
    await select("mode","event");
    for (const size of [{width:1920,height:1080},{width:1680,height:1644}]) {
      await page.setViewportSize(size);
      await contains(".parent-fin .aligned-statement","Delta Air Lines");
      for (const panel of [".air-fin",".parent-fin"]) {
        const dimensions = await page.locator(panel+" .panel-body").evaluate(node => ({
          unused:node.getBoundingClientRect().bottom-node.lastElementChild.getBoundingClientRect().bottom,
          overflow:node.scrollHeight-node.clientHeight,
        }));
        assert.ok(Math.abs(dimensions.unused) < 4 && dimensions.overflow < 3, panel+" fits report contents");
      }
      for (const panel of [".air-fin",".parent-fin"]) {
        const plots = page.locator(panel + " .peer-metric svg:visible");
        assert.equal(await plots.count(),2);
        assert.equal(await plots.locator("circle.subject:visible").count(),2);
      }
    }
    await snap("04-finance-peer-dots");
    const peerDot = page.locator(".air-fin .peer-metric").first().locator("circle[data-peer='DL']");
    await peerDot.hover();
    await contains(".air-fin .peer-reading","DL ·");
    await peerDot.click();
    await contains(".air-fin .peer-reading","Pinned · DL");
    await contains(".air-fin .aligned-statement","9E");
    await chapter(5);
    await page.locator(".source-inspector").waitFor();
    const scopeLayout = await page.locator(".evidence-grid").evaluate(el => {
      const inspection = el.querySelector(".source-inspector").getBoundingClientRect();
      const directory = el.querySelector(".documents").getBoundingClientRect();
      return inspection.left === directory.left && directory.top >= inspection.bottom;
    });
    assert.ok(scopeLayout);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    record("Desktop finance: both pairs of peer dot plots visible at 1920 × 1080 and 1680 × 1644. Both reports fit their contents; pinning DL preserves the 9E statement. Disclosure inspection sits above its original-document directory.");
    await page.setViewportSize({width:1440,height:900});
    await chapter(0);
    await select("carrier","All");
    await page.locator("[data-perspective=carrier]").click();
    await ready();
    await page.locator("#date-range summary").click();
    await page.locator("#full-year").click();
    await ready();
    await select("metric","cancel");
    await contains("#day-detail","Largest baseline gap");
    assert.ok(await page.locator("#to-finance").isHidden());
    await page.selectOption("#comparison-choice","0");
    const point9E = page.locator("#matrix .scatterlayer .point").first();
    await point9E.click({force:true});
    const handoff = page.locator("#to-finance");
    const operatorDay = await handoff.getAttribute("data-report-day");
    const quarter = Math.ceil(Number(operatorDay.slice(5,7))/3);
    await contains("#to-finance","View 9E Q"+quarter+" financials");
    assert.equal(await page.inputValue("#sel-carrier"),"All");
    await snap("01-airline-handoff");
    await handoff.click();
    await ready();
    assert.equal(await page.inputValue("#sel-carrier"),"9E");
    await contains(".air-fin .aligned-statement.active","9E · Q"+quarter);
    await contains(".parent-fin .aligned-statement","Delta Air Lines");
    const scopeData = await (await page.request.get(base+"/study/operations?carrier=9E")).json();
    const peakDay = scopeData.days.filter(r => r.n > 0 && r.ec != null).reduce((peak,r) =>
      Math.abs((r.c-r.ec)/r.n) > Math.abs((peak.c-peak.ec)/peak.n) ? r : peak);
    assert.equal(operatorDay,peakDay.Date);
    await page.locator("#company [data-source-id=F02]").click();
    await ready();
    await contains("#inspected-document .disclosure-passage","Estimated direct revenue impact");
    assert.equal(await page.locator("#inspected-document").evaluate(el=>el.firstElementChild.dataset.passage),"F02");
    assert.ok(!(await page.locator(".evidence-directory").evaluate(el=>el.open)));
    await snap("05-finance-to-source");
    await page.locator(".evidence-directory summary").click();
    assert.ok(await page.locator(".evidence-directory .source-list button").first().isVisible());
    await page.locator("#inspected-document .page-strip").click();
    assert.match(await page.frameLocator(".filing-reader iframe").locator("#filing-passage").innerText(),/380 million/);
    await page.locator(".reader-close").click();
    await chapter(0);
    await select("carrier","All");
    await page.locator("[data-perspective=event]").click();
    await ready();
    await select("event","beryl");
    await page.selectOption("#audit-day","1");
    const routeLink=page.locator(".event-actions [data-chapter='2']");
    await contains(".event-actions","Explore Houston airports & routes");
    await snap("06-region-handoff");
    await routeLink.click();
    await ready();
    assert.equal(await page.inputValue("#sel-mode"),"event");
    assert.equal(await page.inputValue("#sel-event"),"beryl");
    await contains("#scope-line","1–15 Jul 2024 · IAH / HOU endpoints");
    await contains(".inspector .panel-head","1–15 Jul 2024");
    await contains("#routes thead","Scheduled flights");
    assert.ok(await page.locator("#routes tbody tr").count()>0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    assert.equal(await page.inputValue("#route-day"),"2024-07-09");
    await page.waitForSelector("#connections .count-few");
    await page.selectOption("#route-day","2024-07-08");
    await page.waitForSelector('#connections .count-many[data-route="IAH → LAX"]');
    const windowKpis = await page.locator("#kpis").innerText();
    await page.locator('#routes [data-lock="IAH → LAX"]').click();
    await page.waitForSelector("#route-pair [data-reverse]");
    await contains("#route-pair header","Cancelled flights per day");
    await contains("#route-pair","Window total");
    await contains("#route-pair","19 of 233 · 8.15%");
    await contains("#route-pair","17 of 231 · 7.36%");
    assert.equal(await page.locator("#route-pair svg g").count(),30);
    const titles = await page.locator("#route-pair title").allTextContents();
    assert.ok(titles.includes("8 Jul · 15 cancelled / 16 scheduled"));
    assert.ok(titles.includes("8 Jul · 13 cancelled / 16 scheduled"));
    const pairZoom = await page.locator("#map").getAttribute("viewBox");
    await snap("02-beryl-direction-pair");
    await page.locator("#route-focus [data-return-direction]").click();
    await contains("#pin-label","LAX → IAH");
    await page.selectOption("#route-day","2024-07-09");
    await page.waitForSelector('#connections .count-few[data-route="LAX → IAH"]');
    assert.equal(await page.locator("#map").getAttribute("viewBox"),pairZoom);
    assert.equal(await page.locator("#kpis").innerText(),windowKpis);
    await contains("#pin-label","LAX → IAH");
    const blankMapPoint = () => page.locator("#map").evaluate(map => {
      const box = map.getBoundingClientRect();
      for (let y = box.top + 18; y < box.bottom - 25; y += 12) {
        for (let x = box.left + 18; x < box.right - 25; x += 12) {
          const target = document.elementFromPoint(x,y);
          if (map.contains(target) && !target.closest(".mark, [data-return-direction]")) return {x,y};
        }
      }
      throw Error("No exposed map background");
    });
    const bg = await blankMapPoint();
    await page.mouse.move(bg.x,bg.y);
    await page.mouse.down();
    await page.mouse.move(bg.x+19,bg.y+12,{steps:4});
    await page.mouse.up();
    assert.notEqual(await page.locator("#map").getAttribute("viewBox"),pairZoom);
    await contains("#pin-label","LAX → IAH");
    const bgAfterPan = await blankMapPoint();
    const pannedView = await page.locator("#map").getAttribute("viewBox");
    await page.mouse.click(bgAfterPan.x,bgAfterPan.y);
    assert.ok(await page.locator("#route-pair").isHidden());
    assert.ok(await page.locator("#clear").isDisabled());
    assert.ok(await page.locator("#routes tbody tr").count() > 1);
    await contains(".profile-panel h2","Network trend");
    assert.equal(await page.locator("#map").getAttribute("viewBox"),pannedView);
    assert.equal(await page.inputValue("#route-day"),"2024-07-09");
    assert.equal(await page.locator("#kpis").innerText(),windowKpis);
    record("06 passes D+1 to 02. On Beryl day zero, both directions reconcile (15/16 and 13/16); reversing, changing day and clearing preserve window KPIs and zoom.");
    await page.locator(".inspector [data-chapter='3']").click();
    await ready();
    await contains("#scope-line","July 2024 · whole month · traffic context · IAH / HOU endpoints");
    assert.equal(await page.inputValue("#sel-event"),"beryl");
    record("Beryl routes open whole-month July traffic for IAH / HOU endpoints.");
    record("Story paths: local 9E comparison opens its matching quarter, Delta F02 opens the marked revenue estimate, and Beryl opens Houston routes with its event window intact.");
    fs.writeFileSync(path.join(output, "browser-checks.txt"), log.join("\n") + "\n");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
