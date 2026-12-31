// HTL-02 (2026-12-30, TASK-080): 호텔 비교 글(/travel/hotel/<주소>/)의 고정 문구·글 검사·판매 상태. 순수 함수(빌드·시험 공용).
//   글 자료는 src/content/travel-hotels/<주소>.md. 머리말에 숙소 자료, 본문(마크다운)에는 "고르는 기준"만 쓴다. 파일은 travel-hotel-files.mjs 가 읽는다.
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
/** 화면이 글 자료를 이어 붙여 만드는 문장. 화면과 글 검사가 같은 것을 쓴다 */
export const HOTEL_NOTE = '예약 전 확인'; // 화면이 주의 문구 앞에 붙이는 말. 글 검사도 붙인 채로 읽는다
export const hotelLines = (d) => ({ meta: `${d.query} 비교 · 숙소 ${d.hotels.length}곳 · `, table: `${d.query} ${d.hotels.length}곳 한눈 비교표`, pick: `${d.city} 숙소 고르는 기준`, tours: `${d.city} 투어 비교` });

// ── 글자 다듬기 ── 글 검사와 완성된 페이지 검사가 똑같이 쓴다. 다르게 다듬으면 글 검사를 통과한 글이 배포 직전에 걸려 그날 배포가 모두 멈춘다
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** 부호 되돌리기(&#39; → '), 전각 → 반각, 안 보이는 글자 빼기, 줄바꿈·여러 칸 → 한 칸 */
const flat = (s) => String(s ?? '').replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(amp|lt|gt|quot|apos|nbsp));/gi, (_, d, x, n) => (n ? ENT[n.toLowerCase()] : String.fromCodePoint(parseInt(d ?? x, d ? 10 : 16))))
	.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();
/** HTML 에서 이어져 보이는 글자 덩어리들. 굵은 글씨로 쪼갠 "<strong>12만</strong> 원"은 이어서 본다 */
const segments = (html) => String(html).replace(/<(script|style)[\s\S]*?<\/\1>|<\/?(?:strong|em|b|i|del|code)(?:\s[^>]*)?>/g, '').split(/<[^>]*>/).map(flat).filter(Boolean);
/** 네이버로 나가거나 /go/ 를 거치는 주소. 읽을 수 없는 주소도 여기에 넣어 막는다 */
const isBuyLink = (href) => { try { const u = new URL(href, 'https://shopping-log.com'); return /(?:^|\.)naver\.(?:com|me)$/.test(u.hostname) || u.pathname.startsWith('/go/'); } catch { return true; } };

