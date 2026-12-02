import type { Brand } from './brand';

/** A point in time as whole seconds since the Unix epoch, UTC */
export type UtcSeconds = Brand<number, 'UtcSeconds'>;

/** The years a timestamp may have (a wrong clock or a damaged file shouldn't go further) */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2200;

const MIN_TIME = Date.UTC(MIN_YEAR, 0, 1) / 1000;
const MAX_TIME = Date.UTC(MAX_YEAR, 11, 31, 23, 59, 59) / 1000;

const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;

function pad(n: number, width = 2): string {
	return String(n).padStart(width, '0');
}

/** Parses a timestamp as written in the file: "YYYY-MM-DDTHH:MM:SSZ" (UTC, whole seconds). */
export function parseTimestamp(text: string): UtcSeconds | null {
	const m = TIMESTAMP.exec(text);
	if (!m) return null;
	const [year, month, day, hour, minute, second] = m.slice(1).map(Number) as [number, number, number, number, number, number];
	if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null;
	const time = Date.UTC(year, month - 1, day, hour, minute, second);
	// (Date.UTC rolls 31.02. over into March: such a day isn't valid)
	if (new Date(time).getUTCDate() !== day) return null;
	const seconds = time / 1000;
	return isUtcSeconds(seconds) ? seconds : null;
}

/** Throws for a time the data can't hold (see `isUtcSeconds`) */
export function formatTimestamp(time: UtcSeconds): string {
	if (!isUtcSeconds(time)) throw new RangeError(`Invalid timestamp ${time}`);
	const d = new Date(time * 1000);
	return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`;
}

/** Whether a number is a timestamp the file can hold (whole seconds within the supported years) */
export function isUtcSeconds(value: number): value is UtcSeconds {
	return Number.isInteger(value) && value >= MIN_TIME && value <= MAX_TIME;
}

export function nowUtcSeconds(): UtcSeconds {
	return Math.floor(Date.now() / 1000) as UtcSeconds;
}
