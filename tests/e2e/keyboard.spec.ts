/** The bar of keys on top of the touch keyboard (touch screens only: the iPhone project). */
import { expect, test, type Page } from '@playwright/test';
import { editor, stored, waitForApp } from './app';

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

	test('"Hide keyboard" takes the cursor out of the note, and the bar goes', async ({ page }) => {
		await page.getByRole('button', { name: 'New note' }).click();
		await page.keyboard.type('x');
		await key(page, 'Hide keyboard').dispatchEvent('pointerup', { pointerType: 'touch' });
		await expect(editor(page)).not.toBeFocused();
		await expect(bar(page)).toBeHidden();
		await expect(editor(page)).toBeVisible();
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
