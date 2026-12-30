/**
 * iOS makes Enter's and Backspace's change itself, some time after the key event; however late, a
 * press counts once (src/lib/editor/ios-keys.ts). Playwright's keys have no such delay: the events
 * are sent by hand here, to a browser that says it's an iPhone.
 */
import { expect, test } from '@playwright/test';
import { addNote, editor, stored, waitForApp } from './app';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		const say = (name: string, value: unknown) => Object.defineProperty(Navigator.prototype, name, { get: () => value });
		say('vendor', 'Apple Computer, Inc.');
		say('maxTouchPoints', 5);
		say('userAgent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1');
	});
});

const KEYS = {
	Enter: { keyCode: 13, inputType: 'insertParagraph', command: 'insertParagraph', result: '- milk\n- bread\n- ' },
	Backspace: { keyCode: 8, inputType: 'deleteContentBackward', command: 'delete', result: '- milk\n- brea' },
};

for (const key of ['Enter', 'Backspace'] as const)
	for (const delay of [0, 150])
		test(`${key} counts once when iOS makes its change ${delay} ms after the key`, async ({ page }) => {
			await page.goto('./');
			await waitForApp(page);
			await addNote(page).click();
			await expect(editor(page)).toBeFocused();
			await page.keyboard.insertText('- milk\n- bread');
			await expect.poll(async () => (await stored(page)).notes[0]?.text).toBe('- milk\n- bread');
			await editor(page).evaluate(
				async (el, { key, keyCode, inputType, command, delay }) => {
					const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
					el.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, keyCode, bubbles: true, cancelable: true }));
					await wait(delay);
					// (sent by hand: execCommand doesn't send it in every browser)
					if (el.dispatchEvent(new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }))) document.execCommand(command);
					// (longer than CodeMirror waits for the change)
					await wait(400);
				},
				{ key, delay, ...KEYS[key] },
			);
			// (typed after it: what's saved then has the key's whole effect)
			await page.keyboard.insertText('x');
			await expect.poll(async () => (await stored(page)).notes[0]?.text).toBe(`${KEYS[key].result}x`);
		});
