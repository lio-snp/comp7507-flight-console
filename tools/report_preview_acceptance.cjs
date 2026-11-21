// Exercise the report picker, the thumbnail and the local source reader for every financial record.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const base = process.env.ATLAS_URL || "http://127.0.0.1:8067";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw Error("Local preview required");
const output = process.env.ATLAS_EVIDENCE_DIR || path.resolve(__dirname, "../output/playwright/report-review");
fs.mkdirSync(output, {recursive:true});
const financialFields = ["q3_revenue_usd_m", "q3_opex_usd_m", "q3_operating_income_usd_m"];

(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const problems = [];
    page.on("pageerror", e => problems.push(e.message));
    page.on("request", r => {
      if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== base) problems.push(r.url());
    });
    const index = await (await page.request.get(base + "/assets/filings/reports/index.json")).json();
    const reports = await (await page.request.get(base + "/study/finance")).json();
    const checked = [];
    await page.goto(base);
    await page.selectOption("#chapter-picker","4");
    await page.locator(".parent-fin .aligned-statement").waitFor();
    for (const [entity, rows] of [["airline", reports.airline], ["parent", reports.parents]]) {
      for (const [i, row] of rows.entries()) {
        const key = entity === "airline" ? "BTS-" + row.group_id + "-Q" + Math.ceil(row.qmonth / 3)
          : ({HA:"F12-HA", REPUBLIC_PRIVATE:"F14"})[row.group_id] || "Q3-" + row.group_id;
        const expected = index[key];
        const panel = page.locator(entity === "airline" ? ".air-fin" : ".parent-fin");
        await panel.locator("select[data-fin-select]").selectOption(String(i));
        await panel.locator(".aligned-statement").click();
        assert.equal(await panel.locator(".income-bridge rect").count(),financialFields.every(f => Number.isFinite(row[f])) ? 3 : 0,key + " income bridge");
        const chooser = page.locator("#report-source");
        if (await chooser.count()) await chooser.selectOption(key);
        const snippet = page.locator("#company [data-passage]");
        assert.equal(await snippet.getAttribute("data-passage"), key);
        assert.ok((await snippet.locator("figcaption").innerText()).includes(expected.citation), key);
        const pixels = await snippet.locator("img").evaluate(async img => { await img.decode(); return img.naturalWidth; });
        assert.ok(pixels > 600, key + " thumbnail");
        const local = "/assets/filings/" + expected.copy.local;
        const thumbnail = page.locator("#company .page-strip");
        if (key === "BTS-9E-Q2" || key === "F12-HA") {
          await page.screenshot({path:path.join(output,key + "-workbench.png")});
        }
        const loaded = page.waitForResponse(r => r.url().split("#")[0] === base + local.split("#")[0] &&
          [200,206,304].includes(r.status()));
        await thumbnail.click();
        await loaded;
        const frame = page.frameLocator(".filing-reader iframe");
        assert.equal(await page.locator(".filing-reader iframe").getAttribute("src"),local);
        const type = expected.copy.type;
        if (type === "records") {
          const section = frame.locator("section:target");
          assert.equal(await section.getAttribute("id"),key);
          const values = await section.locator("tbody tr").evaluateAll(lines => lines.map(line =>
            [...line.cells].slice(2).map(td => Number(td.textContent.replaceAll(",","")))));
          financialFields.forEach((field,k) => {
            const thousands = values.reduce((total, record) => total + record[k], 0);
            assert.ok(Math.abs(thousands - row[field] * 1000) <= 0.01201, key + " " + field);
            assert.equal(Number((thousands / 1000).toFixed(3)),Number(row[field].toFixed(3)),key + " displayed " + field);
          });
          assert.ok(await page.getByRole("link",{name:"Download CSV (.zip)"}).isVisible());
        } else if (type === "html") {
          await frame.locator("#report-line").waitFor({state:"visible"});
          assert.match(await frame.locator("#report-line").innerText(),/revenue/i);
          assert.equal(await frame.locator("[data-report-statement] .verified-cell").count(),3);
        } else if (type === "page") {
          assert.equal((await frame.locator("#report-line").innerText()).trim(),expected.text);
          assert.equal(row.q3_revenue_usd_m,null);
        } else {
          assert.equal(type,"pdf");
          assert.ok(local.includes("#page=" + expected.copy.page + "&"));
          if (key === "F12-HA") assert.equal(row.q3_revenue_usd_m,null);
        }
        if (key === "Q3-UAL" || key === "BTS-9E-Q2") {
          await page.screenshot({path:path.join(output,key + "-reader.png")});
        }
        await page.locator(".reader-close").click();
        await page.locator(".filing-reader").waitFor({state:"detached"});
        checked.push(key);
      }
    }
    assert.deepEqual(checked.toSorted(),Object.keys(index).toSorted());
    assert.equal(checked.length,72);
    assert.deepEqual(problems,[]);
    fs.writeFileSync(path.join(output,"report-checks.txt"),"Desktop Chrome 1440 × 900\n72 thumbnailed selections and local document targets verified. No external requests or page errors.\n" + checked.join("\n") + "\n");
    console.log("Verified 60 quarterly BTS previews, 10 consolidated statements and 2 contextual filing pages.");
  } finally { await browser.close(); }
})().catch(e => {console.error(e);process.exitCode = 1;});
