# World of Darkness MMO Airlock Server – Project Guide

## Purpose

This repository houses the **Airlock Server** that keeps the canonical world state for the World of Darkness MMO, validates and routes LLM-driven NPC/companion actions, and exposes a consistent Socket.io protocol for text/2D/3D/VR clients. It is designed to stay agnostic to the presentation layer while enforcing safety through proximity-aware airlock checks before any LLM output is forwarded.

## Repository layout

- `src/`: TypeScript source for the network layer, world manager, validators, and LLM integration (`Airlock` logic, proximity policy, socket handlers).
- `.env.example` / `.env`: runtime configuration (mock data defaults so the server can run without a backing database).
- `.agents/Server/docs/`: living reference for client/server protocol, movement, communication, and readiness guidance; review these before making protocol-impacting changes.
- `docs/`: this folder, intended for a portable introduction that travels with forks and helps newcomers rehydrate the project quickly.

## Running locally

1. Install dependencies: `npm install`.
2. Copy `.env.example` to `.env`, leave defaults for a mock-enabled start.
3. Start development server: `npm run dev` (Socket.io & HTTP listen on `localhost:3100`).
4. In another shell run `node .agents/Server/test-client.js` to exercise the handshake/auth/world-entry flow against the running server.
5. Watch the server console for handshake/auth logs and the client console for world state output; the test client cleanly pings and disconnects after confirming the mock world data.

## LLM backend (provider-agnostic)

- The repo ships with an HTTP client at `src/llm/LMStudioProvider.ts` that honors provider-agnostic `LLM_*` settings.
- Set `LLM_URL` (scheme/host/port), `LLM_PATH`, and `LLM_MESSAGE_FORMAT` (`prompt` or `chat`) to point at LMStudio, OpenAI-compatible endpoints, or other adapters without code changes.
- Tune `LLM_MODEL`, `LLM_MAX_TOKENS`, `LLM_TEMPERATURE`, `LLM_TOP_P`, `LLM_REPETITION_PENALTY`, and `LLM_STOP_SEQUENCES` before starting the server so the airlock can evaluate real LLM output.
- Legacy `LMSTUDIO_*` env vars are still accepted for backwards compatibility.

## Customizing & forking

- Add or swap out the LLM provider in `src/llm/` (e.g., hook Claude/OpenAI via `LLMProvider` implementations) and drive it through `.airlock` prompts/validators.
- Expand `.agents/Server/docs/` with your own notes only if you operate inside `.agents/Server`. Treat those files as read-only from outside to avoid conflicting with the shared knowledge base.
- Preserve the `type: "module"` TypeScript build (see `tsconfig.json`) so runtime imports in `src/` and `test-client.js` resolve cleanly with `.js` extensions.
- When forking, keep the quick-start and protocol notes in sync or mirror them here so contributors can reboot the system without needing the hidden docs.

## Next references

- `README.md` – high-level orientation and quick-start reminders.
- `.agents/Server/docs/PROTOCOL.md` – definitive handshake/auth/world-entry definitions.
- `.agents/Server/docs/QUICKSTART.md` - step-by-step instructions that this repo's own clients follow.
