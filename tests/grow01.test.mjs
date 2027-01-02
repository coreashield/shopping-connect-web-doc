// GROW-01 (2027-01-01, PM 지시 TASK-086) 본사이트 저클릭 글 10편의 제목·설명만 고친 PR 의 검사. 실행: node --test tests/grow01.test.mjs
//   왜: 네이버 1~3위인데 클릭률 0.8% 미만인 글의 검색 결과 제목·설명을 지금 사실에 맞게. 대상 선정·근거는 bridge/tasks/TASK-086/grow01_plan.json
//   파일 읽기만 한다. DB·네트워크·빌드·git 없음. 가격 자료(guide_prices·product_facts) 값은 보지 않는다(날마다 바뀌므로 여기서 단언하면 내일 깨진다).
//   T: f 파일 · s 판매처(제목 첫머리 금지) · b 고치기 전 [제목, 설명] · a 고친 뒤 · d 고칠 때의 [priceCheckedAt, updatedDate, contentRefreshedAt]
//      h 제목·설명 두 줄을 뺀 나머지(LF)의 sha256 · v 거기서 가격 갱신이 쓰는 머리말 줄(VOLATILE)까지 뺀 것의 sha256 (origin/main 6ab5f598 기준)
//   규격(①)은 글 파일을 읽어서 본다. 글 파일의 제목·설명은 T 의 a 와 같아야 하고, 나머지는 h 와 같아야 한다(②).
//   느슨해지는 조건은 두 가지뿐이고 둘 다 글 파일의 날짜 칸으로 드러난다(QA 1차 뒤 결정 — 발행·가격 갱신은 main 에 바로 커밋해 이 표를 고칠 수 없다):
//     가격 갱신(priceCheckedAt·updatedDate 가 d 와 다름) → VOLATILE 줄만 빼고 v 와 같아야 한다. 본문·구매 링크·다른 칸은 여전히 고정.
//     다시 쓰기(contentRefreshedAt 가 d 와 다름) → 발행기가 제목·설명·본문을 새로 썼다. 그 글은 건너뛴다(진단 줄).
//   그 밖의 사람이 이 글을 고치는 PR 은 여기 a·h·v 를 같이 고친다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from '@astrojs/markdown-remark';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const T = [
	{"f":"src/content/guides/fashion-acc-선글라스-안경테-선글라스-20261005.md","s":null,"b":["선글라스 7종 비교 — 프레임 형태·용도별 선택 (2026.10 기준)","러닝·스포츠용부터 패션·키즈용까지 7종의 선글라스 관련 제품을 비교하여 용도와 착용 환경에 맞는 제품을 안내합니다. 1만원대 패션선글라스부터 20만원대 편광 스포츠 모델까지 포함되어 있습니다."],"a":["선글라스 7종 비교 — 스포츠 편광·패션 뿔테·주니어용 고르는 기준","선글라스 관련 상품 7종을 용도별로 나눠 비교했습니다. 러닝·스포츠용 편광 모델, 1만 원대 패션 뿔테, 8~13세 주니어용에 교체 렌즈와 케이스까지 담았습니다. 가격은 1만 원대부터 20만 원대까지이며 가격이 낮은 순으로 표에 정리했습니다."],"d":["2026-10-05","",""],"h":"add9c7cb1d1b99cf6d4d6a8ce45e6c7955c735fbf237d96a2a4e3b5945fd0ed1","v":"912f6e20fd49378f0af9796c30dba8a9e472ebd2dcf5c98671bc16a4df99829c"},
	{"f":"src/content/guides/sports-보호용품-손목보호대-얇은손목보호대-20261102.md","s":null,"b":["얇은손목보호대 7종 비교 — 착용감·가격대 (2026.11 기준)","일상 및 운동 시 활용하기 적합한 얇은손목보호대 7종을 비교한다. 평점 4.5 이상인 제품 중, 사용 환경에 따른 주요 선택 기준과 가성비 모델을 포함해 7개 제품의 특징을 정리했다."],"a":["얇은손목보호대 7종 비교 — 스트랩형·밴드형 착용감과 가격대","얇은손목보호대 7종을 스트랩형·밴드형, 한쪽·2개 구성으로 나눠 비교했다. 판매 중인 상품은 9천 원대부터 2만 원대까지다. 골프·테니스·헬스 같은 운동과 일상 착용 중 어디에 맞는지 리뷰 수와 함께 표로 정리했다."],"d":["2026-11-02","",""],"h":"fe65ef3dcd5348646a447abc5f04e001bc503db1423b5fa56bee58cf3d63ecf7","v":"dda1280ed29aee63e7695ca46c76df624fa686b52b6fd7fae1b89b96cf4e4a35"},
	{"f":"src/content/blog/misc-870254988152259-20260823.md","s":"스토피아","b":["스텐304 연마제없고 물이 잘 흐르는 두뼘 물빠짐 풀세트 식기건조대2단, 스펙만 놓고 정리","연마제 없이 스테인리스 스틸 304 소재로, 물 빠짐이 탁월한 2단 식기건조대. 좁은 주방에서도 넓게 쓰고 싶은 1~2인 가구에게 추천"],"a":["스텐304 2단 식기건조대 두뼘 풀세트 — 연마제 없는 물빠짐 구조","스테인리스 304 소재로 만든 2단 식기건조대 풀세트다. 판매 페이지는 연마제가 없고 물이 잘 흐르는 물빠짐 구조를 내세운다. 좁은 주방에서 쓰려는 1~2인 가구가 크기와 구성품을 판매 페이지 기준으로 확인하도록 정리했다."],"d":["2026-11-12","",""],"h":"1567f24085a2013525a8d099c025e6150c951ab387c39865bab26ef5d8ee6293","v":"1fba70a74101cbdead9024e980e2e2be99c4069bd5121dc0aea53afb17cd75e7"},
	{"f":"src/content/blog/misc-883071890934560-20261019.md","s":"무타공마켓","b":["mootagongmarket 적층형 속옷정리함 11cm 12칸, 서랍 수납 규격과 활용법은?","서랍을 열 때마다 브라와 양말이 한 덩어리로 엉켜 있으면 출근 준비가 느려진다. mootagongmarket 적층형 칸칸이 속옷정리함은 서랍 안을 12칸으로 나눠 종류별로 한 칸씩 자리를 정해 주는 서랍형 정리함이다. 높이는 11cm이고, 평점은 판매 페이지 기준 4."],"a":["적층형 속옷정리함 11cm 12칸 — 서랍 속 브라·양말 칸칸이 수납","mootagongmarket 적층형 속옷정리함은 서랍 안을 12칸으로 나눠 속옷·브라·양말을 종류별로 한 칸씩 넣는 정리함이다. 높이는 11cm다. 서랍 깊이에 맞는지, 쌓아 쓰는 방식이 내 서랍에 맞는지 판매 페이지 기준으로 확인할 점을 정리했다."],"d":["2026-12-24","2026-12-25","2026-12-11"],"h":"e7c47c3ae7a296d990d86dcdb9be881756bc01a17931f9aa3dfe177b6c61bdce","v":"6a12c2c6f54b4370729672276391d6073cfa1ea2b583037c146b64f31276c090"},
	{"f":"src/content/guides/interior-베개-베개커버-20261025.md","s":null,"b":["베개커버 7종 비교 — 사이즈 호환성·소재 기능성 (2026.10 기준)","베개 형태와 사용 목적에 따라 적합한 베개커버를 선택할 수 있도록 7종의 특징을 비교했다. 방수 기능을 원하면 파미지오, 냉감 소재가 필요하면 아이차유를 고려해 1매당 평균 1만 원대 가격대를 확인해야 한다."],"a":["베개커버 7종 비교 — 40x60·50x70 사이즈와 방수·냉감·순면 소재","베개커버 7종을 사이즈(30x50·40x60·50x70)와 소재(방수·냉감·순면·광목)로 나눠 비교했다. 판매 중인 상품은 모두 1만 원대이며 1+1 구성도 있다. 쓰는 베개 크기에 맞는 커버를 표에서 바로 찾도록 정리했다."],"d":["2026-10-25","",""],"h":"8cf9640d6fbe30b37f8b3a2158156d11015704d43d02028f514f6b8a7bf882af","v":"871a6b4f8d6ffcfa2749417c3842c7220fd48a67f856e14357cbf629d122b3bf"},
	{"f":"src/content/guides/fashion-acc-모자-야구모자-20261005.md","s":null,"b":["야구모자 7종 비교 — 머리둘레 사이즈·원단 특성 (2026.10 기준)","머리둘레 크기별 맞춤 핏과 운동용·일상용 소재 차이를 분석하여, 2만~4만원대 인기 야구모자 7종 중 착용 환경에 맞는 제품을 선별했다."],"a":["야구모자 7종 비교 — 대두·빅사이즈 머리둘레와 러닝용 원단","야구모자·볼캡 7종을 머리둘레(60·62·64cm 빅사이즈 포함)와 원단, 용도로 나눠 비교했다. 나이키·MLB 볼캡과 45g 초경량 러닝모자를 함께 실었다. 가격은 2만 원대부터이며 가격이 낮은 순으로 표에 정리했다."],"d":["2026-10-05","",""],"h":"0c9a4eaf10b22dd3aecc3a35e345eb290907c49892bfba26fc7837a0a28f4807","v":"89eac842d634a3423d09adab4d7bca9a5c06f35b27ea59a0c9a5a0a65a5fe6da"},
	{"f":"src/content/blog/misc-917022731071648-20260720.md","s":"야무진자석","b":["야무진자석 무타공 도어스토퍼, 현관 분위기 전환 이유","택배 상자를 안고 현관문을 발로 버티다 보면 문이 닫히며 몸을 치는 일이 생긴다. 야무진자석 힙톡은 무타공으로 현관문에 붙이고, 문을 열면 말발굽 형태의 스토퍼가 자동으로 문을 잡아 주는 반자동 블랙 도어스토퍼다. 이런 경우에 맞다 - 현관문에 구멍 뚫기 부담스러운 집"],"a":["무타공 도어스토퍼 힙톡 — 현관 말발굽 반자동, 붙이기 전 확인할 점","야무진자석 힙톡은 구멍을 뚫지 않고 현관문에 붙이는 무타공 방식의 반자동 도어스토퍼다. 문을 열면 말발굽 형태의 스토퍼가 문을 잡아 준다. 짐을 들고 드나들거나 환기할 때 문을 고정하려는 집이 부착 조건을 판매 페이지 기준으로 확인하도록 정리했다."],"d":["2026-12-01","2026-12-01","2026-12-01"],"h":"186f58e3c4a191102bf5be9eb10169f9dcc1ae39bf9a8b4ee7e41aa93921e4a7","v":"a84854af6f3eafa0927a3c44a6af7ac29fbde4aec93316f0a8c5a99ab1cb9299"},
	{"f":"src/content/guides/interior-서재-사무용가구-책상-전동책상-20261025.md","s":null,"b":["전동책상 7종 비교 — 상판 크기·모터 타입 (2026.10 기준)","좁은 공간 활용부터 1600mm 대형까지, 전동책상 7종을 비교합니다. 11만 원대부터 30만 원대까지 구성된 모션데스크 선택 기준과 7,873개의 리뷰가 검증한 안정성 데이터를 확인하세요."],"a":["전동책상 7종 비교 — 상판 폭·듀얼 모터 여부로 고르는 모션데스크","전동책상(모션데스크) 7종을 상판 폭과 모터 방식으로 나눠 비교했습니다. 판매 중인 상품은 상판 950~1400mm, 가격은 20만 원대부터이며 듀얼 모터 모델도 있습니다. 놓을 공간에 맞는 크기를 고르도록 가격이 낮은 순으로 표에 정리했습니다."],"d":["2026-10-25","",""],"h":"0a2ecb0b49538bf77eaa2416ca5554bdd6459f0c6ea6bb2b4cdb0712acddf737","v":"2c5d37d782e1b383908c1a9828b4cdf94fe80c977b8ff196ec75fed269cca78f"},
	{"f":"src/content/blog/misc-835058917596608-20260809.md","s":"SG위듀","b":["N커버 100매, 공중화장실 항균 변기커버 휴대용으로 괜찮을까","외부 화장실을 이용할 때 직접적인 접촉을 피하고 싶어 주춤했던 경험이 있다면 주목할 만하다. SG위듀 N커버 100매 일회용 변기커버는 피부가 닿는 곳에 간편하게 깔아 사용하는 위생 항균 변기 시트다. 개별 포장으로 챙기는 휴대성과 구성 이 제품은 한 번에 100매가"],"a":["N커버 일회용 변기커버 100매 — 개별 포장 휴대용 항균 시트","공중화장실 변기에 깔아 쓰는 일회용 변기커버 100매 구성이다. 개별 포장이라 가방에 넣어 다니기 쉽고, 판매 페이지는 항균 시트로 소개한다. 외출이나 여행 때 쓸 휴대용 시트를 찾는 사람이 구성과 사용법을 확인하도록 정리했다."],"d":["2026-11-24","2026-11-20","2026-11-20"],"h":"70f16dafab57926e21d9bfcc4754a39cfba11bf0dd1542933d83f9fb9a3b1f08","v":"74065d5168864fc647b9fdaa7a89607920c0d6f285a4fbc30ee6ea9da131f339"},
	{"f":"src/content/blog/misc-809858101205662-20261009.md","s":"밤켈","b":["밤켈 클래식 캐리어 55cm 20인치, 기내 수하물 규격과 소재 특징은?","밤켈 클래식 캐리어 55cm (20인치) 기내용 하드캐리어. 기내 수하물 규격에 맞는 20인치 단기 여행용 캐리어를 찾는 분에게 추천"],"a":["20인치 기내용 캐리어 밤켈 클래식 55cm — PC 하드 소재와 규격","밤켈 클래식 캐리어 55cm(20인치)는 PC 소재 하드 타입 기내용 캐리어다. 1~3일 단기 여행이나 출장용으로 20인치를 찾는 사람이 크기와 소재를 확인하도록 정리했다. 기내 반입 규격은 항공사마다 달라 탑승 전에 확인해야 한다."],"d":["2026-12-24","2026-12-25",""],"h":"5905043f748fbd4d3b2871304a3ffbb978a5c49a7728eb2f3c272497659d0c66","v":"7daa4109b3c3b14b4e3e7e3e9aa87fe6e5380e07e341741b6e1db5bd95326a5d"},
];
// 겹치면 안 되는 글(저장소 밖 목록)의 슬러그 sha256 앞 8자: OPT-17 방수포 2·12/28 "고치지 않는다" 냉감패드 1 · OPT-33 대상 43·비교군 65 · CON-20 정정 67 · 10/7·11/9 제목 실험 53
const EXCLUDED = new Set('01c0a90d 0257a61b 026bf35f 09fd0c2f 0b0d6c8f 0d1bac3d 0e78bfc6 0f702d06 1020e1ca 1150c71b 12e75931 1303eb69 1304a698 131af69e 159b4e8f 17055c72 178dd1ec 1963ff90 1a9b0429 1b223cf9 1c729bb4 1d95f809 1e3646cd 1eec59ed 1f54dda7 1f55494d 20829664 2097b088 24af2f33 262c87ee 2a3224f7 2a6515c8 2bdab7b4 2d90f5fe 2e88a991 2ec06f26 2f50bd26 303f989d 33234fc5 33b76524 3449305d 3481e4d1 353719ff 35ed788c 36dda855 370bc885 37919692 3a968186 3b7d1aa5 3c3801a2 3cacdf8a 3e5e8e89 3efa535b 40a72cdc 4201049a 43233043 4340b8b5 43c812b1 447f98d8 44f81cce 44fa7fe8 45d5c88a 463dcc28 46621bb8 46fe0349 484f02d8 4a2d1d40 4aab1bc5 4cd93f57 4fd40435 543b81c3 544986d1 55ff829d 576c990d 58798c9c 5882e080 59baf916 59e349c0 5a688c43 5c563f15 5ddf56ea 5e63be59 5eef9264 5f62dfd6 5fbaa44b 607435e3 6168f256 62f2b366 6382caf9 6383905d 63b27005 653c74d1 65e5616d 664b4b7f 66b8426b 66fad954 69e0bc24 6a7990e4 6a98c0c5 6ac59f23 6b286991 6d32eef9 6d48825a 6e32ce0c 6e98f050 6f0bd618 6fdb5a22 711567ec 719d3c57 722b86cc 7296eecd 72b85e74 744a81fe 74b54a6f 75d2d85a 776399c8 79926a0c 79f31f4d 7b9f1378 7f031c2b 7f7ba174 8010b0a0 80460e1e 8353e2da 8404905c 84859cb6 868f3e93 86b25c78 874aa2bd 89816115 8ab5317a 9051fc7a 9053b83a 91c733dd 928d0dac 935c62a8 9371d722 98571103 9889e5b8 99b0ba0a 9c658bcc a0c1f1e8 a351a221 a3fbb8dd a5e5cd69 a63ae00f a772f149 a7f4c15e a89fcee7 a9aaf4f2 aa24c7da aada1f81 abacc76d ad9104ad ae8036ba aea115b8 af8ea9cb b13dcca8 b15ab131 b258813c b278f7e3 b28d323e b2f239d7 b41183a5 b728dc56 b74a814a b8e27b94 b98904fc baa8a9ae bd2f88f1 be0bc9e8 bef0b69f c0ec9aba c15b3b07 c2799963 c2cf9cad c542255d c545457b c545abbd c749b5f6 c8af53f2 c8dd39f6 c8ddb579 c96b6aba cc501263 cc929cb7 ccaf3cad d0259e82 d2157c48 d315343e d7a44577 dc616267 dca7cb9b dd63c509 de69b1f5 e09278c7 e1032d85 e3a7de0e e4268520 e47a7ef9 e4bd29a1 e50fd83e e560917d e5f010c0 e6ceada5 e7ed469b e8cf1b63 e9a0a437 ee0d32f5 f1b25ad0 f6110ade f6f14d16 f7b0ca07 f887bf76 f90124a5 f905d128 f90da4a8 fa538cf4 faf7d6f3 fc3db36d fcbd6a0c fdae4f53 fe41e232 fe9da99e ff44d9d1 ff9d40dd'.split(' '));
const VOLATILE = /^(productPrice|priceCheckedAt|priceReadAt|priceReadPrice|updatedDate|rating|reviewCount|saleStatus):/;
const BANNED = /\[\/?H|\||최저가|특가|단독|마감|인기폭발|1위|여름에도/;
const slugOf = (f) => path.basename(f, '.md').normalize('NFC').toLowerCase();
const day = (v) => (v instanceof Date ? v.toISOString() : String(v ?? '')).slice(0, 10);
// src/lib/site.ts SUB_SITES 와 같은 규칙: 이 글이 본사이트에 남는가
const isMain = (category, d) => {
	const top = String(category ?? '').split('>')[0].trim();
	if (top === '디지털/가전' || top === '식품') return false;
	return !(d >= '2026-11-09' && ['화장품/미용', '패션의류', '패션잡화', '출산/육아', '여가/생활편의', '스포츠/레저', '가구/인테리어'].includes(top));
};
// 글 파일을 읽어 지금 상태를 돌려준다. rewritten = 발행기가 다시 쓴 글(검사에서 뺀다)
const load = (x) => {
	const raw = read(x.f), lines = raw.split('\n'), end = lines.indexOf('---', 1), fm = parseFrontmatter(raw).frontmatter;
	const now = [fm.priceCheckedAt, fm.updatedDate, fm.contentRefreshedAt].map(day);
	return { ...x, lines, end, fm, slug: slugOf(x.f), rewritten: now[2] !== x.d[2], priceSynced: now[0] !== x.d[0] || now[1] !== x.d[1] };
};
const posts = (t) => T.map(load).filter((p) => !p.rewritten || t.diagnostic(`${p.f}: 발행기가 다시 쓴 글(contentRefreshedAt 바뀜) — 건너뜀`));

test('① 글 파일의 제목·설명 규격: 제목 42자 이하·판매처명으로 시작 안 함, 설명 90~145자, 금지 표현·기호 없음', (t) => {
	assert.equal(T.length, 10);
	assert.equal(new Set(T.map((x) => x.f)).size, T.length, '같은 글이 두 번 없음');
	for (const { f, s, fm } of posts(t)) {
		const { title, description } = fm;
		assert.equal(typeof title, 'string', f);
		assert.equal(typeof description, 'string', f);
		assert.ok(title.length <= 42, `${f} 제목 ${title.length}자`);
		assert.ok(description.length >= 90 && description.length <= 145, `${f} 설명 ${description.length}자`);
		assert.doesNotMatch(title + ' ' + description, BANNED, f);
		if (s) assert.ok(!title.startsWith(s) && !title.startsWith(s.replace(/\s/g, '')), `${f} 판매처명으로 시작`);
	}
});

test('② 글 파일: 제목·설명은 고친 값 그대로이고, 그 두 줄 말고는 고치기 전과 같다', (t) => {
	for (const { f, b, a, h, v, lines, end, fm, priceSynced } of posts(t)) {
		assert.equal(lines[1], `title: "${a[0]}"`, `${f} 2번째 줄`);
		assert.equal(lines[2], `description: "${a[1]}"`, `${f} 3번째 줄`);
		assert.deepEqual([fm.title, fm.description], a, `${f} 머리말 해석 값`);
		assert.notEqual(a[0], b[0], f);
		assert.notEqual(a[1], b[1], f);
		assert.doesNotMatch(a[0] + a[1], /["\\]/, `${f} 머리말을 깨는 글자`);
		const rest = [lines[0], ...lines.slice(3)];
		if (!priceSynced) { assert.equal(sha(rest.join('\n')), h, `${f} 제목·설명 말고 다른 곳이 바뀜`); continue; }
		t.diagnostic(`${f}: 가격 갱신이 다녀감(날짜 칸 바뀜) — 가격·평점 줄만 빼고 비교`);
		assert.equal(sha(rest.filter((l, i) => i + 2 > end || !VOLATILE.test(l)).join('\n')), v, `${f} 가격 줄 말고 다른 곳이 바뀜`);
	}
});

test('③ 시험 중인 글과 겹침 0: food·digital·style·family·life · INCA-01 · OPT-17 · OPT-33 · CON-20 · OPT-39 · 제목 실험', () => {
	const inca = fs.existsSync(path.join(ROOT, 'src/data/inc01_compare_top.json')) ? JSON.parse(read('src/data/inc01_compare_top.json')) : { test: [], control: [] };
	const incaIds = new Set([...inca.test, ...inca.control].map((x) => String(x).normalize('NFC').toLowerCase()));
	for (const { f, b, fm, slug } of T.map(load)) {
		assert.match(f, /^src\/content\/(blog|guides)\/[^/]+\.md$/, f);
		assert.doesNotMatch(slug, /^(food|digital)-/, f);
		assert.ok(isMain(fm.category, day(fm.pubDate)), `${f} 본사이트 글이 아님(CONV-02 는 food 만)`);
		assert.ok(!incaIds.has(slug), `${f} INCA-01 시험·비교군`);
		assert.ok(!EXCLUDED.has(sha(slug).slice(0, 8)), `${f} 제외 목록`);
		assert.doesNotMatch(b[1], /\[\/?H|\|/, `${f} OPT-39·OPT-36 대상(고치기 전 설명에 잘린 표시·표 기호)`);
	}
});
