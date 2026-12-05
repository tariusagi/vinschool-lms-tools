// Results page: finds a signed-in LMS tab, runs collectUnfinishedWork()
// (from collector.js) inside it, and shows the list.

const LMS_ORIGIN = "https://lms.vinschool.edu.vn";
const CAT_ORDER = { overdue: 0, upcoming: 1, nodate: 2, closed: 3 };
const CAT_LABEL = {
  overdue: "Quá hạn · Overdue",
  upcoming: "Sắp tới · Upcoming",
  nodate: "Chưa có hạn · No due date",
  closed: "Đã đóng · Closed",
};

const state = { data: null, cat: null };
const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function fmtDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("vi-VN", {
    weekday: "short", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function relative(iso) {
  if (!iso) return "";
  const diff = Date.parse(iso) - Date.now();
  const abs = Math.abs(diff);
  const h = Math.round(abs / 36e5);
  const d = Math.round(abs / 864e5);
  const vi = h < 48 ? `${h} giờ` : `${d} ngày`;
  const en = h < 48 ? `${h} h` : `${d} days`;
  return diff >= 0 ? `còn ${vi} · in ${en}` : `trễ ${vi} · ${en} ago`;
}

function isToday(iso) {
  if (!iso) return false;
  const a = new Date(iso), b = new Date();
  return a.toDateString() === b.toDateString();
}

function showMessage(html, isError) {
  const m = $("message");
  m.innerHTML = html;
  m.classList.toggle("error", !!isError);
  m.classList.remove("hidden");
}

function hideMessage() { $("message").classList.add("hidden"); }

// Find an open LMS tab, or open one in the background and wait for it to load.
async function getLmsTab() {
  const tabs = await chrome.tabs.query({ url: LMS_ORIGIN + "/*" });
  if (tabs.length) return tabs[0];
  const tab = await chrome.tabs.create({ url: LMS_ORIGIN + "/", active: false });
  await new Promise((resolve) => {
    const listener = (id, info) => {
      if (id === tab.id && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    setTimeout(resolve, 20000);
  });
  return chrome.tabs.get(tab.id);
}

function notSignedIn() {
  showMessage(
    `<b>Chưa đăng nhập LMS.</b> Hãy mở LMS và đăng nhập bằng tài khoản học sinh, rồi bấm Làm mới.<br>
     <b>Not signed in to the LMS.</b> Open the LMS, sign in with the student account, then press Refresh.<br>
     <button id="open-lms">Mở LMS / Open LMS</button>`,
    true
  );
  $("open-lms").addEventListener("click", () => chrome.tabs.create({ url: LMS_ORIGIN + "/" }));
}

async function load() {
  $("refresh").disabled = true;
  $("meta").textContent = "Đang thu thập, khoảng 20 giây… Collecting, about 20 seconds…";
  hideMessage();
  try {
    const tab = await getLmsTab();
    if (!tab.url || !tab.url.startsWith(LMS_ORIGIN)) { notSignedIn(); return; }
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectUnfinishedWork,
    });
    const data = res && res.result;
    if (!data || !data.ok) {
      if (data && data.reason === "not_signed_in") notSignedIn();
      else showMessage(`<b>Lỗi / Error:</b> ${esc((data && data.message) || "unknown")}`, true);
      $("meta").textContent = "";
      return;
    }
    state.data = data;
    setupFilters();
    render();
  } catch (e) {
    // executeScript fails if the tab was redirected to the login site.
    if (/Cannot access|permission/i.test(String(e.message))) notSignedIn();
    else showMessage(`<b>Lỗi / Error:</b> ${esc(e.message || e)}`, true);
    $("meta").textContent = "";
  } finally {
    $("refresh").disabled = false;
  }
}

function setupFilters() {
  const sel = $("course");
  const current = sel.value;
  const subjects = [...new Map(state.data.courses.map((c) => [c.id, c])).values()]
    .sort((a, b) => a.subject.localeCompare(b.subject, "vi"));
  sel.innerHTML = `<option value="">Tất cả môn / All subjects</option>` +
    subjects.map((c) => `<option value="${c.id}">${esc(c.subject)}</option>`).join("");
  sel.value = current;
  ["summary", "charts", "filters", "hint"].forEach((id) => $(id).classList.remove("hidden"));
  $("csv").disabled = false;
  $("report-btn").disabled = false;
  if (document.body.classList.contains("report-mode")) vsMountReport($("report"), state.data);
  $("print").disabled = false;
}

function visibleItems() {
  const d = state.data;
  const q = $("search").value.trim().toLocaleLowerCase("vi");
  const course = $("course").value;
  const showClosed = $("show-closed").checked || state.cat === "closed";
  const showNodate = $("show-nodate").checked || state.cat === "nodate";
  const showOffline = $("show-offline").checked;
  const showOld = $("show-old").checked;
  return d.items
    .filter((i) => !state.cat || i.category === state.cat)
    .filter((i) => showClosed || i.category !== "closed")
    .filter((i) => showNodate || i.category !== "nodate")
    .filter((i) => showOffline || !i.offline)
    .filter((i) => showOld || !i.old)
    .filter((i) => !course || String(i.courseId) === course)
    .filter((i) => !q || (i.name + " " + i.subject).toLocaleLowerCase("vi").includes(q))
    .sort((a, b) =>
      CAT_ORDER[a.category] - CAT_ORDER[b.category] ||
      (a.due ? Date.parse(a.due) : Infinity) - (b.due ? Date.parse(b.due) : Infinity) ||
      a.subject.localeCompare(b.subject, "vi")
    );
}

function counts() {
  const showOffline = $("show-offline").checked;
  const showOld = $("show-old").checked;
  const c = { overdue: 0, upcoming: 0, nodate: 0, closed: 0, old: 0 };
  for (const i of state.data.items) {
    if (!showOffline && i.offline) continue;
    if (i.old) c.old++;
    if (showOld || !i.old) c[i.category]++;
  }
  for (const g of state.data.graded || []) if (g.old) c.old++;
  return c;
}

function row(i) {
  const badges = [`<span class="badge b-${i.category}">${CAT_LABEL[i.category]}</span>`];
  if (i.category !== "closed" && isToday(i.due)) badges.push(`<span class="badge b-today">Hạn hôm nay · Due today</span>`);
  if (i.old) badges.push(`<span class="badge b-note">Năm học trước · Previous school year</span>`);
  if (i.missing) badges.push(`<span class="badge b-overdue">Thiếu · Missing</span>`);
  if (i.offline) badges.push(`<span class="badge b-note">Không nộp online · Not submitted online</span>`);
  if (i.external) badges.push(`<span class="badge b-note">Công cụ ngoài · External tool, status may lag</span>`);
  const type = i.quiz ? "Kiểm tra · Quiz" : i.external ? "Công cụ ngoài · Tool" : "Bài tập · Assignment";
  const when = i.due
    ? `${esc(fmtDate(i.due))}<small>${esc(relative(i.due))}</small>`
    : i.lock ? `<small>Đóng / closes ${esc(fmtDate(i.lock))}</small>` : `<small>—</small>`;
  return `<tr>
    <td class="subject">${esc(i.subject)}</td>
    <td><a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.name)}</a><br>${badges.join("")}</td>
    <td class="when">${when}</td>
    <td>${i.points != null ? esc(i.points) : ""}</td>
    <td><span class="badge b-type">${type}</span></td>
  </tr>`;
}

function table(items) {
  return `<table>
    <thead><tr><th>Môn · Subject</th><th>Bài · Item</th><th>Hạn nộp · Due</th><th>Điểm · Pts</th><th>Loại · Type</th></tr></thead>
    <tbody>${items.map(row).join("")}</tbody>
  </table>`;
}

// Charts under the cards: overdue / upcoming / closed split, and the average grade.
let showSubj = false;
function renderCharts(c) {
  const parts = [["overdue", "Quá hạn · Overdue", "var(--red)"], ["upcoming", "Sắp tới · Upcoming", "var(--blue)"], ["closed", "Đã đóng · Closed", "var(--grey)"]];
  const tot = parts.reduce((t, [k]) => t + c[k], 0);
  const pc = (k) => (tot ? Math.round((c[k] / tot) * 100) : 0);
  $("ch-done").innerHTML = `<h3>Tiến độ · Completion<small>${tot} bài chưa xong · unfinished items</small></h3>
    <div class="bar">${parts.filter(([k]) => c[k]).map(([k, l]) =>
      `<i class="${k}" style="flex:${c[k]}" title="${l}: ${c[k]}">${pc(k) >= 6 ? c[k] : ""}</i>`).join("")}</div>
    <div class="legend">${parts.map(([k, l, col]) =>
      `<span style="--c:${col}">${l}: <b>${c[k]}</b>${tot ? ` (${pc(k)}%)` : ""}</span>`).join("")}</div>`;
  const showOld = $("show-old").checked;
  const scored = (state.data.graded || []).filter((g) => (showOld || !g.old) && g.score != null && g.points > 0);
  const avg = scored.length
    ? Math.round((scored.reduce((t, g) => t + g.score / g.points, 0) / scored.length) * 100) : null;
  const cls = avg >= 80 ? "hi" : avg >= 50 ? "mid" : "lo";
  $("ch-perf").innerHTML = `<h3>Kết quả · Performance<small>${scored.length} bài đã chấm · graded</small></h3>` + (avg == null
    ? `<div class="legend">Chưa có điểm. · No grades yet.</div>`
    : `<div class="perf"><b class="${cls}">${avg}%</b><div class="bar"><i class="${cls}" style="width:${Math.min(avg, 100)}%"></i></div></div>
    <div class="legend">Điểm trung bình (% điểm tối đa) · Average score, % of max points</div>
    <button class="more" id="more">${showSubj ? "Ẩn chi tiết · Hide details ▴" : "Chi tiết theo môn · Details ▾"}</button>`);
  // Per-subject averages, highest first.
  const bySubj = new Map();
  for (const g of scored) {
    const t = bySubj.get(g.subject) || { sum: 0, n: 0 };
    t.sum += g.score / g.points; t.n++;
    bySubj.set(g.subject, t);
  }
  const rows = [...bySubj].map(([name, t]) => ({ name, n: t.n, p: Math.round((t.sum / t.n) * 100) }))
    .sort((a, b) => b.p - a.p || a.name.localeCompare(b.name, "vi"));
  $("ch-subj").classList.toggle("hidden", !(showSubj && avg != null));
  $("ch-subj").innerHTML = `<h3>Kết quả theo môn · Performance by subject<small>${rows.length} môn · subjects</small></h3>` +
    rows.map((r) => {
      const k = r.p >= 80 ? "hi" : r.p >= 50 ? "mid" : "lo";
      return `<div class="srow"><span>${esc(r.name)}</span><div class="bar"><i class="${k}" style="width:${Math.min(r.p, 100)}%"></i></div><span><b>${r.p}%</b> · ${r.n} bài</span></div>`;
    }).join("");
  if ($("more")) $("more").onclick = () => { showSubj = !showSubj; renderCharts(c); };
}

function render() {
  const d = state.data;
  const c = counts();
  for (const k of Object.keys(c)) $("n-" + k).textContent = c[k];
  $("old-wrap").style.display = c.old ? "" : "none";
  renderCharts(c);
  document.querySelectorAll(".card").forEach((b) => b.classList.toggle("active", b.dataset.cat === state.cat));

  $("meta").textContent =
    `Cập nhật / Updated ${fmtDate(d.collectedAt)} · ${d.courses.length} môn / courses · ` +
    `${d.doneCount} bài đã xong / items done`;

  const items = visibleItems();
  const list = $("list");
  if (!items.length) {
    list.innerHTML = `<div class="empty">Không có bài nào phù hợp. 🎉 Nothing matches these filters.</div>`;
  } else if ($("group").checked) {
    const groups = new Map();
    for (const i of items) {
      if (!groups.has(i.subject)) groups.set(i.subject, []);
      groups.get(i.subject).push(i);
    }
    list.innerHTML = [...groups.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], "vi"))
      .map(([s, its]) => `<h2 class="group">${esc(s)} (${its.length})</h2>${table(its)}`)
      .join("");
  } else {
    list.innerHTML = table(items);
  }

  renderGraded();

  const errs = $("errors");
  if (d.errors.length) {
    errs.innerHTML = `<b>Không đọc được một số môn / Some courses could not be read:</b><ul>` +
      d.errors.map((e) => `<li>${esc(e.course)}: ${esc(e.message)}</li>`).join("") + `</ul>`;
    errs.classList.remove("hidden");
  } else {
    errs.classList.add("hidden");
  }
}

