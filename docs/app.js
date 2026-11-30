// Renders the site from data/results.json. No external libraries.

// ---------------------------------------------------------------- definitions
const FAMILIES = {
  function: { name: "Uses the function", ids: ["mqt", "qiskit", "tket", "quilc", "qrisp_pprm", "qrisp_gray", "reference"] },
  matrix: { name: "Matrix synthesis", ids: ["qiskit_matrix", "cirq", "pennylane", "qibo", "bqskit"] },
};
const COMPILERS = [
  { id: "qiskit", name: "Qiskit", color: "--s1" },
  { id: "tket", name: "tket", color: "--s2" },
  { id: "quilc", name: "quilc", color: "--s3" },
  { id: "qrisp_pprm", name: "Qrisp PPRM", color: "--s4" },
  { id: "qrisp_gray", name: "Qrisp Gray", color: "--s5" },
  { id: "mqt", name: "MQT", color: "--s6" },
  { id: "reference", name: "Textbook", color: "--ref", dash: "3 3" },
  { id: "qiskit_matrix", name: "Qiskit (matrix)", color: "--s1" },
  { id: "cirq", name: "Cirq", color: "--s2" },
  { id: "pennylane", name: "PennyLane", color: "--s3" },
  { id: "qibo", name: "Qibo", color: "--s4" },
  { id: "bqskit", name: "BQSKit", color: "--s5" },
];
const CMAP = Object.fromEntries(COMPILERS.map((c) => [c.id, c]));
const FN_IDS = FAMILIES.function.ids.filter((c) => c !== "reference");
const MX_IDS = FAMILIES.matrix.ids;
const TOPOS = [
  { id: "fully", name: "Fully connected", short: "Full" },
  { id: "line", name: "Line", short: "Line" },
  { id: "ring", name: "Ring", short: "Ring" },
  { id: "grid", name: "Square grid", short: "Grid" },
  { id: "heavy_hex", name: "IBM heavy-hex", short: "Heavy-hex" },
  { id: "sycamore", name: "Google Sycamore", short: "Sycamore" },
];
const TNAME = Object.fromEntries(TOPOS.map((t) => [t.id, t.name]));
const FUNCS = [
  ["and", "AND", "x₀ ∧ x₁ ∧ … ∧ xₙ₋₁"],
  ["or", "OR", "x₀ ∨ x₁ ∨ … ∨ xₙ₋₁"],
  ["xor", "XOR", "x₀ ⊕ x₁ ⊕ … ⊕ xₙ₋₁"],
  ["majority", "Majority", "more than half of the inputs are 1"],
  ["less_than", "Comparator", "a < b for two k-bit numbers"],
  ["adder", "Adder", "a + b for two k-bit numbers"],
  ["random", "Random", "random truth table (fixed seed)"],
  ["always0", "Always 0", "A ∧ ¬A"],
  ["always1", "Always 1", "A ∨ ¬A"],
  ["identity", "Identity", "A"],
  ["two_of_three", "Two of three", "(A ∧ B) ∨ (B ∧ C) ∨ (A ∧ C)"],
];
const FNAME = Object.fromEntries(FUNCS.map((f) => [f[0], f[1]]));
const SCALING = FUNCS.slice(0, 7).map((f) => f[0]);
const SIZES = { and: [3, 16], or: [3, 16], xor: [3, 16], always0: [2, 2], always1: [2, 2], identity: [2, 2],
  two_of_three: [4, 4], majority: [4, 12], less_than: [3, 11], adder: [4, 13], random: [3, 9] };
// medium size per function used for the scoreboard
const REF_SIZE = { and: 8, or: 8, xor: 8, majority: 8, less_than: 7, adder: 7, random: 7 };
const nfmt = (v) => (v >= 100 ? Math.round(v).toLocaleString("en-US") : String(+v.toPrecision(3)));
const pfmt = (v) => (v >= 0.1 ? `${Math.round(100 * v)} %` : v >= 0.001 ? `${(100 * v).toFixed(1)} %` : "< 0.1 %");
const xfmt = (v) => (v >= 10 ? `${Math.round(v).toLocaleString("en-US")}×` : `${v.toFixed(1)}×`);
const METRICS = {
  two: { name: "Two-qubit gates", fmt: nfmt },
  one: { name: "Single-qubit gates", fmt: nfmt },
  d: { name: "Depth", fmt: nfmt },
  d2: { name: "Two-qubit depth", fmt: nfmt },
  T: { name: "T gates", fmt: nfmt },
  rot: { name: "Arbitrary rotations", fmt: nfmt },
  ct: { name: "Compile time (s)", fmt: (v) => (v < 1 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : v.toFixed(0)) },
  mem: { name: "Peak memory (MB)", fmt: (v) => v.toFixed(0) },
  esp: { name: "Success probability", fmt: pfmt },
};
const PLATFORMS = [["ibm", "heavy_hex"], ["google", "sycamore"], ["ionq", "fully"]];

// ---------------------------------------------------------------- helpers
const css = (v) => (v.startsWith("--") ? getComputedStyle(document.documentElement).getPropertyValue(v).trim() : v);
const svgNS = "http://www.w3.org/2000/svg";
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function h(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}
const $ = (id) => document.getElementById(id);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const listJoin = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

let DATA = null, LAYOUTS = null;
const IDX = new Map();
const key = (c, f, t, q) => `${c}|${f}|${t}|${q}`;
const get = (c, f, t, q) => IDX.get(key(c, f, t, q));
const verified = (r) => r && r.s === "ok" && (r.v === "full" || r.v === "sampled");
const usable = (r) => r && r.s === "ok" && (r.v === "full" || r.v === "sampled" || r.v === "skipped");
const isMain = (r) => !r.st || r.st === "main";

function segmented(id, options, getv, set) {
  const box = $(id);
  box.innerHTML = "";
  for (const [k, label] of options) {
    const b = h("button", { type: "button", "aria-pressed": String(getv() === k) }, label);
    b.addEventListener("click", () => { set(k); segmented(id, options, getv, set); });
    box.appendChild(b);
  }
}
function selectBox(id, options, value, onchange) {
  const s = $(id);
  s.innerHTML = "";
  for (const [k, label] of options) {
    const o = h("option", { value: k }, label);
    if (String(k) === String(value)) o.selected = true;
    s.appendChild(o);
  }
  s.onchange = () => onchange(s.value);
}
function swatch(color, dash) {
  const s = el("svg", { width: 18, height: 10, "aria-hidden": "true" });
  el("line", { x1: 1, x2: 17, y1: 5, y2: 5, stroke: css(color), "stroke-width": 2.5, "stroke-linecap": "round", "stroke-dasharray": dash || "" }, s);
  return s;
}
function dot(color) { const s = h("span", { class: "dot" }); s.style.background = css(color); return s; }
function staticLegend(id, items) {
  const lg = $(id);
  lg.innerHTML = "";
  for (const it of items) {
    const l = h("span", { class: "li" });
    l.append(it.shape === "dot" ? dot(it.color) : swatch(it.color, it.dash), document.createTextNode(it.name));
    lg.appendChild(l);
  }
}

