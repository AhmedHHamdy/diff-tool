import { FormEvent, useEffect, useMemo, useState } from "react";
import { Braces, Check, ChevronDown, Copy, FileCode2, GitCompareArrows, Sparkles } from "lucide-react";
import type { DiffNode, JsonValue, RequestConfig } from "./types";
import { diffJson, generateTypescriptType, prettyJson, safeJsonParse } from "./utils";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/ui/card";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { Switch } from "./components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { Textarea } from "./components/ui/textarea";

const exampleLeft = `{
  "id": 1,
  "name": "Alice",
  "roles": ["admin"],
  "profile": {
    "email": "alice@example.com"
  }
}`;

const exampleRight = `{
  "id": 1,
  "name": "Alice Smith",
  "roles": ["admin", "editor"],
  "profile": {
    "email": "alice@example.com",
    "active": true
  }
}`;

const initialRequest: RequestConfig = {
  url: "",
  method: "GET",
  token: "",
  headers: "{\n  \"Accept\": \"application/json\"\n}",
  body: "",
};

const STORAGE_KEYS = {
  leftRequest: "api-diff-tool:left-request",
  rightRequest: "api-diff-tool:right-request",
  compareMode: "api-diff-tool:compare-mode",
  singleSide: "api-diff-tool:single-side",
  leftPayloadOpen: "api-diff-tool:left-payload-open",
  rightPayloadOpen: "api-diff-tool:right-payload-open",
};

const loadStoredJson = <T,>(key: string, fallback: T): T => {
  if (typeof window === "undefined") {
    return fallback;
  }

  const raw = window.localStorage.getItem(key);
  if (!raw) {
    return fallback;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const renderHighlightedCode = (source: string, mode: "json" | "ts") => {
  const escaped = escapeHtml(source);

  const highlighted = escaped
    .replace(
      /("(?:\\.|[^"\\])*")(\s*:)?/g,
      (_match: string, quoted: string, colon?: string) =>
        colon
          ? `<span class="token token-key">${quoted}</span>${colon}`
          : `<span class="token token-string">${quoted}</span>`,
    )
    .replace(/\b(true|false|null)\b/g, '<span class="token token-boolean">$1</span>')
    .replace(/(^|[^\w])(-?\d+(?:\.\d+)?)(?=[^\w]|$)/g, '$1<span class="token token-number">$2</span>');

  if (mode === "ts") {
    return highlighted.replace(
      /\b(export|type|string|number|boolean|unknown|null|Record)\b/g,
      '<span class="token token-keyword">$1</span>',
    );
  }

  return highlighted;
};

const kindLabel: Record<DiffNode["kind"], string> = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
  unchanged: "Unchanged",
};

const kindVariant: Record<DiffNode["kind"], "added" | "removed" | "changed" | "unchanged"> = {
  added: "added",
  removed: "removed",
  changed: "changed",
  unchanged: "unchanged",
};

const countKinds = (node: DiffNode) => {
  const totals = { added: 0, removed: 0, changed: 0 };

  const visit = (current: DiffNode) => {
    if (current.kind === "added") totals.added += 1;
    if (current.kind === "removed") totals.removed += 1;
    if (current.kind === "changed" && current.path !== "root") totals.changed += 1;
    current.children?.forEach(visit);
  };

  visit(node);
  return totals;
};

const parseHeaders = (headersText: string) => {
  if (!headersText.trim()) {
    return {} as Record<string, string>;
  }

  const parsed = safeJsonParse(headersText);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Headers must be a JSON object.");
  }

  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, String(value)])) as Record<
    string,
    string
  >;
};