// Graded work: newest first, using the same search / subject / old-item filters.
function num(x) { return Number(x).toLocaleString("vi-VN", { maximumFractionDigits: 2 }); }
function gradedWhen(g) { return Date.parse(g.gradedAt || g.due || 0) || 0; }

function visibleGraded() {
  const q = $("search").value.trim().toLocaleLowerCase("vi");
  const course = $("course").value;
  const showOld = $("show-old").checked;
  return (state.data.graded || [])
    .filter((g) => showOld || !g.old)
    .filter((g) => !course || String(g.courseId) === course)
    .filter((g) => !q || (g.name + " " + g.subject).toLocaleLowerCase("vi").includes(q))
    .sort((a, b) => gradedWhen(b) - gradedWhen(a));
}

function gradedRow(g) {
  const badges = [];
  if (g.excused) badges.push(`<span class="badge b-note">Được miễn · Excused</span>`);
  if (g.late) badges.push(`<span class="badge b-nodate">Nộp muộn · Late</span>`);
  if (g.old) badges.push(`<span class="badge b-note">Năm học trước · Previous school year</span>`);
  const type = g.quiz ? "Kiểm tra · Quiz" : g.external ? "Công cụ ngoài · Tool" : "Bài tập · Assignment";
  let score = "—";
  if (g.score != null) {
    score = g.points ? `${num(g.score)} / ${num(g.points)}` : num(g.score);
    if (g.points > 0) {
      const p = Math.round((g.score / g.points) * 100);
      score += `<span class="pct ${p >= 80 ? "hi" : p >= 50 ? "mid" : "lo"}">${p}%</span>`;
    }
    // Letter or pass/fail grades are shown under the score.
    if (g.grade != null && String(g.grade) !== String(g.score) && !/^[\d.]+%?$/.test(g.grade)) {
      score += `<small>${esc(g.grade)}</small>`;
    }
  }
  const when = g.gradedAt ? esc(fmtDate(g.gradedAt))
    : g.due ? `<small>Hạn / due ${esc(fmtDate(g.due))}</small>` : `<small>—</small>`;
  return `<tr>
    <td class="subject">${esc(g.subject)}</td>
    <td><a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.name)}</a>${badges.length ? "<br>" + badges.join("") : ""}</td>
    <td class="when">${when}</td>
    <td class="score">${score}</td>
    <td><span class="badge b-type">${type}</span></td>
  </tr>`;
}

