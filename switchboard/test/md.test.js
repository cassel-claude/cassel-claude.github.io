import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown as md } from "../public/md.js";

test("HTML in agent output is shown as text, never as markup", () => {
  const evil = [
    '<img src=x onerror="alert(1)">',
    "<script>alert(1)</script>",
    '[click](javascript:alert(1))',
    '[x](https://ok.com" onmouseover="alert(1))',
    "```\n</code></pre><script>alert(1)</script>\n```",
    "`<b>`",
    '**<svg onload=alert(1)>**',
    "> <iframe src=//evil>",
    "- <a href=javascript:alert(1)>x</a>",
    'https://a.com/"><script>alert(1)</script>',
  ];
  for (const src of evil) {
    const html = md(src);
    assert.ok(!/<(script|img|iframe|svg|b)[\s>]/i.test(html), `${src} → ${html}`);
    assert.ok(!/href="(?!https?:\/\/)/.test(html), `${src} → ${html}`);
    for (const a of html.matchAll(/<a [^>]*>/g)) assert.match(a[0], /^<a href="https?:\/\/[^"]*" target="_blank" rel="noopener noreferrer nofollow">$/);
    assert.ok(!/<[a-z]+[^>]*\son\w+=/i.test(html), `${src} → ${html}`);
  }
});

test("common chat formatting", () => {
  assert.equal(md("Hello **world** and *you*"), "<p>Hello <strong>world</strong> and <em>you</em></p>");
  assert.equal(md("line one\nline two\n\nnew para"), "<p>line one<br>line two</p><p>new para</p>");
  assert.equal(md("## Title"), "<h3>Title</h3>");
  assert.equal(md("- a\n- b **c**"), "<ul><li>a</li><li>b <strong>c</strong></li></ul>");
  assert.equal(md("3. x\n4. y"), '<ol start="3"><li>x</li><li>y</li></ol>');
  assert.equal(md("```js\nif (a < b) {}\n```"), "<pre><code>if (a &lt; b) {}</code></pre>");
  assert.equal(md("use `a*b*c` here"), "<p>use <code>a*b*c</code> here</p>");
  assert.equal(md("> quoted"), "<blockquote><p>quoted</p></blockquote>");
  assert.equal(md("---"), "<hr>");
  assert.equal(md("snake_case_name stays"), "<p>snake_case_name stays</p>");
});

test("links: markdown and bare URLs, trailing punctuation left out", () => {
  assert.equal(md("[docs](https://x.ai/api)"), '<p><a href="https://x.ai/api" target="_blank" rel="noopener noreferrer nofollow">docs</a></p>');
  assert.equal(md("see https://a.com/b?c=1&d=2."), '<p>see <a href="https://a.com/b?c=1&amp;d=2" target="_blank" rel="noopener noreferrer nofollow">https://a.com/b?c=1&amp;d=2</a>.</p>');
  assert.match(md("Sources:\n- [B](https://b.com)"), /<li><a href="https:\/\/b\.com"/);
});
