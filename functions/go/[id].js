// 웹문서 구매버튼 클릭 귀속 추적 (자율 성장 엔진 E1 — 측정).
//   /go/{product_id}?u={어필리에이트URL} → 클릭을 Supabase web_doc_clicks에 기록 후 302 리다이렉트.
//   자체 도메인이라 "웹문서가 실제로 유발한 클릭"을 알 수 있는 유일한 신호.
//   sales(product_id) + web_doc_clicks(product_id) 시간창 조인 = 웹문서 귀속 매출.
//
// 2026-10-03 보안·정책 보강:
//   1) 목적지 화이트리스트 — 예전엔 u= 에 아무 http(s) 주소나 받아 오픈 리다이렉트였다
//      (?u=https://example.com → 302). 스팸·피싱 우회 주소로 쓰이면 도메인 신뢰도가 깎인다.
//   2) 봇은 제휴링크로 보내지 않는다 — 9월 해외 위장 UA 클릭 9,176건이 naver.me 로 그대로 넘어갔다.
//      브랜드커넥트 정책 "인위적 클릭 금지" 위험. 판정은 라이브 repo tools/webdoc_real_clicks.js
//      (isRealKrClick)와 같은 기준이라, 여기서 막는 클릭은 원래 보고서 집계에서도 빠지던 것이다.
//      막힌 클릭도 channel='web_doc_blocked:<사유>' 로 기록해 규모는 계속 본다.
//   3) 해외 체류 한국인을 위해 해외 접속은 바로 막지 않고 "버튼을 눌러 이동" 중간 페이지를 준다
//      (링크를 href 로 두지 않아 단순 수집 봇은 따라가지 못한다).
//
// 2026-12-31 OPS-42 (대표 14:14 직접 승인, PM 지시서 TASK-085): 출처 없는 직통 /go/ 는 제휴링크로 바로 보내지 않는다.
//   왜: 12/31 11시대 클릭 73건이 전부 Referer 없음·경로 없음인 직통 호출(한국 가정용 IP·가짜 기기 UA)이라 위 2)의 지문에
//      걸리지 않고 naver.me 로 302 됐다. 지난 7일의 Referer 없는 37건도 전부 같은 꼴.
//   무엇: Referer 도, 비콘 경로(p)도, 유입처(s)도 없으면 사유 'no_ref' — channel='web_doc_blocked:no_ref' 로 적고
//      GET 은 해외용과 같은 "판매 페이지 열기" 버튼 화면(200)을 준다. 사람이면 버튼 한 번으로 간다(목적지 주소는 그대로).
//      우리 페이지의 구매 버튼은 비콘에 p 를 항상 붙이고, JS 가 꺼져 있어도 같은 사이트 이동이라 Referer 가 붙는다.
//   순서: bad_dest → 기존 blockReason(no_ua·bot_ua·dc_ip·dc_asn·geo) → no_ref. 앞의 판정은 그대로다.
//   이 사유는 라이브 repo tools/webdoc_real_clicks.js 에는 없는, 여기만의 추가 판정이다.
//   되돌리기: 이 커밋 revert.
//
// Cloudflare Pages Function. 필요 env(Pages 프로젝트 설정 → 환경변수):
//   SUPABASE_URL, SUPABASE_SERVICE_KEY
//   (env 없으면 로깅만 조용히 스킵하고 리다이렉트는 정상 — 무중단)

// 발행기가 넣는 제휴링크는 naver.me(상품)·pkgtour.naver.com(여행)뿐. 네이버 쇼핑 계열만 허용.
const ALLOWED_HOSTS = [/^naver\.me$/, /^([a-z0-9-]+\.)*naver\.com$/];