function gradedTable(items) {
  return `<table>
    <thead><tr><th>Môn · Subject</th><th>Bài · Item</th><th>Ngày chấm · Graded</th><th>Điểm · Score</th><th>Loại · Type</th></tr></thead>
    <tbody>${items.map(gradedRow).join("")}</tbody>
  </table>`;
}

function renderGraded() {
  const box = $("graded");
  if (!$("show-graded").checked) { box.innerHTML = ""; return; }
  const items = visibleGraded();
  const scored = items.filter((g) => g.score != null && g.points > 0);
  const avg = scored.length
    ? Math.round((scored.reduce((t, g) => t + g.score / g.points, 0) / scored.length) * 100) : null;
  let html = `<div class="graded-head"><h2>Điểm đã chấm · Graded work (${items.length})</h2>
    <small>Mới nhất trước${avg != null ? ` · Trung bình / average ${avg}%` : ""} · Newest first.
    Chỉ gồm điểm giáo viên đã công bố. · Only scores the teacher has released.</small></div>`;
  if (!items.length) {
    html += `<div class="empty">Chưa có bài nào được chấm điểm. · No graded work yet.</div>`;
  } else if ($("group").checked) {
    const groups = new Map();
    for (const g of items) {
      if (!groups.has(g.subject)) groups.set(g.subject, []);
      groups.get(g.subject).push(g);
    }
    html += [...groups.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], "vi"))
      .map(([s, its]) => `<h2 class="group">${esc(s)} (${its.length})</h2>${gradedTable(its)}`)
      .join("");
  } else {
    html += gradedTable(items);
  }
  box.innerHTML = html;
}

