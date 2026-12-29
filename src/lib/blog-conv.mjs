// 12/28 CONV-02(TASK-062 트랙 B): 상품 글(BlogPost) 전환 보강용 순수 함수 — node --test 로 바로 시험한다(tests/conv02.test.mjs).
//   ① 판매 종료 글 첫 화면 대안 카드. ②③(이유 카드 큰 버튼·모바일 하단 바)의 규칙·문구는 src/lib/conv02-split.mjs(12/29 #84 와 합침).
//   "최저가"·마감 임박 같은 말은 쓰지 않는다(대표 결정 11/8, 공정위 다크패턴).

// ① 판매 종료 글(DB OFF 구제 offRescue · 머리말 판매 종료 soldOut)의 히어로 바로 아래 대안 카드.
//   후보는 이미 이 글 옆 "다른 후기 제품 리뷰"(relatedCards, 관련 글 앞 5개)에 있는 글만 — 새 링크를 만들지 않는다.
//   판매 중(사실값 있음 · OFF 아님) + 같은 2단계 분류(제목의 "동급") → 리뷰 많은 순(제목의 "인기"), 같으면 원래 순서, 3개까지.
//   digital 은 REV-02(관련 글 규칙 시험, 판정 1/13)의 링크 구성을 건드리지 않게 끈다.
export const OFF_ALT_TITLE = '지금 바로 구매 가능한 동급 인기 대안';
export const OFF_ALT_MAX = 3;

/** pool: [{ card, on, same, reviews }] (relatedCards 와 같은 순서) */
export function offAltCards(pool = [], { off = false, sub = null } = {}) {
	if (!off || sub === 'digital') return [];
	return pool
		.map((x, i) => ({ ...x, i }))
		.filter((x) => x.card && x.on && x.same)
		.sort((a, b) => (Number(b.reviews) || 0) - (Number(a.reviews) || 0) || a.i - b.i)
		.slice(0, OFF_ALT_MAX)
		.map((x) => x.card);
}
