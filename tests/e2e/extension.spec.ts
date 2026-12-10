import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import path from 'node:path';

let context: BrowserContext;

test.beforeAll(async () => {
  const dist = path.resolve('dist-e2e');
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test.afterAll(async () => context.close());

async function typePrompt(page: Page, selector: string, text: string) {
  await page.click(selector);
  await page.fill(selector, text).catch(async () => {
    // contenteditable has no fill(); type instead
    await page.type(selector, text);
  });
}

test('badge appears with a low score for a weak prompt (textarea)', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.pl-badge svg')).toHaveCount(1); // the P mark
  expect(Number(await page.locator('.pl-score').textContent())).toBeLessThan(50);
  await page.close();
});

test('score rises as the prompt improves', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  const scoreChip = page.locator('.pl-score');
  await expect(scoreChip).toBeVisible();
  const weak = Number(await scoreChip.textContent());
  await typePrompt(
    page,
    '#chat',
    'Act as a senior software engineer. Build a landing page in React with TypeScript. Output format: a single code block. It must include at least 3 sections.',
  );
  await expect(async () => {
    expect(Number(await scoreChip.textContent())).toBeGreaterThan(weak);
  }).toPass({ timeout: 5000 });
  await page.close();
});

test('card opens with suggestions; Accept replaces textarea text', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  await page.locator('.pl-badge').click();
  await expect(page.locator('.pl-card')).toBeVisible();
  await expect(page.locator('.pl-suggestion').first()).toBeVisible();
  await page.locator('.pl-improve-btn').click();
  await expect(page.locator('.pl-diff')).toBeVisible();
  await page.locator('.pl-copy').click();
  await expect(page.locator('.pl-copy')).toHaveText('Copied ✓'); // visible feedback, not a silent maybe
  await page.locator('.pl-accept').click();
  await expect(page.locator('#chat')).toHaveValue(/Act as a senior front-end engineer/);
  await page.close();
});

test('improve and accept work on a contenteditable editor via the heuristic', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/prosemirror.html');
  await page.click('#editor');
  await page.type('#editor', 'summarize it');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-badge').click();
  await expect(page.locator('.pl-card')).toBeVisible();
  await page.locator('.pl-improve-btn').click();
  await expect(page.locator('.pl-diff')).toBeVisible();
  await page.locator('.pl-accept').click();
  await expect(page.locator('#editor')).toContainText('Act as an experienced editor');
  await page.close();
});

test('panel has Improve/Refine/Breakdown tabs and a refine instruction box', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-badge').click();
  await expect(page.locator('.pl-card')).toBeVisible();
  await expect(page.locator('.pl-tab')).toHaveCount(4); // Improve/Refine/Breakdown/Library
  await page.locator('.pl-tab', { hasText: 'Refine' }).click();
  await expect(page.locator('.pl-refine-input')).toBeVisible();
  await page.close();
});

test('pasted prompts score immediately (no typing debounce)', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await page.click('#chat');
  await page.evaluate(() => {
    const ta = document.getElementById('chat') as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(ta, 'make website');
    ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  });
  await expect(page.locator('.pl-score')).toBeVisible({ timeout: 1500 });
  await page.close();
});

test('tracks programmatic rewrites and deletion without input events', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  const scoreChip = page.locator('.pl-score');
  await expect(scoreChip).toBeVisible({ timeout: 5000 });
  const weak = Number(await scoreChip.textContent());

  // The host app rewrites the editor directly — no input event fires.
  await page.evaluate(() => {
    (document.getElementById('chat') as HTMLTextAreaElement).value =
      'Act as a senior software engineer. Build a landing page in React with TypeScript. Output format: a single code block. It must include at least 3 sections.';
  });
  await expect(async () => {
    expect(Number(await scoreChip.textContent())).toBeGreaterThan(weak);
  }).toPass({ timeout: 3000 });

  // The host app clears the editor (e.g. after send) — the score chip must
  // disappear (the toolbar itself stays, Pretty-Prompt style).
  await page.evaluate(() => {
    (document.getElementById('chat') as HTMLTextAreaElement).value = '';
  });
  await expect(page.locator('.pl-score')).toBeHidden({ timeout: 3000 });
  await page.close();
});

