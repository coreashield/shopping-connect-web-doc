// CON-15 (2026-12-25 PM B 결재, DECISIONS.md 12/25 09:4x): 비교 가이드의 "언제 적은 금액인지" 표시 정정.
//   왜: 가격 파일(guide_prices.json)이 표·카드 금액만 새로 바꾸고 결론·추천 이유·본문·질문 답변의 금액은 글을 쓴 날 그대로다.
//       그런데 화면은 전부 "최신 정보"라고 했고, 날짜도 가격 파일을 만든 날이라 가격 쓰기가 실패한 12/24 에도 하루 앞으로 갔다.
//   방식: 글자 속 금액은 바꾸지 않고(표본 30편 중 7편이 새로 틀림) 날짜 문구만 고친다. 원본 md 와 head(제목·설명·JSON-LD)는 그대로.
//   날짜 두 가지
//     ① 가격 날짜 = 가격 쓰기(브랜드커넥트 → DB, 매일 06:10)가 마지막으로 성공한 날. price_history.json 에서 읽는다(lastPriceWriteDay).
//     ② 글 속 금액·평점·리뷰 수 날짜 = 글 원본 머리말의 priceCheckedAt(가격 파일이 덮어쓴 값은 쓰지 않는다).
//   대상: DATE_SITES 사이트의 새 틀 가이드 중 가격·판매 상태가 바뀐 글. 아래 두 목록에 든 글은 뺀다. 그 밖의 글은 null → 전과 같은 화면.
//   되돌리기: DATE_SITES 를 비우거나 이 커밋 revert.
import { guideSiteOf } from './guide-clean.mjs';

/** 켜는 사이트(slug). 다른 사이트는 따로 결재한 뒤에 넣는다 */
export const DATE_SITES = ['digital'];

// OPT-33 제목 시험의 digital 글(대상 9 + 비교군 15, tasks/OPT-33/lists_20261220.json) — 1/21 판정이 끝날 때까지 화면을 바꾸지 않는다. 주소는 소문자
export const OPT33_SLUGS = [
	'digital-pc부품-pc케이블-20261009',
	'digital-pc액세서리-usb액세서리-20261001',
	'digital-pc액세서리-마우스패드-20261021',
	'digital-게임기-타이틀-게임기주변기기-20260928',
	'digital-계절가전-온풍기-20261022',
	'digital-계절가전-전기매트-장판-20261021',
	'digital-계절가전-히터-20261013',
	'digital-노트북액세서리-노트북가방-케이스-20261025',
	'digital-생활가전-디지털도어록-20261027',
	'digital-생활가전-보풀제거기-20261014',
	'digital-음향가전-라디오-20261029',
	'digital-음향가전-헤드폰-헤드셋-20261007',
	'digital-이미용가전-코털제거기-20261026',
	'digital-주방가전-가스레인지-20261024',
	'digital-주방가전-기타주방가전부속품-20261025',
	'digital-주방가전-두부두유제조기-20261009',
	'digital-주방가전-식품건조기-20261026',
	'digital-주방가전-오븐-20261015',
	'digital-주방가전-인덕션-20260927',
	'digital-주방가전-전자레인지-20261008',
	'digital-주방가전-토스터기-20261028',
	'digital-청소기-침구청소기-20261010',
	'digital-태블릿pc액세서리-태블릿pc보호필름-20261018',
	'digital-휴대폰액세서리-기타휴대폰액세서리-20261001',
];

// 가격 갱신에서 빼 둔 상품이 든 글을 뺄 때 여기에 주소를 넣는다(결재 조건 7). MKT-11 상품 제외는 12/28 에 풀려(12/29 06:10 갱신부터 제외 0) 비움
export const HOLD_SLUGS = [];

const norm = (s) => String(s || '').normalize('NFC').toLowerCase();
const EXCLUDED = new Set([...OPT33_SLUGS, ...HOLD_SLUGS].map(norm));

