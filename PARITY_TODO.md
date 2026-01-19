# PARITY_TODO

Goal: restore protocol parity between this repo and `.agents/Server/docs` (communication, proximity, movement, spatial navigation, slash commands) so the airlock/LLM flow matches the latest server expectations.

## Phase 1 — Protocol Wiring

- Emit `proximity_roster` on zone entry + significant proximity changes (3↔4 threshold, channel enter/exit, dangerState flip), throttle ≤ 1/sec.
- Ensure roster channels include both `sample` (only if count ≤ 3) and `entities` (always present with bearing/elevation/range).
- Add/update `communication` event handling to match `CommunicationReceived` shape and range rules.
- Implement `get_nearby` request/response (optional helper for clients/LLMs per `COMMUNICATION_SYSTEM.md`).

## Phase 2 — Airlock Behavior Parity

- Enforce no speech on empty channels; crowd mode prohibits name usage unless in `sample`.
- CFH allowed only when `dangerState=true`.
- Emote gating via `see`/`hear` channel counts.
- Respect `lastSpeaker` priority in small groups (2–3).

## Phase 3 — Slash Command Layer

- Add slash command parser + registry.
- Wire `command` input + `command_response` output.
- Implement minimum commands: `/move`, `/stop`, `/say`, `/shout`, `/emote`, `/cfh`, `/look`, `/proximity`, `/help`, `/ping`.
- Route LLM output to slash commands (or constrain the airlock to return slash commands).

## Phase 4 — Movement System Parity

- Support `heading`, `compass`, and `position` move methods.
- Provide text movement hints (`availableDirections`, `currentHeading`, `currentSpeed`) for text clients.
- Update movement to recompute proximity roster + comm ranges.

## Phase 5 — QA & Tooling

- Add a smoke test that validates proximity roster rules (empty, small group, crowd, danger).
- Add tests for movement method conversion and slash command parsing.
- Verify `proximity_roster` always includes spatial `entities` list.
