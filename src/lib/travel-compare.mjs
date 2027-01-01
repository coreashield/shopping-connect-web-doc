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

/** 비교 가이드에서 판매 중으로 볼 상품 수 (status 'OFF' 만 제외 — 표기 없으면 판매 중) */
export const onSaleCount = (products = []) => products.filter((p) => p && p.status !== 'OFF').length;

/** 판매 중 상품이 min 개 미만이면 noindex (비교 글로서 성립하지 않음) */
export const travelCompareNoindex = (products = [], min = 3) => onSaleCount(products) < min;

export const TRAVEL_COMPARE_BASE = '/travel/compare/';
