export class Pool {
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(private limit: number) {
    if (!Number.isFinite(limit) || limit < 1) throw new Error("pool limit must be >= 1");
  }

  get inUse(): number {
    return this.active;
  }

  get max(): number {
    return this.limit;
  }

  setMax(n: number): void {
    if (!Number.isFinite(n) || n < 1) throw new Error("pool limit must be >= 1");
    this.limit = n;
    this.drain();
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await fn();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.limit) {
      this.active += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waiters.push(() => {
        this.active += 1;
        resolve();
      });
    });
  }

  private release(): void {
    this.active -= 1;
    this.drain();
  }

  private drain(): void {
    while (this.waiters.length > 0 && this.active < this.limit) {
      const next = this.waiters.shift();
      if (next) next();
    }
  }
}

/** Additive-increase / multiplicative-decrease on RateLimitedError. */
export class AdaptivePool extends Pool {
  private current: number;
  private successes = 0;

  constructor(
    private readonly min: number,
    start: number,
    private readonly maxCap: number,
    private readonly decrease = 0.5,
    private readonly increaseEvery = 8,
  ) {
    super(Math.max(min, Math.min(start, maxCap)));
    this.current = Math.max(min, Math.min(start, maxCap));
  }

  onSuccess(): void {
    this.successes += 1;
    if (this.successes < this.increaseEvery) return;
    this.successes = 0;
    this.current = Math.min(this.maxCap, this.current + 1);
    this.setMax(this.current);
  }

  onRateLimit(): void {
    this.successes = 0;
    this.current = Math.max(this.min, Math.floor(this.current * this.decrease) || this.min);
    this.setMax(this.current);
  }
}
