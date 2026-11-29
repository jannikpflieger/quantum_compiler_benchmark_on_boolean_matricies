// Renders the share images from the live site code (docs/):
//   docs/social.png        link preview (1200x630 at 2x)
//   share/function-vs-matrix.png, share/scoreboard.png   images for posts
// Usage: python -m http.server 8765 -d docs &  node tools/share_images.js
const { chromium } = require("playwright");
const BASE = process.env.SITE || "http://localhost:8765/";
const fs = require("fs");

(async () => {
  fs.mkdirSync("share", { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, colorScheme: "light" });
  const p = await ctx.newPage();
  await p.goto(BASE + "#overview");
  await p.waitForSelector("#f1-chart svg");
  await p.waitForTimeout(500);

  // post images: the cards as they appear on the site
  await p.addStyleTag({ content: ".bar, .finding .controls { display: none !important; }" });
  await p.evaluate(() => window.dispatchEvent(new Event("resize")));
  await p.waitForTimeout(300);
  for (const [sel, name] of [["#f1-chart", "function-vs-matrix"], ["#f2-table", "scoreboard"]]) {
    const card = await p.evaluateHandle((s) => document.querySelector(s).closest(".finding"), sel);
    await card.screenshot({ path: `share/${name}.png` });
  }

  // link preview: title, headline and the finding-1 chart on one 1200x630 card
  await p.addStyleTag({ content: `
    .bar, footer, .stats, .lead, .fgrid > :not(:first-child), .finding .controls, .finding .callout { display: none !important; }
    main { max-width: none; padding: 0 56px; }
    .intro h1 { margin: 40px 0 14px; font-size: 2.3rem; max-width: 26ch; }
    .headline { margin: 0 0 18px; max-width: 60ch; font-size: 1.3rem; }
    .fgrid { display: block; }
    .finding { padding: 12px 18px 8px; }
    .finding .ylab { display: none; }
    .url { position: fixed; left: 56px; bottom: 18px; color: var(--ink-2); font-size: 0.95rem; }` });
  await p.evaluate(() => {
    document.querySelector("#page-overview .finding header h2").textContent += " (two-qubit gates, " + document.querySelector("#f1-func [aria-pressed=true]").textContent + ")";
    const u = document.createElement("div"); u.className = "url"; u.textContent = "jannikpflieger.github.io/quantum_compiler_benchmark_on_boolean_matricies"; document.body.appendChild(u);
    window.dispatchEvent(new Event("resize"));
  });
  await p.waitForTimeout(400);
  await p.screenshot({ path: "docs/social.png", clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await b.close();
})();
