/**
 * String builder with position bookkeeping for the span map.
 */
export class Emitter {
  text = '';
  private lines = 0;

  get pos(): number {
    return this.text.length;
  }

  get line(): number {
    return this.lines;
  }

  push(s: string): void {
    this.text += s;
    for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) this.lines++;
  }
}
