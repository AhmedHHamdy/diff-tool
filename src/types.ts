export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type DiffKind = "added" | "removed" | "changed" | "unchanged";

export interface DiffNode {
  key: string;
  path: string;
  kind: DiffKind;
  before?: JsonValue;
  after?: JsonValue;
  children?: DiffNode[];
}

export interface RequestConfig {
  url: string;
  method: string;
  token: string;
  headers: string;
  body: string;
}
