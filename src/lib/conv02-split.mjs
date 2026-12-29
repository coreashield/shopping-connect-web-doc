// CONV-02 고친 판(2026-12-29 dev-engineer, PM 결정 12/28 22:0x): food 판매 중 상품 글의 구매 버튼 화면을 반반으로 나눠 비교한다.
//   왜: 처음 판(PR #82)은 상품 글 11,287쪽을 한 번에 바꿔 비교할 글이 남지 않았다(ORG 9절-아 ①). 그래서 한 사이트에서 절반만 켠다.
//   켠 글에서 바뀌는 것 두 가지(BlogPost.astro): ② "사도 되는 이유" 카드에 가격 줄 + 큰 구매 버튼  ③ 모바일 하단 바의 할인율·평점·리뷰 수·짧은 버튼 문구.
//   끈 글·판매 종료 글은 HTML 이 전과 한 글자도 다르지 않다(tests/conv02.test.mjs).
//   12/29 (가)안(대표 승인 "다 바로올려~" → PM 결정 TASK-065, ORG 9절-아 ① 20% 규칙의 대표 승인 예외 — DECISIONS 12/29):
//     food 를 뺀 다섯 사이트(본·digital·style·family·life)는 판매 중 상품 글 전부에 ②③ 을 켠다(conv02Shown). food 반반 시험은 그대로.
//     끄기는 따로: 다섯 사이트는 CONV02_REST_ON 을 false 로(food 시험은 그대로), food 시험은 CONV02_ON 을 false 로(다섯 사이트는 그대로).
//   나눔: 상품 번호 해시 — 같은 상품의 글은 모두 같은 쪽. 목록 파일 없이 이 규칙만으로 정해지고 빌드마다 같다.
//   기준 날짜 뒤에 나온 새 글은 끔이고 비교에도 넣지 않는다. 상품 번호가 없는 옛 글도 같다(/go/ 를 거치지 않아 클릭 기록이 없다).
//   켠 글·끈 글 목록: claudedocs/company/tasks/CONV-02/split_20261229.json (회사 폴더, 저장소 밖)
//   되돌리기: CONV02_ON 을 false 로(또는 revert PR). 판정 전에는 아래 값과 해시를 바꾸지 말 것 — 켠 글·끈 글이 섞인다.
export const CONV02_ON = true;
export const CONV02_SITE = 'food';
export const CONV02_REST_ON = true;   // (가)안: food 를 뺀 다섯 사이트
export const CONV02_UNTIL = '2026-12-28';   // 이 날짜(포함)까지 발행된 글만. 12/29 는 낮·밤 발행이 남아 있어 목록이 바뀌므로 끝난 날로 잡았다

/** 상품 번호 → 'on' | 'off' (FNV-1a 뒤 비트 섞기) */
export function conv02Side(productId) {
	let h = 0x811c9dc5;
	for (const ch of `conv02:${productId}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
	h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
	h ^= h >>> 13;
	return h & 1 ? 'on' : 'off';
}

/**
 * 이 글이 비교의 어느 쪽인가 — 비교 대상이 아니면 null. 판매 중인지는 부르는 쪽(BlogPost)이 따로 본다.
 * @param {{ site: string | null | undefined, productId?: string | null, pubDate?: Date | null }} post site 는 서브사이트 slug(본사이트는 null)
 * @returns {'on' | 'off' | null}
 */
export function conv02Arm({ site, productId, pubDate }) {
	if (site !== CONV02_SITE || !productId || !pubDate) return null;
	return pubDate.toISOString().slice(0, 10) <= CONV02_UNTIL ? conv02Side(productId) : null;
}

/** 이 글에 ②③ 을 그리는가 — 판매 중인지는 부르는 쪽(BlogPost)이 본다. food 는 반반 시험의 켠 쪽만, 다른 사이트는 전부. */
export function conv02Shown({ site, productId, pubDate }) {
	if (site === CONV02_SITE) return CONV02_ON && conv02Arm({ site, productId, pubDate }) === 'on';
	return CONV02_REST_ON;
}

// ③ 하단 바 버튼 문구 — review 상품 페이지 하단 바와 같은 짧은 문구(review_site/lib/render.js buyLabel 의 A안 short)
export const STICKY_LABEL = '가격 확인하기';

// 리뷰 수 짧게: 12431 → 1.2만, 99999(수집 상한) → 10만+ (review 와 같은 규칙)
export const shortCount = (n) => {
	const v = Number(n) || 0;
	if (v >= 99999) return '10만+';
	return v >= 10000 ? `${(Math.round(v / 1000) / 10).toLocaleString('ko-KR')}만` : v.toLocaleString('ko-KR');
};

/** ③ 가격 아래 작은 줄. rating 은 소수점 평점만 걸러 온 값(shownRating), reviews 가 0 이면 안 보인다.
 *  둘 다 없으면 예전 문장 그대로("N월 N일 기준 · 판매처 가격 우선"). dateLabel 은 가격이 있을 때만 넘긴다. */
export function stickyTrust({ rating = null, reviews = 0, dateLabel = null } = {}) {
	const trust = [rating ? `★${Number(rating).toFixed(1)}` : '', Number(reviews) > 0 ? `리뷰 ${shortCount(reviews)}` : ''].filter(Boolean);
	if (!trust.length) return dateLabel ? `${dateLabel} 기준 · 판매처 가격 우선` : '';
	return [...trust, dateLabel ? `${dateLabel} 기준` : ''].filter(Boolean).join(' · ');
}
