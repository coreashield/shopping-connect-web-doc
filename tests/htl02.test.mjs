// HTL-02 (2026-12-30, TASK-080) 호텔 비교 글(/travel/hotel/): 고지·링크 원문·금지 문구·켜기 끄기·목록. 실행: node --test tests/htl02.test.mjs
//   실제 화면 파일을 더미 글로 그려 본다(머리·꼬리 부품만 빈 것으로 바꾼다). 전체 빌드·네트워크 없음. 여기 나오는 숙소는 모두 지어낸 이름이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import * as H from '../src/lib/travel-hotel-post.mjs';
import { hotelNoindexPaths } from '../src/lib/travel-hotel-noindex.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const lib = (n) => new URL(`../src/lib/${n}`, import.meta.url).href;

// ── 더미 글 ──
const hotel = (n, more = {}) => ({ id: `1_${n}`, name: `시험 호텔 ${n}`, address: `시험시 바닷가로 ${n}`, location: '시험역에서 직선 0.6km', checkin: '15:00', checkout: '11:00', spa: '실내 온천수 수영장', parking: '가능', breakfast: '', accessibility: '승강기, 장애인 화장실', desc: `${n}번 시험 숙소 설명입니다.`, link: `https://naver.me/Test${n}`, ...more });
const photo = { url: 'https://tong.visitkorea.or.kr/cms/resource/56/3510356_image2_1.JPG', alt: '시험 호텔 바깥 모습', source: '한국관광공사', license: '공공누리 제3유형(출처표시·변경금지)' };
const BODY = '역에서 걸어갈지, 차로 갈지 먼저 정합니다.\n\n1. 원도심과 가까운 곳\n2. [부산 배편 비교](/travel/compare/busan-fukuoka-ferry/)';
const post = (more = {}) => ({
	title: '시험시 온천호텔 5곳 비교', description: '위치와 입실 시각을 비교했다.', pubDate: new Date('2026-12-31'), checkedAt: new Date('2026-12-30'), city: '시험시', query: '시험시온천호텔',
	verdict: '역에서 가까운 곳을 찾으면 1번이 맞다.', hotels: [hotel(1, { photo, note: '온천은 일부 객실에만 있습니다.' }), hotel(2, { checkin: '', spa: undefined }), hotel(3), hotel(4), hotel(5)],
	faq: [{ q: '몇 시에 입실하나요?', a: '다섯 곳 모두 오후 3시입니다.' }], sources: [{ name: '한국관광공사 국문 관광정보 서비스', url: 'https://www.data.go.kr/data/15101578/openapi.do' }], tourSlugs: [], ...more,
});
const hotels = (...more) => ({ hotels: post().hotels.map((h, i) => ({ ...h, ...more[i] })) });
const bad = (more, body = BODY) => H.hotelPostProblems(post(more), body).join('\n');

