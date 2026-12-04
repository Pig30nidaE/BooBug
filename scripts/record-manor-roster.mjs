import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CHARACTERS } from '../src/state/character-style.ts';
import { clickViewTool } from './manor-browser-tools.mjs';

const captions = [
  ['랜턴지기', '빛나는 랜턴과 뾰족한 모자'],
  ['역병의사', '긴 부리 가면과 검은 외투'],
  ['빅풋', '넓은 어깨와 커다란 발'],
  ['태엽인형', '도자기 얼굴과 등 뒤 태엽'],
  ['호박 허수아비', '호박 얼굴과 나뭇가지 팔다리'],
  ['봉제인형', '단추 눈과 바느질 자국'],
  ['해골 집사', '드러난 갈비뼈와 단정한 연미복'],
  ['흡혈귀 사서', '뾰족한 귀와 긴 학자복'],
  ['늑대인간 정원사', '긴 주둥이와 흔들리는 꼬리'],
  ['늪지 수집가', '물갈퀴 손과 등에 솟은 지느러미'],
  ['유령지기', '떠 있는 손과 은은한 빛'],
];

// Only this fresh recording context gets a presentation layout and title overlay.
const presentation = `
.manor-play {position:fixed!important;inset:0!important;width:1280px!important;
  height:720px!important;z-index:2147483600!important;margin:0!important}
.manor-play > :not(.manor-stage-body),
.manor-stage-body > :not(.manor-scene),
.manor-scene > :not(.manor-viewport):not(.character-wardrobe),
.character-wardrobe > :not(.wardrobe-preview-space) {opacity:0!important}
.wardrobe-preview-space {position:absolute!important;left:650px!important;
  right:40px!important;top:90px!important;bottom:90px!important;margin:0!important}
#film {position:fixed;inset:0;z-index:2147483640;pointer-events:none;
  color:#ecdfc9;font-family:'Apple SD Gothic Neo',sans-serif}
.film-brand {position:absolute;left:76px;right:76px;top:43px;padding-bottom:19px;
  border-bottom:1px solid #aa94694d;font:24px Georgia,serif;letter-spacing:4px}
.film-brand span {float:right;padding-top:8px;color:#bbaf9d;font:10px sans-serif;letter-spacing:3px}
.film-copy {position:absolute;left:76px;top:236px;width:570px}
#film-number {color:#c9a774;font-size:13px;letter-spacing:3px;margin:0 0 20px}
#film-name {font-size:54px;font-weight:600;letter-spacing:-2px;line-height:1.18;
  margin:0 0 22px;white-space:nowrap}
#film-description {color:#d3c3ab;font-size:22px;margin:0;line-height:1.4}
.film-rule {width:44px;height:2px;background:#b79663;margin:30px 0 17px}
#film-english {color:#a69b91;font:italic 18px Georgia,serif;margin:0}
.film-footer {position:absolute;left:76px;right:76px;bottom:38px;display:flex;
  justify-content:space-between;color:#ac9f90;font-size:12px;letter-spacing:1px}
.film-footer span:last-child {font-size:10px;letter-spacing:2px}
.film-progress {position:absolute;left:76px;bottom:18px;height:2px;width:0;
  background:#c7a66f;transition:width 200ms linear}
`;

async function title(page, name, description, english, number, progress) {
  await page.evaluate(data => {
    for (const field of ['name', 'description', 'english', 'number']) {
      document.querySelector('#film-' + field).textContent = data[field];
    }
    document.querySelector('.film-progress').style.width = `${1128 * data.progress}px`;
    document.querySelector('.film-copy').animate([
      { opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 180, easing: 'ease-out' });
  }, { name, description, english, number, progress });
}

assert.equal(captions.length, CHARACTERS.length);
const root = process.env.BOOBUG_OUTPUT_DIR ?? process.env.KIROCREW_SCRATCH;
if (!root) throw new Error('Set BOOBUG_OUTPUT_DIR or KIROCREW_SCRATCH.');
const output = path.resolve(root, 'character-intro');
await mkdir(output, { recursive: true });
const sample = process.argv.includes('--sample');
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 },
  ...(!sample ? { recordVideo: { dir: output, size: { width: 1280, height: 720 } } } : {}),
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
let duration = 0;
try {
  await page.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5192/');
  await page.getByRole('button', { name: 'View tools', exact: true }).waitFor({ timeout: 45000 });
  const focus = page.getByRole('button', { name: 'Focus game', exact: true });
  if (await focus.isVisible()) await focus.click();
  await clickViewTool(page, 'Wardrobe');
  const dialog = page.getByRole('dialog', { name: 'Character wardrobe', exact: true });
  await page.evaluate(() => {
    let ancestor = document.querySelector('.manor-play')?.parentElement;
    while (ancestor) {
      ancestor.style.setProperty('contain', 'none', 'important');
      ancestor.style.setProperty('container-type', 'normal', 'important');
      ancestor.style.setProperty('transform', 'none', 'important');
      ancestor = ancestor.parentElement;
    }
    const overlay = document.createElement('div');
    overlay.id = 'film';
    overlay.innerHTML = '<div class="film-brand">BOOBUG <span>THE MANOR COLLECTION</span></div>'
      + '<div class="film-copy"><p id="film-number"></p><h1 id="film-name"></h1>'
      + '<p id="film-description"></p><div class="film-rule"></div>'
      + '<p id="film-english"></p></div>'
      + '<div class="film-footer"><span>고딕 동화 속 열한 얼굴</span>'
      + '<span>CHARACTER STUDY / 01</span></div><div class="film-progress"></div>';
    document.body.append(overlay);
  });
  await page.addStyleTag({ content: presentation });
  await dialog.getByRole('button', { name: 'Preview walk', exact: true }).click();
  await title(page, '저택의 열한 얼굴', '나만의 모습으로 만나는 고딕 동화',
    'Meet the manor collection', '11 CHARACTERS', 0);
  await page.waitForTimeout(500);
  if (sample) {
    await page.screenshot({ path: path.join(output, 'sample.png') });
  } else {
    const start = Date.now();
    await page.waitForTimeout(1400);
    for (const [index, character] of CHARACTERS.entries()) {
      await dialog.getByRole('button', { name: character.name, exact: true }).click();
      await dialog.getByRole('button', { name: 'Restore character outfit', exact: true }).click();
      await dialog.getByRole('button', { name: 'Preview walk', exact: true }).click();
      await title(page, ...captions[index], character.name,
        `${String(index + 1).padStart(2, '0')} / 11`, (index + 1) / CHARACTERS.length);
      await page.waitForTimeout(950);
      await dialog.getByRole('button', { name: 'Preview run', exact: true }).click();
      await dialog.getByRole('button', { name: 'Rotate right', exact: true }).click();
      await page.waitForTimeout(1050);
      await dialog.getByRole('button', { name: 'Rotate left', exact: true }).click();
    }
    await dialog.getByRole('button', { name: 'Preview rest', exact: true }).click();
    await title(page, '당신의 모습으로', '몸체 · 의상 · 스킨을 따로 꾸며보세요',
      'Make the manor your own', 'BOOBUG / WARDROBE', 1);
    await page.waitForTimeout(1800);
    duration = (Date.now() - start) / 1000;
  }
  assert.deepEqual(errors, []);
} finally {
  await context.close();
  if (page.video()) {
    const video = await page.video().path();
    await writeFile(path.join(output, 'capture.json'), JSON.stringify({ video, duration,
      presentation: 'Real app and models; presentation-only CSS and Korean title overlay.',
      errors }, null, 2));
    console.log(JSON.stringify({ video, duration }));
  }
  await browser.close();
}
