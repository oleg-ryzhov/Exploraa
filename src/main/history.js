// Undo and redo for file operations, shared by every window.
export class History {
  constructor(onChange = () => {}) { this.past = []; this.future = []; this.onChange = onChange; this.busy = false; }

  /** @param {{label: string, undo: () => Promise<any>, redo?: () => Promise<any>}} step */
  push(step) {
    this.past.push(step);
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this.onChange(this.state());
  }

  state() { return { undo: this.past.at(-1)?.label ?? null, redo: this.future.at(-1)?.label ?? null }; }

  undo() { return this.step(this.past, this.future, 'undo'); }
  redo() { return this.step(this.future, this.past, 'redo'); }

  async step(from, to, verb) {
    if (this.busy) return null;
    const step = from.pop();
    if (!step) return null;
    this.busy = true;
    try {
      await step[verb]();
      if (verb === 'redo' || step.redo) to.push(step);
      return step.label;
    } finally { this.busy = false; this.onChange(this.state()); }
  }
}
