# Vinschool LMS – Unfinished Work (Chrome extension)

Collects unfinished assignments and quizzes from every current course on
`lms.vinschool.edu.vn` into one list, using the account already signed in to Chrome.

## What it does

- Reads the current courses and their assignments from the LMS's own Canvas API.
- Treats an item as **finished** if it has been submitted, graded (even when the
  teacher entered the score directly), or excused. Everything else is unfinished.
- Sorts unfinished items into four groups:

  | Group | Meaning | Shown by default |
  |---|---|---|
  | **Quá hạn** (Overdue) | Due date passed, but the LMS still accepts it | Yes |
  | **Sắp tới** (Upcoming) | Due in the future | Yes |
  | **Chưa có hạn** (No due date) | No deadline. Mostly optional practice banks | No – click the card |
  | **Đã đóng** (Closed) | Lock date passed, can no longer be submitted | No – click the card |

- Under the cards, shows a **completion** bar (overdue / upcoming / closed, in the card
  colours) and a **performance** bar (average score as a % of maximum points); "Details" expands
  the average per subject.
- **📊 Báo cáo / Report** switches to a school-year report (`report.js`): completion rate
  and average score by week or month, a per-subject table, and Print / Save as PDF.
- Below that, lists **graded work** (shown by default; untick "Show graded work" to hide
  it): score / points with a colour-coded percentage, graded date, **Late** and **Excused**
  flags, newest first, plus the average percentage of the items shown.
- Marks items **Due today**, **Missing** (the LMS's own flag), **External tool**
  (status may lag), and **Not submitted online** (paper or in-class work, hidden by default).
- Filter by subject, search, group by subject, export to CSV (opens in Excel with
  Vietnamese characters intact), or print.

## Safety and privacy

- **Read-only.** It makes only GET requests. It never submits work, starts a quiz,
  accepts anything, or changes settings.
- **Nothing leaves your computer.** It talks only to `lms.vinschool.edu.vn`, using the
  session already open in Chrome. No passwords are stored, and there is no tracking.
- It can only see what the signed-in student account can see.

## Install (once)

1. Open `chrome://extensions` in the Chrome profile that is signed in to the LMS.
2. Turn on **Developer mode** (top-right switch).
3. Click **Load unpacked** and choose this folder:
   `C:\Projects\vschool-lms\unfinished-work-extension`
4. Optional: click the puzzle-piece icon in the toolbar and pin
   **Vinschool LMS – Unfinished Work**.

## Use

1. Make sure the LMS is signed in (open `https://lms.vinschool.edu.vn/` once).
2. Click the extension icon. A results tab opens and collects data, which takes about 20 seconds.
3. Click any item to open it in the LMS. Press **Refresh** to collect again.

If it says **not signed in**, open the LMS, sign in with the student account, and
press **Refresh**.

## Notes and limits

- "No due date" items are hidden because there are hundreds of them (for example,
  paired basic/advanced worksheets for every Toán lesson and over 100 English lesson
  quizzes loaded for the whole year). Ask the teacher which ones are expected.
- Ungraded quizzes and ungraded discussions are not Canvas assignments, so they
  are not listed.
- Items run through external tools may show as unfinished for a while after the
  student completes them.
- Past-year courses are not included; only currently active courses are read.
- Items due before the current school year (1 August) are hidden by default, because
  they are usually leftovers copied from last year's course. Tick
  "Show items due before this school year" to see them.
- Graded work only includes scores the teacher has released. Unreleased scores, comments
  and overall course grades are not shown.
- Times are shown in the computer's time zone (Vietnam time on a Vietnam-set PC).

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Extension definition (Manifest V3); permission only for `lms.vinschool.edu.vn` |
| `background.js` | Opens the results page when the icon is clicked |
| `collector.js` | Runs inside the LMS tab; reads courses and assignments via the API |
| `results.html`, `results.js`, `results.css` | The results page |
