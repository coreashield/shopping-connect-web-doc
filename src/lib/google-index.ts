// 구글 색인 대상 판정 (2026-12-04 개편)
//   Search Console 11/30 기준: 색인 1(홈) / 미색인 44,178. 구글이 읽고도 색인하지 않은 1,263개는 자동 상품 글·목록이 대부분이다.
//   9/29 규칙("새 형식 글은 색인")은 매일 발행분이 전부 통과해 본·서브 사이트맵이 9,172개까지 불어났다.
//   → 구글에는 핵심 페이지만 보이고 나머지는 구글에만 noindex(meta name="googlebot")를 건다.
//   🔴 네이버(Yeti)는 googlebot 메타를 읽지 않는다 — 네이버 노출은 그대로다.
//
// 구글에 남기는 것: 홈·소개 같은 고정 페이지, /data/ 가격 데이터, /travel/, /guide/ 중 네이버에서 실제 클릭을 받은 가이드
//   (src/data/google_core.json — scripts/build_google_core.mjs 로 갱신)
import core from '../data/google_core.json';

const GUIDES = new Set<string>(core.guides);

export function isGoogleCore(pathname: string): boolean {
	const path = decodeURI(pathname).normalize('NFC');
	const guide = path.match(/^\/guide\/([^/]+)/)?.[1];
	if (guide) return GUIDES.has(guide);
	return !/^\/(blog|category|topic)(\/|$)/.test(path);
}
