/** The bar of keys on top of the touch keyboard (touch screens only: the iPhone project). */
import { expect, test, type Page } from '@playwright/test';
import { editor, openSettings, stored, waitForApp } from './app';

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Keys' });
const key = (page: Page, label: string) => bar(page).getByRole('button', { name: label, exact: true });

/** Presses a key with a touch: a tap, or held (`holdMs`) and slid to `slideTo` (an option's text) */
async function press(page: Page, label: string, { holdMs = 0, slideTo }: { holdMs?: number; slideTo?: string } = {}) {
	const box = (await key(page, label).boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	const fire = (type: string, cx: number, cy: number) =>
		key(page, label).evaluate((el, [type, cx, cy]) => el.dispatchEvent(new PointerEvent(type as string, { pointerType: 'touch', pointerId: 3, isPrimary: true, clientX: cx as number, clientY: cy as number, bubbles: true, cancelable: true })), [type, cx, cy] as const);
	await fire('pointerdown', x, y);
	let [ux, uy] = [x, y];
	if (holdMs) {
		await page.waitForTimeout(holdMs);
		if (slideTo) {
			const option = (await page.getByRole('listbox', { name: 'More keys' }).getByRole('option', { name: slideTo, exact: true }).boundingBox())!;
			[ux, uy] = [option.x + option.width / 2, option.y + option.height / 2];
			await fire('pointermove', ux, uy);
		}
	}
	await fire('pointerup', ux, uy);
}

test.describe('on a touch screen', () => {
	test.skip(({ hasTouch }) => !hasTouch, 'touch screens only');

	test.beforeEach(async ({ page }) => {
		await page.goto('/');
		await waitForApp(page);
	});

	test('shows while a note has the cursor; keys type into it and keep the cursor there', async ({ page }) => {
		await expect(bar(page)).toBeHidden();
		await page.getByRole('button', { name: 'New note' }).click();
		await expect(editor(page)).toBeFocused();
		await expect(bar(page)).toBeVisible();
		await press(page, '#');
		await page.keyboard.type(' Title');
		await expect(editor(page)).toBeFocused();
		await press(page, '(');
		await press(page, '*');
		await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['# Title(*']);
	});

	test('a long press offers more keys: slide to one and let go', async ({ page }) => {
		await page.getByRole('button', { name: 'New note' }).click();
		await press(page, '-', { holdMs: 500, slideTo: '- [ ]' });
		await page.keyboard.type('task');
		await press(page, '(', { holdMs: 500, slideTo: '}' });
		await expect(page.getByRole('listbox', { name: 'More keys' })).toBeHidden();
		await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['- [ ] task}']);
	});

	test('tab indents the line, its long press outdents it', async ({ page }) => {
		await page.getByRole('button', { name: 'New note' }).click();
		await page.keyboard.type('- item');
		await press(page, '⇥');
		await expect.poll(async () => (await stored(page)).notes[0]?.text).toMatch(/^\s+- item$/);
		await press(page, '⇥', { holdMs: 500, slideTo: '⇤' });
		await expect.poll(async () => (await stored(page)).notes[0]?.text).toBe('- item');
	});

	test('← and → move the cursor a step; held, they repeat', async ({ page }) => {
		await page.getByRole('button', { name: 'New note' }).click();
		await page.keyboard.type('abc');
		await press(page, 'Left');
		await press(page, 'Left');
		await page.keyboard.type('X');
		await press(page, 'Right');
		await page.keyboard.type('Z');
		// held: back to the start
		await press(page, 'Left', { holdMs: 1200 });
		await page.keyboard.type('Y');
		await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['YaXbZc']);
	});

	test('the cursor key (from the settings): press and drag, and the text cursor follows the finger', async ({ page }) => {
		await page.evaluate(() => localStorage.setItem('cartula-settings-v1', JSON.stringify({ keySlots: ['#', '{cursor}'] })));
		await page.reload();
		await waitForApp(page);
		await page.getByRole('button', { name: 'New note' }).click();
		await page.keyboard.insertText('line one\nline two\nline three');
		const lineHeight = await editor(page).locator('.cm-line').first().evaluate((el) => el.getBoundingClientRect().height);
		const cursorKey = key(page, 'Cursor');
		const box = (await cursorKey.boundingBox())!;
		const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
		const fire = (type: string, cx: number, cy: number) =>
			cursorKey.evaluate((el, [type, cx, cy]) => el.dispatchEvent(new PointerEvent(type as string, { pointerType: 'touch', pointerId: 4, isPrimary: true, clientX: cx as number, clientY: cy as number, bubbles: true, cancelable: true })), [type, cx, cy] as const);
		// two lines up, then far left: the start of the first line
		await fire('pointerdown', x, y);
		await fire('pointermove', x, y - lineHeight);
		await fire('pointermove', x, y - 2 * lineHeight);
		await fire('pointermove', x - 2000, y - 2 * lineHeight);
		await fire('pointerup', x - 2000, y - 2 * lineHeight);
		await expect(editor(page)).toBeFocused();
		await press(page, '#');
		await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['#line one\nline two\nline three']);
	});

	test('"Hide keyboard" takes the cursor out of the note, and the bar goes', async ({ page }) => {
		await page.getByRole('button', { name: 'New note' }).click();
		await page.keyboard.type('x');
		await key(page, 'Hide keyboard').dispatchEvent('pointerup', { pointerType: 'touch' });
		await expect(editor(page)).not.toBeFocused();
		await expect(bar(page)).toBeHidden();
		await expect(editor(page)).toBeVisible();
	});
});

