// UI-02 (TASK-089) /travel/ 허브 분위기 커버·여행 전용 스타일·모바일 상단 메뉴. 실행: node --test tests/ui02.test.mjs
//   정적 검사 + 순수 함수 + @astrojs/compiler 변환. 빌드·네트워크·DB·git 이력 없음.
//   (GuidePost·BlogPost 0줄은 git 에 기대는 시험으로 만들지 않았다 — 보고서의 git diff --stat 로 증명한다)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from '@astrojs/compiler';
import { pickTravelCover, TRAVEL_COVERS } from '../src/lib/travel-cover.mjs';

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => fs.readFileSync(at(p), 'utf8');
const C = TRAVEL_COVERS;

// 지금 있는 여행 비교 글 14편의 기대값. 글이 늘면 아래 '전 편' 시험이 라벨 종류만 확인한다.
const EXPECT = {
	'bali-tour': [C.seasia, '동남아·휴양'],
	'bohol-island-hopping': [C.seasia, '동남아·휴양'],
	'busan-ferry-tsushima-osaka': [C.coastal, '해안·배편'],
	'busan-fukuoka-ferry': [C.coastal, '해안·배편'],
	'danang-banahills-hoian-tour': [C.seasia, '동남아·휴양'],
	'fukuoka-yufuin-beppu-bus-tour': [C.onsen, '일본·온천'],
	'kotakinabalu-tour': [C.seasia, '동남아·휴양'],
	'nhatrang-city-tour': [C.seasia, '동남아·휴양'],
	'nhatrang-island-hopping': [C.seasia, '동남아·휴양'],
	'osaka-kyoto-tour': [C.onsen, '일본·온천'],
	'phuquoc-island-tour': [C.seasia, '동남아·휴양'],
	'sapporo-biei-furano-tour': [C.winter, '겨울·설경'],
	'tokyo-fuji-hakone-tour': [C.onsen, '일본·온천'],
	'tsushima-tour': [C.coastal, '해안·배편'],
};
const guides = fs.readdirSync(at('src/content/travel-guides/')).filter((f) => f.endsWith('.md')).map((f) => {
	const slug = f.replace(/\.md$/, '');
	return { slug, title: JSON.parse(read(`src/content/travel-guides/${f}`).match(/^title: (.*)$/m)[1]) };
});

test('UI-02 커버: 현재 여행 비교 글 14편의 매핑', () => {
	for (const [slug, [src, regionLabel]] of Object.entries(EXPECT)) {
		const g = guides.find((x) => x.slug === slug);
		assert.ok(g, `${slug} 글이 있다`);
		assert.deepEqual(pickTravelCover(slug, g.title), { src, regionLabel }, slug);
		// 허브는 슬러그 뒤에 '/'가 붙은 채로 넘긴다 — 결과가 같아야 한다
		assert.deepEqual(pickTravelCover(`${slug}/`, g.title), { src, regionLabel }, `${slug}/`);
	}
});

test('UI-02 커버: 어떤 글이 와도 커버 4장·라벨 5종 안에서만 고른다', () => {
	const labels = ['해안·배편', '겨울·설경', '동남아·휴양', '일본·온천', '해안·도시'];
	for (const g of guides) {
		const c = pickTravelCover(g.slug, g.title);
		assert.ok(Object.values(C).includes(c.src), g.slug);
		assert.ok(labels.includes(c.regionLabel), g.slug);
	}
});

