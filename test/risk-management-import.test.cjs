const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const puppeteer = require("puppeteer");

test("restore retains the selected risk module independently of legacy notes", async () => {
  const browser = await puppeteer.launch({headless: true});
  try {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", req => req.url().startsWith("file:") ? req.continue() : req.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname, "../index.html")).href);
    const modules = [
      { id: "before", title: "First" },
      { id: "local-4", title: "Risk Management Fundamentals", trainingRequirement: "Saved requirement",
        afTrainingRequirement: "Saved instruction", reference: "Saved reference", notes: "Local note" },
      { id: "after", title: "Last" }
    ];
    for (const existingNote of ["", "Legacy note"]) {
      const restored = await page.evaluate(({ modules, existingNote }) => {
        const first = normalizeLoadedState({ meta: { riskManagementNotes: existingNote }, selectedModules: modules });
        return normalizeLoadedState({ state: JSON.parse(JSON.stringify(first)) });
      }, { modules, existingNote });
      assert.deepEqual(restored.selectedModules, modules);
      assert.equal(restored.meta.riskManagementNotes, existingNote || "Local note");
    }
    const legacy = await page.evaluate(() => normalizeLoadedState({ meta: { riskManagementNotes: "Standalone note" } }));
    assert.deepEqual(legacy.selectedModules, []);
    assert.equal(legacy.meta.riskManagementNotes, "Standalone note");
  } finally {
    await browser.close();
  }
});
