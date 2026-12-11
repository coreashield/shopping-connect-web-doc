// 글 수정일 = "본문을 실제로 다시 쓴 날"만 (REV-01, 2026-12-12 대표 지시 "사이트 구조를 노출에 유리하게", PM B 결재).
//   왜: updatedDate 는 가격 갱신 스크립트가 가격 확인일·평점 같은 머리말만 바꿔도 움직인다.
//       그 값이 사이트맵 lastmod·JSON-LD dateModified·article:modified_time·화면 "수정" 날짜로 나가
//       7월 글이 12월 수정으로 표기됐다(12/12 감사: 최근 14일 lastmod 562개 중 179개가 10월 이전 글).
//   규칙: 발행기 --refresh 가 본문을 다시 쓴 날(contentRefreshedAt, 9/28~)이 발행일보다 뒤면 그날, 아니면 수정일 없음(= 발행일).
//       본문 변경을 가릴 다른 필드가 없어 9/28 이전의 수동 수정(요약 추가 등)은 발행일로 본다.
//   가격 확인 시점을 보여 주는 곳(가격 기준일·요약 문단 기준 연월)은 updatedDate·priceCheckedAt 을 그대로 쓴다.
//   ⚠️ astro.config.mjs buildLastmodMap 이 같은 규칙을 복제한다(config 는 이 파일을 import 못 함) — 바꾸면 둘 다.
export function contentModified(data: { pubDate: Date; contentRefreshedAt?: string }): Date | undefined {
	const day = String(data.contentRefreshedAt ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];
	if (!day) return undefined;
	const d = new Date(`${day}T00:00:00Z`);
	return Number.isFinite(d.valueOf()) && d.valueOf() > data.pubDate.valueOf() ? d : undefined;
}
