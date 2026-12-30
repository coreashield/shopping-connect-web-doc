// HTL-02 (2026-12-30, TASK-080): 호텔 비교 글(/travel/hotel/<주소>/)의 고정 문구·글 검사·판매 상태. 순수 함수(빌드·시험 공용).
//   글 자료는 src/content/travel-hotels/<주소>.md. 머리말에 숙소 자료, 본문(마크다운)에는 "고르는 기준"만 쓴다.
//   검사에 걸린 글은 페이지·/travel/ 목록·사이트맵에서 함께 빠지고 이유가 빌드 로그에 남는다. 빌드는 멈추지 않는다
//   (글 한 편이 틀려서 모든 사이트의 발행이 멈춘 적이 있다, OPS-34).
//   요금·평점·리뷰 수·"예약 많음"은 싣지 않는다(네이버 통합 이용약관 제8조). 사진은 관광공사 원본 주소만 받는다.

export const HOTEL_BASE = '/travel/hotel/';
/** 여행 커넥트 필수 고지. 글자를 바꾸지 않는다. 글 자료에서 받지 않고 HotelPost.astro 가 언제나 맨 위에 글자로 넣는다 */
export const HOTEL_NOTICE = '이 포스팅은 네이버 여행 커넥트 활동의 일환으로, 예약 발생 시 수수료를 제공받습니다.';
export const HOTEL_BUTTON = '네이버 호텔에서 요금 보기';
export const HOTEL_PRICE_NOTE = '실시간 요금은 네이버 호텔에서 확인';
export const HOTEL_OFF = '지금은 예약 링크가 없습니다';
export const HOTEL_REL = 'sponsored noopener noreferrer nofollow';
export const ASK = '숙소에 확인';
/** 비교 글로 볼 가장 적은 숙소 수(TASK-077 설계: 글마다 5~7곳) */
export const MIN_HOTELS = 5;
/** 발급 주소 모양. 뒤에 값을 덧붙인 주소는 통과하지 못한다 */
export const HOTEL_LINK_RE = /^https:\/\/naver\.me\/[A-Za-z0-9]+$/;
const PHOTO_RE = /^https:\/\/tong\.visitkorea\.or\.kr\/[\w./-]+\.(?:jpe?g|png)$/i;

const has = (v) => typeof v === 'string' && v.trim() !== '';
const list = (v) => (Array.isArray(v) ? v : []);
/** 비교표 칸: 값이 없으면 "숙소에 확인" */
export const cell = (v) => (has(v) ? v.trim() : ASK);
export const HOTEL_COLS = [
	['위치', (h) => cell(h.location)], ['입실 / 퇴실', (h) => (has(h.checkin) || has(h.checkout) ? `${cell(h.checkin)} / ${cell(h.checkout)}` : ASK)],
	['온천·전망', (h) => cell(h.spa)], ['주차', (h) => cell(h.parking)], ['조식', (h) => cell(h.breakfast)], ['무장애 편의', (h) => cell(h.accessibility)],
];