// ── 실제 .astro 파일 그리기(발행과 같은 공백 압축) ──
const astro = async (src, imports = {}) => {
	const { code, diagnostics } = await transform(src, { filename: 'P.astro', compact: true, scopedStyleStrategy: 'attribute', internalURL: import.meta.resolve('astro/compiler-runtime'), resolvePath: async (s) => s });
	assert.deepEqual(diagnostics.filter((d) => d.severity === 1), []);
	let out = stripTypeScriptTypes(code).replace(/^import "[^"]*type=style[^"]*";$/mg, '');
	for (const [from, to] of Object.entries(imports)) out = out.replaceAll(`'${from}'`, JSON.stringify(to));
	return js(out);
};
const PARTS = { BaseHead: await astro('<title>{Astro.props.title}</title>{Astro.props.noindex && <meta name="robots" content="noindex, follow" />}{Astro.props.ads === false && <meta name="x-ads" content="off" />}'), Header: await astro('<header>메뉴</header>'), Footer: await astro('<footer>꼬리</footer>') };
const parts = (up) => Object.fromEntries(Object.entries(PARTS).map(([k, v]) => [`${up}components/${k}.astro`, v]));
const consts = js("export const AUTHOR_NODE = { '@type': 'Person', name: '시험' }; export const ORGANIZATION = { '@type': 'Organization', name: '시험' };");
const box = await AstroContainer.create();
const draw = async (url, options) => box.renderToString((await import(url)).default, options);
const LAYOUT = await astro(read('src/layouts/HotelPost.astro'), { ...parts('../'), '../lib/site': js("export const SITE_URL = 'https://shopping-log.com';"), '../consts': consts, '../lib/travel-hotel-post.mjs': lib('travel-hotel-post.mjs') });
const page = (more = {}, tours = []) => { const d = post(more); return draw(LAYOUT, { props: { ...d, hotels: H.withHotelStatus(d.hotels), slug: 'dummy', tours }, slots: { default: '<p>역에서 걸어갈지 먼저 정합니다.</p>' } }); };
const text = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('더미 글 화면: 고지가 맨 위 글자, 순서는 결론 → 비교표 → 숙소별 설명 → 고르는 기준 → 질문 → 출처 → 투어 글', async () => {
	const html = await page({}, [{ href: '/travel/compare/dummy-tour/', title: '시험시 투어 비교' }]);
	assert.deepEqual(H.hotelPageProblems(html), []);
	assert.match(html, /<main class="hotel"[^>]*>\s*<article[^>]*>\s*<p class="disclosure"[^>]*>이 포스팅은 네이버 여행 커넥트 활동의 일환으로, 예약 발생 시 수수료를 제공받습니다\.<\/p>\s*<h1/);
	const at = ['수수료를 제공받습니다', '<h1', '1번이 맞다', 'id="compare-table"', '숙소별 상세 설명', '시험시 숙소 고르는 기준', '자주 묻는 질문', '<h2>출처', 'href="/travel/compare/dummy-tour/"'].map((s) => html.replace(/ data-astro-cid-\w+/g, '').indexOf(s));
	assert.ok(at.every((x, i) => x > 0 && (!i || x > at[i - 1])), String(at));
	assert.ok(!html.includes('noindex') && html.includes('x-ads') && html.includes('숙소 정보는 2026-12-30에'), '색인 대상, 광고 코드 없음, 확인한 날');
	assert.ok(!(await page()).includes('투어 비교'), '이을 투어 글이 없으면 칸도 없다');
});

