import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("服务端正确渲染稳健阿尔法首页", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /<title>稳健阿尔法 · A股散户决策与风控<\/title>/);
  assert.match(html, /先控制回撤/);
  assert.match(html, /市场温度/);
  assert.match(html, /数据仅用于功能体验/);
  assert.match(html, /不构成证券推荐/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|react-loading-skeleton/);
});

test("包含完整的产品元数据与专属分享图", async () => {
  const response = await render();
  const html = await response.text();
  assert.match(html, /property="og:image" content="http:\/\/localhost:3000\/og.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  await access(new URL("../public/og.png", import.meta.url));
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /localStorage\.setItem\("steady-alpha-settings"/);
  assert.match(page, /回测不是预言/);
  assert.doesNotMatch(page, /_sites-preview|SkeletonPreview/);
});