// ── 금지 문구 ── '원'은 돈일 때만 잡는다("1. 원도심", "2 원하는"은 돈이 아니다)
const WON = String.raw`(?:\d[\d,.]*\s?[십백천만억]*|[십백천만억]+)\s?원(?:(?![가-힣])|(?=[은는이가을를의에대과씩선쯤]|짜리|부터|까지|정도|가량|안팎|미만|초과|으로|입니다|도(?!심)|만(?![한하])))`;
const BANNED = [
	['가격 단정', /최저\s?(?:가|요금)|(?:가장|제일)\s?(?:싼|싸|저렴|낮은\s?(?:1박\s?)?(?:가격|요금))|(?:가격|요금)[이은도]?\s?(?:가장|제일)\s?낮|특가|반값|땡처리/],
	['재촉', /임박|선착순|서두[르를]|서둘러|곧\s?마감|매진|남은\s?객실|객실[^.\n]{0,10}남(?:았|은|아)|예약(?:이|은|도)?\s?(?:많|몰리|폭주|급증)/],
	['숫자 요금', new RegExp(String.raw`(?:[₩$€¥£]|KRW|JPY|USD)\s?\d|\d\s?(?:KRW|JPY|USD)|${WON}|\d\s?(?:엔|달러|위안|바트|유로)(?![트터진스])|\d+\s?%\s?할인|할인[^.\n]{0,6}\d\s?%`)],
	['평점', /평점|별점|평가\s?점수|\d(?:\.\d+)?\s?점(?![심검포등차자유원령])|\d\.\d\s?\/\s?(?:5|10)(?!\d)|[★☆]/],
	['리뷰 수', /(?:리뷰|이용평|(?<!(?:조선|고려|신라)\s?)후기)[^.\n\d]{0,8}\d|\d[\d,]*\s?여?\s?(?:개|건|명)?의?\s?(?:이상의\s?)?(?:리뷰|후기)/],
	['묵어 본 것처럼 쓴 문장', /다녀왔|묵었|머물렀|투숙했|숙박했|(?:묵어|머물러|투숙해|이용해|직접\s?가|들어가)\s?(?:봤|보니|본\s)/],
];
/** 글자 하나에서 금지 문구 찾기 → ['숫자 요금 "12만 원"', …] */
export const textProblems = (s) => BANNED.flatMap(([why, re]) => { const m = String(s ?? '').match(re); return m ? [`${why} "${m[0].trim()}"`] : []; });

// ── 글 한 편 검사 ── 아래에 없는 칸(요금·평점 등)이 있으면 막는다
const KEYS = {
	글: ['title', 'description', 'pubDate', 'updatedDate', 'city', 'query', 'verdict', 'hotels', 'faq', 'sources', 'tourSlugs', 'checkedAt'],
	숙소: ['id', 'name', 'address', 'location', 'checkin', 'checkout', 'spa', 'parking', 'breakfast', 'accessibility', 'desc', 'note', 'link', 'status', 'photo'],
	사진: ['url', 'alt', 'source', 'license'],
};
const dated = (v) => +new Date(v ?? NaN) > Date.UTC(2026, 11, 1);
/** 머리말 어디에 있든 글자를 모두 꺼낸다(주소 칸은 따로 검사하므로 뺀다) */
const words = (v, k) => (['link', 'url', 'id'].includes(k) ? [] : typeof v === 'string' ? [v] : v && typeof v === 'object' && !(v instanceof Date) ? Object.entries(v).flatMap(([a, b]) => words(b, a)) : []);

