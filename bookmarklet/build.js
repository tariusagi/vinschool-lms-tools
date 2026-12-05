// Builds the bookmarklet from the extension's collector plus overlay.js.
// Run from the repository root:  node bookmarklet/build.js
// Output:
//   docs/vs.js                   the full tool, served by GitHub Pages
//   docs/index.html              public setup guide (GitHub Pages) with the drag button
//   bookmarklet/bookmarklet.txt  the javascript: link on its own
// The bookmark itself is a small loader: each click loads the latest docs/vs.js,
// so parents get updates without replacing the bookmark.
const fs = require("fs");
const path = require("path");

const here = __dirname;
const root = path.join(here, "..");
const collector = fs.readFileSync(path.join(root, "unfinished-work-extension", "collector.js"), "utf8");
const report = fs.readFileSync(path.join(root, "unfinished-work-extension", "report.js"), "utf8");
const overlay = fs.readFileSync(path.join(here, "overlay.js"), "utf8");
const template = fs.readFileSync(path.join(here, "guide.template.html"), "utf8");

// Version = build date, shown in the guide and at the bottom of the results panel.
const d = new Date();
const version = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

// Light minify: drop comments and indentation, keep line breaks (safe with ASI).
function squeeze(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("//"))
    .join("\n");
}

const code =
  "(async()=>{\n" + squeeze(collector) + "\n" + squeeze(report) + "\n" + squeeze(overlay).replace(/__VERSION__/g, version) +
  "\nawait vsShowUnfinished();\n})().catch(e=>alert('Lỗi / Error: '+(e&&e.message||e)));";
const SITE = "https://tariusagi.github.io/vinschool-lms-tools/";
const LMS = "https://lms.vinschool.edu.vn";
// The loader checks the site before loading anything, and adds a timestamp so a cached copy is never used.
const loader =
  `(()=>{var L="${LMS}";if(location.origin!==L){` +
  `if(confirm("Hãy mở LMS Vinschool và đăng nhập trước, rồi bấm lại bookmark này.\\nOpen the Vinschool LMS and sign in first, then click this bookmark again.\\n\\nMở LMS ngay? / Open the LMS now?"))location.href=L+"/";return}` +
  `var s=document.createElement("script");s.src="${SITE}vs.js?t="+Date.now();` +
  `s.onerror=function(){alert("Không tải được công cụ. Hãy kiểm tra kết nối mạng rồi thử lại.\\nCould not load the tool. Check the internet connection and try again.")};` +
  `document.body.appendChild(s)})()`;
const href = "javascript:" + encodeURIComponent(loader);

// encodeURIComponent leaves no " < > & in the link, so it is safe inside an HTML attribute.
if (/["<>&]/.test(href)) throw new Error("bookmarklet link contains characters unsafe for HTML");

fs.writeFileSync(path.join(here, "bookmarklet.txt"), href);

const page = template.split("{{BOOKMARKLET_HREF}}").join(href).split("{{VERSION}}").join(version);
fs.mkdirSync(path.join(root, "docs"), { recursive: true });
fs.writeFileSync(path.join(root, "docs", "index.html"), page);
fs.writeFileSync(path.join(root, "docs", "vs.js"), "/* Vinschool LMS tools " + version + ". Source: https://github.com/tariusagi/vinschool-lms-tools */\n" + code + "\n");
// GitHub Pages: serve files as they are, without Jekyll processing.
fs.writeFileSync(path.join(root, "docs", ".nojekyll"), "");

console.log(`version ${version}; loader ${href.length} characters; vs.js ${code.length} characters; wrote docs/vs.js, docs/index.html and bookmarklet/bookmarklet.txt`);