function exportCsv() {
  const items = visibleItems();
  const cols = ["Subject", "Item", "Status", "Due", "Points", "Missing", "Online", "Link"];
  const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
  const lines = [cols.join(",")].concat(items.map((i) => [
    i.subject, i.name, CAT_LABEL[i.category], i.due ? fmtDate(i.due) : "",
    i.points, i.missing ? "yes" : "", i.offline ? "no" : "yes", i.url,
  ].map(q).join(",")));
  // The BOM makes Excel read Vietnamese characters correctly.
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `unfinished-work-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

document.querySelectorAll(".card").forEach((b) =>
  b.addEventListener("click", () => {
    state.cat = state.cat === b.dataset.cat ? null : b.dataset.cat;
    render();
  })
);
["search", "course", "show-nodate", "show-closed", "show-offline", "show-old", "group", "show-graded"].forEach((id) =>
  $(id).addEventListener("input", () => state.data && render())
);
$("refresh").addEventListener("click", load);
$("csv").addEventListener("click", exportCsv);
$("print").addEventListener("click", () => window.print());
// Report view: charts from report.js in place of the list.
$("report-btn").addEventListener("click", () => {
  const on = document.body.classList.toggle("report-mode");
  if (on) vsMountReport($("report"), state.data);
  $("report").classList.toggle("hidden", !on);
  $("report-btn").textContent = on ? "☰ Danh sách / List" : "📊 Báo cáo / Report";
  $("csv").classList.toggle("hidden", on);
  $("print").classList.toggle("hidden", on);
});

load();
