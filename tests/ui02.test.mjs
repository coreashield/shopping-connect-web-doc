// UI-02 (TASK-089) /travel/ 허브 분위기 커버·여행 전용 스타일·모바일 상단 메뉴. 실행: node --test tests/ui02.test.mjs
//   정적 검사 + 순수 함수 + @astrojs/compiler 변환. 빌드·네트워크·DB·git 이력 없음.
//   (GuidePost·BlogPost 0줄은 git 에 기대는 시험으로 만들지 않았다 — 보고서의 git diff --stat 로 증명한다)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from '@astrojs/compiler';
import { pickTravelCover, TRAVEL_COVERS } from '../src/lib/travel-cover.mjs';

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => fs.readFileSync(at(p), 'utf8').replaceAll('\r\n', '\n');
const C = TRAVEL_COVERS;

// 지금 있는 여행 비교 글 14편의 기대값(그림, 라벨). 라벨은 글에 대해 참인 말만 — 근거는 각 줄 오른쪽.
const EXPECT = {
	'bali-tour': [C.seasia, '동남아'],                       // 발리 = 인도네시아
	'bohol-island-hopping': [C.seasia, '동남아'],            // 보홀 = 필리핀
	'busan-ferry-tsushima-osaka': [C.coastal, '배편'],       // 제목 '부산 출발 배편'
	'busan-fukuoka-ferry': [C.coastal, '배편'],              // 제목 '배편'
	'danang-banahills-hoian-tour': [C.seasia, '동남아'],     // 다낭 = 베트남
	'fukuoka-yufuin-beppu-bus-tour': [C.onsen, '일본·온천'], // 유후인·벳부, 본문에 '온천' 3회
	'kotakinabalu-tour': [C.seasia, '동남아'],               // 말레이시아
	'nhatrang-city-tour': [C.seasia, '동남아'],
	'nhatrang-island-hopping': [C.seasia, '동남아'],
	'osaka-kyoto-tour': [C.onsen, '일본'],                   // 본문에 온천·료칸 0회 → '온천' 없음
	'phuquoc-island-tour': [C.seasia, '동남아'],
	'sapporo-biei-furano-tour': [C.winter, '홋카이도'],      // 계절을 말하지 않는 글 → 지역 말만
	'tokyo-fuji-hakone-tour': [C.onsen, '일본'],             // 본문에 온천·료칸 0회
	'tsushima-tour': [C.coastal, '대마도'],                  // '여행 상품' 글(배편 글 아님)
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

test('UI-02 커버: 어떤 글이 와도 커버 4장·정해 둔 라벨 안에서만 고르고, 분위기 말은 라벨에 없다', () => {
	const labels = ['배편', '대마도', '스키', '홋카이도', '리조트', '동남아', '괌', '사이판', '일본', '일본·온천', ''];
	assert.doesNotMatch(read('src/lib/travel-cover.mjs').replace(/^\s*\/\/.*$/mg, ''), /return '[^']*(휴양|겨울|설경|해안|도시)[^']*'/);
	for (const g of guides) {
		const c = pickTravelCover(g.slug, g.title);
		assert.ok(Object.values(C).includes(c.src), g.slug);
		assert.ok(labels.includes(c.regionLabel), g.slug);
		// '온천' 라벨은 글 파일에 온천·료칸이 실제로 적혀 있을 때만
		if (c.regionLabel.includes('온천')) assert.match(read(`src/content/travel-guides/${g.slug}.md`), /온천|료칸/, g.slug);
		if (c.regionLabel === '배편') assert.match(g.title, /배편|여객선|크루즈|페리/, g.slug);
	}
});

test('UI-02 커버: 스키·해외 호텔·배편 우선순위·기본값', () => {
	const pick = (slug, title) => { const c = pickTravelCover(slug, title); return [c.src, c.regionLabel]; };
	assert.deepEqual(pick('vivaldi-park-ski', '비발디파크 스키 리프트권 비교'), [C.winter, '스키']);
	assert.deepEqual(pick('gonjiam-ski-resort', '곤지암리조트 스키 비교'), [C.winter, '스키']);
	assert.deepEqual(pick('', '하이원 스키장'), [C.winter, '스키']);
	assert.deepEqual(pick('jisan-forest', ''), [C.winter, '리조트']);
	// 해외 호텔 4곳
	assert.deepEqual(pick('hotel-danang', '다낭 호텔 비교'), [C.seasia, '동남아']);
	assert.deepEqual(pick('hotel-cebu', '세부 리조트 비교'), [C.seasia, '동남아']);
	assert.deepEqual(pick('hotel-guam', '괌 호텔 비교'), [C.seasia, '괌'], '괌은 동남아가 아니다');
	assert.deepEqual(pick('hotel-saipan', '사이판 호텔 비교'), [C.seasia, '사이판']);
	assert.deepEqual(pick('hotel-beppu', '벳부 료칸 비교'), [C.onsen, '일본·온천']);
	// 배편이 지역보다 먼저
	assert.deepEqual(pick('busan-osaka-ferry', '부산 오사카 배편'), [C.coastal, '배편']);
	assert.deepEqual(pick('', '후쿠오카 온천 크루즈'), [C.coastal, '배편']);
	// 눈 그림이 일본보다, 동남아가 온천보다 먼저
	assert.deepEqual(pick('', '삿포로 조잔케이 온천'), [C.winter, '홋카이도']);
	assert.deepEqual(pick('', '다낭 핫스프링 온천 입장권'), [C.seasia, '동남아']);
	assert.deepEqual(pick('BALI-TOUR', ''), [C.seasia, '동남아'], '대소문자 무시');
	// 기본값: 빈 값·null·undefined·모르는 글 → 기본 그림, 라벨 없음
	const fb = { src: C.coastal, regionLabel: '' };
	assert.deepEqual(pickTravelCover(), fb);
	assert.deepEqual(pickTravelCover('', ''), fb);
	assert.deepEqual(pickTravelCover(null, null), fb);
	assert.deepEqual(pickTravelCover(undefined, undefined), fb);
	assert.deepEqual(pickTravelCover('jeju-gyeongju-tour', '제주·경주 투어 비교'), fb, '국내 내륙 글에 해안·도시 같은 말을 붙이지 않는다');
});

test('UI-02 라벨: QA 탐침 문장 — 사실이 아닌 말이 붙지 않는다', () => {
	const label = (slug, title) => pickTravelCover(slug, title).regionLabel;
	// 온천 낱말만으로 일본이 되지 않는다(그림도 일본 그림이 아니다)
	assert.deepEqual(pickTravelCover('', '경주 온천 호텔'), { src: C.coastal, regionLabel: '' });
	assert.deepEqual(pickTravelCover('', '타이베이 온천'), { src: C.coastal, regionLabel: '' });
	// '세부 일정'은 필리핀 세부가 아니다
	assert.deepEqual(pickTravelCover('seoul-tour', '서울 투어 세부 일정 비교'), { src: C.coastal, regionLabel: '' });
	assert.equal(label('', '제주 렌터카 세부 사항'), '');
	assert.equal(label('', '세부 호핑투어 비교'), '동남아');
	assert.equal(label('cebu-hopping', '세부 일정별 호핑투어'), '동남아', '슬러그 cebu 가 있으면 지명');
	// 계절을 말하지 않는다
	assert.equal(label('', '하이원 골프'), '리조트');
	assert.equal(label('', '북해도 여름 라벤더'), '홋카이도');
	// 일본 지명만 있으면 '일본', 온천 낱말이 함께 있을 때만 '일본·온천'
	assert.equal(label('osaka-kyoto-tour', '오사카·교토 투어 비교'), '일본');
	assert.equal(label('tokyo-fuji-hakone-tour', '도쿄 후지산·하코네 투어 비교'), '일본', "'후지산'의 '지산'이 리조트로 가지 않는다");
	assert.equal(label('', '하코네 온천 료칸 비교'), '일본·온천');
	assert.equal(label('', '오키나와 렌터카'), '일본');
	// 대마도 여행 상품 글은 '배편'이 아니다
	assert.equal(label('tsushima-tour', '대마도 당일·1박 여행 상품 비교'), '대마도');
	// 영문 부분 일치
	assert.equal(label('skincare-spa', ''), '');
	assert.equal(label('kabalian-trek', ''), '');
	assert.equal(label('lagerou', ''), '');
	assert.equal(label('kotakinabalu-tour', ''), '동남아');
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
	// 끝 값(transform: none)을 남기면 hover 의 translateY(-3px) 가 덮인다 → 어떤 animation 선언도 both·forwards 를 쓰지 않는다
	const anims = [...css.matchAll(/^\s*animation(?:-fill-mode)?:\s*([^;]+);/mg)].map((m) => m[1]);
	assert.equal(anims.length, 3);
	for (const a of anims) assert.doesNotMatch(a, /\b(both|forwards)\b/, a);
	assert.match(css, /a\.tg-card \{[^}]*animation: trvFadeUp \.4s ease backwards;/);
	assert.match(css, /a\.tg-card:hover \{\s*transform: translateY\(-3px\);/);
	assert.match(css, /@keyframes trvFadeUp \{\s*from \{ opacity: 0; transform: translateY\(8px\); \}\s*to \{ opacity: 1; transform: none; \}\s*\}/);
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
	// 허브의 import 경로는 늘리지 않는다(HTL-02 시험이 허브 import 목록을 고정) → travel-compare.mjs 가 다시 내보낸 것을 쓴다
	assert.match(s, /import \{ pickTravelCover \} from '\.\.\/\.\.\/lib\/travel-compare\.mjs';/);
	assert.doesNotMatch(s, /travel-cover\.mjs'/);
	assert.match(read('src/lib/travel-compare.mjs'), /^export \{ pickTravelCover \} from '\.\/travel-cover\.mjs';$/m);
	assert.equal((await import('../src/lib/travel-compare.mjs')).pickTravelCover, pickTravelCover);
	assert.match(s, /pickTravelCover\(c\.href\.slice\(TRAVEL_COMPARE_BASE\.length\), c\.title\)/);
	assert.match(s, /for \(const c of guideCards\) c\.image = covers\.get\(c\.href\)!\.src;/);
	assert.match(s, /\{covers\.get\(c\.href\)!\.regionLabel && <span class="tg-badge">\{covers\.get\(c\.href\)!\.regionLabel\}<\/span>\}/, '라벨이 없으면 배지를 그리지 않는다');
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
	// 720px 규칙 앞까지(마크업 + 데스크톱 스타일 전체)를 글자 그대로 고정한다: position: sticky 추가·nav gap 변경 같은 변이를 잡는다
	assert.equal(s.slice(s.indexOf('<header>'), s.indexOf('\t@media (max-width: 720px)')), HEADER_DESKTOP);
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

// Header.astro 의 <header> 부터 720px 규칙 바로 앞까지(UI-02 가 바꾸지 않은 부분). 이 부분을 일부러 바꾸는 PR 은 여기도 함께 고친다.
const HEADER_DESKTOP = String.raw`<header>
	<nav aria-label="주요 메뉴">
		<h2>
			<a href="/" class="brand">
				<svg width="24" height="24" viewBox="0 0 26 26" aria-hidden="true"><rect x="2" y="18" width="10" height="4" rx="2" fill="rgb(var(--black))"/><rect x="2" y="11" width="16" height="4" rx="2" fill="rgb(var(--black))"/><rect x="2" y="4" width="22" height="4" rx="2" fill="var(--accent)"/></svg>
				<span>{SITE_TITLE}</span>
			</a>
		</h2>
		<div class="internal-links">
			<HeaderLink href="/">홈</HeaderLink>
			<HeaderLink href="/blog/">전체 글</HeaderLink>
			<HeaderLink href="/category/">카테고리</HeaderLink>
			<HeaderLink href="/guide/">구매 가이드</HeaderLink>
			{showTravel && <HeaderLink href="/data/">가격 데이터</HeaderLink>}
			{showTravel && <HeaderLink href="/travel/">여행</HeaderLink>}
			<HeaderLink href="/about/">소개</HeaderLink>
		</div>
	</nav>
</header>
<style>
	header {
		margin: 0;
		padding: 0 1.2em;
		background: #fff;
		border-bottom: 1px solid rgb(var(--gray-light));
	}
	nav {
		max-width: 1120px;
		margin: 0 auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5em 1.5em;
		padding: 0.7em 0;
	}
	h2 {
		margin: 0;
		font-size: 1em;
		white-space: nowrap;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.55em;
		font-size: 1.3rem;
		font-weight: 900;
		letter-spacing: -0.02em;
		color: rgb(var(--black));
		text-decoration: none;
	}
	.internal-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.15em 0.3em;
		font-size: 0.92rem;
		font-weight: 500;
	}
	nav .internal-links a {
		padding: 0.55em 0.85em;
		border-radius: 8px;
		color: rgb(var(--black));
		text-decoration: none;
	}
	nav .internal-links a:hover {
		background: rgba(var(--gray-light), 0.5);
	}
	nav .internal-links a.active {
		background: var(--accent-soft);
		color: var(--accent-dark);
		font-weight: 700;
		text-decoration: none;
	}
	/* 모바일: 로고가 두 줄로 깨지고 메뉴가 줄바꿈돼 헤더가 첫 화면 1/6을 먹었다(10/3) → 메뉴는 한 줄 가로 스크롤 */
`;
