const DEFAULT_BASE_URL = "http://127.0.0.1:11434";
const DEFAULT_MODEL = "llama-3b-chat";
const DEFAULT_MAX_TOKENS = 512;
const DEFAULT_TEMPERATURE = 0.5;
const DEFAULT_TOP_P = 0.95;
const DEFAULT_REPETITION_PENALTY = 1.0;
const DEFAULT_PATH_PROMPT = "/v1/completions";
const DEFAULT_PATH_CHAT = "/v1/chat/completions";
const DEFAULT_MESSAGE_FORMAT = "prompt";

let hasLoggedConfig = false;

const envOr = (...keys: string[]): string | undefined => {
	for (const key of keys) {
		const value = process.env[key];
		if (value && value.trim()) return value.trim();
	}
	return undefined;
};

const serializeEndpoint = (
	base: string | undefined,
	path: string | undefined,
	defaultPath: string
) => {
	const cleanBase = (base ?? "").trim().replace(/\/+$/, "");
	const cleanPath = (path ?? defaultPath).trim().replace(/^\/+/, "/");
	const finalPath = cleanPath || defaultPath;

	if (cleanBase) {
		return `${cleanBase}${finalPath}`;
	}

	return `${DEFAULT_BASE_URL}${finalPath}`;
};

const parseNumberEnv = (envValue: string | undefined, fallback: number): number => {
	if (!envValue || !envValue.trim()) return fallback;
	const parsed = Number(envValue.trim());
	return Number.isFinite(parsed) ? parsed : fallback;
};

const parseStopSequences = (value: string | undefined): string[] | undefined => {
	if (!value) return undefined;
	const items = value
		.split("|")
		.map(part => part.trim())
		.filter(Boolean);
	return items.length ? items : undefined;
};

const asText = (value: unknown): string | undefined => {
	if (typeof value === "string") {
		return value.trim() ? value : undefined;
	}
	return undefined;
};

const pickFromArray = (candidate: unknown): string | undefined => {
	if (typeof candidate !== "object" || candidate === null) return undefined;
	const result = candidate as Record<string, unknown>;
	const message = result.message as Record<string, unknown> | undefined;
	const content = message?.content;
	const firstFromArray = Array.isArray(content) ? content[0] : content;
	return (
		asText(result.text) ??
		asText(result.content) ??
		asText(result.result) ??
		asText(result.output) ??
		asText(message?.text) ??
		asText(firstFromArray) ??
		asText((firstFromArray as Record<string, unknown>)?.text)
	);
};

const extractText = (payload: unknown): string | undefined => {
	if (!payload || typeof payload !== "object") return undefined;
	const data = payload as Record<string, unknown>;
	const direct =
		asText(data.text) ??
		asText(data.result) ??
		asText(data.output) ??
		asText(data.response) ??
		asText(data.completion) ??
		asText(data.completions) ??
		asText(data.message);
	if (direct) return direct;

	const arrays = [data.results, data.choices, data.completions, data.responses];
	for (const array of arrays) {
		if (!Array.isArray(array)) continue;
		for (const entry of array) {
			const candidate = pickFromArray(entry);
			if (candidate) return candidate;
		}
	}

	return undefined;
};

export async function callLLM(prompt: string): Promise<string> {
	const messageFormat = (
		envOr("LLM_MESSAGE_FORMAT", "LMSTUDIO_MESSAGE_FORMAT") ?? DEFAULT_MESSAGE_FORMAT
	).toLowerCase();
	const isChat = ["chat", "chat-completions", "chat_completions"].includes(messageFormat);

	const baseUrl = envOr("LLM_URL", "LLM_BASE_URL", "LMSTUDIO_URL");
	const path = envOr("LLM_PATH", "LMSTUDIO_PATH");
	const defaultPath = isChat ? DEFAULT_PATH_CHAT : DEFAULT_PATH_PROMPT;
	const endpoint = serializeEndpoint(baseUrl, path, defaultPath);
	const model = envOr("LLM_MODEL", "LMSTUDIO_MODEL") ?? DEFAULT_MODEL;
	const maxTokens = Math.max(
		1,
		parseNumberEnv(envOr("LLM_MAX_TOKENS", "LMSTUDIO_MAX_TOKENS"), DEFAULT_MAX_TOKENS)
	);
	const temperature = parseNumberEnv(envOr("LLM_TEMPERATURE", "LMSTUDIO_TEMPERATURE"), DEFAULT_TEMPERATURE);
	const topP = parseNumberEnv(envOr("LLM_TOP_P", "LMSTUDIO_TOP_P"), DEFAULT_TOP_P);
	const repetitionPenalty = parseNumberEnv(
		envOr("LLM_REPETITION_PENALTY", "LMSTUDIO_REPETITION_PENALTY"),
		DEFAULT_REPETITION_PENALTY
	);
	const stopSequences = parseStopSequences(
		envOr("LLM_STOP_SEQUENCES", "LMSTUDIO_STOP_SEQUENCES")
	);
	const apiKey = envOr("LLM_API_KEY", "LMSTUDIO_API_KEY");

	if (!hasLoggedConfig) {
		hasLoggedConfig = true;
		const stopCount = stopSequences?.length ?? 0;
		console.info(
			`[LLM] config format=${messageFormat} endpoint=${endpoint} model=${model} max_tokens=${maxTokens} ` +
				`temperature=${temperature} top_p=${topP} repetition_penalty=${repetitionPenalty} ` +
				`stop_sequences=${stopCount} auth=${apiKey ? "set" : "none"}`
		);
	}

	const payload: Record<string, unknown> = isChat
		? {
				model,
				messages: [{ role: "user", content: prompt }],
				max_tokens: maxTokens,
				temperature,
				top_p: topP,
				...(stopSequences ? { stop: stopSequences } : {}),
		  }
		: {
				model,
				prompt,
				max_tokens: maxTokens,
				temperature,
				top_p: topP,
				repetition_penalty: repetitionPenalty,
				...(stopSequences ? { stop_sequences: stopSequences } : {}),
		  };

	const start = Date.now();
	const headers: Record<string, string> = { "Content-Type": "application/json" };
	if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

	const response = await fetch(endpoint, {
		method: "POST",
		headers,
		body: JSON.stringify(payload),
	});
	const duration = Date.now() - start;

	if (!response.ok) {
		const message = await response.text();
		throw new Error(
			`[LLM] ${response.status} ${response.statusText} (${message.trim() || "no body"})`
		);
	}

	const body = await response.json();
	const text = extractText(body);
	if (!text) {
		throw new Error(`[LLM] no completion text returned (${JSON.stringify(body)})`);
	}

	// eslint-disable-next-line no-console
	console.debug(`[LLM] model=${model} duration=${duration}ms`);

	return text;
}
