// 호스트(사이트)별 빌드 설정 — 카테고리 분리 실험(2026-09-02).
//   본체: env 없음 → SUB_SITES 카테고리를 제외한 전체. 서브: SITE_CATEGORY=<대분류> → 그 카테고리만.
//   빌드 env: SITE_CATEGORY, SITE_URL, SITE_TITLE, SITE_DESCRIPTION, NAVER_SITE_VERIFICATION
import { getCollection, type CollectionEntry } from 'astro:content';
import { hotelPostProblems, withHotelStatus } from './travel-hotel-post.mjs';
import hotelStatus from '../data/travel_hotel_status.json';
import { topCategory } from './categories';
import { cleanGuideData, guideCleanOn } from './guide-clean.mjs';

// categories: 이 호스트의 대분류. SITE_CATEGORY env 는 이 값을 쉼표로 이은 문자열이다.
// since(YYYY-MM-DD): 이 날짜 이후 쓴 글만 이 호스트로 간다. 그 전 글은 색인·노출을 지키려고 본체에 그대로 둔다(301 없음).
export type SubSite = { categories: string[]; since?: string; host: string; slug: string; title: string; description: string; naverVerification: string };
// 서브도메인으로 분리된 카테고리 (본체에서는 제외). 새 카테고리를 분리하면 여기와 astro.config.mjs SUB_DEFS 에 추가한다.
// naverVerification: 서치어드바이저 HTML 태그 인증값(공개 메타). env NAVER_SITE_VERIFICATION 이 있으면 그것이 우선.
const GROUP_SINCE = '2026-11-09';
export const SUB_SITES: SubSite[] = [
	{ categories: ['디지털/가전'], host: 'digital.shopping-log.com', slug: 'digital', title: '쇼핑로그 디지털·가전', description: '가전·디지털 기기 스펙 비교와 구매 가이드 — 평수·소음·전기세·호환성 기준으로 고르는 법', naverVerification: '01636de0491b0bd12d5fa437c52b6cb725bb1bc6' },
	{ categories: ['식품'], host: 'food.shopping-log.com', slug: 'food', title: '쇼핑로그 식품', description: '식품·건강식품 비교 가이드 — 성분·용량·보관·가격 기준으로 고르는 법', naverVerification: 'ecc31ff9b1d10e864fdb95ecab620979984376b8' },
	{ categories: ['화장품/미용', '패션의류', '패션잡화'], since: GROUP_SINCE, host: 'style.shopping-log.com', slug: 'style', title: '쇼핑로그 스타일', description: '화장품·패션 상품 비교 가이드 — 가격·사이즈·구성 기준으로 고르는 법', naverVerification: '801fed74b50e839782b16839173c69c791e4b6f2' },
	{ categories: ['출산/육아', '여가/생활편의'], since: GROUP_SINCE, host: 'family.shopping-log.com', slug: 'family', title: '쇼핑로그 패밀리', description: '육아·여가 상품 비교 가이드 — 월령·구성·가격 기준으로 고르는 법', naverVerification: '918a74cad33e76256969e08a06bd5abf5c64e472' },
	{ categories: ['스포츠/레저', '가구/인테리어'], since: GROUP_SINCE, host: 'life.shopping-log.com', slug: 'life', title: '쇼핑로그 라이프', description: '스포츠·레저·인테리어 상품 비교 가이드 — 규격·소재·가격 기준으로 고르는 법', naverVerification: 'a33794c752ee388922e76b2525f74ed1b561bc06' },
];

const env = (k: string) => (import.meta.env[k] as string | undefined)?.trim() || '';
export const SITE_CATEGORY = env('SITE_CATEGORY');            // '' = 본체
export const CURRENT_SUB = SUB_SITES.find((s) => s.categories.join(',') === SITE_CATEGORY) ?? null;
export const SITE_URL = env('SITE_URL') || (CURRENT_SUB ? `https://${CURRENT_SUB.host}` : 'https://shopping-log.com');
export const SITE_TITLE = env('SITE_TITLE') || CURRENT_SUB?.title || '쇼핑로그';
export const SITE_DESCRIPTION = env('SITE_DESCRIPTION') || CURRENT_SUB?.description || '꼼꼼히 비교한 쇼핑 추천 — 가격, 후기, 스펙을 한눈에';
export const NAVER_SITE_VERIFICATION = env('NAVER_SITE_VERIFICATION') || CURRENT_SUB?.naverVerification || (CURRENT_SUB ? '' : '7bb6ac531df1fe950cba4b95228c33104dc73fce');
export const GOOGLE_SITE_VERIFICATION = env('GOOGLE_SITE_VERIFICATION') || (CURRENT_SUB ? '' : 'L4XkgtlpgPwwbh27YhByAmN_-uIv8n8hhiEqwcBc8JU');
// AdSense 게시자 ID (2026-10-15). 빌드 env PUBLIC_ADSENSE_CLIENT=ca-pub-숫자 가 있으면 그것이 우선.
//   10/20: 기본값을 코드에 둔다(공개 값). 발행 Actions·VPS 서브사이트 빌드는 env 를 안 넘겨서
//   10/15 이후 매 발행마다 광고 스크립트·ads.txt 가 빠진 채 덮어써지고 있었다(심사 중 코드 미검출 위험).
//   coreashield3 계정(pub-2497065312538646) — coreashield(pub-4161701107524009)는 쓰지 않는 중복 계정.
const adsenseRaw = env('PUBLIC_ADSENSE_CLIENT') || 'ca-pub-2497065312538646';
export const ADSENSE_CLIENT = /^ca-pub-\d{10,20}$/.test(adsenseRaw) ? adsenseRaw : '';

