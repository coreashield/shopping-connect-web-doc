// TRV-03 (2026-12-30): /travel/ 아래에서 noindex 로 나가는 주소. 색인하지 말라고 하면서 사이트맵으로 제출하지 않게 astro.config 가 읽는다.
//   설정 파일은 콘텐츠 컬렉션을 못 읽어 비교 글의 머리말을 직접 읽는다. 판정은 화면과 같은 함수를 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { onSaleCount, travelCompareNoindex, withDailyStatus, TRAVEL_COMPARE_BASE, ENDED_TRIPS } from './travel-compare.mjs';

/** @param {string} root 저장소 폴더 @returns {Set<string>} '/travel/…/' 꼴 경로 */
export function travelNoindexPaths(root) {
	const out = new Set([...ENDED_TRIPS].map((id) => `/travel/${id}/`)); const few = [];
	const dir = path.join(root, 'src/content/travel-guides');
	const prices = JSON.parse(fs.readFileSync(path.join(root, 'src/data/guide_prices.json'), 'utf8'));
	for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
		const line = f.endsWith('.md') && fs.readFileSync(path.join(dir, f), 'utf8').match(/^products: (\[.*\])\s*$/m);
		// 생성기는 상품을 한 줄 JSON 으로 쓴다. 다른 꼴이면 사이트맵에서 빼지 않을 뿐이고 빌드는 막지 않는다
		let products = null;
		try { products = line && JSON.parse(line[1]); } catch { /* 위와 같음 */ }
		if (!products) continue;
		const today = withDailyStatus(products, prices); const n = onSaleCount(today);
		if (travelCompareNoindex(today)) out.add(`${TRAVEL_COMPARE_BASE}${f.slice(0, -3)}/`);
		if (n < 3) few.push(`${f.slice(0, -3)} ${n}개`);
	}
	// 색인은 그대로 두고, 상품을 보탤 때가 된 글만 빌드 로그에 남긴다
	if (few.length) console.warn(`⚠ [travel] 판매 중 상품이 3개 미만인 비교 글: ${few.join(', ')} → 상품 보강 필요`);
	return out;
}