test.describe('Settings → Keyboard keys (touch screens)', () => {
	test.skip(({ hasTouch }) => !hasTouch, 'touch screens only');

	test('keys can be changed, removed, added and reset; they stay on this device', async ({ page }) => {
		await page.goto('/');
		await waitForApp(page);
		const settings = await openSettings(page);
		await settings.getByRole('button', { name: 'Keyboard keys…' }).click();
		const dialog = page.getByRole('dialog', { name: 'Keyboard keys' });
		await expect(dialog.getByLabel('Key 1', { exact: true })).toHaveValue('{tab} {shift-tab}');
		await dialog.getByRole('button', { name: 'Remove key 1', exact: true }).click();
		await expect(dialog.getByLabel('Key 1', { exact: true })).toHaveValue('# @ % " \' &');
		await dialog.getByLabel('Key 1', { exact: true }).fill('§ €');
		await dialog.getByRole('button', { name: 'Add a key' }).click();
		await expect(dialog.getByLabel('Key 10', { exact: true })).toBeFocused();
		await page.keyboard.insertText('"- [ ] " x');
		await dialog.getByRole('button', { name: 'Move key 10 up', exact: true }).click();
		await dialog.getByRole('button', { name: 'Done' }).click();
		await page.keyboard.press('Escape');

		await page.reload();
		await waitForApp(page);
		await page.getByRole('button', { name: 'New note' }).click();
		await expect(bar(page).getByRole('button')).toHaveText(['§', '-', '(', '`', '.', '<', '*', '←', '- [ ]', '→', '']);
		await press(page, '§', { holdMs: 500, slideTo: '€' });
		await press(page, '- [ ]');
		await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['€- [ ] ']);

		await page.getByRole('button', { name: 'Back' }).click();
		await (await openSettings(page)).getByRole('button', { name: 'Keyboard keys…' }).click();
		await dialog.getByRole('button', { name: 'Reset' }).click();
		await expect(dialog.getByLabel('Key 1', { exact: true })).toHaveValue('{tab} {shift-tab}');
		expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cartula-settings-v1')!).keySlots)).toBe(null);
	});
});

test('no key bar where there is a keyboard of its own (not a touch screen)', async ({ page, hasTouch }) => {
	test.skip(hasTouch, 'desktop only');
	await page.goto('/');
	await waitForApp(page);
	await page.getByRole('button', { name: 'New note' }).click();
	await page.keyboard.type('x');
	await expect(bar(page)).toHaveCount(0);
});
