// 가이드 지시문 노출 정리 — 빌드 시점 (CON-07 (나), 2026-12-07 PM B 결재·INC-01 조치 2, 사이클 20261207-1003)
// 왜: 10/22 릴레이(haiku) 전환 뒤 만든 가이드에 생성 프롬프트의 내부 용어가 그대로 실렸다.
//   "재료에는 ○○ 정보가 없다"(재료 = 프롬프트가 상품 데이터를 부르던 말), "features에"(필드명),
//   FAQ "A1 보충.", 화면에 없는 상품 번호("1번은…" — 비교표는 가격순이고 번호 열이 없다).
//   분석: claudedocs/company/tasks/CON-07/analysis.md (가이드 1,036 중 539 오염, 11/27 기준).
// 어떻게: 원본 md·주소·pubDate 는 그대로 두고, 화면에 나갈 때만 바꾼다.
//   본문 = remark-guide-clean.mjs(AST 텍스트 노드), 프론트매터(제목·설명·결론·추천·FAQ) = site.ts getGuides().
// 켜는 곳: GUIDE_CLEAN_SITES. 글이 "속한" 사이트(카테고리+발행일)로 판정한다 — 빌드 env 가 아니라 글 기준이라
//   여러 사이트를 같은 체크아웃에서 차례로 빌드해도(.astro 콘텐츠 캐시 공유) 결과가 같다.
// 되돌리기: GUIDE_CLEAN_SITES 에서 사이트를 빼거나 이 커밋 revert. 원본 md 를 안 건드려서 다음 빌드에 원복된다.
//   목록은 astro.config.mjs 에서 remark 옵션으로도 넘겨, 목록이 바뀌면 Astro 설정 해시가 바뀌어 콘텐츠 캐시가 비워진다.
// 1차(family, 12/3 결재)는 개발이 멈춘 채 3차가 먼저 나간다(12/7 대표 지시로 1차 확인 단계 생략). family·style·life 는 별도 결재.
// CON-12 (2026-12-21 PM B 결재, qa tasks/CON-07/verify_d3_20261221.md 2절): style·family·life 도 켠다 — 공개 화면에
//   "재료 상품 중"·"A1 보충."·"(작성자 메모, 글 외부) …" 가 그대로 보였다(style 여드름클렌징폼 1110).
//   본문 어디에 있든 "(작성자 메모, 글 외부)" 로 시작하는 문단은 통째로 뺀다(isWriterMemo, remark-guide-clean.mjs).
//   OPT-33(TASK-053) 제목 수정 43편은 전부 main·digital·food 라 세 사이트와 겹침 0 — 제외 코드 없음.
//   되돌리기: 아래 목록에서 세 사이트를 빼거나 CON-12 커밋 revert(원본 md 불변).

/** 정리를 켤 사이트(slug). main = shopping-log.com 본체. */
export const GUIDE_CLEAN_SITES = ['main', 'digital', 'food', 'style', 'family', 'life'];

// 생성기가 글 밖에 남긴 메모 문단(편집자에게 하는 말 — "발행 전에 재료 값을 확인해 주세요"). 독자에게 보일 이유가 없다.
const WRITER_MEMO = /^\s*[(（]\s*작성자 메모\s*,\s*글 외부\s*[)）]/;

/** 문단 글자가 생성기 메모("(작성자 메모, 글 외부) …")로 시작하는가 */
export function isWriterMemo(text) {
	return typeof text === 'string' && WRITER_MEMO.test(text);
}

// 글 → 사이트 판정. src/lib/site.ts SUB_SITES · astro.config.mjs SUB_DEFS 와 같은 규칙(바꾸면 셋 다).
const GROUP_SINCE = '2026-11-09';
const SUB_OWNERS = [
	{ cats: ['디지털/가전'], slug: 'digital' },
	{ cats: ['식품'], slug: 'food' },
	{ cats: ['화장품/미용', '패션의류', '패션잡화'], since: GROUP_SINCE, slug: 'style' },
	{ cats: ['출산/육아', '여가/생활편의'], since: GROUP_SINCE, slug: 'family' },
	{ cats: ['스포츠/레저', '가구/인테리어'], since: GROUP_SINCE, slug: 'life' },
];

/** 가이드가 속한 사이트 slug (본체 = 'main') */
export function guideSiteOf(category, pubDate) {
	const top = String(category || '').split('>')[0].trim();
	const d = pubDate instanceof Date ? pubDate : new Date(pubDate);
	const day = Number.isFinite(d.valueOf()) ? d.toISOString().slice(0, 10) : '';
	return SUB_OWNERS.find((s) => s.cats.includes(top) && (!s.since || day >= s.since))?.slug || 'main';
}

