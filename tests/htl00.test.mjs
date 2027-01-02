// HTL-00 (2026-12-30, TASK-078) 여행 비교 글의 도시별 숙소 링크: 자료·고지·링크 원문·다른 글 무변경.
//   실행: node --test tests/htl00.test.mjs — 자료 검사 + 순수 함수 + @astrojs/compiler 변환. 빌드·네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { HOTEL_NOTICE, HOTEL_BUTTON, HOTEL_PRICE_NOTE, HOTEL_LINK_RE, hotelsFor, hotelTitle } from '../src/lib/travel-hotels.mjs';
import { scrubPriceText } from '../src/lib/travel-price.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const LINKS = JSON.parse(read('src/data/travel-hotel-links.json'));
const BOX = read('src/components/TravelHotels.astro');
const GUIDE = read('src/layouts/GuidePost.astro');
// 금지: 순위·긴급 문구, 요금 숫자, 평점, 예약 많음, 사진
const BANNED = /최저\s?가|특가|마감|임박|남은\s?객실|선착순|서두르|예약\s?많|평점|별점|\d[\d,.]*\s?만?\s?원|₩|\d\.\d|\.(?:jpe?g|png|webp)|pstatic/i;

test('자료: 도시·이름·링크·붙일 글만 있고 평점·요금·사진·예약 표시가 없다', () => {
	assert.ok(LINKS.length >= 11 && LINKS.length <= 15, String(LINKS.length));
	for (const h of LINKS) {
		assert.deepEqual(Object.keys(h).sort(), ['city', 'name', 'slugs', 'url']);
		assert.match(h.url, HOTEL_LINK_RE);
		assert.ok(h.city && h.name && h.slugs.length && h.slugs.every((s) => /^[a-z0-9-]+$/.test(s)));
		assert.doesNotMatch(`${h.city} ${h.name}`, BANNED);
	}
	for (const k of ['url', 'name']) assert.equal(new Set(LINKS.map((h) => h[k])).size, LINKS.length, `${k} 중복`);
});

test('이미 공개된 투어 글 14편에 1~2곳씩 붙고, 도시가 글과 맞는다', () => {
	const want = {
		'fukuoka-yufuin-beppu-bus-tour': ['후쿠오카'], 'busan-fukuoka-ferry': ['후쿠오카'], 'osaka-kyoto-tour': ['오사카', '교토'], 'busan-ferry-tsushima-osaka': ['대마도'], 'tokyo-fuji-hakone-tour': ['도쿄'],
		'sapporo-biei-furano-tour': ['삿포로'], 'nhatrang-city-tour': ['나트랑'], 'nhatrang-island-hopping': ['나트랑'], 'bohol-island-hopping': ['보홀'], 'kotakinabalu-tour': ['코타키나발루'], 'tsushima-tour': ['대마도'],
		'bali-tour': ['발리'], 'danang-banahills-hoian-tour': ['다낭'], 'phuquoc-island-tour': ['푸꾸옥'],
	};
	for (const [slug, cities] of Object.entries(want)) {
		const title = read(`src/content/travel-guides/${slug}.md`).match(/^title: "(.*)"$/m)[1];
		const h = hotelsFor(LINKS, slug);
		assert.ok(h.length >= 1 && h.length <= 2, slug);
		assert.deepEqual([...new Set(h.map((x) => x.city))], cities, slug);
		for (const c of cities) assert.ok(title.includes(c), `${title} ↔ ${c}`);
	}
});

test('고르기: 모르는 글·빈 자료는 0곳, 많아야 2곳, 발급 주소 모양이 아니면 버린다', () => {
	const ok = { city: '다낭', name: '호텔', url: 'https://naver.me/Ab12', slugs: ['a'] };
	assert.deepEqual(hotelsFor(LINKS, 'france-paris-tour'), []);
	for (const none of [[], null, undefined]) assert.deepEqual(hotelsFor(none, 'a'), []);
	assert.equal(hotelsFor([ok, ok, ok], 'a').length, 2);
	assert.deepEqual(hotelsFor(LINKS, 'bali-tour'), LINKS.filter((h) => h.slugs.includes('bali-tour')), '고른 숙소의 값은 자료 그대로');
	for (const url of ['https://naver.me/Ab12?x=1', 'http://naver.me/Ab12', 'https://naver.me.evil.com/a', '/go/1?u=https://naver.me/Ab12', 'https://hotels.naver.com/a', '', undefined]) assert.deepEqual(hotelsFor([{ ...ok, url }], 'a'), [], String(url));
	assert.equal(hotelTitle([{ city: '오사카' }, { city: '교토' }]), '오사카·교토 숙소 실시간 요금 비교');
	assert.equal(hotelTitle([{ city: '도쿄' }, { city: '도쿄' }]), '도쿄 숙소 실시간 요금 비교');
});