// ── 금지 문구 ──
/** 숫자 + 원. 뒤에 돈이 아닌 낱말이 붙었을 때만 봐준다("1 원도심", "10원 동전"). 반대로 조사를 늘어놓으면 빠뜨린 조사("원인", "원보다")에서 요금이 샌다 */
const WON = String.raw`(?:\d[\d,.]*\s?[십백천만억]*|(?<![가-힣])(?:[일이삼사오육칠팔구수몇]?[십백천만억]\s?)+)\s?원(?!도심|하[는면시신]|할 |룸|목|형|통|탁|칙|래|단|산지|천|적|격|데이|피스|터치|빵|\s?(?:짜리\s?)?(?:동전|지폐))`;
/** 단위 없이 적은 금액: "180,566", "18만대", "1박에 20만", "요금 180566" */
const BARE = String.raw`(?<![\d,.])\d{1,3}(?:,\d{3})+(?![\d,]|\.\d|\s?여?\s?(?:m|km|kg|평|명|실|대|석|권|개|년|톤|리터|종|그루|척|곳|가구|세대|인|층|칸|면|병|회))|\d\s?만\s?(?:대|선|부터|까지|에서|정도|안팎|내외|[초중후]반|[~\d-]|$)|(?:요금|가격|비용|숙박비|1박)[^.\d]{0,8}(?:\d{5,}|\d[\d,.]*\s?만(?!\s?(?:평|명|권)))`;
const BANNED = [
	['가격 단정', /최\s?저(?!\s?(?:기온|온도|수온|수심|연령|층))|(?:가장|제일|최고로?)\s?(?:싼|싸|쌉|쌌|경제적|알뜰|가성비|(?:낮은|적은)\s?(?:1박\s?)?(?:가격|요금|금액|비용|돈))|(?:가격|요금|금액|비용|값)[이은도]?\s?(?:가장|제일)\s?(?:낮|적)|(?:가장|제일)\s?(?:가격|요금|비용|값)이?\s?(?:낮|적|싸)|저렴|(?:더|보다)\s?싼\s?(?:곳|숙소|호텔)|값\s?싼|착한\s?가격|특가|핫\s?딜|반\s?값|땡처리|떨이|파격|할인가(?!능)|세일\s?(?:중|가|기간|행사)/],
	['재촉', /임박(?!물관)|품절|매진|서두르(?!지\s?(?:않아도|말))|서두를(?!\s?(?:필요|것))|서둘러|(?:곧|금방|조기|빨리)\s?마감|마감\s?직전|(?:빨리|얼른|지금\s?바로|지금)\s?예약(?!\s?(?:링크|가능))|오늘만|오늘까지만|단\s?하루|(?:예약|할인|혜택|객실)[^.]{0,6}선착순|선착순\s?(?:\d|예약|할인|마감|한정|혜택)|한정\s?(?:수량|판매|특가|할인)|수량\s?한정|놓치지\s?마|놓치면|(?:남은|잔여|마지막)\s?(?:객실|방(?!학|문|향)|\d+\s?(?:실|개|자리))|(?:객실|방|자리)[^.\d]{0,6}(?:얼마|거의|몇)[^.\d]{0,3}\s?남|\d\s?(?:실|개|자리|석)[가이만도뿐]?\s?남[았은아음습]|예약(?:이|은|도|률이|율이)?\s?(?:매우|아주|정말|특히|가장|제일|꽤|빠르게|빨리)?\s?(?:많|몰[리려린렸]|폭주|급증|찬다|찼)|예약률[^.\d]{0,4}\d|예약하지\s?않으면|보고\s?있는\s?사람|인기\s?(?:폭발|만점)|(?:인기|예약|판매)[^.\d]{0,4}\d+\s?위|\d\s?명[이가]?\s?(?:이미\s?)?(?:보고\s?있|예약했|예약\s?중)/],
	['숫자 요금', new RegExp(String.raw`(?:[₩$€¥£]|KRW|JPY|USD|EUR)\s?\d|\d\s?(?:[₩$€¥£]|KRW|JPY|USD|EUR|WON\b)|${WON}|${BARE}|\d\s?(?:엔|달러|위안|바트|유로|불(?![가-힣]))(?![트터진스틱])|\d\s?(?:%|퍼센트)\s?(?:할인|저렴|싸|쿠폰|적립|세일)|할인[^.]{0,6}\d\s?(?:%|퍼센트)`, 'i')],
	['평점', /평\s?점|(?<![가-힣])별\s?점(?![검심포])|평가\s?점수|이용자\s?점수|(?:점수|평가|지수|네이버|구글)[은는이가]?\s?\d+(?:\.\d|점)|만족도[^.\d]{0,6}\d|(?<![가-힣])별\s?(?:\d|한|두|세|네|다섯)\s?개|\d(?:\.\d+)?\s?점(?![심검포등차자유원령식])|\d\.\d\s?\/\s?(?:5|10)(?:\.0)?(?!\d|\.\d|\s?(?:k?m|분|층))|[★☆⭐]/],
	['리뷰 수', /(?:리뷰|이용평|댓글|(?<!(?:조선|고려|신라)\s?)후기)[^.\d]{0,8}\d[\d,.]*(?![\d,.]|-\d|\s?(?:곳|가지|년|월|일|시|층|번|세기|박|단계|쪽))|(?:\d[\d,.]*\s?[천만]?|수?[십백천만])\s?여?\s?(?:개|건|명)[^.\d]{0,8}(?:리뷰|후기|댓글|평가)|(?:리뷰|후기)[가는은이]?\s?(?:수?[십백천만]+\s?여?\s?(?:개|건)|(?:가장|제일|매우|아주|정말)?\s?많)|평가\s?\d[\d,]*\s?(?:건|개|명)/],
	['묵어 본 것처럼 쓴 문장', /다녀[왔온]|묵었|머물렀|(?:투숙|숙박|방문|체험|이용)했(?:다|습|어|는데)|(?:묵고|자고|머물다)\s?왔|(?:묵어|머물러|먹어|써|누워|들어가|(?<![가-힣])(?:가|자)|(?:투숙|숙박|이용|방문|체험|경험|\d박\s?)해)\s?(?:봤|보니|본(?![가-힣]))|(?<![가-힣])(?:제가|내가|저는|저희가?)\s[^.]{0,8}(?:묵|머문|머무|투숙|이용|방문)|(?:맛있었|좋았|친절했|깨끗했|편안?했|조용했|만족스러웠)/],
];
/** 글자 하나에서 금지 문구 찾기 → ['숫자 요금 "12만 원"', …] */
export const textProblems = (s) => BANNED.flatMap(([why, re]) => { const m = flat(s).match(re); return m ? [`${why} "${m[0].trim()}"`] : []; });