test('버튼: 발급 주소 원문 그대로 새 창, 숙소마다 표와 설명에 하나씩, 요금 안내 문구 고정', async () => {
	const html = await page();
	const links = [...html.matchAll(/<a class="buy" href="([^"]*)" rel="([^"]*)" target="_blank"[^>]*>([^<]*)<\/a>/g)];
	assert.deepEqual(links.map((m) => m[1]), [1, 2, 3, 4, 5, 1, 2, 3, 4, 5].map((n) => `https://naver.me/Test${n}`));
	assert.ok(links.every((m) => m[2] === 'sponsored noopener noreferrer nofollow' && m[3] === '네이버 호텔에서 요금 보기'));
	assert.equal(html.split('naver.me').length - 1, 10, '구조화 자료에는 제휴 주소를 넣지 않는다');
	assert.equal(html.split('실시간 요금은 네이버 호텔에서 확인').length - 1, 6, '표 아래 1번, 숙소마다 1번');
	assert.doesNotMatch(html, /<script(?! type="application\/ld\+json")|onclick|ping=|\/go\//);
});

test('비교표: 정해진 칸, 없는 값은 "숙소에 확인"', async () => {
	const html = (await page()).replace(/ data-astro-cid-\w+/g, '');
	assert.deepEqual([...html.matchAll(/<th scope="col">([^<]*)/g)].map((m) => m[1]), ['숙소', '위치', '입실 / 퇴실', '온천·전망', '주차', '조식', '무장애 편의']);
	const row = (n) => [...html.split('<tr>')[n + 1].matchAll(/<td>([^<]*)/g)].map((m) => m[1]);
	assert.deepEqual(row(1), ['시험역에서 직선 0.6km', '15:00 / 11:00', '실내 온천수 수영장', '가능', '숙소에 확인', '승강기, 장애인 화장실']);
	assert.deepEqual(row(2).slice(1, 3), ['숙소에 확인 / 11:00', '숙소에 확인']);
});

test('사진: 원본 주소 그대로, 자르기·둥근 모서리 없음, 바로 아래 출처와 유형. 사진이 없으면 칸도 없다', async () => {
	const html = (await page()).replace(/ data-astro-cid-\w+/g, '');
	assert.ok(html.includes(`<figure><img src="${photo.url}" alt="${photo.alt}" loading="lazy" decoding="async"><figcaption class="small">사진 출처: 한국관광공사 · 공공누리 제3유형(출처표시·변경금지)</figcaption></figure>`));
	assert.equal(html.split('<img').length, 2); assert.equal(html.split('예약 전 확인').length, 2, '주의할 점도 적힌 숙소에만');
	const css = read('src/layouts/HotelPost.astro').match(/<style>[\s\S]*<\/style>/)[0];
	assert.match(css, /figure img \{ max-width: 100%; height: auto; object-fit: contain; border-radius: 0; display: block; \}/);
	assert.doesNotMatch(css, /cover|aspect-ratio|clip|filter|overflow: hidden/);
});

test('구조화 자료: 글·숙소 목록·질문·경로만 있고 가격·평점·제휴 주소가 없다', async () => {
	const ld = [...(await page()).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
	assert.deepEqual(ld.map((x) => x['@type']), ['BlogPosting', 'ItemList', 'FAQPage', 'BreadcrumbList']);
	assert.deepEqual(ld[1].itemListElement.map((x) => Object.keys(x).join()), Array(5).fill('@type,position,name,url'));
	assert.equal(ld[1].itemListElement[4].url, 'https://shopping-log.com/travel/hotel/dummy/#stay-5');
	assert.doesNotMatch(JSON.stringify(ld), /price|rating|review|offers|naver/i);
});

test('켜기·끄기: 꺼진 숙소는 버튼 없이 맨 뒤로, 모두 꺼졌을 때만 noindex, 매일 상태 파일이 다시 켜지면 돌아온다', async () => {
	const one = await page(hotels({ status: 'OFF' }));
	assert.ok(!one.includes('naver.me/Test1"') && !one.includes('noindex') && text(one).includes('시험 호텔 1 지금은 예약 링크가 없습니다'));
	assert.equal([...one.matchAll(/<h3[^>]*>([^<]*)/g)].at(-1)[1], '시험 호텔 1');
	const all = await page({ hotels: post().hotels.map((h) => ({ ...h, status: 'OFF' })) });
	assert.ok(all.includes('content="noindex, follow"') && !all.includes('naver.me'));
	assert.deepEqual(H.hotelPageProblems(all), []);
	const st = (daily) => H.withHotelStatus(post().hotels, daily).map((h) => h.status).join();
	assert.deepEqual([st({}), st({ '1_2': 'BLOCKED' }), st({ '1_2': 'ON', '9_9': 'OFF' }), st(null)], ['ON,ON,ON,ON,ON', 'ON,ON,ON,ON,OFF', 'ON,ON,ON,ON,ON', 'ON,ON,ON,ON,ON']);
	assert.deepEqual([[], undefined, [{ status: 'OFF' }], [{ status: 'OFF' }, {}]].map(H.hotelNoindex), [true, true, true, false]);
});

test('사이트맵: 모두 꺼진 글만 빼고, 읽지 못하는 꼴이면 그대로 둔다', () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'htl02-'));
	const put = (p, s) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), s); };
	try {
		put('src/data/travel_hotel_status.json', '{"1_1":"OFF"}');
		assert.equal(hotelNoindexPaths(root).size, 0, '글 폴더가 없어도 된다');
		const md = (list) => `---\r\ntitle: "x"\r\nhotels: ${list}\r\n---\r\n본문\r\n`;
		put('src/content/travel-hotels/off.md', md('[{"id":"1_1"},{"id":"1_2","status":"OFF"}]')); put('src/content/travel-hotels/on.md', md('[{"id":"1_1"},{"id":"1_2"}]')); put('src/content/travel-hotels/odd.md', md('\r\n  - id: 1_1')); put('src/content/travel-hotels/broken.md', md('[{"id":]'));
		assert.deepEqual([...hotelNoindexPaths(root)], ['/travel/hotel/off/']);
	} finally { fs.rmSync(root, { recursive: true, force: true }); }
	assert.match(read('astro.config.mjs'), /&& !HOTEL_NOINDEX\.has\(new URL\(page\)\.pathname\)/);
	assert.match(read('src/pages/sitemap-google.xml.ts'), /for \(const h of await getTravelHotels\(\)\) if \(!hotelNoindex\(h\.data\.hotels\)\) add\(`\$\{HOTEL_BASE\}\$\{h\.id\}\/`/);
});