test('badge follows the editor when the page layout shifts', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  const before = await page.locator('.pl-badge-wrap').boundingBox();

  // The host app re-layouts (e.g. messages stream in above the composer) —
  // no scroll or resize event fires, but the editor moves.
  await page.evaluate(() => {
    const main = document.querySelector('main') as HTMLElement;
    main.style.flex = 'none';
    main.style.height = '120px';
  });
  await expect(async () => {
    const after = await page.locator('.pl-badge-wrap').boundingBox();
    expect(after!.y).not.toBe(before!.y);
  }).toPass({ timeout: 2000 });
  await page.close();
});

test('library: sign-in pill, public prompts, detail, and apply', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await page.click('#chat');
  await expect(page.locator('.pl-library-btn')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-library-btn').click();
  await expect(page.locator('.pl-card')).toBeVisible();
  await expect(page.locator('.pl-account')).toHaveText('Sign in');
  await expect(page.locator('.pl-empty-state')).toBeVisible(); // fresh personal library
  await page.locator('.pl-tab', { hasText: 'Public' }).click();
  await expect(page.locator('.pl-lib-row').first()).toBeVisible();
  await page.locator('.pl-lib-row', { hasText: 'New-Hire Onboarding Deck' }).click();
  await expect(page.locator('.pl-lib-text')).toBeVisible();
  await page.locator('.pl-accept').click();
  await expect(page.locator('#chat')).toHaveValue(/new-hire onboarding deck/i);
  await page.close();
});

test('library: save current prompt into the personal library', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'my favorite research prompt about markets');
  await expect(page.locator('.pl-library-btn')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-library-btn').click();
  await page.locator('.pl-accept', { hasText: 'Save current prompt' }).click();
  await expect(
    page.locator('.pl-lib-row', { hasText: 'my favorite research prompt' }),
  ).toBeVisible();
  await page.close();
});

test('panel never clips past the viewport when the input is at the top', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/topchat.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-badge').click();
  const card = page.locator('.pl-card');
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  await page.close();
});

test('stays dormant on non-matched origins', async () => {
  const page = await context.newPage();
  // 127.0.0.1 is not in the e2e manifest matches (only localhost is)
  await page.goto('http://127.0.0.1:4173/textarea.html');
  await page.click('#chat');
  await page.type('#chat', 'make website');
  await page.waitForTimeout(1500);
  expect(await page.locator('promptly-root').count()).toBe(0);
  await page.close();
});

type Rect = { x: number; y: number; width: number; height: number };
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (r: Rect, vp: { width: number; height: number }) =>
  r.x >= 0 && r.y >= 0 && r.x + r.width <= vp.width && r.y + r.height <= vp.height;

test('toolbar and panel stay in the window and off the prompt box', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-score').click();
  await expect(page.locator('.pl-card')).toBeVisible();
  const vp = page.viewportSize()!;
  const chat = (await page.locator('#chat').boundingBox())!;
  const tool = (await page.locator('.pl-badge-wrap').boundingBox())!;
  const card = (await page.locator('.pl-card').boundingBox())!;
  expect(inside(tool, vp)).toBe(true);
  expect(inside(card, vp)).toBe(true);
  expect(overlap(tool, chat)).toBe(false);
  expect(overlap(card, chat)).toBe(false);
  expect(overlap(card, tool)).toBe(false);
  await page.close();
});

test('toolbar moves off page buttons that sit above the prompt box', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/crowded.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  const tool = (await page.locator('.pl-badge-wrap').boundingBox())!;
  for (const button of await page.locator('#host-actions button').all()) {
    expect(overlap(tool, (await button.boundingBox())!)).toBe(false);
  }
  expect(overlap(tool, (await page.locator('#chat').boundingBox())!)).toBe(false);
  await page.close();
});

