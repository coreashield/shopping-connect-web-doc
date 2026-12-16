// 상품 글 페이지용 색인 (2026-12-17 OPS-22). 글마다 전체 글을 다시 훑고 정렬하던 것을 빌드 한 번에 한 번만 만든다.
//   결과는 예전 계산과 같아야 한다: 정렬은 발행일 내림차순, 같은 날짜는 getPosts() 순서(안정 정렬) 그대로.
import type { CollectionEntry } from 'astro:content';
import { getPosts } from './site';
import { pidOf } from './canonical';
import { listed } from './pruned';
import { subPath, topCategory, topicHubs } from './categories';

type Post = CollectionEntry<'blog'>;

const group = (posts: Post[], keyOf: (p: Post) => string | null | undefined) => {
	const map = new Map<string, Post[]>();
	for (const p of posts) {
		const key = keyOf(p);
		if (!key) continue;
		const list = map.get(key);
		if (list) list.push(p); else map.set(key, [p]);
	}
	return map;
};

function buildIndex(posts: Post[]) {
	const newest = listed([...posts].sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()));
	return {
		posts,
		newest,
		bySub: group(newest, (p) => subPath(p.data.category)),
		byTop: group(newest, (p) => topCategory(p.data.category)),
		byPid: group(posts, pidOf),
		hubSlugs: new Set(topicHubs(posts, 15).map((h) => h.slug)),
	};
}
export type PostIndex = ReturnType<typeof buildIndex>;

let indexPromise: Promise<PostIndex> | null = null;
export async function getPostIndex(): Promise<PostIndex> {
	if (import.meta.env.DEV) return buildIndex(await getPosts());
	return (indexPromise ??= getPosts().then(buildIndex));
}

/** 관련 글 후보 앞쪽 limit 개: 같은 2단계 분류 → 같은 대분류 → 나머지, 각각 최신순. 이 글과 정리(pruned) 글은 뺀다 */
export function newestRelated({ newest, bySub, byTop }: PostIndex, post: Post, limit: number): Post[] {
	const sub = subPath(post.data.category);
	const top = topCategory(post.data.category);
	const out: Post[] = [];
	const take = (list: Post[], ok: (p: Post) => boolean) => {
		for (const p of list) {
			if (out.length >= limit) return;
			if (p.id !== post.id && ok(p)) out.push(p);
		}
	};
	if (sub) take(bySub.get(sub) ?? [], () => true);
	take(byTop.get(top) ?? [], (p) => !sub || subPath(p.data.category) !== sub);
	take(newest, (p) => topCategory(p.data.category) !== top);   // 2단계 분류가 같으면 대분류도 같다
	return out;
}