test('금지 문구: 막아야 할 문장은 모두 막고, 숫자가 든 보통 문장은 막지 않는다', () => {
	for (const s of ['최저가 보장', '최저 요금', '가장 싼 곳', '제일 저렴한', '요금이 가장 낮은', '특가', '반값', '마감 임박', '곧 마감', '선착순', '서둘러 예약', '남은 객실 2개', '객실이 3개 남았다', '예약이 많은 곳', '예약 많음',
		'1박 180,566원', '12만 원대', '15만원선', '3만 5천 원부터', '십만 원', '₩120,000', '100 달러', '20% 할인', '할인율 20%', '9.1점', '평점 9.1', '별점이 높은', '4.8/5', '10점 만점', '★★★★', '리뷰 1,200개', '리뷰가 1,200개', '후기 300건', '1,200개의 리뷰',
		'지난달 다녀왔다', '하루 묵었는데', '묵어 보니 좋았다', '직접 가 보니', '이용해 봤다']) assert.ok(H.textProblems(s).length, s);
	for (const s of ['1. 원도심과 가깝다', '2 원하는 시간', '인천 원도심', '객실 532실', '4성급', '해운대역에서 0.6km', '15:00 / 11:00', '지하 1층 점심 식당', '주차 120대', '무료 주차 1대', '조선 후기 18세기 건물', '수심 1.2m', '객실은 남향이다', '예약 전에 많이 묻는 질문', '입실 마감 22:00', '24시 편의점', '3점검 주기',
		'본관과 별관', '숙소가 본 건물 옆에 있다', '이용해 보세요', H.HOTEL_NOTICE, H.HOTEL_BUTTON, H.HOTEL_PRICE_NOTE, H.HOTEL_OFF]) assert.deepEqual(H.textProblems(s), [], s);
});

