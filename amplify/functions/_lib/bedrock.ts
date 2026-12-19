import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type Message,
  type Tool,
  type ToolResultContentBlock,
} from '@aws-sdk/client-bedrock-runtime';

/**
 * Amazon Bedrock (Nova, in-Region on-demand model IDs — Free plan has no cross-Region inference).
 * Every caller must have a deterministic fallback: `aiEnabled()` is false by default (DECISIONS.md #16).
 */
const client = new BedrockRuntimeClient({ region: 'us-east-1' });

export const aiEnabled = () => process.env.AI_ENABLED === 'true';
export const MODEL_LITE = () => process.env.BEDROCK_MODEL_LITE || 'amazon.nova-lite-v1:0';
export const MODEL_PRO = () => process.env.BEDROCK_MODEL_PRO || 'amazon.nova-pro-v1:0';

export const NUMBERS_RULE =
  'Every number you write must come from a tool result or the user input. Never invent, estimate or round numbers that were not given.';

/** One Converse call; returns the text of the reply. */
export async function converseText(opts: {
  model?: string;
  system: string;
  user: string | ContentBlock[];
  maxTokens?: number;
  temperature?: number;
}): Promise<string> {
  const content: ContentBlock[] = typeof opts.user === 'string' ? [{ text: opts.user }] : opts.user;
  const res = await client.send(
    new ConverseCommand({
      modelId: opts.model ?? MODEL_LITE(),
      system: [{ text: opts.system }],
      messages: [{ role: 'user', content }],
      inferenceConfig: { maxTokens: opts.maxTokens ?? 800, temperature: opts.temperature ?? 0.1 },
    }),
  );
  return (res.output?.message?.content ?? []).map((c) => c.text ?? '').join('').trim();
}

/** Extract the first JSON object from a model reply; throws if absent or invalid. */
export function parseJsonReply<T>(text: string): T {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no_json');
  return JSON.parse(text.slice(start, end + 1)) as T;
}

/** Strict JSON call: system prompt + validator. Throws on any failure so callers fall back. */
export async function converseJson<T>(opts: {
  model?: string;
  system: string;
  user: string | ContentBlock[];
  validate: (v: unknown) => v is T;
  maxTokens?: number;
}): Promise<T> {
  const text = await converseText({ ...opts, system: `${opts.system}\nRespond with a single JSON object only. No prose, no markdown.` });
  const parsed = parseJsonReply<unknown>(text);
  if (!opts.validate(parsed)) throw new Error('invalid_json_shape');
  return parsed;
}

export interface AgentTool {
  spec: Tool;
  run: (input: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Small tool-use loop (max 6 tool calls). Returns final text plus every tool result,
 * so callers can verify that numbers in the output came from tools.
 */
export async function runAgent(opts: {
  model?: string;
  system: string;
  prompt: string;
  tools: AgentTool[];
  maxToolCalls?: number;
  maxTokens?: number;
}): Promise<{ text: string; toolResults: unknown[] }> {
  const messages: Message[] = [{ role: 'user', content: [{ text: opts.prompt }] }];
  const toolResults: unknown[] = [];
  const byName = new Map(opts.tools.map((t) => [t.spec.toolSpec!.name!, t]));
  let calls = 0;
  for (let turn = 0; turn < 8; turn++) {
    const res = await client.send(
      new ConverseCommand({
        modelId: opts.model ?? MODEL_LITE(),
        system: [{ text: `${opts.system}\n${NUMBERS_RULE}` }],
        messages,
        toolConfig: { tools: opts.tools.map((t) => t.spec) },
        inferenceConfig: { maxTokens: opts.maxTokens ?? 1500, temperature: 0.2 },
      }),
    );
    const msg = res.output?.message;
    if (!msg) break;
    messages.push(msg);
    const uses = (msg.content ?? []).filter((c) => c.toolUse);
    if (res.stopReason !== 'tool_use' || uses.length === 0) {
      return { text: (msg.content ?? []).map((c) => c.text ?? '').join('').trim(), toolResults };
    }
    const results: ContentBlock[] = [];
    for (const u of uses) {
      const tu = u.toolUse!;
      calls++;
      let content: ToolResultContentBlock[];
      if (calls > (opts.maxToolCalls ?? 6)) {
        content = [{ text: 'Tool call limit reached. Answer with what you have.' }];
      } else {
        const tool = byName.get(tu.name!);
        try {
          const out = tool ? await tool.run((tu.input ?? {}) as Record<string, unknown>) : { error: 'unknown_tool' };
          toolResults.push(out);
          content = [{ json: out as never }];
        } catch (e) {
          content = [{ text: `error: ${(e as Error).message}` }];
        }
      }
      results.push({ toolResult: { toolUseId: tu.toolUseId!, content } });
    }
    messages.push({ role: 'user', content: results });
  }
  throw new Error('agent_no_answer');
}

/** Numbers that appear in `text` but in none of the tool results / allowed sources. */
export function unsupportedNumbers(text: string, sources: unknown[]): string[] {
  const allowed = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'number') {
      allowed.add(String(v));
      allowed.add(String(Math.round(v)));
      allowed.add(v.toFixed(1));
    } else if (typeof v === 'string') (v.match(/\d+(\.\d+)?/g) ?? []).forEach((n) => allowed.add(n));
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  sources.forEach(walk);
  const found = text.match(/\d+(\.\d+)?/g) ?? [];
  return found.filter((n) => !allowed.has(n) && !/^(19|20)\d\d$/.test(n) && Number(n) > 10);
}

/** 1-token reachability probe for the admin "AI status" card. */
export async function probe(): Promise<{ reachable: boolean; model: string; latencyMs: number; error?: string }> {
  const t = Date.now();
  try {
    await client.send(
      new ConverseCommand({
        modelId: MODEL_LITE(),
        messages: [{ role: 'user', content: [{ text: 'ok' }] }],
        inferenceConfig: { maxTokens: 1 },
      }),
    );
    return { reachable: true, model: MODEL_LITE(), latencyMs: Date.now() - t };
  } catch (e) {
    return { reachable: false, model: MODEL_LITE(), latencyMs: Date.now() - t, error: `${(e as Error).name}: ${(e as Error).message}`.slice(0, 300) };
  }
}
