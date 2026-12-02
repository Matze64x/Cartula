/**
 * Three-way merge of a note's text, line by line (diff3): changes to different lines combine; where
 * both sides changed the same lines, `ours` is kept there and the caller keeps `theirs` as a copy.
 */
import { diff3Merge } from 'node-diff3';

export interface TextMerge {
	readonly text: string;
	/** Both sides changed the same lines differently: `text` has ours there */
	readonly conflict: boolean;
}

export function mergeText(base: string, ours: string, theirs: string): TextMerge {
	if (ours === theirs || base === theirs) return { text: ours, conflict: false };
	if (base === ours) return { text: theirs, conflict: false };
	const regions = diff3Merge(ours.split('\n'), base.split('\n'), theirs.split('\n'), { excludeFalseConflicts: true });
	let conflict = false;
	const lines: string[] = [];
	for (const region of regions) {
		if (region.ok) lines.push(...region.ok);
		else {
			conflict = true;
			lines.push(...region.conflict.a);
		}
	}
	return { text: lines.join('\n'), conflict };
}
