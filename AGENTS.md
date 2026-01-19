# The single point of orientation

Every agent task should begin by reviewing the documentation captured under `docs/` (server-side guides) and `.agents/Server/docs/` (deployment, airlock, and communication specifics).  These folders represent the living knowledge base for how the server, airlock, and protocol pieces are expected to behave.

- `README.md`: high-level overview that is useful for newcomers or as a quick refresher.
- `TODO.md`: concise list of outstanding work and priorities so you can align with the next logical steps.

When you need to understand how the system is supposed to work, consult the appropriate doc first before making changes.  If you discover gaps in the documentation, feel free to enhance the relevant file so future agents can get up to speed faster.

Parity work takes precedence: check `PARITY_TODO.md` before any other backlog and treat it as the top priority until parity is restored.

Agents should never edit docs in .agents/Server/docs.
