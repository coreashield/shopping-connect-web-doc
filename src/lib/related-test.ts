// 관련 글 링크 규칙 시험 (REV-02, 2026-12-12 대표 지시 "사이트 구조를 노출에 유리하게 개편", PM B 결재).
//   왜: "함께 보면 좋은 글" 6칸이 같은 분류 최신 6개로만 가서, digital 은 링크 칸의 98%가 노출 0인 11/7 이후 글로 갔다.
//       노출 받는 옛 글 365개 중 다른 글에서 링크를 받는 글은 10개뿐이었다(12/12 구조 감사, tasks/REV-01/structure_audit_20261212.md).
//   규칙(시험군 글만): 6칸 = 최신 2(지금 규칙 그대로 — 새 글도 링크를 받는다) + 옛 글 4(글마다 고정).
//     옛 글 4칸 = 발행일이 RELATED_OLD_BEFORE 이전인 글 중 같은 세부 분류 → 같은 2단계 분류 → 같은 대분류 순,
//     같은 단계 안에서는 (이 글 id + 후보 id) 해시 순. 해시와 기준일이 고정이라 빌드마다 같은 글을 가리킨다.
//     같은 상품 글이 여럿이면 대표 글(canonical)만 후보.
//     판매 종료 글(saleStatus: discontinued — 비교표 compare.ts·목록 썸네일 snippet.ts 와 같은 기준)은 후보에서 뺀다(12/12 재작업, 품질검증 지적:
//       살 수 없는 글로 링크가 4,564칸 중 270칸 갔다. 판매 종료 글 화면은 "함께 보면 좋은 글"에서 다른 상품을 보라고 안내한다).
//     고정이 깨지는 경우: 후보 글이 시험 도중 판매 종료로 바뀌거나, 정리(pruned)되거나, 같은 상품의 대표 글이 바뀌면 그 글을 가리키던 칸만 다음 순위 글로 바뀐다.
//     후보도 시험군 글만(RELATED_TARGET_SAME_GROUP) — 링크를 받는 옛 글이 시험군·비교군에 섞이면 두 군의 노출을 비교할 수 없다.
//     그래서 비교 대상은 "시험군 옛 글(링크를 새로 받음) 대 비교군 옛 글(받는 링크 그대로)"이다.
//   노출 자료: 저장소의 src/data/naver_impressions.json 은 10/5 스냅샷(digital 73개뿐·10/29 통계 변경 전)이라 쓰지 않았다.
//     PM 지시의 대체 규칙("발행 30일 이상 지난 같은 세부 분류 글 우선")을 썼다. 30일을 빌드 날짜로 계산하면 매일 후보가 바뀌므로
//     시험 시작일(12/12) 기준 30일 전 날짜로 고정했다.
//   범위: digital 서브사이트 글 중 id 해시가 짝수인 절반. 비교군(홀수)·다른 사이트는 지금 규칙 그대로.
//   판정: 12/12 스냅샷 대 1/12 스냅샷, 판정 1/13. 시험군·비교군 주소 목록 = claudedocs/company/tasks/REV-02/split.csv
//   되돌리기: RELATED_TEST_PARITY 를 null 로(시험 끔 — 모든 글이 지금 규칙).
import type { CollectionEntry } from 'astro:content';
import { CURRENT_SUB } from './site';
import { listed } from './pruned';
import { pidOf, primaryIds } from './canonical';
import { subPath, topCategory } from './categories';

type Post = CollectionEntry<'blog'>;

export const RELATED_TEST_SITE = 'digital';
export const RELATED_TEST_PARITY: 0 | 1 | null = 0;   // id 해시 % 2 가 이 값인 글이 시험군. null = 시험 끔
export const RELATED_OLD_BEFORE = '2026-11-12';       // 이 날짜(포함) 이전 발행 글만 "옛 글" 후보
export const RELATED_TARGET_SAME_GROUP = true;        // true = 옛 글 후보도 시험군(같은 해시 짝·홀)만. false 면 두 군 옛 글이 고르게 링크를 받아 군 비교가 안 된다
const NEWEST_KEEP = 2;
const LIMIT = 6;

// src/lib/guide-links.ts 와 같은 해시(31 배수 누적, 부호 없는 32비트)
export const idHash = (s: string) => { let h = 0; for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) >>> 0; return h; };

/** 이 글이 관련 글 시험군인가 */
export function inRelatedTest(id: string): boolean {
	return RELATED_TEST_PARITY !== null && CURRENT_SUB?.slug === RELATED_TEST_SITE && idHash(id) % 2 === RELATED_TEST_PARITY;
}

let oldPool: Post[] | null = null;
function oldPosts(posts: Post[]): Post[] {
	if (oldPool) return oldPool;
	const primary = primaryIds(posts);
	oldPool = listed(posts).filter((p) => {
		const pid = pidOf(p);
		return p.data.pubDate.toISOString().slice(0, 10) <= RELATED_OLD_BEFORE && (!pid || primary.get(pid) === p.id)
			&& p.data.saleStatus !== 'discontinued'
			&& (!RELATED_TARGET_SAME_GROUP || inRelatedTest(p.id));
	});
	return oldPool;
}

/** 시험군 글의 관련 글 6개. byNewest = 지금 규칙으로 정렬한 목록(같은 2단계 분류 최신순 → 대분류 → 나머지, 정리 글 제외) */
export function relatedForTest(post: Post, posts: Post[], byNewest: Post[]): Post[] {
	const newest = byNewest.slice(0, NEWEST_KEEP);
	const taken = new Set([post.id, ...newest.map((p) => p.id)]);
	const cat = post.data.category;
	const sub = subPath(cat);
	const top = topCategory(cat);
	const tier = (p: Post) => (cat && p.data.category === cat ? 0 : sub && subPath(p.data.category) === sub ? 1 : topCategory(p.data.category) === top ? 2 : 3);
	const fixed = oldPosts(posts)
		.filter((p) => !taken.has(p.id))
		.map((p) => ({ p, t: tier(p), h: idHash(post.id + p.id) }))
		.sort((a, b) => a.t - b.t || a.h - b.h || a.p.id.localeCompare(b.p.id))
		.slice(0, LIMIT - newest.length)
		.map((x) => x.p);
	// 옛 글 후보가 모자라면(새 분류 등) 지금 규칙의 다음 최신 글로 채운다
	const out = [...newest, ...fixed];
	for (const p of byNewest) { if (out.length >= LIMIT) break; if (!out.some((x) => x.id === p.id)) out.push(p); }
	return out;
}
