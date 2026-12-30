// HTL-02 (2026-12-30): 숙소가 모두 꺼져 noindex 로 나가는 호텔 글 주소. 색인하지 말라고 하면서 사이트맵으로 제출하지 않게 astro.config 가 읽는다.
//   설정 파일은 콘텐츠 컬렉션을 못 읽어 머리말을 직접 읽는다. 판정은 화면과 같은 함수를 쓴다(여행 비교 글의 travel-noindex.mjs 와 같은 방식).
import fs from 'node:fs';
import path from 'node:path';
import { HOTEL_BASE, hotelNoindex, withHotelStatus } from './travel-hotel-post.mjs';

/** @param {string} root 저장소 폴더 @returns {Set<string>} '/travel/hotel/…/' 꼴 경로 */
export function hotelNoindexPaths(root) {
	const out = new Set();
	const dir = path.join(root, 'src/content/travel-hotels');
	const daily = JSON.parse(fs.readFileSync(path.join(root, 'src/data/travel_hotel_status.json'), 'utf8'));
	for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
		// 숙소는 한 줄 JSON 으로 쓴다. 다른 꼴이면 사이트맵에서 빼지 않을 뿐이고 빌드는 막지 않는다
		const line = f.endsWith('.md') && fs.readFileSync(path.join(dir, f), 'utf8').match(/^hotels: (\[.*\])\s*$/m);
		try { if (line && hotelNoindex(withHotelStatus(JSON.parse(line[1]), daily))) out.add(`${HOTEL_BASE}${f.slice(0, -3)}/`); } catch { /* 위와 같음 */ }
	}
	return out;
}
