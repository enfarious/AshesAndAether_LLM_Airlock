export type Action =
	| { type: "SAY"; text: string }
	| { type: "SHOUT"; text: string }
	| { type: "EMOTE"; text: string }
	| { type: "MOVE"; direction: string }
	| { type: "CFH"; text: string }
	| { type: "NOOP" };

const ACTION_VERBS = ["SAY", "SHOUT", "EMOTE", "MOVE", "CFH", "NOOP"] as const;

const parseLine = (line: string): Action => {
	const s = (line ?? "").trim();
	if (!s || s.toUpperCase() === "NOOP") return { type: "NOOP" };

	const match = s.match(/^([A-Z_]+)\s*[:\s]\s*(.*)$/);
	if (!match) return { type: "NOOP" };

	const verb = match[1]?.toUpperCase();
	if (!verb || !ACTION_VERBS.includes(verb as typeof ACTION_VERBS[number])) {
		return { type: "NOOP" };
	}

	const rest = (match[2] ?? "").trim();
	const quoted = rest.match(/^"(.*)"$/);
	const text = (quoted?.[1] ?? rest).trim();

	switch (verb) {
		case "SAY":
			return { type: "SAY", text };
		case "SHOUT":
			return { type: "SHOUT", text };
		case "EMOTE":
			return { type: "EMOTE", text };
		case "MOVE":
			return { type: "MOVE", direction: text };
		case "CFH":
			return { type: "CFH", text };
		case "NOOP":
			return { type: "NOOP" };
		default:
			return { type: "NOOP" };
	}
};

const splitComposite = (line: string): string[] => {
	const trimmed = line.trim();
	if (!trimmed) return [];
	const hits = trimmed.match(/(?:^|\s)(SAY|SHOUT|EMOTE|MOVE|CFH|NOOP)\s*:/g);
	if (!hits || hits.length <= 1) return [trimmed];
	return trimmed
		.split(/(?=(?:^|\s)(?:SAY|SHOUT|EMOTE|MOVE|CFH|NOOP)\s*:)/)
		.map(part => part.trim())
		.filter(Boolean);
};

export function parseActions(raw: string): Action[] {
	const text = (raw ?? "").trim();
	if (!text) return [{ type: "NOOP" }];

	const lines = text.split(/\r?\n/).flatMap(splitComposite);
	const actions = lines.map(parseLine).filter(action => action.type !== "NOOP");

	return actions.length ? actions : [{ type: "NOOP" }];
}
