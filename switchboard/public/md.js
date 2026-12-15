// Small, safe markdown → HTML. Every piece of input text is HTML-escaped before
// any tag is added, and only http(s) links are made, so agent output can't
// inject markup or script. Covers what chat replies use: paragraphs, headings,
// lists, quotes, fenced code, inline code, bold/italic/strike, links, rules.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = s => String(s).replace(/[&<>"']/g, c => ESC[c]);

const emphasis = s => s
  .replace(/\*\*(?=\S)([^*]*?\S)\*\*/g, "<strong>$1</strong>")
  .replace(/__(?=\S)([^_]*?\S)__/g, "<strong>$1</strong>")
  .replace(/(^|[^*\w])\*(?=\S)([^*\n]*?\S)\*(?![*\w])/g, "$1<em>$2</em>")
  .replace(/(^|[^_\w])_(?=\S)([^_\n]*?\S)_(?![_\w])/g, "$1<em>$2</em>")
  .replace(/~~(?=\S)([^~]*?\S)~~/g, "<del>$1</del>");

const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()"']*[^\s<>()"'.,;:!?\]*_])/g;
const anchor = (href, html) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow">${html}</a>`;

function text(raw) {
  let out = "";
  let last = 0;
  for (const m of raw.matchAll(LINK)) {
    out += emphasis(esc(raw.slice(last, m.index)));
    out += m[1] !== undefined ? anchor(m[2], emphasis(esc(m[1]))) : anchor(m[3], esc(m[3]));
    last = m.index + m[0].length;
  }
  return out + emphasis(esc(raw.slice(last)));
}

export function inline(raw) {
  return String(raw).split(/(`[^`\n]+`)/g)
    .map((part, i) => (i % 2 ? `<code>${esc(part.slice(1, -1))}</code>` : text(part)))
    .join("");
}

const FENCE = /^\s*(```|~~~)/;
const UL = /^\s*[-*+]\s+(.*)$/;
const OL = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

export function renderMarkdown(src) {
  const lines = String(src ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const fence = line.match(FENCE);
    if (fence) {
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      i++; // closing fence (or end of input)
      out.push(`<pre><code>${esc(body.join("\n"))}</code></pre>`);
      continue;
    }
    const h = line.match(HEADING);
    if (h) {
      const tag = h[1].length <= 2 ? "h3" : "h4";
      out.push(`<${tag}>${inline(h[2])}</${tag}>`);
      i++;
      continue;
    }
    if (RULE.test(line)) { out.push("<hr>"); i++; continue; }
    if (QUOTE.test(line)) {
      const body = [];
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].match(QUOTE)[1]);
      out.push(`<blockquote>${renderMarkdown(body.join("\n"))}</blockquote>`);
      continue;
    }
    const listKind = UL.test(line) ? "ul" : OL.test(line) ? "ol" : null;
    if (listKind) {
      const re = listKind === "ul" ? UL : OL;
      const items = [];
      const start = listKind === "ol" ? Number(line.match(OL)[1]) : 1;
      while (i < lines.length) {
        const m = lines[i].match(re);
        if (m) { items.push(listKind === "ul" ? m[1] : m[2]); i++; continue; }
        if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) { items[items.length - 1] += "\n" + lines[i].trim(); i++; continue; }
        break;
      }
      const startAttr = listKind === "ol" && start !== 1 ? ` start="${start}"` : "";
      out.push(`<${listKind}${startAttr}>${items.map(t => `<li>${t.split("\n").map(inline).join("<br>")}</li>`).join("")}</${listKind}>`);
      continue;
    }
    const para = [];
    while (
      i < lines.length && lines[i].trim() &&
      !FENCE.test(lines[i]) && !HEADING.test(lines[i]) && !QUOTE.test(lines[i]) &&
      !UL.test(lines[i]) && !OL.test(lines[i]) && !RULE.test(lines[i])
    ) para.push(lines[i++]);
    out.push(`<p>${para.map(inline).join("<br>")}</p>`);
  }
  return out.join("");
}
