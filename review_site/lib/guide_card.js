// GROW-03 (TASK-087, 2027-01-01 PM 지시 · REV-15b 는 대표 승인 12/30 09:56): 상품 페이지의 비교 가이드 카드와 핵심 요약.
//   왜: 공개 상품의 약 1/3 은 정확히 같은 품목의 비교 가이드(/guide/)가 있는데 /p/ 에서 갈 길이 없었다(TASK-072 트랙 D 3절).
//   이 파일은 Cloudflare 함수가 불러오므로 node:fs 를 쓰지 않는다(가이드 읽기·매칭은 lib/guide_link.mjs, 빌드에서만).
//   함수의 DB 조회는 늘지 않는다 — 빌드가 product_pages.data.guide 에 넣어 둔 값만 그린다.
//   되돌리기: functions/p/[id].js 에서 guideCard·aiBrief 호출 두 줄씩을 지운다(data.guide 는 남아도 아무 데도 안 쓰인다).
import { esc, won, fmtN, trustOf } from './render.js';

// 본사이트와 서브 5곳의 /guide/ 만. guide.shopping-log.com(시험 사이트)·다른 도메인·http 는 통과하지 못한다.
export const ALLOWED_GUIDE_RE = /^https:\/\/(?:(?:digital|food|style|family|life)\.)?shopping-log\.com\/guide\/[a-z0-9가-힣%-]+\/$/;

/** DB 값(data.guide)을 다시 검사한다 — 빌드 값만 믿지 않는다. 쓸 수 없으면 null */
export function safeGuide(g) {
  if (!g || typeof g !== 'object') return null;
  const url = String(g.url || '');
  const title = String(g.title || '').trim();
  if (!ALLOWED_GUIDE_RE.test(url) || !title) return null;
  const count = Number.isInteger(g.count) && g.count >= 3 && g.count < 1000 ? g.count : 0;
  return { url, title, query: String(g.query || '').trim(), count };
}

// 같은 분류 안 가격 위치 — "같은 분류 안 가격 위치" 카드와 같은 계산·문구(한 화면에서 두 문구가 어긋나지 않게 여기 한 곳에서 만든다)
export const pricePos = (d) => (d.pricePct <= 50 ? `싼 쪽 하위 ${Math.max(1, d.pricePct)}%` : `비싼 쪽 상위 ${Math.max(1, 100 - d.pricePct)}%`);

/**
 * 비교 가이드 카드. 일반 내부 링크다(구매 링크 아님 — /go/·naver.me 와 무관).
 *   상품 수는 빌드한 날 값이라 "판매 중인 N종"이라고 단정하지 않는다. 판매 종료 페이지는 다시 빌드되지 않아 숫자를 아예 뺀다.
 */
export function guideCard(guide, { ended = false } = {}) {
  const g = safeGuide(guide);
  if (!g) return '';
  const what = `${g.query ? `${g.query} ` : ''}${!ended && g.count ? `${g.count}종 ` : ''}가격·스펙 비교표 보기 →`;
  return `<section class="kcard guide-card"><h2 class="kh">같은 분류 비교 가이드로 한눈에 보기</h2>
  <p><a href="${esc(g.url)}" rel="noopener" data-pos="guide">${esc(g.title)}</a></p>
  <p><a class="btn btn-light" href="${esc(g.url)}" rel="noopener" data-pos="guide">${esc(what)}</a></p>
</section>`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// 추천·주의 문장은 화면에 이미 있는 것 중 첫 문장. 할인율·정가·최저가를 말하는 문장은 요약에 다시 싣지 않는다(12/30 할인율 과대 표시와 같은 문제를 키우지 않게).
const first = (a) => (Array.isArray(a) ? a : []).map((x) => (typeof x === 'string' ? x.trim() : '')).find((x) => x && !/할인|정가|최저가/.test(x)) || '';

/**
 * 핵심 요약(최대 3줄) — product_pages.data 에 이미 있는 값만 쓴다. 값이 없으면 그 줄을 뺀다.
 *   가격은 기준일이 있을 때만, 평점은 소수일 때만(정수 평점은 판매처 기본값 의심이라 빌드가 비운다 — 여기서도 다시 거른다).
 *   판매 종료 페이지: 가격은 "마지막 확인 가격"으로만, 분류 안 위치·추천 문장은 싣지 않는다(현재 정보가 아니라서).
 */
export function briefLines(d, { ended = false } = {}) {
  const out = [];
  const price = Number(d.price) > 0 ? Number(d.price) : 0;
  const day = DAY.test(String(d.checkedAt || '')) ? d.checkedAt : '';
  if (price && day) {
    const pos = !ended && Number.isInteger(d.pricePct) && d.leafMedian > 0 && d.leafN >= 5 && d.leaf
      ? ` · 같은 ${d.leaf} ${fmtN(d.leafN)}개 중 ${pricePos(d)}, 중앙값 ${won(d.leafMedian)}` : '';
    out.push(['가격', ended ? `마지막 확인 가격 ${won(price)}(${day} 기준) — 현재 가격이 아닙니다` : `${won(price)}(${day} 기준)${pos}`]);
  }
  const reviews = Number(d.reviews) > 0 ? Number(d.reviews) : 0;
  if (reviews) {
    const rating = typeof d.rating === 'number' && d.rating > 0 && d.rating <= 5 && !Number.isInteger(d.rating) ? ` · 평균 평점 ${d.rating.toFixed(1)}` : '';
    out.push(['리뷰', `${ended ? '판매 당시 ' : ''}스토어 리뷰 ${reviews >= 99999 ? '10만+' : fmtN(reviews)}개${rating}${ended ? '' : ` · 리뷰 신뢰도 ${trustOf(reviews)}`}`]);
  }
  const fit = ended ? '' : first(d.fit);
  const unfit = ended ? '' : first(d.unfit);
  if (fit || unfit) out.push(['추천·주의', [fit && `맞는 사람: ${fit}`, unfit && `신중할 사람: ${unfit}`].filter(Boolean).join(' / ')]);
  return out;
}

export function aiBrief(name, d, opt = {}) {
  const lines = briefLines(d || {}, opt);
  if (!lines.length) return '';
  return `<section class="kcard ai-brief"><h2 class="kh">${esc(name)} 핵심 ${lines.length === 3 ? '3줄 ' : ''}요약</h2>
  <ul class="dot-list">${lines.map(([k, v]) => `<li><b>${k}</b> ${esc(v)}</li>`).join('')}</ul>
</section>`;
}
