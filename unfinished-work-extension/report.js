// Report view: completion rate and average score over the school year, by week
// or month, plus a table per subject. Built only from the data that
// collectUnfinishedWork() returns. Shared by the bookmarklet panel and the
// extension's results page: vsMountReport(container, data) renders into the
// container and handles its own controls.
//
// Completion rate: of the online items due so far this school year, the share
// submitted (on time or late). Items without a due date, excused items and
// items not submitted online are left out.
// Average score: score / points of released grades, bucketed by due date
// (or graded date when there is no due date).

const VS_REPORT_CSS = `
.r-wrap{font-size:13.5px;color:#1c2233}
.r-ctl{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-bottom:12px}
.r-ctl select,.r-ctl button{padding:6px 10px;border:1px solid #dfe3ee;border-radius:8px;font:inherit;background:#fff;cursor:pointer}
.r-ctl .r-seg{display:inline-flex;border:1px solid #dfe3ee;border-radius:8px;overflow:hidden}
.r-ctl .r-seg button{border:none;border-radius:0;padding:6px 12px}
.r-ctl .r-seg button.on{background:#2f3f7a;color:#fff}
.r-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:12px}
.r-tile{background:#fff;border:1px solid #dfe3ee;border-radius:10px;padding:10px 12px}
.r-tile b{display:block;font-size:24px;margin:2px 0}
.r-tile small{color:#5d6478;font-size:12px}
.r-up{color:#22753f}.r-down{color:#c53030}
.r-hi{color:#22753f}.r-mid{color:#9a6312}.r-lo{color:#c53030}
.r-box{background:#fff;border:1px solid #dfe3ee;border-radius:10px;padding:10px 12px;margin-bottom:12px}
.r-box h3{margin:0 0 4px;font-size:14px;color:#2f3f7a;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.r-box h3 small{font-weight:400;color:#5d6478;font-size:12px}
.r-box svg{display:block;width:100%;height:auto}
.r-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12.5px;color:#5d6478;margin-top:4px}
.r-leg span::before{content:"";display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px;background:var(--c)}
.r-leg span.r-ln::before{height:3px;vertical-align:3px;border-radius:0}
.r-tbl{width:100%;border-collapse:collapse;background:#fff;border:1px solid #dfe3ee;border-radius:10px;overflow:hidden}
.r-tbl th,.r-tbl td{text-align:left;padding:6px 10px;border-bottom:1px solid #dfe3ee;font-size:13px;vertical-align:middle}
.r-tbl th{background:#f0f2f8;color:#2f3f7a;font-size:12.5px}
.r-tbl tr:last-child td{border-bottom:none}
.r-tbl tbody tr{cursor:pointer} .r-tbl tbody tr:hover{background:#f6f7fb} .r-tbl tr.on{background:#eef1fa}
.r-tbl td.n{text-align:right;white-space:nowrap} .r-tbl th.n{text-align:right}
.r-note{font-size:12px;color:#5d6478;margin:8px 0 0}
.r-empty{background:#fff;border:1px dashed #dfe3ee;border-radius:10px;padding:22px;text-align:center;color:#5d6478}
@media(max-width:760px){.r-tiles{grid-template-columns:repeat(2,1fr)}}
@media print{.r-box,.r-tile,.r-tbl{break-inside:avoid}}
`;

