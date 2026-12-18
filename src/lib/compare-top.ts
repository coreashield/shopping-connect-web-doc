// INC-01 조치1 비교표 위치 시험 (업무 INCA-01, 2026-12-07 PM 조건부 승인, ORG 9절-아·마)
//   왜: 12/4→12/7 네이버 웹문서 빈 자리를 판매처·review101(상품 정보형)이 가져갔다. "판매처에 없는 근거"
//   (같은 분류 가격 순위·중간값 비교표)를 첫 화면으로 올리면 노출이 회복되는지 본다. 변수는 표 위치 하나.
//   누가: dev-engineer, 목록은 company/scratch/inca01_split_1207.cjs 가 naver_url_stats 12/07 스냅샷 본사이트 상품 글
//   372개(비교표가 그려지는 글, MKT-14 대상 제외)를 발행 월×노출 3분위 9층으로 층화해 반으로 나눈 것(186 대 186).
//   판정: 글별 log((1/8 노출+1)/(12/8 노출+1)) 평균 차, 순열 단측 p<0.10 그리고 ≥ +0.38. 중간 1/9, 최종 2/8.
//   되돌리기: src/data/inc01_compare_top.json 의 test 를 [] 로(또는 revert PR). SSG 라 다음 빌드에 반영.
import split from '../data/inc01_compare_top.json';
import { CURRENT_SUB } from './site';
import { compareTopFor } from './compare-top-rule.mjs';

const TEST = new Set<string>((split as { test: string[] }).test);

/** 이 글의 비교표를 요약 바로 아래에 두는가 — 본사이트는 INCA-01 시험군만, food 는 12/18 OPT-20 부터 전체(src/lib/compare-top-rule.mjs) */
export function isCompareTop(id: string): boolean {
	return compareTopFor(id, CURRENT_SUB?.slug ?? null, TEST);
}