test('UI-02 커버: 스키·해외 호텔·배편 우선순위·기본값', () => {
	assert.deepEqual(pickTravelCover('vivaldi-park-ski', '비발디파크 스키 리프트권 비교'), { src: C.winter, regionLabel: '겨울·설경' });
	assert.deepEqual(pickTravelCover('gonjiam-ski-resort', '곤지암리조트 스키 비교'), { src: C.winter, regionLabel: '겨울·설경' });
	assert.equal(pickTravelCover('', '하이원 스키장').src, C.winter);
	assert.equal(pickTravelCover('jisan-forest', '').src, C.winter);
	assert.equal(pickTravelCover('', '지산 포레스트 리조트').src, C.winter);
	// 해외 호텔 4곳
	assert.equal(pickTravelCover('hotel-danang', '다낭 호텔 비교').src, C.seasia);
	assert.equal(pickTravelCover('hotel-cebu', '세부 리조트 비교').src, C.seasia);
	assert.equal(pickTravelCover('hotel-guam', '괌 호텔 비교').src, C.seasia);
	assert.equal(pickTravelCover('hotel-beppu', '벳부 료칸 비교').src, C.onsen);
	// 배편이 지역보다 먼저
	assert.equal(pickTravelCover('busan-osaka-ferry', '부산 오사카 배편').regionLabel, '해안·배편');
	assert.equal(pickTravelCover('', '후쿠오카 온천 크루즈').regionLabel, '해안·배편');
	// 겨울이 일본보다, 동남아가 온천보다 먼저
	assert.equal(pickTravelCover('', '삿포로 조잔케이 온천').regionLabel, '겨울·설경');
	assert.equal(pickTravelCover('', '다낭 핫스프링 온천 입장권').regionLabel, '동남아·휴양');
	// 대소문자 무시
	assert.equal(pickTravelCover('BALI-TOUR', '').src, C.seasia);
	// 기본값: 빈 값·null·undefined·모르는 글
	const fb = { src: C.coastal, regionLabel: '해안·도시' };
	assert.deepEqual(pickTravelCover(), fb);
	assert.deepEqual(pickTravelCover('', ''), fb);
	assert.deepEqual(pickTravelCover(null, null), fb);
	assert.deepEqual(pickTravelCover(undefined, undefined), fb);
	assert.deepEqual(pickTravelCover('jeju-gyeongju-tour', '제주·경주 투어 비교'), fb);
	// 돌려준 객체를 고쳐도 다음 호출에 새지 않는다
	pickTravelCover().regionLabel = 'x';
	assert.deepEqual(pickTravelCover(), fb);
});

test('UI-02 커버: 부분 일치 오탐이 없다', () => {
	const fb = '해안·도시';
	assert.equal(pickTravelCover('tokyo-fuji-hakone-tour', '도쿄 후지산·하코네 투어 비교').regionLabel, '일본·온천', "'후지산'의 '지산'이 스키로 가지 않는다");
	assert.equal(pickTravelCover('skincare-spa', '').regionLabel, fb, "'ski' 가 skincare 에 걸리지 않는다");
	assert.equal(pickTravelCover('kabalian-trek', '').regionLabel, fb, "'bali' 가 다른 낱말 안에서 걸리지 않는다");
	assert.equal(pickTravelCover('lagerou', '').regionLabel, fb, "'gero' 가 다른 낱말 안에서 걸리지 않는다");
	assert.equal(pickTravelCover('kotakinabalu-tour', '').regionLabel, '동남아·휴양');
});

test('UI-02 커버 파일: 4장이 실제로 있고 1KB~65KB, RIFF/WEBP 머리', () => {
	assert.equal(Object.keys(C).length, 4);
	for (const src of Object.values(C)) {
		assert.match(src, /^\/images\/travel-covers\/[a-z-]+\.webp$/);
		const b = fs.readFileSync(at(`public${src}`));
		assert.ok(b.length >= 1024 && b.length <= 65 * 1024, `${src} ${b.length}B`);
		assert.equal(b.subarray(0, 4).toString('latin1'), 'RIFF');
		assert.equal(b.subarray(8, 12).toString('latin1'), 'WEBP');
	}
	assert.deepEqual(fs.readdirSync(at('public/images/travel-covers/')).sort(), ['coastal-city.webp', 'japan-onsen.webp', 'seasia-bay.webp', 'winter-ski.webp']);
});

