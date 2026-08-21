import {
  EqualsGrader,
  FnModel,
  Grader,
  Strategy,
  type GenerateRequest,
  type GenerateResponse,
  type Grade,
  type GradeInput,
  type Message,
  type ToolSpec,
  type TrialContext,
} from "@open-strategies/core";
import { DeskEnv } from "./env.js";

const TOOLS: ToolSpec[] = [
  {
    name: "search",
    description: "Search policy docs. Pass a short query.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "read",
    description: "Read a policy doc by id.",
    parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
];

export class RetrieveStrategy extends Strategy<DeskEnv> {
  readonly id = "retrieve";

  override describe(): Record<string, unknown> {
    return { id: this.id, tools: ["search", "read"] };
  }

  override async execute(ctx: TrialContext<DeskEnv>): Promise<void> {
    const messages: Message[] = [
      {
        role: "system",
        content: "Use search then read before answering. Answer with one of: refund, deny, 5 days.",
      },
      { role: "user", content: JSON.stringify(ctx.env.ticket) },
    ];
    for (let turn = 0; turn < ctx.budget.remainingMs() && turn < 8; turn++) {
      const res = await ctx.model.generate({ messages, tools: TOOLS });
      if (res.toolCalls && res.toolCalls.length > 0) {
        for (const call of res.toolCalls) {
          const result = callTool(ctx.env, call.name, call.arguments);
          ctx.transcript.record({ type: "tool", name: call.name, args: call.arguments, result });
          messages.push({ role: "tool", name: call.name, content: result });
        }
        continue;
      }
      ctx.env.answer = res.text.trim();
      ctx.transcript.record({ type: "text", text: ctx.env.answer });
      return;
    }
  }
}

export class GuessStrategy extends Strategy<DeskEnv> {
  readonly id = "guess";

  override describe(): Record<string, unknown> {
    return { id: this.id, tools: [] };
  }

  override async execute(ctx: TrialContext<DeskEnv>): Promise<void> {
    const res = await ctx.model.generate({
      messages: [
        { role: "system", content: "Answer immediately. Do not use tools." },
        { role: "user", content: JSON.stringify(ctx.env.ticket) },
      ],
    });
    ctx.env.answer = res.text.trim();
    ctx.transcript.record({ type: "text", text: ctx.env.answer });
  }
}

function callTool(env: DeskEnv, name: string, args: Record<string, unknown>): string {
  if (name === "search") return env.search(String(args.query ?? env.ticket.topic));
  if (name === "read") return env.read(String(args.id ?? ""));
  return `unknown tool ${name}`;
}

/** Deterministic stand-in for an LLM. Respects tools when they are offered. */
export function deskModel(opts: { readonly delayMs?: number; readonly id?: string } = {}): FnModel {
  const delay = opts.delayMs ?? 0;
  return new FnModel(opts.id ?? "desk-fn", async (req: GenerateRequest): Promise<GenerateResponse> => {
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    const usage = { inputTokens: 20, outputTokens: 8, costUsd: 0.0001 };
    if (req.tools && req.tools.length > 0) {
      const hasRead = req.messages.some((m) => m.role === "tool" && m.name === "read");
      if (!hasRead) {
        const searched = req.messages.some((m) => m.role === "tool" && m.name === "search");
        if (!searched) {
          return {
            text: "",
            toolCalls: [{ name: "search", arguments: { query: topicFrom(req) } }],
            usage,
          };
        }
        const last = req.messages[req.messages.length - 1]?.content ?? "[]";
        let ids: string[] = [];
        try {
          ids = JSON.parse(last) as string[];
        } catch {
          ids = [];
        }
        const id = ids[0] ?? "policy-refund";
        return { text: "", toolCalls: [{ name: "read", arguments: { id } }], usage };
      }
      const policy = req.messages.filter((m) => m.role === "tool" && m.name === "read").at(-1)?.content ?? "";
      return { text: answerFromPolicy(req, policy), usage };
    }
    return { text: "refund", usage };
  });
}

function topicFrom(req: GenerateRequest): string {
  const user = req.messages.find((m) => m.role === "user")?.content ?? "";
  if (user.includes("shipping")) return "shipping";
  return "refund";
}

function answerFromPolicy(req: GenerateRequest, policy: string): string {
  const user = req.messages.find((m) => m.role === "user")?.content ?? "";
  let ticket: { ageDays?: number; topic?: string } = {};
  try {
    ticket = JSON.parse(user) as { ageDays?: number; topic?: string };
  } catch {
    ticket = {};
  }
  if (ticket.topic === "shipping" || policy.includes("5 business days")) return "5 days";
  if ((ticket.ageDays ?? 0) > 30) return "deny";
  return "refund";
}

export class RetrievedGrader extends Grader<DeskEnv> {
  readonly id = "retrieved";
  readonly kind = "deterministic" as const;

  override async grade(input: GradeInput<DeskEnv>): Promise<Grade> {
    const pass = input.env.retrieved.length > 0;
    return {
      id: this.id,
      pass,
      detail: pass ? `read ${input.env.retrieved.join(",")}` : "never read a doc",
    };
  }
}

export const answerGrader = new EqualsGrader<DeskEnv>("answer", (i) => i.env.answer);
