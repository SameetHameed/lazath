const MAX_REQUESTS_PER_SECOND = 7;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class RateLimiter {
  private timestamps: number[] = [];
  private chain: Promise<void> = Promise.resolve();

  acquire(): Promise<void> {
    const run = this.chain.then(() => this.waitForSlot());
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async waitForSlot(): Promise<void> {
    while (true) {
      const now = Date.now();
      this.timestamps = this.timestamps.filter((stamp) => now - stamp < 1000);
      if (this.timestamps.length < MAX_REQUESTS_PER_SECOND) {
        this.timestamps.push(now);
        return;
      }
      const oldest = this.timestamps[0] ?? now;
      await sleep(Math.max(25, 1000 - (now - oldest) + 15));
    }
  }
}