test('a dragged panel cannot leave the window', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-score').click();
  const head = page.locator('.pl-panel-head');
  const box = (await head.boundingBox())!;
  // Grab the header between the tabs and the buttons, then fling it off screen.
  await page.mouse.move(box.x + box.width - 70, box.y + 6);
  await page.mouse.down();
  await page.mouse.move(5000, 5000, { steps: 4 });
  await page.mouse.up();
  const vp = page.viewportSize()!;
  expect(inside((await page.locator('.pl-card').boundingBox())!, vp)).toBe(true);
  await page.close();
});

test('toolbar docks to the framed composer, not the bare editor inside it', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/composer.html');
  await typePrompt(page, '#editor', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  const frame = (await page.locator('#composer').boundingBox())!;
  await expect(async () => {
    const tool = (await page.locator('.pl-badge-wrap').boundingBox())!;
    expect(Math.round(tool.x + tool.width)).toBe(Math.round(frame.x + frame.width));
    // Docked just outside the frame, above or below it.
    const gap =
      tool.y >= frame.y ? tool.y - (frame.y + frame.height) : frame.y - (tool.y + tool.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(10);
  }).toPass({ timeout: 3000 });
  await page.close();
});

for (const [name, url, editor] of [
  ['composer at the bottom', 'textarea.html', '#chat'],
  ['composer at the top', 'topchat.html', '#chat'],
  ['composer mid-page', 'composer.html', '#editor'],
] as const) {
  test(`panel stays attached and nothing moves when switching tabs (${name})`, async () => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1020, height: 700 });
    await page.goto(`http://localhost:4173/${url}`);
    await typePrompt(page, editor, 'make website');
    await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(300);
    const toolBefore = (await page.locator('.pl-badge-wrap').boundingBox())!;
    await page.locator('.pl-library-btn').click();
    await expect(page.locator('.pl-card')).toBeVisible();
    await page.waitForTimeout(250);
    expect(await page.locator('.pl-badge-wrap').boundingBox()).toEqual(toolBefore);

    const vp = page.viewportSize()!;
    const pinned = async () => {
      const tool = (await page.locator('.pl-badge-wrap').boundingBox())!;
      const card = (await page.locator('.pl-card').boundingBox())!;
      expect(inside(card, vp)).toBe(true);
      expect(overlap(card, tool)).toBe(false);
      expect(overlap(card, (await page.locator(editor).boundingBox())!)).toBe(false);
      // The edge facing the toolbar sits right next to it.
      return card.y > tool.y ? card.y - (tool.y + tool.height) : tool.y - (card.y + card.height);
    };
    const gap = await pinned();
    expect(gap).toBeLessThanOrEqual(10);
    for (const tab of ['Public', 'Personal']) {
      await page.locator('.pl-tab', { hasText: tab }).click();
      await page.waitForTimeout(250);
      expect(await pinned()).toBe(gap);
    }
    for (const tab of ['Breakdown', 'Refine', 'Library']) {
      await page.locator('.pl-tabs .pl-tab', { hasText: tab }).first().click();
      await page.waitForTimeout(250);
      expect(await pinned()).toBe(gap);
    }
    expect(await page.locator('.pl-badge-wrap').boundingBox()).toEqual(toolBefore);
    await page.close();
  });
}

test('Escape closes the panel', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/textarea.html');
  await typePrompt(page, '#chat', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await page.locator('.pl-score').click();
  await page.locator('.pl-tab', { hasText: 'Breakdown' }).focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pl-card')).toBeHidden();
  await page.close();
});

test('toolbar keeps clear of page text such as a heading above the composer', async () => {
  const page = await context.newPage();
  await page.goto('http://localhost:4173/composer.html');
  await typePrompt(page, '#editor', 'make website');
  await expect(page.locator('.pl-badge')).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(300);
  const tool = (await page.locator('.pl-badge-wrap').boundingBox())!;
  const heading = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('h1')!);
    const r = range.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  expect(overlap(tool, heading)).toBe(false);
  await page.close();
});