// one shared tooltip
const tip = () => $("tip");
function showTip(ev, rows) {
  const t = tip();
  t.innerHTML = "";
  for (const r of rows) {
    const d = h("div", r.head ? { class: "th" } : {});
    if (r.color) d.appendChild(dot(r.color));
    d.appendChild(document.createTextNode(r.text));
    t.appendChild(d);
  }
  t.style.display = "block";
  const x = ev.clientX, y = ev.clientY;
  const w = t.offsetWidth, hh = t.offsetHeight;
  let left = x + 14, top = y + 14;
  if (left + w > window.innerWidth - 8) left = x - w - 14;
  if (top + hh > window.innerHeight - 8) top = y - hh - 14;
  t.style.left = `${Math.max(8, left)}px`;
  t.style.top = `${Math.max(8, top)}px`;
}
function hideTip() { tip().style.display = "none"; }
function hoverable(node, rowsFn) {
  node.addEventListener("mousemove", (ev) => showTip(ev, rowsFn()));
  node.addEventListener("mouseleave", hideTip);
}

// ---------------------------------------------------------------- line chart (log y, direct labels)
function lineChart(container, series, opts) {
  container.innerHTML = "";
  const box = h("div", { class: "chart" });
  if (opts.title) box.appendChild(h("h3", {}, opts.title));
  container.appendChild(box);
  const W = Math.max(280, container.clientWidth || 600);
  const H = opts.height || Math.round(Math.min(380, Math.max(230, W * 0.5)));
  const labels = opts.labels !== false && W > 420;
  const m = { l: 48, r: labels ? 118 : 12, t: 10, b: 36 };
  const svg = el("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": opts.aria || opts.title || opts.yLabel }, box);
  const live = series.filter((s) => s.points.length);
  const pts = live.flatMap((s) => s.points);
  if (!pts.length) {
    el("text", { x: W / 2, y: H / 2, "text-anchor": "middle", class: "empty" }, svg).textContent = "No verified results";
    return;
  }
  let [x0, x1] = opts.xDomain;
  if (x1 === x0) { x0 -= 1; x1 += 1; }
  const pos = pts.map((p) => p.y).filter((y) => y > 0);
  const hasZero = pts.some((p) => p.y <= 0);
  const linear = opts.linear;
  let lo, hi;
  if (linear) { lo = 0; hi = opts.yMax ?? Math.max(...pos); }
  else {
    lo = pos.length ? Math.floor(Math.log10(Math.min(...pos))) : 0;
    hi = pos.length ? Math.ceil(Math.log10(Math.max(...pos))) : 1;
    if (hi === lo) hi = lo + 1;
  }
  const bottom = H - m.b - (hasZero && !linear ? 16 : 0);
  const X = (x) => m.l + ((x - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = linear
    ? (y) => m.t + (1 - y / hi) * (bottom - m.t)
    : (y) => (y <= 0 ? H - m.b - 4 : m.t + (1 - (Math.log10(y) - lo) / (hi - lo)) * (bottom - m.t));
  // grid
  if (linear) {
    for (let i = 0; i <= 4; i++) {
      const v = (hi * i) / 4;
      el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "gridline" }, svg);
      el("text", { x: m.l - 6, y: Y(v) + 4, "text-anchor": "end" }, svg).textContent = opts.fmt(v);
    }
  } else {
    const step = hi - lo > 5 ? 2 : 1;
    for (let e = lo; e <= hi; e += step) {
      el("line", { x1: m.l, x2: W - m.r, y1: Y(10 ** e), y2: Y(10 ** e), class: "gridline" }, svg);
      el("text", { x: m.l - 6, y: Y(10 ** e) + 4, "text-anchor": "end" }, svg).textContent =
        e >= 4 ? `10${"⁰¹²³⁴⁵⁶⁷⁸⁹"[e] || "^" + e}` : (10 ** e).toLocaleString("en-US");
    }
    if (hasZero) el("text", { x: m.l - 6, y: H - m.b, "text-anchor": "end" }, svg).textContent = "0";
  }
  el("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: "axisline" }, svg);
  const span = x1 - x0;
  const xstep = span > 12 ? 2 : 1;
  for (let x = Math.ceil(x0); x <= x1; x += xstep) {
    el("text", { x: X(x), y: H - m.b + 16, "text-anchor": "middle" }, svg).textContent = x;
  }
  el("text", { x: (m.l + W - m.r) / 2, y: H - 3, "text-anchor": "middle", class: "axt" }, svg).textContent = opts.xLabel;
  el("text", { x: 4, y: m.t + 2, "text-anchor": "start", class: "axt", "dominant-baseline": "hanging", transform: `translate(0,0)` }, svg);
  const surf = css("--surface");
  for (const s of live) {
    const col = css(s.color);
    const d = s.points.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
    el("path", { d, fill: "none", stroke: col, "stroke-width": s.width || 2, "stroke-dasharray": s.dash || "", "stroke-linejoin": "round", "stroke-linecap": "round", opacity: s.faint ? 0.35 : 1 }, svg);
    for (const p of s.points) {
      el("circle", { cx: X(p.x), cy: Y(p.y), r: s.small ? 3 : 4, fill: p.hollow ? surf : col, stroke: p.hollow ? col : surf, "stroke-width": 2, opacity: s.faint ? 0.35 : 1 }, svg);
    }
  }
  // direct labels at the end of each line, pushed apart
  if (labels) {
    const lab = live.filter((s) => !s.nolabel).map((s) => { const p = s.points[s.points.length - 1]; return { s, y: Y(p.y), x: X(p.x) }; })
      .sort((a, b) => a.y - b.y);
    const gap = 14;
    for (let i = 1; i < lab.length; i++) if (lab[i].y - lab[i - 1].y < gap) lab[i].y = lab[i - 1].y + gap;
    const over = lab.length ? lab[lab.length - 1].y - (H - m.b) : 0;
    if (over > 0) for (const l of lab) l.y -= over;
    for (let i = lab.length - 2; i >= 0; i--) if (lab[i + 1].y - lab[i].y < gap) lab[i].y = lab[i + 1].y - gap;
    const lx = W - m.r + 8;
    for (const l of lab) {
      el("line", { x1: l.x + 6, x2: lx - 2, y1: Y(l.s.points[l.s.points.length - 1].y), y2: l.y, class: "leader" }, svg);
      el("text", { x: lx, y: l.y + 4, class: "dlabel" }, svg).textContent = l.s.label || l.s.name;
    }
  }
  // crosshair + tooltip
  const hit = el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
  const cross = el("line", { y1: m.t, y2: H - m.b, class: "cross", visibility: "hidden" }, svg);
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const sx = ((ev.clientX - r.left) / r.width) * W;
    const x = Math.round(x0 + ((sx - m.l) / (W - m.l - m.r)) * (x1 - x0));
    if (x < x0 || x > x1) return;
    cross.setAttribute("x1", X(x)); cross.setAttribute("x2", X(x)); cross.setAttribute("visibility", "visible");
    const rows = live.map((s) => ({ s, p: s.points.find((p) => p.x === x) })).filter((o) => o.p).sort((a, b) => a.p.y - b.p.y);
    const out = [{ head: true, text: `${x} qubits` }];
    if (!rows.length) out.push({ text: "no data" });
    for (const { s, p } of rows) out.push({ color: s.color, text: `${s.name}: ${opts.fmt(p.y)}${p.note ? " " + p.note : ""}` });
    showTip(ev, out);
  };
  hit.addEventListener("mousemove", move);
  hit.addEventListener("touchstart", (ev) => move(ev.touches[0]), { passive: true });
  hit.addEventListener("mouseleave", () => { hideTip(); cross.setAttribute("visibility", "hidden"); });
  if (opts.yLabel) box.appendChild(h("div", { class: "ylab" }, opts.yLabel));
}