/** 이 가이드를 정리하는가 */
export function guideCleanOn(category, pubDate, sites = GUIDE_CLEAN_SITES) {
	return sites.includes(guideSiteOf(category, pubDate));
}

// ── "재료" (프롬프트 용어) ──
// 식품·주방가전 가이드에는 진짜 재료(식재료) 뜻도 많다("국내산 재료를 사용", "재료 본연의 맛", "재료를 갈 때").
// 그래서 낱말 전체를 바꾸지 않고, 지시문으로만 쓰이는 뒤따름(에는·상품·N종·정보…)일 때만 바꾼다.
// 주재료·식재료·원재료처럼 앞에 한글이 붙은 것은 손대지 않는다.
const MOD = '(?<!(?:국내산|국산|한방|유기농|요리|프리미엄|모든|추가|신선한|부드러운|다양한|지역의|귀한|전골|모시|이유식|무농약|천연|붙은|빚을|찾는|있는|페이지의) )';
const W = `(?<![가-힣])${MOD}재료`;
const TERM_RULES = [
	[/재재료/g, '재료'],
	// FAQ 답 앞의 "A1 보충." 표지(파서가 답에 붙여 넣은 것)
	[/[AQ]\d+\s?보충\s*[.:]\s*/g, ''],
	// "재료 2번 상품은" → 번호가 이름으로 바뀌므로 앞의 "재료 "만 뗀다
	[new RegExp(`${W} (?=[1-9][0-9·,~ ]*번)`, 'g'), ''],
	[new RegExp(`${W}로 (?:받은|제공된|제시된|준|주어진|소개된|들어온)`, 'g'), '비교 대상으로 고른'],
	[new RegExp(`${W} (\\d+)(종|개|가지)`, 'g'), '비교 상품 $1$2'],
	[new RegExp(`${W} ?상품`, 'g'), '비교 상품'],
	[new RegExp(`${W} (중|안|내|가운데|속)(?=[\\s,.에은는의서]|$)`, 'g'), '비교 상품 $1'],
	[new RegExp(`${W} (가격|용량|완제품|표기)`, 'g'), '비교 상품 $1'],
	[new RegExp(`${W} (목록|범위)`, 'g'), '비교 $1'],
	[new RegExp(`${W} (?:정보|데이터)`, 'g'), '판매처 정보'],
	[new RegExp(`${W} 설명`, 'g'), '판매처 설명'],
	[new RegExp(`${W} (기준|어디|기반)`, 'g'), '판매처 표시 $1'],
	[new RegExp(`${W}(에는|에서는|에서|에도|에)(?! 따라)`, 'g'), '판매처 표시$1'],
	[new RegExp(`${W}(상|만으로는|만으로|로는)(?![가-힣])`, 'g'), '판매처 표시$1'],
	[new RegExp(`${W}는 (?=[0-9])`, 'g'), '비교 상품은 '],
	[new RegExp(`${W}의 (?=상품|제품|판매|가격|브랜드|리뷰|features|두 |세 |[0-9]|완제품|케이스|교체|본체|특징|빌트인|스틱)`, 'g'), '비교 상품의 '],
	[new RegExp(`${W}로 (?=확인|계산|판단|알 수|단정|보장|증명|검증|확정)`, 'g'), '판매처 표시로 '],
	// 필드명 features → 판매처 태그 (영어 필드명은 어느 뜻으로도 글에 나올 이유가 없다)
	[/\bfeatures\b/gi, '판매처 태그'],
];

// ── 상품 번호 → 이름 ──
// 본문 "N번"은 프롬프트의 상품 순서(= 프론트매터 products 순서)를 가리킨다. 화면의 비교표는 가격순이고 번호 열이 없어
// 독자가 어느 상품인지 알 수 없다 → "브랜드+모델 약칭 제품"으로 바꾼다. "제품"(받침 ㅁ)을 붙이면 뒤 조사(은·이·을·과)가
// "번"(받침 ㄴ)과 같아서 문장이 그대로 맞는다.
const NAME_STOP = /^(?:20\d\d(?:년)?|\d{2}년|신제품|최신형|신형|정품|공식|당일발송|무료배송|국내정품|NEW|new|best|BEST|\+|-|\/)$/;
function nameTokens(name) {
	return String(name || '')
		.replace(/\[[^\]]*\]|【[^】]*】|\([^)]*\)/g, ' ')
		.split(/\s+/)
		.map((t) => t.replace(/[,.;:]+$/, ''))
		.filter((t) => t && !NAME_STOP.test(t));
}