// 가격 쓰기가 성공한 날로 보는 기준: 그날 DB 가격이 바뀐 것을 본 상품('c' 점)이 이만큼 이상.
//   12/30 실측: 성공한 날 13,203(12/23)·4,391(12/25)·624(12/26)·1,345·1,610·805(12/28~30), 실패한 날 4(12/24)·7(12/27), 쓰기를 켜기 전 19~69(12/16~22).
//   쓰기 도구가 남긴 성공 기록이 아니라 결과로 미루어 본 값이다. 성공했어도 바뀐 상품이 적으면 앞 날짜가 나오고(늦게 적는 쪽),
//   다른 작업이 하루에 이만큼 가격을 바꾸면 그날로 잡힌다.
export const WRITE_MIN = 500;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const day = (v) => (typeof v === 'string' && DAY_RE.test(v) ? v : null);

let memo = null;   // 이력은 5.7만 상품이라 빌드 한 번에 한 번만 센다
function writeDays(history) {
	if (memo?.history === history) return memo.days;
	const n = new Map();
	for (const pts of Object.values(history?.items || {})) for (const [d, , src] of pts) if (src === 'c') n.set(d, (n.get(d) || 0) + 1);
	const days = [...n].filter(([d, c]) => day(d) && c >= WRITE_MIN).map(([d]) => d).sort();
	memo = { history, days };
	return days;
}

/**
 * 가격 쓰기가 마지막으로 성공한 날(upTo 까지). 모르면 null.
 * @param {{items?: Record<string, [string, number, string][]>}} history src/data/price_history.json
 * @param {string | null | undefined} upTo 화면이 쓰는 가격 파일의 날짜 — 그보다 뒤의 쓰기는 이 화면에 없다
 */
export function lastPriceWriteDay(history, upTo) {
	const limit = day(upTo);
	return limit ? writeDays(history).filter((d) => d <= limit).pop() ?? null : null;
}

const md = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const ymd = (d) => `${d.slice(0, 4)}년 ${md(d)}`;

/** 이 글이 대상인가(가격이 바뀌었는지는 부르는 쪽이 changed 로 준다) */
export function dateNoteOn(slug, category, pubDate, sites = DATE_SITES) {
	return sites.includes(guideSiteOf(category, pubDate)) && !EXCLUDED.has(norm(slug));
}

/**
 * 대상 글이면 네 자리(안내 줄·추천 카드·비교표 위 줄·맨 아래 줄)의 문구, 아니면 null.
 * @param {{slug: string, category: string, pubDate: Date | string, changed: boolean, writtenAt?: string, loadedAt?: string, history: any}} g
 *   writtenAt: 글 원본의 priceCheckedAt / loadedAt: 화면이 쓰는 가격 파일의 날짜(applyGuidePrices 결과)
 * @returns {{note: string, pick: string, table: string, basis: string} | null}
 */
export function guideTextDate({ slug, category, pubDate, changed, writtenAt, loadedAt, history }) {
	const written = day(writtenAt);
	const loaded = day(loadedAt);
	if (!changed || !written || !loaded || !dateNoteOn(slug, category, pubDate)) return null;
	const wrote = lastPriceWriteDay(history, loaded);
	const text = `글을 쓴 ${ymd(written)}에 적은 값`;
	const tail = `평점·리뷰 수와 글 속 금액은 ${text}입니다. 이후 바뀔 수 있습니다. 배송비·할인·옵션가는 판매처 페이지에서 확인하세요.`;
	const old = `결론·추천 이유·본문·질문 답변의 금액과 가격 비교는 ${text}이라 지금과 다를 수 있습니다.`;
	// 성공한 날을 모르면(이력 파일이 비었거나 깨짐) "기준"이라 하지 않고 불러온 날만 적고, 추천 카드에는 날짜를 넣지 않는다
	if (!wrote) return {
		note: `※ 비교표와 카드의 가격·판매 상태는 ${md(loaded)}에 불러온 값입니다. ${old}`,
		pick: '',
		table: `가격은 ${md(loaded)}에 불러온 값`,
		basis: `비교표와 카드에서 판매 중인 상품의 가격은 네이버 쇼핑 판매처 표시를 ${md(loaded)}에 불러온 값이고, ${tail}`,
	};
	return {
		note: `※ 비교표와 카드의 가격·판매 상태는 ${md(wrote)} 기준입니다. ${old}`,
		pick: `${md(wrote)} 기준 `,
		table: `가격은 ${md(wrote)} 판매처 표시 기준`,
		basis: `비교표와 카드에서 판매 중인 상품의 가격은 ${md(wrote)} 네이버 쇼핑 판매처 표시를 옮긴 것이고, ${tail}`,
	};
}
