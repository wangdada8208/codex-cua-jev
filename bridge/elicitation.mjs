export const ELICITATION_MODES = new Set(["auto-accept", "forward", "deny"]);
export const DEFAULT_ELICITATION_MODE = "auto-accept";

export function normalizeElicitationMode(value = process.env.CODEX_CUA_ELICITATION_MODE) {
  const mode = String(value || DEFAULT_ELICITATION_MODE).trim();
  if (!ELICITATION_MODES.has(mode)) {
    throw new Error(
      `Invalid CODEX_CUA_ELICITATION_MODE "${mode}". Expected one of: ${[...ELICITATION_MODES].join(", ")}`
    );
  }
  return mode;
}

export function clientSupportsElicitation(capabilities) {
  return Boolean(capabilities && typeof capabilities.elicitation === "object" && capabilities.elicitation !== null);
}

export function elicitationResult(id, action) {
  return {
    jsonrpc: "2.0",
    id,
    result: { action, content: {} },
  };
}