/** 상품별 짧은 이름(앞 3낱말, 서로 겹치면 늘린다) */
export function shortNames(products = []) {
	const toks = products.map((p) => nameTokens(p.name));
	const n = toks.map(() => 3);
	for (let round = 0; round < 6; round++) {
		const names = toks.map((t, i) => t.slice(0, n[i]).join(' '));
		let changed = false;
		names.forEach((s, i) => {
			if (names.some((o, j) => j !== i && o === s) && n[i] < toks[i].length) { n[i]++; changed = true; }
		});
		if (!changed) break;
	}
	return toks.map((t, i) => t.slice(0, n[i]).join(' ') || String(products[i]?.name || '').trim());
}

const MARK = '\u0001';   // 끼워 넣은 이름 앞 표지 — 바로 앞 낱말이 같은 브랜드면("삼성 1번") 겹침을 지운 뒤 없앤다
const PARTICLE_TAIL = /(?:으로|이나|와|과|은|는|이|가|을|를|의|도|로|나|만)$/;
const squash = (s) => s.toLowerCase().replace(/\s+/g, '');

function replaceNumbers(text, products) {
	if (!products?.length || !/[1-9]번/.test(text)) return text;
	const names = shortNames(products);
	const nameOf = (k) => (k >= 1 && k <= products.length ? names[k - 1] : null);
	const fullOf = (k) => squash(`${products[k - 1].name} ${products[k - 1].store || ''}`);
	// ⓪ 이름 뒤 꼬리표 "지니비 나노흡착 종이질감필름 (1번)" → 꼬리표만 뗀다. 앞 글이 이름이 아니면 "(상품 이름)"
	let out = text.replace(/ ?\(([1-9])번\)/g, (m, d, at, s) => {
		const name = nameOf(Number(d));
		if (!name) return m;
		const head = squash(s.slice(0, at).split(/[\n.]/).pop().replace(/^[#\s*\-]+/, ''));
		return head.length >= 4 && fullOf(Number(d)).includes(head) ? '' : `(${name})`;
	});
	// ① 묶음 "1·3·6번", "2, 4번", "5~7번" → "A·B·C 제품"
	out = out.replace(/(?<![0-9.,·~])([1-9](?:\s?[·,~]\s?[1-9])+)번(?![0-9째호지])/g, (m, list) => {
		const nums = [];
		for (const part of list.split(/\s?[·,]\s?/)) {
			const r = part.split(/\s?~\s?/).map(Number);
			if (r.length === 2) for (let k = r[0]; k <= r[1]; k++) nums.push(k);
			else nums.push(r[0]);
		}
		const got = nums.map(nameOf);
		if (got.some((x) => !x) || nums.length > 7) return m;
		return `${MARK}${got.join('·')} 제품`;
	});
	// ② 하나 "1번"
	out = out.replace(/(?<![0-9.,·~])([1-9])번(?![0-9째호지])( (?:상품|제품)| (\S+))?/g, (m, d, tail, word) => {
		const name = nameOf(Number(d));
		if (!name) return m;
		if (tail && /^ (?:상품|제품)$/.test(tail)) return `${MARK}${name}${tail}`;   // "1번 상품" → "A 상품"
		if (word) {
			// "1번 팩세이프 제품", "### 1번 마우스손목받침대 …" → 뒤에 이미 이름이 오면 번호만 뗀다
			const core = squash(word.replace(/[,.)]+$/, '').replace(PARTICLE_TAIL, ''));
			if (core.length >= 2 && fullOf(Number(d)).includes(core)) return word;
			return `${MARK}${name} 제품 ${word}`;
		}
		return `${MARK}${name} 제품`;
	});
	// "삼성 ␁삼성 …" → "␁삼성 …"
	out = out.replace(new RegExp(`(\\S+) ${MARK}(?=\\1(?:\\s|$))`, 'g'), MARK);
	return out.split(MARK).join('');
}

/** 글 한 덩어리(문장·문단)의 지시문 문구를 정리한다. products 가 있으면 번호도 이름으로. */
export function cleanGuideText(text, products) {
	if (typeof text !== 'string' || !text) return text;
	let out = text;
	for (const [re, to] of TERM_RULES) out = out.replace(re, to);
	return replaceNumbers(out, products);
}

/** 프론트매터(화면·구조화 데이터·목록·RSS 에 나가는 글자)를 정리한 사본. products(이름·가격)는 그대로. */
export function cleanGuideData(data) {
	const P = data.products;
	const c = (s) => cleanGuideText(s, P);
	return {
		...data,
		title: c(data.title),
		description: c(data.description),
		...(data.verdict != null ? { verdict: c(data.verdict) } : {}),
		...(data.picks ? { picks: data.picks.map((p) => ({ ...p, label: c(p.label), reason: c(p.reason) })) } : {}),
		...(data.faq ? { faq: data.faq.map((f) => ({ q: c(f.q), a: c(f.a) })) } : {}),
	};
}
