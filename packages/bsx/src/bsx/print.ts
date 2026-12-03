import type {
  BlokActionArgument,
  BlokAgentCall,
  BlokComponentNode,
  BlokComponentProp,
  BlokUtilCall,
} from '../renderer/runtime/types';
import {defaultBlokView, type BlokView} from '../spec/catalogs';
import {isExplicitId, loadVocabulary, type BlokContextName} from '../spec/vocabulary';
import {
  CLASS_NAME,
  CLASSES_FUNCTION,
  FETCH_MORE_FUNCTION,
  FOREACH_COMPONENT,
  FOREACH_INDEX_PROP,
  FOREACH_LET_PROP,
  LEGACY_IMPLICIT_TEXTS,
  LOCAL_SUGAR,
  PICK_FUNCTION,
  TEXT_NODE,
  TEXT_VALUE,
  REFETCH_FUNCTION,
  TEMPLATE_FUNCTION,
} from './parse';
import {declaredDependencies} from './declared';
import {AGENTS_ROOT, PICK_VERB, REFERENCE_SEPARATOR} from './expr';

/**
 * Print a stored v2 tree as BSX: the inverse of `parseBsx`, the port of
 * arkitekt-spec's `arkitekt_spec/blok/unparse.py`. The contract is
 * `parseBsx(printBsx(tree)).tree == tree` (with the same view). A tree the
 * parser could not have produced is refused rather than approximated: text
 * that re-parses into a different tree changes the blok silently on the next
 * save. Operators are printed as operators, `str.template` text and implicit
 * `Text` nodes as text children, a `className` list or object as written.
 */

export const LINE_WIDTH = 100;

export class BsxPrintError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BsxPrintError';
  }
}

const refuse = (message: string): never => {
  throw new BsxPrintError(message);
};

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const IMPLICIT = /^(?<parent>.+)\/#(?<index>[0-9]+)$/;
const PLACEHOLDER = /\{\{|\}\}|\{([0-9]+)\}|[{}]/g;

// Precedence: higher binds tighter.
const TERNARY = 1;
const COALESCE = 2;
const OR = 3;
const AND = 4;
const EQUALITY = 5;
const RELATION = 6;
const ADDITIVE = 7;
const MULTIPLICATIVE = 8;
const NOT = 9;
const ATOM = 10;
/** The `math.*` calls an infix operator spells: own precedence and symbol. */
const ARITHMETIC: Readonly<Record<string, readonly [number, string]>> = {
  'math.add': [ADDITIVE, '+'],
  'math.sub': [ADDITIVE, '-'],
  'math.mul': [MULTIPLICATIVE, '*'],
  'math.div': [MULTIPLICATIVE, '/'],
  'math.mod': [MULTIPLICATIVE, '%'],
};
/** The variadic `logic.*` calls an operator spells: own precedence and joiner. */
const LOGICAL: Readonly<Record<string, readonly [number, string]>> = {
  'logic.all': [AND, ' && '],
  'logic.any': [OR, ' || '],
  'logic.coalesce': [COALESCE, ' ?? '],
};
const COMPARISONS: Readonly<Record<string, string>> = {
  'cmp.eq': '==',
  'cmp.ne': '!=',
  'cmp.gt': '>',
  'cmp.gte': '>=',
  'cmp.lt': '<',
  'cmp.lte': '<=',
};

const isDigits = (value: string): boolean => /^[0-9]+$/.test(value);

const json = (value: string): string => JSON.stringify(value);

/** An attribute string, in the quotes that need no escaping when there are such. */
const quoted = (value: string): string => {
  const escaped = value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  if (escaped.includes('"') && !escaped.includes("'")) return `'${escaped}'`;
  return `"${escaped.replace(/"/g, '&quot;')}"`;
};

