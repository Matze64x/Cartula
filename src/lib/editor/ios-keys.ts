/**
 * Enter, Backspace and Delete once per press on iOS. CodeMirror lets iOS do these itself (else the
 * keyboard gets stuck in the wrong case) and turns the change it then sees into the key. When iOS
 * takes longer than 50 ms (CodeMirror 6.43.15; it was 250), CodeMirror runs the key without waiting,
 * and iOS's own change came on top: two new lines, or the character before the removed one gone too.
 * So iOS's change is canceled when CodeMirror already ran the key for this press.
 */
import { ViewPlugin, type EditorView } from '@codemirror/view';

const INPUT_TYPES: Record<string, readonly string[]> = {
	Enter: ['insertParagraph', 'insertLineBreak'],
	Backspace: ['deleteContentBackward'],
	Delete: ['deleteContentForward'],
};

/** Later than this, a change isn't the pressed key's any more (iOS may do nothing for a key, e.g. Backspace at the start) */
const LATE_MS = 1000;

/** As CodeMirror tells iOS (iPads say they're Macs) */
const isIOS = () => /Apple Computer/.test(navigator.vendor) && (/Mobile\/\w+/.test(navigator.userAgent) || navigator.maxTouchPoints > 2);

class OncePerPress {
	/** The pressed key whose own change iOS hasn't made yet, and whether CodeMirror ran it already */
	private press: { key: string; at: number; ran: boolean } | null = null;
	private readonly dom: HTMLElement;

	constructor(view: EditorView) {
		this.dom = view.contentDOM;
		if (!isIOS()) return;
		// (capturing, on the element itself: CodeMirror doesn't pass on the presses it holds back)
		this.dom.addEventListener('keydown', this.keydown, true);
		this.dom.addEventListener('beforeinput', this.beforeinput, true);
	}

	private readonly keydown = (e: KeyboardEvent) => {
		// (`synthetic`: CodeMirror's mark on the key events it sends itself)
		if (!('synthetic' in e)) this.press = e.key in INPUT_TYPES ? { key: e.key, at: Date.now(), ran: false } : null;
		else if (this.press?.key === e.key) this.press.ran = true;
	};

	private readonly beforeinput = (e: InputEvent) => {
		if (!this.press || !INPUT_TYPES[this.press.key]!.includes(e.inputType)) return;
		if (this.press.ran && Date.now() - this.press.at < LATE_MS) e.preventDefault();
		this.press = null;
	};

	destroy() {
		this.dom.removeEventListener('keydown', this.keydown, true);
		this.dom.removeEventListener('beforeinput', this.beforeinput, true);
	}
}

export const oncePerPress = ViewPlugin.fromClass(OncePerPress);