function vsMountReport(box, data) {
  const st = { subject: "", unit: "week" };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const now = Date.now();
  const yearStart = Date.parse(data.schoolYearStart);
  const pad = (x) => String(x).padStart(2, "0");
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const cls = (p) => (p == null ? "" : p >= 80 ? "hi" : p >= 50 ? "mid" : "lo");
  const COL = { ontime: "#38a169", late: "#d69e2e", missing: "#c53030", line: "#2f3f7a", hi: "#38a169", mid: "#d69e2e", lo: "#c53030" };

  // Records: one per item due so far (status) and one per released score.
  const dueRecs = [];
  for (const d of data.done || []) {
    if (d.offline || d.excused || !d.due) continue;
    const t = Date.parse(d.due);
    if (t < yearStart || t > now) continue;
    dueRecs.push({ t, subject: d.subject, status: d.late ? "late" : "ontime" });
  }
  for (const i of data.items || []) {
    if (i.offline || !i.due || (i.category !== "overdue" && i.category !== "closed")) continue;
    const t = Date.parse(i.due);
    if (t < yearStart || t > now) continue;
    dueRecs.push({ t, subject: i.subject, status: "missing" });
  }
  const scoreRecs = [];
  for (const g of data.graded || []) {
    if (g.score == null || !(g.points > 0) || g.old) continue;
    const t = Date.parse(g.due || g.gradedAt);
    if (!t || t < yearStart) continue;
    scoreRecs.push({ t: Math.min(t, now), subject: g.subject, p: g.score / g.points });
  }
  const subjects = [...new Set(dueRecs.map((r) => r.subject).concat(scoreRecs.map((r) => r.subject)))].sort((a, b) => a.localeCompare(b, "vi"));

  const bStart = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    if (st.unit === "month") d.setDate(1);
    else d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
    return d.getTime();
  };
  const bNext = (t) => {
    const d = new Date(t);
    if (st.unit === "month") d.setMonth(d.getMonth() + 1);
    else d.setDate(d.getDate() + 7);
    return d.getTime();
  };
  const bLabel = (t) => {
    const d = new Date(t);
    return st.unit === "month" ? "T" + (d.getMonth() + 1) + "/" + String(d.getFullYear()).slice(2) : pad(d.getDate()) + "/" + pad(d.getMonth() + 1);
  };
  const unitVi = () => (st.unit === "month" ? "Tháng" : "Tuần");
  const unitEn = () => (st.unit === "month" ? "Month" : "Week of");

  // Buckets from the first record to the current week or month.
  function series(subject) {
    const dr = dueRecs.filter((r) => !subject || r.subject === subject);
    const sr = scoreRecs.filter((r) => !subject || r.subject === subject);
    const first = Math.min(...dr.map((r) => r.t), ...sr.map((r) => r.t));
    if (!isFinite(first)) return [];
    const out = [];
    const idx = new Map();
    for (let t = bStart(first), end = bStart(now); t <= end; t = bNext(t)) {
      idx.set(t, out.length);
      out.push({ t, label: bLabel(t), ontime: 0, late: 0, missing: 0, sum: 0, n: 0 });
    }
    for (const r of dr) { const b = out[idx.get(bStart(r.t))]; if (b) b[r.status]++; }
    for (const r of sr) { const b = out[idx.get(bStart(r.t))]; if (b) { b.sum += r.p; b.n++; } }
    return out;
  }
  const tot = (b) => b.ontime + b.late + b.missing;
  function sums(bs) {
    const s = { ontime: 0, late: 0, missing: 0, sum: 0, n: 0 };
    for (const b of bs) { s.ontime += b.ontime; s.late += b.late; s.missing += b.missing; s.sum += b.sum; s.n += b.n; }
    s.due = s.ontime + s.late + s.missing;
    s.comp = pct(s.ontime + s.late, s.due);
    s.onTime = pct(s.ontime, s.due);
    s.avg = s.n ? Math.round((s.sum / s.n) * 100) : null;
    return s;
  }

  // Chart frame shared by both charts: 0-100% axis and bucket labels.
  const W = 1000, H = 230, L = 42, R = 12, T = 12, B = 30, PW = W - L - R, PH = H - T - B;
  const yOf = (v) => T + (1 - v / 100) * PH;
  function frame(bs) {
    const slot = PW / bs.length;
    const every = Math.ceil(bs.length / 18);
    let g = "";
    for (const v of [0, 25, 50, 75, 100]) {
      g += `<line x1="${L}" x2="${W - R}" y1="${yOf(v)}" y2="${yOf(v)}" stroke="${v ? "#e8ebf2" : "#c9cfdd"}"/>` +
        `<text x="${L - 6}" y="${yOf(v) + 4}" text-anchor="end" font-size="11" fill="#5d6478">${v}%</text>`;
    }
    bs.forEach((b, i) => {
      if (i % every === 0) g += `<text x="${L + slot * (i + 0.5)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#5d6478">${b.label}</text>`;
    });
    return { slot, g };
  }
  const svg = (inner) => `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI,system-ui,Arial,sans-serif">${inner}</svg>`;

  function completionChart(bs) {
    const { slot, g } = frame(bs);
    const bw = Math.min(34, slot * 0.7);
    let bars = "", pts = [], cs = 0, ct = 0;
    bs.forEach((b, i) => {
      const n = tot(b), x = L + slot * i + (slot - bw) / 2;
      cs += b.ontime + b.late; ct += n;
      if (ct) pts.push([L + slot * (i + 0.5), yOf((cs / ct) * 100)]);
      if (!n) return;
      let y = yOf(0);
      const tip = `${unitVi()} ${b.label}: ${b.ontime + b.late}/${n} bài đã nộp (${pct(b.ontime + b.late, n)}%) · đúng hạn ${b.ontime}, muộn ${b.late}, thiếu ${b.missing}`;
      for (const k of ["ontime", "late", "missing"]) {
        if (!b[k]) continue;
        const h = (b[k] / n) * PH;
        y -= h;
        bars += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${COL[k]}"><title>${esc(tip)}</title></rect>`;
      }
    });
    const line = pts.length > 1 ? `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${COL.line}" stroke-width="2.5"/>` : "";
    const dots = pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="2.5" fill="${COL.line}"/>`).join("");
    return svg(g + bars + line + dots);
  }

  function scoreChart(bs) {
    const { slot, g } = frame(bs);
    let pts = [], cum = [], cs = 0, cn = 0, dots = "";
    bs.forEach((b, i) => {
      const x = L + slot * (i + 0.5);
      cs += b.sum; cn += b.n;
      if (cn) cum.push([x, yOf((cs / cn) * 100)]);
      if (!b.n) return;
      const p = Math.round((b.sum / b.n) * 100);
      pts.push([x, yOf(p)]);
      dots += `<circle cx="${x}" cy="${yOf(p)}" r="4.5" fill="${COL[cls(p)]}" stroke="#fff" stroke-width="1.5"><title>${esc(`${unitVi()} ${b.label}: điểm trung bình ${p}% (${b.n} bài)`)}</title></circle>`;
    });
    const poly = (ps, extra) => (ps.length > 1 ? `<polyline points="${ps.map((p) => p.join(",")).join(" ")}" fill="none" ${extra}/>` : "");
    return svg(g + poly(cum, `stroke="#9aa3b8" stroke-width="2" stroke-dasharray="6 4"`) + poly(pts, `stroke="${COL.line}" stroke-width="2"`) + dots);
  }

  function spark(bs) {
    const vals = bs.map((b) => (b.n ? (b.sum / b.n) * 100 : null));
    const ps = [];
    const lo = Math.min(50, ...vals.filter((v) => v != null));
    vals.forEach((v, i) => { if (v != null) ps.push([4 + (112 * i) / Math.max(1, vals.length - 1), 22 - ((v - lo) / (100 - lo || 1)) * 18]); });
    if (!ps.length) return `<small style="color:#5d6478">—</small>`;
    const last = vals.filter((v) => v != null).pop();
    return `<svg width="120" height="26" viewBox="0 0 120 26">${ps.length > 1 ? `<polyline points="${ps.map((p) => p.map((x) => x.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${COL.line}" stroke-width="1.5"/>` : ""}<circle cx="${ps[ps.length - 1][0]}" cy="${ps[ps.length - 1][1]}" r="3" fill="${COL[cls(Math.round(last))]}"/></svg>`;
  }

  function trend(cur, prev) {
    if (cur == null || prev == null) return "";
    const d = cur - prev;
    if (!d) return ` <span>= so với kỳ trước · same as before</span>`;
    return ` <span class="${d > 0 ? "r-up" : "r-down"}">${d > 0 ? "▲" : "▼"} ${Math.abs(d)} so với ${st.unit === "month" ? "3 tháng" : "4 tuần"} trước · vs previous</span>`;
  }

  function html(forPrint) {
    const bs = series(st.subject);
    const all = sums(bs);
    const k = st.unit === "month" ? 3 : 4;
    const recent = sums(bs.slice(-k)), before = sums(bs.slice(-2 * k, -k));
    const recentVi = st.unit === "month" ? "3 tháng gần nhất" : "4 tuần gần nhất";
    const recentEn = st.unit === "month" ? "last 3 months" : "last 4 weeks";
    let h = `<style>${VS_REPORT_CSS}</style><div class="r-wrap">`;
    if (forPrint) {
      h += `<h1 style="font-size:20px;margin:0 0 4px;color:#1d2a57">Báo cáo học tập · Learning report</h1>
        <p style="margin:0 0 14px;color:#5d6478">${esc(st.subject || "Tất cả môn · All subjects")} · ${esc(new Date(data.collectedAt).toLocaleString("vi-VN"))}</p>`;
    } else {
      h += `<div class="r-ctl">
        <select id="r-subj"><option value="">Tất cả môn / All subjects</option>${subjects.map((s) => `<option${s === st.subject ? " selected" : ""}>${esc(s)}</option>`).join("")}</select>
        <span class="r-seg"><button id="r-week" class="${st.unit === "week" ? "on" : ""}">Theo tuần · Weekly</button><button id="r-month" class="${st.unit === "month" ? "on" : ""}">Theo tháng · Monthly</button></span>
        <button id="r-print">🖨 In / Lưu PDF · Print / Save as PDF</button>
      </div>`;
    }
    if (!bs.length) return h + `<div class="r-empty">Chưa có dữ liệu cho năm học này. · No data for this school year yet.</div></div>`;
    h += `<div class="r-tiles">
      <div class="r-tile"><small>Tỉ lệ hoàn thành · Completion rate</small><b class="r-${cls(all.comp)}">${all.comp == null ? "—" : all.comp + "%"}</b><small>${all.ontime + all.late}/${all.due} bài đến hạn đã nộp · due items submitted</small></div>
      <div class="r-tile"><small>Nộp đúng hạn · On time</small><b class="r-${cls(all.onTime)}">${all.onTime == null ? "—" : all.onTime + "%"}</b><small>${all.ontime} đúng hạn · ${all.late} muộn · ${all.missing} thiếu</small></div>
      <div class="r-tile"><small>Điểm trung bình · Average score</small><b class="r-${cls(all.avg)}">${all.avg == null ? "—" : all.avg + "%"}</b><small>${all.n} bài đã chấm · graded items</small></div>
      <div class="r-tile"><small>${recentVi} · ${recentEn}</small><b style="font-size:16px;margin:6px 0 4px">Hoàn thành ${recent.comp == null ? "—" : recent.comp + "%"} · Điểm ${recent.avg == null ? "—" : recent.avg + "%"}</b><small>Hoàn thành${trend(recent.comp, before.comp)}<br>Điểm${trend(recent.avg, before.avg)}</small></div>
    </div>
    <div class="r-box"><h3>Tỉ lệ hoàn thành theo ${unitVi().toLowerCase()} · Completion rate by ${st.unit === "month" ? "month" : "week"}<small>Mỗi cột = các bài có hạn trong ${unitVi().toLowerCase()} đó · each bar = items due that ${st.unit}</small></h3>
      ${completionChart(bs)}
      <div class="r-leg"><span style="--c:${COL.ontime}">Đúng hạn · On time</span><span style="--c:${COL.late}">Nộp muộn · Late</span><span style="--c:${COL.missing}">Chưa nộp · Missing</span><span class="r-ln" style="--c:${COL.line}">Tỉ lệ cộng dồn · Running rate</span></div></div>
    <div class="r-box"><h3>Điểm trung bình theo ${unitVi().toLowerCase()} · Average score by ${st.unit === "month" ? "month" : "week"}<small>% điểm tối đa, theo hạn nộp · % of max points, by due date</small></h3>
      ${scoreChart(bs)}
      <div class="r-leg"><span style="--c:${COL.hi}">≥ 80%</span><span style="--c:${COL.mid}">50–79%</span><span style="--c:${COL.lo}">&lt; 50%</span><span class="r-ln" style="--c:#9aa3b8">Trung bình cộng dồn · Running average</span></div></div>`;
    // Per-subject table: always all subjects, so they can be compared.
    const rows = subjects.map((s) => { const b = series(s); return { s, b, x: sums(b) }; });
    h += `<table class="r-tbl"><thead><tr><th>Môn · Subject</th><th class="n">Đến hạn · Due</th><th class="n">Hoàn thành · Completed</th><th class="n">Đúng hạn · On time</th><th class="n">Điểm TB · Avg score</th><th>Xu hướng điểm · Score trend</th></tr></thead><tbody>
      ${rows.map(({ s, b, x }) => `<tr data-s="${esc(s)}" class="${s === st.subject ? "on" : ""}"><td>${esc(s)}</td><td class="n">${x.due}</td>
        <td class="n r-${cls(x.comp)}"><b>${x.comp == null ? "—" : x.comp + "%"}</b></td><td class="n">${x.onTime == null ? "—" : x.onTime + "%"}</td>
        <td class="n r-${cls(x.avg)}"><b>${x.avg == null ? "—" : x.avg + "%"}</b>${x.n ? ` <small style="color:#5d6478;font-weight:400">(${x.n})</small>` : ""}</td><td>${spark(b)}</td></tr>`).join("")}
    </tbody></table>
    <p class="r-note">Chỉ tính bài nộp online có hạn nộp trong năm học này và đã đến hạn; bài chưa có hạn, bài được miễn và bài làm trên giấy không tính. Điểm chỉ gồm điểm giáo viên đã công bố. ${forPrint ? "" : "Bấm vào một môn để xem biểu đồ của môn đó. "}· Only online items with a due date this school year that are already due are counted. Scores include only released grades.${forPrint ? "" : " Click a subject to chart it."}</p></div>`;
    return h;
  }

  function printReport() {
    const w = window.open("", "_blank");
    if (!w) { alert("Trình duyệt chặn cửa sổ mới. · The browser blocked the new window."); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Báo cáo học tập · Learning report</title></head><body style="margin:24px;font-family:'Segoe UI',system-ui,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact">${html(true)}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  function render() {
    box.innerHTML = html(false);
    const q = (id) => box.querySelector("#" + id);
    q("r-subj") && q("r-subj").addEventListener("change", (e) => { st.subject = e.target.value; render(); });
    q("r-week") && q("r-week").addEventListener("click", () => { st.unit = "week"; render(); });
    q("r-month") && q("r-month").addEventListener("click", () => { st.unit = "month"; render(); });
    q("r-print") && q("r-print").addEventListener("click", printReport);
    box.querySelectorAll("tr[data-s]").forEach((tr) => tr.addEventListener("click", () => {
      st.subject = st.subject === tr.dataset.s ? "" : tr.dataset.s;
      render();
    }));
  }
  render();
}
