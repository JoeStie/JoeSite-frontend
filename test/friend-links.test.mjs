import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { handleFriendLinkRequest, reviewEmail, validateAvatar } from "../src/lib/friend-links.js";

function makePngDataUrl(width = 256, height = 256) {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  view.setUint32(12, 0x49484452);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
}

test("友链接口：未配置的路由返回 404，跨域 POST 返回 403，缺少 DB 返回 503", async () => {
  const notFound = await handleFriendLinkRequest(
    new Request("https://furryjoe.site/api/friend-links/unknown", { method: "GET" }),
    {},
  );
  assert.equal(notFound.status, 404);

  const forbidden = await handleFriendLinkRequest(
    new Request("https://furryjoe.site/api/friend-links/applications", {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: "{}",
    }),
    {},
  );
  assert.equal(forbidden.status, 403);

  const noDb = await handleFriendLinkRequest(
    new Request("https://furryjoe.site/api/friend-links/session", { method: "GET" }),
    {},
  );
  assert.equal(noDb.status, 503);
});

test("友链头像校验：仅接受 256x256 PNG data URL", () => {
  assert.equal(validateAvatar(makePngDataUrl(256, 256)), true);
  assert.equal(validateAvatar(makePngDataUrl(128, 128)), false);
  assert.equal(validateAvatar("data:image/jpeg;base64,abc"), false);
  assert.equal(validateAvatar("https://example.com/a.png"), false);
});

test("友链审核邮件：包含完整收发件人、站点网址、JSON 附件和内嵌头像", () => {
  const png = makePngDataUrl(256, 256);
  const mail = reviewEmail({
    id: "11111111-1111-4111-8111-111111111111",
    name: "测试站点 <A&B>",
    url: "https://example.org/blog",
    avatar: png,
    githubId: "137998943",
    githubName: "Joe-REAL-0",
    createdAt: Date.UTC(2026, 10, 27, 10, 0, 0),
  });

  assert.equal(mail.from, "friend-links@noreply.furryjoe.site");
  assert.equal(mail.to, "joe_real@qq.com");
  assert.match(mail.text, /网址 https:\/\/example\.org\/blog/);
  assert.match(mail.html, /href="https:\/\/example\.org\/blog"/);
  assert.match(mail.html, /测试站点 &lt;A&amp;B&gt;/);
  assert.match(mail.html, /src="cid:friend-link-avatar"/);
  assert.equal(mail.attachments.length, 2);
  assert.equal(mail.attachments[0].filename, "friend-link-11111111-1111-4111-8111-111111111111.json");
  assert.equal(mail.attachments[1].contentId, "friend-link-avatar");

  const decodedRecord = JSON.parse(Buffer.from(mail.attachments[0].content, "base64").toString("utf8"));
  assert.equal(decodedRecord.url, "https://example.org/blog");
  assert.equal(decodedRecord.avatar, png);
});
