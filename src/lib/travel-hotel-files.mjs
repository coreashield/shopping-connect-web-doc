// HTL-02 (2026-12-30, TASK-080): 호텔 글 파일을 읽는 곳(콘텐츠 컬렉션과 사이트맵이 함께 쓴다).
//   Astro 의 glob 은 글 한 편의 머리말 문법이 틀리거나 본문에 적힌 그림이 없으면 여섯 사이트 빌드를 모두 멈춘다(OPS-34 와 같은 모양).
//   그래서 한 편씩 따로 읽고, 틀린 글은 이유를 빌드 로그에 남긴 뒤 그 글만 뺀다. 본문은 화면에 나갈 HTML 로 바꾼 뒤 검사한다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { HOTEL_BASE, hotelNoindex, hotelPostProblems, withHotelStatus } from './travel-hotel-post.mjs';

const DIR = 'src/content/travel-hotels';
const files = (root) => (fs.existsSync(path.join(root, DIR)) ? fs.readdirSync(path.join(root, DIR), { recursive: true }) : []).map(String).filter((f) => /\.mdx?$/i.test(f)).sort();
const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/^\uFEFF/, '');

/** 매일 상태(숙소 번호 → ON·OFF·BLOCKED). 파일이 깨졌으면 알리고 글에 적힌 상태로 간다 */
function dailyStatus(root) {
	try { return JSON.parse(read(root, 'src/data/travel_hotel_status.json')); } catch (e) { console.error(`❌ [travel/hotel] 상태 파일을 읽지 못했다: ${e.message}`); return {}; }
}

/** 글 한 편. 걸리면 { bad: [이유] }. 문법 오류도 이유로 돌려주고 던지지 않는다 */
async function readPost(root, file, renderMarkdown) {
	if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(file)) return { bad: ['파일 이름은 영어 소문자·숫자·붙임표만 쓰고 하위 폴더에 두지 않는다'] };
	try {
		const rendered = await renderMarkdown(read(root, path.join(DIR, file)));
		const d = rendered.metadata.frontmatter, bad = hotelPostProblems(d, rendered.html);
		for (const k of ['pubDate', 'checkedAt', 'updatedDate']) if (d[k]) d[k] = new Date(d[k]);
		return { bad, rendered, data: d };
	} catch (e) { return { bad: [`읽지 못함: ${String(e.message).split('\n')[0]}`] }; }
}

/** 콘텐츠 컬렉션(src/content.config.ts)의 읽기 함수. 매번 처음부터 읽어 지운 글이 남지 않게 한다 */
export const hotelLoader = {
	name: 'travel-hotels',
	async load({ config, store, renderMarkdown, logger }) {
		const root = fileURLToPath(config.root), daily = dailyStatus(root);
		store.clear();
		for (const file of files(root)) {
			const { bad, data, rendered } = await readPost(root, file, renderMarkdown);
			if (bad.length) logger.error(`❌ [travel/hotel] ${file} 글을 뺐다: ${bad.join(' / ')}`);
			else store.set({ id: file.slice(0, -3), data: { ...data, hotels: withHotelStatus(data.hotels, daily) }, rendered });
		}
	},
};

/** 숙소가 모두 꺼져 noindex 로 나가는 글의 주소. 색인하지 말라고 하면서 사이트맵으로 제출하지 않게 astro.config 가 읽는다(설정 파일은 컬렉션을 못 읽는다) */
export function hotelNoindexPaths(root) {
	const daily = dailyStatus(root);
	const off = (file) => { try { return hotelNoindex(withHotelStatus(parseFrontmatter(read(root, path.join(DIR, file))).frontmatter.hotels, daily)); } catch { return false; } };
	return new Set(files(root).filter(off).map((file) => `${HOTEL_BASE}${file.slice(0, -3)}/`));
}