// ── 글 한 편 검사 ── 아래에 없는 칸(요금·평점 등)이 있으면 막는다
const KEYS = {
	글: ['title', 'description', 'pubDate', 'updatedDate', 'city', 'query', 'verdict', 'hotels', 'faq', 'sources', 'tourSlugs', 'checkedAt'],
	숙소: ['id', 'name', 'address', 'location', 'checkin', 'checkout', 'spa', 'parking', 'breakfast', 'accessibility', 'desc', 'note', 'link', 'status', 'photo'],
	사진: ['url', 'alt', 'source', 'license'], 질문: ['q', 'a'], 출처: ['name', 'url'],
};
/** 본문(마크다운을 바꾼 HTML)에 쓸 수 있는 태그. 그림·틀·스크립트·직접 쓴 태그와 바깥 링크가 있으면 글을 뺀다 */
const BODY_TAG = /^<\/?(?:p|[uo]l|li|strong|em|del|code|blockquote|h[2-4]|table|thead|tbody|tr|t[hd]|br|hr)(?: (?:id|class|align|start)="[^"]*")*\/?>$|^<\/a>$/;
const inside = (href) => { try { return /^\/(?!go\/)[\w가-힣-]+(?:\/[\w가-힣-]+)*\/?(?:#[\w가-힣-]+)?$/.test(decodeURI(href)); } catch { return false; } };
const dated = (v) => +new Date(v ?? NaN) > Date.UTC(2026, 11, 1);
/** 머리말 어디에 있든 글자를 모두 꺼낸다(주소 칸은 따로 검사하므로 뺀다) */
const words = (v, k) => (['link', 'url', 'id'].includes(k) ? [] : typeof v === 'string' ? [v] : v && typeof v === 'object' && !(v instanceof Date) ? Object.entries(v).flatMap(([a, b]) => words(b, a)) : []);

/** 빈 배열이면 통과. d 는 머리말, html 은 본문을 화면에 나갈 HTML 로 바꾼 것 */
export function hotelPostProblems(d, html = '') {
	const out = []; const need = (ok, why) => { if (!ok) out.push(why); };
	const known = (o, kind) => { const x = Object.keys(o ?? {}).filter((k) => !KEYS[kind].includes(k)); need(!x.length, `${kind}에 쓰지 않는 칸: ${x.join(', ')}`); };
	d = d && typeof d === 'object' ? d : {};
	const hotels = list(d.hotels).map((h) => h ?? {}), faq = list(d.faq), sources = list(d.sources);
	known(d, '글');
	for (const k of ['title', 'description', 'city', 'query', 'verdict']) need(has(d[k]), `${k} 없음`);
	for (const k of ['pubDate', 'checkedAt', 'updatedDate']) need(dated(d[k]) || (k === 'updatedDate' && d[k] === undefined), `${k} 날짜 이상`);
	need(hotels.length >= MIN_HOTELS, `숙소가 ${MIN_HOTELS}곳보다 적음`);
	need(faq.length && faq.every((f) => has(f?.q) && has(f?.a)), '자주 묻는 질문 없음'); faq.forEach((f) => known(f, '질문'));
	need(sources.length && sources.every((s) => has(s?.name) && /^https:\/\/[^\s"<>]+$/.test(s?.url) && !isBuyLink(s.url)), '출처 없음 또는 출처 주소 이상'); sources.forEach((s) => known(s, '출처'));
	need(d.tourSlugs == null || (Array.isArray(d.tourSlugs) && d.tourSlugs.every(has)), 'tourSlugs 이상');
	hotels.forEach((h, i) => {
		const n = has(h.name) ? h.name : `${i + 1}번째 숙소`;
		known(h, '숙소');
		for (const k of ['id', 'name', 'address', 'desc']) need(has(h[k]), `${n}: ${k} 없음`);
		for (const [k, v] of Object.entries(h)) need(k === 'photo' || v == null || typeof v === 'string', `${n}: ${k} 칸이 글자가 아님`);
		need(HOTEL_LINK_RE.test(h.link ?? ''), `${n}: 발급 링크(naver.me) 아님`);
		need([undefined, 'ON', 'OFF'].includes(h.status), `${n}: status 값 이상`);
		if (h.photo != null) { known(h.photo, '사진'); need(PHOTO_RE.test(h.photo.url ?? '') && has(h.photo.alt) && has(h.photo.source) && /^공공누리 제[13]유형/.test(h.photo.license ?? ''), `${n}: 사진 주소·설명·출처·유형 이상`); }
	});
	for (const k of ['id', 'link', 'name']) need(new Set(hotels.map((h) => h[k])).size === hotels.length, `숙소 ${k} 중복`);
	for (const s of [...words(d), ...Object.values(hotelLines({ ...d, hotels })), ...hotels.flatMap((h) => HOTEL_COLS.map(([, value]) => value(h))), ...hotels.filter((h) => has(h.note)).map((h) => `${HOTEL_NOTE} ${h.note}`)]) {
		out.push(...textProblems(s));
		const m = s.match(/https?:|www\.|<[a-z!/]|\*\*|\]\(|&#?\w+;/i); // 머리말 글자는 적힌 그대로 화면에 나간다
		need(!m, `머리말에 바깥 주소·태그·꾸밈 기호 "${s.slice(m?.index ?? 0, (m?.index ?? 0) + 30)}"`);
	}
	const texts = segments(html); need(texts.length, '고르는 기준(본문) 없음'); out.push(...texts.flatMap(textProblems));
	for (const t of String(html).match(/<[^>]*>/g) ?? []) { const a = t.match(/^<a href="([^"]*)">$/); need(a ? inside(a[1]) : BODY_TAG.test(t), `본문에 쓰지 않는 태그·링크 ${t.slice(0, 60)}`); }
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
	const texts = segments(main), out = texts.flatMap(textProblems);
	if (texts[0] !== HOTEL_NOTICE) out.push('맨 위에 고지문이 없다');
	for (const a of main.match(/<a\s[^>]*>/g) ?? []) {
		const href = flat(a.match(/\shref="([^"]*)"/)?.[1]);
		if (isBuyLink(href) && !(HOTEL_LINK_RE.test(href) && a.includes(` rel="${HOTEL_REL}"`) && a.includes(' target="_blank"'))) out.push(`링크 이상 ${href}`);
	}
	if (/"(?:price|priceRange|offers|aggregateRating|ratingValue|reviewCount|starRating)"/.test((String(html).match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) ?? []).join(''))) out.push('구조화 자료에 가격·평점');
	return out;
}
