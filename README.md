# Vinschool LMS tools

Unofficial tools made by a parent to make the Vinschool LMS (`lms.vinschool.edu.vn`,
built on Canvas) easier for families to follow. **Not affiliated with Vinschool.**

## 👉 Phụ huynh: xem hướng dẫn cài đặt tại đây

**https://tariusagi.github.io/vinschool-lms-tools/**

Một nút bấm trên trình duyệt máy tính giúp xem tất cả bài **quá hạn** và **sắp đến hạn**
của con ở mọi môn, cùng **điểm các bài đã chấm**, chỉ trong một bảng. Miễn phí, chỉ đọc, không cần cài phần mềm.

## What's here

| Folder | What it is |
|---|---|
| [`bookmarklet/`](bookmarklet) | The "LMS: Bài chưa xong" bookmarklet: one bookmark that lists unfinished work across all current courses, shown over the LMS page. This is what parents install. |
| [`docs/`](docs) | The public Vietnamese setup guide, served by GitHub Pages. Generated; do not edit by hand. |
| [`unfinished-work-extension/`](unfinished-work-extension) | The same tool as a Chrome extension (Manifest V3), for browsers that allow unpacked extensions. See its README. |

## How it works

- It runs **inside the LMS page**, using the session the browser already has. No password is asked for or stored.
- It makes only **GET** requests to the LMS's Canvas API (`/api/v1/courses`, `/api/v1/courses/:id/assignments?include[]=submission`). It never submits, starts a quiz, or changes anything.
- Nothing is sent anywhere else: no server, no analytics.
- An item is **finished** if it has been submitted, graded or excused. Unfinished items are grouped as overdue, upcoming, no due date and closed. No-due-date and closed items are hidden by default, because most no-due-date items are optional practice.
- Under the summary cards, two charts: a **completion** bar splitting unfinished work into overdue, upcoming and closed (in the card colours), and a **performance** bar with the average score as a percentage of maximum points. "Details" under the performance bar expands an average per subject, highest first.
- A **📊 Report** button switches to a school-year report: weekly (or monthly) completion rate (on time / late / missing, with a running rate) and average score (with a running average), summary tiles with the last 4 weeks against the 4 before, and a per-subject table with a score sparkline. Click a subject to chart it; Print / Save as PDF opens a printable copy. The report code is in `unfinished-work-extension/report.js`, shared by both tools.
- Below the unfinished list, a **graded work** section (shown by default, can be turned off) lists items with a released score, newest first: score / points, percentage, graded date, late flag, and the average percentage.

## Building

The collector code is shared: [`unfinished-work-extension/collector.js`](unfinished-work-extension/collector.js)
is used by both the extension and the bookmarklet.

After changing `collector.js`, `bookmarklet/overlay.js` or `bookmarklet/guide.template.html`, rebuild and commit the output:

```sh
node bookmarklet/build.js
```

This regenerates `docs/vs.js` (the full tool), `docs/index.html` (with the bookmark link embedded) and `bookmarklet/bookmarklet.txt`.
The version shown to users is the build date.

The bookmark is a small loader. Each click checks that the page is on the LMS, then loads the latest
`https://tariusagi.github.io/vinschool-lms-tools/vs.js` with a timestamp, so pushing a new `docs/vs.js`
updates every installed bookmark. Bookmarks installed before 5 December 2026 contain the whole tool and
do not update; those need to be dragged again once. Anyone who can push to this repository can change
the code that runs in parents' LMS sessions, so protect push access accordingly.

## Limits

- Ungraded quizzes and ungraded discussions are not Canvas assignments, so they are not listed.
- Items done through external tools may show as unfinished for a while.
- Only currently active courses are read.
- Items due before the current school year (1 August) are hidden by default: they are usually leftovers copied from last year's course. A checkbox shows them.
- The graded section shows only scores the teacher has released in Canvas. Unreleased scores, comments and overall course grades are not shown.
- Subject names are shortened from Vinschool's course-name formats; unknown formats fall back to the full name.
