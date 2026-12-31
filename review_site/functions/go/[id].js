// 구매 버튼 /go/{product_id}/?pos= — 제휴링크는 URL 로 받지 않고 DB(product_pages)에서 찾는다(오픈 리다이렉트 불가).
//   봇·데이터센터 판정은 shopping-log 본체 functions/go/[id].js 와 같은 기준(바꾸면 둘 다 고친다).
//   클릭은 web_doc_clicks 에 channel='review' / 'review_blocked:<사유>' 로 기록.
// 2026-12-31 OPS-42 (대표 14:14 직접 승인, PM 지시서 TASK-085): Referer 도 유입처(s)도 없는 직통 호출은 사유 'no_ref'.
//   왜: 12/31 11시대 출처 없는 직통 /go/ 73건이 봇 지문에 안 걸리고 제휴링크로 302 됐다(본체 functions/go/[id].js 머리 주석).
//   무엇: 해외(geo)와 같은 "판매 페이지 열기" 버튼 화면(200). 우리 페이지의 버튼은 같은 사이트 이동이라 Referer 가 붙고
//      lib/render.js 클릭 스크립트가 s 를 붙인다. 순서: 목적지 실패 → 기존 blockReason → no_ref. 되돌리기: 이 커밋 revert.
import { sb } from '../../lib/db.js';
import { isNaverLink } from '../../lib/affiliate.js';

const DC_IP = [/^43\.(12[89]|1[3-8]\d|19[01])\./, /^101\.3[2-9]\./, /^129\.226\./, /^150\.109\./, /^49\.51\./];
const BOT_UA = [/iPhone OS 13_2_3/, /^curl\//i, /bot|spider|crawl|headless|python|wget|scrapy|httpclient|okhttp|go-http/i];
const DC_ASN = new Set([132203, 45090, 45102, 37963, 16509, 14618, 396982, 8075, 14061, 16276, 24940, 31898, 63949, 20473, 51167, 9009, 136907]);

function blockReason({ ua, ip, asn, country }) {
  if (!ua) return 'no_ua';
  if (BOT_UA.some((re) => re.test(ua))) return 'bot_ua';
  if (ip && DC_IP.some((re) => re.test(ip))) return 'dc_ip';
  if (asn && DC_ASN.has(asn)) return 'dc_asn';
  if (country !== 'KR') return 'geo';
  return null;
}

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 12/16 REV-FUNNEL(PM 승인): DB 순간 오류도 bad_dest 로 홈에 보내던 것 → 한 번 더 읽는다.
async function findRow(env, id) {
  const q = `product_pages?product_id=eq.${id}&select=published,affiliate_link,moved:data->>moved,ended:data->>ended&limit=1`;
  try { return (await sb(env, q))[0] || null; } catch (e) { /* 아래에서 한 번 더 */ }
  await new Promise((r) => setTimeout(r, 150));
  return (await sb(env, q))[0] || null;
}

// 보낼 곳을 정한다.
//   공개 상품, 글로 옮긴 상품(data.moved) → 제휴링크 / 판매 링크를 내린 상품(data.ended), DB 오류 → 상품 페이지(대안·안내) / 그 밖 → 홈
async function resolveDest(env, id) {
  if (!id) return { fail: 'bad_dest' };
  let row;
  try { row = await findRow(env, id); } catch (e) { return { fail: 'db_error', page: true }; }
  if (row && (row.published || row.moved) && isNaverLink(row.affiliate_link)) return { dest: row.affiliate_link };
  if (row && !row.published && row.ended) return { fail: 'ended', page: true };
  return { fail: 'bad_dest' };
}

export async function onRequestGet(context) {
  const { request, params, env } = context;
  const url = new URL(request.url);
  const home = `${url.origin}/`;
  const id = String(params.id || '').replace(/[^\d]/g, '');
  const { dest, fail, page } = await resolveDest(env, id);

  const ua = request.headers.get('user-agent') || '';
  const ip = request.headers.get('cf-connecting-ip') || null;
  const country = request.headers.get('cf-ipcountry') || null;
  const asn = request.cf?.asn ? Number(request.cf.asn) : null;
  const referer = request.headers.get('referer') || null;
  let slug = null;
  try { if (referer) slug = new URL(referer).pathname; } catch (e) { /* ignore */ }
  const pos = (url.searchParams.get('pos') || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20);
  if (slug && pos) slug = `${slug}#${pos}`;
  // 11/24 STR-02: lib/render.js 클릭 스크립트가 /go/ 주소에 붙인 s·qk·rh(rh 는 s=other 일 때만) → referer 끝 '#s=…'.
  //   본체 functions/go/[id].js 와 같은 형식(바꾸면 둘 다). 스키마·함수 호출 수 불변.
  const tag = (k, n) => (url.searchParams.get(k) || '').toLowerCase().replace(/[^a-z0-9_.,-]/g, '').slice(0, n);
  const s = tag('s', 20), qk = tag('qk', 60), rh = s === 'other' ? tag('rh', 60) : '';
  const reason = fail || blockReason({ ua, ip, asn, country }) || (!referer && !s ? 'no_ref' : null);   // 12/31 OPS-42
  const src = s ? `#s=${s}${qk ? `&qk=${qk}` : ''}${rh ? `&rh=${rh}` : ''}` : '';
  context.waitUntil(fetch(`${env.SUPABASE_URL}/rest/v1/web_doc_clicks`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ product_id: id || null, slug: slug ? `review:${slug}` : 'review:', channel: reason ? `review_blocked:${reason}` : 'review', referer: (referer || '') + src || null, ua: ua || null, country, ip }),
  }).catch(() => {}));

  const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
  if (reason === 'geo' || reason === 'no_ref') {
    return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>판매 페이지로 이동</title>
<style>body{font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:0 16px;text-align:center;color:#222}button{font-size:17px;padding:14px 28px;border:0;border-radius:10px;background:#03c75a;color:#fff}p{color:#666;font-size:14px}</style></head>
<body><h1 style="font-size:20px">네이버 판매 페이지로 이동합니다</h1><p>${reason === 'geo' ? '해외에서 접속하셨습니다. ' : ''}버튼을 누르면 판매 페이지가 열립니다.</p>
<button id="go" data-dest="${esc(dest)}">판매 페이지 열기</button><p><a href="${home}">돌아가기</a></p>
<script>document.getElementById('go').onclick=function(){location.href=this.dataset.dest}</script></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...noStore } });
  }
  return new Response(null, { status: 302, headers: { Location: !reason ? dest : page ? `${home}p/${id}/` : home, ...noStore } });
}