/** 빈 배열이면 통과 */
export function hotelPostProblems(d, body = '') {
	const out = []; const need = (ok, why) => { if (!ok) out.push(why); };
	const known = (o, kind) => { const x = Object.keys(o ?? {}).filter((k) => !KEYS[kind].includes(k)); need(!x.length, `${kind}에 쓰지 않는 칸: ${x.join(', ')}`); };
	const hotels = list(d?.hotels), faq = list(d?.faq), sources = list(d?.sources);
	known(d, '글');
	for (const k of ['title', 'description', 'city', 'query', 'verdict']) need(has(d?.[k]), `${k} 없음`);
	for (const k of ['pubDate', 'checkedAt', 'updatedDate']) need(dated(d?.[k]) || (k === 'updatedDate' && d?.[k] === undefined), `${k} 날짜 이상`);
	need(hotels.length >= MIN_HOTELS, `숙소가 ${MIN_HOTELS}곳보다 적음`);
	need(has(body), '고르는 기준(본문) 없음');
	need(faq.length && faq.every((f) => has(f?.q) && has(f?.a)), '자주 묻는 질문 없음');
	need(sources.length && sources.every((s) => has(s?.name) && /^https:\/\/[^\s"<>]+$/.test(s?.url) && !/naver\./i.test(s.url)), '출처 없음 또는 출처 주소 이상');
	hotels.forEach((h, i) => {
		const n = h?.name || `${i + 1}번째 숙소`;
		known(h, '숙소');
		for (const k of ['id', 'name', 'address', 'desc']) need(has(h?.[k]), `${n}: ${k} 없음`);
		need(HOTEL_LINK_RE.test(h?.link ?? ''), `${n}: 발급 링크(naver.me) 아님`);
		need([undefined, 'ON', 'OFF'].includes(h?.status), `${n}: status 값 이상`);
		if (h?.photo) { known(h.photo, '사진'); need(PHOTO_RE.test(h.photo.url ?? '') && has(h.photo.source) && /^공공누리 제[13]유형/.test(h.photo.license ?? ''), `${n}: 사진 주소·출처·유형 이상`); }
	});
	for (const k of ['id', 'link', 'name']) need(new Set(hotels.map((h) => h?.[k])).size === hotels.length, `숙소 ${k} 중복`);
	for (const s of [...words(d), String(body)]) {
		out.push(...textProblems(s.replace(/[*_~`]/g, ''))); // "**12만** 원"처럼 굵은 글씨로 쪼갠 것도 이어서 본다
		const m = s.match(/https?:|www\.|<[a-z!/]|!\[|\]\((?!\/(?!\/|go\/))|^\s*\[[^\]]+\]:/im);
		need(!m, `글 안에 바깥 주소·태그·그림 "${s.slice(m?.index ?? 0, (m?.index ?? 0) + 30)}"`);
	}
	return [...new Set(out)];
}

// ── 판매 상태 ── 매일 상태 파일(src/data/travel_hotel_status.json, 숙소 번호 → 상태)에서 OFF·BLOCKED 면 끄고 맨 뒤로 보낸다.
//   파일에 없으면 글에 적힌 그대로라서 다시 켜지면 저절로 돌아온다(여행 비교 글 TRV-03 과 같은 규칙)
export const withHotelStatus = (hotels, daily = {}) => list(hotels)
	.map((h) => ({ ...h, status: h.status === 'OFF' || ['OFF', 'BLOCKED'].includes(daily?.[h.id]) ? 'OFF' : 'ON' }))
	.sort((a, b) => Number(a.status === 'OFF') - Number(b.status === 'OFF'));
/** 예약할 수 있는 숙소가 하나도 없을 때만 noindex(12/30 PM 결정, 여행 비교 글과 같은 원칙) */
export const hotelNoindex = (hotels) => !list(hotels).some((h) => h.status !== 'OFF');

/** 완성된 페이지 검사(배포 전 scripts/verify_build.mjs): 고지문이 첫 글자인지, 네이버 링크가 발급 주소 그대로인지, 금지 문구·요금·평점이 없는지 */
export function hotelPageProblems(html) {
	const main = (String(html).match(/<main[\s>][\s\S]*<\/main>/) ?? [''])[0];
	const texts = main.replace(/<(script|style)[\s\S]*?<\/\1>|<\/?(?:strong|em|b|i|del|code)(?:\s[^>]*)?>/g, '').split(/<[^>]*>/).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
	const out = texts.flatMap(textProblems);
	if (texts[0] !== HOTEL_NOTICE) out.push('맨 위에 고지문이 없다');
	for (const a of main.match(/<a\s[^>]*>/g) ?? []) {
		const href = a.match(/\shref="([^"]*)"/)?.[1] ?? '';
		if (/naver|\/go\//i.test(href) && !(HOTEL_LINK_RE.test(href) && a.includes(` rel="${HOTEL_REL}"`) && a.includes(' target="_blank"'))) out.push(`링크 이상 ${href}`);
	}
	if (/"(?:price|priceRange|offers|aggregateRating|ratingValue|reviewCount|starRating)"/.test(String(html))) out.push('구조화 자료에 가격·평점');
	return out;
}
