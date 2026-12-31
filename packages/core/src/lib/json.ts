import { findNodeAtLocation, parseTree, type Node, type ParseError } from "jsonc-parser";
import type { ScannedFile } from "../types.js";
import { lineAt, lineText } from "./text.js";

export type JsonPath = (string | number)[];

/** Parsed JSON/JSONC file with helpers to map values back to line numbers. */
export interface JsonDoc {
  file: ScannedFile;
  root: Node;
  value: unknown;
}

/** Parse JSON with comments and trailing commas, like VS Code does. */
export function parseJsonc(file: ScannedFile): JsonDoc | undefined {
  if (file.content === undefined) return undefined;
  const errors: ParseError[] = [];
  const root = parseTree(file.content, errors, { allowTrailingComma: true, disallowComments: false });
  if (!root) return undefined;
  return { file, root, value: nodeValue(root) };
}

function nodeValue(node: Node): unknown {
  switch (node.type) {
    case "object": {
      // No prototype: a hostile "__proto__" key must stay an ordinary key.
      const out = Object.create(null) as Record<string, unknown>;
      for (const prop of node.children ?? []) {
        const [k, v] = prop.children ?? [];
        if (k && v) out[String(k.value)] = nodeValue(v);
      }
      return out;
    }
    case "array":
      return (node.children ?? []).map(nodeValue);
    default:
      return node.value;
  }
}

/** Line number and snippet for a JSON path like ["tasks", 0, "runOptions"]. */
export function locate(doc: JsonDoc, jsonPath: JsonPath): { line?: number; snippet?: string } {
  const node = findNodeAtLocation(doc.root, jsonPath);
  const content = doc.file.content ?? "";
  if (!node) return {};
  // Point at the property key when there is one, it reads better.
  const target = node.parent?.type === "property" ? node.parent : node;
  const line = lineAt(content, target.offset);
  return { line, snippet: lineText(content, line) };
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Turn a task / hook / dev container command value into one string. */
export function commandToString(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(commandToString).join(" ");
  if (isObject(v)) {
    // VS Code's quoted form: { "value": "...", "quoting": "strong" }
    if (typeof v["value"] === "string" && "quoting" in v) return v["value"];
    return Object.values(v).map(commandToString).join(" ; ");
  }
  return "";
}

/** Visit every object in a JSON value, with the path that leads to it. */
export function walkObjects(value: unknown, visit: (obj: Record<string, unknown>, path: JsonPath) => void, path: JsonPath = []): void {
  if (Array.isArray(value)) value.forEach((v, i) => walkObjects(v, visit, [...path, i]));
  else if (isObject(value)) {
    visit(value, path);
    for (const [k, v] of Object.entries(value)) walkObjects(v, visit, [...path, k]);
  }
}
