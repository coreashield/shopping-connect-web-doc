// 분류 페이지 제목·설명 앞에 적을 가이드 주제(검색어) 고르기 — 12/12 REV-04 (PM B 결재)
//   최신순으로 고르면 새 가이드가 실릴 때마다 제목이 바뀐다. **먼저 쓴 가이드부터** 골라 뒤에 추가된 가이드가 앞자리를 밀지 못하게 한다.
//   발행일이 같으면 파일 id 순. 두 글자 이상 같은 낱말이 겹치면(오버핏티셔츠 둘, 무릎보호대·손목보호대) 먼저 쓴 쪽만 쓴다.
//   바뀌는 경우는 앞자리 가이드가 삭제되거나 그 query·pubDate 를 고칠 때, 주제가 아직 max 개가 안 되는 분류에 새 주제가 뒤에 붙을 때뿐이다.
//   화면의 가이드 목록 순서(최신순)와는 무관.
type GuideLike = { id: string; data: { query: string; pubDate: Date } };

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** 같은 주제이거나, 이어진 두 글자 이상이 겹치는가 */
function overlaps(a: string, b: string): boolean {
	if (a === b) return true;
	for (let i = 0; i + 2 <= a.length; i++) {
		const part = a.slice(i, i + 2);
		if (!part.includes('/') && b.includes(part)) return true;
	}
	return false;
}

export function guideTopics(guides: GuideLike[], max: number): string[] {
	const ordered = [...guides].sort(
		(a, b) => a.data.pubDate.valueOf() - b.data.pubDate.valueOf() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	);
	const picked: string[] = [];
	for (const g of ordered) {
		if (picked.length >= max) break;
		const q = g.data.query.trim();
		const n = norm(q);
		if (!n || picked.some((p) => overlaps(n, norm(p)))) continue;
		picked.push(q);
	}
	return picked;
}
