/* Feeling the Heat: scroll story over a 3D map of the 32 press areas.
   Data: window.STORY_DATA, written by notebooks/07_visuals.ipynb. */
(function () {
  "use strict";
  const D = window.STORY_DATA;
  const R = D.results;
  const AREAS = D.areas.features;
  const P = AREAS.map(f => f.properties);
  const byName = Object.fromEntries(P.map(p => [p.press_area, p]));

  /* ---------- Theme ---------- */
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const css = n => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(n).trim();
  const hex = h => { h = h.replace("#", ""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const C = {
    planned: hex(css("--dc-planned")), existing: hex(css("--dc-existing")), none: hex(css("--dc-none")),
    insufficient: hex(css("--insufficient")), text: hex(css("--text-primary")), surface: hex(css("--surface-1")),
  };
  const NEUTRAL = dark ? [70, 70, 70] : [226, 224, 218];
  // Sequential (one hue, orange), light -> dark: heat
  const HEAT = (dark ? ["#4a2a1a", "#7a3a18", "#b04e1c", "#e76624", "#f39a64", "#fbd0b0"]
                     : ["#fde7d9", "#f9c3a0", "#f59a65", "#e8702f", "#c4521a", "#8f3a10"]).map(hex);
  // Diverging blue <-> red, neutral grey midpoint: regional excess
  const DIV = (dark ? ["#1b64be", "#519ced", "#383838", "#eb6263", "#c8383a"]
                    : ["#1757ac", "#6aabf1", "#efefef", "#f08a8a", "#b52a2b"]).map(hex);
  const F = D.findings;
  const STORY = dark ? hex("#9887ef") : hex("#6a4ce2"); // papers that ran the syndicated story
  const storyAreas = new Set(F.story.press_areas);
  const DC_LABEL = { planned: "Planned data center", existing: "Existing only", none: "No mapped data center" };

  const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  function ramp(stops, t) {
    t = Math.max(0, Math.min(1, t));
    const x = t * (stops.length - 1), i = Math.min(Math.floor(x), stops.length - 2);
    return lerp(stops[i], stops[i + 1], x - i);
  }
  const rampCss = stops => `linear-gradient(90deg, ${stops.map(c => `rgb(${c})`).join(",")})`;

  /* ---------- Scales ---------- */
  const HEAT_MAX = Math.ceil(Math.max(...P.map(p => Math.max(p.heat_or_days_2025, p.heat_or_days_2026))) / 5) * 5;
  const CHANGE_MAX = Math.ceil(Math.max(...P.map(p => p.heat_or_days_change)) / 5) * 5;
  const EXCESS_MAX = 5; // pp, symmetric; values beyond are clamped in colour only
  const M_PER_DAY = 4200; // extrusion: metres per alert day

  /* ---------- Formatting ---------- */
  const f1 = v => (v == null ? "–" : v.toFixed(1));
  const f0 = v => (v == null ? "–" : Math.round(v).toString());
  const sgn = (v, d = 1) => (v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d));
  const pct = v => (v == null ? "–" : (v * 100).toFixed(1) + "%");
  const pp = v => (v == null ? "–" : sgn(v * 100, 1) + " pp");
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const plural = (n, w, ws) => `${n} ${n === 1 ? w : (ws || w + "s")}`;

  /* ---------- State ---------- */
  const state = { mode: "outline", hl: null };

  /* ---------- Colour and height per mode ---------- */
  function fill(p) {
    const m = state.mode;
    let c, a = 235;
    if (m === "heat2025") c = ramp(HEAT, p.heat_or_days_2025 / HEAT_MAX);
    else if (m === "heat2026") c = ramp(HEAT, p.heat_or_days_2026 / HEAT_MAX);
    else if (m === "heatchange") c = p.heat_or_days_change < 0 ? DIV[1] : ramp(HEAT, p.heat_or_days_change / CHANGE_MAX);
    else if (m === "datacenters") { c = C[p.dc_status]; a = 95; }
    else if (m === "findings") {
      if (storyAreas.has(p.press_area)) { c = STORY; a = 215; }
      else if (p.in_sample) { c = NEUTRAL; a = 190; }
      else { c = C.insufficient; a = 110; }
    }
    else if (m === "excess") {
      if (!p.in_sample) { c = C.insufficient; a = 150; }
      else c = ramp(DIV, 0.5 + (p.d_share_excess * 100) / (2 * EXCESS_MAX));
    } else { c = NEUTRAL; a = 170; }
    if (state.hl && state.hl !== p.press_area) a = Math.round(a * 0.3);
    return [...c, a];
  }
  function height(p) {
    switch (state.mode) {
      case "heat2025": return p.heat_or_days_2025 * M_PER_DAY;
      case "heat2026": return p.heat_or_days_2026 * M_PER_DAY;
      case "heatchange": return Math.max(p.heat_or_days_change, 0) * M_PER_DAY;
      case "excess": return p.in_sample ? Math.max(p.heat_or_days_change, 0) * M_PER_DAY : 0;
      default: return 0;
    }
  }
  const flat = () => ["outline", "national", "datacenters", "findings"].includes(state.mode);

  /* ---------- Callout labels per mode ---------- */
  function callouts() {
    const pick = (arr, key, n, desc = true) =>
      [...arr].sort((a, b) => (desc ? b[key] - a[key] : a[key] - b[key])).slice(0, n);
    const m = state.mode;
    let list = [];
    if (m === "heat2025") list = pick(P, "heat_or_days_2025", 2);
    else if (m === "heat2026") list = pick(P, "heat_or_days_2026", 2);
    else if (m === "heatchange") list = [...pick(P, "heat_or_days_change", 2), ...pick(P, "heat_or_days_change", 1, false)];
    else if (m === "findings") {
      const st = AREAS.filter(f => storyAreas.has(f.properties.press_area)).map(f => f.properties.label);
      // Above the northernmost purple area, where the map is empty
      const top = Math.max(...st.map(l => l[1])), lon = st.reduce((a, l) => a + l[0], 0) / st.length;
      return [{ text: `Same Meta story in ${F.story.n_papers} papers`, pos: [lon, top + 0.9, 2000] },
              ...F.projects.map(d => ({ text: d.label, pos: [d.lon, d.lat, 34000] }))];
    }
    else if (m === "excess") {
      const s = P.filter(p => p.in_sample);
      list = [...pick(s, "d_share_excess", 2), ...pick(s, "d_share_excess", 2, false)];
    }
    const txt = p => {
      if (m === "heat2025") return `${p.press_area}: ${f1(p.heat_or_days_2025)} days`;
      if (m === "heat2026") return `${p.press_area}: ${f1(p.heat_or_days_2026)} days`;
      if (m === "heatchange") return `${p.press_area}: ${sgn(p.heat_or_days_change)} days`;
      return `${p.press_area}: ${pp(p.d_share_excess)}`;
    };
    return list.map(p => ({ p, text: txt(p), pos: [...p.label, height(p) + 6000] }));
  }

  /* ---------- Deck ---------- */
  const deckLib = window.deck;
  let deckgl = null;

  function layers() {
    const key = state.mode + "|" + state.hl;
    const L = [
      new deckLib.GeoJsonLayer({
        id: "areas", data: D.areas, extruded: true, wireframe: true, pickable: true,
        getFillColor: f => fill(f.properties), getElevation: f => height(f.properties),
        getLineColor: dark ? [25, 25, 25, 160] : [255, 255, 255, 200],
        material: { ambient: 0.55, diffuse: 0.55, shininess: 20, specularColor: [40, 40, 40] },
        updateTriggers: { getFillColor: key, getElevation: state.mode },
        transitions: { getElevation: { duration: 900 }, getFillColor: { duration: 500 } },
      }),
      new deckLib.GeoJsonLayer({
        id: "dep-lines", data: D.departements, visible: flat(), stroked: true, filled: false,
        getLineColor: dark ? [140, 140, 140, 140] : [120, 120, 120, 110], lineWidthMinPixels: 0.6,
      }),
      new deckLib.GeoJsonLayer({
        id: "area-lines", data: D.areas, visible: flat(), stroked: true, filled: false,
        getLineColor: [...C.text, 200], lineWidthMinPixels: 1.4,
      }),
      new deckLib.ColumnLayer({
        id: "sites", data: D.sites, visible: state.mode === "datacenters", pickable: true,
        diskResolution: 10, radius: 2600, extruded: true,
        getPosition: d => [d[0], d[1]], getFillColor: d => [...C[d[2]], 235],
        getElevation: state.mode === "datacenters" ? 14000 : 0,
        updateTriggers: { getElevation: state.mode },
        transitions: { getElevation: { duration: 900 } },
      }),
      new deckLib.ColumnLayer({
        id: "projects", data: F.projects, visible: state.mode === "findings", pickable: true,
        diskResolution: 12, radius: 5500, extruded: true,
        getPosition: d => [d.lon, d.lat], getFillColor: [...C.planned, 240],
        getElevation: state.mode === "findings" ? 30000 : 0,
        updateTriggers: { getElevation: state.mode },
        transitions: { getElevation: { duration: 900 } },
      }),
      new deckLib.TextLayer({
        id: "callouts", data: callouts(), characterSet: "auto",
        getPosition: d => d.pos, getText: d => d.text, getSize: 12.5,
        getColor: [...C.text, 255], background: true, getBackgroundColor: [...C.surface, 235],
        backgroundPadding: [5, 3], fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
        fontWeight: 600, getTextAnchor: "middle", getAlignmentBaseline: "bottom", billboard: true,
        parameters: { depthCompare: "always" },
        updateTriggers: { getPosition: key },
      }),
    ];
    return L;
  }

  /* ---------- Camera ---------- */
  const FRANCE = { w: 14.5, h: 10.2, lon: 2.6, lat: 46.4 }; // incl. Corsica, degrees
  function viewFor(name) {
    const W = window.innerWidth, H = window.innerHeight, mobile = W <= 760;
    const active = document.querySelector(".step.is-active .card");
    const cardW = mobile ? 0 : (active ? active.offsetWidth + 40 : 460);
    const cardH = mobile ? (active ? Math.min(active.offsetHeight, H * 0.55) : H * 0.4) : 0;
    const top = mobile ? 90 : 0;
    const availW = W - cardW, availH = H - cardH - top;
    const latK = 1 / Math.cos(FRANCE.lat * Math.PI / 180);
    const tilt = name !== "france-flat";
    const zx = Math.log2((availW * 0.86) / (FRANCE.w * 512 / 360));
    const zy = Math.log2((availH * (tilt ? 1.0 : 0.86)) / (FRANCE.h * latK * 512 / 360));
    const zoom = Math.min(zx, zy) - (tilt ? 0.3 : 0);
    const ppd = 512 * Math.pow(2, zoom) / 360;
    return {
      longitude: FRANCE.lon - (cardW / 2) / ppd,
      latitude: FRANCE.lat - ((cardH - top) / 2) / (ppd * latK) + (tilt ? -0.9 : 0),
      zoom,
      pitch: tilt ? 48 : 0,
      bearing: name === "france-tilt-south" ? 12 : name === "france-tilt-right" ? -18 : tilt ? -8 : 0,
      transitionDuration: 1300,
      transitionInterpolator: new deckLib.LinearInterpolator(["longitude", "latitude", "zoom", "pitch", "bearing"]),
    };
  }

  /* ---------- Tooltip ---------- */
  const tip = document.getElementById("tooltip");
  function areaTip(p) {
    const deps = p.deps.length > 6 ? p.deps.slice(0, 6).join(", ") + ` +${p.deps.length - 6} more` : p.deps.join(", ");
    const rng = p.n_deps > 1
      ? `<tr><td>Δ range, départements</td><td>${sgn(p.heat_or_days_change_dep_min, 0)} to ${sgn(p.heat_or_days_change_dep_max, 0)} days</td></tr>` : "";
    const media = p.in_sample
      ? `<tr><td>Excess vs national</td><td><b>${pp(p.d_share_excess)}</b></td></tr>`
      : "";
    const warn = p.in_sample ? "" :
      `<div class="warn"><b>Insufficient data</b> (fewer than ${R.min_ai_articles} AI articles in a summer): ${esc(p.excluded_because)}.</div>`;
    return `<div class="t">${esc(p.press_area)}</div>
      <div class="d">${esc(deps)}</div>
      <table>
        <tr><td>Orange/red alert days</td><td>${f1(p.heat_or_days_2025)} → ${f1(p.heat_or_days_2026)} (${sgn(p.heat_or_days_change)})</td></tr>
        ${rng}
        <tr><td>Data centers</td><td>${p.n_existing} existing, ${p.n_planned} planned</td></tr>
        <tr><td>AI articles</td><td>${f0(p.n_2025)} → ${f0(p.n_2026)}</td></tr>
        <tr><td>…on environmental impact</td><td>${f0(p.env_2025)} → ${f0(p.env_2026)}</td></tr>
        <tr><td>Share</td><td>${pct(p.share_2025)} → ${pct(p.share_2026)}</td></tr>
        ${media}
      </table>${warn}`;
  }
  function siteTip(d) {
    return `<div class="t">${esc(d[3] || "Unnamed site")}</div>
      <div class="d">${d[2] === "planned" ? "Planned (announced, under review or under construction)" : "Existing"} · ${esc(d[4])} area</div>`;
  }
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    const left = x + 16 + r.width > window.innerWidth ? x - r.width - 16 : x + 16;
    const topY = Math.min(y + 12, window.innerHeight - r.height - 8);
    tip.style.left = Math.max(8, left) + "px"; tip.style.top = Math.max(8, topY) + "px";
  }
  const hideTip = () => { tip.hidden = true; };

  function setHighlight(name) {
    if (state.hl === name) return;
    state.hl = name;
    if (deckgl) deckgl.setProps({ layers: layers() });
    document.querySelectorAll("#scatter .pt").forEach(c => c.classList.toggle("dim", !!name && c.dataset.name !== name));
  }

  /* ---------- Legend ---------- */
  const legend = document.getElementById("legend");
  function renderLegend() {
    const m = state.mode;
    const heatRamp = (title, max, note) => `<div class="ttl">${title}</div>
      <div class="ramp" style="background:${rampCss(HEAT)}"></div>
      <div class="ticks"><span>0</span><span>${max / 2}</span><span>${max} days</span></div>
      <div>${note}</div>`;
    let h = "";
    if (m === "heat2025" || m === "heat2026")
      h = heatRamp(`Orange/red alert days, summer ${m.slice(-4)}`, HEAT_MAX, "Height and colour: days (mean over the area's départements)");
    else if (m === "heatchange")
      h = heatRamp("Change in alert days, 2026 − 2025", CHANGE_MAX, "Height: increase only.") +
        `<div class="row"><span class="box" style="background:rgb(${DIV[1]})"></span>Fewer days than in 2025 (shown flat)</div>`;
    else if (m === "findings")
      h = `<div class="ttl">What the articles show</div>
        <div class="row"><span class="box" style="background:rgb(${STORY})"></span>Ran the same syndicated Meta story (${F.story.n_papers} papers)</div>
        <div class="row"><span class="dot" style="background:rgb(${C.planned})"></span>Local data-center project with local coverage</div>
        <div class="row"><span class="box" style="background:rgb(${NEUTRAL})"></span>Other analysed area</div>
        <div class="row"><span class="box" style="background:rgb(${C.insufficient})"></span>Insufficient data</div>`;
    else if (m === "datacenters")
      h = `<div class="ttl">Data centers (map of 23 Nov 2026)</div>
        <div class="row"><span class="dot" style="background:rgb(${C.existing})"></span>Existing site (${R.n_sites.existing})</div>
        <div class="row"><span class="dot" style="background:rgb(${C.planned})"></span>Planned site (${R.n_sites.planned})</div>
        <div style="margin-top:6px">Area tint: its status (planned &gt; existing &gt; none)</div>
        <div class="row"><span class="box" style="background:rgba(${C.none},.5)"></span>No mapped data center</div>`;
    else if (m === "excess")
      h = `<div class="ttl">Regional excess over national trend</div>
        <div class="ramp" style="background:${rampCss(DIV)}"></div>
        <div class="ticks"><span>−${EXCESS_MAX} pp</span><span>0 = national</span><span>+${EXCESS_MAX} pp</span></div>
        <div>Height: change in alert days</div>
        <div class="row"><span class="box" style="background:rgb(${C.insufficient})"></span>Insufficient data (&lt;${R.min_ai_articles} AI articles in a summer)</div>`;
    else
      h = `<div class="ttl">32 regional press areas</div>
        <div class="row"><span class="box" style="border:1.5px solid rgb(${C.text})"></span>Press area</div>
        <div class="row"><span class="box" style="border:1px solid #999"></span>Département</div>`;
    legend.innerHTML = h;
    document.querySelectorAll("#modeSwitch button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === m));
  }

  function setMode(mode, view) {
    const changed = mode !== state.mode;
    state.mode = mode;
    if (changed) { hideTip(); renderLegend(); }
    if (!deckgl) return;
    const props = { layers: layers() };
    if (view) props.initialViewState = viewFor(view);
    deckgl.setProps(props);
  }

  /* ---------- Story text ---------- */
  const fillText = (k, html) => document.querySelectorAll(`[data-fill="${k}"]`).forEach(el => { el.innerHTML = html; });
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const top = (k, desc = true) => [...P].sort((a, b) => desc ? b[k] - a[k] : a[k] - b[k])[0];
  function writeStory() {
    const t25 = top("heat_or_days_2025"), t26 = top("heat_or_days_2026");
    const none25 = P.filter(p => p.heat_or_days_2025 === 0).length;
    fillText("heat2025", `The average area had <span class="num">${f1(mean(P.map(p => p.heat_or_days_2025)))}</span> alert days. <em>${esc(t25.press_area)}</em> had the most (${f1(t25.heat_or_days_2025)})` +
      (none25 ? `, and ${plural(none25, "area")} had none.` : "."));
    const up = P.filter(p => p.heat_or_days_change > 0).length;
    fillText("heat2026", `The average area now had <span class="num">${f1(mean(P.map(p => p.heat_or_days_2026)))}</span> alert days. <strong>${up} of ${P.length}</strong> areas had more than in 2025. <em>${esc(t26.press_area)}</em> led with ${f1(t26.heat_or_days_2026)} days.`);
    const tc = top("heat_or_days_change"), down = P.filter(p => p.heat_or_days_change < 0);
    fillText("heatchange", `The rise reaches <span class="num">${sgn(tc.heat_or_days_change)}</span> days in <em>${esc(tc.press_area)}</em>. ` +
      (down.length ? `Only ${down.map(p => `<em>${esc(p.press_area)}</em> (${sgn(p.heat_or_days_change)})`).join(", ")} had fewer alert days. It is drawn flat in blue.` : ""));

    const cnt = (arr, s) => arr.filter(p => p.dc_status === s).length;
    const S = P.filter(p => p.in_sample);
    fillText("datacenters", `The map lists <strong>${R.n_sites.existing}</strong> existing and <strong>${R.n_sites.planned}</strong> planned data centers in mainland France. ` +
      `<strong>${cnt(P, "planned")} of 32</strong> areas have at least one planned site, ${cnt(P, "existing")} have existing sites only, and ${cnt(P, "none")} have none.` +
      `<br><br>This leaves little contrast. In the ${S.length} areas we can analyse, ${cnt(S, "planned")} have a planned site, ${cnt(S, "existing")} an existing one only, and ${cnt(S, "none")} none.`);

    const N = R.national;
    fillText("national", `<div class="stat"><div class="v">${pct(N.share_2025)}</div><div class="l">Summer 2025: ${N.n_env_2025} of ${N.n_overall_2025.toLocaleString("en")} AI articles</div></div>
      <div class="stat arrow">→</div>
      <div class="stat"><div class="v">${pct(N.share_2026)}</div><div class="l">Summer 2026: ${N.n_env_2026} of ${N.n_overall_2026.toLocaleString("en")} AI articles</div></div>`);
    fillText("national-text", `In ${N.n_outlets} <strong>national outlets</strong> present in both summers, the environmental-impact share of AI coverage rose by <strong>${pp(N.share_2026 - N.share_2025)}</strong>. ` +
      `The topic gained attention everywhere. A regional paper is notable only if its share rose <em>more</em> than this, so each area is compared with this national trend.`);

    const above = S.filter(p => p.d_share_excess > 0).length;
    fillText("excess", `<strong>${S.length}</strong> areas have at least ${R.min_ai_articles} AI articles in both summers. Of these, <strong>${above}</strong> rose more than the national trend and <strong>${S.length - above}</strong> less. ` +
      `Hotter areas, the taller blocks, do not stand out in red.`);
    const reasons = {};
    P.filter(p => !p.in_sample).forEach(p => {
      const r = p.excluded_because.includes("2025; no AI articles collected in 2026") ? "no AI articles in either summer"
        : p.excluded_because.startsWith("no AI articles collected in 2025") ? "no AI articles collected in 2025"
        : p.excluded_because.startsWith("no AI articles collected in 2026") ? "no AI articles collected in 2026"
        : "too few AI articles";
      (reasons[r] = reasons[r] || []).push(p.press_area);
    });
    fillText("excluded", `<strong>${P.length - S.length} areas are flat grey: insufficient data</strong>. ` +
      Object.entries(reasons).map(([r, l]) => `${r}: ${l.length}`).join("; ") +
      `. These are gaps in Media Cloud's collection, not evidence of zero coverage. Hover over an area for its reason.`);

    const h = R.h1_main, lo = h.coef_pp_per_day - 1.96 * h.se_pp, hi = h.coef_pp_per_day + 1.96 * h.se_pp;
    const raw = R.h1_raw_vs_controlled.find(r => r.model.startsWith("Raw"));
    fillText("h1", `On its own, each extra alert day goes with <strong>${sgn(raw.coef_pp_per_day, 2)} pp</strong> of regional excess (p = ${raw.p_hc3.toFixed(2)}): the expected direction, but within noise. ` +
      `Areas that gained many alert days were also the ones less hot in 2025, so we compare like with like by holding 2025 heat and density fixed. The slope then falls to <strong>${sgn(h.coef_pp_per_day, 2)} pp</strong> (95% interval ${sgn(lo, 2)} to ${sgn(hi, 2)}; permutation p = ${h.p_permutation.toFixed(2)}). ` +
      `In the areas we can analyse, <strong>hotter summers did not come with clearly more attention to AI's environmental footprint</strong> than the national trend.`);
    const pick = s => R.h2.find(r => r.model.startsWith(s));
    const tot = pick("Headline"), h2a = pick("H2a"), h2b = pick("H2b");
    const per = r => `${sgn(r.interaction_pp_per_day_per_unit, 3)} pp/day per site, p = ${r.p_hc3.toFixed(2)}`;
    fillText("h2", `<strong>H2a and H2b</strong> ask whether the link is stronger where there are more data-center sites. Almost every analysable area has at least one, so we use the number of sites. ` +
      `The interaction is ${per(tot)} for all sites, ${per(h2a)} for existing sites and ${per(h2b)} for planned ones. ` +
      `<strong>The number of data centers does not change the heat link.</strong>`);
    const day = new Date(F.story.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const N2 = R.national;
    fillText("findings-intro", `Reading the ${F.n_env_articles} articles behind these numbers points to two other forces.`);
    fillText("findings-story", `<strong>Syndication.</strong> On ${day}, ${["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][F.story.n_papers] || F.story.n_papers} EBRA papers (purple) ran the same agency story on Meta dropping its clean-energy pledge. ` +
      `That one story is <strong>${F.story_copies} of the ${F.extra_2026}</strong> extra articles in 2026: without it, the regional share would have <em>fallen</em> from ${pct(F.share_2025)} to ${pct(F.share_2026_without_story)} instead of rising to ${pct(F.share_2026)}.`);
    fillText("findings-local", `<strong>Local projects.</strong> The truly local articles cover data centers planned or contested nearby (orange): ` +
      (ps => ps.slice(0, -1).join(", ") + " and " + ps[ps.length - 1])(F.projects.map(d =>
        esc(d.label.replace(", near ", " near ").replace(", plaine", " in the plaine").replace(", ", " at ")))) + ". " +
      `This is a pattern from reading the articles, not a tested effect.`);
    fillText("findings-overall", `Overall, AI's environmental footprint stays marginal, at about 3% of AI articles in 2026 (national ${pct(N2.share_2026)}, regional ${pct(F.share_2026)}). ` +
      `Coverage seems to follow <strong>syndication and local projects</strong> more than local weather.`);
    const sp = R.sample_pooled;
    fillText("pooled", `${sp.env_2025} in summer 2025 and ${sp.env_2026} in summer 2026, out of ${sp.n_2025} and ${sp.n_2026} AI articles`);
    fillText("generated", `data exported ${R.generated}`);
  }

  /* ---------- SVG helpers ---------- */
  const NS = "http://www.w3.org/2000/svg";
  function el(name, attrs, parent, text) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  const scale = (d0, d1, r0, r1) => v => r0 + (v - d0) / (d1 - d0) * (r1 - r0);
  const ticks = (a, b, step) => { const t = []; for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) t.push(+v.toFixed(6)); return t; };

  /* ---------- Scatter: excess vs heat change ---------- */
  function drawScatter() {
    const S = P.filter(p => p.in_sample);
    const W = 520, H = 330, m = { l: 40, r: 14, t: 12, b: 36 };
    const xs = S.map(p => p.heat_or_days_change), ys = S.map(p => p.d_share_excess * 100);
    const x0 = Math.floor((Math.min(...xs) - 2) / 5) * 5, x1 = Math.ceil((Math.max(...xs) + 11) / 5) * 5;
    const yM = Math.ceil(Math.max(...ys.map(Math.abs)) + 0.5);
    const X = scale(x0, x1, m.l, W - m.r), Y = scale(-yM, yM, H - m.b, m.t);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img",
      "aria-label": "Scatter plot of regional excess against change in heat for 15 press areas" });
    const g = el("g", { class: "grid" }, svg);
    ticks(-yM, yM, 2).forEach(v => {
      el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, g);
      el("text", { x: m.l - 6, y: Y(v) + 3.5, "text-anchor": "end" }, svg, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v));
    });
    ticks(x0, x1, 5).forEach(v => el("text", { x: X(v), y: H - m.b + 15, "text-anchor": "middle" }, svg, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v)));
    el("line", { class: "zero", x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0) }, svg);
    el("text", { x: m.l + 4, y: Y(0) - 5 }, svg, `0 = national trend (${pp(R.national.share_2026 - R.national.share_2025)})`);
    el("text", { x: (m.l + W - m.r) / 2, y: H - 4, "text-anchor": "middle" }, svg, "Change in orange/red alert days, 2026 − 2025");
    el("text", { x: 11, y: (m.t + H - m.b) / 2, "text-anchor": "middle", transform: `rotate(-90 11 ${(m.t + H - m.b) / 2})` }, svg, "Excess over national (pp)");

    // Weighted bivariate fit (no controls), as in notebook 06's figure
    const w = S.map(p => p.weight), sw = w.reduce((a, b) => a + b, 0);
    const mx = xs.reduce((a, v, i) => a + v * w[i], 0) / sw, my = ys.reduce((a, v, i) => a + v * w[i], 0) / sw;
    const b = xs.reduce((a, v, i) => a + w[i] * (v - mx) * (ys[i] - my), 0) / xs.reduce((a, v, i) => a + w[i] * (v - mx) ** 2, 0);
    const xa = Math.min(...xs), xb = Math.max(...xs);
    el("line", { class: "fit", x1: X(xa), x2: X(xb), y1: Y(my + b * (xa - mx)), y2: Y(my + b * (xb - mx)) }, svg);

    const rOf = p => 4 + Math.sqrt(p.weight) * 1.5;
    [...S].sort((a, b) => b.weight - a.weight).forEach(p => {
      const c = el("circle", { class: "pt", cx: X(p.heat_or_days_change), cy: Y(p.d_share_excess * 100), r: rOf(p),
        fill: `rgb(${C[p.dc_status]})`, tabindex: 0, "data-name": p.press_area,
        "aria-label": `${p.press_area}: heat ${sgn(p.heat_or_days_change)} days, excess ${pp(p.d_share_excess)}` }, svg);
      const on = e => { setHighlight(p.press_area); const r = c.getBoundingClientRect(); showTip(areaTip(p), e.clientX || r.right, e.clientY || r.top); };
      c.addEventListener("mouseenter", on); c.addEventListener("mousemove", on); c.addEventListener("focus", on);
      c.addEventListener("mouseleave", () => { setHighlight(null); hideTip(); });
      c.addEventListener("blur", () => { setHighlight(null); hideTip(); });
    });
    // Selective direct labels: the extremes
    const byY = [...S].sort((a, b) => b.d_share_excess - a.d_share_excess);
    const byX = [...S].sort((a, b) => a.heat_or_days_change - b.heat_or_days_change);
    const lab = new Set([byY[0], byY[byY.length - 1], byX[0], byX[byX.length - 1]]);
    lab.forEach(p => {
      // Label to the right of the point; long names wrap onto two lines at the middle space
      const cx = X(p.heat_or_days_change), cy = Y(p.d_share_excess * 100), x = cx + rOf(p) + 4;
      const words = p.press_area.split(" ");
      const lines = p.press_area.length > 18 && words.length > 1
        ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")]
        : [p.press_area];
      const t = el("text", { class: "lbl", x, y: cy + 3.5 - (lines.length - 1) * 6.5 }, svg);
      lines.forEach((ln, i) => el("tspan", { x, dy: i ? 13 : 0 }, t, ln));
    });
    document.getElementById("scatter").appendChild(svg);

    const n = s => S.filter(p => p.dc_status === s).length;
    document.getElementById("scatterLegend").innerHTML =
      ["planned", "existing", "none"].filter(s => n(s)).map(s => `<span><i style="background:rgb(${C[s]})"></i>${DC_LABEL[s]} (${n(s)})</span>`).join("") +
      `<span><i class="dash"></i>Weighted fit, no controls</span>`;
  }

  /* ---------- Forest plot: sensitivity ---------- */
  function drawForest() {
    const rows = R.h1_sensitivity.filter(r => r.coef_pp_per_day != null && r.se_pp != null);
    const W = 520, rowH = 21, m = { l: 300, r: 14, t: 6, b: 30 }, H = m.t + m.b + rows.length * rowH;
    const lo = rows.map(r => r.coef_pp_per_day - 1.96 * r.se_pp), hi = rows.map(r => r.coef_pp_per_day + 1.96 * r.se_pp);
    const a = Math.floor(Math.min(...lo) * 4) / 4, b = Math.ceil(Math.max(...hi) * 4) / 4;
    const X = scale(a, b, m.l, W - m.r);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Heat slope and 95% interval for each robustness specification" });
    const g = el("g", { class: "grid" }, svg);
    ticks(a, b, 0.5).forEach(v => {
      el("line", { x1: X(v), x2: X(v), y1: m.t, y2: H - m.b }, g);
      el("text", { x: X(v), y: H - m.b + 14, "text-anchor": "middle" }, svg, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1));
    });
    el("line", { class: "zero", x1: X(0), x2: X(0), y1: m.t, y2: H - m.b }, svg);
    el("text", { x: (m.l + W - m.r) / 2, y: H - 3, "text-anchor": "middle" }, svg, "pp per extra alert day");
    rows.forEach((r, i) => {
      const y = m.t + i * rowH + rowH / 2, main = r.specification === "Main model";
      const name = r.specification.length > 42 ? r.specification.slice(0, 41) + "…" : r.specification;
      el("text", { x: m.l - 10, y: y + 3.5, "text-anchor": "end", class: main ? "lbl" : "" }, svg, `${name} (n=${r.n_areas})`);
      el("line", { class: "ci", x1: X(lo[i]), x2: X(hi[i]), y1: y, y2: y }, svg);
      const c = el("circle", { class: "est" + (main ? " main" : ""), cx: X(r.coef_pp_per_day), cy: y, r: main ? 5 : 4 }, svg);
      el("title", {}, c, `${r.specification}: ${sgn(r.coef_pp_per_day, 2)} pp/day, 95% interval ${sgn(lo[i], 2)} to ${sgn(hi[i], 2)}, HC3 p = ${r.p_hc3.toFixed(2)}`);
    });
    document.getElementById("forest").appendChild(svg);
    const allCross = rows.every((r, i) => lo[i] < 0 && hi[i] > 0);
    const notDrawn = R.h1_sensitivity.length - rows.length;
    fillText("robust", `We re-estimated the H1 slope ${R.h1_sensitivity.length - 1} times, changing one choice each time. We fixed this list before seeing any results. ` +
      (notDrawn ? `The chart shows the ${rows.length - 1} measured in percentage points; the count model, in log-odds, is in the report. ` : "") +
      (allCross ? "Every interval crosses zero." : `${rows.filter((r, i) => !(lo[i] < 0 && hi[i] > 0)).length} of ${rows.length} intervals exclude zero.`));
  }

  /* ---------- Table view ---------- */
  function buildTable() {
    const cols = [
      ["Press area", p => p.press_area, p => esc(p.press_area)],
      ["Dép.", p => p.n_deps, p => p.n_deps],
      ["Data centers", p => p.dc_status, p => p.dc_status],
      ["Heat 2025", p => p.heat_or_days_2025, p => f1(p.heat_or_days_2025)],
      ["Heat 2026", p => p.heat_or_days_2026, p => f1(p.heat_or_days_2026)],
      ["Δ heat", p => p.heat_or_days_change, p => sgn(p.heat_or_days_change)],
      ["AI art. 2025", p => p.n_2025, p => f0(p.n_2025)],
      ["AI art. 2026", p => p.n_2026, p => f0(p.n_2026)],
      ["Env. 2025", p => p.env_2025, p => f0(p.env_2025)],
      ["Env. 2026", p => p.env_2026, p => f0(p.env_2026)],
      ["Share 2025", p => p.share_2025, p => pct(p.share_2025)],
      ["Share 2026", p => p.share_2026, p => pct(p.share_2026)],
      ["Excess", p => p.d_share_excess ?? -Infinity, p => p.in_sample ? pp(p.d_share_excess) : "–"],
      ["Status", p => p.excluded_because || "", p => p.in_sample ? "In sample" : "Insufficient data: " + esc(p.excluded_because)],
    ];
    const t = document.getElementById("dataTable");
    let sortI = 5, dir = -1;
    const render = () => {
      const rows = [...P].sort((a, b) => {
        const va = cols[sortI][1](a), vb = cols[sortI][1](b);
        return (va > vb ? 1 : va < vb ? -1 : 0) * dir;
      });
      t.innerHTML = `<thead><tr>${cols.map((c, i) => `<th data-i="${i}" aria-sort="${i === sortI ? (dir > 0 ? "ascending" : "descending") : "none"}">${c[0]}${i === sortI ? (dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>` +
        `<tbody>${rows.map(p => `<tr>${cols.map((c, i) => `<td${i === cols.length - 1 ? ' class="reason"' : ""}>${c[2](p)}</td>`).join("")}</tr>`).join("")}</tbody>`;
      t.querySelectorAll("th").forEach(th => th.addEventListener("click", () => {
        const i = +th.dataset.i; dir = i === sortI ? -dir : -1; sortI = i; render();
      }));
    };
    render();
    const dlg = document.getElementById("tableDialog");
    document.getElementById("tableBtn").addEventListener("click", () => dlg.showModal());
    document.getElementById("tableClose").addEventListener("click", () => dlg.close());
  }

  /* ---------- Scroll steps ---------- */
  function initScroll() {
    const steps = [...document.querySelectorAll(".step")];
    const activate = s => {
      if (s.classList.contains("is-active")) return;
      steps.forEach(x => x.classList.toggle("is-active", x === s));
      setMode(s.dataset.mode, s.dataset.view);
    };
    const io = new IntersectionObserver(entries => {
      entries.filter(e => e.isIntersecting).forEach(e => activate(e.target));
    }, { rootMargin: "-48% 0px -48% 0px" });
    steps.forEach(s => io.observe(s));
    steps[0].classList.add("is-active");
    document.querySelectorAll("#modeSwitch button").forEach(b =>
      b.addEventListener("click", () => setMode(b.dataset.mode)));
    let rt;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        const s = document.querySelector(".step.is-active");
        if (deckgl && s) deckgl.setProps({ initialViewState: { ...viewFor(s.dataset.view), transitionDuration: 0 } });
      }, 150);
    });
  }

  /* ---------- Boot ---------- */
  writeStory();
  drawScatter();
  drawForest();
  buildTable();
  renderLegend();
  try {
    const hasBasemap = !!(window.maplibregl);
    deckgl = new deckLib.DeckGL({
      container: "map",
      mapStyle: hasBasemap ? (dark ? "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json"
                                   : "https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json") : undefined,
      initialViewState: { ...viewFor("france-flat"), transitionDuration: 0 },
      controller: { scrollZoom: false, dragRotate: true, touchRotate: true },
      layers: layers(),
      onHover: info => {
        if (info.layer && info.layer.id === "areas" && info.object) {
          setHighlight(null);
          showTip(areaTip(info.object.properties), info.x, info.y);
        } else if (info.layer && info.layer.id === "projects" && info.object) {
          const d = info.object;
          showTip(`<div class="t">${esc(d.label)}</div><div class="d">Data-center project covered by <em>${esc(d.article_area)}</em>` +
            (d.site_area !== d.article_area ? `, although the site lies in the <em>${esc(d.site_area)}</em> area` : "") + `.</div>`, info.x, info.y);
        } else if (info.layer && info.layer.id === "sites" && info.object) {
          showTip(siteTip(info.object), info.x, info.y);
        } else hideTip();
      },
      getCursor: ({ isHovering, isDragging }) => isDragging ? "grabbing" : isHovering ? "pointer" : "grab",
    });
  } catch (e) {
    document.getElementById("map").innerHTML =
      '<p style="padding:20px;max-width:420px;margin-left:auto">The 3D map needs WebGL, which is not available in this browser. The text, charts and table still work.</p>';
    console.error(e);
  }
  initScroll();
})();
