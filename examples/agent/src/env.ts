import {
  Environment,
  EnvironmentFactory,
  type Task,
} from "@open-strategies/core";

export type Ticket = {
  readonly id: string;
  readonly ageDays: number;
  readonly topic: "refund" | "shipping";
};

export type Doc = {
  readonly id: string;
  readonly title: string;
  readonly body: string;
};

const KB: readonly Doc[] = [
  {
    id: "policy-refund",
    title: "Refund policy",
    body: "Refunds are allowed within 30 days of purchase. After 30 days, deny the refund.",
  },
  {
    id: "policy-ship",
    title: "Shipping",
    body: "Standard shipping takes 5 business days. Quote 5 days for tracking questions.",
  },
];

export class DeskEnv extends Environment {
  readonly id: string;
  readonly ticket: Ticket;
  readonly docs: Map<string, Doc>;
  readonly retrieved: string[] = [];
  answer = "";

  constructor(id: string, ticket: Ticket, docs: readonly Doc[]) {
    super();
    this.id = id;
    this.ticket = ticket;
    this.docs = new Map(docs.map((d) => [d.id, { ...d }]));
  }

  search(query: string): string {
    const q = query.toLowerCase();
    const hits = [...this.docs.values()].filter(
      (d) => d.title.toLowerCase().includes(q) || d.body.toLowerCase().includes(q) || q.includes(d.id),
    );
    const ids = (hits.length > 0 ? hits : [...this.docs.values()]).map((d) => d.id);
    return JSON.stringify(ids);
  }

  read(id: string): string {
    const doc = this.docs.get(id);
    if (!doc) return "not found";
    this.retrieved.push(id);
    return `${doc.title}\n${doc.body}`;
  }

  override async dispose(): Promise<void> {
    this.docs.clear();
  }
}

export class DeskFactory extends EnvironmentFactory<DeskEnv> {
  readonly id: string;
  constructor(
    id: string,
    private readonly docs: readonly Doc[] = KB,
  ) {
    super();
    this.id = id;
  }

  async create(task: Task): Promise<DeskEnv> {
    const ticket = task.input as unknown as Ticket;
    return new DeskEnv(this.id, { ...ticket }, this.docs.map((d) => ({ ...d })));
  }
}

export const DESK_TASKS: Task[] = [
  {
    id: "refund-young",
    input: { id: "t1", ageDays: 9, topic: "refund" },
    target: "refund",
  },
  {
    id: "refund-old",
    input: { id: "t2", ageDays: 40, topic: "refund" },
    target: "deny",
  },
  {
    id: "shipping",
    input: { id: "t3", ageDays: 2, topic: "shipping" },
    target: "5 days",
  },
];
