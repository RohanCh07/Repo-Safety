import { checkCommand, MAX_COMMAND_LENGTH } from "@repo-safety/core";
import { SourceError } from "@repo-safety/remote";
import type { FastifyInstance, RouteShorthandOptions } from "fastify";

/** Explain a terminal command before it is pasted. Nothing is stored or run. */
export function commandRoutes(app: FastifyInstance, limited: RouteShorthandOptions) {
  app.post<{ Body: { command?: unknown } | null }>("/api/commands/check", limited, async (req) => {
    const command = typeof req.body?.command === "string" ? req.body.command.trim() : "";
    if (!command) throw new SourceError('Send a JSON body like {"command": "curl https://... | sh"}.');
    if (command.length > MAX_COMMAND_LENGTH) throw new SourceError(`That command is longer than ${MAX_COMMAND_LENGTH} characters.`, 413);
    return checkCommand(command);
  });
}
