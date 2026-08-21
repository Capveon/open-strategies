export type Role = "system" | "user" | "assistant" | "tool";

export type Message = {
  readonly role: Role;
  readonly content: string;
  readonly name?: string;
};

export type ToolSpec = {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
};

export type GenerateRequest = {
  readonly messages: readonly Message[];
  readonly tools?: readonly ToolSpec[];
  readonly temperature?: number;
  readonly maxTokens?: number;
};

export type ToolCall = {
  readonly name: string;
  readonly arguments: Record<string, unknown>;
};

export type Usage = {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd?: number;
};

export type GenerateResponse = {
  readonly text: string;
  readonly toolCalls?: readonly ToolCall[];
  readonly usage?: Usage;
};

export interface ModelPort {
  readonly id: string;
  generate(req: GenerateRequest): Promise<GenerateResponse>;
}

export class RateLimitedError extends Error {
  readonly retryAfterMs: number | undefined;
  constructor(message = "rate limited", retryAfterMs?: number) {
    super(message);
    this.name = "RateLimitedError";
    this.retryAfterMs = retryAfterMs;
  }
}

export class BudgetExceededError extends Error {
  constructor(kind: "usd" | "tokens" | "ms") {
    super(`budget exceeded: ${kind}`);
    this.name = "BudgetExceededError";
  }
}
