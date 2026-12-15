// Los textos que el código del visor escribe para la pantalla, leídos del código
// sin correrlo (TypeScript): cada corrida de texto de JSX (lo que va entre dos
// etiquetas, con cada `{…}` como una palabra) y cada cadena o plantilla que no es
// una clase, un enlace, un error o un registro. La mitad estática del presupuesto
// de texto («Mostrar antes que escribir»): atrapa un texto largo al escribirlo,
// aunque su pantalla no esté entre las que recorre smoke-texts.ts.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import type { TextZone } from './text-budget.ts';

export interface TextLiteral {
  file: string;
  line: number;
  text: string;
  zone: TextZone;
}

/** Carpetas del visor con textos de pantalla (el wiki y el manual son lectura y se miden en pantalla). */
export const VISOR_TEXT_ROOTS = ['src/components', 'src/lib', 'src/realtime', 'src/hooks', 'src/data', 'src/App.tsx'];

/** Archivos que son para leer de punta a punta: Fuentes de datos y «Sobre estos datos». */
export const READING_FILES = new Set([
  'src/components/data-sources-sheet.tsx',
  'src/components/planner-about.tsx',
  'src/components/route-detail/data-notes.tsx',
]);

/** Textos que no van a la pantalla: lo que se publica en redes y el texto alternativo de sus imágenes. */
export const NOT_SCREEN_FILES = new Set([
  'src/lib/social-posts.ts',
  'src/lib/day-compare.ts',
  'src/lib/day-story.ts',
  'src/components/route-detail/route-share-card.ts',
]);

// Atributos que no se leen en pantalla (los `title` y `aria-label` tampoco: no son texto de la pantalla).
const NOT_SHOWN_ATTRIBUTE = /^(className|class|key|href|src|id|data-|title|aria-|role|type|name|d|viewBox|style|to|rel|target|lang|htmlFor|fill|stroke|transform|points|xmlns|width|height|download|accept|pattern|autoComplete|inputMode)/;
// Llamadas cuyas cadenas no son de la pantalla.
const NOT_SHOWN_CALL = /^(console\.|new URL|fetch|cn|clsx|twMerge|querySelector|querySelectorAll|matchMedia|getComputedStyle|addEventListener|removeEventListener|setAttribute|getAttribute|localStorage\.|sessionStorage\.|import|require|RegExp|new RegExp|Symbol|postMessage)/;

function walk(root: string, path: string): string[] {
  const abs = join(root, path);
  if (statSync(abs).isFile()) return [abs];
  return readdirSync(abs).flatMap((name) => walk(root, join(path, name)));
}

function shownText(node: ts.Node): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isJsxAttribute(parent)) return !NOT_SHOWN_ATTRIBUTE.test(parent.name.getText());
    if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isThrowStatement(parent)) return false;
    if (ts.isNewExpression(parent) && /Error$/.test(parent.expression.getText())) return false;
    if (ts.isCallExpression(parent) && NOT_SHOWN_CALL.test(parent.expression.getText())) return false;
    if (ts.isElementAccessExpression(parent) || ts.isCaseClause(parent) || ts.isBinaryExpression(parent) && /^(===|!==|==|!=)$/.test(parent.operatorToken.getText())) return false;
    // Palabras para buscar (no se ven) y clases guardadas en una constante.
    if (ts.isPropertyAssignment(parent) && /^(name|keywords|aliases|terms|search|className|classes)$/.test(parent.name.getText()) && /command-palette|search/.test(node.getSourceFile().fileName)) return false;
    if (ts.isJsxExpression(parent) || ts.isJsxElement(parent) || ts.isFunctionLike(parent)) return true;
  }
  return true;
}

/**
 * Lo que va dentro de un «Sobre estos datos», de una función que lo arma o de un dato curado para él (`…About`:
 * `ruralTraceAbout()`, `precisionAbout` de un tramo futuro) se lee. smoke:texts lo vuelve a medir ya dibujado, en
 * su zona de verdad.
 */
function insideReading(node: ts.Node): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isJsxElement(parent) && /^(AboutDataFold|details)$/.test(parent.openingElement.tagName.getText())) return true;
    if ((ts.isFunctionDeclaration(parent) || ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) && parent.name && /About$/.test(parent.name.getText())) return true;
  }
  return false;
}

/** Una frase, no una lista de clases de Tailwind, una ruta o un trozo de SVG. */
function looksLikeProse(text: string): boolean {
  const tokens = text.trim().split(/\s+/);
  if (tokens.length < 2 || !/\p{L}{2}/u.test(text) || text.trimStart().startsWith('<')) return false;
  const classLike = tokens.filter((t) => /[-:[\]/]/.test(t) && !/\p{Lu}/u.test(t)).length;
  return classLike / tokens.length < 0.4;
}

export function textLiterals(root: string): TextLiteral[] {
  const files = VISOR_TEXT_ROOTS.flatMap((p) => walk(root, p)).filter(
    (f) => /\.tsx?$/.test(f) && !/\.test\.|\.generated\.|fixtures/.test(f) && !NOT_SCREEN_FILES.has(relative(root, f)),
  );
  const out: TextLiteral[] = [];
  for (const abs of files) {
    const file = relative(root, abs);
    const source = ts.createSourceFile(abs, readFileSync(abs, 'utf8'), ts.ScriptTarget.Latest, true, abs.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const push = (node: ts.Node, raw: string) => {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!looksLikeProse(text)) return;
      const zone: TextZone = READING_FILES.has(file) || insideReading(node) ? 'lectura' : 'pantalla';
      out.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text, zone });
    };
    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
        // Una corrida: el texto seguido entre etiquetas, con cada expresión como una palabra.
        let run = '';
        for (const child of node.children) {
          if (ts.isJsxText(child)) run += child.text;
          else if (ts.isJsxExpression(child) && child.expression && (ts.isStringLiteral(child.expression) || ts.isNoSubstitutionTemplateLiteral(child.expression))) run += child.expression.text;
          else if (ts.isJsxExpression(child)) run += ' {…} ';
          else {
            push(node, run);
            run = '';
          }
        }
        push(node, run);
      } else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && shownText(node)) {
        // Una cadena suelta entre etiquetas ya entró en su corrida.
        const inRun = ts.isJsxExpression(node.parent) && (ts.isJsxElement(node.parent.parent) || ts.isJsxFragment(node.parent.parent));
        if (!inRun) push(node, node.text);
      } else if (ts.isTemplateExpression(node) && shownText(node)) {
        push(node, node.head.text + node.templateSpans.map((span) => ` {…} ${span.literal.text}`).join(''));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return out;
}

/** La clave de un texto en la base de lo que ya estaba: el archivo y el comienzo del texto, sin cifras. */
export function literalKey(literal: TextLiteral): string {
  return `${literal.file} · ${literal.text.replace(/\d+/g, '#').slice(0, 70)}`;
}
