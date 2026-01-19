# Airlock Client Notes

This document describes the current airlock client behavior and how to run it locally.

## What the airlock does

The airlock is a Socket.io client that connects to the main server, authenticates as an airlock session, inhabits an NPC, and funnels LLM output through validation gates before emitting movement or chat actions.

High-level flow:

1. Connect to the server and send `handshake`.
2. Authenticate with `auth` using `method: "airlock"`.
3. Request an NPC with `inhabit_request`.
4. Listen for `world_entry`, `proximity_roster`, and `proximity_roster_delta` updates.
5. Build an LLM prompt from world + roster context, parse actions, validate, and emit `move` or `inhabit_chat`.

## Reconnect behavior

The airlock keeps trying to reconnect on disconnect or connection errors. The retry delay increases every 3 attempts with stepwise exponential backoff:

- Base delay: 5 seconds
- Attempts 1-3: 5s
- Attempts 4-6: 10s
- Attempts 7-9: 20s
- Continues doubling until capped at 300s

The counter resets after a successful connect.

## Running locally

Build + run (production):

```powershell
.\startup.ps1
```

Dev mode with auto-restart:

```powershell
.\startup.dev.ps1
```

Both scripts loop on exit and apply the same stepwise backoff to avoid tight restart loops.

## Important files

- `src/index.ts`: airlock client runtime
- `src/airlock/*`: roster handling, validation, perception prompt composition
- `startup.ps1`: build + start with auto-restart
- `startup.dev.ps1`: dev watcher with auto-restart
