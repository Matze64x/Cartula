/** How things are shown (dates, a note's preview). */
import { plainLine, type UtcSeconds } from '../core';

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const dayInYear = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** When something changed, short: the time today, else the day (with the year if not this one) */
export function formatWhen(when: UtcSeconds, now = new Date()): string {
	const d = new Date(when * 1000);
	if (d.toDateString() === now.toDateString()) return time.format(d);
	return (d.getFullYear() === now.getFullYear() ? dayInYear : day).format(d);
}

/** A note's first line(s) with text after its title line (`titled`: the first line is the title), for the list */
export function snippet(text: string, titled: boolean): string {
	const lines = text.split('\n', 12).map(plainLine).filter(Boolean);
	return (titled ? lines.slice(1) : lines).join(' ').slice(0, 200);
}

export function plural(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? '' : 's'}`;
}