test('UI-02 travel-ui.css: 모션·모션 끄기·포레스트 그린, 네온 그린 0건, 범위 표시된 기존 규칙을 특이도로 이긴다', () => {
	const css = read('public/travel-ui.css');
	assert.match(css, /@keyframes trvFadeUp/);
	assert.match(css, /#047a3e/);
	assert.match(css, /#036332/);
	assert.equal((css.match(/#03c75a/gi) || []).length, 0);
	const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
	assert.ok(reduced.length > 50 && reduced.length < css.length);
	assert.match(reduced, /animation: none/);
	assert.match(reduced, /transition: none/);
	assert.match(reduced, /:hover img \{ transform: none; \}/);
	// 맨 클래스 하나짜리 선택자(.tg-card { … }, a.cta { … }, .summary { … })로는 Astro 범위 규칙을 못 이긴다 → 쓰지 않는다
	assert.doesNotMatch(css, /(^|[\n,])\s*(\.tg-card|a\.cta|\.summary)\b[^{,]*[{,]/);
	assert.match(css, /main\.trip a\.cta:not\(\.off\) \{[^}]*background: #047a3e/);
	assert.match(css, /main\.trip a\.cta:not\(\.off\):hover \{ background: #036332; \}/);
	assert.match(css, /section\.tg \.tg-list a\.tg-card img \{[^}]*aspect-ratio: 16 \/ 9/);
	assert.match(css, /\.tg-badge \{[^}]*background: #edf7f1;[^}]*color: #047a3e;/);
});

test('UI-02 허브: 커버·라벨·스타일 연결, 기존 카드 줄은 그대로, 컴파일 오류 0', async () => {
	const s = read('src/pages/travel/index.astro');
	assert.match(s, /import \{ pickTravelCover \} from '\.\.\/\.\.\/lib\/travel-cover\.mjs';/);
	assert.match(s, /pickTravelCover\(c\.href\.slice\(TRAVEL_COMPARE_BASE\.length\), c\.title\)/);
	assert.match(s, /for \(const c of guideCards\) c\.image = covers\.get\(c\.href\)!\.src;/);
	assert.match(s, /<span class="tg-badge">\{covers\.get\(c\.href\)!\.regionLabel\}<\/span>/);
	assert.match(s, /\{c\.image && <img src=\{c\.image\} alt=\{c\.title\} loading="lazy" \/>\}/);
	assert.equal(s.split('<link rel="stylesheet" href="/travel-ui.css" />').length, 2);
	assert.ok(s.indexOf('/travel-ui.css') < s.indexOf('</head>'));
	// og:image 는 손대지 않는다: 허브는 BaseHead 에 그림을 넘기지 않는다(전과 같음)
	assert.match(s, /<BaseHead title=\{title\} description=\{description\} \/>/);
	const r = await transform(s, { filename: 'index.astro' });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
});

test('UI-02 상세: 스타일 1줄만, og:image·JSON-LD 그림은 heroImage 그대로, 커버는 허브 밖에서 쓰지 않는다', async () => {
	const s = read('src/layouts/TravelPost.astro');
	assert.equal(s.split('<link rel="stylesheet" href="/travel-ui.css" />').length, 2);
	assert.match(s, /imageUrl=\{heroImage\}/);
	assert.match(s, /a\.cta\.off \{ background: rgb\(var\(--gray-light\)\); color: rgb\(var\(--gray\)\); pointer-events: none; \}/);
	assert.match(s, /<p class="summary">\{summary\}<\/p>/);
	assert.match(s, /<main class="trip">/);
	const r = await transform(s, { filename: 'TravelPost.astro' });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
	for (const p of ['src/layouts/TravelPost.astro', 'src/layouts/GuidePost.astro', 'src/layouts/BlogPost.astro', 'src/pages/travel/compare/[...slug].astro', 'src/components/BaseHead.astro']) {
		assert.doesNotMatch(read(p), /travel-cover|travel-covers/, p);
	}
	for (const p of ['src/layouts/GuidePost.astro', 'src/layouts/BlogPost.astro', 'src/components/BaseHead.astro']) {
		assert.doesNotMatch(read(p), /travel-ui\.css/, p);
	}
});

test('UI-02 상단 메뉴: 720px 이하 규칙만 늘었다. 링크·데스크톱 규칙은 그대로, 컴파일 오류 0', async () => {
	const s = read('src/components/Header.astro');
	const links = [...s.matchAll(/<HeaderLink href="([^"]+)">([^<]+)<\/HeaderLink>/g)].map((m) => `${m[1]} ${m[2]}`);
	assert.deepEqual(links, ['/ 홈', '/blog/ 전체 글', '/category/ 카테고리', '/guide/ 구매 가이드', '/data/ 가격 데이터', '/travel/ 여행', '/about/ 소개']);
	const i = s.indexOf('@media (max-width: 720px)');
	const desktop = s.slice(0, i), mobile = s.slice(i);
	assert.equal(s.split('@media').length, 2, '미디어 규칙은 하나');
	for (const w of ['mask-image', '0.85rem', 'transition', '::after', 'overflow-scrolling']) assert.ok(!desktop.includes(w), `데스크톱 쪽에 ${w} 없음`);
	assert.match(desktop, /\.internal-links \{\s*display: flex;\s*flex-wrap: wrap;\s*gap: 0\.15em 0\.3em;\s*font-size: 0\.92rem;\s*font-weight: 500;\s*\}/);
	assert.match(desktop, /nav \.internal-links a \{\s*padding: 0\.55em 0\.85em;/);
	assert.match(mobile, /overflow-x: auto; white-space: nowrap; scrollbar-width: none;/);
	assert.match(mobile, /min-height: 44px/);
	const fade = 'linear-gradient(to right, #000 calc(100% - 1.8em), transparent)';
	assert.ok(mobile.includes(`-webkit-mask-image: ${fade}; mask-image: ${fade};`));
	assert.match(mobile, /\.internal-links::after \{ content: ''; flex: 0 0 1\.5em; \}/);
	assert.match(mobile, /nav \.internal-links a \{ padding: 0\.55em 0\.6em; transition: background-color \.16s ease, color \.16s ease; \}/);
	const r = await transform(s, { filename: 'Header.astro' });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
});
