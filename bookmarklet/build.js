// Builds the bookmarklet from the extension's collector plus overlay.js.
// Run from the repository root:  node bookmarklet/build.js
// Output:
//   docs/index.html           public setup guide (GitHub Pages) with the drag button
//   bookmarklet/bookmarklet.txt  the javascript: link on its own
const fs = require("fs");
const path = require("path");

const here = __dirname;
const root = path.join(here, "..");
const collector = fs.readFileSync(path.join(root, "unfinished-work-extension", "collector.js"), "utf8");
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
  "(async()=>{\n" + squeeze(collector) + "\n" + squeeze(overlay).replace(/__VERSION__/g, version) +
  "\nawait vsShowUnfinished();\n})().catch(e=>alert('Lỗi / Error: '+(e&&e.message||e)));";
const href = "javascript:" + encodeURIComponent(code);

// encodeURIComponent leaves no " < > & in the link, so it is safe inside an HTML attribute.
if (/["<>&]/.test(href)) throw new Error("bookmarklet link contains characters unsafe for HTML");

fs.writeFileSync(path.join(here, "bookmarklet.txt"), href);

const page = template.split("{{BOOKMARKLET_HREF}}").join(href).split("{{VERSION}}").join(version);
fs.mkdirSync(path.join(root, "docs"), { recursive: true });
fs.writeFileSync(path.join(root, "docs", "index.html"), page);
// GitHub Pages: serve files as they are, without Jekyll processing.
fs.writeFileSync(path.join(root, "docs", ".nojekyll"), "");

console.log(`version ${version}; bookmarklet ${href.length} characters; wrote docs/index.html and bookmarklet/bookmarklet.txt`);