/** 이 글을 가져가는 서브 호스트 (없으면 본체) */
function ownerOf(category?: string, pubDate?: Date): SubSite | null {
	const top = topCategory(category);
	const day = pubDate ? pubDate.toISOString().slice(0, 10) : '';
	return SUB_SITES.find((s) => s.categories.includes(top) && (!s.since || day >= s.since)) ?? null;
}

/** 이 호스트에 속하는 글인가 */
export function belongsHere(category?: string, pubDate?: Date): boolean {
	const owner = ownerOf(category, pubDate);
	return SITE_CATEGORY ? owner === CURRENT_SUB && owner !== null : owner === null;
}

/** getCollection('blog') 대체 — 호스트 필터 적용 */
//   12/17 OPS-22: getCollection 은 부를 때마다 저장소의 모든 글(약 1.2만 개)을 복제한다. 글 페이지마다 불러 빌드가 36~40분으로 늘었다
//   → 빌드 한 번에 한 번만 읽는다. 부르는 쪽이 제자리 정렬을 하므로 배열은 매번 새로 준다(글 객체는 공유 — 고치지 말 것). 개발 서버는 글 수정이 바로 보이게 매번 읽는다.
let postsPromise: Promise<CollectionEntry<'blog'>[]> | null = null;
async function loadPosts(): Promise<CollectionEntry<'blog'>[]> {
	const all = await getCollection('blog');
	return all.filter((p) => belongsHere(p.data.category, p.data.pubDate));
}
export async function getPosts(): Promise<CollectionEntry<'blog'>[]> {
	if (import.meta.env.DEV) return loadPosts();
	return [...(await (postsPromise ??= loadPosts()))];
}

/** 본체에서 서브도메인으로 옮겨간 글의 새 URL (없으면 null) — 날짜 기준 분리 사이트는 옛 글을 옮기지 않으므로 제외 */
export function movedTo(category?: string, slug?: string): string | null {
	const top = topCategory(category);
	const sub = SUB_SITES.find((s) => !s.since && s.categories.includes(top));
	return sub && slug ? `https://${sub.host}/blog/${slug}/` : null;
}

/** 가이드 페이지 — 호스트 필터 적용.
 *  12/7 CON-07 (나): 정리 대상 사이트(guide-clean.mjs GUIDE_CLEAN_SITES)의 가이드는 프론트매터 글자(제목·설명·결론·추천·FAQ)의
 *  지시문 문구를 정리한 사본을 돌려준다 — 가이드 페이지·JSON-LD·목록·RSS·llms.txt 가 모두 여기서 읽는다. 원본 md 는 그대로. */
export async function getGuides(): Promise<CollectionEntry<'guides'>[]> {
	const all = await getCollection('guides');
	return all
		.filter((g) => belongsHere(g.data.category, g.data.pubDate))
		.map((g) => (guideCleanOn(g.data.category, g.data.pubDate) ? { ...g, data: cleanGuideData(g.data) } : g))
		.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/** 여행 커넥트 패키지 — 본체 사이트에만 노출(서브도메인은 카테고리 전용이라 제외) */
/** OPT-29: 여행 비교 가이드(/travel/compare/) — 여행 섹션과 같이 본체 사이트에만. 최신순 */
export async function getTravelGuides(): Promise<CollectionEntry<'travel-guides'>[]> {
	if (SITE_CATEGORY) return [];
	const all = await getCollection('travel-guides');
	return all.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export async function getTravel(): Promise<CollectionEntry<'travel'>[]> {
	if (SITE_CATEGORY) return [];
	const all = await getCollection('travel');
	return all.sort((a, b) => a.data.departureDate.localeCompare(b.data.departureDate));
}

/** HTL-02: 호텔 비교 글(/travel/hotel/) — 여행 섹션과 같이 본체 사이트에만. 최신순. 검사에 걸린 글은 여기서 빠져 페이지·목록·사이트맵 어디에도 나가지 않는다 */
export async function getTravelHotels(): Promise<CollectionEntry<'travel-hotels'>[]> {
	if (SITE_CATEGORY) return [];
	return (await getCollection('travel-hotels'))
		.filter((h) => {
			const bad = hotelPostProblems(h.data, h.body);
			if (bad.length) console.error(`❌ [travel/hotel] ${h.id} 글을 뺐다: ${bad.join(' / ')}`);
			return !bad.length;
		})
		.map((h) => ({ ...h, data: { ...h.data, hotels: withHotelStatus(h.data.hotels, hotelStatus) } }))
		.sort((a, b) => b.data.pubDate!.valueOf() - a.data.pubDate!.valueOf());
}
