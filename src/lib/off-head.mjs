// 1/2 OPT-37 1부(opt-aeo 제안, PM B 결재 12/28): DB 판매 종료 글의 검색 설명·구조화 데이터에서 가격과 "재고 있음" 빼기(렌더 시점만, md 파일은 그대로).
//   왜: 화면은 OPT-33(12/21)부터 "판매 종료"인데 검색 설명은 "413,000원(9월 4일 기준). …", 구조화 데이터는 InStock 그대로였다.
//     BlogPost 의 검색용 값이 머리말 saleStatus 만 보고 DB 판매 종료(off_products.json)를 몰랐기 때문이다.
//   무엇을(BlogPost.astro): ① 메타·og 설명 앞의 가격·평점 ② Product 의 offers 통째로 ③ 요약 문단(abstract·화면 "한 줄 정리")의 가격 문장 → offAnswer(summary.ts).
//     제목·본문·버튼·화면 가격 상자·색인 설정은 그대로. 다시 판매 중이 되면 표시가 없어져 저절로 예전 값으로 돌아온다.
//   Discontinued(단종)로 쓰지 않는다: DB 의 OFF 에는 품절·판매 중지·제휴 링크 꺼짐이 섞여 있다. 칸을 빼면 틀릴 일이 없다.
//   보류: digital 전체(REV-02 판정 1/13 뒤), INCA-01 시험군·비교군(최종 판정 2/8 뒤) — 판정이 끝나면 조건을 한 줄씩 지운다.
//   되돌리기: revert PR(글 파일·DB 는 바뀌지 않아 다음 배포에 바로 돌아온다).
//   food 전체도 보류(PM 결정 1/2): CONV-02 시험 글 15편이 섞여 있어 시험 도중에 화면 문장이 바뀐다. 푸는 날 1/27(CONV-02 판정 뒤) — 아래에서 'food' 를 지운다.
const HOLD_SITES = ['digital', 'food'];

/** 대체 링크(offRescue 결과)에 "검색용 값도 종료로" 표시를 붙인다. 판매 중·머리말 종료 글은 rescue 가 null 이라 그대로 지나간다.
 *  site: 서브 사이트 이름(본사이트는 null), split: src/data/inc01_compare_top.json */
export function withOffHead(rescue, { id, site, split }) {
	if (!rescue || HOLD_SITES.includes(site)) return rescue;
	if (split.test.includes(id) || split.control.includes(id)) return rescue;
	return { ...rescue, offHead: true };
}
