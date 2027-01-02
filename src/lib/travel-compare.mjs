// OPT-29 (2026-12-18, TASK-042) — 여행 섹션 판매 상태·비교 가이드 색인 규칙. 순수 함수(빌드·시험 공용).
//   왜: /travel/ 6편 중 5편이 출발일이 지났는데 '예약 가능' + 구매 버튼 활성으로 남아 있었다(TASK-041).
//       손으로 status 를 바꾸지 않아도 출발일이 지나면 빌드 때 자동으로 판매 종료가 되게 한다.
// UI-02: /travel/ 허브가 쓰는 카드 커버 고르기를 여기서 다시 내보낸다(허브의 import 경로를 늘리지 않으려고 — HTL-02 시험이 허브의 import 목록을 고정해 둠).
export { pickTravelCover } from './travel-cover.mjs';

/** 한국 날짜 YYYY-MM-DD */
export const kstToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

/** 출발일이 오늘보다 앞이면 판매 종료. 출발 당일은 아직 판매 중으로 본다(판매처 마감 시각을 모름). */
export function effectiveTripStatus(status, departureDate, today = kstToday()) {
  if (status === 'sold_out') return 'sold_out';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(departureDate || '')) && departureDate < today) return 'sold_out';
  return status;
}

/**
 * TRV-03 (12/30 대표 지시 "자동 on/off"): 매일 아침 갱신되는 판매 상태(src/data/guide_prices.json)를 상품에 반영한다.
 * 꺼진 상품(OFF)과 차단 상품(BLOCKED)은 OFF. 파일에 없으면 글에 적힌 그대로 → 다시 켜지면 저절로 돌아온다.
 */
export const withDailyStatus = (products = [], prices = {}) =>
  products.map((p) => (['OFF', 'BLOCKED'].includes(prices[p.productId]?.status) ? { ...p, status: 'OFF' } : p));

/** 비교 가이드에서 판매 중으로 볼 상품 수 (status 'OFF' 만 제외 — 표기 없으면 판매 중) */
export const onSaleCount = (products = []) => products.filter((p) => p && p.status !== 'OFF').length;

/** 살 수 있는 상품이 하나도 없을 때만 noindex. 12/30 PM 결정: 3개 미만이면 빼던 것을 낮췄다(잠깐 품절로 검색에서 빠졌다 들어왔다 하지 않게) */
export const travelCompareNoindex = (products = [], min = 1) => onSaleCount(products) < min;

export const TRAVEL_COMPARE_BASE = '/travel/compare/';

/**
 * TRV-03: 출발이 지나 더는 살 수 없고 네이버 노출도 끊긴 옛 여행 상품 글. 주소는 그대로 열리지만 색인·사이트맵·/travel/ 목록에서 뺀다.
 * 노출이 남은 글(천저우·시칠리아·스페인)은 판매가 끝나도 색인에 둔다(상품 글의 soft-dead.ts 와 같은 원칙)
 */
export const ENDED_TRIPS = new Set(['khaolak-phuket-honeymoon-6n8d', 'mongolia-ulaanbaatar-4n5d']);