const fetchJson = async (config: RequestConfig): Promise<JsonValue> => {
  if (!config.url.trim()) {
    throw new Error("URL is required.");
  }

  const headers = parseHeaders(config.headers);

  if (config.token.trim()) {
    headers.Authorization = `Bearer ${config.token.trim()}`;
  }

  if (config.body.trim() && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(config.url, {
    method: config.method,
    headers,
    body: config.method === "GET" || config.method === "HEAD" ? undefined : config.body || undefined,
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Request failed with ${response.status}: ${text || response.statusText}`);
  }

  try {
    return safeJsonParse(text);
  } catch {
    throw new Error("Response is not valid JSON.");
  }
};

function DiffTree({ node }: { node: DiffNode }) {
  const [open, setOpen] = useState(node.path === "root");
  const hasChildren = Boolean(node.children?.length);
  const changedChildren = node.children?.filter((child) => child.kind !== "unchanged") ?? [];

  return (
    <div className="border-l border-white/8 pl-4">
      <button
        type="button"
        className="flex w-full items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-3 text-left transition hover:bg-white/[0.05]"
        onClick={() => hasChildren && setOpen((current) => !current)}
      >
        <span className="w-4 text-center text-sky-300">{hasChildren ? (open ? "-" : "+") : "."}</span>
        <span className="flex-1 font-mono text-sm text-slate-100">{node.path}</span>
        <Badge variant={kindVariant[node.kind]}>{kindLabel[node.kind]}</Badge>
      </button>

      {!hasChildren && node.kind !== "unchanged" && (
        <div className="mt-3 ml-7 grid gap-3 lg:grid-cols-2">
          {node.before !== undefined && (
            <pre className="overflow-auto rounded-2xl border border-red-400/20 bg-red-950/30 p-4 font-mono text-sm leading-7 text-red-100">
              {prettyJson(node.before)}
            </pre>
          )}
          {node.after !== undefined && (
            <pre className="overflow-auto rounded-2xl border border-emerald-400/20 bg-emerald-950/30 p-4 font-mono text-sm leading-7 text-emerald-100">
              {prettyJson(node.after)}
            </pre>
          )}
        </div>
      )}

      {hasChildren && open && (
        <div className="mt-3 ml-4 space-y-3">
          {changedChildren.length > 0 ? (
            changedChildren.map((child) => <DiffTree key={child.path} node={child} />)
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-muted-foreground">
              No changes in this branch.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RequestEditor({
  title,
  eyebrow,
  input,
  error,
  request,
  loading,
  payloadOpen,
  onPayloadToggle,
  onRequestChange,
  onSubmit,
}: {
  title: string;
  eyebrow: string;
  input: string;
  error: string;
  request: RequestConfig;
  loading: boolean;
  payloadOpen: boolean;
  onPayloadToggle: () => void;
  onRequestChange: (field: keyof RequestConfig, value: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <Card className="h-full">
      <CardHeader className="gap-1 p-4">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="text-xl">{title}</CardTitle>
            <CardDescription>Load from an endpoint or paste raw JSON.</CardDescription>
          </div>
          {error ? <Badge variant="removed">{error}</Badge> : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-0">
        <form className="grid gap-3 lg:grid-cols-6" onSubmit={onSubmit}>
          <div className="space-y-1.5 lg:col-span-3">
            <Label htmlFor={`${title}-url`}>Endpoint</Label>
            <Input
              id={`${title}-url`}
              value={request.url}
              onChange={(event) => onRequestChange("url", event.target.value)}
              placeholder="https://api.example.com/users/1"
            />
          </div>
          <div className="space-y-1.5 lg:col-span-1">
            <Label>Method</Label>
            <Select value={request.method} onValueChange={(value) => onRequestChange("method", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Select method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="GET">GET</SelectItem>
                <SelectItem value="POST">POST</SelectItem>
                <SelectItem value="PUT">PUT</SelectItem>
                <SelectItem value="PATCH">PATCH</SelectItem>
                <SelectItem value="DELETE">DELETE</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor={`${title}-token`}>Bearer token</Label>
            <Input
              id={`${title}-token`}
              value={request.token}
              onChange={(event) => onRequestChange("token", event.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="space-y-1.5 lg:col-span-3">
            <Label htmlFor={`${title}-headers`}>Headers</Label>
            <Textarea
              id={`${title}-headers`}
              className="min-h-[110px]"
              value={request.headers}
              onChange={(event) => onRequestChange("headers", event.target.value)}
              placeholder="Headers JSON"
            />
          </div>
          <div className="space-y-1.5 lg:col-span-3">
            <Label htmlFor={`${title}-body`}>Request body</Label>
            <Textarea
              id={`${title}-body`}
              className="min-h-[110px]"
              value={request.body}
              onChange={(event) => onRequestChange("body", event.target.value)}
              placeholder="Request body"
            />
          </div>
          <div className="lg:col-span-6">
            <Button className="h-11 w-full rounded-xl text-sm tracking-[0.16em] uppercase" type="submit" disabled={loading}>
              {loading ? "Loading..." : `Load ${title.slice(-1)}`}
            </Button>
          </div>
        </form>

        <div className="rounded-xl border border-white/8 bg-white/[0.02]">
          <button
            type="button"
            className="flex w-full items-center justify-between px-3 py-2.5 text-left"
            onClick={onPayloadToggle}
          >
            <div>
              <Label className="cursor-pointer">JSON payload</Label>
              <p className="mt-1 text-xs text-muted-foreground">{payloadOpen ? "Visible" : "Hidden"}</p>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-muted-foreground transition-transform ${payloadOpen ? "rotate-180" : ""}`}
            />
          </button>
          {payloadOpen ? (
            <div className="px-3 pb-3">
              <div className="overflow-hidden rounded-xl border border-white/8 bg-[#08101d]">
                <div className="border-b border-white/8 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  JSON Preview
                </div>
                <pre
                  className="overflow-auto p-4 text-sm leading-7 text-slate-100 font-['SFMono-Regular','Cascadia_Code','Noto_Sans_Arabic',monospace]"
                  dangerouslySetInnerHTML={{ __html: renderHighlightedCode(input || "{}", "json") }}
                />
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function App() {
  const [leftInput, setLeftInput] = useState(exampleLeft);
  const [rightInput, setRightInput] = useState(exampleRight);
  const [fetchError, setFetchError] = useState("");
  const [leftRequest, setLeftRequest] = useState<RequestConfig>(() => loadStoredJson(STORAGE_KEYS.leftRequest, initialRequest));
  const [rightRequest, setRightRequest] = useState<RequestConfig>(() => loadStoredJson(STORAGE_KEYS.rightRequest, initialRequest));
  const [loadingSide, setLoadingSide] = useState<"left" | "right" | null>(null);
  const [typeName, setTypeName] = useState("ApiResponse");
  const [compareMode, setCompareMode] = useState(() => loadStoredJson(STORAGE_KEYS.compareMode, true));
  const [singleSide, setSingleSide] = useState<"left" | "right">(() => loadStoredJson(STORAGE_KEYS.singleSide, "right"));
  const [typeSource, setTypeSource] = useState<"left" | "right">("right");
  const [leftPayloadOpen, setLeftPayloadOpen] = useState(() => loadStoredJson(STORAGE_KEYS.leftPayloadOpen, false));
  const [rightPayloadOpen, setRightPayloadOpen] = useState(() => loadStoredJson(STORAGE_KEYS.rightPayloadOpen, false));
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.leftRequest, JSON.stringify(leftRequest));
  }, [leftRequest]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.rightRequest, JSON.stringify(rightRequest));
  }, [rightRequest]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.compareMode, JSON.stringify(compareMode));
  }, [compareMode]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.singleSide, JSON.stringify(singleSide));
  }, [singleSide]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.leftPayloadOpen, JSON.stringify(leftPayloadOpen));
  }, [leftPayloadOpen]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.rightPayloadOpen, JSON.stringify(rightPayloadOpen));
  }, [rightPayloadOpen]);

  const parsedLeft = useMemo(() => {
    try {
      return { value: safeJsonParse(leftInput), error: "" };
    } catch {
      return { value: undefined, error: "Left JSON is invalid." };
    }
  }, [leftInput]);

  const parsedRight = useMemo(() => {
    try {
      return { value: safeJsonParse(rightInput), error: "" };
    } catch {
      return { value: undefined, error: "Right JSON is invalid." };
    }
  }, [rightInput]);

  const diff = useMemo(
    () =>
      parsedLeft.value !== undefined && parsedRight.value !== undefined
        ? diffJson(parsedLeft.value, parsedRight.value)
        : null,
    [parsedLeft.value, parsedRight.value],
  );

  const diffCounts = useMemo(
    () => (diff ? countKinds(diff) : { added: 0, removed: 0, changed: 0 }),
    [diff],
  );

  const generatedType = useMemo(() => {
    const sourceValue = typeSource === "left" ? parsedLeft.value : parsedRight.value;
    if (sourceValue === undefined) {
      return "";
    }

    return generateTypescriptType(sourceValue, typeName);
  }, [parsedLeft.value, parsedRight.value, typeName, typeSource]);

  const onRequestChange = (side: "left" | "right", field: keyof RequestConfig, value: string) => {
    const setter = side === "left" ? setLeftRequest : setRightRequest;
    setter((current) => ({ ...current, [field]: value }));
  };

  const loadSide = async (side: "left" | "right", event: FormEvent) => {
    event.preventDefault();
    setFetchError("");
    setLoadingSide(side);

    try {
      const result = await fetchJson(side === "left" ? leftRequest : rightRequest);
      const formatted = JSON.stringify(result, null, 2);

      if (side === "left") {
        setLeftInput(formatted);
      } else {
        setRightInput(formatted);
      }

      setTypeSource(side);
      if (!compareMode) {
        setSingleSide(side);
      }
    } catch (error) {
      setFetchError(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setLoadingSide(null);
    }
  };

  const metrics = [
    { label: "Added keys", value: diffCounts.added },
    { label: "Removed keys", value: diffCounts.removed },
    { label: "Changed keys", value: diffCounts.changed },
  ];

  const handleCopyType = async () => {
    if (!generatedType) {
      return;
    }

    try {
      await navigator.clipboard.writeText(generatedType);
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 1600);
    } catch {
      setCopyState("error");
      window.setTimeout(() => setCopyState("idle"), 1600);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-4 md:px-5 md:py-5">
      <section className="hero-glow grid gap-4 p-4 md:p-5">
        <div className="relative z-10 grid gap-4 xl:grid-cols-[1.2fr_0.8fr] xl:items-start">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/15 bg-sky-400/8 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-200">
            <Sparkles className="h-3.5 w-3.5" />
            API Diff Workbench
            </div>

            <div className="space-y-2">
              <h1 className="max-w-[16ch] font-serif text-2xl font-semibold tracking-[-0.03em] text-white md:text-3xl">
                Compare responses cleanly.
              </h1>
              <p className="max-w-xl text-sm leading-6 text-slate-300">
                Persisted requests, optional diffing, generated types, and a lighter layout that stays out of the way.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Layout</p>
                <div className="mt-2 flex items-center gap-3">
                  <span className="text-sm text-slate-300">Single</span>
                  <Switch checked={compareMode} onCheckedChange={setCompareMode} aria-label="Toggle compare mode" />
                  <span className="text-sm text-slate-100">Compare</span>
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Type source</p>
                <p className="mt-2 text-sm text-slate-300">
                  {typeSource === "left" ? "Using Response A" : "Using Response B"}
                </p>
              </div>
            </div>
          </div>

          <div className="relative z-10 grid gap-3 sm:grid-cols-3">
            {metrics.map((item) => (
              <div key={item.label} className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">{item.label}</p>
                <div className="mt-1 text-2xl font-semibold text-white">{item.value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {compareMode ? (
        <section className="mt-4 grid gap-4 xl:grid-cols-2">
          <RequestEditor
            title="Response A"
            eyebrow="Baseline"
            input={leftInput}
            error={parsedLeft.error}
            request={leftRequest}
            loading={loadingSide === "left"}
            payloadOpen={leftPayloadOpen}
            onPayloadToggle={() => setLeftPayloadOpen((current) => !current)}
            onRequestChange={(field, value) => onRequestChange("left", field, value)}
            onSubmit={(event) => loadSide("left", event)}
          />
          <RequestEditor
            title="Response B"
            eyebrow="Candidate"
            input={rightInput}
            error={parsedRight.error}
            request={rightRequest}
            loading={loadingSide === "right"}
            payloadOpen={rightPayloadOpen}
            onPayloadToggle={() => setRightPayloadOpen((current) => !current)}
            onRequestChange={(field, value) => onRequestChange("right", field, value)}
            onSubmit={(event) => loadSide("right", event)}
          />
        </section>
      ) : (
        <section className="mt-4">
          <Tabs value={singleSide} onValueChange={(value) => setSingleSide(value as "left" | "right")}>
            <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Focused editor</p>
                <h2 className="mt-1 font-serif text-xl font-semibold text-white">Single response mode</h2>
              </div>
              <TabsList>
                <TabsTrigger value="left">Response A</TabsTrigger>
                <TabsTrigger value="right">Response B</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="left">
              <RequestEditor
                title="Response A"
                eyebrow="Baseline"
                input={leftInput}
                error={parsedLeft.error}
                request={leftRequest}
                loading={loadingSide === "left"}
                payloadOpen={leftPayloadOpen}
                onPayloadToggle={() => setLeftPayloadOpen((current) => !current)}
                onRequestChange={(field, value) => onRequestChange("left", field, value)}
                onSubmit={(event) => loadSide("left", event)}
              />
            </TabsContent>
            <TabsContent value="right">
              <RequestEditor
                title="Response B"
                eyebrow="Candidate"
                input={rightInput}
                error={parsedRight.error}
                request={rightRequest}
                loading={loadingSide === "right"}
                payloadOpen={rightPayloadOpen}
                onPayloadToggle={() => setRightPayloadOpen((current) => !current)}
                onRequestChange={(field, value) => onRequestChange("right", field, value)}
                onSubmit={(event) => loadSide("right", event)}
              />
            </TabsContent>
          </Tabs>
        </section>
      )}

      {compareMode ? (
        <section className="mt-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-primary">
                    <GitCompareArrows className="h-4 w-4" />
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em]">Diff tree</p>
                  </div>
                  <CardTitle className="text-xl">Structural change report</CardTitle>
                  <CardDescription>Added, removed, and changed keys across the full JSON tree.</CardDescription>
                </div>
                {fetchError ? <Badge variant="removed">{fetchError}</Badge> : null}
              </div>
            </CardHeader>
            <CardContent>
              {diff ? (
                <DiffTree node={diff} />
              ) : (
                <div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-sm text-muted-foreground">
                  Enter valid JSON on both sides to see the diff.
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      ) : null}

        <section className="mt-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-primary">
                    <FileCode2 className="h-4 w-4" />
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em]">Generated output</p>
                  </div>
                  <CardTitle className="text-xl">TypeScript type</CardTitle>
                  <CardDescription>Generate a type from either response and keep it synced with the latest API load.</CardDescription>
                </div>
                <div className="flex flex-col gap-3 xl:min-w-[520px]">
                  <Tabs value={typeSource} onValueChange={(value) => setTypeSource(value as "left" | "right")}>
                    <TabsList>
                      <TabsTrigger value="left">Use A</TabsTrigger>
                      <TabsTrigger value="right">Use B</TabsTrigger>
                    </TabsList>
                  </Tabs>
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                    <div className="min-w-[220px] space-y-2">
                      <Label htmlFor="type-name">Type name</Label>
                      <Input id="type-name" value={typeName} onChange={(event) => setTypeName(event.target.value)} />
                    </div>
                    <div>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 w-full rounded-xl px-4 md:w-auto"
                        onClick={handleCopyType}
                        disabled={!generatedType}
                      >
                        {copyState === "copied" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        {copyState === "copied" ? "Copied" : copyState === "error" ? "Failed" : "Copy"}
                      </Button>
                    </div>
                    </div>
                  </div>
                </div>
            </CardHeader>
          <CardContent>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-secondary/60 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-300">
              <Braces className="h-3.5 w-3.5" />
              {typeSource === "left" ? "Source: Response A" : "Source: Response B"}
            </div>
            <pre
              className="overflow-auto rounded-2xl border border-white/10 bg-[#08101d] p-4 text-sm leading-7 text-slate-100 font-['SFMono-Regular','Cascadia_Code','Noto_Sans_Arabic',monospace]"
              dangerouslySetInnerHTML={{
                __html: renderHighlightedCode(
                  generatedType || `// Response ${typeSource === "left" ? "A" : "B"} must be valid JSON`,
                  "ts",
                ),
              }}
            />
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

export default App;