test('글 검사: 바른 글은 통과하고, 빠지거나 틀린 칸·모르는 칸·링크·사진·본문은 이유와 함께 막는다', () => {
	assert.equal(bad({}), '');
	for (const k of ['title', 'description', 'city', 'query', 'verdict']) assert.equal(bad({ [k]: undefined }), `${k} 없음`);
	for (const k of ['pubDate', 'checkedAt']) for (const v of [undefined, null, 'x', new Date(NaN), new Date(0)]) assert.equal(bad({ [k]: v }), `${k} 날짜 이상`);
	assert.deepEqual([undefined, new Date('2027-01-02'), null].map((updatedDate) => bad({ updatedDate })), ['', '', 'updatedDate 날짜 이상'], '빈 값이 1970년으로 바뀌어 사이트맵에 나가지 않는다');
	for (const k of ['id', 'name', 'address', 'desc']) assert.match(bad(hotels({ [k]: ' ' })), new RegExp(`${k} 없음`), k);
	assert.match(bad({ hotels: post().hotels.slice(1) }), /5곳보다 적음/);
	assert.match(bad({}, ' '), /본문/); assert.match(bad({ faq: [] }), /질문 없음/); assert.match(bad({ sources: [] }), /출처/);
	for (const url of ['https://hotels.naver.com/x', 'http://a.kr/', 'javascript:1']) assert.match(bad({ sources: [{ name: 'x', url }] }), /출처/);
	for (const link of ['https://naver.me/Ab1?x=1', 'http://naver.me/Ab1', 'https://naver.me.evil.kr/a', 'https://hotels.naver.com/a', '/go/1?u=https://naver.me/Ab1', '', undefined]) assert.match(bad(hotels({ link })), /발급 링크\(naver\.me\) 아님/, String(link));
	assert.match(bad(hotels({}, { link: 'https://naver.me/Test1' })), /link 중복/); assert.match(bad(hotels({ status: 'on' })), /status/);
	for (const p of [{ url: 'https://phinf.pstatic.net/a.jpg' }, { url: 'https://img.visitkorea.or.kr/a.jpg' }, { url: `${photo.url}?w=300` }, { source: '' }, { license: undefined }, { license: '공공누리 제4유형' }]) assert.match(bad(hotels({ photo: { ...photo, ...p } })), /사진/);
	// 네이버 목록에서 옮겨 온 칸은 화면에 안 나가더라도 막는다
	for (const k of ['price', 'rating', 'reviewCount', 'isBookedMany']) { assert.match(bad(hotels({ [k]: 9.1 })), new RegExp(`숙소에 쓰지 않는 칸: ${k}`)); assert.match(bad({ [k]: 1 }), /글에 쓰지 않는 칸/); }
	assert.match(bad(hotels({ desc: '1박 12만 원입니다.' })), /숫자 요금 "12만 원"/); assert.match(bad({ faq: [{ q: '평점은?', a: '높다' }] }), /평점/); assert.match(bad({}, '가장 싼 곳을 고른다'), /가격 단정/); assert.match(bad({}, '1박 **12만** 원'), /숫자 요금/);
	for (const s of ['https://a.kr', '[x](//a.kr)', '[x](/go/1)', '[x](http://a.kr)', '![x](/a.jpg)', '<img src=x>', '<script>', '[x][a]\n\n[a]: //a.kr']) assert.match(bad({}, s), /바깥 주소·태그·그림/, s);
	assert.ok(H.hotelPostProblems(undefined).length && H.hotelPostProblems({ hotels: [null], faq: [null], sources: [null] }, 'x').length, '엉뚱한 값에도 멈추지 않는다');
	// 저장소에 들어온 진짜 글도 같은 검사를 받는다(12/30 현재 0편)
	for (const f of fs.readdirSync(path.join(ROOT, 'src/content/travel-hotels')).filter((x) => x.endsWith('.md'))) {
		const [, head, body] = read(`src/content/travel-hotels/${f}`).match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
		assert.deepEqual(H.hotelPostProblems(Object.fromEntries(head.split('\n').map((l) => { const i = l.indexOf(': '); return [l.slice(0, i), JSON.parse(l.slice(i + 2))]; })), body), [], f);
	}
});

test('완성된 페이지 검사: 고지 누락·위치, 링크 변형, 요금·평점을 배포 직전에 막는다', async () => {
	const ok = await page(), notice = ok.match(/<p class="disclosure"[^>]*>[^<]*<\/p>/)[0];
	const cases = { '고지문': [[notice, ''], [notice, `<h2>먼저</h2>${notice}`], [notice, `<img alt="${H.HOTEL_NOTICE}">`], [H.HOTEL_NOTICE, H.HOTEL_NOTICE.replace('네이버 ', '')]], '링크 이상': [['naver.me/Test1"', 'naver.me/Test1?a=1"'], ['https://naver.me/Test1"', '/go/1?u=https://naver.me/Test1"'], [` rel="${H.HOTEL_REL}"`, ''], [' target="_blank"', '']], '가격·평점': [['"@type":"ItemList"', '"@type":"ItemList","aggregateRating":{}']], '가격 단정': [['걸어갈지', '최저가로'], ['걸어갈지', '<strong>최저</strong>가로']] };
	for (const [why, list] of Object.entries(cases)) for (const [from, to] of list) { assert.ok(ok.includes(from), from); assert.match(H.hotelPageProblems(ok.replace(from, to)).join(), new RegExp(why), to); }
	const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'htl02-'));
	const run = () => spawnSync(process.execPath, [path.join(ROOT, 'scripts/verify_build.mjs'), dist], { encoding: 'utf8' });
	const put = (html) => { fs.mkdirSync(path.join(dist, 'travel/hotel/dummy'), { recursive: true }); fs.writeFileSync(path.join(dist, 'travel/hotel/dummy/index.html'), html); };
	try {
		fs.mkdirSync(path.join(dist, 'blog/a'), { recursive: true }); fs.writeFileSync(path.join(dist, 'blog/a/index.html'), '<h2 id="x">x</h2>');
		assert.equal(run().status, 0, '호텔 글이 없으면 전과 같다');
		put(ok); assert.equal(run().status, 0);
		put(ok.replace(notice, '')); const r = run(); assert.equal(r.status, 1); assert.match(r.stderr, /dummy: 맨 위에 고지문이 없다/);
	} finally { fs.rmSync(dist, { recursive: true, force: true }); }
});

