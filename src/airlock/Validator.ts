import { ProximityRoster } from "./ProximityRoster.js";
import { Action } from "./Actions.js";

export type DangerState = {
	danger: boolean;
	reason?: string; // e.g., "inCombat", "downed", "poisoned"
};

export function validateAndGate(action: Action, roster: ProximityRoster, danger: DangerState): Action {
	const sayCount = roster.channels.say.count;
	const shoutCount = roster.channels.shout.count;
	const emoteCount = roster.channels.emote.count;
	const seeCount = roster.channels.see.count;
	const hearCount = roster.channels.hear.count;
	const cfhCount = roster.channels.cfh.count;

	// Presence gating
	if (action.type === "SAY" && sayCount === 0) return { type: "NOOP" };
	if (action.type === "SHOUT" && shoutCount === 0) return { type: "NOOP" };
	if (action.type === "EMOTE" && emoteCount === 0) return { type: "NOOP" };
	if (action.type === "EMOTE" && seeCount + hearCount === 0) return { type: "NOOP" };

	// CFH is emergency channel, must be danger AND somebody can hear it
	if (action.type === "CFH") {
		if (!danger.danger) return { type: "NOOP" };
		if (cfhCount === 0) return { type: "NOOP" };
	}

	// Crowd-mode naming rule: if audience >= 4, discourage personal naming (optional)
	// (We don't "fix" it here, but you could strip names or enforce a style.)
	return action;
}
