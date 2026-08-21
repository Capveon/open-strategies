export type TranscriptEvent =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "tool"; readonly name: string; readonly args: unknown; readonly result?: unknown }
  | { readonly type: "error"; readonly message: string };

export class Transcript {
  private readonly items: TranscriptEvent[] = [];

  record(event: TranscriptEvent): void {
    this.items.push(event);
  }

  get events(): readonly TranscriptEvent[] {
    return this.items;
  }

  text(): string {
    return this.items
      .filter((e): e is Extract<TranscriptEvent, { type: "text" }> => e.type === "text")
      .map((e) => e.text)
      .join("");
  }

  tools(): readonly Extract<TranscriptEvent, { type: "tool" }>[] {
    return this.items.filter((e): e is Extract<TranscriptEvent, { type: "tool" }> => e.type === "tool");
  }
}
