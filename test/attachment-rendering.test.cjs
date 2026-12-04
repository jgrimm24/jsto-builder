const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const puppeteer = require("puppeteer");

// Use the builder's pinned PDF.js build. PDFJS_DIR enables fully offline runs.
async function rendererScript(name, digest) {
  let bytes;
  if (process.env.PDFJS_DIR) {
    bytes = await readFile(path.join(process.env.PDFJS_DIR, name));
  } else {
    const res = await fetch(`https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/${name}`);
    assert.ok(res.ok, `Could not load ${name}: ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
  }
  assert.equal(createHash("sha256").update(bytes).digest("hex"), digest);
  return bytes.toString();
}

test("a fallback on any attachment page withholds the whole file without changing editable bytes", async () => {
  const browser = await puppeteer.launch({ headless: true });
  try {
    const builder = await browser.newPage();
    await builder.setRequestInterception(true);
    builder.on("request", req => req.url().startsWith("file:") ? req.continue() : req.abort());
    await builder.goto(pathToFileURL(path.resolve(__dirname, "../index.html")).href);
    for (const [name, digest] of [
      ["pdf.min.js", "5b5799e6f8c680663207ac5b42ee14eed2a406fa7af48f50c154f0c0b1566946"],
      ["pdf.worker.min.js", "feabdf309770ed24bba31a5467836cdc8cf639c705af27d52b585b041bb8527b"]
    ]) await builder.addScriptTag({ content: await rendererScript(name, digest) });

    const fixture = await browser.newPage();
    for (const unresolved of [true, false]) {
      await fixture.bringToFront();
      const second = unresolved
        ? "Please wait... Your PDF viewer may not be able to display this type of document."
        : "Please wait for both printed sheets.";
      await fixture.setContent(`<p style="break-after:page">Synthetic first sheet</p><p>${second}</p>`);
      const file = { name: "synthetic.pdf", type: "application/pdf",
        dataUrl: "data:application/pdf;base64," + Buffer.from(await fixture.pdf()).toString("base64") };
      // PDF.js schedules canvas painting on the visible tab's animation frames.
      await builder.bringToFront();
      const result = await builder.evaluate(async file => {
        applyImportedState({ mishapReportingFiles: [file] });
        await renderEmbeddedPdfPages();
        const el = preview.querySelector(".uploaded-asset-pdf-pages");
        return { pages: el.querySelectorAll("img").length, status: el.dataset.rendered,
          text: el.textContent, original: createPdfPayload().state.mishapReportingFiles[0] };
      }, file);
      assert.deepEqual(result.original, file);
      assert.equal(result.pages, unresolved ? 0 : 2);
      assert.equal(result.status, unresolved ? "error" : "true");
      if (unresolved) {
        assert.match(result.text, /Unresolved attachment: synthetic\.pdf/);
        assert.match(result.text, /verified printable PDF/);
      }
    }
  } finally {
    await browser.close();
  }
});