// 라이브 repo tools/webdoc_real_clicks.js 와 같은 지문 (바꾸면 둘 다 고친다)
const DC_IP = [
  /^43\.(12[89]|1[3-8]\d|19[01])\./, // Tencent 43.128.0.0/10
  /^101\.3[2-9]\./,                  // Tencent 101.32.0.0/13
  /^129\.226\./, /^150\.109\./, /^49\.51\./,
];
const BOT_UA = [/iPhone OS 13_2_3/, /^curl\//i, /bot|spider|crawl|headless|python|wget|scrapy|httpclient|okhttp|go-http/i];

// 클라우드·호스팅 ASN — 사람이 쇼핑하는 회선이 아니다 (request.cf.asn, 전 요금제 제공)
const DC_ASN = new Set([
  132203, 45090,          // Tencent
  45102, 37963,           // Alibaba
  16509, 14618,           // AWS
  396982,                 // Google Cloud
  8075,                   // Microsoft Azure
  14061,                  // DigitalOcean
  16276,                  // OVH
  24940,                  // Hetzner
  31898,                  // Oracle Cloud
  63949,                  // Linode/Akamai
  20473,                  // Vultr
  51167,                  // Contabo
  9009,                   // M247
  136907,                 // Huawei Cloud
]);

function blockReason({ ua, ip, asn, country }) {
  if (!ua) return 'no_ua';
  if (BOT_UA.some((re) => re.test(ua))) return 'bot_ua';
  if (ip && DC_IP.some((re) => re.test(ip))) return 'dc_ip';
  if (asn && DC_ASN.has(asn)) return 'dc_asn';
  if (country !== 'KR') return 'geo';
  return null;
}

function isAllowedDest(raw) {
  try {
    const p = new URL(raw);
    if (p.protocol !== 'https:' && p.protocol !== 'http:') return false;
    return ALLOWED_HOSTS.some((re) => re.test(p.hostname.toLowerCase()));
  } catch (e) {
    return false;
  }
}

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 해외 접속용 중간 페이지 — 목적지는 data 속성에만 두고 버튼 클릭(JS)으로만 이동
//   12/31 OPS-42: 출처 없는 직통 호출(no_ref)도 같은 화면. 그때는 "해외에서 접속" 문장만 뺀다(한국 방문자에게 틀린 말).
function interstitial(dest, home, reason = 'geo') {
  const d = escapeHtml(dest);
  const body = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>판매 페이지로 이동</title>
<style>body{font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:0 16px;text-align:center;color:#222;background:#fff}
button{font-size:17px;padding:14px 28px;border:0;border-radius:8px;background:#03c75a;color:#fff;cursor:pointer}
p{color:#666;font-size:14px;line-height:1.6}a{color:#666}</style></head><body>
<h1 style="font-size:20px">네이버 판매 페이지로 이동합니다</h1>
<p>${reason === 'geo' ? '해외에서 접속하셨습니다. ' : ''}아래 버튼을 누르면 판매 페이지가 열립니다.</p>
<button id="go" data-dest="${d}">판매 페이지 열기</button>
<p><a href="${escapeHtml(home)}">쇼핑로그로 돌아가기</a></p>
<script>document.getElementById('go').onclick=function(){location.href=this.dataset.dest};</script>
</body></html>`;
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' },
  });
}

// 클릭 판정·기록 — GET(/go/ 이동, JS 꺼진 방문자)과 POST(10/24 구매 버튼 비콘) 공용
function logClick(context) {
  const { request, params, env } = context;
  const url = new URL(request.url);
  const rawTarget = url.searchParams.get('u');
  // 리다이렉트 목적지 검증 — 네이버 제휴 도메인만.
  //   searchParams.get()이 이미 1회 디코드하므로 추가 decodeURIComponent 금지(URL 내 %xx 손상 방지).
  const validDest = !!rawTarget && isAllowedDest(rawTarget);
  const ua = request.headers.get('user-agent') || '';
  const ip = request.headers.get('cf-connecting-ip') || null;
  const country = request.headers.get('cf-ipcountry') || null;
  const asn = request.cf && request.cf.asn ? Number(request.cf.asn) : null;
  const referer = request.headers.get('referer') || null;
  // 비콘은 보낸 페이지 경로를 p= 로 같이 준다(리퍼러 정책과 무관하게 정확히). 없으면 리퍼러 경로.
  const p = url.searchParams.get('p');
  // 11/24 STR-02 의 s·qk·rh 정리 함수(아래 기록에서도 쓴다).
  const tag = (k, n) => (url.searchParams.get(k) || '').toLowerCase().replace(/[^a-z0-9_.,-]/g, '').slice(0, n);
  const s = tag('s', 20);
  // 12/31 OPS-42: 목적지·기존 판정이 모두 통과인데 Referer·p·s 가 하나도 없으면 직통 호출 → no_ref
  const reason = !validDest ? 'bad_dest' : (blockReason({ ua, ip, asn, country }) || (!referer && !p && !s ? 'no_ref' : null));

  // 클릭 로깅 (논블로킹 — 리다이렉트 지연 없음)
  if (env && env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) {
    let slug = null;
    if (p && p.startsWith('/') && p.length <= 300) slug = p;
    else { try { if (referer) slug = new URL(referer).pathname; } catch (e) { /* ignore */ } }
    // 10/5: 어느 버튼이었는지(card/sticky/table/pick/body…) — 우리 링크에만 붙인 pos 를 slug 뒤에 '#pos' 로.
    //   표 구조를 안 바꾸려고 slug 에 붙인다. 집계는 split('#'). 제휴 URL(u=)은 손대지 않는다.
    const pos = (url.searchParams.get('pos') || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20);
    if (slug && pos) slug = `${slug}#${pos}`;
    // 11/24 STR-02: 비콘이 준 세션 첫 유입처(s)·착지 쿼리 키 이름(qk)·유입 호스트(rh, s=other 일 때만)를 referer 끝 '#s=…' 로.
    //   스키마 불변. 브라우저 Referer 에는 # 조각이 없어서 겹치지 않고, 옛 파서(utm_source=chatgpt 검사)는 그대로 동작.
    //   IP 새 칼럼 없음(기존 행에 값만). 해석은 라이브 repo tools/webdoc_real_clicks.js parseSrc.
    const qk = tag('qk', 60), rh = s === 'other' ? tag('rh', 60) : '';
    const src = s ? `#s=${s}${qk ? `&qk=${qk}` : ''}${rh ? `&rh=${rh}` : ''}` : '';
    const row = {
      product_id: params.id || null,
      slug,
      channel: reason ? `web_doc_blocked:${reason}` : 'web_doc',
      referer: (referer || '') + src || null,
      ua: ua || null,
      country,
      ip,  // 내부(대표/개발) 테스트 클릭 제외용
    };
    const logPromise = fetch(`${env.SUPABASE_URL}/rest/v1/web_doc_clicks`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    }).catch(() => {});
    context.waitUntil(logPromise);
  }
  return { reason, dest: validDest ? rawTarget : null };
}

export async function onRequestGet(context) {
  const home = new URL('/', new URL(context.request.url).origin).toString();
  const { reason, dest } = logClick(context);
  // 해외 체류 한국인·출처 없는 직통 호출(OPS-42)은 버튼으로 이동 가능 — 제휴링크로 302 하지 않는다
  if (reason === 'geo' || reason === 'no_ref') return interstitial(dest, home, reason);
  if (reason) return Response.redirect(home, 302);          // 봇·데이터센터·잘못된 목적지 → 제휴링크로 보내지 않음
  return Response.redirect(dest, 302);
}

// 10/24: 구매 버튼 비콘(BaseHead) — 이동은 브라우저가 naver.me 로 직접 하고, 여기선 기록만.
export async function onRequestPost(context) {
  logClick(context);
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}