const literalText = (value: unknown): string => {
  if (value === null || value === undefined) return 'null';
  if (value === true) return 'true';
  if (value === false) return 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return refuse(`${value} is not a JSON number`);
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return json(value);
  if (Array.isArray(value)) return `[${value.map(literalText).join(', ')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.some(([key]) => !key)) return refuse("an object's key is a non-empty string");
    return `{${entries.map(([key, item]) => `${IDENTIFIER.test(key) ? key : json(key)}: ${literalText(item)}`).join(', ')}}`;
  }
  return refuse(`${String(value)} is not a JSON value`);
};

/**
 * A literal run of text: raw when the parser reads it back unchanged, a string
 * expression otherwise; with `edges`, spaces at its ends would be trimmed too.
 */
const textLiteral = (text: string, edges: boolean): string => {
  const unsafe = !text || (edges && text !== text.replace(/^ +| +$/g, '')) || text.includes('  ') || /[\n\r\t{}<>]/.test(text);
  if (unsafe) return `{${json(text)}}`;
  return text.replace(/&/g, '&amp;');
};

const argumentKeys = (call: BlokUtilCall): Array<string | null> => (call.arguments ?? []).map(argument => argument.key ?? null);

/** The parts a `str.template` call was parsed from, or null when no text spells it. */
const templateParts = (call: BlokUtilCall): Array<string | BlokActionArgument> | null => {
  const byKey = new Map((call.arguments ?? []).map(argument => [argument.key ?? null, argument]));
  const template = byKey.get('template');
  const values = byKey.get('values');
  if (!template || typeof template.value_literal !== 'string' || !values || !Array.isArray(values.value_list)) return null;
  const items = values.value_list;
  const parts: Array<string | BlokActionArgument> = [];
  let literal = '';
  let expected = 0;
  let position = 0;
  const text = template.value_literal;
  for (const match of text.matchAll(PLACEHOLDER)) {
    const start = match.index ?? 0;
    literal += text.slice(position, start);
    position = start + match[0].length;
    const token = match[0];
    if (token === '{{' || token === '}}') {
      literal += token[0];
      continue;
    }
    if (match[1] === undefined || Number(match[1]) !== expected || expected >= items.length) return null;
    if (literal) parts.push(literal);
    literal = '';
    parts.push(items[expected]);
    expected += 1;
  }
  literal += text.slice(position);
  if (literal) parts.push(literal);
  if (expected !== items.length) return null;
  return parts;
};

class Printer {
  private readonly vocabulary = loadVocabulary();

  readonly view: BlokView;
  readonly indent: number;

  constructor(
    view: BlokView,
    indent: number,
  ) {
    this.view = view;
    this.indent = indent;
  }

  node(node: BlokComponentNode, derived: string, depth: number, lines: string[]): void {
    const pad = ' '.repeat(this.indent * depth);
    const attributes: string[] = [];
    if (node.id !== derived) {
      if (!isExplicitId(node.id)) {
        refuse(`<${node.component}>: the id '${node.id}' is neither explicit nor the one its place derives ('${derived}')`);
      }
      attributes.push(`id=${quoted(node.id)}`);
    }
    const children = node.children ?? [];
    // Its one child a text node: spelled on the line of its tags.
    const textChild = children.length === 1 && Printer.isImplicit(children[0], node.id) ? this.textNode(children[0], true) : null;
    for (const prop of node.props ?? []) attributes.push(this.attribute(node, prop));
    let head = `<${node.component}${attributes.map(attribute => ` ${attribute}`).join('')}`;
    const wrapped = pad.length + head.length > LINE_WIDTH && attributes.length > 1;
    if (wrapped) {
      head = `<${node.component}\n${attributes.map(attribute => `${pad}${' '.repeat(this.indent)}${attribute}`).join('\n')}\n${pad}`;
    }
    if (textChild !== null) {
      lines.push(`${pad}${head}>${textChild}</${node.component}>`);
      return;
    }
    if (children.length === 0) {
      lines.push(wrapped ? `${pad}${head}/>` : `${pad}${head} />`);
      return;
    }
    lines.push(`${pad}${head}>`);
    const counts = new Map<string, number>();
    let implicit = 0;
    for (const child of children) {
      if (Printer.isImplicit(child, node.id)) {
        if (child.id !== `${node.id}/#${implicit}`) refuse(`<${node.component}> (${node.id}): the text node '${child.id}' is out of order`);
        implicit += 1;
        lines.push(`${pad}${' '.repeat(this.indent)}${this.textNode(child, false)}`);
        continue;
      }
      const index = counts.get(child.component) ?? 0;
      counts.set(child.component, index + 1);
      this.node(child, `${node.id}/${child.component}[${index}]`, depth + 1, lines);
    }
    lines.push(`${pad}</${node.component}>`);
  }

  /** Whether `child` is a run of text of `parent`: a text node, or what one was stored as before. */
  static isImplicit(child: BlokComponentNode, parent: string): boolean {
    const match = IMPLICIT.exec(child.id);
    return match !== null && match.groups?.parent === parent && (child.component === TEXT_NODE || LEGACY_IMPLICIT_TEXTS.includes(child.component));
  }

  /** A text node as the text it was parsed from; refuses one that holds anything but its one value. */
  private textNode(child: BlokComponentNode, inline: boolean): string {
    const key = child.component === TEXT_NODE ? TEXT_VALUE : 'text';
    const props = child.props ?? [];
    const only = props.length === 1 && props[0].key === key && !(child.children && child.children.length > 0) ? props[0] : null;
    const text = only ? this.textOf(only, child, inline) : null;
    if (text === null) return refuse(`the text node '${child.id}' cannot be spelled as text`);
    return text;
  }

  /**
   * `prop` as text children, or null when only an attribute spells it.
   * `inline`: printed on the line of its tags, where JSX keeps the spaces at
   * its ends; on a line of its own they are trimmed, so they are spelled as strings.
   */
  private textOf(prop: BlokComponentProp, node: BlokComponentNode, inline: boolean): string | null {
    if (prop.declares_value || prop.agent_call) return null;
    if (typeof prop.static_value === 'string') return textLiteral(prop.static_value, !inline);
    if (prop.dynamic_value) {
      if (prop.dynamic_value.literal != null || prop.dynamic_value.path == null || prop.static_value != null) return null;
      return `{${this.path(prop.dynamic_value.path)}}`;
    }
    const call = prop.util_call;
    if (call && call.operation === TEMPLATE_FUNCTION) {
      const parts = templateParts(call);
      if (parts === null) return `{${this.expressionOfCall(call, 0)}}`;
      return parts
        .map((part, index) => {
          const edge = !inline && (index === 0 || index === parts.length - 1);
          return typeof part === 'string' ? textLiteral(part, edge) : `{${this.argument(part, 0)}}`;
        })
        .join('');
    }
    if (call) return `{${this.expressionOfCall(call, 0)}}`;
    if (typeof prop.static_value === 'number') return `{${literalText(prop.static_value)}}`;
    return null;
  }

  private attribute(node: BlokComponentNode, prop: BlokComponentProp): string {
    const {key} = prop;
    if (prop.agent_call) {
      const into = prop.declares_value ? ` into ${prop.declares_value}` : '';
      return `${key}={${this.agentCall(prop.agent_call)}${into}}`;
    }
    if (prop.declares_value != null) {
      if (node.component === FOREACH_COMPONENT && (key === FOREACH_LET_PROP || key === FOREACH_INDEX_PROP) && prop.static_value === prop.declares_value) {
        return `${key}=${quoted(prop.declares_value)}`;
      }
      if ((node.component === 'local' || node.component === 'let') && key === 'name' && prop.static_value === prop.declares_value) {
        return `${key}=${quoted(prop.declares_value)}`;
      }
      return refuse(`<${node.component}> (${node.id}): ${key} declares '${prop.declares_value}', which BSX cannot spell`);
    }
    if (prop.util_call) {
      const call = prop.util_call;
      const sugar = this.pickSugar(call) ?? this.querySugar(call) ?? this.localSugar(call);
      if (sugar !== null) return `${key}={${sugar}}`;
      if (key === CLASS_NAME && call.operation === CLASSES_FUNCTION && call.arguments?.length === 1) {
        const values = call.arguments[0];
        if (values.key === 'values' && (values.value_list != null || values.value_dict != null)) return `${key}={${this.argument(values, 0)}}`;
      }
      return `${key}={${this.expressionOfCall(call, 0)}}`;
    }
    if (prop.dynamic_value) {
      if (prop.dynamic_value.literal != null || prop.dynamic_value.path == null) {
        return refuse(`<${node.component}> (${node.id}): ${key} has a fallback literal, which BSX cannot spell`);
      }
      return `${key}={${this.path(prop.dynamic_value.path)}}`;
    }
    const value = prop.static_value;
    if (value === true) return key;
    if (typeof value === 'string') {
      const agents = this.custom && key === 'like' && (node.component === 'local' || node.component === 'dependencies') && value.startsWith('deps.');
      return `${key}=${quoted(agents ? `${AGENTS_ROOT}.${value.slice('deps.'.length)}` : value)}`;
    }
    if (value !== null && typeof value === 'object' && key === CLASS_NAME) {
      return refuse(`<${node.component}> (${node.id}): a static className list reads back as str.classes`);
    }
    return `${key}={${literalText(value)}}`;
  }

  /**
   * `query.refetch` / `query.fetch_more` as BSX writes them (`queries.<name>.refetch()`),
   * or null when the call is not one the sugar spells (a query named by an expression).
   */
  private querySugar(call: BlokUtilCall): string | null {
    if (call.operation !== REFETCH_FUNCTION && call.operation !== FETCH_MORE_FUNCTION) return null;
    const args = call.arguments ?? [];
    if (!args.length || args[0].key !== 'query') return null;
    const named = args[0];
    if (typeof named.value_literal !== 'string' || !IDENTIFIER.test(named.value_literal)) return null;
    if (named.value_path != null || named.util_call != null || named.agent_call != null || named.value_list != null || named.value_dict != null) {
      return null;
    }
    if (call.operation === REFETCH_FUNCTION) return args.length === 1 ? `queries.${named.value_literal}.refetch()` : null;
    if (args.length > 2) return null;
    const variables: string[] = [];
    if (args.length === 2) {
      const given = args[1];
      if (given.key !== 'variables' || !given.value_dict?.length) return null;
      for (const variable of given.value_dict) {
        if (variable.key == null || !IDENTIFIER.test(variable.key)) return null;
        variables.push(`${variable.key}: ${this.argument(variable, 0)}`);
      }
    }
    return `queries.${named.value_literal}.fetch_more(${variables.join(', ')})`;
  }

  /** `local.set` / `local.reset` / `local.toggle` as BSX writes them (`x.set(v)`), or null when the call is not one the sugar spells. */
  private localSugar(call: BlokUtilCall): string | null {
    const verb = Object.keys(LOCAL_SUGAR).find(candidate => LOCAL_SUGAR[candidate] === call.operation);
    const args = call.arguments ?? [];
    if (verb === undefined || !args.length || args[0].key !== 'local') return null;
    const named = args[0];
    const target = named.value_literal;
    if (typeof target !== 'string') return null;
    if (named.value_path != null || named.util_call != null || named.agent_call != null || named.value_list != null || named.value_dict != null) {
      return null;
    }
    const parts = target.split('.');
    const vocabulary = loadVocabulary();
    if (
      !parts.every(part => IDENTIFIER.test(part)) ||
      vocabulary.reserved.has(parts[0]) ||
      vocabulary.functionNamespaces.includes(parts[0]) ||
      this.references.has(parts[0])
    ) {
      return null;
    }
    if (verb !== 'set') return args.length === 1 ? `${target}.${verb}()` : null;
    if (args.length !== 2 || args[1].key !== 'value') return null;
    return `${target}.set(${this.argument(args[1], 0)})`;
  }

  /** The keys of the `<dependencies>` the tree declares: what it reads through, bare. */
  references: ReadonlySet<string> = new Set();
  /** Whether the tree is a custom blok: its bound agents (stored `deps.<key>`) are written `agents.<key>`. */
  custom = false;

  /** `path` as BSX writes it: one through declared dependencies (stored `deps.cells__microscope.stage`) reads `cells.microscope.stage`. */
  private path(path: string): string {
    const parts = path.split('.');
    if (parts.length > 1 && parts[0] === 'deps') {
      const at = parts[1].indexOf(REFERENCE_SEPARATOR);
      const key = at < 0 ? '' : parts[1].slice(0, at);
      if (at >= 0 && this.references.has(key)) return [key, parts[1].slice(at + REFERENCE_SEPARATOR.length), ...parts.slice(2)].join('.');
      if (this.custom) return [AGENTS_ROOT, ...parts.slice(1)].join('.');
    }
    return path;
  }

  /** `deps.pick` as BSX writes it (`cells.pick(microscope: id)`), or null when the call is not one the sugar spells. */
  private pickSugar(call: BlokUtilCall): string | null {
    if (call.operation !== PICK_FUNCTION) return null;
    const args = call.arguments ?? [];
    if (args.length !== 2 || args[0].key !== 'key' || args[1].key !== 'picks') return null;
    const key = args[0].value_literal;
    const picks = args[1].value_dict;
    if (typeof key !== 'string' || !this.references.has(key) || !picks?.length) return null;
    const written: string[] = [];
    for (const pick of picks) {
      if (pick.key == null || !IDENTIFIER.test(pick.key)) return null;
      written.push(`${pick.key}: ${this.argument(pick, 0)}`);
    }
    return `${key}.${PICK_VERB}(${written.join(', ')})`;
  }

  private agentCall(call: BlokAgentCall): string {
    const callee = call.dependency === 'self' ? `self.${call.operation}` : this.path(`deps.${call.dependency}.${call.operation}`);
    const args = (call.arguments ?? []).map(argument => {
      if (argument.key == null || !IDENTIFIER.test(argument.key)) {
        return refuse(`${callee}: a task call names its arguments, not '${argument.key ?? 'None'}'`);
      }
      return `${argument.key}: ${this.argument(argument, 0)}`;
    });
    return `${callee}(${args.join(', ')})${call.given ? ` with ${call.given}` : ''}`;
  }

  private expressionOfCall(call: BlokUtilCall, needed: number): string {
    const [text, precedence] = this.call(call);
    return precedence < needed ? `(${text})` : text;
  }

  private call(call: BlokUtilCall): [string, number] {
    const byKey = new Map((call.arguments ?? []).map(argument => [argument.key ?? null, argument]));
    const keys = argumentKeys(call);
    const get = (key: string): BlokActionArgument => byKey.get(key) ?? {};
    const sameKeys = (expected: string[]) => keys.length === expected.length && keys.every((key, index) => key === expected[index]);
    const {operation} = call;
    if (operation in ARITHMETIC && sameKeys(['a', 'b'])) {
      const [own, symbol] = ARITHMETIC[operation];
      // Left-associative: a right operand of the same level keeps its parentheses.
      return [`${this.argument(get('a'), own)} ${symbol} ${this.argument(get('b'), own + 1)}`, own];
    }
    if (operation === 'math.neg' && sameKeys(['a'])) {
      const operand = get('a');
      // -5 reads back as the literal: a negated number keeps its parentheses.
      if (typeof operand.value_literal === 'number') return [`-(${this.argument(operand, 0)})`, NOT];
      return [`-${this.argument(operand, NOT)}`, NOT];
    }
    if (operation in COMPARISONS && sameKeys(['a', 'b'])) {
      const equality = operation === 'cmp.eq' || operation === 'cmp.ne';
      const needed = equality ? RELATION + 1 : ADDITIVE;
      return [`${this.argument(get('a'), needed)} ${COMPARISONS[operation]} ${this.argument(get('b'), needed)}`, equality ? EQUALITY : RELATION];
    }
    const logical = LOGICAL[operation];
    if (logical && sameKeys(['values'])) {
      const values = get('values').value_list;
      if (values && values.length >= 2) {
        const [own, joiner] = logical;
        return [values.map(value => this.argument(value, own + 1)).join(joiner), own];
      }
    }
    if (operation === 'logic.negate' && sameKeys(['a'])) return [`!${this.argument(get('a'), NOT)}`, NOT];
    if (operation === 'logic.choose' && sameKeys(['cond', 'then', 'otherwise'])) {
      return [`${this.argument(get('cond'), COALESCE)} ? ${this.argument(get('then'), 0)} : ${this.argument(get('otherwise'), 0)}`, TERNARY];
    }
    const fn = this.view.functions.get(operation);
    if (!fn) {
      const all = call.arguments ?? [];
      const positional = all.filter(argument => argument.key != null && isDigits(argument.key)).sort((a, b) => Number(a.key) - Number(b.key));
      if (positional.some((argument, index) => argument.key !== String(index))) {
        refuse(`${operation}: its positional arguments are not numbered 0, 1, ...`);
      }
      const printed = [
        ...positional.map(argument => this.argument(argument, 0)),
        ...all.filter(argument => argument.key != null && !isDigits(argument.key)).map(argument => `${argument.key}: ${this.argument(argument, 0)}`),
      ];
      return [`${operation}(${printed.join(', ')})`, ATOM];
    }
    const params = [...fn.keys];
    if (params.length === 1 && params[0] === 'values' && sameKeys(['values'])) {
      const values = get('values');
      if (values.value_list && values.value_list.length >= 2) {
        return [`${operation}(${values.value_list.map(value => this.argument(value, 0)).join(', ')})`, ATOM];
      }
      return [`${operation}(${this.argument(values, 0)})`, ATOM];
    }
    const prefix = keys.every((key, index) => key === params[index]);
    const printed = prefix
      ? keys.map(key => this.argument(get(key ?? ''), 0))
      : keys.filter((key): key is string => key !== null).map(key => `${key}: ${this.argument(get(key), 0)}`);
    return [`${operation}(${printed.join(', ')})`, ATOM];
  }

  argument(argument: BlokActionArgument, needed: number): string {
    if (argument.agent_call) return refuse("a task call is a callback's one thing, never an argument");
    if (argument.value_path != null) return this.path(argument.value_path);
    if (argument.util_call) return this.expressionOfCall(argument.util_call, needed);
    if (argument.value_list != null) return `[${argument.value_list.map(item => this.argument(item, 0)).join(', ')}]`;
    if (argument.value_dict != null) {
      const entries = argument.value_dict.map(entry => {
        if (!entry.key) return refuse("an object's key is a non-empty string");
        return `${IDENTIFIER.test(entry.key) ? entry.key : json(entry.key)}: ${this.argument(entry, 0)}`;
      });
      return `{${entries.join(', ')}}`;
    }
    return literalText(argument.value_literal);
  }
}

/** Print `node` as v2 BSX that `parseBsx` (with the same view) reads back into it. Throws a `BsxPrintError`. */
export const printBsx = (node: BlokComponentNode, options: {view?: BlokView; indent?: number} = {}): string => {
  const lines: string[] = [];
  const printer = new Printer(options.view ?? defaultBlokView(), options.indent ?? 2);
  printer.references = new Set(declaredDependencies(node).map(declared => declared.key));
  printer.custom = node.component === 'Blok' && (node.props ?? []).some(prop => prop.key === 'kind' && prop.static_value === 'custom');
  printer.node(node, `${node.component}[0]`, 0, lines);
  return lines.join('\n');
};

