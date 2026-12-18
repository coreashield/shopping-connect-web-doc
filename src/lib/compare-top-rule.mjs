// 비교표를 요약 카드 바로 아래(본문 위)에 둘지 정하는 규칙 — src/lib/compare-top.ts 가 부른다(테스트하려고 순수 함수로 뺐다).
//   본사이트: INCA-01 시험군 목록(src/data/inc01_compare_top.json 의 test)만. 2/8 최종 판정까지 그대로 — 바꾸지 말 것.
//   food: 12/18 OPT-20(TASK-031) — 글 전체. 상품 글 비교표가 모바일 약 8.5화면 아래라 표 클릭이 구매 클릭의 2%뿐이었다
//         (가이드는 표가 44%, review 는 분류 비교표가 16%). food 에는 진행 중인 위치 실험이 없다.
//   digital: 지금 규칙 그대로(REV-02 관련 글 시험이 1/13 판정까지 진행 중). 그 밖의 서브사이트도 그대로.
//   되돌리기: TOP_ALL_SITES 에서 'food' 를 빼면 food 는 원래대로(표가 본문 아래).
export const TOP_ALL_SITES = new Set(['food']);

/**
 * @param {string} id 글 id
 * @param {string | null | undefined} siteSlug 서브사이트 slug(본사이트는 null)
 * @param {Set<string>} mainTestSet 본사이트 INCA-01 시험군 id
 */
export function compareTopFor(id, siteSlug, mainTestSet) {
	if (!siteSlug) return mainTestSet.has(id);
	return TOP_ALL_SITES.has(siteSlug);
}
