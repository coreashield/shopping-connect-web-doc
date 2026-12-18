// 12/18 OPT-21 (TASK-031): 구조화 데이터 Offer.priceValidUntil — 이 가격을 언제까지 믿어도 되는지.
//   구글 판매자 정보 권장 칸. 값이 지나면 그 가격을 쓰지 않으므로, 화면을 그리는 날 기준 30일 뒤(한국 날짜)로 둔다.
//   가격이 없거나 판매 종료면 Offer 자체를 내지 않거나 이 칸을 넣지 않는다(부르는 쪽 책임).
//   review_site/lib/offer.js(리뷰 사이트)와 같은 규칙 — 바꾸면 둘 다.
export const VALID_DAYS = 30;

/** @param {Date} [now] @returns {string} YYYY-MM-DD (KST 날짜 + 30일) */
export function priceValidUntil(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600e3);
  kst.setUTCDate(kst.getUTCDate() + VALID_DAYS);
  return kst.toISOString().slice(0, 10);
}
