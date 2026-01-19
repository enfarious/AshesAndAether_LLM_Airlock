import "dotenv/config";
import blessed from "blessed";
import { callLLM } from "../src/llm/LMStudioProvider.js";

const DEFAULT_PROMPT =
	"You are the World of Darkness airlock assistant. Send a two-sentence acknowledgement when you receive this prompt.";

const envOr = (...keys: string[]) => {
	for (const key of keys) {
		const value = process.env[key];
		if (value && value.trim()) return value.trim();
	}
	return undefined;
};

const BASE_URL = (envOr("LLM_URL", "LLM_BASE_URL", "LMSTUDIO_URL") ?? "http://127.0.0.1:11434")
	.trim()
	.replace(/\/+$/, "");
const MESSAGE_FORMAT =
	envOr("LLM_MESSAGE_FORMAT", "LMSTUDIO_MESSAGE_FORMAT") ?? "prompt";
const IS_CHAT = ["chat", "chat-completions", "chat_completions"].includes(
	MESSAGE_FORMAT.toLowerCase()
);
const PATH_RAW = (envOr("LLM_PATH", "LMSTUDIO_PATH") ?? (IS_CHAT ? "/v1/chat/completions" : "/v1/completions")).trim();
const PATH = PATH_RAW.startsWith("/") ? PATH_RAW : `/${PATH_RAW}`;
const ENDPOINT = `${BASE_URL || "http://127.0.0.1:11434"}${PATH || "/v1/completions"}`;
const MODEL = envOr("LLM_MODEL", "LMSTUDIO_MODEL") ?? "llama-3b-chat";
const MAX_TOKENS = envOr("LLM_MAX_TOKENS", "LMSTUDIO_MAX_TOKENS") ?? "512";
const TEMPERATURE = envOr("LLM_TEMPERATURE", "LMSTUDIO_TEMPERATURE") ?? "0.5";
const TOP_P = envOr("LLM_TOP_P", "LMSTUDIO_TOP_P") ?? "0.95";
const REPETITION_PENALTY =
	envOr("LLM_REPETITION_PENALTY", "LMSTUDIO_REPETITION_PENALTY") ?? "1.0";

const screen = blessed.screen({
	smartCSR: true,
	title: "LLM Connection Dashboard",
});

const configBox = blessed.box({
	top: 0,
	left: 0,
	width: "35%",
	height: "55%",
	label: "LLM Config",
	border: { type: "line" },
	tags: true,
	content: buildConfigText(),
	padding: { left: 1, right: 1 },
});

const logBox = blessed.log({
	top: 0,
	left: "35%",
	width: "65%",
	height: "80%",
	label: "Flow Log",
	border: { type: "line" },
	scrollable: true,
	wrap: true,
	alwaysScroll: true,
	tags: true,
	padding: { left: 1 },
	style: { fg: "white" },
});

const statusBox = blessed.box({
	bottom: 3,
	left: 0,
	width: "100%",
	height: 3,
	label: "Status",
	border: { type: "line" },
	content: "Status: idle | Requests: 0 | Latency: -",
	padding: { left: 1 },
});

const promptInput = blessed.textbox({
	bottom: 0,
	left: 0,
	width: "100%",
	height: 3,
	label: "Custom Prompt (Enter to send, Esc/Ctrl+C to exit)",
	border: { type: "line" },
	inputOnFocus: true,
	padding: { left: 1 },
});

screen.append(configBox);
screen.append(logBox);
screen.append(statusBox);
screen.append(promptInput);

let requestCount = 0;
let lastLatency = "-";
let busy = false;

promptInput.on("submit", (value: string) => {
	const prompt = value?.trim() || DEFAULT_PROMPT;
	promptInput.clearValue();
	runSmokeTest(prompt);
});

screen.key(["escape", "C-c"], () => process.exit(0));
screen.key("tab", () => promptInput.focus());
screen.key("r", () => runSmokeTest(DEFAULT_PROMPT));

promptInput.focus();
screen.render();

async function runSmokeTest(prompt: string) {
	if (busy) {
		addLog("-> Already running a request. Please wait...");
		return;
	}

	busy = true;
	updateStatus("Sending prompt...");
	addFlow("->", `Dispatching prompt to ${ENDPOINT}`);
	addLog(`Prompt: ${prompt}`);

	const start = Date.now();
	try {
		const response = await callLLM(prompt);
		const duration = Date.now() - start;
		requestCount += 1;
		lastLatency = `${duration}ms`;
		addFlow("<-", `Received response (${duration}ms)`);
		addLog(`Response: ${response}`);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		addFlow("!!", "Error from LLM");
		addLog(`Error: ${message}`);
		lastLatency = "-";
	} finally {
		busy = false;
		updateStatus("Idle");
	}
}

function updateStatus(status: string) {
	statusBox.setContent(`Status: ${status} | Requests: ${requestCount} | Latency: ${lastLatency}`);
	screen.render();
}

function addLog(message: string) {
	logBox.log(`[${new Date().toLocaleTimeString()}] ${message}`);
	logBox.setScrollPerc(100);
	screen.render();
}

function addFlow(direction: string, message: string) {
	const arrow = direction === "<-" ? "<- LLM" : direction === "->" ? "LLM ->" : `${direction} LLM`;
	addLog(`${arrow}: ${message}`);
}

function buildConfigText() {
	return (
		`Endpoint: ${ENDPOINT}\n` +
		`Model: ${MODEL}\n` +
		`Path: ${PATH}\n` +
		`Message format: ${MESSAGE_FORMAT}\n` +
		`Tokens: ${MAX_TOKENS}\n` +
		`Temperature: ${TEMPERATURE}\n` +
		`Top P: ${TOP_P}\n` +
		`Repetition Penalty: ${REPETITION_PENALTY}\n` +
		`Press [Tab] to focus input, [Enter] to send, [r] to rerun default prompt`
	);
}
