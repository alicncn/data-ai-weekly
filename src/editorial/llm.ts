import { spawn } from "node:child_process";
import { z } from "zod";

export interface LlmRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** Claude Code built-in tools to allow, e.g. ["WebSearch"]. Default: none. */
  tools?: string[];
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  /** Label used in logs. */
  label: string;
}

export interface Llm {
  json<T>(req: LlmRequest<T>): Promise<T>;
}

export interface ClaudeCliOptions {
  model?: string;
  bin?: string;
  timeoutMs?: number;
  log?: (msg: string) => void;
}

/** Shape of `claude -p --output-format json`. */
const CliResult = z.object({
  is_error: z.boolean().optional(),
  subtype: z.string().optional(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  total_cost_usd: z.number().optional(),
  num_turns: z.number().optional(),
});

/**
 * JSON Schema for the CLI's --json-schema flag. The CLI's validator does not
 * know the 2020-12 meta-schema URI zod emits, so draft-07 is used and the
 * $schema key is dropped.
 */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  return rest;
}

/** First JSON object in a text (handles ```json fences and prose around it). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in model output");
  return JSON.parse(body.slice(start, end + 1));
}

/**
 * Runs Claude Code in print mode. Authentication comes from the environment:
 * CLAUDE_CODE_OAUTH_TOKEN (Claude subscription, made with `claude setup-token`)
 * or ANTHROPIC_API_KEY.
 */
export class ClaudeCli implements Llm {
  readonly model: string;
  private readonly bin: string;
  private readonly timeoutMs: number;
  private readonly log: (msg: string) => void;
  /** Usage reported by the CLI, summed over calls. */
  costUsd = 0;
  calls = 0;

  constructor(opts: ClaudeCliOptions = {}) {
    this.model = opts.model ?? "opus";
    this.bin = opts.bin ?? "claude";
    this.timeoutMs = opts.timeoutMs ?? 15 * 60_000;
    this.log = opts.log ?? (() => {});
  }

  async json<T>(req: LlmRequest<T>): Promise<T> {
    const schema = JSON.stringify(jsonSchemaFor(req.schema));
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const out = await this.run(req, schema);
        const parsed = CliResult.parse(JSON.parse(out));
        if (parsed.total_cost_usd) this.costUsd += parsed.total_cost_usd;
        this.calls++;
        if (parsed.is_error) throw new Error(`claude returned an error (${parsed.subtype ?? "unknown"}): ${parsed.result ?? ""}`.slice(0, 500));
        const raw = parsed.structured_output ?? extractJson(parsed.result ?? "");
        return req.schema.parse(raw);
      } catch (err) {
        lastErr = err;
        this.log(`  ${req.label}: attempt ${attempt} failed: ${(err as Error).message.slice(0, 300)}`);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  private run(req: LlmRequest<unknown>, schema: string): Promise<string> {
    const args = [
      "-p",
      "--output-format", "json",
      "--model", this.model,
      "--system-prompt", req.system,
      "--json-schema", schema,
      "--tools", (req.tools ?? []).join(",") || "",
      "--no-session-persistence",
    ];
    if (req.tools?.length) args.push("--allowedTools", req.tools.join(","));
    if (req.effort) args.push("--effort", req.effort);
    return new Promise((resolve, reject) => {
      const child = spawn(this.bin, args, { stdio: ["pipe", "pipe", "pipe"], env: process.env });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGTERM");
        reject(new Error(`timed out after ${this.timeoutMs / 1000}s`));
      }, this.timeoutMs);
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0 || stdout.trim().startsWith("{")) resolve(stdout);
        else reject(new Error(`claude exited with ${code}: ${(stderr || stdout).slice(0, 500)}`));
      });
      child.stdin.end(req.prompt);
    });
  }
}