function points(c, f, t, metric, onlyVerified) {
  const out = [];
  for (const r of DATA.results) {
    if (r.c !== c || r.f !== f || r.t !== t) continue;
    if (!(onlyVerified ? verified(r) : usable(r)) || r[metric] === undefined || r[metric] === null) continue;
    out.push({ x: r.q, y: r[metric], hollow: r.v === "skipped", note: r.v === "skipped" ? "(not simulated)" : "" });
  }
  return out.sort((a, b) => a.x - b.x);
}

// ---------------------------------------------------------------- overview: stats
function renderStats() {
  const main = DATA.results.filter(isMain);
  const comps = new Set(main.map((r) => r.c).filter((c) => c !== "reference"));
  const ok = main.filter(verified).length;
  const date = new Date((DATA.latest.run_id || "").slice(0, 10)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const items = [[comps.size, "compiler setups"], [SCALING.length + 4, "functions"], [TOPOS.length, "layouts"],
    [ok.toLocaleString("en-US"), "verified circuits"], [date, "latest run"]];
  const dl = $("stats");
  dl.innerHTML = "";
  for (const [v, k] of items) { const d = h("div"); d.append(h("dd", {}, String(v)), h("dt", {}, k)); dl.appendChild(d); }
}

// ---------------------------------------------------------------- overview: headline
// Largest gap between the best function-based and the best matrix compiler (fully connected),
// taken at the largest size where both have a verified circuit. The ratio itself is not shown:
// it grows exponentially with size and depends on where matrix synthesis hits the time limit.
function renderHeadline() {
  let top = null;
  for (const f of SCALING) {
    const [a, b] = SIZES[f];
    for (let q = b; q >= a; q--) {
      const bf = bestOf(FN_IDS, f, "fully", q), bm = bestOf(MX_IDS, f, "fully", q);
      if (!bf || !bm) continue;
      const r = bm.r.two / Math.max(1, bf.r.two);
      if (!top || r > top.r) top = { f, q, r, two: bf.r.two, fc: bf.c, mtwo: bm.r.two, mc: bm.c };
      break;
    }
  }
  const comps = new Set(DATA.results.filter(isMain).map((r) => r.c).filter((c) => c !== "reference"));
  const kits = new Set([...comps].map((c) => c.replace(/_(matrix|pprm|gray)$/, "")));
  $("story-now").textContent = `${comps.size} compiler setups from ${kits.size} toolkits on ${TOPOS.length} layouts, including IBM and Google devices.`;
  if (!top) { $("headline").textContent = ""; return; }
  if (!f1.picked) { f1.picked = true; f1.func = top.f; segmented("f1-func", SCALING.map((k) => [k, FNAME[k]]), () => f1.func, (k) => { f1.func = k; renderF1(); }); }
  $("headline").innerHTML = `Compilers that know the oracle is a Boolean function need far fewer two-qubit gates than generic unitary synthesis: ${FNAME[top.f]} on ${top.q} qubits takes <span class="num">${nfmt(top.two)}</span> with ${CMAP[top.fc].name} instead of <span class="num">${nfmt(top.mtwo)}</span> with ${CMAP[top.mc].name}.`;
}

// ---------------------------------------------------------------- finding 1: function vs matrix
const f1 = { func: "and" };
function bestOf(ids, f, t, q) {
  let best = null;
  for (const c of ids) { const r = get(c, f, t, q); if (verified(r) && (!best || r.two < best.r.two)) best = { c, r }; }
  return best;
}
const rowName = (c) => (c === "qiskit_mcx:1_clean_kg24" ? "Qiskit, 1 helper" : CMAP[c].name);
function renderF1() {
  const f = f1.func, [a, b] = SIZES[f];
  const fn = [], mx = [];
  for (let q = a; q <= b; q++) {
    const bf = bestOf(FN_IDS, f, "fully", q), bm = bestOf(MX_IDS, f, "fully", q);
    if (bf) fn.push({ x: q, y: bf.r.two, note: `(${CMAP[bf.c].name})`, c: bf.c });
    if (bm) mx.push({ x: q, y: bm.r.two, note: `(${CMAP[bm.c].name})`, c: bm.c });
  }
  lineChart($("f1-chart"), [
    { name: "Best function-based", label: "Function-based", color: "--s1", points: fn },
    { name: "Best matrix synthesis", label: "Matrix synthesis", color: "--s2", points: mx },
  ], { xDomain: [a, Math.max(...fn.map((p) => p.x), a + 1)], xLabel: "Qubits", yLabel: "Two-qubit gates, fully connected, log scale", fmt: nfmt, height: 260 });
  const common = mx.filter((p) => fn.some((q) => q.x === p.x)).pop();
  if (!common) { $("f1-text").textContent = ""; return; }
  const pf = fn.find((p) => p.x === common.x);
  $("f1-text").innerHTML = `${FNAME[f]} on ${common.x} qubits: <b>${nfmt(pf.y)}</b> two-qubit gates (${CMAP[pf.c].name}) vs. <b>${nfmt(common.y)}</b> (${CMAP[common.c].name}), <b>${xfmt(common.y / Math.max(1, pf.y))} more</b>. Matrix synthesis stops at ${mx[mx.length - 1].x} qubits.`;
}

// ---------------------------------------------------------------- finding 2: scoreboard
const f2 = { topo: "fully" };
function renderF2() {
  const t = f2.topo;
  // Reference rows (muted, not ranked): textbook construction, Qiskit's multi-controlled X with one
  // clean helper qubit (helper-qubit study, AND/OR only) and two matrix compilers.
  const rows = [...FN_IDS, "reference", "qiskit_mcx:1_clean_kg24", "qiskit_matrix", "cirq"];
  const ranked = (c) => FN_IDS.includes(c) || MX_IDS.includes(c);
  const best = {};
  for (const f of SCALING) {
    const vals = FN_IDS.concat(MX_IDS).map((c) => get(c, f, t, REF_SIZE[f])).filter(verified).map((r) => r.two);
    best[f] = vals.length ? Math.min(...vals) : null;
  }
  const table = h("table", { class: "heat" });
  const head = h("tr");
  head.appendChild(h("th", {}, ""));
  for (const f of SCALING) { const th = h("th", { class: "num" }); th.append(h("div", {}, FNAME[f]), h("small", {}, `${REF_SIZE[f]} q`)); head.appendChild(th); }
  table.appendChild(head);
  const wins = {};
  for (const c of rows) {
    const tr = h("tr", !FN_IDS.includes(c) ? { class: "muted" } : {});
    tr.appendChild(h("th", { scope: "row" }, rowName(c)));
    for (const f of SCALING) {
      const r = get(c, f, t, REF_SIZE[f]);
      const td = h("td", { class: "num" });
      let tipText;
      if (!r) { td.textContent = "–"; td.classList.add("na"); tipText = "not run (stopped at a smaller size or not supported)"; }
      else if (r.s === "timeout") { td.textContent = "⏱"; td.classList.add("na"); tipText = "time limit"; }
      else if (r.s === "memory") { td.textContent = "M"; td.classList.add("na"); tipText = "memory limit"; }
      else if (r.s !== "ok") { td.textContent = "!"; td.classList.add("na"); tipText = "compiler error"; }
      else if (r.v === "failed") { td.textContent = "✗"; td.classList.add("na", "bad"); tipText = `wrong circuit (${nfmt(r.two)} gates)`; }
      else {
        const ratio = best[f] ? r.two / best[f] : 1;
        td.textContent = nfmt(r.two);
        const helpers = r.h > 0 ? ` with ${r.h} helper qubit${r.h > 1 ? "s" : ""}` : "";
        if (r.v === "skipped") { td.textContent += "*"; td.classList.add("unv"); tipText = `${nfmt(r.two)} gates${helpers}, too large to simulate`; }
        else {
          // closeness to the best: 1× → step 5, ≥30× → step 0
          const step = Math.max(0, Math.min(5, Math.round(5 - (Math.log10(ratio) / Math.log10(30)) * 5)));
          td.classList.add(`h${step}`);
          if (ratio === 1 && ranked(c)) { td.classList.add("best"); (wins[f] = wins[f] || []).push({ c, h: r.h || 0 }); }
          tipText = ratio === 1 ? `${nfmt(r.two)} gates${helpers}, best`
            : ratio < 1 ? `${nfmt(r.two)} gates${helpers}, below the best ranked compiler (${nfmt(best[f])})`
            : `${nfmt(r.two)} gates${helpers}, ${xfmt(ratio)} the best`;
        }
        if (r.h > 0) td.appendChild(h("sup", { class: "hq" }, `+${r.h}`));
      }
      hoverable(td, () => [{ head: true, text: `${rowName(c)} · ${FNAME[f]} · ${REF_SIZE[f]} qubits` }, { text: tipText }]);
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
  const w = $("f2-table");
  w.innerHTML = "";
  w.appendChild(table);
  const sc = $("f2-scale");
  sc.innerHTML = "";
  sc.append(h("span", {}, "best"));
  for (let i = 5; i >= 0; i--) sc.appendChild(h("i", { class: `h${i}` }));
  sc.append(h("span", {}, "30× or more"), h("span", { class: "sp" }, "+n helper qubits · * not simulated · ✗ wrong · ⏱ time limit · – not run"));
  // group functions by their (possibly tied) winners
  const groups = new Map();
  for (const f of SCALING) {
    if (!wins[f]) continue;
    const k = wins[f].map((w) => w.c).join("|");
    if (!groups.has(k)) groups.set(k, { ws: wins[f], fs: [], hq: false });
    const g = groups.get(k);
    g.fs.push(FNAME[f]);
    g.hq = g.hq || wins[f].some((w) => w.h > 0);
  }
  const parts = [...groups.values()].sort((a, b) => b.fs.length - a.fs.length)
    .map((g) => `<b>${listJoin(g.ws.map((w) => CMAP[w.c].name))}</b>${g.ws.length > 1 ? " (tie)" : ""} for ${listJoin(g.fs)}${g.hq ? " (using helper qubits)" : ""}`);
  let txt = parts.length ? `Fewest two-qubit gates: ${parts.join("; ")}.` : "";
  const mcx = get("qiskit_mcx:1_clean_kg24", "and", t, REF_SIZE.and), wa = wins.and && wins.and[0];
  if (wa && wa.h > 0 && verified(mcx)) {
    const ra = get(wa.c, "and", t, REF_SIZE.and);
    txt += ` With helper qubits allowed for all, Qiskit's multi-controlled X needs ${nfmt(mcx.two)} for AND with one helper (${CMAP[wa.c].name}: ${nfmt(ra.two)} with ${ra.h}).`;
  }
  $("f2-text").innerHTML = txt;
}

// ---------------------------------------------------------------- finding 3: layout overhead
const F3_TOPOS = [["line", "--s1"], ["heavy_hex", "--s2"], ["sycamore", "--s3"]];
function overhead(c, t) {
  const xs = [];
  for (const r of DATA.results) {
    if (r.c !== c || r.t !== t || !isMain(r) || !verified(r) || r.q < 4) continue;
    const b = get(c, r.f, "fully", r.q);
    if (verified(b) && b.two > 0) xs.push(r.two / b.two);
  }
  return xs.length >= 8 ? median(xs) : null;
}
function renderF3() {
  staticLegend("f3-legend", F3_TOPOS.map(([t, col]) => ({ name: TNAME[t], color: col, shape: "dot" })));
  const ids = [...FN_IDS, "qiskit_matrix", "cirq"];
  const rows = ids.map((c) => ({ c, v: F3_TOPOS.map(([t]) => overhead(c, t)) })).filter((r) => r.v.some((x) => x));
  rows.sort((a, b) => (a.v[1] ?? 9) - (b.v[1] ?? 9));
  const cont = $("f3-chart");
  cont.innerHTML = "";
  const W = Math.max(280, cont.clientWidth || 500), rowH = 30, m = { l: 110, r: 16, t: 6, b: 34 };
  const H = m.t + m.b + rows.length * rowH;
  const max = Math.ceil(Math.max(...rows.flatMap((r) => r.v.filter(Boolean))) + 0.2);
  const X = (v) => m.l + ((v - 1) / (max - 1)) * (W - m.l - m.r);
  const svg = el("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Two-qubit gate overhead per layout" }, cont);
  for (let v = 1; v <= max; v += max > 5 || W < 520 ? 1 : 0.5) {
    el("line", { x1: X(v), x2: X(v), y1: m.t, y2: H - m.b, class: v === 1 ? "axisline" : "gridline" }, svg);
    el("text", { x: X(v), y: H - m.b + 16, "text-anchor": "middle" }, svg).textContent = `${v}×`;
  }
  el("text", { x: (m.l + W - m.r) / 2, y: H - 3, "text-anchor": "middle", class: "axt" }, svg).textContent = "Two-qubit gates relative to fully connected (median)";
  rows.forEach((r, i) => {
    const y = m.t + rowH * i + rowH / 2;
    el("text", { x: m.l - 10, y: y + 4, "text-anchor": "end", class: "rowlab" }, svg).textContent = CMAP[r.c].name;
    const vs = r.v.filter(Boolean);
    el("line", { x1: X(Math.min(...vs)), x2: X(Math.max(...vs)), y1: y, y2: y, class: "range" }, svg);
    r.v.forEach((v, j) => {
      if (!v) return;
      const c = el("circle", { cx: X(v), cy: y, r: 5.5, fill: css(F3_TOPOS[j][1]), stroke: css("--surface"), "stroke-width": 2 }, svg);
      hoverable(c, () => [{ head: true, text: CMAP[r.c].name }, ...F3_TOPOS.map(([t, col], k) => ({ color: col, text: `${TNAME[t]}: ${r.v[k] ? xfmt(r.v[k]) : "–"}` }))]);
    });
  });
  const hh = rows.filter((r) => r.v[1]).map((r) => ({ c: r.c, v: r.v[1] }));
  if (hh.length) {
    const lo = hh[0], hi = hh[hh.length - 1];
    $("f3-text").innerHTML = `On IBM heavy-hex: from <b>${xfmt(lo.v)}</b> (${CMAP[lo.c].name}) to <b>${xfmt(hi.v)}</b> (${CMAP[hi.c].name}) the two-qubit gates of the fully connected version.`;
  }
}

// ---------------------------------------------------------------- finding 4: success probability
const f4 = { func: "random", size: 6, plat: "ibm" };
function barList(container, rows, opts) {
  container.innerHTML = "";
  const list = h("div", { class: "bars" });
  const max = opts.max ?? Math.max(...rows.map((r) => r.v || 0), 1e-9);
  for (const r of rows) {
    const row = h("div", { class: "brow" + (r.na ? " na" : "") });
    const bar = h("div", { class: "btrack" });
    if (!r.na) { const f = h("div", { class: "bfill" }); f.style.width = `${Math.max(0.6, (100 * r.v) / max)}%`; if (r.color) f.style.background = css(r.color); bar.appendChild(f); }
    row.append(h("span", { class: "blab" }, r.name), bar, h("span", { class: "bval" }, r.na ? r.na : opts.fmt(r.v)));
    if (r.tip) hoverable(row, () => r.tip);
    list.appendChild(row);
  }
  container.appendChild(list);
}
function renderF4() {
  const [plat, topo] = PLATFORMS.find((p) => p[0] === f4.plat);
  const sizes = [];
  for (let q = SIZES[f4.func][0]; q <= SIZES[f4.func][1]; q++) sizes.push([q, String(q)]);
  if (!sizes.some(([q]) => q === f4.size)) f4.size = sizes[Math.min(3, sizes.length - 1)][0];
  selectBox("f4-size", sizes, f4.size, (v) => { f4.size = +v; renderF4(); });
  const rows = [];
  for (const c of [...FN_IDS, ...MX_IDS]) {
    const r = get(c, f4.func, topo, f4.size);
    if (!r) continue;
    const tipRows = [{ head: true, text: CMAP[c].name }];
    if (verified(r)) {
      tipRows.push({ text: `${nfmt(r.two)} two-qubit, ${nfmt(r.one ?? 0)} single-qubit gates` });
      rows.push({ name: CMAP[c].name, v: r.esp || 0, tip: tipRows });
    } else {
      const why = r.s === "timeout" ? "time limit" : r.s === "memory" ? "memory limit" : r.s !== "ok" ? (/has only \d+ qubits/.test(r.err || "") ? "device too small" : "error") : r.v === "failed" ? "wrong circuit" : "not simulated";
      rows.push({ name: CMAP[c].name, v: -1, na: why });
    }
  }
  rows.sort((a, b) => b.v - a.v);
  barList($("f4-chart"), rows, { fmt: pfmt, max: 1 });
  const ok = rows.filter((r) => !r.na);
  if (ok.length > 1) {
    const good = ok.filter((r) => r.v >= 0.5).length;
    $("f4-text").innerHTML = `${FNAME[f4.func]}, ${f4.size} qubits on ${DATA.noise[plat].name.split(" (")[0]}: best <b>${pfmt(ok[0].v)}</b> (${ok[0].name}), worst <b>${pfmt(ok[ok.length - 1].v)}</b> (${ok[ok.length - 1].name}). ${good} of ${ok.length} compilers reach 50 %.`;
  } else $("f4-text").textContent = "";
}

// ---------------------------------------------------------------- finding 5: helper qubits
const ANC = [
  ["noaux_v24", "No helper", "0"], ["1_clean_b95", "1 clean (B95)", "1"], ["1_clean_kg24", "1 clean (KG24)", "1"],
  ["2_clean_kg24", "2 clean (KG24)", "2"], ["n_clean_m15", "k−2 clean (V-chain)", "k−2"],
  ["1_dirty_kg24", "1 dirty (KG24)", "1"], ["n_dirty_i15", "k−2 dirty (I15)", "k−2"],
];
function renderF5() {
  let q = 16;
  while (q > 4 && !ANC.every(([id]) => verified(get(`qiskit_mcx:${id}`, "and", "fully", q)))) q--;
  const rows = ANC.map(([id, name]) => { const r = get(`qiskit_mcx:${id}`, "and", "fully", q); return { name, v: r ? r.two : 0, id }; });
  barList($("f5-chart"), rows, { fmt: nfmt });
  const no = rows[0].v, clean = rows.find((r) => r.id === "1_clean_kg24").v, dirty = rows.find((r) => r.id === "1_dirty_kg24").v;
  $("f5-text").innerHTML = `AND on ${q} qubits (fully connected): <b>${nfmt(no)}</b> two-qubit gates without a helper, <b>${nfmt(clean)}</b> with one clean helper (${xfmt(no / clean)} fewer), <b>${nfmt(dirty)}</b> with one dirty helper.`;
}

// ---------------------------------------------------------------- finding 6: 2022 vs now
function renderF6() {
  const pairs = [["qiskit", "qiskit", "Qiskit"], ["tket", "tket", "tket"], ["pyquil", "quilc", "quilc"]];
  const rows = [];
  for (const [old, now, name] of pairs) for (const f of ["and", "or", "xor"]) {
    const olds = DATA.thesis_2022.filter((r) => r.compiler === old && r.function === f && r.topology === "fully");
    let pick = null;
    for (const o of olds) {
      const r = get(now, f, "fully", o.n_qubits);
      if (verified(r) && (!pick || o.n_qubits > pick.q)) pick = { q: o.n_qubits, a: o.two_qubit + (o.xy || 0), b: r.two };
    }
    if (pick) rows.push({ name, f, ...pick, r: pick.b / Math.max(1, pick.a) });
  }
  rows.sort((a, b) => Math.abs(Math.log(b.r)) - Math.abs(Math.log(a.r)));
  const t = h("table", { class: "slope" });
  const head = h("tr");
  ["", "Qubits", "2022", "Now", "Change"].forEach((x, i) => head.appendChild(h("th", { class: i ? "num" : "" }, x)));
  t.appendChild(head);
  for (const r of rows.slice(0, 6)) {
    const tr = h("tr");
    const better = r.r < 1;
    tr.append(h("td", {}, `${r.name} ${FNAME[r.f]}`), h("td", { class: "num" }, String(r.q)), h("td", { class: "num" }, nfmt(r.a)), h("td", { class: "num" }, nfmt(r.b)));
    const ch = h("td", { class: `num chg ${better ? "up" : r.r > 1 ? "down" : ""}` }, r.r === 1 ? "same" : better ? `↓ ${xfmt(1 / r.r)} fewer` : `↑ ${xfmt(r.r)} more`);
    tr.appendChild(ch);
    t.appendChild(tr);
  }
  $("f6-table").innerHTML = "";
  $("f6-table").appendChild(t);
  const imp = rows.filter((r) => r.r < 1).sort((a, b) => a.r - b.r)[0];
  const reg = rows.filter((r) => r.r > 1).sort((a, b) => b.r - a.r)[0];
  const bits = [];
  if (imp) bits.push(`${imp.name} ${FNAME[imp.f]} on ${imp.q} qubits went from <b>${nfmt(imp.a)}</b> to <b>${nfmt(imp.b)}</b> two-qubit gates`);
  if (reg) bits.push(`${reg.name} ${FNAME[reg.f]} from <b>${nfmt(reg.a)}</b> to <b>${nfmt(reg.b)}</b>`);
  $("f6-text").innerHTML = bits.length ? bits.join("; ") + "." : "";
}

// ---------------------------------------------------------------- results explorer
const ex = { func: "and", topo: "fully", metric: "two", family: "function", off: new Set() };
function renderExplorer() {
  const M = METRICS[ex.metric];
  const ids = FAMILIES[ex.family].ids;
  const lg = $("ex-legend");
  lg.innerHTML = "";
  for (const id of ids) {
    const c = CMAP[id];
    const b = h("button", { type: "button", class: "chip", "aria-pressed": String(!ex.off.has(id)) });
    b.append(swatch(c.color, c.dash), document.createTextNode(c.name));
    b.addEventListener("click", () => { ex.off.has(id) ? ex.off.delete(id) : ex.off.add(id); renderExplorer(); });
    lg.appendChild(b);
  }
  const series = ids.filter((id) => !ex.off.has(id)).map((id) => ({ ...CMAP[id], points: points(id, ex.func, ex.topo, ex.metric) }));
  lineChart($("ex-chart"), series, { xDomain: SIZES[ex.func], xLabel: "Qubits", yLabel: `${M.name}, ${TNAME[ex.topo]}`, fmt: M.fmt,
    linear: ex.metric === "esp", yMax: ex.metric === "esp" ? 1 : undefined, height: 400 });
  renderExTable();
}
function cellText(r, metric, fmt) {
  if (!r) return ["", ""];
  if (r.s === "timeout") return ["⏱", "na"];
  if (r.s === "memory") return ["M", "na"];
  if (r.s !== "ok") return ["!", "na"];
  if (r.v === "failed") return [`✗`, "bad"];
  const v = r[metric];
  if (v === undefined || v === null) return ["–", "na"];
  return [`${fmt(v)}${r.v === "skipped" ? "*" : ""}`, ""];
}
function renderExTable() {
  const M = METRICS[ex.metric];
  const [a, b] = SIZES[ex.func];
  const t = h("table");
  const head = h("tr");
  head.appendChild(h("th", {}, "Compiler"));
  for (let q = a; q <= b; q++) head.appendChild(h("th", { class: "num" }, String(q)));
  t.appendChild(head);
  for (const fam of Object.values(FAMILIES)) {
    const g = h("tr", { class: "grp" });
    g.appendChild(h("td", { colspan: b - a + 2 }, fam.name));
    t.appendChild(g);
    for (const id of fam.ids) {
      if (!DATA.results.some((r) => r.c === id && r.f === ex.func && r.t === ex.topo)) continue;
      const tr = h("tr");
      tr.appendChild(h("td", {}, CMAP[id].name));
      for (let q = a; q <= b; q++) {
        const [txt, cls] = cellText(get(id, ex.func, ex.topo, q), ex.metric, M.fmt);
        tr.appendChild(h("td", { class: `num ${cls}` }, txt));
      }
      t.appendChild(tr);
    }
  }
  $("ex-table").innerHTML = "";
  $("ex-table").appendChild(t);
  $("ex-table").appendChild(h("p", { class: "note" }, `${M.name}, ${FNAME[ex.func]}, ${TNAME[ex.topo]}. Columns: qubits. ⏱ time limit · M memory · ! error · ✗ wrong · * not simulated`));
}

// ---------------------------------------------------------------- reliability
const OUTCOMES = [
  ["verified", "Verified", "--good"], ["skipped", "Not simulated (too large)", "--neutral"], ["failed", "Wrong circuit", "--critical"],
  ["timeout", "Time limit", "--warning"], ["memory", "Memory limit", "--serious"], ["error", "Error", "--ink-3"],
];
function outcome(r) {
  if (r.s === "timeout") return "timeout";
  if (r.s === "memory") return "memory";
  if (r.s !== "ok") return "error";
  if (r.v === "failed") return "failed";
  if (r.v === "skipped" || !r.v) return "skipped";
  return "verified";
}
function renderReliability() {
  staticLegend("rel-legend", OUTCOMES.map(([, n, c]) => ({ name: n, color: c, shape: "dot" })));
  const t = h("table", { class: "rel" });
  const head = h("tr");
  ["Compiler", "", "Jobs", "Verified", "Wrong", "Limits", "Errors"].forEach((x, i) => head.appendChild(h("th", { class: i > 1 ? "num" : "" }, x)));
  t.appendChild(head);
  const main = DATA.results.filter(isMain);
  for (const fam of Object.values(FAMILIES)) {
    const g = h("tr", { class: "grp" });
    g.appendChild(h("td", { colspan: 7 }, fam.name));
    t.appendChild(g);
    for (const id of fam.ids) {
      const rs = main.filter((r) => r.c === id);
      if (!rs.length) continue;
      const n = Object.fromEntries(OUTCOMES.map(([k]) => [k, 0]));
      for (const r of rs) n[outcome(r)]++;
      const tr = h("tr");
      tr.appendChild(h("td", {}, CMAP[id].name));
      const td = h("td", { class: "stackcell" });
      const bar = h("div", { class: "stack" });
      for (const [k, name, col] of OUTCOMES) {
        if (!n[k]) continue;
        const s = h("span");
        s.style.width = `${(100 * n[k]) / rs.length}%`;
        s.style.background = css(col);
        hoverable(s, () => [{ head: true, text: CMAP[id].name }, { color: col, text: `${name}: ${n[k]} of ${rs.length}` }]);
        bar.appendChild(s);
      }
      td.appendChild(bar);
      tr.appendChild(td);
      tr.append(h("td", { class: "num" }, String(rs.length)), h("td", { class: "num" }, `${Math.round((100 * n.verified) / rs.length)} %`),
        h("td", { class: `num ${n.failed ? "bad" : "na"}` }, String(n.failed)), h("td", { class: "num" }, String(n.timeout + n.memory)),
        h("td", { class: "num" }, String(n.error)));
      t.appendChild(tr);
    }
  }
  $("rel-table").innerHTML = "";
  $("rel-table").appendChild(t);
}

const cov = { topo: "fully" };
function coverage(c, f, t) {
  const [a, b] = SIZES[f];
  const rows = DATA.results.filter((r) => r.c === c && r.f === f && r.t === t && isMain(r)).sort((x, y) => x.q - y.q);
  if (!rows.length) return null;
  let best = null, why = "", n = 0;
  for (const r of rows) {
    if (verified(r)) { best = r.q; n++; continue; }
    if (r.s === "ok" && r.v === "skipped") { n++; why = why || `${r.q}*`; continue; }
    why = why || (r.s === "timeout" ? `⏱${r.q}` : r.s === "memory" ? `M${r.q}` : r.s !== "ok" ? `!${r.q}` : `✗${r.q}`);
  }
  return { best, why, frac: n / (b - a + 1) };
}
function renderCoverage() {
  const t = h("table", { class: "heat" });
  const head = h("tr");
  head.appendChild(h("th", {}, ""));
  for (const f of SCALING) head.appendChild(h("th", { class: "num" }, FNAME[f]));
  t.appendChild(head);
  for (const id of [...FAMILIES.function.ids, ...FAMILIES.matrix.ids]) {
    const tr = h("tr");
    tr.appendChild(h("th", { scope: "row" }, CMAP[id].name));
    for (const f of SCALING) {
      const cv = coverage(id, f, cov.topo);
      const td = h("td", { class: "num" });
      if (!cv) { td.textContent = "∅"; td.classList.add("na"); }
      else {
        td.textContent = cv.best ? String(cv.best) : "–";
        if (cv.why) td.appendChild(h("small", {}, ` ${cv.why}`));
        td.classList.add(`h${Math.round(cv.frac * 4)}`);
      }
      tr.appendChild(td);
    }
    t.appendChild(tr);
  }
  $("cov-table").innerHTML = "";
  $("cov-table").appendChild(t);
}

// ---------------------------------------------------------------- studies
const lvl = { func: "and", topo: "fully" };
function renderLevels() {
  const grid = $("lvl-charts");
  grid.innerHTML = "";
  const groups = [
    ["Qiskit", [["qiskit:o0", "level 0"], ["qiskit:o1", "level 1"], ["qiskit:o2", "level 2"], ["qiskit", "level 3"]]],
    ["tket", [["tket:o0", "level 0"], ["tket:o1", "level 1"], ["tket", "level 2"]]],
    ["MQT", [["mqt", "line-aware"], ["mqt:cost", "cost-aware"]]],
  ];
  for (const [name, items] of groups) {
    const div = h("div");
    grid.appendChild(div);
    const series = items.map(([id, label], i) => ({ name: label, color: `--s${[1, 2, 3, 7][i]}`, width: 2 + 2 * (items.length - 1 - i), small: true, points: points(id, lvl.func, lvl.topo, "two") }));
    lineChart(div, series, { title: name, xDomain: SIZES[lvl.func], xLabel: "Qubits", yLabel: "Two-qubit gates", fmt: nfmt, labels: false, height: 230 });
    const lg = h("div", { class: "legend static" });
    for (const s of series) { const l = h("span", { class: "li" }); l.append(swatch(s.color), document.createTextNode(s.name)); lg.appendChild(l); }
    div.appendChild(lg);
  }
}
const anc = { func: "and", topo: "fully", metric: "two" };
function renderAncilla() {
  const series = ANC.map(([id, name], i) => ({ name, color: `--s${i + 1}`, points: points(`qiskit_mcx:${id}`, anc.func, anc.topo, anc.metric) }));
  staticLegend("anc-legend", series);
  const M = { two: METRICS.two, d: METRICS.d, u: { name: "Qubits used", fmt: nfmt } }[anc.metric];
  lineChart($("anc-chart"), series, { xDomain: [4, 16], xLabel: "Logical qubits", yLabel: M.name, fmt: M.fmt, height: 340, labels: false });
}
const old = { func: "and", topo: "fully" };
function renderOld() {
  const pairs = [
    { name: "Qiskit 2022", old: "qiskit", color: "--s1", dash: "5 4" }, { name: "Qiskit now", now: "qiskit", color: "--s1" },
    { name: "tket 2022", old: "tket", color: "--s2", dash: "5 4" }, { name: "tket now", now: "tket", color: "--s2" },
    { name: "pyQuil 2022", old: "pyquil", color: "--s3", dash: "5 4" }, { name: "quilc now", now: "quilc", color: "--s3" },
  ];
  const series = pairs.map((p) => ({
    name: p.name, color: p.color, dash: p.dash,
    points: (p.old
      ? DATA.thesis_2022.filter((r) => r.compiler === p.old && r.function === old.func && r.topology === old.topo).map((r) => ({ x: r.n_qubits, y: r.two_qubit + (r.xy || 0) }))
      : points(p.now, old.func, old.topo, "two", true)).sort((a, b) => a.x - b.x),
  }));
  staticLegend("old-legend", series);
  const xmax = Math.max(10, ...series.flatMap((s) => s.points.map((p) => p.x)));
  lineChart($("old-chart"), series, { xDomain: [3, xmax], xLabel: "Qubits", yLabel: "Two-qubit gates", fmt: nfmt, height: 340, labels: false });
}

// ---------------------------------------------------------------- method
function renderMethod() {
  const tb = $("func-table");
  tb.innerHTML = "";
  for (const [id, name, def] of FUNCS) {
    const [a, b] = SIZES[id];
    const tr = h("tr");
    tr.append(h("td", {}, name), h("td", {}, def), h("td", { class: "num" }, a === b ? String(a) : `${a}–${b}`));
    tb.appendChild(tr);
  }
  for (const [k, v] of Object.entries(DATA.latest.versions || {})) document.querySelectorAll(`[data-version="${k}"]`).forEach((e) => { e.textContent = v; });
  const to = DATA.results.find((r) => r.s === "timeout" && r.c !== "bqskit");
  if (to && to.to) $("timeout-note").textContent = `${to.to} s`;
  // layouts
  const row = $("topo-row");
  row.innerHTML = "";
  const graphs = [
    ["Fully connected", circlePos(6), allPairs(6)],
    ["Line", [...Array(6).keys()].map((i) => [i, 0]), [...Array(5).keys()].map((i) => [i, i + 1])],
    ["Ring", circlePos(6), [...Array(6).keys()].map((i) => [i, (i + 1) % 6])],
    ["Square grid", [...Array(9).keys()].map((i) => [i % 3, Math.floor(i / 3)]),
      [...Array(9).keys()].flatMap((i) => [i % 3 < 2 ? [i, i + 1] : null, i < 6 ? [i, i + 3] : null]).filter(Boolean)],
    ["IBM heavy-hex (57)", LAYOUTS.heavy_hex.pos, LAYOUTS.heavy_hex.edges],
    ["Google Sycamore (54)", LAYOUTS.sycamore.pos, LAYOUTS.sycamore.edges],
  ];
  for (const [name, pos, edges] of graphs) {
    const fig = h("figure");
    const svg = el("svg", { viewBox: "0 0 160 110", "aria-hidden": "true" }, fig);
    const xs = pos.map((p) => p[0]), ys = pos.map((p) => p[1]);
    const [ax, bx, ay, by] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const sc = Math.min(140 / (bx - ax || 1), 90 / (by - ay || 1));
    const P = pos.map(([x, y]) => [80 + (x - (ax + bx) / 2) * sc, 55 + (y - (ay + by) / 2) * sc]);
    const r = pos.length > 20 ? 2.4 : 6;
    for (const [a, b] of edges) el("line", { x1: P[a][0], y1: P[a][1], x2: P[b][0], y2: P[b][1] }, svg);
    for (const [x, y] of P) el("circle", { cx: x, cy: y, r }, svg);
    fig.appendChild(h("figcaption", {}, name));
    row.appendChild(fig);
  }
  // noise
  const t = h("table");
  const head = h("tr");
  ["Device", "Layout", "1-qubit error", "2-qubit error"].forEach((x, i) => head.appendChild(h("th", { class: i > 1 ? "num" : "" }, x)));
  t.appendChild(head);
  for (const [k, topo] of PLATFORMS) {
    const n = DATA.noise[k];
    const tr = h("tr", { title: n.source });
    tr.append(h("td", {}, n.name.split(" (")[0]), h("td", {}, TNAME[topo]), h("td", { class: "num" }, n.e1.toExponential(1)), h("td", { class: "num" }, n.e2.toExponential(1)));
    t.appendChild(tr);
  }
  $("noise-table").innerHTML = "";
  $("noise-table").appendChild(t);
  // runs
  const rt = h("table");
  const rh = h("tr");
  ["Run", "Jobs", "Qiskit", "tket", "Cirq", "quilc", "Qrisp", "MQT"].forEach((x, i) => rh.appendChild(h("th", { class: i === 1 ? "num" : "" }, x)));
  rt.appendChild(rh);
  for (const r of [...DATA.runs].reverse()) {
    const v = r.versions || {};
    const tr = h("tr");
    tr.append(h("td", {}, r.run_id), h("td", { class: "num" }, r.jobs ? r.jobs.toLocaleString("en-US") : "–"),
      ...["qiskit", "pytket", "cirq-core", "quilc", "qrisp", "mqt-qmap"].map((k) => h("td", {}, v[k] || "–")));
    rt.appendChild(tr);
  }
  $("runs-table").innerHTML = "";
  $("runs-table").appendChild(rt);
}
function circlePos(n) { return [...Array(n).keys()].map((i) => [Math.sin((2 * Math.PI * i) / n), -Math.cos((2 * Math.PI * i) / n)]); }
function allPairs(n) { const e = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) e.push([i, j]); return e; }

// ---------------------------------------------------------------- pages
const PAGES = {
  overview: () => { renderStats(); renderHeadline(); renderF1(); renderF2(); renderF3(); renderF4(); renderF5(); renderF6(); },
  results: renderExplorer,
  reliability: () => { renderReliability(); renderCoverage(); },
  studies: () => { renderLevels(); renderAncilla(); renderOld(); },
  method: renderMethod,
};
let current = null;
function show(page) {
  if (!PAGES[page]) page = "overview";
  current = page;
  document.querySelectorAll(".page").forEach((p) => { p.hidden = p.dataset.page !== page; });
  document.querySelectorAll("[data-tab]").forEach((a) => a.setAttribute("aria-selected", String(a.dataset.tab === page)));
  hideTip();
  PAGES[page]();
}
function route() { show(location.hash.slice(1)); window.scrollTo(0, 0); }

function wireControls() {
  const sc = SCALING.map((f) => [f, FNAME[f]]);
  segmented("f1-func", sc, () => f1.func, (k) => { f1.func = k; renderF1(); });
  segmented("f2-topo", TOPOS.map((t) => [t.id, t.short]), () => f2.topo, (k) => { f2.topo = k; renderF2(); });
  selectBox("f4-func", sc, f4.func, (v) => { f4.func = v; renderF4(); });
  selectBox("f4-plat", PLATFORMS.map(([k]) => [k, DATA.noise[k].name.split(" (")[0]]), f4.plat, (v) => { f4.plat = v; renderF4(); });
  selectBox("ex-func", FUNCS.map(([k, n]) => [k, n]), ex.func, (v) => { ex.func = v; renderExplorer(); });
  selectBox("ex-topo", TOPOS.map((t) => [t.id, t.name]), ex.topo, (v) => { ex.topo = v; renderExplorer(); });
  selectBox("ex-metric", Object.entries(METRICS).map(([k, v]) => [k, v.name]), ex.metric, (v) => { ex.metric = v; renderExplorer(); });
  segmented("ex-family", Object.entries(FAMILIES).map(([k, v]) => [k, v.name]), () => ex.family, (k) => { ex.family = k; renderExplorer(); });
  segmented("cov-topo", TOPOS.map((t) => [t.id, t.short]), () => cov.topo, (k) => { cov.topo = k; renderCoverage(); });
  const lf = [["and", "AND"], ["or", "OR"], ["xor", "XOR"], ["majority", "Majority"], ["adder", "Adder"]];
  const st = [["fully", "Full"], ["heavy_hex", "Heavy-hex"]];
  segmented("lvl-func", lf, () => lvl.func, (k) => { lvl.func = k; renderLevels(); });
  segmented("lvl-topo", st, () => lvl.topo, (k) => { lvl.topo = k; renderLevels(); });
  segmented("anc-func", [["and", "AND"], ["or", "OR"]], () => anc.func, (k) => { anc.func = k; renderAncilla(); });
  segmented("anc-topo", st, () => anc.topo, (k) => { anc.topo = k; renderAncilla(); });
  segmented("anc-metric", [["two", "Two-qubit gates"], ["d", "Depth"], ["u", "Qubits used"]], () => anc.metric, (k) => { anc.metric = k; renderAncilla(); });
  segmented("old-func", [["and", "AND"], ["or", "OR"], ["xor", "XOR"]], () => old.func, (k) => { old.func = k; renderOld(); });
  segmented("old-topo", TOPOS.slice(0, 4).map((t) => [t.id, t.short]), () => old.topo, (k) => { old.topo = k; renderOld(); });
}

async function init() {
  [DATA, LAYOUTS] = await Promise.all([fetch("data/results.json").then((r) => r.json()), fetch("data/layouts.json").then((r) => r.json())]);
  for (const r of DATA.results) IDX.set(key(r.c, r.f, r.t, r.q), r);
  wireControls();
  window.addEventListener("hashchange", route);
  show(location.hash.slice(1));
  let lastW = window.innerWidth, timer;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(timer);
    timer = setTimeout(() => PAGES[current](), 150);
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => PAGES[current]());
  $("theme").addEventListener("click", () => {
    const dark = css("--surface") === "#191919";
    document.documentElement.setAttribute("data-theme", dark ? "light" : "dark");
    try { localStorage.setItem("qbc-theme", dark ? "light" : "dark"); } catch (e) { /* ignore */ }
    PAGES[current]();
  });
}
try { const t = localStorage.getItem("qbc-theme"); if (t) document.documentElement.setAttribute("data-theme", t); } catch (e) { /* ignore */ }
init();
