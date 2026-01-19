# World of Darkness MMO Airlock Server

This repo hosts the airlock-aware, LLM-first server that drives the World of Darkness multiplayer experience.  It is a modular monolith written with Node.js + TypeScript that keeps the canonical world state on the server, exposes a consistent protocol for text/2D/3D/VR clients, and layers social/LLM safety into every proximity interaction.

## What you’ll find inside

- `src/`: the TypeScript server code (network layer, world manager, entity systems, combat, AI, and database integration) described in `ARCHITECTURE.md`.
- `.env.example` / `.env`: runtime configuration; the server ships with mock data so you can run it without a configured database.
- `test-client.js` (per `QUICKSTART.md`, not currently checked in): reference implementation you can add locally to exercise the handshake, auth, character creation, world-entry, and mock state flow.
- `.agents/Server/docs/*`: living documentation on the protocol, communication system, safety rules, movement, and readiness checks. Treat these as your first stop before making changes.

## Quick start

1. Make sure dependencies are installed: `npm install`.
2. Copy `.env.example` to `.env` and adjust values if necessary (the defaults use mock data and guest auth).
3. Start the server with `npm run dev`. It listens on `localhost:3100` for both HTTP and Socket.io.
4. In a separate terminal run `node test-client.js` (if you have this script locally) to exercise the handshake, guest auth, character creation, and mock world entry flow described in `QUICKSTART.md`. Otherwise, manually follow the steps listed in that guide.
5. Monitor the console output; you should see the server announce initialization of zones, log handshake/auth events, and begin the simulation loop.

## LLM provider

- The server reads provider-agnostic LLM settings so you can point at LMStudio, OpenAI-compatible endpoints, Claude gateways, or any custom adapter without renaming files.
- Core connection settings live in env vars:
  - `LLM_URL` (scheme/host/port only), `LLM_PATH` (endpoint path), and `LLM_MESSAGE_FORMAT` (`prompt` or `chat`).
  - `LLM_MODEL`, `LLM_MAX_TOKENS`, `LLM_TEMPERATURE`, `LLM_TOP_P`, `LLM_REPETITION_PENALTY`, and `LLM_STOP_SEQUENCES` (pipe-separated, optional).
  - `LLM_API_KEY` is optional and is sent as a bearer token when set.
- Defaults are aligned to the prompt-style `/v1/completions` route; for chat models set `LLM_MESSAGE_FORMAT=chat` and use `/v1/chat/completions`, or override `LLM_PATH` to whatever your provider expects.
- The current provider lives in `src/llm/LMStudioProvider.ts` but honors the `LLM_*` settings above (with `LMSTUDIO_*` accepted for legacy setups).
- To prove the server can reach your LLM independently, run `npx tsx scripts/lmstudio-smoke.ts [optional prompt]`; it reuses the provider settings and reports whether a completion is returned.
- For a playful interactive view, run `npx tsx scripts/lmstudio-dashboard.ts`. It opens a little terminal dashboard that shows the current endpoint/model, streams request/response flows, and lets you send custom prompts (`Enter`) or rerun the default prompt (`r`) while seeing a live log of traffic.

## Client protocol highlights

- WebSocket transport via Socket.io (`ws://localhost:3100/socket.io/`); the server assigns a session ID and treats every client as a thin presentation layer.
- Clients send a `handshake` message that supplies `protocolVersion`, `clientType` (text, 2d, 3d, vr), and `capabilities`. The server replies with `handshake_ack` and compatibility status before any auth traffic.
- Authentication supports `guest`, `credentials`, and `token` flows. After auth success, the client either creates a character or selects an existing one and receives a `world_entry` payload that contains the character, zone, nearby entities, exits, and perception data.
- All message shapes, type-safe definitions, and supported events are catalogued in `PROTOCOL.md` and mirrored in `src/network/protocol/types.ts`.

## Airlock & proximity safety

The “airlock” is a safety layer that the server applies before sending anything to the LLMs that drive NPCs and companions (`PROXIMITY_AND_PERCEPTION.md` covers the full behavior). Key points:

1. **Pre-LLM checks** gate speech and actions: `canSpeak` ensures a channel has listeners, `getSocialMode` determines `silent`, `personal`, `small_group`, or `crowd`, and `canUseCFH` (call for help) is tied to danger state.
2. **Action validation** rejects chat output that violates proximity rules, forbids name-calling in crowd mode if no sampling, and keeps CFH limited to emergencies.
3. **Social context prompts** change per mode so the airlock can inject instructions like “you are alone, use emotes instead of speaking” or “you are in a personal conversation—use their name naturally”.
4. **LLM output verification** runs before the server forwards it, ensuring the output maps to allowed channels and states; violations return explanatory reasons such as “Nobody in range for say”.

## Recommended next reads

- `ARCHITECTURE.md` – system modules, design principles, and how the world, combat, pathfinding, and AI layers are structured.
- `COMMUNICATION_SYSTEM.md` – voice/text/routing expectations.
- `SERVER_READY.md` – checklist for deployments and what the server needs before it’s considered production ready.
- `TODO.md` – the freshest backlog so you can pick up aligned work immediately.

If you notice gaps in these docs, update the relevant file before proceeding so future agents stay well-oriented.