test('문구: 필수 고지는 글자 그대로, 금지 문구·숫자 없음, 가격 정리 함수가 건드리지 않는다', () => {
	assert.equal(HOTEL_NOTICE, '이 포스팅은 네이버 여행 커넥트 활동의 일환으로, 예약 발생 시 수수료를 제공받습니다.');
	assert.equal(HOTEL_BUTTON, '네이버 호텔에서 요금 보기');
	assert.equal(HOTEL_PRICE_NOTE, '실시간 요금은 네이버 호텔에서 확인');
	const markup = BOX.slice(BOX.indexOf('---', 3) + 3).replace(/ style="[^"]*"/g, '');
	for (const t of [HOTEL_NOTICE, HOTEL_BUTTON, HOTEL_PRICE_NOTE, hotelTitle(LINKS), markup]) { assert.doesNotMatch(t, BANNED); assert.equal(scrubPriceText(t), t); }
});

test('상자: 링크는 원문 그대로 새 창, 숨은 호출·스크립트·사진·<style> 없음, 컴파일 오류 0', async () => {
	assert.match(BOX, /<a href=\{h\.url\} rel="nofollow sponsored noopener noreferrer" target="_blank"/);
	assert.equal(BOX.split('<a ').length, 2, '링크는 버튼 하나뿐');
	assert.doesNotMatch(BOX.slice(BOX.indexOf('---', 3)), /<script|<style|<img|<iframe|fetch\(|sendBeacon|\/go\/|onclick|ping=|data-go/);
	// 고지·상자가 조용히 사라지거나 다른 글에 붙지 않도록 부품 원문을 붙잡아 둔다
	for (const s of ['const hotels: any[] = hotelsFor(links as any[], slug);', '{hotels.length > 0 && (part === \'notice\' ? ` ${HOTEL_NOTICE}` : <section class="travel-hotels"', '>{hotelTitle(hotels)}</h2>', '{HOTEL_PRICE_NOTE}하세요.</p>', '>{HOTEL_BUTTON}</a>']) assert.equal(BOX.split(s).length, 2, s);
	const r = await transform(BOX, { filename: 'TravelHotels.astro' });
	assert.deepEqual(r.diagnostics.filter((d) => d.severity === 1), []); assert.deepEqual(r.css, []);
});

test('연결: 여행 글에서만, 고지는 제목 위 고지 문단 안, 상자는 본문 뒤·자주 묻는 질문 앞', () => {
	assert.equal(GUIDE.split('<TravelHotels').length, 3);
	assert.equal(GUIDE.split('{isTravel && <TravelHotels').length, 3, '두 곳 모두 isTravel 일 때만');
	const at = (s) => { const i = GUIDE.indexOf(s); assert.ok(i > 0, s); return i; };
	assert.ok(at('<p class="disclosure">{disclosure}{isTravel && <TravelHotels slug={slug} part="notice" />}</p>') < at('<h1>{title}</h1>'));
	const box = at('{isTravel && <TravelHotels slug={slug} />}');
	at('<Fragment set:html={bodyHtml} />}</div>{isTravel && <TravelHotels slug={slug} />}'); // 본문이 끝난 바로 뒤
	assert.ok(at('<div class="body">') < box && box < at('<section class="faq">') && at('id="compare-table"') < box);
	assert.doesNotMatch(GUIDE.slice(GUIDE.indexOf('const ld = ['), GUIDE.indexOf('];\nconst disclosure')), /[Hh]otel/, '구조화 자료에는 넣지 않는다');
});
