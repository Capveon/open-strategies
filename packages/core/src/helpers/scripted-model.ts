import type { GenerateRequest, GenerateResponse, ModelPort } from "../model.js";

export class ScriptedModel implements ModelPort {
  readonly requests: GenerateRequest[] = [];
  private i = 0;

  constructor(
    readonly id: string,
    private readonly responses: readonly GenerateResponse[],
  ) {}

  async generate(req: GenerateRequest): Promise<GenerateResponse> {
    this.requests.push(req);
    const next = this.responses[this.i];
    if (!next) {
      throw new Error(`ScriptedModel ${this.id} exhausted at call ${this.i + 1}`);
    }
    this.i += 1;
    return next;
  }
}

export class FnModel implements ModelPort {
  constructor(
    readonly id: string,
    private readonly fn: (req: GenerateRequest) => GenerateResponse | Promise<GenerateResponse>,
  ) {}

  generate(req: GenerateRequest): Promise<GenerateResponse> {
    return Promise.resolve(this.fn(req));
  }
}
