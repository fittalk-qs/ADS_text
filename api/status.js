// 상태 점검용: API 크레딧이 남아 있는지 아주 작은 요청으로 확인한다. 화면에는 쓰지 않는다.
// 한 서버 인스턴스에서 1분에 한 번만 실제로 확인하고 그 사이에는 직전 결과를 돌려준다.
let last = { at: 0, body: null };

module.exports = async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(200).json({ ok: false, reason: "no_key", message: "ANTHROPIC_API_KEY 환경변수가 없습니다." });
  // 저장된 응답이 재사용되지 않게 한다.
  res.setHeader("cache-control", "no-store, no-cache, max-age=0, must-revalidate");
  res.setHeader("cdn-cache-control", "no-store");
  res.setHeader("vercel-cdn-cache-control", "no-store");
  if (last.body && Date.now() - last.at < 60000) return res.status(200).json({ ...last.body, now: new Date().toISOString() });
  let body;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 1, messages: [{ role: "user", content: "." }] }),
    });
    const data = await r.json().catch(() => ({}));
    const msg = (data.error && data.error.message) || "";
    if (r.ok) body = { ok: true, reason: "ok", message: "API 크레딧 정상" };
    else if (/credit balance|billing|insufficient/i.test(msg) || r.status === 402) body = { ok: false, reason: "low_credit", message: "API 크레딧(토큰) 부족" };
    else if (r.status === 401) body = { ok: false, reason: "bad_key", message: "API 키가 올바르지 않음" };
    else if (r.status === 429) body = { ok: true, reason: "rate_limited", message: "일시적 요청 제한 (크레딧 문제 아님)" };
    else body = { ok: false, reason: "error", message: "API 오류 " + r.status };
  } catch (e) {
    body = { ok: false, reason: "unreachable", message: "API에 연결하지 못함" };
  }
  body.checkedAt = new Date().toISOString();
  body.now = body.checkedAt;
  last = { at: Date.now(), body };
  res.status(200).json(body);
};
