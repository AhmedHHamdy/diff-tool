import type { DiffNode, JsonValue } from "./types";

const isObject = (value: JsonValue | undefined): value is Record<string, JsonValue> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const safeJsonParse = (value: string): JsonValue => {
  return JSON.parse(value) as JsonValue;
};

const valueKind = (value: JsonValue | undefined) => {
  if (Array.isArray(value)) {
    return "array";
  }

  if (isObject(value)) {
    return "object";
  }

  return "primitive";
};

export const diffJson = (
  before: JsonValue | undefined,
  after: JsonValue | undefined,
  key = "root",
  path = "root",
): DiffNode => {
  if (before === undefined) {
    return { key, path, kind: "added", after };
  }

  if (after === undefined) {
    return { key, path, kind: "removed", before };
  }

  const beforeKind = valueKind(before);
  const afterKind = valueKind(after);

  if (beforeKind !== afterKind) {
    return { key, path, kind: "changed", before, after };
  }

  if (beforeKind === "object" && isObject(before) && isObject(after)) {
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
    const children = keys.map((childKey) =>
      diffJson(before[childKey], after[childKey], childKey, `${path}.${childKey}`),
    );
    const changedChildren = children.filter((child) => child.kind !== "unchanged");

    if (changedChildren.length === 0) {
      return { key, path, kind: "unchanged", before, after, children };
    }

    return { key, path, kind: "changed", before, after, children };
  }

  if (beforeKind === "array" && Array.isArray(before) && Array.isArray(after)) {
    const maxLength = Math.max(before.length, after.length);
    const children = Array.from({ length: maxLength }, (_, index) =>
      diffJson(before[index], after[index], `[${index}]`, `${path}[${index}]`),
    );
    const changedChildren = children.filter((child) => child.kind !== "unchanged");

    if (changedChildren.length === 0) {
      return { key, path, kind: "unchanged", before, after, children };
    }

    return { key, path, kind: "changed", before, after, children };
  }

  if (Object.is(before, after)) {
    return { key, path, kind: "unchanged", before, after };
  }

  return { key, path, kind: "changed", before, after };
};

const indent = (depth: number) => "  ".repeat(depth);

const inferType = (value: JsonValue, depth: number): string => {
  if (value === null) {
    return "null";
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "unknown[]";
    }

    const itemTypes = Array.from(new Set(value.map((item) => inferType(item, depth + 1))));
    return itemTypes.length === 1 ? `${itemTypes[0]}[]` : `(${itemTypes.join(" | ")})[]`;
  }

  if (isObject(value)) {
    const entries = Object.entries(value);

    if (entries.length === 0) {
      return "Record<string, unknown>";
    }

    const lines = entries.map(([key, item]) => {
      const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
      return `${indent(depth + 1)}${safeKey}: ${inferType(item, depth + 1)};`;
    });

    return `{\n${lines.join("\n")}\n${indent(depth)}}`;
  }

  return typeof value;
};

export const generateTypescriptType = (value: JsonValue, rootName: string) => {
  const stripped = rootName.trim().replace(/[^A-Za-z0-9_$]/g, "");
  const cleanedName =
    stripped && /^[A-Za-z_$]/.test(stripped) ? stripped : `ApiResponse${stripped}`;
  return `export type ${cleanedName} = ${inferType(value, 0)};`;
};

export const prettyJson = (value: JsonValue | undefined) =>
  value === undefined ? "" : JSON.stringify(value, null, 2);
