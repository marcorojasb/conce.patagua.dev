// Contexto de canvas falso: anota cada relleno y cada trazo con su estilo y
// las figuras del trazado, para comprobar qué se dibuja sin un navegador.
export interface Shape {
  kind: 'arc' | 'arcTo' | 'rect' | 'roundRect' | 'line';
  args: number[];
}

export interface Op {
  op: 'fill' | 'stroke' | 'drawImage' | 'fillText';
  style?: string;
  width?: number;
  dash?: number[];
  alpha: number;
  shapes: Shape[];
  text?: string;
  font?: string;
}

export class RecordingContext {
  fillStyle = '#000000';
  strokeStyle = '#000000';
  lineWidth = 1;
  globalAlpha = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  font = '10px sans-serif';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  shadowColor = 'transparent';
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  scaleFactor = 1;
  ops: Op[] = [];
  private shapes: Shape[] = [];
  private dash: number[] = [];
  private stack: Array<Record<string, unknown>> = [];

  save() {
    this.stack.push({
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth,
      globalAlpha: this.globalAlpha,
      dash: this.dash,
      font: this.font,
    });
  }
  restore() {
    Object.assign(this, this.stack.pop() ?? {});
  }
  translate() {}
  scale(x: number) {
    this.scaleFactor *= x;
  }
  getTransform() {
    return { a: this.scaleFactor, b: 0 };
  }
  beginPath() {
    this.shapes = [];
  }
  closePath() {}
  moveTo(...args: number[]) {
    this.shapes.push({ kind: 'line', args });
  }
  lineTo(...args: number[]) {
    this.shapes.push({ kind: 'line', args });
  }
  arcTo(...args: number[]) {
    this.shapes.push({ kind: 'arcTo', args });
  }
  arc(...args: number[]) {
    this.shapes.push({ kind: 'arc', args });
  }
  rect(...args: number[]) {
    this.shapes.push({ kind: 'rect', args });
  }
  roundRect(x: number, y: number, w: number, h: number, r: number | number[]) {
    this.shapes.push({ kind: 'roundRect', args: [x, y, w, h, ...(Array.isArray(r) ? r : [r])] });
  }
  setLineDash(dash: number[]) {
    this.dash = [...dash];
  }
  fill() {
    this.ops.push({ op: 'fill', style: this.fillStyle, alpha: this.globalAlpha, shapes: [...this.shapes] });
  }
  stroke() {
    this.ops.push({
      op: 'stroke',
      style: this.strokeStyle,
      width: this.lineWidth,
      dash: [...this.dash],
      alpha: this.globalAlpha,
      shapes: [...this.shapes],
    });
  }
  drawImage() {
    this.ops.push({ op: 'drawImage', alpha: this.globalAlpha, shapes: [] });
  }
  measureText(text: string) {
    return { width: text.length * 6.6 };
  }
  fillText(text: string) {
    this.ops.push({ op: 'fillText', style: this.fillStyle, alpha: this.globalAlpha, shapes: [], text, font: this.font });
  }
}

export const asCtx = (r: RecordingContext) => r as unknown as CanvasRenderingContext2D;
