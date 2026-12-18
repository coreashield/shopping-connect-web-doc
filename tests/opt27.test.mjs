// OPT-27 (TASK-040) Bing "img 에 ALT 없음" 13쪽(본·digital) — 상품 사진 4곳의 alt="" 를 상품명·글 제목으로.
//   실행: node --test tests/opt27.test.mjs  (소스 정적 검사 + @astrojs/compiler 변환. 빌드·네트워크 없음)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const FILES = ['src/layouts/BlogPost.astro', 'src/pages/blog/[...page].astro', 'src/pages/index.astro'];

test('Bing 이 짚은 세 템플릿에 빈 alt 가 남지 않는다', () => {
  for (const f of FILES) assert.doesNotMatch(read(f), /<img\b[^>]*\balt=""/, f);
});

test('alt 는 화면에 이미 있는 이름만 쓴다(새 문구 없음)', () => {
  const b = read('src/layouts/BlogPost.astro');
  assert.match(b, /alt=\{`\$\{productName \|\| title\} 사진 \$\{i \+ 1\}`\}/);   // 갤러리 작은 사진 = 대표 사진 alt 와 같은 이름 + 순번
  assert.match(b, /alt=\{c\.name\}/);                                         // 다른 후기 제품 = 바로 옆 굵은 이름
  assert.match(read('src/pages/blog/[...page].astro'), /alt=\{post\.data\.title\}/);
  assert.match(read('src/pages/index.astro'), /alt=\{c\.title\}/);
});

test('제목·설명·h1·canonical 줄은 건드리지 않았다 (MKT-11 비오염)', () => {
  // 바뀐 줄은 모두 <img 줄이어야 한다 — git 없이: 원본과 줄 수가 같고 <img 아닌 줄의 차이는 0 인지는 verify 의 git diff 로 본다.
  for (const f of FILES) for (const line of read(f).split(/\r?\n/)) if (/alt=\{(c\.name|c\.title|post\.data\.title|`)/.test(line)) assert.match(line, /<img\b/, f);
});

test('@astrojs/compiler 변환 오류 0', async () => {
  for (const f of FILES) {
    const r = await transform(read(f), { filename: f });
    assert.deepEqual(r.diagnostics.filter((d) => d.severity === 1), [], f);
  }
});
