/* Vinschool LMS tools 2026.12.05. Source: https://github.com/tariusagi/vinschool-lms-tools */
(async()=>{
async function collectUnfinishedWork() {
const base = location.origin;
const now = Date.now();
const today = new Date(now);
const yearStartYear = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
const schoolYearStart = new Date(yearStartYear, 7, 1).getTime();
async function getPage(url) {
const res = await fetch(url, {
credentials: "same-origin",
headers: { Accept: "application/json" },
});
if (res.status === 401 || res.status === 403) {
const err = new Error("Not signed in (HTTP " + res.status + ")");
err.auth = true;
throw err;
}
if (!res.ok) throw new Error("HTTP " + res.status);
let text = await res.text();
if (text.startsWith("while(1);")) text = text.slice(9);
return { data: JSON.parse(text), link: res.headers.get("Link") || "" };
}
async function getAll(path) {
const out = [];
let url = base + path;
let guard = 0;
while (url && guard++ < 50) {
const { data, link } = await getPage(url);
out.push(...data);
const next = link
.split(",")
.map((s) => s.trim())
.find((s) => /rel="next"/.test(s));
url = next ? next.slice(next.indexOf("<") + 1, next.indexOf(">")) : null;
if (url && !url.startsWith(base)) url = null; // stay on the LMS
}
return out;
}
function subjectOf(name) {
if (/THÔNG BÁO/i.test(name)) return "Thông báo – Sự kiện (toàn trường)";
const m =
name.match(/^[A-Z0-9]+-(.+?)-(?:STAGE\s*)?\d+-(?:THCS|THPT|TH)\b/i) ||
name.match(/^\d+[A-Z]\d+-(.+)-[A-Z]+\d+-[A-Z]/i) ||
name.match(/^([^-\[]+?)-\s*K?\d+-[A-Z]/i); // "ÂM NHẠC-5-GV01-TiH.T00"
let s = m ? m[1] : name
.replace(/^\[[^\]]*\]\s*/, "")
.replace(/[-\s]*\d{4}\s*-\s*\d{4}\s*$/, "");
if (s === s.toLocaleUpperCase("vi")) {
s = s.toLocaleLowerCase("vi");
s = s.charAt(0).toLocaleUpperCase("vi") + s.slice(1);
s = s.replace(/việt nam/gi, "Việt Nam").replace(/english/gi, "English")
.replace(/\b(esl|ict|stem|steam|ielts|ib)\b/gi, (w) => w.toUpperCase());
}
return s;
}
let courses;
try {
courses = await getAll("/api/v1/courses?enrollment_state=active&per_page=100");
} catch (e) {
return { ok: false, reason: e.auth ? "not_signed_in" : "error", message: String(e.message || e) };
}
courses = courses.filter((c) => c && c.name && !c.access_restricted_by_date);
const items = [];
const graded = [];
const done = [];
const errors = [];
let doneCount = 0;
let offlineCount = 0;
async function loadCourse(c) {
let list;
try {
list = await getAll(
"/api/v1/courses/" + c.id + "/assignments?include[]=submission&order_by=due_at&per_page=100"
);
} catch (e) {
errors.push({ course: c.name, message: String(e.message || e) });
return;
}
for (const a of list) {
if (a.published === false) continue;
const s = a.submission || {};
const types = a.submission_types || [];
const finished =
!!s.submitted_at ||
s.excused === true ||
s.score != null ||
["submitted", "graded", "pending_review"].includes(s.workflow_state);
const due = a.due_at ? Date.parse(a.due_at) : null;
const quiz = types.includes("online_quiz") || !!a.quiz_id;
const external = types.includes("external_tool");
const offline =
types.length === 0 ||
types.every((t) => ["none", "on_paper", "not_graded"].includes(t));
if (finished) {
doneCount++;
done.push({
courseId: c.id,
subject: subjectOf(c.name),
due: a.due_at,
submittedAt: s.submitted_at || null,
late: s.late === true,
excused: s.excused === true,
offline,
});
if (s.score != null || s.excused === true) {
const when = s.graded_at ? Date.parse(s.graded_at) : due;
graded.push({
courseId: c.id,
course: c.name,
subject: subjectOf(c.name),
name: (a.name || "").trim(),
url: a.html_url,
due: a.due_at,
gradedAt: s.graded_at || null,
score: s.score,
grade: s.grade,
points: a.points_possible,
excused: s.excused === true,
late: s.late === true,
old: when != null && when < schoolYearStart,
quiz,
external,
});
}
continue;
}
if (offline) offlineCount++;
const lock = a.lock_at ? Date.parse(a.lock_at) : null;
const closed = a.locked_for_user === true || (lock != null && lock < now);
let category;
if (closed) category = "closed";
else if (due == null) category = "nodate";
else if (due < now) category = "overdue";
else category = "upcoming";
items.push({
courseId: c.id,
course: c.name,
subject: subjectOf(c.name),
name: (a.name || "").trim(),
url: a.html_url,
due: a.due_at,
lock: a.lock_at,
points: a.points_possible,
category,
missing: s.missing === true,
old: due != null && due < schoolYearStart,
offline,
quiz,
external,
});
}
}
const queue = courses.slice();
const workers = Array.from({ length: 4 }, async () => {
while (queue.length) await loadCourse(queue.shift());
});
await Promise.all(workers);
return {
ok: true,
collectedAt: new Date().toISOString(),
courses: courses.map((c) => ({ id: c.id, name: c.name, subject: subjectOf(c.name) })),
items,
graded,
done,
errors,
doneCount,
offlineCount,
schoolYearStart: new Date(schoolYearStart).toISOString(),
};
}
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
async function vsShowUnfinished() {
const LMS = "https://lms.vinschool.edu.vn";
if (location.origin !== LMS) {
if (confirm("Hãy mở LMS Vinschool và đăng nhập trước, rồi bấm lại bookmark này.\nOpen the Vinschool LMS and sign in first, then click this bookmark again.\n\nMở LMS ngay? / Open the LMS now?")) {
location.href = LMS + "/";
}
return;
}
const ID = "vs-unfinished-overlay";
const old = document.getElementById(ID);
if (old) old.remove();
const host = document.createElement("div");
host.id = ID;
host.style.cssText = "position:fixed;inset:0;z-index:2147483647;";
document.body.appendChild(host);
const root = host.attachShadow({ mode: "open" });
root.innerHTML = `<style>
*{box-sizing:border-box}
.bg{position:absolute;inset:0;background:rgba(20,26,45,.55);display:flex;justify-content:center;align-items:flex-start;padding:28px 16px;overflow:auto;font-family:"Segoe UI",system-ui,Arial,sans-serif;color:#1c2233}
.panel{background:#f6f7fb;border-radius:14px;width:min(1100px,100%);box-shadow:0 20px 60px rgba(0,0,0,.35);overflow:hidden}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;background:linear-gradient(120deg,#1d2a57,#2f3f7a);color:#fff;padding:16px 20px}
h1{margin:0;font-size:19px} h1 span{font-weight:400;opacity:.75;font-size:14px;margin-left:6px}
.meta{font-size:13px;opacity:.85;margin-top:3px}
header button{background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:6px 12px;font:inherit;font-size:14px;cursor:pointer;margin-left:6px}
header button:hover{background:rgba(255,255,255,.28)}
.body{padding:16px 20px 20px}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:10px}
.card{display:flex;gap:10px;align-items:center;text-align:left;font:inherit;cursor:pointer;background:#fff;border:1px solid #dfe3ee;border-top:4px solid #718096;border-radius:10px;padding:10px 12px}
.card b{font-size:24px;min-width:30px} .card small{color:#5d6478}
.card.overdue{border-top-color:#c53030}.card.overdue b{color:#c53030}
.card.upcoming{border-top-color:#2b6cb0}.card.upcoming b{color:#2b6cb0}
.card.nodate{border-top-color:#b7791f}.card.nodate b{color:#b7791f}
.card.closed b{color:#718096} .card.on{outline:2px solid #2f3f7a}
.hint{font-size:12.5px;color:#5d6478;margin:0 0 10px}
.filters{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font-size:13.5px;margin-bottom:10px}
.filters input[type=search],.filters select{padding:6px 10px;border:1px solid #dfe3ee;border-radius:8px;font:inherit;background:#fff}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #dfe3ee;border-radius:10px;overflow:hidden;margin-bottom:12px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #dfe3ee;font-size:13.5px;vertical-align:top}
th{background:#f0f2f8;color:#2f3f7a;font-size:12.5px} tr:last-child td{border-bottom:none}
td a{color:#1d2a57;font-weight:600;text-decoration:none} td a:hover{text-decoration:underline}
td small{display:block;color:#5d6478} .nowrap{white-space:nowrap}
h2{font-size:15px;color:#1d2a57;margin:14px 0 6px}
.badge{display:inline-block;font-size:11.5px;padding:1px 7px;border-radius:999px;margin:2px 4px 0 0;white-space:nowrap}
.overdue-b{background:#fde8e8;color:#c53030}.upcoming-b{background:#e6f0fb;color:#2b6cb0}.nodate-b{background:#fdf3dc;color:#b7791f}.closed-b{background:#edf0f4;color:#718096}
.today{background:#f2b600;color:#3a2c00}.note{background:#f3f4f7;color:#5d6478}.type{background:#eef1fa;color:#2f3f7a}
.msg{background:#fff;border:1px solid #dfe3ee;border-left:5px solid #f2b600;border-radius:10px;padding:14px 16px}
.msg.err{border-left-color:#c53030}
.empty{background:#fff;border:1px dashed #dfe3ee;border-radius:10px;padding:22px;text-align:center;color:#5d6478}
.gh{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px;border-top:2px solid #dfe3ee;margin-top:18px;padding-top:12px}
.gh h2{font-size:17px;margin:0} .gh small{color:#5d6478;font-size:12.5px}
.sc{font-weight:700;white-space:nowrap} .pct{display:inline-block;font-size:11.5px;padding:1px 7px;border-radius:999px;margin-left:6px;font-weight:600}
.hi{background:#e3f5ea;color:#22753f}.mid{background:#fdf3dc;color:#9a6312}.lo{background:#fde8e8;color:#c53030}
.foot{font-size:12px;color:#5d6478;margin-top:6px}
.charts{display:grid;grid-template-columns:2fr 1fr;gap:10px;margin-bottom:10px}
.chart{background:#fff;border:1px solid #dfe3ee;border-radius:10px;padding:10px 12px}
.chart h3{margin:0 0 8px;font-size:13px;color:#2f3f7a;display:flex;justify-content:space-between;gap:8px} .chart h3 small{font-weight:400;color:#5d6478}
.bar{display:flex;height:22px;border-radius:6px;overflow:hidden;background:#edf0f4}
.bar i{display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-style:normal;font-weight:600;min-width:0;overflow:hidden}
.bar .overdue{background:#c53030}.bar .upcoming{background:#2b6cb0}.bar .closed{background:#718096}
.legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12.5px;color:#5d6478;margin-top:7px}
.legend span::before{content:"";display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px;background:var(--c)}
.perf{display:flex;align-items:center;gap:12px} .perf b{font-size:26px;min-width:64px} .perf .bar{flex:1}
.perf b.hi{background:none;color:#22753f}.perf b.mid{background:none;color:#9a6312}.perf b.lo{background:none;color:#c53030}
.bar .hi{background:#38a169}.bar .mid{background:#d69e2e}.bar .lo{background:#c53030}
.more{display:block;margin:8px 0 0 auto;background:none;border:none;padding:2px 0;font:inherit;font-size:12.5px;font-weight:600;color:#2f3f7a;cursor:pointer} .more:hover{text-decoration:underline}
.subj{grid-column:1/-1} .subj[hidden]{display:none}
.srow{display:grid;grid-template-columns:minmax(120px,220px) 1fr 120px;gap:10px;align-items:center;font-size:13px;padding:3px 0}
.srow .bar{height:14px} .srow span:last-child{color:#5d6478;white-space:nowrap} .srow b{color:#1c2233}
@media(max-width:760px){.cards{grid-template-columns:repeat(2,1fr)}.charts{grid-template-columns:1fr}}
</style>
<div class="bg"><div class="panel">
<header><div><h1>Bài chưa hoàn thành &amp; điểm<span>Unfinished work &amp; grades</span></h1><div class="meta" id="meta">Đang thu thập, khoảng 20 giây… Collecting, about 20 seconds…</div></div>
<div><button id="rep" hidden>📊 Báo cáo / Report</button><button id="csv" hidden>⤓ CSV</button><button id="close">✕ Đóng / Close</button></div></header>
<div class="body" id="body"><div class="msg">Đang tải… Loading…</div></div>
<div class="body" id="rbody" hidden></div>
</div></div>`;
const $ = (id) => root.getElementById(id);
const close = () => { host.remove(); document.removeEventListener("keydown", onKey); };
const onKey = (e) => { if (e.key === "Escape") close(); };
document.addEventListener("keydown", onKey);
$("close").onclick = close;
root.querySelector(".bg").addEventListener("click", (e) => { if (e.target.classList.contains("bg")) close(); });
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (iso) => iso ? new Date(iso).toLocaleString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const rel = (iso) => {
const diff = Date.parse(iso) - Date.now(), abs = Math.abs(diff);
const h = Math.round(abs / 36e5), d = Math.round(abs / 864e5);
const vi = h < 48 ? h + " giờ" : d + " ngày", en = h < 48 ? h + " h" : d + " days";
return diff >= 0 ? "còn " + vi + " · in " + en : "trễ " + vi + " · " + en + " ago";
};
const today = (iso) => iso && new Date(iso).toDateString() === new Date().toDateString();
const ORDER = { overdue: 0, upcoming: 1, nodate: 2, closed: 3 };
const LABEL = { overdue: "Quá hạn · Overdue", upcoming: "Sắp tới · Upcoming", nodate: "Chưa có hạn · No due date", closed: "Đã đóng · Closed" };
let data;
try {
data = await collectUnfinishedWork();
} catch (e) {
data = { ok: false, message: String(e && e.message || e) };
}
if (!data.ok) {
$("meta").textContent = "";
$("body").innerHTML = data.reason === "not_signed_in"
? `<div class="msg err"><b>Chưa đăng nhập.</b> Hãy đăng nhập LMS bằng tài khoản học sinh rồi bấm lại bookmark.<br><b>Not signed in.</b> Sign in to the LMS with the student account, then click the bookmark again.</div>`
: `<div class="msg err"><b>Lỗi / Error:</b> ${esc(data.message)}</div>`;
return;
}
const subjects = [...new Map(data.courses.map((c) => [c.id, c])).values()].sort((a, b) => a.subject.localeCompare(b.subject, "vi"));
$("body").innerHTML = `
<div class="cards">
<button class="card overdue" data-cat="overdue"><b id="n-overdue"></b><span>Quá hạn<br><small>Overdue – can still submit</small></span></button>
<button class="card upcoming" data-cat="upcoming"><b id="n-upcoming"></b><span>Sắp tới<br><small>Upcoming</small></span></button>
<button class="card nodate" data-cat="nodate"><b id="n-nodate"></b><span>Chưa có hạn<br><small>No due date – mostly practice, hidden</small></span></button>
<button class="card closed" data-cat="closed"><b id="n-closed"></b><span>Đã đóng<br><small>Closed – missed, hidden</small></span></button>
</div>
<div class="charts"><div class="chart" id="ch-done"></div><div class="chart" id="ch-perf"></div><div class="chart subj" id="ch-subj" hidden></div></div>
<p class="hint">Danh sách chính chỉ gồm bài quá hạn và sắp tới; bấm ô "Chưa có hạn" hoặc "Đã đóng" để xem thêm. · The main list shows only overdue and upcoming work; click the "No due date" or "Closed" card to see those. Many no-due-date items are optional practice.</p>
<div class="filters">
<input type="search" id="q" placeholder="Tìm bài… / Search…">
<select id="subj"><option value="">Tất cả môn / All subjects</option>${subjects.map((c) => `<option value="${c.id}">${esc(c.subject)}</option>`).join("")}</select>
<label><input type="checkbox" id="offline"> Hiện bài không nộp online / Show non-online items</label>
<label id="old-wrap"><input type="checkbox" id="old"> Hiện bài cũ, hạn trước năm học này (<span id="n-old">0</span>) / Show items due before this school year</label>
<label><input type="checkbox" id="group"> Nhóm theo môn / Group by subject</label>
<label><input type="checkbox" id="graded" checked> Hiện điểm đã chấm / Show graded work</label>
</div>
<div id="list"></div>
<div id="glist"></div>
<div id="errs"></div>
<div class="foot">Chỉ đọc, không nộp hay thay đổi gì. · Read-only: nothing is submitted or changed. Links open in a new tab. · Phiên bản / version 2026.12.05 · tariusagi.github.io/vinschool-lms-tools</div>`;
$("meta").textContent = `Cập nhật / Updated ${fmt(data.collectedAt)} · ${data.courses.length} môn / courses · ${data.doneCount} bài đã xong / items done`;
const graded = data.graded || [];
let cat = null;
const visible = () => {
const q = $("q").value.trim().toLocaleLowerCase("vi"), s = $("subj").value, off = $("offline").checked, old = $("old").checked;
return data.items
.filter((i) => cat ? i.category === cat : (i.category === "overdue" || i.category === "upcoming"))
.filter((i) => off || !i.offline)
.filter((i) => old || !i.old)
.filter((i) => !s || String(i.courseId) === s)
.filter((i) => !q || (i.name + " " + i.subject).toLocaleLowerCase("vi").includes(q))
.sort((a, b) => ORDER[a.category] - ORDER[b.category] || (a.due ? Date.parse(a.due) : Infinity) - (b.due ? Date.parse(b.due) : Infinity) || a.subject.localeCompare(b.subject, "vi"));
};
const row = (i) => {
const b = [`<span class="badge ${i.category}-b">${LABEL[i.category]}</span>`];
if (i.category !== "closed" && today(i.due)) b.push(`<span class="badge today">Hạn hôm nay · Due today</span>`);
if (i.old) b.push(`<span class="badge note">Năm học trước · Previous school year</span>`);
if (i.missing) b.push(`<span class="badge overdue-b">Thiếu · Missing</span>`);
if (i.offline) b.push(`<span class="badge note">Không nộp online · Not online</span>`);
if (i.external) b.push(`<span class="badge note">Công cụ ngoài · External tool</span>`);
const type = i.quiz ? "Kiểm tra · Quiz" : i.external ? "Công cụ ngoài · Tool" : "Bài tập · Assignment";
const when = i.due ? `${esc(fmt(i.due))}<small>${esc(rel(i.due))}</small>` : i.lock ? `<small>Đóng / closes ${esc(fmt(i.lock))}</small>` : `<small>—</small>`;
return `<tr><td class="nowrap">${esc(i.subject)}</td><td><a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.name)}</a><br>${b.join("")}</td><td class="nowrap">${when}</td><td>${i.points != null ? esc(i.points) : ""}</td><td><span class="badge type">${type}</span></td></tr>`;
};
const table = (items) => `<table><thead><tr><th>Môn · Subject</th><th>Bài · Item</th><th>Hạn nộp · Due</th><th>Điểm · Pts</th><th>Loại · Type</th></tr></thead><tbody>${items.map(row).join("")}</tbody></table>`;
const num = (x) => Number(x).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const gWhen = (g) => Date.parse(g.gradedAt || g.due || 0) || 0;
const gVisible = () => {
const q = $("q").value.trim().toLocaleLowerCase("vi"), s = $("subj").value, old = $("old").checked;
return graded
.filter((g) => old || !g.old)
.filter((g) => !s || String(g.courseId) === s)
.filter((g) => !q || (g.name + " " + g.subject).toLocaleLowerCase("vi").includes(q))
.sort((a, b) => gWhen(b) - gWhen(a));
};
const gRow = (g) => {
const b = [];
if (g.excused) b.push(`<span class="badge note">Được miễn · Excused</span>`);
if (g.late) b.push(`<span class="badge nodate-b">Nộp muộn · Late</span>`);
if (g.old) b.push(`<span class="badge note">Năm học trước · Previous school year</span>`);
const type = g.quiz ? "Kiểm tra · Quiz" : g.external ? "Công cụ ngoài · Tool" : "Bài tập · Assignment";
let sc = "—";
if (g.score != null) {
sc = g.points ? `${num(g.score)} / ${num(g.points)}` : num(g.score);
if (g.points > 0) {
const p = Math.round((g.score / g.points) * 100);
sc += `<span class="pct ${p >= 80 ? "hi" : p >= 50 ? "mid" : "lo"}">${p}%</span>`;
}
if (g.grade != null && String(g.grade) !== String(g.score) && !/^[\d.]+%?$/.test(g.grade)) sc += `<small>${esc(g.grade)}</small>`;
}
const when = g.gradedAt ? esc(fmt(g.gradedAt)) : g.due ? `<small>Hạn / due ${esc(fmt(g.due))}</small>` : "<small>—</small>";
return `<tr><td class="nowrap">${esc(g.subject)}</td><td><a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.name)}</a>${b.length ? "<br>" + b.join("") : ""}</td><td class="nowrap">${when}</td><td class="sc">${sc}</td><td><span class="badge type">${type}</span></td></tr>`;
};
const gTable = (gs) => `<table><thead><tr><th>Môn · Subject</th><th>Bài · Item</th><th>Ngày chấm · Graded</th><th>Điểm · Score</th><th>Loại · Type</th></tr></thead><tbody>${gs.map(gRow).join("")}</tbody></table>`;
const renderGraded = () => {
if (!$("graded").checked) { $("glist").innerHTML = ""; return; }
const gs = gVisible();
const scored = gs.filter((g) => g.score != null && g.points > 0);
const avg = scored.length ? Math.round(scored.reduce((t, g) => t + g.score / g.points, 0) / scored.length * 100) : null;
let html = `<div class="gh"><h2>Điểm đã chấm · Graded work (${gs.length})</h2><small>Mới nhất trước${avg != null ? ` · Trung bình / average ${avg}%` : ""} · Newest first. Chỉ gồm điểm giáo viên đã công bố. · Only scores the teacher has released.</small></div>`;
if (!gs.length) html += `<div class="empty">Chưa có bài nào được chấm điểm. · No graded work yet.</div>`;
else if ($("group").checked) {
const m = new Map();
gs.forEach((g) => { if (!m.has(g.subject)) m.set(g.subject, []); m.get(g.subject).push(g); });
html += [...m].sort((a, b) => a[0].localeCompare(b[0], "vi")).map(([s, its]) => `<h2>${esc(s)} (${its.length})</h2>${gTable(its)}`).join("");
} else html += gTable(gs);
$("glist").innerHTML = html;
};
let showSubj = false;
const renderCharts = (n) => {
const parts = [["overdue", "Quá hạn · Overdue", "#c53030"], ["upcoming", "Sắp tới · Upcoming", "#2b6cb0"], ["closed", "Đã đóng · Closed", "#718096"]];
const tot = parts.reduce((t, [k]) => t + n[k], 0);
const pc = (k) => tot ? Math.round(n[k] / tot * 100) : 0;
$("ch-done").innerHTML = `<h3>Tiến độ · Completion<small>${tot} bài chưa xong · unfinished items</small></h3>
<div class="bar">${parts.filter(([k]) => n[k]).map(([k, l]) => `<i class="${k}" style="flex:${n[k]}" title="${l}: ${n[k]}">${pc(k) >= 6 ? n[k] : ""}</i>`).join("")}</div>
<div class="legend">${parts.map(([k, l, c]) => `<span style="--c:${c}">${l}: <b>${n[k]}</b>${tot ? ` (${pc(k)}%)` : ""}</span>`).join("")}</div>`;
const old = $("old").checked;
const sc = graded.filter((g) => (old || !g.old) && g.score != null && g.points > 0);
const avg = sc.length ? Math.round(sc.reduce((t, g) => t + g.score / g.points, 0) / sc.length * 100) : null;
const cls = avg >= 80 ? "hi" : avg >= 50 ? "mid" : "lo";
$("ch-perf").innerHTML = `<h3>Kết quả · Performance<small>${sc.length} bài đã chấm · graded</small></h3>` + (avg == null
? `<div class="legend">Chưa có điểm. · No grades yet.</div>`
: `<div class="perf"><b class="${cls}">${avg}%</b><div class="bar"><i class="${cls}" style="width:${Math.min(avg, 100)}%"></i></div></div>
<div class="legend">Điểm trung bình (% điểm tối đa) · Average score, % of max points</div>
<button class="more" id="more">${showSubj ? "Ẩn chi tiết · Hide details ▴" : "Chi tiết theo môn · Details ▾"}</button>`);
const bySubj = new Map();
sc.forEach((g) => { const t = bySubj.get(g.subject) || { sum: 0, n: 0 }; t.sum += g.score / g.points; t.n++; bySubj.set(g.subject, t); });
const rows = [...bySubj].map(([name, t]) => ({ name, n: t.n, p: Math.round(t.sum / t.n * 100) })).sort((a, b) => b.p - a.p || a.name.localeCompare(b.name, "vi"));
$("ch-subj").hidden = !(showSubj && avg != null);
$("ch-subj").innerHTML = `<h3>Kết quả theo môn · Performance by subject<small>${rows.length} môn · subjects</small></h3>` + rows.map((r) => {
const c = r.p >= 80 ? "hi" : r.p >= 50 ? "mid" : "lo";
return `<div class="srow"><span>${esc(r.name)}</span><div class="bar"><i class="${c}" style="width:${Math.min(r.p, 100)}%"></i></div><span><b>${r.p}%</b> · ${r.n} bài</span></div>`;
}).join("");
if ($("more")) $("more").onclick = () => { showSubj = !showSubj; renderCharts(n); };
};
const render = () => {
const off = $("offline").checked, old = $("old").checked, n = { overdue: 0, upcoming: 0, nodate: 0, closed: 0 };
let nOld = 0;
data.items.forEach((i) => {
if (!off && i.offline) return;
if (i.old) nOld++;
if (old || !i.old) n[i.category]++;
});
graded.forEach((g) => { if (g.old) nOld++; });
$("n-old").textContent = nOld;
$("old-wrap").style.display = nOld ? "" : "none";
Object.keys(n).forEach((k) => { $("n-" + k).textContent = n[k]; });
renderCharts(n);
root.querySelectorAll(".card").forEach((c) => c.classList.toggle("on", c.dataset.cat === cat));
const items = visible();
if (!items.length) {
$("list").innerHTML = `<div class="empty">Không có bài nào phù hợp. 🎉 Nothing matches.</div>`;
} else if ($("group").checked) {
const g = new Map();
items.forEach((i) => { if (!g.has(i.subject)) g.set(i.subject, []); g.get(i.subject).push(i); });
$("list").innerHTML = [...g].sort((a, b) => a[0].localeCompare(b[0], "vi")).map(([s, its]) => `<h2>${esc(s)} (${its.length})</h2>${table(its)}`).join("");
} else {
$("list").innerHTML = table(items);
}
renderGraded();
$("errs").innerHTML = data.errors.length
? `<div class="msg err"><b>Không đọc được / Could not read:</b> ${data.errors.map((e) => esc(e.course) + " (" + esc(e.message) + ")").join("; ")}</div>` : "";
};
root.querySelectorAll(".card").forEach((c) => c.addEventListener("click", () => { cat = cat === c.dataset.cat ? null : c.dataset.cat; render(); }));
["q", "subj", "offline", "old", "group", "graded"].forEach((id) => $(id).addEventListener("input", render));
let reportOn = false, reportMounted = false;
$("rep").hidden = false;
$("rep").onclick = () => {
reportOn = !reportOn;
if (reportOn && !reportMounted) { vsMountReport($("rbody"), data); reportMounted = true; }
$("body").hidden = reportOn;
$("rbody").hidden = !reportOn;
$("csv").hidden = reportOn;
$("rep").textContent = reportOn ? "☰ Danh sách / List" : "📊 Báo cáo / Report";
root.querySelector(".bg").scrollTop = 0;
};
$("csv").hidden = false;
$("csv").onclick = () => {
const qq = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
const lines = [["Subject", "Item", "Status", "Due", "Points", "Missing", "Online", "Link"].join(",")]
.concat(visible().map((i) => [i.subject, i.name, LABEL[i.category], i.due ? fmt(i.due) : "", i.points, i.missing ? "yes" : "", i.offline ? "no" : "yes", i.url].map(qq).join(",")));
const a = document.createElement("a");
a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
a.download = "unfinished-work-" + new Date().toISOString().slice(0, 10) + ".csv";
root.appendChild(a); a.click(); a.remove();
};
render();
}
await vsShowUnfinished();
})().catch(e=>alert('Lỗi / Error: '+(e&&e.message||e)));
