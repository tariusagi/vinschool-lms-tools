// This function is injected into a signed-in lms.vinschool.edu.vn tab with
// chrome.scripting.executeScript, so its fetch calls go to the same origin and
// carry the session cookie. It must stay self-contained: it cannot use anything
// defined outside its own body.
//
// Besides unfinished work it also returns graded work (score and points).
//
// It only makes GET requests to the Canvas API. It never submits, starts a quiz,
// or changes anything.
async function collectUnfinishedWork() {
  const base = location.origin;
  const now = Date.now();
  // The school year starts on 1 August: from August on it is this year's,
  // before August it began last year. Items due before then are usually
  // leftovers copied from last year's course, not real homework.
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
    // Some Canvas servers prefix JSON with this anti-hijacking guard.
    if (text.startsWith("while(1);")) text = text.slice(9);
    return { data: JSON.parse(text), link: res.headers.get("Link") || "" };
  }

  // Follows Canvas pagination (Link: <...>; rel="next").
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

  // Short subject name from a Vinschool course name. Known formats:
  //   secondary/high school: "GV01-TOÁN-6-THCS-CAMPUS-2026 - 2027" -> "Toán"
  //   primary:               "4A01-LỊCH SỬ-ĐỊA LÍ-GV01-TiH.T00"   -> "Lịch sử-địa lí"
  // Anything else: the name without a "[...]" prefix or a trailing school year.
  function subjectOf(name) {
    if (/THÔNG BÁO/i.test(name)) return "Thông báo – Sự kiện (toàn trường)";
    const m =
      name.match(/^[A-Z0-9]+-(.+?)-(?:STAGE\s*)?\d+-(?:THCS|THPT|TH)\b/i) ||
      name.match(/^\d+[A-Z]\d+-(.+)-[A-Z]+\d+-[A-Z]/i) ||
      name.match(/^([^-\[]+?)-\s*K?\d+-[A-Z]/i); // "ÂM NHẠC-5-GV01-TiH.T00"
    let s = m ? m[1] : name
      .replace(/^\[[^\]]*\]\s*/, "")
      .replace(/[-\s]*\d{4}\s*-\s*\d{4}\s*$/, "");
    // Only re-case names written in capitals; keep names like "Phòng Giáo vụ".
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

      // Finished: submitted, graded (even if the teacher entered the score),
      // or excused.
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
        // Every finished item with its due date, for the report's completion rate.
        done.push({
          courseId: c.id,
          subject: subjectOf(c.name),
          due: a.due_at,
          submittedAt: s.submitted_at || null,
          late: s.late === true,
          excused: s.excused === true,
          offline,
        });
        // Graded work with a visible score (Canvas hides scores the teacher
        // has not released yet), or excused work.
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

  // A few courses at a time, to stay gentle on the server.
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