test('불러오기: 서브사이트는 0편, 검사에 걸린 글만 빠지고 나머지는 최신순·오늘 상태로 나온다', async () => {
	const src = read('src/lib/site.ts'); const fn = src.slice(src.indexOf('export async function getTravelHotels'));
	const entry = (id, day, more) => ({ id, body: BODY, data: post({ pubDate: new Date(day), ...more }) });
	const load = async (category) => (await import(js(`import { hotelPostProblems, withHotelStatus } from ${JSON.stringify(lib('travel-hotel-post.mjs'))};\nconst SITE_CATEGORY = ${JSON.stringify(category)}, hotelStatus = { '1_5': 'OFF' }, getCollection = async (n) => globalThis.__htl02[n];\n${stripTypeScriptTypes(fn)}`))).getTravelHotels();
	globalThis.__htl02 = { 'travel-hotels': [entry('old', '2026-12-30'), entry('new', '2026-12-31'), entry('wrong', '2026-12-31', { title: '특가 호텔' })] };
	const log = []; const err = console.error; console.error = (s) => log.push(s);
	try {
		const got = await load('');
		assert.deepEqual(got.map((g) => g.id), ['new', 'old']); assert.equal(got[0].data.hotels[4].status, 'OFF');
		assert.deepEqual(log, ['❌ [travel/hotel] wrong 글을 뺐다: 가격 단정 "특가"']);
		assert.deepEqual(await load('식품'), []);
	} finally { console.error = err; }
});

test('/travel/ 목록: 호텔 글이 없으면 출력이 한 글자도 다르지 않고, 있으면 카드에 글자만 나온다', async () => {
	const src = read('src/pages/travel/index.astro');
	const add = src.slice(src.indexOf('{hotelCards.length > 0 && ('), src.indexOf('{guideCards.length > 0 && ('));
	assert.ok(add.endsWith(')}') && src.split(add).length === 2);
	const trip = { id: 't', data: { title: '여행', productName: '여행', destination: '몽골', agency: '여행사', price: 1590000, departureDate: '2027-05-01', nights: '4박5일', status: 'available', priceCheckedAt: '2026-12-20' } };
	const guide = { id: 'g', data: { title: '투어 비교', query: '투어', category: '여행/해외', heroImage: 'https://a.kr/a.jpg', pubDate: new Date('2026-12-20'), products: [1, 2, 3].map((n) => ({ productId: `${n}`, price: n * 1000 })) } };
	const render = async (source, posts) => { globalThis.__trv = { trips: [trip], guides: [guide], posts }; return draw(await astro(source, { ...parts('../../'), '../../lib/site': js("const v = (k) => async () => globalThis.__trv[k]; export const SITE_URL = 'https://shopping-log.com', getTravel = v('trips'), getTravelGuides = v('guides'), getTravelHotels = v('posts');"), '../../consts': consts, '../../lib/travel-compare.mjs': lib('travel-compare.mjs'), '../../lib/travel-price.mjs': lib('travel-price.mjs'), '../../lib/travel-hotel-post.mjs': lib('travel-hotel-post.mjs') }), {}); };
	const off = { hotels: [{ status: 'OFF' }] };
	const before = await render(src.replace(add, ''), []);
	assert.equal(await render(src, []), before); assert.equal(await render(src, [{ id: 'x', data: { ...post(), ...off } }]), before, '모두 꺼진 글은 싣지 않는다');
	const html = (await render(src, [{ id: 'dummy', data: post() }])).replace(/ data-astro-cid-\w+/g, '');
	assert.ok(html.includes('<a class="tg-card" href="/travel/hotel/dummy/">') && text(html).includes('시험시 온천호텔 5곳 비교 숙소 5곳 · 실시간 요금은 네이버 호텔에서 확인'));
	assert.equal(html.split('<img').length, before.split('<img').length, '카드에 사진 없음');
});
